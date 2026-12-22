/* crash #8 class guard: every value-position bridge call in script.js must
 * degrade safely when the bridge is absent. The integrated-server worker has
 * no world/block/entity event install (see the batch17 comment in script.js),
 * so `forgejs*Bridge()?.hook(...)` yields undefined there — a value slot
 * assigned from such a call MUST carry an `=== undefined` / `!== undefined` /
 * `??` fallback to the vanilla result, a `!== false` veto (absent = allowed
 * = vanilla), or be on the reviewed truthiness list
 * where undefined already means "do nothing extra" (vanilla parity).
 *
 * Without this, BlockDynamicLiquid.updateTick's FluidPlaceBlockEvent stone
 * path passed undefined into World.setBlockState and crashed the server
 * worker with `Cannot read properties of undefined (reading '$block')`.
 */
'use strict';
const fs = require('fs');
const path = require('path');

const src = fs.readFileSync(path.join(__dirname, '..', 'script.js'), 'utf8');

/* Assignments whose unguarded truthiness semantics are correct:
 *   $soundMod        — absent -> vanilla sound plays (=== null cancels)
 *   $canUpdate       — absent -> vanilla `if (!$i3) return;` behavior
 *   var $empty       — absent -> falsy -> not-empty -> vanilla continues
 *   var $harvest     — absent -> falsy -> vanilla quantityDropped path
 *   $silkDrops       — absent -> falsy -> default [$itemstack] list
 *   var $portalCanceled — absent -> falsy -> portalOk = true (vanilla)
 *   $nn              — absent -> falsy -> neighbor notify proceeds (vanilla)
 *   $tmp             — TeaVM scratch slot; every consumer tests it explicitly
 *                      (verified by sweep: === -1 / typeof number / && $tmp.canceled).
 *                      Exception: nmw_World_func_191504_a case 13 feeds $tmp
 *                      into isEmpty semantics, where undefined would mean
 *                      "not empty" — it carries an explicit === undefined
 *                      fallback (pinned below; item-glitch root cause).
 */
const ALLOW = new Set([
  'var $soundMod', 'var $canUpdate', 'var $empty', 'var $harvest', '$silkDrops',
  'var $portalCanceled', '$nn', '$tmp',
]);

const ASSIGN = /((?:var )?[$\w]+) = (?:forgejs\w+Bridge\(\)\?\.|' \+ bridge \+ '\?\.)[\w$]+\(/g;
const GUARD = /=== undefined|!== undefined|\?\?|!== false|=== false/;

let checked = 0;
const failures = [];
let m;
while ((m = ASSIGN.exec(src)) !== null) {
  const target = m[1];
  const line = src.slice(0, m.index).split('\n').length;
  checked += 1;
  if (ALLOW.has(target)) continue;
  const window = src.slice(m.index, m.index + 700);
  if (GUARD.test(window)) continue;
  failures.push(`script.js:${line} — '${target}' assigned from bridge call with no undefined fallback`);
}

/* The two reviewed fixes must stay in place. */
const mustExist = [
  "if ($rand === undefined)\\n                    $rand = nmi_Blocks_STONE.$defaultBlockState;",
  "if ($grow === undefined)\\n                $grow = var$6;",
  "if ($tmp === undefined) $tmp = ju_AbstractCollection_isEmpty($p_191504_4_);",
  "if (!$empty) return 1;",
];
for (const s of mustExist) {
  if (!src.includes(s)) failures.push(`missing crash-#8 fallback: ${s.slice(0, 60)}...`);
}

console.log(`bridge-fallback: ${checked} value-position bridge assignments checked`);
if (failures.length) {
  for (const f of failures) console.error('FAIL: ' + f);
  process.exit(1);
}
console.log(`bridge-fallback: all guarded or allowlisted (${checked} ok)`);
