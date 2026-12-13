/* Mixin, as far as this port can honestly go.
 *
 * A Mixin mod does not call the game, it *rewrites* it: `@Mixin(RenderPlayer)`,
 * a method annotated `@Inject(at=@At("HEAD"))`, and a `@Shadow` field the mixin
 * pretends is its own. On the JVM that is bytecode weaving. Here the game is
 * JavaScript, so the same three things have three different names:
 *
 *   @Mixin target        -> the client's own class (`nmcr_RenderPlayer`)
 *   @Inject at HEAD      -> a wrapper around that class's method
 *   @Shadow / mixin field -> a property on the client's object
 *
 * The point of this module is to keep that translation *data*: it reads the mixin
 * configs, the `@Mixin` and `@Inject` annotations and the refmap out of a jar and
 * says exactly what can be applied and what cannot. Nothing here reaches into the
 * client — `apply()` takes the wrapping functions as arguments — so the plan can
 * be read and tested without a browser, and a mixin this port cannot honour is
 * reported by name instead of half-applied.
 *
 * What is deliberately not guessed at:
 *   * an injection point other than HEAD/RETURN/TAIL is not "close enough";
 *   * `@Redirect`, `@ModifyArg`, `@ModifyVariable` and `@Overwrite` change the
 *     meaning of a method, not just its edges, and are reported as unsupported;
 *   * a refmap entry that disagrees with the annotation wins, because that is the
 *     name the compiled game actually has.
 */

const MIXIN_ANNOTATION = 'org.spongepowered.asm.mixin.Mixin';
const SHADOW_ANNOTATION = 'org.spongepowered.asm.mixin.Shadow';
const INJECT_ANNOTATION = 'org.spongepowered.asm.mixin.injection.Inject';
const AT_ANNOTATION = 'org.spongepowered.asm.mixin.injection.At';

/* Injectors that rewrite a call or a value rather than adding code at an edge.
 *
 * Two of these can be honoured exactly, because of how this build is shaped:
 * a call in the client is *late bound* — the callee's name is looked up when the
 * instruction runs, which is why `wrap()` can reach the call sites inside a
 * method body — so replacing that binding for the duration of the target method
 * is the same edit Mixin makes to the instruction, for the case where one call
 * site exists. That is `@Redirect`, `@ModifyArg` and `@ModifyExpressionValue`.
 *
 * `@ModifyReturnValue` needs no call site at all: the method's own value is the
 * thing being changed, so it wraps the method the same way `@Inject(at=RETURN)`
 * does and hands the value to the handler.
 *
 * What is left over is named instead of faked: a *field* read is a property
 * access with no binding to swap, a `STORE` is a local variable that does not
 * exist here, and `@Overwrite`/`@Accessor`/`@Invoker` are a different kind of
 * surgery. `at: null` means the injector has no @At of its own. */
const REWRITES = {
  'org.spongepowered.asm.mixin.injection.Redirect': { label: '@Redirect', form: 'redirect', at: 'INVOKE' },
  'org.spongepowered.asm.mixin.injection.ModifyArg': { label: '@ModifyArg', form: 'modifyArg', at: 'INVOKE' },
  'com.llamalad7.mixinextras.injector.ModifyExpressionValue': { label: '@ModifyExpressionValue', form: 'expression', at: 'INVOKE' },
  'com.llamalad7.mixinextras.injector.ModifyReturnValue': { label: '@ModifyReturnValue', form: 'returnValue', at: null },
  'org.spongepowered.asm.mixin.injection.ModifyVariable': { label: '@ModifyVariable', form: null, at: 'STORE' },
  'com.llamalad7.mixinextras.injector.wrapoperation.WrapOperation': { label: '@WrapOperation', form: null, at: 'INVOKE' },
  'org.spongepowered.asm.mixin.Overwrite': { label: '@Overwrite', form: null, at: null },
  'org.spongepowered.asm.mixin.gen.Accessor': { label: '@Accessor', form: null, at: null },
  'org.spongepowered.asm.mixin.gen.Invoker': { label: '@Invoker', form: null, at: null }
};

/* where an @At point is honoured. HEAD is before the client's own code, RETURN and
 * TAIL after it, which is the whole of what a wrapper can express. */
const EDGES = ['HEAD', 'RETURN', 'TAIL'];

const dotted = name => String(name || '').replace(/\//g, '.');

/** `Lnet/minecraft/...;name(desc)ret` -> `{target, name, desc}` */
function parseQualified(text) {
  const match = /^L([^;]+);([^(]+)(\(.*)$/.exec(String(text || ''));
  if (!match) return null;
  return { target: dotted(match[1]), name: match[2], desc: match[3] };
}

/** a `@Mixin` value (`Lfoo/Bar;`) as a class name */
function classOf(text) {
  const value = String(text || '');
  const match = /^L([^;]+);$/.exec(value);
  return dotted(match ? match[1] : value);
}

function annotationOf(list, type) {
  return (list || []).find(a => a && a.type === type) || null;
}

/** `@At` values -> `{point, ordinal, shift, target}` */
function atOf(annotation) {
  const values = (annotation && annotation.values) || {};
  return {
    point: String(values.value || 'HEAD'),
    ordinal: values.ordinal === undefined ? null : Number(values.ordinal),
    shift: values.shift === undefined ? null : String(values.shift),
    by: values.by === undefined ? null : Number(values.by),
    target: values.target === undefined ? null : String(values.target)
  };
}

/** the mixin configs a jar ships: `*.mixins.json`, and what they list */
function readConfigs(files, notes) {
  const configs = [];
  const names = [];
  files.forEach((_, name) => { if (/\.mixins\.json$/i.test(name)) names.push(name); });
  names.sort();
  for (const name of names) {
    let json = null;
    try {
      const bytes = files.get(name);
      const text = typeof bytes === 'string' ? bytes : new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes);
      json = JSON.parse(text);
    } catch (e) {
      notes.push(name + ': could not be read (' + (e && e.message ? e.message : e) + ')');
      continue;
    }
    const list = []
      .concat(Array.isArray(json.mixins) ? json.mixins : [])
      .concat(Array.isArray(json.client) ? json.client : []);
    configs.push({
      name,
      package: String(json.package || '').replace(/\.$/, ''),
      required: json.required !== false,
      refmap: json.refmap ? String(json.refmap) : null,
      /* A config lists its mixins *relative to* `package`, even when the entry is
       * itself dotted (`modern.CameraMixin` under `zume.mixin`). Treating a dotted
       * entry as absolute is how three classes in this repo went missing. */
      mixins: list.map(entry => {
        const text = String(entry);
        const pkg = String(json.package || '').replace(/\.$/, '');
        if (!pkg) return text;
        return text.indexOf(pkg + '.') === 0 ? text : pkg + '.' + text;
      })
    });
  }
  return configs;
}

function readRefmap(files, config, notes) {
  if (!config.refmap || !files.has(config.refmap)) return null;
  try {
    const bytes = files.get(config.refmap);
    const text = typeof bytes === 'string' ? bytes : new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes);
    const json = JSON.parse(text);
    const tables = {};
    for (const level of Object.keys(json.data || {})) {
      for (const cls of Object.keys(json.data[level] || {})) {
        tables[cls] = tables[cls] || {};
        Object.assign(tables[cls], json.data[level][cls]);
      }
    }
    for (const cls of Object.keys(json.mappings || {})) {
      tables[cls] = tables[cls] || {};
      Object.assign(tables[cls], json.mappings[cls]);
    }
    return tables;
  } catch (e) {
    notes.push(config.refmap + ': could not be read (' + (e && e.message ? e.message : e) + ')');
    return null;
  }
}

/**
 * Read a jar's mixins into a plan.
 *
 * @param {Map<string, Uint8Array>} files  the jar's entries
 * @param {{get: function(string):?object}} classes  the jar's parsed classes
 * @param {{note?: function(string)}} [opts]
 */
function plan(files, classes, opts = {}) {
  const notes = [];
  const skipped = [];

  /**
   * A config's `plugin` is a class in the jar that Mixin instantiates before it
   * reads the mixin list, and asks two questions: which mixins exist in *this*
   * environment (`getMixins`), and whether each one applies (`shouldApplyMixin`).
   *
   * That is how one jar supports several game versions and loaders at once: the
   * config lists every variant and the plugin answers for the one it was started
   * in. A port that ignored the plugin would weave the other variants' class names
   * and report them as failures, so the plugin is asked here — and a plugin this
   * port cannot run is a note, not a silent difference of opinion.
   */
  const plugins = new Map();
  const pluginFor = config => {
    if (!config.plugin || typeof opts.plugin !== 'function') return null;
    if (plugins.has(config.plugin)) return plugins.get(config.plugin);
    let built = null;
    try {
      built = opts.plugin(config.plugin);
    } catch (e) {
      notes.push(config.plugin + ' could not be started (' + (e && e.message ? e.message : e) + '), so every mixin is read');
      built = null;
    }
    plugins.set(config.plugin, built);
    return built;
  };
  const note = typeof opts.note === 'function' ? opts.note : text => notes.push(text);
  const configs = readConfigs(files, notes);
  const refmaps = new Map();
  configs.forEach(config => refmaps.set(config, readRefmap(files, config, notes)));

  const mixins = [];
  const injects = [];
  const rewrites = [];
  const unsupported = [];

  for (const config of configs) {
    const refmap = refmaps.get(config);
    for (const className of config.mixins) {
      const model = classes && classes.get ? classes.get(className) : null;
      if (!model) {
        note(className + ': the config lists it, the jar does not ship it');
        continue;
      }
      const annotation = annotationOf(model.annotations, MIXIN_ANNOTATION);
      const values = (annotation && annotation.values) || {};
      const targets = []
        .concat(Array.isArray(values.targets) ? values.targets : (values.targets ? [values.targets] : []))
        .concat(Array.isArray(values.value) ? values.value : (values.value ? [values.value] : []))
        .map(classOf)
        .filter(Boolean);
      if (!targets.length) {
        note(className + reactionsTell(annotation));
      }

      const entry = {
        name: className, config: config.name, targets, interfaces: model.interfaces || [],
        fields: [], shadows: [], shadowMethods: [], merged: [], injects: [], rewrites: [], unsupported: []
      };
      for (const field of model.fields || []) {
        const isShadow = !!annotationOf(field.annotations, SHADOW_ANNOTATION);
        const item = { name: field.name, desc: field.desc, shadow: isShadow };
        if (isShadow) entry.shadows.push(item);
        else entry.fields.push(item);
      }

      for (const method of model.methods.values()) {
        /* `@Shadow` on a method means "this is the target's method, I only call it":
         * the mixin ships no body, so the call has to be pointed at the class the
         * mixin patches, or it is a method the jar does not have. */
        if (annotationOf(method.annotations, SHADOW_ANNOTATION)) {
          entry.shadowMethods.push({ name: method.name, desc: method.desc });
          continue;
        }
        /* any other method with a body is merged into the target: that is how a
         * mixin adds behaviour the rest of the mod calls through an interface */
        if (method.insns && method.name !== '<init>' && method.name !== '<clinit>') {
          entry.merged.push({ name: method.name, desc: method.desc });
        }
        for (const kind of Object.keys(REWRITES)) {
          const annotation = annotationOf(method.annotations, kind);
          if (!annotation) continue;
          const spec = REWRITES[kind];
          const values3 = annotation.values || {};
          const named = []
            .concat(Array.isArray(values3.method) ? values3.method : [values3.method])
            .filter(Boolean).map(String);
          const ats3 = []
            .concat(Array.isArray(values3.at) ? values3.at : (values3.at ? [values3.at] : []))
            .map(item => atOf(item && item.annotation ? item.annotation : item));
          const at3 = ats3[0] || { point: spec.at, ordinal: null, shift: null, target: null };
          const refuse = why => {
            entry.unsupported.push({ method: method.name + method.desc, kind: spec.label, why });
            unsupported.push({ mixin: className, method: method.name + method.desc, kind: spec.label, why });
          };

          if (!spec.form) {
            refuse(spec.label + ' is a different kind of surgery than adding to a method\'s edges, '
              + 'and this port does not pretend to it');
            continue;
          }
          /* `@ModifyReturnValue` names no @At: the method's own value is the thing
           * being changed, so there is nothing to locate */
          if (spec.form === 'returnValue') {
            for (const one of (named.length ? named : [method.name])) {
              const resolved = resolveSpec(one, className, refmap, targets);
              const item = {
                mixin: className, handler: { name: method.name, desc: method.desc },
                target: resolved.target || targets[0] || null,
                method: resolved.name, desc: resolved.desc,
                form: 'returnValue', kind: spec.label, at: 'RETURN',
                ordinal: null, index: null, call: null, refmap: resolved.fromRefmap
              };
              if (!item.target || !item.method) { refuse('no target method (' + one + ')'); continue; }
              entry.rewrites.push(item);
              rewrites.push(item);
            }
            continue;
          }
          /* the call-scoped ones: the @At has to name an *invocation*, and the
           * member reference it names is the call whose binding gets swapped */
          if (String(at3.point) !== spec.at) {
            refuse(spec.label + ' at @At("' + at3.point + '") names something this build cannot '
              + 'swap: a method call is a late-bound name here, a field read is a property access');
            continue;
          }
          if (at3.ordinal !== null && Number(at3.ordinal) > 0) {
            refuse(spec.label + ' names call site #' + at3.ordinal + ', and this build has no call-site '
              + 'ordinals to count: one binding answers every call of that name in the method');
            continue;
          }
          const call = parseQualified(at3.target);
          if (!call) {
            refuse(spec.label + ' has no @At target, so there is no call to rewrite');
            continue;
          }
          for (const one of (named.length ? named : [method.name])) {
            const resolved = resolveSpec(one, className, refmap, targets);
            const item = {
              mixin: className, handler: { name: method.name, desc: method.desc },
              target: resolved.target || targets[0] || null,
              method: resolved.name, desc: resolved.desc,
              form: spec.form, kind: spec.label, at: spec.at,
              ordinal: at3.ordinal === null ? null : Number(at3.ordinal),
              index: values3.index === undefined ? 0 : Number(values3.index),
              /* the *call*'s owner, not the mixin's target: same descriptor shape,
               * different meaning, so it is named apart */
              call: { owner: call.target, name: call.name, desc: call.desc },
              refmap: resolved.fromRefmap
            };
            if (!item.target || !item.method) { refuse('no target method (' + one + ')'); continue; }
            entry.rewrites.push(item);
            rewrites.push(item);
          }
        }
        const inject = annotationOf(method.annotations, INJECT_ANNOTATION);
        if (!inject) continue;
        const values2 = inject.values || {};
        const specs = []
          .concat(Array.isArray(values2.method) ? values2.method : [values2.method])
          .filter(Boolean)
          .map(String);
        const ats = []
          .concat(Array.isArray(values2.at) ? values2.at : (values2.at ? [values2.at] : []))
          .map(item => atOf(item && item.annotation ? item.annotation : item));

        if (!specs.length) {
          entry.unsupported.push({ method: method.name + method.desc, kind: '@Inject', why: 'no method named' });
          continue;
        }
        for (const spec of specs) {
          const resolved = resolveSpec(spec, className, refmap, targets);
          for (const at of (ats.length ? ats : [{ point: 'HEAD', ordinal: null, shift: null, target: null }])) {
            const target = resolved.target || targets[0] || null;
            const item = {
              mixin: className,
              handler: { name: method.name, desc: method.desc },
              target,
              method: resolved.name,
              desc: resolved.desc,
              at: at.point,
              atTarget: at.target,
              ordinal: at.ordinal,
              shift: at.shift,
              by: at.by,
              cancellable: !!values2.cancellable,
              returnable: /CallbackInfoReturnable/.test(String(method.desc)),
              require: values2.require === undefined ? null : Number(values2.require),
              refmap: resolved.fromRefmap
            };
            if (!item.target || !item.method) {
              entry.unsupported.push({ method: method.name + method.desc, kind: '@Inject', why: 'no target method (' + spec + ')' });
              unsupported.push({ mixin: className, method: method.name + method.desc, kind: '@Inject', why: 'no target method (' + spec + ')' });
              continue;
            }
            /* `<init>` is a constructor. This build emits one *body* per signature —
             * `X__init_($this, args...)` — and one factory that makes the instance
             * and calls the body, so `@At("RETURN")` means "after the body ran" and
             * is exactly what wrapping the body does. That is how 3dSkinLayers
             * creates its layer renderers, so a port that refuses constructors
             * outright leaves that mod with nothing to draw. */
            if (/^<init>/.test(String(item.method))) {
              /* `<init>*` is not a name but "every constructor", so the star is
               * the wildcard, and there is no descriptor to match against */
              const wildcard = /\*/.test(String(item.method));
              /* not `constructor`: every plain object inherits
               * `Object.prototype.constructor`, so a flag with that name would be
               * true on every injection */
              item.isConstructor = true;
              item.wildcard = wildcard;
              if (item.at !== 'RETURN' && item.at !== 'TAIL') {
                const why = '@At("' + item.at + '") on a constructor: a constructor body is one '
                  + 'call here, so only its return can be injected at';
                entry.unsupported.push({ method: method.name + method.desc, kind: '@Inject', why });
                unsupported.push({ mixin: className, method: method.name + method.desc,
                  kind: '@Inject("<init>")', why });
                continue;
              }
              entry.injects.push(item);
              injects.push(item);
              continue;
            }
            if (EDGES.indexOf(item.at) < 0) {
              const why = '@At("' + item.at + '") is inside the target method, and this port injects at its edges';
              entry.unsupported.push({ method: method.name + method.desc, kind: '@Inject', why });
              unsupported.push({ mixin: className, method: method.name + method.desc, kind: '@Inject("' + item.at + '")', why });
              continue;
            }
            entry.injects.push(item);
            injects.push(item);
          }
        }
      }
      mixins.push(entry);
    }
  }

  /* the plugin's opinion, applied last so that every mixin was read and classified
   * before it was dropped: a declined mixin is not an unsupported one */
  for (const config of configs) {
    const plugin = pluginFor(config);
    if (!plugin || typeof plugin.call !== 'function') continue;
    const declined = new Set();
    for (const entry of mixins.slice()) {
      if (entry.config !== config.name) continue;
      let applies = true;
      try {
        applies = plugin.call(plugin.object, 'shouldApplyMixin',
          '(Ljava/lang/String;Ljava/lang/String;)Z', [entry.targets[0] || '', entry.name]);
      } catch (e) {
        notes.push(config.plugin + '.shouldApplyMixin could not be asked (' + (e && e.message ? e.message : e) + ')');
        break;
      }
      /* the interpreter returns a Java boolean as 0/1, so this is a truth test,
       * not an identity test against `false` */
      if (!applies) declined.add(entry.name);
    }
    if (!declined.size) continue;
    config.pluginSkipped = declined.size;
    for (const name of declined) {
      skipped.push({ mixin: name, why: config.plugin + ' declined it for this environment' });
    }
    for (let i = mixins.length - 1; i >= 0; i--) {
      const dropped = mixins[i];
      if (!declined.has(dropped.name)) continue;
      mixins.splice(i, 1);
      for (let j = injects.length - 1; j >= 0; j--) if (injects[j].mixin === dropped.name) injects.splice(j, 1);
      for (let j = rewrites.length - 1; j >= 0; j--) if (rewrites[j].mixin === dropped.name) rewrites.splice(j, 1);
      for (let j = unsupported.length - 1; j >= 0; j--) if (unsupported[j].mixin === dropped.name) unsupported.splice(j, 1);
    }
  }

  return { configs, mixins, injects, rewrites, unsupported, skipped, notes };
}

/** a class annotation that names no target is a mixin with nothing to mix into */
function reactionsTell(annotation) {
  if (!annotation) return ': no @Mixin annotation, so nothing says what it patches';
  return ': @Mixin names no target class';
}

/**
 * `@Inject(method = ...)` -> the target method.
 *
 * Three spellings exist and all three are used in the wild: a bare name resolved
 * through the refmap (`renderRightArm`), a fully qualified member
 * (`Lnet/minecraft/...;func_177138_b(La/b;)V`), and a bare name with no refmap,
 * which is the *compiled* name and is taken as-is.
 */
function resolveSpec(spec, mixinClass, refmap, targets) {
  const table = refmap && refmap[mixinClass] ? refmap[mixinClass] : null;
  if (table && table[spec]) {
    const parsed = parseQualified(table[spec]);
    if (parsed) return { target: parsed.target, name: parsed.name, desc: parsed.desc, fromRefmap: true };
  }
  const qualified = parseQualified(spec);
  if (qualified) return { target: qualified.target, name: qualified.name, desc: qualified.desc, fromRefmap: false };
  return { target: targets[0] || null, name: spec, desc: null, fromRefmap: false };
}

/**
 * Apply a plan.
 *
 * The caller owns the client: `seam` answers what a Java class and method are
 * called in this build, `wrapAsMethod` replaces a client method, and `invoke`
 * runs a jar method. Everything is guarded per injection, so one mixin that
 * cannot be placed costs that injection and is reported, never the launch.
 *
 * @param {object} planned  from plan()
 * @param {{field?: function, method?: function, wrapAsMethod: function, invoke: function, note?: function}} seam
 */
function apply(planned, seam) {
  const report = {
    applied: [], failed: [], fields: [], fieldShadows: [], shadows: [], rewrites: [],
    /* `shadows` is every method the mixin supplies, of either kind, which is what
     * the old readers count; the two lists below say which kind each one is, because
     * "added to the client" and "taken from the client" are not the same sentence. */
    merged: [], shadowMethods: [],
    missingTargets: [], unsupported: planned.unsupported.slice()
  };
  const note = typeof seam.note === 'function' ? seam.note : () => {};

  /* A mixin whose target class is not in this build cannot apply at all, and saying
   * so once per mixin is the truth — where one line per injection would say the same
   * thing in six slightly different ways. This is also how a jar's variant list
   * reads: the mixins for other game versions are *for other game versions*, not
   * broken. Their injectors are not "unsupported", they are moot, so they leave the
   * unsupported list with the mixin. */
  const placed = new Set();
  if (typeof seam.target === 'function') {
    for (const mixin of planned.mixins) {
      let verdict;
      try {
        verdict = seam.target(mixin);
      } catch (e) {
        verdict = { ok: false, why: e && e.message ? e.message : String(e) };
      }
      if (verdict && verdict.ok) { placed.add(mixin.name); continue; }
      report.missingTargets.push({ mixin: mixin.name, target: mixin.targets[0] || null, why: (verdict && verdict.why) || 'no target' });
    }
    if (report.missingTargets.length) {
      report.unsupported = report.unsupported.filter(item => placed.has(item.mixin));
    }
  } else {
    planned.mixins.forEach(mixin => placed.add(mixin.name));
  }
  const live = planned.mixins.filter(mixin => placed.has(mixin.name));

  /* fields first: an injection's handler reads the fields the same mixin adds */
  if (typeof seam.field === 'function') {
    for (const mixin of live) {
      /* the ones it adds, and the ones it only shadows: the second is the
       * target's own field, so it is an accessor rather than a second field */
      for (const field of mixin.fields.concat((mixin.shadows || []).map(f => Object.assign({}, f, { shadow: true })))) {
        try {
          const verdict = seam.field(mixin, field);
          if (verdict && verdict.ok) {
            if (verdict.shadow) report.fieldShadows.push(verdict);
            else report.fields.push(verdict);
          } else {
            report.failed.push({ mixin: mixin.name, field: field.name, why: (verdict && verdict.why) || 'not placed' });
          }
        } catch (e) {
          report.failed.push({ mixin: mixin.name, field: field.name, why: e && e.message ? e.message : String(e) });
        }
      }
    }
  }

  /* the interfaces a mixin makes the target implement, and the methods it merges */
  if (typeof seam.mergedMethod === 'function') {
    for (const mixin of live) {
      for (const merged of mixin.merged || []) {
        try {
          const verdict = seam.mergedMethod(mixin, merged);
          if (verdict && verdict.ok) { report.merged.push(verdict); report.shadows.push(verdict); }
          else report.failed.push({ mixin: mixin.name, method: merged.name, why: (verdict && verdict.why) || 'not merged' });
        } catch (e) {
          report.failed.push({ mixin: mixin.name, method: merged.name, why: e && e.message ? e.message : String(e) });
        }
      }
    }
  }

  /* then the shadow methods, which the injections call */
  if (typeof seam.shadowMethod === 'function') {
    for (const mixin of live) {
      for (const shadow of mixin.shadowMethods || []) {
        try {
          const verdict = seam.shadowMethod(mixin, shadow);
          if (verdict && verdict.ok) { report.shadowMethods.push(verdict); report.shadows.push(verdict); }
          else report.failed.push({ mixin: mixin.name, method: shadow.name, why: (verdict && verdict.why) || 'not bound' });
        } catch (e) {
          report.failed.push({ mixin: mixin.name, method: shadow.name, why: e && e.message ? e.message : String(e) });
        }
      }
    }
  }

  /* ---------- the injectors that rewrite a call or a value ----------
   * A rewritten call is a binding swapped for the duration of the target method:
   * exact for one call site, and said out loud when the build cannot find the
   * callee at all. `@ModifyReturnValue` needs no site: the method's own value is
   * handed to the handler, exactly as an `@Inject(at=RETURN)` wrapper would. */
  for (const rewrite of planned.rewrites || []) {
    if (!placed.has(rewrite.mixin)) continue;
    const label = rewrite.mixin + '.' + rewrite.handler.name;
    let address;
    try {
      address = seam.method(rewrite);
    } catch (e) {
      address = { ok: false, why: e && e.message ? e.message : String(e) };
    }
    if (!address || !address.ok) {
      report.failed.push({ mixin: rewrite.mixin, method: rewrite.method, why: (address && address.why) || 'the client has no such method' });
      note('mixin ' + label + ': ' + ((address && address.why) || 'no such method'));
      continue;
    }
    let site = null;
    if (rewrite.form !== 'returnValue') {
      site = typeof seam.callSite === 'function' ? seam.callSite(rewrite) : { ok: false, why: 'this port does not swap call bindings' };
      if (!site || !site.ok) {
        const why = (site && site.why) || 'the call it names is not a binding this build can swap';
        report.unsupported.push({ mixin: rewrite.mixin, method: rewrite.method, kind: rewrite.kind, why });
        note('mixin ' + label + ': ' + why);
        continue;
      }
    }
    try {
      const verdict = seam.wrapAsMethod(address, rewrite, wrapped => {
        const viaReceiver = address.kind === 'static';
        return function () {
          const callArgs = Array.prototype.slice.call(arguments);
          const target = viaReceiver ? callArgs[0] : this;
          const args = viaReceiver ? callArgs.slice(1) : callArgs;
          const run = () => (typeof wrapped === 'function' ? wrapped.apply(this, callArgs) : address.call(target, args));
          if (rewrite.form === 'returnValue') {
            const value = run();
            try {
              return seam.invokeValue(rewrite, target, args, value);
            } catch (error) {
              recordHandlerError(report, seam, rewrite, error);
              return value;
            }
          }
          try {
            return seam.withCall(rewrite, site, target, args, run);
          } catch (error) {
            recordHandlerError(report, seam, rewrite, error);
            return run();
          }
        };
      });
      if (verdict && verdict.ok) {
        report.rewrites.push({ mixin: rewrite.mixin, target: rewrite.target, method: rewrite.method,
          form: rewrite.form, kind: rewrite.kind, where: address.where, call: rewrite.call });
      } else {
        report.failed.push({ mixin: rewrite.mixin, method: rewrite.method, why: (verdict && verdict.why) || 'the wrapper was not installed' });
      }
    } catch (e) {
      report.failed.push({ mixin: rewrite.mixin, method: rewrite.method, why: e && e.message ? e.message : String(e) });
    }
  }

  for (const injection of planned.injects) {
    if (!placed.has(injection.mixin)) continue;
    const label = injection.mixin + '.' + injection.handler.name;
    try {
      if (injection.isConstructor) {
        /* the bodies, not a method: the client has one per signature, and a
         * wildcard `<init>*` means all of them */
        const bodies = typeof seam.constructors === 'function'
          ? seam.constructors(injection)
          : { ok: false, why: 'this port does not reach constructors' };
        if (!bodies || !bodies.ok || !bodies.bodies.length) {
          const why = (bodies && bodies.why) || 'this build has no constructor body to wrap';
          report.failed.push({ mixin: injection.mixin, method: '<init>', why });
          note('mixin ' + label + ': ' + why);
          continue;
        }
        const wrapped = [];
        /* A construction can pass through both a body and the factory that calls
         * it, and the handler means "once, after it is built" — so the instance is
         * remembered and the second pass is a no-op. A `WeakSet` keeps that out of
         * the client's objects, where a marker property would be a field some
         * other reflection could see. */
        const built = new WeakSet();
        for (const body of bodies.bodies) {
          const verdict = seam.wrapConstructor(bodies.jsClass, body.name, original => function () {
            const callArgs = Array.prototype.slice.call(arguments);
            const out = original.apply(this, callArgs);
            /* a factory answers the object it made; a body answers nothing and was
             * handed the object as its first parameter */
            const instance = (out && typeof out === 'object') ? out : callArgs[0];
            if (!instance || typeof instance !== 'object' || built.has(instance)) return out;
            built.add(instance);
            const rest = callArgs.slice(1);
            const info = makeCallbackInfo(injection);
            try {
              invokeHandler(seam, injection, instance, rest, info);
            } catch (error) {
              recordHandlerError(report, seam, injection, error);
            }
            return out;
          });
          if (verdict && verdict.ok) wrapped.push(body.name);
          else report.failed.push({ mixin: injection.mixin, method: '<init>',
            why: (verdict && verdict.why) || 'the constructor body was not wrapped' });
        }
        /* A constructor that already ran cannot be wrapped back into existence.
         *
         * On the JVM a mixin is in place before the class is first loaded, so every
         * instance is built through it. Here the client is already running when the
         * mods are read — `Minecraft.init` has made the render manager and its two
         * `RenderPlayer`s long before any jar is fetched — so wrapping the body only
         * reaches objects built *after* the launch. The seam is asked for the
         * instances that already exist, and the handler runs on them once, which is
         * the same state the JVM would have produced. */
        let replayed = 0;
        if (wrapped.length && typeof seam.instances === 'function') {
          let found = [];
          try {
            found = seam.instances(bodies.jsClass) || [];
          } catch (error) {
            found = [];
            note('mixin ' + label + ': the objects already built could not be listed ('
              + (error && error.message ? error.message : error) + ')');
          }
          for (const instance of found) {
            if (!instance || typeof instance !== 'object' || built.has(instance)) continue;
            built.add(instance);
            try {
              invokeHandler(seam, injection, instance, [], makeCallbackInfo(injection));
              replayed++;
            } catch (error) {
              recordHandlerError(report, seam, injection, error);
            }
          }
        }
        if (wrapped.length) {
          report.applied.push({ mixin: injection.mixin, target: injection.target, method: '<init>',
            at: injection.at, where: wrapped.join(', '), replayed,
            /* the objects this caught up on are named in the panel: a mod whose
             * renderers predate the launch is otherwise indistinguishable from one
             * that never built them */
            existing: typeof seam.instances === 'function' ? replayed : null });
          if (replayed) {
            note('mixin ' + label + ': ' + replayed + ' object(s) of '
              + bodies.jsClass + ' already existed and were caught up');
          }
        }
        continue;
      }
      const address = seam.method(injection);
      if (!address || !address.ok) {
        report.failed.push({ mixin: injection.mixin, method: injection.method, why: (address && address.why) || 'the client has no such method' });
        note('mixin ' + label + ': ' + ((address && address.why) || 'no such method'));
        continue;
      }
      const verdict = seam.wrapAsMethod(address, injection, wrapped => {
        /* The wrapper replaces the client's own binding, so it is called the way
         * the *client* calls it, and the client has two calling conventions:
         *
         *   ``obj.$renderRightArm(player)``        a virtual method: `this` is the
         *                                          target, and the arguments start
         *                                          at zero
         *   ``nmcg_GuiIngame_renderGameOverlay($this, res, ticks)``
         *                                          a scope-level one: the receiver
         *                                          is the first parameter
         *
         * Getting this wrong is not subtle: the first version took `(target, args)`
         * and a two-argument method arrived with `args` being its first argument,
         * so a mod's HUD injection threw `args.concat is not a function` inside the
         * frame and took the game down on the title screen.
         */
        const viaReceiver = address.kind === 'static';
        return function () {
          const callArgs = Array.prototype.slice.call(arguments);
          const target = viaReceiver ? callArgs[0] : this;
          const args = viaReceiver ? callArgs.slice(1) : callArgs;
          /* a handler this client cannot run is passed over, not retried: see
           * `recordHandlerError` — the third failure switches it off */
          if (injection.standDownUntil && Date.now() < injection.standDownUntil) {
            if (typeof wrapped === 'function') return wrapped.apply(this, callArgs);
            return address.call(target, args);
          }
          /* fresh per call: a callback info that remembered the last frame's
           * `cancel()` would return early for ever after one cancelled frame */
          const info = makeCallbackInfo(injection);
          /* Mixin's `this` is the target object, so the handler is run against it:
           * a merged field is a property on that object, and a @Shadow field is
           * the client's own field. `info` carries the one thing the handler can
           * say back: cancel, or answer a return value. */
          /* A handler that throws is a handler whose frame does not finish. On the
           * JVM the exception would leave the injection and land in the client's own
           * render — which is a dead game in a browser — so here it is recorded, said
           * once, and the client's method runs as the client wrote it. A mod whose
           * overlay breaks disappears from the screen; the world does not. */
          /* The stack the handler starts with, so a handler that throws halfway
           * through a transform can be put back where it began. Without this the
           * leftover matrix is not the mod's problem alone: the client draws the
           * rest of the frame — the world, the player — through it. */
          const matrix = typeof seam.matrixDepth === 'function' ? seam.matrixDepth() : null;
          try {
            invokeHandler(seam, injection, target, args, info);
          } catch (error) {
            if (matrix !== null && typeof seam.unwindMatrix === 'function') {
              const undone = seam.unwindMatrix(matrix) || 0;
              if (undone) report.matrixRepairs = (report.matrixRepairs || 0) + undone;
            }
            recordHandlerError(report, seam, injection, error);
          }
          if (info.cancelled) return info.value;
          if (typeof wrapped === 'function') return wrapped.apply(this, callArgs);
          return address.call(target, args);
        };
      });
      if (verdict && verdict.ok) {
        report.applied.push({ mixin: injection.mixin, target: injection.target, method: injection.method, at: injection.at, where: address.where });
      } else {
        report.failed.push({ mixin: injection.mixin, method: injection.method, why: (verdict && verdict.why) || 'the wrapper was not installed' });
      }
    } catch (e) {
      report.failed.push({ mixin: injection.mixin, method: injection.method, why: e && e.message ? e.message : String(e) });
    }
  }
  return report;
}

/**
 * A handler that threw, said once per handler and counted.
 *
 * The first failure is the one worth naming — it carries the symbol and the reason
 * — and the count is what tells the menu whether a mod is broken or merely noisy.
 * Nothing here swallows a *suspension*: TeaVM's resumable throw is how a call hands
 * control back to the page, and it is re-thrown untouched.
 */
function recordHandlerError(report, seam, injection, error) {
  if (error && (error.pending === true || error.suspended === true)) throw error;
  const handler = injection.mixin + '.' + injection.handler.name;
  const why = error && error.message ? error.message : String(error);
  report.handlerErrors = report.handlerErrors || [];
  const known = report.handlerErrors.find(item => item.handler === handler && item.why === why);
  if (known) {
    known.calls += 1;
    /* A handler that throws every frame is not a mod with a bad frame, it is a mod
     * that cannot run on this client — and on this runtime each throw leaves the
     * client mid-state. Trying it again 60 times a second is how "the log says
     * stopped" becomes "the game freezes".
     *
     * So it is stood down for a while rather than retried at frame rate: ten
     * seconds off, then one more chance. A cause that fixes itself (the world is
     * still loading, the texture has not been uploaded yet) gets that chance; a
     * cause that does not (this client cannot run this handler at all) costs one
     * attempt every ten seconds instead of sixty a second. */
    if (known.calls >= 3) {
      known.calls = 1;
      known.cooldowns = (known.cooldowns || 0) + 1;
      injection.standDownUntil = Date.now() + 10000;
      if (seam && typeof seam.note === 'function') {
        seam.note('mixin ' + handler + ' stood down for 10s after throwing 3 times ('
          + why + '), so its injections are passed through for now');
      }
    }
    return;
  }
  report.handlerErrors.push({ handler, mixin: injection.mixin, target: injection.target,
    method: injection.method, why, calls: 1 });
  if (seam && typeof seam.note === 'function') {
    seam.note('mixin ' + handler + ' stopped: ' + why);
  }
}

/**
 * Run one handler, with the client's frame budget out of the way.
 *
 * A mixin handler runs *inside* one of the client's resumable functions, and the
 * client resumes those after yielding on its frame budget. Entered during a resume,
 * every client method the handler calls still sees `isResuming()` and pops a state
 * slot that belongs to the outer chain — TeaVM's answer to that is
 * `Invalid recorded state`, the frame is lost, and the game stops drawing. The seam
 * clears the thread's "resuming" mark for the duration of the handler and puts it
 * back afterwards, unless the handler itself suspended (a suspension that happened
 * inside belongs to the thread now, and overwriting it is the same bug again).
 *
 * A build with no such seam simply runs the handler the old way, so this cannot make
 * a mod stop working on a client that does not need it.
 */
function invokeHandler(seam, injection, target, args, info) {
  const call = () => seam.invoke(injection, target, args, info);
  if (typeof seam.withoutFrameBudget === 'function') return seam.withoutFrameBudget(call);
  return call();
}

/** `CallbackInfo` / `CallbackInfoReturnable`, as the handler sees it */
function makeCallbackInfo(injection) {
  const returns = !!injection.returnable;
  const info = {
    cancelled: false,
    value: undefined,
    returnable: returns,
    cancellable: !!injection.cancellable,
    cancel: function () {
      if (!this.cancellable) throw new Error('mixin: cancel() called on an injection that is not cancellable');
      this.cancelled = true;
    },
    isCancelled: function () { return !!this.cancelled; },
    isCancellable: function () { return !!this.cancellable; },
    setReturnValue: function (value) { this.value = value; this.cancelled = true; },
    getReturnValue: function () { return this.value; }
  };
  return info;
}

/**
 * What happened, in words the mod screen can show.
 *
 * The jargon here is Mixin's, not the reader's: "merged field" is a field added to
 * the client's class, a "shadow method" is one the mixin never ships and only calls
 * on the client, and "unsupported" is a step this launcher cannot reproduce. The
 * summary is read by someone deciding whether a mod is working, so it says the
 * plain thing and gives the first reason instead of only counting.
 */
function summary(report) {
  const parts = [];
  const many = (n, one, more) => n + ' ' + (n === 1 ? one : more);
  const clip = (text, max) => {
    const line = String(text === undefined || text === null ? '' : text).replace(/\s+/g, ' ').trim();
    return line.length > max ? line.slice(0, max - 1) + '…' : line;
  };
  const first = list => (list && list.length ? list[0] : null);
  if (report.fields.length) {
    parts.push(many(report.fields.length, 'field added to the client', 'fields added to the client'));
  }
  /* a method the mixin adds to the target, and one it only calls on the target:
   * both used to be counted as "shadow method", which is only the second */
  const mergedCount = (report.merged || []).length;
  const shadowCount = (report.shadowMethods || []).length
    || (mergedCount ? 0 : report.shadows.length);
  if (mergedCount) {
    parts.push(many(mergedCount, 'method added to the client', 'methods added to the client'));
  }
  if (shadowCount) {
    parts.push(many(shadowCount, 'client method it only calls', 'client methods it only calls'));
  }
  if (report.fieldShadows.length) {
    parts.push(many(report.fieldShadows.length, 'client field it reads', 'client fields it reads'));
  }
  if (report.missingTargets.length) {
    const one = first(report.missingTargets);
    parts.push(many(report.missingTargets.length, 'mixin', 'mixins') + ' for classes this build does not have'
      + (one && one.target ? ' (e.g. ' + clip(one.target, 60) + ')' : ''));
  }
  if (report.applied.length) {
    parts.push(many(report.applied.length, 'injection placed', 'injections placed'));
  }
  if (report.rewrites.length) {
    parts.push(many(report.rewrites.length, 'call rewritten', 'calls rewritten'));
  }
  if (report.failed.length) {
    const one = first(report.failed);
    parts.push(many(report.failed.length, 'injection could not be placed', 'injections could not be placed')
      + (one ? ' (' + clip(one.why, 140) + ')' : ''));
  }
  if (report.unsupported.length) {
    const one = first(report.unsupported);
    /* the reason already starts with the injector's own name, so it is not said
     * twice ("@Redirect: @Redirect at ...") */
    const label = one && one.kind ? String(one.kind) : 'unsupported';
    const why = one ? clip(one.why, 140) : '';
    const reason = why.toLowerCase().indexOf(label.toLowerCase()) === 0
      ? why : (one && one.kind ? label + ': ' + why : why);
    parts.push(many(report.unsupported.length, 'step this launcher cannot do', 'steps this launcher cannot do')
      + (reason ? ' (' + reason + (report.unsupported.length > 1 ? '; and others like it' : '') + ')' : ''));
  }
  /* A handler that threw while running is the one state that looks identical to a
   * working mod from the outside: the injection is placed, the client runs, and
   * only the handler's own work is missing. Name it here, with the symbol. */
  if (report.handlerErrors && report.handlerErrors.length) {
    const one = report.handlerErrors[0];
    const off = report.handlerErrors.filter(item => item.cooldowns).length;
    parts.push(many(report.handlerErrors.length, 'handler', 'handlers')
      + ' stopped (' + one.handler + ': ' + clip(one.why, 120) + ')'
      + (off ? ', ' + off + ' stood down briefly after throwing again' : ''));
  }
  /* A handler that threw inside a transform leaves the client's matrix stack
   * deeper than it found it; those pushes are popped so the rest of the frame is
   * not drawn through the mod's leftover transform. Saying the count matters:
   * without it the screen looks broken for a reason the report does not mention. */
  if (report.matrixRepairs) {
    parts.push(report.matrixRepairs + ' leftover transform'
      + (report.matrixRepairs === 1 ? '' : 's') + ' popped off the matrix stack');
  }
  return parts.join(', ') || 'nothing to apply';
}

module.exports = {
  plan,
  apply,
  summary,
  makeCallbackInfo,
  resolveSpec,
  atOf,
  parseQualified,
  EDGES,
  MIXIN_ANNOTATION,
  SHADOW_ANNOTATION,
  INJECT_ANNOTATION,
  AT_ANNOTATION
};
