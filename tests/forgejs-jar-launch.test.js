/* What a launch carries, when the jars are not all in the repository.
 *
 * The panel is only half of "add a jar from the launcher": the launch has to take
 * that jar with it. The client runs in a different document (a blob page, or a
 * window written after a fetch), so it cannot read this origin's IndexedDB — the
 * bytes have to travel inside the page, as a data URL, and the page has to be told
 * about every jar rather than only the first one.
 *
 * These checks run the launcher's own code (`forgejsMods`, `injectForgeJsIntoHtml`)
 * with a fake fetch and a fake store, and read the injected config it produces.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const script = fs.readFileSync(path.join(ROOT, 'script.js'), 'utf8');

let pass = 0;
const failures = [];
const check = (label, cond, extra) => {
  if (cond) pass++;
  else failures.push(label + (extra !== undefined ? ' — ' + extra : ''));
};

/* the jar reader and the store, in the shape the page has them */
const jarMetaSource = fs.readFileSync(path.join(ROOT, 'tools', 'forgejs', 'jar-meta.js'), 'utf8');
const storeSource = fs.readFileSync(path.join(ROOT, 'tools', 'forgejs', 'jar-store.js'), 'utf8');

const JAR = new Uint8Array(fs.readFileSync(path.join(ROOT, 'AppleSkin-mc1.12-1.0.14.jar')));
const OTHER = new Uint8Array(fs.readFileSync(path.join(ROOT, 'worldedit-forge-mc1.12.2-6.1.10-dist.jar')));

const sandbox = {
  console,
  URL,
  JSON,
  encodeURIComponent,
  encodeURI,
  TextDecoder,
  btoa: s => Buffer.from(s, 'binary').toString('base64'),
  atob: s => Buffer.from(s, 'base64').toString('binary'),
  setTimeout,
  location: { href: 'https://brahyangabi.github.io/launcher/index.html' },
  catalogById: id => (id === '1.12.2-forgejs'
    ? { id, patch: 'forgejs', base: '1.12.2', name: '1.12.2' } : null),
  fetch: null,
  document: {
    addEventListener() {},
    getElementById() { return null; },
    querySelectorAll() { return []; }
  }
};
vm.createContext(sandbox);
vm.runInContext(jarMetaSource, sandbox);
vm.runInContext(storeSource, sandbox);

/* the store: the two jars a user added from the launcher, as bytes */
const storedJars = [
  { name: 'AppleSkin-mc1.12-1.0.14.jar', size: JAR.length, bytes: JAR.slice().buffer, mods: [], note: null },
  { name: 'worldedit-forge-mc1.12.2-6.1.10-dist.jar', size: OTHER.length, bytes: OTHER.slice().buffer, mods: [], note: null },
  /* a library: a real zip as far as the reader is concerned, but mcmod.info
   * names no mods — its value to the launch is its classes, not an entry */
  { name: 'library-lib.jar', size: 4, bytes: new Uint8Array([1, 2, 3, 4]).buffer, mods: [], note: null },
  /* a jar the reader cannot open: listed with its reason, never carried */
  { name: 'broken.jar', size: 4, bytes: new Uint8Array([9, 9, 9, 9]).buffer, mods: [], note: null }
];
sandbox.ForgeJarStore = {
  all: async () => storedJars.map(row => Object.assign({}, row)),
  put: async () => ({}),
  remove: async () => true,
  toBase64: bytes => Buffer.from(bytes).toString('base64')
};
const realReadBytes = sandbox.ForgeJarMeta.readBytes;
sandbox.ForgeJarMeta.readBytes = async function (bytes, name) {
  if (name === 'library-lib.jar') return { jar: name, mods: [], note: 'mcmod.info lists no mods' };
  if (name === 'broken.jar') throw new Error('the central directory is missing');
  return realReadBytes.call(this, bytes, name);
};
/* the manifest: one jar in the repository, and the same AppleSkin the user added —
 * the repository copy is the one that should be launched */
const MANIFEST = {
  jars: [
    { name: 'AppleSkin-mc1.12-1.0.14.jar', path: 'AppleSkin-mc1.12-1.0.14.jar', size: JAR.length, forge: true, note: null },
    { name: 'fabric-api-0.161.0+26.2.jar', path: 'fabric-api-0.161.0+26.2.jar', size: 2566123, forge: false,
      note: 'no mcmod.info - not a Forge 1.12.2 mod' }
  ]
};
const fetched = [];
sandbox.fetch = async (url) => {
  const href = String(url);
  fetched.push(href);
  if (/jars\.json/.test(href)) {
    return { ok: true, json: async () => MANIFEST };
  }
  if (href.indexOf('AppleSkin-mc1.12-1.0.14.jar') >= 0) {
    return { ok: true, arrayBuffer: async () => JAR.slice().buffer };
  }
  return { ok: false, status: 404 };
};

vm.runInContext(script, sandbox);

(async () => {
  const mods = await sandbox.forgejsMods();

  check('the manifest jar is offered', mods.jars.some(j => j.name === 'AppleSkin-mc1.12-1.0.14.jar' && j.source === 'repo'),
    JSON.stringify(mods.jars.map(j => j.name)));
  check('the Fabric jar is listed by name with its reason, and never fetched',
    mods.jars.some(j => j.name === 'fabric-api-0.161.0+26.2.jar' && /not a Forge/.test(String(j.note)))
    && !fetched.some(u => /fabric-api/.test(u)),
    JSON.stringify(fetched));
  check('a jar added in this browser is listed as added',
    mods.jars.some(j => j.name === 'worldedit-forge-mc1.12.2-6.1.10-dist.jar' && j.source === 'user'),
    JSON.stringify(mods.jars.map(j => j.source + ':' + j.name)));
  check('a jar present in the repository is not listed twice',
    mods.jars.filter(j => j.name === 'AppleSkin-mc1.12-1.0.14.jar').length === 1,
    JSON.stringify(mods.jars.map(j => j.name)));

  const html = '<html><body><div id="game"></div></body></html>';
  const out = sandbox.injectForgeJsIntoHtml(html, '1.12.2-forgejs',
    { epilogue: '/* e */', boot: '/* b */', forge: '/* f */', runtime: '/* r */', jarMeta: '/* m */', mods });

  const configText = /window\.__forgejsConfig = (\{.*?\});/.exec(out);
  check('the launch injects a config', !!configText);
  let config = null;
  try { config = JSON.parse(configText[1]); } catch (e) { config = null; }
  check('and the config parses', !!config, configText && configText[1].slice(0, 120));
  check('it carries a list of jars, not one jar', Array.isArray(config && config.jars) && config.jars.length >= 2,
    JSON.stringify(config && config.jars && config.jars.map(j => j.name)));
  check('the jar from the repository is a URL to the site',
    config.jars.some(j => j.name === 'AppleSkin-mc1.12-1.0.14.jar' && /^https:/.test(j.url)),
    JSON.stringify(config.jars.find(j => /AppleSkin/.test(j.name))));
  const userJar = config.jars.find(j => /worldedit/.test(j.name));
  const dataUrlShape = 'data:application/java-archive;base64,';
  check('the jar added in the browser travels as its own bytes',
    !!userJar && String(userJar.url).slice(0, dataUrlShape.length) === dataUrlShape,
    JSON.stringify(userJar && String(userJar.url).slice(0, 40)));
  check('and those bytes are the jar itself',
    !!userJar && Buffer.from(userJar.url.split(',')[1], 'base64').length === OTHER.length,
    userJar && Buffer.from(userJar.url.split(',')[1], 'base64').length);
  check('the single-jar config of an older page still has its jarUrl',
    typeof config.jarUrl === 'string' && config.jarUrl.length > 0);
  check('the Fabric jar is not carried: it is not a Forge mod',
    !config.jars.some(j => /fabric-api/.test(j.name)), JSON.stringify(config.jars.map(j => j.name)));

  /* the classpath carries jars no mod entry names — a library the mods depend
   * on arrives as its own row, or its classes never resolve */
  const libJar = config.jars.find(j => j.name === 'library-lib.jar');
  check('a library jar with no mods still reaches the classpath as bytes',
    !!libJar && String(libJar.url).slice(0, dataUrlShape.length) === dataUrlShape,
    JSON.stringify(config.jars.map(j => j.name)));
  const libRow = (mods.jars || []).find(j => j.name === 'library-lib.jar');
  check('its row in the jar list carries the same bytes for the panel to see',
    !!libRow && String(libRow.jarData || '').slice(0, dataUrlShape.length) === dataUrlShape,
    libRow && Object.keys(libRow).join(','));
  check('a jar that cannot be read is listed with its reason but never carried',
    !!(mods.jars || []).find(j => j.name === 'broken.jar' && /central directory/.test(String(j.note)))
    && !config.jars.some(j => j.name === 'broken.jar'),
    JSON.stringify(config.jars.map(j => j.name)));

  const pinned = 'ab'.repeat(32);
  const pinnedHtml = sandbox.injectForgeJsIntoHtml(html, '1.12.2-forgejs', {
    mods: { list: [{ jar: 'fixture.jar', sample: true }, { jar: 'fixture.jar', sample: true, sha256: pinned }] }, requireJarSha256: true
  });
  const pinConfig = JSON.parse(/window\.__forgejsConfig = (\{.*?\});/.exec(pinnedHtml)[1]);
  check('launch carries the trusted pin once per JAR and preserves the strict policy',
    pinConfig.requireJarSha256 === true && pinConfig.jars.length === 1 && pinConfig.jars[0].sha256 === pinned);

  const modsText = /window\.__forgejsMods = (\[.*?\]);window/.exec(out);
  check('the mod list is still injected', !!modsText);
  check('and it does not repeat the jar bytes in every entry',
    !!modsText && modsText[1].indexOf('data:application') < 0, modsText && modsText[1].slice(0, 80));

  if (failures.length) {
    failures.forEach(f => console.log('  FAIL ' + f));
    console.log('\njar launch: ' + pass + ' passed, ' + failures.length + ' failed');
    process.exit(1);
  }
  console.log('jar launch: ' + pass + ' passed, 0 failed');
})().catch(error => {
  console.log('jar launch: crashed — ' + (error && error.stack || error));
  process.exit(1);
});
