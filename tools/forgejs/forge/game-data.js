'use strict';

// Stages only hosted Forge registries; native TeaVM registries are not modified.
const BLOCKS = 'minecraft:blocks', ITEMS = 'minecraft:items';
function capture(registry) {
  return {
    names: new Map(registry.names), ids: new Map(registry.ids), values: new Map(registry.values),
    aliases: new Map(registry.aliases), blocked: new Set(registry.blocked),
    overrides: new Map([...registry.overrides].map(([key, history]) => [key, [...history]]))
  };
}
class GameData {
  #stages = new Map();
  constructor(manager, host = {}) { this.manager = manager; this.host = host; }
  snapshot(stage) {
    const registries = new Map();
    for (const [name, { registry }] of this.manager.registries) {
      registry.validateContent(); registries.set(name, capture(registry));
    }
    this.#stages.set(stage, registries);
  }
  vanillaSnapshot() { this.snapshot('VANILLA'); }
  freezeData() {
    this.snapshot('FROZEN');
    for (const { registry } of this.manager.registries.values()) registry.freeze();
    this.host.fireRemapEvent?.(new Map(), true);
  }
  restore(registry, saved, lock) {
    const before = capture(registry);
    const replacement = capture(saved);
    Object.assign(registry, replacement); registry.locked = lock;
    // Existing mod references can still hold delegates belonging to overrides.
    // Retarget them before notifying holders or remap listeners.
    for (const [name, row] of replacement.names) {
      const related = new Set([
        row.value, before.names.get(name)?.value,
        ...(before.overrides.get(name) ?? []), ...(replacement.overrides.get(name) ?? [])
      ]);
      for (const entry of related) entry?.delegate?.changeReference(row.value);
    }
    for (const [name, row] of before.names) if (!replacement.names.has(name)) {
      for (const entry of [row.value, ...(before.overrides.get(name) ?? [])]) entry.delegate?.changeReference(entry);
    }
    this.host.rebuildSlaveMaps?.(registry, before);
  }
  revert(stage, name, lock = true) {
    const saved = this.#stages.get(stage)?.get(String(name));
    const current = this.manager.registries.get(String(name))?.registry;
    if (!saved || !current) return false;
    this.restore(current, saved, lock); return true;
  }
  revertToFrozen() {
    if (!this.#stages.has('FROZEN')) return false;
    for (const name of this.#stages.get('FROZEN').keys()) this.revert('FROZEN', name);
    this.host.fireRemapEvent?.(new Map(), true);
    this.host.applyObjectHolders?.();
    return true;
  }
  fireCreateRegistryEvents() { this.host.postNewRegistry(); }
  fireRegistryEvents(filter = () => true) {
    const fire = name => {
      const entry = this.manager.registries.get(name);
      if (!entry || !filter(entry.key)) return false;
      this.host.postRegister(entry.key, entry.registry); return true;
    };
    for (const name of [BLOCKS, ITEMS]) if (fire(name)) this.host.applyObjectHolders?.();
    const names = [...this.manager.registries.keys()].filter(name => name !== BLOCKS && name !== ITEMS).sort();
    for (const name of names) fire(name);
    this.host.applyObjectHolders?.();
  }
}
module.exports = { GameData };
