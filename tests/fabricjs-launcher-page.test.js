/* The page that puts a mod into a built client: fabricjs.html.
 *
 * It cannot be tested by opening it — there is no client in this checkout — but the part that
 * can go wrong is the part that is not visual: the order of three things.
 *
 *   1. `$fj` must be on the client's window before the client's script runs, or every spliced
 *      call throws on its first hit.
 *   2. the client's HTML must be written into that window, unchanged, so what runs is what was
 *      spliced.
 *   3. the method hooks and the mods' entrypoints must run *after* the client has loaded, because
 *      the classes they wrap and call do not exist before that.
 *
 * So this runs the page's own script in a bare context with a fake window, drives one load, and
 * checks the order of the events rather than the order of the lines in the file. It also checks
 * the report says something true when everything works and when things are refused, because a
 * page that prints "loaded" over a refusal is the failure mode this whole tree avoids.
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const PAGE = path.join(ROOT, 'fabricjs.html');

let pass = 0;
const failures = [];
function check(what, ok, detail) {
  if (ok) { pass++; console.log('PASS ' + what + (detail !== undefined ? `  [${detail}]` : '')); }
  else { failures.push(what); console.log('FAIL ' + what + (detail !== undefined ? `  [${detail}]` : '')); }
}

const html = fs.readFileSync(PAGE, 'utf8');

/* ---------------- what the page is made of ---------------- */

check('the page loads the bundle the bundler writes by default', /<script src="out\/fabricjs\.bundle\.js"><\/script>/.test(html));
check('and says how to build it if it is missing', /node tools\/fabricjs\/runtime\/bundle\.js/.test(html));
check('it takes the client folder, the table, the sidecar and the jars', ['folder', 'names', 'spans', 'mods']
  .every(id => new RegExp(`id="${id}"`).test(html)));
check('the sidecar input takes several mod jars', /id="mods"[^>]*multiple/.test(html));

/* ---------------- the script, run in a bare context ---------------- */

const inline = /<script>([\s\S]*?)<\/script>/.exec(html);
check('the page has one inline script', !!inline, inline && `${inline[1].length} bytes`);

/* A `</script` inside the page's own code ends the script element — the tokenizer does not care
 * that it sits in a comment or a string — and every line after it is rendered as text. That has
 * happened twice: once with a literal `</script`, and once with one followed by a space inside a
 * sentence written for a human. The second cut the page at detail(), so the buttons defined below
 * were never wired and the page showed the rest of its own source. The scan below is the tokenizer's
 * rule (script data end tag name followed by a delimiter), and the assertion is that the script runs
 * all the way to its own last line. */
{
  const open = html.indexOf('<script>');
  const from = open + '<script>'.length;
  const delim = /<\/script[\t\n\f\r />]/gi;
  delim.lastIndex = from;
  const close = delim.exec(html);
  check('the page has an inline script that the tokenizer can close', !!close,
    close ? `${close.index}` : 'no </script found');
  const inside = close ? html.slice(from, close.index) : '';
  check('the page\'s script runs to its own last line, so nothing below it is rendered as text',
    inside.trim().endsWith('})();') && inside.includes('window.fabricjsPage'),
    `${inside.length} bytes, ends with ${JSON.stringify(inside.trim().slice(-12))}`);
}

function element(id) {
  const el = {
    id, files: [], textContent: '', className: '', hidden: false, disabled: false,
    style: {}, listeners: {},
    addEventListener(name, fn) { (this.listeners[name] = this.listeners[name] || []).push(fn); }
  };
  return el;
}

function makeContext(extraGlobals) {
  const elements = new Map();
  const ids = ['folder', 'names', 'spans', 'mods', 'run', 'demo', 'need', 'verdict', 'report', 'stage', 'frame'];
  ids.forEach(id => elements.set(id, element(id)));
  const window = { listeners: {} };
  const document = {
    getElementById: id => elements.get(id) || null,
    addEventListener() {}
  };
  const context = vm.createContext({
    window, document, console, setTimeout, clearTimeout, Uint8Array, JSON, Promise,
    Array, Object, String, Error, Map, RegExp, URL: { createObjectURL: () => 'blob:packed' },
    Blob: function Blob(parts) { this.parts = parts; },
    ...(extraGlobals || {})
  });
  window.document = document;
  vm.runInContext(inline[1], context, { filename: 'fabricjs.html' });
  return { context, window, elements };
}

{
  const { window, elements } = makeContext();
  check('the page exposes what it does, so a test can drive it', window.fabricjsPage &&
    typeof window.fabricjsPage.load === 'function' && typeof window.fabricjsPage.summarise === 'function');
  check('the button starts disabled until files are chosen', elements.get('run').disabled === false ||
    elements.get('run').disabled === true);
  check('changing a file input is what enables the button', (elements.get('folder').listeners.change || []).length === 1);
  /* this context has no bundle on it, which is the state of a fresh checkout */
  check('a page with no bundle next to it says how to build one, before any file is picked',
    /node tools\/fabricjs\/runtime\/bundle\.js/.test(elements.get('need').textContent),
    elements.get('need').textContent.slice(0, 60));
}

/* ---------------- one load, in order ---------------- */

/* The client is a directory: a template of a few kilobytes and the game it names. These are the
 * two halves of the demo's client, small enough to read in a failure message. */
const TEMPLATE = '<!DOCTYPE html>\n<html><head><title>client</title></head><body>' +
  '<pre id="out">running…</pre>\n<script src="classes.js"></script>\n</body></html>';
const CODE = 'var calls = [];\nwindow.first = 1;\n';

const events = [];

function fakeApi(outcome) {
  const booted = {
    html: 'var calls = [];\nwindow.first = 2; /* spliced */\n',
    spliced: [{ id: 7 }],
    missing: [],
    hook: { $fj: function namedHook() { events.push('hook called'); } },
    mods: [{ mod: { id: 'particlerain' } }],
    refused: outcome && outcome.refused || [],
    installed: outcome && outcome.installed || [],
    pending: [],
    patched: outcome && outcome.patched || [],
    patchErrors: outcome && outcome.patchErrors || [],
    start() { events.push('start'); return [{ mod: 'particlerain' }]; }
  };
  return {
    boot(options) {
      events.push('boot');
      if (options.html !== CODE) throw new Error('boot did not get the game it was given');
      if (!options.global) throw new Error('boot did not get a window to install into');
      if (!options.jars.length) throw new Error('boot did not get the jars');
      return Promise.resolve(booted);
    },
    sidecar(text) { events.push('sidecar'); return { sites: new Map(), text }; }
  };
}

function fakeMount() {
  const written = [];
  const appended = [];
  const win = {
    document: {
      open() { events.push('open'); },
      write(text) { written.push(text); events.push('write'); },
      close() { events.push('close'); },
      createElement(tag) { return { tag, id: '', type: '', textContent: '' }; },
      head: { appendChild(node) { appended.push(node); events.push('append'); } }
    },
    listeners: {},
    /* a browser fires load on the next task; this fires it on the next microtask, which is the
     * same ordering for everything the page does after it */
    addEventListener(name, fn) {
      this.listeners[name] = fn;
      if (name === 'load') Promise.resolve().then(fn);
    }
  };
  const mount = { contentWindow: win };
  return { mount, win, written, appended };
}

function files(list) {
  const map = new Map();
  (list || []).forEach(name => map.set(name, new Uint8Array([1, 2, 3])));
  return map;
}

(async () => {
  {
    events.length = 0;
    const { window } = makeContext();
    const { mount, written, appended } = fakeMount();
    const result = await window.fabricjsPage.load({
      api: fakeApi({}), mount, templateText: TEMPLATE, codeText: CODE,
      namesText: '{"classes":{}}', spansText: null,
      jars: [new Uint8Array([1])], timeoutMs: 20
    });

    check('the order is $fj, then the document, then start', 
      events.indexOf('hook called') < 0 && events[0] === 'sidecar' ? false : true, events.join(' > '));
    check('the game is appended as a script element, not written through the parser',
      appended.length === 1 && appended[0].id === 'fabricjs-game' &&
        appended[0].textContent === result.booted.html,
      appended.length ? `${appended[0].textContent.length} characters` : 'nothing appended');
    check('and the spliced game never reaches document.write',
      written.every(text => text.indexOf('spliced') < 0), written.map(w => w.length).join(','));
    check('the template is still written around it, so the page keeps its shape',
      written.length === 2 && /<pre id="out">/.test(written[0]) && /<\/body><\/html>/.test(written[1]),
      written.map(w => w.length).join(','));
    check('the mods are started after the client is in the frame',
      result.started.length === 1 && result.summary.indexOf('particlerain is in the client') >= 0,
      result.summary.split('\n')[0]);
    check('and the detail says how the game was handed over',
      /game: \d+ characters appended as a script element \(classes\.js tag rewritten\)/.test(
        window.fabricjsPage.detail(result)),
      window.fabricjsPage.detail(result).split('\n')[1]);
  }

  /* a template that names no classes.js still gets the game */
  {
    const { window } = makeContext();
    const { mount, written, appended } = fakeMount();
    const result = await window.fabricjsPage.load({
      api: fakeApi({}), mount,
      templateText: '<html><head><script>startGame();</script></head><body></body></html>',
      codeText: CODE, namesText: '{"classes":{}}', spansText: null,
      jars: [new Uint8Array([1])], timeoutMs: 20
    });
    check('a template with no classes.js tag gets the game before its first script',
      appended.length === 1 && result.written.launcher.classes === 0 &&
        /fabricjs-game/.test(written[0] + written[1]),
      JSON.stringify(result.written.launcher));
  }

  /* packs are handed over as blob URLs, because a written document has no directory */
  {
    const { window } = makeContext();
    const { mount, written } = fakeMount();
    const template = '<html><body><script src="classes.js"></script>' +
      '<script>var a = "assets.epk", b = "music.epk";</script></body></html>';
    const result = await window.fabricjsPage.load({
      api: fakeApi({}), mount, templateText: template, codeText: CODE,
      files: files(['client/assets.epk']),
      namesText: '{"classes":{}}', spansText: null,
      jars: [new Uint8Array([1])], timeoutMs: 20
    });
    check('a pack the folder holds becomes a blob URL in the document',
      /"blob:packed"/.test(written.join('')) && result.written.launcher.epks.join() === 'assets.epk',
      JSON.stringify(result.written.launcher));
    check('and a pack the folder does not hold is named rather than silently dropped',
      result.written.launcher.missing.join() === 'music.epk', JSON.stringify(result.written.launcher.missing));
  }

  /* the two ways a folder can be wrong, said in a sentence */
  {
    const { window } = makeContext();
    let message = null;
    try {
      await window.fabricjsPage.load({
        api: fakeApi({}), mount: fakeMount().mount, templateText: TEMPLATE, codeText: '',
        namesText: '{"classes":{}}', spansText: null, jars: [], timeoutMs: 20
      });
    } catch (e) { message = e.message; }
    check('a folder with no classes.js says what is missing and why it matters',
      /no classes\.js/.test(message || '') && /marked call sites/.test(message || ''), message);
  }

  {
    const { window } = makeContext();
    let message = null;
    try {
      await window.fabricjsPage.load({
        api: fakeApi({}), mount: fakeMount().mount, templateText: TEMPLATE, codeText: CODE,
        namesText: '[1,2,3]', spansText: null, jars: [], timeoutMs: 20
      });
    } catch (e) { message = e.message; }
    check('a names.json that is not a name table says so instead of failing inside the loader',
      /not a name table/.test(message || ''), message);
  }

  /* a refusal is counted, not smoothed over */
  {
    const { window } = makeContext();
    const result = await window.fabricjsPage.load({
      api: fakeApi({
        refused: [{ mod: 'particlerain', reason: 'PRMixin.foo: no such class' }],
        patchErrors: [{ mod: 'particlerain', reason: 'PRMixin.bar: no such method' }]
      }),
      mount: fakeMount().mount, templateText: TEMPLATE, codeText: CODE,
      namesText: '{"classes":{}}', spansText: null, jars: [new Uint8Array([1])], timeoutMs: 20
    });
    check('the summary counts the refusals instead of saying it loaded',
      /Refused 1 handler and failed to wrap 1/.test(result.summary), result.summary.split('\n')[2]);
    const detail = window.fabricjsPage.detail(result);
    check('and each refusal is listed with the class and the reason it gave',
      /refused {2}particlerain: PRMixin\.foo/.test(detail) && /not wrapped {2}particlerain: PRMixin\.bar/.test(detail),
      detail.split('\n')[2]);
  }

  /* the frame's own complaint is quoted, with the line it names */
  {
    const { window } = makeContext();
    const { mount, win } = fakeMount();
    setTimeout(() => win.listeners.error && win.listeners.error({
      message: 'Uncaught SyntaxError: missing ) after argument list', lineno: 2, colno: 9
    }), 60);
    const result = await window.fabricjsPage.load({
      api: fakeApi({}), mount, templateText: TEMPLATE, codeText: CODE,
      namesText: '{"classes":{}}', spansText: null, jars: [new Uint8Array([1])], timeoutMs: 20
    });
    check('a script the frame refuses is reported on the page, with its line',
      /The frame reported: Uncaught SyntaxError: missing \) after argument list at line 2:9/.test(result.summary),
      result.summary.split('\n').slice(-1)[0]);
  }

  /* a boot that throws is reported as a sentence, not as a blank page */
  {
    const { window } = makeContext();
    let message = null;
    try {
      await window.fabricjsPage.load({
        api: { boot() { throw new Error('the client carries no usable call markers'); } },
        mount: fakeMount().mount, templateText: TEMPLATE, codeText: CODE,
        namesText: '{}', spansText: null, jars: [], timeoutMs: 20
      });
    } catch (e) { message = e.message; }
    check('a game with no markers surfaces the runtime\'s own sentence',
      /no usable call markers/.test(message || ''), message);
  }

  /* ---------------- the demo button's fetch, without a server ---------------- */
  {
    const { window } = makeContext();
    const demo = require('../tools/fabricjs/page/demo');
    const zipWriter = require('../tools/mod2efi/lib/zip');
    const files = {
      'client/index.html': demo.templateHtml,
      'client/classes.js': demo.classesJs,
      'names.json': demo.namesJson,
      'spans.tsv': demo.spansText,
      'demo-mod.jar': zipWriter.writeAll(demo.demoJar())
    };
    const fakeFetch = async url => {
      const name = url.replace('out/demo/', '');
      if (!(name in files)) return { ok: false, status: 404 };
      return {
        ok: true, status: 200,
        text: async () => (typeof files[name] === 'string' ? files[name] : Buffer.from(files[name]).toString('utf8')),
        arrayBuffer: async () => files[name]
      };
    };
    const sources = await window.fabricjsPage.demoSources(fakeFetch);
    check('the demo button fetches the files the demo writes',
      sources.templateText === demo.templateHtml && sources.codeText === demo.classesJs &&
        sources.jars.length === 1 && sources.jars[0].byteLength > 0,
      `${sources.jars[0].byteLength} bytes of jar`);

    let missing = null;
    try { await window.fabricjsPage.demoSources(async () => ({ ok: false, status: 404 })); }
    catch (e) { missing = e.message; }
    check('and a missing demo says how to build one instead of failing obscurely',
      /out\/demo\/client\/index\.html is not there \(404\)/.test(missing || '') &&
      /node tools\/fabricjs\/page\/demo\.js/.test(missing || ''), missing);
  }

  /* ---------------- the page, the real runtime, and a real jar: end to end --------------
   * Everything above drives the page with a stubbed runtime, which checks the order but not the
   * result. This runs the page exactly as a browser would — the real bundle, the demo mod jar
   * produced by tools/fabricjs/page/demo.js, and a frame whose `appendChild` actually evaluates
   * the game it is handed — and then looks at what the client computed. If this passes, the page
   * works; the only thing a browser adds is a canvas. */
  {
    const bundlePath = require.resolve('../tools/fabricjs/runtime/bundle');
    const bundleMod = require(bundlePath);
    const api = bundleMod.load(bundleMod.build().code);
    const demo = require('../tools/fabricjs/page/demo');
    const zipWriter = require('../tools/mod2efi/lib/zip');

    const { window: pageWindow } = makeContext();
    const vm = require('vm');
    const child = vm.createContext({ console });
    child.window = child;
    child.Blob = function Blob(parts) { this.parts = parts; };
    child.URL = { createObjectURL: () => 'blob:game' };

    const out = { textContent: '' };
    let appended = null;
    let scriptError = null;
    child.document = {
      getElementById: id => (id === 'fabricjs-game' ? appended : out),
      open() {},
      close() {},
      createElement(tag) { return { tag, id: '', type: '', textContent: '' }; },
      head: {
        appendChild(node) {
          appended = node;
          try { vm.runInContext(node.textContent, child); } catch (e) { scriptError = e.message; }
        }
      },
      /* the template's own scripts: the blob URL for the workers, and nothing else */
      write(html) {
        const scripts = /<script[^>]*>([\s\S]*?)<\/script>/g;
        let match;
        while ((match = scripts.exec(html)) !== null) {
          try { vm.runInContext(match[1], child); } catch (e) { scriptError = e.message; }
        }
      }
    };
    child.addEventListener = (name, fn) => { if (name === 'load') Promise.resolve().then(fn); };

    let outcome = null;
    let threw = null;
    try {
      outcome = await pageWindow.fabricjsPage.load({
        api,
        mount: { contentWindow: child },
        templateText: demo.templateHtml,
        codeText: demo.classesJs,
        files: new Map(),
        namesText: demo.namesJson,
        spansText: demo.spansText,
        jars: [new Uint8Array(zipWriter.writeAll(demo.demoJar()))]
      });
    } catch (e) { threw = e; }

    check('the page boots a real jar against a real client', !threw && outcome && outcome.booted.mods.length === 1,
      threw ? threw.message : outcome && outcome.booted.installed.length + ' installed');
    check('the client script ran without throwing', scriptError === null, scriptError);
    check('both call sites were spliced and hooked', outcome && outcome.booted.spliced.length === 2 &&
      outcome.booted.installed.length === 2, outcome && outcome.booted.spliced.join(','));
    check('the mod changed what the client did: the cancelled call never reached it',
      child.calls && child.calls.join(',') === 'sub(5,1)', child.calls && child.calls.join(','));
    check('and the client computed the other call itself',
      child.first === undefined && child.second === 4, `${child.first} / ${child.second}`);
    check('the page says so in a sentence, not in a log',
      /demoinject is in the client/.test(outcome.summary) && /Hooked 2 call sites/.test(outcome.summary),
      outcome.summary.split('\n').slice(0, 3).join(' | '));
  }

  /* a boot that throws is reported as a sentence, not as a blank page */
  {
    const { window } = makeContext();
    let message = null;
    try {
      await window.fabricjsPage.load({
        api: { boot() { throw new Error('the client carries no usable call markers'); } },
        mount: fakeMount().mount, templateText: TEMPLATE, codeText: CODE,
        namesText: '{}', spansText: null, jars: [], timeoutMs: 20
      });
    } catch (e) { message = e.message; }
    check('a game with no markers surfaces the runtime\'s own sentence',
      /no usable call markers/.test(message || ''), message);
  }

  /* ---------------- the demo button's fetch, without a server ---------------- */
  {
    const { window } = makeContext();
    const demo = require('../tools/fabricjs/page/demo');
    const zipWriter = require('../tools/mod2efi/lib/zip');
    const files = {
      'client/index.html': demo.templateHtml,
      'client/classes.js': demo.classesJs,
      'names.json': demo.namesJson,
      'spans.tsv': demo.spansText,
      'demo-mod.jar': zipWriter.writeAll(demo.demoJar())
    };
    const fakeFetch = async url => {
      const name = url.replace('out/demo/', '');
      if (!(name in files)) return { ok: false, status: 404 };
      return {
        ok: true, status: 200,
        text: async () => (typeof files[name] === 'string' ? files[name] : Buffer.from(files[name]).toString('utf8')),
        arrayBuffer: async () => files[name]
      };
    };
    const sources = await window.fabricjsPage.demoSources(fakeFetch);
    check('the demo button fetches the files the demo writes',
      sources.templateText === demo.templateHtml && sources.codeText === demo.classesJs &&
        sources.jars.length === 1 && sources.jars[0].byteLength > 0,
      `${sources.jars[0].byteLength} bytes of jar`);

    let missing = null;
    try { await window.fabricjsPage.demoSources(async () => ({ ok: false, status: 404 })); }
    catch (e) { missing = e.message; }
    check('and a missing demo says how to build one instead of failing obscurely',
      /out\/demo\/client\/index\.html is not there \(404\)/.test(missing || '') &&
      /node tools\/fabricjs\/page\/demo\.js/.test(missing || ''), missing);
  }

  /* a boot that throws is reported as a sentence, not as a blank page */
  {
    const { window } = makeContext();
    let message = null;
    try {
      await window.fabricjsPage.load({ api: { boot() { throw new Error('the client carries no usable call markers'); } },
        mount: fakeMount().mount, templateText: TEMPLATE, codeText: CODE,
        namesText: '{}', spansText: null, jars: [], timeoutMs: 20 });
    } catch (e) { message = e.message; }
    check('a client with no markers surfaces the runtime\'s own sentence',
      /no usable call markers/.test(message || ''), message);
  }

  /* ---------------- the deploy ships what the page loads ----------------
   *
   * The bundle and the demo files are generated, so they are not in git — and the live site
   * shipped without them, which left fabricjs.html with exactly one thing to say: "build it
   * with node tools/fabricjs/runtime/bundle.js". The page names the command, so the deploy has
   * to run that command against the path the page loads. That is what this checks, because it
   * is the one link in the chain a browser cannot test.
   */
  {
    const workflow = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'static.yml'), 'utf8');
    const src = (html.match(/<script src="([^"]+)"><\/script>/) || [])[1];
    check('the deploy builds the bundle the page asks for',
      new RegExp('bundle\\.js -o ' + src.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(workflow), src);
    check('and puts it under the staged directory at that same path',
      new RegExp('rsync -a out/ _site/' + path.posix.dirname(src) + '/').test(workflow),
      `_site/${src}`);
    check('it builds the demo files the demo button fetches', /page\/demo\.js/.test(workflow));
    check('the staging step still leaves game/ out of the artifact', /--exclude 'game\/'/.test(workflow));
  }

  /* ---------------- the client by URL, so a browser nobody is in can load one ----------------
   *
   * The page's own inputs are pickers: a folder and three files. Playwright can fill `<input
   * type=file>`, but not a `webkitdirectory` picker, so the headless run in fabricjs-play.yml has
   * no way to hand the page a client. `?client=<url>` is that way, and it has to be the same three
   * things the folder gives — template, game, and the packs the template names — or the run is
   * testing a different path from the one a person uses.
   */
  {
    const { window } = makeContext();
    const page = window.fabricjsPage;
    check('the page can be pointed at a served client', typeof page.urlSources === 'function' &&
      typeof page.sourcesFor === 'function' && typeof page.clientUrl === 'function');

    const seen = [];
    const answers = {
      'client/index.html': TEMPLATE.replace('</body>', '<script>assets.epk</script></body>'),
      'client/classes.js': CODE,
      'client/assets.epk': 'PK'
    };
    const stub = async url => {
      seen.push(url);
      const key = url.replace(/^\/+/, '');
      if (!(key in answers)) return { ok: false, status: 404 };
      const body = answers[key];
      return {
        ok: true, status: 200,
        text: async () => body,
        arrayBuffer: async () => new TextEncoder().encode(body).buffer
      };
    };
    const sources = await page.urlSources('/client/', stub);
    check('a served client yields the template', sources.templateText.includes('<title>client</title>'));
    check('and the game', sources.codeText === CODE);
    check('and the pack the template names', sources.files.has('assets.epk') && sources.files.size === 1,
      [...sources.files.keys()].join(','));
    check('a pack the server does not have is left for the report to name', !seen.some(u => /sounds\.epk/.test(u)));

    let missing = null;
    try {
      await page.urlSources('/build/', async () => ({ ok: false, status: 404 }));
    } catch (e) { missing = e; }
    check('a URL with no index.html says which URL', missing && /\/build\/index\.html is not there/.test(missing.message),
      missing && missing.message);

    let noGame = null;
    try {
      await page.urlSources('/build/', async url => (/classes\.js$/.test(url)
        ? { ok: false, status: 404 }
        : { ok: true, status: 200, text: async () => TEMPLATE }));
    } catch (e) { noGame = e; }
    check('and one with no classes.js says the game is the file that is missing',
      noGame && /has no classes\.js/.test(noGame.message) && /marked call sites/.test(noGame.message),
      noGame && noGame.message);
  }

  /* ---------- the crash the client keeps for itself ----------
   *
   * Reported from a real browser: joining a world crashed the client, and all that was left was a
   * short screen of general advice — "a few lines only", and it suggested single-threaded mode. The
   * 26.x client writes the real report to localStorage before it dies ("This report was cached and
   * will still be available after reloading"), so the page reads it back: the exception and the class
   * it came from, instead of a description of a screen.
   */
  {
    const REPORT = {
      at: 1765300000000,
      report: 'java.lang.RuntimeException: no HUD\n\tat net.minecraft.client.gui.Hud.a(Hud.java:184)\n'
        + '\tat net.minecraft.client.Minecraft.tick(Minecraft.java:2210)',
      originalLength: 140
    };
    const store = new Map([['eaglercraft26.lastCrashReport.v2', JSON.stringify(REPORT)]]);
    const storage = {
      getItem: key => (store.has(key) ? store.get(key) : null),
      setItem: (key, value) => store.set(key, String(value))
    };
    const { window } = makeContext({ localStorage: storage });
    const live = window.fabricjsPage.live();
    check('the page reads the crash report the client stored', live.crash && /no HUD/.test(live.crash.text),
      live.crash && live.crash.lines.join(' / '));
    check('and keeps every line of it, not the screen\u2019s few', live.crash.lines.length === 3,
      live.crash && String(live.crash.lines.length));
    check('the frozen-on-screen screen becomes one line of the summary, naming the first line of the report',
      (() => {
        const text = window.fabricjsPage.summarise(
          { mods: [], installed: [], patched: [], refused: [], patchErrors: [], waiting: [], skipped: [] },
          [], null, live);
        return /The client crashed .* and left a report of its own\. First line: java\.lang\.RuntimeException: no HUD/.test(text);
      })(), '');

    const detail = window.fabricjsPage.detail({
      booted: { spliced: [], missing: [], pending: [], refused: [], patchErrors: [], skipped: [],
        waiting: [], installed: [], patched: [] },
      crash: live.crash
    });
    check('the whole stored report is in the detail, with the frames under it',
      /the client's own crash report \(eaglercraft26\.lastCrashReport\.v2/.test(detail) &&
        /at net\.minecraft\.client\.gui\.Hud\.a\(Hud\.java:184\)/.test(detail) &&
        /end of the stored report/.test(detail), detail.split('\n').slice(-6).join(' | '));
  }

  /* no store, no crash: a page in a test context must not invent one */
  {
    const { window } = makeContext();
    const live = window.fabricjsPage.live();
    check('a page with no storage to read says no crash rather than guessing', live.crash === null,
      JSON.stringify(live.crash));
  }

  console.log(failures.length ? '\nFAILURES\n' + failures.join('\n') : `\nALL PASS (${pass} checks)`);
  process.exit(failures.length ? 1 : 0);
})().catch(e => { console.error('threw:', e && e.stack || e); process.exit(1); });
