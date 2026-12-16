'use strict';
const { JavaThrowable } = require('./java-lang');
const { JavaIterator } = require('./jdk');
const OBJ = 'Ljava/lang/Object;', COLL = 'Ljava/util/Collection;', ITER = 'Ljava/util/Iterator;';
const unsupported = () => { throw new JavaThrowable('java.lang.UnsupportedOperationException'); };
const BASES = new Set(['AbstractCollection', 'AbstractSet', 'AbstractList', 'AbstractSequentialList', 'AbstractQueue', 'AbstractMap']
  .map(name => 'java.util.' + name));

function isAbstractCollectionType(base, target) {
  if (!base) return false;
  if (base === target || target === 'java.lang.Object') return true;
  if (base === 'java.util.AbstractMap') return target === 'java.util.Map';
  if (['java.util.AbstractCollection', 'java.util.Collection', 'java.lang.Iterable'].includes(target)) return true;
  if (base === 'java.util.AbstractSet') return target === 'java.util.Set';
  if (base === 'java.util.AbstractQueue') return target === 'java.util.Queue';
  return (base === 'java.util.AbstractList' || base === 'java.util.AbstractSequentialList') &&
    (target === 'java.util.List' || target === 'java.util.AbstractList');
}

function abstractMethod(base, name, desc, target, args, dispatch, isInstance) {
  if (base === 'java.util.AbstractMap') return null;
  const call = (receiver, owner, method, signature, values = []) => dispatch({
    kind: 'invokeinterface', receiver, owner, name: method, desc: signature, args: values
  });
  const coll = (method, signature, values = []) => call(target, 'java.util.Collection', method, signature, values);
  const iterator = value => call(value, 'java.lang.Iterable', 'iterator', '()' + ITER);
  const step = (it, method, signature) => call(it, 'java.util.Iterator', method, signature);
  const scan = function* (value) {
    const it = iterator(value);
    while (step(it, 'hasNext', '()Z')) yield [step(it, 'next', '()' + OBJ), it];
  };
  const equal = (a, b) => a === b || (a != null && !!call(a, 'java.lang.Object', 'equals', '(' + OBJ + ')Z', [b]));
  const contains = (collection, value) => !!call(collection, 'java.util.Collection', 'contains', '(' + OBJ + ')Z', [value]);
  const add = value => !!coll('add', '(' + OBJ + ')Z', [value]);
  const signature = name + desc;
  const queue = base === 'java.util.AbstractQueue';
  const queueCall = (method, signature, values = []) => call(target, 'java.util.Queue', method, signature, values);
  const list = base === 'java.util.AbstractList' || base === 'java.util.AbstractSequentialList';
  const removeWhere = test => {
    let changed = false;
    for (const [value, it] of scan(target)) {
      if (test(value)) { step(it, 'remove', '()V'); changed = true; }
    }
    return changed;
  };
  switch (signature) {
    case 'isEmpty()Z': return () => coll('size', '()I') === 0;
    case 'contains(Ljava/lang/Object;)Z': return () => {
      for (const [value] of scan(target)) if (equal(args[0], value)) return true;
      return false;
    };
    case 'add(Ljava/lang/Object;)Z': return list ? () => {
      call(target, 'java.util.List', 'add', '(I' + OBJ + ')V', [coll('size', '()I'), args[0]]);
      return true;
    } : queue ? () => {
      if (!queueCall('offer', '(' + OBJ + ')Z', args)) throw new JavaThrowable('java.lang.IllegalStateException', 'Queue full');
      return true;
    } : unsupported;
    case 'remove()Ljava/lang/Object;':
    case 'element()Ljava/lang/Object;': return queue ? () => {
      const result = queueCall(name === 'remove' ? 'poll' : 'peek', '()' + OBJ);
      if (result == null) throw new JavaThrowable('java.util.NoSuchElementException');
      return result;
    } : null;
    case 'remove(Ljava/lang/Object;)Z': return () => {
      for (const [value, it] of scan(target)) if (equal(args[0], value)) { step(it, 'remove', '()V'); return true; }
      return false;
    };
    case 'containsAll(Ljava/util/Collection;)Z': return () => {
      for (const [value] of scan(args[0])) if (!contains(target, value)) return false;
      return true;
    };
    case 'addAll(Ljava/util/Collection;)Z': return () => {
      let changed = false;
      for (const [value] of scan(args[0])) changed = add(value) || changed;
      return changed;
    };
    case 'removeAll(Ljava/util/Collection;)Z':
    case 'retainAll(Ljava/util/Collection;)Z': return () => {
      if (args[0] == null) throw new JavaThrowable('java.lang.NullPointerException');
      return removeWhere(value => contains(args[0], value) === (name === 'removeAll'));
    };
    case 'clear()V': return () => {
      if (queue) { while (queueCall('poll', '()' + OBJ) != null) {} }
      else removeWhere(() => true);
    };
    case 'toArray()[Ljava/lang/Object;':
    case 'toArray([Ljava/lang/Object;)[Ljava/lang/Object;': return () => {
      const values = [...scan(target)].map(([value]) => value);
      if (!desc.startsWith('([')) return values;
      if (args[0] == null) throw new JavaThrowable('java.lang.NullPointerException');
      const output = args[0].data ?? args[0];
      if (output.length < values.length) return values;
      values.forEach((value, index) => { output[index] = value; });
      if (output.length > values.length) output[values.length] = null;
      return args[0];
    };
    case 'iterator()Ljava/util/Iterator;': return list && base === 'java.util.AbstractList' ? () => {
      let index = 0, last = -1;
      const it = new JavaIterator([]);
      it.hasNext = () => index < coll('size', '()I');
      it.next = () => {
        if (!it.hasNext()) throw new JavaThrowable('java.util.NoSuchElementException');
        last = index++;
        return call(target, 'java.util.List', 'get', '(I)' + OBJ, [last]);
      };
      it.remove = () => {
        if (last < 0) throw new JavaThrowable('java.lang.IllegalStateException');
        call(target, 'java.util.List', 'remove', '(I)' + OBJ, [last]);
        index = last;
        last = -1;
      };
      return it;
    } : null;
    case 'set(ILjava/lang/Object;)Ljava/lang/Object;':
    case 'add(ILjava/lang/Object;)V':
    case 'remove(I)Ljava/lang/Object;': return base === 'java.util.AbstractList' ? unsupported : null;
    case 'equals(Ljava/lang/Object;)Z': return base === 'java.util.AbstractSet' ? () => {
      const other = args[0];
      if (other === target) return true;
      if (!isInstance(other, 'java.util.Set') || coll('size', '()I') !== call(other, 'java.util.Set', 'size', '()I')) return false;
      return !!coll('containsAll', '(' + COLL + ')Z', [other]);
    } : null;
    case 'hashCode()I': return base === 'java.util.AbstractSet' ? () => {
      let hash = 0;
      for (const [value] of scan(target)) if (value != null) hash = (hash + call(value, 'java.lang.Object', 'hashCode', '()I')) | 0;
      return hash;
    } : null;
    default: return null;
  }
}
module.exports = { BASES, abstractMethod, isAbstractCollectionType };
