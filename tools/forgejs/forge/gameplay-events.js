'use strict';

// Forge 1.12.x event contracts. These payloads can be constructed and posted;
// native engine hook installation is separate from the event definitions.
const { JavaThrowable } = require('./java-lang');
const { JavaList } = require('./jdk');
const { ImmutableList } = require('./immutable-collections');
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
function defineEnum(leaf, names) {
  const owner = note + '$' + leaf;
  return enums[owner] = Object.fromEntries(names.split(' ').map((name, ordinal) => [name, Object.freeze({
    $javaClass: owner, $enumName: name, $ordinal: ordinal,
    name: () => name, ordinal: () => ordinal, toString: () => name
  })]));
}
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

module.exports = { specs, enums, ROOT };
