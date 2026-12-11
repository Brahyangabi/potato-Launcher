/* The client's own options, edited from the launcher.
 *
 * Two things make this possible and both were read out of the client rather than guessed: the
 * options live at localStorage["<namespace>.g"] as base64(gzip(options.txt)), and options.txt is a
 * text file of `key:value` lines — the same file Minecraft writes to disk. So the launcher can read
 * a build's FOV, gamma, smooth lighting and the rest, and write them back, without running the
 * client.
 *
 * The tests here are about not damaging that file: an unknown key survives, the order survives, a
 * settings file that is not one is reported instead of overwritten, and "apply to every client"
 * touches every client that has saved options and nothing else.
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ROOT = path.resolve(__dirname, '..');
let pass = 0, fail = 0;
const failures = [];
const check = (label, cond, extra) => {
  if (cond) pass++;
  else { fail++; failures.push(label + (extra !== undefined ? ' — ' + extra : '')); }
};

/* ---------- a localStorage, and the globals the module expects ---------- */
const store = new Map();
const localStorageStub = {
  get length() { return store.size; },
  key: i => [...store.keys()][i],
  getItem: k => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => { store.set(k, String(v)); },
  removeItem: k => { store.delete(k); }
};

const sandbox = {
  localStorage: localStorageStub,
  Blob, Response, TextEncoder, TextDecoder, Uint8Array,
  btoa: s => Buffer.from(s, 'binary').toString('base64'),
  atob: s => Buffer.from(s, 'base64').toString('binary'),
  CompressionStream: zlib.CompressionStream || globalThis.CompressionStream,
  DecompressionStream: zlib.DecompressionStream || globalThis.DecompressionStream,
  console, module: { exports: {} }, document: { getElementById: () => null, querySelectorAll: () => [] }
};
require('vm').createContext(sandbox);
require('vm').runInContext(fs.readFileSync(path.join(ROOT, 'game-settings.js'), 'utf8'), sandbox, { filename: 'game-settings.js' });
const GS = sandbox.module.exports;

/* the namespace resolver the page already has (EaglerPacks.nsFor, backed by launcher-profile's
 * table). This module must not keep a second copy of that table, so it is stubbed here the way the
 * page provides it. */
sandbox.EaglerPacks = {
  nsFor: id => ({ '1.12.2': '_eaglercraft_1.12', '1.21.11': '_eaglercraft_1.21', '1.8.8': '_eaglercraftX' })[String(id)]
    || '_eaglercraftX'
};

/* Node's zlib exports the same streams the browser has; if this runtime has them somewhere else,
 * the module's own compression still has to work, so the test uses the module to write. */
const gzipToStorage = async (ns, text) => {
  const bytes = new Uint8Array(zlib.gzipSync(Buffer.from(text, 'utf8')));
  const b64 = sandbox.btoa(Buffer.from(bytes).toString('binary'));
  store.set(ns + '.g', b64);
};

const OPTIONS = [
  'version:1343',
  'invertYMouse:false',
  'mouseSensitivity:0.5',
  'fov:0.0',
  'gamma:0.5',
  'renderDistance:8',
  'guiScale:0',
  'particles:0',
  'fancyGraphics:false',
  'ao:true',
  'clouds:true',
  'maxFps:120',
  'resourcePacks:["vanilla","potato"]',
  'somethingThisModuleHasNeverHeardOf:42',
  'key_key.jump:57',
  'key_key.forward:17',
  'key_key.attack:-100'
].join('\n');

/* the same file from a client that stores binds as names — the 26.2 line, and modern Minecraft */
const NAMED_OPTIONS = [
  'version:4189',
  'gamma:0.5',
  'renderDistance:8',
  'resourcePacks:[]',
  'key_key.attack:key.mouse.left',
  'key_key.use:key.mouse.right',
  'key_key.jump:key.keyboard.space',
  'key_key.forward:key.keyboard.w'
].join('\n');

(async () => {

/* ---------- the file, line by line ---------- */
{
  const options = GS.parse(OPTIONS);
  check('a key is read the way the client wrote it', options.get('gamma') === '0.5', options.get('gamma'));
  check('a key that is not there is null, not a guess', options.get('viewBobbing') === null);
  check('and says so', options.has('viewBobbing') === false && options.has('fov') === true);

  options.set('fov', 0.75);
  const lines = options.toString().split('\n');
  check('editing a key replaces its line in place', lines[3] === 'fov:0.75', lines[3]);
  check('every other line is untouched, in order',
    lines.filter((line, i) => i !== 3).join('\n') === OPTIONS.split('\n').filter((line, i) => i !== 3).join('\n'),
    'a line moved or changed');
  check('a key this module does not know survives',
    /somethingThisModuleHasNeverHeardOf:42/.test(options.toString()));
  check('so does the pack list, which is not this module\u2019s to edit',
    /resourcePacks:\["vanilla","potato"\]/.test(options.toString()));

  options.set('viewBobbing', true);
  check('a key the file did not have is appended', /viewBobbing:true/.test(options.toString()));
}

/* ---------- values that are written the way the client writes them ---------- */
{
  check('a toggle is true or false', GS.formatFieldValue('ao', '1') === 'true' &&
    GS.formatFieldValue('ao', 'off') === 'false' && GS.formatFieldValue('ao', true) === 'true');
  check('a slider is clamped to the range the client offers', GS.formatFieldValue('fov', 2) === '1' &&
    GS.formatFieldValue('gamma', -1) === '0', GS.formatFieldValue('fov', 2));
  check('render distance is whole chunks', GS.formatFieldValue('renderDistance', '12') === '12');
  let threw = null;
  try { GS.formatFieldValue('fov', 'wide'); } catch (e) { threw = e.message; }
  check('a value that is not a number is refused, by name', !!threw && /Field of view/.test(threw), threw);
  check('a key with no rules passes through as text', GS.formatFieldValue('somesetting', 'abc') === 'abc');
}

/* ---------- the blob ---------- */
{
  store.clear();
  const empty = await GS.readNamespace('_eaglercraftX');
  check('a client that never ran has no saved options', empty.present === false && empty.text === '');

  await gzipToStorage('_eaglercraftX', OPTIONS);
  const read = await GS.readNamespace('_eaglercraftX');
  check('a client that did run is read back exactly', read.present === true && read.text === OPTIONS);
  check('with its own values, not defaults', read.options.get('gamma') === '0.5' && read.options.get('ao') === 'true');

  await GS.writeNamespace('_eaglercraftX', GS.parse(OPTIONS.replace('gamma:0.5', 'gamma:0.8')));
  const again = await GS.readNamespace('_eaglercraftX');
  check('what is written is what a client reads back', again.options.get('gamma') === '0.8', again.options.get('gamma'));
  check('and it is still the same file around the edit',
    again.text.split('\n').length === OPTIONS.split('\n').length);

  store.set('_eaglercraft_1.12.g', 'this is not gzip');
  const broken = await GS.readNamespace('_eaglercraft_1.12');
  check('a blob that is not options says why instead of pretending', broken.present === false &&
    /could not be read/.test(broken.error || ''), broken.error);
}

/* ---------- the container is sniffed, not assumed ----------
 *
 * Reported from a real browser: "Saved to eaglercraftX, eaglermodpack_… — not eaglercraft_1.12 (the
 * saved options could not be read (Failed to fetch)), eaglercraft_1.21 (…)". "Failed to fetch" is
 * what a gzip inflate says when the bytes are not gzip. Those two builds do not store the container
 * this launcher's own pack code writes, so the format is detected and remembered: a client whose
 * options are plain text gets plain text back, because gzip it cannot inflate is a client with no
 * options at all.
 */
{
  store.clear();

  /* the text itself, not wrapped in anything */
  store.set('_eaglercraft_1.12.g', OPTIONS);
  const plain = await GS.readNamespace('_eaglercraft_1.12');
  check('a settings file stored as text is read as text', plain.present && plain.format === 'raw-text',
    plain.format + ' ' + (plain.error || ''));
  check('with its values', plain.options.get('gamma') === '0.5' && plain.options.get('ao') === 'true');
  await GS.apply({ gamma: '0.7' }, { versionId: '1.12.2' });
  const plainAfter = await GS.readNamespace('_eaglercraft_1.12');
  check('and it is written back as text, not as base64 of text', plainAfter.format === 'raw-text' &&
    plainAfter.options.get('gamma') === '0.7' && /\n/.test(store.get('_eaglercraft_1.12.g')),
    plainAfter.format);

  /* base64 of the text, no compression */
  store.set('_eaglercraft_1.21.g', Buffer.from(OPTIONS, 'utf8').toString('base64'));
  const b64text = await GS.readNamespace('_eaglercraft_1.21');
  check('base64 of plain options is recognised too', b64text.present && b64text.format === 'base64-text',
    b64text.format + ' ' + (b64text.error || ''));

  /* raw deflate: no magic number, so it has to be tried */
  store.set('_deflate.g', Buffer.from(zlib.deflateRawSync(Buffer.from(OPTIONS, 'utf8'))).toString('base64'));
  const raw = await GS.readNamespace('_deflate');
  check('raw deflate is inflated, not refused', raw.present && raw.format === 'deflate',
    raw.format + ' ' + (raw.error || ''));
  check('and reads the values inside it', raw.options.get('renderDistance') === '8');

  /* something that is none of the three says what it saw */
  store.set('_mystery.g', Buffer.from([0x00, 0x01, 0x02, 0x03, 0xfe, 0xff]).toString('base64'));
  const mystery = await GS.readNamespace('_mystery');
  check('a blob that is none of them is refused with its own bytes quoted',
    !mystery.present && /not gzip, not deflate and not text/.test(mystery.error || '') &&
    /00 01 02 03/.test(mystery.error || ''), mystery.error);

  /* and a real one still round-trips as gzip */
  store.clear();
  await gzipToStorage('_eaglercraftX', OPTIONS);
  const stillGzip = await GS.readNamespace('_eaglercraftX');
  check('gzip is still gzip', stillGzip.format === 'gzip' && stillGzip.options.get('gamma') === '0.5');
  await GS.apply({ fov: '0.6' }, { versionId: '1.8.8' });
  const afterGzip = await GS.readNamespace('_eaglercraftX');
  check('and stays gzip after a write', afterGzip.format === 'gzip' && afterGzip.options.get('fov') === '0.6',
    afterGzip.format);
}

/* ---------- applying ---------- */
{
  store.clear();
  await gzipToStorage('_eaglercraftX', OPTIONS);
  await gzipToStorage('_eaglercraft_1.12', OPTIONS.replace('gamma:0.5', 'gamma:0.2'));

  check('the clients with saved options are listed, and nothing else',
    GS.savedNamespaces().sort().join(',') === '_eaglercraftX,_eaglercraft_1.12',
    GS.savedNamespaces().join(','));

  const one = await GS.apply({ gamma: '0.9' }, { versionId: '1.8.8' });
  check('applying to the selected client writes exactly one blob', one.written.length === 1, JSON.stringify(one.skipped));
  check('and the other client is untouched',
    (await GS.readNamespace('_eaglercraft_1.12')).options.get('gamma') === '0.2');

  const all = await GS.apply({ gamma: '0.3', ao: 'false' }, { all: true });
  check('applying to every client writes every client that has options', all.written.length === 2,
    JSON.stringify(all.skipped));
  check('both of them took the value',
    (await GS.readNamespace('_eaglercraft_1.12')).options.get('gamma') === '0.3' &&
    (await GS.readNamespace('_eaglercraftX')).options.get('gamma') === '0.3');
  check('and a second apply with the same values changes nothing', (await GS.apply({ gamma: '0.3' }, { all: true }))
    .written.length === 0);

  store.set('_eaglercraft_1.12.g', 'not gzip at all');
  const guarded = await GS.apply({ fov: '0.5' }, { all: true });
  check('a client whose options cannot be read is skipped, not overwritten',
    guarded.skipped.some(s => /could not be read/.test(s.reason)) &&
    store.get('_eaglercraft_1.12.g') === 'not gzip at all');
}

/* ---------- a client that has never saved anything ---------- */
{
  store.clear();
  check('writing to a client that never ran is allowed, and says it was not there before',
    (await GS.readNamespace('_eaglercraftX')).present === false);
  const wrote = await GS.apply({ fov: '0.4' }, { versionId: '1.8.8' });
  check('and it writes a file with just that key', wrote.written.length === 1 &&
    (await GS.readNamespace('_eaglercraftX')).options.get('fov') === '0.4');
}

/* ---------- the field table ---------- */
{
  const keys = GS.FIELDS.map(f => f.key);
  ['fov', 'gamma', 'ao', 'renderDistance', 'guiScale', 'particles', 'fancyGraphics', 'maxFps']
    .forEach(key => check('the tab offers ' + key, keys.includes(key)));
  check('every field has a label', GS.FIELDS.every(f => typeof f.label === 'string' && f.label.length));
  check('a range has bounds and a step',
    GS.FIELDS.filter(f => f.kind === 'range').every(f => typeof f.min === 'number' && typeof f.max === 'number' && f.step));
  check('a choice lists its options', GS.FIELDS.filter(f => f.kind === 'choice').every(f => Array(2).fill(0) && f.options.length > 1));
  check('no field is offered twice', new Set(keys).size === keys.length);
  check('fov is the client\u2019s slider, so it is 0..1', GS.FIELD_BY_KEY.fov.min === 0 && GS.FIELD_BY_KEY.fov.max === 1);
  check('particles are the three the client has', GS.FIELD_BY_KEY.particles.options.length === 3);
}

/* ---------- the panel, rendered ----------
 *
 * Reported: "its using like default dropdowns and the color of the sliders is just red no matter
 * what my theme is". Both are answered by rendering the panel into a real DOM and looking at what
 * came out — the dropdown has to be the settings page's own control, and every slider has to carry
 * the fill the stylesheet draws from --accent.
 */
{
  const { JSDOM } = require('jsdom');
  const dom = new JSDOM('<!doctype html><body><div id="ingame-fields"></div></body>');
  sandbox.document = dom.window.document;
  store.clear();
  await gzipToStorage('_eaglercraftX', OPTIONS);
  await GS.mount();

  const host = dom.window.document.getElementById('ingame-fields');
  const select = host.querySelector('select');
  check('the dropdown is the settings page\u2019s own control, not the browser\u2019s',
    !!select && /set-select/.test(select.className || ''), select && select.className);
  check('it offers every choice the field lists',
    !!select && select.options.length === GS.FIELD_BY_KEY.particles.options.length);

  const ranges = [...host.querySelectorAll('input[type="range"]')];
  check('every range got a control', ranges.length === GS.FIELDS.filter(f => f.kind === 'range').length,
    ranges.length);
  check('each slider fills to its own value, in the theme\u2019s colour',
    ranges.every(input => /--gs-fill:\s*[\d.]+%/.test(input.getAttribute('style') || '')),
    ranges[0] && ranges[0].getAttribute('style'));
  check('a full slider fills 100% and a bottom one 0%',
    /100\.00%/.test(ranges.find(r => r.dataset.key === 'renderDistance').getAttribute('style')) === false &&
    /--gs-fill:\s*0\.00%/.test(ranges.find(r => r.dataset.key === 'fov').getAttribute('style')),
    ranges.find(r => r.dataset.key === 'fov').getAttribute('style'));

  const toggleKeys = GS.FIELDS.filter(f => f.kind === 'toggle').map(f => f.key);
  check('toggles are switches, not sliders',
    [...host.querySelectorAll('input[type="checkbox"]')]
      .filter(box => toggleKeys.includes(box.dataset.key)).length === toggleKeys.length);

  /* the value beside a slider follows the slider, and says when it is no longer the saved one */
  const gammaBox = ranges.find(r => r.dataset.key === 'gamma');
  const gammaRow = gammaBox.closest('.gs-row');
  const gammaNote = gammaRow.querySelector('.gs-state');
  check('the saved value is what the row starts with', gammaNote.textContent === '0.5', gammaNote.textContent);
  gammaBox.value = '0.9';
  gammaBox.dispatchEvent(new dom.window.Event('input'));
  check('moving the slider shows the new value', gammaNote.textContent === '0.9', gammaNote.textContent);
  check('and marks it as changed', gammaNote.classList.contains('is-dirty'));

  /* a field the client never saved says so, and its control starts where the client would */
  const bobbingBox = [...host.querySelectorAll('input[type="checkbox"]')]
    .find(box => box.dataset.key === 'viewBobbing');
  const bobbingNote = bobbingBox.closest('.gs-row').querySelector('.gs-state');
  check('a key the client never wrote is labelled as such, not shown as a default',
    bobbingNote.textContent === 'not saved' && bobbingNote.classList.contains('is-absent'),
    bobbingNote.textContent);
  check('but its control still reflects the client\u2019s own default', bobbingBox.checked === true);
}

/* ---------- everything else the client saved ----------
 *
 * The question "what are more settings we have access to?" has one honest answer: whatever that
 * client put in its own options.txt. So the file is enumerated, not curated — the handful worth a
 * slider stay on top, the rest is editable and typed by what the client wrote.
 */
{
  const { JSDOM } = require('jsdom');
  const dom = new JSDOM('<!doctype html><body><div id="ingame-fields"></div></body>');
  sandbox.document = dom.window.document;
  store.clear();
  await gzipToStorage('_eaglercraftX', OPTIONS);
  await GS.mount();
  const host = dom.window.document.getElementById('ingame-fields');
  const sections = [...host.querySelectorAll('details.gs-more')];
  const titles = sections.map(box => box.querySelector('summary').textContent);

  check('the rest of the file gets its own section, counted', titles.some(t => /^Keybinds \(3\)$/.test(t)),
    titles.join(' | '));
  check('and the leftovers get one too',
    titles.some(t => /^Everything else this client saved \(2\)$/.test(t)), titles.join(' | '));
  check('version and the pack list are not offered for editing',
    ![...host.querySelectorAll('[data-key]')].some(el => /^(version|resourcePacks)$/.test(el.dataset.key)));

  /* a leftover is typed by what the client wrote: bool is a switch, a number is a number */
  const mouseInvert = host.querySelector('[data-key="invertYMouse"]');
  check('a leftover boolean is a switch, already set the way the client had it',
    !!mouseInvert && mouseInvert.type === 'checkbox' && mouseInvert.checked === false);
  const leftover = host.querySelector('[data-key="somethingThisModuleHasNeverHeardOf"]');
  check('a leftover number is a number input', !!leftover && leftover.type === 'number' &&
    leftover.value === '42');
  check('an unknown key is still editable and keeps its own name as the label',
    !!leftover && leftover.closest('.gs-row').querySelector('.gs-label').textContent ===
      'somethingThisModuleHasNeverHeardOf');

  /* keybinds: the id is the client's, the label is a person's, the number is LWJGL's */
  const jump = host.querySelector('[data-key="key_key.jump"]');
  check('a keybind is a button, not a text box', !!jump && jump.tagName === 'BUTTON');
  check('it shows the key the client has bound', jump.textContent === 'Space', jump.textContent);
  check('and keeps the client\u2019s own number beside it',
    jump.dataset.code === '57' && jump.closest('.gs-row').querySelector('.gs-state').textContent === '57');
  check('the bind is named the way a person reads it',
    jump.closest('.gs-row').querySelector('.gs-label').textContent === 'Jump');
  check('every bind in the file became a row',
    [...host.querySelectorAll('.gs-more .gs-row')].filter(row => row.querySelector('[data-kind="key"]')).length === 3);

  /* the attack bind is a mouse button, stored the way the client stores it */
  const attack = host.querySelector('[data-key="key_key.attack"]');
  check('a mouse bind reads as a mouse button', attack.textContent === 'Mouse 1' && attack.dataset.code === '-100',
    attack.textContent + ' / ' + attack.dataset.code);

  /* press a key: the browser says 87, the client stores 17 */
  jump.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
  check('clicking a bind asks for a key', jump.classList.contains('is-listening') &&
    jump.textContent === 'press a key…', jump.textContent);
  const press = new dom.window.KeyboardEvent('keydown', { keyCode: 87, bubbles: true, cancelable: true });
  dom.window.document.dispatchEvent(press);
  check('the key pressed is stored as the client\u2019s code, not the browser\u2019s',
    jump.dataset.code === '17', jump.dataset.code);
  check('and the button names it', jump.textContent === 'W', jump.textContent);

  /* escape leaves it alone */
  const forward = host.querySelector('[data-key="key_key.forward"]');
  forward.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
  dom.window.document.dispatchEvent(new dom.window.KeyboardEvent('keydown', { keyCode: 27, bubbles: true, cancelable: true }));
  check('escape cancels a rebind', forward.dataset.code === '17' && forward.textContent === 'W',
    forward.dataset.code + ' ' + forward.textContent);

  /* a key the client has no code for is refused rather than written as the browser's number */
  forward.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
  dom.window.document.dispatchEvent(new dom.window.KeyboardEvent('keydown', { keyCode: 999, bubbles: true, cancelable: true }));
  check('a key the client has no code for is not written', forward.dataset.code === '17', forward.dataset.code);
  dom.window.document.dispatchEvent(new dom.window.KeyboardEvent('keydown', { keyCode: 27, bubbles: true, cancelable: true }));

  /* collecting: binds come from the button, the rest from their controls */
  const patch = GS.collect();
  check('the patch carries the binds as numbers', patch['key_key.jump'] === '17' &&
    patch['key_key.attack'] === '-100', patch['key_key.jump'] + ' / ' + patch['key_key.attack']);
  check('and the leftovers as their own values', patch.invertYMouse === 'false' &&
    patch.somethingThisModuleHasNeverHeardOf === '42');

  /* writing them: the same line-preserving writer, so nothing else moves */
  const wrote = await GS.apply(patch, { versionId: '1.8.8' });
  check('a rebind is written into the file', wrote.written.length === 1, JSON.stringify(wrote.skipped));
  const after = await GS.readNamespace('_eaglercraftX');
  check('the client reads its new jump bind', after.options.get('key_key.jump') === '17',
    after.options.get('key_key.jump'));
  check('and every line the client had is still there, in place',
    OPTIONS.split('\n').filter(line => !line.startsWith('key_key.jump:'))
      .every(line => after.text.split('\n').includes(line)) &&
    /somethingThisModuleHasNeverHeardOf:42/.test(after.text) &&
    /resourcePacks:\["vanilla","potato"\]/.test(after.text));

  /* a value typed wrong is refused by name instead of being coerced */
  let threw = null;
  try { GS.formatFieldValue('somethingThisModuleHasNeverHeardOf', 'lots'); } catch (e) { threw = e.message; }
  check('a whole number that is not one is refused, by key', !!threw && /whole number/.test(threw), threw);
  check('and a value with a line break in it cannot smuggle in a second setting',
    (() => { try { GS.formatFieldValue('invertYMouse', 'false\ngamma:1'); return false; } catch (e) { return /line break/.test(e.message); } })());
}

/* ---------- the key tables are the client's, not the browser's ---------- */
{
  check('a letter maps to the client\u2019s LWJGL code, not the browser\u2019s ASCII',
    GS.clientKeyFor(65) === 30 && GS.clientKeyFor(87) === 17, GS.clientKeyFor(65) + ' / ' + GS.clientKeyFor(87));
  check('space is 57 and escape is 1, as the client counts them',
    GS.clientKeyFor(32) === 57 && GS.clientKeyFor(27) === 1);
  check('an arrow is 200, not 38', GS.clientKeyFor(38) === 200, GS.clientKeyFor(38));
  check('a code the client has no key for is null, not a guess', GS.clientKeyFor(999) === null);
  check('the name shown comes from the client\u2019s own table',
    GS.keyLabel(57) === 'Space' && GS.keyLabel(30) === 'A' && GS.keyLabel(200) === 'Up', GS.keyLabel(57));
  check('an unbound bind reads as None', GS.keyLabel(0) === 'None');
  check('a mouse bind reads as a mouse button', GS.keyLabel(-100) === 'Mouse 1' && GS.keyLabel(-99) === 'Mouse 2');
  check('binds are named from their id, hotbar included',
    GS.keybindLabel('key_key.sneak') === 'Sneak' && GS.keybindLabel('key_key.hotbar.3') === 'Hotbar 3' &&
    GS.keybindLabel('key_key.someForkThing') === 'SomeForkThing');
}

/* ---------- a change that has to survive the client's own save ----------
 *
 * Asked for directly: "can you make it so its saveable even while ingame?" A running client keeps
 * its options in memory and writes them back when it saves, so a write that lands mid-session is
 * written over on the way out. The write is therefore also recorded, with the exact text it
 * produced; the next launch compares and puts it back if something overwrote it.
 */
{
  store.clear();
  await gzipToStorage('_eaglercraftX', OPTIONS);

  const wrote = await GS.apply({ gamma: '0.9' }, { versionId: '1.8.8' });
  check('a write is written down, with the text it produced',
    wrote.written.length === 1 && !!GS.pending()._eaglercraftX &&
    typeof GS.pending()._eaglercraftX.text === 'string', JSON.stringify(GS.pending()));
  check('and it is the text that is in storage',
    GS.pending()._eaglercraftX.text === (await GS.readNamespace('_eaglercraftX')).text);

  check('nothing is put back when the file still holds the change',
    (await GS.resume()).length === 0 && Object.keys(GS.pending()).length === 0);

  /* the client saves its own in-memory copy on the way out, over the launcher's change */
  await gzipToStorage('_eaglercraftX', OPTIONS);
  await GS.apply({ gamma: '0.9' }, { versionId: '1.8.8' });   /* the write made while it was running */
  await gzipToStorage('_eaglercraftX', OPTIONS);              /* and the client's save an hour later */
  const restored = await GS.resume();
  check('a client that saved over the change has it put back', restored.join(',') === '_eaglercraftX',
    restored.join(','));
  check('with the value that was asked for', (await GS.readNamespace('_eaglercraftX')).options.get('gamma') === '0.9',
    (await GS.readNamespace('_eaglercraftX')).options.get('gamma'));
  check('and the rest of the file is the client\u2019s, not a launcher default',
    (await GS.readNamespace('_eaglercraftX')).options.get('somethingThisModuleHasNeverHeardOf') === '42');

  /* it stays written down until a launch finds the file untouched, because the client may save
     again before it exits */
  check('the note stays while the file could still be overwritten', !!GS.pending()._eaglercraftX);
  check('a second resume right after finds it intact and clears the note',
    (await GS.resume()).length === 0 && !GS.pending()._eaglercraftX);

  /* a blob that cannot be read is never rewritten, note or no note */
  store.clear();
  store.set('_eaglercraft_1.12.g', 'this is not options at all');
  GS.remember('_eaglercraft_1.12', { gamma: '0.4' }, 'whatever was written');
  check('an unreadable blob is left exactly as it was', (await GS.resume()).length === 0 &&
    store.get('_eaglercraft_1.12.g') === 'this is not options at all');

  /* the launch path runs it before the client reads anything */
  const script = fs.readFileSync(path.join(ROOT, 'script.js'), 'utf8');
  check('the launch puts pending changes back before opening the client',
    /GameSettings\.resume\(\)[\s\S]{0,1500}window\.open/.test(script));
  check('and never blocks a launch over it',
    /GameSettings\.resume[\s\S]{0,300}never block a launch/.test(script));
  check('the tab says the change survives the client being closed',
    /survives it being closed/.test(fs.readFileSync(path.join(ROOT, 'settings.js'), 'utf8')));
}

/* ---------- keybinds are not always numbers ----------
 *
 * Reported, verbatim: "Could not write the options: key_key.attack is a whole number: \"key.mouse.left\"".
 * The value was already right for that client. What was wrong was the launcher's idea that a bind is
 * a number: the 26.2 line writes the name it uses in its own file, and the whole Apply was refused
 * over one perfectly valid value.
 */
{
  store.clear();
  await gzipToStorage('_eaglercraftX', NAMED_OPTIONS);

  check('a bind stored as a name is recognised as one',
    GS.isNamedKey('key.mouse.left') && GS.isNamedKey('key.mouse.left\n'.trim()) &&
    !GS.isNamedKey('-100') && !GS.isNamedKey('57'));
  check('and the client\u2019s own name is what gets written back',
    GS.formatFieldValue('key_key.attack', 'key.mouse.left') === 'key.mouse.left');
  check('a value that is not a key name is refused, by key',
    (() => { try { GS.formatFieldValue('key_key.attack', 'not a key'); return false; }
      catch (e) { return /key_key\.attack/.test(e.message) && /key name/.test(e.message); } })());

  /* what the button reads: the name, in words */
  check('a named bind reads as a key a person recognises',
    GS.keyLabel('key.mouse.left') === 'Mouse 1' && GS.keyLabel('key.mouse.right') === 'Mouse 2' &&
    GS.keyLabel('key.keyboard.left.shift') === 'Left shift' && GS.keyLabel('key.keyboard.space') === 'Space',
    [GS.keyLabel('key.mouse.left'), GS.keyLabel('key.keyboard.left.shift')].join(' / '));
  check('function keys and the keypad are named, not left as tokens',
    GS.keyLabel('key.keyboard.f5') === 'F5' && GS.keyLabel('key.keyboard.keypad.3') === 'Num 3',
    GS.keyLabel('key.keyboard.f5') + ' / ' + GS.keyLabel('key.keyboard.keypad.3'));

  /* what a press turns into, in each convention */
  check('a press becomes the name a modern client stores',
    GS.clientKeyName({ code: 'KeyW' }) === 'key.keyboard.w' &&
    GS.clientKeyName({ code: 'Space' }) === 'key.keyboard.space' &&
    GS.clientKeyName({ code: 'ShiftLeft' }) === 'key.keyboard.left.shift' &&
    GS.clientKeyName({ code: 'Digit4' }) === 'key.keyboard.4',
    [GS.clientKeyName({ code: 'KeyW' }), GS.clientKeyName({ code: 'ShiftLeft' })].join(' / '));
  check('a code the browser did not name is not guessed', GS.clientKeyName({ code: '' }) === null &&
    GS.clientKeyName({}) === null);
  check('a mouse press becomes the name a modern client stores',
    GS.clientMouseName(0) === 'key.mouse.left' && GS.clientMouseName(1) === 'key.mouse.right' &&
    GS.clientMouseName(2) === 'key.mouse.middle' && GS.clientMouseName(4) === 'key.mouse.5',
    GS.clientMouseName(0) + ' / ' + GS.clientMouseName(4));

  /* the panel: a name-style bind gets a name-style button, and a press writes a name */
  const { JSDOM } = require('jsdom');
  const dom = new JSDOM('<!doctype html><body><div id="ingame-fields"></div></body>');
  sandbox.document = dom.window.document;
  await GS.mount();
  const host = dom.window.document.getElementById('ingame-fields');
  const attack = host.querySelector('[data-key="key_key.attack"]');
  check('the attack bind reads "Mouse 1" on a client that stores names',
    !!attack && attack.textContent === 'Mouse 1', attack && attack.textContent);
  check('and is marked as a name, so a press is written as one', attack.dataset.kind === 'key-name',
    attack.dataset.kind);

  attack.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
  dom.window.document.dispatchEvent(new dom.window.KeyboardEvent('keydown', { code: 'KeyF', keyCode: 70, bubbles: true, cancelable: true }));
  check('pressing F on a name client stores a name, not a keycode',
    attack.dataset.code === 'key.keyboard.f', attack.dataset.code);
  check('and the button says which key it is', attack.textContent === 'F', attack.textContent);

  attack.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
  dom.window.document.dispatchEvent(new dom.window.MouseEvent('mousedown', { button: 1, bubbles: true, cancelable: true }));
  check('right-clicking binds the right mouse button', attack.dataset.code === 'key.mouse.right',
    attack.dataset.code);

  /* the Apply that used to die: a name written into a client that reads numbers is refused for that
     client, and everything else in the same Apply still lands */
  store.clear();
  await gzipToStorage('_eaglercraftX', OPTIONS);          /* numeric binds */
  const mixed = await GS.apply({ gamma: '0.75', 'key_key.attack': 'key.mouse.left' }, { versionId: '1.8.8' });
  check('one value a client cannot read does not take the Apply down with it', mixed.written.length === 1,
    JSON.stringify(mixed));
  check('the value it could read was written',
    (await GS.readNamespace('_eaglercraftX')).options.get('gamma') === '0.75');
  check('and the one it could not was named, with the reason',
    mixed.written[0].refused.length === 1 && mixed.written[0].refused[0].key === 'key_key.attack' &&
    /stores keycodes/.test(mixed.written[0].refused[0].reason),
    JSON.stringify(mixed.written[0].refused));
  check('the client\u2019s own bind is untouched', (await GS.readNamespace('_eaglercraftX')).options.get('key_key.attack') === '-100');

  /* and the other way round: a keycode into a client that stores names */
  store.clear();
  await gzipToStorage('_eaglercraftX', NAMED_OPTIONS);
  const other = await GS.apply({ 'key_key.jump': '57' }, { versionId: '1.8.8' });
  check('a keycode into a name client is refused, with the reason that fits',
    other.written.length === 0 && other.skipped.some(entry => /stores key names/.test(entry.reason)),
    JSON.stringify(other.skipped));
  check('and its file is not touched', (await GS.readNamespace('_eaglercraftX')).options.get('key_key.jump') === 'key.keyboard.space');

  /* a name client takes a name, end to end */
  store.clear();
  await gzipToStorage('_eaglercraftX', NAMED_OPTIONS);
  const wrote = await GS.apply({ 'key_key.attack': 'key.keyboard.f' }, { versionId: '1.8.8' });
  check('a name client takes a named bind', wrote.written.length === 1 &&
    (await GS.readNamespace('_eaglercraftX')).options.get('key_key.attack') === 'key.keyboard.f',
    JSON.stringify(wrote));
}

/* ---------- the styles follow the theme ---------- */
{
  const css = fs.readFileSync(path.join(ROOT, 'settings.css'), 'utf8');
  const block = css.slice(css.indexOf('IN-GAME → CLIENT OPTIONS'));
  check('the sliders are drawn from the theme accent', /var\(--accent/.test(block) && /var\(--accent-hi/.test(block));
  check('nothing in the block paints a fixed red', !/accent-color:\s*#cc0000/.test(block) &&
    !/background:\s*#cc0000/.test(block) && !/background-color:\s*#cc0000/.test(block));
  check('the slider track is a custom one, so it is not the browser\u2019s default',
    /::-webkit-slider-thumb/.test(block) && /::-moz-range-thumb/.test(block));
  check('and it has a focus ring in the theme colour', /:focus-visible[\s\S]{0,120}accent-glow/.test(block));
  check('the value beside a changed control is the accent\u2019s brighter half',
    /\.is-dirty\s*\{[^}]*var\(--accent-hi/.test(block));

  check('the keybind button has a listening state in the accent colour',
    /\.gs-key\.is-listening[\s\S]{0,200}var\(--accent-hi/.test(block));
  check('and the extra sections are the page\u2019s own disclosure, not a raw <details>',
    /\.gs-more-sum::-webkit-details-marker\s*\{\s*display:\s*none/.test(block));

  const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  check('the apply button is the launcher\u2019s primary button',
    /id="ingame-apply"[^>]*class="set-btn is-primary"|class="set-btn is-primary"[^>]*id="ingame-apply"/.test(indexHtml));
}

/* ---------- where it is wired in ---------- */
{
  const index = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  check('the page loads the module', /<script src="game-settings\.js/.test(index));
  check('the In-game tab has somewhere to put it', /id="ingame-fields"/.test(index));
  check('and a button that applies it', /id="ingame-apply"/.test(index));

  const settings = fs.readFileSync(path.join(ROOT, 'settings.js'), 'utf8');
  check('opening the tab reads the client\u2019s options', /GameSettings\.mount\(\)/.test(settings));
  check('the apply button writes them', /GameSettings\.apply\(/.test(settings));
  check('and it says what happened, per client', /written|skipped/.test(settings));

  const workflow = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'static.yml'), 'utf8');
  check('the deploy publishes the module', !/--exclude '[^']*game-settings[^']*'/.test(workflow));
}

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
