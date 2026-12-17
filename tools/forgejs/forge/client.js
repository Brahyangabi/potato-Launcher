/* The seam where a mod's call becomes a call into the client.
 *
 * Three names stand between a mod and the client:
 *
 *   `func_71410_x`                        what the jar's bytecode says (SRG)
 *   `getMinecraft`                        what Minecraft calls it (MCP)
 *   `nmc_Minecraft_getMinecraft`          what this client's symbols look like
 *
 * The first -> second step is MCP's table (`symbols/srg.js`). The second -> third
 * is the client's own class table (`symbols/resolve.js`). Both exist; this module
 * is the third thing: what a *callable* is bound to. Nothing is mounted until the
 * client is running, because the client's methods are TeaVM code that needs its
 * runtime — so in Node this layer is empty and says so, with the translated name,
 * instead of failing on the srg name and looking like the client is missing code.
 */

const FIELD_ALIASES = require('../symbols/field-aliases.js');
const METHOD_ALIASES = require('../symbols/method-aliases.js');

function createClientBindings(opts = {}) {
  const srg = opts.srg || null;
  const mounted = new Map();        /* 'owner#deobfMember' -> function */
  const mountedFields = new Map();  /* 'owner#deobfField' -> reader */
  const requested = new Map();      /* what was asked for, and how often */
  const requestedFields = new Map();
  const resolved = new Map();       /* 'owner#mcpMember' -> function, found in the client */
  let staticResolver = null;        /* (owner, mcpName) -> function|null */
  let classInitializer = null;      /* (owner) -> true when a <clinit> ran */
  let objectConstructor = null;     /* (owner, desc, args) -> { ok, value } */

  const key = (owner, member) => String(owner) + '#' + String(member);

  /**
   * SRG name -> MCP name, when it is an SRG name at all.
   *
   * The generated table answers almost every name; the ones it lacks are listed by
   * hand in `symbols/method-aliases.js`, because a jar calling one of them would
   * otherwise be told the client has no such method — which it does, under the
   * other spelling.
   */
  const translate = member => {
    const text = String(member || '');
    const alias = METHOD_ALIASES.get(text);
    if (alias) return alias;
    if (!srg) return text;
    return srg.translate(text) || text;
  };

  return {
    translate,

    /**
     * Bind a client symbol to a callable.
     *
     * @param {string} owner    `net.minecraft.client.Minecraft`
     * @param {string} member   `getMinecraft`, or the srg name (translated here)
     * @param {Function} fn
     */
    mount(owner, member, fn) {
      mounted.set(key(owner, translate(member)), fn);
      return fn;
    },

    has(owner, member) {
      return mounted.has(key(owner, translate(member)));
    },

    get(owner, member) {
      return mounted.get(key(owner, translate(member))) || null;
    },

    /** Call a mounted symbol, or answer null so the caller can report it. */
    call(owner, member, args, receiver, desc) {
      const fn = this.get(owner, member);
      if (!fn) {
        /* not mounted: ask the client whether it has it under its own name */
        const mcp = translate(member);
        /* the descriptor is part of the identity: java overloads share a name, and
         * this build tells them apart by number, so two calls that a jar separates
         * by type must not share one cached answer */
        const cacheKey = key(owner, mcp) + (desc || '');
        let found = resolved.get(cacheKey);
        if (found === undefined && staticResolver) {
          /* both spellings: this build names some of its own functions with the SRG
           * name (`nmi_ItemStack_func_190926_b` for `isEmpty`), because MCP never
           * named it for the code that was compiled away */
          found = staticResolver(owner, mcp, String(member), desc) || null;
          if (found) resolved.set(cacheKey, found);
        }
        if (found) {
          /* a static can be a *field*: `Gui.ICONS` is a ResourceLocation, and
           * calling it would be a type error dressed up as a client miss */
          if (typeof found !== 'function') return { called: true, value: found };
          /* An *instance* method of this build is a scope function whose receiver
           * is its first parameter — `nmep_EntityPlayer_getFoodStats($this)` — not
           * a property of the object. So an instance call has to hand the
           * receiver over; a static call has none and gets nothing. Dropping this
           * is a `$this === undefined` inside the client, which surfaces as a raw
           * TypeError about whatever field the method touched first. */
          const passed = (receiver === undefined || receiver === null) ? [] : [receiver];
          return { called: true, value: found(...passed, ...(args || [])) };
        }
      }
      if (!fn) {
        const name = translate(member);
        requested.set(key(owner, name), (requested.get(key(owner, name)) || 0) + 1);
        return { called: false, name };
      }
      return { called: true, value: fn(receiver, ...(args || [])) };
    },

    /**
     * A client *field*.
     *
     * TeaVM keeps a field as a plain property named for the java field
     * (`$player`), so reading one is `obj['$' + mcpName]` — no call, nothing that
     * can suspend, which is why fields are readable from anywhere while methods
     * are not. The spelling differences that exist are data (`field-aliases.js`);
     * a field that is neither is reported by name rather than read as undefined,
     * because `undefined` would travel into the mod as a null and fail somewhere
     * that says nothing about the actual cause.
     *
     * @returns {{found: boolean, name: string, value?: *}}
     */
    field(owner, obj, member) {
      const mcp = translate(member);
      const reader = mountedFields.get(key(owner, mcp));
      if (reader) return { found: true, name: mcp, value: reader(obj) };
      const alias = FIELD_ALIASES.get(String(owner) + '#' + mcp);
      const candidates = alias && alias !== mcp ? [alias, mcp] : [mcp];
      for (const name of candidates) {
        if (obj && ('$' + name) in obj) return { found: true, name, value: obj['$' + name] };
      }
      requestedFields.set(key(owner, mcp), (requestedFields.get(key(owner, mcp)) || 0) + 1);
      return { found: false, name: mcp };
    },

    writeField(owner, obj, member, value) {
      if (!String(owner || '').startsWith('net.minecraft.') || !obj) return false;
      const name = translate(member);
      const alias = FIELD_ALIASES.get(String(owner) + '#' + name);
      for (const candidate of alias && alias !== name ? [alias, name] : [name]) {
        const field = '$' + candidate;
        if (field in obj) { obj[field] = value; return true; }
      }
      return false;
    },

    /**
     * Where to look for a client symbol nobody mounted.
     *
     * A static in this build is `<jsClass>_<method>` in the client's own scope,
     * and instance methods are on the object, so most of what a mod calls does
     * not need mounting at all — it needs *finding*. The page hands that over as
     * one function; this layer only remembers the answers and reports the misses.
     *
     * @param {(owner: string, member: string) => (Function|null)} resolver
     */
    useStaticResolver(resolver) {
      staticResolver = typeof resolver === 'function' ? resolver : null;
      return staticResolver !== null;
    },

    /**
     * Run a client class's static initialiser, the way `getstatic` does on the JVM.
     *
     * TeaVM keeps `<clinit>` as `jsClass_$callClinit`, and the client calls it before
     * the first use of any static it owns. A mod reading a static this build has not
     * touched yet would otherwise see `null` — an enum constant is the plain case:
     * `EnumPlayerModelParts.LEFT_PANTS_LEG` is a variable that `$callClinit` fills.
     *
     * @param {(owner: string) => boolean} fn
     */
    useClassInitializer(fn) {
      classInitializer = typeof fn === 'function' ? fn : null;
      return classInitializer !== null;
    },

    /**
     * Build a client object with the client's own constructor.
     *
     * A jar's `new Vec3i(0, -1, 0)` is a constructor of a class this build compiled:
     * the object must be the client's own (its fields are `$x0`, its methods are
     * `nmum_Vec3i_*`), so the page answers by calling the constructor the client
     * itself calls. A class the build does not have is a named miss, never a stub.
     *
     * @param {(owner: string, desc: string, args: Array) => {ok: boolean, value?: any, why?: string}} fn
     */
    useConstructor(fn) {
      objectConstructor = typeof fn === 'function' ? fn : null;
      return objectConstructor !== null;
    },

    /** can this runtime build client objects at all? */
    canConstruct() {
      return objectConstructor !== null;
    },

    construct(owner, desc, args) {
      if (!objectConstructor) return { ok: false, why: 'no constructor seam' };
      try {
        const made = objectConstructor(String(owner), String(desc || '()V'), args || []);
        if (!made || typeof made !== 'object') return { ok: false, why: 'the constructor seam answered nothing' };
        return made;
      } catch (e) {
        return { ok: false, why: String((e && e.message) || e) };
      }
    },

    /** initialise a client class once; false when this build has no `<clinit>` */
    initClass(owner) {
      if (!classInitializer) return false;
      try {
        return !!classInitializer(String(owner));
      } catch (e) {
        return false;
      }
    },

    /** symbols the client itself answered, so the report can tell them apart */
    fromClient() {
      return [...resolved.keys()].sort();
    },

    /** Bind a field reader, for a field the naming rule cannot reach on its own. */
    mountField(owner, member, reader) {
      mountedFields.set(key(owner, translate(member)), reader);
      return reader;
    },

    hasField(owner, member) {
      return mountedFields.has(key(owner, translate(member)));
    },

    /**
     * Everything a mod asked the client for that nothing is bound to: the order in
     * which to mount them, which is the order a mod needs them.
     */
    wanted() {
      const rows = [];
      requested.forEach((count, k) => rows.push({ symbol: k, count, kind: 'method' }));
      requestedFields.forEach((count, k) => rows.push({ symbol: k, count, kind: 'field' }));
      return rows.sort((a, b) => b.count - a.count);
    },

    mountedCount() { return mounted.size + mountedFields.size; }
  };
}

module.exports = { createClientBindings };
