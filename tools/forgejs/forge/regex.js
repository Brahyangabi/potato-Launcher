'use strict';
const { JavaThrowable } = require('./java-lang');
const P = 'java.util.regex.Pattern', M = 'java.util.regex.Matcher';
const fail = (type, message) => { throw new JavaThrowable(type, message); };
const escape = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const value = x => {
  if (x == null) fail('java.lang.NullPointerException');
  return String(x);
};
class Pattern {
  constructor(source, flags = 0) {
    this.$javaClass = P;
    this.source = value(source);
    this.bits = flags;
    this.syntax = flags & 16 ? escape(this.source) : this.source.replace(/\\Q([\s\S]*?)(?:\\E|$)/g, (_, s) => escape(s));
    if (flags & ~0x1ff) fail('java.lang.IllegalArgumentException', 'Unknown regex flags');
    if (flags & (1 | 4 | 128 | 256) || !(flags & 16) && /\(\?>|\(\?[a-zA-Z-]+[:)]|&&(?![^[]*\[)|(?:[+*?]|\{\d+(?:,\d*)?\})\+|\\[AZzGRhHvVpP]/.test(this.syntax)) {
      fail('java.lang.UnsupportedOperationException', 'Unsupported Java regex construct: ' + this.source);
    }
    this.jsFlags = (flags & 2 ? 'i' : '') + (flags & 8 ? 'm' : '') + (flags & 32 ? 's' : '') + (flags & 64 ? 'u' : '');
    try { this.regex(''); } catch (e) { fail('java.util.regex.PatternSyntaxException', e.message); }
  }
  regex(flags, source = this.syntax) { return new RegExp(source, this.jsFlags + flags); }
  pattern() { return this.source; }
  flags() { return this.bits; }
  toString() { return this.source; }
  matcher(input) { return new Matcher(this, value(input)); }
  split(input, limit = 0) {
    input = value(input);
    const regex = this.regex('g'), parts = [];
    let match, end = 0;
    while ((limit <= 0 || parts.length + 1 < limit) && (match = regex.exec(input))) {
      if (match[0] || match.index) {
        parts.push(input.slice(end, match.index));
        end = match.index + match[0].length;
      }
      if (!match[0]) regex.lastIndex = advance(input, regex.lastIndex, regex.unicode);
    }
    if (!parts.length) return [input];
    parts.push(input.slice(end));
    if (!limit) while (parts.length && parts[parts.length - 1] === '') parts.pop();
    return parts;
  }
}
const advance = (s, i, unicode) => i + (unicode && s.codePointAt(i) > 0xffff ? 2 : 1);
class Matcher {
  constructor(pattern, input) { this.$javaClass = M; this.compiled = pattern; this.reset(input); }
  pattern() { return this.compiled; }
  reset(input = this.input) { this.input = value(input); this.next = 0; this.match = null; return this; }
  find(start) {
    if (start !== undefined) {
      if (start < 0 || start > this.input.length) fail('java.lang.IndexOutOfBoundsException', 'Illegal start index');
      this.reset(); this.next = start;
    }
    const regex = this.compiled.regex('gd'); regex.lastIndex = this.next;
    return this.record(regex.exec(this.input));
  }
  record(match) {
    this.match = match;
    this.next = !match ? this.input.length + 1 : match.index + match[0].length;
    if (match && !match[0]) this.next = advance(this.input, this.next, this.compiled.jsFlags.includes('u'));
    return !!match;
  }
  matches() { return this.record(this.compiled.regex('yd', '(?:' + this.compiled.syntax + ')(?![\\s\\S])').exec(this.input)); }
  lookingAt() { return this.record(this.compiled.regex('yd').exec(this.input)); }
  select(group) {
    if (!this.match) fail('java.lang.IllegalStateException', 'No match found');
    const named = typeof group === 'string';
    if (named ? !Object.hasOwn(this.match.groups || {}, group) : group < 0 || group >= this.match.length) {
      fail(named ? 'java.lang.IllegalArgumentException' : 'java.lang.IndexOutOfBoundsException', 'No group ' + group);
    }
    return named ? this.match.indices.groups[group] : this.match.indices[group];
  }
  start(group = 0) { return this.select(group)?.[0] ?? -1; }
  end(group = 0) { return this.select(group)?.[1] ?? -1; }
  group(group = 0) { const range = this.select(group); return range ? this.input.slice(...range) : null; }
  groupCount() { return this.compiled.regex('', '(?:' + this.compiled.syntax + ')|').exec('').length - 1; }
  replacement(text) {
    text = value(text);
    let output = '';
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (ch === '\\') {
        if (++i === text.length) fail('java.lang.IllegalArgumentException', 'character to be escaped is missing');
        output += text[i];
      } else if (ch === '$') {
        if (++i === text.length) fail('java.lang.IllegalArgumentException', 'Illegal group reference');
        let group = '';
        if (text[i] === '{') {
          const end = text.indexOf('}', ++i);
          if (end < 0 || !/^[A-Za-z][A-Za-z0-9]*$/.test(text.slice(i, end))) fail('java.lang.IllegalArgumentException', 'named capturing group is missing');
          group = text.slice(i, end); i = end;
          if (!Object.hasOwn(this.match.groups || {}, group)) fail('java.lang.IllegalArgumentException', 'No group ' + group);
        } else {
          if (text[i] < '0' || text[i] > '9') fail('java.lang.IllegalArgumentException', 'Illegal group reference');
          group = text[i];
          while (i + 1 < text.length && text[i + 1] >= '0' && text[i + 1] <= '9') group += text[++i];
          const number = Number(group);
          if (number >= this.match.length) fail('java.lang.IndexOutOfBoundsException', 'No group ' + group);
          group = number;
        }
        output += this.group(group) ?? '';
      } else output += ch;
    }
    return output;
  }
  replace(replacement, all) {
    replacement = value(replacement);
    this.reset();
    let output = '', end = 0;
    while (this.find()) {
      output += this.input.slice(end, this.start()) + this.replacement(replacement);
      end = this.end();
      if (!all) break;
    }
    output += this.input.slice(end);
    this.reset();
    return output;
  }
  replaceAll(replacement) { return this.replace(replacement, true); }
  replaceFirst(replacement) { return this.replace(replacement, false); }
}
const statics = { [P]: { compile: (source, flags) => new Pattern(source, flags), quote: s => '\\Q' + value(s).replace(/\\E/g, '\\E\\\\E\\Q') + '\\E',
  matches: (source, input) => new Pattern(source).matcher(input).matches() },
  [M]: { quoteReplacement: s => value(s).replace(/[\\$]/g, '\\$&') } };
const constants = { UNIX_LINES: 1, CASE_INSENSITIVE: 2, COMMENTS: 4, MULTILINE: 8, LITERAL: 16, DOTALL: 32, UNICODE_CASE: 64, CANON_EQ: 128, UNICODE_CHARACTER_CLASS: 256 };
module.exports = { statics, fields: { [P]: constants } };
