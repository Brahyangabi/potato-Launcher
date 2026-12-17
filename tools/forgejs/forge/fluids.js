'use strict';
const { JavaThrowable } = require('./java-lang');
const { ImmutableJavaMap } = require('./jdk');
const { ResourceLocation } = require('./minecraft');
const PREFIX = 'net.minecraftforge.fluids.';
const NBT = 'Lnet/minecraft/nbt/NBTTagCompound;';
const STRING = 'Ljava/lang/String;';

function createFluids({ block, translate, nbt, rarity, invokeTank, invokeFluid, tankEvent, activeModId = () => null }) {
  const fluids = new Map(), names = new Map(), ids = new Map();
  const qualifiedNames = new Map(), qualifiedFluids = new Map();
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
  const registerFluid = (fluid, namespace = activeModId() ?? 'minecraft') => {
    if (!(fluid instanceof Fluid)) invalid('Invalid fluid');
    const name = fluid.getName();
    const qualified = namespace + ':' + name;
    const existing = qualifiedNames.get(fluid);
    if (existing && existing !== qualified) invalid('Fluid already registered under ' + existing);
    const previous = qualifiedFluids.get(qualified);
    if (previous && previous !== fluid) qualifiedNames.delete(previous);
    qualifiedNames.set(fluid, qualified);
    qualifiedFluids.set(qualified, fluid);
    names.set(fluid, name);
    if (fluids.has(name)) return false;
    fluids.set(name, fluid);
    ids.set(fluid, ids.size + 1);
    return true;
  };
  const getDefaultFluidName = fluid => {
    const name = qualifiedNames.get(fluid);
    if (!name) throw new JavaThrowable('java.lang.IllegalStateException', 'The fluid registry is corrupted');
    return name;
  };
  const getFluid = name => fluids.get(name) ?? null;
  const vanilla = name => {
    const texture = suffix => new ResourceLocation('blocks/' + name + '_' + suffix);
    const fluid = new Fluid(name, texture('still'), texture('flow'), name === 'water' ? texture('overlay') : null);
    fluid.nativeBlock = name.toUpperCase();
    fluid.unlocalizedName = 'tile.' + name;
    fluid.translationKey = 'tile.' + name + '.name';
    registerFluid(fluid, 'minecraft');
    return fluid;
  };
  const WATER = vanilla('water');
  const LAVA = vanilla('lava').setLuminosity(15).setDensity(3000).setViscosity(6000).setTemperature(1300);
  const registered = new ImmutableJavaMap();
  registered.map = fluids;
  const registeredIds = new ImmutableJavaMap();
  registeredIds.map = ids;
  class FluidActionResult {
    constructor(result, success = true) { Object.assign(this, { result, success }); }
    getResult() { return this.result; }
    isSuccess() { return this.success; }
  }
  class FluidTankInfo {
    constructor(fluidOrTank, capacity) {
      if (capacity !== undefined) Object.assign(this, { fluid: fluidOrTank, capacity });
      else {
        this.fluid = invokeTank(fluidOrTank, 'getFluid', '()Lnet/minecraftforge/fluids/FluidStack;');
        this.capacity = invokeTank(fluidOrTank, 'getCapacity', '()I');
      }
    }
  }
  const cap = PREFIX + 'capability.', template = cap + 'templates.';
  const tankInterface = PREFIX + 'IFluidTank', handler = cap + 'IFluidHandler', property = cap + 'IFluidTankProperties';
  const tankProperties = cap + 'FluidTankProperties', emptyHandler = template + 'EmptyFluidHandler', voidHandler = template + 'VoidFluidHandler';
  const propertiesArray = entries => Object.defineProperty(entries, '$javaClass', { value: '[L' + property + ';' });
  class FluidTankProperties {
    constructor(contents, capacity, fill = true, drain = true) { Object.assign(this, { contents, capacity, fill, drain }); }
    getContents() { return this.contents?.copy() ?? null; }
    getCapacity() { return this.capacity; }
    canFill() { return this.fill; }
    canDrain() { return this.drain; }
    canFillFluidType() { return this.fill; }
    canDrainFluidType() { return this.drain; }
  }
  const emptyInfo = new FluidTankInfo(null, 0);
  const emptyProperties = new FluidTankProperties(null, 0, false, false);
  const emptyPropertiesArray = propertiesArray([emptyProperties]);
  class EmptyFluidHandler {
    getTankProperties() { return emptyPropertiesArray; }
    getFluid() { return null; }
    getFluidAmount() { return 0; }
    getCapacity() { return 0; }
    getInfo() { return emptyInfo; }
    fill() { return 0; }
    drain() { return null; }
  }
  class VoidFluidHandler extends EmptyFluidHandler {
    getCapacity() { return 2147483647; }
    fill(resource) {
      if (resource == null) throw new JavaThrowable('java.lang.NullPointerException');
      return resource.amount;
    }
  }
  const tankType = PREFIX + 'FluidTank', stackType = PREFIX + 'FluidStack';
  const stackRef = 'Lnet/minecraftforge/fluids/FluidStack;';
  class FluidTankPropertiesWrapper {
    constructor(tank) { this.tank = tank; }
    getContents() {
      const contents = invokeFluid(this.tank, tankType, 'getFluid', '()' + stackRef);
      return contents == null ? null : invokeFluid(contents, stackType, 'copy', '()' + stackRef);
    }
    getCapacity() { return invokeFluid(this.tank, tankType, 'getCapacity', '()I'); }
    canFill() { return invokeFluid(this.tank, tankType, 'canFill', '()Z'); }
    canDrain() { return invokeFluid(this.tank, tankType, 'canDrain', '()Z'); }
    canFillFluidType(fluid) { return invokeFluid(this.tank, tankType, 'canFillFluidType', '(' + stackRef + ')Z', [fluid]); }
    canDrainFluidType(fluid) { return invokeFluid(this.tank, tankType, 'canDrainFluidType', '(' + stackRef + ')Z', [fluid]); }
  }
  class FluidTank {
    constructor(...args) {
      this.fluid = args.length === 1 ? null : args.length === 2 ? args[0] : new FluidStack(args[0], args[1]);
      this.capacity = args[args.length - 1];
      this.tile = null;
      this.fillEnabled = this.drainEnabled = true;
    }
    getFluid() { return this.fluid; }
    setFluid(fluid) { this.fluid = fluid; }
    getFluidAmount() { return this.fluid?.amount ?? 0; }
    getCapacity() { return this.capacity; }
    setCapacity(capacity) { this.capacity = capacity; }
    setTileEntity(tile) { this.tile = tile; }
    getInfo() { return new FluidTankInfo(this.fluid, this.capacity); }
    getTankProperties() {
      return this.tankProperties ??= propertiesArray([new FluidTankPropertiesWrapper(this)]);
    }
    canFill() { return this.fillEnabled; }
    canDrain() { return this.drainEnabled; }
    setCanFill(allowed) { this.fillEnabled = allowed; }
    setCanDrain(allowed) { this.drainEnabled = allowed; }
    canFillFluidType() { return this.canFill(); }
    canDrainFluidType(fluid) { return fluid != null && this.canDrain(); }
    fill(resource, execute) { return this.canFillFluidType(resource) ? this.fillInternal(resource, execute) : 0; }
    fillInternal(resource, execute) {
      if (!resource || resource.amount <= 0 || this.fluid && !this.fluid.isFluidEqual(resource)) return 0;
      const accepted = Math.min(resource.amount, this.capacity - this.getFluidAmount());
      if (execute) {
        if (this.fluid) this.fluid.amount += accepted;
        else this.fluid = new FluidStack(resource, accepted);
        this.onContentsChanged();
        if (this.tile) tankEvent('FluidFillingEvent', this, accepted);
      }
      return accepted;
    }
    drain(resource, execute) { return this.canDrainFluidType(this.getFluid()) ? this.drainInternal(resource, execute) : null; }
    drainInternal(resource, execute) {
      const amount = typeof resource === 'number' ? resource : resource?.isFluidEqual(this.fluid) ? resource.amount : 0;
      if (!this.fluid || amount <= 0) return null;
      const drained = Math.min(amount, this.fluid.amount), result = new FluidStack(this.fluid, drained);
      if (execute) {
        this.fluid.amount -= drained;
        if (this.fluid.amount <= 0) this.fluid = null;
        this.onContentsChanged();
        if (this.tile) tankEvent('FluidDrainingEvent', this, drained);
      }
      return result;
    }
    onContentsChanged() {}
    readFromNBT(tag) {
      this.setFluid(nbt(tag, 'hasKey', '(' + STRING + ')Z', ['Empty']) ? null : loadStack(tag));
      return this;
    }
    writeToNBT(tag) {
      if (this.fluid) this.fluid.writeToNBT(tag);
      else nbt(tag, 'setString', '(' + STRING + STRING + ')V', ['Empty', '']);
      return tag;
    }
  }
  const loadStack = tag => {
    if (tag == null || !nbt(tag, 'hasKey', '(' + STRING + 'I)Z', ['FluidName', 8])) return null;
    const fluid = getFluid(nbt(tag, 'getString', '(' + STRING + ')' + STRING, ['FluidName']));
    if (!fluid) return null;
    const stack = new FluidStack(fluid, nbt(tag, 'getInteger', '(' + STRING + ')I', ['Amount']));
    if (nbt(tag, 'hasKey', '(' + STRING + ')Z', ['Tag'])) stack.tag = nbt(tag, 'getCompoundTag', '(' + STRING + ')' + NBT, ['Tag']);
    return stack;
  };
  const tankTypes = { [PREFIX + 'FluidTank']: FluidTank, [tankProperties]: FluidTankProperties, [cap + 'FluidTankPropertiesWrapper']: FluidTankPropertiesWrapper,
    [emptyHandler]: EmptyFluidHandler, [voidHandler]: VoidFluidHandler };
  for (const [type, ctor] of Object.entries({ ...tankTypes, [PREFIX + 'FluidTankInfo']: FluidTankInfo }))
    Object.defineProperty(ctor.prototype, '$javaClass', { value: type });
  const emptyInstance = new EmptyFluidHandler();
  return {
    classes: { ...tankTypes, [PREFIX + 'Fluid']: Fluid, [PREFIX + 'FluidStack']: FluidStack,
      [PREFIX + 'FluidActionResult']: FluidActionResult, [PREFIX + 'FluidTankInfo']: FluidTankInfo },
    parents: { [PREFIX + 'FluidTank']: [tankInterface, handler], [emptyHandler]: [tankInterface, handler],
      [voidHandler]: [tankInterface, handler], [tankProperties]: [property], [cap + 'FluidTankPropertiesWrapper']: [property] },
    interfaces: [tankInterface, handler, property],
    fields: { [emptyHandler]: { INSTANCE: emptyInstance, EMPTY_TANK_INFO: emptyInfo,
      EMPTY_TANK_PROPERTIES: emptyProperties, EMPTY_TANK_PROPERTIES_ARRAY: emptyPropertiesArray },
      // The upstream VoidFluidHandler.INSTANCE is declared as an EmptyFluidHandler.
      [voidHandler]: { INSTANCE: new EmptyFluidHandler() }, [PREFIX + 'FluidRegistry']: { WATER, LAVA }, [PREFIX + 'Fluid']: { BUCKET_VOLUME: 1000 } },
    methods: {
      [PREFIX + 'FluidRegistry']: {
        registerFluid: fluid => registerFluid(fluid), getFluid, getDefaultFluidName,
        getModId: stack => stack == null ? null : new ResourceLocation(getDefaultFluidName(stack.getFluid())).getNamespace(),
        getRegisteredFluids: () => registered,
        lookupFluidForBlock: value => {
          if (value == null) return null;
          if (value === block('FLOWING_WATER')) return WATER;
          if (value === block('FLOWING_LAVA')) return LAVA;
          for (const fluid of fluids.values()) if (fluid.getBlock() === value) return fluid;
          return null;
        },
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
        loadFluidStackFromNBT: loadStack
      },
      [tankProperties]: { convert: infos => Object.defineProperty(Array.from(infos, info => new FluidTankProperties(info.fluid, info.capacity)),
        '$javaClass', { value: '[L' + tankProperties + ';' }) }
    }
  };
}
module.exports = { createFluids };
