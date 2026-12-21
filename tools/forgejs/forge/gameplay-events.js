'use strict';

// Forge 1.12.x event contracts. These payloads can be constructed and posted;
// native engine hook installation is separate from the event definitions.
const { JavaThrowable } = require('./java-lang');
const { JavaList } = require('./jdk');
const { ImmutableList, ImmutableSet } = require('./immutable-collections');
const WORLD = 'net.minecraftforge.event.world.';
const LIVING = 'net.minecraftforge.event.entity.living.';
const ROOT = 'net.minecraftforge.fml.common.eventhandler.Event';
const ENTITY = 'net.minecraftforge.event.entity.EntityEvent';
const specs = Object.create(null);
const enums = Object.create(null);
const ref = name => 'L' + name.replace(/\./g, '/') + ';';
const mc = name => ref('net.minecraft.' + name);
const W = mc('world.World'), C = mc('world.chunk.Chunk'), P = mc('util.math.BlockPos');
const S = mc('block.state.IBlockState'), E = mc('entity.Entity'), L = mc('entity.EntityLivingBase');
const LIST = 'Ljava/util/List;', Z = 'Z', I = 'I', F = 'F';
const block = [W, P, S];
const fields = entries => function (args) {
  for (let i = 0; i < entries.length; i++) this[entries[i]] = args[i];
};
const get = (name, key) => ({ [name]() { return this[key]; } });
const set = (name, key, coerce = value => value) => ({ [name](value) { this[key] = coerce(value); } });
const descriptor = args => '(' + args.join('') + ')V';
function define(name, parent, args, initialize, methods = {}, flags = {}) {
  specs[name] = { parent, constructors: { [descriptor(args)]: initialize }, methods, ...flags };
  return name;
}
function same(name, parent, flags = {}) {
  const spec = specs[parent];
  specs[name] = { parent, constructors: spec.constructors, methods: {}, ...flags };
}
function overload(name, args, initialize) {
  specs[name].constructors[descriptor(args)] = initialize;
}
function initializeParent(ctx, name, target, types, values) {
  specs[name].constructors[descriptor(types)].call(target, values, ctx);
}
const world = define(WORLD + 'WorldEvent', ROOT, [W], fields(['world']), get('getWorld', 'world'));
for (const leaf of ['Load', 'Unload', 'Save']) same(world + '$' + leaf, world);
define(world + '$PotentialSpawns', world, [W, mc('entity.EnumCreatureType'), P, LIST], function ([w, type, pos, old], ctx) {
  Object.assign(this, { world: w, type, pos, list: new JavaList(old == null ? [] : [...ctx.items(old)]) });
}, { ...get('getType', 'type'), ...get('getPos', 'pos'), ...get('getList', 'list') }, { cancelable: true });
define(world + '$CreateSpawnPosition', world, [W, mc('world.WorldSettings')], fields(['world', 'settings']), get('getSettings', 'settings'), { cancelable: true });
const chunk = define(WORLD + 'ChunkEvent', world, [C], function ([value], ctx) {
  this.chunk = value;
  this.world = ctx.call(value, 'net.minecraft.world.chunk.Chunk', 'func_177412_p', '()' + W);
}, get('getChunk', 'chunk'));
for (const leaf of ['Load', 'Unload']) same(chunk + '$' + leaf, chunk);
const data = define(WORLD + 'ChunkDataEvent', chunk, [C, mc('nbt.NBTTagCompound')], function ([value, nbt], ctx) {
  initializeParent(ctx, chunk, this, [C], [value]);
  this.data = nbt;
}, get('getData', 'data'));
for (const leaf of ['Load', 'Save']) same(data + '$' + leaf, data);
const chunkPos = mc('util.math.ChunkPos'), playerMP = mc('entity.player.EntityPlayerMP');
const watch = define(WORLD + 'ChunkWatchEvent', ROOT, [chunkPos, playerMP], function ([pos, player]) {
  Object.assign(this, { chunk: pos, player, chunkInstance: null });
}, { ...get('getChunk', 'chunk'), ...get('getPlayer', 'player'), ...get('getChunkInstance', 'chunkInstance') });
overload(watch, [C, playerMP], function ([value, player], ctx) {
  Object.assign(this, { chunk: ctx.call(value, 'net.minecraft.world.chunk.Chunk', 'func_76632_l', '()' + chunkPos), player, chunkInstance: value });
});
for (const leaf of ['Watch', 'UnWatch']) same(watch + '$' + leaf, watch);
const explosion = define(WORLD + 'ExplosionEvent', ROOT, [W, mc('world.Explosion')], fields(['world', 'explosion']), {
  ...get('getWorld', 'world'), ...get('getExplosion', 'explosion')
});
same(explosion + '$Start', explosion, { cancelable: true });
define(explosion + '$Detonate', explosion, [W, mc('world.Explosion'), LIST], function (args, ctx) {
  fields(['world', 'explosion', 'entities']).call(this, args);
  Object.defineProperty(this, 'getAffectedBlocks', { value: () => ctx.call(this.explosion, 'net.minecraft.world.Explosion', 'func_180343_e', '()' + LIST), configurable: true });
}, get('getAffectedEntities', 'entities'));
define(WORLD + 'GetCollisionBoxesEvent', world, [W, E, mc('util.math.AxisAlignedBB'), LIST], fields(['world', 'entity', 'aabb', 'boxes']), {
  ...get('getEntity', 'entity'), ...get('getAabb', 'aabb'), ...get('getCollisionBoxesList', 'boxes')
});
const blocks = define(WORLD + 'BlockEvent', ROOT, block, fields(['world', 'pos', 'state']), {
  ...get('getWorld', 'world'), ...get('getPos', 'pos'), ...get('getState', 'state')
});
const player = mc('entity.player.EntityPlayer');
define(blocks + '$HarvestDropsEvent', blocks, [...block, I, F, LIST, player, Z],
  fields(['world', 'pos', 'state', 'fortune', 'chance', 'drops', 'harvester', 'silk']), {
    ...get('getFortuneLevel', 'fortune'), ...get('getDrops', 'drops'), ...get('isSilkTouching', 'silk'),
    ...get('getDropChance', 'chance'), ...set('setDropChance', 'chance', Math.fround), ...get('getHarvester', 'harvester')
  });
define(blocks + '$NeighborNotifyEvent', blocks, [...block, 'Ljava/util/EnumSet;', Z], fields(['world', 'pos', 'state', 'sides', 'force']), {
  ...get('getNotifiedSides', 'sides'), ...get('getForceRedstoneUpdate', 'force')
}, { cancelable: true });
/* BreakEvent: ForgeHooks.onBlockBreakEvent posts it before the block is
 * removed; exp arrives precomputed (the block's getExpDrop with the held
 * tool's Fortune) and a listener may rewrite it or cancel the break. */
define(blocks + '$BreakEvent', blocks, [...block, player, I], fields(['world', 'pos', 'state', 'entity', 'exp']), {
  ...get('getEntityPlayer', 'entity'), ...get('getExpToDrop', 'exp'), ...set('setExpToDrop', 'exp', value => value | 0)
}, { cancelable: true });
same(blocks + '$CreateFluidSourceEvent', blocks, { hasResult: true });
define(blocks + '$FluidPlaceBlockEvent', blocks, [W, P, P, S], function ([w, pos, liquidPos, state], ctx) {
  Object.assign(this, { world: w, pos, liquidPos, state, newState: state,
    original: ctx.call(w, 'net.minecraft.world.World', 'func_180495_p', '(' + P + ')' + S, [pos]) });
}, { ...get('getLiquidPos', 'liquidPos'), ...get('getNewState', 'newState'), ...set('setNewState', 'newState'), ...get('getOriginalState', 'original') }, { cancelable: true });
const crop = blocks + '$CropGrowEvent';
same(crop, blocks);
same(crop + '$Pre', crop, { hasResult: true });
define(crop + '$Post', crop, [W, P, S, S], fields(['world', 'pos', 'original', 'state']), get('getOriginalState', 'original'));
define(blocks + '$FarmlandTrampleEvent', blocks, [...block, F, E], fields(['world', 'pos', 'state', 'distance', 'entity']), {
  ...get('getEntity', 'entity'), ...get('getFallDistance', 'distance')
}, { cancelable: true });
define(blocks + '$PortalSpawnEvent', blocks, [...block, mc('block.BlockPortal$Size')],
  fields(['world', 'pos', 'state', 'size']), get('getPortalSize', 'size'), { cancelable: true });
const snapshot = ref('net.minecraftforge.common.util.BlockSnapshot'), hand = mc('util.EnumHand');
const place = define(blocks + '$EntityPlaceEvent', blocks, [snapshot, S, E], function ([value, against, entity], ctx) {
  const query = (name, result) => ctx.call(value, 'net.minecraftforge.common.util.BlockSnapshot', name, '()' + result);
  const state = query(ctx.isInstance(entity, 'net.minecraft.entity.player.EntityPlayer') ? 'getCurrentBlock' : 'getReplacedBlock', S);
  Object.assign(this, { world: query('getWorld', W), pos: query('getPos', P), state, against, entity, snapshot: value });
}, { ...get('getEntity', 'entity'), ...get('getBlockSnapshot', 'snapshot'), ...get('getPlacedBlock', 'state'), ...get('getPlacedAgainst', 'against') }, { cancelable: true });
const playerPlace = define(blocks + '$PlaceEvent', place, [snapshot, S, player, hand], function ([value, against, entity, usedHand], ctx) {
  initializeParent(ctx, place, this, [snapshot, S, E], [value, against, entity]);
  this.hand = usedHand;
  Object.defineProperty(this, 'getItemInHand', { value: () => ctx.call(entity, 'net.minecraft.entity.player.EntityPlayer', 'func_184586_b', '(' + hand + ')' + mc('item.ItemStack'), [this.hand]), configurable: true });
}, { ...get('getPlayer', 'entity'), ...get('getHand', 'hand') }, { cancelable: true });
for (const [leaf, parent, params] of [['EntityMultiPlaceEvent', place, [S, E]], ['MultiPlaceEvent', playerPlace, [S, player, hand]]]) {
  define(blocks + '$' + leaf, parent, [LIST, ...params], function ([values, ...rest], ctx) {
    const list = [...ctx.items(values)];
    if (!list.length) throw new JavaThrowable('java.lang.IndexOutOfBoundsException');
    initializeParent(ctx, parent, this, [snapshot, ...params], [list[0], ...rest]);
    this.snapshots = new ImmutableList(list);
  }, get('getReplacedBlockSnapshots', 'snapshots'), { cancelable: true });
}

const note = WORLD + 'NoteBlockEvent';
function defineNamedEnum(owner, names) {
  return enums[owner] = Object.fromEntries(names.split(' ').map((name, ordinal) => [name, Object.freeze({
    $javaClass: owner, $enumName: name, $ordinal: ordinal,
    name: () => name, ordinal: () => ordinal, toString: () => name
  })]));
}
const defineEnum = (leaf, names) => defineNamedEnum(note + '$' + leaf, names);
const notes = Object.values(defineEnum('Note', 'F_SHARP G G_SHARP A A_SHARP B C C_SHARP D D_SHARP E F'));
const octaves = defineEnum('Octave', 'LOW MID HIGH');
const instruments = Object.values(defineEnum('Instrument', 'PIANO BASSDRUM SNARE CLICKS BASSGUITAR FLUTE BELL GUITAR CHIME XYLOPHONE'));
const noteFrom = id => {
  if (id % 12 < 0) throw new JavaThrowable('java.lang.ArrayIndexOutOfBoundsException');
  return notes[id % 12];
};
const octaveFrom = id => id < 12 ? octaves.LOW : id === 24 ? octaves.HIGH : octaves.MID;
define(note, blocks, [...block, I], fields(['world', 'pos', 'state', 'noteId']), {
  getNote() { return noteFrom(this.noteId); }, getOctave() { return octaveFrom(this.noteId); },
  ...get('getVanillaNoteId', 'noteId'),
  setNote(pitch, octave) {
    if (octave === octaves.HIGH && pitch !== notes[0]) throw new JavaThrowable('java.lang.IllegalArgumentException', 'High octave requires F-sharp');
    if (pitch == null || octave == null) throw new JavaThrowable('java.lang.NullPointerException');
    this.noteId = pitch.$ordinal + octave.$ordinal * 12;
  }
});
define(note + '$Play', note, [...block, I, I], function ([w, pos, state, id, instrument]) {
  Object.assign(this, { world: w, pos, state, noteId: id, instrument: instruments[instrument] ?? instruments[0] });
}, { ...get('getInstrument', 'instrument'), ...set('setInstrument', 'instrument') }, { cancelable: true });
define(note + '$Change', note, [...block, I, I], function ([w, pos, state, old, id]) {
  Object.assign(this, { world: w, pos, state, noteId: id, oldNote: noteFrom(old), oldOctave: octaveFrom(old) });
}, { ...get('getOldNote', 'oldNote'), ...get('getOldOctave', 'oldOctave') }, { cancelable: true });

define(ENTITY, ROOT, [E], fields(['entity']), get('getEntity', 'entity'));
same(ENTITY + '$EntityConstructing', ENTITY);
define(ENTITY + '$CanUpdate', ENTITY, [E], function ([entity]) { Object.assign(this, { entity, canUpdate: false }); }, {
  ...get('getCanUpdate', 'canUpdate'), ...set('setCanUpdate', 'canUpdate', Boolean)
});
const coords = ['NewChunkX', 'NewChunkZ', 'OldChunkX', 'OldChunkZ'];
define(ENTITY + '$EnteringChunk', ENTITY, [E, I, I, I, I], fields(['entity', ...coords]), Object.assign({}, ...coords.map(key => ({
  ...get('get' + key, key), ...set('set' + key, key, n => n | 0)
}))));
const living = define(LIVING + 'LivingEvent', ENTITY, [L], fields(['entity']), get('getEntityLiving', 'entity'));
same(living + '$LivingUpdateEvent', living, { cancelable: true });
same(living + '$LivingJumpEvent', living);
const damageSource = mc('util.DamageSource');
for (const leaf of ['LivingAttackEvent', 'LivingDamageEvent']) {
  define(LIVING + leaf, living, [L, damageSource, F], fields(['entity', 'source', 'amount']), {
    ...get('getSource', 'source'), ...get('getAmount', 'amount'),
    ...(leaf === 'LivingDamageEvent' ? set('setAmount', 'amount', Math.fround) : {})
  }, { cancelable: true });
}
define(LIVING + 'LivingDeathEvent', living, [L, damageSource], fields(['entity', 'source']), get('getSource', 'source'), { cancelable: true });
define(LIVING + 'LivingHealEvent', living, [L, F], fields(['entity', 'amount']), {
  ...get('getAmount', 'amount'), ...set('setAmount', 'amount', Math.fround)
}, { cancelable: true });

// Forge 1.12.x event/entity/player: payloads and event-bus contracts.
const PLAYER = 'net.minecraftforge.event.entity.player.';
const playerEvent = define(PLAYER + 'PlayerEvent', living, [player], fields(['entity']), get('getEntityPlayer', 'entity'));
const stack = mc('item.ItemStack'), string = 'Ljava/lang/String;', file = 'Ljava/io/File;';
const playerSpec = (name, args, keys, methods, cancelable = false, parent = playerEvent) =>
  define(name, parent, [player, ...args], typeof keys === 'function' ? keys : fields(['entity', ...keys]), methods, { cancelable });
const playerLeaf = (name, ...args) => playerSpec(playerEvent + '$' + name, ...args);
playerLeaf('HarvestCheck', [S, Z], ['state', 'success'], {
  ...get('getTargetBlock', 'state'), ...get('canHarvest', 'success'), ...set('setCanHarvest', 'success', Boolean)
});
playerLeaf('BreakSpeed', [S, F, P], function ([entity, state, originalSpeed, pos]) {
  Object.assign(this, { entity, state, originalSpeed, newSpeed: originalSpeed, pos });
}, { ...get('getState', 'state'), ...get('getOriginalSpeed', 'originalSpeed'), ...get('getNewSpeed', 'newSpeed'),
  ...set('setNewSpeed', 'newSpeed', Math.fround), ...get('getPos', 'pos') }, true);
playerLeaf('NameFormat', [string], function ([entity, username]) {
  Object.assign(this, { entity, username, displayname: username });
}, { ...get('getUsername', 'username'), ...get('getDisplayname', 'displayname'), ...set('setDisplayname', 'displayname') });
playerLeaf('Clone', [player, Z], ['original', 'wasDeath'], { ...get('getOriginal', 'original'), ...get('isWasDeath', 'wasDeath') });
for (const name of ['StartTracking', 'StopTracking']) playerLeaf(name, [E], ['target'], get('getTarget', 'target'));
for (const name of ['LoadFromFile', 'SaveToFile']) playerLeaf(name, [file, string], function ([entity, playerDirectory, playerUUID], ctx) {
  Object.assign(this, { entity, playerDirectory, playerUUID });
  Object.defineProperty(this, 'getPlayerFile', { value: suffix => playerDirectory == null ? new ctx.File(playerUUID + '.' + suffix) : new ctx.File(playerDirectory, playerUUID + '.' + suffix) });
}, { ...get('getPlayerDirectory', 'playerDirectory'), ...get('getPlayerUUID', 'playerUUID') });
playerLeaf('Visibility', [], function ([entity]) { Object.assign(this, { entity, visibilityModifier: 1 }); }, {
  modifyVisibility(mod) { this.visibilityModifier *= mod; }, ...get('getVisibilityModifier', 'visibilityModifier')
});
const playerType = (name, ...args) => playerSpec(PLAYER + name, ...args);
playerType('AdvancementEvent', [mc('advancements.Advancement')], ['advancement'], get('getAdvancement', 'advancement'));
playerType('AttackEntityEvent', [E], ['target'], get('getTarget', 'target'), true);
playerType('ArrowLooseEvent', [stack, W, I, Z], ['bow', 'world', 'charge', 'ammo'], {
  ...get('getBow', 'bow'), ...get('getWorld', 'world'), ...get('getCharge', 'charge'), ...set('setCharge', 'charge', n => n | 0), ...get('hasAmmo', 'ammo')
}, true);
playerType('ArrowNockEvent', [stack, hand, W, Z], function (args) {
  fields(['entity', 'bow', 'hand', 'world', 'ammo']).call(this, args);
  this.action = null;
}, { ...get('getBow', 'bow'), ...get('getWorld', 'world'), ...get('getHand', 'hand'), ...get('hasAmmo', 'ammo'),
  ...get('getAction', 'action'), ...set('setAction', 'action') });
playerType('PlayerDestroyItemEvent', [stack, hand], ['original', 'hand'], { ...get('getOriginal', 'original'), ...get('getHand', 'hand') });
playerType('PlayerPickupXpEvent', [mc('entity.item.EntityXPOrb')], ['orb'], get('getOrb', 'orb'), true);
playerType('PlayerSetSpawnEvent', [P, Z], ['spawn', 'forced'], { ...get('getNewSpawn', 'spawn'), ...get('isForced', 'forced') }, true);
playerType('PlayerFlyableFallEvent', [F, F], ['distance', 'multiplier'], {
  ...get('getDistance', 'distance'), ...set('setDistance', 'distance', Math.fround), ...get('getMultiplier', 'multiplier'),
  ...set('setMultiplier', 'multiplier', Math.fround)
});
const container = playerType('PlayerContainerEvent', [mc('inventory.Container')], ['container'], get('getContainer', 'container'));
for (const name of ['Open', 'Close']) same(container + '$' + name, container);
define(PLAYER + 'ItemTooltipEvent', playerEvent, [stack, player, LIST, mc('client.util.ITooltipFlag')],
  fields(['itemStack', 'entity', 'toolTip', 'flags']), { ...get('getItemStack', 'itemStack'), ...get('getFlags', 'flags'), ...get('getToolTip', 'toolTip') });

// Additional Forge 1.12.x gameplay event contracts (no new engine hooks).
const ENTITY_NS = 'net.minecraftforge.event.entity.';
const DOUBLE = 'D', ray = mc('util.math.RayTraceResult');
const toInt = n => n | 0;
function accessors(entries) {
  return Object.assign({}, ...Object.entries(entries).map(([name, key]) => get(name, key)));
}
function mutable(entries) {
  return Object.assign({}, ...Object.entries(entries).map(([name, [key, coerce]]) => set(name, key, coerce)));
}
function payload(name, parent, args, keys, getters, flags = {}, setters = {}) {
  return define(name, parent, args, typeof keys === 'function' ? keys : fields(keys),
    { ...accessors(getters), ...mutable(setters) }, flags);
}
const cancel = { cancelable: true }, result = { hasResult: true };
const en = (name, ...args) => payload(ENTITY_NS + name, ENTITY, ...args);
en('EntityJoinWorldEvent', [E, W], ['entity', 'world'], { getWorld: 'world' }, cancel);
same(ENTITY_NS + 'EntityMobGriefingEvent', ENTITY, result);
define(ENTITY_NS + 'EntityMountEvent', ENTITY, [E, E, W, Z], fields(['entity', 'mounted', 'world', 'mounting']), {
  ...accessors({ getEntityMounting: 'entity', getEntityBeingMounted: 'mounted', getWorldObj: 'world', isMounting: 'mounting' }),
  isDismounting() { return !this.mounting; }
}, cancel);
en('EntityStruckByLightningEvent', [E, mc('entity.effect.EntityLightningBolt')], ['entity', 'lightning'], { getLightning: 'lightning' }, cancel);
en('EntityTravelToDimensionEvent', [E, I], ['entity', 'dimension'], { getDimension: 'dimension' }, cancel);
en('PlaySoundAtEntityEvent', [E, mc('util.SoundEvent'), mc('util.SoundCategory'), F, F], function ([entity, sound, category, volume, pitch]) {
  Object.assign(this, { entity, sound, category, defaultVolume: volume, defaultPitch: pitch, volume, pitch });
}, { getSound: 'sound', getCategory: 'category', getDefaultVolume: 'defaultVolume', getDefaultPitch: 'defaultPitch', getVolume: 'volume', getPitch: 'pitch' }, cancel,
{ setSound: ['sound'], setCategory: ['category'], setVolume: ['volume', Math.fround], setPitch: ['pitch', Math.fround] });
const impact = en('ProjectileImpactEvent', [E, ray], ['entity', 'ray'], { getRayTraceResult: 'ray' }, cancel);
for (const type of ['Arrow', 'Fireball', 'Throwable']) {
  payload(impact + '$' + type, impact, [mc('entity.projectile.Entity' + type), ray], ['entity', 'ray'], { ['get' + type]: 'entity' }, cancel);
}
en('ThrowableImpactEvent', [mc('entity.projectile.EntityThrowable'), ray], ['entity', 'ray'], { getEntityThrowable: 'entity', getRayTraceResult: 'ray' }, cancel);
const itemEntity = mc('entity.item.EntityItem');
const itemEvent = en('item.ItemEvent', [itemEntity], ['entity'], { getEntityItem: 'entity' });
payload(ENTITY_NS + 'item.ItemExpireEvent', itemEvent, [itemEntity, I], ['entity', 'extraLife'], { getExtraLife: 'extraLife' }, cancel, { setExtraLife: ['extraLife', toInt] });
payload(ENTITY_NS + 'item.ItemTossEvent', itemEvent, [itemEntity, player], ['entity', 'player'], { getPlayer: 'player' }, cancel);
const cart = mc('entity.item.EntityMinecart');
const cartEvent = en('minecart.MinecartEvent', [cart], ['entity'], { getMinecart: 'entity' });
payload(ENTITY_NS + 'minecart.MinecartCollisionEvent', cartEvent, [cart, E], ['entity', 'collider'], { getCollider: 'collider' });
payload(ENTITY_NS + 'minecart.MinecartUpdateEvent', cartEvent, [cart, P], ['entity', 'pos'], { getPos: 'pos' });
payload(ENTITY_NS + 'minecart.MinecartInteractEvent', cartEvent, [cart, player, hand], function (args, ctx) {
  fields(['entity', 'player', 'hand']).call(this, args);
  Object.defineProperty(this, 'getItem', { value: () => ctx.call(this.player, 'net.minecraft.entity.player.EntityPlayer', 'func_184586_b', '(' + hand + ')' + stack, [this.hand]) });
}, { getPlayer: 'player', getHand: 'hand' }, cancel);
const live = (name, ...args) => payload(LIVING + name, living, ...args);
live('AnimalTameEvent', [mc('entity.passive.EntityAnimal'), player], ['entity', 'tamer'], { getAnimal: 'entity', getTamer: 'tamer' }, cancel);
live('EnderTeleportEvent', [L, DOUBLE, DOUBLE, DOUBLE, F], ['entity', 'x', 'y', 'z', 'damage'],
  { getTargetX: 'x', getTargetY: 'y', getTargetZ: 'z', getAttackDamage: 'damage' }, cancel,
  { setTargetX: ['x', Number], setTargetY: ['y', Number], setTargetZ: ['z', Number], setAttackDamage: ['damage', Math.fround] });
live('LivingDestroyBlockEvent', [L, P, S], ['entity', 'pos', 'state'], { getPos: 'pos', getState: 'state' }, cancel);
live('LivingDropsEvent', [L, damageSource, LIST, I, Z], ['entity', 'source', 'drops', 'looting', 'recent'],
  { getSource: 'source', getDrops: 'drops', getLootingLevel: 'looting', isRecentlyHit: 'recent' }, cancel);
payload(PLAYER+'PlayerDropsEvent',LIVING+'LivingDropsEvent',[player,damageSource,LIST,Z],function ([entity,source,drops,recent],ctx) {
  const killer=ctx.call(source,'net.minecraft.util.DamageSource','func_76346_g','()'+E);
  const looting=ctx.call(undefined,'net.minecraftforge.common.ForgeHooks','getLootingLevel','('+E+E+damageSource+')I',[entity,killer,source]);
  Object.assign(this,{entity,source,drops,recent,looting});
},{getEntityPlayer:'entity'},cancel);
const use = live('LivingEntityUseItemEvent', [L, stack, I], ['entity', 'item', 'duration'], { getItem: 'item', getDuration: 'duration' }, {}, { setDuration: ['duration', toInt] });
for (const leaf of ['Start', 'Tick', 'Stop']) same(use + '$' + leaf, use, cancel);
payload(use + '$Finish', use, [L, stack, I, stack], ['entity', 'item', 'duration', 'resultStack'], { getResultStack: 'resultStack' }, {}, { setResultStack: ['resultStack'] });
live('LivingEquipmentChangeEvent', [L, mc('inventory.EntityEquipmentSlot'), stack, stack], ['entity', 'slot', 'from', 'to'], { getSlot: 'slot', getFrom: 'from', getTo: 'to' });
live('LivingExperienceDropEvent', [L, player, I], function ([entity, attacker, original]) {
  Object.assign(this, { entity, attacker, original, dropped: original });
}, { getAttackingPlayer: 'attacker', getOriginalExperience: 'original', getDroppedExperience: 'dropped' }, cancel, { setDroppedExperience: ['dropped', toInt] });
live('LivingFallEvent', [L, F, F], ['entity', 'distance', 'damageMultiplier'], { getDistance: 'distance', getDamageMultiplier: 'damageMultiplier' }, cancel,
  { setDistance: ['distance', Math.fround], setDamageMultiplier: ['damageMultiplier', Math.fround] });
live('LivingHurtEvent', [L, damageSource, F], ['entity', 'source', 'amount'], { getSource: 'source', getAmount: 'amount' }, cancel, { setAmount: ['amount', Math.fround] });
const knockFields = { Attacker: [null], Strength: [Math.fround], RatioX: [Number], RatioZ: [Number] };
live('LivingKnockBackEvent', [L, E, F, DOUBLE, DOUBLE], function ([entity, ...values]) {
  this.entity = entity;
  Object.keys(knockFields).forEach((name, i) => { this[name] = this['original' + name] = values[i]; });
}, Object.fromEntries(Object.keys(knockFields).flatMap(name => [['get' + name, name], ['getOriginal' + name, 'original' + name]])), cancel,
Object.fromEntries(Object.entries(knockFields).map(([name, [coerce]]) => ['set' + name, [name, coerce || undefined]])));
live('LivingPackSizeEvent', [mc('entity.EntityLiving')], function ([entity]) { Object.assign(this, { entity, maxPackSize: 0 }); },
  { getMaxPackSize: 'maxPackSize' }, result, { setMaxPackSize: ['maxPackSize', toInt] });
live('LivingSetAttackTargetEvent', [L, L], ['entity', 'target'], { getTarget: 'target' });
live('LootingLevelEvent', [L, damageSource, I], ['entity', 'source', 'looting'], { getDamageSource: 'source', getLootingLevel: 'looting' }, {}, { setLootingLevel: ['looting', toInt] });
live('PotionColorCalculationEvent', [L, I, Z, 'Ljava/util/Collection;'], ['entity', 'color', 'hidden', 'effects'],
  { getColor: 'color', areParticlesHidden: 'hidden', getEffects: 'effects' }, {}, { setColor: ['color', toInt], shouldHideParticles: ['hidden', Boolean] });
const zombie = mc('entity.monster.EntityZombie');
const zombieEvent = en('living.ZombieEvent', [zombie], ['entity'], { getSummoner: 'entity' });
payload(zombieEvent + '$SummonAidEvent', zombieEvent, [zombie, W, I, I, I, L, DOUBLE], function (args) {
  fields(['entity', 'world', 'x', 'y', 'z', 'attacker', 'chance']).call(this, args);
  this.aid = null;
}, { getWorld: 'world', getX: 'x', getY: 'y', getZ: 'z', getAttacker: 'attacker', getSummonChance: 'chance', getCustomSummonedAid: 'aid' }, result,
{ setCustomSummonedAid: ['aid'] });
payload('net.minecraftforge.event.CommandEvent', ROOT, [mc('command.ICommand'), mc('command.ICommandSender'), '[' + string], function (args) {
  fields(['command', 'sender', 'parameters']).call(this, args);
  this.exception = null;
}, { getCommand: 'command', getSender: 'sender', getParameters: 'parameters', getException: 'exception' }, cancel,
{ setParameters: ['parameters'], setException: ['exception'] });
payload('net.minecraftforge.event.enchanting.EnchantmentLevelSetEvent', ROOT, [W, P, I, I, stack, I], function ([world, pos, row, power, item, level]) {
  Object.assign(this, { world, pos, row, power, item, originalLevel: level, level });
}, { getWorld: 'world', getPos: 'pos', getEnchantRow: 'row', getPower: 'power', getItem: 'item', getOriginalLevel: 'originalLevel', getLevel: 'level' }, {}, { setLevel: ['level', toInt] });

// Rendering, player interactions, brewing and terrain event payloads.
const CLIENT = 'net.minecraftforge.client.event.';
const clientEvent = (name, ...args) => payload(CLIENT + name, ROOT, ...args);
const textComponent = mc('util.text.ITextComponent');
const profile = 'com.mojang.authlib.GameProfile';
payload('net.minecraftforge.event.ServerChatEvent', ROOT, [playerMP, string, textComponent], function ([player, message, component], ctx) {
  const gameProfile = ctx.call(player, 'net.minecraft.entity.player.EntityPlayer', 'func_146103_bH', '()' + ref(profile));
  const username = ctx.call(gameProfile, profile, 'getName', '()' + string);
  Object.assign(this, { player, message, component, username });
}, { getPlayer: 'player', getMessage: 'message', getComponent: 'component', getUsername: 'username' }, cancel, { setComponent: ['component'] });
const renderGlobal = mc('client.renderer.RenderGlobal');
const boxType = mc('util.math.AxisAlignedBB');
clientEvent('ClientChatEvent', [string], function ([message]) {
  Object.assign(this, { message: message ?? '', original: message ?? '' });
}, { getMessage: 'message', getOriginalMessage: 'original' }, cancel, { setMessage: ['message', value => value ?? ''] });
clientEvent('ClientChatReceivedEvent', [mc('util.text.ChatType'), textComponent], ['type', 'message'],
  { getType: 'type', getMessage: 'message' }, cancel, { setMessage: ['message'] });
const colorHandler = clientEvent('ColorHandlerEvent', [], [], {});
const blockColors = mc('client.renderer.color.BlockColors');
payload(colorHandler + '$Block', colorHandler, [blockColors], ['blockColors'], { getBlockColors: 'blockColors' });
payload(colorHandler + '$Item', colorHandler, [mc('client.renderer.color.ItemColors'), blockColors], ['itemColors', 'blockColors'],
  { getItemColors: 'itemColors', getBlockColors: 'blockColors' });
clientEvent('DrawBlockHighlightEvent', [renderGlobal, player, ray, I, F], ['context', 'player', 'target', 'subID', 'ticks'],
  { getContext: 'context', getPlayer: 'player', getTarget: 'target', getSubID: 'subID', getPartialTicks: 'ticks' }, cancel);
clientEvent('FOVUpdateEvent', [player, F], function ([entity, fov]) { Object.assign(this, { entity, fov, newfov: fov }); },
  { getEntity: 'entity', getFov: 'fov', getNewfov: 'newfov' }, {}, { setNewfov: ['newfov', Math.fround] });
clientEvent('GuiOpenEvent', [mc('client.gui.GuiScreen')], ['gui'], { getGui: 'gui' }, cancel, { setGui: ['gui'] });
payload(CLIENT + 'InputUpdateEvent', playerEvent, [player, mc('util.MovementInput')], ['entity', 'input'], { getMovementInput: 'input' });
clientEvent('ModelBakeEvent', [mc('client.renderer.block.model.ModelManager'), mc('util.registry.IRegistry'), ref('net.minecraftforge.client.model.ModelLoader')],
  ['manager', 'registry', 'loader'], { getModelManager: 'manager', getModelRegistry: 'registry', getModelLoader: 'loader' });
payload(CLIENT + 'PlayerSPPushOutOfBlocksEvent', playerEvent, [player, boxType], ['entity', 'box'],
  { getEntityBoundingBox: 'box' }, cancel, { setEntityBoundingBox: ['box'] });
const overlay = CLIENT + 'RenderBlockOverlayEvent', overlayType = ref(overlay + '$OverlayType');
defineNamedEnum(overlay + '$OverlayType', 'FIRE BLOCK WATER');
const overlayArgs = [player, F, overlayType, S, P];
payload(overlay, ROOT, overlayArgs, ['player', 'ticks', 'overlay', 'state', 'pos'],
  { getPlayer: 'player', getRenderPartialTicks: 'ticks', getOverlayType: 'overlay', getBlockForOverlay: 'state', getBlockPos: 'pos' }, cancel);
overload(overlay, [player, F, overlayType, mc('block.Block'), I, I, I], function ([p, ticks, type, block, x, y, z], ctx) {
  const state = ctx.call(block, 'net.minecraft.block.Block', 'func_176223_P', '()' + S);
  initializeParent(ctx, overlay, this, overlayArgs, [p, ticks, type, state, ctx.create('net.minecraft.util.math.BlockPos', '(III)V', [x, y, z])]);
});
clientEvent('RenderHandEvent', [renderGlobal, F, I], ['context', 'ticks', 'pass'], { getContext: 'context', getPartialTicks: 'ticks', getRenderPass: 'pass' }, cancel);
clientEvent('RenderItemInFrameEvent', [mc('entity.item.EntityItemFrame'), mc('client.renderer.entity.RenderItemFrame')], function ([frame, renderer], ctx) {
  Object.assign(this, { frame, renderer, item: ctx.call(frame, 'net.minecraft.entity.item.EntityItemFrame', 'func_82335_i', '()' + stack) });
}, { getItem: 'item', getEntityItemFrame: 'frame', getRenderer: 'renderer' }, cancel);
const renderCoords = [DOUBLE, DOUBLE, DOUBLE];
const renderGet = { getRenderer: 'renderer', getPartialRenderTick: 'tick', getX: 'x', getY: 'y', getZ: 'z' };
const renderFields = fields(['entity', 'renderer', 'tick', 'x', 'y', 'z']);
const renderLivingType = mc('client.renderer.entity.RenderLivingBase');
const renderLiving = clientEvent('RenderLivingEvent', [L, renderLivingType, F, ...renderCoords], renderFields, { getEntity: 'entity', ...renderGet });
const livingLegacy = [L, renderLivingType, ...renderCoords];
overload(renderLiving, livingLegacy, function ([entity, renderer, ...coords]) { renderFields.call(this, [entity, renderer, 1, ...coords]); });
same(renderLiving + '$Pre', renderLiving, cancel);
same(renderLiving + '$Post', renderLiving);
const livingSpecials = payload(renderLiving + '$Specials', renderLiving, livingLegacy, function ([entity, renderer, ...coords]) {
  renderFields.call(this, [entity, renderer, 0, ...coords]);
}, {});
same(livingSpecials + '$Pre', livingSpecials, cancel);
same(livingSpecials + '$Post', livingSpecials);
const renderPlayerType = mc('client.renderer.entity.RenderPlayer');
const shortPlayerRender = [player, renderPlayerType, F];
const renderPlayer = payload(CLIENT + 'RenderPlayerEvent', playerEvent, [...shortPlayerRender, ...renderCoords], renderFields, renderGet);
const playerOrigin = function (args) { renderFields.call(this, [...args, 0, 0, 0]); };
for (const leaf of ['Pre', 'Post']) {
  const name = renderPlayer + '$' + leaf;
  define(name, renderPlayer, [...shortPlayerRender, ...renderCoords], renderFields, {}, leaf === 'Pre' ? cancel : {});
  overload(name, shortPlayerRender, playerOrigin);
}
const playerSpecials = payload(renderPlayer + '$Specials', renderPlayer, shortPlayerRender, playerOrigin, {});
same(playerSpecials + '$Post', playerSpecials);
payload(playerSpecials + '$Pre', playerSpecials, shortPlayerRender, function (args) {
  playerOrigin.call(this, args);
  this.helmet = this.cape = this.item = true;
}, { shouldRenderHelmet: 'helmet', shouldRenderCape: 'cape', shouldRenderItem: 'item' }, cancel,
{ setRenderHelmet: ['helmet', Boolean], setRenderCape: ['cape', Boolean], setRenderItem: ['item', Boolean] });
payload(renderPlayer + '$SetArmorModel', renderPlayer, [player, renderPlayerType, I, F, stack], function ([entity, renderer, slot, tick, item]) {
  playerOrigin.call(this, [entity, renderer, tick]);
  Object.assign(this, { slot, item, armorResult: -1 });
}, { getSlot: 'slot', getStack: 'item', getResultValue: 'armorResult' }, {}, { setResult: ['armorResult', toInt] });
clientEvent('RenderSpecificHandEvent', [hand, F, F, F, F, stack], ['hand', 'ticks', 'pitch', 'swing', 'equip', 'stack'],
  { getHand: 'hand', getPartialTicks: 'ticks', getInterpolatedPitch: 'pitch', getSwingProgress: 'swing', getEquipProgress: 'equip', getItemStack: 'stack' }, cancel);
clientEvent('RenderWorldLastEvent', [renderGlobal, F], ['context', 'ticks'], { getContext: 'context', getPartialTicks: 'ticks' });
const textureStitch = clientEvent('TextureStitchEvent', [mc('client.renderer.texture.TextureMap')], ['map'], { getMap: 'map' });
for (const leaf of ['Pre', 'Post']) same(textureStitch + '$' + leaf, textureStitch);

const actionResult = { ...cancel, ...result };
const interaction = (name, args, keys, getters, flags, setters) => payload(PLAYER + name, playerEvent, [player, ...args],
  typeof keys === 'function' ? keys : ['entity', ...keys], getters, flags, setters);
interaction('AnvilRepairEvent', [stack, stack, stack], function ([entity, left, right, output]) {
  Object.assign(this, { entity, left, right, output, chance: Math.fround(0.12) });
}, { getLeft: 'output', getRight: 'left', getOutput: 'right', getItemResult: 'output', getItemInput: 'left', getIngredientInput: 'right', getBreakChance: 'chance' },
{}, { setBreakChance: ['chance', Math.fround] });
interaction('BonemealEvent', [W, P, S, hand, stack], ['world', 'pos', 'block', 'hand', 'stack'],
  { getWorld: 'world', getPos: 'pos', getBlock: 'block', getHand: 'hand', getStack: 'stack' }, actionResult);
interaction('CriticalHitEvent', [E, F, Z], function ([entity, target, damage, vanilla]) {
  Object.assign(this, { entity, target, oldDamage: damage, damage, vanilla });
}, { getTarget: 'target', getOldDamageModifier: 'oldDamage', getDamageModifier: 'damage', isVanillaCritical: 'vanilla' }, result,
{ setDamageModifier: ['damage', Math.fround] });
interaction('EntityItemPickupEvent', [itemEntity], ['item'], { getItem: 'item' }, cancel);
/* FML gameevent PlayerEvent.ItemPickupEvent: the notice FMLCommonHandler posts
 * from firePlayerItemPickupEvent after EntityItem has shrunk its clone to the
 * amount the player actually received. Not cancelable — the pickup happened. */
const fmlGamePlayer = define('net.minecraftforge.fml.common.gameevent.PlayerEvent', ROOT, [player],
  fields(['entity']), get('getEntityPlayer', 'entity'));
payload('net.minecraftforge.fml.common.gameevent.PlayerEvent$ItemPickupEvent', fmlGamePlayer,
  [player, itemEntity, stack], ['entity', 'pickedUp', 'stack'],
  { getStack: 'stack', getOriginalEntity: 'pickedUp' }, {});
interaction('FillBucketEvent', [stack, W, ray], function ([entity, current, world, target]) {
  Object.assign(this, { entity, current, world, target, filled: null });
}, { getEmptyBucket: 'current', getWorld: 'world', getTarget: 'target', getFilledBucket: 'filled' }, actionResult, { setFilledBucket: ['filled'] });
interaction('PlayerSleepInBedEvent', [P], function ([entity, pos]) { Object.assign(this, { entity, pos, sleepResult: null }); },
  { getPos: 'pos', getResultStatus: 'sleepResult' }, {}, { setResult: ['sleepResult'] });
interaction('PlayerWakeUpEvent', [Z, Z, Z], ['wake', 'update', 'spawn'], { wakeImmediately: 'wake', updateWorld: 'update', shouldSetSpawn: 'spawn' });
for (const name of ['SleepingLocationCheckEvent', 'SleepingTimeCheckEvent']) {
  interaction(name, [P], ['location'], { getSleepingLocation: 'location' }, result);
}
interaction('UseHoeEvent', [stack, W, P], ['current', 'world', 'pos'], { getCurrent: 'current', getWorld: 'world', getPos: 'pos' }, actionResult);
const BREW = 'net.minecraftforge.event.brewing.';
payload(BREW + 'PlayerBrewedPotionEvent', playerEvent, [player, stack], ['entity', 'stack'], { getStack: 'stack' });
const potionList = mc('util.NonNullList');
const potionBrew = define(BREW + 'PotionBrewEvent', ROOT, [potionList], function ([stacks], ctx) {
  const call = (name, desc, args) => ctx.call(stacks, 'net.minecraft.util.NonNullList', name, desc, args);
  Object.defineProperties(this, {
    getItem: { value: index => index < 0 || index >= this.getLength()
      ? ctx.getStatic('net.minecraft.item.ItemStack', 'field_190927_a', stack) : call('get', '(I)Ljava/lang/Object;', [index]) },
    setItem: { value: (index, value) => { if (index < this.getLength()) call('set', '(ILjava/lang/Object;)Ljava/lang/Object;', [index, value]); } },
    getLength: { value: () => call('size', '()I') }
  });
});
same(potionBrew + '$Pre', potionBrew, cancel);
same(potionBrew + '$Post', potionBrew);

const TERRAIN = 'net.minecraftforge.event.terraingen.';
const biome = mc('world.biome.Biome'), decorator = mc('world.biome.BiomeDecorator');
const biomeEvent = payload(TERRAIN + 'BiomeEvent', ROOT, [biome], ['biome'], { getBiome: 'biome' });
payload(biomeEvent + '$CreateDecorator', biomeEvent, [biome, decorator], function ([biome, original]) {
  Object.assign(this, { biome, original, replacement: original });
}, { getOriginalBiomeDecorator: 'original', getNewBiomeDecorator: 'replacement' }, {}, { setNewBiomeDecorator: ['replacement'] });
const biomeColor = payload(biomeEvent + '$BiomeColor', biomeEvent, [biome, I], function ([biome, original]) {
  Object.assign(this, { biome, original, replacement: original });
}, { getOriginalColor: 'original', getNewColor: 'replacement' }, {}, { setNewColor: ['replacement', toInt] });
for (const type of ['Grass', 'Foliage', 'Water']) same(biomeEvent + '$Get' + type + 'Color', biomeColor);
payload(biomeEvent + '$GetVillageBlockID', biomeEvent, [biome, S], function ([biome, original]) {
  Object.assign(this, { biome, original, replacement: null });
}, { getOriginal: 'original', getReplacement: 'replacement' }, result, { setReplacement: ['replacement'] });
const gen = mc('world.gen.IChunkGenerator');
const genEvent = payload(TERRAIN + 'ChunkGeneratorEvent', ROOT, [gen], ['gen'], { getGen: 'gen', getGenerator: 'gen' });
payload(genEvent + '$ReplaceBiomeBlocks', genEvent, [gen, I, I, mc('world.chunk.ChunkPrimer'), W], ['gen', 'x', 'z', 'primer', 'world'],
  { getX: 'x', getZ: 'z', getPrimer: 'primer', getWorld: 'world' }, result);
payload(genEvent + '$InitNoiseField', genEvent, [gen, '[D', I, I, I, I, I, I], ['gen', 'noise', 'x', 'y', 'z', 'sizeX', 'sizeY', 'sizeZ'],
  { getNoisefield: 'noise', getPosX: 'x', getPosY: 'y', getPosZ: 'z', getSizeX: 'sizeX', getSizeY: 'sizeY', getSizeZ: 'sizeZ' }, result, { setNoisefield: ['noise'] });
const mapGen = TERRAIN + 'InitMapGenEvent';
defineNamedEnum(mapGen + '$EventType', 'CAVE MINESHAFT NETHER_BRIDGE NETHER_CAVE RAVINE SCATTERED_FEATURE STRONGHOLD VILLAGE OCEAN_MONUMENT WOODLAND_MANSION END_CITY CUSTOM');
payload(mapGen, ROOT, [ref(mapGen + '$EventType'), mc('world.gen.MapGenBase')], function ([type, original]) {
  Object.assign(this, { type, original, gen: original });
}, { getType: 'type', getOriginalGen: 'original', getNewGen: 'gen' }, {}, { setNewGen: ['gen'] });
const random = 'Ljava/util/Random;';
payload(TERRAIN + 'SaplingGrowTreeEvent', world, [W, random, P], ['world', 'rand', 'pos'], { getRand: 'rand', getPos: 'pos' }, result);
const oreEvent = payload(TERRAIN + 'OreGenEvent', ROOT, [W, random, P], ['world', 'rand', 'pos'], { getWorld: 'world', getRand: 'rand', getPos: 'pos' });
for (const leaf of ['Pre', 'Post']) same(oreEvent + '$' + leaf, oreEvent);
const minable = oreEvent + '$GenerateMinable';
defineNamedEnum(minable + '$EventType', 'COAL DIAMOND DIRT GOLD GRAVEL IRON LAPIS REDSTONE QUARTZ DIORITE GRANITE ANDESITE EMERALD SILVERFISH CUSTOM');
payload(minable, oreEvent, [W, random, mc('world.gen.feature.WorldGenerator'), P, ref(minable + '$EventType')], ['world', 'rand', 'generator', 'pos', 'type'],
  { getGenerator: 'generator', getType: 'type' }, result);

// Forge 1.12.x sound, UI, terrain and remaining interaction contracts.
const soundNS = CLIENT + 'sound.';
const soundManager = mc('client.audio.SoundManager'), iSound = mc('client.audio.ISound');
const location = mc('util.ResourceLocation');
const soundEvent = payload(soundNS + 'SoundEvent', ROOT, [soundManager], ['manager'], { getManager: 'manager' });
function soundName(ctx, value) {
  const id = ctx.call(value, 'net.minecraft.client.audio.ISound', 'func_147650_b', '()' + location);
  return ctx.call(id, 'net.minecraft.util.ResourceLocation', 'func_110623_a', '()' + string);
}
const sourceEvent = payload(soundEvent + '$SoundSourceEvent', soundEvent, [soundManager, iSound, string], function ([manager, sound, uuid], ctx) {
  Object.assign(this, { manager, sound, uuid, name: soundName(ctx, sound) });
}, { getSound: 'sound', getUuid: 'uuid', getName: 'name' });
for (const name of ['PlaySoundSourceEvent', 'PlayStreamingSourceEvent']) same(soundNS + name, sourceEvent);
for (const name of ['SoundLoadEvent', 'SoundSetupEvent']) same(soundNS + name, soundEvent);
payload(soundNS + 'PlaySoundEvent', soundEvent, [soundManager, iSound], function ([manager, sound], ctx) {
  Object.assign(this, { manager, sound, resultSound: sound, name: soundName(ctx, sound) });
}, { getName: 'name', getSound: 'sound', getResultSound: 'resultSound' }, {}, { setResultSound: ['resultSound'] });

const eventNS = 'net.minecraftforge.event.';
const baseEvent = (name, ...args) => payload(eventNS + name, ROOT, ...args);
const emptyStack = ctx => ctx.getStatic('net.minecraft.item.ItemStack', 'field_190927_a', stack);
baseEvent('AnvilUpdateEvent', [stack, stack, string, I], function ([left, right, name, cost], ctx) {
  Object.assign(this, { left, right, name, cost, output: emptyStack(ctx), material: 0 });
}, { getLeft: 'left', getRight: 'right', getName: 'name', getOutput: 'output', getCost: 'cost', getMaterialCost: 'material' }, cancel,
{ setOutput: ['output'], setCost: ['cost', toInt], setMaterialCost: ['material', toInt] });
const difficulty = mc('world.EnumDifficulty'), vec = mc('util.math.Vec3d');
baseEvent('DifficultyChangeEvent', [difficulty, difficulty], ['difficulty', 'old'], { getDifficulty: 'difficulty', getOldDifficulty: 'old' });
baseEvent('GameRuleChangeEvent', [mc('world.GameRules'), string, mc('server.MinecraftServer')], ['rules', 'rule', 'server'],
  { getRules: 'rules', getRuleName: 'rule', getServer: 'server' });
baseEvent('LootTableLoadEvent', [location, mc('world.storage.loot.LootTable'), mc('world.storage.loot.LootTableManager')],
  ['name', 'table', 'manager'], { getName: 'name', getTable: 'table', getLootTableManager: 'manager' }, cancel, { setTable: ['table'] });
define(eventNS + 'furnace.FurnaceFuelBurnTimeEvent', ROOT, [stack, I], fields(['stack', 'burnTime']), {
  ...accessors({ getItemStack: 'stack', getBurnTime: 'burnTime' }),
  setBurnTime(value) { this.burnTime = value | 0; this.setCanceled(true); }
}, cancel);
baseEvent('village.MerchantTradeOffersEvent', [mc('entity.IMerchant'), player, mc('village.MerchantRecipeList')],
  ['merchant', 'player', 'list'], { getMerchant: 'merchant', getPlayer: 'player', getList: 'list' }, {}, { setList: ['list'] });
baseEvent('village.VillageSiegeEvent', [mc('village.VillageSiege'), W, player, mc('village.Village'), vec], ['siege', 'world', 'player', 'village', 'pos'],
  { getSiege: 'siege', getWorld: 'world', getPlayer: 'player', getVillage: 'village', getAttemptedSpawnPos: 'pos' }, cancel);

const decorateArgs = [W, random, chunkPos];
const decorate = payload(TERRAIN + 'DecorateBiomeEvent', ROOT, decorateArgs, function ([world, rand, chunk], ctx) {
  const pos = ctx.call(chunk, 'net.minecraft.util.math.ChunkPos', 'func_180331_a', '(III)' + P, [0, 0, 0]);
  Object.assign(this, { world, rand, chunk, pos });
}, { getWorld: 'world', getRand: 'rand', getChunkPos: 'chunk', getPos: 'pos' });
const decorateLegacy = [W, random, P];
overload(decorate, decorateLegacy, function ([world, rand, pos], ctx) {
  Object.assign(this, { world, rand, pos, chunk: ctx.create('net.minecraft.util.math.ChunkPos', '(' + P + ')V', [pos]) });
});
for (const leaf of ['Pre', 'Post']) same(decorate + '$' + leaf, decorate);
const decorateLeaf = decorate + '$Decorate', decorateType = ref(decorateLeaf + '$EventType');
defineNamedEnum(decorateLeaf + '$EventType', 'BIG_SHROOM CACTUS CLAY DEAD_BUSH DESERT_WELL LILYPAD FLOWERS FOSSIL GRASS ICE LAKE_WATER LAKE_LAVA PUMPKIN REED ROCK SAND SAND_PASS2 SHROOM TREE CUSTOM');
payload(decorateLeaf, decorate, [...decorateArgs, P, decorateType], function ([world, rand, chunk, placement, type], ctx) {
  initializeParent(ctx, decorate, this, decorateArgs, [world, rand, chunk]);
  Object.assign(this, { placement, type });
}, { getPlacementPos: 'placement', getType: 'type' }, result);
overload(decorateLeaf, [...decorateLegacy, decorateType], function ([world, rand, pos, type], ctx) {
  initializeParent(ctx, decorate, this, decorateLegacy, [world, rand, pos]);
  Object.assign(this, { placement: null, type });
});
const populateArgs = [gen, W, random, I, I, Z];
const populateFields = ['gen', 'world', 'rand', 'x', 'z', 'village'];
const populate = payload(TERRAIN + 'PopulateChunkEvent', genEvent, populateArgs, populateFields,
  { getWorld: 'world', getRand: 'rand', getChunkX: 'x', getChunkZ: 'z', isHasVillageGenerated: 'village' });
for (const leaf of ['Pre', 'Post']) same(populate + '$' + leaf, populate);
const populateLeaf = populate + '$Populate';
defineNamedEnum(populateLeaf + '$EventType', 'DUNGEON FIRE GLOWSTONE ICE LAKE LAVA NETHER_LAVA NETHER_LAVA2 NETHER_MAGMA ANIMALS CUSTOM');
payload(populateLeaf, populate, [...populateArgs, ref(populateLeaf + '$EventType')], [...populateFields, 'type'], { getType: 'type' }, result);
const worldTypeArg = mc('world.WorldType'), genLayers = '[' + mc('world.gen.layer.GenLayer');
const worldType = payload(TERRAIN + 'WorldTypeEvent', ROOT, [worldTypeArg], ['worldType'], { getWorldType: 'worldType' });
payload(worldType + '$BiomeSize', worldType, [worldTypeArg, I], function ([worldType, original]) {
  Object.assign(this, { worldType, original, size: original });
}, { getOriginalSize: 'original', getNewSize: 'size' }, {}, { setNewSize: ['size', toInt] });
payload(worldType + '$InitBiomeGens', worldType, [worldTypeArg, 'J', genLayers], function ([worldType, seed, original]) {
  if (original == null) throw new JavaThrowable('java.lang.NullPointerException');
  const layers = (original.data || original).slice();
  Object.defineProperty(layers, '$javaClass', { value: genLayers.replace(/\//g, '.') });
  Object.assign(this, { worldType, seed, original, layers });
}, { getSeed: 'seed', getOriginalBiomeGens: 'original', getNewBiomeGens: 'layers' }, {}, { setNewBiomeGens: ['layers'] });
const noise = TERRAIN + 'InitNoiseGensEvent', noiseCtx = noise + '$Context';
const octavesType = mc('world.gen.NoiseGeneratorOctaves'), perlinType = mc('world.gen.NoiseGeneratorPerlin');
const noiseKeys = ['lperlin1', 'lperlin2', 'perlin', 'scale', 'depth'];
const noiseGet = { getLPerlin1: 'lperlin1', getLPerlin2: 'lperlin2', getPerlin: 'perlin', getScale: 'scale', getDepth: 'depth' };
// The overloaded setters in Forge 1.12.x really are named getLPerlin2/getPerlin/etc.
const noiseOpts = { valueType: true };
function noiseContext(owner, parent, types, keys, extra = {}) {
  const access = { ...noiseGet, ...extra };
  const methods = Object.fromEntries(Object.entries(access).map(([method, key]) => [method, function (...args) {
    if (!args.length) return this[key];
    this[key] = args[0];
  }]));
  define(owner, parent, types, function (args, ctx) {
    fields(keys).call(this, args);
    Object.defineProperty(this, 'clone', { value: () => ctx.create(owner, descriptor(types), keys.map(key => this[key])) });
  }, { ...methods, ...set('setLPerlin1', 'lperlin1') }, noiseOpts);
}
noiseContext(noiseCtx, 'java.lang.Object', noiseKeys.map(() => octavesType), noiseKeys);
noiseContext(noiseCtx + 'Overworld', noiseCtx, [octavesType, octavesType, octavesType, perlinType, octavesType, octavesType, octavesType],
  ['lperlin1', 'lperlin2', 'perlin', 'height', 'scale', 'depth', 'forest'], { getHeight: 'height', getForest: 'forest' });
noiseContext(noiseCtx + 'End', noiseCtx, [...noiseKeys.map(() => octavesType), mc('world.gen.NoiseGeneratorSimplex')], [...noiseKeys, 'island'], { getIsland: 'island' });
noiseContext(noiseCtx + 'Hell', noiseCtx, Array(7).fill(octavesType), ['lperlin1', 'lperlin2', 'perlin', 'perlin2', 'perlin3', 'scale', 'depth'], { getPerlin2: 'perlin2', getPerlin3: 'perlin3' });
payload(noise, world, [W, random, ref(noiseCtx)], function ([world, rand, original], ctx) {
  Object.assign(this, { world, rand, original, values: ctx.call(original, noiseCtx, 'clone', '()' + ref(noiseCtx)) });
}, { getRandom: 'rand', getOriginal: 'original', getNewValues: 'values' });

const viewFields = ['renderer', 'entity', 'state', 'ticks'];
const viewArgs = [mc('client.renderer.EntityRenderer'), E, S, DOUBLE];
const view = clientEvent('EntityViewRenderEvent', viewArgs, viewFields,
  { getRenderer: 'renderer', getEntity: 'entity', getState: 'state', getRenderPartialTicks: 'ticks' });
payload(view + '$FogDensity', view, [...viewArgs, F], [...viewFields, 'density'], { getDensity: 'density' }, cancel, { setDensity: ['density', Math.fround] });
payload(view + '$RenderFogEvent', view, [...viewArgs, I, F], [...viewFields, 'mode', 'far'], { getFogMode: 'mode', getFarPlaneDistance: 'far' }, result);
for (const [name, props] of [['FogColors', ['Red', 'Green', 'Blue']], ['CameraSetup', ['Yaw', 'Pitch', 'Roll']], ['FOVModifier', ['FOV']]]) {
  payload(view + '$' + name, view, [...viewArgs, ...props.map(() => F)], [...viewFields, ...props],
    Object.fromEntries(props.map(key => ['get' + key, key])), {}, Object.fromEntries(props.map(key => ['set' + key, [key, Math.fround]])));
}
const gui = mc('client.gui.GuiScreen'), guiButton = mc('client.gui.GuiButton');
const guiContainer = mc('client.gui.inventory.GuiContainer');
const containerUI = clientEvent('GuiContainerEvent', [guiContainer], ['gui'], { getGuiContainer: 'gui' });
payload(containerUI + '$DrawForeground', containerUI, [guiContainer, I, I], ['gui', 'x', 'y'], { getMouseX: 'x', getMouseY: 'y' });
const screenUI = clientEvent('GuiScreenEvent', [gui], ['gui'], { getGui: 'gui' });
const mouseClass = 'org.lwjgl.input.Mouse';
const mouseCall = (ctx, name, desc = '()I') => ctx.call(undefined, mouseClass, name, desc);
payload(screenUI + '$BackgroundDrawnEvent', screenUI, [gui], function ([screen], ctx) {
  const game = ctx.readField('net.minecraft.client.gui.GuiScreen', screen, 'field_146297_k');
  const scaled = ctx.create('net.minecraft.client.gui.ScaledResolution', '(' + mc('client.Minecraft') + ')V', [game]);
  const dim = name => ctx.call(scaled, 'net.minecraft.client.gui.ScaledResolution', name, '()I');
  const width = dim('func_78326_a'), height = dim('func_78328_b');
  const display = name => ctx.readField('net.minecraft.client.Minecraft', game, name);
  Object.assign(this, { gui: screen,
    x: (Math.imul(mouseCall(ctx, 'getX'), width) / display('field_71443_c')) | 0,
    y: height - ((Math.imul(mouseCall(ctx, 'getY'), height) / display('field_71440_d')) | 0) - 1 });
}, { getMouseX: 'x', getMouseY: 'y' });
same(screenUI + '$PotionShiftEvent', screenUI, cancel);
const initGuiEvent = payload(screenUI + '$InitGuiEvent', screenUI, [gui, LIST], ['gui', 'buttons'], { getButtonList: 'buttons' }, {}, { setButtonList: ['buttons'] });
const drawGuiEvent = payload(screenUI + '$DrawScreenEvent', screenUI, [gui, I, I, F], ['gui', 'x', 'y', 'ticks'], { getMouseX: 'x', getMouseY: 'y', getRenderPartialTicks: 'ticks' });
const actionGuiEvent = payload(screenUI + '$ActionPerformedEvent', screenUI, [gui, guiButton, LIST], function ([screen, button, buttons], ctx) {
  Object.assign(this, { gui: screen, button, buttons: new JavaList([...ctx.items(buttons)]) });
},
  { getButton: 'button', getButtonList: 'buttons' }, {}, { setButton: ['button'], setButtonList: ['buttons'] });
for (const name of [initGuiEvent, drawGuiEvent, actionGuiEvent]) {
  same(name + '$Pre', name, cancel);
  same(name + '$Post', name);
}
for (const type of ['MouseInputEvent', 'KeyboardInputEvent']) {
  const name = screenUI + '$' + type;
  same(name, screenUI);
  same(name + '$Pre', name, cancel);
  same(name + '$Post', name, cancel);
}
const mouseFields = { X: 'I', Y: 'I', DX: 'I', DY: 'I', DWheel: 'I', Button: 'I', ButtonState: 'Z', Nanoseconds: 'J' };
clientEvent('MouseEvent', [], function (args, ctx) {
  for (const [name, type] of Object.entries(mouseFields)) this[name] = mouseCall(ctx, 'getEvent' + name, '()' + type);
}, { getX: 'X', getY: 'Y', getDx: 'DX', getDy: 'DY', getDwheel: 'DWheel', getButton: 'Button', isButtonstate: 'ButtonState', getNanoseconds: 'Nanoseconds' }, cancel);
const screenshot = CLIENT + 'ScreenshotEvent';
define(screenshot, ROOT, [ref('java.awt.image.BufferedImage'), file], function ([image, file], ctx) {
  Object.assign(this, { image, file, message: null });
  Object.defineProperty(this, 'getCancelMessage', { value: () => this.message ?? ctx.getStatic(screenshot, 'DEFAULT_CANCEL_REASON', textComponent) });
}, { ...accessors({ getImage: 'image', getScreenshotFile: 'file', getResultMessage: 'message' }),
  ...mutable({ setScreenshotFile: ['file'], setResultMessage: ['message'] }) }, cancel);

const livingEntity = mc('entity.EntityLiving');
const animalName = 'net.minecraft.entity.passive.EntityAnimal';
baseEvent('entity.living.BabyEntitySpawnEvent', [livingEntity, livingEntity, mc('entity.EntityAgeable')], function ([parentA, parentB, child], ctx) {
  const love = value => ctx.isInstance(value, animalName) ? ctx.call(value, animalName, 'func_191993_do', '()' + playerMP) : null;
  Object.assign(this, { parentA, parentB, child, caused: love(parentA) ?? love(parentB) });
}, { getParentA: 'parentA', getParentB: 'parentB', getChild: 'child', getCausedByPlayer: 'caused' }, cancel, { setChild: ['child'] });
const spawnArgs = [livingEntity, W, F, F, F], spawnKeys = ['entity', 'world', 'x', 'y', 'z'];
const spawn = live('LivingSpawnEvent', spawnArgs, spawnKeys, { getWorld: 'world', getX: 'x', getY: 'y', getZ: 'z' });
const spawner = mc('tileentity.MobSpawnerBaseLogic');
const checkSpawn = spawn + '$CheckSpawn', specialSpawn = spawn + '$SpecialSpawn';
payload(checkSpawn, spawn, [...spawnArgs, spawner], function (args) {
  fields([...spawnKeys, 'spawner']).call(this, args);
  this.fromSpawner = this.spawner != null;
}, { isSpawner: 'fromSpawner', getSpawner: 'spawner' }, result);
function oldCheckSpawn(args) {
  fields(spawnKeys).call(this, args);
  Object.assign(this, { fromSpawner: args.length === 5 ? true : args[5], spawner: null });
}
overload(checkSpawn, spawnArgs, oldCheckSpawn);
overload(checkSpawn, [...spawnArgs, Z], oldCheckSpawn);
payload(specialSpawn, spawn, [...spawnArgs, spawner], [...spawnKeys, 'spawner'], { getSpawner: 'spawner' }, cancel);
overload(specialSpawn, spawnArgs, function (args) { fields(spawnKeys).call(this, args); this.spawner = null; });
payload(spawn + '$AllowDespawn', spawn, [livingEntity], function ([entity], ctx) {
  const read = name => ctx.readField('net.minecraft.entity.Entity', entity, name);
  Object.assign(this, { entity, world: read('field_70170_p'), x: Math.fround(read('field_70165_t')),
    y: Math.fround(read('field_70163_u')), z: Math.fround(read('field_70161_v')) });
}, {}, result);
const potion = mc('potion.Potion'), effect = mc('potion.PotionEffect');
const potionEvent = live('PotionEvent', [L, effect], ['entity', 'effect'], { getPotionEffect: 'effect' });
const removePotion = payload(potionEvent + '$PotionRemoveEvent', potionEvent, [L, effect], function ([entity, effect], ctx) {
  Object.assign(this, { entity, effect, potion: ctx.call(effect, 'net.minecraft.potion.PotionEffect', 'func_188419_a', '()' + potion) });
}, { getPotion: 'potion' }, cancel);
overload(removePotion, [L, potion], function ([entity, potionValue], ctx) {
  const active = ctx.call(entity, 'net.minecraft.entity.EntityLivingBase', 'func_70660_b', '(' + potion + ')' + effect, [potionValue]);
  Object.assign(this, { entity, potion: potionValue, effect: active });
});
same(potionEvent + '$PotionApplicableEvent', potionEvent, result);
same(potionEvent + '$PotionExpiryEvent', potionEvent);
payload(potionEvent + '$PotionAddedEvent', potionEvent, [L, effect, effect], ['entity', 'oldEffect', 'effect'], { getOldPotionEffect: 'oldEffect' });

const interactName = PLAYER + 'PlayerInteractEvent';
const facing = mc('util.EnumFacing'), actionType = mc('util.EnumActionResult');
const sideType = ref('net.minecraftforge.fml.relauncher.Side');
const eventResult = ROOT + '$Result';
const playerClass = 'net.minecraft.entity.player.EntityPlayer';
const interactArgs = [player, hand, P, facing];
function setupInteract([entity, handValue, pos, face], ctx) {
  if (entity == null || handValue == null || pos == null) throw new JavaThrowable('java.lang.NullPointerException');
  Object.assign(this, { entity, hand: handValue, pos, face, cancellation: ctx.getStatic('net.minecraft.util.EnumActionResult', 'PASS', actionType) });
  Object.defineProperties(this, {
    getItemStack: { value: () => ctx.call(entity, playerClass, 'func_184586_b', '(' + hand + ')' + stack, [this.hand]) },
    getWorld: { value: () => ctx.call(entity, playerClass, 'func_130014_f_', '()' + W) },
    getSide: { value: () => ctx.getStatic('net.minecraftforge.fml.relauncher.Side',
      ctx.readField('net.minecraft.world.World', this.getWorld(), 'field_72995_K') ? 'CLIENT' : 'SERVER', sideType) }
  });
}
payload(interactName, playerEvent, interactArgs, setupInteract,
  { getHand: 'hand', getPos: 'pos', getFace: 'face', getCancellationResult: 'cancellation' }, {}, { setCancellationResult: ['cancellation'] });
const mainHand = ctx => ctx.getStatic('net.minecraft.util.EnumHand', 'MAIN_HAND', hand);
const positioned = (ctx, entity) => ctx.create('net.minecraft.util.math.BlockPos', '(' + E + ')V', [entity]);
for (const name of ['EntityInteract', 'EntityInteractSpecific']) {
  const specific = name.endsWith('Specific');
  payload(interactName + '$' + name, interactName, [player, hand, E, ...(specific ? [vec] : [])], function ([entity, usedHand, target, local], ctx) {
    setupInteract.call(this, [entity, usedHand, positioned(ctx, target), null], ctx);
    Object.assign(this, { target, local });
  }, { getTarget: 'target', ...(specific ? { getLocalPos: 'local' } : {}) }, cancel);
}
for (const name of ['RightClickItem', 'RightClickEmpty', 'LeftClickEmpty']) {
  const left = name.startsWith('Left');
  payload(interactName + '$' + name, interactName, [player, ...(left ? [] : [hand])], function ([entity, usedHand], ctx) {
    setupInteract.call(this, [entity, left ? mainHand(ctx) : usedHand, positioned(ctx, entity), null], ctx);
  }, {}, name === 'RightClickItem' ? cancel : {});
}
for (const name of ['LeftClickBlock', 'RightClickBlock']) {
  const left = name.startsWith('Left');
  define(interactName + '$' + name, interactName, [player, ...(left ? [] : [hand]), P, facing, vec], function ([entity, ...args], ctx) {
    const usedHand = left ? mainHand(ctx) : args.shift();
    const [pos, face, hit] = args;
    setupInteract.call(this, [entity, usedHand, pos, face], ctx);
    const defaults = ctx.getStatic(eventResult, 'DEFAULT', ref(eventResult));
    Object.assign(this, { hit, useBlock: defaults, useItem: defaults, deny: ctx.getStatic(eventResult, 'DENY', ref(eventResult)) });
  }, { ...accessors({ getHitVec: 'hit', getUseBlock: 'useBlock', getUseItem: 'useItem' }),
    ...mutable({ setUseBlock: ['useBlock'], setUseItem: ['useItem'] }),
    setCanceled(value) { this.$canceled = !!value; if (value) this.useBlock = this.useItem = this.deny; }
  }, cancel);
}
const fishHook = mc('entity.projectile.EntityFishHook');
define(PLAYER + 'ItemFishedEvent', playerEvent, [LIST, I, fishHook], function ([stacks, damage, hook], ctx) {
  const entity = ctx.call(hook, 'net.minecraft.entity.projectile.EntityFishHook', 'func_190619_l', '()' + player);
  const drops = ctx.call(undefined, 'net.minecraft.util.NonNullList', 'func_191196_a', '()' + potionList);
  ctx.call(drops, 'java.util.List', 'addAll', '(Ljava/util/Collection;)Z', [stacks]);
  Object.assign(this, { entity, drops, damage, hook });
}, { ...accessors({ getRodDamage: 'damage', getDrops: 'drops', getHookEntity: 'hook' }),
  damageRodBy(value) {
    if (value < 0) throw new JavaThrowable('java.lang.IllegalArgumentException');
    this.damage = value | 0;
  }
}, cancel);
const inputEvent = define('net.minecraftforge.fml.common.gameevent.InputEvent', ROOT, [], fields([]));
for (const name of ['MouseInputEvent', 'KeyInputEvent']) same(inputEvent + '$' + name, inputEvent);

const genericEvent = payload(ROOT.replace(/Event$/, 'GenericEvent'), ROOT, ['Ljava/lang/Class;'], ['genericType'],
  { getGenericType: 'genericType' }, { interfaces: [ROOT.replace(/Event$/, 'IGenericEvent')] });
const capabilityKeyType = 'Ljava/lang/Object;';
const mapType = 'Ljava/util/Map;';
define(eventNS + 'AttachCapabilitiesEvent', genericEvent, ['Ljava/lang/Class;', 'Ljava/lang/Object;'], function ([type, object], ctx) {
  const caps = ctx.create('java.util.LinkedHashMap', '()V', []);
  const call = (name, desc, args) => ctx.call(caps, 'java.util.Map', name, desc, args);
  const keys = [];
  const get = caps.get.bind(caps), containsKey = caps.containsKey.bind(caps);
  const canonical = key => keys.find(old => old === key || (key != null && old != null &&
    ctx.call(key, 'net.minecraft.util.ResourceLocation', 'equals', '(Ljava/lang/Object;)Z', [old]))) ?? key;
  caps.get = key => get(canonical(key));
  caps.containsKey = key => containsKey(canonical(key));
  caps.getOrDefault = (key, fallback) => caps.containsKey(key) ? caps.get(key) : fallback;
  Object.assign(this, { genericType: type, object, capabilities: ctx.call(undefined, 'java.util.Collections', 'unmodifiableMap', '(' + mapType + ')' + mapType, [caps]) });
  Object.defineProperty(this, 'addCapability', { value: (key, capability) => {
    if (call('containsKey', '(' + capabilityKeyType + ')Z', [key])) throw new JavaThrowable('java.lang.IllegalStateException', 'Duplicate Capability Key: ' + key);
    call('put', '(' + capabilityKeyType.repeat(2) + ')' + capabilityKeyType, [key, capability]);
    keys.push(key);
  } });
}, accessors({ getObject: 'object', getCapabilities: 'capabilities' }));
const fluidStack = ref('net.minecraftforge.fluids.FluidStack');
const fluidTank = ref('net.minecraftforge.fluids.IFluidTank');
const fluidEventName = 'net.minecraftforge.fluids.FluidEvent';
const fluidEventArgs = [fluidStack, W, P], fluidEventKeys = ['fluid', 'world', 'pos'];
payload(fluidEventName, ROOT, fluidEventArgs, fluidEventKeys, { getFluid: 'fluid', getWorld: 'world', getPos: 'pos' });
for (const leaf of ['FluidMotionEvent', 'FluidSpilledEvent']) same(fluidEventName + '$' + leaf, fluidEventName);
for (const leaf of ['FluidFillingEvent', 'FluidDrainingEvent']) {
  payload(fluidEventName + '$' + leaf, fluidEventName, [...fluidEventArgs, fluidTank, I], [...fluidEventKeys, 'tank', 'amount'], { getTank: 'tank', getAmount: 'amount' });
}

// Loader lifecycle payloads are FML objects, not events on MinecraftForge.EVENT_BUS.
const FML = 'net.minecraftforge.fml.common.event.';
const MODSTATE = 'net.minecraftforge.fml.common.LoaderState$ModState';
const physicalSide = ref('net.minecraftforge.fml.relauncher.Side');
const objectArray = '[Ljava/lang/Object;';
const fmlType = { valueType: true };
const fmlEvent = define(FML + 'FMLEvent', 'java.lang.Object', [], fields([]), {
  getEventType() { return this.$javaClass.split('.').pop().split('$').pop(); },
  description() { return this.getEventType().slice(3, -5); },
  applyModContainer() {}
}, fmlType);
const fmlState = define(FML + 'FMLStateEvent', fmlEvent, [objectArray], function (args, ctx) {
  this.side = ctx.physicalSide;
}, get('getSide', 'side'), fmlType);
const modStates = defineNamedEnum(MODSTATE, 'UNLOADED LOADED CONSTRUCTED PREINITIALIZED INITIALIZED POSTINITIALIZED AVAILABLE DISABLED ERRORED');
// The enum's toString is a human-readable label, independent of name().
['Unloaded', 'Loaded', 'Constructed', 'Pre-initialized', 'Initialized', 'Post-initialized', 'Available', 'Disabled', 'Errored'].forEach((label, i) => {
  const name = Object.keys(modStates)[i];
  modStates[name] = Object.freeze({ ...modStates[name], toString: () => label, getMarker: () => 'ULCHIJADE'[i] });
});
const lifecycle = (name, state, initialize, methods = {}) => define(FML + name, fmlState, [objectArray], function ([data], ctx) {
  this.side = ctx.physicalSide;
  this.modState = modStates[state];
  initialize?.call(this, data?.data ?? data ?? [], ctx);
}, { ...get('getModState', 'modState'), ...methods }, fmlType);
lifecycle('FMLConstructionEvent', 'CONSTRUCTED', function (args) {
  fields(['loader', 'asmData', 'reverseDependencies']).call(this, args);
}, accessors({ getModClassLoader: 'loader', getASMHarvestedData: 'asmData', getReverseDependencies: 'reverseDependencies' }));
for (const [name, state] of [['FMLPreInitializationEvent', 'PREINITIALIZED'], ['FMLInitializationEvent', 'INITIALIZED'],
  ['FMLPostInitializationEvent', 'POSTINITIALIZED'], ['FMLLoadCompleteEvent', 'AVAILABLE']]) lifecycle(name, state);
for (const name of ['FMLServerAboutToStartEvent', 'FMLServerStartingEvent', 'FMLServerStartedEvent', 'FMLServerStoppingEvent', 'FMLServerStoppedEvent']) {
  const withServer = name === 'FMLServerAboutToStartEvent' || name === 'FMLServerStartingEvent';
  lifecycle(name, 'AVAILABLE', withServer ? function ([server], ctx) {
    this.server = server;
    if (name === 'FMLServerStartingEvent') Object.defineProperty(this, 'registerServerCommand', { value: command => {
      const handler = ctx.call(server, 'net.minecraft.server.MinecraftServer', 'func_71187_D', '()' + mc('command.ICommandManager'));
      ctx.call(handler, 'net.minecraft.command.CommandHandler', 'func_71560_a', '(' + mc('command.ICommand') + ')' + mc('command.ICommand'), [command]);
    } });
  } : null, withServer ? get('getServer', 'server') : {});
}
define(FML + 'FMLLoadEvent', 'java.lang.Object', [], fields([]), {}, fmlType);
same(FML + 'FMLModDisabledEvent', fmlEvent, fmlType);
payload(FML + 'FMLFingerprintViolationEvent', fmlEvent, [Z, file, 'Lcom/google/common/collect/ImmutableSet;', string],
  ['directory', 'source', 'fingerprints', 'expected'], { isDirectory: 'directory', getSource: 'source', getFingerprints: 'fingerprints', getExpectedFingerprint: 'expected' }, fmlType);
const remapEvent = FML + 'FMLModIdMappingEvent';
payload(remapEvent, fmlEvent, [mapType, Z], function ([mappings, frozen], ctx) {
  const entries = map => ctx.items(ctx.call(map, 'java.util.Map', 'entrySet', '()Ljava/util/Set;'));
  const read = (entry, part) => ctx.call(entry, 'java.util.Map$Entry', part, '()Ljava/lang/Object;');
  this.isFrozen = frozen;
  this.remaps = new Map();
  for (const registryEntry of entries(mappings)) {
    const registry = read(registryEntry, 'getKey'), values = [];
    for (const itemEntry of entries(read(registryEntry, 'getValue'))) {
      const key = read(itemEntry, 'getKey'), raw = read(itemEntry, 'getValue'), ids = raw.data ?? raw;
      values.push({ $javaClass: remapEvent + '$ModRemapping', registry, key, oldId: ids[0] | 0, newId: ids[1] | 0 });
    }
    values.sort((a, b) => a.newId - b.newId);
    this.remaps.set(registry, new ImmutableList(values));
  }
  this.registries = new ImmutableSet(this.remaps.keys());
}, { getRegistries: 'registries' }, fmlType);
specs[remapEvent].methods.getRemaps = function (registry) {
  for (const [key, values] of this.remaps) if (key === registry || key?.equals?.(registry)) return values;
  return null;
};
const contextSetter = 'net.minecraftforge.fml.common.eventhandler.IContextSetter';
define(CLIENT + 'ModelRegistryEvent', ROOT, [], fields([]), { setModContainer() {} }, { interfaces: [contextSetter] });

const registryEvent=eventNS+'RegistryEvent', registry=ref('net.minecraftforge.registries.IForgeRegistry');
const loc=ref('net.minecraft.util.ResourceLocation');
define(registryEvent,genericEvent,['Ljava/lang/Class;'],fields(['genericType']),{}, {interfaces:[contextSetter]});
define(registryEvent+'$NewRegistry',ROOT,[],fields([]));
function registryPayload([name,registryValue],ctx) {
  Object.assign(this,{name,registry:registryValue,genericType:ctx.call(registryValue,'net.minecraftforge.registries.IForgeRegistry','getRegistrySuperType','()Ljava/lang/Class;')});
}
const registryGetters={getRegistry:'registry',getName:'name'};
payload(registryEvent+'$Register',registryEvent,[loc,registry],registryPayload,registryGetters);
const missingRegistry=registryEvent+'$MissingMappings', registryAction=defineNamedEnum(missingRegistry+'$Action','DEFAULT IGNORE WARN FAIL REMAP');
const mapping=missingRegistry+'$Mapping', keySet='Ljava/util/Collection;';
define(missingRegistry,registryEvent,[loc,registry,keySet],function (args,ctx) {
  registryPayload.call(this,args,ctx); this.mappings=new ImmutableList([...ctx.items(args[2])]);
  this.activeMod=null;
  this.getMappings=()=>{
    const id=ctx.call(this.activeMod,'net.minecraftforge.fml.common.ModContainer','getModId','()Ljava/lang/String;');
    return new ImmutableList(this.mappings.items.filter(v=>ctx.call(v.key,'net.minecraft.util.ResourceLocation','getNamespace','()Ljava/lang/String;')===id));
  };
},{...accessors({...registryGetters,getAllMappings:'mappings'}),...set('setModContainer','activeMod')});
define(mapping,'java.lang.Object',[registry,registry,loc,I],function ([registryValue,pool,key,id],ctx) {
  Object.assign(this,{registry:registryValue,pool,key,id,action:registryAction.DEFAULT,target:null});
  this.remap=target=>{
    if (target==null) throw new JavaThrowable('java.lang.NullPointerException','Remap target can not be null');
    if (ctx.call(pool,'net.minecraftforge.registries.IForgeRegistry','getKey','(Lnet/minecraftforge/registries/IForgeRegistryEntry;)'+loc,[target])==null) {
      throw new JavaThrowable('java.lang.IllegalArgumentException','Remap target is not registered');
    }
    this.action=registryAction.REMAP; this.target=target;
  };
},{...accessors({getAction:'action',getTarget:'target'}),ignore(){this.action=registryAction.IGNORE;},warn(){this.action=registryAction.WARN;},fail(){this.action=registryAction.FAIL;}}, {valueType:true});

module.exports = { specs, enums, ROOT };
