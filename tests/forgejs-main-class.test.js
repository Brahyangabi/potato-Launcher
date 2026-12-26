/* Which class is a jar's mod. FML pairs `@Mod` classes with mods by modid, so a jar
 * with several `@Mod`-annotated classes is not "no @Mod class" — the class whose
 * modid is the mod's is the mod's class. A class that only names the annotation
 * (a reference) is not a mod at all.
 *
 * The jars here are built from real class-file bytes (constant pool, the
 * RuntimeVisibleAnnotations attribute with a modid), so the reader parses what a
 * compiler would write. The repo's own jars are checked too, so the common cases
 * keep resolving exactly as before.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const zlib = require('zlib');

const ROOT = path.join(__dirname, '..');
const MOD = 'Lnet/minecraftforge/fml/common/Mod;';

let pass = 0;
const failures = [];
const check = (label, cond, extra) => {
  if (cond) pass++;
  else failures.push(label + (extra !== undefined ? ' — ' + extra : ''));
};

/* ---- class file bytes ---- */
const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16BE(n); return b; };
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };

/* A class with `name`. `modid` set: it carries @Mod(modid). `refersOnly`: it names
 * the @Mod descriptor in its constant pool but carries no annotation. */
function classFile({ name, modid = null, refersOnly = false }) {
  const pool = [];
  const index = new Map();
  const add = (key, bytes) => { pool.push(bytes); index.set(key, pool.length); return pool.length; };
  const utf = (s) => {
    if (index.has('u:' + s)) return index.get('u:' + s);
    const b = Buffer.from(s, 'utf8');
    return add('u:' + s, Buffer.concat([Buffer.from([1]), u16(b.length), b]));
  };
  const cls = (s) => {
    const key = 'c:' + s;
    if (index.has(key)) return index.get(key);
    return add(key, Buffer.concat([Buffer.from([7]), u16(utf(s))]));
  };
  const thisIdx = cls(name.replace(/\./g, '/'));
  const superIdx = cls('java/lang/Object');
  const annAttr = utf('RuntimeVisibleAnnotations');
  const modDesc = utf(MOD);
  if (refersOnly) utf('reference to ' + MOD + ' in a helper');
  let attrs = [];
  if (modid != null) {
    const modidName = utf('modid');
    const modidValue = utf(modid);
    const body = Buffer.concat([
      u16(1),                      /* one annotation */
      u16(modDesc), u16(1),        /* @Mod, one element */
      u16(modidName), Buffer.from('s'), u16(modidValue)
    ]);
    attrs = [Buffer.concat([u16(annAttr), u32(body.length), body])];
  }
  const header = Buffer.concat([
    Buffer.from([0xca, 0xfe, 0xba, 0xbe]), u16(0), u16(52),
    u16(pool.length + 1), ...pool
  ]);
  return Buffer.concat([
    header,
    u16(0x21), u16(thisIdx), u16(superIdx),
    u16(0), u16(0), u16(0),      /* interfaces, fields, methods */
    u16(attrs.length), ...attrs
  ]);
}

/* ---- zip (little-endian) ---- */
const l16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; };
const l32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };

function zip(entries) {
  const locals = [], centrals = [];
  let offset = 0;
  for (const { name, data } of entries) {
    const nameBuf = Buffer.from(name, 'utf8');
    const comp = zlib.deflateRawSync(data);
    const local = Buffer.concat([l32(0x04034b50), l16(20), l16(0), l16(8), l16(0), l16(0),
      l32(0), l32(comp.length), l32(data.length), l16(nameBuf.length), l16(0), nameBuf, comp]);
    centrals.push(Buffer.concat([l32(0x02014b50), l16(20), l16(20), l16(0), l16(8), l16(0), l16(0),
      l32(0), l32(comp.length), l32(data.length), l16(nameBuf.length), l16(0), l16(0), l16(0), l16(0),
      l32(0), l32(offset), nameBuf]));
    locals.push(local);
    offset += local.length;
  }
  const central = Buffer.concat(centrals);
  const eocd = Buffer.concat([l32(0x06054b50), l16(0), l16(0), l16(entries.length), l16(entries.length),
    l32(central.length), l32(offset), l16(0)]);
  return new Uint8Array(Buffer.concat([...locals, central, eocd]));
}

function mcmod(ids) {
  return Buffer.from(JSON.stringify(ids.map(id => ({ modid: id, name: id, version: '1.0' }))));
}

/* ---- the reader, as the page runs it ---- */
const sandbox = {
  TextDecoder, DataView, Uint8Array, Blob, Response, DecompressionStream, Map, Set, Array, String, JSON, Math, Promise,
  btoa: s => Buffer.from(s, 'binary').toString('base64'), console
};
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'tools/forgejs/jar-meta.js'), 'utf8'), sandbox);
const meta = sandbox.ForgeJarMeta;

const read = (bytes, name) => meta.readBytes(bytes, name);
const classesOf = (read) => read.mods.map(m => ({ id: m.id, mainClass: m.mainClass || null, note: m.modClassNote || null }));

(async () => {
  /* the class file builder is itself checked: the reader must see its annotation */
  const single = await read(zip([
    { name: 'mcmod.info', data: mcmod(['bigmod']) },
    { name: 'com/example/Big.class', data: classFile({ name: 'com.example.Big', modid: 'bigmod' }) }
  ]), 'single.jar');
  check('one @Mod class is the mod', single.mods[0].mainClass === 'com.example.Big', JSON.stringify(classesOf(single)));

  /* the failing shape: the @Mod class among several classes that name the descriptor */
  const crowded = await read(zip([
    { name: 'mcmod.info', data: mcmod(['bigmod']) },
    { name: 'com/example/Big.class', data: classFile({ name: 'com.example.Big', modid: 'bigmod' }) },
    { name: 'com/example/A.class', data: classFile({ name: 'com.example.A', refersOnly: true }) },
    { name: 'com/example/B.class', data: classFile({ name: 'com.example.B', refersOnly: true }) },
    { name: 'com/example/C.class', data: classFile({ name: 'com.example.C', refersOnly: true }) },
    { name: 'com/example/D.class', data: classFile({ name: 'com.example.D', refersOnly: true }) }
  ]), 'crowded.jar');
  check('a class that only names the annotation is not a mod', crowded.mods[0].mainClass === 'com.example.Big',
    JSON.stringify(classesOf(crowded)));
  check('and the crowded jar says nothing', !crowded.note, crowded.note);

  /* two @Mod classes: each mod gets the class that carries its modid */
  const pair = await read(zip([
    { name: 'mcmod.info', data: mcmod(['alpha', 'beta']) },
    { name: 'com/x/Alpha.class', data: classFile({ name: 'com.x.Alpha', modid: 'alpha' }) },
    { name: 'com/x/Beta.class', data: classFile({ name: 'com.x.Beta', modid: 'beta' }) }
  ]), 'pair.jar');
  const pairClasses = classesOf(pair);
  check('two mods, each with its own class',
    pairClasses.length === 2 && pairClasses[0].mainClass === 'com.x.Alpha' && pairClasses[1].mainClass === 'com.x.Beta',
    JSON.stringify(pairClasses));

  /* two @Mod classes, the modid matches neither: nothing is guessed, and the reason is said */
  const unmatched = await read(zip([
    { name: 'mcmod.info', data: mcmod(['gamma']) },
    { name: 'com/x/Alpha.class', data: classFile({ name: 'com.x.Alpha', modid: 'alpha' }) },
    { name: 'com/x/Beta.class', data: classFile({ name: 'com.x.Beta', modid: 'beta' }) }
  ]), 'unmatched.jar');
  check('an unmatched mod is not given a guessed class', unmatched.mods[0].mainClass == null, JSON.stringify(classesOf(unmatched)));
  check('its reason names the classes and the modid',
    /2 @Mod classes \(com\.x\.Alpha, com\.x\.Beta\), none with modid "gamma"/.test(unmatched.mods[0].modClassNote || ''),
    unmatched.mods[0].modClassNote);
  check('the jar note carries the reason once', /none with modid "gamma"/.test(unmatched.note || ''), unmatched.note);

  /* one @Mod class whose modid differs from mcmod.info: it is still the mod, as before */
  const mismatch = await read(zip([
    { name: 'mcmod.info', data: mcmod(['bigmod']) },
    { name: 'com/example/Big.class', data: classFile({ name: 'com.example.Big', modid: 'bigmod-renamed' }) }
  ]), 'mismatch.jar');
  check('a lone @Mod class is the mod even when the modid differs', mismatch.mods[0].mainClass === 'com.example.Big');

  /* the annotation cache names the classes and their modids too */
  const cacheJson = JSON.stringify({
    'com/x/Alpha': { name: 'com/x/Alpha', annotations: [{ type: 'CLASS', name: MOD, values: { modid: { value: 'alpha' } } }] },
    'com/x/Beta': { name: 'com/x/Beta', annotations: [{ type: 'CLASS', name: MOD, values: { modid: { value: 'beta' } } }] },
    'com/x/Util': { name: 'com/x/Util', annotations: [] }
  });
  const cached = await read(zip([
    { name: 'mcmod.info', data: mcmod(['beta']) },
    { name: 'META-INF/fml_cache_annotation.json', data: Buffer.from(cacheJson) },
    { name: 'com/x/Alpha.class', data: classFile({ name: 'com.x.Alpha', modid: 'alpha' }) },
    { name: 'com/x/Beta.class', data: classFile({ name: 'com.x.Beta', modid: 'beta' }) }
  ]), 'cached.jar');
  check('the annotation cache picks the mod by modid', cached.mods[0].mainClass === 'com.x.Beta', JSON.stringify(classesOf(cached)));

  /* the real jars in the repo keep the classes they resolved to before */
  const expected = {
    '3dSkinLayers-forge-mc1.12.2-1.2.0.jar': 'dev.tr7zw.skinlayers.SkinLayersMod',
    'AppleSkin-mc1.12-1.0.14.jar': 'squeek.appleskin.AppleSkin',
    'foamfix-0.10.15-1.12.2.jar': 'pl.asie.foamfix.FoamFix',
    'jei_1.12.2-4.24.0.1043.jar': 'mezz.jei.JustEnoughItems',
    'worldedit-forge-mc1.12.2-6.1.10-dist.jar': 'com.sk89q.worldedit.forge.ForgeWorldEdit',
    'zume-1.2.2.jar': 'zume.b'
  };
  for (const [file, main] of Object.entries(expected)) {
    const r = await read(new Uint8Array(fs.readFileSync(path.join(ROOT, file))), file);
    check('repo jar ' + file + ' keeps its main class', r.mods.length && r.mods[0].mainClass === main,
      JSON.stringify(classesOf(r)));
  }

  /* the @Mod annotation's modid is read from real, compiled class files: each repo jar
   * that carries no annotation cache must report the modid its mcmod.info names */
  const scanned = {
    '3dSkinLayers-forge-mc1.12.2-1.2.0.jar': 'skinlayers3d',
    'foamfix-0.10.15-1.12.2.jar': 'foamfix',
    'jei_1.12.2-4.24.0.1043.jar': 'jei',
    'zume-1.2.2.jar': 'zume'
  };
  for (const [file, modid] of Object.entries(scanned)) {
    const bytes = new Uint8Array(fs.readFileSync(path.join(ROOT, file)));
    const records = meta.directory(bytes);
    const files = await meta.unzip(bytes);
    const entries = await meta.modClassEntries(bytes, records, (b, rs, r) => files.get(r.name));
    check('repo jar ' + file + ' reports its @Mod modid from the class file',
      entries.classes.some(c => c.modid === modid), JSON.stringify(entries.classes));
  }

  console.log('main class: ' + pass + ' passed, ' + failures.length + ' failed');
  failures.forEach(f => console.log('  FAIL: ' + f));
  process.exit(failures.length ? 1 : 0);
})().catch(e => { console.log('crashed: ' + (e && e.stack || e)); process.exit(2); });
