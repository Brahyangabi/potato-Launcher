'use strict';

// Stages only hosted Forge registries; native TeaVM registries are not modified.
const BLOCKS = 'minecraft:blocks', ITEMS = 'minecraft:items';
function capture(registry) {
  return {
    names: new Map(registry.names), ids: new Map(registry.ids), values: new Map(registry.values),
    aliases: new Map(registry.aliases), blocked: new Set(registry.blocked),
    overrides: new Map([...registry.overrides].map(([key, history]) => [key, [...history]]))
  };
}
class GameData {
  #stages = new Map();
  constructor(manager, host = {}) { this.manager = manager; this.host = host; }
  snapshot(stage) {
    const registries = new Map();
    for (const [name, { registry }] of this.manager.registries) {
      registry.validateContent(); registries.set(name, capture(registry));
    }
    this.#stages.set(stage, registries);
  }
  vanillaSnapshot() { this.snapshot('VANILLA'); }
  freezeData() {
    this.snapshot('FROZEN');
    for (const { registry } of this.manager.registries.values()) registry.freeze();
    this.host.fireRemapEvent?.(new Map(), true);
  }
  restore(registry, saved, lock) {
    const before = capture(registry);
    const replacement = capture(saved);
    Object.assign(registry, replacement); registry.locked = lock;
    // Existing mod references can still hold delegates belonging to overrides.
    // Retarget them before notifying holders or remap listeners.
    for (const [name, row] of replacement.names) {
      const related = new Set([
        row.value, before.names.get(name)?.value,
        ...(before.overrides.get(name) ?? []), ...(replacement.overrides.get(name) ?? [])
      ]);
      for (const entry of related) entry?.delegate?.changeReference(row.value);
    }
    for (const [name, row] of before.names) if (!replacement.names.has(name)) {
      for (const entry of [row.value, ...(before.overrides.get(name) ?? [])]) entry.delegate?.changeReference(entry);
    }
    this.host.rebuildSlaveMaps?.(registry, before);
  }
  revert(stage, name, lock = true) {
    const saved = this.#stages.get(stage)?.get(String(name));
    const current = this.manager.registries.get(String(name))?.registry;
    if (!saved || !current) return false;
    this.restore(current, saved, lock); return true;
  }
  revertToFrozen() {
    if (!this.#stages.has('FROZEN')) return false;
    for (const name of this.#stages.get('FROZEN').keys()) this.revert('FROZEN', name);
    this.host.fireRemapEvent?.(new Map(), true);
    this.host.applyObjectHolders?.();
    return true;
  }
  takePersistentSnapshot() {
    const result = new Map();
    for (const [name, { registry }] of this.manager.registries) {
      if (!registry.options.persisted) continue;
      result.set(name, {
        ids: new Map([...registry.names].map(([key, row]) => [key, row.id])),
        aliases: new Map(registry.aliases), blocked: new Set(registry.blocked),
        dummied: new Set(), overrides: new Map()
      });
    }
    return result;
  }
  // Local hosted save IDs only. Stage the full set before touching the active
  // registries so a missing/invalid entry cannot leave a half-opened world.
  injectPersistentSnapshot(snapshots) {
    const missing = new Map(), ready = [], remaps = new Map();
    for (const [name, data] of snapshots) {
      const registry = this.manager.registries.get(name)?.registry;
      if (!registry) { missing.set(name, new Set(data.ids.size ? data.ids.keys() : [name])); continue; }
      const staged = capture(registry);
      staged.names.clear(); staged.values.clear(); staged.ids.clear();
      staged.blocked = new Set(data.blocked); staged.aliases = new Map(data.aliases);
      const changed = new Map(), assigned = new Set();
      const { min, max } = registry.options;
      const misses = key => { if (!missing.has(name)) missing.set(name, new Set()); missing.get(name).add(key); };
      const assign = (key, row, id) => {
        const copy = { ...row, id };
        staged.names.set(key, copy); staged.ids.set(id, copy); staged.values.set(copy.value, copy);
        assigned.add(key);
        if (row.id !== id) changed.set(key, [row.id, id]);
      };
      for (const [key, id] of data.ids) {
        if (!(Number.isInteger(id) && id >= min && id <= max) || staged.ids.has(id) || staged.blocked.has(id)) {
          throw new Error(`Invalid saved ID ${id} for ${name}/${key}`);
        }
        const row = registry.names.get(key);
        if (!row || (data.overrides.has(key) && this.host.ownerOf?.(row.value) !== data.overrides.get(key))) { misses(key); continue; }
        assign(key, row, id);
      }
      if (missing.has(name)) continue;
      let free = min;
      for (const [key, row] of registry.names) {
        if (assigned.has(key)) continue;
        let id = row.id;
        if (staged.ids.has(id) || staged.blocked.has(id)) {
          while (staged.ids.has(free) || staged.blocked.has(free)) free++;
          if (free > max) throw new Error(`No free ID for ${name}/${key}`);
          id = free++;
        }
        assign(key, row, id);
      }
      for (const [from, to] of staged.aliases) {
        const seen = new Set([from]);
        let key = to;
        while (staged.aliases.has(key)) {
          if (seen.has(key)) throw new Error(`Cyclic alias in ${name}: ${from}`);
          seen.add(key); key = staged.aliases.get(key);
        }
        if (!staged.names.has(key)) misses(key);
      }
      if (changed.size) remaps.set(name, changed);
      ready.push({ registry, staged });
    }
    if (missing.size) return missing;
    for (const { registry, staged } of ready) this.restore(registry, staged, registry.locked);
    if (ready.length) { this.host.fireRemapEvent?.(remaps, true); this.host.applyObjectHolders?.(); }
    return missing;
  }
  fireCreateRegistryEvents() { this.host.postNewRegistry(); }
  fireRegistryEvents(filter = () => true) {
    const fire = name => {
      const entry = this.manager.registries.get(name);
      if (!entry || !filter(entry.key)) return false;
      this.host.postRegister(entry.key, entry.registry); return true;
    };
    for (const name of [BLOCKS, ITEMS]) if (fire(name)) this.host.applyObjectHolders?.();
    const names = [...this.manager.registries.keys()].filter(name => name !== BLOCKS && name !== ITEMS).sort();
    for (const name of names) fire(name);
    this.host.applyObjectHolders?.();
  }
}
module.exports = { GameData };
