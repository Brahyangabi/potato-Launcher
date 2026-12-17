'use strict';
const { JavaThrowable } = require('./java-lang');
const { JavaList, ImmutableListView, ImmutableSetView, ImmutableJavaMap } = require('./jdk');
const OBJECT = 'Ljava/lang/Object;';
const PREDICATE = 'java.util.function.Predicate';
const CONSUMER = 'java.util.function.Consumer';
const ITERATOR = 'java.util.Iterator';
const LIST = 'java.util.List';
const collectionOwner = /^java\.util\.(?:Collection|List|Set|SortedSet|NavigableSet|Queue|Deque|(?:Abstract|Array|Linked)List|(?:Abstract|Hash|LinkedHash|Tree)Set|AbstractCollection|Vector|Stack)$/;
const npe = () => { throw new JavaThrowable('java.lang.NullPointerException'); };
const unsupported = () => { throw new JavaThrowable('java.lang.UnsupportedOperationException'); };

function createCollectionDefaults(call, items, isReadOnly) {
  const accept = (consumer, value) => call(consumer, CONSUMER, 'accept', '(' + OBJECT + ')V', [value]);
  const test = (predicate, value) => !!call(predicate, PREDICATE, 'test', '(' + OBJECT + ')Z', [value]);
  const comparator = (cmp, a, b) => {
    if (cmp != null) return call(cmp, 'java.util.Comparator', 'compare', '(' + OBJECT + OBJECT + ')I', [a, b]);
    if (a == null || b == null) return npe();
    if (typeof a === typeof b && ['string', 'number', 'bigint', 'boolean'].includes(typeof a)) {
      if (typeof a === 'number') {
        if (Number.isNaN(a) || Number.isNaN(b)) return Number.isNaN(a) ? (Number.isNaN(b) ? 0 : 1) : -1;
        if (a === 0 && b === 0) return Number(Object.is(b, -0)) - Number(Object.is(a, -0));
      }
      return a < b ? -1 : a > b ? 1 : 0;
    }
    return call(a, 'java.lang.Comparable', 'compareTo', '(' + OBJECT + ')I', [b]);
  };
  const requireMutable = value => { if (value instanceof ImmutableListView || value instanceof ImmutableSetView || isReadOnly(value)) unsupported(); };
  const sort = (list, compare) => {
    if (list == null) return npe();
    requireMutable(list);
    const sorted = [...items(list)].sort((a, b) => comparator(compare, a, b));
    sorted.forEach((value, i) => call(list, LIST, 'set', '(I' + OBJECT + ')' + OBJECT, [i, value]));
  };
  const mapOwner = /^java\.util\.(?:Map|SortedMap|NavigableMap|AbstractMap|HashMap|LinkedHashMap|TreeMap|IdentityHashMap|concurrent\.ConcurrentMap|concurrent\.ConcurrentHashMap)$/;
  const mapMethods = new Map([
    ['getOrDefault(' + OBJECT + OBJECT + ')' + OBJECT, 'getOrDefault'],
    ['putIfAbsent(' + OBJECT + OBJECT + ')' + OBJECT, 'putIfAbsent'],
    ['remove(' + OBJECT + OBJECT + ')Z', 'remove'],
    ['replace(' + OBJECT + OBJECT + ')' + OBJECT, 'replace'],
    ['replace(' + OBJECT + OBJECT + OBJECT + ')Z', 'replaceIf'],
    ['computeIfAbsent(' + OBJECT + 'Ljava/util/function/Function;)' + OBJECT, 'computeIfAbsent'],
    ['computeIfPresent(' + OBJECT + 'Ljava/util/function/BiFunction;)' + OBJECT, 'computeIfPresent'],
    ['compute(' + OBJECT + 'Ljava/util/function/BiFunction;)' + OBJECT, 'compute'],
    ['merge(' + OBJECT + OBJECT + 'Ljava/util/function/BiFunction;)' + OBJECT, 'merge'],
    ['forEach(Ljava/util/function/BiConsumer;)V', 'forEach'],
    ['replaceAll(Ljava/util/function/BiFunction;)V', 'replaceAll']
  ]);
  const apply = (fn, values) => call(fn, 'java.util.function.' + (values.length === 1 ? 'Function' : 'BiFunction'),
    'apply', '(' + OBJECT.repeat(values.length) + ')' + OBJECT, values);
  const equal = (a, b) => a === b || (a != null && !!call(a, 'java.lang.Object', 'equals', '(' + OBJECT + ')Z', [b]));
  const mapDefault = (method, map, args) => {
    if (map == null) return npe();
    if (map instanceof ImmutableJavaMap && !['getOrDefault', 'forEach'].includes(method)) unsupported();
    const invoke = (name, desc, ...args) => call(map, 'java.util.Map', name, desc, args);
    const [key, value, extra] = args;
    if (method === 'forEach' || method === 'replaceAll') {
      if (key == null) return npe();
      const entries = invoke('entrySet', '()Ljava/util/Set;');
      for (const entry of items(entries)) {
        const get = name => call(entry, 'java.util.Map$Entry', name, '()' + OBJECT);
        const k = get('getKey'), v = get('getValue');
        if (method === 'forEach') call(key, 'java.util.function.BiConsumer', 'accept', '(' + OBJECT + OBJECT + ')V', [k, v]);
        else call(entry, 'java.util.Map$Entry', 'setValue', '(' + OBJECT + ')' + OBJECT, [apply(key, [k, v])]);
      }
      return;
    }
    if ((method.startsWith('compute') && value == null) || (method === 'merge' && (value == null || extra == null))) return npe();
    const previous = invoke('get', '(' + OBJECT + ')' + OBJECT, key);
    const present = () => previous != null || !!invoke('containsKey', '(' + OBJECT + ')Z', key);
    const put = next => invoke('put', '(' + OBJECT + OBJECT + ')' + OBJECT, key, next);
    const remove = () => invoke('remove', '(' + OBJECT + ')' + OBJECT, key);
    switch (method) {
      case 'getOrDefault': return present() ? previous : value;
      case 'putIfAbsent': return previous == null ? put(value) : previous;
      case 'remove': if (!present() || !equal(previous, value)) return false; remove(); return true;
      case 'replace': return present() ? put(value) : null;
      case 'replaceIf': if (!present() || !equal(previous, value)) return false; put(extra); return true;
      case 'computeIfAbsent': {
        if (previous != null) return previous;
        const next = apply(value, [key]);
        if (next != null) put(next);
        return next ?? null;
      }
      case 'computeIfPresent': if (previous == null) return null; break;
    }
    const next = method === 'merge' ? (previous == null ? value : apply(extra, [previous, value])) : apply(value, [key, previous]);
    if (next != null) put(next); else if (present()) remove();
    return next ?? null;
  };
  return function resolve(spec) {
    const { owner, name, desc, receiver, args = [] } = spec;
    const collection = collectionOwner.test(owner);
    if (spec.kind === 'invokestatic') {
      if (owner === 'java.util.Collections' && name === 'sort' &&
          ['(Ljava/util/List;)V', '(Ljava/util/List;Ljava/util/Comparator;)V'].includes(desc)) return () => sort(...args);
      return null;
    }
    if (mapOwner.test(owner)) {
      const method = mapMethods.get(name + desc);
      if (method) return () => mapDefault(method, receiver, args);
    }
    if (name === 'forEach' && (owner === 'java.lang.Iterable' || collection) && desc === '(Ljava/util/function/Consumer;)V') return () => {
      if (receiver == null || args[0] == null) return npe();
      for (const item of items(receiver)) accept(args[0], item);
    };
    if (name === 'forEachRemaining' && ['java.util.Iterator', 'java.util.ListIterator'].includes(owner) &&
        desc === '(Ljava/util/function/Consumer;)V') return () => {
      if (receiver == null || args[0] == null) return npe();
      while (call(receiver, ITERATOR, 'hasNext', '()Z')) accept(args[0], call(receiver, ITERATOR, 'next', '()' + OBJECT));
    };
    if (collection && name === 'removeIf' && desc === '(Ljava/util/function/Predicate;)Z') return () => {
      if (receiver == null || args[0] == null) return npe();
      requireMutable(receiver);
      if (receiver instanceof JavaList && receiver.$javaClass === 'java.util.ArrayList') {
        const kept = receiver.items.filter(item => !test(args[0], item));
        if (kept.length === receiver.items.length) return false;
        // Keep existing iterators' backing array rather than swapping it out.
        for (let i = 0; i < kept.length; i++) receiver.items[i] = kept[i];
        receiver.items.length = kept.length;
        return true;
      }
      const it = call(receiver, 'java.lang.Iterable', 'iterator', '()Ljava/util/Iterator;');
      let changed = false;
      while (call(it, ITERATOR, 'hasNext', '()Z')) {
        if (test(args[0], call(it, ITERATOR, 'next', '()' + OBJECT))) {
          call(it, ITERATOR, 'remove', '()V'); changed = true;
        }
      }
      return changed;
    };
    if (collection && name === 'replaceAll' && desc === '(Ljava/util/function/UnaryOperator;)V') return () => {
      if (receiver == null || args[0] == null) return npe();
      requireMutable(receiver);
      const size = call(receiver, LIST, 'size', '()I');
      for (let i = 0; i < size; i++) {
        const value = call(receiver, LIST, 'get', '(I)' + OBJECT, [i]);
        const next = call(args[0], 'java.util.function.UnaryOperator', 'apply', '(' + OBJECT + ')' + OBJECT, [value]);
        call(receiver, LIST, 'set', '(I' + OBJECT + ')' + OBJECT, [i, next]);
      }
    };
    if ((collection || owner === 'net.minecraft.util.NonNullList') && name === 'sort' &&
        desc === '(Ljava/util/Comparator;)V') return () => sort(receiver, args[0]);
    return null;
  };
}
module.exports = { createCollectionDefaults };
