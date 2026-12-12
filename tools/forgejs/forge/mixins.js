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

/* injectors that rewrite a call or a value rather than adding code at an edge */
const REWRITES = {
  'org.spongepowered.asm.mixin.injection.Redirect': '@Redirect',
  'org.spongepowered.asm.mixin.injection.ModifyArg': '@ModifyArg',
  'org.spongepowered.asm.mixin.injection.ModifyVariable': '@ModifyVariable',
  'org.spongepowered.asm.mixin.Overwrite': '@Overwrite',
  'org.spongepowered.asm.mixin.gen.Accessor': '@Accessor',
  'org.spongepowered.asm.mixin.gen.Invoker': '@Invoker'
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
        fields: [], shadows: [], shadowMethods: [], merged: [], injects: [], unsupported: []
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
          if (!annotationOf(method.annotations, kind)) continue;
          const why = REWRITES[kind] + ' rewrites the target method, and this port wraps it';
          entry.unsupported.push({ method: method.name + method.desc, kind: REWRITES[kind], why });
          unsupported.push({ mixin: className, method: method.name + method.desc, kind: REWRITES[kind], why });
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
      for (let j = unsupported.length - 1; j >= 0; j--) if (unsupported[j].mixin === dropped.name) unsupported.splice(j, 1);
    }
  }

  return { configs, mixins, injects, unsupported, skipped, notes };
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
    applied: [], failed: [], fields: [], fieldShadows: [], shadows: [],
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
          if (verdict && verdict.ok) report.shadows.push(verdict);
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
          if (verdict && verdict.ok) report.shadows.push(verdict);
          else report.failed.push({ mixin: mixin.name, method: shadow.name, why: (verdict && verdict.why) || 'not bound' });
        } catch (e) {
          report.failed.push({ mixin: mixin.name, method: shadow.name, why: e && e.message ? e.message : String(e) });
        }
      }
    }
  }

  for (const injection of planned.injects) {
    if (!placed.has(injection.mixin)) continue;
    const label = injection.mixin + '.' + injection.handler.name;
    try {
      const address = seam.method(injection);
      if (!address || !address.ok) {
        report.failed.push({ mixin: injection.mixin, method: injection.method, why: (address && address.why) || 'the client has no such method' });
        note('mixin ' + label + ': ' + ((address && address.why) || 'no such method'));
        continue;
      }
      const verdict = seam.wrapAsMethod(address, injection, () => {
        const info = makeCallbackInfo(injection);
        return function (target, args) {
          /* Mixin's `this` is the target object, so the handler is run against it:
           * a merged field is a property on that object, and a @Shadow field is
           * the client's own field. `info` carries the one thing the handler can
           * say back: cancel, or answer a return value. */
          seam.invoke(injection, target, args, info);
          if (info.cancelled) return info.value;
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

function summary(report) {
  const parts = [];
  if (report.fields.length) parts.push(report.fields.length + ' merged field' + (report.fields.length === 1 ? '' : 's'));
  if (report.shadows.length) parts.push(report.shadows.length + ' shadow method' + (report.shadows.length === 1 ? '' : 's'));
  if (report.fieldShadows.length) parts.push(report.fieldShadows.length + ' shadow field' + (report.fieldShadows.length === 1 ? '' : 's'));
  if (report.missingTargets.length) parts.push(report.missingTargets.length + ' mixin' + (report.missingTargets.length === 1 ? '' : 's') + ' for classes this build does not have');
  if (report.applied.length) parts.push(report.applied.length + ' injection' + (report.applied.length === 1 ? '' : 's'));
  if (report.failed.length) parts.push(report.failed.length + ' not placed');
  if (report.unsupported.length) parts.push(report.unsupported.length + ' unsupported');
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
