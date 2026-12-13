#!/usr/bin/env node
/**
 * The game's own pack list.
 *
 * The page spent two releases deciding which packs to read from storage and from
 * settings files, and named a pack the player had not installed on that build. The
 * client can be asked directly — it holds its selected packs in objects the sky hook
 * already has its hands on — and this is the shape reading, without a client.
 *
 * The shapes are the ones the shipping client uses, taken from its own compiled
 * code: `Entry.getResourcePackName` is `$this.$reResourcePack.$resourcePackFile`,
 * lists are `$array1.data` with `$size0`, and RenderGlobal's Minecraft field is
 * renamed (`$mc6` here) so it is found by what it carries, never by its name.
 */
'use strict';

const cp = require('../tools/forgejs/forge/clientpacks.js');

let pass = 0;
const failures = [];
const check = (label, cond, extra) => {
  if (cond) { pass += 1; console.log('  ok   ' + label); }
  else { failures.push(label + (extra !== undefined ? ' — ' + extra : '')); console.log('  FAIL ' + label + (extra !== undefined ? ' — ' + extra : '')); }
};

/* ---------- the client, as its objects really look ---------- */

function teaList(items) {
  return { $array1: { data: items }, $size0: items.length };
}

function entry(file, name) {
  return { $reResourcePack: { $resourcePackFile: file, $displayName: name } };
}

function renderer(entries, opts) {
  const repository = {};
  if (entries !== undefined) repository.$repositoryEntries = entries === null ? null : teaList(entries);
  if (opts && opts.allOnly) {
    repository.$repositoryEntriesAll = teaList(opts.allOnly);
  }
  /* the field name the shipping client actually uses: renamed, not `$mc` */
  return { $chunksToUpdate: {}, $mc6: { $mcResourcePackRepository: repository } };
}

/* ---------- what it reads ---------- */

const two = cp.readMounts(renderer([entry('resourcepacks/RemSky.zip', 'Rem Sky'),
  entry('resourcepacks/Better PVP.zip', 'Better PVP')]));
check('the selected packs are read from the client, in its order',
  !!two && two.length === 2 && two[0].file === 'resourcepacks/RemSky.zip',
  JSON.stringify(two));
check('and their display names with them',
  two[1].name === 'Better PVP', two[1].name);

/* the Minecraft field is renamed per build: it is found by what it carries */
const odd = { $someOtherField: { $mcResourcePackRepository: { $repositoryEntries: teaList([entry('x.zip', 'X')]) } } };
check('a renamed Minecraft field is still found', (cp.readMounts(odd) || []).length === 1);

/* nothing to ask */
check('no repository is null, not a crash', cp.readMounts({}) === null);
check('an empty selection is null, not an empty list of packs',
  cp.readMounts(renderer([])) === null);
check('a null entry list is null', cp.readMounts(renderer(null)) === null);
check('a renderer that is not an object is null', cp.readMounts(null) === null);

/* a build that only has the "all entries" list must not be read as "all switched on" */
const allOnly = renderer(undefined, { allOnly: [entry('a.zip', 'A')] });
check('entries the player has *not* selected are never used as the selection',
  cp.readMounts(allOnly) === null);

/* ---------- the client's own static, without a frame ---------- */

const mc = { $mcResourcePackRepository: { $repositoryEntries: teaList([entry('resourcepacks/RemSky.zip', 'Rem Sky')]) } };
const bridge = { lookup: name => (name === 'nmc_Minecraft_theMinecraft' ? mc : null) };
check('the client is found before any frame, through its own static',
  (cp.readMounts(null, bridge) || []).length === 1, JSON.stringify(cp.readMounts(null, bridge)));
check('and the same answer arrives with no bridge, from the renderer',
  (cp.readMounts(renderer([entry('resourcepacks/RemSky.zip', 'Rem Sky')]), null) || []).length === 1);
check('a bridge with no Minecraft in it yet is null, not a crash',
  cp.readMounts(null, { lookup: () => null }) === null);
check('a bridge whose lookup throws is null too',
  cp.readMounts(null, { lookup: () => { throw new Error('too early'); } }) === null);
check('the static wins when both routes answer', (() => {
  const both = cp.readMounts(renderer([entry('resourcepacks/Other.zip', 'Other')]), bridge);
  return both.length === 1 && both[0].file === 'resourcepacks/RemSky.zip';
})(), JSON.stringify(cp.readMounts(renderer([entry('resourcepacks/Other.zip', 'Other')]), bridge)));

/* ---------- strings ---------- */

check('a native string is a string', cp.asText('RemSky') === 'RemSky');
check('a java.lang.String is read through its own field',
  cp.asText({ $nativeString: 'RemSky' }) === 'RemSky');
check('an object with no text is null, not "[object Object]"', cp.asText({}) === null);
check('null stays null', cp.asText(null) === null);
check('a getter that throws is null', cp.asText({ toString() { throw new Error('no'); } }) === null);

/* ---------- lists ---------- */

check('a short list is cut to its size',
  cp.elements({ $array1: { data: [1, 2, 3, 4] }, $size0: 2 }).length === 2);
check('a plain array is a list', cp.elements([1, 2]).length === 2);
check('a full list keeps every element',
  cp.elements({ $array1: { data: [1, 2] }, $size0: 2 }).length === 2);
check('something that is not a list is null', cp.elements({ $array1: null }) === null);

/* ---------- names to folders ---------- */

check('a zip becomes the folder the storage rows use',
  cp.folderNames([{ file: 'resourcepacks/RemSky.zip' }]).join(',') === 'RemSky');
check('a folder stays a folder',
  cp.folderNames([{ file: 'RemSky' }]).join(',') === 'RemSky');
check('a trailing slash is not part of a name',
  cp.folderNames([{ file: 'resourcepacks/RemSky/' }]).join(',') === 'RemSky');
check('two spellings of one pack are one folder',
  cp.folderNames([{ file: 'resourcepacks/RemSky.zip' }, { file: 'RemSky' }]).length === 1);
check('a mount with only a display name contributes no folder',
  cp.folderNames([{ name: 'Rem Sky' }]).length === 0);
check('no mounts is an empty list, not a throw', cp.folderNames(null).length === 0);

/* ---------- a pack the build cannot describe ---------- */

check('an entry with no pack is skipped, not fatal',
  (cp.readMounts(renderer([{ $reResourcePack: null }, entry('b.zip', 'B')])) || []).length === 1,
  JSON.stringify(cp.readMounts(renderer([{ $reResourcePack: null }, entry('b.zip', 'B')]))));

console.log('');
if (failures.length) {
  failures.forEach(f => console.log('  FAIL ' + f));
  console.log('\nclient packs: ' + pass + ' passed, ' + failures.length + ' failed');
  process.exit(1);
}
console.log('client packs: ' + pass + ' passed, 0 failed');
console.log('CLIENT PACKS OK');
