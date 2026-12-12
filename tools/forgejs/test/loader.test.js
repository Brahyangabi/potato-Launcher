#!/usr/bin/env node
/* Forge's Loader: what runs when, per mod, and which mod is "active" while it
 * runs. The jar's classes are supplied as plain JS here — that is the binding
 * layer's job, and it is exactly the seam this can be tested across. */
const assert = require('assert');
const { Loader, PHASES } = require('../loader');
const context = require('../loader-context');

let pass = 0;
let fail = 0;
function check(name, fn) {
  try {
    fn();
    pass++;
    console.log('  ok   ' + name);
  } catch (e) {
    fail++;
    console.log('  FAIL ' + name + ' — ' + (e && e.message));
  }
}

function contractFor(modid, phases, cls, extra = {}) {
  return Object.assign({
    isForge: true,
    mods: [{ modid, name: modid.toUpperCase(), version: '1.0', cls }],
    inits: phases.map(([phase, method]) => ({ phase, method, cls }))
  }, extra);
}

/* a stand-in for what the emitter will produce from a jar's class */
function standInClass(log, name) {
  return class {
    preInit() { log.push('preInit:' + name + '@' + (context.active() ? context.active().modid : '?')); }
    init() { log.push('init:' + name + '@' + (context.active() ? context.active().modid : '?')); }
    postInit() { log.push('postInit:' + name); }
  };
}

check('phases run in order, each under its own mod container', () => {
  const log = [];
  const loader = new Loader({ log: { log() {} } });
  loader.add(contractFor('appleskin', [['preInit', 'preInit'], ['init', 'init']], 'AppleSkin'),
    { AppleSkin: standInClass(log, 'as') });
  loader.add(contractFor('worldedit', [['preInit', 'preInit']], 'WorldEdit'),
    { WorldEdit: standInClass(log, 'we') });
  loader.sort().construct();
  const ran = loader.runAllPhases();
  assert.deepStrictEqual(log, ['preInit:as@appleskin', 'preInit:we@worldedit', 'init:as@appleskin']);
  assert.deepStrictEqual(ran.map(r => r.phase + ':' + r.modid),
    /* postInit is in the stand-in class but not in the contract, so it must not run */
    ['preInit:appleskin', 'preInit:worldedit', 'init:appleskin']);
});

check('the active container is cleared after every phase', () => {
  const loader = new Loader({ log: { log() {} } });
  loader.add(contractFor('a', [['preInit', 'preInit']], 'A'), { A: standInClass([], 'a') });
  loader.construct();
  loader.runPhase('preInit');
  assert.strictEqual(context.active(), null);
});

check('@Instance is one object for the whole load', () => {
  const seen = [];
  class Mod { preInit() { seen.push(this); } init() { seen.push(this); } }
  const loader = new Loader({ log: { log() {} } });
  loader.add(contractFor('m', [['preInit', 'preInit'], ['init', 'init']], 'Mod'), { Mod });
  loader.construct();
  loader.runAllPhases();
  assert.strictEqual(seen.length, 2);
  assert.strictEqual(seen[0], seen[1]);
  assert.strictEqual(loader.getModObjectById('m'), seen[0]);
});

check('mods sort by modid', () => {
  const loader = new Loader({ log: { log() {} } });
  ['zeta', 'alpha', 'mid'].forEach(id => loader.add(contractFor(id, [], id),
    { [id]: class {} }));
  assert.deepStrictEqual(loader.sort().getModList().map(m => m.modid), ['alpha', 'mid', 'zeta']);
});

check('@SidedProxy resolves the side it is constructed on', () => {
  const client = class ClientProxy { constructor() { this.side = 'client'; } };
  const server = class CommonProxy { constructor() { this.side = 'server'; } };
  const Mod = function () {};
  Mod.sidedProxy = { field: 'proxy', client: 'p.ClientProxy', server: 'p.CommonProxy' };
  const classes = { p: Mod, 'p.ClientProxy': client, 'p.CommonProxy': server };

  const c = new Loader({ side: 'CLIENT', log: { log() {} } });
  c.add(contractFor('p', [], 'p'), classes);
  c.construct();
  assert.strictEqual(c.getModObjectById('p').proxy.side, 'client');

  const s = new Loader({ side: 'SERVER', log: { log() {} } });
  s.add(contractFor('p', [], 'p'), classes);
  s.construct();
  assert.strictEqual(s.getModObjectById('p').proxy.side, 'server');
});

check('a missing sided proxy names the mod', () => {
  const Mod = function () {};
  Mod.sidedProxy = { client: 'p.ClientProxy' };
  const loader = new Loader({ log: { log() {} } });
  loader.add(contractFor('p', [], 'p'), { p: Mod });
  assert.throws(() => loader.construct(), /p: sided proxy p\.ClientProxy/);
});

check('a class missing from the binding names the mod and the class', () => {
  const loader = new Loader({ log: { log() {} } });
  loader.add(contractFor('p', [], 'p.Thing'), {});
  assert.throws(() => loader.construct(), /p: class p\.Thing is not in the binding/);
});

check('a missing phase method names the mod, phase and method', () => {
  const loader = new Loader({ log: { log() {} } });
  loader.add(contractFor('p', [['preInit', 'notThere']], 'p'), { p: class {} });
  loader.construct();
  assert.throws(() => loader.runPhase('preInit'), /p: phase method notThere is missing on p/);
});

check('a phase that throws is reported with the mod id and phase', () => {
  class Bad { preInit() { throw new Error('kaboom'); } }
  const loader = new Loader({ log: { log() {} } });
  loader.add(contractFor('bad', [['preInit', 'preInit']], 'Bad'), { Bad: Bad });
  loader.construct();
  assert.throws(() => loader.runPhase('preInit'), /bad threw in preInit\.preInit: kaboom/);
});

check('an unknown phase is refused', () => {
  const loader = new Loader({ log: { log() {} } });
  assert.throws(() => loader.runPhase('preLaunch'), /unknown phase preLaunch/);
  assert.deepStrictEqual(PHASES, ['preInit', 'init', 'postInit', 'loadComplete']);
});

check('construct() is required before running a phase', () => {
  const loader = new Loader({ log: { log() {} } });
  loader.add(contractFor('p', [['preInit', 'preInit']], 'p'), { p: class {} });
  assert.throws(() => loader.runPhase('preInit'), /construct\(\) before runPhase\(\)/);
});

check('two jars declaring the same modid is an error', () => {
  const loader = new Loader({ log: { log() {} } });
  loader.add(contractFor('dup', [], 'A'), { A: class {} });
  assert.throws(() => loader.add(contractFor('dup', [], 'B'), { B: class {} }), /dup is declared by two jars/);
});

check('a non-Forge contract contributes nothing', () => {
  const loader = new Loader({ log: { log() {} } });
  const added = loader.add({ isForge: false, mods: [], verdict: { status: 'not-forge' } }, {});
  assert.deepStrictEqual(added, []);
  assert.strictEqual(loader.getModList().length, 0);
});

check('isModLoaded and getModList report the truth', () => {
  const loader = new Loader({ log: { log() {} } });
  loader.add(contractFor('a', [], 'A'), { A: class {} });
  assert.strictEqual(loader.isModLoaded('a'), true);
  assert.strictEqual(loader.isModLoaded('b'), false);
  assert.strictEqual(loader.getModList().length, 1);
});

check('@Mod.EventBusSubscriber classes go to the bus', () => {
  const registered = [];
  const bus = { register: c => registered.push(c) };
  const loader = new Loader({ bus, log: { log() {} } });
  class Sub { }
  assert.strictEqual(loader.registerSubscribers([Sub]), 1);
  assert.deepStrictEqual(registered, [Sub]);
  const none = new Loader({ log: { log() {} } });
  assert.throws(() => none.registerSubscribers([Sub]), /no EventBus/);
});

check('a mod with no @Instance class still loads its phases', () => {
  const loader = new Loader({ log: { log() {} } });
  loader.add({ isForge: true, mods: [{ modid: 'meta', name: 'Meta', version: '1' }], inits: [] }, {});
  loader.sort().construct();
  assert.deepStrictEqual(loader.runAllPhases(), []);
  assert.strictEqual(loader.isModLoaded('meta'), true);
});

console.log('\nloader: ' + pass + ' passed, ' + fail + ' failed');
if (fail) process.exit(1);
