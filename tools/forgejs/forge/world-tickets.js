'use strict';
const { JavaSet, JavaIterator } = require('./jdk');
const { JavaThrowable } = require('./java-lang');
const P = 'net.minecraftforge.common.ticket.', T = P + 'SimpleTicket', MANAGER = P + 'ITicketManager', GETTER = P + 'ITicketGetter';
const FARM = 'net.minecraftforge.common.FarmlandWaterManager', WORK = 'net.minecraftforge.common.WorldWorkerManager';
const W = 'net.minecraft.world.World', POS = 'net.minecraft.util.math.BlockPos', CHUNK = 'net.minecraft.util.math.ChunkPos';
const V = 'net.minecraft.util.math.Vec3d', AABB = 'net.minecraft.util.math.AxisAlignedBB';
const ref = n => 'L' + n.replace(/\./g, '/') + ';';
const unpack = a => a?.data ?? a ?? [];
const fail = (kind, text) => { throw new JavaThrowable('java.lang.' + kind, text); };
const managerArray = values => Object.assign([...values], { $javaClass: '[L' + MANAGER + ';' });
const weak = value => typeof WeakRef === 'function' ? new WeakRef(value) : { deref: () => value };
class WeakTicketSet extends JavaSet {
  constructor() { super(); this.refs = new WeakMap(); }
  add(value) {
    if (this.refs.has(value)) return false;
    const link = weak(value); this.refs.set(value, link); this.set.add(link); return true;
  }
  contains(value) { return this.refs.has(value); }
  remove(value) {
    const link = this.refs.get(value);
    return this.refs.delete(value) && this.set.delete(link);
  }
  clear() { this.refs = new WeakMap(); this.set.clear(); }
  *live() {
    for (const link of this.set) {
      const value = link.deref();
      if (value === undefined) this.set.delete(link);
      else yield value;
    }
  }
  size() { return [...this.live()].length; }
  isEmpty() { return this.live().next().done; }
  iterator() { return new JavaIterator([...this.live()], value => this.remove(value)); }
  addAll(values) { let changed = false; for (const value of values.live?.() ?? values.set ?? values) changed = this.add(value) || changed; return changed; }
  toArray() { return [...this.live()]; }
}
function createWorldTickets({ call, create, field, now = Date.now }) {
  const constructors = {}, parents = { [GETTER]: [MANAGER] };
  function bind(name, cls, desc, ancestry) {
    Object.defineProperty(cls.prototype, '$javaClass', { value: name });
    constructors[name] = { [desc]: args => new cls(...args) }; parents[name] = ancestry;
  }
  const update = (m, action, ticket) => call(m, MANAGER, action, '(' + ref(T) + ')V', [ticket]);
  class Ticket {
    constructor() { this.valid = false; this.masterManager = null; this.dummyManagers = managerArray([]); }
    setBackend(manager) { this.setManager(manager, []); }
    setManager(manager, others) {
      if (this.masterManager) fail('IllegalStateException', 'Ticket is already registered to a managing system');
      if (manager == null) fail('NullPointerException', 'Ticket manager');
      this.masterManager = manager; this.dummyManagers = managerArray(unpack(others));
    }
    getMasterManager() { return this.masterManager; }
    getDummyManagers() { return this.dummyManagers; }
    isValid() { return this.valid; }
    managers(action) {
      if (!this.masterManager) fail('IllegalStateException', 'Ticket is not registered to a managing system');
      action(this.masterManager);
      for (const manager of this.dummyManagers) action(manager);
    }
    forEachManager(consumer) { this.managers(manager => call(consumer, 'java.util.function.Consumer', 'accept', '(Ljava/lang/Object;)V', [manager])); }
    validate() { if (!this.isValid()) this.managers(m => update(m, 'add', this)); this.valid = true; }
    invalidate() { if (this.isValid()) this.managers(m => update(m, 'remove', this)); this.valid = false; }
    unload(manager) {
      if (manager !== this.masterManager) return false;
      this.valid = false;
      for (const dummy of this.dummyManagers) update(dummy, 'remove', this);
      return true;
    }
  }
  class BoxTicket extends Ticket {
    constructor(axisAlignedBB) { super(); this.axisAlignedBB = axisAlignedBB; }
    matches(vec) { return call(this.axisAlignedBB, AABB, 'func_72318_a', '(' + ref(V) + ')Z', [vec]); }
  }
  class ChunkTickets {
    constructor(pos) { this.pos = pos; this.tickets = new WeakTicketSet(); }
    add(t) { this.tickets.add(t); }
    remove(t) { this.tickets.remove(t); }
    getTickets() { return this.tickets; }
  }
  class Multi {
    constructor(managers) { this.ticketManagers = unpack(managers); }
    add(ticket) { for (const manager of this.ticketManagers) update(manager, 'add', ticket); }
    remove(ticket) { for (const manager of this.ticketManagers) update(manager, 'remove', ticket); }
  }
  bind(T, Ticket, '()V', []);
  bind(P + 'AABBTicket', BoxTicket, '(' + ref(AABB) + ')V', [T]);
  bind(P + 'ChunkTicketManager', ChunkTickets, '(' + ref(CHUNK) + ')V', [GETTER]);
  bind(P + 'MultiTicketManager', Multi, '([' + ref(GETTER) + ')V', [MANAGER]);
  const worlds = new WeakMap();
  const chunkKey = pos => `${field(CHUNK, pos, 'field_77276_a')},${field(CHUNK, pos, 'field_77275_b')}`;
  function mapFor(world, allocate) {
    if (field(W, world, 'field_72995_K')) fail('IllegalArgumentException', 'Water region is only determined server-side');
    if (!worlds.has(world) && allocate) worlds.set(world, new Map());
    return worlds.get(world);
  }
  function add(world, ticket, master, others) {
    if (others === undefined) [master, ...others] = unpack(master);
    if (master == null) fail('ArrayIndexOutOfBoundsException', 'Missing master chunk');
    const map = mapFor(world, true);
    const get = pos => {
      const k = chunkKey(pos);
      const existing = map.get(k)?.deref();
      if (existing) return existing;
      const manager = new ChunkTickets(pos); map.set(k, weak(manager)); return manager;
    };
    const parent = get(master), children = Array.from(unpack(others), get).filter(m => m !== parent);
    call(ticket, T, 'setManager', '(' + ref(MANAGER) + '[' + ref(MANAGER) + ')V', [parent, children]);
    call(ticket, T, 'validate', '()V');
    return ticket;
  }
  function unloadChunk(world, key) {
    const manager = mapFor(world, false)?.get(key)?.deref();
    if (!manager) return;
    for (const ticket of [...manager.tickets.live()]) if (call(ticket, T, 'unload', '(' + ref(MANAGER) + ')Z', [manager])) manager.remove(ticket);
  }
  const workers = [];
  let startTime = -1;
  const workerName = WORK + '$IWorker';
  const statics = {
    [FARM]: {
      addCustomTicket: add,
      addAABBTicket(world, box) {
        const [minX,minZ,maxX,maxZ] = ['field_72340_a','field_72339_c','field_72336_d','field_72334_f'].map(n => field(AABB, box, n));
        const centerX = (minX + maxX) / 2, centerZ = (minZ + maxZ) / 2;
        const positions = [];
        let master = null, best = Infinity;
        for (let x = minX >> 4; x <= maxX >> 4; x++) for (let z = minZ >> 4; z <= maxZ >> 4; z++) {
          const pos = create(CHUNK, '(II)V', [x,z]);
          const distance = (x * 16 + 8 - centerX) ** 2 + (z * 16 + 8 - centerZ) ** 2;
          if (distance < best) { master = pos; best = distance; }
          positions.push(pos);
        }
        return add(world, new BoxTicket(box), master, positions.filter(p => p !== master));
      },
      hasBlockWaterTicket(world, pos) {
        const map = mapFor(world, false);
        if (!map) return false;
        const [x,y,z] = ['func_177958_n','func_177956_o','func_177952_p'].map(n => call(pos, POS, n, '()I'));
        const manager = map.get(`${x >> 4},${z >> 4}`)?.deref();
        if (!manager) return false;
        const center = create(V, '(DDD)V', [x + 0.5,y + 0.5,z + 0.5]);
        for (const ticket of manager.tickets.live()) if (call(ticket, T, 'matches', '(Ljava/lang/Object;)Z', [center])) return true;
        return false;
      },
      removeTickets(chunk) {
        const owner = 'net.minecraft.world.chunk.Chunk';
        const world = call(chunk, owner, 'func_177412_p', '()' + ref(W));
        const pos = call(chunk, owner, 'func_76632_l', '()' + ref(CHUNK));
        unloadChunk(world, chunkKey(pos));
      }
    },
    [WORK]: {
      addWorker: worker => { workers.push(worker); }, clear: () => { workers.length = 0; },
      tick(start) {
        if (start) { startTime = now(); return; }
        const end = now() + Math.max(10, 50 - (now() - startTime));
        let i = 0;
        while (i < workers.length && now() < end) {
          const worker = workers[i];
          const again = call(worker, workerName, 'doWork', '()Z');
          if (!call(worker, workerName, 'hasWork', '()Z')) workers.splice(i, 1);
          else if (!again) i++;
        }
      }
    }
  };
  return { constructors, parents, statics, unloadChunk, types: [MANAGER, workerName], defaults(owner, name, desc, receiver) {
    if (owner !== workerName || receiver == null) return null;
    if (name === 'work' && desc === '()V') return () => {};
    if (name === 'doWork' && desc === '()Z') return () => { call(receiver, workerName, 'work', '()V'); return true; };
    return null;
  } };
}
module.exports = { createWorldTickets };
