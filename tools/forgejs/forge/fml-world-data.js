'use strict';
const { AbortedException } = require('./startup-services');
const { ModMetadata } = require('./loader-api');

// The host maps this compound/list representation onto its NBT implementation.
// Registry key order matches ResourceLocation.compareTo (path, then namespace).
const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const location = /^(?:[a-z0-9_.-]+:)?[a-z0-9_./-]+$/;
function resource(value) {
  if (typeof value !== 'string' || !location.test(value)) throw new Error('Invalid registry resource location');
  return value.includes(':') ? value : 'minecraft:' + value;
}
function compareResource(a, b) {
  const [an, ap] = a.split(':'), [bn, bp] = b.split(':');
  return compare(ap, bp) || compare(an, bn);
}
function rows(map) {
  return [...map].map(([K, V]) => ({ K: resource(String(K)), V })).sort((a, b) => compareResource(a.K, b.K));
}
function numericId(id) {
  if (!Number.isInteger(id) || id < 0 || id > 2147483646) throw new Error('Invalid registry numeric ID');
  return id;
}
function list(value) {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new Error('Invalid FML save list');
  return value;
}
function writeRegistrySnapshot(snapshot) {
  return {
    ids: rows(snapshot.ids).map(({ K, V }) => ({ K, V: numericId(V) })),
    aliases: rows(snapshot.aliases).map(({ K, V }) => ({ K, V: resource(String(V)) })),
    overrides: rows(snapshot.overrides).map(({ K, V }) => ({ K, V: String(V) })),
    blocked: [...snapshot.blocked].map(numericId).sort((a, b) => a - b),
    dummied: [...snapshot.dummied].map(value => resource(String(value))).sort(compareResource)
  };
}
function readRegistrySnapshot(tag) {
  if (!tag || typeof tag !== 'object' || Array.isArray(tag)) throw new Error('Invalid FML registry compound');
  const result = { ids: new Map(), aliases: new Map(), overrides: new Map(), blocked: new Set(), dummied: new Set() };
  const ids = new Set();
  for (const { K, V } of list(tag.ids)) {
    const key = resource(K), id = numericId(V);
    if (result.ids.has(key) || ids.has(id)) throw new Error(`Duplicate mapping for ${key} @ ${id}`);
    result.ids.set(key, id); ids.add(id);
  }
  for (const { K, V } of list(tag.aliases)) {
    const key = resource(K);
    if (typeof V !== 'string') throw new Error('Invalid FML registry alias');
    if (!V.includes(':')) result.overrides.set(key, V); // Forge #4894 stored some overrides in aliases.
    else if (key !== resource(V)) result.aliases.set(key, resource(V));
  }
  for (const { K, V } of list(tag.overrides)) {
    if (typeof V !== 'string') throw new Error('Invalid FML registry override');
    result.overrides.set(resource(K), V);
  }
  for (const id of list(tag.blocked)) result.blocked.add(numericId(id));
  for (const dummy of list(tag.dummied)) result.dummied.add(resource(typeof dummy === 'string' ? dummy : dummy?.K));
  return result;
}
class FMLContainer {
  constructor(host) {
    this.host = host;
    this.metadata = new ModMetadata({ modid: 'FML', name: 'Forge Mod Loader', version: host.version ?? '', authors: ['cpw', 'LexManos', 'Player'] });
  }
  getModId() { return this.metadata.modId; }
  getName() { return this.metadata.name; }
  getVersion() { return this.metadata.version; }
  getMetadata() { return this.metadata; }
  getMod() { return this; }
  getGuiClassName() { return 'net.minecraftforge.fml.client.FMLConfigGuiFactory'; }
  getSigningCertificate() { return this.host.verifiedCertificate ?? null; }
  checkModLists(mods, side) { return this.host.checkRemoteModList(mods, side); }
  modConstruction(event) { this.host.registerNetwork(this, event); }
  modPreinitialization() { if (!this.host.initRegistries()) throw new Error('Forge registries did not initialize'); }
  getDataForWriting(_handler, _info) {
    const ModList = [...this.host.activeMods()].map(mod => ({ ModId: mod.getModId(), ModVersion: mod.getVersion() }));
    const Registries = Object.create(null);
    for (const [name, snapshot] of this.host.takeSnapshot(true)) Registries[resource(String(name))] = writeRegistrySnapshot(snapshot);
    return this.host.encodeCompound({ ModList, Registries });
  }
  async readData(_handler, _info, _properties, compound) {
    const tag = this.host.decodeCompound(compound);
    if (Object.hasOwn(tag, 'ItemData') || Object.hasOwn(tag, 'ModItemData')) {
      await this.host.notify('This save predates 1.7.10. Open it in Forge 1.7.10 or 1.8 before continuing.');
      throw new AbortedException();
    }
    const current = new Map([...this.host.activeMods()].map(mod => [mod.getModId(), mod.getVersion()]));
    for (const { ModId, ModVersion } of list(tag.ModList)) {
      if (!current.has(ModId)) this.host.warn?.(`This world was saved with missing mod ${ModId}`);
      else if (current.get(ModId) !== ModVersion) this.host.warn?.(`This world was saved with ${ModId} version ${ModVersion}; current version is ${current.get(ModId)}`);
    }
    if (!Object.hasOwn(tag, 'Registries')) return;
    if (!tag.Registries || typeof tag.Registries !== 'object' || Array.isArray(tag.Registries)) throw new Error('Invalid FML Registries compound');
    const snapshots = new Map();
    for (const [key, value] of Object.entries(tag.Registries)) {
      const name = resource(key);
      if (snapshots.has(name)) throw new Error(`Duplicate saved registry ${name}`);
      snapshots.set(name, readRegistrySnapshot(value));
    }
    const missing = await this.host.injectSnapshot(snapshots, true, true);
    if (missing?.size) {
      const details = [...missing].map(([name, keys]) => `${name}: ${[...keys].join(', ')}`).join('\n');
      await this.host.notify(`Forge Mod Loader could not load this save due to unassigned registry mappings.\n${details}`);
      throw new AbortedException();
    }
  }
}
class WorldDataHandler {
  #loads = new WeakMap();
  #backupCandidate = null;
  constructor(host) { this.host = host; }
  containers() {
    // Only injected containers opt in, just like FMLCommonHandler.
    return [...this.host.mods()].flatMap(mod => {
      const access = mod.getWrappedWorldAccessContainer?.();
      return access ? [[mod.getModId(), access]] : [];
    });
  }
  handleWorldDataSave(handler, info, compound) {
    for (const [id, access] of this.containers()) this.host.setTag(compound, id, access.getDataForWriting(handler, info));
  }
  async handleWorldDataLoad(handler, info, compound) {
    if (this.host.effectiveSide() !== 'SERVER') return;
    if (this.#loads.has(handler)) return this.#loads.get(handler);
    this.#backupCandidate = new WeakRef(handler);
    const load = Promise.resolve().then(async () => {
      const properties = new Map();
      info.setAdditionalProperties(properties);
      for (const [id, access] of this.containers()) await access.readData(handler, info, properties, this.host.getCompound(compound, id));
    });
    this.#loads.set(handler, load);
    return load;
  }
  async confirmBackupLevelDatUse(handler) {
    const candidate = this.#backupCandidate?.deref();
    this.#backupCandidate = null;
    if (candidate !== handler) return;
    if (!await this.host.confirm('Forge detected that the backup level.dat is being used. Create a backup before continuing.')) throw new AbortedException();
  }
}
module.exports = { FMLContainer, WorldDataHandler, readRegistrySnapshot, writeRegistrySnapshot };
