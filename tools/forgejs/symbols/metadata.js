/* The client's class table, read back out of the bundle.
 *
 * TeaVM does not emit readable class declarations. It emits data arrays:
 *
 *   $rt_metadata([ cls, nameOr0, [pkgIndex,] superclass, [interfaces], flags,
 *                  access, innerClassInfo, clinit, virtualMethods, ... ])
 *   $rt_packages([ parentIndex, "name", parentIndex, "name", ... ])
 *
 * so the only way to know that `nmcg_GuiIngameMenu` *is*
 * `net.minecraft.client.gui.GuiIngameMenu`, and that its superclass is
 * `nmcg_GuiScreen`, is to parse those arrays back. That single fact is what a
 * jar reference like `GuiScreen#drawScreen` needs in order to resolve — the
 * symbol lives on `nmcg_GuiScreen_drawScreen`, while the jar names the owner as
 * `GuiIngameMenu`.
 *
 * Pure JS over the bundle text: no DOM, no Buffer, no JVM. It runs in the page
 * as well as in node.
 */

/* ---------- bracket-aware scanning ---------- */

/* `open` is the index of the '(' of a call. Returns [start, end) of the array
 * literal that is its first argument, respecting string literals and nesting —
 * method arrays contain function bodies, which contain brackets. */
function arrayAt(src, open) {
  const start = src.indexOf('[', open);
  if (start < 0) return null;
  let depth = 0;
  let quote = null;
  for (let i = start; i < src.length; i++) {
    const c = src[i];
    if (quote) {
      if (c === '\\') { i++; continue; }
      if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'") { quote = c; continue; }
    if (c === '[') depth++;
    else if (c === ']') {
      depth--;
      if (depth === 0) return [start, i + 1];
    }
  }
  return null;
}

/* Top-level comma-separated tokens of an array literal, as raw text. */
function splitTop(text) {
  const out = [];
  let depth = 0;
  let quote = null;
  let from = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === '\\') { i++; continue; }
      if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'") { quote = c; continue; }
    if (c === '[' || c === '{' || c === '(') depth++;
    else if (c === ']' || c === '}' || c === ')') depth--;
    else if (c === ',' && depth === 0) {
      out.push(text.slice(from, i));
      from = i + 1;
    }
  }
  const tail = text.slice(from).trim();
  if (tail) out.push(tail);
  return out.map(t => t.trim()).filter(t => t.length);
}

function token(raw) {
  const t = { raw };
  if (raw[0] === '[') { t.kind = 'array'; return t; }
  if (raw[0] === '"' || raw[0] === "'") { t.kind = 'string'; t.value = raw.slice(1, -1); return t; }
  if (/^-?\d+$/.test(raw)) { t.kind = 'number'; t.value = parseInt(raw, 10); return t; }
  if (raw === 'null' || raw === 'undefined') { t.kind = 'null'; return t; }
  t.kind = 'ident';
  t.name = raw;
  return t;
}

/* Interior of an array literal, as tokens. */
function tokensOf(raw) {
  const inner = raw.slice(raw.indexOf('[') + 1, raw.lastIndexOf(']'));
  return splitTop(inner).map(token);
}

/* ---------- $rt_packages ---------- */

function packagesOf(src) {
  /* match the *call*, not `function $rt_packages(data)`: the bundle defines the
   * runtime first and only calls it at the end, so an indexOf would walk into
   * some unrelated array in between */
  const re = /\$rt_packages\(\s*\[/g;
  const hit = re.exec(src);
  if (!hit) return [];
  const span = arrayAt(src, hit.index + '$rt_packages'.length);
  if (!span) return [];
  const toks = tokensOf(src.slice(span[0], span[1]));
  const packages = [];
  for (let i = 0; i + 1 < toks.length; i += 2) {
    const parent = toks[i];
    const name = toks[i + 1];
    if (parent.kind !== 'number' || name.kind !== 'string') break;
    const prefix = parent.value >= 0 ? packages[parent.value] : '';
    packages.push(prefix + name.value + '.');
  }
  return packages;
}

/* ---------- the deobf name table ---------- */

/* Standard base64, with the URL-safe '-'/'_' accepted for 62/63 — the same
 * table `nle_Base64_DECODE_TABLE` holds in the bundle. */
const B64 = (() => {
  const table = new Int8Array(123).fill(-1);
  const enc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  for (let i = 0; i < 64; i++) table[enc.charCodeAt(i)] = i;
  table[45] = 62;   /* - */
  table[95] = 63;   /* _ */
  return table;
})();

/* Base64VarIntArray: five bits per character, continuation while the value is
 * above 31. Straight from nleit_Base64VarIntArray_decodeVarIntArray. */
function decodeVarInts(text) {
  const out = [];
  let value = 0;
  let shift = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i) & 0xFFFF;
    const j = code < 123 ? B64[code] : -1;
    if (j === -1) break;
    value |= (j & 31) << shift;
    if (j <= 31) {
      out.push(value >>> 0);
      value = 0;
      shift = 0;
    } else {
      shift += 5;
    }
  }
  return out;
}

function stringsOfArray(raw) {
  return tokensOf(raw).filter(t => t.kind === 'string').map(t => t.value);
}

function callArgString(raw) {
  const open = raw.indexOf('(');
  const close = raw.lastIndexOf(')');
  if (open < 0 || close < 0) return null;
  const inner = raw.slice(open + 1, close).trim();
  if (inner[0] !== '"') return null;
  return inner.slice(1, -1);
}

/**
 * `nleit_TeaVMRuntimeDeobfuscator_getAllClasses()` is the client's own
 * obfuscation map: [ poolA, poolB, (nameIndices, obfClassName, funcIndices)… ].
 * Names are indices into poolA joined by '.', and the indices are
 * base64 FiveBit varints. Without this, 2,933 of the bundle's 5,778 classes
 * have no name at all — including `Minecraft` and `GuiScreen`, which is most of
 * what a mod actually references.
 */
function deobfTable(src) {
  const classes = new Map();
  const functions = new Map();
  /* the definition, not one of the call sites inside initialize0 */
  const at = src.indexOf('function nleit_TeaVMRuntimeDeobfuscator_getAllClasses(');
  if (at < 0) return { classes, functions };
  const ret = src.indexOf('return', at);
  if (ret < 0) return { classes, functions };
  const span = arrayAt(src, ret);
  if (!span) return { classes, functions };
  const toks = tokensOf(src.slice(span[0], span[1]));
  const poolA = toks[0] && toks[0].kind === 'array' ? stringsOfArray(toks[0].raw) : [];
  const poolB = toks[1] && toks[1].kind === 'array' ? stringsOfArray(toks[1].raw) : [];
  if (!poolA.length) return { classes, functions };

  for (let i = 2; i + 2 < toks.length; i += 3) {
    /* each entry is three elements: name indices, obf name, function indices,
     * the first and last being base64 five-bit varints in a plain string */
    if (toks[i].kind !== 'string' || toks[i + 1].kind !== 'string') continue;
    const obf = toks[i + 1].value;
    if (!obf) continue;
    const parts = decodeVarInts(toks[i].value).map(k => poolA[k]).filter(Boolean);
    if (parts.length) classes.set(obf, parts.join('.'));

    if (toks[i + 2].kind === 'string') {
      const idx = decodeVarInts(toks[i + 2].value);
      for (let j = 0; j + 1 < idx.length; j += 2) {
        const obfFn = poolB[idx[j]];
        const realFn = poolB[idx[j + 1]];
        if (obfFn && realFn) functions.set(obfFn, realFn);
      }
    }
  }
  return { classes, functions };
}

/**
 * The same table, read from the *running* client instead of its text.
 *
 * `nleit_TeaVMRuntimeDeobfuscator_getAllClasses()` returns the arrays the source
 * parse above walks — pools of name parts, then one triple per class — and the
 * variadic indices decode with the same base64 five-bit reader. That is what
 * makes a class table available inside the page, where there is no bundle text
 * to parse: the client carries its own map and hands it over.
 *
 * @param {*} raw the array the client returns
 * @returns {{classes: Map<string,string>, functions: Map<string,string>}}
 */
function classesFromDeobf(raw) {
  const classes = new Map();
  const functions = new Map();
  if (!Array.isArray(raw) || raw.length < 3) return { classes, functions };
  const poolA = Array.isArray(raw[0]) ? raw[0] : [];
  const poolB = Array.isArray(raw[1]) ? raw[1] : [];
  for (let i = 2; i + 2 < raw.length; i += 3) {
    /* [ nameIndices, obfClassName, funcIndices ] */
    const names = typeof raw[i] === 'string' ? raw[i] : '';
    const obf = raw[i + 1];
    if (typeof obf !== 'string' || !obf) continue;
    const parts = decodeVarInts(names).map(k => poolA[k]).filter(Boolean);
    if (parts.length) classes.set(obf, parts.join('.'));
    if (typeof raw[i + 2] === 'string') {
      const idx = decodeVarInts(raw[i + 2]);
      for (let j = 0; j + 1 < idx.length; j += 2) {
        const obfFn = poolB[idx[j]];
        const realFn = poolB[idx[j + 1]];
        if (obfFn && realFn) functions.set(obfFn, realFn);
      }
    }
  }
  return { classes, functions };
}

/* ---------- $rt_metadata ---------- */

/* One record is ten tokens. A record that does not start with an identifier
 * means we lost sync, so that $rt_metadata call stops rather than inventing
 * classes. */
function recordsOf(src, callIndex, packages) {
  const span = arrayAt(src, callIndex);
  if (!span) return [];
  const toks = tokensOf(src.slice(span[0], span[1]));
  const out = [];
  let i = 0;
  while (i < toks.length) {
    const cls = toks[i];
    if (cls.kind !== 'ident') break;
    let j = i + 1;
    const name = toks[j++];
    if (!name) break;
    let pkg = -1;
    if (name.kind === 'string') {
      const p = toks[j];
      if (!p || p.kind !== 'number') break;
      pkg = p.value;
      j++;
    } else if (name.kind !== 'number' || name.value !== 0) break;
    const sup = toks[j++];
    const types = toks[j++];
    /* superclass is either a class reference or the literal 0 */
    const noSuper = !sup || sup.kind === 'null' || (sup.kind === 'number' && sup.value === 0);
    if (!sup || (!noSuper && sup.kind !== 'ident')) break;
    if (!types || types.kind !== 'array') break;
    /* flags, access, innerClassInfo, clinit, virtualMethods */
    j += 5;
    const javaName = name.kind === 'string'
      ? (pkg >= 0 ? (packages[pkg] || '') + name.value : name.value)
      : null;
    out.push({
      js: cls.name,
      java: javaName,
      pkg,
      super: noSuper ? null : sup.name,
      interfaces: tokensOf(types.raw).filter(t => t.kind === 'ident').map(t => t.name)
    });
    i = j;
  }
  return out;
}

/**
 * Build the class table for a client bundle.
 *
 * @param {string} src bundle text (the decompressed `eagler-js` payload)
 * @returns {{
 *   byJs: Map<string, object>,
 *   byJava: Map<string, object>,
 *   bySimple: Map<string, object[]>,
 *   named: number, total: number,
 *   chain: (jsName: string) => object[],
 *   javaChain: (jsName: string) => (string|null)[]
 * }}
 */
function classTable(src) {
  const packages = packagesOf(src);
  const deobf = deobfTable(src);
  const byJs = new Map();
  const byJava = new Map();
  const bySimple = new Map();

  const re = /\$rt_metadata\(\s*\[/g;
  let groups = 0;
  let hit;
  while ((hit = re.exec(src))) {
    const call = hit.index + '$rt_metadata'.length;
    groups++;
    for (const rec of recordsOf(src, call, packages)) {
      /* a class can be unnamed in $rt_metadata and named by the deobf table;
       * only fill in the blank, never overwrite a name we already have */
      if (!rec.java && deobf.classes.has(rec.js)) rec.java = deobf.classes.get(rec.js);
      byJs.set(rec.js, rec);
      if (rec.java) {
        byJava.set(rec.java, rec);
        const simple = rec.java.slice(rec.java.lastIndexOf('.') + 1);
        if (!bySimple.has(simple)) bySimple.set(simple, []);
        bySimple.get(simple).push(rec);
      }
    }
  }

  const chain = jsName => {
    const out = [];
    const seen = new Set();
    let cur = byJs.get(jsName);
    while (cur && !seen.has(cur.js)) {
      seen.add(cur.js);
      out.push(cur);
      cur = cur.super ? byJs.get(cur.super) : null;
    }
    return out;
  };

  return {
    byJs,
    byJava,
    bySimple,
    packages,
    deobfClasses: deobf.classes,
    deobfFunctions: deobf.functions,
    groups,
    total: byJs.size,
    named: byJava.size,
    chain,
    javaChain: jsName => chain(jsName).map(r => r.java)
  };
}

module.exports = { classTable, packagesOf, deobfTable, classesFromDeobf, decodeVarInts, B64, arrayAt, splitTop, tokensOf };
