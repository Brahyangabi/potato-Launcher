'use strict';
const { ImmutableListView, ImmutableSetView, sameMapKey } = require('./jdk');
const { JavaThrowable } = require('./java-lang');
const PREFIX = 'com.google.common.collect.Immutable';
const nonNull = value => {
  if (value == null) throw new JavaThrowable('java.lang.NullPointerException');
  return value;
};
const bounds = () => { throw new JavaThrowable('java.lang.IndexOutOfBoundsException'); };

class ImmutableList extends ImmutableListView {
  constructor(values) {
    super(values.map(nonNull));
    this.$javaClass = PREFIX + 'List';
  }
  get(index) {
    if (index < 0 || index >= this.size()) return bounds();
    return super.get(index);
  }
  indexOf(value) { return this.items.findIndex(item => sameMapKey(value, item)); }
  lastIndexOf(value) { return this.items.findLastIndex(item => sameMapKey(value, item)); }
  contains(value) { return this.indexOf(value) >= 0; }
  subList(from, to) {
    if (from < 0 || to > this.size() || from > to) return bounds();
    return new ImmutableList(this.items.slice(from, to));
  }
  asList() { return this; }
  reverse() { return new ImmutableList(this.items.slice().reverse()); }
  listIterator(start = 0) {
    if (start < 0 || start > this.size()) return bounds();
    let index = start;
    const list = this;
    const exhausted = () => { throw new JavaThrowable('java.util.NoSuchElementException'); };
    const reject = () => { throw new JavaThrowable('java.lang.UnsupportedOperationException'); };
    return {
      $javaClass: 'java.util.ListIterator',
      hasNext: () => index < list.size(), next: () => index < list.size() ? list.get(index++) : exhausted(),
      hasPrevious: () => index > 0, previous: () => index > 0 ? list.get(--index) : exhausted(),
      nextIndex: () => index, previousIndex: () => index - 1,
      remove: reject, set: reject, add: reject
    };
  }
  iterator() { return this.listIterator(); }
}

class ImmutableSet extends ImmutableSetView {
  constructor(values) {
    const unique = [];
    for (const value of values) {
      nonNull(value);
      if (!unique.some(item => sameMapKey(value, item))) unique.push(value);
    }
    super(unique);
    this.$javaClass = PREFIX + 'Set';
  }
  contains(value) { return [...this.set].some(item => sameMapKey(value, item)); }
  asList() { return new ImmutableList([...this.set]); }
  iterator() { return this.asList().iterator(); }
}

class Builder {
  constructor(type) { this.type = type; this.values = []; this.$javaClass = PREFIX + type + '$Builder'; }
  add(value) { this.values.push(nonNull(value)); return this; }
  addAll(values) { for (const value of values) this.add(value); return this; }
  build() { return this.type === 'List' ? new ImmutableList(this.values) : new ImmutableSet(this.values); }
}
module.exports = { PREFIX, ImmutableList, ImmutableSet, Builder, nonNull };
