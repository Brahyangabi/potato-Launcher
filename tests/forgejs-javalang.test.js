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

const region = (text, args, receiver = 'abcDEF') => call('java.lang.String', 'regionMatches', args.length === 5 ? '(ZILjava/lang/String;II)Z' : '(ILjava/lang/String;II)Z', args, receiver);
check('String.regionMatches honors offsets, bounds and case-sensitive mode', region('', [3, 'xxDEF', 2, 3]) && !region('', [3, 'xxdef', 2, 3]) && !region('', [-1, 'abc', 0, 1]));
check('String.regionMatches supports the ignore-case overload', region('', [1, 3, 'xxdef', 2, 3]) && !region('', [0, 3, 'xxdef', 2, 3]));

/* ---------- Arrays.stream(...).anyMatch(jar lambda) ---------- */

const stream = call('java.util.Arrays', 'stream', '([Ljava/lang/Object;)Ljava/util/stream/Stream;',
  [['a', 'b']], undefined, 'invokestatic');
check('Arrays.stream answers a stream over a TeaVM backing array',
  call('java.util.Arrays', 'stream', '([Ljava/lang/Object;)Ljava/util/stream/Stream;',
    [{ data: ['a', 'b'] }], undefined, 'invokestatic').count() === 2);
const distinct = call('java.util.Arrays', 'stream', '([Ljava/lang/Object;)Ljava/util/stream/Stream;', [['a', 'a', 'b']], undefined, 'invokestatic').distinct();
check('stream distinct preserves first occurrence and counts unique elements', distinct.count() === 2);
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
