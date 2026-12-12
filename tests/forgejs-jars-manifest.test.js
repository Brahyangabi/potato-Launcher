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
check('every jar in the repository is in the manifest',
  fresh.jars.every(row => listed.has(row.name)),
  fresh.jars.filter(row => !listed.has(row.name)).map(r => r.name).join(', '));
check('and the manifest lists nothing that is gone',
  committed.jars.every(row => byName.has(row.name)),
  committed.jars.filter(row => !byName.has(row.name)).map(r => r.name).join(', '));

const forges = committed.jars.filter(row => row.forge === true);
check('the Forge 1.12.2 jars are the ones marked forge', forges.length >= 1
  && forges.some(row => row.name === 'AppleSkin-mc1.12-1.0.14.jar'),
  forges.map(row => row.name).join(', '));
check('a jar with no mcmod.info is listed and marked with its reason',
  committed.jars.filter(row => row.forge === false).every(row => /mcmod\.info/.test(String(row.note))),
  JSON.stringify(committed.jars.filter(row => row.forge === false)));
check('every row carries the path the launcher fetches',
  committed.jars.every(row => typeof row.path === 'string' && /\.jar$/.test(row.path)));
check('the world edit jar is recognised as a Forge mod, not skipped',
  committed.jars.some(row => /^worldedit-forge/i.test(row.name) && row.forge === true),
  JSON.stringify(committed.jars.filter(row => /worldedit/i.test(row.name))));

if (failures.length) {
  failures.forEach(f => console.log('  FAIL ' + f));
  console.log('\njar manifest: ' + pass + ' passed, ' + failures.length + ' failed');
  process.exit(1);
}
console.log('jar manifest: ' + pass + ' passed, 0 failed');
