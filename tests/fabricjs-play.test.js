/* The headless run, without the browser.
 *
 * `tools/fabricjs/page/play.js` has two halves: the driver (which needs Chromium and a real client)
 * and the judgements — what a step means, and whether a run counts as a failure. The second half is
 * the one that decides whether a red workflow means "the mod threw" or "the page said nothing", so
 * it is tested here. The static server next to it is tested for real, because it is forty lines and
 * three of them are the difference between serving a checkout and serving /etc/passwd.
 */
const fs = require('fs');
const path = require('path');
const net = require('net');
const http = require('http');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
let pass = 0, fail = 0;
const failures = [];
const check = (label, cond, extra) => {
  if (cond) pass++;
  else { fail++; failures.push(label + (extra !== undefined ? ' — ' + extra : '')); }
};

const play = require('../tools/fabricjs/page/play');

/* ---------- steps ---------- */
const steps = play.parseSteps(['wait:5000', 'click:200,120', 'press:Enter', 'shot:menu']);
check('a wait is milliseconds', steps[0].kind === 'wait' && steps[0].ms === 5000);
check('a click is two numbers', steps[1].kind === 'click' && steps[1].x === 200 && steps[1].y === 120);
check('a press is a key', steps[2].kind === 'press' && steps[2].key === 'Enter');
check('a shot is a name', steps[3].kind === 'shot' && steps[3].name === 'menu');
check('steps stay in the order they were given',
  steps.map(s => s.kind).join(',') === 'wait,click,press,shot');
let threw = null;
try { play.parseSteps(['jump']); } catch (e) { threw = e; }
check('an unknown step is an error, not a silently ignored argument',
  !!threw && /unknown step "jump"/.test(threw.message), threw && threw.message);
check('no steps is no steps', play.parseSteps([]).length === 0 && play.parseSteps(undefined).length === 0);

/* ---------- pass or fail ---------- */
const good = { verdict: 'AppleSkin is in the client. Hooked 2 call sites, wrapped 0 methods. Nothing was refused.',
  result: { refused: [], patchErrors: [] }, errors: [] };
check('a clean run is a pass', play.classify(good).ok, play.classify(good).problems.join('; '));

check('an uncaught browser error is a failure',
  !play.classify({ ...good, errors: ['Cannot read properties of undefined'] }).ok);
check('a refusal is a failure', !play.classify({ ...good, result: { refused: [{}, {}], patchErrors: [] } }).ok &&
  /refused 2/.test(play.classify({ ...good, result: { refused: [{}, {}], patchErrors: [] } }).problems.join()));
check('a patch that threw is a failure',
  !play.classify({ ...good, result: { refused: [], patchErrors: [{}] } }).ok);
check('an entrypoint that threw is a failure',
  !play.classify({ ...good, result: { refused: [], patchErrors: [], startError: new Error('boom') } }).ok);
check('a frame error is a failure',
  !play.classify({ ...good, frameErrors: [{ message: 'missing ) after argument list' }] }).ok);
check('the page throwing is a failure', !play.classify({ ...good, error: 'folder has no classes.js' }).ok);
check('a page that said nothing is a failure, not a pass',
  !play.classify({ result: null, errors: [] }).ok);

const said = play.summarise({ verdict: 'loaded', result: { summary: 'loaded', refused: [] }, seconds: 12.34, shots: ['a'], console: ['b'] });
check('the summary line repeats the verdict', /verdict {2}loaded/.test(said));
check('and says how long it took and what it kept', /12\.3s, 1 screenshot\(s\), 1 console line/.test(said), said);
check('and ends with a status a human can read at the top of a log', /status {3}(OK|FAILED)/.test(said));

/* ---------- the driver loads without a browser ---------- */
check('requiring the driver does not need playwright', typeof play.parseSteps === 'function');
check('and running it without --jar says so instead of launching', /--jar is required/.test(
  fs.readFileSync(path.join(ROOT, 'tools/fabricjs/page/play.js'), 'utf8')));

/* ---------- the server, for real ---------- */
const SERVE = path.join(ROOT, 'tools/fabricjs/page/serve.js');
const TMP = fs.mkdtempSync(path.join(require('os').tmpdir(), 'fjserve-'));
fs.writeFileSync(path.join(TMP, 'index.html'), '<!doctype html><title>served</title>');
fs.writeFileSync(path.join(TMP, 'client.epk'), Buffer.from([1, 2, 3, 4]));
fs.mkdirSync(path.join(TMP, 'out'));
fs.writeFileSync(path.join(TMP, 'out', 'fabricjs.bundle.js'), 'var x = 1;');

const freePort = () => new Promise(resolve => {
  const probe = net.createServer();
  probe.listen(0, '127.0.0.1', () => {
    const { port } = probe.address();
    probe.close(() => resolve(port));
  });
});

const get = (url, method) => new Promise((resolve, reject) => {
  const request = http.request(url, { method: method || 'GET' }, response => {
    const chunks = [];
    response.on('data', c => chunks.push(c));
    response.on('end', () => resolve({ status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks) }));
  });
  request.on('error', reject);
  request.end();
});

(async () => {
  const port = await freePort();
  const server = spawn(process.execPath, [SERVE, '--root', TMP, '--port', String(port), '--quiet'], { stdio: ['ignore', 'pipe', 'pipe'] });
  const ready = await new Promise(resolve => {
    let seen = '';
    const timer = setTimeout(() => resolve(false), 10000);
    server.stdout.on('data', chunk => {
      seen += chunk;
      if (seen.includes('READY')) { clearTimeout(timer); resolve(true); }
    });
  });
  check('the server says when it is ready', ready);

  const at = p => 'http://127.0.0.1:' + port + p;

  const root = await get(at('/'));
  check('a directory root serves index.html', root.status === 200 && root.body.toString().includes('served'));
  check('and as html', /text\/html/.test(root.headers['content-type']), root.headers['content-type']);

  const bundle = await get(at('/out/fabricjs.bundle.js'));
  check('a bundle is served as javascript', bundle.status === 200 && /javascript/.test(bundle.headers['content-type']),
    bundle.headers['content-type']);
  check('a no-store header, because a build reuses the same name', /no-store/.test(bundle.headers['cache-control'] || ''));

  const pack = await get(at('/client.epk'));
  check('a pack is served as bytes, not as text',
    pack.status === 200 && /octet-stream/.test(pack.headers['content-type']) && pack.body.length === 4);

  const missing = await get(at('/nope.js'));
  check('a missing file is a 404 that says the path', missing.status === 404 && missing.body.toString().includes('/nope.js'));

  const escape = await get(at('/../../etc/passwd'));
  check('a path out of the root is refused', escape.status === 403 || escape.status === 404, escape.status);

  const encoded = await get(at('/%2e%2e%2f%2e%2e%2fetc%2fpasswd'));
  check('and so is one that tries to hide', encoded.status === 403 || encoded.status === 404, encoded.status);

  server.kill('SIGTERM');
  await new Promise(r => setTimeout(r, 200));

  /* ---------- the splice, compiled ---------- */
  {
    const { execFileSync } = require('child_process');
    const os = require('os');
    const demo = require('../tools/fabricjs/page/demo');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fjsplice-'));
    demo.write(dir);
    const said = execFileSync(process.execPath, [
      path.join(ROOT, 'tools/fabricjs/page/splice-check.js'),
      '--client', path.join(dir, 'client'),
      '--names', path.join(dir, 'names.json'),
      '--spans', path.join(dir, 'spans.tsv'),
      '--jar', path.join(dir, 'demo-mod.jar')
    ], { encoding: 'utf8' });
    check('a spliced game that is JavaScript is reported as such', /parse {4}OK/.test(said), said.split('\n')[2]);
    check('and the sites it spliced are counted', /spliced  2 site\(s\)/.test(said), said.split('\n')[1]);
    check('with none of the markers left behind', /0 markers left/.test(said));

    /* The failure of fabricjs-16, reproduced in miniature: a marker glued to a division. The build
     * wrote 916 of them and the released file did not parse before any splice. The check repairs
     * them — one space each — so a client that already shipped can still be run, and says so, because
     * the build writing them is still the bug. */
    const broken = fs.mkdtempSync(path.join(require('os').tmpdir(), 'fjglued-'));
    fs.mkdirSync(path.join(broken, 'client'));
    fs.writeFileSync(path.join(broken, 'client', 'classes.js'),
      'var a = 1;\nA.X=(a,b)=>{return /*@s1*/Y(a)//*@s2*/Z(b);};\n');
    fs.writeFileSync(path.join(broken, 'names.json'), '{}');
    let out = '', code = 0;
    try {
      out = require('child_process').execFileSync(process.execPath, [
        path.join(ROOT, 'tools/fabricjs/page/splice-check.js'),
        '--client', path.join(broken, 'client'), '--names', path.join(broken, 'names.json')
      ], { encoding: 'utf8' });
    } catch (e) { out = String(e.stdout || ''); code = e.status != null ? e.status : 1; }
    check('a marker glued to a division no longer stops a client that is otherwise sound', code === 0, code);
    check('the glued marker is still named, so the build bug stays visible',
      /glued {4}1 marker\(s\)/.test(out), out.split('\n')[3]);
    check('and the check says what it did about it', /repaired 1 of them/.test(out));
    check('the repaired file parses', /file {5}parses/.test(out), out.split('\n')[1]);

    /* a file that is broken for a different reason is still broken, and still blamed */
    const reallyBroken = fs.mkdtempSync(path.join(require('os').tmpdir(), 'fjbroken-'));
    fs.mkdirSync(path.join(reallyBroken, 'client'));
    fs.writeFileSync(path.join(reallyBroken, 'client', 'classes.js'),
      'var a = 1;\nA.X=(a,b)=>{return /*@s1*/Y(a)//*@s2*/Z(b));};\n');
    fs.writeFileSync(path.join(reallyBroken, 'names.json'), '{}');
    let badOut = '', badCode = 0;
    try {
      badOut = require('child_process').execFileSync(process.execPath, [
        path.join(ROOT, 'tools/fabricjs/page/splice-check.js'),
        '--client', path.join(reallyBroken, 'client'), '--names', path.join(reallyBroken, 'names.json')
      ], { encoding: 'utf8' });
    } catch (e) { badOut = String(e.stdout || ''); badCode = e.status != null ? e.status : 1; }
    check('a game that is not JavaScript after the repair still fails the check', badCode === 1, badCode);
    check('and the file is blamed, not the splice', /FAILED to parse before any splicing/.test(badOut));
  }

  /* ---------- the workflow that uses both ---------- */
  const workflowPath = path.join(ROOT, '.github', 'workflows', 'fabricjs-play.yml');
  check('there is a workflow that runs the client', fs.existsSync(workflowPath));
  if (fs.existsSync(workflowPath)) {
    const yml = fs.readFileSync(workflowPath, 'utf8');
    check('it starts from the marker file, so a push can ask for a run', /\.github\/fabricjs-play/.test(yml));
    check('it can be started by hand', /workflow_dispatch/.test(yml));
    check('it downloads a client the build published', /gh release download/.test(yml));
    check('it installs a browser', /playwright install/.test(yml));
    check('the ten-second check runs before the ten-minute one',
      yml.indexOf('measure.js') > 0 && yml.indexOf('measure.js') < yml.indexOf('play.js'), 'measure after play');
    check('and the splice is compiled before a browser is asked to run it',
      yml.indexOf('splice-check.js') > 0 && yml.indexOf('splice-check.js') < yml.indexOf('play.js'),
      'splice-check after play');
    check('it runs the page against a served client', /play\.js[\s\S]{0,200}--client/.test(yml));
    check('it runs the jars from this checkout, one --jar each',
      /--jar \$j/.test(yml) && /ls \$JAR/.test(yml), 'no per-jar argument');
    check('it keeps the evidence when the run fails', /if: always\(\)/.test(yml) && /upload-artifact/.test(yml));
    check('and commits the report where it can be read without downloading anything',
      /fabricjs-run/.test(yml) && /git push/.test(yml));
  }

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
})().catch(e => { console.error('threw:', e && e.stack || e); process.exit(1); });
