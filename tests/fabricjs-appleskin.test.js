/* AppleSkin, before a browser is involved.
 *
 * The question "does this mod run on that client" has two halves, and only one of them needs a
 * browser. A mixin whose target class the client never builds cannot be wrapped by any amount of
 * rendering, a fabric-api member the client does not serve cannot be called, and a handler whose
 * injection point the compiled method does not have is already lost — all of that is decided by
 * `loader/measure.js` from the jar, the name table and the sidecar, in about a second.
 *
 * This runs exactly that against the real AppleSkin jar in this repository, so a change to the
 * loader that would break AppleSkin fails here instead of in somebody's launch. The name table is
 * the demo's (tools/fabricjs/page/demo.js) rather than a build's: the mixin verdict does not depend
 * on it — targets are matched against the metadata the jar carries — and the demo keeps this test
 * runnable in a checkout with no 160 MB client in it.
 *
 * What it cannot see: whether the game boots. That is .github/workflows/fabricjs-play.yml.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
let pass = 0, fail = 0;
const failures = [];
const check = (label, cond, extra) => {
  if (cond) pass++;
  else { fail++; failures.push(label + (extra !== undefined ? ' — ' + extra : '')); }
};

const JAR = 'appleskin-fabric-mc26.2-3.0.10.jar';
const jarPath = path.join(ROOT, JAR);
check('the AppleSkin jar is in this checkout', fs.existsSync(jarPath), JAR);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fjappleskin-'));
const demo = require('../tools/fabricjs/page/demo');
demo.write(dir);

const report = execFileSync(process.execPath, [
  path.join(ROOT, 'tools/fabricjs/loader/measure.js'),
  '--names', path.join(dir, 'names.json'),
  '--spans', path.join(dir, 'spans.tsv'),
  jarPath
], { encoding: 'utf8' });

const line = pattern => {
  const hit = new RegExp(pattern, 'm').exec(report);
  return hit ? hit[0] : null;
};

/* ---------- it is read as a fabric mod, not as a zip of class files ---------- */
check('the jar is identified', /appleskin "AppleSkin" 3\.0\.10\+mc26\.2/.test(report), line('appleskin "AppleSkin".*'));
check('both entrypoints are found', /entrypoints: .*squeek\.appleskin\.AppleSkinCommon/.test(report),
  line('entrypoints: .*'));
check('the client-only entrypoints are named as not run on a client',
  /not run on a client: modmenu=/.test(report) && /rei_client=/.test(report));

/* ---------- the part that decides whether it can work at all ---------- */
check('every one of its mixins has a target the client can build',
  /mixins: \d+ of \d+ honourable, 0 out of reach/.test(report), line('mixins: .*'));
check('there are ten of them, and all ten are honourable', /mixins: 10 of 10 honourable/.test(report),
  line('mixins: .*'));
check('the HUD hooks inject at HEAD', /HudMixin#renderFoodPre Inject @HEAD -> net\.minecraft\.client\.gui\.Hud/.test(report),
  line('HudMixin#renderFoodPre.*'));
check('and the post hooks at RETURN', /HudMixin#renderFoodPost Inject @RETURN/.test(report));
check('the tooltip mixin is reachable too', /ItemStackMixin#getTooltipFromItem Inject @RETURN/.test(report));

/* ---------- and what it asks fabric for ---------- */
check('no fabric member it needs is refused', /fabric api: \d+ members named — .* 0 refused/.test(report),
  line('fabric api: .*'));
check('the loader and the event bus are both served',
  /served\s+net\.fabricmc\.loader\.api\.FabricLoader#getInstance/.test(report) &&
  /served\s+net\.fabricmc\.fabric\.api\.event\.Event#register /.test(report));

/* ---------- what is left is a table nobody filled in, not a refusal ----------
 *
 * The demo's name table has no classes at all, so every class the jar names comes back unresolved.
 * That is the distinction this file exists to keep straight: `unresolved` means "this table cannot
 * answer", `refused` means "the client will not serve it", and only the second one decides whether
 * a mod can load. AppleSkin's mixins stand either way, because a mixin target is matched against the
 * metadata the jar carries and only its *body* needs the table at run time. */
check('the classes it cannot resolve are listed by name rather than hidden',
  /unresolved: \d+ classes/.test(report) &&
  /^\s+class com\.mojang\.blaze3d\.platform\.InputConstants$/m.test(report), line('unresolved: .*'));
check('unresolved is not refused, and the ten mixins above still stand',
  /0 out of reach/.test(report) && /0 refused/.test(report));

console.log('');
if (fail) {
  console.log('FAILURES');
  failures.forEach(f => console.log('  ✗ ' + f));
  console.log('');
  console.log(fail + ' failed, ' + pass + ' passed');
  process.exit(1);
}
console.log('ALL PASS');
console.log('');
console.log(pass + ' checks passed, 0 failed');
