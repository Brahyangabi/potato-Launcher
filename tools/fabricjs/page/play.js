#!/usr/bin/env node
/* A browser nobody is sitting in front of, running the client with a mod in it.
 *
 *   node tools/fabricjs/page/serve.js --port 8099 &
 *   node tools/fabricjs/page/play.js --base http://127.0.0.1:8099 \
 *       --client out/client/ --names out/names.json --spans out/spans.tsv \
 *       --jar appleskin-fabric-mc26.2-3.0.10.jar --out out/run --wait 30000
 *
 * The page is the deliverable and this is how it gets driven without a person: it types the client
 * URL into `?client=`, puts the name table, the sidecar and the jars into the pickers, presses the
 * button the user presses, and then writes down what the page said.
 *
 * Why this is worth a workflow. The launcher's own failure modes — a splice that throws, a class the
 * client never builds, a hook that lands before the class exists — are reported by the page and by
 * nothing else, and until now the only way to see them was for a person to sit in front of it. The
 * run writes the page's report, the browser's console, every uncaught error, and screenshots at
 * intervals; the workflow commits those to a branch, which is how a file like this gets read
 * without anybody downloading an artifact.
 *
 * It is not a replacement for playing. Chromium here draws through SwiftShader (a software
 * rasteriser), so it answers "does it load, does it throw, does it get here" and not "does this feel
 * right". `--do` presses keys and clicks the client's canvas so a menu can be walked; a world with
 * food in the hotbar is a different project.
 */

const fs = require('fs');
const path = require('path');

/* ---------- the parts that can be checked without a browser ---------- */

/* `--do wait:5000`, `click:200,120`, `press:Enter`, `shot:menu` — in order, after the run */
function parseSteps(list) {
  const steps = [];
  (list || []).forEach(raw => {
    const text = String(raw);
    const at = text.indexOf(':');
    const kind = (at < 0 ? text : text.slice(0, at)).toLowerCase();
    const rest = at < 0 ? '' : text.slice(at + 1);
    if (kind === 'wait') steps.push({ kind: 'wait', ms: Number(rest) || 1000 });
    else if (kind === 'click') {
      const [x, y] = rest.split(',').map(Number);
      steps.push({ kind: 'click', x: x || 0, y: y || 0 });
    } else if (kind === 'press') steps.push({ kind: 'press', key: rest || 'Enter' });
    else if (kind === 'shot') steps.push({ kind: 'shot', name: rest || 'shot' });
    else throw new Error('unknown step "' + text + '" — expected wait:<ms>, click:<x>,<y>, press:<key> or shot:<name>');
  });
  return steps;
}

/* Is this run a failure? The page's verdict is prose, so the things that make a run bad are the
 * ones the page marks itself: a refused handler, a patch that threw, an error the page caught, and
 * anything the browser reported as uncaught. A red job that still uploaded its screenshots is the
 * point — the evidence matters more than the exit code. */
function classify(run) {
  const problems = [];
  if (run.error) problems.push('the page threw: ' + run.error);
  (run.errors || []).forEach(e => problems.push('uncaught in the browser: ' + e));
  const result = run.result || {};
  if (result.refused && result.refused.length) problems.push('refused ' + result.refused.length + ' handler(s)');
  if (result.patchErrors && result.patchErrors.length) problems.push(result.patchErrors.length + ' patch(es) threw');
  if (result.startError) problems.push('an entrypoint threw: ' + result.startError);
  if (run.frameErrors && run.frameErrors.length) problems.push('the frame reported: ' + run.frameErrors[0].message);
  if (!run.verdict && !run.error) problems.push('the page never produced a verdict');
  /* a client whose vertex uploads are being dropped draws nothing while everything else works: the
     screen is black, music plays, buttons answer. Say it, because a screenshot of black is not a
     diagnosis on its own. */
  if (run.crash) {
    problems.push('the client crashed and wrote its own report: ' + (run.crash.lines[0] || '(empty)'));
  }
  if (run.modErrors && run.modErrors.length) {
    /* the client carried on, so this is a mod failing, not a run failing — but a run that does not
       say it is a run that hides it */
    problems.push('a mod handler threw inside the client (' + run.modErrors[0].label + ')');
  }
  if (run.gl && run.gl.overflows && !run.gl.recovered) {
    problems.push(run.gl.overflows + ' WebGL upload(s) past the end of their buffer and not one recovered');
  }
  return { ok: problems.length === 0, problems };
}

function summarise(run) {
  const lines = [];
  lines.push('verdict  ' + (run.verdict || '<none>'));
  if (run.result && run.result.summary) lines.push('summary  ' + run.result.summary);
  if (run.gl) {
    lines.push('webgl    ' + (run.gl.overflows
      ? run.gl.overflows + ' upload(s) past the end of their buffer, ' + run.gl.recovered + ' given room'
      : 'every upload fit its buffer'));
  }
  if (run.modErrors && run.modErrors.length) {
    lines.push('mods     ' + run.modErrors.length + ' handler throw(s) inside the client, first: '
      + run.modErrors[0].label + ': ' + run.modErrors[0].message);
  }
  if (run.crash) {
    lines.push('crash    the client wrote its own report ' + run.crash.when + ': '
      + (run.crash.lines[0] || '(empty)'));
  }
  lines.push('took     ' + (run.seconds ? run.seconds.toFixed(1) + 's' : '?') +
    ', ' + (run.shots || []).length + ' screenshot(s), ' + (run.console || []).length + ' console line(s)');
  const verdict = classify(run);
  lines.push(verdict.ok ? 'status   OK — the client loaded and the mod did not complain'
    : 'status   FAILED — ' + verdict.problems.join('; '));
  return lines.join('\n');
}

/* ---------- the browser ---------- */

async function main(argv) {
  const args = argv.slice(2);
  if (args.includes('--help') || args.includes('-h')) {
    console.log([
      'usage: play.js --base <url> --client <url> --names <file> --jar <file> [--spans <file>]',
      '               [--out out/run] [--wait 30000] [--shots 4] [--do wait:5000] [--do click:200,120]',
      '',
      'Requires the playwright package and a chromium build: npx playwright install chromium',
      '--do steps run in order after the page reports; see the header of this file.'
    ].join('\n'));
    return 0;
  }

  const value = (flag, fallback) => {
    const at = args.indexOf(flag);
    return at >= 0 && args[at + 1] ? args[at + 1] : fallback;
  };
  const many = flag => args.reduce((all, arg, i) => (arg === flag && args[i + 1] ? all.concat(args[i + 1]) : all), []);

  const base = value('--base', 'http://127.0.0.1:8099').replace(/\/$/, '');
  const clientPath = value('--client', 'out/client/');
  const namesPath = value('--names', 'out/names.json');
  const spansPath = value('--spans', 'out/spans.tsv');
  const jars = many('--jar');
  const outDir = path.resolve(value('--out', 'out/run'));
  const waitMs = Number(value('--wait', '30000'));
  const shots = Number(value('--shots', '4'));
  const steps = parseSteps(many('--do'));

  if (!jars.length) {
    console.error('play.js: --jar is required (the mod to run)');
    return 2;
  }
  for (const [flag, file] of [['--names', namesPath], ['--spans', spansPath]].concat(jars.map(j => ['--jar', j]))) {
    if (!fs.existsSync(path.resolve(file))) {
      console.error('play.js: ' + flag + ' ' + file + ' is not there');
      return 2;
    }
  }

  let chromium;
  try {
    ({ chromium } = require('playwright'));
  } catch (e) {
    console.error('play.js: the playwright package is not installed — npm i playwright, ' +
      'then npx playwright install chromium');
    return 2;
  }

  fs.mkdirSync(outDir, { recursive: true });
  const started = Date.now();
  const run = {
    when: new Date().toISOString(), base, client: clientPath, jars, steps,
    verdict: '', report: '', console: [], errors: [], shots: [], frameErrors: [], result: null, gl: null,
    live: null, modErrors: [],
    seconds: 0
  };

  const browser = await chromium.launch({
    args: [
      /* a software WebGL2 adapter: the client is a compiled program that draws triangles, and a
       * headless chromium with no GPU refuses the context without this */
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      /* the client plays music and sounds; nothing here should wait for a gesture that never comes */
      '--autoplay-policy=no-user-gesture-required',
      '--mute-audio'
    ]
  });

  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    page.on('console', message => {
      run.console.push({ type: message.type(), text: message.text() });
    });
    page.on('pageerror', error => {
      run.errors.push(String(error && error.message ? error.message : error));
    });
    /* the frame's own failures: a script in the iframe that does not parse reports there */
    page.on('console', message => {
      const text = message.text();
      if (/^Uncaught|SyntaxError/.test(text)) run.errors.push(text);
    });

    const url = base + '/fabricjs.html?client=' + encodeURIComponent(clientPath);
    console.log('opening ' + url);
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });

    /* the pickers, the same way a person fills them */
    await page.setInputFiles('#names', path.resolve(namesPath));
    await page.setInputFiles('#spans', path.resolve(spansPath));
    await page.setInputFiles('#mods', jars.map(j => path.resolve(j)));
    await page.screenshot({ path: path.join(outDir, 'screen-0-picked.png') });
    run.shots.push('screen-0-picked.png');

    console.log('pressing run');
    await page.click('#run');

    /* the page sets `result` when the run is over, so this waits for the run rather than for a
     * string in the DOM that a slow report could also contain */
    await page.waitForFunction(() => window.fabricjsPage && window.fabricjsPage.result !== null,
      null, { timeout: 300000 });
    await page.screenshot({ path: path.join(outDir, 'screen-1-loaded.png') });
    run.shots.push('screen-1-loaded.png');

    const said = await page.evaluate(() => {
      const pick = id => (document.getElementById(id) || {}).textContent || '';
      let result = null;
      try { result = JSON.parse(JSON.stringify(window.fabricjsPage.result)); } catch (e) { result = null; }
      return { verdict: pick('verdict'), report: pick('report'), result };
    });
    run.verdict = said.verdict;
    run.report = said.report;
    run.result = said.result;

    if (run.result && run.result.frameErrors) run.frameErrors = run.result.frameErrors;

    /* what the guard in the client's own window saw, if the client ran with it */
    run.gl = await page.evaluate(() => {
      try {
        const frame = document.getElementById('frame');
        const stats = frame && frame.contentWindow && frame.contentWindow.__fabricjsGL;
        return stats ? JSON.parse(JSON.stringify(stats)) : null;
      } catch (e) { return null; }
    });

    /* let the client run: the countdown, the launcher, the world it builds by itself */
    const frame = page.locator('#frame');
    const box = await frame.boundingBox().catch(() => null);
    const per = Math.max(1, Math.round(waitMs / Math.max(1, shots)));
    for (let i = 0; i < shots; i++) {
      await page.waitForTimeout(per);
      const name = 'screen-' + (i + 2) + '-t' + Math.round((i + 1) * per / 1000) + 's.png';
      await page.screenshot({ path: path.join(outDir, name) });
      run.shots.push(name);
    }

    /* again now that the client has been drawing: overflows happen per frame, and the count taken at
     * boot is only the first one */
    const later = await page.evaluate(() => {
      try {
        const frame = document.getElementById('frame');
        const stats = frame && frame.contentWindow && frame.contentWindow.__fabricjsGL;
        return stats ? JSON.parse(JSON.stringify(stats)) : null;
      } catch (e) { return null; }
    });
    if (later) run.gl = later;

    /* the same again, for the things only a running client can tell: a handler that threw when a
       world loaded, which is when most of them first run */
    run.live = await page.evaluate(() => {
      try { return window.fabricjsPage && window.fabricjsPage.live ? window.fabricjsPage.live() : null; }
      catch (e) { return null; }
    });
    if (run.live && run.live.gl) run.gl = run.live.gl;
    if (run.live && Array.isArray(run.live.modErrors) && run.live.modErrors.length) {
      run.modErrors = run.live.modErrors;
    }
    /* the client's own crash report, if it wrote one: the crash screen shows a few lines of general
       advice, and this is the exception underneath them */
    if (run.live && run.live.crash) run.crash = run.live.crash;

    for (const step of steps) {
      if (step.kind === 'wait') await page.waitForTimeout(step.ms);
      else if (step.kind === 'click') {
        /* coordinates are inside the client's frame, which is where a player's clicks land */
        const at = box || { x: 0, y: 0 };
        await page.mouse.click(at.x + step.x, at.y + step.y);
      } else if (step.kind === 'press') {
        if (box) await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
        await page.keyboard.press(step.key);
      } else if (step.kind === 'shot') {
        const name = 'screen-' + (run.shots.length) + '-' + step.name + '.png';
        await page.screenshot({ path: path.join(outDir, name) });
        run.shots.push(name);
      }
      console.log('step ' + JSON.stringify(step) + ' done');
    }
  } finally {
    await browser.close().catch(() => {});
  }

  run.seconds = (Date.now() - started) / 1000;

  fs.writeFileSync(path.join(outDir, 'run.json'), JSON.stringify(run, null, 2));
  fs.writeFileSync(path.join(outDir, 'console.txt'),
    run.console.map(line => '[' + line.type + '] ' + line.text).join('\n') + '\n');
  fs.writeFileSync(path.join(outDir, 'report.txt'), run.verdict + '\n\n' + run.report + '\n');

  console.log('');
  console.log(summarise(run));
  console.log('');
  console.log('wrote ' + outDir + '/{run.json,console.txt,report.txt,' + run.shots.length + ' screenshots}');

  return classify(run).ok ? 0 : 1;
}

module.exports = { parseSteps, classify, summarise };

if (require.main === module) {
  main(process.argv).then(code => process.exit(code)).catch(error => {
    console.error('play.js: ' + (error && error.stack ? error.stack : error));
    process.exit(1);
  });
}
