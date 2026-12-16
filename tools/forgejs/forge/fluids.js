'use strict';
const { JavaThrowable } = require('./java-lang');
const { ImmutableJavaMap } = require('./jdk');
const { ResourceLocation } = require('./minecraft');
const PREFIX = 'net.minecraftforge.fluids.';
const NBT = 'Lnet/minecraft/nbt/NBTTagCompound;';
const STRING = 'Ljava/lang/String;';

function createFluids({ block, translate, nbt, rarity }) {
  const fluids = new Map(), names = new Map(), ids = new Map();
  const invalid = message => { throw new JavaThrowable('java.lang.IllegalArgumentException', message); };
  class Fluid {
    constructor(name, still, flowing, overlay = null, color = -1) {
      this.unlocalizedName = String(name);
      this.fluidName = this.unlocalizedName.toLowerCase();
      this.still = still;
      this.flowing = flowing;
      if (typeof overlay === 'number' || typeof overlay?.getRGB === 'function') {
        color = overlay;
        overlay = null;
      }
      this.overlay = overlay;
      this.block = null;
      this.luminosity = 0;
      this.density = this.viscosity = 1000;
      this.temperature = 300;
      this.gaseous = false;
      this.rarity = null;
      this.fillSound = this.emptySound = null;
      this.setColor(color);
    }
    getName() { return this.fluidName; }
    getUnlocalizedName() { return 'fluid.' + this.unlocalizedName; }
    setUnlocalizedName(value) { this.unlocalizedName = value; return this; }
    getLocalizedName() { return translate(this.translationKey || this.getUnlocalizedName()); }
    getBlock() { return this.block || (this.nativeBlock ? block(this.nativeBlock) : null); }
    setBlock(value) { if (!this.block && !this.nativeBlock) this.block = value; return this; }
    canBePlacedInWorld() { return this.getBlock() != null; }
    isLighterThanAir() { return this.density < 0; }
    isGaseous() { return this.gaseous; }
    getRarity() { return this.rarity ?? rarity(); }
    setColor(value) { this.color = (typeof value?.getRGB === 'function' ? value.getRGB() : value) | 0; return this; }
  }
  for (const name of ['still', 'flowing', 'overlay', 'luminosity', 'density', 'temperature', 'viscosity', 'color', 'fillSound', 'emptySound']) {
    Fluid.prototype['get' + name[0].toUpperCase() + name.slice(1)] = function () { return this[name]; };
  }
  for (const name of ['luminosity', 'density', 'temperature', 'viscosity', 'gaseous', 'rarity', 'fillSound', 'emptySound']) {
    Fluid.prototype['set' + name[0].toUpperCase() + name.slice(1)] = function (value) { this[name] = value; return this; };
  }

  const tagsEqual = (a, b) => a === b || (a != null && b != null && !!nbt(a, 'equals', '(Ljava/lang/Object;)Z', [b]));
  class FluidStack {
    constructor(fluid, amount, tag = null) {
      if (fluid instanceof FluidStack) { tag = fluid.tag; fluid = fluid.getFluid(); }
      if (!names.has(fluid)) invalid('Cannot create a fluid stack from an unregistered fluid');
      this.fluid = fluid;
      this.amount = amount;
      this.tag = tag == null ? null : nbt(tag, 'copy', '()' + NBT);
    }
    getFluid() { return fluids.get(names.get(this.fluid)); }
    getLocalizedName() { return this.getFluid().getLocalizedName(this); }
    getUnlocalizedName() { return this.getFluid().getUnlocalizedName(this); }
    copy() { return new FluidStack(this, this.amount); }
    isFluidEqual(other) { return other instanceof FluidStack && this.getFluid() === other.getFluid() && tagsEqual(this.tag, other.tag); }
    containsFluid(other) { return this.isFluidEqual(other) && this.amount >= other.amount; }
    isFluidStackIdentical(other) { return this.isFluidEqual(other) && this.amount === other.amount; }
    equals(other) { return this.isFluidEqual(other); }
    hashCode() {
      let hash = 1;
      for (const ch of this.getFluid().getName()) hash = (Math.imul(31, hash) + ch.charCodeAt(0)) | 0;
      return (Math.imul(31, hash) + (this.tag == null ? 0 : nbt(this.tag, 'hashCode', '()I'))) | 0;
    }
    writeToNBT(tag) {
      nbt(tag, 'setString', '(' + STRING + STRING + ')V', ['FluidName', this.getFluid().getName()]);
      nbt(tag, 'setInteger', '(' + STRING + 'I)V', ['Amount', this.amount]);
      if (this.tag != null) nbt(tag, 'setTag', '(' + STRING + 'Lnet/minecraft/nbt/NBTBase;)V', ['Tag', this.tag]);
      return tag;
    }
  }
  const registerFluid = fluid => {
    if (!(fluid instanceof Fluid)) invalid('Invalid fluid');
    const name = fluid.getName();
    names.set(fluid, name);
    if (fluids.has(name)) return false;
    fluids.set(name, fluid);
    ids.set(fluid, ids.size + 1);
    return true;
  };
  const getFluid = name => fluids.get(name) ?? null;
  const vanilla = name => {
    const texture = suffix => new ResourceLocation('blocks/' + name + '_' + suffix);
    const fluid = new Fluid(name, texture('still'), texture('flow'), name === 'water' ? texture('overlay') : null);
    fluid.nativeBlock = name.toUpperCase();
    fluid.unlocalizedName = 'tile.' + name;
    fluid.translationKey = 'tile.' + name + '.name';
    registerFluid(fluid);
    return fluid;
  };
  const WATER = vanilla('water');
  const LAVA = vanilla('lava').setLuminosity(15).setDensity(3000).setViscosity(6000).setTemperature(1300);
  const registered = new ImmutableJavaMap();
  registered.map = fluids;
  const registeredIds = new ImmutableJavaMap();
  registeredIds.map = ids;
  return {
    classes: { [PREFIX + 'Fluid']: Fluid, [PREFIX + 'FluidStack']: FluidStack },
    fields: { [PREFIX + 'FluidRegistry']: { WATER, LAVA }, [PREFIX + 'Fluid']: { BUCKET_VOLUME: 1000 } },
    methods: {
      [PREFIX + 'FluidRegistry']: {
        registerFluid, getFluid, getRegisteredFluids: () => registered,
        isFluidRegistered: key => typeof key === 'string' ? fluids.has(key) : key instanceof Fluid && fluids.has(key.getName()),
        isFluidDefault: fluid => fluid instanceof Fluid && getFluid(fluid.getName()) === fluid,
        getMaxID: () => ids.size, getRegisteredFluidIDs: () => registeredIds,
        getFluidName: entry => {
          const fluid = entry instanceof FluidStack ? entry.getFluid() : entry;
          const name = names.get(fluid);
          return fluids.get(name) === fluid ? name ?? null : null;
        },
        getFluidStack: (name, amount) => getFluid(name) ? new FluidStack(getFluid(name), amount) : null
      },
      [PREFIX + 'FluidStack']: {
        areFluidStackTagsEqual: (a, b) => a == null || b == null ? a === b : tagsEqual(a.tag, b.tag),
        loadFluidStackFromNBT: tag => {
          if (tag == null || !nbt(tag, 'hasKey', '(' + STRING + 'I)Z', ['FluidName', 8])) return null;
          const fluid = getFluid(nbt(tag, 'getString', '(' + STRING + ')' + STRING, ['FluidName']));
          if (!fluid) return null;
          const stack = new FluidStack(fluid, nbt(tag, 'getInteger', '(' + STRING + ')I', ['Amount']));
          if (nbt(tag, 'hasKey', '(' + STRING + ')Z', ['Tag'])) stack.tag = nbt(tag, 'getCompoundTag', '(' + STRING + ')' + NBT, ['Tag']);
          return stack;
        }
      }
    }
  };
}
module.exports = { createFluids };
