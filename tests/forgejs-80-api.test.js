'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createRuntime } = require('../tools/forgejs/forge/runtime');
const runtime = createRuntime();
const { startupScreens: gui, networkSupport: net, worldHostAdapters: world, vanillaInventory: inv } = runtime.hostedServices;
const stack = count => ({ getCount: () => count, isEmpty: () => count === 0 });
function buffer() {
  const bytes = [];
  let index = 0;
  return { bytes, readByte() { if (index >= bytes.length) throw new RangeError('truncated'); return bytes[index++]; },
    writeByte(v) { bytes.push(v & 255); }, readableBytes() { return bytes.length - index; },
    readShort() { return this.readByte() << 8 | this.readByte(); }, writeShort(v) { this.writeByte(v >> 8); this.writeByte(v); },
    readInt() { return this.readShort() << 16 | this.readShort(); }, writeInt(v) { this.writeShort(v >> 16); this.writeShort(v); } };
}

test('startup prompts finish once and dismiss screens return to their parent', () => {
  const seen = [], parent = {}, host = { show: screen => seen.push(screen) };
  const query = { getText: () => 'Line one\nLine two', finish: () => seen.push('finish'), setResult: answer => seen.push(answer) };
  const confirm = new gui.GuiConfirmation(query, host);
  confirm.initGui(); assert.deepEqual(confirm.drawScreen(), ['Line one', 'Line two']);
  assert.equal(confirm.choose(1), true); assert.equal(confirm.choose(0), false);
  const notice = new gui.GuiNotification(query, host);
  notice.initGui(); notice.choose(0);
  const denied = new gui.GuiAccessDenied(parent, { serverName: 'Example' }, host);
  denied.initGui(); assert.match(denied.drawScreen()[1], /Example/); denied.choose(1);
  assert.deepEqual(seen, [null, false, 'finish', null, 'finish', parent]);
});

test('old-save confirmation waits for backup, and failure never opens the world', async () => {
  const seen = [], parent = {};
  const host = { backup: async name => { seen.push(`backup:${name}`); }, launch: async name => { seen.push(`launch:${name}`); }, show: screen => seen.push(screen) };
  const good = new gui.GuiOldSaveLoadConfirm('safe', 'Safe', parent, host);
  good.initGui(); assert.equal(await good.choose(0), true);
  assert.deepEqual(seen, ['backup:safe', null, 'launch:safe']);
  const bad = new gui.GuiOldSaveLoadConfirm('safe', 'Safe', parent, { ...host, backup: () => { throw Error('disk full'); } });
  bad.initGui(); assert.equal(await bad.choose(0), false);
  const screen = seen.at(-1); assert.ok(screen instanceof gui.GuiBackupFailed);
  assert.match(screen.drawScreen()[0], /safe\.zip/); screen.initGui(); screen.choose(1);
  assert.equal(seen.at(-1), parent); assert.equal(seen.filter(v => v === 'launch:safe').length, 1);
});

test('startup error screens expose missing mods, duplicate sources, version and sorting context', () => {
  const seen = [], host = { openLog: () => seen.push('log'), visibleRows: 2 };
  const base = new gui.GuiErrorBase(host); base.initGui(); assert.equal(base.choose(10), false); base.choose(11);
  const missing = { getMissingModInfos: () => [{ getAcceptedVersion: () => ({ getLabel: () => 'dep', getRangeString: () => '[1,2]' }) }] };
  assert.match(new gui.GuiModsMissing(missing).drawScreen().join(), /dep : \[1,2\]/);
  assert.match(new gui.GuiModsMissingForServer(missing).drawScreen()[0], /server/);
  const dupe = new runtime.hostedServices.startupServices.DuplicateModsFoundException(new Map([['alpha', ['a.jar', 'b.jar']]]));
  assert.deepEqual(gui.IDisplayableError.createGui(dupe, host).drawScreen(), ['Duplicate mods found', 'alpha : a.jar', 'alpha : b.jar']);
  const wrong = { modId: 'old', range: '[1.11]' };
  assert.match(new gui.GuiWrongMinecraft(wrong).drawScreen()[1], /old requires/);
  const many = new gui.GuiMultipleModsErrored({ wrongMinecraftExceptions: [wrong], missingModsExceptions: [missing] }, host);
  many.scroll(2); assert.match(many.drawScreen().at(-1), /dep/);
  assert.match(new gui.GuiSortingProblem({ firstBadNode: 'alpha', visitedNodes: ['beta'] }).drawScreen().join(), /alpha.*beta/);
  const error = new gui.CustomModLoadingErrorDisplayException('custom');
  error.initGui = (screen, font) => seen.push(font);
  error.drawScreen = (screen, font, x, y, ticks) => [font, x, y, ticks];
  const custom = gui.IDisplayableError.createGui(error, { font: 'Font' });
  assert.ok(custom instanceof gui.GuiCustomModLoadingErrorScreen);
  custom.initGui(); assert.deepEqual(custom.drawScreen(2, 3, 0.5), ['Font', 2, 3, 0.5]);
  assert.deepEqual(seen, ['log', 'Font']);
});

test('ByteBufUtils dispatches through the Forge runtime and bounds encoded lengths', () => {
  const b = buffer(), u = net.ByteBufUtils;
  const call = (name, ...args) => runtime.invoke({ kind: 'invokestatic', owner: 'net.minecraftforge.fml.common.network.ByteBufUtils', name, args });
  call('writeVarInt', b, -1, 5); call('writeVarShort', b, 0x18001); call('writeUTF8String', b, 'café');
  assert.equal(call('readVarInt', b, 5), -1); assert.equal(call('readVarShort', b), 0x18001); assert.equal(call('readUTF8String', b), 'café');
  assert.throws(() => u.writeVarInt(b, 128, 1), RangeError);
  b.writeByte(128); assert.throws(() => u.readVarInt(b, 1), net.FMLNetworkException);
});

test('net event forwarding, packet taps, sided GUI selection and spawn data', () => {
  const seen = [], ctx = { fireExceptionCaught: err => seen.push(err) };
  const channel = new net.NetworkEventFiringHandler({ fireRead: (msg, context) => seen.push(msg, context), fireUserEvent: event => seen.push(event) });
  const dispatcher = {}, handler = {}, ev = new net.NetworkHandshakeEstablished(dispatcher, handler, 'SERVER');
  channel.channelRead0(ctx, 'packet'); channel.userEventTriggered(ctx, ev); channel.exceptionCaught(ctx, 'oops');
  assert.deepEqual(seen, ['packet', ctx, ev, 'oops']); assert.equal(ev.netHandler, handler);
  net.PacketLoggingHandler.register({ getDirection: () => 'SERVERBOUND', tapPackets: fn => fn('in', Uint8Array.of(65), 'Test') }, { debug: line => seen.push(line) });
  assert.match(seen.at(-1), /SERVER: C->S Test:[\s\S]*41.*\|A\|/);
  const gui = { getClientGuiElement: (...args) => ['client', ...args], getServerGuiElement: (...args) => ['server', ...args] };
  assert.deepEqual(net.IGuiHandler.open(gui, 'SERVER', 8, 'p', 'w', 1, 2, 3), ['server', 8, 'p', 'w', 1, 2, 3]);
  assert.equal(net.IGuiHandler.open(gui, 'CLIENT', 8)[0], 'client');
  const b = buffer(), thrower = { id: 42 }, source = { getThrower: () => thrower, motionX: 5, motionY: -1, motionZ: -9, writeSpawnData: buf => buf.writeInt(12) };
  net.IThrowableEntity.write(source, b, e => e.id); net.IEntityAdditionalSpawnData.write(source, b);
  const target = { setThrower(value) { this.thrower = value; }, readSpawnData(buf) { this.value = buf.readInt(); } };
  net.IThrowableEntity.read(target, b, id => id === 42 ? thrower : null); net.IEntityAdditionalSpawnData.read(target, b);
  assert.deepEqual([target.thrower, target.motionX, target.motionY, target.motionZ, target.value], [thrower, 3.9, -1, -3.9, 12]);
});

test('sided threads carry logical side and a throwing bus preserves handler failures', () => {
  const created = [], sides = runtime.SIDE;
  const groups = world.createSidedThreadGroups(sides, (group, runnable) => ({ start() { created.push(group.getSide()); runnable(); } }));
  groups.SERVER.newThread(() => created.push('server run')).start();
  assert.deepEqual(created, [sides.SERVER, 'server run']);
  assert.equal(groups.CLIENT.getSide(), sides.CLIENT);
  const original = Error('original'), replacement = Error('replacement');
  const { Event, EventPriority } = require('../tools/forgejs/eventbus');
  class Example extends Event {}
  const bus = new world.FMLThrowingEventBus((error, context) => {
    assert.equal(error, original); assert.ok(context.event instanceof Example); throw replacement;
  });
  bus.registerOne(Example, {}, () => { throw original; }, { priority: EventPriority.NORMAL });
  assert.throws(() => bus.post(new Example()), e => e === replacement);
});

test('world capabilities buffer NBT until attachment; per-dimension saves migrate only the legacy matching file', () => {
  const saved = { capabilities: 7 }, loaded = [];
  const data = new world.WorldCapabilityData('capabilities');
  data.readFromNBT(saved); data.setCapabilities(null, { deserializeNBT: nbt => loaded.push(nbt), serializeNBT: () => saved });
  data.setCapabilities(null, { deserializeNBT: nbt => loaded.push(nbt), serializeNBT: () => saved });
  assert.deepEqual(loaded, [saved]); assert.equal(data.writeToNBT({}), saved); assert.equal(data.isDirty(), true);
  const files = new Set(['world/data/FORTRESS.dat']);
  const fs = { child: (base, name) => `${base}/${name}`, mkdirs: name => files.add(name), exists: name => files.has(name),
    copy: (source, target) => { assert.ok(files.has(source)); files.add(target); } };
  const handler = new world.WorldSpecificSaveHandler({ provider: { getDimension: () => -1 }, getChunkSaveLocation: () => 'world/DIM-1' },
    { getMapFileFromName: name => `world/data/${name}.dat`, loadWorldInfo: () => 'delegated' }, fs);
  assert.equal(handler.getMapFileFromName('FORTRESS'), 'world/DIM-1/data/FORTRESS.dat');
  assert.ok(files.has('world/DIM-1/data/FORTRESS.dat'));
  assert.equal(handler.loadWorldInfo(), 'delegated');
  assert.throws(() => handler.getMapFileFromName('../escape'), /Invalid/);
});

test('block snapshots require force for a changed block and restore captured tile NBT', () => {
  const block = { getMetaFromState: s => s.meta }, state = meta => ({ meta, getBlock: () => block });
  const seen = [], original = state(0), changed = state(1), nbt = { data: 42 };
  let current = original;
  const tile = { serializeNBT: () => nbt, readFromNBT: nbt => seen.push(nbt), markDirty: () => seen.push('dirty') };
  const level = { provider: { getDimension: () => 0 }, getBlockState: () => current, getTileEntity: () => tile,
    setBlockState: (pos, replacement, flags) => { seen.push([pos, flags]); current = replacement; }, notifyBlockUpdate: () => seen.push('update') };
  const pos = {}, snapshot = world.BlockSnapshot.getBlockSnapshot(level, pos);
  current = changed;
  assert.equal(snapshot.restore(), false);
  assert.equal(snapshot.restore(true, false), true);
  assert.deepEqual(seen, [[pos, 2], 'update', nbt, 'dirty']); assert.equal(current, original);
  const factory = new world.FakePlayerFactory(); level.getMinecraftServer = () => 'server';
  const player = factory.getMinecraft(level);
  assert.equal(player.getServer(), 'server'); assert.equal(player.canUseCommand(0, 'say'), false);
  assert.strictEqual(player.changeDimension(-1), player);
  assert.strictEqual(factory.getMinecraft(level), player);
  factory.unloadWorld(level); assert.notStrictEqual(factory.getMinecraft(level), player);
});

test('chest routing and hopper transfers honor simulation, dirty flags and cooldowns', () => {
  const changes = [], empty = stack(0);
  const inventory = { insertItem(slot, value, simulate) { changes.push([slot, simulate]); return empty; },
    extractItem() { return stack(1); }, getSlots() { return 1; }, getStackInSlot() { return empty; } };
  const chest = side => ({ getSingleChestHandler: () => inventory, getInventoryStackLimit: () => 64,
    markDirty: () => changes.push(side), getStackInSlot: () => empty });
  const double = new inv.VanillaDoubleChestItemHandler(chest('upper'), chest('lower'), true, empty);
  assert.equal(double.getSlots(), 54); assert.equal(double.getSlotLimit(28), 64);
  double.insertItem(28, stack(5), true); double.insertItem(28, stack(5), false);
  assert.deepEqual(changes, [[1, true], [1, false], 'upper']);
  const hopper = { isEmpty: () => true, mayTransfer: () => false, setTransferCooldown: n => changes.push(n), getLastUpdateTime: () => 3 };
  const wrapper = new inv.VanillaHopperItemHandler(hopper, inventory);
  wrapper.insertItem(0, stack(2), false); assert.equal(changes.at(-1), 8);
  inv.VanillaInventoryCodeHooks.putStackInInventoryAllSlots({ getLastUpdateTime: () => 2 }, hopper, inventory, stack(2));
  assert.equal(changes.at(-1), 7);
  const tile = { hasCapability: () => true, getCapability: () => inventory };
  const world = { getBlockState: pos => { assert.deepEqual(pos, [-1, 2, 0]); return { getBlock: () => ({ hasTileEntity: () => true }) }; }, getTileEntity: () => tile };
  assert.deepEqual(inv.VanillaInventoryCodeHooks.getItemHandler(world, -0.1, 2.7, 0, 'up', { blockPos: (...xyz) => xyz }), { left: inventory, right: tile });
});
