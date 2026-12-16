'use strict';
const { JavaThrowable } = require('./java-lang');
const { javaStringHash } = require('./jdk');
const PREFIX = 'org.apache.commons.lang3.tuple.';
const OBJECT = 'Ljava/lang/Object;';

function createPairs(call, isEntry) {
  const read = (entry, name) => call(entry, 'java.util.Map$Entry', name, '()' + OBJECT);
  const eq = (a, b) => a === b || (a != null && typeof a === 'object' && !!call(a, 'java.lang.Object', 'equals', '(' + OBJECT + ')Z', [b]));
  const hash = value => value == null ? 0 : typeof value === 'string' ? javaStringHash(value) :
    typeof value === 'number' ? value | 0 : typeof value === 'boolean' ? (value ? 1231 : 1237) :
    typeof value === 'bigint' ? Number(BigInt.asIntN(32, value ^ (value >> 32n))) :
    call(value, 'java.lang.Object', 'hashCode', '()I');
  const compare = (a, b) => {
    if (Object.is(a, b)) return 0;
    if (a == null || b == null) return a == null ? -1 : 1;
    if (typeof a === typeof b && ['string', 'number', 'boolean', 'bigint'].includes(typeof a)) {
      if (typeof a === 'number') {
        if (Number.isNaN(a) || Number.isNaN(b)) return Number.isNaN(a) ? (Number.isNaN(b) ? 0 : 1) : -1;
        if (a === 0 && b === 0) return Object.is(a, -0) ? -1 : 1;
      }
      return a < b ? -1 : 1;
    }
    return call(a, 'java.lang.Comparable', 'compareTo', '(' + OBJECT + ')I', [b]);
  };
  class Pair {
    getKey() { return this.getLeft(); }
    getValue() { return this.getRight(); }
    getLeft() { return this.left; }
    getRight() { return this.right; }
    compareTo(other) { return compare(this.getLeft(), other.getLeft()) || compare(this.getRight(), other.getRight()); }
    equals(other) {
      if (this === other) return true;
      if (!other || (typeof other.getKey !== 'function' && !isEntry(other))) return false;
      return eq(this.getLeft(), read(other, 'getKey')) && eq(this.getRight(), read(other, 'getValue'));
    }
    hashCode() { return hash(this.getLeft()) ^ hash(this.getRight()); }
    toString() { return '(' + String(this.getLeft()) + ',' + String(this.getRight()) + ')'; }
  }
  class ImmutablePair extends Pair {
    constructor(left, right) {
      super();
      this.$javaClass = PREFIX + 'ImmutablePair';
      Object.defineProperties(this, { left: { value: left, enumerable: true }, right: { value: right, enumerable: true } });
    }
    setValue() { throw new JavaThrowable('java.lang.UnsupportedOperationException'); }
  }
  class MutablePair extends Pair {
    constructor(left = null, right = null) {
      super();
      this.$javaClass = PREFIX + 'MutablePair'; this.left = left; this.right = right;
    }
    setLeft(value) { this.left = value; }
    setRight(value) { this.right = value; }
    setValue(value) { const previous = this.right; this.right = value; return previous; }
  }
  const classes = { [PREFIX + 'ImmutablePair']: ImmutablePair, [PREFIX + 'MutablePair']: MutablePair };
  return { PREFIX, Pair, classes, make: (owner, args) => new (classes[owner] || ImmutablePair)(...args) };
}
module.exports = { createPairs };
