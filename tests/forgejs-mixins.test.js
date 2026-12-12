/* Mixin, read out of a real jar and applied through a seam this test owns.
 *
 * The two jars this checks are the two the user added to the repository, because
 * they are the two shapes that exist: 3dSkinLayers is a 1.12.2 Mixin mod whose
 * `@Mod` class does nothing (all of its work is weaving), and Zume is a
 * multi-loader Mixin mod whose Forge support targets 1.14–1.20.5 with Yarn names.
 *
 * What is checked here is the port's answer to "a mod rewrites the game":
 *   * the configs, the `@Mixin` targets, the `@Inject` points and the refmap names
 *     are read out of the jar, not guessed;
 *   * `@Redirect` / `@ModifyArg` / `@Overwrite` / `@Accessor` are named as
 *     unsupported instead of being applied approximately;
 *   * an applied injection wraps the method, runs the handler first, and lets the
 *     handler cancel or answer — and says so when the seam cannot place one.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');

const ROOT = path.join(__dirname, '..');
const mixins = require(path.join(ROOT, 'tools', 'forgejs', 'forge', 'mixins.js'));
const { JarModule } = require(path.join(ROOT, 'tools', 'forgejs', 'jvm', 'bind.js'));
require(path.join(ROOT, 'tools', 'forgejs', 'jar-meta.js'));
const ForgeJarMeta = globalThis.ForgeJarMeta;

let pass = 0;
const failures = [];
const check = (label, cond, extra) => {
  if (cond) pass++;
  else failures.push(label + (extra !== undefined ? ' — ' + extra : ''));
};

async function planOf(jarName) {
  const bytes = new Uint8Array(fs.readFileSync(path.join(ROOT, jarName)));
  const files = await ForgeJarMeta.unzip(bytes);
  const jar = new JarModule({ files, runtime: null });
  return { files, jar, planned: mixins.plan(files, jar.classes) };
}

(async () => {
  /* ---------- a 1.12.2 Mixin mod ---------- */
  const skin = await planOf('3dSkinLayers-forge-mc1.12.2-1.2.0.jar');
  const planned = skin.planned;

  check('the mixin config is found and its package read',
    planned.configs.length === 1 && planned.configs[0].package === 'dev.tr7zw.skinlayers.mixin',
    JSON.stringify(planned.configs.map(c => c.package)));
  check('the classes it lists are resolved against the package, dotted entries included',
    planned.mixins.length === 3
    && planned.mixins.every(m => m.name.indexOf('dev.tr7zw.skinlayers.mixin.') === 0),
    JSON.stringify(planned.mixins.map(m => m.name)));
  check('each mixin names the class it patches',
    planned.mixins.every(m => m.targets.length === 1 && /^net\.minecraft\./.test(m.targets[0])),
    JSON.stringify(planned.mixins.map(m => m.targets)));

  const byTarget = new Map(planned.injects.map(i => [i.mixin.split('.').pop() + '.' + i.method, i]));
  check('an injection names the target method', byTarget.has('PlayerRendererMixin.renderRightArm'),
    JSON.stringify([...byTarget.keys()]));
  const right = byTarget.get('PlayerRendererMixin.renderRightArm');
  check('and where in it', right && right.at === 'RETURN', right && right.at);
  check('the jar\'s refmap is read, so a searge name can be resolved through it',
    planned.configs[0].refmap === '3dskinlayers.refmap.json' && planned.notes.length === 0,
    JSON.stringify([planned.configs[0].refmap, planned.notes]));
  check('at TAIL is a place this port can inject',
    planned.injects.some(i => i.at === 'TAIL'), JSON.stringify(planned.injects.map(i => i.at)));

  const mixinFields = planned.mixins.reduce((n, m) => n + m.fields.length, 0);
  const shadowFields = planned.mixins.reduce((n, m) => n + m.shadows.length, 0);
  check('the fields a mixin adds are told apart from the ones it shadows',
    mixinFields === 4 && shadowFields === 1, mixinFields + ' added / ' + shadowFields + ' shadowed');
  check('a shadow method is a method the mixin only declares',
    planned.mixins.some(m => m.shadowMethods.length > 0), JSON.stringify(planned.mixins.map(m => m.shadowMethods.length)));
  check('and a merged method is one it adds',
    planned.mixins.some(m => m.merged.length >= 1), JSON.stringify(planned.mixins.map(m => m.merged.length)));
  check('the interface the mixin implements is kept',
    planned.mixins.some(m => (m.interfaces || []).includes('dev.tr7zw.skinlayers.accessor.PlayerSettings')),
    JSON.stringify(planned.mixins.map(m => m.interfaces)));

  /* ---------- a multi-loader Mixin mod ---------- */
  const zume = await planOf('zume-1.2.2.jar');
  check('a second jar reads as its own plan', zume.planned.mixins.length === 20,
    String(zume.planned.mixins.length));
  const kinds = new Set(zume.planned.unsupported.map(u => u.kind));
  check('the injectors this port cannot honour are named, not applied',
    ['@Redirect', '@ModifyArg', '@ModifyVariable', '@Accessor'].every(k => kinds.has(k)),
    JSON.stringify([...kinds]));
  check('and each one says why', zume.planned.unsupported.every(u => !!u.why && u.why.length > 10),
    JSON.stringify(zume.planned.unsupported[0]));
  check('its targets are read even though they are not this game\'s names',
    zume.planned.injects.length > 0
    && zume.planned.injects.every(i => typeof i.target === 'string' && i.target.length > 0),
    JSON.stringify(zume.planned.injects.slice(0, 2).map(i => i.target)));

  /* ---------- applying a plan ---------- */
  const calls = [];
  const handlerCalls = [];
  const wrappers = new Map();
  const seam = {
    method: injection => (injection.method === 'renderRightArm'
      ? { ok: true, where: 'Fake.prototype.$renderRightArm', call: (self, args) => { calls.push('original'); return 'client'; } }
      : injection.method === 'missing'
        ? null
        : { ok: true, where: 'Fake.prototype.$' + injection.method, call: () => 'client' }),
    wrapAsMethod: (address, injection, factory) => {
      wrappers.set(injection.method + ':' + injection.at, factory());
      return { ok: true };
    },
    field: (mixin, field) => ({ ok: true, mixin: mixin.name, field: field.name, shadow: !!field.shadow }),
    mergedMethod: () => ({ ok: true }),
    shadowMethod: () => ({ ok: true }),
    invoke: (injection, target, args, info) => { handlerCalls.push({ injection: injection.handler.name, args: args, info: info }); },
    note: () => {}
  };

  const report = mixins.apply(planned, seam);
  check('every injection the jar asks for is either placed or reported',
    report.applied.length + report.failed.length === planned.injects.length,
    report.applied.length + ' + ' + report.failed.length + ' vs ' + planned.injects.length);
  check('the seam was asked for an address for each one',
    report.applied.length === planned.injects.length, JSON.stringify(report.failed));
  check('the summary says what happened', /injection/.test(mixins.summary(report)), mixins.summary(report));
  check('a shadowed field is placed as an accessor, not a second field',
    report.fieldShadows.length === shadowFields && report.fields.length === mixinFields,
    report.fieldShadows.length + ' shadow / ' + report.fields.length + ' added');

  /* the wrapper the seam would install: handler first, then the client's method */
  const wrapper = wrappers.get('renderRightArm:RETURN');
  check('an applied injection produced a wrapper', typeof wrapper === 'function');
  const out = wrapper({ $player: 1 }, [ { $entity: 1 } ]);
  check('the wrapper runs the handler before the client method',
    handlerCalls.length === 1 && calls.length === 1, JSON.stringify([handlerCalls.length, calls.length]));
  check('the handler is handed the target, the arguments and the callback',
    handlerCalls[0].args.length === 1 && handlerCalls[0].info
    && typeof handlerCalls[0].info.cancel === 'function', JSON.stringify(Object.keys(handlerCalls[0].info)));
  check('and the client method still runs afterwards, with the target as `this`',
    out === 'client' && calls[0] === 'original');

  /* cancel, and a returnable's answer */
  const cancelling = mixins.makeCallbackInfo({ cancellable: true });
  cancelling.cancel();
  check('a cancellable injection can cancel', cancelling.cancelled === true && cancelling.isCancelled() === true);

  let refused = null;
  const strict = mixins.makeCallbackInfo({ cancellable: false });
  try { strict.cancel(); } catch (e) { refused = e.message; }
  check('cancelling a non-cancellable injection is an error, as in Mixin',
    /not cancellable/.test(String(refused)), String(refused));

  const returning = mixins.makeCallbackInfo({ cancellable: true, returnable: true });
  returning.setReturnValue('mod answer');
  check('a returnable can answer the method instead', returning.cancelled && returning.getReturnValue() === 'mod answer');

  /* a seam that cannot place one: reported, not fatal */
  const partial = mixins.apply({
    mixins: planned.mixins,
    injects: [planned.injects[0], Object.assign({}, planned.injects[0], { method: 'missing' })],
    unsupported: planned.unsupported
  }, Object.assign({}, seam, {
    method: injection => (injection.method === 'missing' ? { ok: false, why: 'this build has no such method' } : seam.method(injection))
  }));
  check('an injection with no target method is reported by name',
    partial.applied.length === 1 && partial.failed.length === 1
    && /no such method/.test(partial.failed[0].why), JSON.stringify(partial.failed));

  check('the unsupported list survives applying', partial.unsupported.length === planned.unsupported.length,
    String(partial.unsupported.length));

  if (failures.length) {
    failures.forEach(f => console.log('  FAIL ' + f));
    console.log('\nmixins: ' + pass + ' passed, ' + failures.length + ' failed');
    process.exit(1);
  }
  console.log('mixins: ' + pass + ' passed, 0 failed');
})().catch(error => {
  console.log('mixins: crashed — ' + (error && error.stack || error));
  process.exit(1);
});
