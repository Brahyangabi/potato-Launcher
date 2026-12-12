/* `java.lang.reflect`, and Forge's helper on top of it.
 *
 * A mod reaches for reflection when the field it wants is private — a hunger
 * overlay reads a player's exhaustion level, which 1.12.2 gives no getter for, so
 * it does what every mod does: `ReflectionHelper.findField(FoodStats.class,
 * "foodExhaustionLevel", "field_75125_b", "c")` and then `Field.getFloat(player)`.
 *
 * That is not a mod-specific path. It is how Forge mods read client state, and it
 * lands exactly on the seam this port already has: a TeaVM field is `$name` on the
 * object, so a `Field` is the list of names to try and a read is one property
 * access. Nothing here inspects a class file at run time, because the client's
 * classes have no field metadata to inspect — the names the mod passed in are the
 * names, in the order the mod trusts them.
 *
 * What a `Field` *is* here: `{ $reflection: 'field', owner, names }`. A `Method`:
 * `{ $reflection: 'method', owner, name, desc }`, whose `invoke` goes back through
 * the same client seam as any other call, so a reflected method suspends no
 * differently from a direct one.
 */

const dotted = name => String(name === undefined || name === null ? '' : name).replace(/\//g, '.');

function createReflection({ client, miss, invokeClient }) {
  /** the java name of a class, however the mod spelled it */
  function className(value) {
    if (value === null || value === undefined) return null;
    if (typeof value === 'string') return dotted(value);
    if (typeof value === 'function' && value.$meta && value.$meta.name) return dotted(value.$meta.name);
    if (value.$meta && value.$meta.name) return dotted(value.$meta.name);
    if (typeof value.$class === 'string') return dotted(value.$class);
    return null;
  }

  function makeField(owner, names) {
    const list = (Array.isArray(names) ? names : [names]).filter(n => typeof n === 'string');
    return { $reflection: 'field', owner: dotted(owner), names: list };
  }

  function makeMethod(owner, name, args) {
    const list = [].concat(args || []).filter(a => typeof a === 'string');
    const best = list[list.length - 1] || '';
    const at = best.indexOf(')');
    return {
      $reflection: 'method',
      owner: dotted(owner),
      name: String(name),
      desc: at >= 0 ? best.slice(at + 1) : best
    };
  }

  /* a read is `obj.$name` for the first candidate that exists, which is the same
   * rule the client seam uses for a direct field read */
  function read(obj, field) {
    if (obj === null || obj === undefined) {
      throw miss(field.owner, field.names[0], '', 'reflected field (null receiver)');
    }
    for (const name of field.names) {
      if (('$' + name) in obj) return obj['$' + name];
    }
    for (const name of field.names) {
      if (Object.prototype.hasOwnProperty.call(obj, name)) return obj[name];
    }
    const attempt = client.field(field.owner, obj, field.names[0]);
    if (attempt.found) return attempt.value;
    throw miss(field.owner, field.names.join('|'), '', 'reflected field');
  }

  function write(obj, field, value) {
    if (obj === null || obj === undefined) {
      throw miss(field.owner, field.names[0], '', 'reflected field (null receiver)');
    }
    for (const name of field.names) {
      if (('$' + name) in obj) { obj['$' + name] = value; return; }
    }
    for (const name of field.names) {
      if (Object.prototype.hasOwnProperty.call(obj, name)) { obj[name] = value; return; }
    }
    obj['$' + field.names[0]] = value;
  }

  /** Forge's `ReflectionHelper`, whose only job is to find one of several names. */
  function helper(spec, args) {
    const owner = className(args[0]);
    switch (spec.name) {
      case 'findField':
        return makeField(owner, args[1]);
      case 'findMethod':
        return makeMethod(owner, args[1], args[2]);
      case 'getPrivateValue':
        return read(args[0], makeField(owner, args[1]));
      case 'setPrivateValue': {
        const field = makeField(owner, args[1]);
        write(args[0], field, args[2]);
        return undefined;
      }
      default:
        return { handled: false };
    }
  }

  /** `java.lang.reflect.Field` / `Method` receivers */
  function reflective(spec, receiver, args) {
    if (spec.kind === 'invokestatic') return { handled: false };
    const kind = receiver && receiver.$reflection;
    if (kind === 'field') {
      switch (spec.name) {
        case 'get': return { handled: true, value: read(args[0], receiver) };
        case 'getInt': return { handled: true, value: read(args[0], receiver) | 0 };
        case 'getFloat': return { handled: true, value: +read(args[0], receiver) };
        case 'getDouble': return { handled: true, value: +read(args[0], receiver) };
        case 'getLong': return { handled: true, value: +read(args[0], receiver) };
        case 'getBoolean': return { handled: true, value: read(args[0], receiver) ? 1 : 0 };
        case 'set': write(args[0], receiver, args[1]); return { handled: true, value: undefined };
        case 'setInt': write(args[0], receiver, args[1] | 0); return { handled: true, value: undefined };
        case 'setFloat': case 'setDouble': case 'setLong':
          write(args[0], receiver, +args[1]); return { handled: true, value: undefined };
        case 'setBoolean':
          write(args[0], receiver, args[1] ? 1 : 0); return { handled: true, value: undefined };
        case 'getName': return { handled: true, value: receiver.names[0] };
        case 'getType': return { handled: true, value: { $class: receiver.owner } };
        case 'getDeclaringClass': return { handled: true, value: { $class: receiver.owner } };
        case 'isAccessible': return { handled: true, value: 1 };
        case 'setAccessible': return { handled: true, value: undefined };
        case 'toString': return { handled: true, value: receiver.owner + '.' + receiver.names[0] };
        default: return { handled: false };
      }
    }
    if (kind === 'method') {
      switch (spec.name) {
        case 'invoke': {
          const target = args[0];
          const rest = args.slice(1);
          const value = invokeClient({
            kind: 'invokevirtual', owner: receiver.owner, name: receiver.name,
            desc: '(?)' + (receiver.desc || 'V'), args: rest, receiver: target
          });
          return { handled: true, value };
        }
        case 'getName': return { handled: true, value: receiver.name };
        case 'getReturnType': return { handled: true, value: { $class: receiver.desc } };
        case 'isAccessible': return { handled: true, value: 1 };
        case 'setAccessible': return { handled: true, value: undefined };
        default: return { handled: false };
      }
    }
    return { handled: false };
  }

  return { className, makeField, makeMethod, read, write, helper, reflective };
}

module.exports = { createReflection, dotted };
