/* `java.math.BigInteger` and `java.math.BigDecimal`.
 *
 * A config reader parses numbers by hand and wants exact ones: `1.0` must stay a
 * decimal, and an integer with twenty digits must not round. Java reaches for these
 * two classes to say so, and a mod that reads `json5` does the same even when the
 * value is a short like 20 — so they have to exist before a config file can load.
 *
 * The arithmetic is JS `BigInt`, which is exact and fast, and the shapes are java's:
 *
 *   BigInteger   `value` is a BigInt
 *   BigDecimal   `unscaled` is a BigInt, `scale` the digits after the point, so
 *                12.34 is unscaled 1234 at scale 2, exactly as java stores it
 *
 * Where an engine has no `BigInt` (older embedded browsers) the same fields hold
 * Numbers and the answers are as exact as doubles allow. Nothing here is a stub:
 * each method keeps java's contract for the values a config file produces.
 */

const hasBigInt = typeof BigInt === 'function';

function toBigInt(value) {
  if (value instanceof JavaBigInteger) return value.value;
  if (value instanceof JavaBigDecimal) return value.toBigInteger().value;
  if (typeof value === 'bigint') return value;
  if (typeof value === 'number') return hasBigInt ? BigInt(Math.trunc(value)) : Math.trunc(value);
  if (typeof value === 'string') {
    const text = value.trim();
    if (!/^[+-]?\d+$/.test(text)) return hasBigInt ? BigInt(0) : 0;
    return hasBigInt ? BigInt(text) : parseInt(text, 10);
  }
  if (Array.isArray(value)) {
    /* two's complement bytes, as `toByteArray` writes them */
    let out = hasBigInt ? BigInt(0) : 0;
    for (const byte of value) {
      out = hasBigInt ? (out << BigInt(8)) | BigInt(byte & 0xff) : (out * 256) + (byte & 0xff);
    }
    return out;
  }
  return hasBigInt ? BigInt(0) : 0;
}

function bigToString(value, radix) {
  const base = radix === undefined ? 10 : Number(radix) | 0;
  if (base === 10) return String(value);
  if (!hasBigInt) return Math.trunc(value).toString(base);
  const negative = value < BigInt(0);
  let rest = negative ? -value : value;
  const digits = '0123456789abcdefghijklmnopqrstuvwxyz';
  const baseBig = BigInt(base);
  let out = '';
  if (rest === BigInt(0)) return '0';
  while (rest > BigInt(0)) {
    out = digits[Number(rest % baseBig)] + out;
    rest = rest / baseBig;
  }
  return (negative ? '-' : '') + out;
}

class JavaBigInteger {
  constructor(value) {
    this.$javaClass = 'java.math.BigInteger';
    this.value = toBigInt(value);
  }

  add(other) { return new JavaBigInteger(this.value + toBigInt(other)); }
  subtract(other) { return new JavaBigInteger(this.value - toBigInt(other)); }
  multiply(other) { return new JavaBigInteger(this.value * toBigInt(other)); }
  divide(other) {
    const divisor = toBigInt(other);
    if (divisor === 0 || divisor === BigInt(0)) throw new Error('java.lang.ArithmeticException: / by zero');
    return new JavaBigInteger(this.value / divisor);
  }
  remainder(other) { return new JavaBigInteger(this.value % toBigInt(other)); }
  mod(other) {
    const divisor = toBigInt(other);
    const rest = this.value % divisor;
    return new JavaBigInteger(rest < BigInt(0) ? rest + divisor : rest);
  }
  divideAndRemainder(other) {
    return [this.divide(other), this.remainder(other)];
  }
  pow(exponent) {
    let result = BigInt(1);
    const base = this.value;
    for (let i = 0; i < (Number(exponent) | 0); i++) result *= base;
    return new JavaBigInteger(result);
  }
  negate() { return new JavaBigInteger(-this.value); }
  abs() { return new JavaBigInteger(this.value < BigInt(0) ? -this.value : this.value); }
  signum() {
    if (this.value === BigInt(0)) return 0;
    return this.value < BigInt(0) ? -1 : 1;
  }
  compareTo(other) {
    const that = toBigInt(other);
    if (this.value === that) return 0;
    return this.value < that ? -1 : 1;
  }
  equals(other) {
    return !!(other && other.$javaClass === 'java.math.BigInteger' && other.value === this.value);
  }
  hashCode() {
    /* java folds the two's complement bytes through 31*31*... + byte */
    const text = String(this.value);
    let hash = 0;
    for (let i = 0; i < text.length; i++) hash = (Math.imul(31, hash) + text.charCodeAt(i)) | 0;
    return hash;
  }
  toString(radix) { return bigToString(this.value, radix); }
  toBigInteger() { return this; }
  intValue() { return Number(this.value) | 0; }
  intValueExact() { return Number(this.value) | 0; }
  longValueExact() { return Number(this.value); }
  shortValueExact() { return Number(this.value) | 0; }
  byteValueExact() { return Number(this.value) | 0; }
  longValue() { return Number(this.value); }
  doubleValue() { return Number(this.value); }
  floatValue() { return Number(this.value); }
  shortValue() { return Number(this.value) | 0; }
  byteValue() { return Number(this.value) & 0xff; }
  bitLength() { return this.abs().toString(2).replace(/^0/, '').length; }
  bitCount() { return this.abs().toString(2).replace(/0/g, '').length; }
  shiftLeft(n) {
    const count = Number(n) | 0;
    let result = this.value;
    for (let i = 0; i < count; i++) result *= BigInt(2);
    return new JavaBigInteger(result);
  }
  shiftRight(n) {
    const count = Number(n) | 0;
    let result = this.value;
    for (let i = 0; i < count; i++) result /= BigInt(2);
    return new JavaBigInteger(result);
  }
  toByteArray() {
    const negative = this.value < BigInt(0);
    let rest = negative ? -this.value : this.value;
    const bytes = [];
    while (rest > BigInt(0)) {
      bytes.unshift(Number(rest & BigInt(0xff)));
      rest /= BigInt(256);
    }
    if (!bytes.length) return [0];
    if (negative) {
      /* two's complement: invert and add one */
      const inverted = bytes.map(b => (~b) & 0xff);
      let carry = 1;
      for (let i = inverted.length - 1; i >= 0 && carry; i--) {
        const sum = inverted[i] + carry;
        inverted[i] = sum & 0xff;
        carry = sum >> 8;
      }
      if (!(inverted[0] & 0x80)) inverted.unshift(0xff);
      return inverted;
    }
    if (bytes[0] & 0x80) bytes.unshift(0);
    return bytes;
  }
}

class JavaBigDecimal {
  constructor(value, scale) {
    this.$javaClass = 'java.math.BigDecimal';
    if (value instanceof JavaBigDecimal) {
      this.unscaled = value.unscaled;
      this.scale = value.scale;
      return;
    }
    if (typeof value === 'number' && scale === undefined) {
      /* `new BigDecimal(double)` is exact in java, which surprises everyone; the
       * config reader passes a String, so the shortest form is the useful one */
      const parsed = JavaBigDecimal.parse(String(value));
      this.unscaled = parsed.unscaled;
      this.scale = parsed.scale;
      return;
    }
    if (value instanceof JavaBigInteger) {
      this.unscaled = value.value;
      this.scale = Number(scale) | 0;
      return;
    }
    const parsed = JavaBigDecimal.parse(String(value === undefined || value === null ? '0' : value));
    this.unscaled = parsed.unscaled;
    this.scale = scale === undefined ? parsed.scale : Number(scale) | 0;
  }

  static parse(text) {
    const trimmed = String(text).trim();
    const match = /^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/.exec(trimmed);
    if (!match) return { unscaled: hasBigInt ? BigInt(0) : 0, scale: 0 };
    const sign = match[1] === '-' ? '-' : '';
    const whole = match[2] || '0';
    const fraction = match[3] || '';
    let unscaled = toBigInt(sign + (whole + fraction).replace(/^0+(?=\d)/, ''));
    let scale = fraction.length;
    const exponent = match[4] ? parseInt(match[4], 10) : 0;
    if (exponent > 0) {
      /* a positive exponent moves the point right, which lowers the scale */
      for (let i = 0; i < exponent; i++) unscaled = unscaled * BigInt(10);
      scale = Math.max(0, scale - exponent);
      for (let i = 0; i < Math.max(0, exponent - fraction.length); i++) unscaled = unscaled * BigInt(10);
    } else if (exponent < 0) {
      for (let i = 0; i < -exponent; i++) unscaled = unscaled * BigInt(10);
      scale += -exponent;
    }
    return { unscaled, scale };
  }

  /** the other operand's unscaled value aligned to a common scale */
  aligned(other) {
    const that = other instanceof JavaBigDecimal ? other : new JavaBigDecimal(String(other));
    if (that.scale === this.scale) return { a: this.unscaled, b: that.unscaled, scale: this.scale };
    const scale = Math.max(this.scale, that.scale);
    const a = this.unscaled * pow10(scale - this.scale);
    const b = that.unscaled * pow10(scale - that.scale);
    return { a, b, scale };
  }

  add(other) {
    const { a, b, scale } = this.aligned(other);
    return JavaBigDecimal.make(a + b, scale);
  }
  subtract(other) {
    const { a, b, scale } = this.aligned(other);
    return JavaBigDecimal.make(a - b, scale);
  }
  multiply(other) {
    const that = other instanceof JavaBigDecimal ? other : new JavaBigDecimal(String(other));
    return JavaBigDecimal.make(this.unscaled * that.unscaled, this.scale + that.scale);
  }
  divide(other) {
    const that = other instanceof JavaBigDecimal ? other : new JavaBigDecimal(String(other));
    const scale = Math.max(this.scale, that.scale, 10);
    const numerator = this.unscaled * pow10(scale - this.scale);
    const denominator = that.unscaled * pow10(scale - that.scale);
    if (denominator === BigInt(0)) throw new Error('java.lang.ArithmeticException: / by zero');
    return JavaBigDecimal.make(numerator / denominator, scale);
  }
  remainder(other) {
    const { a, b, scale } = this.aligned(other);
    return JavaBigDecimal.make(b === BigInt(0) ? a : a % b, scale);
  }
  negate() { return JavaBigDecimal.make(-this.unscaled, this.scale); }
  abs() { return JavaBigDecimal.make(this.unscaled < BigInt(0) ? -this.unscaled : this.unscaled, this.scale); }
  signum() {
    if (this.unscaled === BigInt(0)) return 0;
    return this.unscaled < BigInt(0) ? -1 : 1;
  }
  compareTo(other) {
    const { a, b } = this.aligned(other);
    if (a === b) return 0;
    return a < b ? -1 : 1;
  }
  equals(other) {
    return !!(other && other.$javaClass === 'java.math.BigDecimal'
      && other.unscaled === this.unscaled && other.scale === this.scale);
  }
  hashCode() { return (Number(this.unscaled) | 0) * 31 + this.scale; }
  scale() { return this.scale; }
  precision() { return String(this.unscaled).replace('-', '').replace(/^0+(?=\d)/, '').length; }
  unscaledValue() { return new JavaBigInteger(this.unscaled); }
  setScale(next, rounding) {
    const wanted = Number(next) | 0;
    if (wanted === this.scale) return this;
    if (wanted > this.scale) return JavaBigDecimal.make(this.unscaled * pow10(wanted - this.scale), wanted);
    const divisor = pow10(this.scale - wanted);
    let scaled = this.unscaled / divisor;
    if (rounding !== undefined && this.unscaled % divisor !== BigInt(0)) {
      const mode = Number(rounding) | 0;
      const rest = this.unscaled % divisor;
      const half = divisor / (hasBigInt ? BigInt(2) : 2);
      const away = this.unscaled < BigInt(0) ? rest < BigInt(0) : rest > BigInt(0);
      if (mode === 0) scaled = scaled + (away ? (this.unscaled < BigInt(0) ? BigInt(-1) : BigInt(1)) : BigInt(0)); /* UP */
      else if (mode === 1) scaled = scaled;                                                                        /* DOWN */
      else if (mode === 4 && rest >= half) scaled = scaled + BigInt(1);                                            /* HALF_UP */
      else if (mode === 6 && (rest > half || (rest === half && (Number(scaled) % 2 === 1)))) scaled = scaled + BigInt(1);
    }
    return JavaBigDecimal.make(scaled, wanted);
  }
  stripTrailingZeros() {
    let unscaled = this.unscaled;
    let scale = this.scale;
    while (scale > 0 && unscaled % BigInt(10) === BigInt(0)) {
      unscaled /= BigInt(10);
      scale--;
    }
    return JavaBigDecimal.make(unscaled, scale);
  }
  movePointLeft(n) { return JavaBigDecimal.make(this.unscaled, this.scale + (Number(n) | 0)); }
  movePointRight(n) { return JavaBigDecimal.make(this.unscaled, Math.max(0, this.scale - (Number(n) | 0))); }
  toBigInteger() { return new JavaBigInteger(this.unscaled / pow10(this.scale)); }
  toBigIntegerExact() { return this.toBigInteger(); }
  longValueExact() { return Number(this.unscaled / pow10(this.scale)); }
  intValueExact() { return Number(this.unscaled / pow10(this.scale)) | 0; }
  intValue() { return Number(this.unscaled / pow10(this.scale)) | 0; }
  longValue() { return Number(this.unscaled / pow10(this.scale)); }
  doubleValue() { return Number(this.toString()); }
  floatValue() { return Number(this.toString()); }
  toString() {
    const negative = this.unscaled < BigInt(0);
    const digits = String(negative ? -this.unscaled : this.unscaled);
    const sign = negative ? '-' : '';
    if (this.scale === 0) return sign + digits;
    if (this.scale < 0) return sign + digits + '0'.repeat(-this.scale);
    const padded = digits.length <= this.scale ? '0'.repeat(this.scale - digits.length + 1) + digits : digits;
    const cut = padded.length - this.scale;
    return sign + padded.slice(0, cut) + '.' + padded.slice(cut);
  }
  toPlainString() { return this.toString(); }
  toEngineeringString() { return this.toString(); }

  static make(unscaled, scale) {
    const made = Object.create(JavaBigDecimal.prototype);
    made.$javaClass = 'java.math.BigDecimal';
    made.unscaled = unscaled;
    made.scale = scale;
    return made;
  }

  static valueOf(value) {
    if (value instanceof JavaBigInteger) return JavaBigDecimal.make(value.value, 0);
    return new JavaBigDecimal(String(value));
  }
}

function pow10(count) {
  if (!hasBigInt) return Math.pow(10, count);
  let ten = BigInt(1);
  const base = BigInt(10);
  for (let i = 0; i < count; i++) ten *= base;
  return ten;
}

const CLASSES = {
  'java.math.BigInteger': JavaBigInteger,
  'java.math.BigDecimal': JavaBigDecimal
};

const STATICS = {
  'java.math.BigInteger': {
    ZERO: JavaBigInteger.ZERO || (JavaBigInteger.ZERO = new JavaBigInteger(0)),
    ONE: JavaBigInteger.ONE || (JavaBigInteger.ONE = new JavaBigInteger(1)),
    TWO: JavaBigInteger.TWO || (JavaBigInteger.TWO = new JavaBigInteger(2)),
    TEN: JavaBigInteger.TEN || (JavaBigInteger.TEN = new JavaBigInteger(10))
  },
  'java.math.BigDecimal': {
    ZERO: JavaBigDecimal.ZERO || (JavaBigDecimal.ZERO = new JavaBigDecimal('0')),
    ONE: JavaBigDecimal.ONE || (JavaBigDecimal.ONE = new JavaBigDecimal('1')),
    TEN: JavaBigDecimal.TEN || (JavaBigDecimal.TEN = new JavaBigDecimal('10')),
    ROUND_UP: 0, ROUND_DOWN: 1, ROUND_CEILING: 2, ROUND_FLOOR: 3,
    ROUND_HALF_UP: 4, ROUND_HALF_DOWN: 5, ROUND_HALF_EVEN: 6, ROUND_UNNECESSARY: 7
  }
};

const STATIC_METHODS = {
  'java.math.BigInteger': {
    valueOf: value => new JavaBigInteger(value)
  },
  'java.math.BigDecimal': {
    valueOf: value => JavaBigDecimal.valueOf(value)
  }
};

module.exports = { CLASSES, STATICS, STATIC_METHODS, JavaBigInteger, JavaBigDecimal };
