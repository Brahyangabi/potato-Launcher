#!/usr/bin/env node
/* Configuration / Property: the real .cfg dialect, defaults, comments,
 * round-tripping, and change tracking. */
const assert = require('assert');
const { Configuration, Property } = require('../forge/config');
const { memoryFile, storeFile } = require('../forge/file');

let pass = 0;
let fail = 0;
function check(name, fn) {
  try {
    fn();
    pass++;
    console.log('  ok   ' + name);
  } catch (e) {
    fail++;
    console.log('  FAIL ' + name + ' — ' + (e && e.message));
  }
}

/* this is what a real Forge 1.12.2 config looks like on disk */
const SAMPLE = [
  '# Configuration file',
  '',
  'general {',
  '    # draw the HUD',
  '    B:showHud=true',
  '    I:xOffset=4',
  '    D:scale=1.5',
  '    S:mode=normal',
  '    S:spaced=" two words "',
  '    I:weights <',
  '        1',
  '        2',
  '        3',
  '    >',
  '',
  '    nested {',
  '        B:deep=false',
  '    }',
  '}',
  '',
  'client {',
  '    B:tooltips=true',
  '}',
  ''
].join('\n');

check('parses categories, comments, types, lists and nested categories', () => {
  const file = memoryFile('demo.cfg', SAMPLE);
  const cfg = new Configuration(file).load();
  const general = cfg.getCategory('general');
  assert.ok(general, 'general category');
  assert.strictEqual(general.get('showHud').getBoolean(), true);
  assert.strictEqual(general.get('showHud').getComment(), 'draw the HUD');
  assert.strictEqual(general.get('xOffset').getInt(), 4);
  assert.strictEqual(general.get('scale').getDouble(), 1.5);
  assert.strictEqual(general.get('mode').getString(), 'normal');
  assert.strictEqual(general.get('spaced').getString(), ' two words ');
  assert.deepStrictEqual(general.get('weights').getIntList(), [1, 2, 3]);
  assert.strictEqual(general.getChildren().length, 1);
  assert.strictEqual(general.getChildren()[0].get('deep').getBoolean(true), false);
  assert.strictEqual(cfg.getCategory('client').get('tooltips').getBoolean(), true);
});

check('getBoolean/getInt/getString create the property when absent, with [default: x]', () => {
  const cfg = new Configuration(memoryFile('new.cfg', '')).load();
  const value = cfg.getBoolean('general', 'enabled', true, 'turn it on');
  assert.strictEqual(value, true);
  const prop = cfg.getCategory('general').get('enabled');
  assert.strictEqual(prop.getType(), 'B');
  assert.strictEqual(prop.getComment(), 'turn it on [default: true]');
  assert.strictEqual(cfg.getInt('general', 'count', 7), 7);
  assert.strictEqual(cfg.getString('general', 'name', 'x'), 'x');
  assert.ok(cfg.hasChanged(), 'adding a property is a change');
});

check('a property keeps its type from the file, not from the default argument', () => {
  const cfg = new Configuration(memoryFile('demo.cfg', SAMPLE)).load();
  /* the file says I, the caller passes a boolean: Forge returns the default */
  assert.strictEqual(cfg.getCategory('general').get('xOffset').getBoolean(false), false);
  assert.strictEqual(cfg.getCategory('general').get('xOffset').getInt(9), 4);
});

check('serialize() round-trips through parse()', () => {
  const cfg = new Configuration(memoryFile('demo.cfg', SAMPLE)).load();
  const text = cfg.serialize();
  const again = new Configuration(memoryFile('demo2.cfg', text)).load();
  const before = cfg.getCategory('general').getValues();
  const after = again.getCategory('general').getValues();
  assert.deepStrictEqual(after, before);
  assert.ok(/# Configuration file/.test(text));
  assert.ok(/general \{/.test(text));
  assert.ok(/B:showHud=true/.test(text));
  assert.ok(/I:weights </.test(text));
});

check('save() writes through the file and clears changed state', () => {
  const file = memoryFile('demo.cfg', SAMPLE);
  const cfg = new Configuration(file).load();
  cfg.getBoolean('client', 'newFlag', false, 'added at runtime');
  assert.ok(cfg.hasChanged());
  cfg.save();
  assert.ok(!cfg.hasChanged());
  const written = file.lastWrite();
  assert.ok(/B:newFlag=false/.test(written), 'new property must be written');
  assert.ok(/B:showHud=true/.test(written), 'existing values must survive');
  assert.strictEqual(new Configuration(memoryFile('x.cfg', written)).load()
    .getBoolean('client', 'newFlag', true), false);
});

check('setValue tracks a change and reverting to default still counts as changed once set', () => {
  const cfg = new Configuration(memoryFile('demo.cfg', SAMPLE)).load();
  const prop = cfg.getCategory('client').get('tooltips');
  assert.ok(!cfg.hasChanged());
  prop.setValue('false');
  assert.ok(cfg.hasChanged());
  assert.strictEqual(prop.getBoolean(true), false);
});

check('a file that does not exist loads empty rather than throwing', () => {
  const cfg = new Configuration(memoryFile('missing.cfg', '')).load();
  assert.deepStrictEqual(cfg.getCategories(), []);
  const cfg2 = new Configuration(null).load();
  assert.deepStrictEqual(cfg2.getCategories(), []);
});

check('unknown lines are recorded, not fatal', () => {
  const cfg = new Configuration(memoryFile('odd.cfg', 'general {\n  this is not valid\n  B:ok=true\n}\n')).load();
  assert.deepStrictEqual(cfg.parseErrors, ['this is not valid']);
  assert.strictEqual(cfg.getCategory('general').get('ok').getBoolean(), true);
});

check('property normalisation: types from default values', () => {
  assert.strictEqual(new Property('a', true).getType(), 'S');
  const cfg = new Configuration(memoryFile('t.cfg', '')).load();
  assert.strictEqual(cfg.get('c', 'b', true).getType(), 'B');
  assert.strictEqual(cfg.get('c', 'i', 3).getType(), 'I');
  assert.strictEqual(cfg.get('c', 'd', 3.5).getType(), 'D');
  assert.strictEqual(cfg.get('c', 's', 'v').getType(), 'S');
});

check('storeFile forwards writes to the persistence adapter', () => {
  const flushed = [];
  const file = storeFile('idb/appleskin.cfg', '', text => flushed.push(text));
  const cfg = new Configuration(file).load();
  cfg.getBoolean('general', 'on', true);
  cfg.save();
  assert.strictEqual(flushed.length, 1);
  assert.ok(/B:on=true/.test(flushed[0]));
});

check('version markers round trip and deleted properties mark the file dirty', () => {
  const file = memoryFile('versioned.cfg', '~CONFIG_VERSION: old\nsettings {\n    S:mode=a\n}\n');
  const config = new Configuration(file, { version: 'new' }).load();
  assert.equal(config.getLoadedConfigVersion(), 'old');
  assert.equal(config.getDefinedConfigVersion(), 'new');
  assert.equal(config.hasChanged(), false);
  assert.equal(config.getCategory('settings').remove('mode').getString(), 'a');
  assert.equal(config.hasChanged(), true);
  config.save();
  assert.equal(config.hasChanged(), false);
  assert.equal(new Configuration(file).load().getLoadedConfigVersion(), 'new');
  assert.equal(new Configuration(file).load().getCategory('settings').get('mode'), null);
});

console.log('\nconfig: ' + pass + ' passed, ' + fail + ' failed');
if (fail) process.exit(1);
