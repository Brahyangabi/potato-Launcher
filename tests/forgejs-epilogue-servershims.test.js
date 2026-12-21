#!/usr/bin/env node
/**
 * The server shims run inside the integrated worker, where the three failure
 * modes this suite exists for have each shipped at least once:
 *
 *   1. payload-style bodies referencing `$this` while attached as prototype
 *      methods (crash: "$this is not defined" during WorldServer.tick);
 *   2. calling a payload helper that only exists in a name table, never as a
 *      function (crash: "nmei_EntityMinecart_getType is not defined" on the
 *      first cart tick);
 *   3. touching `window` from a shim or its catch handler (the worker has no
 *      window; the ReferenceError fires on the first block harvest).
 *
 * typeof probes cannot see any of these — they only prove installation. This
 * test reads the real payload and asserts the region's references resolve.
 */
'use strict';

const fs = require('fs');
const path = require('path');

let pass = 0;
const failures = [];
const check = (label, cond, extra) => {
  if (cond) { pass += 1; console.log('  ok   ' + label); }
  else { failures.push(label + (extra !== undefined ? ' — ' + extra : '')); console.log('  FAIL ' + label + (extra !== undefined ? ' — ' + extra : '')); }
};

/* ---------- decode the payload exactly as the page does ---------- */

function decodePayload() {
  const html = fs.readFileSync(path.join(__dirname, '..', 'game', '1.12.2', 'index.html'), 'utf8');
  const s0 = html.indexOf('<script>');
  const s1 = html.indexOf('</script>', s0);
  const decoderSrc = html.slice(s0 + 8, s1);
  const p0 = html.indexOf('<script type="text/plain" id="eagler-js-0">');
  if (p0 < 0) throw new Error('payload tag not found');
  const p1 = html.indexOf('</script>', p0);
  const payloadText = html.slice(p0 + '<script type="text/plain" id="eagler-js-0">'.length, p1);
  const documentStub = { getElementById: () => ({ textContent: payloadText, remove() {} }) };
  const decode = new Function('document', 'TextDecoder', decoderSrc + '\nreturn eaglerDecode("eagler-js-0", 3220769);');
  return new TextDecoder('utf-8', { ignoreBOM: true }).decode(decode(documentStub, TextDecoder));
}

const payload = decodePayload();

/* ---------- global bindings the payload actually declares ---------- */

const globals = new Set();
for (const m of payload.matchAll(/^    function (\$?[\w$]+)\(/gm)) globals.add(m[1]);
for (const m of payload.matchAll(/^    var ([\w$]+)/gm)) globals.add(m[1]);
for (const m of payload.matchAll(/^    var [^;\n]*?, ([\w$]+)\s*=/gm)) globals.add(m[1]);
for (const m of payload.matchAll(/^    ([a-z][\w$]*) = /gm)) globals.add(m[1]);
for (const m of payload.matchAll(/function (\$rt_[\w$]+)\(/g)) globals.add(m[1]);

/* ---------- the epilogue and its server-shim region ---------- */

const epiloguePath = process.env.EPILOGUE_PATH || path.join(__dirname, '..', 'tools', 'forgejs', 'page', 'epilogue.js');
const epilogue = fs.readFileSync(epiloguePath, 'utf8');
const lines = epilogue.split('\n');

const regionStart = lines.findIndex(l => l.includes('function installForgeServerShims'));
check('installForgeServerShims is defined', regionStart >= 0);
let depth = 0, started = false, regionEnd = -1;
for (let i = regionStart; i < lines.length; i++) {
  depth += (lines[i].match(/\{/g) || []).length - (lines[i].match(/\}/g) || []).length;
  if (lines[i].includes('{')) started = true;
  if (started && depth <= 0) { regionEnd = i; break; }
}
check('server-shim region closes', regionEnd > regionStart, 'start=' + regionStart);

const region = lines.slice(regionStart, regionEnd + 1);

/* window check must come AFTER the region so the worker installs before return */
const windowCheck = lines.findIndex(l => l.includes("typeof window === 'undefined'"));
check('worker window check follows the region', windowCheck > regionEnd, 'windowCheck=' + windowCheck + ' regionEnd=' + regionEnd);

/* ---------- 1: undeclared $this in prototype-method bodies ---------- */

{
  const bad = [];
  const defPat = /([\w$]+)\.prototype\.(\$\w+) = function \(([^)]*)\)/;
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(defPat);
    if (!m || !lines[i].trimEnd().endsWith('{')) continue;
    const params = m[3].split(',').map(s => s.trim());
    let d = (lines[i].match(/\{/g) || []).length - (lines[i].match(/\}/g) || []).length;
    const body = [];
    let j = i + 1;
    for (; j < lines.length && d > 0; j++) {
      d += (lines[j].match(/\{/g) || []).length - (lines[j].match(/\}/g) || []).length;
      body.push(lines[j]);
    }
    const text = body.join('\n');
    if (!/(?<![\w$])\$this(?![\w$])/.test(text)) continue;
    if (params.includes('$this')) continue;
    if (/var\s+[^=;]*\$this\b/.test(text)) continue;
    bad.push(m[1] + '.prototype.' + m[2] + ' @' + (i + 1));
    i = j;
  }
  check('no prototype method reads an undeclared $this', bad.length === 0, bad.join(', '));
}

/* ---------- 2: region payload references resolve to real bindings ---------- */

{
  const missing = [];
  const commentish = /^\s*(\/\*|\*|\/\/)/;
  for (let i = 0; i < region.length; i++) {
    const line = region[i];
    if (commentish.test(line)) continue;
    for (const m of line.matchAll(/(?<![\w$])((?:n[a-z]{1,7}|jl|ju|jc|jv)_[A-Za-z0-9_$]+|\$rt_[\w$]+)(?![\w$])/g)) {
      const name = m[1];
      if (globals.has(name)) continue;
      if (line.includes("typeof " + name)) continue; // optional-binding guard
      if (line.includes("'" + name + "'") || line.includes('"' + name + '"')) continue; // string table lookup
      missing.push(name + ' @' + (regionStart + i + 1));
    }
  }
  check('every region payload reference has a binding', missing.length === 0, missing.join(', '));
}

/* ---------- 3: no bare browser globals in the region (worker has none) ---------- */

{
  const bad = [];
  const commentish = /^\s*(\/\*|\*|\/\/)/;
  for (let i = 0; i < region.length; i++) {
    const line = region[i];
    if (commentish.test(line)) continue;
    for (const g of ['window', 'document', 'localStorage', 'navigator', 'requestAnimationFrame']) {
      const re = new RegExp('(?<![\\w$.' + '])' + g + '\\b');
      if (re.test(line) && !line.includes('typeof ' + g)) {
        bad.push(g + ' @' + (regionStart + i + 1));
      }
    }
  }
  check('region never touches browser globals unguarded', bad.length === 0, bad.join(', '));
}

/* ---------- 4: crash-5 call sites use the virtual method ---------- */

{
  const canBeRidden = region.find(l => l.includes('$canBeRidden = function'));
  const isPowered = region.find(l => l.includes('$isPoweredCart = function'));
  const body = region.slice(region.indexOf(canBeRidden), region.indexOf(isPowered) + 1).join('\n');
  check('$canBeRidden dispatches via $getType0', canBeRidden !== undefined && body.includes('this.$getType0()'));
  check('$canBeRidden no longer calls the name-table-only helper',
    canBeRidden !== undefined && !/nmei_EntityMinecart_getType\(this\)/.test(body));
}

/* ---------- 5: crash-7 isReplaceableOreGen dispatches the payload's keys ---------- */

/* The default target test used $apply, but this payload numbers interface
 * dispatch keys per interface: guava Predicate is $apply2 (BlockMatcher's
 * metadata registers "$apply2"), Function $apply, juf Predicate $test.
 * Executing the extracted function against each shape pins the dispatch —
 * the old body threw "$target.$apply is not a function" on a BlockMatcher. */
{
  const src = epilogue.match(/nmb_Block\.prototype\.\$isReplaceableOreGen = (function \([^)]*\) \{[\s\S]*?\n  \});/);
  check('isReplaceableOreGen source is extractable', !!src);
  if (src) {
    const fn = eval('(' + src[1] + ')');
    const call = (target, state) => {
      try { return fn(state === undefined ? { $block: 'STATE' } : state, null, null, target); }
      catch (e) { return 'THREW: ' + e.message; }
    };
    const applyMatch = payload.match(/function nmbsp_BlockMatcher_apply\(\$this, var\$1\) \{[^}]*\}/);
    check('payload BlockMatcher.apply is extractable', !!applyMatch);
    if (applyMatch) {
      const apply = eval('(' + applyMatch[0].replace('function nmbsp_BlockMatcher_apply', 'function') + ')');
      const stoneBlock = { $id: 'stone' };
      const state = { $block: stoneBlock };
      const matcher = { $block12: stoneBlock };
      // exactly what $rt_wrapFunction1 builds and $rt_metadata installs
      matcher.$apply2 = function (s) { return apply(this, s); };
      const hit = call(matcher, state);
      check('BlockMatcher-shaped target matches its block', hit === true, String(hit));
      matcher.$block12 = { $id: 'other' };
      const miss = call(matcher, state);
      check('BlockMatcher-shaped target rejects other blocks', miss === false, String(miss));
    }
    check('Function-keyed target ($apply) dispatches', call({ $apply: () => 1 }) === true);
    check('juf-keyed target ($test) dispatches', call({ $test: () => 1 }) === true);
    check('raw function target dispatches', call(() => 1) === true);
    check('null target reads false', call(null) === false);
    const unknown = call({});
    check('unknown-shape target reads false without throwing', unknown === false, String(unknown));
  }
}

/* ---------- result ---------- */

if (failures.length) {
  console.log('\nepilogue server shims: ' + pass + ' passed, ' + failures.length + ' failed');
  process.exit(1);
}
console.log('\nepilogue server shims: ' + pass + ' passed, 0 failed');
