'use strict';
const { EventBus } = require('../eventbus');
class FMLThrowingEventBus extends EventBus {
  constructor(handler) { super(); this.subscriberExceptionHandler = handler; }
  handleException(bus, event, listeners, index, error) {
    const context = { bus, event, listeners, index, subscriber: listeners[index] };
    if (typeof this.subscriberExceptionHandler === 'function') return this.subscriberExceptionHandler(error, context);
    return this.subscriberExceptionHandler.handleException(error, context);
  }
}
class SidedThreadGroup {
  constructor(side, createThread) { this.side = side; this.createThread = createThread; }
  getSide() { return this.side; }
  newThread(runnable) { return this.createThread(this, runnable); }
}
function createSidedThreadGroups(sides, createThread) {
  return Object.freeze({ CLIENT: new SidedThreadGroup(sides.CLIENT, createThread), SERVER: new SidedThreadGroup(sides.SERVER, createThread) });
}
class WorldCapabilityData {
  static ID = 'capabilities';
  constructor(nameOrCapabilities) {
    this.name = typeof nameOrCapabilities === 'string' ? nameOrCapabilities : WorldCapabilityData.ID;
    this.capabilities = typeof nameOrCapabilities === 'string' ? null : nameOrCapabilities;
    this.pending = null;
  }
  readFromNBT(nbt) { this.pending = nbt; this.hydrate(); }
  hydrate() {
    if (this.pending !== null && this.capabilities != null) {
      this.capabilities.deserializeNBT(this.pending); this.pending = null;
    }
  }
  writeToNBT(nbt) { return this.capabilities == null ? nbt : this.capabilities.serializeNBT(); }
  isDirty() { return true; }
  setCapabilities(provider, capabilities) { this.capabilities = capabilities; this.hydrate(); }
}
/* The decoded client's WorldProvider predates getDimension(); ask whatever
 * shape the world actually carries before falling back. */
const dimensionOf = world => {
  const provider = world && (world.provider || world.$provider);
  if (!provider) return 0;
  if (typeof provider.getDimension === 'function') return provider.getDimension();
  if (typeof provider.$getDimension === 'function') return provider.$getDimension();
  return provider.$dimension ?? provider.dimension ?? 0;
};
class BlockSnapshot {
  constructor(world, pos, state, flag = 3, nbt = null) {
    Object.assign(this, { world, pos, state, flag, nbt, dimId: dimensionOf(world) });
  }
  static getBlockSnapshot(world, pos, flag = 3) {
    return new BlockSnapshot(world, pos, world.getBlockState(pos), flag, world.getTileEntity(pos)?.serializeNBT() ?? null);
  }
  getPos() { return this.pos; }
  getDimId() { return this.dimId; }
  getFlag() { return this.flag; }
  setFlag(flag) { this.flag = flag; }
  getNbt() { return this.nbt; }
  getWorld() { return this.world; }
  getTileEntity() { return this.world.getTileEntity(this.pos); }
  getCurrentBlock() { return this.world.getBlockState(this.pos); }
  getReplacedBlock() { return this.state; }
  setReplacedBlock(state) { this.state = state; }
  restore(force = false, notifyNeighbors = true) { return this.restoreToLocation(this.world, this.pos, force, notifyNeighbors); }
  restoreToLocation(world, pos, force, notifyNeighbors) {
    /* Forge: no item drops while snapshots restore — spawnEntityInWorld's dupe
     * guard reads this flag (both the decoded $-field and the plain name, so
     * host-side worlds answer it too). */
    const wasRestoring = world.$restoringBlockSnapshots;
    world.$restoringBlockSnapshots = true;
    world.restoringBlockSnapshots = true;
    try {
      return this.restoreToLocationBody(world, pos, force, notifyNeighbors);
    } finally {
      world.$restoringBlockSnapshots = wasRestoring;
      world.restoringBlockSnapshots = !!wasRestoring;
    }
  }
  restoreToLocationBody(world, pos, force, notifyNeighbors) {
    const current = this.getCurrentBlock(), replaced = this.state;
    const block = current.getBlock();
    if (!force && (block !== replaced.getBlock() || block.getMetaFromState(current) !== block.getMetaFromState(replaced))) return false;
    const flags = notifyNeighbors ? 3 : 2;
    world.setBlockState(pos, replaced, flags);
    world.notifyBlockUpdate(pos, current, replaced, flags);
    const tile = this.nbt != null && world.getTileEntity(pos);
    if (tile) { tile.readFromNBT(this.nbt); tile.markDirty(); }
    return true;
  }
}
class FakePlayer {
  constructor(world, profile) { this.world = world; this.profile = profile; }
  getGameProfile() { return this.profile; }
  getPositionVector() { return { x: 0, y: 0, z: 0 }; }
  canUseCommand() { return false; }
  isEntityInvulnerable() { return true; }
  canAttackPlayer() { return false; }
  changeDimension() { return this; }
  getServer() { return this.world.getMinecraftServer(); }
  sendStatusMessage() {}
  sendMessage() {}
  addStat() {}
  openGui() {}
  onDeath() {}
  onUpdate() {}
  handleClientSettings() {}
}
class FakePlayerFactory {
  constructor(create = (world, profile) => new FakePlayer(world, profile)) { this.players = new Map(); this.create = create; }
  get(world, profile) {
    const name = profile.getName?.() ?? profile.name, id = profile.getId?.() ?? profile.id;
    const key = JSON.stringify([id == null ? null : String(id), name]);
    if (!this.players.has(key)) this.players.set(key, { world, player: this.create(world, profile) });
    return this.players.get(key).player;
  }
  getMinecraft(world) { return this.get(world, { id: '41c82c87-7afb-4024-ba57-13d2c99cae77', name: '[Minecraft]' }); }
  unloadWorld(world) { for (const [key, entry] of this.players) if (entry.world === world) this.players.delete(key); }
}
class WorldSpecificSaveHandler {
  constructor(world, parent, files) { Object.assign(this, { world, parent, files }); }
  getMapFileFromName(name) {
    if (typeof name !== 'string' || !name || /[/\\\0]/.test(name) || name === '.' || name === '..') throw new Error('Invalid world map name');
    if (!this.dataDir) { this.dataDir = this.files.child(this.world.getChunkSaveLocation(), 'data'); this.files.mkdirs(this.dataDir); }
    const target = this.files.child(this.dataDir, name + '.dat');
    const dim = this.world.provider.getDimension();
    if (!this.files.exists(target) && ((dim === -1 && name.toUpperCase() === 'FORTRESS') || (dim === 1 && name.toUpperCase() === 'VILLAGES_END'))) {
      const source = this.parent.getMapFileFromName(name);
      if (this.files.exists(source)) try { this.files.copy(source, target); } catch (error) { this.files.report?.(error); }
    }
    return target;
  }
}
for (const method of ['loadWorldInfo', 'checkSessionLock', 'getChunkLoader', 'saveWorldInfoWithPlayer', 'saveWorldInfo',
  'getPlayerNBTManager', 'flush', 'getWorldDirectory', 'getStructureTemplateManager']) {
  WorldSpecificSaveHandler.prototype[method] = function (...args) { return this.parent[method](...args); };
}
module.exports = { FMLThrowingEventBus, SidedThreadGroup, createSidedThreadGroups, WorldCapabilityData, BlockSnapshot, FakePlayer, FakePlayerFactory, WorldSpecificSaveHandler };
