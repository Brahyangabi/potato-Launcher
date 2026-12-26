/* A jar the user added must never be launched from a repository URL.
 *
 * Only a jar that is really in the repository (a `sample` entry from the
 * repo manifest) may be carried as a URL to the site. A jar added in this
 * browser travels as its bytes (a data URL). A jar too large to inline, or a
 * name remembered from before the store existed, has no bytes to carry, so it
 * is not launched at all — it must not be guessed into a repo URL, which 404s.
 * Renaming a file changes nothing: the decision is by where the bytes came from.
 *
 * These checks run the launcher's own code (`forgejsMods`, `injectForgeJsIntoHtml`)
 * with a fake fetch, a fake jar store, and read the injected config.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const script = fs.readFileSync(path.join(ROOT, 'script.js'), 'utf8');
const jarMetaSource = fs.readFileSync(path.join(ROOT, 'tools', 'forgejs', 'jar-meta.js'), 'utf8');
const storeSource = fs.readFileSync(path.join(ROOT, 'tools', 'forgejs', 'jar-store.js'), 'utf8');
const APPLESKIN = new Uint8Array(fs.readFileSync(path.join(ROOT, 'AppleSkin-mc1.12-1.0.14.jar')));

let pass = 0;
const failures = [];
const check = (label, cond, extra) => {
  if (cond) pass++;
  else failures.push(label + (extra !== undefined ? ' — ' + extra : ''));
};

async function launch({ storedJars, remembered, readOverride }) {
  const sandbox = {
    console, URL, JSON, encodeURIComponent, encodeURI, TextDecoder,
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
  vm.createContext(sandbox);
  vm.runInContext(jarMetaSource, sandbox);
  vm.runInContext(storeSource, sandbox);
  if (readOverride) readOverride(sandbox.ForgeJarMeta);
  sandbox.ForgeJarStore = Object.assign(sandbox.ForgeJarStore || {}, {
    all: async () => storedJars.map(r => Object.assign({}, r)),
    put: async () => ({}), remove: async () => true,
    toBase64: b => Buffer.from(b).toString('base64')
  });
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

const byName = (config, name) => config.jars.find(j => j.name === name);

(async () => {
  /* 1. A remembered name with no bytes (old drag-and-drop) must not get a repo URL. */
  {
    const { config } = await launch({
      storedJars: [],
      remembered: [{ jar: 'oldmod-2.0.jar', id: 'oldmod', name: 'OldMod', version: '2.0' }]
    });
    check('remembered name is not carried as a URL', !byName(config, 'oldmod-2.0.jar'),
      JSON.stringify(byName(config, 'oldmod-2.0.jar')));
    check('no carried jar points at the site for a non-repo name',
      config.jars.every(j => !/^https:/.test(j.url) || /AppleSkin/.test(j.name)));
  }

  /* 2. An oversized user jar (over the inline limit) has no bytes to carry: no repo URL. */
  {
    const BIG = new Uint8Array(7 * 1024 * 1024);
    BIG.set(APPLESKIN);
    const { mods, config } = await launch({
      storedJars: [{ name: 'bigmod-1.0.jar', size: BIG.length, bytes: BIG.buffer, mods: [], note: null }],
      readOverride: meta => {
        meta.readBytes = async (bytes, name) => ({
          mods: [{ name: 'Big', id: 'big', version: '1.0', jar: name }], note: null, mixin: false
        });
      }
    });
    check('oversized user jar is not carried as a URL', !byName(config, 'bigmod-1.0.jar'),
      JSON.stringify(byName(config, 'bigmod-1.0.jar')));
    check('oversized user jar is not given a repo URL', config.jars.every(j => !/^https:/.test(j.url) || /AppleSkin/.test(j.name)));
    check('oversized user jar mod is listed, not dropped', mods.list.some(m => m.jar === 'bigmod-1.0.jar'));
    check('oversized user jar mod has no bytes to launch with', mods.list.filter(m => m.jar === 'bigmod-1.0.jar').every(m => !m.jarData));
    check('oversized user jar gets a note saying why', mods.notes.some(n => /bigmod-1\.0\.jar: too large/.test(n)), JSON.stringify(mods.notes));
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

  /* 4. The real repository jar still gets its repo URL. */
  {
    const { config } = await launch({ storedJars: [] });
    const row = byName(config, 'AppleSkin-mc1.12-1.0.14.jar');
    check('repo jar still carried by URL', !!row && /^https:\/\/brahyangabi\.github\.io\/launcher\/AppleSkin/.test(row.url), row && row.url);
  }

  const total = pass + failures.length;
  console.log('user jar url: ' + pass + ' passed, ' + failures.length + ' failed');
  failures.forEach(f => console.log('  FAIL: ' + f));
  process.exit(failures.length ? 1 : 0);
})().catch(e => { console.log('crashed: ' + (e && e.stack || e)); process.exit(2); });
