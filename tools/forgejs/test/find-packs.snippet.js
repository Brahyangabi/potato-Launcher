/* Browser-console snippets — NOT a Node test file.
 *
 * Paste these into the console of the frame that runs the game (the one where
 * `window.forgejsClient` exists; check with `!!window.forgejsClient`). If the console
 * says "NOT THE GAME FRAME", switch the frame in devtools' context menu.
 *
 * 1. FIND-PACKS  — the game's own resource-pack list, found by shape, not by name.
 * 2. MINECRAFT-CLASS — if (1) finds nothing: what this build's Minecraft class looks
 *    like, including the name of its instance field.
 * 3. WHY-NOT — what our own reader saw, so the two reports can be compared.
 *
 * Nothing here patches anything or calls a client method: class objects and fields
 * only, which cannot suspend or break a frame.
 */

/* ---------- 1. FIND-PACKS ---------- */
(() => {
  const B = window.forgejsClient;
  if (!B || typeof B.lookup !== 'function') {
    return 'NOT THE GAME FRAME — window.forgejsClient is missing here (' + location.href + ')';
  }
  const get = (o, n) => {
    if (!o || (typeof o !== 'object' && typeof o !== 'function')) return undefined;
    for (const k of ['$' + n, n, '_' + n]) {
      try { if (o[k] !== undefined) return o[k]; } catch (e) { /* a getter */ }
    }
    return undefined;
  };
  const has = (o, n) => get(o, n) !== undefined;
  const asText = v => {
    if (v === null || v === undefined) return null;
    if (typeof v === 'string') return v;
    const s = get(v, 'nativeString');
    if (typeof s === 'string') return s;
    try { const t = String(v); return t === '[object Object]' ? null : t; } catch (e) { return null; }
  };
  const listOf = l => {
    if (!l) return null;
    if (Array.isArray(l)) return l;
    const holder = get(l, 'array1') || get(l, 'array');
    const data = holder && holder.data;
    if (!Array.isArray(data)) return null;
    const size = get(l, 'size0');
    return (typeof size === 'number' && size < data.length) ? data.slice(0, size) : data;
  };

  const out = [];
  /* the page already built this table; only fall back to reading deobf() here */
  const pairs = [];
  let where = 'NOT AVAILABLE';
  const known = window.__forgejsRun && window.__forgejsRun.classTable;
  if (known && typeof known === 'object') {
    Object.keys(known).forEach(java => pairs.push([known[java], java]));
    where = 'window.__forgejsRun.classTable';
  } else {
    try {
      const meta = window.ForgeJS && window.ForgeJS.require('tools/forgejs/symbols/metadata.js');
      const table = meta && meta.classesFromDeobf ? meta.classesFromDeobf(B.deobf()) : null;
      if (table) table.classes.forEach((java, js) => pairs.push([js, java]));
      where = table ? 'deobf()' : where;
    } catch (e) { /* neither */ }
  }
  out.push('class table: ' + pairs.length + ' classes, from ' + where);

  /* a repository is the thing with `repositoryEntries`; Minecraft is the thing with
   * a repository. Both are looked for under every spelling this family uses. */
  const carriers = [];
  {
    for (const [js, java] of pairs) {
      let klass = null;
      try { klass = B.lookup(js); } catch (e) { continue; }
      if (!klass || (typeof klass !== 'function' && typeof klass !== 'object')) continue;
      if (has(klass, 'repositoryEntries')) { carriers.push({ java, js, at: '<class itself>', repo: klass }); continue; }
      if (has(klass, 'mcResourcePackRepository')) {
        carriers.push({ java, js, at: '<class itself>', repo: get(klass, 'mcResourcePackRepository') });
        continue;
      }
      let keys = [];
      try { keys = Object.keys(klass); } catch (e) { keys = []; }
      for (const p of keys) {
        let value; try { value = klass[p]; } catch (e) { continue; }
        if (!value || typeof value !== 'object') continue;
        if (has(value, 'mcResourcePackRepository')) {
          carriers.push({ java, js, at: p, repo: get(value, 'mcResourcePackRepository') });
          break;
        }
      }
    }
  }
  out.push('repositories found: ' + carriers.length);

  carriers.slice(0, 4).forEach((c, index) => {
    out.push('');
    out.push('[' + index + '] ' + c.java + '  (' + c.js + ')  at ' + c.at);
    const repo = c.repo;
    out.push('    repository fields: ' + (repo && typeof repo === 'object'
      ? Object.keys(repo).slice(0, 12).join(', ') : String(repo)));
    const entries = listOf(get(repo, 'repositoryEntries'));
    const all = listOf(get(repo, 'repositoryEntriesAll'));
    out.push('    selected entries: ' + (entries ? entries.length : 'not readable')
      + ' · all entries: ' + (all ? all.length : 'not readable'));
    (entries || []).slice(0, 80).forEach((entry, i) => {
      const pack = get(entry, 'reResourcePack') || get(entry, 'resourcePack') || entry;
      const file = asText(get(pack, 'resourcePackFile'));
      const name = asText(get(pack, 'displayName')) || asText(get(pack, 'resourcePackName'));
      out.push('      ' + (i + 1) + '. ' + (name || '(no name)') + '  <-  ' + (file || '(no file)'));
    });
  });

  if (!carriers.length) {
    out.push('');
    out.push('Nothing in the class table carries a repository — run snippet 2 next.');
  }
  const report = out.join('\n');
  console.log(report);
  try { copy(report); console.log('(copied)'); } catch (e) { /* no clipboard */ }
  return report;
})();

/* ---------- 2. MINECRAFT-CLASS ---------- */
(() => {
  const B = window.forgejsClient;
  if (!B || typeof B.lookup !== 'function') return 'NOT THE GAME FRAME';
  const pairs = [];
  const known = window.__forgejsRun && window.__forgejsRun.classTable;
  if (known && typeof known === 'object') {
    Object.keys(known).forEach(name => pairs.push([known[name], name]));
  } else {
    const meta = window.ForgeJS.require('tools/forgejs/symbols/metadata.js');
    meta.classesFromDeobf(B.deobf()).classes.forEach((name, obf) => pairs.push([obf, name]));
  }
  let js = null;
  let java = null;
  for (const [obf, real] of pairs) {
    if (real === 'net.minecraft.client.Minecraft' || /(^|\.)Minecraft$/.test(real)) { js = obf; java = real; break; }
  }
  if (!js) return 'no Minecraft in the class table';
  const klass = B.lookup(js);
  if (!klass) return 'the class table names ' + js + ' (' + java + ') but lookup() cannot reach it';
  const rows = ['class ' + java + ' -> ' + js + ' (' + typeof klass + ')'];
  Object.keys(klass).forEach(p => {
    let v;
    try { v = klass[p]; } catch (e) { rows.push('  ' + p + ' : throws'); return; }
    const shape = v === null ? 'null' : Array.isArray(v) ? 'array[' + v.length + ']'
      : typeof v === 'object' ? 'object{' + Object.keys(v).slice(0, 8).join(',') + '}' : typeof v;
    rows.push('  ' + p + ' : ' + shape);
  });
  const report = rows.join('\n');
  console.log(report);
  try { copy(report); console.log('(copied)'); } catch (e) { /* no clipboard */ }
  return report;
})();

/* ---------- 3. WHY-NOT ---------- */
(() => {
  const r = window.__forgejsRun || {};
  const s = r.skyState || {};
  const out = {
    stage: r.stage,
    mounts: s.mounts || null,
    mountsWhy: s.mountsWhy || null,
    packsRead: (r.packSource && r.packSource.folders) || null,
    fromGame: !!(r.packSource && r.packSource.fromGame),
    packDbs: (r.packSource && r.packSource.databases) || null,
    sky: s.hooked ? 'hooked on ' + s.hooked : 'not hooked'
  };
  const report = JSON.stringify(out, null, 2);
  console.log(report);
  try { copy(report); console.log('(copied)'); } catch (e) { /* no clipboard */ }
  return report;
})();
