'use strict';
const { JavaThrowable } = require('./java-lang');
const P = 'net.minecraftforge.common.animation.', TIME = P + 'ITimeValue', VALUES = P + 'TimeValues';
const ref = name => 'L' + name.replace(/\./g, '/') + ';';
const T = ref(TIME), S = 'Ljava/lang/String;';
const f = Math.fround;
function floatCompare(a, b) {
  if (a < b) return -1;
  if (a > b) return 1;
  if (Object.is(a, b)) return 0;
  if (Number.isNaN(a)) return 1;
  if (Number.isNaN(b)) return -1;
  return Object.is(a, -0) ? -1 : 1;
}
function createAnimationValues(call) {
  const apply = (target, time) => f(call(target, TIME, 'apply', '(F)F', [f(time)]));
  const equals = (a, b) => a === b || a != null && !!call(a, 'java.lang.Object', 'equals', '(Ljava/lang/Object;)Z', [b]);
  const hash = value => value == null ? 0 : call(value, 'java.lang.Object', 'hashCode', '()I');
  const combine = (...values) => values.reduce((h, n) => (Math.imul(31, h) + n) | 0, 1);
  const floatHash = value => new Int32Array(Float32Array.of(value).buffer)[0];
  class Event {
    constructor(name, offset) { this.label = name; this.seconds = f(offset); }
    event() { return this.label; }
    offset() { return this.seconds; }
    compareTo(other) { return floatCompare(this.seconds, other.seconds); }
    toString() { return `Event{event=${this.label}, offset=${Number.isInteger(this.seconds) ? this.seconds.toFixed(1) : this.seconds}}`; }
  }
  class ConstValue {
    constructor(value) { this.value = f(value); }
    apply() { return this.value; }
    equals(other) { return this === other || other?.$javaClass === this.$javaClass && other.value === this.value; }
    hashCode() { return combine(floatHash(this.value)); }
  }
  class VariableValue extends ConstValue { setValue(value) { this.value = f(value); } }
  class SimpleExprValue {
    constructor(operators, args) { Object.assign(this, { operators, args }); }
    apply(time) {
      let result = f(time);
      for (let i = 0; i < this.operators.length; i++) {
        const arg = apply(call(this.args, 'java.util.List', 'get', '(I)Ljava/lang/Object;', [i]), time);
        switch (this.operators[i]) {
          case '+': result = f(result + arg); break;
          case '-': result = f(result - arg); break;
          case '*': result = f(result * arg); break;
          case '/': result = f(result / arg); break;
          case 'm': result = Math.min(result, arg); break;
          case 'M': result = Math.max(result, arg); break;
          case 'r': result = f(f(Math.floor(f(result / arg))) * arg); break;
          case 'R': result = f(f(Math.ceil(f(result / arg))) * arg); break;
          case 'f': result = f(result - Math.floor(f(result / arg)) * arg); break;
          case 'F': result = f(f(f(Math.ceil(f(result / arg))) * arg) - result); break;
        }
      }
      return result;
    }
    equals(other) { return other?.$javaClass === this.$javaClass && this.operators === other.operators && equals(this.args, other.args); }
    hashCode() { return combine(hash(this.operators), hash(this.args)); }
  }
  class CompositionValue {
    constructor(outer, inner) { Object.assign(this, { outer, inner }); }
    apply(time) { return apply(this.outer, apply(this.inner, time)); }
    equals(other) { return other?.$javaClass === this.$javaClass && equals(this.outer, other.outer) && equals(this.inner, other.inner); }
    hashCode() { return combine(hash(this.outer), hash(this.inner)); }
  }
  class ParameterValue {
    constructor(name, resolver) { Object.assign(this, { name, resolver, parameter: null }); }
    getName() { return this.name; }
    resolve() {
      if (this.parameter == null && this.resolver != null) this.parameter = call(this.resolver, 'java.util.function.Function', 'apply', '(Ljava/lang/Object;)Ljava/lang/Object;', [this.name]);
      if (this.parameter == null) throw new JavaThrowable('java.lang.IllegalArgumentException', "Couldn't resolve parameter value " + this.name);
      return this.parameter;
    }
    apply(time) { return apply(this.resolve(), time); }
    equals(other) { return this === other || other?.$javaClass === this.$javaClass && equals(this.resolve(), other.resolve()); }
    hashCode() { return hash(this.resolve()); }
  }
  const constructors = {}, parents = {};
  const bind = (name, type, sig, ancestry) => {
    Object.defineProperty(type.prototype, '$javaClass', { value: name });
    constructors[name] = { [sig]: args => new type(...args) };
    parents[name] = ancestry;
  };
  bind(P + 'Event', Event, '(' + S + 'F)V', ['java.lang.Comparable']);
  for (const [name, cls, sig] of [['ConstValue', ConstValue, '(F)V'], ['VariableValue', VariableValue, '(F)V'],
    ['SimpleExprValue', SimpleExprValue, '(' + S + 'Lcom/google/common/collect/ImmutableList;)V'],
    ['CompositionValue', CompositionValue, '(' + T + T + ')V'], ['ParameterValue', ParameterValue, '(' + S + 'Ljava/util/function/Function;)V']]) {
    bind(VALUES + '$' + name, cls, sig, name === 'ParameterValue' ? [TIME, 'net.minecraft.util.IStringSerializable'] : [TIME]);
  }
  const ID = VALUES + '$IdentityValue';
  const identity = Object.freeze({ $javaClass: ID, $enumName: 'INSTANCE', $ordinal: 0, getName: () => 'identity', apply: f });
  parents[ID] = [TIME, 'java.lang.Enum', 'net.minecraft.util.IStringSerializable'];
  return { constructors, parents, enums: { [ID]: { INSTANCE: identity } }, types: [VALUES, TIME] };
}
module.exports = { createAnimationValues };
