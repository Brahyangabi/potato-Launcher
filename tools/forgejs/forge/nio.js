/* `java.nio` — the buffers a mod hands to GL.
 *
 * A 1.12.2 mod that builds geometry by hand does it the way the game does: it
 * allocates a direct buffer and writes floats or ints into it, then gives the
 * buffer to a GL call. 3dSkinLayers reads a skin texture back into one
 * (`ByteBuffer.allocateDirect`) and indexes it absolutely (`getInt(int)`,
 * `putInt(int,int)`) to walk the pixels, so a buffer is not optional decoration —
 * it is the mod's working memory.
 *
 * In a browser there is no native memory to map, so "direct" cannot mean what it
 * means on the JVM. What it *can* mean, and what everything here keeps, is java's
 * contract: a capacity fixed at allocation, a position and a limit that move the
 * way `Buffer` says they move, big-endian by default, and the bounds errors java
 * throws. The bytes live in a plain array — which is also what makes a GL read
 * able to write into one (see forge/gl.js).
 *
 * Only the parts of `java.nio` a mod actually reaches are here, and every one of
 * them is the real operation rather than a stub: a `flip()` that does not move the
 * limit, or a `putInt` that ignores the byte order, would corrupt geometry
 * silently, which is worse than not binding the method at all.
 */

const { JavaThrowable } = require('./java-lang');

const BYTE = 1;
const SHORT = 2;
const INT = 4;
const LONG = 8;
const FLOAT = 4;
const DOUBLE = 8;
const CHAR = 2;

const outOfBounds = (index, limit) =>
  new JavaThrowable('java.lang.IndexOutOfBoundsException',
    'index ' + index + ' out of bounds for limit ' + limit);

/* ---------- byte order ---------- */

class JavaByteOrder {
  constructor(name, little) {
    this.name = name;
    this.little = little;
  }
  toString() { return this.name; }
}

const BIG_ENDIAN = new JavaByteOrder('BIG_ENDIAN', false);
const LITTLE_ENDIAN = new JavaByteOrder('LITTLE_ENDIAN', true);

/* the order of the machine java runs on. A browser's typed arrays are defined to
 * be the platform's order, so a one-element probe says which it is — and the
 * answer is not guessed from `os.arch`, which this port reports separately. */
const NATIVE_ORDER = (function () {
  try {
    const probe = new Uint16Array([0x0102]);
    return new Uint8Array(probe.buffer)[0] === 0x02 ? LITTLE_ENDIAN : BIG_ENDIAN;
  } catch (e) {
    return BIG_ENDIAN;
  }
})();

/* ---------- the buffer every view is built on ----------
 *
 * `bytes` is the storage, `pos`/`lim`/`mark` the java `Buffer` state, `offset`
 * where this view starts inside the storage and `span` how much of it the view
 * owns. A `duplicate()` copies the state and shares the bytes; a `slice()` keeps
 * the bytes and resets the state, exactly as java does.
 */
class JavaBuffer {
  constructor(bytes, options) {
    const opts = options || {};
    this.bytes = bytes;
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    this.offset = opts.offset || 0;
    this.span = opts.span === undefined ? bytes.length : opts.span;
    this.elemSize = opts.elemSize || 1;
    this.pos = opts.pos || 0;
    this.lim = opts.lim === undefined ? this.span / this.elemSize : opts.lim;
    this.mark_ = -1;
    this.little = opts.little === undefined ? false : opts.little;
    this.readOnly = !!opts.readOnly;
    this.direct = !!opts.direct;
  }

  /* ---------- the state java's Buffer keeps ---------- */

  capacity() { return this.span / this.elemSize; }
  remaining() { return this.lim - this.pos; }
  hasRemaining() { return this.lim > this.pos; }
  isReadOnly() { return this.readOnly; }
  isDirect() { return this.direct; }
  /* In a browser there is no native memory, so every buffer really is backed by an
   * array — including one a mod asked to be "direct". `isDirect()` still answers
   * what was asked for, because that is what java's contract asks; `hasArray()`
   * answers whether there are elements to reach, and here there always are. */
  hasArray() { return true; }
  arrayOffset() { return this.offset; }

  order(value) {
    if (value === undefined || value === null) {
      return this.little ? LITTLE_ENDIAN : BIG_ENDIAN;
    }
    this.little = value === LITTLE_ENDIAN || value.little === true;
    return this;
  }

  position(value) {
    if (value === undefined) return this.pos;
    const at = value | 0;
    if (at < 0 || at > this.lim) throw outOfBounds(at, this.lim);
    this.pos = at;
    if (this.mark_ > at) this.mark_ = -1;
    return this;
  }

  limit(value) {
    if (value === undefined) return this.lim;
    const at = value | 0;
    if (at < 0 || at > this.capacity()) throw outOfBounds(at, this.capacity());
    this.lim = at;
    if (this.pos > at) this.pos = at;
    if (this.mark_ > at) this.mark_ = -1;
    return this;
  }

  mark() { this.mark_ = this.pos; return this; }
  reset() {
    if (this.mark_ < 0) throw new JavaThrowable('java.nio.InvalidMarkException', 'mark is not set');
    this.pos = this.mark_;
    return this;
  }
  rewind() { this.pos = 0; this.mark_ = -1; return this; }
  clear() { this.pos = 0; this.lim = this.capacity(); this.mark_ = -1; return this; }
  flip() { this.lim = this.pos; this.pos = 0; this.mark_ = -1; return this; }

  /* `compact()` is what a writer calls before reading more: the unread bytes move
   * to the front, the position lands after them, and the limit goes back to the
   * capacity. A read-only buffer cannot do it, as in java. */
  compact() {
    if (this.readOnly) throw new JavaThrowable('java.nio.ReadOnlyBufferException', 'compact');
    const left = this.remaining();
    if (left > 0) this.bytes.copyWithin(this.offset, this.offset + this.pos * this.elemSize,
      this.offset + this.lim * this.elemSize);
    this.pos = left;
    this.lim = this.capacity();
    this.mark_ = -1;
    return this;
  }

  /* ---------- absolute reads, the ones an index-addressed walk uses ---------- */

  check(index, size) {
    const at = index | 0;
    if (at < 0 || at + size > this.span) throw outOfBounds(at, this.span / this.elemSize);
    return this.offset + at * this.elemSize;
  }

  readByte(index) { return this.view.getInt8(this.check(index, BYTE)); }
  readUByte(index) { return this.view.getUint8(this.check(index, BYTE)); }
  readShort(index) { return this.view.getInt16(this.check(index, SHORT), this.little); }
  readChar(index) { return this.view.getUint16(this.check(index, CHAR), this.little); }
  readInt(index) { return this.view.getInt32(this.check(index, INT), this.little); }
  readLong(index) {
    const at = this.check(index, LONG);
    if (typeof this.view.getBigInt64 === 'function') return this.view.getBigInt64(at, this.little);
    /* an engine without 64-bit views still has to answer with the right number */
    const hi = this.view.getInt32(at, this.little);
    const lo = this.view.getInt32(at + 4, this.little);
    return BigInt(hi) * BigInt(4294967296) + BigInt(lo >>> 0);
  }
  readFloat(index) { return this.view.getFloat32(this.check(index, FLOAT), this.little); }
  readDouble(index) { return this.view.getFloat64(this.check(index, DOUBLE), this.little); }

  writeByte(index, value) { this.view.setInt8(this.check(index, BYTE), value & 0xff); }
  writeShort(index, value) { this.view.setInt16(this.check(index, SHORT), value | 0, this.little); }
  writeChar(index, value) {
    /* a `char` arrives as its code point, and a jar may pass a string of one */
    const code = typeof value === 'number' ? value : String(value).charCodeAt(0) | 0;
    this.view.setUint16(this.check(index, CHAR), code & 0xffff, this.little);
  }
  writeInt(index, value) { this.view.setInt32(this.check(index, INT), value | 0, this.little); }
  writeLong(index, value) {
    const at = this.check(index, LONG);
    const big = typeof value === 'bigint' ? value : BigInt(Math.trunc(Number(value) || 0));
    if (typeof this.view.setBigInt64 === 'function') {
      this.view.setBigInt64(at, big, this.little);
      return;
    }
    const lo = Number(big & BigInt(0xffffffff));
    const hi = Number((big >> BigInt(32)) & BigInt(0xffffffff));
    this.view.setInt32(at + (this.little ? 0 : 4), lo | 0, this.little);
    this.view.setInt32(at + (this.little ? 4 : 0), hi | 0, this.little);
  }
  writeFloat(index, value) { this.view.setFloat32(this.check(index, FLOAT), Number(value), this.little); }
  writeDouble(index, value) { this.view.setFloat64(this.check(index, DOUBLE), Number(value), this.little); }
}

/* A `byte[]` argument arrives as whatever the interpreter made of it: TeaVM-style
 * arrays carry `data`, java arrays carried by this port carry their elements
 * directly. Reading it one element at a time covers both, and keeps a mod's own
 * `byte[]` from being treated as bytes only when it happens to be typed. */
function elementsOf(array) {
  if (!array) return [];
  if (array.data && typeof array.data.length === 'number' && !Array.isArray(array)) {
    return array.data;
  }
  return array;
}

/* ---------- the typed views ---------- */

class JavaByteBuffer extends JavaBuffer {
  array_() { return new Int8Array(this.bytes.buffer, this.bytes.byteOffset, this.bytes.byteLength); }

  get(index) {
    if (index === undefined) {
      const at = this.pos;
      if (at >= this.lim) throw outOfBounds(at, this.lim);
      this.pos = at + 1;
      return this.readByte(at);
    }
    if (index && typeof index.length === 'number') return this.getInto(index, 0, index.length);
    return this.readByte(index);
  }
  getInto(target, at, length) {
    const out = elementsOf(target);
    for (let i = 0; i < length; i++) out[at + i] = this.readByte(this.pos + i);
    this.pos += length;
    return this;
  }
  put(index, value) {
    if (this.readOnly) throw new JavaThrowable('java.nio.ReadOnlyBufferException', 'put');
    if (index && typeof index.length === 'number') return this.putFrom(index, 0, index.length);
    if (value === undefined) {
      const at = this.pos;
      if (at >= this.lim) throw outOfBounds(at, this.lim);
      this.pos = at + 1;
      this.writeByte(at, index);
      return this;
    }
    this.writeByte(index, value);
    return this;
  }
  putFrom(source, at, length) {
    const from = elementsOf(source);
    for (let i = 0; i < length; i++) this.writeByte(this.pos + i, from[at + i]);
    this.pos += length;
    return this;
  }

  slice() {
    return new JavaByteBuffer(this.bytes, {
      offset: this.offset + this.pos, span: this.remaining(), elemSize: BYTE,
      little: this.little, readOnly: this.readOnly, direct: this.direct
    });
  }
  duplicate() {
    return new JavaByteBuffer(this.bytes, {
      offset: this.offset, span: this.span, elemSize: BYTE, pos: this.pos, lim: this.lim,
      little: this.little, readOnly: this.readOnly, direct: this.direct
    });
  }
  asReadOnlyBuffer() {
    return new JavaByteBuffer(this.bytes, {
      offset: this.offset, span: this.span, elemSize: BYTE, pos: this.pos, lim: this.lim,
      little: this.little, readOnly: true, direct: this.direct
    });
  }

  asFloatBuffer() { return this.viewOf(JavaFloatBuffer, FLOAT); }
  asIntBuffer() { return this.viewOf(JavaIntBuffer, INT); }
  asShortBuffer() { return this.viewOf(JavaShortBuffer, SHORT); }
  asLongBuffer() { return this.viewOf(JavaLongBuffer, LONG); }
  asDoubleBuffer() { return this.viewOf(JavaDoubleBuffer, DOUBLE); }
  asCharBuffer() { return this.viewOf(JavaCharBuffer, CHAR); }

  /* a view starts where this buffer's position is, and spans the bytes left */
  viewOf(Type, size) {
    const bytes = this.bytes;
    return new Type(bytes, {
      offset: this.offset + this.pos, span: this.remaining(), elemSize: size,
      little: this.little, readOnly: this.readOnly, direct: this.direct
    });
  }
}

/* the typed buffers differ only in element size and accessors, so they are one
 * shape with a table of four method names each */
function typedBuffer(Type, size, api) {
  Type.prototype.get = function (index) {
    if (index === undefined) {
      const at = this.pos;
      if (at >= this.lim) throw outOfBounds(at, this.lim);
      this.pos = at + 1;
      return this[api.read](at);
    }
    return this[api.read](index);
  };
  Type.prototype.put = function (index, value) {
    if (this.readOnly) throw new JavaThrowable('java.nio.ReadOnlyBufferException', 'put');
    if (value === undefined) {
      const at = this.pos;
      if (at >= this.lim) throw outOfBounds(at, this.lim);
      this.pos = at + 1;
      this[api.write](at, index);
      return this;
    }
    this[api.write](index, value);
    return this;
  };
  Type.prototype.array_ = JavaByteBuffer.prototype.array_;
  Type.prototype.duplicate = function () {
    return new Type(this.bytes, {
      offset: this.offset, span: this.span, elemSize: size, pos: this.pos, lim: this.lim,
      little: this.little, readOnly: this.readOnly, direct: this.direct
    });
  };
  Type.prototype.slice = function () {
    return new Type(this.bytes, {
      offset: this.offset + this.pos * size, span: this.remaining() * size, elemSize: size,
      little: this.little, readOnly: this.readOnly, direct: this.direct
    });
  };
  Type.prototype.asReadOnlyBuffer = function () {
    return new Type(this.bytes, {
      offset: this.offset, span: this.span, elemSize: size, pos: this.pos, lim: this.lim,
      little: this.little, readOnly: true, direct: this.direct
    });
  };
  return Type;
}

class JavaFloatBuffer extends JavaBuffer {}
class JavaIntBuffer extends JavaBuffer {}
class JavaShortBuffer extends JavaBuffer {}
class JavaLongBuffer extends JavaBuffer {}
class JavaDoubleBuffer extends JavaBuffer {}
class JavaCharBuffer extends JavaBuffer {}

typedBuffer(JavaFloatBuffer, FLOAT, { read: 'readFloat', write: 'writeFloat' });
typedBuffer(JavaIntBuffer, INT, { read: 'readInt', write: 'writeInt' });
typedBuffer(JavaShortBuffer, SHORT, { read: 'readShort', write: 'writeShort' });
typedBuffer(JavaLongBuffer, LONG, { read: 'readLong', write: 'writeLong' });
typedBuffer(JavaDoubleBuffer, DOUBLE, { read: 'readDouble', write: 'writeDouble' });
typedBuffer(JavaCharBuffer, CHAR, { read: 'readChar', write: 'writeChar' });

/* a `ByteBuffer` is also asked for the widening accessors by name — `getInt(int)`
 * on a byte buffer is the ordinary way to walk pixels — and those take a *byte*
 * index, so they are the absolute accessors with the element size built in */
['Short', 'Char', 'Int', 'Long', 'Float', 'Double'].forEach(name => {
  const size = { Short: SHORT, Char: CHAR, Int: INT, Long: LONG, Float: FLOAT, Double: DOUBLE }[name];
  JavaByteBuffer.prototype['get' + name] = function (index) {
    if (index === undefined) {
      const at = this.pos;
      if (at + size > this.lim) throw outOfBounds(at, this.lim);
      this.pos = at + size;
      return this['read' + name](at);
    }
    return this['read' + name](index);
  };
  JavaByteBuffer.prototype['put' + name] = function (index, value) {
    if (this.readOnly) throw new JavaThrowable('java.nio.ReadOnlyBufferException', 'put' + name);
    if (value === undefined) {
      const at = this.pos;
      if (at + size > this.lim) throw outOfBounds(at, this.lim);
      this.pos = at + size;
      this['write' + name](at, index);
      return this;
    }
    this['write' + name](index, value);
    return this;
  };
});

/* every buffer answers `array()` — the storage behind it, as a java byte array */
JavaBuffer.prototype.array = function () {
  if (this.readOnly) throw new JavaThrowable('java.nio.ReadOnlyBufferException', 'array');
  return this.array_();
};

/* `Buffer.toString()` is a field print in java; the identity is enough here, and
 * `equals`/`hashCode` come from `java.lang.Object` unless a buffer overrides them
 * (java's Buffer does not). */

function bytesOf(size) {
  const length = size | 0;
  if (length < 0) throw new JavaThrowable('java.lang.IllegalArgumentException', 'negative capacity: ' + length);
  return new Uint8Array(length);
}

const STATIC_METHODS = {
  'java.nio.ByteBuffer': {
    allocateDirect: size => new JavaByteBuffer(bytesOf(size), { direct: true }),
    allocate: size => new JavaByteBuffer(bytesOf(size), { direct: false }),
    wrap: (array, offset, length) => {
      const from = elementsOf(array);
      const at = offset === undefined ? 0 : offset | 0;
      const count = length === undefined ? from.length - at : length | 0;
      const bytes = new Uint8Array(count);
      for (let i = 0; i < count; i++) bytes[i] = from[at + i] & 0xff;
      return new JavaByteBuffer(bytes, {});
    }
  },
  'java.nio.FloatBuffer': {
    allocate: size => new JavaFloatBuffer(bytesOf((size | 0) * FLOAT), { elemSize: FLOAT }),
    wrap: (array, offset, length) => {
      const from = elementsOf(array);
      const at = offset === undefined ? 0 : offset | 0;
      const count = length === undefined ? from.length - at : length | 0;
      const bytes = new Uint8Array(count * FLOAT);
      const view = new DataView(bytes.buffer);
      for (let i = 0; i < count; i++) view.setFloat32(i * FLOAT, Number(from[at + i]) || 0, false);
      return new JavaFloatBuffer(bytes, { elemSize: FLOAT });
    }
  },
  'java.nio.IntBuffer': {
    allocate: size => new JavaIntBuffer(bytesOf((size | 0) * INT), { elemSize: INT }),
    wrap: (array, offset, length) => {
      const from = elementsOf(array);
      const at = offset === undefined ? 0 : offset | 0;
      const count = length === undefined ? from.length - at : length | 0;
      const bytes = new Uint8Array(count * INT);
      const view = new DataView(bytes.buffer);
      for (let i = 0; i < count; i++) view.setInt32(i * INT, from[at + i] | 0, false);
      return new JavaIntBuffer(bytes, { elemSize: INT });
    }
  },
  'java.nio.ByteOrder': {
    nativeOrder: () => NATIVE_ORDER
  }
};

const STATICS = {
  'java.nio.ByteOrder': {
    BIG_ENDIAN,
    LITTLE_ENDIAN
  }
};

const CLASSES = {};

module.exports = {
  STATIC_METHODS,
  STATICS,
  CLASSES,
  JavaBuffer,
  JavaByteBuffer,
  JavaFloatBuffer,
  JavaIntBuffer,
  JavaShortBuffer,
  JavaLongBuffer,
  JavaDoubleBuffer,
  JavaCharBuffer,
  JavaByteOrder,
  BIG_ENDIAN,
  LITTLE_ENDIAN,
  NATIVE_ORDER,
  elementsOf
};
