'use strict';
const { JavaThrowable } = require('./java-lang');
const OBJ = 'Ljava/lang/Object;', STR = 'Ljava/lang/String;';

function lenientFormat(template, values) {
  const source = String(template);
  let from = 0, i = 0, out = '';
  while (i < values.length) {
    const at = source.indexOf('%s', from);
    if (at < 0) break;
    out += source.slice(from, at) + String(values[i++]);
    from = at + 2;
  }
  out += source.slice(from);
  if (i < values.length) out += ' [' + values.slice(i).map(String).join(', ') + ']';
  return out;
}

function precondition(name, desc) {
  const fail = (type, message) => { throw new JavaThrowable('java.lang.' + type, message); };
  const checkType = { checkNotNull: 'NullPointerException', checkState: 'IllegalStateException', checkArgument: 'IllegalArgumentException' }[name];
  if (checkType && Object.hasOwn({ checkNotNull: 1, checkState: 1, checkArgument: 1 }, name)) {
    const nullable = name === 'checkNotNull';
    const head = '(' + (nullable ? OBJ : 'Z');
    const tail = ')' + (nullable ? OBJ : 'V');
    if (!desc.startsWith(head) || !desc.endsWith(tail)) return null;
    const message = desc.slice(head.length, -tail.length);
    if (message !== '' && message !== OBJ && !/^Ljava\/lang\/String;(?:\[Ljava\/lang\/Object;|(?:[CIJZ]|Ljava\/lang\/Object;){1,4})$/.test(message)) return null;
    return (value, ...args) => {
      if (nullable ? value != null : !!value) return nullable ? value : undefined;
      let text;
      if (message === OBJ) text = String(args[0]);
      else if (message) {
        let values = args.slice(1);
        if (message.endsWith('[Ljava/lang/Object;')) values = args[1] == null ? ['(Object[])null'] : Array.from(args[1].data ?? args[1]);
        else (message.slice(STR.length).match(/C|I|J|Z|Ljava\/lang\/Object;/g) || []).forEach((type, i) => {
          if (type === 'C') values[i] = String.fromCharCode(values[i]);
          else if (type === 'Z') values[i] = !!values[i];
        });
        text = lenientFormat(args[0], values);
      }
      fail(checkType, text);
    };
  }
  if (['checkElementIndex', 'checkPositionIndex'].includes(name) && ['(II)I', '(IILjava/lang/String;)I'].includes(desc)) {
    const element = name === 'checkElementIndex';
    return (index, size, label = 'index') => {
      if (index >= 0 && (element ? index < size : index <= size)) return index;
      if (index < 0) fail('IndexOutOfBoundsException', `${label} (${index}) must not be negative`);
      if (size < 0) fail('IllegalArgumentException', `negative size: ${size}`);
      fail('IndexOutOfBoundsException', `${label} (${index}) must not be ${element ? 'greater than or equal to' : 'greater than'} size (${size})`);
    };
  }
  if (name === 'checkPositionIndexes' && desc === '(III)V') return (start, end, size) => {
    precondition('checkPositionIndex', '(IILjava/lang/String;)I')(start, size, 'start index');
    precondition('checkPositionIndex', '(IILjava/lang/String;)I')(end, size, 'end index');
    if (end < start) fail('IndexOutOfBoundsException', `end index (${end}) must not be less than start index (${start})`);
  };
  return null;
}
module.exports = { precondition };
