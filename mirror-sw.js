/* mirror-sw.js — the client, on the launcher's origin, without the client being in the deploy.
 *
 * The problem this solves is one sentence long: `game/` is 2.4 GB and cannot be published, so the
 * client is opened from a mirror, and a client on `raw.githack.com` is a *different origin*. It has
 * its own `localStorage`, its own IndexedDB and its own caches, so nothing the launcher wrote —
 * username, skin, cape, resource packs, servers — is there. `EaglerProfileBridge.syncForLaunch()`
 * writes into this origin; the client reads from that one. And a bare `fetch()` of the mirror is
 * refused by CORS anyway, so nothing can be rewritten on the way in either.
 *
 * A service worker fixes this by taking the client out of the mirror's origin entirely. The page
 * asks for `/mirror/game/Pixel%20Client/index.html` — a same-origin URL — and this worker answers
 * it by fetching the bytes from the mirror and handing them back. The browser sees one origin for
 * the launcher and the game, so the profile, the packs and the server list arrive the way they were
 * always meant to: as `localStorage` the client reads when it starts.
 *
 * Why raw.githubusercontent.com and not raw.githack.com: this is a `fetch()` from a service worker,
 * so CORS applies exactly as it did from the page, and raw.githack sends no `Access-Control-
 * Allow-Origin`. raw.githubusercontent sends it, and every file here is under GitHub's 100 MB git
 * limit by construction. Its `Content-Type` is `text/plain` for everything, which is why the
 * response is rebuilt below with a type the browser will actually parse.
 *
 * Nothing is buffered: the upstream body is passed through as a stream, so a 66 MB game or a
 * 300 MB pack costs the worker a socket and nothing else.
 */

const UPSTREAM = 'https://raw.githubusercontent.com/Brahyangabi/potato-Launcher/main/';
const FOLDER = 'mirror/';

/* A rewritten page needs a URL too, and a blob: URL is the worst one — it is not a location, a
 * refresh of a blob tab can fail outright, and the address bar shows an opaque prefix for a page
 * that is same-origin with the launcher anyway. So the launcher stores the finished HTML in Cache
 * Storage (shared between this origin's windows and this worker) under the exact URL it is about
 * to open, and marks the navigation with this query parameter. The worker answers that request
 * from the stored document; every other request keeps the plain mirror behavior. */
const PREPARED_CACHE = 'launcher-prepared';
const PREPARED_PARAM = 'prepared';

const TYPES = {
  html: 'text/html; charset=utf-8',
  htm: 'text/html; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  mjs: 'text/javascript; charset=utf-8',
  json: 'application/json; charset=utf-8',
  css: 'text/css; charset=utf-8',
  epk: 'application/octet-stream',
  jar: 'application/java-archive',
  png: 'image/png',
  jpg: 'image/jpeg',
  svg: 'image/svg+xml',
  mp3: 'audio/mpeg',
  ogg: 'audio/ogg',
  wav: 'audio/wav',
  txt: 'text/plain; charset=utf-8',
  wasm: 'application/wasm'
};

/* Packs are big and do not change under the same name between builds as often as the game does, so
 * they are cached for an hour; the game and the document are not cached at all, because a new build
 * publishes under the same URL and a stale `classes.js` is a bug report about the wrong thing. */
function caching(path) {
  if (/\.epk$/i.test(path)) return 'public, max-age=3600';
  /* `no-cache`, not `no-store`: the client and the game may be stored, but every launch asks the
   * upstream whether the copy is still current. That is one conditional request and a 304 for a
   * 66 MB file whose bytes almost never changed, instead of 66 MB every launch — and still a new
   * build the moment the tag moves, because the ETag comes from the file's own content. */
  return 'no-cache';
}

function typeOf(path) {
  const dot = path.lastIndexOf('.');
  const ext = dot < 0 ? '' : path.slice(dot + 1).toLowerCase();
  return TYPES[ext] || 'application/octet-stream';
}

/* `…/mirror/game/<folder>/index.html` → `game/<folder>/index.html`, or null when this request is
 * not the worker's business. A path that climbs out of the prefix is refused rather than rewritten:
 * the prefix is the whole of the worker's scope, and `..` in it means somebody is guessing. */
function upstreamPath(pathname, scopePath) {
  const prefix = scopePath + FOLDER;
  if (!pathname.startsWith(prefix)) return null;
  const path = pathname.slice(prefix.length);
  if (!path || path.indexOf('..') >= 0) return null;
  return path;
}

async function fromUpstream(path, request) {
  const url = UPSTREAM + path;
  let response;
  try {
    const headers = {};
    const range = request.headers.get('range');
    if (range) headers.range = range;
    response = await fetch(url, { headers, cache: 'no-cache' });
  } catch (e) {
    return new Response('the mirror could not be reached (' + url + '): ' + (e && e.message ? e.message : e), {
      status: 502, headers: { 'content-type': 'text/plain; charset=utf-8' }
    });
  }
  if (!response.ok) {
    return new Response('the mirror does not have ' + path + ' (' + response.status + ' ' +
      (response.statusText || '') + ') — ' + url, {
      status: response.status === 404 ? 404 : 502,
      headers: { 'content-type': 'text/plain; charset=utf-8' }
    });
  }

  const headers = new Headers();
  headers.set('content-type', typeOf(path));
  headers.set('cache-control', caching(path));
  /* a byte range has to keep its own semantics, so its headers are passed through as they came */
  ['content-range', 'accept-ranges', 'content-length', 'etag', 'last-modified'].forEach(name => {
    const value = response.headers.get(name);
    if (value) headers.set(name, value);
  });

  return new Response(response.body, { status: response.status, headers });
}

/* `…/index.html?prepared=1` → the document the launcher assembled for this launch. A miss is not
 * an error: the entry may already have been replaced by a newer launch, or never written in this
 * profile, and the mirror still has the file. */
async function servePrepared(request, scopePath) {
  try {
    const cache = await caches.open(PREPARED_CACHE);
    const hit = await cache.match(request);
    if (hit) return hit;
  } catch (e) { /* no Cache Storage here: the plain mirror answers */ }
  const path = upstreamPath(new URL(request.url).pathname, scopePath);
  if (path) return fromUpstream(path, request);
  /* not the worker's path at all — a local file in a dev deploy. This worker's own fetch is not
   * intercepted by this worker, so it goes to the network with the query still on it. */
  return fetch(request);
}

self.addEventListener('install', () => {
  /* take effect without waiting for every tab to close: the page that just registered this worker
   * is the one that wants to use it */
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  /* and take control of the pages that are already open, so a registration made during a launch is
   * in the path of that same launch */
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  let url;
  try { url = new URL(request.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return;

  const scopePath = new URL(self.registration.scope).pathname;

  if (url.searchParams.has(PREPARED_PARAM)) {
    event.respondWith(servePrepared(request, scopePath));
    return;
  }

  const path = upstreamPath(url.pathname, scopePath);
  if (!path) return;

  event.respondWith(fromUpstream(path, request));
});

/* the tests load this file without a service worker, so the bits they need are reachable */
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { upstreamPath, typeOf, caching, fromUpstream, servePrepared, PREPARED_CACHE, PREPARED_PARAM, UPSTREAM, FOLDER };
}
