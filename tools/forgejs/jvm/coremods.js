'use strict';
const { compat } = require('../bytes');
const { parse } = require('../../mod2efi/lib/classfile');
const { ASMTransformerWrapper } = require('./forge-transformers');
const { JavaList, JavaMap } = require('../forge/jdk');
const PLUGIN = 'net.minecraftforge.fml.relauncher.IFMLLoadingPlugin';
const CALL_HOOK = 'net.minecraftforge.fml.relauncher.IFMLCallHook';
const TRANSFORMER = 'net.minecraft.launchwrapper.IClassTransformer';
const STRING = 'Ljava/lang/String;';
const ACCESS_BASE = 'net.minecraftforge.fml.common.asm.transformers.AccessTransformer';
const dotted = name => String(name).replace(/\//g, '.');

function discoverCoremods(jars, module) {
  const result = [], seen = new Set();
  jars.forEach(({ name, files }, index) => {
    const manifest = [...files.keys()].find(key => key.toUpperCase() === 'META-INF/MANIFEST.MF');
    if (!manifest) return;
    // Only the main manifest section declares loading plugins, not entry sections.
    const text = compat(files.get(manifest)).toString('utf8').replace(/\r\n?/g, '\n').replace(/\n /g, '');
    const match = /^FMLCorePlugin:[\t ]*(\S+)[\t ]*$/im.exec(text.split(/\n\n/)[0]);
    if (!match) return;
    const plugin = dotted(match[1]);
    if (!files.has(plugin.replace(/\./g, '/') + '.class')) throw new Error(`${name}: missing core plugin class ${plugin}`);
    if (seen.has(plugin)) throw new Error(`Duplicate core plugin ${plugin}`);
    seen.add(plugin);
    const meta = module.classes.get(plugin);
    const annotation = key => meta?.annotations.find(a => a.type === `${PLUGIN}$${key}`)?.values?.value;
    const version = annotation('MCVersion');
    if (version && version !== '1.12.2') throw new Error(`${plugin}: requires Minecraft ${version}`);
    result.push({ name, plugin, index, displayName: annotation('Name') || plugin.split('.').pop(), sortingIndex: Number(annotation('SortingIndex') ?? 0),
      exclusions: [plugin, ...[].concat(annotation('TransformerExclusions') ?? []).map(dotted)] });
  });
  return result.sort((a, b) => a.sortingIndex - b.sortingIndex || a.index - b.index);
}

function createCoremodPipeline(module, plugins, options = {}) {
  const transformers = [], accessTransformers = [], declaredAccess = [], modContainers = [];
  const defined = new Set(), active = new Set(), runningTransformers = new Set();
  let ready = false, attempted = false;
  const invoke = (owner, name, desc, receiver, args = []) => module.invokeJar(owner, name, desc, args, receiver);
  const construct = owner => {
    const instance = module.instanceOf(owner);
    invoke(owner, '<init>', '()V', instance);
    return instance;
  };
  const implementsType = (owner, wanted, seen = new Set()) => {
    if (!owner || seen.has(owner)) return false;
    if (owner === wanted) return true;
    seen.add(owner);
    const model = module.classes.get(owner);
    return !!model && [...model.interfaces, model.superName].some(name => implementsType(name, wanted, seen));
  };
  const optional = (spec, plugin, method) => module.declaresMethod?.(spec.plugin, method, '()'+STRING)
    ? invoke(spec.plugin, method, '()'+STRING, plugin) : null;
  return {
    getAccessTransformers: () => accessTransformers.slice(),
    getModContainers: () => modContainers.slice(),
    initialize() {
      if (attempted) throw new Error('Coremod startup already attempted');
      attempted = true;
      for (const spec of plugins) {
        if (!implementsType(spec.plugin, PLUGIN)) throw new Error(`${spec.plugin} does not implement ${PLUGIN}`);
        const plugin = construct(spec.plugin);
        const names = invoke(spec.plugin, 'getASMTransformerClass', `()[${STRING}`, plugin);
        const launchData = { mcLocation: null, coremodLocation: null,
          coremodList: new JavaList(plugins.map(entry => entry.plugin)),
          runtimeDeobfuscationEnabled: true, ...options.data?.(spec) };
        const data = new JavaMap(Object.entries(launchData));
        for (const name of names?.data ?? names ?? []) {
          const owner = dotted(name);
          if (!implementsType(owner, TRANSFORMER)) throw new Error(`${owner} does not implement ${TRANSFORMER}`);
          const instance = construct(owner);
          const wrapper = new ASMTransformerWrapper(spec.plugin, owner, (raw, target, signed) =>
            invoke(owner, 'transform', `(${STRING}${STRING}[B)[B`, instance, [raw, target, signed]));
          transformers.push({ spec, owner, wrapper });
        }
        invoke(spec.plugin, 'injectData', '(Ljava/util/Map;)V', plugin, [data]);
        const setup = optional(spec, plugin, 'getSetupClass');
        if (setup != null) {
          const owner = dotted(setup);
          if (!implementsType(owner, CALL_HOOK)) throw new Error(`${owner} does not implement ${CALL_HOOK}`);
          const hook = construct(owner);
          const callData = new JavaMap(['runtimeDeobfuscationEnabled','mcLocation','coremodLocation'].map(key => [key,launchData[key]]));
          callData.put('classLoader', options.classLoader ?? { $classLoader: true, $javaClass: 'net.minecraft.launchwrapper.LaunchClassLoader' });
          callData.put('deobfuscationFileName', options.deobfuscationFileName ?? '/deobfuscation_data-1.12.2.lzma');
          invoke(owner, 'injectData', '(Ljava/util/Map;)V', hook, [callData]);
          const result = module.declaresMethod?.(owner, 'call', '()Ljava/lang/Void;') ? '()Ljava/lang/Void;' : '()Ljava/lang/Object;';
          invoke(owner, 'call', result, hook);
        }
        const container = optional(spec, plugin, 'getModContainerClass');
        if (container != null) modContainers.push(dotted(container));
        const access = optional(spec, plugin, 'getAccessTransformerClass');
        if (access != null) {
          const owner = dotted(access);
          accessTransformers.push(owner);
          if (options.installDeclaredAccess) {
            if (!implementsType(owner, ACCESS_BASE) && !implementsType(owner, TRANSFORMER)) throw new Error(`${owner} is not an access transformer`);
            const instance = construct(owner);
            const desc = `(${STRING}${STRING}[B)[B`;
            const wrapper = new ASMTransformerWrapper(spec.plugin, owner, (raw, target, signed) =>
              module.invokeFromHost({ kind: 'invokevirtual', owner, name: 'transform', desc, receiver: instance, args: [raw, target, signed] }));
            declaredAccess.push({ spec, owner, wrapper });
          }
        }
      }
      ready = true;
      return transformers.map(t => t.owner);
    },
    define(rawName, mappedName, input, install) {
      if (!ready) throw new Error('Coremod pipeline is not initialized');
      const target = dotted(mappedName);
      if (defined.has(target) || active.has(target)) throw new Error(`Class already defining or defined: ${target}`);
      active.add(target);
      try {
        let bytes = Uint8Array.from(input);
        const original = dotted(parse(compat(bytes)).name);
        const raw = dotted(rawName);
        const globalExclusions = [...(module.runtime?.launchTransformerExclusions ?? [])];
        const excluded = prefixes => prefixes.some(prefix => raw.startsWith(prefix) || target.startsWith(prefix));
        function accept(output, owner) {
          if (!Array.isArray(output) && !ArrayBuffer.isView(output)) throw new Error(`${owner} did not return class bytes for ${target}`);
          bytes = Uint8Array.from(output);
          if (dotted(parse(compat(bytes)).name) !== original) throw new Error(`${owner} changed the class identity of ${target}`);
        }
        if (!excluded(globalExclusions)) for (const stage of options.before ?? []) {
          const output = stage.transform(raw, target, bytes);
          if (output !== bytes) accept(output, stage.constructor.name);
        }
        for (const { spec, owner, wrapper } of [...declaredAccess, ...transformers]) {
          // A transformer may resolve one of its own dependencies on its first
          // invocation. Other transformers still get that definition, but the
          // running instance must not recursively re-enter itself.
          if (runningTransformers.has(wrapper) || excluded(spec.exclusions) || excluded(globalExclusions)) continue;
          const signed = Array.from(bytes, byte => byte << 24 >> 24);
          runningTransformers.add(wrapper);
          try {
            const output = wrapper.transform(raw, target, signed);
            accept(output?.data ?? output, owner);
          } finally { runningTransformers.delete(wrapper); }
        }
        if (!excluded(globalExclusions)) for (const stage of options.after ?? []) {
          const output = stage.transform(raw, target, bytes);
          if (output !== bytes) accept(output, stage.constructor.name);
        }
        const result = install(target, bytes);
        defined.add(target);
        return result;
      } finally { active.delete(target); }
    }
  };
}

// An interpreter-owned definition source. It does not replace already-compiled
// TeaVM classes; a client backend must route game calls to these definitions.
function interpretedClassDefinitions(module, source, pluginData) {
  return { pluginData, install(pipeline) { module.classes.useClassSource(source, pipeline); } };
}

module.exports = { discoverCoremods, createCoremodPipeline, interpretedClassDefinitions };
