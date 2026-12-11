/* The mirror, made same-origin.
 *
 * `game/` is 2.4 GB and cannot be published, so the client is opened from a mirror — and a client on
 * raw.githack.com is a different origin, with its own localStorage. That is why the username, the
 * skin and the resource packs the launcher writes are missing from a launched client: they are
 * written in the launcher's origin and read in the mirror's. `mirror-sw.js` answers `/mirror/…`
 * from the mirror inside this origin, so there is only one origin again.
 *
 * This runs the worker's own code — the real file, with the real mapping and the real response
 * building — against a fetch that answers like raw.githubusercontent.com does (CORS, `text/plain`
 * for everything), because the two things that can go wrong here are the path mapping and the
 * content type, and both are invisible until a browser refuses to parse the result.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
let pass = 0, fail = 0;
const failures = [];
const check = (label, cond, extra) => {
  if (cond) pass++;
  else { fail++; failures.push(label + (extra !== undefined ? ' — ' + extra : '')); }
};

const SCOPE = 'https://brahyangabi.github.io/potato-Launcher/';

/* ---------- the worker, loaded the way a browser loads it ---------- */
const handlers = {};
let skipped = false;
let claimed = false;
let fetchCalls = [];

const sandbox = {
  console,
  URL,
  Headers,
  Response,
  Request,
  Promise,
  module: { exports: {} },
  fetch: async (...args) => {
    fetchCalls.push(args);
    return sandbox.__answer(args);
  },
  __answer: async () => new Response('', { status: 200 })
};
sandbox.self = {
  location: { origin: 'https://brahyangabi.github.io' },
  registration: { scope: SCOPE },
  addEventListener: (type, fn) => { handlers[type] = fn; },
  skipWaiting: () => { skipped = true; },
  clients: { claim: () => { claimed = true; return Promise.resolve(); } }
};
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'mirror-sw.js'), 'utf8'), sandbox, { filename: 'mirror-sw.js' });

const sw = sandbox.module.exports;
check('the worker exposes what it maps', typeof sw.upstreamPath === 'function' &&
  typeof sw.typeOf === 'function' && typeof sw.fromUpstream === 'function');

/* ---------- which requests are its business ---------- */
check('a mirrored client is mapped onto the repository path',
  sw.upstreamPath('/potato-Launcher/mirror/game/Pixel%20Client/index.html', '/potato-Launcher/') ===
  'game/Pixel%20Client/index.html');
check('a page that is in the deploy is not touched',
  sw.upstreamPath('/potato-Launcher/index.html', '/potato-Launcher/') === null);
check('another site on the same host is not touched',
  sw.upstreamPath('/other-repo/mirror/game/x/index.html', '/potato-Launcher/') === null);
check('a path that climbs out of the prefix is refused',
  sw.upstreamPath('/potato-Launcher/mirror/../../etc/passwd', '/potato-Launcher/') === null);
check('and so is the bare prefix', sw.upstreamPath('/potato-Launcher/mirror/', '/potato-Launcher/') === null);

/* ---------- what the browser is told it is ---------- */
check('a document is served as html', /text\/html/.test(sw.typeOf('game/x/index.html')), sw.typeOf('game/x/index.html'));
check('a game is served as javascript', /javascript/.test(sw.typeOf('game/x/classes.js')), sw.typeOf('game/x/classes.js'));
check('a pack is served as bytes', sw.typeOf('game/x/assets.epk') === 'application/octet-stream');
check('an extension nobody listed is bytes too', sw.typeOf('game/x/thing.bin') === 'application/octet-stream');
check('packs are cached outright', /max-age/.test(sw.caching('game/x/assets.epk')));
check('the game is revalidated, not re-downloaded: stored, but always checked',
  sw.caching('game/x/classes.js') === 'no-cache' && !/no-store/.test(sw.caching('game/x/classes.js')));

/* ---------- the upstream is raw.githubusercontent, and it says text/plain ---------- */
check('the upstream is the raw host, not githack — a worker fetch is still CORS',
  /^https:\/\/raw\.githubusercontent\.com\//.test(sw.UPSTREAM), sw.UPSTREAM);

/* ---------- one response, built from an upstream that lies about its type ---------- */
const request = new Request(SCOPE + 'mirror/game/x/index.html');
(async () => {
  sandbox.__answer = async () => new Response('<html>hi</html>', {
    status: 200, headers: { 'content-type': 'text/plain; charset=utf-8', etag: 'abc' }
  });
  fetchCalls = [];
  const response = await sw.fromUpstream('game/x/index.html', request);
  check('the body is passed through', (await response.text()) === '<html>hi</html>');
  check('and the type is corrected, because the upstream says text/plain',
    /text\/html/.test(response.headers.get('content-type')), response.headers.get('content-type'));
  check('with the upstream validator kept', response.headers.get('etag') === 'abc');
  check('fetched from the upstream path', /raw\.githubusercontent\.com\/.*\/game\/x\/index\.html$/.test(fetchCalls[0][0]),
    fetchCalls[0] && fetchCalls[0][0]);

  const ranged = new Request(SCOPE + 'mirror/game/x/assets.epk', { headers: { range: 'bytes=0-99' } });
  fetchCalls = [];
  await sw.fromUpstream('game/x/assets.epk', ranged);
  check('a range request takes its range with it', fetchCalls[0][1] && fetchCalls[0][1].headers &&
    fetchCalls[0][1].headers.range === 'bytes=0-99');

  sandbox.__answer = async () => new Response('nope', { status: 404, statusText: 'Not Found' });
  const missing = await sw.fromUpstream('game/none/index.html', request);
  check('a file the mirror does not have is a 404 that names it',
    missing.status === 404 && /game\/none\/index\.html/.test(await missing.text()));

  sandbox.__answer = async () => { throw new TypeError('getaddrinfo ENOTFOUND'); };
  const unreachable = await sw.fromUpstream('game/x/index.html', request);
  check('an unreachable mirror is a 502, not a thrown event',
    unreachable.status === 502 && /could not be reached/.test(await unreachable.text()));

  /* ---------- the fetch handler ---------- */
  handlers.install({});
  check('the worker installed without waiting', skipped);
  let activated = false;
  handlers.activate({ waitUntil: () => { activated = true; } });
  check('and claimed the pages that are already open', claimed && activated);

  const respond = async url => {
    let answered = null;
    sandbox.__answer = async () => new Response('ok', { status: 200 });
    handlers.fetch({
      request: { method: 'GET', url, headers: new Headers() },
      respondWith: p => { answered = p; }
    });
    return answered ? await answered : null;
  };

  const answered = await respond(SCOPE + 'mirror/game/x/index.html');
  check('a mirrored request is answered by the worker', !!answered && answered.status === 200);
  check('a same-origin page is not', (await respond(SCOPE + 'index.html')) === null);
  check('another origin is not', (await respond('https://example.com/potato-Launcher/mirror/game/x/index.html')) === null);

  let postAnswered = null;
  handlers.fetch({
    request: { method: 'POST', url: SCOPE + 'mirror/game/x/index.html', headers: new Headers() },
    respondWith: p => { postAnswered = p; }
  });
  check('a POST is never answered from a cache of a GET', postAnswered === null);

  /* ---------- and the launcher prefers it ---------- */
  const script = fs.readFileSync(path.join(ROOT, 'script.js'), 'utf8');
  check('the launcher registers the worker', /serviceWorker\.register\('mirror-sw\.js'\)/.test(script));
  check('and waits for it to control the page, not just for the file to parse',
    /controllerchange/.test(script) && /serviceWorker\.controller/.test(script));
  check('a browser without service workers falls back instead of failing',
    /!\('serviceWorker' in navigator\)/.test(script) && /Promise\.resolve\(false\)/.test(script));
  check('the mirror URL is same-origin, which is the entire point',
    /new URL\('mirror\/game\/' \+ encoded \+ '\/index\.html', location\.href\)/.test(script));
  check('and it is preferred over a cross-origin mirror', (() => {
    const at = script.indexOf('async function resolveGameUrl');
    const body = script.slice(at, at + 2000);
    return body.indexOf("'mirror/game/'") > 0 && body.indexOf("'mirror/game/'") < body.indexOf('gxBuildUrl');
  })());

  const workflow = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'static.yml'), 'utf8');
  check('the deploy does not exclude the worker', !/--exclude '[^']*mirror-sw[^']*'/.test(workflow));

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
