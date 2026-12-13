/* The deploy, which is the one thing in this repository that can fail without any code being wrong.
 *
 * What happened: every `static.yml` run uploaded `_site` successfully and then said
 *
 *   Fetching artifact metadata for "github-pages" in this workflow run
 *   Found 0 artifact(s)
 *   Error: No artifacts named "github-pages" were found for this workflow run.
 *
 * which reads like a Pages outage and was two separate problems. The upload was on the deprecated
 * `upload-pages-artifact@v3` line, whose bundled uploader runs on a runtime the runners have moved
 * off; and the retry job re-ran only the *failed* jobs, so the retry re-ran the deploy without ever
 * re-running the upload — a second attempt with nothing to publish, failing identically, forever.
 *
 * These checks are about those two things staying fixed, because neither shows up in any other test:
 * the workflow only runs on `main`, and a broken one looks like GitHub being down.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
let pass = 0, fail = 0;
const failures = [];
const check = (label, cond, extra) => {
  if (cond) pass++;
  else { fail++; failures.push(label + (extra !== undefined ? ' — ' + extra : '')); }
};

const yml = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'static.yml'), 'utf8');

/* ---------- the versions ---------- */
const version = (action) => {
  const hit = new RegExp(action + '@v(\\d+)').exec(yml);
  return hit ? Number(hit[1]) : null;
};
const upload = version('actions/upload-pages-artifact');
const deploy = version('actions/deploy-pages');

check('the artifact uploader is pinned to a major version', upload !== null, upload);
check('and not the deprecated one: v3 bundles an uploader the runners have moved off',
  upload >= 4, 'upload-pages-artifact@v' + upload);
check('the deployer is v5 or later, to match it', deploy >= 5, 'deploy-pages@v' + deploy);

/* ---------- the retry cannot retry into the same wall ---------- */
check('a failed deploy is retried once', /github\.run_attempt < 2/.test(yml));
check('by re-running the whole run', /actions\/runs\/\$RUN_ID\/rerun"/.test(yml));
check('not just the failed jobs — the upload is in the job that succeeded',
  !/rerun-failed-jobs/.test(yml.split('retry:')[1] || ''),
  'rerun-failed-jobs is back in the retry job');

/* ---------- and the confusing error is answered before it happens ---------- */
const guard = yml.indexOf('Is the artifact actually there?');
const deployAt = yml.indexOf('Deploy to GitHub Pages');
check('there is a step that checks the artifact exists', guard > 0);
check('and it runs before the deploy', guard > 0 && deployAt > guard, `${guard} vs ${deployAt}`);
check('it asks this run for its own artifacts', /actions\/runs\/\$RUN_ID\/artifacts/.test(yml));
check('and fails with a message that names the upload', /no github-pages artifact/.test(yml));
/* `actions: write` is not only about writing: a job cannot be granted more than its workflow, so
   the retry job's own `actions: write` was capped to read and every rerun it asked for came back
   "Resource not accessible by integration". The workflow has to carry the write. */
check('the token may read this run\u2019s artifacts, or that step would 403',
  /^\s{2}actions: write$/m.test(yml), 'no actions: write in permissions');
check('and the retry job can actually re-run the run it names',
  /^\s{2}actions: write$/m.test(yml) && /gh api -X POST "repos\/\$REPO\/actions\/runs\/\$RUN_ID\/rerun"/.test(yml));

/* the publish that failed twice while its own guard could see the artifact it wanted */
const second = yml.indexOf('Deploy to GitHub Pages, once more');
check('a publish that cannot see its artifact gets a second ask', second > deployAt, `${second} vs ${deployAt}`);
check('and the second ask only runs when the first one failed',
  /Deploy to GitHub Pages, once more[\s\S]{0,200}if: failure\(\) && steps\.deployment\.outcome == 'failure'/.test(yml));

/* ---------- the site is still the shell, and still carries what the page loads ---------- */
check('checkout skips the game tree before staging',
  /sparse-checkout-cone-mode: false\s+sparse-checkout: \|\s+\/\*\s+!\/game\//.test(yml));
check('game/ stays out of the deploy', /--exclude 'game\/'/.test(yml));
check('the bundle the page asks for is built', /runtime\/bundle\.js -o out\/fabricjs\.bundle\.js/.test(yml));
check('the demo the page fetches is built', /page\/demo\.js/.test(yml));
check('the page is stamped, so a report says which build it is', /__BUILD__/.test(yml));

/* ---------- and the workflow is still parseable YAML, by indentation anyway ---------- */
check('no tabs crept in', !/\t/.test(yml));
check('the two jobs are deploy and retry', /^jobs:/m.test(yml) && /^\s{2}deploy:/m.test(yml) && /^\s{2}retry:/m.test(yml));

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
