#!/usr/bin/env node
/* Where a launch gets its client from, without a browser.

   The failure this test exists for is one line in a console:

     Access to fetch at 'https://raw.githack.com/.../game/Pixel%20Client/index.html' from origin
     'https://brahyangabi.github.io' has been blocked by CORS policy: No
     'Access-Control-Allow-Origin' header is present on the requested resource.

   The file was there. The *probe* was blocked: `resolveGameUrl` asked every mirror with a plain
   `fetch()`, and raw.githack sends no CORS header, so the browser refused to hand the answer over
   and the launch reported the version as missing. A probe that only decides "open this URL" does not
   need to read anything, so it asks in `no-cors` mode, where an opaque response still proves the
   host replied. The mirror list also has to keep read-only sources out of the navigation path —
   raw.githubusercontent.com answers a fetch but serves `text/plain`, so opening it shows source.

   The real functions are lifted out of script.js and run here, so this is a test of the file the
   browser loads, not of a copy. */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const script = fs.readFileSync(path.join(ROOT, 'script.js'), 'utf8');

let pass = 0, fail = 0;
const failures = [];
const check = (label, cond, extra) => {
  if (cond) pass++;
  else { fail++; failures.push(label + (extra !== undefined ? ' — ' + extra : '')); }
};

/* ---------- the real source block, in a sandbox ---------- */
const start = script.indexOf('// ===== ASSET SOURCE');
const end = script.indexOf('// ===== MOD COMPATIBILITY WARNING');
check('the asset-source block is in script.js', start > 0 && end > start);

const sandbox = {
  console,
  encodeURIComponent,
  URL,
  location: { href: 'https://brahyangabi.github.io/' },
  fetch: () => { throw new Error('fetch was not stubbed'); },
};
vm.createContext(sandbox);

const api = vm.runInContext(
  script.slice(start, end) + '\n;({ GX_SOURCES, gxBuildUrl, gxAnswers, resolveGameUrl });',
  sandbox
);
const { GX_SOURCES, gxBuildUrl, gxAnswers, resolveGameUrl } = api;

/* A fetch stub that records every call and answers by URL. */
let calls = [];
const stub = handler => {
  calls = [];
  sandbox.fetch = (url, opts) => {
    calls.push({ url, opts: opts || {} });
    try { return Promise.resolve(handler(String(url), opts || {})); }
    catch (e) { return Promise.reject(e); }
  };
};
const ok     = type => ({ ok: true,  type: type || 'basic', status: 200 });
const missing = () => ({ ok: false, type: 'basic', status: 404 });
const opaque = () => ({ ok: false, type: 'opaque', status: 0 });
const reject = () => { throw new TypeError('Failed to fetch'); };

const PIXEL = 'Pixel Client';
const localPath = '/game/Pixel%20Client/index.html';

(async () => {

/* ---------- the list itself ---------- */
check('there is at least one mirror', GX_SOURCES.length > 0, GX_SOURCES.length);
check('every mirror names a base and its capabilities',
  GX_SOURCES.every(s => typeof s.base === 'string' && typeof s.cors === 'boolean' && typeof s.nav === 'boolean'));
check('every mirror base is https', GX_SOURCES.every(s => /^https:\/\//.test(s.base)));
check('every mirror base can carry /game/ (no trailing slash)',
  GX_SOURCES.every(s => !s.base.endsWith('/')));
check('this repository is on the list', GX_SOURCES.some(s => /Brahyangabi\/potato-Launcher\/main$/.test(s.base)));
check('a readable source exists for the fetch-based modes',
  GX_SOURCES.some(s => s.cors && /raw\.githubusercontent\.com/.test(s.base)));
check('raw.githack is not claimed to be readable',
  GX_SOURCES.filter(s => /raw\.githack\.com/.test(s.base)).every(s => s.cors === false));
check('a source that serves text/plain is not navigable',
  GX_SOURCES.filter(s => /raw\.githubusercontent\.com/.test(s.base)).every(s => s.nav === false));

/* ---------- the URL a folder becomes ---------- */
check('a space in the folder is encoded', gxBuildUrl(GX_SOURCES[0].base, PIXEL).endsWith(localPath),
  gxBuildUrl(GX_SOURCES[0].base, PIXEL));
check('a nested folder keeps its separator',
  gxBuildUrl('https://m.test', 'a/b').endsWith('/game/a/b/index.html'));

/* ---------- the local copy wins when it is there ---------- */
stub(url => ok());
let got = await resolveGameUrl(PIXEL, false);
check('the same-origin copy is used when it answers',
  got === new URL(localPath, sandbox.location.href).href, got);
check('and no mirror is asked', calls.length === 1, calls.length);
check('the local probe is a plain HEAD', calls[0].opts.method === 'HEAD' && !calls[0].opts.mode);

/* ---------- the mirror through the worker beats every cross-origin one ---------- */
stub(() => missing());
sandbox.ensureMirror = () => Promise.resolve(true);
got = await resolveGameUrl(PIXEL, false);
check('a worker that can serve the mirror keeps the client on this origin',
  got === 'https://brahyangabi.github.io/mirror/game/Pixel%20Client/index.html', got);
check('and nothing cross-origin is probed at all', calls.length === 1, calls.length);
got = await resolveGameUrl(PIXEL, true);
check('a mode that reads the text gets the same-origin URL too',
  /\/mirror\/game\/Pixel%20Client\/index\.html$/.test(String(got)), got);

sandbox.ensureMirror = () => Promise.reject(new Error('no worker here'));
stub((url, opts) => {
  if (url.includes('brahyangabi.github.io')) return missing();
  if (opts.mode === 'no-cors') return opaque();
  throw new TypeError('blocked');
});
got = await resolveGameUrl(PIXEL, false);
check('a worker that fails to register falls back to the cross-origin mirror',
  /raw\.githack\.com/.test(String(got)), got);
sandbox.ensureMirror = () => Promise.resolve(false);

/* ---------- a mirror without CORS still counts as an answer ---------- */
stub((url, opts) => {
  if (url.includes('brahyangabi.github.io')) return missing();
  if (opts.mode === 'no-cors') return opaque();   // raw.githack: served, unreadable
  throw new TypeError('Failed to fetch');         // a readable source: CORS refused
});
got = await resolveGameUrl(PIXEL, false);
check('a mirror that answers without CORS resolves instead of failing', !!got, got);
check('and it is the navigation-capable one', /raw\.githack\.com/.test(String(got)), got);
check('the mirror probe asks in no-cors mode',
  calls[1] && calls[1].opts.mode === 'no-cors', calls[1] && calls[1].opts.mode);
check('an opaque answer on its own is enough to launch', String(got).endsWith(localPath));

/* ---------- a read-only source is never navigated to ---------- */
stub((url, opts) => {
  if (url.includes('brahyangabi.github.io')) return missing();
  if (url.includes('raw.githubusercontent.com')) return ok('cors');  // readable...
  return reject();                                                    // ...and nothing else
});
got = await resolveGameUrl(PIXEL, false);
check('a source that would show source as source is not opened', got === null, got);

/* ---------- a read needs a readable source, and asks for it first ---------- */
stub((url, opts) => {
  if (url.includes('brahyangabi.github.io')) return missing();
  if (url.includes('raw.githubusercontent.com')) return ok('cors');
  if (opts.mode === 'no-cors') return opaque();
  return reject();
});
got = await resolveGameUrl(PIXEL, true);
check('a readable source is chosen when the text is needed',
  /raw\.githubusercontent\.com/.test(String(got)), got);
check('and it is asked before the unreadable ones',
  /raw\.githubusercontent\.com/.test(calls[1].url), calls[1].url);
check('the readable probe is a real fetch, not a no-cors one',
  !calls[1].opts.mode, calls[1].opts.mode);
check('an opaque answer does not satisfy a read',
  !calls.some(c => c.url === String(got) && c.opts.mode === 'no-cors'));

/* ---------- but an unreadable answer still beats no launch ---------- */
stub((url, opts) => {
  if (url.includes('brahyangabi.github.io')) return missing();
  if (opts.mode === 'no-cors') return opaque();
  throw new TypeError('Failed to fetch');
});
got = await resolveGameUrl(PIXEL, true);
check('when nothing is readable the navigation URL is returned anyway', !!got, got);
check('so the caller can fall back to opening it', /raw\.githack\.com/.test(String(got)), got);

/* ---------- nothing answers ---------- */
stub(() => reject());
got = await resolveGameUrl(PIXEL, false);
check('no mirror answering resolves to null', got === null, got);
check('every mirror was tried', calls.length === 1 + GX_SOURCES.filter(s => s.nav).length, calls.length);

/* ---------- the launch path uses both ---------- */
check('the launch asks for a readable source only when it will read',
  /const needsText = \(method !== 'regular' && method !== 'popup'\) \|\| isWispEnabled\(\)/.test(script));
check('and passes it to the resolver',
  /resolveGameUrl\(launchVersion, needsText\)/.test(script));
check('there is a direct-launch fallback for a build that cannot be read',
  /function _launchDirect\(absUrl, why\)/.test(script));
check('every fetch failure tries it before giving up',
  (script.match(/if \(_launchDirect\(absUrl, err2?\.message\)\) return;/g) || []).length === 4,
  (script.match(/if \(_launchDirect\(absUrl, err2?\.message\)\) return;/g) || []).length);
check('the fallback opens the real URL', /window\.open\(absUrl, '_blank'/.test(script));
check('and says what is off', /WISP and profile sync are off for this launch/.test(script));
check('the regular path still opens the mirror directly',
  /focusGameWindow\(window\.open\(absUrl, '_blank'\)\);\n        setStatus\('LAUNCHED'\)/.test(script));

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
})();
