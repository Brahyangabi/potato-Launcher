'use strict';
const { ModCandidate, ModDiscoverer } = require('./mod-discovery');
const { ModAPIManager, ModContainerFactory, ModClassLoader, InjectedModContainer } = require('./mod-containers');
const { FMLLaunchHandler, FMLTweaker, FMLServerTweaker } = require('./launch-lifecycle');
const { ClassPatchManager } = require('./class-patches');
const { layout, SideTransformer, EventSubscriberTransformer, EventSubscriptionTransformer, TerminalTransformer, ModAccessTransformer, PatchingTransformer, ModAPITransformer } = require('../jvm/forge-transformers');
const { discoverCoremods, createCoremodPipeline } = require('../jvm/coremods');
const { FMLRelaunchLog, DuplicateModsFoundException, WrongMinecraftVersionException } = require('./startup-services');
const { specs: hostedEvents, ROOT: EVENT } = require('./gameplay-events');
const { DefaultArtifactVersion, VersionParser } = require('./versioning');

class DiscoveredMod {
  constructor(mainClass, candidate, annotation) { Object.assign(this, { mainClass, candidate, annotation }); }
  shouldLoadInEnvironment() { return (!this.annotation.clientSideOnly || this.candidate.side === 'CLIENT') &&
      (!this.annotation.serverSideOnly || this.candidate.side === 'SERVER'); }
}
function prepareLaunch(jar, sources, { side, backend, log = console, strictMinecraftVersion = false } = {}) {
  const discovery = new ModDiscoverer(), inputClasses = new Map(), candidates = [];
  const factory = new ModContainerFactory(DiscoveredMod, log);
  for (const { name, files } of sources) {
    const candidate = new ModCandidate(name, files);
    candidate.side = side;
    discovery.addCandidate(candidate);
    candidates.push(candidate);
    for (const [entry, bytes] of files) if (entry.endsWith('.class') && !entry.startsWith('META-INF/')) {
      inputClasses.set(entry.slice(0, -6).replace(/\//g, '.'), bytes);
    }
  }
  discovery.identifyMods({ factory });
  const api = new ModAPIManager({ warn: message => log.warn?.(message) });
  const mods = candidates.flatMap(candidate => candidate.getContainedMods());
  const byId = new Map(), dupes = new Map(), diagnostics = [];
  for (const mod of mods) {
    const id = mod.modid, previous = byId.get(id);
    const version = mod.acceptedMinecraftVersions;
    if (version && version !== '*') {
      const range = VersionParser.parseRange(version);
      if (!range.containsVersion(new DefaultArtifactVersion('1.12.2'))) {
        const mismatch = new WrongMinecraftVersionException({ getModId: () => id, getSource: () => mod.source, acceptableMinecraftVersionRange: () => range }, '1.12.2');
        if (strictMinecraftVersion) throw mismatch;
        // Existing browser instances intentionally run some 1.12-targeted
        // mods on 1.12.2. Warn without changing that compatibility policy.
        mismatch.printStackTrace({ println: line => diagnostics.push(line) });
      }
    }
    if (previous) {
      const files = dupes.get(previous) ?? new Set([previous.getSource()]);
      files.add(mod.source);
      dupes.set(previous, files);
    } else byId.set(id, { getModId: () => id, getSource: () => mod.source });
  }
  if (dupes.size) throw new DuplicateModsFoundException(dupes);
  const ids = new Set(mods.map(mod => mod.modid));
  const optional = new ModAPITransformer({ isModLoaded: id => ids.has(id), hasAPI: id => api.hasAPI(id) });
  const installed = [];
  const loader = new ModClassLoader({
    loadClass: owner => jar.classes.get(owner),
    registerTransformer(name) {
      if (name !== 'net.minecraftforge.fml.common.asm.transformers.ModAPITransformer') throw new Error('Unexpected browser API transformer ' + name);
      installed.push(optional);
    },
    getTransformers: () => installed,
  }, {});
  api.manageAPI(loader, discovery);
  const patches = new ClassPatchManager();
  patches.setup(backend?.binaryPatches ?? [], side);
  const access = new ModAccessTransformer();
  for (const { name, files } of sources) access.addJar(name, files);
  const before = [new PatchingTransformer(patches), new SideTransformer(side), new EventSubscriberTransformer(), access, optional];
  // Walk raw headers rather than defining parent classes during transformation.
  // Forward declarations and side-specific mod classes cannot trigger loading
  // here. Unknown/external ancestry is not assumed to be a Forge event.
  function isEventParent(owner) {
    const visited = new Set();
    let name = owner;
    while (name && !visited.has(name)) {
      if (name === EVENT) return true;
      visited.add(name);
      const bytes = inputClasses.get(name);
      if (bytes) {
        try { name = layout(bytes instanceof Uint8Array ? bytes : Uint8Array.from(bytes)).superName?.replaceAll('/', '.'); }
        catch { return false; }
      } else {
        name = Object.hasOwn(hostedEvents, name) ? hostedEvents[name].parent : null;
      }
    }
    return false;
  }
  const after = [new EventSubscriptionTransformer(isEventParent), new TerminalTransformer(message => log.warn?.(message))];
  const blackboard = new Map(), classLoaderExclusions = new Set();
  const logger = new FMLRelaunchLog(() => ({ log(level, text, cause) {
    const method = ({ WARN: 'warn', ERROR: 'error', DEBUG: 'debug', TRACE: 'debug' })[level] ?? 'info';
    if (cause) log[method]?.(text, cause); else log[method]?.(text);
  } }));
  let plugins, pipeline, transformers;
  const host = {
    blackboard,
    redirectOutput() { jar.runtime.redirectLaunchOutput?.(); },
    setupLibraries() { /* Browser classpath inputs already resolved before startup. */ },
    handleCoremods() {
      plugins = discoverCoremods(sources, jar);
      if (plugins.length && !backend) {
        const error = new Error('Coremods found, but this client does not provide transformable class definitions: ' + plugins.map(entry => entry.plugin).join(', '));
        error.coremods = { plugins: plugins.map(entry => entry.plugin), installed: false, status: 'missing-class-definition-backend' };
        throw error;
      }
    },
    injectTransformers() {
      pipeline = createCoremodPipeline(jar, plugins, { before, after, installDeclaredAccess: true,
        deobfuscationFileName: handler.injection.deobfuscationDataName(), data: backend?.pluginData?.bind(backend) });
      transformers = pipeline.initialize();
      if (backend) backend.install(pipeline, jar);
      jar.classes.useLocalTransformer((owner, bytes) => {
        if (!inputClasses.has(owner) || [...classLoaderExclusions].some(prefix => owner.startsWith(prefix))) return bytes;
        return pipeline.define(owner, owner, bytes, (_, output) => output);
      });
    },
  };
  const handler = new FMLLaunchHandler(host);
  const tweaker = side === 'SERVER' ? new FMLServerTweaker(host, handler) : new FMLTweaker(host, handler);
  tweaker.acceptOptions([], null, null, 'ForgeJS');
  // A worker and the main thread each own independent loader state.
  tweaker.injectIntoClassLoader({ addClassLoaderExclusion: prefix => classLoaderExclusions.add(prefix),
    addTransformerExclusion: prefix => jar.runtime.launchTransformerExclusions.add(prefix) });
  jar.runtime.useDiscoveredAPIs?.(api);
  jar.runtime.useModLifecycleLoader?.(loader);
  for (const owner of pipeline.getModContainers()) {
    const instance = jar.instanceOf(owner);
    jar.invokeJar(owner, '<init>', '()V', [], instance);
    const metadata = jar.invokeFromHost({ kind: 'invokevirtual', owner, name: 'getMetadata', desc: '()Lnet/minecraftforge/fml/common/ModMetadata;', receiver: instance, args: [] });
    const source = sources.find(entry => entry.files.has(owner.replace(/\./g, '/') + '.class'))?.name;
    const container = new InjectedModContainer({
      getModId: () => metadata.modId, getName: () => metadata.name, getVersion: () => metadata.version,
      getMetadata: () => metadata, getMod: () => instance,
    }, source);
    jar.runtime.registerInjectedContainer(container, owner, instance);
    handler.injection.containers.push(owner);
  }
  jar.runtime.useInjectionData?.(handler.injection);
  logger.fine('Prepared %s mod JAR(s) for %s', sources.length, side);
  return { mods, api, pipeline, plugins, transformers, diagnostics, injection: handler.injection };
}
module.exports = { prepareLaunch };
