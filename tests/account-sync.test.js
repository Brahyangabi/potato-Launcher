'use strict';
const assert = require('node:assert/strict');
const { safe, snapshot, changes, fromRows } = require('../account-sync.js');
const store = new Map(Object.entries({
    username: 'Potato', customSkin: 'data:image/png;base64,AAAA', customSlim: '1',
    launcherStyle: 'minecraft', '_eaglercraft_1.12.g': 'dGVzdA==',
    '_eaglercraft_Beta 1.2_02.g': 'dGVzdA==', '_eaglercraft_1.12.p': 'profile',
    wispUrl: 'wss://private', 'sb-project-auth-token': 'secret', 'world.dat': 'data'
}));
const storage = {
    get length() { return store.size; }, key: i => [...store.keys()][i], getItem: key => store.get(key) ?? null
};
const before = snapshot(storage);
assert.deepEqual([...before.keys()], [
    'username', 'customSkin', 'customSlim', 'launcherStyle', '_eaglercraft_1.12.g', '_eaglercraft_Beta 1.2_02.g'
]);
store.set('_eaglercraft_1.12.g', 'b3B0aW9ucw==');
store.delete('customSkin');
assert.deepEqual(changes(before, snapshot(storage), storage), [
    { setting: 'customSkin', value: null }, { setting: '_eaglercraft_1.12.g', value: 'b3B0aW9ucw==' }
]);
store.set('customSkin', 'data:image/png;base64,' + 'A'.repeat(140000));
assert.ok(!changes(before, snapshot(storage), storage).some(row => row.setting === 'customSkin'));
assert.equal(safe('customSkin', 'https://example.com/skin.png'), false);
assert.equal(safe('launchMethod', '<script>'.repeat(80)), false);
assert.deepEqual([...fromRows([
    { setting: 'username', value: 'Player' }, { setting: 'customSkin', value: null },
    { setting: '_eaglercraft_1.12.g', value: 'dGVzdA==' }, { setting: 'authToken', value: 'secret' }
])], [['username', 'Player'], ['_eaglercraft_1.12.g', 'dGVzdA==']]);
console.log('ACCOUNT SYNC OK');
