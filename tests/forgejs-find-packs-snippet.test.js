#!/usr/bin/env node
/**
 * The console snippets, run against a client shaped like the real one.
 *
 * A snippet the user pastes into a browser console is code nobody can test after the
 * fact — it either finds the game or it does not, and the answer comes back as a
 * screenshot. So the snippets are run here instead, against the same shapes the
 * client uses: a class table keyed by js name, `$`-prefixed fields, a TeaVM list, and
 * a `java.lang.String` display name. If the snippet can find the packs in this fake,
 * it can find them in a build that spells things the same way.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

let pass = 0;
const failures = [];
const check = (label, cond, extra) => {
  if (cond) { pass += 1; console.log('  ok   ' + label); }
  else { failures.push(label + (extra !== undefined ? ' — ' + extra : '')); console.log('  FAIL ' + label + (extra !== undefined ? ' — ' + extra : '')); }
};

const SOURCE = fs.readFileSync(path.join(__dirname, '..', 'tools', 'forgejs', 'test', 'find-packs.snippet.js'), 'utf8');

/* ---------- a client, as the shapes go ---------- */

function teaList(items) {
  return { $array1: { data: items }, $size0: items.length };
}

function entry(file, name) {
  return { $reResourcePack: { $resourcePackFile: file, $displayName: name } };
}

function makeClient(opts) {
  const options = opts || {};
  const repository = {
    $repositoryEntries: teaList(options.selected || [
      entry('resourcepacks/Rem Anime Sky Overlay.zip', 'Rem Anime Sky Overlay')
    ]),
    $repositoryEntriesAll: teaList(options.all || [])
  };
  if (options.plain) {
    /* the other spelling: no `$` prefixes anywhere, and a plain array for the list */
    return {
      chunksToUpdate: {},
      mcResourcePackRepository: {
        repositoryEntries: (options.selected || []).map(e => ({ resourcePack: e.$reResourcePack }))
      }
    };
  }
  return { $mcResourcePackRepository: repository };
}

function gameWith(options) {
  /* the real shape: the repository holds both lists, the settings hold the ids the
   * entries were built from */
  const opts = options || {};
  return {
    $mcResourcePackRepository: {
      $repositoryEntries: teaList(opts.selected || []),
      $repositoryEntriesAll: teaList(opts.all || [])
    },
    $gameSettings: { $resourcePacks: teaList(opts.ids || []), $incompatibleResourcePacks: teaList([]) }
  };
}

function sandbox(client, table) {
  const Klass = function nmo_Minecraft() {};
  Klass.$meta = { name: 'nmc_Minecraft' };
  const classes = new Map(Object.entries(table || {
    'nmo_Minecraft': 'net.minecraft.client.Minecraft',
    'nmo_Other': 'net.minecraft.client.Other'
  }));
  const looked = [];
  const sb = {
    console: { log() {} },
    location: { href: 'http://localhost/game.html' },
    copy: () => { throw new Error('no clipboard in node'); },
    window: null
  };
  /* the game's own object is a bare scope variable named after its class — the same
   * shape this build has, where the class object carries no statics at all */
  sb.forgejsClient = {
    lookup: name => {
      looked.push(name);
      if (name === 'nmo_Minecraft_theMinecraft' || name === 'nmo_Minecraft.$theMinecraft') return client;
      return name === 'nmo_Minecraft' ? Klass : (name === 'nmo_Other' ? function () {} : null);
    },
    deobf: () => ([])
  };
  sb.ForgeJS = {
    require: name => (name === 'tools/forgejs/symbols/metadata.js'
      ? { classesFromDeobf: () => ({ classes, functions: new Map() }) }
      : null)
  };
  sb.window = sb;
  sb.self = sb;
  sb.globalThis = sb;
  return { sb, looked };
}

/** Run one snippet from the file: they are separated by their `/* ---------- n.` banners. */
function snippet(which) {
  const parts = SOURCE.split(/\/\* -{6,} \d\. [A-Z-]+ -{6,} \*\//);
  return parts[which];
}

function run(sb, index) {
  vm.createContext(sb);
  return vm.runInContext(snippet(index), sb, { timeout: 5000 });
}

/* ---------- 1. find the packs ---------- */

{
  const { sb } = sandbox(makeClient({}));
  const report = run(sb, 1);
  check('snippet 1 reports the class table, the class name and that it found the game',
    /class table: 2 classes; Minecraft is nmo_Minecraft \(instance found\)/.test(report), report);
  check('it lists the selected entries with their own file names',
    /repository selected entries: 1/.test(report) && /resourcepacks\/Rem Anime Sky Overlay\.zip/.test(report), report);
  check('and their display names, on the same line',
    /1\. Rem Anime Sky Overlay {2}<- {2}resourcepacks/.test(report), report);
  check('and says when a list was not found rather than leaving it out',
    /settings\.resourcePacks: not found/.test(report), report);
}

/* a client whose fields have no `$` prefix, and a Java string for the name */
{
  const plain = makeClient({ plain: true, selected: [{ $reResourcePack: {
    $resourcePackFile: 'resourcepacks/Loud Sky.zip', $displayName: { $nativeString: 'Loud Sky' } } }] });
  const { sb } = sandbox(plain);
  const report = run(sb, 1);
  check('the other field spelling is read too', /Loud Sky/.test(report), report);
  check('a java.lang.String display name is read through its own field',
    /Loud Sky/.test(report) && !/\[object Object\]/.test(report), report);
}

/* nothing there: the snippet must say which snippet to run next, not print a blank */
{
  const { sb } = sandbox({ $nothing: true });
  const report = run(sb, 1);
  check('an instance with no pack lists says so for each list',
    /repository selected entries: not found/.test(report)
    && /settings\.resourcePacks: not found/.test(report)
    && /everything installed: not found/.test(report), report);
}

/* the wrong frame is named as the wrong frame */
{
  const sb = { console: { log() {} }, location: { href: 'http://localhost/launcher' }, window: null };
  sb.window = sb; sb.self = sb; sb.globalThis = sb;
  const report = run(sb, 1);
  check('outside the game frame it says exactly that', /NOT THE GAME FRAME/.test(report), report);
}

/* the table the *page* already built is used when it is there, without touching
 * deobf() at all */
{
  const { sb } = sandbox(makeClient({}));
  sb.__forgejsRun = { classTable: { 'net.minecraft.client.Minecraft': 'nmo_Minecraft' } };
  sb.ForgeJS.require = () => ({ classesFromDeobf: () => { throw new Error('should not be needed'); } });
  const report = run(sb, 1);
  check('the page\'s own class table is used when it exists',
    /class table: 1 classes; Minecraft is nmo_Minecraft/.test(report), report);
  check('and the packs are still found', /Rem Anime Sky Overlay/.test(report), report);
}

/* the case the live report hit: the selected entries are empty, but the settings
 * list that built them is not — that is where "which packs are on" lives */
{
  const { sb } = sandbox(gameWith({ selected: [], all: [entry('resourcepacks/Rem.zip', 'Rem')],
    ids: ['file/Rem.zip', 'Vibrant Colormap'] }));
  const report = run(sb, 1);
  check('empty selected entries are reported as empty, not as "nothing installed"',
    /repository selected entries: not found|repository selected entries: 0/.test(report), report);
  check('the settings list is printed with the client\'s own ids',
    /settings\.resourcePacks: 2/.test(report) && /file\/Rem\.zip/.test(report)
    && /Vibrant Colormap/.test(report), report);
  check('and everything installed is printed separately',
    /everything installed: 1/.test(report), report);
}

/* ---------- 2. the Minecraft class ---------- */

{
  const { sb, looked } = sandbox(makeClient({}));
  const report = run(sb, 2);
  check('snippet 2 finds Minecraft through the class table',
    /net\.minecraft\.client\.Minecraft -> nmo_Minecraft/.test(report), report);
  check('and prints the class fields the build actually has',
    /\$meta : object\{name\}/.test(report), report);
  check('and the scope-variable candidates, saying which answered',
    /nmo_Minecraft_theMinecraft : object\{\$mcResourcePackRepository\}/.test(report)
    && /nmo_Minecraft\.\$theMinecraft : object/.test(report), report);
}

/* ---------- 3. what our reader saw ---------- */

{
  const sb = { console: { log() {} }, location: { href: 'x' }, window: null };
  sb.window = sb; sb.self = sb; sb.globalThis = sb;
  sb.__forgejsRun = {
    stage: 'hud',
    skyState: { hooked: 'nmcr_RenderGlobal_renderSky0', mounts: null, mountsWhy: 'no Minecraft instance' },
    packSource: { folders: ['Rem Anime Sky Overlay'], fromGame: false, databases: ['a', 'b'] }
  };
  const report = run(sb, 3);
  const parsed = JSON.parse(report);
  check('snippet 3 reports the hook, the reason and the packs', parsed.sky === 'hooked on nmcr_RenderGlobal_renderSky0'
    && parsed.mountsWhy === 'no Minecraft instance'
    && parsed.packsRead[0] === 'Rem Anime Sky Overlay', report);
}

console.log('');
if (failures.length) {
  failures.forEach(f => console.log('  FAIL ' + f));
  console.log('\nfind-packs snippet: ' + pass + ' passed, ' + failures.length + ' failed');
  process.exit(1);
}
console.log('find-packs snippet: ' + pass + ' passed, 0 failed');
console.log('FIND PACKS SNIPPET OK');

/* ---------- 4. why no sky ---------- */

{
  const sb = {};
  sb.window = sb; sb.self = sb; sb.globalThis = sb;
  sb.console = { log: () => {} };
  sb.__forgejsRun = {
    sky: { isEnabled: () => true },
    skyState: { hook: 'global.nmcr_RenderGlobal_renderSky', installed: ['global.nmcr_RenderGlobal_renderSky'],
      hits: { 'global.nmcr_RenderGlobal_renderSky': 120 }, framesDrawn: 60, layersDrawn: 0,
      mounts: null, mountsWhy: 'no static answered' },
    packSource: { fromGame: false, folders: ['Rem Anime Sky Overlay', 'Vibrant'] }
  };
  const report = run(sb, 4);
  check('snippet 4 says whether the sky is on and which binding was hit',
    /sky enabled: true/.test(report) && /hits: \{"global\.nmcr_RenderGlobal_renderSky":120\}/.test(report), report);
  check('and whether the packs came from the game or from storage',
    /packs from game: false \| folders: Rem Anime Sky Overlay, Vibrant/.test(report), report);
  check('and why the pack list was not read',
    /why: no static answered/.test(report), report);
}
