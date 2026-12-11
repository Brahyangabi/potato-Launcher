#!/usr/bin/env node
/* Does the spliced game still parse? — the question the browser asked, answered in Node.
 *
 *   node tools/fabricjs/page/splice-check.js --client out/client --names out/names.json \
 *       --spans out/spans.tsv --jar appleskin-fabric-mc26.2-3.0.10.jar
 *
 * The first headless run of fabricjs-16 answered it the expensive way: the page spliced the 65.8 MB
 * game, appended it as a script element, and V8 said
 *
 *     Failed to execute 'appendChild' on 'Node': missing ) after argument list
 *
 * with `main is not defined` after it — the game never ran. The page said `spliced call sites: 0`
 * and its text was 655 characters shorter than the file on disk, so *something* rewrote the game
 * without calling any spliced site, and the result does not parse. That is a bug in the rewriter, and
 * it does not need a browser, a canvas or a GL driver to find: it needs the same `boot()` the page
 * calls, and `vm.Script()` on what comes out.
 *
 * So this runs the page's splice path headlessly and, when the result is not JavaScript, says where:
 * the parse error's line and column, every region where the text differs from the file, and the
 * markers around it. The point is that the next failure is named by a line of the game's own source
 * rather than by a browser's complaint about an element.
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const MARKER = /\/\*@s\d+\*\//g;

function firstDifferences(before, after, limit) {
  const regions = [];
  let at = 0;
  while (at < before.length && at < after.length && before[at] === after[at]) at++;
  if (at >= before.length && at >= after.length) return regions;

  /* walk forward from the first difference, collecting a window around each one and then
   * re-synchronising: the rewrite inserts calls, so the two texts drift and only a resync makes the
   * next difference meaningful */
  let a = at, b = at;
  const context = 160;
  while (regions.length < limit && a < before.length) {
    while (a < before.length && b < after.length && before[a] === after[b]) { a++; b++; }
    if (a >= before.length || b >= after.length) break;
    const from = Math.max(0, a - context);
    const toB = Math.min(before.length, a + context);
    const toA = Math.min(after.length, b + context);
    regions.push({
      at: a,
      before: before.slice(from, toB),
      after: after.slice(Math.max(0, b - context), toA)
    });
    /* resynchronise on a marker free anchor: the next 24 characters of the original text */
    const anchor = before.slice(a + 1, a + 25);
    let found = after.indexOf(anchor, b);
    if (found < 0) break;
    a = a + 1 + (anchor.length);
    b = found + anchor.length;
  }
  return regions;
}

async function main(argv) {
  const args = argv.slice(2);
  const value = (flag, fallback) => {
    const at = args.indexOf(flag);
    return at >= 0 && args[at + 1] ? args[at + 1] : fallback;
  };
  if (args.includes('--help') || args.includes('-h')) {
    console.log('usage: splice-check.js --client <dir> --names <file> [--spans <file>] [--jar <file>]... [--json]');
    return 0;
  }

  const dir = path.resolve(value('--client', 'out/client'));
  const namesPath = path.resolve(value('--names', 'out/names.json'));
  const spansPath = value('--spans', 'out/spans.tsv');
  const jars = args.reduce((all, arg, i) => (arg === '--jar' && args[i + 1] ? all.concat(args[i + 1]) : all), []);
  const json = args.includes('--json');

  const gamePath = path.join(dir, 'classes.js');
  if (!fs.existsSync(gamePath)) {
    console.error('splice-check.js: ' + gamePath + ' is not there — that file is the game');
    return 2;
  }

  const bundleMod = require('../runtime/bundle');
  const api = bundleMod.load(bundleMod.build().code);

  const asBuilt = fs.readFileSync(gamePath, 'utf8');
  /* markers the build wrote against a division: repaired here so a client that already shipped
     with them can still be run, and counted so the build bug stays visible */
  const repair = api.spans ? api.spans.repairGlued(asBuilt) : { text: asBuilt, count: 0 };
  const game = repair.text;
  const names = JSON.parse(fs.readFileSync(namesPath, 'utf8'));
  const sidecar = fs.existsSync(spansPath) ? api.sidecar(fs.readFileSync(spansPath, 'utf8')) : null;
  const jarBuffers = jars.map(j => new Uint8Array(fs.readFileSync(path.resolve(j))));

  const report = {
    game: { bytes: Buffer.byteLength(game), markers: (game.match(MARKER) || []).length },
    fileParses: false, fileError: null, fileLine: null, glued: 0, gluedAt: null, repaired: repair.count,
    spliced: 0, markersLeft: 0, length: 0, parses: false, error: null, regions: [], mixed: 0
  };

  /* The file, before anything is spliced into it. If this is not JavaScript then no amount of
   * splicing will be, and the marker that broke it is the thing to name. */
  try {
    new vm.Script(game, { filename: 'classes.js' });
    report.fileParses = true;
  } catch (e) {
    report.fileParses = false;
    report.fileError = e && e.message ? e.message : String(e);
    const where = /classes\.js:(\d+)/.exec((e && e.stack) || '');
    report.fileLine = where ? Number(where[1]) : null;
  }
  /* `//*@s123*` is a marker glued to a division: the `//` starts a line comment and swallows the
   * rest of the line. It is the signature of a marker written without a space in front of it. */
  const glued = asBuilt.match(/\/\/\*@s\d+\*\//g) || [];
  report.glued = glued.length;
  if (glued.length) report.gluedAt = asBuilt.indexOf(glued[0]);

  let booted;
  try {
    booted = await api.boot({
      html: game, names, spans: sidecar, jars: jarBuffers,
      global: {}, log: () => {}
    });
  } catch (e) {
    report.error = 'boot threw: ' + (e && e.message ? e.message : e);
    if (json) console.log(JSON.stringify(report, null, 2));
    else console.log(report.error);
    return 1;
  }

  const out = String(booted.html || '');
  report.spliced = (booted.spliced || []).length;
  report.markersLeft = (out.match(MARKER) || []).length;
  report.length = out.length;
  report.mixed = (booted.mixed || []).length;

  /* the same thing the browser did to it */
  try {
    new vm.Script(out, { filename: 'classes.spliced.js' });
    report.parses = true;
  } catch (e) {
    report.parses = false;
    report.error = (e && e.message ? e.message : String(e));
    const where = /classes\.spliced\.js:(\d+)/.exec((e && e.stack) || '');
    report.line = where ? Number(where[1]) : null;
    if (report.line) {
      const lines = out.split('\n');
      report.source = lines.slice(Math.max(0, report.line - 2), report.line + 1)
        .map((text, i) => (report.line - 1 + i) + ': ' + text.slice(0, 300));
    }
    report.regions = firstDifferences(game, out, 6);
  }

  if (json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log('game     ' + report.game.bytes + ' bytes, ' + report.game.markers + ' marked call sites');
    if (!report.fileParses) {
      console.log('file     FAILED to parse before any splicing — ' + report.fileError);
      if (report.fileLine) console.log('line     ' + report.fileLine + ' of the game as built');
    } else {
      console.log('file     parses');
    }
    if (report.glued) {
      console.log('glued    ' + report.glued + ' marker(s) written against a division: `//*@s…*` is a' +
        ' line comment, and the rest of that line is gone');
      console.log('repaired ' + report.repaired + ' of them with one space, so this client can run —' +
        ' the build has to stop writing markers against a division');
      const around = report.gluedAt === null ? '' : asBuilt.slice(Math.max(0, report.gluedAt - 80), report.gluedAt + 90);
      if (around) console.log('         …' + around.replace(/\n/g, '\\n') + '…');
    }
    console.log('spliced  ' + report.spliced + ' site(s), ' + report.markersLeft + ' markers left, ' +
      out.length + ' characters out (' + (out.length - report.game.bytes) + ' from the file)');
    if (report.mixed) console.log('mixed    ' + report.mixed + ' site(s) the mod changes the shape of');
    if (report.parses) {
      console.log('parse    OK — the spliced game is JavaScript');
    } else {
      console.log('parse    FAILED — ' + report.error);
      if (report.line) {
        console.log('line     ' + report.line + ' of the spliced game');
        (report.source || []).forEach(line => console.log('  ' + line));
      }
      (report.regions || []).forEach((region, i) => {
        console.log('');
        console.log('difference ' + (i + 1) + ' at character ' + region.at);
        console.log('  file     …' + region.before.replace(/\n/g, '\\n') + '…');
        console.log('  spliced  …' + region.after.replace(/\n/g, '\\n') + '…');
      });
    }
  }

  return report.parses ? 0 : 1;
}

module.exports = { firstDifferences };

if (require.main === module) {
  main(process.argv).then(code => process.exit(code)).catch(e => {
    console.error('splice-check.js: ' + (e && e.stack ? e.stack : e));
    process.exit(1);
  });
}
