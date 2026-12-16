'use strict';
const { JavaThrowable } = require('./java-lang');
const P = 'net.minecraftforge.common.capabilities.', CAP = P + 'Capability', STORAGE = CAP + '$IStorage';
const MANAGER = P + 'CapabilityManager', PROVIDER = P + 'ICapabilityProvider', SERIAL = P + 'ICapabilitySerializable', INJECT = P + 'CapabilityInject';
const DISPATCHER = P + 'CapabilityDispatcher', NBTABLE = 'net.minecraftforge.common.util.INBTSerializable';
const ref = name => 'L' + name.replace(/\./g, '/') + ';';
const OBJ = 'Ljava/lang/Object;', STR = 'Ljava/lang/String;', MAP = 'Ljava/util/Map;';
const N = 'Lnet/minecraft/nbt/NBTTagCompound;', B = 'Lnet/minecraft/nbt/NBTBase;', FACE = 'Lnet/minecraft/util/EnumFacing;';
const query = '(' + ref(CAP) + FACE + ')';
const fail = (kind, message) => { throw new JavaThrowable('java.lang.' + kind, message); };
function createCapabilities({ call, create, items, instanceOf, injectTarget, log }) {
  const providers = new Map(), callbacks = new Map();
  class Capability {
    constructor(name, storage, factory) { Object.assign(this, { name, storage, factory }); }
    getName() { return this.name; }
    getStorage() { return this.storage; }
    getDefaultInstance() {
      try {
        if (this.factory.$class) return call(this.factory, 'java.lang.Class', 'newInstance', '()' + OBJ);
        return call(this.factory, 'java.util.concurrent.Callable', 'call', '()' + OBJ);
      } catch (cause) {
        if (!cause?.$throwable || instanceOf(cause, 'java.lang.RuntimeException') || instanceOf(cause, 'java.lang.Error')) throw cause;
        const error = new JavaThrowable('java.lang.RuntimeException', cause.message);
        error.$cause = cause;
        throw error;
      }
    }
    cast(value) { return value; }
    writeNBT(value, side) { return call(this.storage, STORAGE, 'writeNBT', '(' + ref(CAP) + OBJ + FACE + ')' + B, [this, value, side]); }
    readNBT(value, side, nbt) { call(this.storage, STORAGE, 'readNBT', '(' + ref(CAP) + OBJ + FACE + B + ')V', [this, value, side, nbt]); }
  }
  const nbt = (tag, name, desc, args) => call(tag, 'net.minecraft.nbt.NBTTagCompound', name, desc, args);
  class Dispatcher {
    constructor(map, parent) {
      this.providers = []; this.writers = [];
      const add = (name, provider) => {
        this.providers.push(provider);
        if (instanceOf(provider, NBTABLE)) this.writers.push([name, provider]);
      };
      if (parent != null) add('Parent', parent);
      for (const entry of items(call(map, 'java.util.Map', 'entrySet', '()Ljava/util/Set;'))) {
        const key = call(entry, 'java.util.Map$Entry', 'getKey', '()' + OBJ);
        add(call(key, 'java.lang.Object', 'toString', '()' + STR), call(entry, 'java.util.Map$Entry', 'getValue', '()' + OBJ));
      }
    }
    hasCapability(cap, side) { return this.providers.some(p => call(p, PROVIDER, 'hasCapability', query + 'Z', [cap, side])); }
    getCapability(cap, side) {
      for (const p of this.providers) {
        const value = call(p, PROVIDER, 'getCapability', query + OBJ, [cap, side]);
        if (value != null) return value;
      }
      return null;
    }
    serializeNBT() {
      const tag = create('net.minecraft.nbt.NBTTagCompound', '()V', []);
      for (const [name, writer] of this.writers) {
        const value = call(writer, NBTABLE, 'serializeNBT', '()' + B);
        nbt(tag, 'func_74782_a', '(' + STR + B + ')V', [name, value]);
      }
      return tag;
    }
    deserializeNBT(tag) {
      for (const [name, writer] of this.writers) if (nbt(tag, 'func_74764_b', '(' + STR + ')Z', [name])) {
        call(writer, NBTABLE, 'deserializeNBT', '(' + B + ')V', [nbt(tag, 'func_74781_a', '(' + STR + ')' + B, [name])]);
      }
    }
    areCompatible(other) {
      if (other == null) return this.writers.length === 0;
      if (!this.writers.length) return !other.writers.length;
      return !!call(this.serializeNBT(), 'net.minecraft.nbt.NBTTagCompound', 'equals', '(' + OBJ + ')Z', [other.serializeNBT()]);
    }
  }
  const manager = {
    $javaClass: MANAGER, $enumName: 'INSTANCE', $ordinal: 0,
    register(type, storage, factory) {
      if (type == null || storage == null || factory == null) fail('IllegalArgumentException', 'Capability registration requires type, storage and factory');
      const name = call(type, 'java.lang.Class', 'getName', '()' + STR);
      if (providers.has(name)) fail('IllegalStateException', 'Capability already registered: ' + name);
      const value = new Capability(name, storage, factory);
      providers.set(name, value);
      for (const inject of callbacks.get(name) ?? []) inject(value);
    },
    injectCapabilities(data) {
      const table = 'net.minecraftforge.fml.common.discovery.ASMDataTable', entry = table + '$ASMData';
      const records = call(data, table, 'getAll', '(' + STR + ')Ljava/util/Set;', [INJECT]);
      for (const record of items(records)) {
        const owner = call(record, entry, 'getClassName', '()' + STR);
        const target = call(record, entry, 'getObjectName', '()' + STR);
        const info = call(record, entry, 'getAnnotationInfo', '()' + MAP);
        const type = call(info, 'java.util.Map', 'get', '(' + OBJ + ')' + OBJ, ['value']);
        const raw = typeof type === 'string' ? type : type?.$class ?? type?.class ?? type?.className;
        if (typeof raw !== 'string') { log.warn('Invalid capability annotation at ' + owner + '.' + target); continue; }
        const name = raw.replace(/^L(.*);$/, '$1').replace(/\//g, '.');
        const inject = cap => {
          try { injectTarget(owner, target, cap); }
          catch (error) { log.warn('Unable to inject capability ' + name + ' at ' + owner + '.' + target, error); }
        };
        if (!callbacks.has(name)) callbacks.set(name, []);
        callbacks.get(name).push(inject);
      }
    }
  };
  for (const [name, cls] of [[CAP, Capability], [DISPATCHER, Dispatcher]]) Object.defineProperty(cls.prototype, '$javaClass', { value: name });
  return { manager, getRegistered: name => providers.get(name) ?? null, constructors: {
    [CAP]: { ['(' + STR + ref(STORAGE) + 'Ljava/util/concurrent/Callable;)V']: args => new Capability(...args) },
    [DISPATCHER]: { ['(' + MAP + ')V']: args => new Dispatcher(...args), ['(' + MAP + ref(PROVIDER) + ')V']: args => new Dispatcher(...args) }
  }, enums: { [MANAGER]: { INSTANCE: manager } }, parents: { [DISPATCHER]: [PROVIDER, NBTABLE], [SERIAL]: [PROVIDER, NBTABLE], [INJECT]: ['java.lang.annotation.Annotation'] },
  types: [PROVIDER, STORAGE] };
}
module.exports = { createCapabilities };
