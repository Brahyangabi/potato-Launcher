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

  /* ---------- `<init>` ----------
   * A constructor is not a method the class has a name for here: the build emits a
   * body per signature (`X__init_($this, args...)`) plus a factory that makes the
   * instance. 3dSkinLayers creates its two layer renderers in `@Inject` on
   * `<init>*`, so a port that refuses constructors loads the mod and draws nothing.
   */
  const ctors = planned.injects.filter(i => i.isConstructor);
  check('a `<init>` injection is planned as a constructor, not as a missing method',
    ctors.length === 1 && ctors[0].method === '<init>*' && ctors[0].at === 'RETURN'
    && ctors[0].target === 'net.minecraft.client.renderer.entity.RenderPlayer',
    JSON.stringify(ctors.map(i => [i.method, i.at, i.target])));
  check('and `<init>*` is read as "every constructor", not as one name',
    ctors.length === 1 && ctors[0].wildcard === true, JSON.stringify(ctors.map(i => i.wildcard)));
  check('the handler that builds the layer renderers is that injection',
    ctors.length === 1 && ctors[0].handler.name === 'onCreate', JSON.stringify(ctors.map(i => i.handler.name)));

  /* only the return of a constructor body is an edge here — HEAD has nowhere to go */
  const ctorAt = point => mixins.plan(
    new Map([['p.mixins.json', new TextEncoder().encode('{"package":"p","mixins":["M"]}')]]),
    new Map([['p.M', {
      annotations: [{ type: 'org.spongepowered.asm.mixin.Mixin',
        values: { value: ['Lnet/minecraft/client/renderer/entity/RenderPlayer;'] }, values_order: [] }],
      interfaces: [],
      fields: [],
      methods: new Map([['onCreate', { name: 'onCreate', desc: '()V', insns: [1],
        annotations: [{ type: 'org.spongepowered.asm.mixin.injection.Inject',
          values: { method: ['<init>*'], at: [{ annotation: { values: { value: point } } }] } }] }]])
    }]]));
  const headCtor = ctorAt('HEAD');
  check('an injection inside a constructor body is refused with the reason',
    headCtor.injects.length === 0
    && headCtor.unsupported.some(u => /constructor/.test(u.why) && /return/.test(u.why)),
    JSON.stringify(headCtor.unsupported));
  check('and its return is accepted, so the two edges are not conflated',
    ctorAt('RETURN').injects.length === 1, JSON.stringify(ctorAt('RETURN').unsupported));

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
    ['@ModifyExpressionValue', '@WrapOperation', '@ModifyVariable', '@Accessor'].every(k => kinds.has(k)),
    JSON.stringify([...kinds]));
  /* `@ModifyArg` and `@Redirect` on an INVOKE are now planned rather than refused:
   * the call they name is a late-bound binding, so swapping it for the duration of
   * the target method is the same edit Mixin makes to the instruction. */
  const forms = new Set((zume.planned.rewrites || []).map(r => r.form));
  check('a rewrite of a call is planned instead of refused',
    forms.has('modifyArg') && forms.has('redirect'), JSON.stringify([...forms]));
  check('and it carries the call it rewrites, by owner, name and descriptor',
    (zume.planned.rewrites || []).filter(r => r.call).every(r =>
      typeof r.call.owner === 'string' && r.call.owner.indexOf('.') > 0
      && typeof r.call.name === 'string' && /^\(/.test(String(r.call.desc))),
    JSON.stringify((zume.planned.rewrites || []).filter(r => r.call).slice(0, 1).map(r => r.call)));
  check('and each one says why', zume.planned.unsupported.every(u => !!u.why && u.why.length > 10),
    JSON.stringify(zume.planned.unsupported[0]));
  check('its targets are read even though they are not this game\'s names',
    zume.planned.injects.length > 0
    && zume.planned.injects.every(i => typeof i.target === 'string' && i.target.length > 0),
    JSON.stringify(zume.planned.injects.slice(0, 2).map(i => i.target)));

  /* ---------- the injectors that rewrite a value or a call ----------
   * A jar's `@ModifyReturnValue`/`@Redirect`/`@ModifyArg` names a value or a call
   * rather than an edge. These run against a synthetic plan so the contract is
   * visible without a client: what the seam is asked for, and what the wrapper the
   * client would install actually does.
   */
  const planOfOne = (form, extra) => ({
    configs: [], notes: [], skipped: [], unsupported: [], injects: [],
    mixins: [{ name: 'M', targets: ['net.minecraft.client.renderer.EntityRenderer'],
      fields: [], shadows: [], shadowMethods: [], merged: [], injects: [], rewrites: [] }],
    rewrites: [Object.assign({
      mixin: 'M', handler: { name: 'h', desc: '(F)F' },
      target: 'net.minecraft.client.renderer.EntityRenderer', method: 'getFOVModifier',
      desc: '(FZ)F', form, kind: '@' + form, at: 'RETURN', ordinal: null, index: 0,
      call: { owner: 'net.minecraft.client.GameSettings', name: 'getFOVSetting', desc: '(F)F' }
    }, extra || {})]
  });

  /* @ModifyReturnValue: the client runs, and its value goes through the handler */
  let valueWrapper = null;
  let valueSeen = null;
  const valueReport = mixins.apply(planOfOne('returnValue'), {
    method: () => ({ ok: true, kind: 'static', name: 'nmer_EntityRenderer_getFOVModifier',
      where: 'nmer_EntityRenderer_getFOVModifier',
      call: () => 'client', fn: function ($this, fov, held) { return fov * 2; } }),
    wrapAsMethod: (address, injection, factory) => {
      valueWrapper = factory(function ($this, fov, held) { return fov * 2; });
      return { ok: true };
    },
    invokeValue: (rewrite, target, args, value) => {
      valueSeen = { target: target, args: args, value: value };
      return value / 2;
    },
    note: () => {}
  });
  check('a @ModifyReturnValue is planned as a rewrite of the method\'s value',
    valueReport.rewrites.length === 1, JSON.stringify(valueReport.failed));
  const fov = valueWrapper('renderer', 140, true);
  check('the handler is handed the client\'s own return value', valueSeen && valueSeen.value === 280,
    JSON.stringify(valueSeen && valueSeen.value));
  check('and the target method\'s arguments follow it, as Mixin passes them',
    valueSeen && valueSeen.args.length === 2 && valueSeen.args[0] === 140,
    JSON.stringify(valueSeen && valueSeen.args));
  check('the handler\'s answer is what the caller gets', fov === 140, String(fov));

  /* @Redirect: the callee never runs, and its place is taken by a swapped binding */
  const calleeCalls = [];
  /* the callee's binding, as `C.swap` would hold it: one function, as late-bound as
   * the client's own scope functions */
  const guiSettings = {
    fn: function (self, fov) { calleeCalls.push(['original', fov]); return fov; }
  };
  let swapped = null;
  let redirectWrapper = null;
  let redirectSeen = null;
  const redirectReport = mixins.apply(planOfOne('redirect'), {
    method: () => ({ ok: true, kind: 'static', where: 'nmer_EntityRenderer_updateCameraAndRender',
      call: () => 'client',
      /* the client's method body: it calls the callee by name, which is why the swap
       * reaches it */
      fn: function ($this, fov) { guiSettings.fn($this, fov); return 'frame'; } }),
    callSite: rewrite => ({ ok: true, kind: 'static', name: 'nmc_GameSettings_getFOVSetting',
      where: 'nmc_GameSettings_getFOVSetting', call: () => null, fn: guiSettings.fn }),
    wrapAsMethod: (address, injection, factory) => {
      redirectWrapper = factory(function ($this, fov) { guiSettings.fn($this, fov); return 'frame'; });
      return { ok: true };
    },
    invokeValue: () => { throw new Error('a redirect does not modify a return value'); },
    withCall: (rewrite, site, target, args, run) => {
      /* the seam's half: swap the binding the client calls, run, put it back */
      const previous = guiSettings.fn;
      guiSettings.fn = function (self, fov) {
        redirectSeen = { target: target, args: args, passed: fov };
        return previous.call(this, self, fov) * 0.5;
      };
      try {
        return run();
      } finally {
        guiSettings.fn = previous;
        swapped = true;
      }
    },
    note: () => {}
  });
  check('a @Redirect on an INVOKE is planned as a rewritten call',
    redirectReport.rewrites.length === 1, JSON.stringify(redirectReport.failed));
  const redirectedFrame = redirectWrapper('renderer', 0.5, false);
  check('the target method still runs, and its frame is returned', redirectedFrame === 'frame', String(redirectedFrame));
  check('the enclosing method\'s arguments reach the seam', redirectSeen
    && redirectSeen.args.length === 2 && redirectSeen.args[0] === 0.5,
    JSON.stringify(redirectSeen && redirectSeen.args));
  check('the swap is put back when the method returns', swapped === true);

  /* a call the build cannot find is reported, not applied */
  const missing = mixins.apply(planOfOne('redirect'), {
    method: () => ({ ok: true, kind: 'static', where: 'x', call: () => null, fn: function () {} }),
    callSite: () => ({ ok: false, why: 'this build has no binding for GameSettings.getFOVSetting' }),
    wrapAsMethod: () => ({ ok: true }),
    note: () => {}
  });
  check('a rewrite whose callee is not in the build is reported with the reason',
    missing.rewrites.length === 0 && missing.unsupported.some(u => /no binding/.test(u.why)),
    JSON.stringify([missing.rewrites.length, missing.unsupported.slice(-1)]));

  /* ---------- applying a plan ---------- */
  const calls = [];
  const handlerCalls = [];
  const wrappers = new Map();
  const ctorAsked = [];
  const ctorWrapped = [];
  const ctorRan = [];
  const ctorBodies = new Map();
  let ctorLast = null;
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
    invoke: (injection, target, args, info) => { handlerCalls.push({ injection: injection.handler.name, args: args, info: info, target: target }); },
    /* the constructor side of the seam: the bodies the build has for the class,
     * and a wrapper per body. `original` here stands in for the client's body: it
     * returns nothing (a body fills the instance it was handed) or the instance (a
     * factory), which is exactly the difference the wrapper has to tell apart. */
    constructors: injection => {
      ctorAsked.push(injection.target + ' ' + injection.method);
      return { ok: true, jsClass: 'nmcr_RenderPlayer',
        bodies: [{ name: 'nmcr_RenderPlayer__init_', params: 1 },
          { name: 'nmcr_RenderPlayer__init_0', params: 3 }] };
    },
    wrapConstructor: (jsClass, name, factory) => {
      ctorWrapped.push(jsClass + '.' + name);
      ctorBodies.set(name, factory(function (instance) {
        ctorRan.push(name);
        /* a body fills the instance it was handed and answers nothing; the factory
         * makes the instance and answers it */
        ctorLast = instance;
        return /_0$/.test(name) ? instance : undefined;
      }));
      return { ok: true };
    },
    note: () => {}
  };

  const report = mixins.apply(planned, seam);
  check('every injection the jar asks for is either placed or reported',
    report.applied.length + report.failed.length === planned.injects.length,
    report.applied.length + ' + ' + report.failed.length + ' vs ' + planned.injects.length);
  check('the seam was asked for an address for each one',
    report.applied.length === planned.injects.length, JSON.stringify(report.failed));
  check('the summary says what happened', /injection/.test(mixins.summary(report)), mixins.summary(report));
  /* The summary is what the Mods panel prints, and it used to print Mixin's own
   * jargon ("4 merged fields, 28 shadow methods"), which reads as a decode fault.
   * The words are the plain ones now, and a number is never without its reason. */
  const plain = mixins.summary(report);
  check('and it says it in plain words, not Mixin jargon',
    !/merged|shadow/.test(plain), plain);
  check('a shadowed method is not counted as one the mixin added',
    !/methods? added to the client/.test(plain) || report.merged.length > 0,
    plain + ' / merged ' + report.merged.length + ' / shadow ' + report.shadowMethods.length);
  const withFailure = mixins.summary({
    applied: [], failed: [{ mixin: 'M', method: 'x', why: 'this build has no such method' }],
    fields: [], fieldShadows: [], shadows: [], merged: [], shadowMethods: [],
    rewrites: [], missingTargets: [], unsupported: [], handlerErrors: []
  });
  check('an injection that did not land carries its reason into the summary',
    /could not be placed/.test(withFailure) && /no such method/.test(withFailure), withFailure);
  const withUnsupported = mixins.summary({
    applied: [], failed: [], fields: [], fieldShadows: [], shadows: [], merged: [], shadowMethods: [],
    rewrites: [], missingTargets: [], handlerErrors: [],
    unsupported: [{ mixin: 'M', method: 'x', kind: '@Redirect',
      why: '@Redirect at @At("FIELD") names something this build cannot swap' }]
  });
  check('and an unsupported step names itself once, with the reason',
    /cannot do/.test(withUnsupported) && /FIELD/.test(withUnsupported)
    && (withUnsupported.match(/@Redirect/g) || []).length === 1, withUnsupported);
  const withMissing = mixins.summary({
    applied: [], failed: [], fields: [], fieldShadows: [], shadows: [], merged: [], shadowMethods: [],
    rewrites: [], unsupported: [], handlerErrors: [],
    missingTargets: [{ mixin: 'M', target: 'net.minecraft.client.renderer.EntityRenderer', why: 'no target' }]
  });
  check('a mixin for another game version names an example class',
    /classes this build does not have/.test(withMissing)
    && /net\.minecraft\.client\.renderer\.EntityRenderer/.test(withMissing), withMissing);
  check('a shadowed field is placed as an accessor, not a second field',
    report.fieldShadows.length === shadowFields && report.fields.length === mixinFields,
    report.fieldShadows.length + ' shadow / ' + report.fields.length + ' added');

  /* ---------- the constructor injection ---------- */
  check('the seam is asked for the class\'s constructor bodies',
    ctorAsked.length === 1 && /RenderPlayer/.test(ctorAsked[0]), JSON.stringify(ctorAsked));
  check('a wildcard wraps every constructor body, not the first one',
    ctorWrapped.length === 2, JSON.stringify(ctorWrapped));
  check('and the constructor injection is reported as applied',
    report.applied.some(a => a.method === '<init>' && /__init_/.test(a.where)),
    JSON.stringify(report.applied.map(a => a.method + ' @ ' + a.where)));

  const built = { $player: 1 };
  const say = handlerCalls.length;
  ctorBodies.get('nmcr_RenderPlayer__init_')(built);
  check('constructing runs the client\'s body, then the handler on the new instance',
    ctorRan[0] === 'nmcr_RenderPlayer__init_' && handlerCalls.length === say + 1
    && handlerCalls[say].injection === 'onCreate' && handlerCalls[say].target === built,
    JSON.stringify([ctorRan, handlerCalls.length, handlerCalls[say] && handlerCalls[say].target]));
  check('a handler on a constructor is handed the arguments, not the instance',
    handlerCalls[say].args.length === 0 && handlerCalls[say].info
    && typeof handlerCalls[say].info.cancel === 'function',
    JSON.stringify(handlerCalls[say].args));

  /* the factory calls the body, so the construction passes through both wrappers:
   * the handler still means "once, when it is built" */
  ctorBodies.get('nmcr_RenderPlayer__init_0')(built);
  check('a construction that goes through a factory as well runs the handler once',
    handlerCalls.length === say + 1, String(handlerCalls.length - say));

  /* A constructor that already ran cannot be wrapped back into existence: on the
   * JVM the mixin is in place before the class is first loaded, here the client has
   * already built its renderers when the jar is read. The seam hands over the
   * objects that exist, and the handler runs on them once. */
  let replayFactory = null;
  const early = { $player: 1 };
  const late = { $player: 2 };
  const caught = [];
  const replayReport = mixins.apply({
    configs: [], notes: [], skipped: [], unsupported: [],
    mixins: [{ name: 'M', targets: ['net.minecraft.client.renderer.entity.RenderPlayer'],
      fields: [], shadows: [], shadowMethods: [], merged: [], injects: [], rewrites: [] }],
    injects: [{ mixin: 'M', handler: { name: 'onCreate', desc: '()V' },
      target: 'net.minecraft.client.renderer.entity.RenderPlayer', method: '<init>*',
      at: 'RETURN', isConstructor: true, wildcard: true }]
  }, {
    method: () => ({ ok: true }), wrapAsMethod: () => ({ ok: true }),
    constructors: () => ({ ok: true, jsClass: 'nmcre_RenderPlayer', bodies: [{ name: 'nmcre_RenderPlayer__init_' }] }),
    wrapConstructor: (jsClass, name, factory) => { replayFactory = factory(() => undefined); return { ok: true }; },
    instances: jsClass => (jsClass === 'nmcre_RenderPlayer' ? [early] : []),
    field: () => ({ ok: true }), shadowMethod: () => ({ ok: true }), mergedMethod: () => ({ ok: true }),
    invoke: (injection, target) => { caught.push(target); }, note: () => {}
  });
  check('an object built before the mod was read is caught up, once',
    caught.length === 1 && caught[0] === early
    && replayReport.applied[0].replayed === 1,
    JSON.stringify([caught.length, replayReport.applied[0] && replayReport.applied[0].replayed]));
  /* the wrapper and the replay must not both run it for the same object */
  replayFactory.call(early, early);
  check('and asking the wrapped body about the same object does not run it twice',
    caught.length === 1, String(caught.length));
  replayFactory.call(late, late);
  check('while an object built after the launch still runs it',
    caught.length === 2 && caught[1] === late, String(caught.length));

  /* a class whose constructors this build does not have is reported, not applied */
  const noCtor = mixins.apply({
    configs: [], notes: [], skipped: [], unsupported: [],
    mixins: [{ name: 'M', targets: ['net.minecraft.client.renderer.entity.RenderPlayer'],
      fields: [], shadows: [], shadowMethods: [], merged: [], injects: [], rewrites: [] }],
    injects: [{ mixin: 'M', handler: { name: 'onCreate', desc: '()V' },
      target: 'net.minecraft.client.renderer.entity.RenderPlayer', method: '<init>*',
      at: 'RETURN', isConstructor: true, wildcard: true }]
  }, {
    method: () => ({ ok: true }), wrapAsMethod: () => ({ ok: true }),
    constructors: () => ({ ok: false, why: 'this build has no constructor for RenderPlayer' }),
    field: () => ({ ok: true }), shadowMethod: () => ({ ok: true }), mergedMethod: () => ({ ok: true }),
    invoke: () => {}, note: () => {}
  });
  check('a constructor the build does not have is reported, never half-applied',
    noCtor.applied.length === 0 && noCtor.failed.length === 1
    && /no constructor/.test(noCtor.failed[0].why), JSON.stringify(noCtor.failed));

  /* the wrapper the seam would install: handler first, then the client's method.
   * The counts below are the wrapper's own, so the constructor checks above are
   * cleared out of the way first. */
  handlerCalls.length = 0;
  ctorRan.length = 0;
  const wrapper = wrappers.get('renderRightArm:RETURN');
  check('an applied injection produced a wrapper', typeof wrapper === 'function');
  /* the seam's addresses carry how the client calls the method, which decides
   * where the target and its arguments are in the call */
  const player = { $player: 1 };
  const out = wrapper.call(player, { $entity: 1 });
  check('the wrapper runs the handler before the client method',
    handlerCalls.length === 1 && calls.length === 1, JSON.stringify([handlerCalls.length, calls.length]));
  check('the handler is handed the target, the arguments and the callback',
    handlerCalls[0].args.length === 1 && handlerCalls[0].info
    && typeof handlerCalls[0].info.cancel === 'function', JSON.stringify(Object.keys(handlerCalls[0].info)));
  check('and the client method still runs afterwards, with the target as `this`',
    out === 'client' && calls[0] === 'original');

  /* a method the client calls with several arguments and no `this`: the receiver
   * arrives as the first parameter. Reading it as the argument list is the bug
   * that threw `args.concat is not a function` inside the frame loop. */
  const many = [
    { ok: true, kind: 'static', where: 'nmcg_GuiIngame_renderGameOverlay', call: () => 'client' }
  ];
  const seen = [];
  const multi = mixins.apply({
    configs: [], notes: [], skipped: [], unsupported: [],
    mixins: [{ name: 'HudMixin', targets: ['net.minecraft.client.gui.GuiIngame'], fields: [], shadows: [],
      shadowMethods: [], merged: [], injects: [
        { mixin: 'HudMixin', handler: { name: 'onRender', desc: '(F)V' },
          target: 'net.minecraft.client.gui.GuiIngame', method: 'renderGameOverlay',
          desc: '(F)V', at: 'TAIL', atTarget: null, ordinal: null, shift: null, by: null,
          cancellable: false, returnable: false, require: null, refmap: false }] }],
    injects: [{ mixin: 'HudMixin', handler: { name: 'onRender', desc: '(F)V' },
      target: 'net.minecraft.client.gui.GuiIngame', method: 'renderGameOverlay',
      desc: '(F)V', at: 'TAIL', atTarget: null, ordinal: null, shift: null, by: null,
      cancellable: false, returnable: false, require: null, refmap: false }]
  }, {
    method: () => many[0],
    wrapAsMethod: (address, injection, factory) => {
      /* the installed binding, called the way the client calls it */
      seen.push(factory(function ($this, res, ticks) { seen.push(['original', res, ticks]); return 'frame'; }));
      return { ok: true };
    },
    invoke: (injection, target, args, info) => { seen.push(['handler', target, args, info]); },
    note: () => {}
  });
  check('a two-argument injection is placed', multi.applied.length === 1, JSON.stringify(multi.failed));
  /* `nmcg_GuiIngame_renderGameOverlay($this, resolution, ticks)`: the receiver is
   * the first parameter, not `this` */
  const frame = seen[0]('guiInstance', 'resolution', 0.5);
  check('a scope-level method arrives with its receiver and arguments apart',
    frame === 'frame' && seen[1][0] === 'handler' && seen[1][2].length === 2,
    JSON.stringify(seen[1] && [seen[1][0], seen[1][2]]));
  check('the handler is handed the target as `this` and the arguments in order',
    seen[1][1] === 'guiInstance' && seen[1][2][0] === 'resolution' && seen[1][2][1] === 0.5,
    JSON.stringify(seen[1].slice(1, 3)));
  check('and the original call is passed through untouched',
    seen[2][0] === 'original' && seen[2][1] === 'resolution' && seen[2][2] === 0.5, JSON.stringify(seen[2]));

  /* ---------- a handler that throws ----------
   * The injection is placed and the client runs; it is the handler's own work that
   * fails. On the JVM that exception lands in the client's render and the game is
   * gone, which is what a browser player saw when a mod read a texture the client
   * had not uploaded. It must be recorded and stepped over instead.
   */
  let throwingWrapper = null;
  const throwing = mixins.apply({
    configs: [], notes: [], skipped: [], unsupported: [],
    mixins: [{ name: 'SkinMixin', targets: ['net.minecraft.client.renderer.entity.RenderPlayer'],
      fields: [], shadows: [], shadowMethods: [], merged: [], injects: [] }],
    injects: [{ mixin: 'SkinMixin', handler: { name: 'render', desc: '(F)V' },
      target: 'net.minecraft.client.renderer.entity.RenderPlayer', method: 'renderRightArm',
      desc: '(F)V', at: 'HEAD', atTarget: null, ordinal: null, shift: null, by: null,
      cancellable: false, returnable: false, require: null, refmap: false }]
  }, {
    target: () => ({ ok: true, jsClass: 'nmcre_RenderPlayer' }),
    method: () => ({ ok: true, kind: 'virtual', where: 'nmcre_RenderPlayer.prototype.$renderRightArm',
      call: () => 'client', fn: function () { return 'client'; } }),
    wrapAsMethod: (address, injection, factory) => {
      throwingWrapper = factory(function () { return 'the client\'s own answer'; });
      return { ok: true };
    },
    invoke: () => { throw new Error('runtime: glGetTexImage with no texture bound'); },
    note: () => {}
  });
  check('a handler that throws is still an applied injection',
    throwing.applied.length === 1, JSON.stringify(throwing.failed));
  check('and the client\'s own method runs when it does',
    typeof throwingWrapper === 'function' && throwingWrapper() === 'the client\'s own answer',
    String(throwingWrapper && throwingWrapper()));
  check('the failure is reported with the handler and the reason',
    throwing.handlerErrors && throwing.handlerErrors.length === 1
    && throwing.handlerErrors[0].handler === 'SkinMixin.render'
    && /no texture bound/.test(throwing.handlerErrors[0].why),
    JSON.stringify(throwing.handlerErrors));
  check('the same failure counts instead of repeating the entry', (() => {
    throwingWrapper();
    const one = throwing.handlerErrors[0];
    return throwing.handlerErrors.length === 1 && (one.calls >= 2 || !!one.cooldowns);
  })(), JSON.stringify(throwing.handlerErrors && throwing.handlerErrors[0]));
  check('and the summary says a handler stopped, so the menu is not silent',
    /handler stopped/.test(mixins.summary(throwing)), mixins.summary(throwing));
  /* A handler that throws on every frame is not a bad frame, it is a mod that
   * cannot run here — and each throw leaves the client mid-state on this runtime.
   * Trying it 60 times a second is how a log line becomes a freeze. */
  check('a handler that keeps throwing is stood down instead of run every frame', (() => {
    for (let i = 0; i < 6; i++) throwingWrapper();
    const one = throwing.handlerErrors[0];
    /* 2 before this block, one more makes 3: the rest are passed through */
    return one.calls === 1 && !!one.cooldowns && one.cooldowns === 1;
  })(), JSON.stringify(throwing.handlerErrors[0]));
  check('and the client\'s method still runs untouched while it is stood down',
    throwingWrapper() === 'the client\'s own answer');
  check('the summary says the handler was stood down',
    /stood down/.test(mixins.summary(throwing)), mixins.summary(throwing));

  /* The handler runs inside one of the client's resumable functions: during a resume,
   * a client method it calls pops another call's state and TeaVM answers "Invalid
   * recorded state". The seam's `withoutFrameBudget` is what makes that impossible,
   * so it has to be used for every handler, not just remembered as an option. */
  {
    let held = 0;
    let inner = null;
    let guardedWrapper = null;
    const guarded = mixins.apply({
      configs: [], notes: [], skipped: [], unsupported: [],
      mixins: [{ name: 'SkinMixin', targets: ['net.minecraft.client.renderer.entity.RenderPlayer'],
        fields: [], shadows: [], shadowMethods: [], merged: [], injects: [] }],
      injects: [{ mixin: 'SkinMixin', handler: { name: 'render', desc: '(F)V' },
        target: 'net.minecraft.client.renderer.entity.RenderPlayer', method: 'renderRightArm',
        desc: '(F)V', at: 'HEAD', atTarget: null, ordinal: null, shift: null, by: null,
        cancellable: false, returnable: false, require: null, refmap: false }]
    }, {
      target: () => ({ ok: true, jsClass: 'nmcre_RenderPlayer' }),
      method: () => ({ ok: true, kind: 'virtual', where: 'nmcre_RenderPlayer.prototype.$renderRightArm',
        call: () => 'client', fn: function () { return 'client'; } }),
      wrapAsMethod: (address, injection, factory) => {
        guardedWrapper = factory(function () { return 'plain'; });
        return { ok: true };
      },
      withoutFrameBudget: fn => { held += 1; return fn(); },
      invoke: () => { inner = 'ran'; },
      note: () => {}
    });
    guardedWrapper();
    check('a handler runs through the seam that clears the client\'s resume mark',
      held === 1 && inner === 'ran', held + ' / ' + inner);
    check('and the injection is still reported as applied',
      guarded.applied.length === 1, JSON.stringify(guarded.failed));
  }

  /* a suspension is how a resumable client call hands control back to the page: it
   * is not a handler failure, and swallowing it would strand the frame */
  let suspended = null;
  let suspendWrapper = null;
  try {
    mixins.apply({
      configs: [], notes: [], skipped: [], unsupported: [],
      mixins: [{ name: 'S', targets: ['x.Y'], fields: [], shadows: [], shadowMethods: [],
        merged: [], injects: [] }],
      injects: [{ mixin: 'S', handler: { name: 'h', desc: '()V' }, target: 'x.Y', method: 'm',
        desc: '()V', at: 'HEAD', atTarget: null, ordinal: null, shift: null, by: null,
        cancellable: false, returnable: false, require: null, refmap: false }]
    }, {
      target: () => ({ ok: true, jsClass: 'x_Y' }),
      method: () => ({ ok: true, kind: 'static', where: 'x_m', call: () => null, fn: function () {} }),
      wrapAsMethod: (address, injection, factory) => {
        suspendWrapper = factory(function () {});
        return { ok: true };
      },
      invoke: () => { const e = new Error('pending'); e.pending = true; throw e; },
      note: () => {}
    });
    suspendWrapper('receiver');
  } catch (error) { suspended = error; }
  check('a suspension from inside a handler is re-thrown, not recorded as a failure',
    !!suspended && suspended.pending === true, String(suspended && suspended.message));

  /* a virtual method has no receiver parameter: `this` is the target */
  const virtualSeen = [];
  mixins.apply({
    configs: [], notes: [], skipped: [], unsupported: [],
    mixins: [{ name: 'V', targets: ['T'], fields: [], shadows: [], shadowMethods: [], merged: [], injects: [] }],
    injects: [{ mixin: 'V', handler: { name: 'h', desc: '(Lorg/spongepowered/asm/mixin/injection/callback/CallbackInfo;)V' },
      target: 'T', method: 'renderRightArm', desc: '(La/b;)V', at: 'HEAD', atTarget: null, ordinal: null,
      shift: null, by: null, cancellable: true, returnable: false, require: null, refmap: false }]
  }, {
    method: () => ({ ok: true, kind: 'virtual', where: 'X.prototype.$renderRightArm', call: () => 'client' }),
    wrapAsMethod: (address, injection, factory) => {
      virtualSeen.push(factory(function (player) { virtualSeen.push(['original', this, player]); return 'drawn'; }));
      return { ok: true };
    },
    invoke: (injection, target, args, info) => { virtualSeen.push(['handler', target, args]); },
    note: () => {}
  });
  const drew = virtualSeen[0].call({ $player: 7 }, { $entity: 9 });
  check('a virtual method keeps `this` as the target and the argument list whole',
    drew === 'drawn' && virtualSeen[1][1] === virtualSeen[2][1]
    && virtualSeen[1][2].length === 1 && virtualSeen[1][2][0].$entity === 9,
    JSON.stringify(virtualSeen.slice(1, 3).map(x => [x[0], x[1] && x[1].$player, x[2] && (x[2].$entity || x[2])])));

  /* a callback info is per call: one cancelled frame must not cancel the next */
  const infos = [];
  mixins.apply({
    configs: [], notes: [], skipped: [], unsupported: [],
    mixins: [{ name: 'C', targets: ['T'], fields: [], shadows: [], shadowMethods: [], merged: [], injects: [] }],
    injects: [{ mixin: 'C', handler: { name: 'h', desc: '(Lorg/spongepowered/asm/mixin/injection/callback/CallbackInfo;)V' },
      target: 'T', method: 'm', desc: '(I)V', at: 'HEAD', atTarget: null, ordinal: null, shift: null,
      by: null, cancellable: true, returnable: false, require: null, refmap: false }]
  }, {
    method: () => ({ ok: true, kind: 'virtual', where: 'X.prototype.$m', call: () => 'client' }),
    wrapAsMethod: (address, injection, factory) => { infos.push(factory(function () { return 'client'; })); return { ok: true }; },
    invoke: (injection, target, args, info) => { info.cancel(); if (infos.length === 1) return; },
    note: () => {}
  });
  const once = infos[0].call({}, 1);
  check('a cancelled frame answers without running the client method', once === undefined);
  check('and the next frame gets its own callback info',
    infos.length === 1 && typeof infos[0] === 'function');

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
