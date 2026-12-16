'use strict';
const { JavaThrowable } = require('./java-lang');
const { javaStringHash } = require('./jdk');
const OBJ = 'Ljava/lang/Object;', STR = 'Ljava/lang/String;';

function createObjects(call) {
  const identities = new WeakMap();
  let nextIdentity = 1;
  const identity = value => {
    if (value == null) return 0;
    if (typeof value !== 'object' && typeof value !== 'function') return hash(value);
    if (!identities.has(value)) identities.set(value, nextIdentity++ | 0);
    return identities.get(value);
  };
  function hash(value) {
    if (value == null) return 0;
    if (typeof value === 'string') return javaStringHash(value);
    if (typeof value === 'boolean') return value ? 1231 : 1237;
    if (typeof value === 'bigint') return Number(BigInt.asIntN(32, value ^ (value >> 32n)));
    if (typeof value === 'number') {
      if ((value | 0) === value && !Object.is(value, -0)) return value | 0;
      const bits = new DataView(new ArrayBuffer(8));
      bits.setFloat64(0, value);
      return bits.getInt32(0) ^ bits.getInt32(4);
    }
    return call(value, 'java.lang.Object', 'hashCode', '()I');
  }
  const equal = (a, b) => Object.is(a, b) || (a != null && b != null &&
    typeof a === 'object' && !!call(a, 'java.lang.Object', 'equals', '(' + OBJ + ')Z', [b]));
  const arrayHash = value => {
    if (value == null) return 0;
    let result = 1;
    for (const item of value.data ?? value) result = (Math.imul(31, result) + hash(item)) | 0;
    return result;
  };
  function resolve(owner, name, desc) {
    if (owner === 'java.lang.System' && name === 'identityHashCode' && desc === '(' + OBJ + ')I') return identity;
    if (owner !== 'java.util.Objects' && owner !== 'com.google.common.base.Objects') return null;
    const guava = owner.startsWith('com.');
    if (name === (guava ? 'equal' : 'equals') && desc === '(' + OBJ + OBJ + ')Z') return equal;
    if (name === (guava ? 'hashCode' : 'hash') && desc === '([' + OBJ + ')I') return arrayHash;
    if (!guava && name === 'hashCode' && desc === '(' + OBJ + ')I') return hash;
    if (!guava && name === 'toString' && ['(' + OBJ + ')' + STR, '(' + OBJ + STR + ')' + STR].includes(desc)) {
      return (value, fallback = 'null') => value == null ? fallback : String(value);
    }
    if (!guava && name === 'requireNonNull' && ['(' + OBJ + ')' + OBJ, '(' + OBJ + STR + ')' + OBJ,
        '(' + OBJ + 'Ljava/util/function/Supplier;)' + OBJ].includes(desc)) return (value, message) => {
      if (value != null) return value;
      const text = desc.includes('Supplier;') && message != null ? call(message, 'java.util.function.Supplier', 'get', '()' + OBJ) : message;
      throw new JavaThrowable('java.lang.NullPointerException', text);
    };
    if (!guava && desc === '(' + OBJ + ')Z') {
      if (name === 'isNull') return value => value == null;
      if (name === 'nonNull') return value => value != null;
    }
    return null;
  }
  return { resolve, identity, arrayHash };
}
module.exports = { createObjects };
