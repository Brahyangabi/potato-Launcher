'use strict';
const { JavaThrowable } = require('./java-lang');

const ARRAY = '(\\[(?:[ZBCSIJFD]|Ljava/lang/Object;))';
const COPY = new RegExp('^\\(' + ARRAY + '(I{1,2})\\)\\1$');
const FILL = new RegExp('^\\(' + ARRAY + '(II)?([ZBCSIJFD]|Ljava/lang/Object;)\\)V$');
const EQUALS = new RegExp('^\\(' + ARRAY + '\\1\\)Z$');
const fail = type => { throw new JavaThrowable('java.lang.' + type); };
const storage = value => {
  if (value == null) fail('NullPointerException');
  return value.data ?? value;
};

function arrayMethod(name, desc) {
  let match;
  if (name === 'sort' && desc === '([I)V') {
    return value => { storage(value).sort((a, b) => a - b); };
  }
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
