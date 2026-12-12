/* The jar store the launcher's own "Add jar" uses.
 *
 * What it has to be true about: bytes survive a round trip unchanged (a jar the
 * store corrupts is a mod that stops loading), the same name replaces instead of
 * duplicating (adding AppleSkin twice must not list it twice), and removal really
 * removes. It runs against `fake-indexeddb`, which is the same IndexedDB the
 * browser exposes — a store that only works in memory proves nothing.
 */
const path = require('path');
const assert = require('assert');

require('fake-indexeddb/auto');
const Store = require(path.resolve(__dirname, '..', 'tools', 'forgejs', 'jar-store.js'));

let pass = 0, fail = 0;
const failures = [];
const check = (label, cond, extra) => {
  if (cond) pass++;
  else { fail++; failures.push(label + (extra !== undefined ? ' — ' + extra : '')); }
};

(async () => {
  const bytes = new Uint8Array(4096);
  for (let i = 0; i < bytes.length; i++) bytes[i] = (i * 31) & 0xff;

  await Store.clear();
  const added = await Store.put('AppleSkin-mc1.12-1.0.14.jar', bytes);
  check('a jar can be stored by name', added.name === 'AppleSkin-mc1.12-1.0.14.jar' && added.size === 4096,
    JSON.stringify(added));

  let rows = await Store.all();
  check('and it comes back listed', rows.length === 1 && rows[0].name === 'AppleSkin-mc1.12-1.0.14.jar',
    JSON.stringify(rows.map(r => r.name)));

  const back = new Uint8Array(rows[0].bytes);
  let same = back.length === bytes.length;
  for (let i = 0; same && i < bytes.length; i++) if (back[i] !== bytes[i]) same = false;
  check('with its bytes unchanged', same, back.length + ' bytes');

  await Store.put('AppleSkin-mc1.12-1.0.14.jar', bytes);
  rows = await Store.all();
  check('adding the same jar twice keeps one record', rows.length === 1, String(rows.length));

  /* what the reader found inside a jar is kept beside its bytes: the panel names a
   * jar without inflating it again on every redraw */
  await Store.put('second.jar', new Uint8Array([1, 2, 3]),
    { mods: [{ id: 'second', name: 'Second', version: '2.0' }], note: 'read fine' });
  const described = await Store.get('second.jar');
  check('a jar keeps the mods the reader found in it',
    described && described.mods.length === 1 && described.mods[0].name === 'Second'
    && described.note === 'read fine', JSON.stringify(described && described.mods));
  rows = await Store.all();
  check('a second jar is listed beside it, by name',
    rows.length === 2 && rows[0].name === 'AppleSkin-mc1.12-1.0.14.jar' && rows[1].name === 'second.jar',
    JSON.stringify(rows.map(r => r.name)));

  const one = await Store.get('second.jar');
  check('one jar can be read back by name', one && one.size === 3 && new Uint8Array(one.bytes)[2] === 3,
    JSON.stringify(one && one.size));

  await Store.remove('second.jar');
  rows = await Store.all();
  check('removing it takes it out of the list', rows.length === 1 && rows[0].name !== 'second.jar',
    JSON.stringify(rows.map(r => r.name)));

  let refused = null;
  try { await Store.put('empty.jar', new Uint8Array(0)); } catch (e) { refused = e.message; }
  check('an empty file is refused by name, not stored as a broken jar', /empty/.test(String(refused)), String(refused));

  /* the data URL is how a stored jar reaches the client page, which is a different
   * document and cannot read this origin's files */
  const b64 = Store.toBase64(bytes);
  const round = Buffer.from(b64, 'base64');
  check('the base64 the launch carries decodes to the same jar',
    round.length === bytes.length && round[0] === bytes[0] && round[4095] === bytes[4095],
    round.length + ' bytes');

  await Store.clear();
  rows = await Store.all();
  check('clearing empties the store', rows.length === 0, String(rows.length));

  if (fail) {
    failures.forEach(f => console.log('  FAIL ' + f));
    console.log('\njar store: ' + pass + ' passed, ' + fail + ' failed');
    process.exit(1);
  }
  console.log('jar store: ' + pass + ' passed, 0 failed');
})().catch(error => {
  console.log('jar store: crashed — ' + (error && error.stack || error));
  process.exit(1);
});
