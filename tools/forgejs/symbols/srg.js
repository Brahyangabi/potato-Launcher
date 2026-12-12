/* SRG -> deobf names, the bridge between a mod jar and this client.
 *
 * A Forge mod jar is compiled against SRG names — `func_71410_x`,
 * `field_71432_P` — because that is what Forge's reobfuscation leaves in a
 * production jar. The client in this repo is a TeaVM build of a *deobfuscated*
 * 1.12.2, so its symbols are `Minecraft_getMinecraft` and friends. Nothing about
 * either side is wrong; they simply use two naming schemes that only MCP's
 * mappings can join.
 *
 * Without the table, `FontRenderer.func_175063_a` is unresolvable, and 54 of
 * a jar's `net.minecraft` method references look missing. With it, 58 of 59 in
 * the reference jar resolve — the one left over is Forge's own code.
 *
 * The data (`data/mcp-1.12.2.json`) is generated from MCP's `methods.csv` and
 * `fields.csv` for stable_39 / 1.12.2 by `tools/build-mappings.js`. It contains
 * only the two columns needed for translation: searge name -> deobf name. MCP's
 * mappings are the MCP team's work; this file stores names only, no code.
 */

const SRG_METHOD = /^func_[0-9]+_[a-zA-Z0-9_]+$/;
const SRG_FIELD = /^field_[0-9]+_[a-zA-Z0-9_]+$/;
const PARAM = /^p_[a-zA-Z0-9]+_[a-zA-Z0-9_]+$/;

const isSrg = name => SRG_METHOD.test(String(name || '')) || SRG_FIELD.test(String(name || ''));

/**
 * A loaded mapping.
 *
 * @param {object} json  `{ v: 1, m: { srg: name }, f: { srg: name } }`
 */
function fromJson(json) {
  const data = typeof json === 'string' ? JSON.parse(json) : (json || {});
  const methods = new Map(Object.entries(data.m || {}));
  const fields = new Map(Object.entries(data.f || {}));

  const lookup = (map, name) => {
    const key = String(name || '');
    return map.has(key) ? map.get(key) : null;
  };

  return {
    version: data.v || 1,
    methods,
    fields,
    size: methods.size + fields.size,
    isSrg,
    /** `func_71410_x` -> `getMinecraft`, or null when it is not a known SRG name. */
    method: name => lookup(methods, name),
    field: name => lookup(fields, name),
    /** Either kind, for code that has a member name and no way to tell. */
    translate: name => lookup(methods, name) || lookup(fields, name),
    /** A `Map` in the shape createResolver's `rename` option wants. */
    renameMap: () => {
      const out = new Map();
      methods.forEach((v, k) => out.set(k, v));
      fields.forEach((v, k) => out.set(k, v));
      return out;
    },
    /** For reporting: how many of these names this table can translate. */
    coverage: names => {
      let hit = 0;
      const missed = [];
      (names || []).forEach(n => {
        if (lookup(methods, n) || lookup(fields, n)) hit++;
        else missed.push(n);
      });
      return { hit, total: (names || []).length, missed };
    }
  };
}

function empty() {
  return fromJson({ v: 1, m: {}, f: {} });
}

module.exports = { fromJson, empty, isSrg, SRG_METHOD, SRG_FIELD, PARAM };
