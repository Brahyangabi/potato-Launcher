'use strict';
const { EnergyStorage, INTERFACE } = require('./energy');

// Hosted enum extensions use an explicit enum table, never mutate Java or TeaVM
// enum objects behind the host's back.
class EnumHelper {
  constructor(host) { this.host = host; }
  addEnum(type, name, paramTypes, ...values) {
    if (!/^[A-Za-z_$][\w$]*$/.test(name) || paramTypes.length !== values.length) throw new TypeError('Invalid enum constructor arguments');
    const members = this.host.values(type);
    if (members.some(value => value.name() === name)) throw new Error(`Duplicate enum constant ${name}`);
    const constant = this.host.construct(type, name, members.length, paramTypes, values);
    this.host.append(type, constant);
    return constant;
  }
  setFailsafeFieldValue(field, target, value) { this.host.writeField(field, target, value); }
}
class EnumHelperClient extends EnumHelper {
  addGameType(name, id, displayName, shortName) {
    return this.addEnum('net.minecraft.world.GameType', name, ['int','java.lang.String','java.lang.String'], id, displayName, shortName);
  }
  addOS2(name) { return this.addEnum('net.minecraft.util.Util$EnumOS', name, []); }
  addMusicType(name, sound, minDelay, maxDelay) {
    return this.addEnum('net.minecraft.client.audio.MusicTicker$MusicType', name, ['net.minecraft.util.SoundEvent','int','int'], sound, minDelay, maxDelay);
  }
}
class ForgeClientHandler {
  constructor(host) { this.host = host; }
  registerModels() { if (this.host.isUniversalBucketEnabled()) this.host.setBucketModelDefinition(this.host.bucket()); }
  registerItemHandlers(event) {
    if (this.host.isUniversalBucketEnabled()) event.getItemColors().registerItemColorHandler(this.host.fluidContainerColorer(), this.host.bucket());
  }
}
const IClientCommand = Object.freeze({
  shouldDispatch(command, sender, message) { return message.startsWith('/') || command.allowUsageWithoutPrefix?.(sender, message) === true; }
});
const IRenderContextHandler = Object.freeze({
  render(handler, draw) { handler.beforeRenderContext(); try { return draw(); } finally { handler.afterRenderContext(); } }
});
class DimensionManager {
  constructor(host) { this.host = host; this.types = new Map(); this.worlds = new Map(); this.unloadQueue = new Set(); this.kept = new Set(); this.used = new Set(); }
  registerDimension(id, type) {
    if (!Number.isInteger(id) || id < -2147483648 || id > 2147483647 || !type) throw new TypeError('Invalid dimension');
    if (this.types.has(id)) throw new Error(`Dimension ${id} is already registered`);
    this.types.set(id, type); if (id >= 0) this.used.add(id);
  }
  unregisterDimension(id) { if (!this.types.delete(id)) throw new Error(`Dimension ${id} is not registered`); }
  isDimensionRegistered(id) { return this.types.has(id); }
  getDimensions(type) { return [...this.types].filter(([, value]) => type === value).map(([id]) => id).sort((a,b) => a-b); }
  getProviderType(id) { if (!this.types.has(id)) throw new Error(`Dimension ${id} is not registered`); return this.types.get(id); }
  getStaticDimensionIDs() { return [...this.types.keys()]; }
  getIDs() { return [...this.worlds.keys()]; }
  getWorld(id) { return this.worlds.get(id) ?? null; }
  getWorlds() { return [...this.worlds.values()]; }
  setWorld(id, world, server) { if (world == null) this.worlds.delete(id); else this.worlds.set(id, world); this.host.updateWorlds?.(server, this.getWorlds()); }
  createProviderFor(id) { const provider = this.host.createProvider(this.getProviderType(id)); provider.setDimension(id); return provider; }
  keepDimensionLoaded(id, keep) {
    if (!keep) return this.kept.delete(id);
    if (this.kept.has(id)) return false;
    this.kept.add(id); return true;
  }
  canUnload(id, world) {
    return !this.kept.has(id) && !this.host.hasForcedChunks?.(world) &&
      !(world.playerEntities?.length > 0) && !this.host.shouldLoadSpawn?.(world);
  }
  unloadWorld(id) { const world = this.getWorld(id); if (world && this.canUnload(id, world)) this.unloadQueue.add(id); }
  isWorldQueuedToUnload(id) { return this.unloadQueue.has(id); }
  unloadWorlds(tickTimes) {
    for (const id of [...this.unloadQueue]) {
      this.unloadQueue.delete(id);
      const world = this.getWorld(id);
      if (!world || !this.canUnload(id, world)) continue;
      this.host.save(world); this.host.postUnload(world); this.host.flush(world);
      this.setWorld(id, null, this.host.server(world)); tickTimes?.delete(id);
    }
  }
  getNextFreeDimId() { let id = 0; while (this.used.has(id) || this.types.has(id)) id++; return id; }
}
class ForgeInternalHandler {
  constructor(host) { this.host = host; }
  onEntityJoinWorld(event) {
    const world = event.getWorld(), entity = event.getEntity();
    if (!world.isRemote) this.host.tickets.loadEntity?.(entity);
    if (!this.host.isExactItemEntity(entity)) return;
    const stack = entity.getItem(), item = stack.getItem();
    if (!item.hasCustomEntity(stack)) return;
    const replacement = item.createEntity(world, entity, stack);
    if (replacement) { entity.setDead(); event.setCanceled(true); world.spawnEntity(replacement); }
  }
  onDimensionLoad(event) { this.host.tickets.loadWorld(event.getWorld()); }
  onDimensionSave(event) { this.host.tickets.saveWorld?.(event.getWorld()); }
  onDimensionUnload(event) {
    const world = event.getWorld(); this.host.tickets.unloadWorld(world);
    if (!world.isRemote) this.host.fakePlayers.unloadWorld(world);
  }
  onServerTick(event) { this.host.tickWorker((event.phase?.name ?? event.phase) === 'START'); }
  checkSettings(event) { if ((event.phase?.name ?? event.phase) === 'END') this.host.updateCloudSettings(); }
  onChunkUnload(event) { if (!event.getWorld().isRemote) this.host.removeFarmlandTickets(event.getChunk()); }
}
const IMinecartCollisionHandler = Object.freeze({
  collide(handler, cart, other, fallback) { return handler ? handler.onEntityCollision(cart, other) : fallback(cart, other); },
  collisionBox(handler, cart, other, fallback) { return handler ? handler.getCollisionBox(cart, other) : fallback(cart, other); },
  searchBox(handler, cart, fallback) { return handler ? handler.getMinecartCollisionBox(cart) : fallback(cart); },
  boundingBox(handler, cart, fallback) { return handler ? handler.getBoundingBox(cart) : fallback(cart); }
});
const IShearable = Object.freeze({
  /* Probes both realms: jar targets expose isShearable/onSheared, decoded
   * payload targets carry the $-prefixed install from the client epilogue. */
  shear(target, tool, world, pos, fortune) {
    const shearable = target && (target.isShearable || target.$isShearable);
    if (typeof shearable !== 'function') return [];
    if (!shearable.call(target, tool, world, pos)) return [];
    const sheared = target.onSheared || target.$onSheared;
    return typeof sheared === 'function' ? sheared.call(target, tool, world, pos, fortune) : [];
  }
});
class ArmorProperties {
  constructor(priority, ratio, max) { Object.assign(this, { Priority: priority, AbsorbRatio: ratio, AbsorbMax: max, Armor: 0, Toughness: 0, Slot: 0 }); }
  compareTo(other) { const limit = value => value.AbsorbRatio === 0 ? 0 : value.AbsorbMax * 100 / value.AbsorbRatio;
    return other.Priority - this.Priority || Math.trunc(limit(this) - limit(other)); }
  copy() { return Object.assign(new ArmorProperties(this.Priority, this.AbsorbRatio, this.AbsorbMax), { Armor: this.Armor, Toughness: this.Toughness }); }
}
const ISpecialArmor = Object.freeze({ ArmorProperties,
  properties(item, entity, stack, source, damage, slot) {
    if (source.isUnblockable() && !item.handleUnblockableDamage?.(entity, stack, source, damage, slot)) return null;
    return item.getProperties(entity, stack, source, damage, slot);
  }
});
class ConfigManager {
  constructor(host) { this.host = host; this.classes = new Map(); this.loaded = new Map(); this.configs = new Map(); }
  loadData(table) {
    for (const entry of table.getAll('net.minecraftforge.common.config.Config')) {
      const info = entry.getAnnotationInfo(), get = field => info.get ? info.get(field) : info[field];
      const id = get('modid'), name = entry.getClassName();
      if (!id || !name) throw new Error('Invalid @Config declaration');
      if (!this.classes.has(id)) this.classes.set(id, new Map());
      const type = get('type');
      const typeName = type?.getValue?.() ?? type?.$enumName ?? type?.value ?? type?.name ?? type ?? 'INSTANCE';
      this.classes.get(id).set(name, { name, id, type:typeName, file:(get('name') || id) + '.cfg', category:get('category') ?? 'general' });
    }
  }
  getModConfigClasses(id) { return [...(this.loaded.get(id) ?? [])]; }
  hasConfigForMod(id) { return !!this.loaded.get(id)?.size; }
  load(id, type) { this.sync(id, type); }
  sync(id, type) {
    for (const entry of this.classes.get(id)?.values() ?? []) if (entry.type === (type?.$enumName ?? type?.name ?? type)) {
      const cls = this.host.resolveClass(entry.name);
      let config = this.configs.get(entry.file);
      if (!config) { config = this.host.config(entry.file); config.load(); this.configs.set(entry.file, config); }
      this.host.sync(cls, config, entry.category, !this.host.isAvailable?.());
      if (!this.loaded.has(id)) this.loaded.set(id, new Set());
      this.loaded.get(id).add(cls);
      config.save();
    }
  }
}
class CapabilityEnergy {
  constructor(host) { this.host = host; this.ENERGY = null; }
  register() {
    const host = this.host;
    const storage = {
      writeNBT: (_cap, instance) => host.intTag(instance.getEnergyStored()),
      readNBT(_cap, instance, _side, tag) {
        if (!(instance instanceof EnergyStorage)) throw new Error('Can only deserialize default EnergyStorage');
        instance.energy = host.readIntTag(tag);
      }
    };
    this.ENERGY = host.register(INTERFACE, storage, () => new EnergyStorage(1000));
    return this.ENERGY;
  }
}
module.exports = { EnumHelper, EnumHelperClient, ForgeClientHandler, IClientCommand, IRenderContextHandler, DimensionManager,
  ForgeInternalHandler, IMinecartCollisionHandler, IShearable, ISpecialArmor, ConfigManager, CapabilityEnergy };
