'use strict';
const { JavaThrowable } = require('./java-lang');
const fail = (type, text) => { throw new JavaThrowable(`java.${type}`, text); };

function byteStream(bytes) {
  let cursor = 0, mark = 0;
  return {
    $javaClass: 'java.io.ByteArrayInputStream', $byteStream: true,
    read(target, offset = 0, length) {
      if (target === undefined) return cursor < bytes.length ? bytes[cursor++] : -1;
      const data = target.data ?? target;
      length ??= data.length;
      if (offset < 0 || length < 0 || offset + length > data.length) fail('lang.IndexOutOfBoundsException');
      if (!length) return 0;
      const count = Math.min(length, bytes.length - cursor);
      for (let index = 0; index < count; index++) data[offset + index] = (bytes[cursor++] << 24) >> 24;
      return count || -1;
    },
    available: () => bytes.length - cursor,
    skip(count) { const span = Math.max(0, Math.min(Number(count), bytes.length - cursor)); cursor += span; return BigInt(span); },
    mark() { mark = cursor; }, reset() { cursor = mark; }, markSupported: () => true,
    close() {} // Closing ByteArrayInputStream has no effect in Java.
  };
}
function readSource(source, charset, fileRead, descriptor) {
  if (source == null) fail('lang.NullPointerException', 'Scanner source');
  if (typeof source === 'string') return source;
  if (descriptor.startsWith('(Ljava/io/File;')) source = fileRead(source);
  const label = String(charset?.name?.() ?? charset ?? 'utf-8');
  let decoder;
  try { decoder = new TextDecoder(label); }
  catch (_) { fail('lang.IllegalArgumentException', `Unsupported charset: ${label}`); }
  if (typeof source?.getText === 'function') return source.getText();
  if (source instanceof Uint8Array) return decoder.decode(source);
  if (typeof source?.read !== 'function') fail('lang.IllegalArgumentException', 'Unsupported Scanner source');
  if (descriptor.startsWith('(Ljava/lang/Readable;') || descriptor.startsWith('(Ljava/io/Reader;')) {
    const chars = [];
    for (let value; (value = source.read()) !== -1;) chars.push(String.fromCharCode(value));
    return chars.join('');
  }
  const bytes = [];
  for (let value; (value = source.read()) !== -1;) bytes.push(value & 255);
  return decoder.decode(Uint8Array.from(bytes));
}

class Scanner {
  constructor(source, charset, descriptor, fileRead) {
    this.$javaClass = 'java.util.Scanner';
    this.source = source;
    this.text = readSource(source, charset, fileRead, descriptor);
    this.cursor = 0; this.closed = false;
    this.useDelimiter('\\p{javaWhitespace}+');
  }
  ensureOpen() { if (this.closed) fail('lang.IllegalStateException', 'Scanner closed'); }
  useDelimiter(value) {
    this.ensureOpen();
    if (value == null) fail('lang.NullPointerException', 'delimiter');
    const source = typeof value.pattern === 'function' ? value.pattern() : String(value);
    const pattern = source.replace(/\\p\{javaWhitespace\}/g, '[\\t-\\r\\u001c-\\u0020\\u1680\\u2000-\\u2006\\u2008-\\u200a\\u2028\\u2029\\u205f\\u3000]')
      .replace(/\\A/g, '(?<![\\s\\S])').replace(/\\z/g, '(?![\\s\\S])').replace(/\\R/g, '(?:\\r\\n|[\\n\\r\\u0085\\u2028\\u2029])');
    const flags = typeof value.flags === 'function' ? value.flags() : 0;
    try { this.separator = new RegExp(pattern, 'g' + (flags & 2 ? 'i' : '') + (flags & 8 ? 'm' : '') + (flags & 32 ? 's' : '')); }
    catch (error) { fail('util.regex.PatternSyntaxException', error.message); }
    return this;
  }
  token() {
    this.ensureOpen();
    let start = this.cursor;
    const re = this.separator;
    re.lastIndex = start;
    let match = re.exec(this.text);
    if (match?.index === start) {
      start += match[0].length;
      re.lastIndex = start + (match[0].length === 0 ? 1 : 0);
      match = re.exec(this.text);
    }
    // A zero-width delimiter immediately after skipping a real delimiter
    // must not return an empty token without advancing the scanner.
    if (match?.index === start && !match[0].length) { re.lastIndex = start + 1; match = re.exec(this.text); }
    if (start >= this.text.length) return null;
    const end = match?.index ?? this.text.length;
    return { value: this.text.slice(start, end), end };
  }
  matches(value, pattern) {
    if (pattern === undefined) return true;
    if (typeof pattern?.matcher === 'function') return pattern.matcher(value).matches();
    try { return new RegExp(`^(?:${pattern})$(?![\\s\\S])`).test(value); }
    catch (error) { fail('util.regex.PatternSyntaxException', error.message); }
  }
  hasNext(pattern) { const token = this.token(); return token !== null && this.matches(token.value, pattern); }
  next(pattern) {
    const token = this.token();
    if (!token) fail('util.NoSuchElementException', 'No more tokens');
    if (!this.matches(token.value, pattern)) fail('util.InputMismatchException', 'Token does not match pattern');
    this.cursor = token.end;
    return token.value;
  }
  hasNextLine() { this.ensureOpen(); return this.cursor < this.text.length; }
  nextLine() {
    if (!this.hasNextLine()) fail('util.NoSuchElementException', 'No line found');
    const separator = /\r\n|[\n\r\u0085\u2028\u2029]/g;
    separator.lastIndex = this.cursor;
    const match = separator.exec(this.text);
    const line = this.text.slice(this.cursor, match?.index ?? this.text.length);
    this.cursor = match ? separator.lastIndex : this.text.length;
    return line;
  }
  close() { if (!this.closed) { this.closed = true; this.source?.close?.(); } }
}
module.exports = { Scanner, byteStream };
