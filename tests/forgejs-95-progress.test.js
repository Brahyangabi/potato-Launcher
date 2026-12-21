'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createRuntime } = require('../tools/forgejs/forge/runtime');
const { EventBus, SubscribeEvent, RESULT } = require('../tools/forgejs/eventbus');
const { GuiConfig } = require('../tools/forgejs/forge/config-screens');
const { StartupQuery, AbortedException } = require('../tools/forgejs/forge/startup-services');
const { hostedServices } = createRuntime();

test('hosted GameData freezes and restores overrides in place, including registry delegates', () => {
  const rt = createRuntime(), prefix = 'net.minecraftforge.registries.';
  const make = (name, ctor, ...args) => { const value = rt.newObject(name); rt.construct(value, name, ctor, args); return value.$instance; };
  const location = key => make('net.minecraft.util.ResourceLocation', '(Ljava/lang/String;)V', key);
  const type = prefix + 'DataSerializerEntry', name = location('demo:serializers');
  const registry = make(prefix + 'RegistryBuilder', '()V').setName(name).setType(rt.classToken(type)).create();
  const entry = () => make(type, '(Lnet/minecraft/network/datasync/DataSerializer;)V', {}).setRegistryName('demo:original');
  const original = entry(), replacement = entry(), seen = [];
  const data = rt.createHostedGameData({ rebuildSlaveMaps: value => seen.push(value), fireRemapEvent: (_, frozen) => seen.push(frozen), applyObjectHolders: () => seen.push('holders') });
  assert.equal(data.revertToFrozen(), false);
  registry.register(original); data.freezeData(); assert.equal(registry.isLocked(), true);
  registry.unfreeze(); registry.register(replacement); assert.equal(original.delegate.get(), replacement);
  assert.equal(data.revertToFrozen(), true);
  assert.equal(registry.getValue(location('demo:original')), original);
  assert.equal(replacement.delegate.get(), original);
  assert.equal(registry.isLocked(), true); assert.deepEqual(seen, [true, registry, true, 'holders']);
});

test('registration fires blocks and items before other sorted registries and refreshes holders between phases', () => {
  const names = ['other:z', 'minecraft:items', 'other:a', 'minecraft:blocks', 'other:filtered'];
  const manager = { registries: new Map(names.map(key => [key, { key, registry: { key } }])) }, seen = [];
  const data = new hostedServices.gameData.GameData(manager, { postNewRegistry: () => seen.push('new'),
    postRegister: (key, registry) => { assert.equal(key, registry.key); seen.push(key); }, applyObjectHolders: () => seen.push('holders') });
  data.fireCreateRegistryEvents(); data.fireRegistryEvents(key => !key.endsWith('filtered'));
  assert.deepEqual(seen, ['new','minecraft:blocks','holders','minecraft:items','holders','other:a','other:z','holders']);
});

test('config commits publish typed pre/post events; DENY suppresses post and nested config uses its parent', () => {
  const { ConfigChangedEvent, OnConfigChangedEvent, PostConfigChangedEvent } = hostedServices.configChangedEvents;
  const bus = new EventBus(), seen = [];
  class Listeners {
    before(event) { assert.equal(event.getModID(), 'demo'); if (event.getConfigID() === 'deny') event.setResult(RESULT.DENY); }
    any(event) { seen.push(event); }
  }
  SubscribeEvent(Listeners.prototype, 'before', OnConfigChangedEvent);
  SubscribeEvent(Listeners.prototype, 'any', ConfigChangedEvent);
  bus.register(new Listeners());
  const host = { configEventBus: bus, show() {} };
  const change = (parent, configId) => {
    let value = 1;
    const element = { isProperty: () => true, get: () => value, set: next => { value = next; } };
    const screen = new GuiConfig(parent, [element], { host, modId: 'demo', configId, worldRunning: true });
    screen.entries.getListEntry(0).set(2); screen.done(); assert.equal(value, 2);
    return screen;
  };
  const parent = change(null, 'accept'); change(parent, null); change(parent, 'deny');
  assert.deepEqual(seen.map(e => e.getConfigID()), ['accept','accept','deny']);
  assert.ok(seen[1] instanceof PostConfigChangedEvent); assert.equal(seen[1].isWorldRunning(), true);
});

test('dedicated server lifecycle gates logins and resolves startup confirmations cooperatively', async () => {
  const seen = [], server = { initiateShutdown: () => seen.push('shutdown') };
  const { FMLServerHandler } = hostedServices.serverLifecycle;
  const handler = new FMLServerHandler({ loader: { loadMods: () => seen.push('load'), preinitializeMods: () => seen.push('pre'), initializeMods: () => seen.push('init') }, warn() {} });
  await handler.beginServerLoading(server); assert.equal(handler.shouldAllowPlayerLogins(), false);
  await handler.finishServerLoading(); handler.allowLogins(); assert.equal(handler.shouldAllowPlayerLogins(), true);
  const query = new StartupQuery({ side: () => handler.getSide(), queryUser: pending => handler.queryUser(pending) });
  const confirmation = query.confirm('Continue?'); assert.equal(handler.handleStartupCommand('/list'), false);
  assert.equal(handler.handleStartupCommand(' /FML CONFIRM '), true); assert.equal(await confirmation, true);
  const shutdown = assert.rejects(query.confirm('Stop?'), AbortedException);
  assert.equal(handler.handleStartupCommand('/stop'), true); await shutdown;
  assert.equal(handler.shouldAllowPlayerLogins(), false); assert.deepEqual(seen, ['load','pre','init','shutdown']);
});

test('embedded indexed pipeline routes concurrent replies to the originating dispatcher', async () => {
  const { FMLIndexedMessageToMessageCodec, FMLEmbeddedChannel, FMLProxyPacket, SimpleChannelHandlerWrapper } = hostedServices.embeddedNetwork;
  class Message {}
  class Reply {}
  class Codec extends FMLIndexedMessageToMessageCodec {
    encodeInto(_, message) { return Uint8Array.of(message.value); }
    decodeInto(_, bytes, message) { message.value = bytes[0]; }
  }
  const codec = new Codec().addDiscriminator(0, Message).addDiscriminator(255, Reply);
  assert.throws(() => codec.addDiscriminator(-1, Message), /Duplicate/);
  const gates = new Map(), sent = [];
  const wrapper = new SimpleChannelHandlerWrapper({ async onMessage(message, context) {
    await new Promise(resolve => gates.set(message.value, resolve));
    assert.equal(context.getServerHandler(), `handler-${message.value}`);
    return Object.assign(new Reply(), { value: message.value + 1 });
  } }, 'SERVER', Message);
  const channel = new FMLEmbeddedChannel('example', 'SERVER', [['codec', codec], ['handler', wrapper]], (packet, target, dispatcher) => sent.push([Array.from(packet.payload()), target, dispatcher, packet.getDispatcher()]));
  assert.equal(channel.findChannelHandlerNameForType(Codec), 'codec');
  assert.equal(channel.generatePacketFrom(Object.assign(new Reply(), { value: 9 })).getDispatcher(), null);
  assert.deepEqual(sent, []);
  const receive = value => { const packet = new FMLProxyPacket(Uint8Array.of(0, value), 'example'); packet.setDispatcher(`peer-${value}`); return channel.receive(packet, `handler-${value}`); };
  const first = receive(1), second = receive(2);
  gates.get(2)(); await second; gates.get(1)(); await first;
  assert.deepEqual(sent, [[[255,3],'REPLY','peer-2','peer-2'],[[255,2],'REPLY','peer-1','peer-1']]);
  await assert.rejects(channel.receive(new FMLProxyPacket(Uint8Array.of(7), 'example')), /Undefined message/);
});

test('proxy packet splits at Forge multipart boundary with an exact preamble and independent buffers', () => {
  const { FMLProxyPacket } = hostedServices.embeddedNetwork;
  const size = 0x100000 - 0x50, data = new Uint8Array(size).fill(42);
  const packet = new FMLProxyPacket(data, 'demo'); data[0] = 99;
  assert.equal(packet.copy().payload()[0], 42);
  assert.throws(() => packet.toC17Packet(), /limit|exceeds/);
  const [preamble, first, last] = packet.toS3FPackets();
  assert.deepEqual(Array.from(preamble.bytes), [4,100,101,109,111,2,0,15,255,176]);
  assert.equal(first.channel, 'FML|MP'); assert.equal(first.bytes.length, size); assert.equal(first.bytes[0], 0);
  assert.deepEqual(Array.from(last.bytes), [1,42]);
  assert.deepEqual(new FMLProxyPacket(Uint8Array.of(7), 'demo').toS3FPackets(), [{ channel: 'demo', bytes: Uint8Array.of(7) }]);
});

test('FML network lifecycle and packet events carry source handler and copy channel registration state', () => {
  const net = hostedServices.embeddedNetwork;
  const handler = {}, manager = { getNetHandler: () => handler, isLocalChannel: () => true };
  const event = new net.ClientConnectedToServerEvent(manager, 'MODDED');
  assert.equal(event.getHandler(), handler); assert.equal(event.getConnectionType(), 'MODDED'); assert.equal(event.isLocal(), true);
  const channels = new Set(['example']);
  const registration = new net.CustomPacketRegistrationEvent(manager, channels, 'REGISTER', 'SERVER', 'type');
  channels.clear(); registration.getRegistrations().clear();
  assert.deepEqual([...registration.getRegistrations()], ['example']); assert.equal(registration.getSide(), 'SERVER');
  const payload = new net.FMLProxyPacket(Uint8Array.of(1), 'example');
  const message = new net.ServerCustomPacketEvent(manager, payload);
  message.setReply(payload.copy()); assert.equal(message.side(), 'SERVER'); assert.notEqual(message.getReply(), message.getPacket());
});

test('entity spawn schedules on the world thread and applies ids, tracking and payload before insertion', () => {
  const { EntitySpawnHandler } = hostedServices.entitySpawn;
  const steps = [], tasks = [], part = { getEntityId: () => 4, setEntityId: id => steps.push(['part',id]) };
  const entity = { getEntityId: () => 3, setEntityId: id => steps.push(['id',id]), setUniqueId: id => steps.push(['uuid',id]),
    setLocationAndAngles: (...args) => steps.push(args), getParts: () => [part], getDataManager: () => ({ setEntryValues: x => steps.push(x) }),
    setThrower: value => steps.push(value), setVelocity: (...args) => steps.push(args), readSpawnData: () => steps.push('extra') };
  const world = { getEntityByID: () => 'thrower', addEntityToWorld: (id,value) => { assert.equal(value,entity); steps.push(['add',id]); } };
  const spawns = new EntitySpawnHandler({ isSpawnMessage: () => true, getWorldThread: () => ({ isCallingFromMinecraftThread: () => false, addScheduledTask: task => tasks.push(task) }),
    getModContainer: id => id, lookupModSpawn: (mod, type) => mod === 'demo' && type === 3 ? { hasCustomSpawning: () => false, newInstance: () => entity } : null,
    getWorldClient: () => world, isLiving: () => true, setHeadYaw: (_, yaw) => steps.push(['head',yaw]), updateServerPosition: () => steps.push('track'),
    isThrowable: () => true, getClientPlayerEntity: () => null, hasAdditionalSpawnData: () => true });
  const message = { modId: 'demo', modEntityTypeId: 3, entityId: 40, entityUUID: 'uuid', rawX: 1, rawY: 2, rawZ: 3,
    scaledYaw: 4, scaledPitch: 5, scaledHeadYaw: 6, throwerId: 7, dataWatcherList: 'metadata', speedScaledX: 0, speedScaledY: 1, speedScaledZ: 2,
    dataStream: { release: () => steps.push('release') } };
  assert.equal(spawns.channelRead({}, message), true); assert.deepEqual(steps, []); tasks.shift()();
  assert.deepEqual(steps, [['id',40],['uuid','uuid'],[1,2,3,4,5],['head',6],['part',41],'track','thrower','metadata',[0,1,2],'extra',['add',40],'release']);
  spawns.channelRead({}, { ...message, modEntityTypeId: 9 }); assert.throws(tasks.shift(), /Unregistered/); assert.equal(steps.at(-1), 'release');
});

test('library manager prefers the newest artifact for each classifier and deduplicates legacy scans', () => {
  const { LibraryManager } = hostedServices.libraryManager;
  const { Artifact } = require('../tools/forgejs/forge/library-repository');
  const artifacts = ['demo:example:1.0', 'demo:example:2.0', 'demo:example:1.0:client'].map(name => new Artifact(null, name));
  const host = { defaultRepository: {}, getBasicLists: () => [{ flatten: () => [artifacts[0], artifacts[2]] }, { flatten: () => [artifacts[1]] }],
    resolve: (dir, file) => dir+'/'+file, identity: path => path, exists: path => !path.endsWith('missing.jar'),
    isDirectory: path => path.endsWith('/mods'), list: path => [path+'/B.jar',path+'/a.zip',path+'/README'], basename: path => path.split('/').at(-1),
    launchArgs: { '--mods': 'mods/B.jar,missing.jar' }, minecraftVersion: '1.12.2' };
  const manager = new LibraryManager(host);
  assert.deepEqual(manager.flattenLists('/game'), [artifacts[1], artifacts[2]]);
  assert.deepEqual(manager.gatherLegacyCanidates('/game'), ['/game/mods/a.zip','/game/mods/B.jar']);
  assert.equal(manager.getDefaultRepo(), host.defaultRepository);
});

test('language adapters use Java factories and Scala singleton proxy setters', () => {
  const { JavaAdapter, ScalaAdapter } = hostedServices.languageAdapters;
  const mod = {}, proxy = {}, setter = { name: 'proxy_$eq', parameters: ['Proxy'] };
  const field = { name: 'proxy', type: 'Proxy' }, calls = [];
  const host = { className: type => type, classOf: () => 'Mod$', loadClass: name => name,
    construct: () => proxy, readStatic: (type, name) => { assert.equal(type, 'Mod$'); assert.equal(name, 'MODULE$'); return mod; },
    methods: () => [setter], fields: () => [field], fieldName: value => value.name, fieldType: value => value.type,
    isInstance: (type, value) => type === 'Proxy' && value === proxy,
    sidedProxyAnnotation: () => ({ serverSide: 'ServerProxy', clientSide: 'ClientProxy' }),
    invoke: (...args) => { calls.push(args); return mod; } };
  assert.equal(new JavaAdapter(host).getNewInstance(null, 'Mod', null, 'factory'), mod);
  const scala = new ScalaAdapter(host);
  assert.equal(scala.getNewInstance(null, 'Mod'), mod);
  scala.setInternalProxies({ getMod: () => mod }, 'SERVER');
  assert.deepEqual(calls, [['factory',null,[]],[setter,mod,[proxy]]]);
});

test('automatic JAR subscribers filter by side, source, owner and public static signature', () => {
  const { Event } = require('../tools/forgejs/eventbus');
  class FixtureEvent extends Event {}
  const annotation = values => [{ type: 'net.minecraftforge.fml.common.Mod$EventBusSubscriber', values }];
  const desc = '(Ldemo/FixtureEvent;)V', models = new Map();
  for (const [name, values, source] of [['demo.Static', { modid: 'demo' }, 'demo.jar'], ['demo.Server', { value: [{ name: 'SERVER' }] }, 'demo.jar'],
    ['other.FalseOwner', { modid: 'demo' }, 'other.jar']]) {
    models.set(name.replaceAll('.', '/'), { source, name, annotations: annotation(values),
      methods: new Map([['handle'+desc,{ access: 9 }],['instance'+desc,{ access: 1 }]]),
      handlers: ['handle','instance'].map(method => ({ name: method, desc, eventType: 'demo.FixtureEvent', priority: 'NORMAL' })) });
  }
  const calls = [], jar = { classes: { entries: () => [...models.keys()].map(key => key+'.class'), get: name => models.get(name.replaceAll('.', '/')), inspectAnnotations: path => models.get(path.slice(0,-6)).annotations },
    invokeJar: (...args) => calls.push(args) }, bus = new EventBus();
  const installed = hostedServices.automaticEventSubscriber.injectAutomaticSubscribers(jar,
    [{ id: 'demo', source: 'demo.jar', mainClass: 'demo.Mod' }, { id: 'other', source: 'other.jar', mainClass: 'other.Mod' }],
    { side: 'CLIENT', ownerOf: path => models.get(path.slice(0,-6)).source, eventType: () => FixtureEvent, bus });
  const event = new FixtureEvent(); bus.post(event);
  assert.deepEqual(calls, [['demo.Static','handle',desc,[event]]]); assert.equal(installed.get('demo').length, 1);
});

test('event exception handler observes the exact failure and listener index before rethrow', () => {
  const { Event } = require('../tools/forgejs/eventbus'); class FixtureEvent extends Event {}
  const original = new Error('subscriber failed'), seen = [];
  const bus = new EventBus({ handleException: (...args) => seen.push(args) });
  class Listener { fail() { throw original; } }
  SubscribeEvent(Listener.prototype, 'fail', FixtureEvent); bus.register(new Listener());
  const event = new FixtureEvent();
  assert.throws(() => bus.post(event), error => error === original);
  const [[reportedBus, reportedEvent, listeners, index, throwable]] = seen;
  assert.equal(reportedBus,bus); assert.equal(reportedEvent,event); assert.equal(throwable,original);
  assert.equal(listeners[index].event,FixtureEvent);
});

test('FML network handler produces stable aggregated rejects, status metadata and scoped forwarding', () => {
  const { FMLNetworkHandler } = hostedServices.fmlNetworkHandler;
  const { FMLIndexedMessageToMessageCodec } = hostedServices.embeddedNetwork;
  class Complete {}
  class Codec extends FMLIndexedMessageToMessageCodec { encodeInto() { return Uint8Array.of(42); } }
  const mod = name => ({ getName: () => name, getModId: () => name.toLowerCase(), getVersion: () => '1' });
  const handler = new FMLNetworkHandler({ activeMods: () => [mod('A')], runtimeCodec: () => new Codec().addDiscriminator(7, Complete), handshakeCompletion: () => null });
  handler.registerCompatibilityCheck(mod('Z'), () => 'missing');
  handler.registerCompatibilityCheck(mod('A'), (versions, side) => versions.has('a') && side === 'CLIENT' ? null : 'wrong side');
  assert.equal(handler.checkModList(new Map(), 'SERVER'), 'Server Mod rejections:\nA: wrong side\nZ: missing');
  assert.deepEqual(handler.enhanceStatusQuery({ players: {} }), { players: {}, modinfo: { type: 'FML', modList: [{ modid: 'a', version: '1' }] } });
  handler.registerChannel(mod('A'), 'CLIENT'); const dispatcher = {};
  const [packet] = handler.forwardHandshake(new Complete(), dispatcher, 'SERVER');
  assert.deepEqual([...packet.payload()], [7,42]); assert.equal(packet.getDispatcher(), dispatcher);
});

test('outbound packet handler separates local queue, direct reply and hosted roster routes', async () => {
  const { FMLProxyPacket } = hostedServices.embeddedNetwork;
  const { FMLOutboundHandler } = hostedServices.fmlOutboundHandler;
  const writes = [], messages = [], connection = { sendProxy: value => messages.push(value) };
  const handler = new FMLOutboundHandler({ clientDispatcher: () => connection, selectPlayers: () => [1,1,2], playerDispatcher: player => player === 1 ? connection : null });
  const packet = new FMLProxyPacket(Uint8Array.of(1), 'demo'); packet.setDispatcher(connection);
  const context = { side: 'SERVER', write: value => writes.push(value) };
  await assert.rejects(handler.write(context, packet), /valid outbound target/);
  assert.equal(await handler.write({ ...context, target: 'NOWHERE' }, packet), 1); assert.equal(writes[0], packet);
  assert.equal(await handler.write({ ...context, target: 'REPLY' }, packet), 1);
  assert.equal(await handler.write({ ...context, target: 'ALL' }, packet), 1);
  assert.equal(await handler.write({ ...context, side: 'CLIENT', target: 'PLAYER' }, packet), 1);
  assert.equal(messages.length, 3); assert.ok(messages.every(message => message !== packet && message.payload()[0] === 1));
});

test('hosted FML mod container binds version and dependencies, and dispatches annotated lifecycle callbacks', () => {
  const { FMLModContainer } = hostedServices.fmlModContainer;
  const calls = [], instance = {}, host = {
    side: 'CLIENT', readVersionProperties: () => new Map([['demo.version','2.4']]), loaderFor: () => 'loader', loadClass: name => name,
    adapterFor: () => ({ getNewInstance: () => instance, setInternalProxies: () => calls.push('internal proxies') }),
    lifecycleMethods: () => [{ eventType: 'pre', method: 'setup' }], eventType: event => event.name,
    invoke: (method, object) => { assert.equal(object, instance); calls.push(method); }, registerLifecycle: () => calls.push('registered'),
    injectProxies: () => calls.push('injected')
  };
  const candidate = { getModContainer: () => 'demo.jar' };
  assert.throws(() => new FMLModContainer('demo.Mod', candidate, { modid: 'DEMO' }, host), /Invalid mod id/);
  const mod = new FMLModContainer('demo.Mod', candidate, { modid: 'demo', dependencies: 'required-after:other', acceptedMinecraftVersions: '[1.12]' }, host);
  mod.bindMetadata(); assert.equal(mod.getVersion(),'2.4'); assert.equal(mod.getName(),'demo'); assert.equal(mod.getRequirements().size(),1);
  assert.equal(mod.registerBus({}, {}),true); mod.constructMod({}); mod.handleModStateEvent({ name: 'pre' }); mod.handleModStateEvent({ name: 'other' });
  assert.deepEqual(calls,['registered','injected','internal proxies','setup']); assert.equal(mod.matches(instance),true);
});

test('sided proxy discovery attributes helper fields to the correct JAR and filters wrong-side metadata', () => {
  const { planSidedProxies, injectSidedProxyPlan } = hostedServices.proxyInjector;
  const annotation = (type, values) => ({ type: 'net.minecraftforge.fml.' + type, values });
  const proxy = (name, modId) => ({ name, desc: 'Ldemo/Proxy;', annotations: [annotation('common.SidedProxy', { modId })] });
  const jar = new Map([
    ['demo/Outer$Holder.class', { name: 'demo/Outer$Holder', annotations: [], fields: [proxy('nested'),proxy('other','other')] }],
    ['helpers/Shared.class', { name: 'helpers/Shared', annotations: [], fields: [proxy('explicit','main'),proxy('ambiguous')] }],
    ['helpers/WrongSide.class', { name: 'helpers/WrongSide', annotations: [annotation('relauncher.SideOnly', { value: { name: 'CLIENT' } })], fields: [proxy('wrong','main')] }],
    ['foreign/Other.class', { name: 'foreign/Other', annotations: [], fields: [proxy('foreign','main')] }]
  ]);
  const warnings = [], mods = [{ id: 'main', mainClass: 'demo.Outer', source: 'mods.jar' }, { id: 'other', mainClass: 'demo.Other', source: 'mods.jar' }];
  const results = planSidedProxies({ entries: () => jar.keys(), inspectClass: key => jar.get(key) }, mods,
    path => path.startsWith('foreign/') ? 'foreign.jar' : 'mods.jar', 'SERVER', message => warnings.push(message));
  const injected = [], host = { injectSidedProxies: (name, side, fields) => injected.push([name, side, [...fields]]) };
  injectSidedProxyPlan(host, results.get('demo.Outer'), 'SERVER'); injectSidedProxyPlan(host, results.get('demo.Other'), 'SERVER');
  assert.deepEqual(injected, [['demo.Outer$Holder','SERVER',['nestedLdemo/Proxy;']], ['helpers.Shared','SERVER',['explicitLdemo/Proxy;']],
    ['demo.Outer$Holder','SERVER',['otherLdemo/Proxy;']]]);
  assert.equal(warnings.length, 1); assert.match(warnings[0], /helpers.Shared.ambiguous/);
});

test('hosted security manager recognizes trusted caller pairs but interpreted exit paths always trap', () => {
  const rt = createRuntime();
  const { FMLSecurityManager, EXIT_TRAPPED } = hostedServices.fmlSecurityManager;
  const guard = new FMLSecurityManager();
  assert.doesNotThrow(() => guard.checkPermission('exitVM.0', { callingClass: 'net.minecraft.client.Minecraft', callingParent: 'net.minecraft.client.Minecraft' }));
  const check = error => error.$throwable === EXIT_TRAPPED;
  assert.throws(() => guard.checkPermission('exitVM.0', { callingClass: 'net.minecraft.client.Minecraft', callingParent: 'mod.Entry' }), check);
  const staticCall = (owner, name, desc, ...args) => rt.invoke({ kind: 'invokestatic', owner, name, desc, args });
  assert.throws(() => staticCall('java.lang.System','exit','(I)V',0), check);
  assert.throws(() => staticCall('java.lang.System','setSecurityManager','(Ljava/lang/SecurityManager;)V',null), /Cannot replace/);
  const receiver = staticCall('java.lang.Runtime','getRuntime','()Ljava/lang/Runtime;');
  assert.throws(() => rt.invoke({ kind: 'invokevirtual', receiver, owner: 'java.lang.Runtime', name: 'halt', desc: '(I)V', args: [1] }), check);
  assert.throws(() => staticCall('net.minecraftforge.fml.common.asm.transformers.TerminalTransformer$ExitVisitor','runtimeExitCalled','(Ljava/lang/Runtime;I)V',receiver,0), check);
});

test('FML save snapshot uses 1.12 registry fields and recovers legacy aliases, overrides and dummies', () => {
  const { readRegistrySnapshot, writeRegistrySnapshot } = hostedServices.fmlWorldData;
  const snapshot = readRegistrySnapshot({ ids: [{ K: 'demo:z', V: 2 }, { K: 'other:a', V: 1 }],
    aliases: [{ K: 'demo:self', V: 'demo:self' }, { K: 'demo:z', V: 'owner' }, { K: 'demo:old', V: 'other:a' }],
    overrides: [{ K: 'demo:z', V: 'replacement' }], dummied: [{ K: 'demo:legacy' }, 'demo:current'], blocked: [7, 4, 7] });
  assert.deepEqual(writeRegistrySnapshot(snapshot), { ids: [{ K: 'other:a', V: 1 }, { K: 'demo:z', V: 2 }],
    aliases: [{ K: 'demo:old', V: 'other:a' }], overrides: [{ K: 'demo:z', V: 'replacement' }], dummied: ['demo:current','demo:legacy'], blocked: [4,7] });
  assert.throws(() => readRegistrySnapshot({ ids: [{ K: 'demo:a', V: 1 }, { K: 'demo:b', V: 1 }] }), /Duplicate/);
});

test('FML container stages save migrations and never applies partial registries if a mod is missing', async () => {
  const rt = createRuntime(), prefix = 'net.minecraftforge.registries.';
  const make = (name, ctor, ...args) => { const value = rt.newObject(name); rt.construct(value, name, ctor, args); return value.$instance; };
  const loc = key => make('net.minecraft.util.ResourceLocation', '(Ljava/lang/String;)V', key);
  const type = prefix + 'DataSerializerEntry', name = loc('demo:serializers');
  const registry = make(prefix + 'RegistryBuilder', '()V').setName(name).setType(rt.classToken(type)).setIDRange(0,10).create();
  const entry = key => make(type, '(Lnet/minecraft/network/datasync/DataSerializer;)V', {}).setRegistryName(key);
  const item = entry('demo:item'), newer = entry('demo:new');
  registry.register(item); registry.register(newer); registry.freeze();
  const warnings = [], notifications = [], changes = [];
  const container = rt.createHostedFMLContainer({ version: '8', activeMods: () => [{ getModId: () => 'demo', getVersion: () => '2' }],
    encodeCompound: value => value, decodeCompound: value => value, warn: message => warnings.push(message),
    notify: async message => notifications.push(message), fireRemapEvent: event => changes.push(event) });
  const saved = container.getDataForWriting(null, null);
  assert.deepEqual(saved.ModList, [{ ModId: 'demo', ModVersion: '2' }]);
  const data = saved.Registries['demo:serializers'];
  assert.deepEqual(data.ids, [{ K: 'demo:item', V: 0 }, { K: 'demo:new', V: 1 }]);
  data.ids = [{ K: 'demo:item', V: 1 }]; data.aliases.push({ K: 'demo:alias', V: 'demo:item' });
  const unknown = structuredClone(saved); unknown.Registries['gone:registry'] = { ids: [{ K: 'gone:entry', V: 0 }] };
  await assert.rejects(container.readData(null,null,null,unknown), AbortedException);
  assert.equal(registry.getID(item),0); assert.equal(changes.length,0); assert.match(notifications[0], /gone:entry/);
  saved.ModList[0].ModVersion = '1';
  await container.readData(null,null,null,saved);
  assert.equal(registry.getID(item),1); assert.equal(registry.getID(newer),0);
  assert.equal(registry.getValue(loc('demo:alias')),item); assert.equal(registry.isLocked(),true);
  assert.deepEqual([...changes[0].get('demo:serializers')], [['demo:item',[0,1]], ['demo:new',[1,0]]]);
  assert.match(warnings[0], /version 1/);
  await assert.rejects(container.readData(null,null,null,{ ItemData: [] }), AbortedException);
  assert.match(notifications[1], /predates 1.7.10/);
});

test('world data coordination loads once on the server and prompts only for the currently opened backup', async () => {
  const { WorldDataHandler } = hostedServices.fmlWorldData;
  let side = 'CLIENT'; const calls = [], saved = {};
  const access = { getDataForWriting: () => ({ value: 2 }), readData: async (_h, _i, props, tag) => { calls.push(tag.value); props.set('extra',3); } };
  const delegate = new WorldDataHandler({ mods: () => [{ getModId: () => 'FML', getWrappedWorldAccessContainer: () => access }],
    effectiveSide: () => side, setTag: (tag,id,value) => { tag[id] = value; }, getCompound: (tag,id) => tag[id], confirm: async () => false });
  const handler = {}, info = { setAdditionalProperties(properties) { this.properties = properties; } };
  delegate.handleWorldDataSave(handler,info,saved); assert.deepEqual(saved,{ FML:{ value:2 } });
  await delegate.handleWorldDataLoad(handler,info,saved); assert.deepEqual(calls, []);
  side = 'SERVER'; await Promise.all([delegate.handleWorldDataLoad(handler,info,saved), delegate.handleWorldDataLoad(handler,info,saved)]);
  assert.deepEqual(calls,[2]); assert.equal(info.properties.get('extra'),3);
  await assert.rejects(delegate.confirmBackupLevelDatUse(handler), AbortedException);
  await delegate.confirmBackupLevelDatUse(handler);
});

test('GameRegistry fuel hooks dispatch through the runtime, with event overrides ahead of legacy handlers', () => {
  const rt = createRuntime();
  const gameRegistry = 'net.minecraftforge.fml.common.registry.GameRegistry';
  const factory = 'net.minecraftforge.event.ForgeEventFactory';
  const call = (owner, name, desc, ...args) => rt.invoke({ owner, name, desc, args, kind: 'invokestatic' });
  const fuel = { getBurnTime: () => 60 }, stack = { func_77973_b: () => ({}) };
  call(gameRegistry,'registerFuelHandler','(Lnet/minecraftforge/fml/common/IFuelHandler;)V',fuel);
  const sig = '(Lnet/minecraft/item/ItemStack;)I';
  assert.equal(call(factory,'getItemBurnTime',sig,stack),60);
  class Listener { burn(event) { assert.equal(event.getItemStack(),stack); event.setBurnTime(0); } }
  SubscribeEvent(Listener.prototype,'burn',rt.eventType('net.minecraftforge.event.furnace.FurnaceFuelBurnTimeEvent'));
  rt.bus.register(new Listener());
  assert.equal(call(gameRegistry,'getFuelValue',sig,stack),0);
  assert.equal(call(gameRegistry,'getFuelValueLegacy',sig,stack),60);
  const other = createRuntime();
  assert.equal(other.invoke({ owner: gameRegistry, name: 'getFuelValueLegacy', desc: sig, args: [stack], kind: 'invokestatic' }),0);
});

test('GameRegistry registers selector arguments once and retains good predicates after a factory fails', () => {
  const { JavaList } = require('../tools/forgejs/forge/jdk');
  const args = [], errors = [];
  const rt = createRuntime({ registerSelectorArgument: value => args.push(value), log: { warn: (_, error) => errors.push(error.message) } });
  const call = (name, desc, ...args) => rt.invoke({ owner: 'net.minecraftforge.fml.common.registry.GameRegistry', name, desc, args, kind: 'invokestatic' });
  const sig = '(Lnet/minecraftforge/fml/common/IEntitySelectorFactory;[Ljava/lang/String;)V';
  const predicate = value => value > 4;
  call('registerEntitySelector',sig,{ createPredicates() { throw Error('bad factory'); } },['demo:test']);
  call('registerEntitySelector',sig,{ createPredicates: () => new JavaList([predicate]) },['demo:test','demo:another']);
  const list = call('createEntitySelectors','(Ljava/util/Map;Ljava/lang/String;Lnet/minecraft/command/ICommandSender;Lnet/minecraft/util/math/Vec3d;)Ljava/util/List;',new Map(),'e',{},{});
  assert.deepEqual([...rt.collectionItems(list)],[predicate]); assert.deepEqual(args,['demo:test','demo:another']);
  assert.deepEqual([...rt.getHostedSelectorArguments()],args); assert.deepEqual(errors,['bad factory']);
});

test('GameRegistry Java world random is seeded per chunk and reset for every weighted callback', () => {
  const rt = createRuntime();
  const call = (name, desc, ...args) => rt.invoke({ owner: 'net.minecraftforge.fml.common.registry.GameRegistry', name, desc, args, kind: 'invokestatic' });
  const gen = '(Lnet/minecraftforge/fml/common/IWorldGenerator;I)V', steps = [];
  const register = (label, weight) => call('registerWorldGenerator', gen, { generate(rand,x,z) {
    const sample = rt.invoke({ owner: 'java.util.Random', receiver: rand, name: 'nextLong', desc: '()J', args: [], kind: 'invokevirtual' });
    steps.push([label,x,z,sample]);
  } }, weight);
  register('high',99); register('low',-2);
  const generate = (x,z) => call('generateWorld','(IILnet/minecraft/world/World;Lnet/minecraft/world/gen/IChunkGenerator;Lnet/minecraft/world/chunk/IChunkProvider;)V',x,z,{ func_72905_C: () => 0n },null,null);
  generate(0,0); generate(1,-2); generate(0,0);
  assert.deepEqual(steps.slice(0,2), [['low',0,0,-4962768465676381896n],['high',0,0,-4962768465676381896n]]);
  assert.equal(steps[2][3],steps[3][3]); assert.notEqual(steps[2][3],steps[0][3]);
  assert.deepEqual(steps.slice(4),steps.slice(0,2));
});

test('a JAR NetworkCheckHandler runs before the client acknowledges the remote mod list', () => {
  const { build, tag, utf, u2, u4, cat } = require('./fixtures/coremod-block-state');
  const { JarModule } = require('../tools/forgejs/jvm/bind');
  const { createRemoteClient, encode, decode } = hostedServices.handshake;
  const name = 'fixture/CheckMod', owner = name.replace('/', '.');
  const bytes = build(name,[utf('RuntimeVisibleAnnotations'),utf('Lnet/minecraftforge/fml/common/network/NetworkCheckHandler;'),
    utf('java/util/Map'),tag(7,8),utf('containsKey'),utf('(Ljava/lang/Object;)Z'),tag(12,10,11),tag(11,9,12),utf('required'),tag(8,14)], [{
    access:1, name:'compatible', desc:'(Ljava/util/Map;Lnet/minecraftforge/fml/relauncher/Side;)Z', stack:2, locals:3,
    code:[43,18,15,185,0,13,2,0,172], attributes:[cat(u2(6),u4(6),u2(1),u2(7),u2(0))]
  }]);
  const runtime = createRuntime();
  const jar = new JarModule({ runtime, files: new Map([[name+'.class',bytes]]) });
  runtime.useJar(jar);
  runtime.registerMod('fixture','Fixture',jar.instanceOf(owner),'1');
  function exchange(mods) {
    const sent = [], rejected = [];
    const remote = createRemoteClient({ mods: new Map(), channels: [], send: packet => sent.push(packet),
      reject: reason => rejected.push(reason), checkMods: runtime.checkRemoteMods });
    remote.receive({ channel:'FML|HS', bytes:encode({ kind:'serverHello', protocol:2, dimension:0 }) });
    remote.receive({ channel:'FML|HS', bytes:encode({ kind:'modList', mods }) });
    return { remote, rejected, sent: sent.filter(p => p.channel === 'FML|HS').map(p => decode(p.bytes)) };
  }
  const bad = exchange(new Map());
  assert.match(bad.rejected[0],/Fixture: Failed mod's custom NetworkCheckHandler/);
  assert.equal(bad.remote.canJoin(),false); assert.equal(bad.sent.some(message => message.kind === 'ack'),false);
  const good = exchange(new Map([['required','2']]));
  assert.deepEqual(good.rejected,[]); assert.equal(good.sent.at(-1).phase,2);
});

test('network checker failures cannot mutate another mod’s advertised versions or leak active mod context', () => {
  const { NetworkCheckRegistry } = hostedServices.networkCheckHandler;
  const { SIDE } = require('../tools/forgejs/forge/runtime');
  const context = require('../tools/forgejs/loader-context');
  const warning = [], registry = new NetworkCheckRegistry(SIDE, { warn: message => warning.push(message) });
  const descriptor = '(Ljava/util/Map;Lnet/minecraftforge/fml/relauncher/Side;)Z';
  const klass = { name:'fixture.Mod', annotations:[], methods:new Map([['check'+descriptor,{ name:'check', desc:descriptor, access:9,
    annotations:[{ type:'net.minecraftforge.fml.common.network.NetworkCheckHandler' }] }]]) };
  for (const [id, handler] of [['a', (map) => { map.clear(); throw Error('broken'); }], ['b', map => map.containsKey('actual')]]) {
    const container = { getModId:() => id, getName:() => id, getVersion:() => '1' };
    const jar = { classes:{ get:() => klass, chain:() => [klass] }, invokeJar: (_,name,desc,[map,side],receiver) => {
      assert.equal(context.active(),container); assert.equal(receiver,undefined); assert.equal(side,SIDE.SERVER);
      return handler(map);
    } };
    registry.register(jar,container,{ $jar:klass.name });
  }
  const advertised = new Map([['actual','1']]);
  assert.equal(registry.checkModList(advertised,'SERVER'),'Server Mod rejections:\na: Error occurred invoking NetworkCheckHandler at a');
  assert.deepEqual([...advertised],[['actual','1']]); assert.equal(context.active(),null); assert.equal(warning.length,1);
});

test('host-backed FML sided handler resolves runtime thread, connection and packet direction independently', () => {
  const { FMLProxyPacket, ClientCustomPacketEvent, ServerCustomPacketEvent, CustomPacketRegistrationEvent } = hostedServices.embeddedNetwork;
  const thread = {}, server = {}, manager = { getNetHandler: () => 'client-net' }, seen = [];
  const client = createRuntime({ sidedHost:{ clientThread:() => thread, clientConnection:() => manager, language:() => 'pt_br', reloadRenderers:() => seen.push('reload') } });
  const dedicated = createRuntime({ side:'SERVER', sidedHost:{ server:() => server, reloadRenderers:() => seen.push('unexpected') } });
  const ask = (runtime,name,desc,args = []) => runtime.invoke({ owner:'net.minecraftforge.fml.common.FMLCommonHandler', kind:'invokevirtual', name, desc, args });
  assert.equal(ask(client,'getWorldThread','(Lnet/minecraft/network/INetHandler;)Lnet/minecraft/util/IThreadListener;',[null]),thread);
  assert.equal(ask(dedicated,'getWorldThread','(Lnet/minecraft/network/INetHandler;)Lnet/minecraft/util/IThreadListener;',[null]),server);
  assert.equal(ask(client,'getCurrentLanguage','()Ljava/lang/String;'),'pt_br');
  assert.equal(ask(dedicated,'getClientPlayHandler','()Lnet/minecraft/network/INetHandler;'),null);
  assert.equal(ask(client,'getClientPlayHandler','()Lnet/minecraft/network/INetHandler;'),'client-net');
  ask(client,'reloadRenderers','()V'); ask(dedicated,'reloadRenderers','()V'); assert.deepEqual(seen,['reload']);
  const packet = new FMLProxyPacket(Uint8Array.of(1),'demo'), reply = packet.copy();
  const bus = { post(event) { seen.push(event); if (event instanceof ClientCustomPacketEvent) event.setReply(reply); } };
  assert.equal(client.sidedHandler.dispatchCustomPacket(bus,manager,packet),reply);
  assert.equal(dedicated.sidedHandler.dispatchCustomPacket(bus,manager,packet),null);
  assert.ok(seen.at(-1) instanceof ServerCustomPacketEvent);
  const event = dedicated.sidedHandler.fireNetRegistrationEvent(bus,manager,new Set(['demo']),'REGISTER','CLIENT');
  assert.ok(event instanceof CustomPacketRegistrationEvent); assert.equal(event.getSide(),'CLIENT');
  assert.match(event.getType(),/PlayServer$/);
});

test('FML common handler emits sided tick payloads and exposes hosted branding and container lookup', () => {
  const rt = createRuntime({ side:'SERVER' });
  const owner = 'net.minecraftforge.fml.common.FMLCommonHandler';
  const call = (name, desc, ...args) => rt.invoke({ owner, name, desc, args, kind: 'invokevirtual' });
  const mod = {}; rt.registerMod('fixture','Fixture',mod,'1');
  const container = call('findContainerFor','(Ljava/lang/Object;)Lnet/minecraftforge/fml/common/ModContainer;',mod);
  assert.equal(container.getModId(),'fixture');
  assert.equal(call('findContainerFor','(Ljava/lang/Object;)Lnet/minecraftforge/fml/common/ModContainer;','fixture'),container);
  assert.deepEqual([...rt.collectionItems(call('getBrandings','(Z)Ljava/util/List;',false))],['MCP 9.42','ForgeJS','1 mod loaded, 1 mod active']);
  const seen = [];
  class Listener { tick(event) { seen.push(event); } }
  SubscribeEvent(Listener.prototype,'tick',rt.eventType('net.minecraftforge.fml.common.gameevent.TickEvent'));
  rt.bus.register(new Listener());
  const world = {};
  call('onPreWorldTick','(Lnet/minecraft/world/World;)V',world);
  call('onRenderTickStart','(F)V',0.25);
  rt.nativeTick('END');
  assert.deepEqual(seen.map(e => [e.type.name,e.phase.name,e.side.name]),[['WORLD','START','SERVER'],['RENDER','START','CLIENT'],['SERVER','END','SERVER']]);
  assert.equal(seen[0].world,world); assert.equal(seen[1].renderTickTime,0.25); assert.equal(rt.getHostedRenderTickTime(),0.25);
});

test('FML client handler snapshots server status and distinguishes mismatches from the vanilla no-mods marker', () => {
  const { FMLClientHandler } = hostedServices.fmlClientHandler;
  const checks = [], handler = new FMLClientHandler({ checkMods: (mods, side) => { checks.push([mods,side]); return mods.has('needed') ? null : 'Needed mod'; },
    description: server => server.motd });
  const response = {}, modded = { motd:'test' }, vanilla = { motd:'Private:NOFML§r' };
  const status = { modinfo: { type:'FML', modList:[{ modid:'needed',version:'1' }], clientModsAllowed:false } };
  assert.equal(handler.captureAdditionalData(response,status),true);
  status.modinfo.modList.length = 0;
  const data = handler.bindServerListData(modded,response);
  assert.equal(data.blocked,true); assert.equal(data.compatible,true); assert.equal(data.rejection,null);
  assert.deepEqual([...checks[0][0]],[['needed','1']]); assert.equal(checks[0][1],'SERVER');
  data.mods.clear(); assert.equal(handler.getServerListData(modded).mods.size,1);
  assert.equal(handler.bindServerListData(vanilla,{}).type,'VANILLA'); assert.equal(handler.getServerListData(vanilla).blocked,true);
  assert.equal(handler.fixDescription(vanilla.motd),'Private§r');
  assert.equal(handler.captureAdditionalData(response,{ modinfo:{type:'FML',modList:[{modid:'same',version:'1'},{modid:'same',version:'2'}]} }),false);
  assert.equal(handler.bindServerListData(modded,response).type,'VANILLA');
  handler.captureAdditionalData(response,status); assert.equal(handler.bindServerListData(modded,response).rejection,'Needed mod');
  handler.setupServerList(); assert.equal(handler.getServerListData(modded),null);
});

test('FML client texture diagnostics deduplicate paths by resource domain and failure reason', () => {
  const { FMLClientHandler } = hostedServices.fmlClientHandler;
  const issues = [], handler = new FMLClientHandler({ textureError: issue => issues.push(issue) });
  handler.trackMissingTexture('demo:missing'); handler.trackMissingTexture('demo:missing');
  handler.trackBrokenTexture('demo:broken','bad format'); handler.trackBrokenTexture('minecraft:broken');
  handler.logMissingTextureErrors(); handler.logMissingTextureErrors();
  assert.deepEqual(issues,[{ domain:'demo',reason:null,paths:['demo:missing'] },{ domain:'demo',reason:'bad format',paths:['demo:broken'] },
    { domain:'minecraft',reason:'Unknown error',paths:['minecraft:broken'] }]);
});

test('hosted development login consumes the password and populates launch arguments only after success', async () => {
  const { Yggdrasil } = hostedServices.yggdrasil;
  const args = new Map([['--username', 'fixture'], ['--password', 'mock-secret'], ['--version', 'ForgeJS']]);
  await Yggdrasil.login(args, async request => {
    assert.deepEqual(request, { username: 'fixture', password: 'mock-secret' });
    assert.equal(args.has('--password'), false);
    return { profile: { name: 'FixtureProfile', id: '12345678-1234-1234-1234-123456789abc' },
      accessToken: 'mock-token', userProperties: '{}' };
  });
  assert.deepEqual(Object.fromEntries(args), { '--username': 'FixtureProfile', '--version': 'ForgeJS',
    '--uuid': '12345678123412341234123456789abc', '--accessToken': 'mock-token', '--userProperties': '{}' });
  await Yggdrasil.login(args, () => assert.fail('login without password must not authenticate'));
});

test('hosted development login leaves other arguments untouched on rejection or invalid results', async () => {
  const { Yggdrasil } = hostedServices.yggdrasil;
  for (const [adapter, error] of [[undefined, /host adapter/],
    [() => { throw new Error('mock-secret'); }, /^Error: Development authentication failed$/],
    [async () => ({ profile: { name: 'Wrong', id: 'invalid' } }), /Invalid development authentication result/]]) {
    const args = new Map([['--username', 'fixture'], ['--password', 'mock-secret'], ['--uuid', 'previous']]);
    await assert.rejects(Yggdrasil.login(args, adapter), error);
    assert.deepEqual([...args], [['--username', 'fixture'], ['--uuid', 'previous']]);
  }
});

test('subscriber transformer publishes only visible annotated methods and rejects private subscribers', () => {
  const { build, utf, u2, u4, cat } = require('./fixtures/coremod-block-state');
  const { layout, EventSubscriberTransformer } = hostedServices.classTransformers;
  const transformer = new EventSubscriberTransformer();
  const owner = 'fixture.Subscribers';
  const fixture = (access, attribute = 'RuntimeVisibleAnnotations') => build('fixture/Subscribers', [utf(attribute),
    utf('Lnet/minecraftforge/fml/common/eventhandler/SubscribeEvent;')], [
    { access, name: 'receive', desc: '()V', stack: 0, locals: 1, code: [177],
      attributes: [cat(u2(6), u4(6), u2(1), u2(7), u2(0))] },
    { access: 4, name: 'helper', desc: '()V', stack: 0, locals: 1, code: [177] },
  ]);
  const bytes = fixture(4);
  const original = layout(bytes);
  original.view.setUint16(original.access, 0x20);
  const output = layout(transformer.transform(owner, owner, bytes));
  assert.equal(output.view.getUint16(output.access), 0x21);
  assert.deepEqual(output.methods.members.map(method => method.flags), [1, 4]);
  assert.deepEqual(original.methods.members.map(method => method.flags), [4, 4]);
  const invisible = fixture(2, 'RuntimeInvisibleAnnotations');
  assert.equal(transformer.transform(owner, owner, invisible), invisible);
  assert.throws(() => transformer.transform(owner, owner, fixture(2)), /private method fixture\/Subscribers\/receive\(\)V/);
  assert.equal(transformer.transform(owner, owner, null), null);
});

test('hosted event subscription transformer generates boolean query methods without replacing overrides', () => {
  const { build, utf, u2, u4, cat } = require('./fixtures/coremod-block-state');
  const { parse } = require('../tools/mod2efi/lib/classfile');
  const { EventSubscriptionTransformer } = hostedServices.classTransformers;
  const prefix = 'Lnet/minecraftforge/fml/common/eventhandler/';
  const name = 'fixture.CustomEvent';
  const fixture = build('fixture/CustomEvent', [utf('RuntimeVisibleAnnotations'), utf(prefix + 'Cancelable;'),
    utf(prefix + 'Event$HasResult;')], [{ access: 1, name: 'hasResult', desc: '()Z', stack: 1, locals: 1,
    code: [3, 172] }], [cat(u2(6), u4(10), u2(2), u2(7), u2(0), u2(8), u2(0))]);
  const untouched = new EventSubscriptionTransformer(() => false);
  assert.equal(untouched.transform(name, name, fixture), fixture);
  const transformer = new EventSubscriptionTransformer(parent => parent === 'java.lang.Object');
  const output = transformer.transform(name, name, fixture);
  const methods = parse(Buffer.from(output)).methods;
  assert.deepEqual(methods.map(method => [method.name, method.desc, ...method.insns.map(insn => insn.op)]),
    [['hasResult', '()Z', 3, 172], ['isCancelable', '()Z', 4, 172]]);
  assert.equal(transformer.transform(name, name, output), output);
  assert.equal(transformer.transform('net.minecraft.Fixture', name, fixture), fixture);
});

test('browser JAR pipeline reroutes terminal calls and traps interpreted exit', () => {
  const { build, utf, tag } = require('./fixtures/coremod-block-state');
  const { JarModule } = require('../tools/forgejs/jvm/bind');
  const { prepareLaunch } = require('../tools/forgejs/forge/browser-launch');
  const owner = 'fixture.Terminal', warnings = [];
  const bytes = build('fixture/Terminal', [utf('java/lang/System'), tag(7,6), utf('exit'), utf('(I)V'),
    tag(12,8,9), tag(10,7,10)], [{ access:9, name:'stop', desc:'()V', stack:1, locals:0, code:[8,184,0,11,177] }]);
  const runtime = createRuntime(), files = new Map([['fixture/Terminal.class',bytes]]);
  const jar = new JarModule({ runtime, files });
  runtime.useJar(jar);
  prepareLaunch(jar, [{ name:'fixture.jar', files }], { side:'CLIENT', log:{ warn: line => warnings.push(line) } });
  const method = jar.classes.get(owner).methods.get('stop()V');
  assert.equal(method.insns[1].ref.name, 'systemExitCalled');
  assert.match(warnings.join('\n'), /Rerouting java\.lang\.System\.exit in fixture\/Terminal\.stop/);
  assert.throws(() => jar.invokeJar(owner,'stop','()V',[]), error =>
    error.$throwable === hostedServices.fmlSecurityManager.EXIT_TRAPPED);
});

test('hosted Forge container persists dimension data and fluid defaults separately from FML registries', () => {
  const { ForgeModContainer } = hostedServices.forgeModContainer;
  const calls = [], dimensions = { DimensionArray: [7] };
  const mod = new ForgeModContainer({ version: '14.23.5.2860', saveDimensionDataMap: () => dimensions,
    writeDefaultFluidList: tag => { tag.fixtureDefaults = ['mod:fluid']; },
    loadDimensionDataMap: tag => calls.push(tag), loadFluidDefaults: tag => calls.push(tag.fixtureDefaults) });
  assert.equal(mod.getModId(), 'forge');
  assert.equal(mod.getVersion(), '14.23.5.2860');
  const saved = mod.getDataForWriting();
  assert.deepEqual(saved, { DimensionData: dimensions, fixtureDefaults: ['mod:fluid'] });
  mod.readData(null, null, new Map(), saved);
  mod.readData(null, null, new Map(), {});
  assert.deepEqual(calls, [dimensions, ['mod:fluid'], null, undefined]);
});

test('hosted Forge container scopes config updates and refreshes remapped caches in order', () => {
  const calls = [], options = { disableStairSlabCulling: false };
  const host = { options, syncConfig(load) { calls.push(load); options.disableStairSlabCulling = true; } };
  for (const name of ['syncChunkConfigDefaults', 'loadChunkConfiguration', 'reloadRenderers', 'rebakeOreDictionary',
    'reinitializeStats', 'invalidateIngredients', 'resetClientRecipeBook', 'reloadSearchTrees', 'reloadCreativeSettings']) {
    host[name] = () => calls.push(name);
  }
  const mod = new hostedServices.forgeModContainer.ForgeModContainer(host);
  const event = (id, category, running = true) => ({ getModID: () => id, getConfigID: () => category, isWorldRunning: () => running });
  mod.onConfigChanged(event('other', null));
  mod.onConfigChanged(event('forge', 'chunkLoader'));
  mod.onConfigChanged(event('forge', null));
  mod.onConfigChanged(event('forge', null));
  options.disableStairSlabCulling = false;
  mod.onConfigChanged(event('forge', null, false));
  mod.mappingChanged();
  assert.deepEqual(calls, ['syncChunkConfigDefaults', 'loadChunkConfiguration', false, 'reloadRenderers', false, false,
    'rebakeOreDictionary', 'reinitializeStats', 'invalidateIngredients', 'resetClientRecipeBook', 'reloadSearchTrees', 'reloadCreativeSettings']);
});

test('interpreted IEventListener participates in listener-list ordering and unregisters by Java identity', () => {
  const { build, tag, utf } = require('./fixtures/coremod-block-state');
  const { JarModule } = require('../tools/forgejs/jvm/bind');
  const { Event, EventPriority, ListenerList } = require('../tools/forgejs/eventbus');
  const prefix = 'net.minecraftforge.fml.common.eventhandler.';
  const internal = prefix.replaceAll('.', '/');
  const invokeDesc = '(L' + internal + 'Event;)V';
  const bytes = build('fixture/RawListener', [utf(internal + 'IEventListener'), tag(7,6), utf(internal + 'Event'),
    tag(7,8), utf('setCanceled'), utf('(Z)V'), tag(12,10,11), tag(10,9,12)],
  [{ access:1, name:'invoke', desc:invokeDesc, stack:2, locals:2, code:[43,4,182,0,13,177] }], [], [7]);
  const rt = createRuntime(), jar = new JarModule({ runtime:rt, files:new Map([['fixture/RawListener.class',bytes]]) });
  rt.useJar(jar);
  const target = jar.instanceOf('fixture.RawListener'), list = new ListenerList();
  const call = (name, desc, ...args) => rt.invoke({ owner:prefix + 'ListenerList', kind:'invokevirtual', name, desc, receiver:list, args });
  class CancelableEvent extends Event { isCancelable() { return true; } }
  const event = new CancelableEvent();
  const ref = 'L' + internal + 'IEventListener;';
  call('register', '(IL' + internal + 'EventPriority;' + ref + ')V', 0, EventPriority.HIGH, target);
  const listeners = call('getListeners', '(I)[' + ref, 0);
  assert.deepEqual([...listeners], [EventPriority.HIGH, target]);
  assert.equal(listeners.$javaClass, '[L' + prefix + 'IEventListener;');
  for (const listener of list.getListeners(0)) listener.invoke(event);
  assert.equal(event.isCanceled(), true);
  assert.equal(event.getPhase(), EventPriority.HIGH);
  call('unregister', '(I' + ref + ')V', 0, target);
  assert.deepEqual(list.getListeners(0), []);
});

test('hosted IRecipeContainer exposes live crafting inventories through the Java interface', () => {
  const rt = createRuntime(), { RecipeContainer, OWNER } = hostedServices.recipeContainer;
  const matrix = { slots: [] }, result = { slots: [] }, receiver = new RecipeContainer(matrix, result);
  assert.equal(rt.isInstance(receiver, OWNER), true);
  const call = (name, type) => rt.invoke({ kind:'invokeinterface', owner:OWNER, receiver, name,
    desc:`()Lnet/minecraft/inventory/${type};` });
  call('getCraftMatrix', 'InventoryCrafting').slots.push('fixture:ingredient');
  assert.deepEqual(matrix.slots, ['fixture:ingredient']);
  assert.equal(call('getCraftResult', 'InventoryCraftResult'), result);
  assert.throws(() => new RecipeContainer(null, result), /craft matrix/);
});

test('hosted folder mod pack supplies dynamic resources, logo and fallback metadata', () => {
  const { FMLFolderResourcePack } = hostedServices.folderResourcePack;
  const { ClientResourcePacks } = require('../tools/forgejs/forge/packs');
  const source = {}, logo = Uint8Array.of(42), files = new Map([['logo.png', logo]]);
  const scoped = fn => (root, entry) => { assert.equal(root, source); return fn(entry); };
  const container = { getSource: () => source, getModId: () => 'fixture', getName: () => 'Fixture "Mod" ç',
    getMetadata: () => ({ logoFile:'logo.png' }) };
  const pack = new FMLFolderResourcePack(container, { has:scoped(entry => files.has(entry)), read:scoped(entry => files.get(entry)),
    list:scoped(() => files.keys()), decodeImage:bytes => ({ pixels:bytes }) });
  const packs = new ClientResourcePacks(); packs.add(pack);
  assert.equal(packs.getResourcePackFor('fixture').getFMLContainer(), container);
  assert.equal(pack.getPackName(), 'FMLFileResourcePack:Fixture "Mod" ç');
  assert.equal(pack.isListedInResourcePacks(), false);
  assert.deepEqual(pack.getPackImage(), { pixels:logo });
  assert.deepEqual(JSON.parse(new TextDecoder().decode(pack.getInputStream('pack.mcmeta'))),
    { pack:{ description:'dummy FML pack for Fixture "Mod" ç', pack_format:2 } });
  const explicit = Uint8Array.of(1);
  files.set('pack.mcmeta', explicit);
  assert.equal(pack.getInputStream('pack.mcmeta'), explicit);
  assert.equal(pack.getInputStream('../logo.png'), null);
  assert.equal(pack.getInputStream('assets\\fixture\\icon.png'), null);
  assert.equal(packs.getResource('fixture:icon.png'), null);
  files.set('assets/fixture/icon.png', explicit);
  assert.equal(packs.getResource('fixture:icon.png'), explicit);
  assert.deepEqual(packs.providersOf('fixture'), ['fixture']);
});

test('hosted file mod pack snapshots its archive index and supplies Forge fallback metadata', () => {
  const { FMLFileResourcePack } = hostedServices.fileResourcePack;
  const logo = Uint8Array.of(1), resource = Uint8Array.of(2);
  const source = new Map([['logo.png', logo], ['assets/demo/item.png', resource]]);
  const mod = { getSource: () => 'demo.jar', getModId: () => 'demo', getName: () => 'Demo',
    getMetadata: () => ({ logoFile:'logo.png' }) };
  const pack = new FMLFileResourcePack(mod, source, image => ({ image }));
  source.clear();
  source.set('assets/extra/new.png', resource);
  assert.deepEqual(pack.namespaces(), ['demo']);
  assert.equal(pack.getResource('demo:item.png'), resource);
  assert.equal(pack.getResource('extra:new.png'), null);
  assert.deepEqual(pack.getPackImage(), { image:logo });
  assert.equal(pack.getFMLContainer(), mod);
  assert.equal(JSON.parse(new TextDecoder().decode(pack.getInputStream('pack.mcmeta'))).pack.pack_format, 2);
});

test('MessageContext preserves receiving side and handler identity and rejects the wrong sided accessor', () => {
  const { MessageContext, OWNER } = hostedServices.messageContext;
  const rt = createRuntime(), side = rt.getStatic('net.minecraftforge.fml.relauncher.Side','CLIENT',
    'Lnet/minecraftforge/fml/relauncher/Side;');
  const connection = {}, client = new MessageContext(connection, side);
  assert.equal(rt.isInstance(client, OWNER), true);
  assert.equal(client.side, side);
  assert.equal(client.netHandler, connection);
  assert.equal(rt.invoke({ kind:'invokevirtual', owner:OWNER, receiver:client, name:'getClientHandler',
    desc:'()Lnet/minecraft/client/network/NetHandlerPlayClient;', args:[] }), connection);
  assert.throws(() => client.getServerHandler(), error => error.$throwable === 'java.lang.ClassCastException');
  assert.throws(() => { client.side = 'SERVER'; }, TypeError);
  assert.equal(new MessageContext(null, 'SERVER').getClientHandler(), null);
  assert.equal(new MessageContext(connection, 'SERVER').getServerHandler(), connection);
});

test('ITeleporter dispatches placement for hosted and interpreted implementations before any host spawn', () => {
  const { HostedTeleporter, OWNER, PLACE } = hostedServices.teleporter;
  const calls = [], world = {}, entity = {};
  const rt = createRuntime({ teleporterHost:{ placeEntity: (...args) => calls.push(args) } });
  const hosted = new HostedTeleporter((w, e, yaw) => calls.push([w, e, yaw]));
  assert.equal(hosted.isVanilla(), false);
  rt.placeEntityWithTeleporter(hosted, world, entity, 12.123456789);
  const vanilla = { $javaClass:'net.minecraft.world.Teleporter' };
  rt.placeEntityWithTeleporter(vanilla, world, entity, 90);
  assert.deepEqual(calls, [[world, entity, Math.fround(12.123456789)], [vanilla, world, entity, 90]]);
  const { build, utf, tag } = require('./fixtures/coremod-block-state');
  const { JarModule } = require('../tools/forgejs/jvm/bind');
  const bytes = build('fixture/Travel', [utf(OWNER.replaceAll('.', '/')),tag(7,6),utf('java/lang/System'),tag(7,8),
    utf('exit'),utf('(I)V'),tag(12,10,11),tag(10,9,12)], [{ access:1,name:'placeEntity',desc:PLACE,
    stack:1,locals:4,code:[3,184,0,13,177] }], [], [7]);
  const jar = new JarModule({ runtime:rt, files:new Map([['fixture/Travel.class',bytes]]) });
  rt.useJar(jar);
  assert.throws(() => rt.placeEntityWithTeleporter(jar.instanceOf('fixture.Travel'), world, entity, 180),
    error => error.$throwable === hostedServices.fmlSecurityManager.EXIT_TRAPPED);
  assert.equal(calls.length, 2);
});

test('default JAR launch generates event queries through raw inherited ancestry only', () => {
  const { build, utf, tag, u2, u4, cat } = require('./fixtures/coremod-block-state');
  const { JarModule } = require('../tools/forgejs/jvm/bind');
  const { prepareLaunch } = require('../tools/forgejs/forge/browser-launch');
  const { layout } = hostedServices.classTransformers;
  const forge = 'net/minecraftforge/fml/common/eventhandler/';
  function fixture(name, parent, marked) {
    const bytes = build(name, [utf(parent), tag(7,6), utf('RuntimeVisibleAnnotations'), utf('L' + forge + 'Cancelable;')], [],
      marked ? [cat(u2(8), u4(6), u2(1), u2(9), u2(0))] : []);
    const meta = layout(bytes);
    meta.view.setUint16(meta.access + 4, 7);
    return bytes;
  }
  const files = new Map([
    ['fixture/Child.class', fixture('fixture/Child', 'fixture/Parent', true)],
    ['fixture/NotEvent.class', fixture('fixture/NotEvent', 'java/lang/Object', true)],
    ['fixture/Parent.class', fixture('fixture/Parent', forge + 'Event', false)],
  ]);
  const runtime = createRuntime(), jar = new JarModule({ runtime, files });
  runtime.useJar(jar);
  prepareLaunch(jar, [{ name:'fixture.jar', files }], { side:'CLIENT', log:{} });
  const child = jar.classes.get('fixture.Child');
  assert.equal(child.methods.has('isCancelable()Z'), true);
  assert.ok(jar.invokeJar(child.name, 'isCancelable', '()Z', [], jar.instanceOf(child.name)));
  assert.equal(jar.classes.get('fixture.Parent').methods.has('isCancelable()Z'), false);
  assert.equal(jar.classes.get('fixture.NotEvent').methods.has('isCancelable()Z'), false);
});

test('FMLClientHandler resolves a registered mod archive as a Java resource pack', () => {
  const rt = createRuntime();
  const owner = 'net.minecraftforge.fml.client.FMLClientHandler', type = 'net.minecraft.client.resources.IResourcePack';
  const bytes = Uint8Array.of(137, 80, 78, 71);
  rt.registerModResourcePack({ id:'demo', name:'Demo', source:'demo.jar' }, new Map([['assets/demo/texture.png',bytes]]));
  const client = rt.invoke({ kind:'invokestatic', owner, name:'instance', desc:'()Lnet/minecraftforge/fml/client/FMLClientHandler;' });
  const lookup = id => rt.invoke({ kind:'invokevirtual', owner, receiver:client, name:'getResourcePackFor',
    desc:'(Ljava/lang/String;)Lnet/minecraft/client/resources/IResourcePack;', args:[id] });
  const pack = lookup('demo');
  assert.equal(lookup('missing'), null);
  assert.equal(rt.isInstance(pack, type), true);
  const call = (name, desc, ...args) => rt.invoke({ kind:'invokeinterface', owner:type, receiver:pack, name, desc, args });
  assert.equal(call('getPackName', '()Ljava/lang/String;'), 'FMLFileResourcePack:Demo');
  assert.equal(call('getResourceDomains', '()Ljava/util/Set;').contains('demo'), true);
  const location = value => {
    const o = rt.newObject('net.minecraft.util.ResourceLocation');
    rt.construct(o,'net.minecraft.util.ResourceLocation','(Ljava/lang/String;)V',[value]);
    return o.$instance;
  };
  const desc = '(Lnet/minecraft/util/ResourceLocation;)';
  const texture = location('demo:texture.png'), missing = location('demo:missing');
  assert.equal(call('resourceExists', desc + 'Z', texture), true);
  assert.equal(call('resourceExists', desc + 'Z', missing), false);
  const open = key => call('getInputStream', desc + 'Ljava/io/InputStream;', key);
  assert.equal(open(texture).read(), 137);
  assert.equal(open(texture).available(), 4);
  assert.throws(() => open(missing), error => error.$throwable === 'java.io.FileNotFoundException');
});

test('package-level nullability contracts match every inventoried Forge package-info file', () => {
  const { readFileSync } = require('node:fs');
  const { join } = require('node:path');
  const { packages, getPackageContract, checkHostedCall } = hostedServices.packageContracts;
  const listed = readFileSync(join(__dirname, '../tools/forgejs/milestones/100-percent-progress.txt'), 'utf8')
    .trim().split(/\r?\n/).filter(path => path.endsWith('/package-info.java'));
  assert.deepEqual(packages.map(pkg => pkg.slice('net.minecraftforge.'.length).replaceAll('.','/') + '/package-info.java').sort(), listed);
  for (const pkg of packages) {
    assert.deepEqual(getPackageContract(pkg), {
      parametersAreNonnullByDefault: true, methodsReturnNonnullByDefault: true,
    });
    const spec = { owner: pkg + '.Fixture$Nested', name: 'call', desc: '(I[Ljava/lang/String;Ljava/lang/Object;)Ljava/lang/String;' };
    assert.throws(() => checkHostedCall(spec, [1, [], null], () => assert.fail('attachment must reject before dispatch')), /Null argument 2/);
    assert.throws(() => checkHostedCall(spec, [1, [], {}], () => null), /Null result/);
    assert.equal(checkHostedCall({ ...spec, nullableParameters:[1,2], nullableReturn:true }, [1, null, null], () => null), null);
    assert.equal(checkHostedCall({ ...spec, desc:'(I)V' }, [1], () => undefined), undefined);
    assert.equal(checkHostedCall({ ...spec, desc:'()[I' }, [], () => new Int32Array(0)).length, 0);
  }
  assert.equal(getPackageContract('net.minecraftforge.client.model.unlisted'), null);
  assert.equal(checkHostedCall({ owner:'net.minecraftforge.client.model.unlisted.Fixture', name:'read', desc:'()Ljava/lang/String;' }, [], () => null), null);
});

test('coverage audit refuses to equate a full aggregate with a complete per-file inventory', () => {
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
  const { auditCoverage } = require('../tools/forgejs/tools/audit-coverage');
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'forge-audit-'));
  try {
    const java = path.join(fixture, 'src/main/java/net/minecraftforge');
    const inventory = path.join(fixture, 'inventory');
    fs.mkdirSync(java, { recursive: true });
    fs.mkdirSync(inventory);
    for (const file of ['A.java','B.java']) fs.writeFileSync(path.join(java,file), '');
    fs.writeFileSync(path.join(inventory,'100-percent-progress.txt'), 'B.java\n');
    const options = { inventory, historicalTotal:1 };
    const partial = auditCoverage(fixture, options);
    assert.equal(partial.estimate, partial.upstreamFiles);
    assert.equal(partial.complete, false);
    assert.deepEqual(partial.unmapped, ['A.java']);
    assert.equal(partial.unnamed, 1);
    fs.writeFileSync(path.join(inventory,'historical-baseline.txt'), 'A.java\n');
    assert.equal(auditCoverage(fixture, options).complete, true);
    const evidence = path.join(inventory, 'historical-baseline-evidence.tsv');
    fs.writeFileSync(evidence, 'upstreamPath\treference\nA.java\tc250617:tools/forgejs/README.md\n');
    assert.equal(auditCoverage(fixture, options).complete, true);
    fs.writeFileSync(evidence, 'upstreamPath\treference\n');
    assert.throws(() => auditCoverage(fixture, options), /missing historical references/);
    fs.unlinkSync(evidence);
    fs.writeFileSync(path.join(inventory,'historical-baseline.txt'), 'B.java\n');
    assert.throws(() => auditCoverage(fixture, options), /duplicate milestone entry B\.java/);
    fs.writeFileSync(path.join(inventory,'historical-baseline.txt'), 'A.java\n');
    const packageFile = 'client/model/package-info.java';
    fs.mkdirSync(path.dirname(path.join(java, packageFile)), { recursive:true });
    fs.writeFileSync(path.join(inventory,'100-percent-progress.txt'), `B.java\n${packageFile}\n`);
    fs.writeFileSync(path.join(java,packageFile), '@ParametersAreNonnullByDefault\npackage net.minecraftforge.client.model;\n');
    assert.throws(() => auditCoverage(fixture, options), /upstream package contract mismatch/);
    fs.writeFileSync(path.join(java,packageFile), '@ParametersAreNonnullByDefault\n@MethodsReturnNonnullByDefault\npackage net.minecraftforge.client.model;\n');
    assert.equal(auditCoverage(fixture, options).complete, true);
  } finally { fs.rmSync(fixture, { recursive:true, force:true }); }
});

test('IContextSetter dispatch uses the registering mod for scoped lookup, even when a handler throws', () => {
  const scope = require('../tools/forgejs/loader-context');
  const runtime = createRuntime(), loading = { getModId: () => 'dispatching' }, first = { getModId: () => 'first' }, second = { getModId: () => 'second' };
  const type = 'net.minecraftforge.client.event.ModelRegistryEvent', calls = [], error = new Error('listener failure');
  const event = runtime.makeEvent(type, {});
  const Ctor = runtime.eventType(type);
  function activeMod() {
    const owner = 'net.minecraftforge.fml.common.Loader';
    const loader = runtime.invoke({ kind:'invokestatic', owner, name:'instance', desc:'()Lnet/minecraftforge/fml/common/Loader;' });
    return runtime.invoke({ kind:'invokevirtual', owner, receiver:loader, name:'activeModContainer',
      desc:'()Lnet/minecraftforge/fml/common/ModContainer;' });
  }
  event.setModContainer = owner => calls.push(['setter', owner]);
  const bus = new EventBus({ handleException: () => calls.push(['error',activeMod()]) });
  class First { run() { calls.push(['first',activeMod()]); } }
  class Second { run() { calls.push(['second',activeMod()]); throw error; } }
  SubscribeEvent(First.prototype, 'run', Ctor); SubscribeEvent(Second.prototype, 'run', Ctor);
  const previous = scope.set(first);
  try {
    bus.register(new First());
    scope.set(second); bus.register(new Second());
    scope.set(loading);
    assert.throws(() => bus.post(event), thrown => thrown === error);
    assert.deepEqual(calls, [['setter',first], ['first',first], ['setter',second], ['second',second], ['error',loading]]);
    assert.equal(scope.active(), loading);
  } finally { scope.set(previous); }
});

test('IGenericEvent exposes its type and filters both instance and static subscribers the same way', () => {
  const { JarModule } = require('../tools/forgejs/jvm/bind');
  const runtime = createRuntime(), type = 'net.minecraftforge.fml.common.eventhandler.GenericEvent';
  const generic = runtime.eventType(type), event = token => runtime.makeEvent(type, { genericType: token });
  const wanted = event({ getName: () => 'fixture.Target' });
  const rejected = [event({ $class: 'fixture.Other' }), event(null)];
  const getType = receiver => runtime.invoke({ kind:'invokeinterface', owner:hostedServices.eventContracts.GENERIC_EVENT,
    name:'getGenericType', desc:'()Ljava/lang/reflect/Type;', receiver });
  assert.equal(getType(wanted).getName(), 'fixture.Target');
  const name = 'fixture.Subscriber', desc = '(Lnet/minecraftforge/fml/common/eventhandler/GenericEvent;)V';
  const handlers = ['typed','raw'].map(method => ({ name:method, desc, eventType:type, priority:'NORMAL',
    genericEventType:method === 'typed' ? 'fixture.Target' : null }));
  const model = { name, handlers, methods:new Map(handlers.map(handler => [handler.name+desc,{ access:9 }])) };
  const jar = new JarModule({ runtime, files:new Map() }), calls = [];
  jar.classes = { chain:() => [model], get:() => model, entries:() => ['fixture/Subscriber.class'],
    inspectAnnotations:() => [{ type:'net.minecraftforge.fml.common.Mod$EventBusSubscriber', values:{ modid:'fixture' } }] };
  jar.invokeJar = (_, method, _desc, [value]) => { calls.push([method,value]); };
  const staticBus = new EventBus();
  hostedServices.automaticEventSubscriber.injectAutomaticSubscribers(jar, [{ id:'fixture',source:'fixture.jar' }],
    { side:'CLIENT', ownerOf:() => 'fixture.jar', eventType:() => generic, bus:staticBus });
  for (const value of [...rejected,wanted]) staticBus.post(value);
  const instance = jar.handlersFor({ $jar:name }, () => generic);
  for (const value of [...rejected,wanted]) { instance.typed(value); instance.raw(value); }
  const expected = [['raw',rejected[0]],['raw',rejected[1]],['typed',wanted],['raw',wanted]];
  assert.deepEqual(calls, [...expected,...expected]);
});

test('fluid properties wrappers read live tanks, copy contents, and do not recurse through getTankProperties', () => {
  const rt = createRuntime(), prefix = 'net.minecraftforge.fluids.', cap = prefix + 'capability.';
  const build = (owner, desc, ...args) => { const o = rt.newObject(owner); rt.construct(o,owner,desc,args); return o.$instance; };
  const tank = build(prefix + 'FluidTank','(I)V',100), props = tank.getTankProperties()[0];
  const wrapper = build(cap + 'FluidTankPropertiesWrapper','(Lnet/minecraftforge/fluids/FluidTank;)V',tank);
  assert.equal(rt.isInstance(wrapper, cap + 'IFluidTankProperties'), true);
  assert.equal(wrapper.getContents(), null);
  const water = rt.getStatic(prefix+'FluidRegistry','WATER','Lnet/minecraftforge/fluids/Fluid;');
  const stack = build(prefix + 'FluidStack','(Lnet/minecraftforge/fluids/Fluid;I)V',water,25);
  tank.setFluid(stack); tank.setCapacity(60); tank.setCanDrain(false);
  tank.getTankProperties = () => assert.fail('property wrappers should read the tank directly');
  const copy = wrapper.getContents(); copy.amount = 12;
  assert.equal(stack.amount, 25);
  assert.equal(props.getContents().amount, 25);
  assert.equal(wrapper.getCapacity(), 60);
  assert.equal(props.canDrainFluidType(stack), false);
  assert.equal(wrapper.canFillFluidType(stack), true);
});

test('LoaderException implements all four Java constructors including a cause-derived message', () => {
  const rt = createRuntime(), type = 'net.minecraftforge.fml.common.LoaderException';
  const construct = (owner, desc, ...args) => { const o = rt.newObject(owner); rt.construct(o,owner,desc,args); return o.$instance; };
  const cause = construct('java.lang.IllegalStateException', '(Ljava/lang/String;)V', 'bad state');
  const invoke = (receiver, name, desc = '()Ljava/lang/String;') => rt.invoke({ owner:type, kind:'invokevirtual', name, desc, receiver });
  const empty = construct(type,'()V');
  assert.equal(invoke(empty,'getMessage'), null);
  assert.equal(invoke(construct(type,'(Ljava/lang/String;)V',''),'getMessage'), '');
  const wrapped = construct(type,'(Ljava/lang/Throwable;)V',cause);
  assert.equal(invoke(wrapped,'getMessage'), 'java.lang.IllegalStateException: bad state');
  assert.equal(invoke(wrapped,'getCause','()Ljava/lang/Throwable;'), cause);
  const both = construct(type,'(Ljava/lang/String;Ljava/lang/Throwable;)V','load failed',cause);
  assert.equal(invoke(both,'getMessage'), 'load failed');
  assert.equal(invoke(both,'getCause','()Ljava/lang/Throwable;'), cause);
  assert.equal(rt.isInstance(both,'net.minecraftforge.fml.common.EnhancedRuntimeException'), true);
});

test('simple channel runs actual IMessage bytecode and accepts an existing IMessageHandler instance', () => {
  const { build, utf, tag } = require('./fixtures/coremod-block-state');
  const { JarModule } = require('../tools/forgejs/jvm/bind');
  const { MESSAGE, HANDLER } = hostedServices.simpleMessage;
  const context = hostedServices.messageContext.OWNER;
  const ref = name => 'L' + name.replaceAll('.', '/') + ';';
  const buffer = ref('io.netty.buffer.ByteBuf');
  const message = build('fixture/Packet', [utf('<init>'),utf('()V'),tag(12,6,7),tag(10,4,8),
    utf(MESSAGE.replaceAll('.','/')),tag(7,10),utf('io/netty/buffer/ByteBuf'),tag(7,12),utf('readByte'),utf('()B'),
    tag(12,14,15),tag(10,13,16),utf('writeByte'),utf('(I)' + buffer),tag(12,18,19),tag(10,13,20)], [
    { access:1,name:'<init>',desc:'()V',stack:1,locals:1,code:[42,183,0,9,177] },
    { access:1,name:'fromBytes',desc:'('+buffer+')V',stack:1,locals:2,code:[43,182,0,17,87,177] },
    { access:1,name:'toBytes',desc:'('+buffer+')V',stack:2,locals:2,code:[43,16,42,182,0,21,87,177] },
  ], [], [11]);
  const desc = '(' + ref(MESSAGE) + ref(context) + ')' + ref(MESSAGE);
  const handler = build('fixture/Handler',[utf(HANDLER.replaceAll('.','/')),tag(7,6)], [
    { access:2,name:'<init>',desc:'()V',stack:1,locals:1,code:[1,191] },
    { access:1,name:'onMessage',desc,stack:1,locals:3,code:[43,176] },
  ], [], [7]);
  const output = [], player = {};
  const runtime = createRuntime({ sendToServer:(channel,data) => output.push([channel,[...data]]) });
  const jar = new JarModule({ runtime, files:new Map([['fixture/Packet.class', message], ['fixture/Handler.class', handler]]) });
  runtime.useJar(jar);
  const side = name => runtime.getStatic('net.minecraftforge.fml.relauncher.Side',name,'Lnet/minecraftforge/fml/relauncher/Side;');
  const instance = jar.instanceOf('fixture.Handler');
  assert.equal(runtime.isInstance(instance, HANDLER), true);
  const channel = runtime.registry.newSimpleChannel('fixture:message');
  channel.registerMessage(instance, runtime.classToken('fixture.Packet'), 3, side('CLIENT'));
  channel.registerMessage(instance, runtime.classToken('fixture.Packet'), 4, side('SERVER'));
  assert.equal(runtime.receiveClientPayload('fixture:message', Uint8Array.of(4,9), player), false);
  assert.equal(runtime.receiveClientPayload('fixture:message', Uint8Array.of(3,9), player), true);
  assert.deepEqual(output, [['fixture:message',[4,42]]]);
  assert.ok(jar.calls.includes('fixture.Handler.onMessage'+desc));
  assert.equal(jar.calls.includes('fixture.Handler.<init>()V'), false);
});

test('IFMLLoadingPlugin injects early data before IFMLCallHook, without leaking mutations between maps', () => {
  const { createCoremodPipeline } = require('../tools/forgejs/jvm/coremods');
  const owner = 'fixture.Plugin', hook = 'fixture.Setup', trace = [], loader = {};
  const type = path => 'net.minecraftforge.fml.relauncher.' + path;
  const classes = new Map([[owner,{interfaces:[type('IFMLLoadingPlugin')]}],[hook,{interfaces:[type('IFMLCallHook')]}]]);
  const fake = { classes, instanceOf:name => ({ name }), declaresMethod:(_owner, name) => ['getSetupClass','call'].includes(name),
    invokeJar(name, method, desc, args, receiver) {
      assert.equal(receiver.name,name);
      trace.push(name + '.' + method);
      if (method === 'getASMTransformerClass') return [];
      if (method === 'getSetupClass') return hook;
      if (name === owner && method === 'injectData') {
        assert.equal(args[0].get('mcLocation'), 'game');
        args[0].put('mcLocation','mutated');
      }
      if (name === hook && method === 'injectData') {
        assert.equal(args[0].get('mcLocation'), 'game');
        assert.equal(args[0].get('coremodLocation'), 'plugin.jar');
        assert.equal(args[0].get('runtimeDeobfuscationEnabled'), false);
        assert.equal(args[0].get('classLoader'), loader);
        assert.equal(args[0].get('deobfuscationFileName'), '/fixture.lzma');
      }
      if (name === hook && method === 'call') assert.equal(desc, '()Ljava/lang/Void;');
    } };
  const pipeline = createCoremodPipeline(fake, [{ plugin:owner, exclusions:[] }], {
    classLoader:loader, deobfuscationFileName:'/fixture.lzma', data:() => ({ mcLocation:'game',coremodLocation:'plugin.jar',runtimeDeobfuscationEnabled:false }),
  });
  assert.deepEqual(pipeline.initialize(), []);
  assert.deepEqual(trace, [owner+'.<init>',owner+'.getASMTransformerClass',owner+'.injectData',owner+'.getSetupClass',
    hook+'.<init>',hook+'.injectData',hook+'.call']);
  assert.throws(() => pipeline.initialize(), /already attempted/);
  classes.set(hook, { interfaces:[] });
  assert.throws(() => createCoremodPipeline(fake, [{plugin:owner,exclusions:[]}], {
    data:() => ({mcLocation:'game'}),
  }).initialize(), /does not implement .*IFMLCallHook/);
});

test('SideOnly uses the declared enum and excludes only annotated classfile members', () => {
  const { build, utf, u2, u4, cat } = require('./fixtures/coremod-block-state');
  const { SideTransformer, layout } = hostedServices.classTransformers;
  const annotation = cat(u2(6),u4(13),u2(1),u2(7),u2(1),u2(8),Buffer.from('e'),u2(9),u2(10));
  const fixture = enumName => build('fixture/Sided', [utf('RuntimeVisibleAnnotations'),utf('Lnet/minecraftforge/fml/relauncher/SideOnly;'),
    utf('value'),utf(enumName),utf('CLIENT')], [
    { access:1,name:'<init>',desc:'()V',stack:0,locals:1,code:[177],attributes:[annotation] },
    { access:9,name:'both',desc:'()V',stack:0,locals:0,code:[177] },
  ]);
  const owner = 'fixture.Sided', bytes = fixture('Lnet/minecraftforge/fml/relauncher/Side;');
  const client = new SideTransformer('CLIENT'), server = new SideTransformer('SERVER');
  assert.equal(client.transform(owner,owner,bytes), bytes);
  const methods = output => layout(output).methods.members.map(method => method.name);
  assert.deepEqual(methods(server.transform(owner,owner,bytes)), ['both']);
  assert.deepEqual(methods(client.transform(owner,owner,fixture('Lfixture/NotASide;'))), ['both']);
});

test('an interpreted ICapabilityProvider and INBTSerializable round-trip through CapabilityDispatcher', () => {
  const { build, utf, tag } = require('./fixtures/coremod-block-state');
  const { JarModule } = require('../tools/forgejs/jvm/bind');
  const { JavaMap } = require('../tools/forgejs/forge/jdk');
  const prefix = 'net.minecraftforge.common.capabilities.', provider = prefix + 'ICapabilityProvider';
  const serial = 'net.minecraftforge.common.util.INBTSerializable', dispatcher = prefix + 'CapabilityDispatcher';
  const ref = name => 'L' + name.replaceAll('.','/') + ';';
  const nbt = 'Lnet/minecraft/nbt/NBTBase;', facing = 'Lnet/minecraft/util/EnumFacing;';
  const query = '(' + ref(prefix + 'Capability') + facing + ')';
  const runtime = createRuntime(), accessed = [];
  class Tag {
    constructor() { this.tags = new Map(); }
    func_74782_a(key, value) { this.tags.set(key,value); }
    func_74764_b(key) { return this.tags.has(key); }
    func_74781_a(key) { return this.tags.get(key); }
    getId() { accessed.push(this); return 10; }
  }
  runtime.client.useConstructor(name => ({ ok:name === 'net.minecraft.nbt.NBTTagCompound', value:new Tag() }));
  const fixture = build('fixture/SerializableProvider', [utf(provider.replaceAll('.','/')),tag(7,6),utf(serial.replaceAll('.','/')),
    tag(7,8),utf('net/minecraft/nbt/NBTTagCompound'),tag(7,10),utf('<init>'),utf('()V'),tag(12,12,13),tag(10,11,14),
    utf('net/minecraft/nbt/NBTBase'),tag(7,16),utf('getId'),utf('()B'),tag(12,18,19),tag(10,17,20)], [
    { access:1,name:'hasCapability',desc:query+'Z',stack:1,locals:3,code:[44,198,0,5,4,172,3,172] },
    { access:1,name:'getCapability',desc:query+'Ljava/lang/Object;',stack:1,locals:3,code:[44,176] },
    { access:1,name:'serializeNBT',desc:'()'+nbt,stack:2,locals:1,code:[187,0,11,89,183,0,15,176] },
    { access:1,name:'deserializeNBT',desc:'('+nbt+')V',stack:1,locals:2,code:[43,182,0,21,87,177] },
  ], [], [7,9]);
  const jar = new JarModule({runtime,files:new Map([['fixture/SerializableProvider.class',fixture]])});
  runtime.useJar(jar);
  const child = jar.instanceOf('fixture.SerializableProvider');
  assert.equal(runtime.isInstance(child,provider),true);
  assert.equal(runtime.isInstance(child,serial),true);
  const holder = runtime.newObject(dispatcher);
  runtime.construct(holder,dispatcher,'(Ljava/util/Map;)V',[new JavaMap([['fixture:provider',child]])]);
  const instance = holder.$instance, side = {}, capability = {};
  assert.equal(instance.hasCapability(capability,null),false);
  assert.equal(instance.getCapability(capability,null),null);
  assert.equal(instance.hasCapability(capability,side),true);
  assert.equal(instance.getCapability(capability,side),side);
  const tagOut = instance.serializeNBT(), saved = tagOut.tags.get('fixture:provider');
  assert.ok(saved instanceof Tag);
  instance.deserializeNBT(new Tag());
  instance.deserializeNBT(tagOut);
  assert.deepEqual(accessed,[saved]);
});

test('IPlantable queries both a hosted adapter and interpreted Java implementations with world/position', () => {
  const { HostedPlantable, PLANTABLE } = hostedServices.plantContract;
  const { build, utf, tag } = require('./fixtures/coremod-block-state');
  const { JarModule } = require('../tools/forgejs/jvm/bind');
  const rt = createRuntime(), pos = {}, plantState = {};
  const world = { getBlockState(position) { assert.equal(position,pos); return plantState; } };
  const typeOwner = 'net.minecraftforge.common.EnumPlantType', typeRef = 'Lnet/minecraftforge/common/EnumPlantType;';
  const crop = rt.getStatic(typeOwner,'Crop',typeRef);
  const hosted = new HostedPlantable({ getPlantType(w,p) { assert.deepEqual([w,p],[world,pos]); return crop; },
    getPlant(w,p) { assert.deepEqual([w,p],[world,pos]); return plantState; } });
  assert.equal(rt.isInstance(hosted,PLANTABLE),true);
  assert.deepEqual(rt.queryPlant(hosted,world,pos),{type:crop,state:plantState});
  const args = '(Lnet/minecraft/world/IBlockAccess;Lnet/minecraft/util/math/BlockPos;)';
  const bytes = build('fixture/Crop',[utf(PLANTABLE.replaceAll('.','/')),tag(7,6),utf(typeOwner.replaceAll('.','/')),tag(7,8),
    utf('Crop'),utf(typeRef),tag(12,10,11),tag(9,9,12),utf('net/minecraft/world/IBlockAccess'),tag(7,14),
    utf('getBlockState'),utf('(Lnet/minecraft/util/math/BlockPos;)Lnet/minecraft/block/state/IBlockState;'),
    tag(12,16,17),tag(11,15,18)], [
    {access:1,name:'getPlantType',desc:args+typeRef,stack:1,locals:3,code:[178,0,13,176]},
    {access:1,name:'getPlant',desc:args+'Lnet/minecraft/block/state/IBlockState;',stack:2,locals:3,code:[43,44,185,0,19,2,0,176]},
  ], [], [7]);
  const jar = new JarModule({runtime:rt,files:new Map([['fixture/Crop.class',bytes]])});
  rt.useJar(jar);
  assert.deepEqual(rt.queryPlant(jar.instanceOf('fixture.Crop'),world,pos),{type:crop,state:plantState});
});

test('IResourceType accepts a mod-defined client marker by identity, not on the physical server', () => {
  const { build, utf, tag } = require('./fixtures/coremod-block-state');
  const { JarModule } = require('../tools/forgejs/jvm/bind');
  const prefix = 'net.minecraftforge.client.resource.', owner = prefix + 'IResourceType';
  const bytes = build('fixture/ResourceType',[utf(owner.replaceAll('.','/')),tag(7,6)],[],[],[7]);
  const clients = ['CLIENT','SERVER'].map(side => {
    const runtime = createRuntime({side,selectiveResourceReloadEnabled:true});
    const jar = new JarModule({runtime,files:new Map([['fixture/ResourceType.class',bytes]])});
    runtime.useJar(jar);
    return [runtime,jar];
  });
  const [[client,jar],[server,serverJar]] = clients;
  const custom = jar.instanceOf('fixture.ResourceType');
  assert.equal(client.isInstance(custom,owner),true);
  assert.equal(server.isInstance(serverJar.instanceOf('fixture.ResourceType'),owner),false);
  const filter = client.invoke({ kind:'invokestatic', owner:prefix+'ReloadRequirements', name:'include',
    desc:'([Lnet/minecraftforge/client/resource/IResourceType;)Ljava/util/function/Predicate;',args:[[custom]] });
  assert.equal(filter.test(custom),true);
  assert.equal(filter.test(jar.instanceOf('fixture.ResourceType')),false);
  const forName = runtime => runtime.invoke({kind:'invokestatic',owner:'java.lang.Class',name:'forName',desc:'(Ljava/lang/String;)Ljava/lang/Class;',args:[owner]});
  assert.equal(forName(client).$class,owner);
  assert.throws(() => forName(server), error => error.$throwable === 'java.lang.ClassNotFoundException');
});

test('@Cancelable propagates through real interpreted Event construction and hosted dispatch', () => {
  const { build, utf, tag, u2, u4, cat } = require('./fixtures/coremod-block-state');
  const { JarModule } = require('../tools/forgejs/jvm/bind');
  const { prepareLaunch } = require('../tools/forgejs/forge/browser-launch');
  const { layout } = hostedServices.classTransformers;
  const root = 'net/minecraftforge/fml/common/eventhandler/Event';
  function fixture(name, visible) {
    const bytes = build(name,[utf(root),tag(7,6),utf('<init>'),utf('()V'),tag(12,8,9),tag(10,7,10),
      utf(visible?'RuntimeVisibleAnnotations':'RuntimeInvisibleAnnotations'),utf('Lnet/minecraftforge/fml/common/eventhandler/Cancelable;')],
    [{access:1,name:'<init>',desc:'()V',stack:1,locals:1,code:[42,183,0,11,177]}],
    [cat(u2(12),u4(6),u2(1),u2(13),u2(0))]);
    const meta = layout(bytes); meta.view.setUint16(meta.access+4,7);
    return bytes;
  }
  const rt = createRuntime(), files = new Map([['fixture/Allowed.class',fixture('fixture/Allowed',true)],['fixture/Denied.class',fixture('fixture/Denied',false)]]);
  const jar = new JarModule({runtime:rt,files}); rt.useJar(jar);
  prepareLaunch(jar,[{name:'fixture.jar',files}],{side:'CLIENT',log:{}});
  function create(name) { const value=jar.instanceOf(name); jar.invokeJar(name,'<init>','()V',[],value); return value; }
  const allowed=create('fixture.Allowed'), denied=create('fixture.Denied');
  const cancel=receiver => jar.invokeFromHost({kind:'invokevirtual',owner:root.replaceAll('/','.'),receiver,name:'setCanceled',desc:'(Z)V',args:[true]});
  assert.equal(allowed.isCancelable(),true);
  cancel(allowed);
  assert.equal(new EventBus().post(allowed),true);
  assert.equal(denied.isCancelable(),false);
  assert.throws(() => cancel(denied), error => error.$throwable === 'java.lang.UnsupportedOperationException');
  assert.equal(denied.isCanceled(),false);
});

test('DummyModContainer supports Java constructors, metadata, and passive container behavior', () => {
  const rt = createRuntime(), owner = 'net.minecraftforge.fml.common.DummyModContainer';
  const container = 'net.minecraftforge.fml.common.ModContainer';
  const make = (desc,args=[]) => { const h=rt.newObject(owner); rt.construct(h,owner,desc,args); return h.$instance; };
  const metadata = { modId:'fixture', name:'Fixture', version:'1.0' };
  const dummy = make('(Lnet/minecraftforge/fml/common/ModMetadata;)V',[metadata]);
  assert.equal(rt.isInstance(dummy,container),true);
  assert.equal(dummy.getMetadata(),metadata);
  assert.equal(dummy.getName(),'Fixture');
  assert.equal(dummy.getDisplayVersion(),'1.0');
  assert.equal(dummy.getProcessedVersion(),dummy.getProcessedVersion());
  assert.equal(dummy.getProcessedVersion().getLabel(),'fixture');
  assert.equal(dummy.canBeDisabled().$enumName,'NEVER');
  assert.equal(dummy.registerBus({},{}),false);
  assert.equal(dummy.shouldLoadInEnvironment(),true);
  assert.equal(dummy.getRequirements().size(),0);
  assert.equal(dummy.acceptableMinecraftVersionRange().toString(),'[1.12.2,1.12.2]');
  assert.equal(dummy.getClassVersion(),0);
  dummy.setClassVersion(52);
  assert.equal(dummy.getClassVersion(),52);
  assert.match(make('(Ljava/lang/String;)V',['fixture label']).toString(), /^Dummy Container \(fixture label\) @\d+$/);
  assert.throws(() => make('()V').getModId(), error => error.$throwable === 'java.lang.NullPointerException');
});

test('ForgeHooks forwards living fall and jump events and honors listener changes', () => {
  const rt=createRuntime(), prefix='net.minecraftforge.event.entity.living.', entity={}, seen=[];
  let cancel=false;
  class Listener {
    fall(event) { assert.equal(event.getEntityLiving(),entity); event.setDistance(8); event.setDamageMultiplier(2); event.setCanceled(cancel); }
    jump(event) { seen.push(event.getEntityLiving()); }
  }
  SubscribeEvent(Listener.prototype,'fall',rt.eventType(prefix+'LivingFallEvent'));
  SubscribeEvent(Listener.prototype,'jump',rt.eventType(prefix+'LivingEvent$LivingJumpEvent'));
  rt.bus.register(new Listener());
  const call=(name,desc,...args)=>rt.invoke({kind:'invokestatic',owner:'net.minecraftforge.common.ForgeHooks',name,desc,args});
  const fall=()=>call('onLivingFall','(Lnet/minecraft/entity/EntityLivingBase;FF)[F',entity,6,1);
  assert.deepEqual(fall(),[8,2]);
  cancel=true;
  assert.equal(fall(),null);
  call('onLivingJump','(Lnet/minecraft/entity/EntityLivingBase;)V',entity);
  assert.deepEqual(seen,[entity]);
});

test('ForgeHooksClient exposes render-last and adjustable FOV through JVM bindings', () => {
  const rt=createRuntime(), prefix='net.minecraftforge.client.event.', player={}, context={}, seen=[];
  class Listener {
    fov(event) { assert.equal(event.getEntity(),player); event.setNewfov(event.getFov()+0.25); }
    last(event) { seen.push([event.getContext(),event.getPartialTicks()]); }
  }
  SubscribeEvent(Listener.prototype,'fov',rt.eventType(prefix+'FOVUpdateEvent'));
  SubscribeEvent(Listener.prototype,'last',rt.eventType(prefix+'RenderWorldLastEvent'));
  rt.bus.register(new Listener());
  const call=(name,desc,...args)=>rt.invoke({kind:'invokestatic',owner:'net.minecraftforge.client.ForgeHooksClient',name,desc,args});
  assert.equal(call('getOffsetFOV','(Lnet/minecraft/entity/player/EntityPlayer;F)F',player,1),1.25);
  call('dispatchRenderLast','(Lnet/minecraft/client/renderer/RenderGlobal;F)V',context,0.5);
  assert.deepEqual(seen,[[context,0.5]]);
});

test('IForgeRegistry default collection method calls interpreted getValues and respects overrides', () => {
  const { build,utf,tag }=require('./fixtures/coremod-block-state');
  const { JarModule }=require('../tools/forgejs/jvm/bind');
  const owner='net.minecraftforge.registries.IForgeRegistry', desc='()Ljava/util/Collection;';
  const fixture=(name, override)=>build(name,[utf(owner.replaceAll('.','/')),tag(7,6),utf('java/util/Collections'),tag(7,8),
    utf('emptyList'),utf('()Ljava/util/List;'),tag(12,10,11),tag(10,9,12)], [
    {access:1,name:'getValues',desc:'()Ljava/util/List;',stack:1,locals:1,code:[184,0,13,176]},
    ...(override?[{access:1,name:'getValuesCollection',desc,stack:1,locals:1,code:[1,176]}]:[]),
  ],[],[7]);
  const runtime=createRuntime(), jar=new JarModule({runtime,files:new Map([
    ['fixture/Registry.class',fixture('fixture/Registry',false)],['fixture/Override.class',fixture('fixture/Override',true)]])});
  runtime.useJar(jar);
  const invoke=type=>jar.invokeFromHost({kind:'invokeinterface',owner,name:'getValuesCollection',desc,receiver:jar.instanceOf(type),args:[]});
  assert.equal(invoke('fixture.Registry').size(),0);
  assert.ok(jar.calls.includes('fixture.Registry.getValues()Ljava/util/List;'));
  assert.equal(invoke('fixture.Override'),null);
});

test('@Config classfile discovery preserves an empty category and resolves a default file name', () => {
  const { build,utf,u2,u4,cat } = require('./fixtures/coremod-block-state');
  const { ASMModParser, DiscoveryIndex, ModCandidate } = require('../tools/forgejs/forge/mod-discovery');
  const { ConfigManager } = require('../tools/forgejs/forge/game-host-extras');
  const body=cat(u2(1),u2(7),u2(4),u2(8),Buffer.from('s'),u2(9),u2(10),Buffer.from('s'),u2(11),
    u2(12),Buffer.from('s'),u2(11),u2(13),Buffer.from('e'),u2(14),u2(15));
  const bytes=build('fixture/Settings',[utf('RuntimeVisibleAnnotations'),utf('Lnet/minecraftforge/common/config/Config;'),
    utf('modid'),utf('fixture'),utf('name'),utf(''),utf('category'),utf('type'),utf('Lnet/minecraftforge/common/config/Config$Type;'),utf('INSTANCE')],
    [],[cat(u2(6),u4(body.length),body)]);
  const table=new DiscoveryIndex();
  new ASMModParser(bytes).sendToTable(table,new ModCandidate('fixture.jar',new Map()));
  const calls=[], config={ load(){ calls.push('load'); },save(){ calls.push('save'); } };
  const mgr=new ConfigManager({config:file=>(calls.push(file),config),resolveClass:name=>name,
    sync:(cls,cfg,category)=>calls.push([cls,category])});
  mgr.loadData(table);
  mgr.sync('fixture','INSTANCE');
  assert.deepEqual(calls,['fixture.cfg','load',['fixture.Settings',''],'save']);
});

test('LoadController exposes the active startup phase and immutable mod list through JVM calls', () => {
  const rt=createRuntime(), type='net.minecraftforge.fml.common.LoaderState', owner='net.minecraftforge.fml.common.LoadController';
  const state=name=>rt.getStatic(type,name,'Lnet/minecraftforge/fml/common/LoaderState;');
  const call=(name,desc,...args)=>rt.invoke({kind:'invokevirtual',owner,receiver:rt.modLifecycleController,name,desc,args});
  const inState=name=>call('isInState','(Lnet/minecraftforge/fml/common/LoaderState;)Z',state(name));
  assert.equal(inState('NOINIT'),true);
  rt.registerMod('fixture','Fixture',{});
  rt.postInjectedLifecycle('FMLConstructionEvent');
  assert.equal(inState('CONSTRUCTING'),true);
  rt.postInjectedLifecycle('FMLLoadCompleteEvent');
  assert.equal(inState('AVAILABLE'),true);
  assert.equal(call('hasReachedState','(Lnet/minecraftforge/fml/common/LoaderState;)Z',state('PREINITIALIZATION')),true);
  const mods = call('getActiveModList','()Ljava/util/List;');
  assert.equal(mods.get(0).getModId(),'fixture');
  assert.throws(()=>mods.clear(),/UnsupportedOperationException/);
});

test('Item creator IDs follow registry namespaces and vanilla spawn egg entity IDs', () => {
  const rt=createRuntime(), owner='net.minecraft.item.Item';
  const get=(key,type=owner,entityId)=> {
    const item={$javaClass:type,getRegistryName:()=>key==null?null:{getNamespace:()=>key}};
    const stack={func_77973_b:()=>item,getTagCompound:()=>({getCompoundTag:()=>({getString:()=>entityId})})};
    return rt.invoke({owner,name:'getCreatorModId',desc:'(Lnet/minecraft/item/ItemStack;)Ljava/lang/String;',kind:'invokevirtual',receiver:item,args:[stack]});
  };
  assert.equal(get('minecraft'),'minecraft');
  assert.equal(get('fixture'),'fixture');
  assert.equal(get(null),null);
  assert.equal(get('minecraft','net.minecraft.item.ItemMonsterPlacer','fixture:mob'),'fixture');
});

test('Locale.getDefault supplies a stable JVM locale and Java casing honors explicit and default locales', () => {
  const rt=createRuntime({defaultLocale:'tr_TR'}), owner='java.util.Locale';
  const invoke=(owner,name,desc,receiver,args=[])=>rt.invoke({owner,name,desc,receiver,args,kind:receiver===undefined?'invokestatic':'invokevirtual'});
  const get=()=>invoke(owner,'getDefault','()Ljava/util/Locale;');
  const locale=get();
  assert.equal(get(),locale);
  assert.equal(rt.isInstance(locale,owner),true);
  assert.equal(invoke(owner,'getLanguage','()Ljava/lang/String;',locale),'tr');
  assert.equal(invoke('java.lang.String','toLowerCase','()Ljava/lang/String;','I'),'ı');
  const explicit=(value)=>invoke('java.lang.String','toLowerCase','(Ljava/util/Locale;)Ljava/lang/String;','I',[value]);
  assert.equal(explicit(locale),'ı');
  assert.equal(explicit(rt.getStatic(owner,'ROOT','Ljava/util/Locale;')),'i');
  assert.throws(()=>explicit(null),error=>error.$throwable==='java.lang.NullPointerException');
});

test('FluidRegistry keeps qualified owners for both default and alternative fluids', () => {
  let owner='first';
  const { createFluids }=require('../tools/forgejs/forge/fluids');
  const fluids=createFluids({activeModId:()=>owner});
  const prefix='net.minecraftforge.fluids.', registry=fluids.methods[prefix+'FluidRegistry'];
  const rt=createRuntime(), type='Lnet/minecraftforge/fluids/Fluid;';
  const water=rt.getStatic(prefix+'FluidRegistry','WATER',type);
  assert.equal(rt.invoke({kind:'invokestatic',owner:prefix+'FluidRegistry',name:'getDefaultFluidName',desc:'('+type+')Ljava/lang/String;',args:[water]}),'minecraft:water');
  const Fluid=fluids.classes[prefix+'Fluid'];
  const original=new Fluid('oil'), alternative=new Fluid('oil');
  assert.equal(registry.registerFluid(original),true);
  owner='second';
  assert.equal(registry.registerFluid(alternative),false);
  assert.equal(registry.getFluid('oil'),original);
  assert.equal(registry.getDefaultFluidName(original),'first:oil');
  assert.equal(registry.getDefaultFluidName(alternative),'second:oil');
  assert.equal(registry.getModId({getFluid:()=>alternative}),'second');
  assert.equal(registry.getModId(null),null);
  assert.throws(()=>registry.getDefaultFluidName(new Fluid('oil')),error=>error.$throwable==='java.lang.IllegalStateException');
});

test('fastutil character maps and primitive collections support JEI search-index operations', () => {
  const rt=createRuntime(), p='it.unimi.dsi.fastutil.', c=p+'chars.Char2Object', i=p+'ints.Int';
  const obj='Ljava/lang/Object;', make=(owner,desc='()V',args=[])=>{const h=rt.newObject(owner);rt.construct(h,owner,desc,args);return h.$instance;};
  const run=(owner,receiver,name,desc,...args)=>rt.invoke({kind:receiver===undefined?'invokestatic':'invokeinterface',owner,receiver,name,desc,args});
  const map=make(c+'OpenHashMap'), mapDesc='Lit/unimi/dsi/fastutil/chars/Char2ObjectMap;';
  assert.equal(run(c+'Map',map,'put','(C'+obj+')'+obj,0,'zero'),null);
  assert.equal(run(c+'Map',map,'put','(C'+obj+')'+obj,65535,'max'),null);
  assert.equal(rt.isInstance(map,c+'Map'),true);
  const clone=make(c+'ArrayMap','('+mapDesc+')V',[map]);
  map.clear();
  assert.equal(run(c+'Map',clone,'get','(C)'+obj,65535),'max');
  assert.equal(clone.get(0),'zero');
  const singleton=run(c+'Maps',undefined,'singleton','(Ljava/lang/Character;'+obj+')'+mapDesc,65,'a');
  assert.equal(singleton.get(65),'a');
  assert.throws(()=>singleton.put(65,'b'),error=>error.$throwable==='java.lang.UnsupportedOperationException');
  const set=make(i+'OpenHashSet','(I)V',[10]), list=make(i+'ArrayList','(I)V',[2]);
  list.add(3);list.add(3);list.add(-1);
  assert.equal(run(i+'Set',set,'addAll','(Lit/unimi/dsi/fastutil/ints/IntCollection;)Z',list),true);
  assert.equal(run(i+'Set',set,'addAll','(Lit/unimi/dsi/fastutil/ints/IntCollection;)Z',list),false);
  const it=run(i+'Set',set,'iterator','()Lit/unimi/dsi/fastutil/ints/IntIterator;');
  assert.equal(run(i+'Iterator',it,'nextInt','()I'),3);
  const other=make(i+'ArraySet');other.add(-1);
  assert.equal(run(i+'Set',set,'retainAll','(Lit/unimi/dsi/fastutil/ints/IntCollection;)Z',other),true);
  assert.deepEqual(run(i+'Set',set,'toIntArray','()[I'),[-1]);
});

test('jar classes inherit concrete interface defaults referenced through the implementing class', () => {
  const { JarModule } = require('../tools/forgejs/jvm/bind');
  const { readAll } = require('../tools/mod2efi/lib/zip');
  const fs = require('node:fs');
  const path = require('node:path');
  const files = readAll(fs.readFileSync(path.join(__dirname, '../jei_1.12.2-4.24.0.1043.jar')));
  const jar = new JarModule({ files, runtime: createRuntime() });
  const type = 'mezz.jei.gui.CraftingGridHelper';
  const name = 'getCraftingIndex', desc = '(III)I';
  assert.equal(jar.findMethod(type, name, desc)?.cls.name, 'mezz.jei.api.gui.ICraftingGridHelper');
  assert.equal(jar.invokeFromHost({ kind: 'invokevirtual', owner: type, name, desc,
    args: [0, 3, 3], receiver: jar.instanceOf(type) }), 0);
});

test('JEI keyboard Pre and Post overloads both survive event bus registration', () => {
  const { JarModule } = require('../tools/forgejs/jvm/bind');
  const { readAll } = require('../tools/mod2efi/lib/zip');
  const files = readAll(require('node:fs').readFileSync(require('node:path').join(__dirname, '../jei_1.12.2-4.24.0.1043.jar')));
  const rt = createRuntime(), jar = new JarModule({ files, runtime: rt });
  const calls = [], bus = new EventBus();
  jar.invokeJar = (_, method, desc) => calls.push([method, desc]);
  rt.useJar(jar);
  rt.invoke({ kind: 'invokevirtual', owner: 'net.minecraftforge.fml.common.eventhandler.EventBus', name: 'register', desc: '(Ljava/lang/Object;)V', receiver: bus, args: [jar.instanceOf('mezz.jei.input.InputHandler')] });
  const prefix = 'net.minecraftforge.client.event.GuiScreenEvent$KeyboardInputEvent$';
  for (const phase of ['Pre', 'Post']) bus.post(rt.makeEvent(prefix + phase));
  assert.deepEqual(calls.map(([method, desc]) => [method, desc.match(/\$(Pre|Post);/)[1]]),
    [['onGuiKeyboardEvent', 'Pre'], ['onGuiKeyboardEvent', 'Post']]);
});

test('Arrays.sort(int[]) sorts numerically in place across JVM array representations', () => {
  const rt = createRuntime();
  for (const data of [[10, -1, 2], new Int32Array([10, -1, 2])]) {
    rt.invoke({ kind: 'invokestatic', owner: 'java.util.Arrays', name: 'sort', desc: '([I)V', args: [{ data }] });
    assert.deepEqual([...data], [-1, 2, 10]);
  }
});
