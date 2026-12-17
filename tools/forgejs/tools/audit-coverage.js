'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { getPackageContract } = require('../forge/package-contracts');
const ledger = path.resolve(__dirname, '../milestones');
const BASELINE = 278;

function javaFiles(dir, root = dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const absolute = path.join(dir, entry.name);
    return entry.isDirectory() ? javaFiles(absolute, root) : entry.name.endsWith('.java') ? [path.relative(root, absolute).split(path.sep).join('/')] : [];
  });
}

function auditCoverage(upstream, { inventory = ledger, historicalTotal = BASELINE } = {}) {
  const root = path.resolve(upstream, 'src/main/java/net/minecraftforge');
  const files = new Set(javaFiles(root));
  const counted = new Set(), batches = [];
  function addInventory(name) {
    const entries = fs.readFileSync(path.join(inventory, name), 'utf8').trim().split(/\r?\n/).filter(Boolean);
    for (const entry of entries) {
      if (!files.has(entry)) throw new Error(`${name}: no upstream file ${entry}`);
      if (counted.has(entry)) throw new Error(`${name}: duplicate milestone entry ${entry}`);
      if (entry.endsWith('/package-info.java')) {
        const pkg = 'net.minecraftforge.' + entry.slice(0, -'/package-info.java'.length).replaceAll('/', '.');
        const contract = getPackageContract(pkg);
        const source = fs.readFileSync(path.join(root, entry), 'utf8');
        const declared = /^package\s+([\w.]+)\s*;/m.exec(source);
        const annotations = declared ? source.slice(0, declared.index) : '';
        if (!contract || declared?.[1] !== pkg ||
            !/^\s*@(?:javax\.annotation\.)?ParametersAreNonnullByDefault\b/m.test(annotations) ||
            !/^\s*@(?:mcp\.)?MethodsReturnNonnullByDefault\b/m.test(annotations)) {
          throw new Error(`${name}: upstream package contract mismatch for ${entry}`);
        }
      }
      counted.add(entry);
    }
    return entries.length;
  }
  const names = fs.readdirSync(inventory);
  const namedBaseline = names.includes('historical-baseline.txt') ? addInventory('historical-baseline.txt') : 0;
  if (namedBaseline > historicalTotal) throw new Error('Named baseline exceeds historical total');
  const evidenceFile = 'historical-baseline-evidence.tsv';
  if (names.includes(evidenceFile)) {
    const [header, ...rows] = fs.readFileSync(path.join(inventory, evidenceFile), 'utf8').trim().split(/\r?\n/);
    if (header !== 'upstreamPath\treference') throw new Error(`${evidenceFile}: invalid header`);
    const matched = new Set();
    for (const row of rows) {
      const [file, reference, extra] = row.split('\t');
      if (!counted.has(file) || matched.has(file) || extra !== undefined || !/^[a-f0-9]{7,40}:tools\/forgejs\/.+$/.test(reference ?? '')) {
        throw new Error(`${evidenceFile}: invalid or duplicate reference for ${file}`);
      }
      matched.add(file);
    }
    if (matched.size !== namedBaseline) throw new Error(`${evidenceFile}: missing historical references`);
  }
  for (const name of names.filter(name => /^\d+-percent(?:-progress)?\.txt$/.test(name)).sort((a,b) => parseInt(a) - parseInt(b))) {
    batches.push({ name, count: addInventory(name) });
  }
  const unmapped = [...files].filter(file => !counted.has(file)).sort();
  const unnamed = historicalTotal - namedBaseline;
  const estimate = unnamed + counted.size;
  return { namedBaseline, named: counted.size, unnamed, estimate, upstreamFiles: files.size, batches, unmapped,
    complete: unnamed === 0 && unmapped.length === 0 };
}

if (require.main === module) {
  const [upstream, ...flags] = process.argv.slice(2);
  const supported = ['--list-unmapped', '--require-complete'];
  if (!upstream || flags.some(flag => !supported.includes(flag))) {
    throw new Error('Usage: node tools/forgejs/tools/audit-coverage.js <Forge 1.12.x checkout> [--list-unmapped] [--require-complete]');
  }
  const result = auditCoverage(upstream);
  for (const { name, count } of result.batches) console.log(`${name}: +${count}`);
  console.log(`${result.namedBaseline} of ${BASELINE} historical baseline paths named`);
  const share = (100 * result.estimate / result.upstreamFiles).toFixed(1);
  const total = `${result.estimate}/${result.upstreamFiles} (${share}%)`;
  if (result.unnamed) console.log(`${result.unnamed} unnamed historical + ${result.named} unique named files = ${total} estimated`);
  else console.log(`${result.named} unique named files = ${total} inventoried`);
  if (flags.includes('--list-unmapped')) {
    const caveat = result.unnamed ? ' (includes unnamed historical counterparts)' : '';
    console.log(`${result.unmapped.length} unmapped paths${caveat}:`);
    for (const file of result.unmapped) console.log(file);
  }
  if (flags.includes('--require-complete') && !result.complete) {
    console.error(`Full inventory not verified: ${result.unmapped.length} upstream paths unmapped; ${result.unnamed} historical entries unnamed.`);
    process.exitCode = 1;
  }
}
module.exports = { auditCoverage };
