/* Symbol resolution with inheritance.
 *
 * A jar names the *declaring-looking* owner, not the class that actually
 * defines the symbol: AppleSkin calls `EntityPlayerSP.getFoodStats()`, but
 * `getFoodStats` is declared on `EntityPlayer`; it calls
 * `Gui.drawTexturedModalRect`, which lives on `Gui`. Resolving by exact
 * `owner#member` therefore reports perfect code as missing.
 *
 * The client's real symbol names are `jsClass_member`, so resolution is:
 *
 *   owner (MCP name) -> class table -> JS class -> walk superclasses ->
 *   does `jsClass_member` exist in the bundle?
 *
 * That walk is the difference between 68% and complete on the same jar, with
 * no new game code and no guesses. A miss is still a miss: nothing here
 * invents a stub.
 */

const norm = s => String(s || '').replace(/\//g, '.');

/* `net.minecraft.client.gui.GuiScreen#drawScreen (FII)V` -> parts */
function parseRef(ref) {
  const text = String(ref).trim();
  const hash = text.indexOf('#');
  if (hash < 0) return { owner: norm(text), member: null, desc: null };
  const owner = norm(text.slice(0, hash));
  const rest = text.slice(hash + 1);
  const space = rest.indexOf(' ');
  const member = (space < 0 ? rest : rest.slice(0, space)).trim();
  const desc = space < 0 ? null : rest.slice(space + 1).trim();
  return { owner, member: member || null, desc };
}

const isCtor = member => member === '<init>' || member === '<clinit>';

/**
 * @param {object} opts
 * @param {object} opts.table    result of classTable()
 * @param {Set<string>|string[]} opts.functions every `Class_member` function in the bundle
 * @param {Map<string,string>} [opts.rename] srg -> deobf member names, when a jar is obfuscated
 * @param {Map<string,string>} [opts.aliases] java name -> java name, for classes this build
 *        moved or renamed (see symbols/aliases.js)
 */
function createResolver({ table, functions, rename, aliases }) {
  const fns = functions instanceof Set ? functions : new Set(functions);
  const ctorPrefix = new Map();          /* jsClass -> true when it has any ctor */
  for (const fn of fns) {
    const at = fn.indexOf('__init_');
    if (at > 0) ctorPrefix.set(fn.slice(0, at + 7), true);
  }

  const membersOfClass = new Map();
  for (const fn of fns) {
    const at = fn.indexOf('_');
    if (at < 0) continue;
    const cls = fn.slice(0, at);
    if (!membersOfClass.has(cls)) membersOfClass.set(cls, []);
    membersOfClass.get(cls).push(fn);
  }

  function classFor(owner) {
    const renamed = aliases && aliases.has(owner) ? aliases.get(owner) : null;
    const direct = table.byJava.get(owner) || (renamed ? table.byJava.get(renamed) : null);
    if (direct) return direct;
    /* `GuiButton$Button` style inner names, and jars that only carry the simple name */
    const simple = renamed ? renamed.slice(renamed.lastIndexOf('.') + 1) : owner;
    const hit = table.bySimple.get(simple);
    return hit && hit.length === 1 ? hit[0] : null;
  }

  function resolveClass(owner) {
    const rec = classFor(owner);
    if (!rec) return { resolved: false, reason: 'class not in this client' };
    return { resolved: true, js: rec.js, java: rec.java };

  }

  function resolveMember(owner, member) {
    const rec = classFor(owner);
    if (!rec) return { resolved: false, reason: 'owner class not in this client' };
    /* the client mixes both: most symbols use the deobf name, but some were
     * compiled before the mapping was applied and kept the srg name
     * (e.g. nmi_ItemStack_func_190926_b). Both are real symbols; try both. */
    const names = [];
    [member, rename && rename.get(member)].forEach(n => { if (n && names.indexOf(n) < 0) names.push(n); });

    /* Constructors are not inherited as *members*, but a class with no
     * constructor of its own still constructs through the nearest ancestor's
     * (the implicit `super()`), which is exactly what the client does:
     * `displayInGameMenu` calls `nmcg_GuiScreen__init_` on a fresh
     * `nmcg_GuiIngameMenu`. Report that as inherited rather than missing. */
    if (isCtor(member)) {
      const walked = [];
      for (const step of table.chain(rec.js)) {
        walked.push(step.js);
        if (ctorPrefix.has(step.js + '__init_')) {
          return {
            resolved: true,
            js: step.js,
            symbol: step.js + '__init_',
            inherited: step.js !== rec.js,
            via: walked.slice()
          };
        }
      }
      return { resolved: false, reason: 'no constructor symbol on the class or its superclasses', walked };
    }

    const walked = [];
    for (const step of table.chain(rec.js)) {
      walked.push(step.js);
      for (const name of names) {
        const sym = step.js + '_' + name;
        if (fns.has(sym)) return { resolved: true, js: step.js, symbol: sym, via: walked.slice() };
      }
    }
    return {
      resolved: false,
      reason: 'no symbol on the class or ' + (walked.length - 1) + ' superclass(es)',
      walked
    };
  }

  /**
   * Resolve one reference string.
   * Fields come back `resolved: null` — TeaVM has no static field symbol to
   * look up; a field is real only if the mounted instance has the property, so
   * that check belongs to bind time, not here.
   */
  function resolve(ref, kind) {
    const parts = parseRef(ref);
    if (!parts.member) return Object.assign({ ref, kind: 'class' }, resolveClass(parts.owner));
    if (kind === 'field') {
      const rec = classFor(parts.owner);
      return {
        resolved: null,
        reason: 'field: verify on a live instance at bind time',
        ownerKnown: !!rec,
        js: rec ? rec.js : null
      };
    }
    return Object.assign({ ref, kind: 'method', owner: parts.owner, member: parts.member },
      resolveMember(parts.owner, parts.member));
  }

  return { resolve, resolveClass, resolveMember, classFor, table, functions: fns };
}

/**
 * Resolve a batch of refs grouped by source class, and summarise.
 *
 * @param {object} resolver
 * @param {{cls: string, refs: {classes?: string[], methods?: string[], fields?: string[]}}[]} groups
 */
function report(resolver, groups) {
  const totals = {
    classes: { resolved: 0, missing: 0 },
    methods: { resolved: 0, inherited: 0, missing: 0 },
    fields: { unverifiable: 0 }
  };
  const perClass = [];
  const missing = [];

  for (const g of groups) {
    const entry = { cls: g.cls, classes: [], methods: [], missing: [], inherited: [] };

    (g.refs.classes || []).forEach(ref => {
      const r = resolver.resolve(ref, 'class');
      entry.classes.push({ ref, ok: !!r.resolved, js: r.js || null });
      if (r.resolved) totals.classes.resolved++;
      else { totals.classes.missing++; missing.push({ cls: g.cls, ref, kind: 'class' }); }
    });

    (g.refs.methods || []).forEach(ref => {
      const r = resolver.resolve(ref, 'method');
      const inherited = r.resolved && r.via && r.via.length > 1;
      entry.methods.push({ ref, ok: !!r.resolved, symbol: r.symbol || null, via: r.via || null });
      if (r.resolved) {
        totals.methods.resolved++;
        if (inherited) { totals.methods.inherited++; entry.inherited.push({ ref, symbol: r.symbol }); }
      } else {
        totals.methods.missing++;
        entry.missing.push(ref);
        missing.push({ cls: g.cls, ref, kind: 'method', reason: r.reason });
      }
    });

    totals.fields.unverifiable += (g.refs.fields || []).length;
    perClass.push(entry);
  }

  const mcMethods = [];
  for (const g of groups) {
    (g.refs.methods || []).forEach(ref => { if (/^net\.minecraft\./.test(parseRef(ref).owner)) mcMethods.push(ref); });
  }

  return { perClass, missing, totals, mcMethods };
}

/* Human-readable summary: which classes are clean, which need work, and why. */
function render(rep, title) {
  const out = [];
  const t = rep.totals;
  out.push('symbols: ' + (title || ''));
  out.push('  classes  ' + t.classes.resolved + ' resolved, ' + t.classes.missing + ' missing');
  out.push('  methods  ' + t.methods.resolved + ' resolved (' + t.methods.inherited + ' through inheritance), '
    + t.methods.missing + ' missing');
  out.push('  fields   ' + t.fields.unverifiable + ' (resolved on a live instance, not statically)');
  const dirty = rep.perClass.filter(c => c.missing.length || c.classes.some(x => !x.ok));
  const clean = rep.perClass.length - dirty.length;
  out.push('  classes clean: ' + clean + '/' + rep.perClass.length);
  if (dirty.length) {
    out.push('');
    out.push('  classes with open symbols:');
    dirty.forEach(c => {
      out.push('    ' + c.cls);
      c.missing.forEach(m => out.push('      - ' + m));
      c.classes.filter(x => !x.ok).forEach(x => out.push('      - class ' + x.ref));
    });
  }
  return out.join('\n');
}

module.exports = { createResolver, report, render, parseRef };
