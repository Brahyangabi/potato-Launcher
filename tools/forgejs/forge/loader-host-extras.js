'use strict';
class IModGuiFactory {
  constructor(factory, minecraft) { this.factory = factory; factory.initialize(minecraft); }
  hasConfigGui() { return this.factory.hasConfigGui(); }
  createConfigGui(parent) { return this.hasConfigGui() ? this.factory.createConfigGui(parent) : null; }
  runtimeGuiCategories() {
    const groups = new Map();
    for (const { parent, child } of this.factory.runtimeGuiCategories() ?? []) {
      if (!groups.has(parent)) groups.set(parent, new Set()); groups.get(parent).add(child);
    }
    return new Map([...groups].sort(([a], [b]) => a === b ? 0 : a === 'Help' ? -1 : b === 'Help' ? 1 : a.localeCompare(b)));
  }
}
class IEntitySelectorFactory {
  constructor() { this.factories = new Set(); }
  register(factory) { this.factories.add(factory); }
  select(entities, args, selector, sender, position) {
    const predicates = [...this.factories].flatMap(factory => [...factory.createPredicates(args, selector, sender, position)]);
    return [...entities].filter(entity => predicates.every(predicate => typeof predicate === 'function' ? predicate(entity) : predicate.apply(entity)));
  }
}
class IFuelHandler {
  constructor() { this.handlers = new Set(); }
  register(handler) { this.handlers.add(handler); }
  getBurnTime(stack) { let time = 0; for (const handler of this.handlers) time = Math.max(time, handler.getBurnTime(stack)); return time; }
}
class IWorldGenerator {
  constructor(host) { this.host = host; this.generators = new Map(); }
  register(generator, weight) { this.generators.set(generator, weight); }
  generate(seed, x, z, world, generator, provider) {
    const random = this.host.random(BigInt(seed));
    const xSeed = BigInt(random.nextLong()) >> 3n, zSeed = BigInt(random.nextLong()) >> 3n;
    const chunkSeed = BigInt.asIntN(64, (xSeed * BigInt(x) + zSeed * BigInt(z)) ^ BigInt(seed));
    for (const [entry] of [...this.generators].sort((a, b) => a[1] - b[1])) {
      random.setSeed(chunkSeed); entry.generate(random, x, z, world, generator, provider);
    }
  }
}
class ICrashCallable {
  constructor() { this.details = []; }
  register(callable) { this.details.push(callable); }
  enhance(category) { for (const detail of this.details) category.addDetail(detail.getLabel(), detail); }
}
class FMLLog {
  constructor(log) { this.log = log; }
  getLogger() { return this.log; }
  bigWarning(message, ...args) {
    const line = '*'.repeat(90);
    this.log.warn(line); this.log.warn(`* ${message}`, ...args);
    for (const frame of (new Error().stack ?? '').split('\n').slice(2, 8)) this.log.warn(`* ${frame.trim()}`);
    this.log.warn(line);
  }
  severe(...args) { this.log.error(...args); }
  warning(...args) { this.log.warn(...args); }
  info(...args) { this.log.info(...args); }
  fine(...args) { this.log.debug(...args); }
  finer(...args) { this.log.trace(...args); }
}
class MCPDummyContainer {
  constructor(metadata) { this.metadata = metadata; }
  getMetadata() { return this.metadata; }
  getModId() { return this.metadata.modId; }
  registerBus() { return true; }
  canBeDisabled() { return 'YES'; }
}
class MinecraftDummyContainer {
  constructor(version, host) { this.metadata = { name: 'Minecraft', modId: 'minecraft', version }; this.range = host.parseRange(`[${version}]`); this.host = host; }
  getMetadata() { return this.metadata; }
  getModId() { return this.metadata.modId; }
  isImmutable() { return true; }
  getSource() { return 'minecraft.jar'; }
  registerBus() { return true; }
  getStaticVersionRange() { return this.range; }
  getSigningCertificate() { return this.host.side === 'CLIENT' ? this.host.verifiedClientCertificate?.() ?? null : null; }
}
module.exports = { IModGuiFactory, IEntitySelectorFactory, IFuelHandler, IWorldGenerator, ICrashCallable, FMLLog, MCPDummyContainer, MinecraftDummyContainer };
