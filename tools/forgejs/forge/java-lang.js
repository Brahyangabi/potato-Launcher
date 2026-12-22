/* `java.lang.Class`, `java.lang.reflect` and `java.lang.invoke`, as far as a mod uses them.
 *
 * A mod reaches for reflection to find out what it is running inside. The pattern
 * is always the same three lines:
 *
 *   try { Class<?> c = Class.forName("some.optional.Integration", false, loader); ... }
 *   catch (ClassNotFoundException e) { /* that integration is not here *\/ }
 *
 *   Method m = c.getMethod("getVersion");
 *   MethodHandle h = MethodHandles.lookup().unreflect(m);
 *   String version = (String) h.invokeExact();
 *
 * None of that is specific to one mod: it is how a jar asks whether a library, a
 * loader, or a version of the game is present without linking against it. On the
 * JVM the answer comes from the class loader; here it comes from the three places
 * a class can actually live — the jar itself, the client's own compiled classes,
 * and the API this port implements (Forge, and the JDK below).
 *
 * The important half is `Class.forName` *failing* the way Java fails: throwing
 * `ClassNotFoundException`, so the jar's own `catch` runs. That is why
 * `jvm/interp.js` reads exception tables; a guard whose exception cannot be caught
 * is a guard that turns "optional integration missing" into "mod broken".
 *
 * A handle is data — `{ owner, name, desc, kind }` — and `invokeExact` is one call
 * through the same seam every other call takes, so a reflected client method
 * suspends no differently from a direct one.
 */

/** the supertypes a `catch` in a jar may name, for exception matching */
const PARENTS = {
  'java.net.MalformedURLException': 'java.io.IOException',
  'java.io.IOException': 'java.lang.Exception',
  'java.io.FileNotFoundException': 'java.io.IOException',
  'java.util.InputMismatchException': 'java.util.NoSuchElementException',
  'java.util.NoSuchElementException': 'java.lang.RuntimeException',
  'net.minecraftforge.fml.relauncher.FMLSecurityManager$ExitTrappedException': 'java.lang.SecurityException',
  'java.lang.SecurityException': 'java.lang.RuntimeException',
  'java.util.EmptyStackException': 'java.lang.RuntimeException',
  'net.minecraftforge.fml.common.EnhancedRuntimeException': 'java.lang.RuntimeException',
  'net.minecraftforge.fml.common.LoaderException': 'net.minecraftforge.fml.common.EnhancedRuntimeException',
  'net.minecraftforge.fml.common.LoaderExceptionModCrash': 'net.minecraftforge.fml.common.LoaderException',
  'net.minecraftforge.fml.common.network.FMLNetworkException': 'java.lang.RuntimeException',
  'net.minecraftforge.fml.common.versioning.InvalidVersionSpecificationException': 'java.lang.Exception',
  'net.minecraftforge.fml.common.versioning.DependencyParser$DependencyParserException': 'net.minecraftforge.fml.common.LoaderException',
  'java.lang.ClassNotFoundException': 'java.lang.ReflectiveOperationException',
  'java.lang.NoSuchMethodException': 'java.lang.ReflectiveOperationException',
  'java.lang.NoSuchFieldException': 'java.lang.ReflectiveOperationException',
  'java.lang.IllegalAccessException': 'java.lang.ReflectiveOperationException',
  'java.lang.InstantiationException': 'java.lang.ReflectiveOperationException',
  'java.lang.reflect.InvocationTargetException': 'java.lang.ReflectiveOperationException',
  'java.lang.ReflectiveOperationException': 'java.lang.Exception',
  'java.lang.RuntimeException': 'java.lang.Exception',
  'java.util.regex.PatternSyntaxException': 'java.lang.IllegalArgumentException',
  'java.lang.IllegalArgumentException': 'java.lang.RuntimeException',
  'java.lang.IllegalStateException': 'java.lang.RuntimeException',
  'javax.vecmath.SingularMatrixException': 'java.lang.RuntimeException',
  'java.lang.NullPointerException': 'java.lang.RuntimeException',
  'java.lang.Exception': 'java.lang.Throwable',
  'java.lang.Error': 'java.lang.Throwable'
};

/**
 * A java exception raised by this port rather than by jar bytecode.
 *
 * It is a JS `Error` so it has a stack when something goes wrong badly, and it
 * carries `$throwable` so the interpreter can match it against a `catch` type the
 * way it matches an `athrow`ed object.
 */
class JavaThrowable extends Error {
  constructor(type, message) {
    super(message === undefined ? String(type) : String(message));
    this.$throwable = String(type);
    this.$javaMessage = message === undefined ? null : String(message);
  }
}

const dotted = name => String(name || '').replace(/\//g, '.');

/** `[Class, Class]` (or one Class, or nothing) -> `(Lx;Lx;)`-style descriptor */
function descOfTypes(types) {
  const list = [].concat(types === undefined || types === null ? [] : types);
  if (!list.length) return '()';
  return '(' + list.map(type => {
    const name = type && type.$class ? dotted(type.$class) : dotted(type);
    const primitive = { int: 'I', long: 'J', float: 'F', double: 'D', boolean: 'Z', byte: 'B', char: 'C', short: 'S', void: 'V' };
    if (primitive[name]) return primitive[name];
    if (name === 'java.lang.String') return 'Ljava/lang/String;';
    if (name === 'java.lang.Object') return 'Ljava/lang/Object;';
    if (name === 'java.lang.Class') return 'Ljava/lang/Class;';
    return 'L' + name.replace(/\./g, '/') + ';';
  }).join('') + ')';
}

function createJavaLang(opts = {}) {
  /* can this name be found at all: jar, client, Forge API, JDK */
  const hasClass = typeof opts.hasClass === 'function' ? opts.hasClass : () => false;
  /* one call through the ordinary seam, for `MethodHandle.invokeExact` */
  const call = typeof opts.call === 'function' ? opts.call : null;
  /* allocate through the ordinary path, for `Class.newInstance`/constructor handles */
  const construct = typeof opts.construct === 'function' ? opts.construct : null;
  /* a field read/write, for `findGetter`/`findSetter` */
  const readField = typeof opts.readField === 'function' ? opts.readField : null;
  const writeField = typeof opts.writeField === 'function' ? opts.writeField : null;
  const isInstance = typeof opts.isInstance === 'function' ? opts.isInstance : null;
  const enumConstants = typeof opts.enumConstants === 'function' ? opts.enumConstants : null;

  const token = name => ({ $class: dotted(name) });
  const classOfToken = value => {
    if (!value) return null;
    if (typeof value === 'string') return dotted(value);
    if (value.$class) return dotted(value.$class);
    if (value.$javaClass) return dotted(value.$javaClass);
    return null;
  };

  const notFound = name => new JavaThrowable('java.lang.ClassNotFoundException', dotted(name));

  /* ---------- java.lang.Class ---------- */

  function classMethod(spec, self, args) {
    const name = classOfToken(self);
    switch (spec.name) {
      case 'getName': case 'getTypeName': return name;
      case 'getCanonicalName':
        return /^\d/.test(name) ? null : name;
      case 'getSimpleName': return name.split('.').pop().replace(/\$.*$/, '');
      case 'getPackageName': return name.indexOf('.') < 0 ? '' : name.slice(0, name.lastIndexOf('.'));
      case 'toString': return (name === 'int' || name === 'long' ? '' : 'class ') + name;
      case 'getClassLoader': return { $classLoader: true, $loading: name };
      case 'getClass': return token('java.lang.Class');
      case 'isInterface': return false;
      case 'isArray': return false;
      case 'isPrimitive': return /^(int|long|float|double|boolean|byte|char|short|void)$/.test(name);
      case 'isEnum': {
        if (enumConstants && enumConstants(name)) return true;
        return false;
      }
      case 'isAnnotation': return false;
      case 'isInstance':
        return isInstance ? !!isInstance(args[0], name) : false;
      case 'isAssignableFrom': {
        const other = classOfToken(args[0]);
        return other === name || other === 'java.lang.Object';
      }
      case 'cast': return args[0];
      case 'getSuperclass': return token('java.lang.Object');
      case 'getInterfaces': return [];
      case 'getDeclaredClasses': return [];
      case 'getEnumConstants': {
        if (!enumConstants) return null;
        const values = enumConstants(name);
        return Array.isArray(values) ? values.slice() : null;
      }
      case 'getComponentType': return null;
      case 'newInstance': {
        if (!construct) throw new JavaThrowable('java.lang.InstantiationException', name);
        return construct(name, '()V', []);
      }
      case 'getMethod': case 'getDeclaredMethod': {
        const method = String(args[0]);
        const desc = descOfTypes(args[1]) + 'V';
        /* the return type is not in the request, so the handle resolves by name and
         * the descriptor only carries the parameters; `unreflect` then calls it */
        return { $reflection: 'method', owner: name, name: method, desc, static: null };
      }
      case 'getConstructor': {
        return { $reflection: 'constructor', owner: name, desc: descOfTypes(args[0]) + 'V' };
      }
      case 'getField': case 'getDeclaredField':
        return { $reflection: 'field', owner: name, names: [String(args[0])], desc: '' };
      case 'getFields': case 'getDeclaredFields': case 'getMethods': case 'getConstructors':
        return [];
      case 'getResource': case 'getResourceAsStream':
        return null;
      default:
        return { $unhandled: true };
    }
  }

  /* ---------- java.lang.invoke ---------- */

  const handle = spec => ({ $handle: Object.assign({}, spec) });

  function invokeHandle(self, args) {
    const h = self && self.$handle;
    if (!h) throw new JavaThrowable('java.lang.IllegalStateException', 'not a method handle');
    const list = [].concat(args || []);
    if (h.ctor) {
      if (!construct) throw new JavaThrowable('java.lang.IllegalAccessException', h.owner);
      return construct(h.owner, h.desc || '()V', list);
    }
    if (h.field) {
      if (h.set) {
        if (!writeField) throw new JavaThrowable('java.lang.IllegalAccessException', h.owner + '.' + h.field);
        writeField(h.owner, list[0], h.field, list[1]);
        return undefined;
      }
      if (!readField) throw new JavaThrowable('java.lang.IllegalAccessException', h.owner + '.' + h.field);
      return readField(h.owner, list[0], h.field);
    }
    if (!call) throw new JavaThrowable('java.lang.IllegalStateException', 'no call seam');
    const isStatic = h.kind === 'static';
    const receiver = h.bound !== undefined ? h.bound : (isStatic ? undefined : list.shift());
    return call({
      kind: isStatic ? 'invokestatic' : 'invokevirtual',
      owner: h.owner, name: h.name, desc: h.desc || '', args: list, receiver
    });
  }

  function lookupMethod(spec, self, args) {
    switch (spec.name) {
      case 'unreflect': {
        const method = args[0] || {};
        const owner = dotted(method.owner || '');
        const isStatic = method.static === true;
        return handle({ owner, name: String(method.name || ''), desc: String(method.desc || ''), kind: isStatic ? 'static' : 'virtual' });
      }
      case 'unreflectConstructor': {
        const ctor = args[0] || {};
        return handle({ owner: dotted(ctor.owner || ''), desc: String(ctor.desc || '()V'), ctor: true });
      }
      case 'unreflectGetter': case 'unreflectSetter': {
        const field = args[0] || {};
        return handle({ owner: dotted(field.owner || ''), field: String((field.names || [])[0] || ''), set: spec.name === 'unreflectSetter' });
      }
      case 'findStatic': case 'findVirtual': {
        const owner = classOfToken(args[0]) || '';
        const type = args[2] || {};
        const params = (type.$methodType && type.$methodType.params) || [];
        const ret = (type.$methodType && type.$methodType.ret) || 'void';
        return handle({
          owner, name: String(args[1]),
          desc: descOfTypes(params) + (ret === 'void' ? 'V' : ret === 'java.lang.String' ? 'Ljava/lang/String;' : 'Ljava/lang/Object;'),
          kind: spec.name === 'findStatic' ? 'static' : 'virtual'
        });
      }
      case 'findGetter': case 'findSetter':
        return handle({ owner: classOfToken(args[0]) || '', field: String(args[1]), set: spec.name === 'findSetter' });
      default:
        return { $unhandled: true };
    }
  }

  const owner = name => {
    const n = dotted(name);
    if (n === 'java.lang.Class' || n === 'java.lang.ClassLoader') return 'class';
    if (n === 'java.lang.invoke.MethodHandles' || n === 'java.lang.invoke.MethodHandles$Lookup') return 'lookup';
    if (n === 'java.lang.invoke.MethodHandle' || n === 'java.lang.invoke.MethodType') return 'handle';
    if (n === 'java.lang.reflect.Method' || n === 'java.lang.reflect.Constructor' || n === 'java.lang.reflect.Field') return 'member';
    return null;
  };

  /**
   * One call. Returns `{ handled: false }` when this module does not own the name,
   * so the runtime can go on to the next owner.
   */
  function invoke(spec) {
    const group = owner(spec.owner);
    const args = spec.args || [];
    const self = spec.receiver;

    if (group === 'class') {
      if (spec.name === 'forName') {
        const name = dotted(args[0]);
        if (!name) throw notFound('');
        /* `forName` runs the class's static initialiser in Java. Here that is the
         * jar's own `<clinit>` when the jar ships the class, which the loader
         * already does when the class is touched. */
        if (!hasClass(name)) throw notFound(name);
        return { handled: true, value: token(name) };
      }
      if (dotted(spec.owner) === 'java.lang.ClassLoader') {
        if (spec.name === 'getResource' || spec.name === 'getResourceAsStream') {
          const target = String(args[0] || '');
          const asClass = target.split('.class').join('').replace(/\//g, '.');
          return { handled: true, value: hasClass(asClass) ? { $resource: target } : null };
        }
        if (spec.name === 'getClass') return { handled: true, value: token('java.lang.ClassLoader') };
        return { handled: false };
      }
      const value = classMethod(spec, self, args);
      if (value && value.$unhandled) return { handled: false };
      return { handled: true, value };
    }

    if (group === 'lookup') {
      if (spec.name === 'lookup') return { handled: true, value: { $lookup: true } };
      const value = lookupMethod(spec, self, args);
      if (value && value.$unhandled) return { handled: false };
      return { handled: true, value };
    }

    if (group === 'handle') {
      if (dotted(spec.owner) === 'java.lang.invoke.MethodType') {
        if (spec.name === 'methodType') {
          /* methodType(returnType) or methodType(returnType, params: Class[]|Class|MethodType) */
          const ret = classOfToken(args[0]) || 'void';
          let params = [];
          const second = args[1];
          if (second && second.$methodType) params = second.$methodType.params;
          else if (Array.isArray(second)) params = second.map(classOfToken).filter(Boolean);
          else if (second) params = [classOfToken(second)].filter(Boolean);
          return { handled: true, value: { $methodType: { ret, params } } };
        }
        const type = (self && self.$methodType) || { ret: 'void', params: [] };
        if (spec.name === 'parameterArray') return { handled: true, value: type.params.map(token) };
        if (spec.name === 'parameterCount') return { handled: true, value: type.params.length };
        if (spec.name === 'returnType') return { handled: true, value: token(type.ret) };
        if (spec.name === 'toString') return { handled: true, value: '(' + type.params.join(',') + ')' + type.ret };
        return { handled: false };
      }
      if (spec.name === 'invokeExact' || spec.name === 'invoke' || spec.name === 'invokeWithArguments') {
        return { handled: true, value: invokeHandle(self, args) };
      }
      if (spec.name === 'asType') return { handled: true, value: handle(Object.assign({}, self && self.$handle)) };
      if (spec.name === 'bindTo') {
        const bound = Object.assign({}, self && self.$handle, { bound: args[0], kind: 'virtual' });
        return { handled: true, value: handle(bound) };
      }
      if (spec.name === 'type') return { handled: true, value: { $methodType: { ret: 'void', params: [] } } };
      return { handled: false };
    }

    if (group === 'member') {
      if (spec.name === 'invoke') {
        const member = self || {};
        const target = args[0];
        const rest = args.slice(1);
        if (!call) return { handled: false };
        return {
          handled: true,
          value: call({
            kind: member.static === true ? 'invokestatic' : 'invokevirtual',
            owner: dotted(member.owner || ''), name: String(member.name || ''),
            desc: String(member.desc || ''), args: rest, receiver: member.static === true ? undefined : target
          })
        };
      }
      if (spec.name === 'getName') return { handled: true, value: String((self && (self.name || (self.names || [])[0])) || '') };
      if (spec.name === 'setAccessible' || spec.name === 'isAccessible') { return { handled: true, value: spec.name === 'isAccessible' ? 1 : undefined }; }
      if (spec.name === 'getDeclaringClass') return { handled: true, value: token(self && self.owner) };
      return { handled: false };
    }

    return { handled: false };
  }

  function streamOf(values) {
    const source = typeof values === 'function' ? values : () => {
      const items = values?.data || values?.items || values;
      return items[Symbol.iterator]();
    };
    const callback = (owner, name, desc, receiver, args) => call({
      kind: 'invokeinterface', owner, name, desc, receiver, args
    });
    const fn = (type, name, result, receiver, item) => callback('java.util.function.' + type,
      name, '(Ljava/lang/Object;)' + result, receiver, [item]);
    const test = (predicate, value) => fn('Predicate', 'test', 'Z', predicate, value);
    const notNull = value => {
      if (value == null) throw new JavaThrowable('java.lang.NullPointerException');
      return value;
    };
    function stage(iterate) {
      let consumed = false;
      function take() {
        if (consumed) throw new JavaThrowable('java.lang.IllegalStateException', 'stream has already been operated upon or closed');
        consumed = true;
        return iterate;
      }
      return {
        filter(predicate) {
          notNull(predicate);
          const upstream = take();
          return stage(function* () { for (const value of upstream()) if (test(predicate, value)) yield value; });
        },
        map(mapper) {
          notNull(mapper);
          const upstream = take();
          return stage(function* () {
            for (const value of upstream()) yield fn('Function', 'apply', 'Ljava/lang/Object;', mapper, value);
          });
        },
        forEach(action) {
          notNull(action);
          const upstream = take();
          for (const value of upstream()) fn('Consumer', 'accept', 'V', action, value);
        },
        distinct() {
          const upstream = take();
          return stage(function* () {
            const seen = new Set();
            for (const value of upstream()) if (!seen.has(value)) { seen.add(value); yield value; }
          });
        },
        sorted(...args) {
          const comparator = args.length ? notNull(args[0]) : null;
          const upstream = take();
          return stage(function* () {
            const items = Array.from(upstream());
            items.sort((a, b) => comparator ? callback('java.util.Comparator', 'compare',
              '(Ljava/lang/Object;Ljava/lang/Object;)I', comparator, [a, b]) : callback('java.lang.Comparable',
              'compareTo', '(Ljava/lang/Object;)I', a, [b]));
            yield* items;
          });
        },
        anyMatch(predicate) {
          notNull(predicate);
          for (const value of take()()) if (test(predicate, value)) return true;
          return false;
        },
        noneMatch(predicate) { return !this.anyMatch(predicate); },
        allMatch(predicate) {
          notNull(predicate);
          for (const value of take()()) if (!test(predicate, value)) return false;
          return true;
        },
        findFirst() {
          for (const value of take()()) {
            notNull(value);
            return { $optional: value, isPresent: () => true, get: () => value,
              ifPresent: consumer => fn('Consumer', 'accept', 'V', notNull(consumer), value) };
          }
          return { $optional: null, isPresent: () => false, ifPresent() {}, get() {
            throw new JavaThrowable('java.util.NoSuchElementException', 'No value present');
          } };
        },
        findAny() { return this.findFirst(); },
        count() { let count = 0; for (const _ of take()()) count++; return count; },
        toArray() { return Array.from(take()()); },
        collect(collector) {
          notNull(collector);
          if (typeof collector.$collect !== 'function') throw new JavaThrowable('java.lang.UnsupportedOperationException', 'collector not implemented');
          return collector.$collect(take()());
        }
      };
    }
    if (values == null) throw new JavaThrowable('java.lang.NullPointerException');
    return stage(source);
  }

  return {
    PARENTS,
    JavaThrowable,
    token,
    classOfToken,
    invoke,
    streamOf,
    /** names this module answers for, so the runtime can route before its own tables */
    owns: name => owner(name) !== null,
    /** `Class.forName`'s question, for a caller that wants the answer without the throw */
    has: name => hasClass(dotted(name))
  };
}

module.exports = { createJavaLang, JavaThrowable, PARENTS, descOfTypes };
