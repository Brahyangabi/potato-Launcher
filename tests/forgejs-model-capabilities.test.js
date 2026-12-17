'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createRuntime } = require('../tools/forgejs/forge/runtime');
const { JavaMap, ImmutableListView, ImmutableJavaMap, JavaList } = require('../tools/forgejs/forge/jdk');
const M = 'net.minecraftforge.common.model.', P = 'net.minecraftforge.client.model.', A = M + 'animation.';
const C = 'net.minecraftforge.common.capabilities.', PROP = 'net.minecraftforge.common.property.';
const R = 'net.minecraftforge.registries.';
const TR = M + 'TRSRTransformation', PART = M + 'IModelPart', STATE = M + 'IModelState';
const CAP = C + 'Capability', CM = C + 'CapabilityManager', D = C + 'CapabilityDispatcher';
const CLASS = 'Ljava/lang/Class;', STR = 'Ljava/lang/String;', OBJ = 'Ljava/lang/Object;';
const OPT = 'Ljava/util/Optional;', MAP = 'Ljava/util/Map;', IMAP = 'Lcom/google/common/collect/ImmutableMap;', LIST = 'Lcom/google/common/collect/ImmutableList;';
const ref = name => 'L' + name.replace(/\./g, '/') + ';';
const make = (rt, owner, desc, ...args) => { const h = rt.newObject(owner); rt.construct(h, owner, desc, args); return h.$instance; };
const invoke = (rt, receiver, owner, name, desc, ...args) => rt.invoke({ receiver, owner, name, desc, args, kind: receiver === undefined ? 'invokestatic' : 'invokeinterface' });
const stat = (rt, ...args) => invoke(rt, undefined, ...args);
const optional = (rt, value) => stat(rt, 'java.util.Optional', 'ofNullable', '(' + OBJ + ')' + OPT, value);
const translation = (rt, x, y, z) => make(rt, TR, '(Ljavax/vecmath/Vector3f;Ljavax/vecmath/Quat4f;Ljavax/vecmath/Vector3f;Ljavax/vecmath/Quat4f;)V', { x, y, z }, null, null, null);

test('TRSR transformations compose in matrix order, invert, and return detached matrices', () => {
  const rt = createRuntime(), t = translation(rt, 3, -1, 4);
  assert.equal(rt.isInstance(t, M + 'ITransformation'), true);
  assert.equal(rt.isInstance(t, STATE), true);
  assert.equal(t.rotate({}, 3), 3);
  const matrix = t.getMatrix();
  matrix.setElement(0, 3, 99);
  assert.equal(t.getMatrix().getElement(0, 3), 3);
  const scale = make(rt, TR, '(Ljavax/vecmath/Vector3f;Ljavax/vecmath/Quat4f;Ljavax/vecmath/Vector3f;Ljavax/vecmath/Quat4f;)V', null, null, { x: 2, y: 3, z: 4 }, null);
  const point = { x: 2, y: 3, z: 4, w: 1 }, combined = t.compose(scale);
  combined.transformPosition(point);
  assert.deepEqual(point, { x: 7, y: 8, z: 20, w: 1 });
  combined.inverse().transformPosition(point);
  assert.deepEqual(point, { x: 2, y: 3, z: 4, w: 1 });
  const normal = { x: 1, y: 1, z: 0 };
  scale.transformNormal(normal);
  assert.ok(Math.abs(normal.x / normal.y - 1.5) < 1e-6);
  const singular = make(rt, 'javax.vecmath.Matrix4f', '()V');
  assert.throws(() => make(rt, TR, '(Ljavax/vecmath/Matrix4f;)V', singular).inverse(), { $throwable: 'javax.vecmath.SingularMatrixException' });
});

test('hidden paths, mapped and simple states, and composition use part-aware optional results', () => {
  const rt = createRuntime();
  const part = stat(rt, M + 'Models', 'getHiddenModelPart', '(' + LIST + ')' + ref(PART), new ImmutableListView(['body', 'arm']));
  assert.equal(rt.isInstance(part, PART), true);
  const iterator = stat(rt, M + 'Models', 'getParts', '(' + ref(PART) + ')Lcom/google/common/collect/UnmodifiableIterator;', part);
  assert.equal(iterator.next(), 'body');
  assert.throws(() => iterator.remove(), { $throwable: 'java.lang.UnsupportedOperationException' });
  assert.equal(iterator.next(), 'arm');
  const a = translation(rt, 5, 1, 0), b = translation(rt, -2, 1, 0);
  const sa = make(rt, P + 'SimpleModelState', '(' + IMAP + OPT + ')V', new ImmutableJavaMap([[part, a]]), optional(rt, b));
  assert.equal(sa.apply(optional(rt, part)).$optionalValue, a);
  assert.equal(sa.apply(optional(rt, null)).$optionalValue, b);
  assert.equal(sa.apply(optional(rt, {})).$optionalValue, null);
  const wrap = object => stat(rt, P + 'MapModelState', 'wrap', '(' + OBJ + ')' + ref(P + 'MapModelState$Wrapper'), object);
  const index = {}, source = new JavaMap([[wrap(index), a]]);
  const mapped = make(rt, P + 'MapModelState', '(' + MAP + ref(STATE) + ')V', source, b);
  source.clear();
  assert.equal(mapped.getState(index), a);
  assert.equal(mapped.apply(optional(rt, wrap(index))).$optionalValue, a);
  const composition = make(rt, P + 'ModelStateComposition', '(' + ref(STATE).repeat(2) + ')V', sa, mapped);
  const offset = composition.apply(optional(rt, null)).$optionalValue.getTranslation();
  assert.deepEqual([offset.x, offset.y, offset.z], [-4, 2, 0]);
  assert.equal(composition.apply(optional(rt, part)).$optionalValue, a);
});

test('multi-model state isolates indexed children and forwards scoped part lookups', () => {
  const rt = createRuntime(), model = {}, leaf = {}, value = translation(rt, 1, 2, 3);
  const scoped = make(rt, P + 'SimpleModelState', '(' + IMAP + ')V', new ImmutableJavaMap([[leaf, value]]));
  const pair = { getLeft: () => model, getRight: () => scoped };
  const multi = make(rt, P + 'MultiModelState', '(' + LIST + ')V', new ImmutableListView([pair]));
  const get = (m, i) => stat(rt, P + 'MultiModelState', 'getPartState', '(' + ref(STATE) + ref(P + 'IModel') + 'I)' + ref(STATE), multi, m, i);
  assert.equal(get(model, 0).apply(optional(rt, leaf)).$optionalValue, value);
  assert.equal(get(model, 1), multi);
  assert.equal(get({}, 0), multi);
});

test('baked wrapper forwards model calls and joint clips resolve local animation at the requested time', () => {
  const rt = createRuntime(), state = {}, side = {}, quads = new JavaList([{}]);
  const wrapped = { func_188616_a: (...args) => (assert.deepEqual(args, [state, side, 51n]), quads),
    func_177555_b: () => true, isAmbientOcclusion: value => value !== state };
  const baked = 'net.minecraft.client.renderer.block.model.IBakedModel';
  const model = make(rt, P + 'BakedModelWrapper', '(' + ref(baked) + ')V', wrapped);
  assert.equal(rt.isInstance(model, baked), true);
  assert.equal(model.getQuads(state, side, 51n), quads);
  assert.equal(model.isAmbientOcclusion(), true);
  assert.equal(model.isAmbientOcclusion(state), false);
  const joint = {}, clip = { apply: value => (assert.equal(value, joint), { apply: time => translation(rt, time, 0, 0) }) };
  const node = make(rt, A + 'JointClips$NodeJointClip', '(' + ref(A + 'IJoint') + ref(A + 'IClip') + ')V', joint, clip);
  assert.equal(rt.isInstance(node, A + 'IJointClip'), true);
  assert.equal(node.apply(0.25).getTranslation().x, 0.25);
  const identity = rt.getStatic(A + 'JointClips$IdentityJointClip', 'INSTANCE');
  assert.equal(identity.apply(Infinity).isIdentity(), true);
});

test('float properties and listed property adapters expose the expected validation and types', () => {
  const rt = createRuntime(), U = PROP + 'IUnlistedProperty';
  const range = make(rt, PROP + 'PropertyFloat', '(' + STR + 'FF)V', 'weight', -1, 1);
  assert.equal(rt.isInstance(range, U), true);
  assert.equal(range.isValid(-1), true);
  assert.equal(range.isValid(1), true);
  assert.equal(range.isValid(NaN), false);
  assert.equal(range.isValid(1.5), false);
  assert.equal(range.getType(), rt.classToken('java.lang.Float'));
  const bool = { func_177701_a: () => 'spark', func_177699_b: () => rt.classToken('java.lang.Boolean'),
    func_177700_c: () => new JavaList([true, false]), func_177702_a: v => String(v) };
  const adapter = stat(rt, PROP + 'Properties', 'toUnlisted', '(Lnet/minecraft/block/properties/IProperty;)' + ref(U), bool);
  assert.equal(adapter.getName(), 'spark');
  assert.equal(adapter.isValid(true), true);
  assert.equal(adapter.isValid('true'), false);
  assert.equal(adapter.valueToString(false), 'false');
  const property = rt.getStatic(PROP + 'Properties', 'AnimationProperty', ref(U));
  assert.equal(property.getType(), rt.classToken(STATE));
});

test('registry delegates remap referents while preserving names, declared type and equality', () => {
  const rt = createRuntime(), type = rt.classToken('fixture.Entry'), old = {}, replacement = {};
  const makeDelegate = value => make(rt, R + 'RegistryDelegate', '(' + OBJ + CLASS + ')V', value, type);
  const a = makeDelegate(old), b = makeDelegate(replacement);
  const key = make(rt, 'net.minecraft.util.ResourceLocation', '(' + STR + ')V', 'fixture:entry');
  assert.equal(rt.isInstance(a, R + 'IRegistryDelegate'), true);
  a.setName(key); b.setName(key);
  a.changeReference(replacement);
  assert.equal(a.get(), replacement);
  assert.equal(a.type(), type);
  assert.equal(a.name(), key);
  assert.equal(a.equals(b), true);
  assert.equal(a.hashCode(), b.hashCode());
});

test('capability registration injects annotated static JAR members and delegates to factories and storage', () => {
  const rt = createRuntime(), name = 'fixture.Provider', target = 'fixture.Consumer', fields = new Map(), calls = [];
  const capDesc = ref(CAP), method = 'accept(' + capDesc + ')V';
  const annotation = { type: C + 'CapabilityInject', values: { value: ref(name) } };
  const cls = { name: target, fields: [{ name: 'CAP', desc: capDesc, access: 8, annotations: [annotation] }],
    methods: new Map([[method, { name: 'accept', desc: '(' + capDesc + ')V', access: 8, annotations: [annotation] }]]), interfaces: [] };
  rt.useJar({ classes: { entries: () => ['fixture/Consumer.class'], get: owner => String(owner).replace(/\//g,'.') === target ? cls : null, has: () => false },
    invokeFromHost: spec => rt.invoke(spec), ensureInitialized() {}, staticsOf: () => fields,
    invokeJar: (...args) => calls.push(args) });
  const manager = rt.getStatic(CM, 'INSTANCE', ref(CM));
  const object = {}, token = rt.classToken(name), side = {}, nbt = {};
  const storage = { writeNBT: (...args) => (calls.push(args), nbt), readNBT: (...args) => calls.push(args) };
  manager.register(token, storage, { call: () => object });
  const capability = fields.get('CAP' + capDesc);
  assert.equal(capability.getName(), name);
  assert.equal(capability.getDefaultInstance(), object);
  assert.equal(capability.getStorage(), storage);
  assert.equal(calls[0][3][0], capability);
  assert.equal(capability.writeNBT(object, side), nbt);
  capability.readNBT(object, side, nbt);
  assert.deepEqual(calls[2], [capability, object, side, nbt]);
  assert.throws(() => manager.register(token, storage, { call: () => object }), { $throwable: 'java.lang.IllegalStateException' });
});

test('capability dispatcher queries parent first and serializes only serializable providers', () => {
  const rt = createRuntime();
  class Tag {
    constructor() { this.fields = new Map(); }
    func_74782_a(key, value) { this.fields.set(key, value); }
    func_74764_b(key) { return this.fields.has(key); }
    func_74781_a(key) { return this.fields.get(key); }
    equals(other) { return JSON.stringify([...this.fields]) === JSON.stringify([...other.fields]); }
  }
  rt.client.useConstructor(owner => ({ ok: owner === 'net.minecraft.nbt.NBTTagCompound', value: new Tag() }));
  const cap = {}, side = {}, seen = [], serial = C + 'ICapabilitySerializable';
  const value = {}, parent = { getCapability(c, s) { seen.push([c, s]); return value; }, hasCapability: c => c === cap };
  const child = { $javaClass: serial, getCapability: () => { throw Error('parent must win'); },
    serializeNBT: () => 'saved', deserializeNBT: v => seen.push(v) };
  const map = new JavaMap([['fixture:child', child]]);
  const dispatcher = make(rt, D, '(' + MAP + ref(C + 'ICapabilityProvider') + ')V', map, parent);
  assert.equal(dispatcher.getCapability(cap, side), value);
  assert.equal(dispatcher.hasCapability(cap, side), true);
  assert.equal(rt.isInstance(child, 'net.minecraftforge.common.util.INBTSerializable'), true);
  assert.equal(rt.isInstance(dispatcher, C + 'ICapabilityProvider'), true);
  const tag = dispatcher.serializeNBT();
  assert.deepEqual([...tag.fields], [['fixture:child', 'saved']]);
  dispatcher.deserializeNBT(tag);
  assert.deepEqual(seen, [[cap, side], 'saved']);
  assert.equal(dispatcher.areCompatible(make(rt, D, '(' + MAP + ')V', map)), true);
  assert.equal(dispatcher.areCompatible(null), false);
});

test('native lifecycle and first query gather capability providers once per target', () => {
  const rt = createRuntime(), providerType = C + 'ICapabilityProvider';
  const worldClass = 'net.minecraft.world.World', stackClass = 'net.minecraft.item.ItemStack';
  const world = { $javaClass: worldClass }, chunk = { $javaClass: 'net.minecraft.world.chunk.Chunk' };
  const entity = { $javaClass: 'net.minecraft.entity.Entity' }, stack = { $javaClass: stackClass };
  const seen = [], cap = {}, value = {}, side = {};
  const key = make(rt, 'net.minecraft.util.ResourceLocation', '(' + STR + ')V', 'fixture:attached');
  const query = '(' + ref(CAP) + ref('net.minecraft.util.EnumFacing') + ')';
  const get = (obj, type = providerType, facing = side) => invoke(rt, obj, type, 'getCapability', query + OBJ, cap, facing);
  const attach = rt.eventType('net.minecraftforge.event.AttachCapabilitiesEvent');
  function listener(event) {
    const target = event.getObject(), type = event.getGenericType().$class;
    seen.push([target, type]);
    assert.equal(get(target, type), null, 'a reentrant query must not redispatch');
    event.addCapability(key, {
      hasCapability: (token, face) => token === cap && face === side,
      getCapability: (token, face) => token === cap && face === side ? value : null
    });
  }
  listener.$subscribeEvent = { eventType: attach, priority: require("../tools/forgejs/eventbus").EventPriority.NORMAL };
  rt.bus.register({ listener });
  rt.nativeWorld('Load', world);
  rt.nativeChunk('Load', chunk, world, 0, 0);
  rt.nativeAttachEntity(entity);
  rt.nativeAttachEntity(entity);
  assert.equal(get(world), value);
  assert.equal(get(chunk), value);
  assert.equal(get(entity), value);
  assert.equal(get(stack, stackClass), value);
  assert.equal(get(stack), value);
  assert.equal(get(stack, providerType, null), null);
  assert.equal(invoke(rt, stack, stackClass, 'hasCapability', query + 'Z', cap, side), true);
  assert.deepEqual(seen, [world, chunk, entity, stack].map(obj => [obj, obj.$javaClass]));
});

test('overloaded JAR event subscribers register separately and preserve descriptor dispatch', () => {
  const { JarModule } = require('../tools/forgejs/jvm/bind');
  const { model, SUBSCRIBE } = require('../tools/forgejs/jvm/classes');
  const { EventBus } = require('../tools/forgejs/eventbus');
  const rt = createRuntime(), jar = new JarModule(), bus = new EventBus();
  const name = 'fixture.Input', prefix = 'net.minecraftforge.client.event.GuiScreenEvent$KeyboardInputEvent$';
  const pre = prefix + 'Pre', post = prefix + 'Post';
  const parsed = model({ name, methods: [pre, post].map(type => ({ name: 'onKeyboard', desc: '(' + ref(type) + ')V', annotations: [{ type: SUBSCRIBE }] })) });
  jar.classes.chain = () => [parsed];
  const calls = [];
  jar.invokeJar = (_, handler, desc) => calls.push([handler, desc]);
  const shim = jar.handlersFor({ $jar: name }, rt.eventType);
  bus.register(shim);
  bus.post(rt.makeEvent(pre)); bus.post(rt.makeEvent(post));
  assert.deepEqual(calls, [['onKeyboard', '(' + ref(pre) + ')V'], ['onKeyboard', '(' + ref(post) + ')V']]);
});

test('typed JAR capability subscribers receive only matching host types; raw listeners receive both', () => {
  const { JarModule } = require('../tools/forgejs/jvm/bind');
  const { model, SUBSCRIBE } = require('../tools/forgejs/jvm/classes');
  const rt = createRuntime(), jar = new JarModule();
  const type = 'net.minecraftforge.event.AttachCapabilitiesEvent';
  const entity = 'net.minecraft.entity.Entity', name = 'fixture.Listener';
  const desc = '(' + ref(type) + ')V';
  const parsed = model({ name, methods: [
    { name: 'typed', desc, signature: '(' + ref(type).slice(0, -1) + '<' + ref(entity) + '>;)V', annotations: [{ type: SUBSCRIBE }] },
    { name: 'raw', desc, annotations: [{ type: SUBSCRIBE }] }
  ] });
  jar.classes.chain = () => [parsed];
  const calls = [];
  jar.invokeJar = (_, handler, __, [e]) => calls.push([handler, e.getGenericType().$class]);
  const shim = jar.handlersFor({ $jar: name }, rt.eventType);
  const world = 'net.minecraft.world.World';
  for (const host of [world, entity]) {
    const event = make(rt, type, '(' + CLASS + OBJ + ')V', { $class: host }, {});
    shim.typed(event);
    shim.raw(event);
  }
  assert.deepEqual(calls, [['raw', world], ['typed', entity], ['raw', entity]]);
});
