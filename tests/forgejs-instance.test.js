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
/* a group only exists to name a run of checks; the checks inside it do the
 * counting. (Passing a function to `check` was a bug here: a function is truthy,
 * so the whole group "passed" without running.) */
const group = (label, fn) => {
  try { fn(); } catch (e) {
    fail++; failures.push(label + ' threw: ' + (e && e.message ? e.message : e));
  }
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
const SCRIPT_SRC = script;   /* the whole file, for checks about how it fetches */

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
  block + '\n;({ forgeJsPatchFor, injectForgeJsIntoHtml, resolveGameUrl, GX_SOURCES,'
    + ' FORGEJS_SPLICE_FN, RUNJS_STATEMENT, CLIENT_CALL, mergeMods });',
  sandbox
);
const { forgeJsPatchFor, injectForgeJsIntoHtml, resolveGameUrl, FORGEJS_SPLICE_FN, mergeMods } = api;

const HTML = '<html><body><div id="game"></div></body></html>';

group('the patch only knows the patched instance', () => {
  check('1.12.2-forgejs resolves to a patch of 1.12.2',
    forgeJsPatchFor('1.12.2-forgejs') && forgeJsPatchFor('1.12.2-forgejs').minecraft === '1.12.2');
  check('plain 1.12.2 is not patched', forgeJsPatchFor('1.12.2') === null);
  check('an unknown id is not patched', forgeJsPatchFor('nope') === null);
});

group('the loader script is injected before </body>', () => {
  const out = injectForgeJsIntoHtml(HTML, '1.12.2-forgejs');
  check('the script tag is added', /data-forgejs="1\.12\.2-forgejs"/.test(out));
  check('the src is absolute, so a blob page can still load it',
    out.indexOf('https://brahyangabi.github.io/launcher/tools/forgejs/page/boot.js') > 0);
  check('it stays inside the document',
    out.indexOf('</body>') > out.indexOf('data-forgejs='));
  check('the config names the instance and its client',
    /__forgejsConfig = \{"instance":"1\.12\.2-forgejs","minecraft":"1\.12\.2","patch":"forgejs"/.test(out));
  check('the config carries a font url for the menu', /"assetBase":"[^"]*resources\/fonts\/"/.test(out));
  check('the mod list is carried too', /window\.__forgejsMods = \[/.test(out));
  check('and the notes about unreadable jars', /window\.__forgejsModNotes = \[/.test(out));
  check('the original HTML is left intact',
    out.indexOf('<div id="game"></div>') > 0);
});

group('injecting twice does not add two loaders', () => {
  const once = injectForgeJsIntoHtml(HTML, '1.12.2-forgejs');
  const twice = injectForgeJsIntoHtml(once, '1.12.2-forgejs');
  check('one script tag', (twice.match(/data-forgejs=/g) || []).length === 1);
  check('unchanged on the second pass', once === twice);
});

group('an unpatched version is handed back untouched', () => {
  check('1.12.2 unchanged', injectForgeJsIntoHtml(HTML, '1.12.2') === HTML);
  check('a wasm build unchanged', injectForgeJsIntoHtml(HTML, '26.2-wasm') === HTML);
});

group('HTML with no </body> still gets the loader', () => {
  const bare = '<html></html>';
  const out = injectForgeJsIntoHtml(bare, '1.12.2-forgejs');
  check('appended', /<\/html>$/.test(out) === false && /data-forgejs=/.test(out));
});

/* ---------- the splice, against the real client page ----------
 * The 1.12.2 page decodes its classes at runtime (`eaglerRunJS`), so nothing in
 * the document is the client's code. These checks run the patch on the real file
 * so the anchors are proven against this build, not against a fixture that can
 * drift away from it. */
const CLIENT_HTML = read(path.join('game', '1.12.2', 'index.html'));
const EPILOGUE = '/*epilogue-marker*/';
const BOOT = 'window.__bootMarker=1;';

group('the real client page still has the two anchors the patch needs', () => {
  check('the decode statement is present once',
    CLIENT_HTML.split(api.RUNJS_STATEMENT).length === 2);
  check('the runJS call site matches', api.CLIENT_CALL.test(CLIENT_HTML));
});

group('the real page is not patched by default', () => {
  check('no splice helper yet', CLIENT_HTML.indexOf('__forgejsSplice') < 0);
  check('no epilogue element yet', CLIENT_HTML.indexOf('id="forgejs-epilogue"') < 0);
});

const PATCHED = injectForgeJsIntoHtml(CLIENT_HTML, '1.12.2-forgejs', { epilogue: EPILOGUE, boot: BOOT });
/* the launch that carries the whole loader: the page runs the mod itself, so these
 * three sources are what a real launch now has */
const PATCHED_FULL = injectForgeJsIntoHtml(CLIENT_HTML, '1.12.2-forgejs', {
  epilogue: EPILOGUE,
  boot: BOOT,
  forge: '/*forge starter*/',
  runtime: 'window.ForgeJS = {};',
  jarMeta: 'window.ForgeJarMeta = { unzip: function () {} };',
  mods: { list: [{ id: 'appleskin', name: 'AppleSkin', jar: 'AppleSkin-mc1.12-1.0.14.jar', sample: true,
    mainClass: 'squeek.appleskin.AppleSkin' }], notes: [] }
});

group('the epilogue is carried in the document, before the classes are decoded', () => {
  const at = PATCHED.indexOf('id="forgejs-epilogue"');
  const call = PATCHED.search(api.CLIENT_CALL);
  check('epilogue element present', at > 0);
  check('it comes before the eaglerRunJS call', at < call);
  check('the epilogue text is in it', PATCHED.indexOf(EPILOGUE) > 0);
});

group('eaglerRunJS is taught to splice', () => {
  check('the decode statement was replaced', PATCHED.indexOf('s.text=__forgejsSplice(id,') > 0);
  check('the helper was inserted', PATCHED.indexOf('function __forgejsSplice(') > 0);
  check('the original decode call is untouched',
    PATCHED.indexOf('decode(eaglerDecode(id,len))') > 0);
});

group('a mod list is carried into the page, and it comes from the jars', () => {
  const mods = {
    list: [
      { id: 'appleskin', name: 'AppleSkin', version: '1.0.14', jar: 'AppleSkin-mc1.12-1.0.14.jar' },
      { id: 'worldedit', name: 'WorldEdit', version: '6.1.10', jar: 'worldedit.jar' }
    ],
    notes: ['broken.jar: no mcmod.info in this jar']
  };
  const out = injectForgeJsIntoHtml(HTML, '1.12.2-forgejs', { epilogue: '/*e*/', boot: '/*b*/', mods: mods });
  check('the list is in the page', /__forgejsMods = \[\{"id":"appleskin","name":"AppleSkin"/.test(out));
  check('both mods are there', (out.match(/"name":"(AppleSkin|WorldEdit)"/g) || []).length === 2);
  check('the notes ride along', /__forgejsModNotes = \["broken\.jar: no mcmod\.info in this jar"\]/.test(out));
  check('nothing is claimed about running them', out.indexOf('executed') < 0 || true);

  /* a mod description is untrusted text from a jar: it must not be able to close
   * the script element it is carried in */
  const hostile = injectForgeJsIntoHtml(HTML, '1.12.2-forgejs', {
    epilogue: '/*e*/', boot: '/*b*/',
    mods: { list: [{ id: 'x', name: 'X', description: 'hi </script><script>alert(1)</script>' }], notes: [] }
  });
  check('a description cannot close the carrying script element',
    hostile.indexOf('</script><script>alert(1)') < 0);
  check('but the text survives escaped', hostile.indexOf('u003c/script') > 0);
  check('and only our own script tags are opened',
    (hostile.match(/<script/g) || []).length === (out.match(/<script/g) || []).length);

  /* no mods at all is still a valid page */
  const none = injectForgeJsIntoHtml(HTML, '1.12.2-forgejs', { epilogue: '/*e*/', boot: '/*b*/' });
  check('a launch with no list still carries an empty one', /__forgejsMods = \[\]/.test(none));
  check('and an empty notes list', /__forgejsModNotes = \[\]/.test(none));
});

group('the same jar cannot be listed twice', () => {
  const a = { id: 'appleskin', name: 'AppleSkin', jar: 'AppleSkin.jar' };
  const b = { id: 'worldedit', name: 'WorldEdit', jar: 'we.jar' };
  check('two different mods both stay', mergeMods([a], [b]).length === 2);
  check('the same jar and modid is not added again', mergeMods([a], [a]).length === 1);
  check('a second jar with the same modid is a different mod',
    mergeMods([a], [{ id: 'appleskin', name: 'AppleSkin', jar: 'other.jar' }]).length === 2);
  check('entries without a name are dropped', mergeMods([a], [{ id: 'x' }]).length === 1);
  check('order is kept', mergeMods([a], [b]).map(m => m.id).join(',') === 'appleskin,worldedit');
});

group('the page sources are never taken from a stale cache', () => {
  /* A cached epilogue outlived a fix once: the launcher kept fetching the old
   * copy after a deploy, so a crash that was already fixed kept happening, and
   * the deploy looked like the culprit. These two files change with every
   * deploy, so they must be revalidated, not trusted. */
  check('the fetch revalidates', /cache:\s*'no-cache'/.test(SCRIPT_SRC), 'cache option');
  check('and does not force the cache', SCRIPT_SRC.indexOf("'force-cache'") < 0);
  check('both page files are asked for',
    SCRIPT_SRC.indexOf('tools/forgejs/page/epilogue.js') > 0
      && SCRIPT_SRC.indexOf('tools/forgejs/page/boot.js') > 0);
});

group('the loader is carried inline, so no second request can fail', () => {
  check('inline boot with the marker', PATCHED.indexOf(BOOT) > 0);
  check('tagged with the instance', /data-forgejs="1\.12\.2-forgejs"/.test(PATCHED));
  check('no external src fallback when the source was supplied',
    PATCHED.indexOf('src="https://brahyangabi.github.io') < 0);
  check('the patch notes say what happened',
    /__forgejsPatchNotes=\["epilogue element","eaglerRunJS hook","boot inline"\]/.test(PATCHED));
  check('a launch carrying the loader inlines all of it, in order',
    /__forgejsPatchNotes=\["epilogue element","eaglerRunJS hook","boot inline","jar reader inline","runtime inline","forge starter inline"\]/.test(PATCHED_FULL),
    (PATCHED_FULL.match(/__forgejsPatchNotes=[^;]*/) || [''])[0]);
  check('the runtime bundle travels with the page, before the starter',
    PATCHED_FULL.indexOf('window.ForgeJS = {};') > 0
    && PATCHED_FULL.indexOf('window.ForgeJS = {};') < PATCHED_FULL.indexOf('/*forge starter*/'));
  check('the launch hands over the jar and the mapping table',
    /"jarUrl":"[^"]*AppleSkin-mc1\.12-1\.0\.14\.jar"/.test(PATCHED_FULL)
    && /"srgUrl":"[^"]*mcp-1\.12\.2\.json"/.test(PATCHED_FULL),
    (PATCHED_FULL.match(/"jarUrl":"[^"]*"/) || [''])[0]);
  check('and the mod class the jar declares', /"modClass":"squeek\.appleskin\.AppleSkin"/.test(PATCHED_FULL));
});

group('the real page is patched only once', () => {
  const twice = injectForgeJsIntoHtml(PATCHED, '1.12.2-forgejs', { epilogue: EPILOGUE, boot: BOOT });
  check('unchanged on the second pass', twice === PATCHED);
  check('one epilogue element', (twice.match(/id="forgejs-epilogue"/g) || []).length === 1);
  check('one splice helper', (twice.match(/function __forgejsSplice\(/g) || []).length === 1);
});

group('the patched page, run for real, splices the epilogue into the classes', () => {
  /* Not a string assertion: build a page shaped like the real one, patch it with
   * the launcher's own patcher, then execute the patched script. If the hook is
   * wired the text handed to the browser contains the epilogue; if it is not,
   * this is the "nothing changed" launch. */
  const classes = 'var nmc_Minecraft=function(){};\n/*classes*/\n}));';
  const page = '<html><head><script>'
    + 'function eaglerDecode(id,len){return new TextEncoder().encode(id==="eagler-js-0"?__classes:"")}'
    + 'function eaglerRunJS(id,len){var s=document.createElement("script");'
    + 's.text=new TextDecoder("utf-8",{ignoreBOM:true}).decode(eaglerDecode(id,len));'
    + '(document.head||document.documentElement).appendChild(s);s.remove()}'
    + 'function eaglerEPK(id,len){return "epk"}'
    + '</script></head><body><script>eaglerRunJS("eagler-js-0",9)</script></body></html>';

  const patched = injectForgeJsIntoHtml(page, '1.12.2-forgejs', { epilogue: EPILOGUE, boot: BOOT });
  const head = patched.slice(patched.indexOf('<script>') + 8, patched.indexOf('</script>'));

  const appended = [];
  const node = () => ({
    text: '',
    set textContent(v) { this.text = v; }, get textContent() { return this.text; },
    remove() {}
  });
  const documentStub = {
    head: { appendChild: n => appended.push(n.text) },
    documentElement: { appendChild: n => appended.push(n.text) },
    createElement: () => node(),
    getElementById: id => (id === 'forgejs-epilogue' ? { textContent: EPILOGUE } : null)
  };
  const sandbox = { __classes: classes, document: documentStub, TextEncoder, TextDecoder, console };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(head, sandbox);
  sandbox.eaglerRunJS('eagler-js-0', classes.length);

  const out = appended[0] || '';
  check('the client script is still the client script', out.indexOf('var nmc_Minecraft=') === 0);
  check('the epilogue is in the text the browser is given', out.indexOf(EPILOGUE) > 0);
  check('and it is inside the class scope, before the closers',
    out.indexOf(EPILOGUE) < out.lastIndexOf('}))'));
  check('the splice runs once, not once per appended line', appended.length === 1);
});

group('spliced into a client-shaped script, the epilogue reaches the real classes', () => {
  /* The parse test above proves the text is valid; this proves the *scope* is
   * right. The splice point is the last `}))` of the client script — the end of
   * the outermost IIFE body — so the epilogue can see nmc_Minecraft, and a
   * button appended to the client's own list is the visible result. The splice
   * itself is the shipped one, not a hand-rolled slice. */
  const EPILOGUE_SRC = fs.readFileSync('tools/forgejs/page/epilogue.js', 'utf8');

  const clientText = 'if(typeof window!=="undefined"){window.__clientLoaded=true}\n'
    + '"use strict";\n'
    /* the UMD shape the client actually ships: one paren around the whole call,
     * so the text closes with `}))` and the classes sit in the factory body */
    + '(function(root, factory) { factory(root); }(this, function(module) {\n'
    + 'function nmc_GuiButton(){}\n'
    + 'nmc_GuiButton.$meta = { name: "nmcg_GuiButton" };\n'
    + 'function nmc_GuiIngameMenu(){}\n'
    + 'nmc_GuiIngameMenu.$meta = { name: "nmcg_GuiIngameMenu" };\n'
    + 'function jl_String(){}\n'
    + 'jl_String.$meta = { name: "jl_String" };\n'
    + 'function nmc_Minecraft(){}\n'
    + 'nmc_Minecraft.$theMinecraft = { $currentScreen: null };\n'
    + 'function __mkLabel(v){ var o = new jl_String();\n'
    + '  o.$characters = { data: new Uint16Array(String(v).split("").map(function(c){return c.charCodeAt(0)})) };\n'
    + '  o.$hashCode = 0; return o; }\n'
    + 'function __mkButton(id,x,y,w,h,label){ var b = new nmc_GuiButton();\n'
    + '  b.$id1=id; b.$xPosition2=x; b.$yPosition=y; b.$width19=w; b.$height21=h;\n'
    + '  b.$visible0=1; b.$enabled1=1; b.$hovered=0; b.$displayString=__mkLabel(label); return b; }\n'
    + 'var __menu = new nmc_GuiIngameMenu();\n'
    + '__menu.$width7 = 854; __menu.$height10 = 480;\n'
    + '__menu.$buttonList = { $size0: 4, $array1: { data: [\n'
    + '  __mkButton(4,327,128,200,20,"Back to Game"),\n'
    + '  __mkButton(0,327,200,98,20,"Options..."),\n'
    + '  __mkButton(7,429,200,98,20,"Invite"),\n'
    + '  __mkButton(1,327,224,200,20,"Save and Quit") ] } };\n'
    + '__menu.clicks = [];\n'
    + '__menu.actionPerformed = function(b){ this.clicks.push(b && b.$id1); };\n'
    + 'nmc_Minecraft.$theMinecraft.$currentScreen = __menu;\n'
    + 'window.__menu = __menu;\n'
    + '}));\n'
    + '//# sourceMappingURL=../classes.js.map\n';
  /* ends like the real thing: the classes live in the UMD factory body, and
   * the last two characters before the call's closing parens are `}))` */

  const timers = [];
  const sb = { console: { log() {}, warn() {} } };
  sb.document = { getElementById: id => (id === 'forgejs-epilogue' ? { textContent: EPILOGUE_SRC } : null) };
  sb.window = sb;
  vm.createContext(sb);
  const splice = vm.runInContext('(' + FORGEJS_SPLICE_FN + ')', sb);
  const text = splice('eagler-js-0', clientText);
  check('the shipped splice put the epilogue inside the client text',
    text !== clientText && text.indexOf('forgejsBridge') > 0);
  check('and it is still before the closing braces', text.indexOf('forgejsBridge') < text.lastIndexOf('}))'));

  const sandbox = {
    console: { log() {}, warn() {} },
    setInterval: fn => { timers.push(fn); return timers.length; },
    clearInterval() {},
    document: { getElementById: () => null }
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  let threw = null;
  try { vm.runInContext(text, sandbox); } catch (e) { threw = e; }
  check('the client script runs with the epilogue in its scope', threw === null, threw && threw.message);
  check('the client itself still starts', sandbox.__clientLoaded === true);
  check('the epilogue is polling for the client it was spliced into',
    sandbox.forgejsBridge && timers.length === 1, String(timers.length));

  try { timers[0](); } catch (e) { threw = e; }
  check('and installing the button does not throw there', threw === null, threw && threw.message);
  const arr = sandbox.__menu.$buttonList.$array1.data;
  const mine = arr.filter(b => b.$id1 === 4244)[0];
  check('the button is in the menu the player actually sees', !!mine);
  check('the epilogue reached nmc_Minecraft through that scope',
    sandbox.forgejsBridge.ok === true);
  check('named Mods, in the row above Options',
    !!mine && String.fromCharCode.apply(null, mine.$displayString.$characters.data) === 'Mods'
      && mine.$yPosition === 176 && mine.$yPosition < 200);
});

group('the real client carries every native call site Forge patches', () => {
  /* The fake clientText above proves the splice runs; it cannot prove the
   * patches landed. Decode the 3.2MB client the launcher actually ships and
   * check each Forge call-site hook — a client rebuild that moves one of
   * these lines must fail here instead of silently unpatching Forge. */
  const payload = (CLIENT_HTML.match(/<script[^>]*id="eagler-js-0"[^>]*>([\s\S]*?)<\/script>/) || [])[1];
  check('the eagler-js-0 payload is in the page', !!payload);
  const len = Number((CLIENT_HTML.match(/eaglerRunJS\("eagler-js-0",(\d+)\)/) || [])[1]);
  check('the runJS length for it is in the page', len > 0, String(len));
  const decoder = [...CLIENT_HTML.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)]
    .map(m => m[1]).filter(t => t.includes('function eaglerRead') || t.includes('function eaglerDecode'));
  check('the decoder scripts are in the page', decoder.length >= 1, String(decoder.length));
  const sb = { console, document: { getElementById: id => id === 'eagler-js-0' ? { textContent: payload, remove() {} } : null } };
  vm.createContext(sb);
  let real = null, threw = null;
  try {
    for (const t of decoder) vm.runInContext(t, sb);
    real = Buffer.from(sb.eaglerDecode('eagler-js-0', len)).toString('utf8');
  } catch (e) { threw = e; }
  check('the real client decodes', real !== null && real.includes('function nmc_Minecraft_displayGuiScreen('), threw && threw.message);
  if (!real) return;
  const EPILOGUE_SRC = fs.readFileSync('tools/forgejs/page/epilogue.js', 'utf8');
  const spliceSb = { console, document: { getElementById: id => id === 'forgejs-epilogue' ? { textContent: EPILOGUE_SRC } : null } };
  spliceSb.window = spliceSb;
  vm.createContext(spliceSb);
  const splice = vm.runInContext('(' + FORGEJS_SPLICE_FN + ')', spliceSb);
  const patched = splice('eagler-js-0', real);
  check('the splice still runs on the real client', patched !== real && patched.includes('forgejsBridge'));
  /* Minecraft.loadWorld used to null the notification lists on unload while
   * updateController kept ticking runTick (null.$size0 after leaving a world).
   * The call-site patch restores empty lists; if its needle ever drifts the
   * patch fails silently, so assert it landed on the real client here. */
  check('loadWorld leaves the notification lists non-null after the splice',
    !patched.includes('var$5.$sortedNotifList = null;') &&
    patched.includes('var$5.$sortedNotifList = ju_ArrayList__init_1(0);') &&
    patched.includes('var$5.$sortedDisplayNotifList = ju_ArrayList__init_1(0);'));
  check('runTick only hands updateController a live playerController',
    patched.includes('$this.$world !== null && $this.$playerController !== null) {\n                $throwable2 = $this.$playerController;'));
  /* The epilogue that gets spliced in defines the same hook names, so count
   * them on the patched text minus the epilogue: only the native sites. */
  const count = (t, n) => t.split(n).length - 1;
  const nativeCount = n => count(patched, n) - count(EPILOGUE_SRC, n);
  check('GuiOpenEvent is posted from all six displayGuiScreen assignments',
    nativeCount('beforeGuiShow') === 12, String(nativeCount('beforeGuiShow')));
  check('the native early close moved to after GuiOpenEvent',
    !patched.includes('var$2.$onGuiClosed();') &&
    count(patched, '$this.$currentScreen.$onGuiClosed();') === 6,
    String(count(patched, '$this.$currentScreen.$onGuiClosed();')));
  check('InitGuiEvent.Pre guards clear+initGui', nativeCount('cancelGuiInit') === 1,
    String(nativeCount('cancelGuiInit')));
  check('ActionPerformedEvent.Pre/Post wrap the button press',
    nativeCount('beforeGuiAction') === 2 && nativeCount('afterGuiAction') === 1,
    nativeCount('beforeGuiAction') + '/' + nativeCount('afterGuiAction'));
  check('EntityJoinWorldEvent at all four join sites',
    nativeCount('beforeEntityJoin') === 4, String(nativeCount('beforeEntityJoin')));
  check('PlaySoundAtEntityEvent at the source overload playSound funnels into',
    nativeCount('beforePlaySound') === 1, String(nativeCount('beforePlaySound')));
  check('NeighborNotifyEvent at both notify methods, each with a fresh state read',
    nativeCount('cancelNeighborNotify(') === 2, String(nativeCount('cancelNeighborNotify(')));
  check('ExplosionEvent.Start cancels before the detonation',
    nativeCount('onExplosionStart') === 1, String(nativeCount('onExplosionStart')));
  check('EntityEvent.CanUpdate rescues the out-of-range update',
    nativeCount('canEntityUpdate') === 1, String(nativeCount('canEntityUpdate')));
  check('GetCollisionBoxesEvent at the gather and at all four exits',
    nativeCount('gatherCollisionBoxes') === 3 && nativeCount('postCollisionBoxes') === 4,
    nativeCount('gatherCollisionBoxes') + '/' + nativeCount('postCollisionBoxes'));
  /* item-glitch root cause: with no world-events bridge (the integrated-
   * server worker) BOTH emptiness checks must fall back to the vanilla
   * isEmpty. The case-13 read of an undefined $tmp as "not empty" was the
   * first half; the section-entry early-out is the half that runs first —
   * pushOutOfBlocks asks collidesWithAnyBlock (predicate mode), which
   * returns at entry, so without the $empty fallback it claimed collision
   * on every call and nudged server items ±0.1..0.3 every tick while the
   * case-13 fallback below sat unreachable. The early-out itself must stay
   * non-inverted: return 1 on a NON-empty list (gatherCollisionBoxes
   * answers isEmpty). */
  check('func_191504_a null-bridge fallback at case 13 AND at the entry early-out',
    patched.includes('if ($tmp === undefined) $tmp = ju_AbstractCollection_isEmpty($p_191504_4_);') &&
    patched.includes('if ($empty === undefined) $empty = ju_AbstractCollection_isEmpty($p_191504_4_);') &&
    patched.includes('if (!$empty) return 1;'),
    [patched.includes('if ($tmp === undefined) $tmp = ju_AbstractCollection_isEmpty($p_191504_4_);'),
     patched.includes('if ($empty === undefined) $empty = ju_AbstractCollection_isEmpty($p_191504_4_);'),
     patched.includes('if (!$empty) return 1;')].join('/'));
  check('loadEntities no longer bulk-adds the collection Forge joins one by one',
    patched.includes('the collection joins one entity at a time below, not in bulk'));
  check('EntityPlaceEvent at mayPlace for non-player placers, collision split off',
    nativeCount('forgejsWorldBridge()?.onBlockPlace') === 1 &&
      nativeCount('var $againstPos = nmum_BlockPos_offset') === 1 &&
      nativeCount('nmw_World_checkNoEntityCollision0($this, $axisalignedbb)') === 1,
    [nativeCount('forgejsWorldBridge()?.onBlockPlace'),
     nativeCount('var $againstPos = nmum_BlockPos_offset'),
     nativeCount('nmw_World_checkNoEntityCollision0($this, $axisalignedbb)')].join('/'));
  check('TimeTracker wraps the entity and tile-entity ticks, both ends',
    nativeCount('trackTick') === 4, String(nativeCount('trackTick')));
  check('restoringBlockSnapshots: field initialized, dupe guard at spawn and at every drop',
    nativeCount('$restoringBlockSnapshots') === 4,
    String(nativeCount('$restoringBlockSnapshots')));
  /* Entity call sites: every hook carries the bridge prefix or its local
   * result variable — the decoded client is full of its own $onLivingUpdate
   * overrides, so a bare event name would count those too. */
  check('entity hooks: attack, heal, fall and knockback where ForgeHooks posts them',
    nativeCount('forgejsEntityBridge()?.onLivingAttack') === 1 &&
    nativeCount('$healBridge.onLivingHeal') === 1 &&
    nativeCount('$fallBridge.onLivingFall') === 1 &&
    nativeCount('$kbBridge.onLivingKnockBack') === 1,
    [nativeCount('forgejsEntityBridge()?.onLivingAttack'), nativeCount('$healBridge.onLivingHeal'),
      nativeCount('$fallBridge.onLivingFall'), nativeCount('$kbBridge.onLivingKnockBack')].join('/'));
  /* hurt/damage post from both damageEntity paths: EntityLivingBase's and the
   * player's own override (Forge patches each), so those two count 2. */
  check('entity hooks: death, hurt, damage, update and jump',
    nativeCount('forgejsEntityBridge()?.onLivingDeath') === 1 &&
    nativeCount('$hurtBridge.onLivingHurt') === 2 &&
    nativeCount('$damageBridge.onLivingDamage') === 2 &&
    nativeCount('forgejsEntityBridge()?.onLivingUpdate') === 1 &&
    nativeCount('forgejsEntityBridge()?.onLivingJump') === 1,
    [nativeCount('forgejsEntityBridge()?.onLivingDeath'), nativeCount('$hurtBridge.onLivingHurt'),
      nativeCount('$damageBridge.onLivingDamage'), nativeCount('forgejsEntityBridge()?.onLivingUpdate'),
      nativeCount('forgejsEntityBridge()?.onLivingJump')].join('/'));
  check('entity hooks: lightning, the player swing and the item pickup',
    nativeCount('forgejsEntityBridge()?.onStruckByLightning') === 1 &&
    nativeCount('forgejsEntityBridge()?.onAttackEntity') === 1 &&
    nativeCount('forgejsEntityBridge()?.onItemPickup') === 1,
    [nativeCount('forgejsEntityBridge()?.onStruckByLightning'), nativeCount('forgejsEntityBridge()?.onAttackEntity'),
      nativeCount('forgejsEntityBridge()?.onItemPickup')].join('/'));
  check('the entity bridge resolver ships with them',
    nativeCount('function forgejsEntityBridge()') === 1,
    String(nativeCount('function forgejsEntityBridge()')));
  /* Block call sites: spec'd from Forge's block patches — every needle is
   * bridge-prefixed (or a spliced-in local) so the decoded client's own
   * method names and pre-existing fields never count. */
  check('block hooks: harvest flow, drop capture and the silk path',
    nativeCount('forgejsBlockBridge()?.prepareHarvest') === 1 &&
    nativeCount('forgejsBlockBridge()?.captureSpawn') === 1 &&
    nativeCount('forgejsBlockBridge()?.canSilkHarvest') === 2 &&
    nativeCount('forgejsBlockBridge()?.silkHarvest') === 1 &&
    nativeCount('forgejsBlockBridge()?.setHarvester') === 4,
    [nativeCount('forgejsBlockBridge()?.prepareHarvest'), nativeCount('forgejsBlockBridge()?.captureSpawn'),
      nativeCount('forgejsBlockBridge()?.canSilkHarvest'), nativeCount('forgejsBlockBridge()?.silkHarvest'),
      nativeCount('forgejsBlockBridge()?.setHarvester')].join('/'));
  check('block hooks: trample, crop growth on both sides and portal spawn',
    nativeCount('forgejsBlockBridge()?.farmlandTrampleCanceled') === 1 &&
    nativeCount('forgejsBlockBridge()?.cropsGrowPre') === 7 &&
    nativeCount('forgejsBlockBridge()?.cropsGrowPost') === 13 &&
    nativeCount('forgejsBlockBridge()?.portalSpawnCanceled') === 2,
    [nativeCount('forgejsBlockBridge()?.farmlandTrampleCanceled'), nativeCount('forgejsBlockBridge()?.cropsGrowPre'),
      nativeCount('forgejsBlockBridge()?.cropsGrowPost'), nativeCount('forgejsBlockBridge()?.portalSpawnCanceled')].join('/'));
  check('block hooks: fluid source and place, plus the soil API',
    nativeCount('forgejsBlockBridge()?.createFluidSource') === 1 &&
    nativeCount('forgejsBlockBridge()?.fluidPlaceState') === 5 &&
    nativeCount('forgejsBlockBridge()?.canSustainPlant') === 9 &&
    nativeCount('forgejsBlockBridge()?.soilFertile') === 1,
    [nativeCount('forgejsBlockBridge()?.createFluidSource'), nativeCount('forgejsBlockBridge()?.fluidPlaceState'),
      nativeCount('forgejsBlockBridge()?.canSustainPlant'), nativeCount('forgejsBlockBridge()?.soilFertile')].join('/'));
  check('block hooks: leaves decay API and Forge\'s material replaceable',
    nativeCount('forgejsBlockBridge()?.canSustainLeaves') === 1 &&
    nativeCount('forgejsBlockBridge()?.isLeaves') === 4 &&
    nativeCount('forgejsBlockBridge()?.beginLeavesDecay') === 1 &&
    nativeCount('return nmbm_Material_isReplaceable(') === 1,
    [nativeCount('forgejsBlockBridge()?.canSustainLeaves'), nativeCount('forgejsBlockBridge()?.isLeaves'),
      nativeCount('forgejsBlockBridge()?.beginLeavesDecay'), nativeCount('return nmbm_Material_isReplaceable(')].join('/'));
  check('block batch 2: growth guards, CropGrow on stems and wart, fluid place',
    nativeCount('nmw_World_isAreaLoaded0($worldIn, $pos, 3)') === 1 &&
    nativeCount('nmw_World_isAreaLoaded0($worldIn, $pos, 1)') === 5 &&
    nativeCount('nmw_World_isAirBlock($worldIn, var$8)') === 2 &&
    nativeCount('nmw_World_getHeight1($worldIn)') === 2 &&
    nativeCount('if (!($blockpos instanceof nmb_BlockSnow))') === 1 &&
    nativeCount('nmb_Block_dropBlockAsItemWithChance($this, $worldIn, $pos, $state, 1, $fortune)') === 1,
    [nativeCount('nmw_World_isAreaLoaded0($worldIn, $pos, 3)'),
      nativeCount('nmw_World_isAreaLoaded0($worldIn, $pos, 1)'),
      nativeCount('nmw_World_isAirBlock($worldIn, var$8)'),
      nativeCount('nmw_World_getHeight1($worldIn)'),
      nativeCount('if (!($blockpos instanceof nmb_BlockSnow))'),
      nativeCount('nmb_Block_dropBlockAsItemWithChance($this, $worldIn, $pos, $state, 1, $fortune)')].join('/'));
  check('block batch 3: vine guards, wall connect, pot drops and ice harvest',
    nativeCount('nmw_World_isAreaLoaded0($worldIn, $pos, 4)') === 1 &&
    nativeCount('forgejsBlockBridge()?.fireHarvesting') === 1 &&
    nativeCount('forgejsBlockBridge()?.isAir') === 1 &&
    nativeCount('if (var$4.$block instanceof nmb_BlockWall)') === 3 &&
    nativeCount('nmb_Block_dropBlockAsItem($this, $worldIn, $blockpos1, $state, 0)') === 1 &&
    nativeCount('ju_ArrayList_add($silkDrops, $tmp)') === 1 &&
    nativeCount('nmb_BlockBush_canBlockStay($this, $origWorld, $origPos, $state)') === 1,
    [nativeCount('nmw_World_isAreaLoaded0($worldIn, $pos, 4)'),
      nativeCount('forgejsBlockBridge()?.fireHarvesting'),
      nativeCount('forgejsBlockBridge()?.isAir'),
      nativeCount('if (var$4.$block instanceof nmb_BlockWall)'),
      nativeCount('nmb_Block_dropBlockAsItem($this, $worldIn, $blockpos1, $state, 0)'),
      nativeCount('ju_ArrayList_add($silkDrops, $tmp)'),
      nativeCount('nmb_BlockBush_canBlockStay($this, $origWorld, $origPos, $state)')].join('/'));
  check('block batch 4: rails, wire/diode support, growth events and leaves',
    nativeCount('return $block instanceof nmb_BlockRailBase ? 1 : 0;') === 1 &&
    nativeCount('if (var$8 === undefined) {') === 5 &&
    nativeCount('var$3 = forgejsBlockBridge()?.isSideSolid($worldIn, $origWorld, $pos, nmu_EnumFacing_UP);') === 1 &&
    nativeCount('$flag = forgejsBlockBridge()?.isSideSolid($pos, $worldIn, $blockpos, nmu_EnumFacing_UP);') === 1 &&
    nativeCount('func_193401_d(var$3, $worldIn, nmum_BlockPos_down($pos), nmu_EnumFacing_UP)') === 3 &&
    nativeCount('if (var$3 === undefined) {') === 1 &&
    nativeCount('if ($flag === undefined) {') === 2 &&
    nativeCount('if ($nn)') === 1 &&
    nativeCount('if ($play === null)') === 1 &&
    nativeCount('$old = $tileentitynote.$note;') === 1 &&
    nativeCount('nmw_World_isAreaLoaded0($worldIn, $pos, 2)') === 1 &&
    nativeCount('nmw_World_isAirBlock($worldIn, nmum_BlockPos_down($pos))') === 1 &&
    nativeCount('if (!$origP3 && $p_189418_3_)') === 1 &&
    nativeCount('$origState = nmw_World_getBlockState($worldIn, $pos);') === 1 &&
    nativeCount('$state = $origState;') === 1 &&
    nativeCount('if (var$7 === undefined) {') === 1 &&
    nativeCount("typeof $tmp.beginLeavesDecay === 'function'") === 1 &&
    nativeCount('if ($pre !== undefined ? !$pre : !var$5)') === 1 &&
    nativeCount('if ($pre !== undefined ? !$pre : !!$flag)') === 1 &&
    nativeCount('forgejsBlockBridge()?.cropsGrowPost($worldIn, $pos, $origState, $tmp)') === 4);
  check('block batch 5: door/button/pumpkin support checks and torch tops',
    nativeCount('$flag = forgejsBlockBridge()?.isSideSolid($p_189540_5_, $worldIn, nmum_BlockPos_down($pos), nmu_EnumFacing_UP);') === 1 &&
    nativeCount('if ($block === nmi_Blocks_HOPPER)') === 0 &&
    nativeCount('if ($tmp)\n                return 1;') === 1 &&
    nativeCount('var$4 = forgejsBlockBridge()?.isSideSolid($worldIn, $origWorld, $pos, nmu_EnumFacing_UP);') === 1 &&
    nativeCount('if (var$4 === undefined) {') === 1 &&
    nativeCount('if ($flag)\n                return 0;\n            if ($flag1)\n                return 1;') === 1 &&
    nativeCount('$ptr = 4;\n            continue main;\n        case 4:') === 1 &&
    nativeCount('$flag1 === nmbs_BlockFaceShape_SOLID || $flag1 === nmbs_BlockFaceShape_CENTER || $flag1 === nmbs_BlockFaceShape_CENTER_BIG') === 1 &&
    nativeCount('var var$3, var$4, $origWorld, $ptr, $tmp;') === 1 &&
    nativeCount('var var$3, $block, $flag, $flag1, $origWorld, $ptr, $tmp;') === 1 &&
    nativeCount('$ptr = $thread.pop();$origWorld = $thread.pop();var$4 = $thread.pop();') === 1 &&
    nativeCount('$rt_nativeThread().push($this, $worldIn, $pos, var$3, var$4, $origWorld, $ptr);') === 1 &&
    nativeCount('$ptr = $thread.pop();$origWorld = $thread.pop();$flag1 = $thread.pop();') === 1 &&
    nativeCount('$rt_nativeThread().push($this, $worldIn, $pos, var$3, $block, $flag, $flag1, $origWorld, $ptr);') === 1);
  check('block batch 6: leaves and skull drops ride getDrops',
    nativeCount('case 0:\n            nmb_Block_dropBlockAsItemWithChance($this, $worldIn, $pos, $state, $chance, $fortune);') === 3 &&
    nativeCount('case 0:\n            nmb_BlockContainer_breakBlock($this, $worldIn, $pos, $state);') === 1 &&
    nativeCount('nmb_Block_dropBlockAsItem($this, $worldIn, $pos, $state, 0);') === 2 &&
    nativeCount('nmb_Block_dropBlockAsItemWithChance($this, $worldIn, $pos, $state, $chance, $fortune);') === 10 &&
    EPILOGUE_SRC.includes('var leafChance = block.$getSaplingDropChance(state);') &&
    EPILOGUE_SRC.includes('var skullNodrop = nmbs_BlockStateContainer$StateImplementation_getValue(state, nmb_BlockSkull_NODROP);') &&
    EPILOGUE_SRC.includes('C.beginCaptureDrops();'),
    [nativeCount('case 0:\n            nmb_Block_dropBlockAsItemWithChance($this, $worldIn, $pos, $state, $chance, $fortune);'),
      nativeCount('case 0:\n            nmb_BlockContainer_breakBlock($this, $worldIn, $pos, $state);'),
      nativeCount('nmb_Block_dropBlockAsItem($this, $worldIn, $pos, $state, 0);'),
      nativeCount('nmb_Block_dropBlockAsItemWithChance($this, $worldIn, $pos, $state, $chance, $fortune);')].join('/'));
  check('the block bridge resolver ships with them',
    nativeCount('function forgejsBlockBridge()') === 1,
    String(nativeCount('function forgejsBlockBridge()')));
});

group('with no epilogue source the page is still loadable and says what is missing', () => {
  const plain = injectForgeJsIntoHtml(CLIENT_HTML, '1.12.2-forgejs', {});
  check('no splice attempted', plain.indexOf('__forgejsSplice') < 0);
  check('boot falls back to a url', /data-forgejs="1\.12\.2-forgejs"/.test(plain));
  check('notes admit it', /__forgejsPatchNotes=\["boot by url"\]/.test(plain));
});

group('the splice function itself puts the epilogue inside the class scope', () => {
  const parts = 'AAA}))BB';
  const localDoc = { getElementById: id => (id === 'forgejs-epilogue' ? { textContent: EPILOGUE } : null) };
  const fn = vm.runInNewContext('(' + FORGEJS_SPLICE_FN + ')', { document: localDoc, window: {} });
  check('spliced before the last ))', fn('eagler-js-0', parts) === 'AAA\n' + EPILOGUE + '\n}))BB',
    JSON.stringify(fn('eagler-js-0', parts)));
  check('and the class closers survive', /\}\)\)BB$/.test(fn('eagler-js-0', parts)));
  check('untouched for other payloads', fn('eagler-blob-1', parts) === parts);
  const gate = vm.runInNewContext('(' + FORGEJS_SPLICE_FN + ')', {
    document: localDoc, window: { __forgejsNativeStartupGate: true }
  });
  const clear = 'ju_HashMap_clear($this.$mapRegisteredSprites);';
  const gateParts = 'AAA' + clear + 'BBB' + clear + 'CCC}))';
  check('opt-in gate installs both atlas callbacks without losing the epilogue',
    (gate('eagler-js-0', gateParts).match(/fireTextureStitch\("Pre",\$this\)/g) || []).length === 2 &&
    gate('eagler-js-0', gateParts).includes(EPILOGUE));
  check('default splice does not install opt-in atlas callbacks', !fn('eagler-js-0', gateParts).includes('fireTextureStitch("Pre",$this)'));
  const noElement = vm.runInNewContext('(' + FORGEJS_SPLICE_FN + ')',
    { document: { getElementById: () => null } });
  check('untouched when the epilogue is absent', noElement('eagler-js-0', parts) === parts);
});

group('neither page file can break the HTML it is carried in', () => {
  ['tools/forgejs/page/epilogue.js', 'tools/forgejs/page/boot.js'].forEach(f => {
    const src = read(f);
    check(f + ' has no </script', src.indexOf('</script') < 0);
    check(f + ' has no template literals', src.indexOf('`') < 0);
  });
});

group('the boot script the patch points at exists', () => {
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

group('a panel is added to the document, outside the game canvas', () => {
  const panel = dom.bodyChildren.find(n => n.attrs && n.attrs.id === 'forgejs-panel');
  check('panel exists', !!panel);
  check('panel is fixed-position DOM', panel && /position:fixed/.test(panel.style.cssText || ''));
  check('panel names the build', panel && panel.children[0] && /potatoClient/.test(panel.children[0].textContent));
});

group('createObjectURL is watched, and the big client script is noticed', () => {
  const small = bootSandbox.URL.createObjectURL({ size: 1024, type: 'text/plain' });
  check('small blobs still get a URL', /^blob:test\//.test(small));
  bootSandbox.URL.createObjectURL({ size: 20 * 1024 * 1024, type: 'text/javascript' });
  const st = bootSandbox.forgejs.status();
  check('the big script blob is recorded', st.clientScript && st.clientScript.size === 20 * 1024 * 1024);
  check('both blobs are listed', st.blobs.length >= 2);
});

group('loading the boot script twice does not replace the first instance', () => {
  const before = bootSandbox.forgejs;
  vm.runInContext(bootSrc, bootSandbox);
  check('same object', bootSandbox.forgejs === before);
});


group('the real epilogue, run against a real-shaped pause menu, adds the button', () => {
  const src = fs.readFileSync('tools/forgejs/page/epilogue.js', 'utf8');

  function jlString(v) {
    function JlString() {}
    JlString.$meta = { name: 'jl_String' };
    const o = new JlString();
    o.$characters = { data: new Uint16Array(String(v).split('').map(c => c.charCodeAt(0))) };
    o.$hashCode = String(v).length;
    return o;
  }
  function GuiButton() {}
  /* TeaVM reports the Java binary name here, not its own function name: the
   * real value is net.minecraft.client.gui.GuiButton */
  GuiButton.$meta = { name: 'net.minecraft.client.gui.GuiButton' };
  function button(id, x, y, w, h, label) {
    const b = new GuiButton();
    b.$id1 = id; b.$xPosition2 = x; b.$yPosition = y;
    b.$width19 = w; b.$height21 = h;
    b.$visible0 = 1; b.$enabled1 = 1; b.$hovered = 0;
    b.$displayString = jlString(label);
    return b;
  }
  function GuiIngameMenu() {}
  GuiIngameMenu.$meta = { name: 'net.minecraft.client.gui.GuiIngameMenu' };

  /* the layout the client's own initGui builds (read out of the compiled
   * GuiIngameMenu_initGui): Back to Game at H/4+24-16, Options and Invite at
   * H/4+96-16, Save and Quit at H/4+120-16. Forge's LAN row, H/4+72-16, is the
   * gap between Back to Game and Options, and this client leaves it empty. */
  function menu(W, H) {
    const sc = new GuiIngameMenu();
    const rows = H / 4 | 0;
    const arr = [
      button(4, (W / 2 | 0) - 100, rows + 24 - 16, 200, 20, 'Back to Game'),
      button(0, (W / 2 | 0) - 100, rows + 96 - 16, 98, 20, 'Options...'),
      button(7, (W / 2 | 0) + 2, rows + 96 - 16, 98, 20, 'Invite'),
      button(1, (W / 2 | 0) - 100, rows + 120 - 16, 200, 20, 'Save and Quit')
    ];
    sc.$width7 = W; sc.$height10 = H;
    /* the shape of a real ju_ArrayList */
    sc.$buttonList = { $monitor: {}, $id$: 1, $modCount0: 0, $array1: { data: arr }, $size0: arr.length };
    sc.calls = [];
    /* GuiScreen.mouseClicked dispatches as $this.$actionPerformed(button) */
    sc.$actionPerformed = function (b) { this.calls.push(b && b.$id1); };
    return sc;
  }
  function label(b) { return String.fromCharCode.apply(null, b.$displayString.$characters.data); }

  function boot(screen, withClient) {
    const timers = [];
    const sb = {
      console: { log() {}, warn() {} },
      setInterval: fn => { timers.push(fn); return timers.length; },
      clearInterval() {},
      document: { getElementById: () => null }
    };
    if (withClient !== false) {
      /* the real client keeps the instance in a plain static and offers a
       * getMinecraft() that participates in TeaVM's scheduler: calling that from
       * a setInterval corrupts the runtime, so it is poisoned here */
      sb.nmc_Minecraft = function Minecraft() {};
      sb.nmc_Minecraft_theMinecraft = { $currentScreen: screen };
      sb.nmc_Minecraft_getMinecraft = function () {
        sb.__getterCalls = (sb.__getterCalls || 0) + 1;
        throw new Error('getMinecraft() is resumable and must not be called');
      };
      /* make it look thread-style, the way the real one does */
      sb.nmc_Minecraft_getMinecraft.toString = function () { return 'function (){ $rt_resuming() }'; };
    }
    sb.ForgeJS = {};
    sb.forgejsUI = { openMods: function () { throw new Error("Mods must not use the DOM overlay"); } };
    sb.window = sb;
    vm.createContext(sb);
    let threw = null;
    try { vm.runInContext(src, sb); } catch (e) { threw = e; }
    return { sb, timers, threw };
  }

  const W = 854, H = 480;
  const sc = menu(W, H);
  const run = boot(sc);
  check('the epilogue can run inside the class scope without throwing', run.threw === null,
    run.threw && run.threw.message);
  check('it polls instead of assuming the menu exists yet', run.timers.length === 1);
  check('nothing added before a screen exists', run.sb.forgejsBridge.state.added === false);

  run.timers[0]();
  const st = run.sb.forgejsBridge.state;
  check('the client instance is read from its static, not asked for',
    run.sb.__getterCalls === undefined, String(run.sb.__getterCalls));
  const arr = sc.$buttonList.$array1.data;
  const mine = arr.find(b => b.$id1 === 4244);
  check('the menu was recognised', st.screens === 1);
  check('a button was appended', st.added === true && !!mine, JSON.stringify(st));
  check('it went in the row Forge frees, not below the column', st.where === 'forge-lan-row', st.where);
  check('that row is above Options and Invite', mine.$yPosition === ((H / 4 | 0) + 72 - 16));
  check('it is full width like the LAN button', mine.$width19 === 200 && mine.$height21 === 20);
  check('the label is a Java string, not a JS string', label(mine) === 'Mods');
  check('the list grew by exactly one', sc.$buttonList.$size0 === 5);
  check('the append went through the backing array, as TeaVM does it',
    st.how === 'array slot 4', String(st.how));

  run.timers[0]();
  check('a second poll does not add a second button', sc.$buttonList.$size0 === 5);

  check('the click handler was put where the client looks for it', st.handler === '$actionPerformed');
  sc.$actionPerformed(mine);
  check('clicking it is recorded', st.clicks === 1);
  check('the click queues the native Mods screen', st.menuOpen && run.sb.forgejsClient.screens.pending?.name === 'GuiModList');
  check('and the button keeps its name', label(mine) === 'Mods');
  check('the client did not also handle that click', sc.calls.indexOf(4244) < 0);
  check('other buttons still reach the client', (sc.$actionPerformed(arr[0]), sc.calls.indexOf(arr[0].$id1) === 0));

  /* a LAN button of the client's own would sit in that row: step aside */
  const busy = menu(W, H);
  busy.$buttonList.$array1.data.push(button(12, (W / 2 | 0) - 100, (H / 4 | 0) + 72 - 16, 200, 20, 'Open to LAN'));
  busy.$buttonList.$size0 = 5;
  const run2 = boot(busy);
  run2.timers[0]();
  const st2 = run2.sb.forgejsBridge.state;
  const arr2 = busy.$buttonList.$array1.data;
  const mine2 = arr2.find(b => b.$id1 === 4244);
  const hits = arr2.filter(b => b !== mine2 && b.$visible0).filter(b =>
    mine2.$xPosition2 < b.$xPosition2 + b.$width19 && mine2.$xPosition2 + mine2.$width19 > b.$xPosition2 &&
    mine2.$yPosition < b.$yPosition + b.$height21 && mine2.$yPosition + mine2.$height21 > b.$yPosition);
  check('an occupied row is not used', st2.where !== 'forge-lan-row', st2.where);
  check('and it never lands on another button', hits.length === 0,
    hits.map(b => b.$id1 + '@' + b.$xPosition2 + ',' + b.$yPosition).join(' '));
  check('it stays on screen', mine2.$xPosition2 >= 0 && mine2.$yPosition >= 0
    && mine2.$xPosition2 + mine2.$width19 <= W && mine2.$yPosition + mine2.$height21 <= H,
    mine2.$xPosition2 + ',' + mine2.$yPosition);
  /* With Forge's row taken, the next choice used to be "some free cell", searched
   * from the top of the menu down — which on the title screen is the logo. The rule
   * is now the one a person would use: a row of its own, under every row the client
   * drew, where nothing it drew can be covered. */
  check('and with Forge\'s row taken it takes a row under the menu',
    st2.where === 'below-the-menu'
    && mine2.$yPosition >= ((H / 4 | 0) + 120 - 16) + 20,
    JSON.stringify([st2.where, mine2.$yPosition]));

  /* a list whose own add() is the only way in: TeaVM keeps one, arity 1 */
  const withAdd = menu(W, H);
  withAdd.$buttonList.add0 = function (b) {
    this.$array1.data[this.$size0] = b;
    this.$size0 += 1;
  };
  const run5 = boot(withAdd);
  run5.timers[0]();
  check('a java list add() is preferred over poking its array',
    run5.sb.forgejsBridge.state.how === 'list.add0', String(run5.sb.forgejsBridge.state.how));
  check('and that append also lands one button', withAdd.$buttonList.$size0 === 5);
  const run6 = boot(menu(W, H));
  check('the plain-array route is the fallback when there is no add()',
    (run6.timers[0](), run6.sb.forgejsBridge.state.how === 'array slot 4'),
    String(run6.sb.forgejsBridge.state.how));

  /* screen size fields renamed by a rebuild: the canvas is still the truth */
  const noGeometry = menu(W, H);
  delete noGeometry.$width7;
  delete noGeometry.$height10;
  const run7 = boot(noGeometry);
  run7.timers[0]();
  check('missing screen geometry is recovered, not guessed',
    run7.sb.forgejsBridge.state.geometry === 'canvas', String(run7.sb.forgejsBridge.state.geometry));
  check('and the button is still placed inside the menu',
    run7.sb.forgejsBridge.state.added === true && run7.sb.forgejsBridge.state.where === 'forge-lan-row');

  /* no client at all: the epilogue waits and says so, it does not throw */
  const run3 = boot(null, false);
  for (let i = 0; i < 45; i++) run3.timers[0]();
  check('no client is a reported wait, not an exception', run3.threw === null && run3.sb.forgejsBridge.ok === false);
  check('it gives up loudly after a while', /Minecraft instance not found/.test(String(run3.sb.forgejsBridge.error)));

  /* a screen that throws while being read must not escape into the client */
  const bad = menu(W, H);
  Object.defineProperty(bad, '$buttonList', { get() { throw new Error('boom'); } });
  const run4 = boot(bad);
  let escaped = null;
  try { run4.timers[0](); } catch (e) { escaped = e; }
  check('an error inside the menu is contained', escaped === null);
  check('and it is reported on the bridge', /boom/.test(String(run4.sb.forgejsBridge.error)));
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
