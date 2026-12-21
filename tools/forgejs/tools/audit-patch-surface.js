'use strict';
const fs = require('fs'), path = require('path');
const REPO = path.resolve(__dirname, '../../..');
const PATCH_ROOT = process.argv[2] || '/tmp/MinecraftForge-1.12.x/patches/minecraft';
const PAYLOAD = process.argv[3] || '/tmp/forge-api-client.js';
const surface = fs.readFileSync(path.join(REPO, 'tools/forgejs/milestones/forge-patch-surface.txt'), 'utf8')
  .split('\n').filter(l => l && !l.startsWith('#'));
// Evidence-verified ports the signal rules cannot see (deobf/bridge rewrites).
// Entries must be exact: file + 1-based hunk + script.js evidence. Stale or
// redundant entries fail the run so this list can never silently inflate coverage.
const PORTED_PATH = path.join(REPO, 'tools/forgejs/audit-ported-hunks.json');
const portedEntries = fs.existsSync(PORTED_PATH)
  ? JSON.parse(fs.readFileSync(PORTED_PATH, 'utf8')).entries : [];
const portedMap = new Map();
for (const e of portedEntries) {
  const key = e.file + '#' + e.hunk;
  if (portedMap.has(key)) { console.error('audit-ported-hunks: DUPLICATE entry ' + key); process.exitCode = 1; }
  portedMap.set(key, e);
}
const portedUsed = new Set();
let portedHit = 0;
let corpus = fs.readFileSync(path.join(REPO, 'script.js'), 'utf8');
for (const d of ['tools/forgejs/forge', 'tools/forgejs/page']) {
  for (const f of fs.readdirSync(path.join(REPO, d))) if (f.endsWith('.js')) corpus += '\n' + fs.readFileSync(path.join(REPO, d, f), 'utf8');
}
const payload = fs.readFileSync(PAYLOAD, 'utf8').replace(/\r\n/g, '\n');
const both = corpus + '\n' + payload;
const IDENT = new Set((both.match(/[A-Za-z_][A-Za-z0-9_]{4,}/g) || []));
const DOTTED = new Set((both.match(/net\.minecraftforge\.[A-Za-z0-9.$]+/g) || []));
const norm = s => s.replace(/\s+/g, '');
const KEYWORDS = new Set(('public private protected static void return if else for while do new this super class interface ' +
  'import package extends implements boolean int float double long short char byte null true false final ' +
  'abstract synchronized volatile transient native throws throw try catch finally enum instanceof ' +
  'override default switch case break continue var let const function').split(' '));
function parse(text) {
  const out = []; let cur = null;
  for (const line of text.split('\n')) {
    if (line.startsWith('@@')) { cur = { add: [], del: [] }; out.push(cur); }
    else if (cur && line.startsWith('+') && !line.startsWith('+++')) cur.add.push(line.slice(1));
    else if (cur && line.startsWith('-') && !line.startsWith('---')) cur.del.push(line.slice(1));
  }
  return out;
}
function verdict(h) {
  // annotation/comment/blank-only adds are no-ops on the decoded payload
  if (h.add.length && h.add.every(l => /^\s*(@|\/\/|\/\*|\*|$)/.test(l))) {
    return { covered: true, why: 'annotation-only' };
  }
  // adds that merely restate a removed line (reformat) are no-ops
  if (h.add.length && h.del.length) {
    const delN = new Set(h.del.map(norm));
    const rest = h.add.filter(l => !delN.has(norm(l)) && l.trim());
    if (!rest.length) return { covered: true, why: 'reformat-only' };
    h = { add: rest, del: h.del };
  }
  if (!h.add.length) {
    // removal-only: imports/annotations are no-ops on the decoded payload
    const logic = h.del.filter(l => l.trim() && !/^\s*(import\s|@[\w.]+)/.test(l));
    if (!logic.length) return { covered: true, why: 'strip-only' };
    const fp = logic.map(norm).find(l => l.length >= 40);
    if (fp && payload.includes(fp)) return { covered: false, why: 'removed-line-still-in-base' };
    if (fp && !payload.includes(fp)) return { covered: true, why: 'removed-not-in-base' };
    // short logic removal: check a distinctive token still present
    const toks = (logic.join(' ').match(/[A-Za-z_][A-Za-z0-9_]{5,}/g) || [])
      .filter(w => !KEYWORDS.has(w) && !/^func_\d/.test(w) && !/^field_\d/.test(w) && !/^p_\d/.test(w));
    const still = toks.filter(w => IDENT.has(w));
    return still.length ? { covered: false, why: 'removed-still-present:' + still[0] } : { covered: true, why: 'no-residual' };
  }
  const addText = h.add.join('\n');
  const dotted = [...new Set(addText.match(/net\.minecraftforge\.[A-Za-z0-9.$]+/g) || [])];
  for (const d of dotted) if (DOTTED.has(d)) return { covered: true, why: 'dotted:' + d };
  const words = [...new Set(addText.match(/[A-Za-z_][A-Za-z0-9_]{4,}/g) || [])];
  const idents = words.filter(w => !KEYWORDS.has(w) && !/^func_\d/.test(w) && !/^field_\d/.test(w)
    && !/^p_\d/.test(w) && (/[A-Z]/.test(w.slice(1)) || w.length >= 8));
  for (const w of idents) if (IDENT.has(w)) return { covered: true, why: 'ident:' + w };
  const fpLine = h.add.map(norm).find(l => l.length >= 40);
  if (fpLine && payload.includes(fpLine)) return { covered: true, why: 'base-equiv' };
  return { covered: false, why: 'no-signal', idents: idents.slice(0, 6), dotted };
}
const fam = l => { const p = l.split('/'); return p.length >= 4 ? p[2] : (p[p.length-2] || 'root'); };
const rows = []; let hunkTot = 0, hunkHit = 0;
const validKeys = new Set();
for (const rel of surface) {
  const p = path.join(PATCH_ROOT, rel + '.patch');
  const text = fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '';
  const hs = parse(text);
  if (!hs.length) { rows.push({ rel, status: 'NO-HUNKS', hunks: 0 }); continue; }
  const vs = hs.map((h, i) => {
    validKeys.add(rel + '#' + (i + 1));
    const v = verdict(h);
    if (!v.covered) {
      const key = rel + '#' + (i + 1);
      const pe = portedMap.get(key);
      if (pe) { portedUsed.add(key); portedHit++; return { covered: true, why: 'ported: ' + pe.evidence }; }
    }
    return v;
  });
  const covered = vs.filter(v => v.covered).length;
  hunkTot += hs.length; hunkHit += covered;
  rows.push({ rel, status: covered === hs.length ? 'ALL' : covered === 0 ? 'NONE' : 'PART',
    hunks: hs.length, covered, misses: vs.filter(v => !v.covered) });
}
for (const key of portedMap.keys()) {
  if (!validKeys.has(key)) { console.error('audit-ported-hunks: STALE entry (no such file/hunk): ' + key); process.exitCode = 1; }
  else if (!portedUsed.has(key)) { console.error('audit-ported-hunks: REDUNDANT entry (hunk already signal-covered): ' + key); process.exitCode = 1; }
}
if (portedHit) {
  console.log(`ported-evidence hunks: ${portedHit} (see tools/forgejs/audit-ported-hunks.json)`);
  for (const e of portedEntries) if (portedUsed.has(e.file + '#' + e.hunk))
    console.log(`  ${e.file.replace('net/minecraft/', '')} #${e.hunk} [batch${e.batch}] ${e.evidence}`);
}
const all = rows.filter(r => r.status === 'ALL'), none = rows.filter(r => r.status === 'NONE'), part = rows.filter(r => r.status === 'PART');
console.log(`classes: ALL=${all.length} PART=${part.length} NONE=${none.length} / ${rows.length}`);
console.log(`hunks: ${hunkHit}/${hunkTot} = ${(100*hunkHit/hunkTot).toFixed(1)}% (signal ${hunkHit - portedHit} + ported ${portedHit})`);
console.log(`classes fully evidenced: ${(100*all.length/rows.length).toFixed(1)}%`);
const openHunks = rows.reduce((a, r) => a + (r.hunks - r.covered), 0);
console.log(`open hunk count: ${openHunks}`);
const byFam = {};
for (const r of [...part, ...none]) { const c = fam(r.rel); byFam[c] = (byFam[c] || 0) + (r.hunks - r.covered); }
console.log('open hunks by family:', JSON.stringify(byFam));
console.log('\n== NONE ==');
for (const r of none) console.log(`  ${r.rel} (${r.hunks}h) ${JSON.stringify(r.misses.map(m => m.why)).slice(0, 150)}`);
console.log('\n== PART open hunks ==');
for (const r of part) console.log(`  ${r.rel} ${r.covered}/${r.hunks} open=${JSON.stringify(r.misses.map(m => m.why)).slice(0, 200)}`);
fs.writeFileSync('/tmp/audit525-result.json', JSON.stringify(rows, null, 1));
