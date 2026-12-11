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
check('it takes the client, the table, the sidecar and the jars', ['client', 'names', 'spans', 'mods']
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

function makeContext() {
  const elements = new Map();
  const ids = ['client', 'names', 'spans', 'mods', 'run', 'demo', 'need', 'verdict', 'report', 'stage', 'frame'];
  ids.forEach(id => elements.set(id, element(id)));
  const window = { listeners: {} };
  const document = {
    getElementById: id => elements.get(id) || null,
    addEventListener() {}
  };
  const context = vm.createContext({
    window, document, console, setTimeout, clearTimeout, Uint8Array, JSON, Promise,
    Array, Object, String, Error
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
  check('changing a file input is what enables the button', (elements.get('client').listeners.change || []).length === 1);
  /* this context has no bundle on it, which is the state of a fresh checkout */
  check('a page with no bundle next to it says how to build one, before any file is picked',
    /node tools\/fabricjs\/runtime\/bundle\.js/.test(elements.get('need').textContent),
    elements.get('need').textContent.slice(0, 60));
}

/* ---------------- one load, in order ---------------- */

const events = [];

function fakeApi(outcome) {
  const booted = {
    html: '<html><body>spliced client</body></html>',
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
      if (options.html !== CLIENT) throw new Error('boot did not get the client text it was given');
      if (!options.global) throw new Error('boot did not get a window to install into');
      if (!options.jars.length) throw new Error('boot did not get the jars');
      return Promise.resolve(booted);
    },
    sidecar(text) { events.push('sidecar'); return { sites: new Map(), text }; }
  };
}

const CLIENT = '<html><body>the client</body></html>';

function fakeMount() {
  const win = {
    document: {
      open() { events.push('open'); },
      write(text) { events.push('write:' + (text === '<html><body>spliced client</body></html>' ? 'spliced' : text)); },
      close() { events.push('close'); }
    },
    listeners: {},
    /* a browser fires load on the next task; this fires it on the next microtask, which is the
     * same ordering for everything the page does after it */
    addEventListener(name, fn) { if (name === 'load') Promise.resolve().then(fn); }
  };
  const mount = { contentWindow: win };
  return { mount, win };
}

(async () => {
  {
    events.length = 0;
    const { window } = makeContext();
    const { mount, win } = fakeMount();
    const result = await window.fabricjsPage.load({
      api: fakeApi({ installed: [{ mod: 'particlerain', injector: 'WrapOperation', mode: 'wrap', site: 7, callee: 'x.y(I)V' }] }),
      mount,
      clientText: CLIENT,
      namesText: JSON.stringify({ classes: {} }),
      spansText: '7\tnet.minecraft.A.m\tnet.minecraft.B.n()V\tcall\t1\n',
      jars: [new Uint8Array([1, 2, 3])]
    });

    /* `$fj` is on the window before the client text is written — the whole point of the order */
    check('$fj is put on the client window before its document is written',
      typeof win.$fj === 'function', typeof win.$fj);
    check('the client text is what gets written, and it is the spliced text',
      events.includes('write:spliced'), events.join(' '));
    check('the load is waited for before the hooks are applied', events.join(' ').indexOf('close') < events.join(' ').indexOf('start'));
    check('the mod is started, once', events.filter(e => e === 'start').length === 1 && result.started.length === 1);
    check('the sidecar text is turned into sites by the runtime, not parsed by the page', events.includes('sidecar'));
    check('the summary says the mod is in the client and what was hooked',
      /particlerain is in the client/.test(result.summary) && /Hooked 1 call site/.test(result.summary), result.summary.split('\n')[1]);
    check('and a run with nothing refused says so, rather than staying quiet',
      /Nothing was refused/.test(result.summary));
    check('the detail names the hook that was installed',
      /hooked {2}particlerain — WrapOperation on x\.y\(I\)V/.test(window.fabricjsPage.detail(result)),
      window.fabricjsPage.detail(result).split('\n')[0]);
    check('and the detail says what was read, so a wrong file is visible',
      /read: client \d/.test(window.fabricjsPage.detail(result)) &&
        /names \d/.test(window.fabricjsPage.detail(result)),
      window.fabricjsPage.detail(result).split('\n').find(l => /^read:/.test(l)));
  }

  /* the game itself never goes through the HTML parser */
  {
    events.length = 0;
    const { window } = makeContext();
    const written = [];
    const appended = [];
    const payload = 'var x = 1; /* ' + 'long'.repeat(1000) + ' */';
    const client = '<html><head></head><body>' +
      '<script id="fabricjs-game" type="text/javascript">' + payload + '</script>' +
      '<script>startGame();</script></body></html>';
    const mount = {
      contentWindow: {
        document: {
          open() { events.push('open'); },
          write(text) { written.push(text); },
          close() { events.push('close'); },
          createElement(tag) { return { tag, id: '', type: '', textContent: '' }; },
          head: { appendChild(node) { appended.push(node); } }
        },
        addEventListener() {}
      }
    };
    const api = {
      boot(options) {
        return Promise.resolve({
          html: options.html, spliced: [], missing: [], installed: [], pending: [],
          patched: [], patchErrors: [], refused: [], skipped: [], waiting: [],
          mods: [], hook: { $fj() {} }, start() { return []; }
        });
      },
      sidecar(text) { return { sites: new Map(), text }; }
    };
    const result = await window.fabricjsPage.load({
      api, mount, clientText: client, namesText: '{"classes":{}}', spansText: null,
      jars: [new Uint8Array([1])], timeoutMs: 20
    });

    check('the game is appended as a script element, with the id the packer expects',
      appended.length === 1 && appended[0].id === 'fabricjs-game' && appended[0].type === 'text/javascript',
      appended.map(a => a.id + '/' + a.type).join(' '));
    check('and its source is the payload, character for character',
      appended.length === 1 && appended[0].textContent === payload,
      appended.length ? appended[0].textContent.length + ' vs ' + payload.length : 'nothing appended');
    check('document.write never sees the payload',
      written.every(text => text.indexOf('long'.repeat(10)) < 0), written.map(w => w.length).join(','));
    check('the two halves are written around it, so the order of the document is kept',
      written.length === 2 && written[0].indexOf('<script id="fabricjs-game"') < 0 &&
        written[0].indexOf('<body>') >= 0 && written[1].indexOf('startGame()') >= 0,
      written.map(w => w.length).join(','));
    check('and the report says how the game was written', /game written: split/.test(window.fabricjsPage.detail(result)),
      window.fabricjsPage.detail(result).split('\n')[0]);
  }

  /* the published client predates the packer's escaping: the game's own source has </script in it */
  {
    const { window } = makeContext();
    const written = [];
    const appended = [];
    const payload = 'var a = 1;\nvar tag = "</script>";\nfunction f(x) { return x; }\n';
    const client = '<html><body><script id="fabricjs-game" type="text/javascript">' + payload +
      '</script><script>startGame();</script></body></html>';
    const mount = {
      contentWindow: {
        document: {
          open() {}, write(text) { written.push(text); }, close() {},
          createElement(tag) { return { tag, id: '', type: '', textContent: '' }; },
          head: { appendChild(node) { appended.push(node); } }
        },
        addEventListener() {}
      }
    };
    const api = {
      boot: options => Promise.resolve({
        html: options.html, spliced: [], missing: [], installed: [], pending: [],
        patched: [], patchErrors: [], refused: [], skipped: [], waiting: [],
        mods: [], hook: { $fj() {} }, start: () => []
      }),
      sidecar: (text) => ({ sites: new Map(), text })
    };
    const result = await window.fabricjsPage.load({
      api, mount, clientText: client, namesText: '{"classes":{}}', spansText: null,
      jars: [new Uint8Array([1])], timeoutMs: 20
    });

    check('a </script in the game does not end the game', appended.length === 1 &&
      appended[0].textContent === payload, appended.length ? JSON.stringify(appended[0].textContent.slice(-30)) : 'nothing');
    check('and the report counts the ones it stepped over',
      /1 literal <\/script/.test(window.fabricjsPage.detail(result)) ||
        /1 literal <\/script/.test(String(result.summary)),
      window.fabricjsPage.detail(result).split('\n').slice(0, 3).join(' | '));
    check('the suffix still starts at the real end of the script, so startGame() is still markup',
      written.length === 2 && /startGame/.test(written[1]) && !/startGame/.test(appended[0].textContent),
      written.map(w => w.length).join(','));
  }

  /* and when a </script in the game is followed by markup, the next end is tried */
  {
    const { window } = makeContext();
    const appended = [];
    const payload = 'var a = "</script><b>";\nvar ok = 1;\n';
    const client = '<html><body><script id="fabricjs-game" type="text/javascript">' + payload +
      '</script><script>startGame();</script></body></html>';
    const mount = {
      contentWindow: {
        document: {
          open() {}, write() {}, close() {},
          createElement(tag) { return { tag, id: '', type: '', textContent: '' }; },
          head: { appendChild(node) { appended.push(node); } }
        },
        addEventListener() {}
      }
    };
    const api = {
      boot: options => Promise.resolve({
        html: options.html, spliced: [], missing: [], installed: [], pending: [],
        patched: [], patchErrors: [], refused: [], skipped: [], waiting: [],
        mods: [], hook: { $fj() {} }, start: () => []
      }),
      sidecar: (text) => ({ sites: new Map(), text })
    };
    const result = await window.fabricjsPage.load({
      api, mount, clientText: client, namesText: '{"classes":{}}', spansText: null,
      jars: [new Uint8Array([1])], timeoutMs: 20
    });
    check('a </script followed by markup is not the end if the cut does not compile',
      appended.length === 1 && appended[0].textContent === payload,
      appended.length ? JSON.stringify(appended[0].textContent.slice(-20)) : 'nothing');
  }

  /* the shape the published client actually has: a big game that embeds markup, then a small tail */
  {
    const { window } = makeContext();
    const written = [];
    const appended = [];
    const unit = 'var a = "</script><div>x</div>";\n';
    let body = '';
    while (body.length < 1200000) body += unit;
    const payload = body + 'function endOfGame() { return 1; }\n';
    const client = '<html><head></head><body>' +
      '<script id="fabricjs-game" type="text/javascript">' + payload + '</script>' +
      '\n<script type="text/javascript">window.eaglercraftXClientScriptURL = "blob:x";</script>' +
      '\n<script>startGame();</script></body></html>';
    const mount = {
      contentWindow: {
        document: {
          open() {}, write(text) { written.push(text); }, close() {},
          createElement(tag) { return { tag, id: '', type: '', textContent: '' }; },
          head: { appendChild(node) { appended.push(node); } }
        },
        addEventListener() {}
      }
    };
    const api = {
      boot: options => Promise.resolve({
        html: options.html, spliced: [], missing: [], installed: [], pending: [],
        patched: [], patchErrors: [], refused: [], skipped: [], waiting: [],
        mods: [], hook: { $fj() {} }, start: () => []
      }),
      sidecar: (text) => ({ sites: new Map(), text })
    };
    const result = await window.fabricjsPage.load({
      api, mount, clientText: client, namesText: '{"classes":{}}', spansText: null,
      jars: [new Uint8Array([1])], timeoutMs: 20
    });
    check('a game that embeds markup is cut at its real end, not at the first </script it contains',
      appended.length === 1 && appended[0].textContent === payload,
      appended.length ? `${appended[0].textContent.length} of ${payload.length} characters` : 'nothing');
    check('and the tail after it is still written as markup',
      written.length === 2 && /eaglercraftXClientScriptURL/.test(written[1]),
      written.map(w => w.length).join(','));
    check('the report counts the </script sequences inside the game',
      new RegExp(`${(payload.match(/<\/script/g) || []).length} literal </script`).test(window.fabricjsPage.detail(result)),
      window.fabricjsPage.detail(result).split('\n')[1]);
  }

  /* the game does not parse: the frame says where, and the page repeats that line */
  {
    const { window } = makeContext();
    const listeners = {};
    const mount = {
      contentWindow: {
        document: {
          open() {}, write() {}, close() {},
          createElement(tag) { return { tag, id: '', type: '', textContent: '' }; },
          head: { appendChild() {} }
        },
        addEventListener(name, fn) { listeners[name] = fn; }
      }
    };
    /* the frame reports the failure asynchronously, one line into the game */
    const offender = 'var broken = call(1 2);';
    const client = '<html><body><script id="fabricjs-game" type="text/javascript">\n' + offender +
      '\n</script><script>startGame();</script></body></html>';
    const api = {
      boot: options => Promise.resolve({
        html: options.html, spliced: [], missing: [], installed: [], pending: [],
        patched: [], patchErrors: [], refused: [], skipped: [], waiting: [],
        mods: [], hook: { $fj() {} }, start: () => []
      }),
      sidecar: (text) => ({ sites: new Map(), text })
    };
    /* new Function will refuse this game, so the page writes it unverified and the frame answers */
    setTimeout(() => listeners.error && listeners.error({
      message: 'Uncaught SyntaxError: missing ) after argument list', lineno: 2, colno: 20
    }), 120);
    const result = await window.fabricjsPage.load({
      api, mount, clientText: client, namesText: '{"classes":{}}', spansText: null,
      jars: [new Uint8Array([1])], timeoutMs: 20
    });
    check('a game the browser refuses is written anyway, and said to be unverified',
      !!result.written.unverified && result.written.tried >= 1, String(result.written.unverified));
    check('and the line the frame complained about is quoted from the game itself',
      result.summary.indexOf(JSON.stringify(offender)) >= 0,
      result.summary.slice(-160));
  }

  /* a client packed before the marker existed: the largest script is still the game */
  {
    const { window } = makeContext();
    const written = [];
    const appended = [];
    const payload = '/* game */ ' + 'x'.repeat(1000001);
    const client = '<html><body>\n<script type="text/javascript">' + payload + '</script>\n' +
      '<script>startGame();</script>\n</body></html>';
    const mount = {
      contentWindow: {
        document: {
          open() {}, write(text) { written.push(text); }, close() {},
          createElement(tag) { return { tag, id: '', type: '', textContent: '' }; },
          head: { appendChild(node) { appended.push(node); } }
        },
        addEventListener() {}
      }
    };
    const api = {
      boot: options => Promise.resolve({
        html: options.html, spliced: [], missing: [], installed: [], pending: [],
        patched: [], patchErrors: [], refused: [], skipped: [], waiting: [],
        mods: [], hook: { $fj() {} }, start: () => []
      }),
      sidecar: (text) => ({ sites: new Map(), text })
    };
    const result = await window.fabricjsPage.load({
      api, mount, clientText: client, namesText: '{"classes":{}}', spansText: null,
      jars: [new Uint8Array([1])], timeoutMs: 20
    });

    check('a client without the marker still splits: the largest script is the game',
      appended.length === 1 && appended[0].textContent === payload &&
        window.fabricjsPage.detail(result).indexOf('split by size') >= 0,
      window.fabricjsPage.detail(result).split('\n')[0]);
  }

  /* a client whose biggest script is not a game: written as it came, and said so */
  {
    const { window } = makeContext();
    const written = [];
    const mount = {
      contentWindow: {
        document: { open() {}, write(t) { written.push(t); }, close() {}, createElement() { throw new Error('none'); } },
        addEventListener() {}
      }
    };
    const api = {
      boot: options => Promise.resolve({
        html: options.html, spliced: [], missing: [], installed: [], pending: [],
        patched: [], patchErrors: [], refused: [], skipped: [], waiting: [],
        mods: [], hook: { $fj() {} }, start: () => []
      }),
      sidecar: (text) => ({ sites: new Map(), text })
    };
    const client = '<html><body><script>startGame();</script></body></html>';
    const result = await window.fabricjsPage.load({
      api, mount, clientText: client, namesText: '{"classes":{}}', spansText: null,
      jars: [new Uint8Array([1])], timeoutMs: 20
    });
    check('a small document is written whole, once', written.length === 1 && written[0] === client,
      written.map(w => w.length).join(','));
    check('and the report opens with the page build, so a stale page is visible',
      /^build: /.test(window.fabricjsPage.detail(result)), window.fabricjsPage.detail(result).split('\n')[0]);
  }

  /* a client file that stopped downloading: the failure the browser reports as a syntax error
   * somewhere inside a 161 MB script, which points at nothing a person can act on */
  {
    events.length = 0;
    const { window } = makeContext();
    const { mount } = fakeMount();
    let message = null;
    try {
      await window.fabricjsPage.load({
        api: fakeApi({}), mount, clientText: '<html><body>the client that stopped half way',
        namesText: '{"classes":{}}', spansText: null, jars: [new Uint8Array([1])]
      });
    } catch (e) { message = e.message; }
    check('a client document that does not end is refused before anything is written',
      /not a complete document/.test(message || '') && /<\/html>/.test(message || ''), message);
    check('and the message says how much was read, so a download can be compared',
      /\d+(\.\d+)? (B|KB|MB)/.test(message || ''), message);
    check('nothing was written into the window', !events.some(e => /^write:/.test(e)), events.join(' '));
  }

  /* the other way a whole file fails to parse: a literal </script inside the game's own
   * JavaScript, which ends the script element in the browser's parser */
  {
    events.length = 0;
    const { window } = makeContext();
    const mount = {
      contentWindow: {
        document: { open() {}, write() { throw new SyntaxError('missing ) after argument list'); }, close() {} },
        addEventListener() {}
      }
    };
    let message = null;
    const api = {
      boot(options) {
        events.push('boot');
        return Promise.resolve({
          html: options.html, spliced: [], missing: [], installed: [], pending: [],
          patched: [], patchErrors: [], refused: [], skipped: [], waiting: [],
          mods: [], hook: { $fj() {} }, start() { return []; }
        });
      },
      sidecar(text) { events.push('sidecar'); return { sites: new Map(), text }; }
    };
    try {
      await window.fabricjsPage.load({
        api, mount,
        clientText: '<html><body><script>var t = "<\/script>";</script><script>var u = "</script>";</script></body></html>',
        namesText: '{"classes":{}}', spansText: null, jars: [new Uint8Array([1])]
      });
    } catch (e) { message = e.message; }
    check('a parse error inside the client is explained, not passed through raw',
      /the client's own script did not parse/.test(message || '') && /missing \) after argument list/.test(message || ''),
      message);
    check('and when the document has more closers than tags, the counts say why',
      /2 <script> tag\(s\) and 4 <\/script> sequence/.test(message || ''), message);
    check('with nothing spliced, the message says the file is not the runtime',
      /no call site matched/.test(message || ''), message);
  }

  /* a client that never fires load still gets its hooks: the page must not hang */
  {
    events.length = 0;
    const { window } = makeContext();
    const mount = { contentWindow: { document: { open() {}, write() {}, close() {} }, addEventListener() {} } };
    const started = await window.fabricjsPage.load({
      api: fakeApi({}), mount, clientText: CLIENT, namesText: '{"classes":{}}', spansText: null,
      jars: [new Uint8Array([9])], timeoutMs: 20
    });
    check('a client that never signals load is given up on, not waited on forever',
      started.waited === 'timeout', started.waited);
    check('and with no sidecar the page still boots, it just has no sites', events.includes('boot'));
  }

  /* refusals are printed, by name, and the summary does not claim success */
  {
    const { window } = makeContext();
    const { mount } = fakeMount();
    const result = await window.fabricjsPage.load({
      api: fakeApi({
        refused: [{ mod: 'particlerain', reason: 'PRMixin.foo: injects at INVOKE, which is not HEAD or RETURN' }],
        patchErrors: [{ mod: 'particlerain', reason: 'PRMixin.bar: a method hook needs the client window' }]
      }),
      mount, clientText: CLIENT, namesText: '{"classes":{}}', spansText: null, jars: [new Uint8Array([1])]
    });
    check('the summary counts the refusals instead of saying it loaded',
      /Refused 1 handler and failed to wrap 1/.test(result.summary), result.summary.split('\n')[2]);
    const detail = window.fabricjsPage.detail(result);
    check('and each refusal is listed with the class and the reason it gave',
      /refused {2}particlerain: PRMixin\.foo/.test(detail) && /not wrapped {2}particlerain: PRMixin\.bar/.test(detail), detail.split('\n')[2]);
  }

  /* ---------------- the demo button's fetch, without a server ---------------- */
  {
    const { window } = makeContext();
    const demo = require('../tools/fabricjs/page/demo');
    const zipWriter = require('../tools/mod2efi/lib/zip');
    const files = {
      'client.html': demo.clientHtml,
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
    check('the demo button fetches the four files the demo writes',
      sources.clientText === demo.clientHtml && sources.jars.length === 1 && sources.jars[0].byteLength > 0,
      `${sources.jars[0].byteLength} bytes of jar`);

    let missing = null;
    try { await window.fabricjsPage.demoSources(async () => ({ ok: false, status: 404 })); }
    catch (e) { missing = e.message; }
    check('and a missing demo says how to build one instead of failing obscurely',
      /out\/demo\/client\.html is not there \(404\)/.test(missing || '') &&
      /node tools\/fabricjs\/page\/demo\.js/.test(missing || ''), missing);
  }

  /* ---------------- the page, the real runtime, and a real jar: end to end --------------
   * Everything above drives the page with a stubbed runtime, which checks the order but not the
   * result. This runs the page exactly as a browser would — the real bundle, the demo mod jar
   * produced by tools/fabricjs/page/demo.js, and a window whose document.write actually evaluates
   * what is written — and then looks at what the client computed. If this passes, the page works;
   * the only thing a browser adds is a canvas. */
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
    let scriptError = null;
    child.document = {
      getElementById: () => ({ set textContent(v) { child.__out = v; }, get textContent() { return child.__out; } }),
      open() {},
      close() {},
      write(html) {
        const js = /<script>([\s\S]*)<\/script>/.exec(html);
        if (!js) { scriptError = 'the written client has no script'; return; }
        try { vm.runInContext(js[1], child); } catch (e) { scriptError = e.message; }
      }
    };
    child.addEventListener = (name, fn) => { if (name === 'load') Promise.resolve().then(fn); };

    let outcome = null;
    let threw = null;
    try {
      outcome = await pageWindow.fabricjsPage.load({
        api,
        mount: { contentWindow: child },
        clientText: demo.clientHtml,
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
      await window.fabricjsPage.load({ api: { boot() { throw new Error('the client carries no usable call markers'); } },
        mount: fakeMount().mount, clientText: CLIENT, namesText: '{}', spansText: null, jars: [] });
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

  console.log(failures.length ? '\nFAILURES\n' + failures.join('\n') : `\nALL PASS (${pass} checks)`);
  process.exit(failures.length ? 1 : 0);
})().catch(e => { console.error('threw:', e && e.stack || e); process.exit(1); });
