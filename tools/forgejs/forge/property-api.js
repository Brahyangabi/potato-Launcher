'use strict';
const { JavaThrowable } = require('./java-lang');
const P = 'net.minecraftforge.common.property.', PROP = P + 'IUnlistedProperty';
const R = 'net.minecraftforge.registries.', DELEGATE = R + 'IRegistryDelegate';
const MODEL = 'net.minecraftforge.common.model.IModelState', NATIVE = 'net.minecraft.block.properties.IProperty';
const ref = name => 'L' + name.replace(/\./g, '/') + ';';
const OBJ = 'Ljava/lang/Object;', S = 'Ljava/lang/String;', C = 'Ljava/lang/Class;';
const floatCompare = (a, b) => a < b ? -1 : a > b ? 1 : Object.is(a, b) ? 0 : Number.isNaN(a) ? 1 : Number.isNaN(b) ? -1 : Object.is(a, -0) ? -1 : 1;
function createPropertyApi({ call, classToken }) {
  const get = (object, owner, name, desc, ...args) => call(object, owner, name, desc, args);
  const str = v => get(v, 'java.lang.Object', 'toString', '()' + S);
  class FloatProperty {
    constructor(name, ...args) {
      this.name = name;
      if (args.length === 2) {
        const [min, max] = args.map(Math.fround);
        if (floatCompare(min, max) > 0) throw new JavaThrowable('java.lang.IllegalArgumentException', 'Invalid float range');
        this.valid = v => floatCompare(v, min) >= 0 && floatCompare(v, max) <= 0;
      } else if (args.length) this.valid = v => !!get(args[0], 'com.google.common.base.Predicate', 'apply', '(' + OBJ + ')Z', v);
      else this.valid = () => true;
    }
    getName() { return this.name; }
    isValid(value) { return this.valid(value); }
    getType() { return classToken('java.lang.Float'); }
    valueToString(value) {
      if (value == null) throw new JavaThrowable('java.lang.NullPointerException');
      if (Object.is(value, -0)) return '-0.0';
      return Number.isInteger(value) ? value.toFixed(1) : String(value);
    }
  }
  class Adapter {
    constructor(parent) { this.parent = parent; }
    getName() { return get(this.parent, NATIVE, 'func_177701_a', '()' + S); }
    getType() { return get(this.parent, NATIVE, 'func_177699_b', '()' + C); }
    isValid(value) {
      const allowed = get(this.parent, NATIVE, 'func_177700_c', '()Ljava/util/Collection;');
      return get(allowed, 'java.util.Collection', 'contains', '(' + OBJ + ')Z', value);
    }
    valueToString(value) { return get(this.parent, NATIVE, 'func_177702_a', '(Ljava/lang/Comparable;)' + S, value); }
  }
  class Delegate {
    constructor(referent, type) { this.referent = referent; this.registryType = type; this.registryName = null; }
    get() { return this.referent; }
    name() { return this.registryName; }
    type() { return this.registryType; }
    changeReference(value) { this.referent = value; }
    setName(name) { this.registryName = name; }
    equals(other) {
      return other instanceof Delegate && (this.registryName === other.registryName || this.registryName != null &&
        get(this.registryName, 'java.lang.Object', 'equals', '(' + OBJ + ')Z', other.registryName));
    }
    hashCode() { return (31 + (this.registryName == null ? 0 : get(this.registryName, 'java.lang.Object', 'hashCode', '()I'))) | 0; }
  }
  const constructors = {}, parents = {};
  for (const [name, cls, descs, parent] of [
    [P + 'PropertyFloat', FloatProperty, ['(' + S + ')V', '(' + S + 'FF)V', '(' + S + 'Lcom/google/common/base/Predicate;)V'], PROP],
    [P + 'Properties$PropertyAdapter', Adapter, ['(' + ref(NATIVE) + ')V'], PROP],
    [R + 'RegistryDelegate', Delegate, ['(' + OBJ + C + ')V'], DELEGATE]
  ]) {
    Object.defineProperty(cls.prototype, '$javaClass', { value: name }); parents[name] = [parent];
    constructors[name] = Object.fromEntries(descs.map(desc => [desc, args => new cls(...args)]));
  }
  const ANIMATION = P + 'Properties$1';
  parents[ANIMATION] = [PROP];
  const animation = { $javaClass: ANIMATION, getName: () => 'forge_animation', isValid: () => true,
    getType: () => classToken(MODEL), valueToString: str };
  let staticProperty;
  return { constructors, parents, types: [PROP, DELEGATE], statics: { [P + 'Properties']: { toUnlisted: p => new Adapter(p) } },
    fields: { [P + 'Properties']: { AnimationProperty: animation, get StaticProperty() {
      return staticProperty ??= get(undefined, 'net.minecraft.block.properties.PropertyBool', 'func_177716_a', '(' + S + ')Lnet/minecraft/block/properties/PropertyBool;', 'static');
    } } } };
}
module.exports = { createPropertyApi };
