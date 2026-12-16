'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createRuntime } = require('../tools/forgejs/forge/runtime');
const { JavaList } = require('../tools/forgejs/forge/jdk');
const P = 'net.minecraftforge.server.permission.', C = P + 'context.';
const I = 'net.minecraftforge.items.', W = I + 'wrapper.', F = 'net.minecraftforge.fluids.';
const H = I + 'IItemHandler', M = H + 'Modifiable', S = 'Lnet/minecraft/item/ItemStack;';
const T = 'Ljava/lang/String;', N = 'Lnet/minecraft/nbt/NBTTagCompound;';
const ref = name => 'L' + name.replace(/\./g, '/') + ';';
const make = (rt, owner, desc, ...args) => { const h = rt.newObject(owner); rt.construct(h, owner, desc, args); return h.$instance; };
const invoke = (rt, receiver, owner, name, desc, ...args) => rt.invoke({ receiver, owner, name, desc, args,
  kind: receiver === undefined ? 'invokestatic' : 'invokeinterface' });
const stat = (rt, ...args) => invoke(rt, undefined, ...args);
const field = (rt, owner, name, desc = ref(owner)) => rt.getStatic(owner, name, desc);
const method = (rt, receiver, name, desc, ...args) => invoke(rt, receiver, H, name, desc, ...args);
const insert = (rt, receiver, slot, s, sim = false) => method(rt, receiver, 'insertItem', '(I' + S + 'Z)' + S, slot, s, sim);
class Stack {
  constructor(id, count, tag = null) { Object.assign(this, { id, count, tag }); }
  func_190926_b() { return !this.count; }
  func_190916_E() { return this.count; }
  func_190920_e(n) { this.count = n; }
  func_190917_f(n) { this.count += n; }
  func_77976_d() { return 64; }
  func_77985_e() { return this.id !== 'tool'; }
  func_77969_a(other) { return this.id === other.id; }
  func_77978_p() { return this.tag; }
  func_77946_l() { return new Stack(this.id, this.count, this.tag); }
  func_77973_b() { return this.id; }
  func_77981_g() { return false; }
  func_77955_b(nbt) { nbt.id = this.id; nbt.count = this.count; return nbt; }
}
class Compound {
  constructor() { this.values = new Map(); }
  func_74768_a(key, value) { this.values.set(key, value); }
  func_74782_a(key, value) { this.values.set(key, value); }
  func_150297_b(key) { return this.values.has(key); }
  func_74762_e(key) { return this.values.get(key) ?? 0; }
  func_150295_c(key) { return this.values.get(key) ?? new TagList(); }
  setString(key, value) { this.values.set(key, value); }
  getString(key) { return this.values.get(key) ?? ''; }
  setInteger(key, value) { this.func_74768_a(key, value); }
  getInteger(key) { return this.func_74762_e(key); }
  hasKey(key) { return this.values.has(key); }
}
class TagList {
  constructor() { this.tags = []; }
  func_74742_a(tag) { this.tags.push(tag); }
  func_74745_c() { return this.tags.length; }
  func_150305_b(i) { return this.tags[i]; }
}
const EMPTY = new Stack(null, 0);
function fixture() {
  const rt = createRuntime();
  rt.putStatic('net.minecraft.item.ItemStack', 'field_190927_a', S, EMPTY);
  rt.client.mount('net.minecraft.util.NonNullList', 'func_191197_a', (_receiver, count, initial) => new JavaList(Array(count).fill(initial)));
  rt.client.useConstructor((owner, desc, [nbt]) => {
    const value = owner.endsWith('.NBTTagCompound') ? new Compound() : owner.endsWith('.NBTTagList') ? new TagList() :
      owner.endsWith('.ItemStack') ? new Stack(nbt.id, nbt.count) : null;
    return { ok: !!value, value };
  });
  return rt;
}

test('permission registry enforces lifecycle, keeps a read-only live node view and denies OP without an authority', () => {
  const rt = createRuntime(), api = P + 'PermissionAPI', level = P + 'DefaultPermissionLevel';
  const handler = field(rt, P + 'DefaultPermissionHandler', 'INSTANCE');
  const register = (node, l, desc) => stat(rt, api, 'registerNode', '(' + T + ref(level) + T + ')' + T, node, field(rt, level, l), desc);
  assert.deepEqual(stat(rt, level, 'values', '()[' + ref(level)).map(l => l.name()), ['ALL', 'OP', 'NONE']);
  assert.throws(() => register('build', 'ALL', 'Build'), { $throwable: 'java.lang.IllegalStateException' });
  const nodes = invoke(rt, handler, P + 'IPermissionHandler', 'getRegisteredNodes', '()Ljava/util/Collection;');
  rt.enterInit();
  assert.equal(register('build', 'ALL', 'Build'), 'build');
  register('admin', 'OP', 'Admin');
  const has = node => stat(rt, api, 'hasPermission', '(Lcom/mojang/authlib/GameProfile;' + T + ref(C + 'IContext') + ')Z', { op: true }, node, null);
  assert.equal(has('build'), true);
  assert.equal(has('admin'), false);
  assert.equal(has('missing'), false);
  assert.deepEqual([...rt.collectionItems(nodes)], ['build', 'admin']);
  assert.throws(() => invoke(rt, nodes, 'java.util.Collection', 'clear', '()V'), { $throwable: 'java.lang.UnsupportedOperationException' });
  assert.throws(() => stat(rt, api, 'setPermissionHandler', '(' + ref(P + 'IPermissionHandler') + ')V', handler), { $throwable: 'java.lang.IllegalStateException' });
  assert.equal(rt.isInstance(handler, P + 'IPermissionHandler'), true);
});

test('contexts use ID equality, reserve typed values, and load a block state once on demand', () => {
  const rt = createRuntime(), keys = C + 'ContextKeys', K = ref(C + 'ContextKey');
  const pos = {}, state = {}; let reads = 0;
  const world = { func_180495_p(p) { assert.equal(p, pos); reads++; return state; } };
  const player = { func_130014_f_: () => world };
  const ctx = make(rt, C + 'BlockPosContext', '(Lnet/minecraft/entity/player/EntityPlayer;Lnet/minecraft/util/math/BlockPos;Lnet/minecraft/block/state/IBlockState;Lnet/minecraft/util/EnumFacing;)V', player, pos, null, null);
  const p = stat(rt, C + 'ContextKey', 'create', '(' + T + 'Ljava/lang/Class;)' + K, 'pos', rt.classToken('java.lang.Object'));
  assert.equal(rt.isInstance(ctx, C + 'IContext'), true);
  assert.equal(ctx.set(p, 'ignored').get(p), pos);
  const key = field(rt, keys, 'BLOCK_STATE', K);
  assert.equal(ctx.has(key), true);
  assert.equal(reads, 0);
  assert.equal(ctx.get(key), state);
  assert.equal(ctx.get(key), state);
  assert.equal(reads, 1);
  const extra = stat(rt, C + 'ContextKey', 'create', '(' + T + 'Ljava/lang/Class;)' + K, 'extra', rt.classToken('java.lang.Object'));
  assert.equal(ctx.set(extra, null).has(extra), true);
});

test('item storage clamps transfers, keeps simulation read-only, and round-trips slot NBT', () => {
  const rt = fixture(), h = make(rt, I + 'ItemStackHandler', '(I)V', 2), s = new Stack('stone', 80);
  assert.equal(rt.isInstance(h, H), true);
  assert.equal(rt.isInstance(h, 'net.minecraftforge.common.util.INBTSerializable'), true);
  assert.equal(insert(rt, h, 0, s, true).count, 16);
  assert.equal(h.getStackInSlot(0), EMPTY);
  assert.equal(insert(rt, h, 0, s).count, 16);
  assert.equal(h.getStackInSlot(0).count, 64);
  assert.equal(s.count, 80);
  assert.equal(h.extractItem(0, 5, true).count, 5);
  assert.equal(h.extractItem(0, 8, false).count, 8);
  const tag = h.serializeNBT(), restored = make(rt, I + 'ItemStackHandler', '()V');
  restored.deserializeNBT(tag);
  assert.equal(restored.getSlots(), 2);
  assert.equal(restored.getStackInSlot(0).count, 56);
  assert.equal(restored.getStackInSlot(1), EMPTY);
  assert.throws(() => h.getStackInSlot(2), { $throwable: 'java.lang.RuntimeException' });
});

test('ranged and combined item handlers route slot offsets and stacked insertion prefers existing stacks', () => {
  const rt = fixture(), left = make(rt, I + 'ItemStackHandler', '(I)V', 2);
  const right = make(rt, I + 'ItemStackHandler', '(I)V', 2);
  const range = make(rt, W + 'RangedWrapper', '(' + ref(M) + 'II)V', left, 1, 2);
  const combined = make(rt, W + 'CombinedInvWrapper', '([' + ref(M) + ')V', [range, right]);
  const stone = new Stack('stone', 50);
  assert.equal(combined.getSlots(), 3);
  assert.equal(insert(rt, combined, 1, stone), EMPTY);
  assert.equal(right.getStackInSlot(0), stone);
  assert.equal(insert(rt, combined, 3, stone), stone);
  assert.equal(combined.getStackInSlot(-1), EMPTY);
  const extra = new Stack('stone', 20);
  assert.equal(stat(rt, I + 'ItemHandlerHelper', 'insertItemStacked', '(' + ref(H) + S + 'Z)' + S, combined, extra, false), EMPTY);
  assert.equal(right.getStackInSlot(0).count, 64);
  assert.equal(left.getStackInSlot(1).count, 6);
  assert.equal(left.getStackInSlot(0), EMPTY);
  assert.equal(stat(rt, I + 'ItemHandlerHelper', 'calcRedstoneFromInventory', '(' + ref(H) + ')I', combined), 6);
});

test('sided inventory enforces directional insertion and extraction while simulations do not dirty it', () => {
  const rt = fixture(), side = {}, stacks = [EMPTY, new Stack('stone', 3)];
  let dirty = 0;
  const inventory = { func_180463_a: s => (assert.equal(s, side), { data: Int32Array.of(1) }),
    func_70301_a: i => stacks[i], func_70297_j_: () => 16, func_94041_b: () => true,
    func_180462_a: (i, s, facing) => i === 1 && s.id === 'stone' && facing === side,
    func_180461_b: () => false, func_70296_d: () => dirty++, func_70299_a: (i, s) => { stacks[i] = s; } };
  const h = make(rt, W + 'SidedInvWrapper', '(Lnet/minecraft/inventory/ISidedInventory;Lnet/minecraft/util/EnumFacing;)V', inventory, side);
  assert.equal(rt.isInstance(h, H), true);
  assert.equal(rt.isInstance(h, W + 'InvWrapper'), false);
  const rejected = new Stack('dirt', 2);
  assert.equal(h.isItemValid(0, rejected), true);
  assert.equal(insert(rt, h, 0, rejected), rejected);
  const s = new Stack('stone', 15);
  assert.equal(insert(rt, h, 0, s, true).count, 2);
  assert.equal(dirty, 0);
  assert.equal(insert(rt, h, 0, s).count, 2);
  assert.equal(dirty, 1);
  assert.equal(stacks[1].count, 16);
  assert.equal(h.extractItem(0, 2, false), EMPTY);
  assert.equal(h.getStackInSlot(1), EMPTY);
});

test('tank simulation, live properties, filtering and NBT use the runtime fluid registry', () => {
  const rt = fixture(), handler = F + 'FluidTank', stackType = ref(F + 'FluidStack');
  const water = field(rt, F + 'FluidRegistry', 'WATER', ref(F + 'Fluid'));
  const lava = field(rt, F + 'FluidRegistry', 'LAVA', ref(F + 'Fluid'));
  const fluid = (kind, amount) => make(rt, F + 'FluidStack', '(' + ref(F + 'Fluid') + 'I)V', kind, amount);
  const tank = make(rt, handler, '(I)V', 500), [property] = tank.getTankProperties();
  assert.equal(rt.isInstance(tank, F + 'IFluidTank'), true);
  assert.equal(rt.isInstance(tank, F + 'capability.IFluidHandler'), true);
  assert.equal(property.getContents(), null);
  assert.equal(invoke(rt, tank, F + 'IFluidTank', 'fill', '(' + stackType + 'Z)I', fluid(water, 600), false), 500);
  assert.equal(tank.getFluidAmount(), 0);
  assert.equal(tank.fill(fluid(water, 600), true), 500);
  const copy = property.getContents(); copy.amount = 1;
  assert.equal(tank.getFluidAmount(), 500);
  assert.equal(tank.drain(fluid(lava, 80), true), null);
  tank.setCanDrain(false);
  assert.equal(property.canDrain(), false);
  assert.equal(tank.drain(10, true), null);
  assert.equal(tank.drainInternal(150, false).amount, 150);
  assert.equal(tank.drainInternal(100, true).amount, 100);
  const nbt = tank.writeToNBT(new Compound());
  const restored = make(rt, handler, '(I)V', 750).readFromNBT(nbt);
  assert.equal(restored.getFluidAmount(), 400);
  assert.equal(restored.getFluid().getFluid(), water);
  assert.equal(restored.getCapacity(), 750);
});

test('empty and void fluid handlers expose upstream limits and never retain a fill', () => {
  const rt = fixture(), template = F + 'capability.templates.';
  const empty = field(rt, template + 'EmptyFluidHandler', 'INSTANCE');
  const sink = make(rt, template + 'VoidFluidHandler', '()V');
  const resource = { amount: 1200 };
  assert.equal(empty.fill(resource, true), 0);
  assert.equal(sink.fill(resource, true), 1200);
  assert.equal(sink.getFluidAmount(), 0);
  assert.equal(sink.getCapacity(), 2147483647);
  assert.equal(sink.getInfo().capacity, 0);
  assert.equal(sink.drain(300, true), null);
  assert.equal(rt.isInstance(sink, template + 'EmptyFluidHandler'), false);
  assert.equal(rt.isInstance(sink.getTankProperties()[0], F + 'capability.IFluidTankProperties'), true);
});

test('player and entity equipment wrappers address native slots and enforce armor policies', () => {
  const rt = fixture(), equipment = 'net.minecraft.inventory.EntityEquipmentSlot', ES = ref(equipment);
  const slots = ['FEET', 'LEGS', 'CHEST', 'HEAD', 'MAINHAND', 'OFFHAND'].map(name => ({ name }));
  for (const value of slots) rt.putStatic(equipment, value.name, ES, value);
  const player = { func_130014_f_: () => ({ field_72995_K: true }) };
  const stacks = [EMPTY, EMPTY, EMPTY, EMPTY, EMPTY, EMPTY, EMPTY];
  const inv = {
    field_70462_a: new JavaList(stacks.slice(0, 2)), field_70460_b: new JavaList(stacks.slice(2, 6)),
    field_184439_c: new JavaList(stacks.slice(6)), field_70458_d: player,
    func_70301_a: slot => stacks[slot], func_70297_j_: () => 64, func_94041_b: () => true,
    func_70299_a: (slot, value) => { stacks[slot] = value; }, func_70296_d() {}
  };
  const wrapper = make(rt, W + 'PlayerInvWrapper', '(Lnet/minecraft/entity/player/InventoryPlayer;)V', inv);
  assert.equal(wrapper.getSlots(), 7);
  const boots = new Stack('boots', 1);
  boots.func_77973_b = () => ({ isValidArmor: (_, slot, entity) => slot === slots[0] && entity === player });
  assert.equal(insert(rt, wrapper, 3, boots), boots);
  assert.equal(insert(rt, wrapper, 2, boots), EMPTY);
  assert.equal(stacks[2], boots);
  const shield = new Stack('shield', 1);
  assert.equal(insert(rt, wrapper, 6, shield), EMPTY);
  assert.equal(stacks[6], shield);
  const held = new Map(), entity = {
    func_184582_a: slot => held.get(slot) ?? EMPTY,
    func_184201_a: (slot, s) => held.set(slot, s)
  };
  rt.client.mount('net.minecraft.item.ItemStack', 'func_77989_b', (_receiver, a, b) => a === b);
  const equipmentArmor = make(rt, W + 'EntityArmorInvWrapper', '(Lnet/minecraft/entity/EntityLivingBase;)V', entity);
  const equipmentHands = make(rt, W + 'EntityHandsInvWrapper', '(Lnet/minecraft/entity/EntityLivingBase;)V', entity);
  assert.equal(rt.isInstance(equipmentHands, W + 'EntityEquipmentInvWrapper'), true);
  assert.equal(equipmentArmor.getSlotLimit(1), 1);
  assert.equal(insert(rt, equipmentArmor, 1, new Stack('leggings', 3)).count, 2);
  assert.equal(held.get(slots[1]).count, 1);
  assert.equal(insert(rt, equipmentHands, 1, shield), EMPTY);
  assert.equal(held.get(slots[5]), shield);
});

test('permission calls delegate to a handler installed in pre-init', () => {
  const rt = createRuntime(), api = P + 'PermissionAPI', handlerRef = ref(P + 'IPermissionHandler');
  const profile = {}, context = {}, registered = [];
  const handler = { registerNode: (...args) => registered.push(args), hasPermission: (p, node, c) => p === profile && node === 'mod.action' && c === context };
  stat(rt, api, 'setPermissionHandler', '(' + handlerRef + ')V', handler);
  rt.enterInit();
  assert.equal(stat(rt, api, 'getPermissionHandler', '()' + handlerRef), handler);
  const level = field(rt, P + 'DefaultPermissionLevel', 'OP');
  stat(rt, api, 'registerNode', '(' + T + ref(P + 'DefaultPermissionLevel') + T + ')' + T, 'mod.action', level, 'Action');
  assert.deepEqual(registered, [['mod.action', level, 'Action']]);
  assert.equal(stat(rt, api, 'hasPermission', '(Lcom/mojang/authlib/GameProfile;' + T + ref(C + 'IContext') + ')Z', profile, 'mod.action', context), true);
});

test('tile-backed tanks post fill/drain events only for executed transfers', () => {
  const seen = [];
  const rt = createRuntime({ bus: { post: event => { seen.push(event); return false; } } });
  const water = field(rt, F + 'FluidRegistry', 'WATER', ref(F + 'Fluid'));
  const resource = make(rt, F + 'FluidStack', '(' + ref(F + 'Fluid') + 'I)V', water, 200);
  const tank = make(rt, F + 'FluidTank', '(I)V', 500), world = {}, pos = {};
  tank.setTileEntity({ func_145831_w: () => world, func_174877_v: () => pos });
  tank.fill(resource, false);
  tank.fill(resource, true);
  tank.drain(200, false);
  tank.drain(200, true);
  assert.deepEqual(seen.map(event => event.$type), [F + 'FluidEvent$FluidFillingEvent', F + 'FluidEvent$FluidDrainingEvent']);
  for (const event of seen) {
    assert.equal(event.getWorld(), world);
    assert.equal(event.getPos(), pos);
    assert.equal(event.getTank(), tank);
    assert.equal(event.getAmount(), 200);
  }
  assert.equal(seen[1].getFluid(), null);
});
