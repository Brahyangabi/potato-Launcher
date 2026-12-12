#!/usr/bin/env node
/**
 * Disassemble a class out of a jar.
 *
 * Reading a mod's actual bytecode is how this port decides what a jar *means*
 * rather than what it looks like it might mean: which injector it uses, which
 * call `@Redirect` names, whether a handler reads a field or a local. Guessing
 * from an annotation alone has cost real time more than once.
 *
 * ```
 *   node tools/forgejs/tools/disasm.js <jar> <a.b.C>                 # the class
 *   node tools/forgejs/tools/disasm.js <jar> <a.b.C> '<name><desc>'  # one method
 *   node tools/forgejs/tools/disasm.js <jar> <a.b.C> --annotations   # only annotations
 * ```
 *
 * The decoder is the one the launch uses (`mod2efi/lib/classfile.js`), so what
 * this prints is what the interpreter will run — not a second opinion.
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..');
require(path.join(ROOT, 'tools', 'forgejs', 'jar-meta.js'));
const { parse } = require(path.join(ROOT, 'tools', 'mod2efi', 'lib', 'classfile.js'));
const { OPCODES } = require(path.join(ROOT, 'tools', 'fabricjs', 'loader', 'bytecode.js'));

function readJar(file) {
  return globalThis.ForgeJarMeta.unzip(new Uint8Array(fs.readFileSync(file)));
}

/** the class file's bytes for a dotted name, out of the jar's entries */
function classBytes(files, dotted) {
  const entry = String(dotted).replace(/\./g, '/') + '.class';
  const at = files.get(entry);
  if (!at) return null;
  return Buffer.from(at);
}

function annotations(list) {
  return (list || []).map(a => '@' + String(a.type || '').replace(/^L/, '').replace(/;$/, '')
    + (a.values && Object.keys(a.values).length
      ? '(' + Object.keys(a.values).map(k => k + '=' + JSON.stringify(a.values[k])).join(', ') + ')'
      : ''));
}

function describe(insn) {
  const op = OPCODES[insn.op] || ('op_0x' + insn.op.toString(16));
  const ref = insn.ref;
  if (ref) return op + '  ' + ref.owner + '.' + ref.name + ref.desc;
  if (insn.value !== undefined) return op + '  ' + JSON.stringify(insn.value);
  if (insn.className) return op + '  ' + insn.className;
  if (insn.target !== undefined) return op + '  ->' + insn.target;
  if (insn.defaultTarget !== undefined) {
    return op + '  default->' + insn.defaultTarget + ' '
      + (insn.cases || []).map(([k, t]) => k + '->' + t).join(' ');
  }
  if (insn.index !== undefined && (insn.op >= 0x15 && insn.op <= 0x2d)) return op + '  #' + insn.index;
  if (insn.index !== undefined) return op + '  #' + insn.index;
  return op;
}

(async () => {
  const [jarFile, className, method] = process.argv.slice(2);
  if (!jarFile || !className) {
    console.log('usage: disasm.js <jar> <a.b.C> [<name><desc> | --annotations]');
    process.exit(2);
  }
  const files = await readJar(jarFile);
  const bytes = classBytes(files, className);
  if (!bytes) {
    console.log('no such class in the jar: ' + className);
    const names = [];
    files.forEach((_, name) => { if (name.endsWith('.class')) names.push(name); });
    console.log(names.slice(0, 10).join('\n'));
    process.exit(1);
  }
  const model = parse(bytes, { annotations: true, invisibleAnnotations: true });
  console.log('class ' + model.name + ' extends ' + model.superName
    + (model.interfaces.length ? ' implements ' + model.interfaces.join(',') : ''));
  if (model.annotations && model.annotations.length) {
    console.log('  ' + annotations(model.annotations).join('\n  '));
  }
  for (const field of model.fields || []) {
    console.log('  field ' + field.name + ':' + field.desc
      + ((field.annotations && field.annotations.length) ? '  ' + annotations(field.annotations).join(' ') : ''));
  }
  if (method === '--annotations') process.exit(0);

  for (const m of model.methods || []) {
    const key = m.name + m.desc;
    if (method && key !== method) continue;
    console.log('\n' + key + ((m.annotations && m.annotations.length) ? '  ' + annotations(m.annotations).join(' ') : ''));
    for (const insn of m.insns || []) {
      console.log('  ' + String(insn.pc).padStart(4) + ' ' + describe(insn));
    }
    for (const handler of m.handlers || []) {
      console.log('  catch [' + handler.startPc + ',' + handler.endPc + ') -> ' + handler.handlerPc
        + ' ' + (handler.catchType || 'any'));
    }
  }
})().catch(error => {
  console.log('disasm: ' + (error && error.stack || error));
  process.exit(1);
});
