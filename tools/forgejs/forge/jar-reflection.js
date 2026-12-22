/* Reflection over a jar's own classes.
 *
 * `java.lang.reflect` for the *client* is a different job (see reflect.js: a TeaVM
 * field is `$name` on the object). This is the other half: a mod that reflects on
 * classes it ships itself. A config class that serialises its own fields by walking
 * `getDeclaredFields()` is the common case, and the annotation on each field is its
 * own class, so none of it resolves against the client.
 *
 * The jar already parsed the class file, so the answers are in the model: field
 * names, descriptors, access flags and annotation values. What this module adds is
 * the java objects around them —
 *
 *   Class        `{ $class: name, $jarClass: true }`
 *   Field        `{ $jarField: { owner, name, desc, access, annotations } }`
 *   Method       `{ $jarMethod: { owner, name, desc, access, static } }`
 *   Constructor  `{ $jarCtor: { owner, desc } }`
 *   Annotation   `{ $annotation: { type, values } }`
 *
 * and the calls those objects answer. Instances stay the jar's `{ $jar, $fields }`
 * shape, so a reflected read and a direct `getfield` see the same storage.
 */

const dotted = name => String(name === undefined || name === null ? '' : name).replace(/\//g, '.');

const ACC_STATIC = 0x0008;
const ACC_FINAL = 0x0010;
const ACC_INTERFACE = 0x0200;
const ACC_ANNOTATION = 0x2000;
const ACC_ENUM = 0x4000;

/** java's String.hashCode, for a value that has no hash of its own */
function stringHash(text) {
  let hash = 0;
  for (let i = 0; i < text.length; i++) {
    hash = (hash * 31 + text.charCodeAt(i)) | 0;
  }
  return hash;
}

function createJarReflection(opts = {}) {
  /* the loaded jar: `classes` (models on demand), `instanceOf`, `invokeJar` */
  const jar = typeof opts.jar === 'function' ? opts.jar : () => opts.jarModule;
  const miss = typeof opts.miss === 'function' ? opts.miss : (o, n) => new Error(o + '.' + n + ' not bound');
  const readStatic = typeof opts.readStatic === 'function' ? opts.readStatic : null;

  const module = () => jar();

  function model(name) {
    const m = module();
    return m && m.classes ? m.classes.get(name) : null;
  }

  /** a jar class, or null when neither the jar nor a superclass in the jar has it */
  function jarClassName(value) {
    if (!value) return null;
    if (typeof value === 'string') return dotted(value);
    if (value.$class && value.$jarClass) return dotted(value.$class);
    return null;
  }

  function isJarClass(name) {
    return !!model(dotted(name));
  }

  /** the class token a `getClass()` on a jar object answers */
  function classTokenFor(obj) {
    const name = obj && obj.$jar ? dotted(obj.$jar) : null;
    return name ? { $class: name, $jarClass: true } : null;
  }

  /** a jar class's fields, superclasses included, in java's order (own first) */
  function fieldsOf(name, withSupers) {
    const out = [];
    const seen = new Set();
    let cur = model(name);
    while (cur && !seen.has(cur.name)) {
      seen.add(cur.name);
      (cur.fields || []).forEach(f => out.push(Object.assign({ owner: cur.name }, f)));
      cur = withSupers && cur.superName ? model(cur.superName) : null;
    }
    return out;
  }

  function methodsOf(name, withSupers) {
    const out = [];
    const seen = new Set();
    let cur = model(name);
    while (cur && !seen.has(cur.name)) {
      seen.add(cur.name);
      cur.methods.forEach((m, key) => out.push(Object.assign({ owner: cur.name, key }, m)));
      cur = withSupers && cur.superName ? model(cur.superName) : null;
    }
    return out;
  }

  function annotationOf(entry, typeName) {
    const list = (entry && entry.annotations) || [];
    const wanted = dotted(typeName);
    const found = list.find(a => dotted(a.type) === wanted) || null;
    return found ? { $annotation: { type: dotted(found.type), values: found.values || {} } } : null;
  }

  /**
   * The value an annotation method answers: the constant the instance names, or the
   * default declared on the annotation *type*. Java returns the default, and a mod
   * relies on it — an element declared `default true` reads as `true` even though the
   * class file of the instance says nothing about it.
   */
  function annotationValue(annotation, name) {
    const values = (annotation && annotation.$annotation && annotation.$annotation.values) || {};
    if (Object.prototype.hasOwnProperty.call(values, name)) return values[name];
    const type = model(annotation && annotation.$annotation && annotation.$annotation.type);
    if (type) {
      let found = null;
      type.methods.forEach(method => { if (method.name === name) found = method; });
      if (found && found.annotationDefault !== undefined) return found.annotationDefault;
    }
    return null;
  }

  /* ---------- instances ---------- */

  function instance(name) {
    const m = module();
    if (!m || typeof m.instanceOf !== 'function') throw miss(name, '<init>', '', 'class');
    return m.instanceOf(name);
  }

  function constructObject(owner, desc, args) {
    const m = module();
    const obj = instance(owner);
    if (!m || typeof m.invokeJar !== 'function') throw miss(owner, '<init>', desc, 'constructor');
    m.invokeJar(owner, '<init>', desc, args || [], obj);
    return obj;
  }

  function callMethod(owner, name, desc, args, receiver) {
    const m = module();
    if (!m || typeof m.invokeJar !== 'function') throw miss(owner, name, desc, 'method');
    return m.invokeJar(owner, name, desc, args, receiver);
  }

  /**
   * `Field.get` boxes a primitive, and a boolean has to come back as one: a
   * serialiser deciding how to write the value asks `instanceof Boolean` before it
   * asks `instanceof Number`, and `1` would be written as the number it looks like.
   */
  function readField(obj, field) {
    if (!obj || !obj.$fields) return undefined;
    const value = obj.$fields.get(field.name);
    if (field.desc === 'Z') return !!value;
    return value;
  }

  function writeField(obj, field, value) {
    if (!obj || !obj.$fields) return;
    obj.$fields.set(field.name, value);
  }

  /* ---------- java.lang.reflect.Array ---------- */

  function arrayStatics(spec, args) {
    const array = args[0];
    switch (spec.name) {
      case 'getLength': return Array.isArray(array) ? array.length : 0;
      case 'get': return Array.isArray(array) ? array[args[1] | 0] : undefined;
      case 'set': if (Array.isArray(array)) array[args[1] | 0] = args[2]; return undefined;
      case 'newInstance': {
        const size = args.length > 1 ? args[1] : args[0];
        if (Array.isArray(size)) return new Array(size[0] | 0).fill(null);
        return new Array(Number(size) | 0).fill(null);
      }
      default: return { $unhandled: true };
    }
  }

  /* ---------- java.lang.Class on a jar class ---------- */

  function classMethod(spec, args) {
    const name = dotted(spec.receiver.$class);
    const cur = model(name);

    switch (spec.name) {
      case 'getName': return name;
      case 'getTypeName': return name;
      case 'getCanonicalName': return name;
      case 'getSimpleName': return name.split('.').pop().replace(/\$.*$/, '');
      case 'toString': return 'class ' + name;
      case 'getModifiers': return (cur && cur.access) || 0;
      case 'isInterface': return !!((cur && cur.access) & ACC_INTERFACE);
      case 'isEnum': return !!((cur && cur.access) & ACC_ENUM);
      case 'isAnnotation': return !!((cur && cur.access) & ACC_ANNOTATION);
      case 'isArray': return name.charAt(0) === '[';
      case 'getComponentType': {
        if (name.charAt(0) !== '[') return null;
        const inner = name.slice(1);
        if (inner.charAt(0) === 'L' && inner.endsWith(';')) {
          return { $class: dotted(inner.slice(1, -1)), $jarClass: isJarClass(inner.slice(1, -1)) };
        }
        return { $class: { I: 'int', J: 'long', Z: 'boolean', D: 'double', F: 'float', B: 'byte', C: 'char', S: 'short' }[inner] || inner };
      }
      case 'isAssignableFrom': {
        const other = dotted(args[0] && args[0].$class);
        if (other === name) return true;
        let at = model(other);
        while (at && at.superName) {
          if (at.superName === name) return true;
          at = model(at.superName);
        }
        return name === 'java.lang.Object';
      }
      case 'cast': return args[0];
      case 'getSuperclass': {
        if (!cur || !cur.superName) return null;
        return { $class: cur.superName, $jarClass: isJarClass(cur.superName) };
      }
      case 'getInterfaces':
        return ((cur && cur.interfaces) || []).map(i => ({ $class: i, $jarClass: isJarClass(i) }));
      case 'getDeclaredFields':
        return fieldsOf(name, false).filter(f => f.owner === name).map(fieldToken);
      case 'getFields':
        return fieldsOf(name, true).map(fieldToken);
      case 'getDeclaredMethods':
      case 'getMethods':
        return methodsOf(name, spec.name === 'getMethods').map(methodToken);
      case 'getDeclaredConstructors':
      case 'getConstructors':
        return methodsOf(name, false)
          .filter(m => m.name === '<init>')
          .map(m => ({ $jarCtor: { owner: m.owner, desc: m.desc } }));
      case 'getDeclaredConstructor':
      case 'getConstructor': {
        const desc = descriptorOf(args[0]) + 'V';
        const declared = methodsOf(name, spec.name === 'getConstructor').find(m => m.name === '<init>' && m.desc === desc);
        const chosen = declared || { owner: name, desc };
        return { $jarCtor: { owner: chosen.owner, desc: chosen.desc } };
      }
      case 'getDeclaredField':
      case 'getField': {
        const wanted = String(args[0]);
        const found = fieldsOf(name, spec.name === 'getField').find(f => f.name === wanted);
        return found ? fieldToken(found) : null;
      }
      case 'getDeclaredMethod':
      case 'getMethod': {
        const wanted = String(args[0]);
        const found = methodsOf(name, spec.name === 'getMethod').find(m => m.name === wanted);
        return found ? methodToken(found) : null;
      }
      case 'getAnnotation':
      case 'getDeclaredAnnotation': {
        const annotation = annotationOf(cur, args[0] && args[0].$class);
        return annotation;
      }
      case 'getAnnotations': case 'getDeclaredAnnotations':
        return ((cur && cur.annotations) || []).map(a => ({ $annotation: { type: dotted(a.type), values: a.values || {} } }));
      case 'isAnnotationPresent':
        return !!annotationOf(cur, args[0] && args[0].$class);
      case 'getEnumConstants': {
        const values = name ? staticField(name, '$VALUES') : null;
        if (Array.isArray(values)) return values.slice();
        /* an enum whose `<clinit>` has not stored `$VALUES` still declares one
         * ACC_ENUM static field per constant: that list is the enum's universe */
        if (cur && (cur.access & ACC_ENUM)) {
          const host = module()?.host?.();
          const constants = fieldsOf(name, false).filter(f => (f.access & ACC_ENUM) && (f.access & ACC_STATIC));
          if (constants.length && host && typeof host.getStatic === 'function') {
            return constants.map(f => host.getStatic(name, f.name, f.desc));
          }
        }
        return null;
      }
      case 'newInstance': {
        const noArg = methodsOf(name, false).find(m => m.name === '<init>' && m.desc === '()V');
        if (!noArg) throw miss(name, '<init>', '()V', 'constructor');
        return constructObject(name, '()V', []);
      }
      case 'getClassLoader': return { $classLoader: true, $loading: name };
      case 'getClass': return { $class: 'java.lang.Class' };
      case 'getPackage': return null;
      case 'getResource': case 'getResourceAsStream': return null;
      default: return { $unhandled: true };
    }
  }

  function staticField(owner, name) {
    if (typeof readStatic === 'function') {
      const found = readStatic(owner, name);
      if (found !== undefined) return found;
    }
    const m = module();
    if (!m || typeof m.readStaticField !== 'function') return undefined;
    return m.readStaticField(owner, name);
  }

  function fieldToken(field) {
    return { $jarField: { owner: field.owner, name: field.name, desc: field.desc, access: field.access || 0, annotations: field.annotations || [] } };
  }

  function methodToken(method) {
    return {
      $jarMethod: {
        owner: method.owner, name: method.name, desc: method.desc,
        access: method.access || 0, static: !!((method.access || 0) & ACC_STATIC),
        annotations: method.annotations || []
      }
    };
  }

  /** `[Class, Class]` -> `(Lx;Lx;)` — the parameter half of a descriptor */
  function descriptorOf(types) {
    const list = [].concat(types === undefined || types === null ? [] : types);
    if (!list.length) return '()';
    const primitive = { int: 'I', long: 'J', float: 'F', double: 'D', boolean: 'Z', byte: 'B', char: 'C', short: 'S', void: 'V' };
    return '(' + list.map(type => {
      const name = dotted(type && type.$class !== undefined ? type.$class : String(type));
      if (primitive[name]) return primitive[name];
      if (name === 'java.lang.String') return 'Ljava/lang/String;';
      if (name === 'java.lang.Object') return 'Ljava/lang/Object;';
      if (name.charAt(0) === '[') return name.replace(/\./g, '/');
      return 'L' + name.replace(/\./g, '/') + ';';
    }).join('') + ')';
  }

  /* ---------- Field ---------- */

  const NUMERIC = { I: 'getInt', J: 'getLong', F: 'getFloat', D: 'getDouble', Z: 'getBoolean', B: 'getByte', C: 'getChar', S: 'getShort' };

  function fieldMethod(spec, args) {
    const field = spec.receiver.$jarField;
    switch (spec.name) {
      case 'getName': return field.name;
      case 'getModifiers': return field.access;
      case 'getType': return { $class: descriptorToClass(field.desc), $jarClass: false };
      case 'getDeclaringClass': return { $class: field.owner, $jarClass: true };
      case 'isAccessible': return 1;
      case 'setAccessible': return undefined;
      case 'toString': return field.owner + '.' + field.name;
      case 'getAnnotation': case 'getDeclaredAnnotation':
        return annotationOf({ annotations: field.annotations }, args[0] && args[0].$class);
      case 'getAnnotations': case 'getDeclaredAnnotations':
        return (field.annotations || []).map(a => ({ $annotation: { type: dotted(a.type), values: a.values || {} } }));
      case 'isAnnotationPresent':
        return !!annotationOf({ annotations: field.annotations }, args[0] && args[0].$class);
      case 'get':
        return readField(args[0], field);
      case 'set':
        writeField(args[0], field, args[1]);
        return undefined;
      default: break;
    }
    const getter = Object.prototype.hasOwnProperty.call(NUMERIC, field.desc) ? NUMERIC[field.desc] : null;
    if (spec.name === getter) return readField(args[0], field);
    if (spec.name.indexOf('set') === 0 && NUMERIC[field.desc] && spec.name.slice(3) === NUMERIC[field.desc].slice(3)) {
      writeField(args[0], field, args[1]);
      return undefined;
    }
    return { $unhandled: true };
  }

  function descriptorToClass(desc) {
    const d = String(desc || '');
    const primitive = { I: 'int', J: 'long', F: 'float', D: 'double', Z: 'boolean', B: 'byte', C: 'char', S: 'short', V: 'void' };
    if (primitive[d]) return primitive[d];
    if (d.charAt(0) === '[') return d.replace(/\//g, '.');
    if (d.charAt(0) === 'L' && d.endsWith(';')) return dotted(d.slice(1, -1));
    return d;
  }

  /* ---------- Method / Constructor ---------- */

  function methodMethod(spec, args) {
    const method = spec.receiver.$jarMethod;
    switch (spec.name) {
      case 'getName': return method.name;
      case 'getModifiers': return method.access;
      case 'isAccessible': return 1;
      case 'setAccessible': return undefined;
      case 'toString': return method.owner + '.' + method.name;
      case 'getDeclaringClass': return { $class: method.owner, $jarClass: true };
      case 'isAnnotationPresent':
        return !!(method.annotations || []).find(a => dotted(a.type) === dotted(args[0] && args[0].$class));
      case 'getAnnotation': case 'getDeclaredAnnotation':
        return annotationOf({ annotations: method.annotations }, args[0] && args[0].$class);
      case 'getAnnotations': case 'getDeclaredAnnotations':
        return (method.annotations || []).map(a => ({ $annotation: { type: dotted(a.type), values: a.values || {} } }));
      case 'invoke': {
        const receiver = method.static ? undefined : args[0];
        const passed = method.static ? args : args.slice(1);
        return callMethod(method.owner, method.name, method.desc, passed, receiver);
      }
      default: return { $unhandled: true };
    }
  }

  function ctorMethod(spec, args) {
    const ctor = spec.receiver.$jarCtor;
    switch (spec.name) {
      case 'newInstance': return constructObject(ctor.owner, ctor.desc, args);
      case 'getDeclaringClass': return { $class: ctor.owner, $jarClass: true };
      case 'isAccessible': return 1;
      case 'setAccessible': return undefined;
      case 'getParameterTypes': return [];
      case 'getAnnotation': case 'isAnnotationPresent': return null;
      default: return { $unhandled: true };
    }
  }

  /* ---------- the entry point ---------- */

  /**
   * `{ handled, value }` for anything the jar's own metadata can answer, or
   * `{ handled: false }` so the caller keeps looking.
   */
  function invoke(spec) {
    const receiver = spec.receiver;
    const args = spec.args || [];

    /* `getClass()`. A jar instance answers its own class; anything else this port
     * built answers the class it was built as, which is what a serialiser walking
     * `getClass().getDeclaredFields()` needs to see. A client object keeps its own
     * `Class` handling — its metadata lives in the client, not in a class file. */
    if (spec.kind !== 'invokestatic' && spec.name === 'getClass') {
      /* a boxed primitive is a JS value here, and `0` is a perfectly good `this` */
      if (receiver === null || receiver === undefined) return { handled: false };
      if (receiver.$jar) return { handled: true, value: classTokenFor(receiver) };
      if (receiver.$clientTarget || (receiver.constructor && receiver.constructor.$meta)) return { handled: false };
      const name = receiver.$javaClass || (receiver.$class && typeof receiver.$class === 'string' ? receiver.$class : 'java.lang.Object');
      return { handled: true, value: { $class: dotted(name), $jarClass: isJarClass(name) } };
    }

    /* `Object`'s three methods on a JS primitive. A boxed Integer or Double is the
     * number itself in this port, and a jar calls `.equals`/`.hashCode` on one when
     * it compares config values. */
    if (spec.kind !== 'invokestatic' && dotted(spec.owner) === 'java.lang.Object'
      && receiver !== null && receiver !== undefined
      && typeof receiver !== 'object' && typeof receiver !== 'function') {
      if (spec.name === 'equals') return { handled: true, value: receiver === args[0] };
      if (spec.name === 'hashCode') return { handled: true, value: stringHash(String(receiver)) };
      if (spec.name === 'toString') return { handled: true, value: String(receiver) };
    }

    /* `java.lang.reflect.Modifier`: the access-flag questions a serialiser asks */
    if (dotted(spec.owner) === 'java.lang.reflect.Modifier') {
      const flags = Number(args[0] || 0);
      const BIT = {
        isPublic: 0x0001, isPrivate: 0x0002, isProtected: 0x0004, isStatic: 0x0008,
        isFinal: 0x0010, isSynchronized: 0x0020, isVolatile: 0x0040, isTransient: 0x0080,
        isNative: 0x0100, isInterface: 0x0200, isAbstract: 0x0400, isStrict: 0x0800
      };
      if (spec.name === 'toString') return { handled: true, value: 'modifiers 0x' + flags.toString(16) };
      if (BIT[spec.name]) return { handled: true, value: !!(flags & BIT[spec.name]) };
      return { handled: true, value: false };
    }

    if (dotted(spec.owner) === 'java.lang.reflect.Array') {
      const answer = arrayStatics(spec, args);
      if (!answer || !answer.$unhandled) return { handled: true, value: answer };
    }

    if (receiver && receiver.$jarField) {
      const answer = fieldMethod(spec, args);
      if (!answer || !answer.$unhandled) return { handled: true, value: answer };
    }
    if (receiver && receiver.$jarMethod) {
      const answer = methodMethod(spec, args);
      if (!answer || !answer.$unhandled) return { handled: true, value: answer };
    }
    if (receiver && receiver.$jarCtor) {
      const answer = ctorMethod(spec, args);
      if (!answer || !answer.$unhandled) return { handled: true, value: answer };
    }

    /* an annotation instance: every method is a constant from the class file */
    if (receiver && receiver.$annotation) {
      if (spec.name === 'annotationType') return { handled: true, value: { $class: receiver.$annotation.type, $jarClass: isJarClass(receiver.$annotation.type) } };
      if (spec.name === 'toString') return { handled: true, value: '@' + receiver.$annotation.type };
      if (spec.name === 'hashCode') return { handled: true, value: receiver.$annotation.type.length };
      return { handled: true, value: annotationValue(receiver, spec.name) };
    }

    /* a Class over a jar class: the metadata questions java-lang cannot answer */
    if (receiver && receiver.$class && spec.kind !== 'invokestatic' && isJarClass(receiver.$class)) {
      const answer = classMethod(spec, args);
      if (!answer || !answer.$unhandled) return { handled: true, value: answer };
    }
    if (spec.kind !== 'invokestatic' && spec.name === 'getName' && receiver && receiver.$class && isJarClass(receiver.$class)) {
      return { handled: true, value: dotted(receiver.$class) };
    }

    return { handled: false };
  }

  return {
    invoke,
    isJarClass,
    modelOf: name => model(dotted(name)),
    classTokenFor,
    annotationValue,
    annotationOf,
    readField,
    writeField,
    constructObject,
    descriptorOf,
    fieldsOf,
    methodsOf
  };
}

module.exports = { createJarReflection, dotted };
