#!/usr/bin/env node
/* Rebuild the spliced client text exactly the way __forgejsSplice does for
 * id="eagler-js-0" in script.js: the four forgeJs*CallSites passes over the
 * decoded payload, then the epilogue inserted at lastIndexOf('}))').
 *
 * Usage: node tools/agent/build-worker.js [payload] [outfile]
 *   payload  defaults to /tmp/forge-api-client.js (see extract-payload.js)
 *   outfile  defaults to /tmp/worker-new.js (~60 MB, regenerable — never
 *            commit it; sanity band 60.18–60.20 MB, grows with patches)
 *
 * The call-site functions are lifted out of script.js the same way
 * tests/forgejs-instance.test.js does (ASSET SOURCE .. MOD COMPATIBILITY
 * WARNING), so this always runs the file the browser loads, not a copy.
 */
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const script = fs.readFileSync(path.join(ROOT, 'script.js'), 'utf8');
const start = script.indexOf('// ===== ASSET SOURCE');
const end = script.indexOf('// ===== MOD COMPATIBILITY WARNING');
if (!(start >= 0 && end > start)) throw new Error('script.js markers missing');

const sandbox = {
  console, encodeURIComponent, URL, JSON,
  location: { href: 'x' },
  localStorage: { getItem: () => null, setItem() {} },
  setTimeout, clearTimeout
};
vm.createContext(sandbox);
const api = vm.runInContext(script.slice(start, end) +
  '\n;({forgeJsGuiCallSites,forgeJsWorldCallSites,forgeJsEntityCallSites,forgeJsBlockCallSites})',
  sandbox);

const payload = fs.readFileSync(process.argv[2] || '/tmp/forge-api-client.js', 'utf8');
let t = payload;
t = api.forgeJsGuiCallSites(t);
t = api.forgeJsWorldCallSites(t);
t = api.forgeJsEntityCallSites(t);
t = api.forgeJsBlockCallSites(t);

const epi = fs.readFileSync(path.join(ROOT, 'tools/forgejs/page/epilogue.js'), 'utf8');
let k = t.lastIndexOf('}))');
if (k < 0) k = t.length;
t = t.slice(0, k) + '\n' + epi + '\n' + t.slice(k);

const out = process.argv[3] || '/tmp/worker-new.js';
fs.writeFileSync(out, t);
console.log('worker bytes:', Buffer.byteLength(t), '->', out);
