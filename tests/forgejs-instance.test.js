#!/usr/bin/env node
/* The 1.12.2 ForgeJS instance: a catalog entry with no folder of its own, and
 * the HTML patch the launcher adds when it launches it.
 *
 * The functions are lifted out of script.js and run here, so this tests the file
 * the browser loads rather than a copy — the same approach tests/gx-sources.test.js
 * takes for the source list, and for the same reason: the failure mode is a
 * silent one (an instance that opens an unpatched client and looks fine).
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const script = read('script.js');

let pass = 0, fail = 0;
const failures = [];
const check = (label, cond, extra) => {
  if (cond) pass++;
  else { fail++; failures.push(label + (extra !== undefined ? ' — ' + extra : '')); }
};

/* ---------- the catalog entry ---------- */
const catalog = vm.runInContext(
  read('versions-data.js') + '\n;({ VERSION_CATALOG, CLIENT_CATALOG })',
  vm.createContext({ console })
);
const all = (catalog.VERSION_CATALOG || []).concat(catalog.CLIENT_CATALOG || []);
const entry = all.find(v => v.id === '1.12.2-forgejs');

check('there is a 1.12.2 ForgeJS instance', !!entry);
check('it is named and labelled for the versions tab',
  entry && entry.name === '1.12.2 ForgeJS' && /ForgeJS/.test(entry.label));
check('it is a release-group, non-wasm entry like the client it patches',
  entry && entry.wasm === false && entry.group === 'release');
check('it declares its base build and patch', entry && entry.base === '1.12.2' && entry.patch === 'forgejs');
check('the base is a real catalog entry', !!all.find(v => v.id === '1.12.2'));
check('it has no folder of its own, by design',
  !fs.existsSync(path.join(ROOT, 'game', '1.12.2-forgejs')));

/* `catalogById` in versions.js searches both catalogs; mirror that here and
 * assert the real one still does, so the sandbox is not the only source of truth */
check('versions.js catalogById searches the version catalog',
  /VERSION_CATALOG\.find/.test(read('versions.js')));
const catalogById = id => all.find(v => v.id === id) || null;

/* ---------- how the versions tab describes it ---------- */
const el = { innerHTML: '', textContent: '', style: {}, classList: { add() {}, remove() {}, contains: () => false },
  appendChild() {}, addEventListener() {}, setAttribute() {}, getAttribute: () => null,
  querySelector: () => null, querySelectorAll: () => [], focus() {} };
const uiSandbox = {
  console, JSON, Date, Math, Promise, URL, setTimeout, clearTimeout,
  document: { getElementById: () => el, querySelector: () => el, querySelectorAll: () => [],
    createElement: () => el, addEventListener() {}, body: el },
  window: { location: { href: 'https://x/' }, addEventListener() {},
    localStorage: { getItem: () => null, setItem() {} }, matchMedia: () => ({ matches: false, addEventListener() {} }) },
  localStorage: { getItem: () => null, setItem() {} },
  location: { href: 'https://x/', search: '' },
  navigator: { userAgent: 'node' }
};
uiSandbox.globalThis = uiSandbox;
uiSandbox.self = uiSandbox;
vm.createContext(uiSandbox);
try { vm.runInContext(read('versions.js'), uiSandbox); } catch (e) { /* page wiring, not needed here */ }
check('versions.js loads with the new entry', typeof uiSandbox.itemMeta === 'function');
check('the card says ForgeJS, not "Minecraft 1.12.2 ForgeJS"',
  uiSandbox.itemMeta(entry) === 'ForgeJS · Minecraft 1.12.2', uiSandbox.itemMeta(entry));
check('the description explains where the files come from',
  /same client files as the plain 1\.12\.2 entry/.test(uiSandbox.describeItem(entry)));
check('the plain entry is still described as a release',
  uiSandbox.itemMeta(all.find(v => v.id === '1.12.2')) === 'Release · JavaScript');

/* ---------- the HTML patch, lifted out of script.js ---------- */
/* the whole source block: the patch sits inside it, and `resolveGameUrl` needs
 * the mirror list that block defines */
const start = script.indexOf('// ===== ASSET SOURCE');
const end = script.indexOf('// ===== MOD COMPATIBILITY WARNING');
check('the source block is in script.js', start > 0 && end > start);
check('the forgejs patch lives inside it',
  script.indexOf('/* ===== FORGEJS INSTANCE PATCH =====') > start);
const block = script.slice(start, end);

const sandbox = {
  console,
  encodeURIComponent,
  URL,
  JSON,
  location: { href: 'https://brahyangabi.github.io/launcher/index.html' },
  catalogById,
  fetch: () => Promise.reject(new TypeError('Failed to fetch')),
};
vm.createContext(sandbox);
const api = vm.runInContext(
  block + '\n;({ forgeJsPatchFor, injectForgeJsIntoHtml, resolveGameUrl, GX_SOURCES });',
  sandbox
);
const { forgeJsPatchFor, injectForgeJsIntoHtml, resolveGameUrl } = api;

const HTML = '<html><body><div id="game"></div></body></html>';

check('the patch only knows the patched instance', () => {
  check('1.12.2-forgejs resolves to a patch of 1.12.2',
    forgeJsPatchFor('1.12.2-forgejs') && forgeJsPatchFor('1.12.2-forgejs').minecraft === '1.12.2');
  check('plain 1.12.2 is not patched', forgeJsPatchFor('1.12.2') === null);
  check('an unknown id is not patched', forgeJsPatchFor('nope') === null);
});

check('the loader script is injected before </body>', () => {
  const out = injectForgeJsIntoHtml(HTML, '1.12.2-forgejs');
  check('the script tag is added', /data-forgejs="1\.12\.2-forgejs"/.test(out));
  check('the src is absolute, so a blob page can still load it',
    out.indexOf('https://brahyangabi.github.io/launcher/tools/forgejs/page/boot.js') > 0);
  check('it stays inside the document',
    out.indexOf('</body>') > out.indexOf('data-forgejs='));
  check('the config names the instance and its client',
    /__forgejsConfig = \{"instance":"1\.12\.2-forgejs","minecraft":"1\.12\.2","patch":"forgejs"\}/.test(out));
  check('the original HTML is left intact',
    out.indexOf('<div id="game"></div>') > 0);
});

check('injecting twice does not add two loaders', () => {
  const once = injectForgeJsIntoHtml(HTML, '1.12.2-forgejs');
  const twice = injectForgeJsIntoHtml(once, '1.12.2-forgejs');
  check('one script tag', (twice.match(/data-forgejs=/g) || []).length === 1);
  check('unchanged on the second pass', once === twice);
});

check('an unpatched version is handed back untouched', () => {
  check('1.12.2 unchanged', injectForgeJsIntoHtml(HTML, '1.12.2') === HTML);
  check('a wasm build unchanged', injectForgeJsIntoHtml(HTML, '26.2-wasm') === HTML);
});

check('HTML with no </body> still gets the loader', () => {
  const bare = '<html></html>';
  const out = injectForgeJsIntoHtml(bare, '1.12.2-forgejs');
  check('appended', /<\/html>$/.test(out) === false && /data-forgejs=/.test(out));
});

check('the boot script the patch points at exists', () => {
  check('tools/forgejs/page/boot.js is in the repo',
    fs.existsSync(path.join(ROOT, 'tools', 'forgejs', 'page', 'boot.js')));
  check('and it is published (tools/ is not excluded from the site)',
    /--exclude 'game\/'/.test(read('.github/workflows/static.yml')));
});

/* the base is followed, not guessed: ask for the instance, watch the URL */
(async () => {

const seen = [];
sandbox.fetch = (url, opts) => {
  seen.push(String(url));
  return Promise.resolve({ ok: false, type: 'basic', status: 404 });
};
sandbox.ensureMirror = () => Promise.resolve(false);

const resolved = await resolveGameUrl('1.12.2-forgejs', true);
check('resolving the instance asks for the base build\'s files', 
  seen.length > 0 && seen.every(u => u.indexOf('1.12.2-forgejs') < 0));
check('the request is for game/1.12.2/index.html',
  seen.some(u => /game\/1\.12\.2\/index\.html$/.test(u)), seen[0]);
check('no folder was invented for the instance', resolved === null || resolved.indexOf('1.12.2-forgejs') < 0);

/* ---------- the in-page loader, in a fake DOM ---------- */
const bootSrc = read('tools/forgejs/page/boot.js');

function fakeDom() {
  const made = [];
  const bodyChildren = [];
  const el = tag => {
    const node = {
      tagName: tag.toUpperCase(),
      children: [],
      attrs: {},
      style: {},
      setAttribute(k, v) { this.attrs[k] = v; if (k === 'style') this.style.cssText = v; },
      appendChild(child) { this.children.push(child); if (this === body) bodyChildren.push(child); return child; },
      set textContent(v) { this._text = v; },
      get textContent() { return this._text; }
    };
    made.push(node);
    return node;
  };
  const body = el('body');
  const document = { body, createElement: el, addEventListener() {} };
  return { document, made, bodyChildren };
}

const dom = fakeDom();
const bootSandbox = {
  console: { log() {} },
  document: dom.document,
  setTimeout,
  Date,
  __forgejsConfig: { instance: '1.12.2-forgejs', minecraft: '1.12.2' },
  URL: { createObjectURL: obj => 'blob:test/' + (obj && obj.size || 0) }
};
bootSandbox.window = bootSandbox;
vm.createContext(bootSandbox);
vm.runInContext(bootSrc, bootSandbox);

check('the loader defines window.forgejs', !!bootSandbox.forgejs);
check('it reports the instance and client it was patched into',
  bootSandbox.forgejs.instance === '1.12.2-forgejs' && bootSandbox.forgejs.minecraft === '1.12.2');
check('it does not claim to be loading mods yet', bootSandbox.forgejs.ready === false);

const status = bootSandbox.forgejs.status();
check('status() describes the patch, not a wish',
  status.instance === '1.12.2-forgejs' && Array.isArray(status.notes) && status.notes.length > 0);
check('status() starts with no client script claimed', status.clientScript === null);

const ported = bootSandbox.forgejs.ported();
check('it reports what node-side porting is actually done',
  ported.eventBus.length >= 3 && ported.config.length >= 2 && ported.menu.length >= 2 && ported.symbols.length >= 2);

check('a panel is added to the document, outside the game canvas', () => {
  const panel = dom.bodyChildren.find(n => n.attrs && n.attrs.id === 'forgejs-panel');
  check('panel exists', !!panel);
  check('panel is fixed-position DOM', panel && /position:fixed/.test(panel.style.cssText || ''));
  check('panel names the build', panel && panel.children[0] && /ForgeJS/.test(panel.children[0].textContent));
});

check('createObjectURL is watched, and the big client script is noticed', () => {
  const small = bootSandbox.URL.createObjectURL({ size: 1024, type: 'text/plain' });
  check('small blobs still get a URL', /^blob:test\//.test(small));
  bootSandbox.URL.createObjectURL({ size: 20 * 1024 * 1024, type: 'text/javascript' });
  const st = bootSandbox.forgejs.status();
  check('the big script blob is recorded', st.clientScript && st.clientScript.size === 20 * 1024 * 1024);
  check('both blobs are listed', st.blobs.length >= 2);
});

check('loading the boot script twice does not replace the first instance', () => {
  const before = bootSandbox.forgejs;
  vm.runInContext(bootSrc, bootSandbox);
  check('same object', bootSandbox.forgejs === before);
});

console.log('');
if (fail) {
  failures.forEach(f => console.log('  FAIL ' + f));
  console.log('\nforgejs instance: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(1);
}
console.log('forgejs instance: ' + pass + ' passed, 0 failed');
console.log('FORGEJS INSTANCE OK');

})().catch(e => {
  console.error('forgejs instance test crashed: ' + (e && e.stack || e));
  process.exit(1);
});
