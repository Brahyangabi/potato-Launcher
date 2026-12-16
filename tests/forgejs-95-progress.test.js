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
