/* Method-level hooks: the whole method, replaced or surrounded.
 *
 * A call-site splice edits the text of one call before the client runs. This is the other half:
 * `@Inject` at `HEAD` or `RETURN`, and `@Overwrite`, address the *method*, and there is no text
 * to edit — but there is something better. A TeaVM bundle calls a method by looking its alias up
 * on the object (`this[a3]`), so replacing that property replaces every call to it, however it
 * was compiled, with no dispatcher and no per-call cost beyond the wrapper that was asked for.
 *
 *   const verdict = verdict(handler, names);          // which alias, which property, which mode
 *   install({ global, target, wrapperFor: wrapper(handler, shape, body, target) });
 *
 * The wrapper is installed once the client is up, and the original is kept so the handler can
 * call through. Three contracts live here, all decided by shape.js:
 *
 *   @Inject at HEAD      handler runs first, then the body; cancelling skips the body
 *   @Inject at RETURN    the body runs, then the handler, which sees the value in a
 *                        CallbackInfoReturnable if it asks for one
 *   @Overwrite           the handler *is* the body
 *
 * Every wrapper has the same JavaScript shape as the method it replaces — the same `this`, the
 * same arguments, the same return — so nothing above it can tell the difference.
 */

const { paramsOf, callShape, callbackInfo, defaultOf, returnOf, modifyReturnShape,
  CALLBACK_INFO, CALLBACK_RETURNABLE, OPERATION } = require('./shape');

/* the annotation points that address a method rather than a call inside it */
const METHOD_POINTS = new Set(['HEAD', 'RETURN', 'TAIL']);

const INSTANCE = 'instance';
const STATIC = 'static';

/** the return type of the method a target descriptor describes */
const returnTypeOf = target => returnOf({ callee: `x${target.desc}` });

/**
 * Which property of which class object a handler is talking about.
 *
 * The mixin says the target class (`@Mixin(InGameHud.class)`) and the method (`method =
 * "renderFood"`, or `"renderFood(F)V"`). The name table says the alias of the class and the
 * property of the method, keyed by descriptor. An `@Overwrite` has no `method =`: its handler is
 * named after the target and copies its signature (with the instance optionally in front), so
 * its own name and descriptor say the same thing.
 *
 * The name table is keyed by *descriptor*, not by class: TeaVM gives one JavaScript name to
 * `tick()V` for the whole program, so the table cannot say which class declares which method.
 * `ServerPlayer.tick` and `Minecraft.tick` are two different methods with one entry between them,
 * and a name like `tick` occurs in dozens of unrelated classes.
 *
 * So this answers with **every** candidate the name could mean — class by class, descriptor by
 * descriptor — and the choice between them is made where it can be made: at install time, on the
 * class object the client actually emitted. Mixin's own rule is the same one: `method = "tick"`
 * without a descriptor injects into every matching method of the target class, and a method the
 * class does not have is simply not one of them.
 *
 * Returns `{ ok, targets: [{ owner, alias, key, kind, desc }] }` or `{ ok: false, why }`.
 */
function resolve(handler, names) {
  if (!names || !names.classes) return { ok: false, why: 'there is no name table to ask' };
  const instanceTable = names.instanceMethods || {};
  const staticTable = names.staticMethods || {};

  const owners = (handler.targets || []).slice();
  if (!owners.length) return { ok: false, why: 'the mixin names no target class' };

  const written = String(handler.methodRef || handler.target || '').trim();
  /* `render`, `render(F)V`, and also the whole `create(Lfoo;)Lbar;` a MixinExtras target
   * sometimes writes: the descriptor includes its return type, and a name table is keyed that way */
  const named = /^([^(\s]+)\s*(\([^)]*\)[^\s]*)?$/.exec(written);
  if (!named) return { ok: false, why: `cannot read the target method from "${written}"` };
  const name = named[1];

  /* the descriptors this handler will accept for the name it gave */
  const wanted = [];
  if (named[2]) wanted.push(named[2]);
  if (handler.injector === 'Overwrite' && handler.desc) {
    const ret = handler.desc.slice(handler.desc.lastIndexOf(')') + 1);
    const params = paramsOf(handler.desc);
    wanted.push(handler.desc);
    if (params.length) wanted.push('(' + params.slice(1).join('') + ')' + ret);
  }
  const fits = descriptor => !wanted.length || wanted.includes(descriptor);

  /* The handler's own signature is the second half of the answer the table cannot give: it says
   * how many arguments the method hands it, and whether it can take a value back. `tick` in a real
   * table is dozens of unrelated methods; `tick` with a handler that takes nothing and asks for no
   * value is `tick()V`. Without this, one AppleSkin handler resolved to 113 candidates and the
   * page reported 1,134 pending hooks for ten handlers.
   *
   * Mixin's rule, and this one: the handler receives the method's arguments in order and may stop
   * early, so a candidate must take *at least* as many as the handler declares. Exact matches are
   * preferred; if there are none, the longer ones are still candidates (a handler may ignore
   * arguments it does not name). */
  const declared = paramsOf(String(handler.desc || '()V')).slice(1);
  const given = declared.filter(p => p !== CALLBACK_INFO && p !== CALLBACK_RETURNABLE && p !== OPERATION);
  const returnable = declared.includes(CALLBACK_RETURNABLE);
  const arityOf = desc => paramsOf(desc).length;
  const returnsOf = desc => desc.slice(desc.lastIndexOf(')') + 1);
  /* a CallbackInfoReturnable only makes sense on something that returns; an @Overwrite is the
   * method and is matched by its own descriptor already */
  const returnFits = desc => {
    if (handler.injector === 'Overwrite' || handler.injector === 'ModifyReturnValue') return true;
    return !returnable || returnsOf(desc) !== 'V';
  };
  const candidates = [];
  const seen = new Set();
  let present = 0;
  const collect = (accept) => {
    for (const dotted of owners) {
      const alias = names.classes[dotted];
      if (!alias) continue;
      present++;
      for (const key of Object.keys(instanceTable)) {
        if (!key.startsWith(name + '(')) continue;
        const desc = key.slice(name.length);
        if (!fits(desc) || !returnFits(desc) || !accept(arityOf(desc))) continue;
        const id = `${alias}.${instanceTable[key]}`;
        if (seen.has(id)) continue;
        seen.add(id);
        candidates.push({ owner: dotted, alias, key: instanceTable[key], kind: INSTANCE, desc });
      }
      for (const key of Object.keys(staticTable)) {
        const at = key.indexOf('#');
        if (at < 0) continue;
        const desc = key.slice(at + 1);
        if (!desc.startsWith(name + '(')) continue;
        const bare = desc.slice(name.length);
        if (!fits(bare) || !returnFits(bare) || !accept(arityOf(bare))) continue;
        const id = `${alias}.${staticTable[key]}`;
        if (seen.has(id)) continue;
        seen.add(id);
        candidates.push({ owner: dotted, alias, key: staticTable[key], kind: STATIC, desc: bare });
      }
    }
  };
  collect(arity => arity === given.length);
  if (!candidates.length) collect(arity => arity >= given.length);

  const targets = candidates;
  if (targets.length) return { ok: true, targets, name, owners };

  /* no target class of this mixin is in the client at all: that is not a refused hook, it is a
   * mixin for a mod that is not installed — Mixin itself skips those without a word */
  if (!present) return { ok: false, absent: true, why: `${owners.join(', ')} is not in this client` };

  const known = Object.keys(instanceTable).some(k => k.startsWith(name + '(')) ||
    Object.keys(staticTable).some(k => k.includes(`#${name}(`));
  return {
    ok: false,
    why: known
      ? `${owners.join(', ')}.${name} has no overload matching ${wanted.join(' or ')}`
      : `${owners.join(', ')}.${name} is not in the name table`
  };
}

/**
 * How a handler's parameters line up with the method it patches.
 *
 * A method offers exactly what a call site offers — its instance (unless it is static), then its
 * arguments — so the same rule applies, including "a handler may ask for fewer". At RETURN the
 * value the method computed is offered to a `CallbackInfoReturnable`, which is where Mixin puts
 * it too.
 */
function shapeOf(handler, target) {
  const args = paramsOf(target.desc);
  const self = target.kind === STATIC ? null : `L${String(target.owner).replace(/\./g, '/')};`;
  const shape = callShape(handler.desc, args.length, { self, args });
  if (shape.reason) return shape;
  if (handler.injector === 'Overwrite') {
    /* an overwrite is the method itself: same arguments, no callback, its own return value */
    if (shape.mode !== 'wrap' || shape.wantsOperation) {
      return { reason: 'an @Overwrite takes the method\'s own arguments and returns its value, with no Operation and no CallbackInfo' };
    }
    return { ...shape, mode: 'overwrite' };
  }
  return shape;
}

/**
 * The wrapper for one handler.
 *
 * Returns a function of the original method: given it, the wrapper that replaces it. The
 * original never escapes into module scope, so two hooks on one method, or a page rebuilt from
 * the same module, cannot capture each other's copy.
 */
/* Every handler runs inside the client's own loop, and a handler that throws there takes the
 * client with it: the exception surfaces inside a frame — the HUD drawing, a world tick — which is
 * a crash report and a black screen for the person playing, with the mod's name nowhere on it.
 *
 * Reported exactly that way: loading a world crashed the client with a few lines of general advice.
 * Loading a world is also *when* most of these handlers first run, because TeaVM emits the HUD class
 * when the game first needs it. So a handler is wrapped: if it throws, the throw is written down once
 * by mixin and method, said once in the console, and the client carries on as if the hook had done
 * nothing. A mod that is broken should be a line in a report, not a crash.
 */
const failures = [];

function guard(label, handler) {
  let reported = false;
  return (...args) => {
    try {
      return handler(...args);
    } catch (e) {
      const message = e && e.message ? e.message : String(e);
      const entry = { label, message, stack: String((e && e.stack) || '').split('\n').slice(0, 4).join('\n') };
      failures.push(entry);
      if (!reported) {
        reported = true;
        try {
          if (typeof console !== 'undefined' && console.error) {
            console.error('[fabricjs] ' + label + ' threw, and the client carried on: ' + message);
          }
        } catch (_) { /* nowhere to say it */ }
      }
      return undefined;
    }
  };
}

/**
 * Nothing a wrapper does may reach the client.
 *
 * The handler has its own guard above, but a wrapper is code too: a shape that does not fit the
 * arguments the client actually passes, a `defaultOf` on a descriptor nothing matched. A throw from
 * there lands in the client's frame just the same — inside the HUD draw, inside a world tick — and
 * that is a crash and a black screen, not a paragraph in a report. So the installed property is the
 * safe one: if the wrapper falls over the original method still answers, exactly as if no hook had
 * been installed, and the failure is written down once by class and method.
 */
function shield(replacement, original, label) {
  let reported = false;
  function shielded(...args) {
    try {
      return replacement.apply(this, args);
    } catch (e) {
      const message = e && e.message ? e.message : String(e);
      failures.push({ label, message, stack: String((e && e.stack) || '').split('\n').slice(0, 4).join('\n') });
      if (!reported) {
        reported = true;
        try {
          if (typeof console !== 'undefined' && console.error) {
            console.error('[fabricjs] the hook on ' + label + ' broke, and the method ran unhooked: ' + message);
          }
        } catch (_) { /* nowhere to say it */ }
      }
      return original.apply(this, args);
    }
  }
  shielded.$original = original;
  shielded.$shielded = true;
  return shielded;
}

function wrapper(handler, shape, body, target) {
  const returnType = returnTypeOf(target);
  const label = (handler && (handler.mixin || handler.mod) ? (handler.mixin || handler.mod) : 'mixin')
    + '.' + (handler && (handler.method || handler.name) ? (handler.method || handler.name) : 'handler');
  const safeBody = guard(label, body);
  const picksOf = offered => (shape.picks || offered.map((_, i) => i)).map(i => offered[i]);

  if (shape.mode === 'modifyReturn') {
    /* the body runs, and what the handler answers is what the method answers */
    return original => function (...args) {
      const value = original.apply(this, args);
      const answered = safeBody(...(shape.takesSelf ? [this, this, value] : [this, value]));
      /* a handler that threw changed nothing; the method's own answer stands */
      return answered === undefined ? value : answered;
    };
  }

  if (shape.mode === 'overwrite') {
    return original => function (...args) {
      const offered = target.kind === STATIC ? args : [this, ...args];
      const answered = safeBody(...picksOf(offered));
      /* @Overwrite has no original to fall back to; answering what the type answers by default
         keeps the client running, and the failure is in the report by name */
      return answered === undefined ? defaultOf(returnType) : answered;
    };
  }

  if (!shape.wantsCallback) {
    throw new Error('a method-level @Inject needs a CallbackInfo to be told what to do');
  }
  const returnable = shape.wantsCallback === 'returnable';
  const atReturn = String(handler.at || '').toUpperCase() !== 'HEAD';
  if (returnable && returnType === 'V') {
    throw new Error('a CallbackInfoReturnable needs a method that returns something, and this one is void');
  }
  if (!returnable && returnType !== 'V' && !atReturn) {
    throw new Error(`a CallbackInfo can only cancel a void method, and this one returns ${returnType}`);
  }

  if (!atReturn) {
    /* HEAD: the handler runs first and may cancel the body */
    return original => function (...args) {
      const offered = target.kind === STATIC ? args : [this, ...args];
      const ci = callbackInfo(returnable);
      safeBody(...picksOf(offered), ci);
      if (ci.isCancelled()) return returnable && ci.value !== undefined ? ci.value : defaultOf(returnType);
      return original.apply(this, args);
    };
  }

  /* RETURN / TAIL: the body runs, then the handler sees the value it computed */
  return original => function (...args) {
    const value = original.apply(this, args);
    const offered = target.kind === STATIC ? args : [this, ...args];
    const ci = callbackInfo(returnable);
    ci.value = value;
    safeBody(...picksOf(offered), ci);
    /* Mixin ignores setReturnValue at RETURN; honouring it is the only thing a handler that
     * asked for a Returnable can do with the value here, and doing it is visible in the report */
    if (returnable && ci.cancelled) return ci.value;
    return value;
  };
}

/**
 * Install a method hook.
 *
 * `wrapperFor(original)` returns the function that replaces the method. Returns
 * `{ ok, target, remove() }` — a hook has to be removable, or a page cannot be rebuilt.
 */
function install(options) {
  const { global, target } = options;
  const holder = target.kind === STATIC
    ? global[target.alias]
    : global[target.alias] && global[target.alias].prototype;
  /* the class object is not there *yet*: TeaVM defines a class's JavaScript only when the game
   * first touches it, so a hook on a class the client has not reached is due later, not lost —
   * page.js parks these and asks again, and only says so when it stays absent */
  if (!holder) return { ok: false, missing: 'class', why: `the client has not emitted ${target.alias} yet` };

  const original = holder[target.key];
  if (typeof original !== 'function') {
    return { ok: false, missing: 'method', why: `${target.alias} has no ${target.key} to hook (the table said it would)` };
  }
  const replacement = options.wrapperFor(original, target);
  if (typeof replacement !== 'function') return { ok: false, why: 'the wrapper is not a function' };

  const installed = shield(replacement, original, `${target.owner || target.alias}.${target.key}`);
  holder[target.key] = installed;
  return {
    ok: true,
    target,
    remove() {
      if (holder[target.key] !== installed) {
        throw new Error(`fabricjs: ${target.alias}.${target.key} was replaced under this hook; not restoring over it`);
      }
      holder[target.key] = original;
    }
  };
}

/**
 * The verdict a report asks for: can this handler be wrapped around the method it names?
 *
 * The same function boot() uses, so a report cannot promise a hook the page would refuse.
 */
function verdict(handler, names) {
  if (handler.injector === 'Overwrite') {
    /* still has to be found in the table, which the lookup below does */
  } else if (handler.injector === 'ModifyReturnValue') {
    /* method-level, like an @Inject at RETURN, but the value is a parameter and a return */
  } else if (handler.injector !== 'Inject') {
    return { ok: false, why: `@${handler.injector} is not a method-level hook` };
  } else if (!METHOD_POINTS.has(String(handler.at || '').toUpperCase())) {
    return { ok: false, why: `injects at ${handler.at || '(no point)'}, which is not HEAD or RETURN` };
  }

  const found = resolve(handler, names);
  if (!found.ok) return { ok: false, absent: found.absent, why: found.why };

  /* one handler, every method the name can mean on the class: each gets its own shape, because a
   * shape depends on the descriptor (a `void` overload can be cancelled, one that returns cannot) */
  const viable = [];
  const reasons = [];
  for (const target of found.targets) {
    if (handler.injector === 'ModifyReturnValue') {
      const shape = modifyReturnShape(handler.desc, returnTypeOf(target));
      if (shape.reason) { reasons.push(shape.reason); continue; }
      viable.push({ target, shape, mode: 'modifyReturn' });
      continue;
    }

    const shape = shapeOf(handler, target);
    if (shape.reason) { reasons.push(shape.reason); continue; }

    const returnType = returnTypeOf(target);
    const returnable = shape.wantsCallback === 'returnable';
    const atReturn = String(handler.at || '').toUpperCase() !== 'HEAD';
    if (shape.mode !== 'overwrite') {
      if (!shape.wantsCallback) { reasons.push('a method-level @Inject needs a CallbackInfo, and this handler takes none'); continue; }
      if (returnable && returnType === 'V') { reasons.push('a CallbackInfoReturnable needs a method that returns something, and this one is void'); continue; }
      if (!returnable && returnType !== 'V' && !atReturn) { reasons.push(`a CallbackInfo can only cancel a void method, and this one returns ${returnType}`); continue; }
    }
    viable.push({ target, shape, mode: shape.mode === 'overwrite' ? 'overwrite' : (atReturn ? 'return' : 'head') });
  }

  if (!viable.length) return { ok: false, why: reasons[0] || 'no overload of the name can be wrapped' };

  const first = viable[0];
  const label = `${first.target.owner}.${String(handler.methodRef || handler.target).trim()}`;
  const more = viable.length > 1 ? ` and ${viable.length - 1} more overload(s) of the same name` : '';
  return {
    ok: true,
    targets: viable,
    /* what the first one is, kept on the verdict so a report can name it without unpacking */
    target: first.target,
    shape: first.shape,
    mode: first.mode,
    why: `wraps ${label} via ${first.target.alias}.${first.target.key} (${found.targets.length} candidate(s), ${viable.length} wrappable)${more}`
  };
}

module.exports = {
  failures,
  resolve, shapeOf, wrapper, shield, install, verdict, METHOD_POINTS, INSTANCE, STATIC
};
