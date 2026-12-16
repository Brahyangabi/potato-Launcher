'use strict';
class IExtendedBlockState {
  #clean;
  #values;
  constructor(container, clean, values) { this.container = container; this.#clean = clean; this.#values = new Map(values); }
  getClean() { return this.#clean; }
  getUnlistedNames() { return [...this.#values.keys()]; }
  getUnlistedProperties() { return new Map(this.#values); }
  getValue(property) {
    if (this.#values.has(property)) return this.#values.get(property);
    return this.#clean.getValue(property);
  }
  withProperty(property, value) {
    if (!this.#values.has(property)) {
      const clean = this.#clean.withProperty(property, value);
      return clean === this.#clean ? this : this.container.state(clean, this.#values);
    }
    if (value != null && !property.isValid(value)) throw new Error('Invalid unlisted property value');
    if (this.#values.get(property) === (value ?? null)) return this;
    const values = new Map(this.#values); values.set(property, value ?? null);
    return this.container.state(this.#clean, values);
  }
}
class ExtendedBlockState {
  constructor(block, listed, unlisted) {
    this.block = block; this.listed = Object.freeze([...listed]); this.unlisted = Object.freeze([...new Set(unlisted)]); this.canonical = new WeakMap();
  }
  getUnlistedProperties() { return this.unlisted; }
  state(clean, values = new Map(this.unlisted.map(property => [property, null]))) {
    if (!this.unlisted.length) return clean;
    if ([...values.values()].some(value => value != null)) return new IExtendedBlockState(this, clean, values);
    if (!this.canonical.has(clean)) this.canonical.set(clean, new IExtendedBlockState(this, clean, this.unlisted.map(property => [property, null])));
    return this.canonical.get(clean);
  }
}
class ObjectHolderRef {
  constructor(field, name, host) {
    this.field = field; this.name = name; this.host = host;
    this.registry = field.isStatic && field.isFinal ? host.registryFor(field.type) : null;
  }
  isValid() { return !!this.registry; }
  apply() {
    if (!this.isValid() || !this.registry.containsKey(this.name) || this.registry.isDummied?.(this.name)) return false;
    const value = this.registry.getValue(this.name);
    if (value == null) return false;
    this.host.writeStatic(this.field, value); return true;
  }
}
class ObjectHolderRegistry {
  constructor(host) { this.host = host; this.holders = new Map(); }
  findObjectHolders(table) {
    for (const declaration of this.host.readDeclarations(table)) {
      const { field, owner, name } = declaration;
      if (!name || (!name.includes(':') && !owner)) throw new Error('Object holder requires a registry name and namespace');
      const ref = new ObjectHolderRef(field, name.includes(':') ? name : `${owner}:${name}`, this.host);
      if (ref.isValid()) this.holders.set(field, ref);
    }
  }
  applyObjectHolders() {
    let applied = 0;
    for (const ref of this.holders.values()) {
      try { if (ref.apply()) applied++; }
      catch (error) { if (!this.host.warn) throw error; this.host.warn(ref.field, error); }
    }
    this.host.postApplied?.();
    return applied;
  }
}
const Clips = Object.freeze({
  getModelClipNode(location, name, host) {
    const optional = host.getModelOrMissing(location).getClip(name);
    const child = typeof optional?.orElse === 'function' ? optional.orElse(null) : optional;
    if (!child) host.missingClip?.(location, name);
    const clip = child ?? { apply: () => host.identityJointClip, pastEvents: () => [] };
    return Object.freeze({ location, name, apply: joint => clip.apply(joint), pastEvents: (last, now) => clip.pastEvents(last, now) });
  }
});
module.exports = { ExtendedBlockState, IExtendedBlockState, ObjectHolderRef, ObjectHolderRegistry, Clips };
