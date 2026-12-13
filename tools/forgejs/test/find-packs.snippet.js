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
  const out = [];
  const keysOf = o => { try { return (o && (typeof o === 'object' || typeof o === 'function')) ? Object.keys(o) : []; } catch (e) { return []; } };
  const get = (o, n) => {
    if (!o || (typeof o !== 'object' && typeof o !== 'function')) return undefined;
    for (const k of ['$' + n, n, '_' + n]) { try { if (o[k] !== undefined) return o[k]; } catch (e) {} }
    return undefined;
  };
  const asText = v => {
    if (v === null || v === undefined) return null;
    if (typeof v === 'string') return v;
    const s = get(v, 'nativeString');
    if (typeof s === 'string') return s;
    try { const t = String(v); return t === '[object Object]' ? null : t; } catch (e) { return null; }
  };
  const textLike = (o, re) => {
    for (const k of keysOf(o)) {
      if (!re.test(k)) continue;
      let v; try { v = o[k]; } catch (e) { continue; }
      const t = asText(v); if (t) return t;
    }
    return null;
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
  /* a repository is "a field holding a list whose elements mention a resource pack" */
  const packEntriesOf = o => {
    for (const k of keysOf(o)) {
      if (/allentries|entriesall|all$/i.test(k)) continue;
      let v; try { v = o[k]; } catch (e) { continue; }
      const list = listOf(v);
      if (!list || !list.length) continue;
      const first = list[0];
      if (!first || typeof first !== 'object') continue;
      const packs = [first, get(first, 'reResourcePack'), get(first, 'resourcePack')];
      if (packs.some(p => p && typeof p === 'object' && keysOf(p).some(x => /resourcepack/i.test(x)))) {
        return { key: k, entries: list };
      }
    }
    return null;
  };
  const entriesUnder = root => {
    const direct = packEntriesOf(root);
    if (direct) return Object.assign({ at: '<root>' }, direct);
    for (const k of keysOf(root)) {
      let v; try { v = root[k]; } catch (e) { continue; }
      if (!v || typeof v !== 'object') continue;
      const hit = packEntriesOf(v);
      if (hit) return Object.assign({ at: k }, hit);
      for (const j of keysOf(v).slice(0, 24)) {
        let w; try { w = v[j]; } catch (e) { continue; }
        if (!w || typeof w !== 'object') continue;
        const deep = packEntriesOf(w);
        if (deep) return Object.assign({ at: k + '.' + j }, deep);
      }
    }
    return null;
  };

  /* the class table the page already built tells us what the build calls Minecraft */
  const pairs = [];
  const known = window.__forgejsRun && window.__forgejsRun.classTable;
  if (known) Object.keys(known).forEach(java => pairs.push([known[java], java]));
  else {
    const meta = window.ForgeJS.require('tools/forgejs/symbols/metadata.js');
    meta.classesFromDeobf(B.deobf()).classes.forEach((java, js) => pairs.push([js, java]));
  }
  const minecraftJs = (pairs.find(p => p[1] === 'net.minecraft.client.Minecraft') || [])[0] || 'nmc_Minecraft';
  out.push('class table: ' + pairs.length + ' classes; Minecraft is ' + minecraftJs);

  /* the game's own object, as a bare scope variable named after its class */
  const names = [];
  for (let i = 0; i < 4; i++) names.push(minecraftJs + '_theMinecraft' + (i ? i : ''));
  for (let i = 0; i < 4; i++) names.push(minecraftJs + '.$theMinecraft' + (i ? i : ''));
  names.push('Minecraft_theMinecraft');
  const roots = [];
  names.forEach(name => {
    let v; try { v = B.lookup(name); } catch (e) { return; }
    if (!v || typeof v !== 'object') return;
    out.push('  ' + name + '  -> object{' + keysOf(v).slice(0, 10).join(',') + '}');
    if (roots.indexOf(v) < 0) roots.push(v);
  });
  if (!roots.length) {
    out.push('  no static found. The class object itself has: '
      + keysOf(B.lookup(minecraftJs)).join(', '));
    out.push('  (this build keeps statics as scope variables; if none of the names above answered, '
      + 'paste this line and send the output: window.forgejsClient.lookup("' + minecraftJs + '_theMinecraft"))');
  }

  out.push('');
  out.push('packs found:');
  let printed = 0;
  roots.forEach(root => {
    const hit = entriesUnder(root);
    if (!hit) { out.push('  (root has fields ' + keysOf(root).slice(0, 12).join(', ') + ' — nothing holding a pack list)'); return; }
    out.push('  at ' + hit.at + ', field ' + hit.key + ', ' + hit.entries.length + ' entries');
    hit.entries.slice(0, 80).forEach((entry, i) => {
      const pack = get(entry, 'reResourcePack') || get(entry, 'resourcePack') || entry;
      out.push('    ' + (i + 1) + '. ' + (textLike(pack, /displayname|packname|^name$/i) || '?')
        + '  <-  ' + (textLike(pack, /resourcepack.*file|^file$/i) || '?'));
      printed += 1;
    });
  });
  if (!printed) out.push('  none');

  const report = out.join('\n');
  console.log(report);
  try { copy(report); console.log('(copied)'); } catch (e) {}
  return report;
})();

/* ---------- 2. MINECRAFT-CLASS ---------- */
(() => {
  const B = window.forgejsClient;
  if (!B || typeof B.lookup !== 'function') return 'NOT THE GAME FRAME';
  const pairs = [];
  const known = window.__forgejsRun && window.__forgejsRun.classTable;
  if (known && typeof known === 'object') Object.keys(known).forEach(name => pairs.push([known[name], name]));
  else {
    const meta = window.ForgeJS.require('tools/forgejs/symbols/metadata.js');
    meta.classesFromDeobf(B.deobf()).classes.forEach((name, obf) => pairs.push([obf, name]));
  }
  let js = null;
  let java = null;
  for (const [obf, real] of pairs) {
    if (real === 'net.minecraft.client.Minecraft' || /(^|\.)Minecraft$/.test(real)) { js = obf; java = real; break; }
  }
  if (!js) return 'no Minecraft in the class table';
  const rows = ['class ' + java + ' -> ' + js + ' (' + typeof B.lookup(js) + ')'];
  const klass = B.lookup(js);
  if (klass) {
    Object.keys(klass).forEach(p => {
      let v;
      try { v = klass[p]; } catch (e) { rows.push('  ' + p + ' : throws'); return; }
      rows.push('  ' + p + ' : ' + (v === null ? 'null' : Array.isArray(v) ? 'array[' + v.length + ']'
        : typeof v === 'object' ? 'object{' + Object.keys(v).slice(0, 8).join(',') + '}' : typeof v));
    });
  }
  /* A build whose class object carries no statics keeps them as scope variables —
   * which is what this build does — so the names are tried as expressions. */
  rows.push('  --- the game instance ---');
  const names = [];
  for (let i = 0; i < 4; i++) names.push(js + '_theMinecraft' + (i ? i : ''));
  for (let i = 0; i < 4; i++) names.push(js + '.$theMinecraft' + (i ? i : ''));
  names.push('Minecraft_theMinecraft');
  names.forEach(name => {
    let v;
    try { v = B.lookup(name); } catch (e) { v = null; }
    if (!v || typeof v !== 'object') { rows.push('  ' + name + ' : absent'); return; }
    rows.push('  ' + name + ' : object{' + Object.keys(v).slice(0, 12).join(',') + '}');
  });
  const report = rows.join('\n');
  console.log(report);
  try { copy(report); console.log('(copied)'); } catch (e) {}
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
