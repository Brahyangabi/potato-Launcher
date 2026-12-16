'use strict';
const { JavaThrowable } = require('./java-lang');
const OBJ = 'Ljava/lang/Object;', CMP = 'Ljava/util/Comparator;', FN = 'java/util/function/';
const compareDesc = '(' + OBJ + OBJ + ')I';

function createComparators(call) {
  const wrap = compare => ({ $javaClass: 'java.util.Comparator', compare });
  const required = value => {
    if (value == null) throw new JavaThrowable('java.lang.NullPointerException');
    return value;
  };
  function natural(a, b) {
    required(a); required(b);
    if (typeof a === typeof b && ['string', 'number', 'bigint', 'boolean'].includes(typeof a)) {
      if (typeof a === 'number') {
        if (Number.isNaN(a) || Number.isNaN(b)) return Number(Number.isNaN(a)) - Number(Number.isNaN(b));
        if (a === 0 && b === 0) return Number(Object.is(b, -0)) - Number(Object.is(a, -0));
      }
      return a < b ? -1 : a > b ? 1 : 0;
    }
    return call(a, 'java.lang.Comparable', 'compareTo', '(' + OBJ + ')I', [b]);
  }
  const compareWith = (cmp, a, b) => call(cmp, 'java.util.Comparator', 'compare', compareDesc, [a, b]);
  const extractors = {
    comparing: ['Function', 'apply', OBJ], comparingInt: ['ToIntFunction', 'applyAsInt', 'I'],
    comparingLong: ['ToLongFunction', 'applyAsLong', 'J'], comparingDouble: ['ToDoubleFunction', 'applyAsDouble', 'D']
  };
  return function resolve(name, desc, isStatic) {
    if (isStatic && desc === '()' + CMP) {
      if (name === 'naturalOrder') return () => wrap(natural);
      if (name === 'reverseOrder') return () => wrap((a, b) => natural(b, a));
    }
    if (isStatic && desc === '(' + CMP + ')' + CMP && ['nullsFirst', 'nullsLast'].includes(name)) {
      return (_, cmp) => wrap((a, b) => a === b ? 0 : a == null ? (name === 'nullsFirst' ? -1 : 1) :
        b == null ? (name === 'nullsFirst' ? 1 : -1) : cmp == null ? 0 : compareWith(cmp, a, b));
    }
    if (!isStatic && name === 'reversed' && desc === '()' + CMP) return cmp => wrap((a, b) => compareWith(cmp, b, a));
    if (!isStatic && name === 'thenComparing' && desc === '(' + CMP + ')' + CMP) {
      return (cmp, other) => { required(other); return wrap((a, b) => compareWith(cmp, a, b) || compareWith(other, a, b)); };
    }
    const factory = isStatic ? name : name.startsWith('thenComparing') ? 'comparing' + name.slice('thenComparing'.length) : '';
    if (!Object.hasOwn(extractors, factory)) return null;
    const [iface, method, result] = extractors[factory];
    const prefix = '(L' + FN + iface + ';';
    const custom = factory === 'comparing' && desc === prefix + CMP + ')' + CMP;
    if (!custom && desc !== prefix + ')' + CMP) return null;
    return (prior, key, comparator) => {
      required(key);
      if (custom) required(comparator);
      const extract = value => call(key, 'java.util.function.' + iface, method, '(' + OBJ + ')' + result, [value]);
      return wrap((a, b) => {
        const first = isStatic ? 0 : compareWith(prior, a, b);
        if (first) return first;
        const ka = extract(a), kb = extract(b);
        return custom ? compareWith(comparator, ka, kb) : natural(ka, kb);
      });
    };
  };
}
module.exports = { createComparators };
