#!/usr/bin/env node
/**
 * Gson, and the reflection under it.
 *
 * Every 1.12.2 mod has a config class, and the way it is written is always the same:
 * a `GsonBuilder` creates a `Gson`, a `FileReader` goes in, and a `Config.class` comes
 * out. Minecraft provides Gson, so no mod ships it — the port has to, or the mod does
 * not start.
 *
 * What makes it a real test is that the object being serialised is a *jar's* class:
 * `dev.tr7zw.skinlayers.Config` from a jar in this repository, with private fields and
 * primitive types. Filling it means walking the class file's own field list, so this
 * also covers `getDeclaredFields`, `Field.get/set` and the annotation defaults above
 * them — the reflection a mod does on itself.
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
require(path.join(ROOT, 'tools', 'forgejs', 'jar-meta.js'));
const { JarModule } = require(path.join(ROOT, 'tools', 'forgejs', 'jvm', 'bind.js'));
const { createRuntime } = require(path.join(ROOT, 'tools', 'forgejs', 'forge', 'runtime'));

const JAR = path.join(ROOT, '3dSkinLayers-forge-mc1.12.2-1.2.0.jar');
const CONFIG = 'dev.tr7zw.skinlayers.Config';

let pass = 0;
const failures = [];
const check = (label, cond, extra) => {
  if (cond) pass++;
  else failures.push(label + (extra !== undefined ? ' — ' + extra : ''));
};

(async () => {
  const files = await globalThis.ForgeJarMeta.unzip(new Uint8Array(fs.readFileSync(JAR)));
  const runtime = createRuntime({ loadedMods: ['skinlayers3d'], keyDown: () => false });
  const jar = new JarModule({ files, runtime });
  runtime.useJar(jar);

  const call = (owner, name, desc, args, receiver) => runtime.invoke({
    kind: receiver === undefined ? 'invokestatic' : 'invokevirtual',
    owner, name, desc, args, receiver
  });
  const make = (owner, args) => {
    const holder = { $new: owner };
    runtime.construct(holder, owner, '', args || []);
    return holder.$instance;
  };

  /* ---------- the JSON value model ---------- */

  const object = make('com.google.gson.JsonObject');
  call('com.google.gson.JsonObject', 'addProperty', '(Ljava/lang/String;Ljava/lang/Number;)Lcom/google/gson/JsonObject;',
    ['answer', 42], object);
  call('com.google.gson.JsonObject', 'addProperty', '(Ljava/lang/String;Ljava/lang/String;)Lcom/google/gson/JsonObject;',
    ['name', 'x'], object);
  check('a JsonObject answers has/get', call('com.google.gson.JsonObject', 'has', '(Ljava/lang/String;)Z', ['answer'], object) === true);
  const answer = call('com.google.gson.JsonObject', 'get', '(Ljava/lang/String;)Lcom/google/gson/JsonElement;', ['answer'], object);
  check('a number primitive reads back as an int', call('com.google.gson.JsonElement', 'getAsInt', '()I', [], answer) === 42);
  check('the object writes itself as JSON', object.toString() === '{"answer":42,"name":"x"}', object.toString());

  const array = make('com.google.gson.JsonArray');
  call('com.google.gson.JsonArray', 'add', '(Ljava/lang/Number;)Lcom/google/gson/JsonArray;', [1], array);
  check('a JsonArray counts what was added', call('com.google.gson.JsonArray', 'size', '()I', [], array) === 1);

  const parsed = call('com.google.gson.JsonParser', 'parseString', '(Ljava/lang/String;)Lcom/google/gson/JsonElement;',
    ['{ "a": 1, // a comment\n "b": [true, null] }']);
  check('the parser reads an object', parsed && parsed.isJsonObject && parsed.isJsonObject() === true);
  check('and the values inside it',
    call('com.google.gson.JsonElement', 'getAsJsonObject', '()Lcom/google/gson/JsonObject;', [], parsed) !== null);

  /* ---------- a jar's own class ---------- */

  const config = jar.instanceOf(CONFIG);
  jar.invokeJar(CONFIG, '<init>', '()V', [], config);

  /* the builder the mods actually use: `new GsonBuilder().setPrettyPrinting().create()` */
  const builder = make('com.google.gson.GsonBuilder');
  call('com.google.gson.GsonBuilder', 'setPrettyPrinting', '()Lcom/google/gson/GsonBuilder;', [], builder);
  const gson = call('com.google.gson.GsonBuilder', 'create', '()Lcom/google/gson/Gson;', [], builder);
  const json = call('com.google.gson.Gson', 'toJson', '(Ljava/lang/Object;)Ljava/lang/String;', [config], gson);
  check('a mod class serialises field by field',
    typeof json === 'string' && /"enableHat": true/.test(json), json && json.slice(0, 60));
  check('a float field is written the way java writes it',
    /"baseVoxelSize": 1\.15/.test(json), (json.match(/"baseVoxelSize": [^,]*/) || [])[0]);
  check('an int field is a number', /"renderDistanceLOD": \d+/.test(json));

  const classToken = call('java.lang.Object', 'getClass', '()Ljava/lang/Class;', [], config);
  const reloaded = call('com.google.gson.Gson', 'fromJson', '(Ljava/lang/String;Ljava/lang/Class;)Ljava/lang/Object;',
    [json.replace(/"enableHat":\s*true/, '"enableHat": false').replace(/"renderDistanceLOD":\s*\d+/, '"renderDistanceLOD": 7'), classToken],
    gson);
  check('a jar class is rebuilt from its JSON', !!reloaded && reloaded.$jar === CONFIG, reloaded && reloaded.$jar);
  check('the boolean field took the file value', reloaded.$fields.get('enableHat') === false, reloaded.$fields.get('enableHat'));
  check('the int field took the file value', reloaded.$fields.get('renderDistanceLOD') === 7, reloaded.$fields.get('renderDistanceLOD'));
  /* a file that mentions one field only: the rest keep what the constructor set */
  const partial = call('com.google.gson.Gson', 'fromJson', '(Ljava/lang/String;Ljava/lang/Class;)Ljava/lang/Object;',
    ['{"renderDistanceLOD": 3}', classToken], gson);
  check('a field the file did not mention keeps its default',
    partial.$fields.get('renderDistanceLOD') === 3
      && partial.$fields.get('skullVoxelSize') === config.$fields.get('skullVoxelSize'),
    partial.$fields.get('skullVoxelSize') + ' vs ' + config.$fields.get('skullVoxelSize'));

  /* ---------- reflection over the jar's class ---------- */

  const fields = call('java.lang.Class', 'getDeclaredFields', '()[Ljava/lang/reflect/Field;', [], classToken);
  check('getDeclaredFields lists the fields the class declares', Array.isArray(fields) && fields.length === 14, fields && fields.length);
  const field = fields.find(entry => call('java.lang.reflect.Field', 'getName', '()Ljava/lang/String;', [], entry) === 'enableSkulls');
  check('a Field answers its name', !!field);
  check('a Field reads the instance', call('java.lang.reflect.Field', 'get', '(Ljava/lang/Object;)Ljava/lang/Object;', [config], field) === true);
  call('java.lang.reflect.Field', 'set', '(Ljava/lang/Object;Ljava/lang/Object;)V', [config, false], field);
  check('a Field writes the instance', config.$fields.get('enableSkulls') === false);

  const modifiers = call('java.lang.reflect.Field', 'getModifiers', '()I', [], field);
  check('getModifiers answers the access flags',
    call('java.lang.reflect.Modifier', 'isStatic', '(I)Z', [modifiers]) === false);
  check('a transient field is reported as transient',
    call('java.lang.reflect.Modifier', 'isTransient', '(I)Z', [0x0080]) === true);

  /* ---------- annotation defaults ---------- */

  const zumeFiles = await globalThis.ForgeJarMeta.unzip(new Uint8Array(
    fs.readFileSync(path.join(ROOT, 'zume-1.2.2.jar'))));
  const zumeRuntime = createRuntime({ loadedMods: ['zume'], keyDown: () => false });
  const zume = new JarModule({ files: zumeFiles, runtime: zumeRuntime });
  zumeRuntime.useJar(zume);
  const configClass = zume.classes.get('zume.r');
  const annotated = configClass.fields.find(entry => entry.annotations && entry.annotations.length);
  const annotation = zumeRuntime.invoke({
    kind: 'invokevirtual',
    owner: 'java.lang.reflect.AccessibleObject',
    name: 'getAnnotation',
    desc: '(Ljava/lang/Class;)Ljava/lang/annotation/Annotation;',
    args: [{ $class: annotated.annotations[0].type }],
    receiver: { $jarField: { owner: 'zume.r', name: annotated.name, desc: annotated.desc, access: 1, annotations: annotated.annotations } }
  });
  check('a field annotation is found by its type', !!annotation && !!annotation.$annotation, annotation && annotation.$annotation);
  const description = zumeRuntime.invoke({
    kind: 'invokeinterface', owner: annotated.annotations[0].type, name: 'a',
    desc: '()Ljava/lang/String;', args: [], receiver: annotation
  });
  check('the annotation answers its declared element', typeof description === 'string' && description.length > 10);
  const excluded = zumeRuntime.invoke({
    kind: 'invokeinterface', owner: annotated.annotations[0].type, name: 'c',
    desc: '()Z', args: [], receiver: annotation
  });
  check('an element the instance does not name answers its default', excluded === 0 || excluded === false, excluded);

  /* ---------- a JsonObject is a Map, and a Gson writes through a JsonWriter ----------
   * ConfigLib builds a whole config file out of `JsonObject.add` and `Gson.toJson`,
   * reads it back through `newJsonReader`, and juggles `LinkedTreeMap` (the class
   * Gson's own factory names) with `put`/`containsKey`/`keySet().toArray`. */
  const mapObject = make('com.google.gson.JsonObject');
  check('JsonObject.put adds a key and answers java\'s null for a new one',
    call('java.util.Map', 'put', '(Ljava/lang/Object;Ljava/lang/Object;)Ljava/lang/Object;',
      ['flag', call('com.google.gson.JsonParser', 'parseString', '(Ljava/lang/String;)Lcom/google/gson/JsonElement;', ['true'])], mapObject) === null
    && call('com.google.gson.JsonObject', 'has', '(Ljava/lang/String;)Z', ['flag'], mapObject) === true);
  const firstEntry = call('com.google.gson.JsonParser', 'parseString', '(Ljava/lang/String;)Lcom/google/gson/JsonElement;', ['1']);
  check('containsKey is true for a stored key and false for another',
    call('java.util.Map', 'containsKey', '(Ljava/lang/Object;)Z', ['flag'], mapObject) === true
    && call('java.util.Map', 'containsKey', '(Ljava/lang/Object;)Z', ['missing'], mapObject) === false);
  call('java.util.Map', 'put', '(Ljava/lang/Object;Ljava/lang/Object;)Ljava/lang/Object;', ['flag', firstEntry], mapObject);
  check('put with an existing key answers the previous value',
    call('java.util.Map', 'put', '(Ljava/lang/Object;Ljava/lang/Object;)Ljava/lang/Object;', ['flag', firstEntry], mapObject) === firstEntry);
  const keys = call('java.util.Map', 'keySet', '()Ljava/util/Set;', [], mapObject);
  const names = call('java.util.Set', 'toArray', '([Ljava/lang/Object;)[Ljava/lang/Object;', [[null]], keys);
  check('keySet().toArray fills the array java was given',
    Array.isArray(names) && names[0] === 'flag', JSON.stringify(names));

  const builder2 = make('com.google.gson.GsonBuilder');
  const gson2 = call('com.google.gson.GsonBuilder', 'create', '()Lcom/google/gson/Gson;', [], builder2);
  const sink = make('java.io.StringWriter');
  const jsonWriter = call('com.google.gson.Gson', 'newJsonWriter', '(Ljava/io/Writer;)Lcom/google/gson/stream/JsonWriter;', [sink], gson2);
  check('newJsonWriter hands back a JsonWriter over the stream', !!jsonWriter && jsonWriter.$javaClass === 'com.google.gson.stream.JsonWriter');
  call('com.google.gson.Gson', 'toJson', '(Lcom/google/gson/JsonElement;Lcom/google/gson/stream/JsonWriter;)V', [mapObject, jsonWriter], gson2);
  check('toJson(JsonElement, JsonWriter) writes the element into the sink',
    call('java.io.StringWriter', 'toString', '()Ljava/lang/String;', [], sink) === '{"flag":1}',
    call('java.io.StringWriter', 'toString', '()Ljava/lang/String;', [], sink));

  const sourceText = make('java.io.StringReader', ['{"a":1}']);
  const jsonReader = call('com.google.gson.Gson', 'newJsonReader', '(Ljava/io/Reader;)Lcom/google/gson/stream/JsonReader;', [sourceText], gson2);
  const readBack = call('com.google.gson.Gson', 'fromJson', '(Lcom/google/gson/stream/JsonReader;Ljava/lang/Class;)Ljava/lang/Object;',
    [jsonReader, { $class: 'com.google.gson.JsonObject' }], gson2);
  check('fromJson(JsonReader, JsonObject) reads the object the reader holds',
    !!readBack && readBack.toString() === '{"a":1}', readBack && readBack.toString());

  console.log('');
  if (failures.length) {
    for (const failure of failures) console.log('  FAIL ' + failure);
    console.log('\ngson: ' + pass + ' passed, ' + failures.length + ' failed');
    process.exit(1);
  }
  console.log('gson: ' + pass + ' passed, 0 failed');
  console.log('GSON OK — a mod class survives a config round trip');
})().catch(error => {
  console.log('');
  console.log('gson: 0 passed, 1 failed');
  console.log('  FAIL ' + error.message);
  process.exit(1);
});
