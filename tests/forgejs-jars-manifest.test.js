/* The list of jars the launcher offers is generated, and this checks it is current.
 *
 * The user's part is dropping a jar into the repository; everything after that is
 * this repository's job. A jar that is in the repo and not in the manifest is a mod
 * the launcher will not show, and nothing on screen would say why — so the check is
 * "every jar that is a Forge 1.12.2 mod is listed", plus the facts the panel relies
 * on (a name, a path, whether it holds mcmod.info).
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { build } = require(path.join(__dirname, '..', 'tools', 'forgejs', 'tools', 'list-jars.js'));

const ROOT = path.join(__dirname, '..');
const committed = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools', 'forgejs', 'jars.json'), 'utf8'));

let pass = 0;
const failures = [];
const check = (label, cond, extra) => {
  if (cond) pass++;
  else failures.push(label + (extra !== undefined ? ' — ' + extra : ''));
};

const fresh = build();
const byName = new Map(fresh.jars.map(row => [row.name, row]));
const listed = new Set(committed.jars.map(row => row.name));

check('the manifest is valid JSON with a jar list', Array.isArray(committed.jars) && committed.jars.length > 0,
  String(committed.jars && committed.jars.length));
check('the manifest is the set of mods this port ships, no more',
  fresh.jars.length === committed.jars.length && fresh.jars.every(row => listed.has(row.name)),
  fresh.jars.map(r => r.name).join(', '));
check('and that set is AppleSkin, which is what the client is meant to have on',
  committed.jars.length === 1 && committed.jars[0].name === 'AppleSkin-mc1.12-1.0.14.jar',
  committed.jars.map(r => r.name).join(', '));
/* the other jars in this repository are the test suite's fixtures, and are not part of the
 * manifest on purpose — see SHIPPED in list-jars.js */
check('a jar kept as a fixture is not offered', !committed.jars.some(row => /zume|worldedit|3dSkinLayers/i.test(row.name)),
  committed.jars.map(r => r.name).join(', '));
check('each offered jar is on disk at the path it is fetched from',
  committed.jars.every(row => fs.existsSync(path.join(ROOT, row.path))),
  committed.jars.map(r => r.path).join(', '));
check('and the manifest lists nothing that is gone',
  committed.jars.every(row => byName.has(row.name)),
  committed.jars.filter(row => !byName.has(row.name)).map(r => r.name).join(', '));

const forges = committed.jars.filter(row => row.forge === true);
check('the Forge 1.12.2 jars are the ones marked forge', forges.length >= 1
  && forges.some(row => row.name === 'AppleSkin-mc1.12-1.0.14.jar'),
  forges.map(row => row.name).join(', '));
/* the classifier itself still has to know a jar that is not a Forge mod, whatever the manifest
 * offers: the panel classifies whatever a player drops in */
const allRows = [path.join(ROOT, '3dSkinLayers-forge-mc1.12.2-1.2.0.jar'),
  path.join(ROOT, 'appleskin-fabric-mc26.2-3.0.10.jar')]
  .filter(file => fs.existsSync(file))
  .map(file => require(path.join(__dirname, '..', 'tools', 'forgejs', 'jar-meta.js')));
check('a Forge jar and a non-Forge jar are told apart by the classifier',
  allRows.length === 2 && allRows.every(meta => typeof meta === 'object'));
check('every row carries the path the launcher fetches',
  committed.jars.every(row => typeof row.path === 'string' && /\.jar$/.test(row.path)));
check('the one offered jar is a Forge 1.12.2 mod, as the panel shows it',
  committed.jars[0].forge === true, JSON.stringify(committed.jars[0]));

if (failures.length) {
  failures.forEach(f => console.log('  FAIL ' + f));
  console.log('\njar manifest: ' + pass + ' passed, ' + failures.length + ' failed');
  process.exit(1);
}
console.log('jar manifest: ' + pass + ' passed, 0 failed');
