'use strict';
const fs = require('node:fs');
const path = require('node:path');
const ledger = path.resolve(__dirname, '../milestones');
// The existing baseline through 40% is documented as aggregate counts, not
// a per-file inventory. Validate each subsequent listed delta independently.
const BASELINE = 278;
const upstream = process.argv[2];
if (!upstream) throw new Error('Usage: node tools/forgejs/tools/audit-coverage.js <Forge 1.12.x checkout>');
const root = path.resolve(upstream, 'src/main/java/net/minecraftforge');
function javaFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const absolute = path.join(dir, entry.name);
    return entry.isDirectory() ? javaFiles(absolute) : entry.name.endsWith('.java') ? [path.relative(root, absolute).split(path.sep).join('/')] : [];
  });
}
const files = new Set(javaFiles(root));
const counted = new Set();
for (const name of fs.readdirSync(ledger).filter(name => /^\d+-percent(?:-progress)?\.txt$/.test(name)).sort((a, b) => parseInt(a) - parseInt(b))) {
  const paths = fs.readFileSync(path.join(ledger, name), 'utf8').trim().split(/\r?\n/);
  for (const entry of paths) {
    if (!files.has(entry)) throw new Error(`${name}: no upstream file ${entry}`);
    if (counted.has(entry)) throw new Error(`${name}: duplicate milestone entry ${entry}`);
    counted.add(entry);
  }
  console.log(`${name}: +${paths.length}`);
}
const total = BASELINE + counted.size;
console.log(`${BASELINE} historical baseline + ${counted.size} unique listed files = ${total}/${files.size} (${(100 * total / files.size).toFixed(1)}%)`);
