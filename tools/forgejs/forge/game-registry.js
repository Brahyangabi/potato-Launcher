'use strict';
const { JavaThrowable } = require('./java-lang');
const { JavaList } = require('./jdk');
const { IWorldGenerator } = require('./loader-host-extras');
const OWNER = 'net.minecraftforge.fml.common.registry.GameRegistry';
const FML = 'net.minecraftforge.fml.common.';
const MC = 'net.minecraft.';
const ref = name => 'L' + name.replaceAll('.', '/') + ';';
const stack = ref(MC + 'item.ItemStack');
const world = ref(MC + 'world.World');
const generator = ref(MC + 'world.gen.IChunkGenerator');
const provider = ref(MC + 'world.chunk.IChunkProvider');
const random = ref('java.util.Random');
const mask = (1n << 48n) - 1n, multiplier = 0x5deece66dn;
class GameRandom {
  constructor(seed) { this.$javaClass = 'java.util.Random'; this.setSeed(seed); }
  setSeed(seed) { this.seed = (BigInt(seed) ^ multiplier) & mask; this.cachedGaussian = undefined; }
  bits(count) { this.seed = (this.seed * multiplier + 11n) & mask; return Number(this.seed >> BigInt(48 - count)); }
  nextInt(bound) {
    if (bound === undefined) return this.bits(32) | 0;
    if (!Number.isInteger(bound) || bound < 1 || bound > 0x7fffffff) throw new JavaThrowable('java.lang.IllegalArgumentException', 'bound must be positive');
    if ((bound & (bound - 1)) === 0) return Number(BigInt(bound) * BigInt(this.bits(31)) >> 31n);
    for (;;) {
      const bits = this.bits(31), value = bits % bound;
      if (bits - value + bound - 1 <= 0x7fffffff) return value;
    }
  }
  nextLong() { return BigInt.asIntN(64, (BigInt(this.nextInt()) << 32n) + BigInt(this.nextInt())); }
  nextBoolean() { return this.bits(1) !== 0; }
  nextFloat() { return this.bits(24) / 16777216; }
  nextDouble() { return (this.bits(26) * 134217728 + this.bits(27)) / 9007199254740992; }
  nextGaussian() {
    if (this.cachedGaussian !== undefined) { const value = this.cachedGaussian; this.cachedGaussian = undefined; return value; }
    let first, second, radius;
    do { first = 2 * this.nextDouble() - 1; second = 2 * this.nextDouble() - 1; radius = first * first + second * second; } while (radius >= 1 || radius === 0);
    const factor = Math.sqrt(-2 * Math.log(radius) / radius);
    this.cachedGaussian = second * factor;
    return first * factor;
  }
  nextBytes(array) {
    const bytes = array.data ?? array;
    let i = 0;
    while (i < bytes.length) {
      let bits = this.nextInt();
      for (let n = 0; n < 4 && i < bytes.length; n++, bits >>= 8) bytes[i++] = (bits << 24) >> 24;
    }
  }
}
function createGameRegistry(host) {
  const fuelHandlers = [], selectorFactories = [], generatorAdapters = new Map();
  const worldGenerators = new IWorldGenerator({ random: seed => new GameRandom(seed) });
  const selectorArgs = new Set();
  const fuel = FML + 'IFuelHandler', entitySelector = FML + 'IEntitySelectorFactory', worldGenerator = FML + 'IWorldGenerator';
  const selectorDesc = '(Ljava/util/Map;Ljava/lang/String;' + ref(MC+'command.ICommandSender') + ref(MC+'util.math.Vec3d') + ')Ljava/util/List;';
  const burnDesc = '('+stack+')I';
  const generatorDesc = '('+ random +'II'+ world + generator + provider +')V';
  const failNull = value => { if (value == null) throw new JavaThrowable('java.lang.NullPointerException'); };
  const methods = {
    registerFuelHandler: ['(' + ref(fuel) + ')V', handler => { failNull(handler); fuelHandlers.push(handler); }],
    getFuelValueLegacy: [burnDesc, legacyFuel],
    getFuelValue: [burnDesc, fuelValue],
    registerEntitySelector: ['(' + ref(entitySelector) + '[Ljava/lang/String;)V', (factory, args) => {
      failNull(factory); failNull(args);
      selectorFactories.push(factory);
      for (const argument of args.data ?? args) {
        if (selectorArgs.has(argument)) continue;
        selectorArgs.add(argument); host.registerSelectorArgument?.(argument);
      }
    }],
    createEntitySelectors: [selectorDesc, (...args) => {
      const predicates = [];
      for (const factory of [...selectorFactories]) {
        try {
          const made = host.call(factory, entitySelector, 'createPredicates', selectorDesc, args);
          predicates.push(...host.items(made));
        } catch (error) { host.selectorError?.(factory, error); }
      }
      return new JavaList(predicates);
    }],
    registerWorldGenerator: ['(' + ref(worldGenerator) + 'I)V', (handle, weight) => {
      failNull(handle);
      if (!generatorAdapters.has(handle)) generatorAdapters.set(handle, { generate: (...args) => host.call(handle, worldGenerator, 'generate', generatorDesc, args) });
      worldGenerators.register(generatorAdapters.get(handle), weight | 0);
    }],
    generateWorld: ['(II'+ world + generator + provider +')V', (x, z, level, chunkGenerator, chunkProvider) => {
      failNull(level);
      const seed = host.call(level, MC + 'world.World', 'func_72905_C', '()J', []);
      worldGenerators.generate(seed, x, z, level, chunkGenerator, chunkProvider);
    }]
  };
  function legacyFuel(itemStack) {
    failNull(itemStack);
    let burnTime = 0;
    for (const handler of [...fuelHandlers]) burnTime = Math.max(burnTime, host.call(handler, fuel, 'getBurnTime', burnDesc, [itemStack]) | 0);
    return burnTime;
  }
  function fuelValue(itemStack) {
    failNull(itemStack);
    const burnTime = host.fireFuelEvent(itemStack, host.itemBurnTime(itemStack)) | 0;
    return burnTime < 0 ? legacyFuel(itemStack) || burnTime : burnTime;
  }
  return {
    lookup(owner, method, descriptor) {
      if (owner === 'net.minecraftforge.event.ForgeEventFactory' && method === 'getItemBurnTime' && descriptor === burnDesc) return fuelValue;
      if (owner !== OWNER || !Object.hasOwn(methods, method) || methods[method][0] !== descriptor) return null;
      return methods[method][1];
    },
    getSelectorArguments: () => new Set(selectorArgs)
  };
}
module.exports = { createGameRegistry };
