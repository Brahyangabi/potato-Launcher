'use strict';
const HOLDER = 'net.minecraftforge.fml.common.registry.GameRegistry$ItemStackHolder';
class ItemStackHolderRef {
  constructor(field, item, meta, nbt, host) { Object.assign(this, { field, item, meta, nbt, host }); }
  apply() { const stack = this.host.makeItemStack(this.item, this.meta, 1, this.nbt); this.field.set(null, stack); return stack; }
}
class ItemStackHolderInjector {
  constructor(host) { this.host = host; this.holders = []; }
  findHolders(table) {
    const holderEntries = new Map();
    for (const entry of table.getAll(HOLDER)) {
      const owner = entry.getClassName(), name = entry.getObjectName(), info = entry.getAnnotationInfo();
      const get = key => info.get ? info.get(key) : info[key];
      const field = this.host.findStaticField(owner, name);
      if (!field) throw new Error(`Missing static item stack holder ${owner}.${name}`);
      holderEntries.set(`${owner}.${name}`, new ItemStackHolderRef(field, get('value'), get('meta') ?? 0, get('nbt') ?? '', this.host));
    }
    this.holders = [...holderEntries.values()];
  }
  inject() { return this.holders.map(holder => holder.apply()); }
}
class ExistingSubstitutionException extends Error {
  constructor(from, replacement) { super(`Substitution already registered for ${from}`); this.name = 'ExistingSubstitutionException'; this.from = from; this.replacement = replacement; }
}
class VillagerProfession {
  constructor(name, texture, zombieTexture) { Object.assign(this, { name, texture, zombieTexture }); this.careers = []; }
  getRegistryName() { return this.name; }
  getSkin() { return this.texture; }
  getZombieSkin() { return this.zombieTexture; }
  getCareer(id) { if (!this.careers.length) throw new Error('Profession has no careers'); return this.careers[id] ?? this.careers[0]; }
  getRandomCareer(random) { return random.nextInt(this.careers.length); }
}
class VillagerCareer {
  constructor(profession, name) { this.profession = profession; this.name = name; this.trades = []; this.id = profession.careers.push(this) - 1; }
  getName() { return this.name; }
  getId() { return this.id; }
  addTrade(level, ...trades) {
    if (!Number.isInteger(level) || level < 1) throw new RangeError('Trade level must be positive');
    while (this.trades.length < level) this.trades.push([]);
    this.trades[level - 1].push(...trades); return this;
  }
  getTrades(index) { return this.trades[index] ? Object.freeze([...this.trades[index]]) : null; }
}
class VillagerRegistry {
  constructor() { this.handlers = new Map(); this.professions = new Map(); }
  registerProfession(id, profession) {
    if (this.professions.has(id)) throw new ExistingSubstitutionException(id, profession);
    this.professions.set(id, profession);
  }
  registerVillageCreationHandler(handler) { this.handlers.set(handler.getComponentClass(), handler); }
  addExtraVillageComponents(weights, random, size) {
    for (const handler of this.handlers.values()) weights.push(handler.getVillagePieceWeight(random, size));
  }
  getVillageComponent(weight, ...args) { return this.handlers.get(weight.villagePieceClass)?.buildComponent(weight, ...args) ?? null; }
  setRandomProfession(entity, random) {
    if (!this.professions.size) throw new Error('No villager professions registered');
    entity.setProfession([...this.professions.keys()][random.nextInt(this.professions.size)]);
  }
}
const dyes = ['White','Orange','Magenta','LightBlue','Yellow','Lime','Pink','Gray','LightGray','Cyan','Purple','Blue','Brown','Green','Red','Black'].map(name => 'dye' + name);
function createDyeUtils(ore, byMetadata) {
  const optional = value => ({ isPresent: () => value != null, orElse: fallback => value ?? fallback,
    getAsInt() { if (value == null) throw new Error('No value present'); return value; } });
  function raw(stack) {
    if (!stack.isEmpty()) for (const id of ore.getOreIDs(stack)) {
      const index = dyes.indexOf(ore.getOreName(id)); if (index >= 0) return index;
    }
    return -1;
  }
  function damage(stack) { const meta = raw(stack); return meta < 0 ? -1 : 15 - meta; }
  return { isDye: stack => raw(stack) >= 0, rawMetaFromStack: raw, rawDyeDamageFromStack: damage,
    metaFromStack: stack => { const n = raw(stack); return optional(n < 0 ? null : n); },
    dyeDamageFromStack: stack => { const n = damage(stack); return optional(n < 0 ? null : n); },
    colorFromStack: stack => {
      const n = raw(stack), value = n < 0 ? null : byMetadata(n);
      return { isPresent: () => value != null, orElse: fallback => value ?? fallback,
        get() { if (value == null) throw new Error('No value present'); return value; } };
    } };
}
function ordered(nodes, edges) {
  const outgoing = new Map(nodes.map(node => [node, new Set()]));
  const degree = new Map(nodes.map(node => [node, 0]));
  for (const [before, after] of edges) if (outgoing.has(before) && degree.has(after) && !outgoing.get(before).has(after)) {
    outgoing.get(before).add(after); degree.set(after, degree.get(after) + 1);
  }
  const ready = nodes.filter(node => degree.get(node) === 0), result = [];
  for (let i = 0; i < ready.length; i++) {
    const node = ready[i]; result.push(node);
    for (const next of outgoing.get(node)) { const left = degree.get(next) - 1; degree.set(next, left); if (!left) ready.push(next); }
  }
  if (result.length !== nodes.length) {
    const remaining = nodes.filter(node => degree.get(node));
    throw Object.assign(new Error('Dependency cycle'), { firstBadNode: remaining[0], visitedNodes: remaining });
  }
  return result;
}
class ModSorter {
  constructor(mods, lookup, api) {
    this.mods = [...mods]; this.lookup = new Map(lookup ?? this.mods.map(mod => [mod.getModId(), mod]));
    api?.injectAPIModContainers(this.mods, this.lookup);
  }
  sort() {
    const edges = [], orderedGroups = [[], [], [], []];
    for (const mod of this.mods) {
      const before = [...mod.getDependants()].map(dep => dep.getLabel()), after = [...mod.getDependencies()].map(dep => dep.getLabel());
      if (mod.isImmutable()) { orderedGroups[0].push(mod); continue; }
      const early = before.includes('*'), late = after.includes('*');
      if (early && late) edges.push([mod, mod]);
      orderedGroups[early ? 1 : late ? 3 : 2].push(mod);
      for (const id of before) if (id !== '*') edges.push([mod, this.lookup.get(id)]);
      for (const id of after) if (id !== '*') edges.push([this.lookup.get(id), mod]);
    }
    const barriers = [Symbol('immutable'), Symbol('early'), Symbol('normal')];
    orderedGroups.forEach((group, i) => group.forEach(mod => {
      if (i > 0) edges.push([barriers[i - 1], mod]);
      if (i < barriers.length) edges.push([mod, barriers[i]]);
    }));
    edges.push([barriers[0], barriers[1]], [barriers[1], barriers[2]]);
    return ordered([...this.mods, ...barriers], edges).filter(mod => !barriers.includes(mod));
  }
}
class RecipeSorter {
  constructor(classOf = recipe => recipe.constructor) { this.classOf = classOf; this.entries = new Map(); this.categories = new Map(); this.priority = null; }
  register(name, recipe, category, dependencies = '') {
    if (!['SHAPED', 'SHAPELESS'].includes(category)) throw new Error('Unknown recipe category');
    const edges = dependencies.trim().split(/\s+/).filter(Boolean).map(dep => {
      const match = /^(before|after):(.+)$/.exec(dep);
      if (!match) throw new Error(`Invalid recipe dependency: ${dep}`);
      return match[1] === 'before' ? [name, match[2]] : [match[2], name];
    });
    this.entries.set(name, { recipe, edges }); this.setCategory(recipe, category); this.priority = null;
  }
  setCategory(recipe, category) { this.categories.set(recipe, category); }
  getCategory(recipe) { return this.categories.get(this.categories.has(recipe) ? recipe : this.classOf(recipe)) ?? 'UNKNOWN'; }
  sortCraftManager() {
    const order = ordered([...this.entries.keys()], [...this.entries.values()].flatMap(entry => entry.edges));
    this.priority = new Map(order.map((name, i) => [this.entries.get(name).recipe, order.length - i]));
  }
  compare(a, b) {
    const categories = ['UNKNOWN', 'SHAPELESS', 'SHAPED'];
    const size = recipe => { const ingredients = recipe.getIngredients(); return ingredients.size?.() ?? ingredients.length; };
    if (!this.priority) this.sortCraftManager();
    return categories.indexOf(this.getCategory(b)) - categories.indexOf(this.getCategory(a)) || size(b) - size(a) ||
      (this.priority.get(this.classOf(b)) ?? 0) - (this.priority.get(this.classOf(a)) ?? 0);
  }
}
class RandomAccessFileSeekableSource {
  constructor(file) { this.file = file; }
  seek(pos) { return this.file.seek(pos); }
  read(bytes, offset = 0, length = bytes.length - offset) { return this.file.read(bytes, offset, length); }
  length() { return this.file.length(); }
  close() { return this.file.close(); }
  readBuffer(buffer) {
    const bytes = new Int8Array(Math.min(buffer.remaining(), 65536));
    if (!bytes.length) return 0;
    const n = this.read(bytes); if (n > 0) buffer.put(bytes, 0, n); return n;
  }
}
module.exports = { ItemStackHolderRef, ItemStackHolderInjector, ExistingSubstitutionException, VillagerRegistry, VillagerProfession,
  VillagerCareer, createDyeUtils, ModSorter, RecipeSorter, RandomAccessFileSeekableSource };
