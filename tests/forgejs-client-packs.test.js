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

/* a build that does not prefix its fields, and lists as plain arrays */
function plainRenderer(entries) {
  return { chunksToUpdate: {}, mc6: { mcResourcePackRepository: { repositoryEntries: entries } } };
}
function plainEntry(file, name) {
  return { resourcePack: { resourcePackFile: file, displayName: name } };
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
const allOnlyRead = cp.readMounts(allOnly);
check('a build that only offers "everything installed" is marked as such, not as the selection',
  !!allOnlyRead && allOnlyRead.source === 'installed', JSON.stringify(allOnlyRead && allOnlyRead.source));

/* ---------- the other spelling this family uses ---------- */

const plain = cp.readMounts(plainRenderer([plainEntry('resourcepacks/RemSky.zip', 'Rem Sky')]));
check('a build whose fields have no $ prefix is read the same way',
  !!plain && plain.length === 1 && plain[0].file === 'resourcepacks/RemSky.zip',
  JSON.stringify(plain));

/* a list kept as a plain array, with no size field */
check('a plain-array list is a list', (cp.readMounts({
  mc: { $mcResourcePackRepository: { $repositoryEntries: [entry('a.zip', 'A')] } }
}) || []).length === 1);

/* the repository must be reached through the RenderGlobal's fields: one is enough */
check('the Minecraft instance is found a field away, whatever it is called',
  (cp.readMounts({ $renderManager0: { $mc: { $mcResourcePackRepository: {
    $repositoryEntries: teaList([entry('b.zip', 'B')]) } } } }) || []).length === 1);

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

/* ---------- the class table, which does not care what the build calls things ---------- */

/* the game's own object, as a bare scope variable named after its class */
const game = { $mcResourcePackRepository: { $repositoryEntries: teaList([entry('resourcepacks/RemSky.zip', 'Rem')]) } };
const tableBridge = {
  lookup: name => (name === 'nmo_Minecraft_theMinecraft' ? game : null),
  deobf: () => null
};
check('the static is reached through the class table, not a hard-coded name',
  (cp.readMounts(null, tableBridge, { 'net.minecraft.client.Minecraft': 'nmo_Minecraft' }) || []).length === 1,
  JSON.stringify(cp.rootCandidates(tableBridge, { 'net.minecraft.client.Minecraft': 'nmo_Minecraft' }).names.slice(0, 3)));

/* ...including when the build renamed the repository field itself */
const renamed = {
  $mcResourcePackRepository7: { $repositoryEntries3: teaList([
    { $reResourcePack: { $resourcePackFile2: 'resourcepacks/Rem Anime Sky Overlay.zip', $displayName4: 'Rem Anime Sky Overlay' } }
  ]) }
};
check('a renamed repository field is found by shape',
  (cp.readMounts(renamed, { lookup: () => null }, {}) || []).length === 1,
  JSON.stringify(cp.readMounts(renamed, { lookup: () => null }, {})));
check('and a renamed pack file and display name are read by shape',
  (() => {
    const got = cp.readMounts(renamed, { lookup: () => null }, {}) || [];
    return got[0] && got[0].file === 'resourcepacks/Rem Anime Sky Overlay.zip' && got[0].name === 'Rem Anime Sky Overlay';
  })(), JSON.stringify(cp.readMounts(renamed, { lookup: () => null }, {})));

/* ---------- when it cannot be read, say why ---------- */

check('a readable client has no diagnosis', cp.diagnose(null, bridge, {}) === null);
const why = cp.diagnose({ $chunksToUpdate: {}, $mc6: {} }, { lookup: () => null },
  { 'net.minecraft.client.Minecraft': 'nmo_Minecraft' });
check('an unreadable client is explained: the statics tried, their fields, and the ones it saw',
  /statics tried: nmo_Minecraft_theMinecraft/.test(why)
  && /\(0 objects\)/.test(why)
  && /the sky call was handed \$chunksToUpdate, \$mc6/.test(why), why);
check('and a sky call with no arguments at all says exactly that',
  /no receiver and no object argument/.test(cp.diagnose(undefined, { lookup: () => null }, {})),
  cp.diagnose(undefined, { lookup: () => null }, {}));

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
/* the settings list is strings, and the client's own ids look like files */
check('a mount known only by its id still names a folder',
  cp.folderNames([{ name: 'file/RemSky.zip' }]).join(',') === 'RemSky',
  cp.folderNames([{ name: 'file/RemSky.zip' }]).join(','));
check('an id with no file part is a folder already',
  cp.folderNames([{ name: 'RemSky' }]).join(',') === 'RemSky');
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
