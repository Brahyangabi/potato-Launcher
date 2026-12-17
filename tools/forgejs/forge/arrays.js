'use strict';
const { JavaThrowable } = require('./java-lang');

const ARRAY = '(\\[(?:[ZBCSIJFD]|Ljava/lang/Object;))';
const COPY = new RegExp('^\\(' + ARRAY + '(I{1,2})\\)\\1$');
const FILL = new RegExp('^\\(' + ARRAY + '(II)?([ZBCSIJFD]|Ljava/lang/Object;)\\)V$');
const EQUALS = new RegExp('^\\(' + ARRAY + '\\1\\)Z$');
const SORT = new RegExp('^\\(' + ARRAY + '(II)?\\)V$');
const fail = type => { throw new JavaThrowable('java.lang.' + type); };
const storage = value => {
  if (value == null) fail('NullPointerException');
  return value.data ?? value;
};

function arrayMethod(name, desc) {
  let match;
  if ((name === 'copyOf' || name === 'copyOfRange') && (match = COPY.exec(desc)) &&
      match[2].length === (name === 'copyOf' ? 1 : 2)) {
    return (value, first, last) => {
      const source = storage(value);
      const start = name === 'copyOf' ? 0 : first;
      const end = name === 'copyOf' ? first : last;
      if (end < start) fail(name === 'copyOf' ? 'NegativeArraySizeException' : 'IllegalArgumentException');
      if (start < 0 || start > source.length) fail('ArrayIndexOutOfBoundsException');
      const component = match[1].slice(1);
      const result = component === 'I' ? new Int32Array(end - start) :
        new Array(end - start).fill(component[0] === 'L' ? null : component === 'J' ? 0n : 0);
      for (let i = start; i < Math.min(end, source.length); i++) result[i - start] = source[i];
      return result;
    };
  }
  if (name === 'fill' && (match = FILL.exec(desc)) && match[1].slice(1) === match[3]) {
    return (value, ...args) => {
      const data = storage(value);
      const [start, end, item] = match[2] ? args : [0, data.length, args[0]];
      if (start > end) fail('IllegalArgumentException');
      if (start < 0 || end > data.length) fail('ArrayIndexOutOfBoundsException');
      data.fill(item, start, end);
    };
  }
  if (name === 'sort' && (match = SORT.exec(desc)) && match[1] !== '[Ljava/lang/Object;') {
    return (value, from, to) => {
      const data = storage(value), start = match[2] ? from : 0, end = match[2] ? to : data.length;
      if (end < start) fail('IllegalArgumentException');
      if (start < 0 || end > data.length) fail('ArrayIndexOutOfBoundsException');
      const compare = (a, b) => {
        if (Number.isNaN(a) || Number.isNaN(b)) return Number.isNaN(a) ? (Number.isNaN(b) ? 0 : 1) : -1;
        if (a === b) return (a === 0 && b === 0 && (match[1] === '[F' || match[1] === '[D')) ? Number(Object.is(b, -0)) - Number(Object.is(a, -0)) : 0;
        return a < b ? -1 : 1;
      };
      const sorted = Array.from(data).slice(start, end).sort(compare);
      for (let i = 0; i < sorted.length; i++) data[start + i] = sorted[i];
    };
  }
  if (name === 'equals' && (match = EQUALS.exec(desc)) && match[1] !== '[Ljava/lang/Object;') {
    return (left, right) => {
      if (left === right) return true;
      if (left == null || right == null) return false;
      const a = storage(left), b = storage(right);
      if (a.length !== b.length) return false;
      const equal = ['[F', '[D'].includes(match[1]) ? Object.is : (x, y) => x === y;
      return a.every((item, i) => equal(item, b[i]));
    };
  }
  return null;
}

module.exports = { arrayMethod };
