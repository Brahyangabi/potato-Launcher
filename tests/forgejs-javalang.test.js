#!/usr/bin/env node
/**
 * `java.lang.Class`, `java.lang.invoke`, and the `catch` that makes them useful.
 *
 * A mod asks about its environment with `Class.forName` inside a `try`, and the
 * answer it acts on is the *exception*: `catch (ClassNotFoundException)` is how a
 * jar says "that integration is not here, carry on". So the two halves are tested
 * together — the lookup answering truly about what exists, and a jar's own
 * exception table catching the throw that says it does not.
 *
 * The `catch` half runs real bytecode: a class in the zume jar has exactly this
 * shape (`getClassOrNull`), so the interpreter is driven with that method's
 * instructions from the jar rather than with a hand-built method.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const srgModule = require('../tools/forgejs/symbols/srg');
const { createRuntime } = require('../tools/forgejs/forge/runtime');
const { JarModule } = require('../tools/forgejs/jvm/bind');
const { JavaThrowable } = require('../tools/forgejs/forge/java-lang');

const ROOT = path.join(__dirname, '..');
require(path.join(ROOT, 'tools/forgejs/jar-meta.js'));
const ForgeJarMeta = globalThis.ForgeJarMeta;

let pass = 0;
const failures = [];
const check = (label, cond, extra) => {
  if (cond) pass++;
  else failures.push(label + (extra !== undefined ? ' — ' + extra : ''));
};

const srg = srgModule.fromJson(fs.readFileSync(path.join(ROOT, 'tools/forgejs/data/mcp-1.12.2.json'), 'utf8'));

/* what the port knows: its own API, and (here) one client class by name */
const known = new Set(['net.minecraft.client.settings.KeyBinding', 'net.minecraft.client.Minecraft']);
const runtime = createRuntime({ loadedMods: [], srg, hasClass: name => known.has(name) });
const call = (owner, name, desc, args, receiver, kind) => runtime.invoke({
  owner, name, desc, args: args || [], receiver,
  kind: kind || (receiver !== undefined ? 'invokevirtual' : 'invokestatic')
});

/* ---------- Class.forName answers about what exists ---------- */

const found = call('java.lang.Class', 'forName',
  '(Ljava/lang/String;ZLjava/lang/ClassLoader;)Ljava/lang/Class;',
  ['net.minecraft.client.settings.KeyBinding', false, { $classLoader: true }]);
check('forName finds a class the port has', !!found && found.$class === 'net.minecraft.client.settings.KeyBinding',
  JSON.stringify(found));
check('a class name with slashes is the same class',
  call('java.lang.Class', 'forName', '(Ljava/lang/String;)Ljava/lang/Class;',
    ['net/minecraft/client/Minecraft']).$class === 'net.minecraft.client.Minecraft');
check('the JDK is always there', call('java.lang.Class', 'forName', '(Ljava/lang/String;)Ljava/lang/Class;',
  ['java.lang.String']).$class === 'java.lang.String');

let thrown = null;
try {
  call('java.lang.Class', 'forName', '(Ljava/lang/String;)Ljava/lang/Class;', ['net.fabricmc.loader.api.FabricLoader']);
} catch (error) {
  thrown = error;
}
check('a class that is not here throws ClassNotFoundException',
  thrown instanceof JavaThrowable && thrown.$throwable === 'java.lang.ClassNotFoundException',
  thrown && (thrown.$throwable || thrown.message));

/* ---------- the class it returned answers questions ---------- */

check('getName answers the java name', call('java.lang.Class', 'getName', '()Ljava/lang/String;', [], found)
  === 'net.minecraft.client.settings.KeyBinding');
check('getSimpleName answers the last part',
  call('java.lang.Class', 'getSimpleName', '()Ljava/lang/String;', [], found) === 'KeyBinding');
check('getClassLoader answers a loader rather than null',
  !!call('java.lang.Class', 'getClassLoader', '()Ljava/lang/ClassLoader;', [], found));
check('a class is not an interface here', call('java.lang.Class', 'isInterface', '()Z', [], found) === false);

/* ---------- ClassLoader.getResource, the other way to probe ---------- */

check('getResource finds a class the port has',
  !!call('java.lang.ClassLoader', 'getResource', '(Ljava/lang/String;)Ljava/net/URL;',
    ['net/minecraft/client/settings/KeyBinding.class'], { $classLoader: true }));
check('and answers null for one it does not',
  call('java.lang.ClassLoader', 'getResource', '(Ljava/lang/String;)Ljava/net/URL;',
    ['net/fabricmc/api/EnvType.class'], { $classLoader: true }) === null);

/* ---------- MethodHandles: find, unreflect, invoke ---------- */

const lookup = call('java.lang.invoke.MethodHandles', 'lookup', '()Ljava/lang/invoke/MethodHandles$Lookup;', []);
check('MethodHandles.lookup() answers a lookup', !!lookup && lookup.$lookup === true);

const keyClass = call('java.lang.Class', 'forName', '(Ljava/lang/String;)Ljava/lang/Class;', ['net.minecraft.client.settings.KeyBinding']);
const binding = runtime.keybinds.KeyBinding ? new runtime.keybinds.KeyBinding('key.zoom', 44, 'key.categories.misc') : null;
const method = call('java.lang.Class', 'getMethod', '(Ljava/lang/String;[Ljava/lang/Class;)Ljava/lang/reflect/Method;',
  ['isKeyDown', []], keyClass);
check('getMethod answers a Method token', !!method && method.$reflection === 'method' && method.name === 'isKeyDown',
  JSON.stringify(method));
const handle = call('java.lang.invoke.MethodHandles$Lookup', 'unreflect',
  '(Ljava/lang/reflect/Method;)Ljava/lang/invoke/MethodHandle;', [method], lookup);
check('unreflect turns it into a handle', !!handle && !!handle.$handle && handle.$handle.name === 'isKeyDown');
/* a virtual handle has no receiver until it is bound, as in java */
const bound = call('java.lang.invoke.MethodHandle', 'bindTo', '(Ljava/lang/Object;)Ljava/lang/invoke/MethodHandle;', [binding], handle);
check('bindTo fixes the receiver', !!bound && bound.$handle.bound === binding);
const answer = call('java.lang.invoke.MethodHandle', 'invokeExact', '()Z', [], bound, 'invokeExact');
check('invokeExact calls the method on the object it was bound to', answer === false, String(answer));

/* ---------- MethodType ---------- */

const type = call('java.lang.invoke.MethodType', 'methodType',
  '(Ljava/lang/Class;Ljava/lang/Class;)Ljava/lang/invoke/MethodType;', [keyClass, keyClass], undefined, 'invokestatic');
check('methodType keeps the return type and the parameter', !!type && type.$methodType
  && type.$methodType.ret === 'net.minecraft.client.settings.KeyBinding'
  && type.$methodType.params[0] === 'net.minecraft.client.settings.KeyBinding', JSON.stringify(type));
check('parameterCount counts them', call('java.lang.invoke.MethodType', 'parameterCount', '()I', [], type) === 1);
check('parameterArray answers Class tokens',
  call('java.lang.invoke.MethodType', 'parameterArray', '()[Ljava/lang/Class;', [], type)[0].$class
  === 'net.minecraft.client.settings.KeyBinding');

/* ---------- Arrays.stream(...).anyMatch(jar lambda) ---------- */

const stream = call('java.util.Arrays', 'stream', '([Ljava/lang/Object;)Ljava/util/stream/Stream;',
  [['a', 'b']], undefined, 'invokestatic');
check('Arrays.stream answers a stream over a TeaVM backing array',
  call('java.util.Arrays', 'stream', '([Ljava/lang/Object;)Ljava/util/stream/Stream;',
    [{ data: ['a', 'b'] }], undefined, 'invokestatic').count() === 2);
const predicate = {
  $jar: 'example.Predicate', test: value => value === 'b'
};
const matched = call('java.util.stream.Stream', 'anyMatch', '(Ljava/util/function/Predicate;)Z', [predicate], stream);
check('anyMatch calls the predicate the jar wrote', matched === true, String(matched));

let seen = 0;
const list = new runtime.jdkClasses['java.util.ArrayList'](['first', 'third']);
call('java.util.List', 'add', '(ILjava/lang/Object;)V', [1, 'second'], list);
check('indexed add inserts and indexed remove returns the element',
  call('java.util.List', 'remove', '(I)Ljava/lang/Object;', [2], list) === 'third');
const pipeline = call('java.util.Collection', 'stream', '()Ljava/util/stream/Stream;', [], list)
  .filter({ test: item => { seen++; return item === 'second'; } })
  .map({ apply: item => item.toUpperCase() });
check('collection pipeline stays lazy', seen === 0);
const first = pipeline.findFirst();
let delivered;
first.ifPresent({ accept: value => { delivered = value; } });
check('findFirst returns the mapped match and invokes the consumer', seen === 2 && delivered === 'SECOND');
try { pipeline.count(); check('stream cannot be reused', false); }
catch (e) { check('stream cannot be reused', e.$throwable === 'java.lang.IllegalStateException'); }

/* ---------- a jar's own try/catch, run from its real bytecode ---------- */

(async () => {
  const bytes = new Uint8Array(fs.readFileSync(path.join(ROOT, 'zume-1.2.2.jar')));
  const files = await ForgeJarMeta.unzip(bytes);
  const jar = new JarModule({ files, runtime });
  runtime.useJar(jar);

  const helper = jar.classes.get('dev.nolij.zume.api.util.v1.MethodHandleHelper');
  const getClassOrNull = helper && helper.methods.get('getClassOrNull(Ljava/lang/String;)Ljava/lang/Class;');
  check('the jar ships a method whose body is a guarded forName', !!getClassOrNull
    && (getClassOrNull.handlers || []).length === 1);

  /* the helper's own method is an instance one (`aload_1; iconst_1; aload_0;
   * getfield a; invokestatic forName`), so it is called the way the jar calls it */
  const instance = jar.instanceOf('dev.nolij.zume.api.util.v1.MethodHandleHelper');
  let caught = 'not thrown';
  try {
    caught = jar.invokeJar('dev.nolij.zume.api.util.v1.MethodHandleHelper', 'getClassOrNull',
      '(Ljava/lang/String;)Ljava/lang/Class;', ['some.missing.Class'], instance);
  } catch (error) {
    caught = 'threw: ' + (error && (error.$throwable || error.message));
  }
  check('the jar\'s own catch turns the throw into null', caught === null, String(caught));

  /* and a class that does exist comes back as a Class token */
  const hit = jar.invokeJar('dev.nolij.zume.api.util.v1.MethodHandleHelper', 'getClassOrNull',
    '(Ljava/lang/String;)Ljava/lang/Class;', ['java.lang.String'], instance);
  check('and the helper is told about a class the port has: java.lang.String',
    !!hit && hit.$class === 'java.lang.String', JSON.stringify(hit));
  check('and a class that exists comes back as a Class', !!hit && hit.$class === 'java.lang.String',
    JSON.stringify(hit));

  /* ---------- the boxed types a config mapper walks ---------- */

  /* `Integer.valueOf(12)` once answered with the `Integer` statics table: the lookup
   * found `Object.prototype.valueOf`, which returns the object it was asked about.
   * Every dispatch table is read through an own-property check now. */
  const boxed = runtime.invoke({
    kind: 'invokestatic', owner: 'java.lang.Integer', name: 'valueOf',
    desc: '(I)Ljava/lang/Integer;', args: [12]
  });
  check('Integer.valueOf returns the number, not the class table', boxed === 12, JSON.stringify(boxed));
  check('and Integer.valueOf is still callable after the guard',
    runtime.invoke({ kind: 'invokestatic', owner: 'java.lang.Long', name: 'valueOf',
      desc: '(J)Ljava/lang/Long;', args: [7] }) === 7);

  const shortValue = runtime.invoke({
    kind: 'invokevirtual', owner: 'java.lang.Number', name: 'shortValue', desc: '()S',
    args: [], receiver: 70000
  });
  check('a boxed number narrows with shortValue', shortValue === ((70000 << 16) >> 16), shortValue);
  check('and a boxed boolean answers booleanValue',
    runtime.invoke({ kind: 'invokevirtual', owner: 'java.lang.Boolean', name: 'booleanValue',
      desc: '()Z', args: [], receiver: false }) === false);
  const boxBoolean = (descriptor, value) => runtime.invoke({ kind: 'invokestatic',
    owner: 'java.lang.Boolean', name: 'valueOf', desc: '(' + descriptor + ')Ljava/lang/Boolean;', args: [value] });
  check('Boolean.valueOf(boolean) boxes the interpreter’s integer booleans',
    boxBoolean('Z', 1) === true && boxBoolean('Z', 0) === false);
  check('Boolean.valueOf(String) parses only case-insensitive true',
    boxBoolean('Ljava/lang/String;', 'TRUE') === true && boxBoolean('Ljava/lang/String;', '1') === false
    && boxBoolean('Ljava/lang/String;', ' true ') === false && boxBoolean('Ljava/lang/String;', null) === false);
  const compareFloat = (x, y) => runtime.invoke({ kind: 'invokestatic', owner: 'java.lang.Float',
    name: 'compare', desc: '(FF)I', args: [x, y] });
  check('Float.compare orders NaN and signed zero as in the native client',
    compareFloat(NaN, Infinity) === 1 && compareFloat(1, NaN) === -1 && compareFloat(NaN, NaN) === 0
    && compareFloat(-0, 0) === -1 && compareFloat(0, -0) === 1 && compareFloat(0.3, Math.fround(0.3)) === 0);
  check('parseDouble reads the text a config file holds',
    runtime.invoke({ kind: 'invokestatic', owner: 'java.lang.Double', name: 'parseDouble',
      desc: '(Ljava/lang/String;)D', args: [' 0.4 '] }) === 0.4);

  /* ---------- a boxed `Character`: the one box a config or tooltip map makes ----------
   * `Character.valueOf(char)` is how a mod autoboxes a `char` — DurabilityTooltip's
   * config maps and GUI code box a keystroke with it — and the box has to behave like
   * java's: `toString()` is the character, not the digits of its code, while the
   * numeric methods (`charValue`, `intValue`, `hashCode`) are that code. */
  const charValueOf = runtime.invoke({ kind: 'invokestatic', owner: 'java.lang.Character',
    name: 'valueOf', desc: '(C)Ljava/lang/Character;', args: ['a'.charCodeAt(0)] });
  check('Character.valueOf(C) boxes the code unit', charValueOf === 97, JSON.stringify(charValueOf));
  check('Character.valueOf(String) reads the first character and refuses an empty string', (() => {
    const boxedB = runtime.invoke({ kind: 'invokestatic', owner: 'java.lang.Character', name: 'valueOf',
      desc: '(Ljava/lang/String;)Ljava/lang/Character;', args: ['B'] });
    let emptyThrew = false;
    try { runtime.invoke({ kind: 'invokestatic', owner: 'java.lang.Character', name: 'valueOf',
      desc: '(Ljava/lang/String;)Ljava/lang/Character;', args: [''] }); } catch (e) { emptyThrew = true; }
    return boxedB === 66 && emptyThrew;
  })());
  const boxedCharCall = (name, desc, receiver) => runtime.invoke({ kind: 'invokevirtual',
    owner: 'java.lang.Character', name, desc, args: name === 'equals' ? [98] : name === 'compareTo' ? [98] : [],
    receiver });
  check('a boxed Character answers its character as text',
    boxedCharCall('toString', '()Ljava/lang/String;', charValueOf) === 'a');
  check('and its code for the numeric methods',
    boxedCharCall('charValue', '()C', charValueOf) === 97
    && boxedCharCall('hashCode', '()I', charValueOf) === 97);
  check('a boxed Character compares equal to its own code and orders against another',
    runtime.invoke({ kind: 'invokevirtual', owner: 'java.lang.Character', name: 'equals',
      desc: '(Ljava/lang/Object;)Z', args: [97], receiver: charValueOf }) === true
    && boxedCharCall('equals', '(Ljava/lang/Object;)Z', charValueOf) === false
    && boxedCharCall('compareTo', '(Ljava/lang/Character;)I', charValueOf) < 0);

  /* a `char[]` chunk and a `char` both mean characters, not their codes */
  const sbHolder = { $new: 'java.lang.StringBuilder' };
  runtime.construct(sbHolder, 'java.lang.StringBuilder', '', []);
  const builder = sbHolder.$instance;
  runtime.invoke({ kind: 'invokevirtual', owner: 'java.lang.StringBuilder', name: 'append',
    desc: '(C)Ljava/lang/StringBuilder;', args: ['z'.charCodeAt(0)], receiver: builder });
  runtime.invoke({ kind: 'invokevirtual', owner: 'java.lang.StringBuilder', name: 'append',
    desc: '([C)Ljava/lang/StringBuilder;', args: [['o', 'o'].map(c => c.charCodeAt(0))], receiver: builder });
  runtime.invoke({ kind: 'invokevirtual', owner: 'java.lang.StringBuilder', name: 'append',
    desc: '(I)Ljava/lang/StringBuilder;', args: [12], receiver: builder });
  check('a StringBuilder appends chars as characters and ints as digits',
    builder.toString() === 'zoo12', builder.toString());

  /* ---------- a jar's enum: `Class.getEnumConstants` and the constants it returns ----------
   * ConfigLib's `EnumConfigEntry` validates a setting by walking
   * `enumClass.getEnumConstants()` and taking `value.name().getBytes(UTF_8)`. The class
   * arrives as a `Class` token named by a config's field type, not from a static
   * field, so the token has to answer the constants and each constant its `name()`,
   * `ordinal()`, `getDeclaringClass()` and `Enum.valueOf(Class, String)`. */
  const { classFile, Assembler, ACCESS } = require('../tools/fabricjs/loader/assemble.js');
  const ENUM_ACC = 0x4000;
  const ENUM_FIELD = ACCESS.PUBLIC | ACCESS.STATIC | ACCESS.FINAL | ENUM_ACC;
  const ENUM_DESC = 'Ldemo/TooltipStyle;';
  const enumClinit = new Assembler({ maxLocals: 2, maxStack: 4 });
  enumClinit.newOp('demo/TooltipStyle'); enumClinit.dup(); enumClinit.ldc('RED'); enumClinit.iconst(0);
  enumClinit.op('invokespecial', { owner: 'demo/TooltipStyle', name: '<init>', desc: '(Ljava/lang/String;I)V' });
  enumClinit.putstatic('demo/TooltipStyle', 'RED', ENUM_DESC);
  enumClinit.newOp('demo/TooltipStyle'); enumClinit.dup(); enumClinit.ldc('BLUE'); enumClinit.iconst(1);
  enumClinit.op('invokespecial', { owner: 'demo/TooltipStyle', name: '<init>', desc: '(Ljava/lang/String;I)V' });
  enumClinit.putstatic('demo/TooltipStyle', 'BLUE', ENUM_DESC);
  enumClinit.returnVoid();
  const enumInit = new Assembler({ maxLocals: 3, maxStack: 3 });
  enumInit.aload(0); enumInit.aload(1); enumInit.iload(2);
  enumInit.op('invokespecial', { owner: 'java/lang/Enum', name: '<init>', desc: '(Ljava/lang/String;I)V' });
  enumInit.returnVoid();
  const enumBytes = classFile({
    name: 'demo/TooltipStyle', superName: 'java/lang/Enum',
    access: ACCESS.PUBLIC | ACCESS.FINAL | ENUM_ACC | 0x4000,
    fields: [{ name: 'RED', desc: ENUM_DESC, access: ENUM_FIELD }, { name: 'BLUE', desc: ENUM_DESC, access: ENUM_FIELD }],
    methods: [
      { name: '<clinit>', desc: '()V', access: ACCESS.STATIC, code: enumClinit },
      { name: '<init>', desc: '(Ljava/lang/String;I)V', access: 0, code: enumInit }
    ]
  });
  const enumJar = new JarModule({ files: new Map([['demo/TooltipStyle.class', new Uint8Array(enumBytes)]]), runtime });
  runtime.useJar(enumJar);
  enumJar.ensureInitialized('demo.TooltipStyle');
  const enumHost = enumJar.host();
  const red = enumHost.getStatic('demo.TooltipStyle', 'RED', ENUM_DESC);
  const declaring = runtime.invoke({ kind: 'invokevirtual', owner: 'java/lang/Enum', name: 'getDeclaringClass',
    desc: '()Ljava/lang/Class;', args: [], receiver: red });
  check('a jar enum constant answers getDeclaringClass with its own class',
    !!declaring && declaring.$class === 'demo.TooltipStyle', declaring && declaring.$class);
  const constants = runtime.invoke({ kind: 'invokevirtual', owner: 'java/lang/Class', name: 'getEnumConstants',
    desc: '()[Ljava/lang/Object;', args: [], receiver: declaring });
  check('Class.getEnumConstants walks the enum\'s constants in declaration order',
    Array.isArray(constants) && constants.length === 2
      && constants[0].$enumName === 'RED' && constants[1].$enumName === 'BLUE',
    JSON.stringify(constants && constants.map(c => c && c.$enumName)));
  const plainToken = { $class: 'demo.TooltipStyle' };
  const plainConstants = runtime.invoke({ kind: 'invokevirtual', owner: 'java/lang/Class', name: 'getEnumConstants',
    desc: '()[Ljava/lang/Object;', args: [], receiver: plainToken });
  check('and a Class token named by a config field type answers them too',
    Array.isArray(plainConstants) && plainConstants.length === 2,
    JSON.stringify(plainConstants && plainConstants.length));
  const redName = runtime.invoke({ kind: 'invokevirtual', owner: 'java/lang/Enum', name: 'name',
    desc: '()Ljava/lang/String;', args: [], receiver: red });
  const redOrdinal = runtime.invoke({ kind: 'invokevirtual', owner: 'java/lang/Enum', name: 'ordinal',
    desc: '()I', args: [], receiver: red });
  check('name and ordinal are the constant\'s own', redName === 'RED' && redOrdinal === 0, redName + '/' + redOrdinal);
  const blue = runtime.invoke({ kind: 'invokestatic', owner: 'java/lang/Enum', name: 'valueOf',
    desc: '(Ljava/lang/Class;Ljava/lang/String;)Ljava/lang/Enum;', args: [declaring, 'BLUE'] });
  check('Enum.valueOf(Class, String) finds the jar constant', blue && blue.$enumName === 'BLUE');
  const isEnum = runtime.invoke({ kind: 'invokevirtual', owner: 'java/lang/Class', name: 'isEnum',
    desc: '()Z', args: [], receiver: declaring });
  check('isEnum is true for an enum class and false for a plain one',
    isEnum === true
      && runtime.invoke({ kind: 'invokevirtual', owner: 'java/lang/Class', name: 'isEnum',
        desc: '()Z', args: [], receiver: { $class: 'java.lang.String' } }) === false);
  const encode = name => runtime.invoke({ kind: 'invokevirtual', owner: 'java/lang/String', name: 'getBytes',
    desc: '(Ljava/nio/charset/Charset;)[B', args: [{ $javaClass: 'java.nio.charset.Charset', name: 'UTF-8' }], receiver: name });
  check('and the config validator encodes the name as UTF-8 bytes',
    JSON.stringify(encode(redName)) === '[82,69,68]', JSON.stringify(encode(redName)));

  if (failures.length) {
    failures.forEach(f => console.log('  FAIL ' + f));
    console.log('\njava lang: ' + pass + ' passed, ' + failures.length + ' failed');
    process.exit(1);
  }
  console.log('java lang: ' + pass + ' passed, 0 failed');
})().catch(error => {
  console.log('java lang: crashed — ' + (error && error.stack || error));
  process.exit(1);
});
