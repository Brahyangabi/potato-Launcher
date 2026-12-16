#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const { readAll } = require('../../mod2efi/lib/zip');
const { createRuntime } = require('../forge/runtime');
const { JarModule } = require('../jvm/bind');
const { discoverCoremods, createCoremodPipeline } = require('../jvm/coremods');
const args = process.argv.slice(2);
const separator = args.indexOf('--transform');
const [name, ...libraries] = separator < 0 ? args : args.slice(0, separator);
const target = separator < 0 ? null : args.slice(separator + 1);
if (!name || (target && target.length !== 4)) {
  console.error('Usage: node tools/forgejs/tools/probe-coremod.js <mod.jar> [library.jar ...] [--transform <raw-name> <mapped-name> <input.class> <output.class>]');
  process.exit(2);
}
const files = readAll(fs.readFileSync(name));
const classpath = new Map(files);
for (const file of libraries) for (const [entry, bytes] of readAll(fs.readFileSync(file))) {
  if (entry.endsWith('.class') && !classpath.has(entry)) classpath.set(entry, bytes);
}
const runtime = createRuntime(), jar = new JarModule({ files: classpath,runtime });
runtime.useJar(jar);
try {
  const plugins = discoverCoremods([{ name,files }],jar);
  if (!plugins.length) throw new Error('No FMLCorePlugin in the main manifest section');
  console.log(plugins);
  const pipeline = createCoremodPipeline(jar,plugins);
  console.log('Initialized transformers:',pipeline.initialize());
  if (target) {
    const [raw, mapped, inputPath, outputPath] = target;
    const input = fs.readFileSync(inputPath);
    pipeline.define(raw, mapped, input, (name, bytes) => {
      fs.writeFileSync(outputPath, bytes, { flag: 'wx' });
      const changed = !input.equals(Buffer.from(bytes));
      console.log(`${name}: ${changed ? 'changed' : 'unchanged'} (${input.length} → ${bytes.length} bytes)`);
    });
  }
  console.log('No game code executed.');
} catch (error) {
  console.error(error.message);
  console.error(jar.calls.slice(-6).join('\n'));
  process.exitCode = 1;
}
