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
  if (!B || typeof B.lookup !== 'function') return 'NOT THE GAME FRAME';
  const keysOf = o => { try { return (o && (typeof o === 'object' || typeof o === 'function')) ? Object.keys(o) : []; } catch (e) { return []; } };
  const get = (o, n) => { if (!o || (typeof o !== 'object' && typeof o !== 'function')) return undefined;
    for (const k of ['$' + n, n, '_' + n]) { try { if (o[k] !== undefined) return o[k]; } catch (e) {} } return undefined; };
  const asText = v => { if (v == null) return null; if (typeof v === 'string') return v;
    const s = get(v, 'nativeString'); if (typeof s === 'string') return s;
    try { const t = String(v); return t === '[object Object]' ? null : t; } catch (e) { return null; } };
  const textLike = (o, re) => { for (const k of keysOf(o)) { if (!re.test(k)) continue;
    let v; try { v = o[k]; } catch (e) { continue; } const t = asText(v); if (t) return t; } return null; };
  const listOf = l => { if (!l) return null; if (Array.isArray(l)) return l;
    const h = get(l, 'array1') || get(l, 'array'); const d = h && h.data; if (!Array.isArray(d)) return null;
    const n = get(l, 'size0'); return (typeof n === 'number' && n < d.length) ? d.slice(0, n) : d; };

  const pairs = []; const known = window.__forgejsRun && window.__forgejsRun.classTable;
  if (known) Object.keys(known).forEach(java => pairs.push([known[java], java]));
  else { const meta = window.ForgeJS.require('tools/forgejs/symbols/metadata.js');
    meta.classesFromDeobf(B.deobf()).classes.forEach((java, js) => pairs.push([js, java])); }
  const mc = (pairs.find(p => p[1] === 'net.minecraft.client.Minecraft') || [])[0] || 'nmc_Minecraft';
  const game = B.lookup(mc + '_theMinecraft');
  const out = ['class table: ' + pairs.length + ' classes; Minecraft is ' + mc
    + (game ? ' (instance found)' : ' (NO INSTANCE)')];
  if (!game) return out.join('\n');

  /* every list in the game that looks like packs, whichever object holds it */
  const dump = (label, list) => {
    if (!list) { out.push(label + ': not found'); return 0; }
    out.push(label + ': ' + list.length);
    list.slice(0, 80).forEach((item, i) => {
      if (typeof item === 'string') { out.push('  ' + (i + 1) + '. ' + item); return; }
      const pack = get(item, 'reResourcePack') || get(item, 'resourcePack') || item;
      out.push('  ' + (i + 1) + '. ' + (textLike(pack, /displayname|packname|^name$/i) || '?')
        + '  <-  ' + (textLike(pack, /resourcepack.*file|^file$/i) || '?'));
    });
    return list.length;
  };

  let selected = null, installed = null, settings = null;
  for (const key of keysOf(game)) {
    let v; try { v = game[key]; } catch (e) { continue; }
    if (!v || typeof v !== 'object') continue;
    for (const k of keysOf(v)) {
      if (/allentries|entriesall|all$/i.test(k)) { if (!installed) installed = listOf((v[k] && v[k])) || listOf(v[k]); continue; }
      if (/repositoryentries/i.test(k)) { if (!selected) selected = listOf(v[k]); continue; }
      if (/resourcepacks?$/i.test(k) && !/incompatible/i.test(k)) { if (!settings) settings = listOf(v[k]); }
    }
  }
  out.push('');
  dump('repository selected entries', selected);
  dump('settings.resourcePacks', settings);
  dump('everything installed', installed);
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

/* ---------- 4. WHY-NO-SKY ---------- */
(() => {
  const run = window.__forgejsRun || {};
  const sky = run.skyState || null;
  const src = run.packSource || null;
  const lines = [];
  lines.push('sky enabled: ' + (run.sky ? (typeof run.sky.isEnabled === 'function' ? run.sky.isEnabled() : '?') : 'no reader'));
  lines.push('hook: ' + (sky ? (sky.hook || '?') + ' | installed: ' + (sky.installed || []).join(', ') : 'hook never installed'));
  lines.push('hits: ' + (sky ? JSON.stringify(sky.hits) + ' frames ' + sky.framesDrawn + ' layers ' + sky.layersDrawn : '-'));
  lines.push('mounts: ' + (sky && sky.mounts ? (sky.mounts.source + ' (' + sky.mounts.length + ')') : 'none'));
  lines.push('why: ' + ((sky && sky.mountsWhy) || '-'));
  lines.push('packs from game: ' + (src ? String(src.fromGame) : 'no read') + ' | folders: '
    + (src && src.folders ? src.folders.join(', ') : '-'));
  if (sky && sky.error) lines.push('error: ' + sky.error);
  if (sky && sky.waiting) lines.push('waiting: ' + sky.waiting);
  const report = lines.join('\n');
  console.log(report); try { copy(report); } catch (e) {}
  return report;
})();
