#!/usr/bin/env node
/* node tools/forgejs/resolve-jar.js <jar> <bundle> [--json] [--all]
 *
 * What this answers, for one jar against one client build:
 *
 *   - how many of its `net.minecraft` references resolve with a flat
 *     `owner#member` lookup (the old, wrong number)
 *   - how many resolve once inherited members are followed up the superclass
 *     chain (the real number)
 *   - which ones still do not, named, per class
 *
 * The bundle is the decompressed `eagler-js` payload of a client build; the
 * client's class table comes from its `$rt_metadata` arrays and its symbols
 * from its `function <Class>_<member>` declarations.
 */
const fs = require('fs');
const path = require('path');
const zip = require('../mod2efi/lib/zip');
const { parse } = require('../mod2efi/lib/classfile');
const { compat } = require('./bytes');
const { classTable } = require('./symbols/metadata');
const { createResolver, report, render } = require('./symbols/resolve');
const aliases = require('./symbols/aliases');

const args = process.argv.slice(2);
const positional = args.filter(a => !a.startsWith('--') && !/^\d+$/.test(a));
const [jarPath, bundlePath] = positional;
const mcpIndex = args.indexOf('--mcp');
const mcpDir = mcpIndex >= 0 ? args[mcpIndex + 1] : null;
if (!jarPath || !bundlePath) {
  console.error('usage: node tools/forgejs/resolve-jar.js <jar> <bundle> [--mcp <dir with methods.csv>] [--no-mcp] [--json] [--all]');
  process.exit(2);
}

/* srg -> deobf, from MCP's own CSVs: the jar is compiled against srg names
 * (`func_71410_x`), the client is compiled against deobf names (`getMinecraft`),
 * and nothing else can bridge the two without guessing.
 *
 * Without a table every `func_` reference reads as missing, which is a lie about
 * the code: most of a jar's net.minecraft references are in this client
 * under their deobf names. So the committed table is the default; --mcp overrides
 * it with CSVs on disk. */
function loadMcp(dir) {
  const map = new Map();
  if (!dir) {
    const bundled = path.join(__dirname, 'data', 'mcp-1.12.2.json');
    if (fs.existsSync(bundled)) {
      const srg = require('./symbols/srg');
      const table = srg.fromJson(fs.readFileSync(bundled, 'utf8'));
      return { map: table.renameMap(), source: 'bundled MCP stable_39/1.12.2 (' + table.size + ' names)' };
    }
    return { map, source: 'none' };
  }
  for (const f of ['methods.csv', 'fields.csv']) {
    const file = path.join(dir, f);
    if (!fs.existsSync(file)) continue;
    fs.readFileSync(file, 'utf8').split(/\r?\n/).slice(1).forEach(line => {
      const [srg, name] = line.split(',');
      if (srg && name && srg !== name) map.set(srg.trim(), name.trim());
    });
  }
  return { map, source: 'MCP CSVs from ' + dir + ' (' + map.size + ' names)' };
}
const mcp = loadMcp(mcpDir);
const rename = mcp.map;

const bundle = fs.readFileSync(bundlePath, 'utf8');
const started = Date.now();
const table = classTable(bundle);

const functions = new Set();
const fnRe = /function ([A-Za-z0-9_$]+)\(/g;
let m;
while ((m = fnRe.exec(bundle))) functions.add(m[1]);
const tableMs = Date.now() - started;

const files = zip.readAll(fs.readFileSync(jarPath));
const groups = [];
for (const name of files.keys()) {
  if (!name.endsWith('.class') || name.startsWith('META-INF/')) continue;
  const bytes = files.get(name);
  let cls;
  try {
    cls = parse(compat(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)), { annotations: true });
  } catch (e) {
    console.error('skip ' + name + ': ' + e.message);
    continue;
  }
  if (!cls || !cls.refs) continue;
  groups.push({ cls: cls.name.replace(/\//g, '.'), refs: cls.refs });
}

const resolver = createResolver({ table, functions, rename, aliases });

/* the old, inheritance-blind number, for the before/after */
let direct = 0;
let directTotal = 0;
const isMc = ref => /^net\.minecraft\./.test(ref) || /^net\/minecraft\//.test(ref);
for (const g of groups) {
  (g.refs.methods || []).filter(isMc).forEach(ref => {
    directTotal++;
    const hash = ref.indexOf('#');
    if (hash < 0) return;
    const owner = ref.slice(0, hash).replace(/\//g, '.');
    const member = ref.slice(hash + 1).split(' ')[0];
    const rec = table.byJava.get(owner);
    if (rec && functions.has(rec.js + '_' + (member === '<init>' ? '__init_' : member))) direct++;
  });
}

const filtered = groups.filter(g => (args.includes('--all') ? true
  : (g.refs.methods || []).some(isMc) || (g.refs.classes || []).some(isMc)));

const rep = report(resolver, groups);

/* a class is "clean" when the only things still open are not Minecraft's:
 * Forge API is the loader's job, JDK is the emitter's, the jar's own classes
 * are the jar's. */
const mcOpen = new Set();
for (const m of rep.missing) {
  if (/^net\.minecraft\./.test(String(m.ref).split('#')[0])) mcOpen.add(m.cls);
}
const mcClean = rep.perClass.length - mcOpen.size;

let mcResolved = 0;
let mcTotal = 0;
let mcMissing = [];
for (const g of groups) {
  (g.refs.methods || []).filter(isMc).forEach(ref => {
    mcTotal++;
    const r = resolver.resolve(ref, 'method');
    if (r.resolved) mcResolved++;
    else mcMissing.push({ cls: g.cls, ref, reason: r.reason });
  });
}

const pct = (a, b) => (b ? (100 * a / b).toFixed(1) : '0.0') + '%';

if (args.includes('--json')) {
  console.log(JSON.stringify({
    jar: path.basename(jarPath),
    bundle: path.basename(bundlePath),
    classes: table.total,
    namedClasses: table.named,
    functions: functions.size,
    minecraft: { total: mcTotal, direct, hierarchical: mcResolved, missing: mcMissing },
    totals: rep.totals,
    perClass: rep.perClass
  }, null, 2));
  process.exit(0);
}

console.log('jar     ' + path.basename(jarPath));
console.log('bundle  ' + path.basename(bundlePath) + '  (' + table.total + ' classes, '
  + table.named + ' named, ' + table.deobfClasses.size + ' from the deobf table, '
  + functions.size + ' functions, table in ' + tableMs + 'ms)');
console.log('mapping ' + mcp.source);
console.log('');
console.log('net.minecraft method references');
console.log('  flat owner#member      ' + direct + '/' + mcTotal + '  ' + pct(direct, mcTotal));
console.log('  with inheritance       ' + mcResolved + '/' + mcTotal + '  ' + pct(mcResolved, mcTotal));
console.log('');
console.log(render(rep, path.basename(jarPath)));
console.log('  classes with no open minecraft symbol: ' + mcClean + '/' + rep.perClass.length);
/* what is missing, split by who is responsible for it */
const byOwner = { minecraft: [], forge: [], jdk: [], other: [] };
for (const m of rep.missing) {
  const owner = String(m.ref).split('#')[0];
  if (/^net\.minecraft\./.test(owner)) byOwner.minecraft.push(m);
  else if (/^(net\.minecraftforge|cpw\.mods|net\.minecraftforge\.fml)/.test(owner)) byOwner.forge.push(m);
  else if (/^(java|javax|sun)\./.test(owner)) byOwner.jdk.push(m);
  else byOwner.other.push(m);
}
console.log('');
console.log('still open, by responsibility');
console.log('  minecraft (this port must fix)   ' + byOwner.minecraft.length);
console.log('  forge API (the loader provides) ' + byOwner.forge.length);
console.log('  JDK                             ' + byOwner.jdk.length);
console.log('  other / the jar itself          ' + byOwner.other.length);
if (byOwner.minecraft.length) {
  console.log('');
  console.log('unresolved net.minecraft references:');
  byOwner.minecraft.forEach(x => console.log('  ' + x.cls + ' -> ' + x.ref + '   [' + x.reason + ']'));
}
