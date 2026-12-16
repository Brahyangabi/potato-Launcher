'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createRuntime } = require('../tools/forgejs/forge/runtime');
const { JarModule } = require('../tools/forgejs/jvm/bind');
const make = (rt, owner, desc, ...args) => { const holder = rt.newObject(owner); rt.construct(holder, owner, desc, args); return holder.$instance; };
const invoke = (rt, receiver, owner, name, desc, ...args) => rt.invoke({ receiver, owner, name, desc, args, kind: 'invokevirtual' });
const SCANNER = 'java.util.Scanner';

test('Scanner uses Java whitespace and does not advance when peeking or testing a pattern', () => {
  const rt = createRuntime();
  const scanner = make(rt, SCANNER, '(Ljava/lang/String;)V', '  first\nsecond\u00a0part\u2003third');
  const next = () => invoke(rt, scanner, SCANNER, 'next','()Ljava/lang/String;');
  assert.equal(invoke(rt, scanner, SCANNER, 'hasNext','(Ljava/lang/String;)Z', '\\d+'), false);
  assert.deepEqual([next(),next(),next()], ['first','second\u00a0part','third']);
  assert.equal(scanner.hasNext(), false);
  assert.throws(next, error => error.$throwable === 'java.util.NoSuchElementException');
  scanner.close(); assert.throws(next, error => error.$throwable === 'java.lang.IllegalStateException');
});

test('Emojiful-style URL stream, UTF-8 and whole-input delimiter work with explicit host resources', () => {
  const path = 'https://example.test/categories.yml', text = '- café.yml\r\n- 🌻.yml\n';
  const rt = createRuntime({ urlResources: new Map([[path, new TextEncoder().encode(text)]]) });
  const url = make(rt,'java.net.URL','(Ljava/lang/String;)V',path);
  const stream = invoke(rt,url,'java.net.URL','openStream','()Ljava/io/InputStream;');
  const charset = rt.getStatic('java.nio.charset.StandardCharsets','UTF_8','Ljava/nio/charset/Charset;');
  const label = invoke(rt,charset,'java.nio.charset.Charset','toString','()Ljava/lang/String;');
  const scanner = make(rt,SCANNER,'(Ljava/io/InputStream;Ljava/lang/String;)V',stream,label);
  invoke(rt,scanner,SCANNER,'useDelimiter','(Ljava/lang/String;)Ljava/util/Scanner;','\\A');
  assert.equal(invoke(rt,scanner,SCANNER,'hasNext','()Z'), true);
  assert.equal(invoke(rt,scanner,SCANNER,'next','()Ljava/lang/String;'), text);
  assert.equal(scanner.hasNext(), false);
  const missing = make(rt,'java.net.URL','(Ljava/lang/String;)V','https://example.test/not-preloaded');
  assert.throws(() => invoke(rt,missing,'java.net.URL','openStream','()Ljava/io/InputStream;'), error => error.$throwable === 'java.io.IOException');
});

test('JAR streams resolve class-relative names with independent cursors and Scanner reads empty lines', () => {
  const rt = createRuntime(), files = new Map([['fixture/data.txt',new TextEncoder().encode('first\r\n\r\nlast')]]);
  rt.useJar(new JarModule({ runtime: rt, files }));
  const resource = path => invoke(rt,rt.classToken('fixture.Example'),'java.lang.Class','getResourceAsStream','(Ljava/lang/String;)Ljava/io/InputStream;',path);
  const first = resource('data.txt'), second = resource('/fixture/data.txt');
  assert.equal(first.read(), 'f'.charCodeAt(0)); assert.equal(second.read(), 'f'.charCodeAt(0));
  const scanner = make(rt, SCANNER, '(Ljava/io/InputStream;)V', resource('data.txt'));
  assert.deepEqual([scanner.nextLine(),scanner.nextLine(),scanner.nextLine()],['first','','last']);
  assert.equal(scanner.hasNextLine(),false); assert.equal(resource('missing.txt'),null);
});
