/* A jar the user added must reach the game from its own bytes, never from a
 * same-named repository path.
 *
 * Only a jar that is really in the repository (a `sample` entry from the repo
 * manifest) may be carried as a URL to the site. A jar added in this browser
 * travels as its bytes: a data URL when it is small, or a staged URL in Cache
 * Storage when it is too big to inline. A name remembered from before the store
 * existed has no bytes, so it is not launched — it must not be guessed into a repo
 * URL, which 404s. Renaming a file changes nothing: the decision is by where the
 * bytes came from.
 *
 * These checks run the launcher's own code (`forgejsMods`, `injectForgeJsIntoHtml`)
 * with a fake fetch, a fake jar store and a fake Cache Storage, and read the
 * injected config.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { webcrypto } = require('crypto');

const ROOT = path.join(__dirname, '..');
const script = fs.readFileSync(path.join(ROOT, 'script.js'), 'utf8');
const jarMetaSource = fs.readFileSync(path.join(ROOT, 'tools', 'forgejs', 'jar-meta.js'), 'utf8');
const storeSource = fs.readFileSync(path.join(ROOT, 'tools', 'forgejs', 'jar-store.js'), 'utf8');
const APPLESKIN = new Uint8Array(fs.readFileSync(path.join(ROOT, 'AppleSkin-mc1.12-1.0.14.jar')));
const STAGED = /^https:\/\/brahyangabi\.github\.io\/launcher\/forgejs-jars\/[0-9a-f]{64}\.jar$/;
const BIG_SIZE = 7 * 1024 * 1024;   /* over the 6 MB inline limit */

let pass = 0;
const failures = [];
const check = (label, cond, extra) => {
  if (cond) pass++;
  else failures.push(label + (extra !== undefined ? ' — ' + extra : ''));
};

/* Cache Storage as the page sees it: a Map of url -> Response, shared between launches */
function fakeCacheStorage() {
  const caches = new Map();
  const open = async (name) => {
    if (!caches.has(name)) caches.set(name, new Map());
    const entries = caches.get(name);
    return {
      match: async (url) => entries.get(String(url)) ? entries.get(String(url)).clone() : undefined,
      put: async (url, res) => { entries.set(String(url), res); },
      keys: async () => [...entries.keys()].map(url => ({ url })),
      delete: async (req) => entries.delete(req.url)
    };
  };
  return { open, _entries: (name) => caches.get(name) || new Map() };
}

async function launch({ storedJars, remembered, readOverride, cacheStorage, noCaches, failRead }) {
  const sandbox = {
    console, URL, JSON, encodeURIComponent, encodeURI, TextDecoder, Response, Blob,
    crypto: webcrypto,
    btoa: s => Buffer.from(s, 'binary').toString('base64'),
    atob: s => Buffer.from(s, 'base64').toString('binary'),
    setTimeout,
    location: { href: 'https://brahyangabi.github.io/launcher/index.html' },
    catalogById: id => (id === '1.12.2-forgejs' ? { id, patch: 'forgejs', base: '1.12.2', name: '1.12.2' } : null),
    fetch: null,
    document: { addEventListener() {}, getElementById() { return null; }, querySelectorAll() { return []; } },
    localStorage: {
      _d: {},
      getItem(k) { return Object.prototype.hasOwnProperty.call(this._d, k) ? this._d[k] : null; },
      setItem(k, v) { this._d[k] = String(v); }
    }
  };
  if (!noCaches) sandbox.caches = cacheStorage || fakeCacheStorage();
  vm.createContext(sandbox);
  vm.runInContext(jarMetaSource, sandbox);
  vm.runInContext(storeSource, sandbox);
  if (readOverride) readOverride(sandbox.ForgeJarMeta);
  sandbox.ForgeJarStore = Object.assign(sandbox.ForgeJarStore || {}, {
    all: async () => storedJars.map(r => Object.assign({}, r)),
    put: async () => ({}), remove: async () => true,
    toBase64: b => Buffer.from(b).toString('base64')
  });
  if (failRead) sandbox.ForgeJarStore.all = async () => { throw new Error('the store is locked'); };
  if (remembered) sandbox.localStorage.setItem('potato.forgejs.mods', JSON.stringify(remembered));

  const MANIFEST = { jars: [{ name: 'AppleSkin-mc1.12-1.0.14.jar', path: 'AppleSkin-mc1.12-1.0.14.jar', size: APPLESKIN.length, forge: true, note: null }] };
  sandbox.fetch = async (url) => {
    const href = String(url);
    if (/jars\.json/.test(href)) return { ok: true, json: async () => MANIFEST };
    if (href.indexOf('AppleSkin-mc1.12-1.0.14.jar') >= 0) return { ok: true, arrayBuffer: async () => APPLESKIN.slice().buffer };
    return { ok: false, status: 404 };
  };
  vm.runInContext(script, sandbox);

  const mods = await sandbox.forgejsMods();
  const out = sandbox.injectForgeJsIntoHtml('<html><body></body></html>', '1.12.2-forgejs',
    { epilogue: '', boot: '', forge: '', runtime: '', jarMeta: '', mods });
  const config = JSON.parse(/window\.__forgejsConfig = (\{.*?\});/.exec(out)[1]);
  return { mods, config };
}

/* a jar of `size` bytes that still reads as AppleSkin */
function bigJar(size) {
  const big = new Uint8Array(size);
  big.set(APPLESKIN);
  return big;
}
const mockBig = (meta) => {
  meta.readBytes = async (bytes, name) => ({
    mods: [{ name: 'Big', id: 'big', version: '1.0', jar: name }], note: null, mixin: false
  });
};
const byName = (config, name) => config.jars.find(j => j.name === name);
const onlyRepoUrls = (config) => config.jars.every(j => !/^https:/.test(j.url) || /AppleSkin/.test(j.name) || STAGED.test(j.url));

(async () => {
  /* 1. A remembered name with no bytes (old drag-and-drop) must not get a repo URL. */
  {
    const { config } = await launch({
      storedJars: [],
      remembered: [{ jar: 'oldmod-2.0.jar', id: 'oldmod', name: 'OldMod', version: '2.0' }]
    });
    check('remembered name is not carried as a URL', !byName(config, 'oldmod-2.0.jar'),
      JSON.stringify(byName(config, 'oldmod-2.0.jar')));
    check('no carried jar points at the site for a non-repo name', onlyRepoUrls(config));
  }

  /* 2. An oversized user jar is staged in Cache Storage and carried by that URL. */
  {
    const cacheStorage = fakeCacheStorage();
    const { mods, config } = await launch({
      storedJars: [{ name: 'bigmod-1.0.jar', size: BIG_SIZE, bytes: bigJar(BIG_SIZE).buffer, mods: [], note: null }],
      readOverride: mockBig, cacheStorage
    });
    const row = byName(config, 'bigmod-1.0.jar');
    check('oversized user jar is carried', !!row, JSON.stringify(config.jars.map(j => j.name)));
    check('oversized user jar is carried by a staged same-site URL', !!row && STAGED.test(row.url), row && row.url);
    check('the staged jar is really in Cache Storage',
      !!row && cacheStorage._entries('launcher-jars').has(row.url));
    check('oversized user jar mod is listed with its URL', mods.list.some(m => m.jar === 'bigmod-1.0.jar' && STAGED.test(m.jarData || '')));
    check('no oversized note once it is staged', !mods.notes.some(n => /bigmod-1\.0\.jar/.test(n)), JSON.stringify(mods.notes));
    check('no oversized jar is given a repo URL', onlyRepoUrls(config));
  }

  /* 2b. The staged bytes are the jar's own bytes. */
  {
    const cacheStorage = fakeCacheStorage();
    const jar = bigJar(BIG_SIZE);
    const { config } = await launch({
      storedJars: [{ name: 'bigmod-1.0.jar', size: BIG_SIZE, bytes: jar.buffer, mods: [], note: null }],
      readOverride: mockBig, cacheStorage
    });
    const row = byName(config, 'bigmod-1.0.jar');
    const stored = row && cacheStorage._entries('launcher-jars').get(row.url);
    const staged = stored ? Buffer.from(await stored.arrayBuffer()) : null;
    check('the staged bytes equal the jar bytes', !!staged && staged.length === BIG_SIZE && Buffer.compare(staged, Buffer.from(jar)) === 0,
      staged ? 'length ' + staged.length : 'nothing staged');
    check('the staged response is a jar', !!stored && stored.headers.get('content-type') === 'application/java-archive');
  }

  /* 2c. Without Cache Storage (an insecure page) an oversized jar is not launched, and says why. */
  {
    const { mods, config } = await launch({
      storedJars: [{ name: 'bigmod-1.0.jar', size: BIG_SIZE, bytes: bigJar(BIG_SIZE).buffer, mods: [], note: null }],
      readOverride: mockBig, noCaches: true
    });
    check('without Cache Storage the oversized jar is not carried', !byName(config, 'bigmod-1.0.jar'));
    check('without Cache Storage no repo URL is given', onlyRepoUrls(config));
    check('the note says it could not be readied', mods.notes.some(n => /bigmod-1\.0\.jar: could not be readied/.test(n)), JSON.stringify(mods.notes));
    check('its mod is listed but has no bytes to launch with', mods.list.filter(m => m.jar === 'bigmod-1.0.jar').every(m => !m.jarData));
  }

  /* 2d. The same bytes under two names are staged once: the name does not matter. */
  {
    const cacheStorage = fakeCacheStorage();
    const jar = bigJar(BIG_SIZE);
    const one = await launch({
      storedJars: [{ name: 'bigmod-1.0.jar', size: BIG_SIZE, bytes: jar.buffer, mods: [], note: null }],
      readOverride: mockBig, cacheStorage
    });
    const renamed = await launch({
      storedJars: [{ name: 'totally-other-name.jar', size: BIG_SIZE, bytes: jar.buffer, mods: [], note: null }],
      readOverride: mockBig, cacheStorage
    });
    const a = byName(one.config, 'bigmod-1.0.jar'), b = byName(renamed.config, 'totally-other-name.jar');
    check('renaming a staged jar gives the same URL', !!a && !!b && a.url === b.url, a && b && (a.url + ' vs ' + b.url));
    check('the same bytes are stored once', cacheStorage._entries('launcher-jars').size === 1,
      String(cacheStorage._entries('launcher-jars').size));
  }

  /* 2e. A staged jar that has left the store is dropped on the next launch. */
  {
    const cacheStorage = fakeCacheStorage();
    await launch({
      storedJars: [{ name: 'bigmod-1.0.jar', size: BIG_SIZE, bytes: bigJar(BIG_SIZE).buffer, mods: [], note: null }],
      readOverride: mockBig, cacheStorage
    });
    check('a jar is staged before it is removed', cacheStorage._entries('launcher-jars').size === 1);
    await launch({ storedJars: [], cacheStorage });
    check('a jar removed from the store is pruned from the cache', cacheStorage._entries('launcher-jars').size === 0,
      String(cacheStorage._entries('launcher-jars').size));
  }

  /* 2f. An unreadable store is not an empty one: nothing staged is pruned, so a game
   * still booting from a copy keeps its jar. */
  {
    const cacheStorage = fakeCacheStorage();
    const first = await launch({
      storedJars: [{ name: 'bigmod-1.0.jar', size: BIG_SIZE, bytes: bigJar(BIG_SIZE).buffer, mods: [], note: null }],
      readOverride: mockBig, cacheStorage
    });
    const url = byName(first.config, 'bigmod-1.0.jar').url;
    const locked = await launch({ storedJars: [], failRead: true, cacheStorage });
    check('a locked store is reported', locked.mods.notes.some(n => /could not be read/.test(n)), JSON.stringify(locked.mods.notes));
    check('a locked store prunes nothing', cacheStorage._entries('launcher-jars').has(url),
      String(cacheStorage._entries('launcher-jars').size));
  }

  /* 3. A user jar under any other name travels as its bytes. */
  {
    const { config } = await launch({
      storedJars: [{ name: 'AppleSkin-mc1.12-1.0.14.jar', size: APPLESKIN.length, bytes: APPLESKIN.slice().buffer, mods: [], note: null }]
    });
    const row = byName(config, 'AppleSkin-mc1.12-1.0.14.jar');
    check('user copy of a repo-named jar is carried', !!row);
    /* one row per file name: the repository jar of that name wins (it is in the
     * manifest, so the URL resolves), exactly as the panel already decides */
    check('repo-named copy resolves to the repository jar that really exists',
      row && /^https:\/\/brahyangabi\.github\.io\/launcher\/AppleSkin-mc1\.12-1\.0\.14\.jar$/.test(row.url), row && row.url);
  }
  {
    const { config } = await launch({
      storedJars: [{ name: 'Renamed.jar', size: APPLESKIN.length, bytes: APPLESKIN.slice().buffer, mods: [], note: null }]
    });
    const row = byName(config, 'Renamed.jar');
    check('renamed user jar is carried as data', !!row && /^data:/.test(row.url), row && row.url && row.url.slice(0, 60));
    check('renamed user jar is not given a repo URL', !row || !/brahyangabi/.test(row.url));
  }

  /* 3b. The game page recognises a staged URL by the pattern in forge.js, and reads
   * it from the cache name that forge.js names. Both come from the launcher's own
   * stage(): this is the contract between the two files. */
  {
    const forgeSource = fs.readFileSync(path.join(ROOT, 'tools', 'forgejs', 'page', 'forge.js'), 'utf8');
    const pattern = /var STAGED_JAR = (\/.*\/);/.exec(forgeSource);
    const cacheName = /var STAGED_JAR_CACHE = '([^']+)';/.exec(forgeSource);
    check('forge.js names the staged-jar pattern and cache', !!pattern && !!cacheName);
    const cacheStorage = fakeCacheStorage();
    const { config } = await launch({
      storedJars: [{ name: 'bigmod-1.0.jar', size: BIG_SIZE, bytes: bigJar(BIG_SIZE).buffer, mods: [], note: null }],
      readOverride: mockBig, cacheStorage
    });
    const row = byName(config, 'bigmod-1.0.jar');
    check('the pattern in forge.js matches what the launcher stages',
      !!pattern && !!row && new RegExp(pattern[1].slice(1, -1)).test(row.url), row && row.url);
    check('forge.js reads from the cache jar-store.js writes to',
      !!cacheName && cacheStorage._entries(cacheName[1]).has(row.url));
  }

  /* 4. The real repository jar still gets its repo URL. */
  {
    const { config } = await launch({ storedJars: [] });
    const row = byName(config, 'AppleSkin-mc1.12-1.0.14.jar');
    check('repo jar still carried by URL', !!row && /^https:\/\/brahyangabi\.github\.io\/launcher\/AppleSkin/.test(row.url), row && row.url);
  }

  console.log('user jar url: ' + pass + ' passed, ' + failures.length + ' failed');
  failures.forEach(f => console.log('  FAIL: ' + f));
  process.exit(failures.length ? 1 : 0);
})().catch(e => { console.log('crashed: ' + (e && e.stack || e)); process.exit(2); });
