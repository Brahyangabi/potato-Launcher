'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { ModList, layout } = require('../tools/forgejs/forge/gui/mod-list');

test('native mod list preserves loader order and supports both alphabetical sorts', () => {
  const model = new ModList([{ id: 'z', name: 'Zebra' }, { id: 'a', name: '§aApple' }, { id: 'b', name: 'Berry' }]);
  const ids = () => model.rows.map(mod => mod.id);
  assert.deepEqual(ids(), ['z', 'a', 'b']);
  model.select(1);
  model.refresh('', 1);
  assert.deepEqual(ids(), ['a', 'b', 'z']);
  model.refresh('', 2);
  assert.deepEqual(ids(), ['z', 'b', 'a']);
  model.refresh('APP');
  assert.deepEqual(ids(), ['a']);
  assert.equal(model.selected, model.rows[0]);
  model.refresh('', 0);
  assert.deepEqual(ids(), ['z', 'a', 'b']);
});

test('child mods appear in parent metadata, not as standalone slots', () => {
  const model = new ModList([{ id: 'parent', authors: ['A', 'B'] }, { id: 'child', parent: 'parent' }, { id: 'orphan', parent: 'missing' }]);
  assert.deepEqual(model.rows.map(mod => mod.id), ['parent', 'orphan']);
  model.select(0);
  assert.ok(model.details().includes('Child mods: child'));
  assert.ok(model.details().includes('Authors: A, B'));
});

test('Forge geometry keeps search below the mod slots and Done in the right pane', () => {
  const b = layout(400, 254, 110);
  assert.deepEqual([b.left, b.right, b.top, b.bottom], [10, 120, 32, 170]);
  assert.deepEqual(b.search, [12, 187, 106, 14]);
  assert.deepEqual(b.buttons[0], [6, 160, 216, 200, 'Done']);
});
