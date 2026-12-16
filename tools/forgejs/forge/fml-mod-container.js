'use strict';
const { DependencyParser, VersionParser } = require('./versioning');
const { ModMetadata } = require('./loader-api');

class FMLModContainer {
  constructor(className, candidate, descriptor, host) {
    this.className = className; this.candidate = candidate; this.host = host;
    this.descriptor = { ...descriptor }; this.enabled = true; this.lifecycle = new Map();
    if (!this.descriptor.modid && this.descriptor.value) {
      this.descriptor.modid = this.descriptor.value;
      this.descriptor.acceptedMinecraftVersions = '[1.13,)';
    }
    const id = this.getModId();
    if (typeof id !== 'string' || !id.length || id.length > 64 || id !== id.toLowerCase()) throw new Error(`Invalid mod id: ${id}`);
  }
  getModId() { return this.descriptor.modid; }
  getName() { return this.metadata?.name || this.getModId(); }
  getMod() { return this.instance ?? null; }
  getMetadata() { return this.metadata ?? null; }
  getSource() { return this.candidate.getModContainer(); }
  getVersion() { return this.version ?? null; }
  getDisplayVersion() { return this.metadata?.version || this.version; }
  getSortingRules() { return this.descriptor.dependencies ?? ''; }
  getGuiClassName() { return this.descriptor.guiFactory ?? ''; }
  setEnabledState(enabled) { this.enabled = !!enabled; }
  matches(object) { return this.instance != null && this.instance === object; }
  bindMetadata(collection) {
    const id = this.getModId(), descriptor = this.descriptor;
    const supplied = collection?.getMetadataForId(id, descriptor);
    this.metadata = Object.assign(new ModMetadata(), supplied ?? descriptor, { modId: id });
    this.metadata.name ||= id;
    if (descriptor.useMetadata !== true || !this.metadata.useDependencyInformation) {
      const info = new DependencyParser(id, this.host.side).parseDependencies(this.getSortingRules());
      this.metadata.requiredMods = info.requirements;
      this.metadata.dependencies = info.dependencies;
      this.metadata.dependants = info.dependants;
    }
    const properties = descriptor.version ? null : this.host.readVersionProperties?.(this.getSource());
    const property = properties?.get?.(`${id}.version`) ?? properties?.[`${id}.version`];
    this.version = descriptor.version || property || this.metadata.version || '1.0';
    this.metadata.version ||= this.version;
    const range = descriptor.acceptedMinecraftVersions;
    this.acceptedRange = range ? VersionParser.parseRange(['[1.12]','[1.12.1]','[1.12,1.12.1]'].includes(range) ? '[1.12,1.12.2]' : range)
      : this.host.minecraftVersionRange;
  }
  acceptableMinecraftVersionRange() { return this.acceptedRange; }
  getRequirements() { return this.metadata.requiredMods; }
  getDependencies() { return this.metadata.dependencies; }
  getDependants() { return this.metadata.dependants; }
  registerBus(bus, controller) {
    if (!this.enabled) return false;
    this.host.registerLifecycle(bus, this, controller);
    return true;
  }
  constructMod(event) {
    if (!this.enabled || this.instance != null) throw new Error('Mod is disabled or already constructed');
    const loader = this.host.loaderFor(event), type = this.host.loadClass(this.className, loader);
    const custom = this.descriptor.modLanguageAdapter;
    const adapter = custom ? this.host.construct(this.host.loadClass(custom, loader)) : this.host.adapterFor(this.descriptor.modLanguage ?? 'java');
    const callbacks = new Map();
    for (const { eventType, method } of this.host.lifecycleMethods(type)) {
      if (!callbacks.has(eventType)) callbacks.set(eventType, []);
      callbacks.get(eventType).push(method);
    }
    this.instance = adapter.getNewInstance(this, type, loader, this.host.factoryMethod?.(type));
    try {
      this.host.injectProxies?.(this, type, adapter, loader);
      adapter.setInternalProxies(this, this.host.side, loader);
      this.lifecycle = callbacks;
    } catch (error) { this.instance = null; throw error; }
    return this.instance;
  }
  handleModStateEvent(event) {
    if (this.instance == null || !this.enabled) return;
    for (const method of this.lifecycle.get(this.host.eventType(event)) ?? []) this.host.invoke(method, this.instance, [event]);
  }
}
module.exports = { FMLModContainer };
