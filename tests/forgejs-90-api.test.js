'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createRuntime } = require('../tools/forgejs/forge/runtime');
const { gameHostExtras: game, fluidHostExtras: fluids, stateHostExtras: state, loaderHostExtras: loader, lifecycleHostExtras: life } = createRuntime().hostedServices;

test('hosted enum constants have ordered ordinals and reject duplicates', () => {
  const values = [];
  const helper = new game.EnumHelperClient({ values: () => values, construct: (type, name, ordinal, _, args) => ({ type, name: () => name, ordinal, args }), append: (_, value) => values.push(value) });
  assert.equal(helper.addGameType('CUSTOM', 7, 'custom', 'c').type, 'net.minecraft.world.GameType');
  assert.equal(helper.addOS2('ANOTHER').ordinal, 1);
  assert.throws(() => helper.addOS2('ANOTHER'), /Duplicate/);
});

test('bucket model/color, local commands and render-context cleanup use the host', () => {
  const seen = [];
  const handler = new game.ForgeClientHandler({ isUniversalBucketEnabled: () => true, setBucketModelDefinition: bucket => seen.push(bucket), bucket: () => 'bucket', fluidContainerColorer: () => 'color' });
  handler.registerModels(); handler.registerItemHandlers({ getItemColors: () => ({ registerItemColorHandler: (...args) => seen.push(args) }) });
  assert.deepEqual(seen, ['bucket', ['color', 'bucket']]);
  const command = { allowUsageWithoutPrefix: (_, message) => message === 'yes' };
  assert.equal(game.IClientCommand.shouldDispatch(command, null, 'yes'), true);
  assert.equal(game.IClientCommand.shouldDispatch(command, null, 'no'), false);
  assert.throws(() => game.IRenderContextHandler.render({ beforeRenderContext: () => seen.push('before'), afterRenderContext: () => seen.push('after') }, () => { throw Error('draw failed'); }), /draw failed/);
  assert.deepEqual(seen.slice(-2), ['before', 'after']);
});

test('registered dimensions unload in lifecycle order, without reusing a registered positive id', () => {
  const seen = [], world = {};
  const dm = new game.DimensionManager({ save: () => seen.push('save'), postUnload: () => seen.push('event'), flush: () => seen.push('flush'), server: () => null });
  dm.registerDimension(0, 'primary'); dm.registerDimension(1, 'other');
  assert.throws(() => dm.registerDimension(1, 'duplicate'), /already/);
  dm.setWorld(1, world); dm.keepDimensionLoaded(1, true); dm.unloadWorld(1); dm.unloadWorlds();
  assert.equal(dm.getWorld(1), world);
  dm.keepDimensionLoaded(1, false); dm.unloadWorld(1); dm.unloadWorlds(new Map([[1, 10]]));
  dm.unregisterDimension(1);
  assert.deepEqual(seen, ['save', 'event', 'flush']); assert.equal(dm.getWorld(1), null); assert.equal(dm.getNextFreeDimId(), 2);
});

test('ticket limits, entity binding and chunk reorder/eviction are scoped to world and owner', () => {
  const world = {}, seen = [];
  const manager = new life.ForgeChunkManager({ modId: mod => mod, maxTickets: () => 1, maxDepth: () => 2, newTag: () => ({}), unforce: (_, chunk) => seen.push(chunk.x) });
  manager.loadWorld(world); manager.setForcedChunkLoadingCallback('demo', {});
  const ticket = manager.requestTicket('demo', world, 'ENTITY');
  assert.equal(manager.requestTicket('demo', world, 'NORMAL'), null);
  const chunk = x => ({ x, z: 0 });
  assert.throws(() => manager.forceChunk(ticket, chunk(1)), /bound/);
  ticket.bindEntity({}); manager.forceChunk(ticket, chunk(1)); manager.forceChunk(ticket, chunk(2)); manager.reorderChunk(ticket, chunk(1)); manager.forceChunk(ticket, chunk(3));
  assert.deepEqual([...manager.getPersistentChunksFor(world).keys()], ['1,0','3,0']); assert.deepEqual(seen, [2]);
  manager.releaseTicket(ticket); assert.equal(manager.ticketCountAvailableFor('demo', world), 1);
});

test('internal entity replacement cancels original; collision and shear contracts preserve null and denial', () => {
  const seen = [], replacement = {}, world = { spawnEntity: entity => seen.push(entity) };
  const entity = { setDead: () => seen.push('dead'), getItem: () => ({ getItem: () => ({ hasCustomEntity: () => true, createEntity: () => replacement }) }) };
  new game.ForgeInternalHandler({ tickets: { loadEntity: () => seen.push('load') }, isExactItemEntity: () => true })
    .onEntityJoinWorld({ getWorld: () => world, getEntity: () => entity, setCanceled: value => seen.push(value) });
  assert.deepEqual(seen, ['load','dead',true,replacement]);
  assert.equal(game.IMinecartCollisionHandler.collisionBox({ getCollisionBox: () => null }, {}, {}, () => 'fallback'), null);
  assert.deepEqual(game.IShearable.shear({ isShearable: () => false }, null, world, null, 0), []);
  const armor = new game.ISpecialArmor.ArmorProperties(2, .5, 10);
  assert.ok(armor.compareTo(new game.ISpecialArmor.ArmorProperties(1, .5, 10)) < 0);
  assert.notEqual(armor.copy(), armor);
  assert.equal(game.ISpecialArmor.properties({}, entity, {}, { isUnblockable: () => true }, 4, 0), null);
});

test('config annotation sync loads each backing file once and tracks resolved classes', () => {
  const steps = [], config = { load: () => steps.push('load'), save: () => steps.push('save') };
  const manager = new game.ConfigManager({ config: path => (steps.push(path), config), resolveClass: name => name, sync: (...args) => steps.push(args.slice(2)) });
  manager.loadData({ getAll: () => [{ getAnnotationInfo: () => new Map([['modid', 'mod']]), getClassName: () => 'example.Settings' }] });
  manager.sync('mod', 'OTHER'); assert.equal(manager.hasConfigForMod('mod'), false);
  manager.load('mod','INSTANCE'); manager.sync('mod','INSTANCE');
  assert.deepEqual(manager.getModConfigClasses('mod'), ['example.Settings']);
  assert.deepEqual(steps, ['mod.cfg','load',['general',true],'save',['general',true],'save']);
});

test('default capability storage round-trips energy and sparse item slots', () => {
  const register = (_, storage, factory) => ({ storage, factory });
  const energy = new game.CapabilityEnergy({ register, intTag: value => ({ value }), readIntTag: tag => tag.value }).register();
  const battery = energy.factory(); energy.storage.readNBT(null, battery, null, { value: 400 });
  assert.deepEqual(energy.storage.writeNBT(null, battery), { value: 400 });
  assert.throws(() => energy.storage.readNBT(null, {}, null, {}), /default/);
  const cap = new life.CapabilityItemHandler({ register, newList: () => [], newTag: () => ({ setInteger(key, v) { this[key] = v; }, getInteger(key) { return this[key]; } }), append: (list, value) => list.push(value), tags: list => list, readStack: tag => tag.id }).register();
  const list = cap.storage.writeNBT(null, { getSlots: () => 2, getStackInSlot: index => ({ isEmpty: () => index === 0, writeToNBT: tag => Object.assign(tag, { id: 'stone' }) }) });
  const restored = []; cap.storage.readNBT(null, { getSlots: () => 2, setStackInSlot: (...args) => restored.push(args) }, null, list);
  assert.deepEqual(restored, [[1,'stone']]);
});

const fluid = (type, amount) => ({ type, amount, copy() { return fluid(this.type, this.amount); }, isFluidEqual(other) { return other?.type === type; } });
test('fluid transfer simulates first, bounds the drain and preserves stack identity rules', () => {
  const seen = [];
  const source = { drain: (request, execute) => (seen.push(['drain', execute]), fluid('water', request.amount ?? request)) };
  const destination = { fill: (resource, execute) => (seen.push(['fill', execute]), Math.min(500, resource.amount)) };
  assert.equal(fluids.FluidUtil.tryFluidTransfer(destination, source, 1000, false).amount, 500);
  assert.deepEqual(seen, [['drain', false],['fill', false]]);
  assert.equal(fluids.FluidUtil.tryFluidTransfer(destination, source, fluid('water', 1000), true).amount, 500);
  assert.deepEqual(seen.slice(2), [['drain', false],['fill', false],['drain', true],['fill', true]]);
});

test('block wrappers distinguish source from flowing liquid and simulate without writing', () => {
  const material = { isSolid: () => false, isLiquid: () => true };
  const block = { getDefaultState: () => current, isReplaceable: () => false };
  const current = { getMaterial: () => material, getBlock: () => block, level: 0 };
  const writes = []; const world = { getBlockState: () => current, setBlockState: (...args) => writes.push(args) };
  const liquid = new fluids.BlockLiquidWrapper(block, world, 'pos', { level: state => state.level, stackForMaterial: (_, amount) => fluid('water', amount), flowingSource: () => 'source', air: () => 'air' });
  assert.equal(liquid.drain(1000, false).amount, 1000); assert.equal(liquid.drain(fluid('lava',1000), true), null);
  current.level = 1; assert.equal(liquid.drain(1000, true), null); assert.equal(writes.length, 0);
  liquid.fill(fluid('water',1000), true); new fluids.BlockWrapper(block, world, 'pos').fill(fluid('water',1000), true);
  assert.deepEqual(writes, [['pos','source',11],['pos',current,11]]);
});

test('universal buckets enumerate registered fluids; wrapper consumes only whole buckets', () => {
  const stack = contents => ({ contents, getCount: () => 1, isEmpty: () => false });
  const host = { emptyBucket: () => stack(null), newBucketStack: () => stack(null), readFluid: s => s.contents, writeFluid: (s,f) => { s.contents = f; },
    fluidStack: fluid, bucketFluids: () => ['water','lava'], inCreativeTab: () => true, contents: s => s.contents, canBucket: r => r.type === 'water', filledBucket: stack };
  const universal = new fluids.UniversalBucket(host), items = [];
  universal.getSubItems({}, items); assert.deepEqual(items.map(i => i.contents.type), ['water','lava']);
  const wrapper = universal.initCapabilities(host.emptyBucket());
  assert.equal(wrapper.fill(fluid('water', 999), true), 0); assert.equal(wrapper.fill(fluid('water', 1000), false), 1000); assert.equal(wrapper.getFluid(), null);
  wrapper.fill(fluid('water', 1000), true); assert.equal(wrapper.drain(999, true), null); assert.equal(wrapper.drain(1000, true).type, 'water'); assert.equal(wrapper.getFluid(), null);
});

test('extended block state preserves unlisted values across listed changes and returns canonical state when cleared', () => {
  const clean = [{ getValue: () => 0 }, { getValue: () => 1 }];
  for (const base of clean) base.withProperty = (_, value) => clean[value];
  const property = { isValid: value => Array.isArray(value) }, listed = {};
  const container = new state.ExtendedBlockState({}, [listed], [property]);
  const original = container.state(clean[0]); const data = [];
  const changed = original.withProperty(property, data).withProperty(listed, 1);
  assert.equal(changed.getValue(property), data); assert.equal(changed.getValue(listed), 1); assert.equal(original.getValue(property), null);
  assert.equal(changed.withProperty(property, null), container.state(clean[1]));
  assert.throws(() => changed.withProperty(property, 'no'), /Invalid/);
});

test('object holders refresh from registry without writing dummied entries', () => {
  const field = { isStatic: true, isFinal: true, type: 'item' }, output = [];
  const registry = new state.ObjectHolderRegistry({ readDeclarations: table => table, registryFor: () => ({ containsKey: () => true, isDummied: key => key === 'demo:absent', getValue: key => key }), writeStatic: (_, value) => output.push(value) });
  registry.findObjectHolders([{ field, owner: 'demo', name: 'present' }, { field: { ...field }, owner: 'demo', name: 'absent' }]);
  assert.equal(registry.applyObjectHolders(), 1); assert.deepEqual(output, ['demo:present']);
});

test('clip lookup and per-instance animation polling preserve event windows', () => {
  const seen = [], instance = {};
  const clip = state.Clips.getModelClipNode('demo:model','walk',{ getModelOrMissing: () => ({ getClip: () => ({ apply: joint => joint, pastEvents: (from,to) => [`${from}:${to}`] }) }) });
  const handler = new life.IEventHandler({ handleEvents: (_,time,events) => seen.push([time,events]) });
  handler.poll(instance,clip,2); handler.poll(instance,clip,3); assert.throws(() => handler.poll(instance,clip,1), /backwards/);
  handler.reset(instance); handler.poll(instance,clip,1);
  assert.deepEqual(seen, [[2,['0:2']],[3,['2:3']],[1,['0:1']]]);
});

test('world generators share a reproducible chunk seed; fuel hooks and selectors compose', () => {
  const steps = [];
  const generators = new loader.IWorldGenerator({ random: () => ({ nextLong: () => 24n, setSeed: seed => steps.push(seed) }) });
  generators.register({ generate: () => steps.push('later') }, 5); generators.register({ generate: () => steps.push('first') }, -1);
  generators.generate(1n,-2,3,{},null,null); assert.deepEqual(steps,[2n,'first',2n,'later']);
  const fuel = new loader.IFuelHandler(); fuel.register({ getBurnTime: () => 2 }); fuel.register({ getBurnTime: () => 8 }); assert.equal(fuel.getBurnTime({}), 8);
  const selector = new loader.IEntitySelectorFactory(); selector.register({ createPredicates: args => [value => value > args.min] }); selector.register({ createPredicates: () => [value => value % 2 === 0] });
  assert.deepEqual(selector.select([1,2,3,4], { min: 1 }, 'e'), [2,4]);
});

test('config GUI categories, clipped list rows and double-clicks are deterministic', () => {
  const seen = [];
  const gui = new loader.IModGuiFactory({ initialize: mc => seen.push(mc), hasConfigGui: () => true, createConfigGui: parent => ({ parent }), runtimeGuiCategories: () => [{ parent: 'Mods', child: 'Demo' }, { parent: 'Help', child: 'Docs' }] }, 'client');
  assert.deepEqual([...gui.runtimeGuiCategories().keys()], ['Help','Mods']); assert.deepEqual(gui.createConfigGui('root'), { parent: 'root' });
  const list = new life.GuiScrollingList({ getSize: () => 5, elementClicked: (...args) => seen.push(args), drawBackground() {}, isSelected: () => false, drawSlot: index => seen.push(index) }, { left: 0, top: 0, bottom: 20, width: 20, entryHeight: 10 }, { clip: (_l,_t,_w,_h,draw) => draw() });
  list.scrollBy(10); list.drawScreen(); list.click(5, 5, 100); list.click(5, 5, 200);
  assert.deepEqual(seen, ['client',1,2,[1,false],[1,true]]);
});

test('event factory returns Forge cancellation/result values and loader diagnostics use host sinks', () => {
  const events = [];
  const factory = new life.ForgeEventFactory({ create: (name,args) => ({ name, args, getMaxPackSize: () => 5, getResult: () => 'ALLOW' }), post: event => (events.push(event), event.name.endsWith('BreakSpeed')) });
  assert.equal(factory.getBreakSpeed('player','state',2,'pos'), -1); assert.equal(factory.getMaxSpawnPackSize('entity'), 5);
  assert.deepEqual(events.map(e => e.name), ['PlayerEvent$BreakSpeed','LivingPackSizeEvent']);
  const output = []; new loader.FMLLog({ warn: message => output.push(message) }).bigWarning('warning'); assert.equal(output[1], '* warning');
  const crash = new loader.ICrashCallable(); crash.register({ getLabel: () => 'Forge', call: () => 'detail' });
  crash.enhance({ addDetail: (label, detail) => output.push(label, detail.call()) }); assert.deepEqual(output.slice(-2), ['Forge','detail']);
  assert.equal(new loader.MCPDummyContainer({ modId: 'mcp' }).canBeDisabled(), 'YES');
  const minecraft = new loader.MinecraftDummyContainer('1.12.2', { parseRange: v => v, side: 'SERVER' });
  assert.equal(minecraft.getStaticVersionRange(), '[1.12.2]'); assert.equal(minecraft.getSigningCertificate(), null);
});
