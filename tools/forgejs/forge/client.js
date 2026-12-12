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

function createClientBindings(opts = {}) {
  const srg = opts.srg || null;
  const mounted = new Map();        /* 'owner#deobfMember' -> function */
  const requested = new Map();      /* what was asked for, and how often */

  const key = (owner, member) => String(owner) + '#' + String(member);

  /** SRG name -> MCP name, when it is an SRG name at all */
  const translate = member => {
    const text = String(member || '');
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
    call(owner, member, args, receiver) {
      const fn = this.get(owner, member);
      if (!fn) {
        const name = translate(member);
        requested.set(key(owner, name), (requested.get(key(owner, name)) || 0) + 1);
        return { called: false, name };
      }
      return { called: true, value: fn(receiver, ...(args || [])) };
    },

    /**
     * Everything a mod asked the client for that nothing is bound to: the order in
     * which to mount them, which is the order a mod needs them.
     */
    wanted() {
      return [...requested.entries()]
        .sort((a, b) => b[1] - a[1])
        .map(([symbol, count]) => ({ symbol, count }));
    },

    mountedCount() { return mounted.size; }
  };
}

module.exports = { createClientBindings };
