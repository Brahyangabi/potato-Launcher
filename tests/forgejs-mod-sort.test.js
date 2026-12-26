/* Mod load order and the library-jar classpath: the three generic gaps a
 * library dependency exposed, each pinned where it was fixed.
 *
 *   1. a jar with no mod entry never reached the classpath (jar-launch test);
 *   2. runPhases built mods in list order — no dependency sort at all, so a
 *      library could construct after the mod that needs it;
 *   3. `mods[0].mainClass` aborted the WHOLE launch when the first entry was
 *      a library — which a dependency sort now legitimately puts first.
 *
 * The sorter is extracted from forge.js by source and unit-tested against the
 * shapes FML's ModSorter settles: `required-after:`/`after:` pull the named
 * mod ahead, `required-before:`/`before:` push it behind, the loader's own ids
 * never tie anything, and a required id missing from the launch is reported
 * instead of thrown (a throw here says nothing about WHICH id was absent). */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const forgeSrc = fs.readFileSync(path.join(ROOT, 'tools', 'forgejs', 'page', 'forge.js'), 'utf8');
const scriptSrc = fs.readFileSync(path.join(ROOT, 'script.js'), 'utf8');

let pass = 0;
const failures = [];
const check = (label, cond, extra) => {
  if (cond) pass += 1;
  else failures.push(label + (extra ? ' — ' + extra : ''));
};

/* ---- lift sortModsForLoad out of forge.js ---- */
const head = 'function sortModsForLoad(mods, jar, warn) {';
const start = forgeSrc.indexOf(head);
check('forge.js defines sortModsForLoad', start >= 0, String(start));
let sortModsForLoad = null;
if (start >= 0) {
  let depth = 0;
  let end = -1;
  for (let i = forgeSrc.indexOf('{', start); i < forgeSrc.length; i++) {
    if (forgeSrc[i] === '{') depth += 1;
    else if (forgeSrc[i] === '}') { depth -= 1; if (depth === 0) { end = i + 1; break; } }
  }
  check('the function source closes cleanly', end > start, String(end));
  if (end > start) {
    sortModsForLoad = new Function(forgeSrc.slice(start, end) + '\nreturn sortModsForLoad;')();
  }
}

/* a jar stand-in: classes.get(mainClass) → the @Mod annotation's values */
const jarWith = (depsByMainClass) => ({
  classes: {
    get: (mainClass) => (depsByMainClass[mainClass] === undefined ? null : {
      annotations: [{ type: 'net.minecraftforge.fml.common.Mod', values: { dependencies: depsByMainClass[mainClass] } }]
    })
  }
});
const ids = (list) => list.map(m => m.id || m.modid).join(',');

if (sortModsForLoad) {
  const run = (mods, deps, warn) => sortModsForLoad(mods, jarWith(deps), warn || (() => {}));

  /* stable for mods that do not name each other — the order the list gave them */
  const plain = [{ id: 'alpha', mainClass: 'A' }, { id: 'beta', mainClass: 'B' }, { id: 'gamma', mainClass: 'C' }];
  check('no dependencies keeps list order', ids(run(plain, {})) === 'alpha,beta,gamma', ids(run(plain, {})));

  /* required-after pulls the library ahead of the mod that needs it */
  const libFirst = run(
    [{ id: 'guimod', mainClass: 'G' }, { id: 'lib', mainClass: 'L' }],
    { G: 'required-after:lib@[1.0,)' });
  check('required-after loads the library first', ids(libFirst) === 'lib,guimod', ids(libFirst));

  /* plain after: with a version range, same direction */
  const afterRange = run(
    [{ id: 'guimod', mainClass: 'G' }, { id: 'lib', mainClass: 'L' }],
    { G: 'after:lib@[2.0,)' });
  check('after: with a version range still loads the library first', ids(afterRange) === 'lib,guimod', ids(afterRange));

  /* before: pushes the named mod later — the list had it backwards */
  const beforeFirst = run(
    [{ id: 'a', mainClass: 'A' }, { id: 'b', mainClass: 'B' }],
    { B: 'before:a' });
  check('before: reorders so the named mod loads first', ids(beforeFirst) === 'b,a', ids(beforeFirst));

  /* required-before: same direction, and it is required */
  const reqBefore = run(
    [{ id: 'a', mainClass: 'A' }, { id: 'b', mainClass: 'B' }],
    { B: 'required-before:a' });
  check('required-before: reorders the same way', ids(reqBefore) === 'b,a', ids(reqBefore));

  /* the loader's own ids never tie entries — every mod names Forge, and Forge
   * is not in the list; a required-after:Forge must not warn either */
  const warned = [];
  const withForge = run(
    [{ id: 'alpha', mainClass: 'A' }, { id: 'beta', mainClass: 'B' }],
    { A: 'required-after:Forge@[14.23,);after:fml;before:minecraft', B: 'after:Forge' },
    line => warned.push(line));
  check('Forge/fml/minecraft never reorder or warn',
    ids(withForge) === 'alpha,beta' && warned.length === 0,
    ids(withForge) + ' | ' + JSON.stringify(warned));

  /* a required id missing from the launch is reported, and the rest still sorts */
  const unmet = [];
  const missing = run(
    [{ id: 'guimod', mainClass: 'G' }, { id: 'other', mainClass: 'O' }],
    { G: 'required-after:absent;after:other' },
    line => unmet.push(line));
  check('an unmet required-after is reported as a line, not a throw',
    unmet.length === 1 && /absent/.test(unmet[0]) && /guimod/.test(unmet[0]),
    JSON.stringify(unmet));
  check('and the rest of the order still settles', ids(missing) === 'other,guimod', ids(missing));

  /* an unmet optional after: is silence — Forge ignores what is not there */
  const silent = [];
  run([{ id: 'alpha', mainClass: 'A' }], { A: 'after:absent' }, line => silent.push(line));
  check('an unmet optional after: says nothing', silent.length === 0, JSON.stringify(silent));

  /* a mod that names no @Mod class (library entries) reads no annotation and
   * never throws */
  const libOnly = run(
    [{ id: 'lib' }, { id: 'guimod', mainClass: 'G' }],
    { G: 'required-after:lib' });
  check('an entry without a mainClass still sorts', ids(libOnly) === 'lib,guimod', ids(libOnly));

  /* a cycle is broken deterministically and every mod survives */
  const cycWarn = [];
  const cyclic = run(
    [{ id: 'a', mainClass: 'A' }, { id: 'b', mainClass: 'B' }],
    { A: 'required-after:b', B: 'required-after:a' },
    line => cycWarn.push(line));
  check('a cycle reports itself and keeps both mods',
    ids(cyclic) === 'a,b' && cycWarn.some(w => /cycle/.test(w)),
    ids(cyclic) + ' | ' + JSON.stringify(cycWarn));

  /* two independent chains keep their relative order inside each chain */
  const chains = run(
    [{ id: 'm1', mainClass: 'M1' }, { id: 'l1', mainClass: 'L1' }, { id: 'm2', mainClass: 'M2' }, { id: 'l2', mainClass: 'L2' }],
    { M1: 'required-after:l1', M2: 'required-after:l2' });
  check('independent chains each pull their own library first',
    ids(chains) === 'l1,m1,l2,m2', ids(chains));
}

/* ---- the fixes in place, at their sites ---- */
check('runPhases sorts before it constructs',
  /mods = sortModsForLoad\(mods, jar, function \(line\) \{ noteDetail\('deps', line\); \}\);/.test(forgeSrc));
check('the primary-mod check no longer demands mods[0] have a main class',
  forgeSrc.includes('for (var pm = 0; pm < mods.length; pm++) if (mods[pm] && mods[pm].mainClass)')
  && forgeSrc.includes('if (!primary && mods.length)'));
check('a store jar without mods is attached to its jar row',
  scriptSrc.includes('if (carry) entry.jarData = carry;'));
check('the classpath build walks mods.jars before the mod entries',
  scriptSrc.indexOf('(mods.jars || []).forEach') > 0
  && scriptSrc.indexOf('(mods.jars || []).forEach') < scriptSrc.indexOf('(mods.list || []).forEach(m => {'));
check('the item-glitch early-out falls back when there is no world-events bridge',
  scriptSrc.includes('if ($empty === undefined) $empty = ju_AbstractCollection_isEmpty($p_191504_4_);'));
check('the page revision moved so no client keeps the old forge.js',
  scriptSrc.includes("const FORGEJS_PAGE_REVISION = '?v=248';"));

if (failures.length) {
  failures.forEach(f => console.log('  FAIL ' + f));
  console.log('\nmod order: ' + pass + ' passed, ' + failures.length + ' failed');
  process.exit(1);
}
console.log('mod order: ' + pass + ' passed, 0 failed');
