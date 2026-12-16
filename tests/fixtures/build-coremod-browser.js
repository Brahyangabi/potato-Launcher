'use strict';
// Build a standalone browser regression with the production bundle and real
// dependency jars. The only Minecraft classes included are our synthetic ones.
const fs = require('node:fs');
const path = require('node:path');
const { readAll } = require('../../tools/mod2efi/lib/zip');
const { owner, desc, container, state, baseState } = require('./coremod-block-state');
const [asmDirectory, output] = process.argv.slice(2);
if (!asmDirectory || !output) throw new Error('Usage: node tests/fixtures/build-coremod-browser.js <asm-dir> <output.html>');
const root = path.resolve(__dirname, '../..');
const name = 'foamfix-0.10.15-1.12.2.jar';
const pack = map => [...map].map(([key, bytes]) => [key, Buffer.from(bytes).toString('base64')]);
const mod = readAll(fs.readFileSync(path.join(root, name)));
const libraries = new Map([[state + '.class', baseState]]);
for (const jar of fs.readdirSync(asmDirectory).filter(file => file.endsWith('.jar')).sort()) {
  for (const [key, bytes] of readAll(fs.readFileSync(path.join(asmDirectory, jar)))) {
    if (key.endsWith('.class') && !libraries.has(key)) libraries.set(key, bytes);
  }
}
const input = { owner, desc, name, container: container.toString('base64'), mod: pack(mod), libs: pack(libraries) };
function run(input) {
  const load = name => window.ForgeJS.require('tools/forgejs/' + name + '.js');
  const { JarModule } = load('jvm/bind');
  const { createRuntime } = load('forge/runtime');
  const { prepareLaunch } = load('forge/browser-launch');
  const { nativeCoremodBridge } = load('jvm/native-coremods');
  const decode = value => Uint8Array.from(atob(value), character => character.charCodeAt(0));
  const unpack = list => new Map(list.map(([key, value]) => [key, decode(value)]));
  const { owner, desc, name } = input;
  let activeJar;
  try {
    const mod = unpack(input.mod), libs = unpack(input.libs), bytes = decode(input.container);
    function boot(withMod) {
      const bridge = nativeCoremodBridge({ has: type => type === owner, read: () => ({ bytes }) },
        [{ id: 0, owner, name: 'createState', desc }]);
      const runtime = createRuntime();
      const jar = new JarModule({ files: new Map([...libs, ...(withMod ? mod : [])]), runtime });
      runtime.useJar(jar, { deferDiscovery: true });
      activeJar = jar;
      if (withMod) {
        prepareLaunch(jar, [{ name, files: mod }], { side: 'CLIENT', backend: bridge });
        if (!runtime.invoke({ owner: 'net.minecraftforge.fml.common.Loader', name: 'isModLoaded', args: ['foamfixcore'] })) {
          throw new Error('FoamFix declared mod container was not registered');
        }
      }
      const receiver = {}, block = { $javaClass: 'net.minecraft.block.Block' };
      const native = () => ({ $javaClass: owner + '$StateImplementation' });
      const create = () => bridge.dispatch(0, native, receiver, [block, null, null]);
      const first = create(), second = create();
      const field = jar.classes.get(owner)?.fields.find(field => field.name === 'foamfix_mapper');
      const mapper = field && jar.host().getField(receiver, field.name, field.desc, owner);
      return { state: first.$javaClass || first.$jar, mapper: mapper?.$jar ?? null,
        reused: !!mapper && second.$fields?.get('owner') === mapper };
    }
    const without = boot(false), withFoamFix = boot(true);
    if (without.state !== owner + '$StateImplementation' || without.mapper ||
        withFoamFix.state !== 'pl.asie.foamfix.common.FoamyBlockState' ||
        withFoamFix.mapper !== 'pl.asie.foamfix.common.PropertyValueMapper' || !withFoamFix.reused) {
      throw new Error('Unexpected state/mapper comparison: ' + JSON.stringify({ without, withFoamFix }));
    }
    window.result = { without, withFoamFix };
  } catch (error) { window.result = { error: error.stack || error.message, calls: activeJar?.calls.slice(-16) }; }
  document.body.textContent = JSON.stringify(window.result, null, 2);
}
const script = fs.readFileSync(path.join(root, 'tools/forgejs/page/runtime.js'), 'utf8');
fs.writeFileSync(output, '<!doctype html><title>Coremod browser fixture</title><body><script>' +
  script.replace(/<\/script/gi, '<\\/script') + '\n</script><script>(' + run + ')(' + JSON.stringify(input) + ');</script>');
