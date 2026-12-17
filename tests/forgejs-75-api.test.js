'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { parse } = require('../tools/mod2efi/lib/classfile');
const { compat } = require('../tools/forgejs/bytes');
const { entries, readAll, crc32 } = require('../tools/mod2efi/lib/zip');
const { build, cat, tag, utf, u2, u4 } = require('./fixtures/coremod-block-state');
const { modContainers: m, modDiscovery: d, classTransformers: t, startupServices: s, worldBackup: w } = require('../tools/forgejs/forge/runtime').createRuntime().hostedServices;

function classLoader(transformer) {
  const urls = ['file:///minecraft.jar', 'https://example.invalid/library.jar'], loaded = [], registered = [];
  const loader = new m.ModClassLoader({
    addURL: url => urls.push(String(url)), loadClass: name => (loaded.push(name), { name }),
    getURLs: () => urls, getSources: () => urls, clearNegativeEntries: classes => loaded.push(...classes),
    registerTransformer: name => registered.push(name), getTransformers: () => [transformer],
  }, {
    fileURL: file => new URL('file://' + file), fromFileURL: url => decodeURIComponent(url.pathname),
    absolutePath: file => file, basename: file => file.split('/').at(-1), javaHome: '/java',
  });
  return { loader, registered, loaded };
}

test('mod class loader delegates classes and caches parent sources separately from jar discovery', () => {
  const { loader, loaded } = classLoader();
  assert.equal(loader.containsSource('/minecraft.jar'), true);
  loader.addFile('/mods/a.jar');
  assert.equal(loader.containsSource('/mods/a.jar'), false);
  assert.deepEqual(loader.getParentSources(), ['/minecraft.jar', '/mods/a.jar']);
  assert.deepEqual(loader.loadClass('sample.Main'), { name: 'sample.Main' });
  loader.clearNegativeCacheFor(new Set(['sample.Other']));
  assert.deepEqual(loaded, ['sample.Main', 'sample.Other']);
  assert.equal(loader.getDefaultLibraries().includes('rt.jar'), true);
  assert.equal(loader.isDefaultLibrary('/java/runtime.dat'), true);
  assert.equal(loader.isDefaultLibrary('/lib/guava-17.jar'), true);
  assert.equal(loader.isDefaultLibrary('/mods/guava-config.zip'), false);
});

test('container factories honor annotation order and environment veto; injected wrappers delegate against original instance', () => {
  class Container {
    constructor(name, candidate, values) { Object.assign(this, { name, candidate, values }); }
    shouldLoadInEnvironment() { return !this.values.disabled; }
    getName() { return this.name; }
    setEnabledState(enabled) { this.enabled = enabled; }
    getDataForWriting() { return { value: this.name }; }
    readData() { return this.name; }
  }
  const factory = new m.ModContainerFactory(Container);
  const candidate = {}, annotation = (type, values) => ({ getASMType: () => type, getValues: () => values });
  const parser = values => ({ getASMType: () => 'sample.Main', getAnnotations: () => [annotation('unregistered', {}), annotation('net.minecraftforge.fml.common.Mod', values)] });
  const original = factory.build(parser({ disabled: false }), 'mod.jar', candidate);
  assert.equal(original.candidate, candidate);
  assert.equal(factory.build(parser({ disabled: true }), 'mod.jar', candidate), null);
  assert.throws(() => factory.registerContainerType('broken', () => {}), /constructible/);
  class Special extends Container {}
  factory.registerContainerType('fixture.Special', Special);
  assert.ok(factory.build({ ...parser({}), getAnnotations: () => [annotation('fixture.Special', {})] }, null, candidate) instanceof Special);
  const wrapped = new m.InjectedModContainer(original);
  wrapped.setEnabledState(false);
  assert.equal(original.enabled, false);
  assert.equal(wrapped.getSource(), 'minecraft.jar');
  assert.equal(wrapped.getName(), 'sample.Main');
  assert.equal(wrapped.isImmutable(), true);
  assert.equal(wrapped.getWrappedWorldAccessContainer(), original);
});

function method(name, desc = '()V', code = [177]) { return { access: 9, name, desc, stack: 0, locals: desc === '()V' ? 0 : 1, code }; }

test('API discovery creates dependency containers and optional transformer strips missing interfaces, signatures and methods', () => {
  const manager = new m.ModAPIManager(), table = new d.DiscoveryIndex(), discovery = new d.ModDiscoverer(table);
  const embedded = new d.ModCandidate('embedded.jar', new Map()), undeclared = new d.ModCandidate('undeclared.jar', new Map());
  embedded.mods = [{ modid: 'embedded' }, { modid: 'owner' }]; undeclared.mods = [{ modid: 'client' }];
  const apiAnnotation = cat(u2(1), u2(7), u2(3), u2(8), Buffer.from('s'), u2(9),
    u2(10), Buffer.from('s'), u2(11), u2(12), Buffer.from('s'), u2(13));
  const packageInfo = build('api/package-info', [utf('RuntimeVisibleAnnotations'), utf('Lnet/minecraftforge/fml/common/API;'),
    utf('provides'), utf('api'), utf('owner'), utf('owner@[2,3)'), utf('apiVersion'), utf('2.1')], [],
  [cat(u2(6), u4(apiAnnotation.length), apiAnnotation)]);
  new d.ASMModParser(packageInfo).sendToTable(table, embedded);
  undeclared.addClassEntry('api/Interface.class', table);
  table.addASMData(embedded, 'net.minecraftforge.fml.common.Optional$InterfaceList', 'fixture.Adapted', 'fixture.Adapted', { value: [{ modid: 'missing', iface: 'sample.Generic', striprefs: true }, { modid: 'api', iface: 'java.lang.Runnable' }] });
  table.addASMData(embedded, 'net.minecraftforge.fml.common.Optional$Method', 'fixture.Adapted', 'optional()V', { modid: 'missing' });
  table.addASMData(embedded, 'net.minecraftforge.fml.common.Optional$Method', 'fixture.Adapted', 'keep()V', { modid: 'loaded' });
  const transformer = new t.ModAPITransformer({ isModLoaded: id => id === 'loaded', hasAPI: id => manager.hasAPI(id) });
  const { loader, registered } = classLoader(transformer);
  manager.manageAPI(loader, discovery);
  assert.match(registered[0], /ModAPITransformer$/);
  const mods = [...embedded.mods], lookup = new Map();
  manager.injectAPIModContainers(mods, lookup);
  const api = lookup.get('api');
  assert.equal(api.getName(), 'API: api');
  assert.equal(api.getProcessedVersion().getVersionString(), '2.1');
  assert.equal(api.getDependencies()[0].toString(), 'owner@[2,3)');
  assert.deepEqual(api.getDependants().map(v => v.getLabel()), ['embedded', 'client']);
  manager.cleanupAPIContainers(mods);
  assert.deepEqual(mods, embedded.mods);
  const cls = build('fixture/Adapted', [utf('sample/Generic'), tag(7, 6), utf('java/lang/Runnable'), tag(7, 8), utf('Signature'),
    utf('Ljava/lang/Object;Lsample/Generic<Ljava/lang/String;>;Ljava/lang/Runnable;')],
  [method('optional'), method('link', '(Lsample/Generic;)V'), method('reference', '()[Lsample/Generic;'), method('keep')], [cat(u2(10), u4(2), u2(11))], [7, 9]);
  const out = parse(compat(transformer.transform('fixture.Adapted', 'fixture.Adapted', cls)));
  assert.deepEqual(out.interfaces, ['java/lang/Runnable']);
  assert.deepEqual(out.methods.map(method => method.name), ['keep']);
  assert.equal(out.signature, 'Ljava/lang/Object;Ljava/lang/Runnable;');
  const trait = build('fixture/Adapted$class', [], [method('optional', '(Lfixture/Adapted;)V'), method('unrelated')]);
  assert.deepEqual(parse(compat(transformer.transform('fixture.Adapted$class', null, trait))).methods.map(m => m.name), ['unrelated']);
  assert.equal(transformer.transform('fixture.None', null, cls), cls);
});

test('startup notification, deferred confirmation, property override and abort use separate outcomes', async () => {
  let shutdown = 0, seen = [];
  const host = { side: () => 'CLIENT', effectiveSide: () => 'SERVER', queryUser(query) {
    seen.push([query.getText(), query.isSynchronous()]);
    if (query.getResult() !== null) query.setResult(true);
    query.finish();
  }, server: () => ({ initiateShutdown() { shutdown++; } }) };
  const query = new s.StartupQuery(host);
  const result = query.confirm('load existing world?');
  assert.deepEqual(seen, []);
  assert.equal(await query.check(), true);
  assert.equal(await result, true);
  host.effectiveSide = () => 'CLIENT';
  await query.notify('backup finished');
  assert.deepEqual(seen, [['load existing world?', false], ['backup finished', true]]);
  host.property = () => 'Cancel';
  assert.equal(await query.confirm('skip this one'), false);
  host.property = () => null;
  host.effectiveSide = () => 'SERVER';
  const pending = assert.rejects(query.confirm('stop'), s.AbortedException);
  assert.throws(() => query.abort(), s.AbortedException);
  await pending;
  assert.equal(shutdown, 1);
  assert.equal(await query.check(), false);
  query.reset();
  assert.equal(await query.check(), true);
});

test('logging routes severity, named target, cause, and stream origin', () => {
  const log = [], original = { write: x => log.push(['raw', x]) };
  const relaunch = new s.FMLRelaunchLog(name => ({ log: (...args) => log.push([name, ...args]) }));
  const cause = new Error('detail');
  relaunch.log('loader', 'ERROR', cause, '%2$s: %1$04d %<x %%', 15, 'count');
  relaunch.fine('debug %s', 'value');
  const stream = new s.TracingPrintStream({ info: line => log.push(line) }, original, () => [
    { className: 'kotlin.io.ConsoleKt' }, {}, { className: 'fixture.Main', methodName: 'run', lineNumber: 23 },
  ]);
  stream.println(null); stream.write(9);
  assert.deepEqual(log, [['loader', 'ERROR', 'count: 0015 f %', cause], ['FML', 'DEBUG', 'debug value', undefined], '[fixture.Main:run:23]: null', ['raw', 9]]);
});

test('certificate helper computes Forge SHA-1 identifiers and preserves null/error sentinels', async () => {
  const helper = new s.CertificateHelper(), bytes = Uint8Array.of(0, 45, 255).subarray(1);
  const expected = createHash('sha1').update(bytes).digest('hex');
  assert.deepEqual(await helper.getFingerprints([{ getEncoded: () => bytes }, null, { getEncoded() { throw Error('bad DER'); } }]),
    [expected, 'NO VALID CERTIFICATE FOUND', 'CERTIFICATE FINGERPRINT EXCEPTION']);
  assert.deepEqual(await helper.getFingerprints(null), []);
});

test('version and duplicate diagnostics preserve actionable details and open the matching screen', () => {
  const mod = { getModId: () => 'test', getSource: () => 'test.jar', acceptableMinecraftVersionRange: () => '[1.12.2]' };
  const lines = [], stream = { println: line => lines.push(line) };
  const wrong = new s.WrongMinecraftVersionException(mod, '1.12.1');
  wrong.printStackTrace(stream);
  assert.deepEqual(lines.splice(0), ['Wrong Minecraft Versions!', 'Mod: test', 'Location: test.jar', 'Expected: [1.12.2]', 'Current: 1.12.1', '']);
  assert.equal(wrong.createGui({ createWrongMinecraftScreen: error => error.mod }), mod);
  const duplicate = new s.DuplicateModsFoundException(new Map([[mod, new Set(['a.jar', 'b.jar'])]]));
  duplicate.printStackTrace(stream, path => '/mods/' + path);
  assert.deepEqual(lines, ['Duplicate Mods:', '\ttest : /mods/a.jar', '\ttest : /mods/b.jar', '']);
  assert.equal(duplicate.createGui({ createDuplicateModsScreen: error => error.dupes.size }), 1);
});

test('world backup writes a real ZIP with nested regions, UTF-8 paths, and empty directories', async () => {
  const tree = new Map([
    ['/saves/World', [{ name: 'level.dat' }, { name: 'region', directory: true }, { name: 'empty', directory: true }]],
    ['/saves/World/region', [{ name: 'région.mca' }]], ['/saves/World/empty', []],
  ]);
  let written;
  const zipper = new w.ZipperUtil({ join: (a, b) => a + '/' + b, list: dir => tree.get(dir),
    read: path => path.endsWith('.dat') ? Uint8Array.of(1, 2) : Uint8Array.of(3, 4, 5),
    write: (path, data) => { written = [path, Buffer.from(data)]; }, savesDirectory: () => '/saves', worldFolder: () => 'World',
    now: () => new Date(2026, 11, 9, 3, 4, 5),
  });
  assert.equal(await zipper.backupWorld(), '/saves/World-20261209-030405.zip');
  const archive = written[1], index = entries(archive);
  assert.deepEqual(index.map(entry => entry.name), ['level.dat', 'region/', 'empty/', 'region/région.mca']);
  assert.deepEqual([...readAll(archive)], [['level.dat', Buffer.from([1, 2])], ['region/région.mca', Buffer.from([3, 4, 5])]]);
  assert.equal(archive.readUInt32LE(index[0].offset + 14), crc32(Buffer.of(1, 2)));
  assert.deepEqual([...w.readWorldBackup(archive)].map(([path, data]) => [path, Buffer.from(data)]), [...readAll(archive)]);
  const damaged = Buffer.from(archive);
  damaged[30 + Buffer.byteLength('level.dat')] ^= 0xff;
  assert.throws(() => w.readWorldBackup(damaged), /Invalid Forge world backup ZIP/);
  assert.throws(() => w.readWorldBackup(archive, 2), /Invalid Forge world backup ZIP/);
  const traversal = Buffer.from(archive);
  traversal.write('../bad.dat', 30);
  traversal.write('../bad.dat', archive.readUInt32LE(archive.length - 6) + 46);
  assert.throws(() => w.readWorldBackup(traversal), /Invalid backup entry/);
  await assert.rejects(zipper.backupWorld('../another'), /Invalid backup entry/);
});

test('browser launch discovers original class annotations without defining them, then applies side and optional rules at first definition', () => {
  const { createRuntime } = require('../tools/forgejs/forge/runtime');
  const { JarModule } = require('../tools/forgejs/jvm/bind');
  const attr = body => cat(u2(6), u4(body.length), body);
  const classAttribute = attr(cat(u2(1), u2(7), u2(1), u2(8), Buffer.from('s'), u2(9)));
  const optionalAttribute = attr(cat(u2(1), u2(10), u2(1), u2(8), Buffer.from('s'), u2(11)));
  const sideAttribute = attr(cat(u2(1), u2(12), u2(1), u2(13), Buffer.from('e'), u2(14), u2(15)));
  const input = build('fixture/LaunchMod', [utf('RuntimeVisibleAnnotations'), utf('Lnet/minecraftforge/fml/common/Mod;'),
    utf('modid'), utf('launchfixture'), utf('Lnet/minecraftforge/fml/common/Optional$Method;'), utf('absent'),
    utf('Lnet/minecraftforge/fml/relauncher/SideOnly;'), utf('value'), utf('Lnet/minecraftforge/fml/relauncher/Side;'), utf('CLIENT')],
  [method('common'), { ...method('optional'), attributes: [optionalAttribute] }, { ...method('client'), attributes: [sideAttribute] }], [classAttribute]);
  const files = new Map([['fixture/LaunchMod.class', input]]);
  for (const side of ['SERVER', 'CLIENT']) {
    const runtime = createRuntime({ side }), jar = new JarModule({ files, runtime });
    runtime.useJar(jar, { deferDiscovery: true });
    const launch = runtime.hostedServices.browserLaunch.prepareLaunch(jar, [{ name: 'fixture.jar', files }], { side, log: {} });
    const discovered = launch.mods.find(mod => mod.modid === 'launchfixture');
    assert.equal(discovered.annotation.modLanguage,'java');
    assert.equal(discovered.annotation.useMetadata,false);
    assert.equal(discovered.annotation.acceptableRemoteVersions,'');
    assert.equal(jar.classes.loaded.size, 0);
    assert.equal(jar.declaresMethod('fixture.LaunchMod', 'common', '()V'), true);
    assert.equal(jar.declaresMethod('fixture.LaunchMod', 'optional', '()V'), false);
    assert.equal(jar.declaresMethod('fixture.LaunchMod', 'client', '()V'), side === 'CLIENT');
    assert.equal(jar.classes.readClassBytes('fixture.LaunchMod'), input);
  }
});

test('client command instance registration and native render context bindings use runtime-owned services', () => {
  const runtime = require('../tools/forgejs/forge/runtime').createRuntime({ side: 'CLIENT' });
  const owner = 'net.minecraftforge.client.ClientCommandHandler';
  const instance = runtime.getStatic(owner, 'instance', 'Lnet/minecraftforge/client/ClientCommandHandler;');
  const player = {}, calls = [];
  const command = {
    getName: () => 'probe', getAliases: () => runtime.invoke({ owner: 'java.util.Collections', name: 'emptyList', kind: 'invokestatic' }),
    checkPermission: (_server, sender) => sender === player,
    execute: (_server, sender, args) => calls.push([sender, args]),
  };
  runtime.invoke({ kind: 'invokevirtual', owner, name: 'registerCommand', receiver: instance, args: [command] });
  assert.equal(runtime.runClientCommand(player, '/probe one', () => assert.fail('Unexpected command error')), 1);
  assert.equal(runtime.runClientCommand(player, '/not_registered', () => {}), 0);
  assert.deepEqual(calls, [[player, ['one']]]);
  const forge = (name, args = []) => runtime.invoke({ kind: 'invokestatic', owner: 'net.minecraftforge.client.MinecraftForgeClient', name, args });
  assert.equal(forge('getRenderPass'), -1);
  runtime.forgeClient.pass = 1;
  assert.equal(forge('getRenderPass'), 1);
  assert.equal(forge('reserveStencilBit'), 0);
  assert.equal(forge('reserveStencilBit'), 1);
  forge('releaseStencilBit', [0]);
  assert.equal(forge('reserveStencilBit'), 0);
  const fov = runtime.eventType('net.minecraftforge.client.event.FOVUpdateEvent');
  runtime.bus.registerOne(fov, {}, event => { assert.equal(event.getEntity(), player); event.setNewfov(1.25); }, { priority: require('../tools/forgejs/eventbus').EventPriority.NORMAL });
  assert.equal(runtime.clientHooks.getOffsetFOV(player, 1), 1.25);
});

test('declared containers receive lifecycle events on their Guava channel, separate from the Forge gameplay bus', () => {
  const runtime = require('../tools/forgejs/forge/runtime').createRuntime({ side: 'SERVER' });
  const { BUS, REGISTER } = require('../tools/forgejs/forge/fml-lifecycle-bus');
  const type = 'fixture.CoreContainer';
  const instance = { $jar: type }, observed = [];
  const lifecycleType = 'net.minecraftforge.fml.common.event.FMLStateEvent';
  const desc = '(L' + lifecycleType.replaceAll('.', '/') + ';)V';
  const listener = { name: 'onState', desc, access: 1, annotations: [{ type: 'com.google.common.eventbus.Subscribe' }] };
  const container = { getModId: () => 'fixturecore', getMetadata: () => ({ modId: 'fixturecore' }) };
  const other = { $jar: type };
  const model = { name: type, methods: new Map([['onState' + desc, listener]]) };
  const jar = {
    classes: { chain: () => [model] }, declaresMethod: (owner, name, signature) => owner === type && name === 'registerBus' && signature === REGISTER,
    invokeJar(_owner, name, _signature, args, receiver) {
      if (name === 'registerBus') {
        const [channel] = args;
        runtime.invoke({ owner: BUS, name: 'register', receiver: channel, args: [receiver] });
        runtime.invoke({ owner: BUS, name: 'register', receiver: channel, args: [other] });
        runtime.invoke({ owner: BUS, name: 'unregister', receiver: channel, args: [other] });
        return 1;
      }
      const active = runtime.invoke({ owner: 'net.minecraftforge.fml.common.Loader', name: 'instance', args: [] }).activeModContainer();
      observed.push([name, receiver, args[0].getEventType(), args[0].getModState().$enumName, active]);
    }
  };
  runtime.useJar(jar, { deferDiscovery: true });
  runtime.registerInjectedContainer(container, type, instance);
  runtime.postInjectedLifecycle('FMLPreInitializationEvent');
  runtime.nativeServerAboutToStart({});
  assert.deepEqual(observed, [
    ['onState', instance, 'FMLPreInitializationEvent', 'PREINITIALIZED', container],
    ['onState', instance, 'FMLServerAboutToStartEvent', 'AVAILABLE', container],
  ]);
  assert.equal(runtime.invoke({ owner: 'net.minecraftforge.fml.common.Loader', name: 'instance' }).activeModContainer(), null);
});

test('all dimension renderer overrides honor provider scope and restore native fallback', () => {
  const errors = [];
  const runtime = require('../tools/forgejs/forge/runtime').createRuntime({ side: 'CLIENT', log: { error: e => errors.push(e) } });
  const provider = {}, world = { $provider: provider }, client = {}, calls = [];
  const handler = new runtime.hostedServices.clientRender.IRenderHandler((...args) => calls.push(args));
  const owner = 'net.minecraft.world.WorldProvider', type = 'Lnet/minecraftforge/client/IRenderHandler;';
  for (const kind of ['Sky', 'Cloud', 'Weather']) {
    const set = value => runtime.invoke({ owner, name: 'set' + kind + 'Renderer', receiver: provider, desc: '(' + type + ')V', args: [value] });
    assert.equal(runtime.renderDimensionOverride(kind, 0, world, client), false);
    set(handler);
    assert.equal(runtime.invoke({ owner, name: 'get' + kind + 'Renderer', receiver: provider, desc: '()' + type }), handler);
    assert.equal(runtime.renderDimensionOverride(kind, 0.25, world, client), true);
    assert.deepEqual(calls.pop(), [0.25, world, client]);
    assert.equal(runtime.renderDimensionOverride(kind, 0, { $provider: {} }, client), false);
    set(null);
    assert.equal(runtime.renderDimensionOverride(kind, 0, world, client), false);
    set(new runtime.hostedServices.clientRender.IRenderHandler(() => { throw new Error('broken renderer'); }));
    assert.equal(runtime.renderDimensionOverride(kind, 0, world, client), false);
    assert.equal(runtime.renderDimensionOverride(kind, 0, world, client), false);
  }
  assert.equal(errors.length, 3);
});

test('interpreted StartupQuery calls the browser prompt hook or honors an explicit worker answer', () => {
  const { createRuntime } = require('../tools/forgejs/forge/runtime');
  const calls = [], log = { log() {} };
  const client = createRuntime({ queryStartupUser: (text, confirm) => (calls.push([text, confirm]), true), log });
  const ask = (runtime, name, args = []) => runtime.invoke({ kind: 'invokestatic', owner: 'net.minecraftforge.fml.common.StartupQuery', name, args });
  assert.equal(ask(client, 'confirm', ['load?']), true);
  ask(client, 'notify', ['loaded']);
  assert.deepEqual(calls, [['load?', true], ['loaded', false]]);
  const server = createRuntime({ side: 'SERVER', systemProperties: { 'fml.queryResult': 'cancel' }, log });
  assert.equal(ask(server, 'confirm', ['load?']), false);
  assert.throws(() => ask(createRuntime({ side: 'SERVER' }), 'confirm', ['load?']), /cannot display startup confirmations/);
  assert.throws(() => ask(client, 'abort'), error => error.$throwable === 'net.minecraftforge.fml.common.StartupQuery$AbortedException');
  assert.equal(ask(client, 'check'), false);
  ask(client, 'reset');
  assert.equal(ask(client, 'check'), true);
});

test('launch integrity verifies pinned bytes, rejects changed bytes, and can require every pin', async () => {
  const { subtle } = require('node:crypto').webcrypto;
  const bytes = Uint8Array.of(0x50, 0x4b, 0x03, 0x04);
  const pin = createHash('sha256').update(bytes).digest('hex');
  const opts = { name: 'fixture.jar', subtle };
  assert.deepEqual(await s.verifyJarSha256(bytes, pin.toUpperCase(), opts), { status: 'verified', sha256: pin });
  assert.deepEqual(await s.verifyJarSha256(bytes, null, opts), { status: 'unpinned' });
  await assert.rejects(s.verifyJarSha256(Uint8Array.of(1), pin, opts), /SHA-256 mismatch.*fixture.jar/);
  await assert.rejects(s.verifyJarSha256(bytes, undefined, { ...opts, required: true }), /Missing SHA-256 pin/);
  await assert.rejects(s.verifyJarSha256(bytes, '', opts), /Invalid SHA-256 pin/);
  await assert.rejects(s.verifyJarSha256(bytes, pin, { ...opts, subtle: null }), /verification unavailable/);
});

test('fingerprint diagnostics expose the expected signer without inventing a trusted certificate', () => {
  const runtime = require('../tools/forgejs/forge/runtime').createRuntime();
  const event = runtime.fingerprintViolationEvent('signed-mod.jar', '0123456789abcdef');
  assert.equal(event.isDirectory(), false);
  assert.equal(event.getSource().getName(), 'signed-mod.jar');
  assert.equal(event.getExpectedFingerprint(), '0123456789abcdef');
  assert.equal(event.getFingerprints().size(), 0);
});

test('client SimpleNetworkWrapper encodes only the server discriminator', () => {
  const { NetworkRegistry } = require('../tools/forgejs/forge/network');
  const { SIDE } = require('../tools/forgejs/forge/runtime').createRuntime();
  const sent = [];
  const registry = new NetworkRegistry(null, (channel, message, writer) => {
    writer.writeInt(message.value);
    sent.push([channel, [...writer.finish()]]);
  });
  const channel = registry.newSimpleChannel('forgejs:example');
  const message = { $jar: 'example.Packet', value: 0x01020304 };
  channel.registerMessage({}, { $class: message.$jar }, 5, SIDE.CLIENT);
  channel.registerMessage({}, { $class: message.$jar }, 150, SIDE.SERVER);
  channel.sendToServer(message);
  assert.deepEqual(sent, [['forgejs:example', [150, 1, 2, 3, 4]]]);
  assert.equal(channel.receive(Uint8Array.from(sent[0][1]), SIDE.CLIENT, () => assert.fail('wrong side accepted')), false);
  assert.equal(channel.receive(Uint8Array.from(sent[0][1]), SIDE.SERVER, (_, buffer) => assert.equal(buffer.readInt(), message.value)), true);
  assert.throws(() => channel.sendToServer({ $jar: 'example.Other' }), /no server discriminator/);
});

test('remote FML waits for compatible registry data and ordered server acknowledgements', () => {
  const { createRemoteClient, encode } = require('../tools/forgejs/forge/handshake');
  const make = injectSnapshot => {
    const rejected = [], sent = [];
    const session = createRemoteClient({ mods: new Map(), send: packet => sent.push(packet),
      reject: reason => rejected.push(reason), injectSnapshot, complete() {} });
    const receive = (kind, fields) => session.receive({ channel: 'FML|HS', bytes: encode({ kind, ...fields }) });
    return { session, rejected, sent, receive };
  };
  const prime = peer => {
    peer.receive('serverHello', { dimension: 0 });
    assert.equal(peer.session.canJoin(), false);
    peer.receive('modList', { mods: new Map() });
    peer.receive('registry', { name: 'minecraft:blocks', more: false,
      ids: new Map([['minecraft:stone', 1]]), dummied: [], overrides: [] });
  };
  const incompatible = make(() => ['minecraft:stone']);
  prime(incompatible);
  assert.match(incompatible.rejected[0], /missing registry entries/i);
  assert.equal(incompatible.session.canJoin(), false);
  const outOfOrder = make(() => []);
  prime(outOfOrder);
  outOfOrder.receive('ack', { phase: 3 });
  assert.match(outOfOrder.rejected[0], /expected phase 2/);
  assert.equal(outOfOrder.session.canJoin(), false);
  const compatible = make(() => []);
  assert.equal(compatible.session.canJoin(), true);
  prime(compatible);
  compatible.receive('ack', { phase: 2 });
  compatible.receive('ack', { phase: 3 });
  assert.equal(compatible.session.canJoin(), true);
  assert.equal(compatible.rejected.length, 0);
});

test('remote FML reassembles bounded multipart registry packets and rejects a malformed part', () => {
  const { createRemoteClient, encode } = require('../tools/forgejs/forge/handshake');
  const ids = new Map(Array.from({ length: 1150 }, (_, id) => ['fixture:' + id + 'x'.repeat(950), id]));
  const registry = encode({ kind: 'registry', name: 'minecraft:blocks', more: false, ids, dummied: [], overrides: [] });
  const chunkLength = 0x100000 - 0x50 - 1;
  const preamble = new Uint8Array(12);
  preamble.set([6, ...Buffer.from('FML|HS'), Math.ceil(registry.length / chunkLength)]);
  new DataView(preamble.buffer).setInt32(8, registry.length);
  function prime() {
    const errors = [], snapshots = [];
    const session = createRemoteClient({ mods: new Map(), send() {}, reject: reason => errors.push(reason),
      injectSnapshot(snapshot) { snapshots.push(snapshot); return []; }, complete() {} });
    session.receive({ channel: 'FML|HS', bytes: encode({ kind: 'serverHello', dimension: 0 }) });
    session.receive({ channel: 'FML|HS', bytes: encode({ kind: 'modList', mods: new Map() }) });
    session.receive({ channel: 'FML|MP', bytes: preamble });
    return { session, errors, snapshots };
  }
  const good = prime();
  for (let offset = 0, index = 0; offset < registry.length; offset += chunkLength, index++) {
    const chunk = registry.subarray(offset, offset + chunkLength);
    const fragment = new Uint8Array(chunk.length + 1);
    fragment[0] = index; fragment.set(chunk, 1);
    assert.equal(good.session.receive({ channel: 'FML|MP', bytes: fragment }), true);
  }
  assert.deepEqual(good.errors, []);
  assert.equal(good.snapshots[0].get('minecraft:blocks').ids.size, ids.size);
  assert.equal(good.session.state(), 'PENDINGCOMPLETE');
  const bad = prime();
  bad.session.receive({ channel: 'FML|MP', bytes: Uint8Array.of(1, 3) });
  assert.match(bad.errors[0], /invalid multipart.*part/i);
  assert.equal(bad.session.canJoin(), false);
});
