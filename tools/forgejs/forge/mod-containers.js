'use strict';
const { DefaultArtifactVersion, VersionParser } = require('./versioning');
const API = 'net.minecraftforge.fml.common.API';
const MOD = 'net.minecraftforge.fml.common.Mod';
const standard = Object.freeze(['jinput.jar', 'lwjgl.jar', 'lwjgl_util.jar', 'rt.jar']);
const libraryPrefixes = ('launchwrapper asm-all akka-actor_2.11 config scala jopt-simple lzma realms httpclient httpcore vecmath trove4j icu4j-core-mojang codecjorbis codecwav libraryjavawound librarylwjglopenal soundsystem netty-all guava commons-lang3 commons-compress commons-logging commons-io commons-codec jinput jutils gson authlib log4j-api log4j-core lwjgl lwjgl_util twitch jline jna platform oshi-core netty libraryjavasound fastutil').split(' ');

class ModClassLoader {
  constructor(parent, host) { Object.assign(this, { parent, host, sources: [] }); }
  addFile(file) { this.parent.addURL(this.host.fileURL(file)); this.sources.push(file); }
  loadClass(name) { return this.parent.loadClass(name); }
  getParentSources() {
    return [...this.parent.getSources()].map(value => new URL(value)).filter(url => url.protocol === 'file:').map(url => this.host.fromFileURL(url));
  }
  getDefaultLibraries() { return standard; }
  isDefaultLibrary(file) {
    if (this.host.javaHome && this.host.absolutePath(file).startsWith(this.host.javaHome)) return true;
    const name = this.host.basename(file);
    return name.endsWith('.jar') && libraryPrefixes.some(prefix => name.startsWith(prefix + '-'));
  }
  clearNegativeCacheFor(classes) { this.parent.clearNegativeEntries(classes); }
  addModAPITransformer(table) {
    this.parent.registerTransformer('net.minecraftforge.fml.common.asm.transformers.ModAPITransformer');
    const transformer = [...this.parent.getTransformers()].at(-1);
    transformer.initTable(table);
    return transformer;
  }
  containsSource(file) {
    this.parentURLs ??= new Set([...this.parent.getURLs()].map(String));
    return this.parentURLs.has(String(this.host.fileURL(file)));
  }
}

class ModContainerFactory {
  constructor(defaultContainer, log) { this.types = new Map(); this.log = log; this.registerContainerType(MOD, defaultContainer); }
  registerContainerType(type, container) {
    if (typeof container !== 'function' || typeof container.prototype?.shouldLoadInEnvironment !== 'function') {
      throw new TypeError('Mod container must be constructible and implement shouldLoadInEnvironment');
    }
    this.types.set(type, container);
  }
  build(parser, _source, candidate) {
    for (const annotation of parser.getAnnotations()) {
      const container = this.types.get(annotation.getASMType());
      if (!container) continue;
      try {
        const mod = new container(parser.getASMType(), candidate, annotation.getValues());
        return mod.shouldLoadInEnvironment() ? mod : null;
      } catch (error) {
        this.log?.error?.('Unable to construct mod container', error);
        return null;
      }
    }
    return null;
  }
}

class InjectedModContainer {
  constructor(container, source = null) { this.wrappedContainer = container; this.source = source ?? 'minecraft.jar'; }
  getSource() { return this.source; }
  isImmutable() { return true; }
  shouldLoadInEnvironment() { return true; }
  getWrappedWorldAccessContainer() {
    const mod = this.wrappedContainer;
    return typeof mod.getDataForWriting === 'function' && typeof mod.readData === 'function' ? mod : null;
  }
  toString() { return `Wrapped{${this.wrappedContainer}}`; }
}
for (const name of ('getModId getName getVersion getMetadata bindMetadata setEnabledState getRequirements getDependencies getDependants getSortingRules registerBus matches getMod getProcessedVersion getDisplayVersion acceptableMinecraftVersionRange getSigningCertificate getCustomModProperties getCustomResourcePackClass getSharedModDescriptor canBeDisabled getGuiClassName getOwnedPackages getUpdateUrl setClassVersion getClassVersion').split(' ')) {
  Object.defineProperty(InjectedModContainer.prototype, name, { value(...args) { return this.wrappedContainer[name](...args); } });
}

const idOf = mod => mod.getModId?.() ?? mod.modid ?? mod.modId;
class APIContainer {
  constructor(id, version, source, owner) {
    Object.assign(this, { id, version, source, owner, artifact: new DefaultArtifactVersion(id, version), packages: new Set(), referents: new Map(), selfReferenced: false });
  }
  getModId() { return this.id; }
  getVersion() { return this.version; }
  getName() { return 'API: ' + this.id; }
  getSource() { return this.source; }
  getProcessedVersion() { return this.artifact; }
  getDependencies() { return this.selfReferenced ? [] : [this.owner]; }
  getDependants() { return [...this.referents.values()]; }
  addReference(id) { if (!this.referents.has(id)) this.referents.set(id, VersionParser.parseVersionReference(id)); }
}
class ModAPIManager {
  constructor({ warn } = {}) { this.containers = new Map(); this.warn = warn; }
  registerDataTableAndParseAPI(table) {
    this.dataTable = table;
    this.containers.clear();
    for (const record of table.getAll(API)) {
      const name = record.getClassName();
      if (!name.endsWith('.package-info')) continue;
      const { provides, owner, apiVersion } = record.getAnnotationInfo(), candidate = record.getCandidate();
      if (![provides, owner, apiVersion].every(value => typeof value === 'string' && value.length)) {
        this.warn?.(`Ignoring incomplete @API declaration on ${name}`);
        continue;
      }
      const ownerVersion = VersionParser.parseVersionReference(owner);
      let api = this.containers.get(provides);
      if (!api) {
        api = new APIContainer(provides, apiVersion, candidate.getModContainer(), ownerVersion);
        this.containers.set(provides, api);
      } else if (api.owner.toString() !== ownerVersion.toString() || api.version !== apiVersion) {
        this.warn?.(`Conflicting declarations for API ${provides}`);
      }
      api.packages.add(name.slice(0, -'.package-info'.length));
      for (const mod of candidate.getContainedMods()) if (idOf(mod) !== ownerVersion.getLabel()) api.addReference(idOf(mod));
    }
    for (const api of this.containers.values()) {
      for (const pkg of api.packages) for (const candidate of table.getCandidatesFor(pkg)) {
        const ids = candidate.getContainedMods().map(idOf);
        if (!ids.includes(api.owner.getLabel())) for (const id of ids) api.addReference(id);
      }
      const visited = new Set();
      for (let parent = this.containers.get(api.owner.getLabel()); parent && !visited.has(parent); parent = this.containers.get(parent.owner.getLabel())) {
        if (parent === api) { api.selfReferenced = true; break; }
        visited.add(parent);
        api.referents.delete(parent.owner.getLabel());
      }
    }
  }
  manageAPI(loader, discoverer) { this.registerDataTableAndParseAPI(discoverer.getASMTable()); this.transformer = loader.addModAPITransformer(this.dataTable); }
  injectAPIModContainers(mods, lookup) { for (const [id, api] of this.containers) { mods.push(api); lookup.set(id, api); } }
  cleanupAPIContainers(mods) {
    for (let i = mods.length - 1; i >= 0; i--) if (this.containers.get(idOf(mods[i])) === mods[i]) mods.splice(i, 1);
  }
  hasAPI(id) { return this.containers.has(id); }
  getAPIList() { return this.containers.values(); }
}
module.exports = { ModClassLoader, ModContainerFactory, InjectedModContainer, ModAPIManager };
