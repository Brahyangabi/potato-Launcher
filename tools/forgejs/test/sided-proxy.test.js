'use strict';
const assert = require('node:assert/strict');
const { JarModule } = require('../jvm/bind');

// Exercise the binder with a miniature class model; no mod-specific names or hooks.
const mod = { name: 'fixture.Mod', fields: [{ name: 'proxy', desc: 'Lfixture/Base;', access: 8,
  annotations: [{ type: 'net.minecraftforge.fml.common.SidedProxy',
    values: { clientSide: 'fixture.Client', serverSide: 'fixture.Server' } }] }] };
const ctor = new Map([['<init>()V', {}]]);
const base = { name: 'fixture.Base', interfaces: [] };
const client = { name: 'fixture.Client', interfaces: [], methods: ctor };
const server = { name: 'fixture.Server', interfaces: [], methods: ctor };
const models = new Map([mod, base, client, server].map(model => [model.name, model]));
const binder = Object.create(JarModule.prototype);
binder.classes = { get: key => models.get(key), has: key => models.has(key),
  chain: key => [models.get(key), base] };
binder.statics = new Map();
binder.ensureInitialized = () => {};
binder.instanceOf = name => ({ $jar: name });
binder.findMethod = (owner, name) => name === 'identify' && models.has(owner) ? {} : null;
binder.invokeJar = (owner, name, _desc, _args, instance) => {
  if (name === '<init>') instance.initialized = owner;
  return owner;
};
for (const [side, target] of [['CLIENT', client], ['SERVER', server]]) {
  binder.injectSidedProxies(mod.name, side);
  const receiver = binder.staticsOf(mod.name).get('proxyLfixture/Base;');
  assert.equal(receiver.initialized, target.name);
  const invoke = kind => binder.invokeFromHost({ kind, owner: base.name, name: 'identify', desc: '()V', receiver });
  assert.equal(invoke('invokevirtual'), target.name);
  assert.equal(invoke('invokespecial'), base.name);
}
assert.throws(() => binder.invokeFromHost({ kind: 'invokevirtual', owner: base.name, name: 'identify', receiver: null }),
  error => error.$throwable === 'java.lang.NullPointerException');
console.log('sided proxy: client/server construction, virtual dispatch and explicit superclass calls passed');
