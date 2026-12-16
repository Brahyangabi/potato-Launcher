'use strict';

const { JavaThrowable } = require('./java-lang');
const OWNER = 'net.minecraft.util.NonNullList';
const TYPE = 'Lnet/minecraft/util/NonNullList;';
const OBJECT = 'Ljava/lang/Object;';
const ARRAY = '[' + OBJECT;

// The compiled client keeps create/withSize but prunes from. Use the real
// array-backed delegate so set/clear/iteration also work inside native code.
function resolveNonNullListFactory(lookup, marshal, name, desc) {
  if (['create', 'func_191196_a'].includes(name) && desc === '()' + TYPE) {
    return lookup('nmu_NonNullList_func_191196_a');
  }
  if (['withSize', 'func_191197_a'].includes(name) && desc === '(I' + OBJECT + ')' + TYPE) {
    const create = lookup('nmu_NonNullList_func_191197_a');
    if (typeof create !== 'function') return null;
    return (size, value) => {
      if (value == null) throw new JavaThrowable('java.lang.NullPointerException');
      if (size < 0) throw new JavaThrowable('java.lang.NegativeArraySizeException');
      return create(size, marshal(OBJECT, value));
    };
  }
  if (['from', 'func_193580_a'].includes(name) && desc === '(' + OBJECT + ARRAY + ')' + TYPE) {
    const wrap = lookup('ju_Arrays_asList');
    const create = lookup('nmu_NonNullList__init_1');
    if (typeof wrap !== 'function' || typeof create !== 'function') return null;
    return (defaultValue, elements) => {
      if (elements == null) throw new JavaThrowable('java.lang.NullPointerException');
      const native = marshal(ARRAY, elements);
      if (Array.isArray(native) || !native?.data) throw new TypeError('ForgeJS: NonNullList.from needs a native reference array');
      return create(wrap(native), marshal(OBJECT, defaultValue));
    };
  }
  return null;
}

module.exports = { OWNER, resolveNonNullListFactory };
