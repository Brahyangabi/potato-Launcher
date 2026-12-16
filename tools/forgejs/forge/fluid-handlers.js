'use strict';
const { JavaList, JavaMap } = require('./jdk');
const P = 'net.minecraftforge.fluids.capability.', T = P + 'templates.';
const H = P + 'IFluidHandler', ITEM = H + 'Item', PROVIDER = 'net.minecraftforge.common.capabilities.ICapabilityProvider';
const FS = 'Lnet/minecraftforge/fluids/FluidStack;', NBT = 'Lnet/minecraft/nbt/NBTTagCompound;';
const STR = 'Ljava/lang/String;', OBJ = 'Ljava/lang/Object;', STACK = 'Lnet/minecraft/item/ItemStack;';
const ref = name => 'L' + name.replace(/\./g, '/') + ';';
const PROPS = '[' + ref(P + 'IFluidTankProperties');
function createFluidHandlers({ call, create, items, itemCapability, fluids }) {
  const cls = fluids.classes[P + 'FluidTankProperties'];
  const props = values => Object.defineProperty(values, '$javaClass', { value: PROPS.replace(/\//g, '.') });
  const array = x => x.data ?? x;
  const method = (h, name, desc, ...args) => call(h, H, name, desc, args);
  const properties = handlers => props(Array.from(handlers).flatMap(h => Array.from(array(method(h, 'getTankProperties', '()' + PROPS)))));
  const fill = (h, stack, execute) => method(h, 'fill', '(' + FS + 'Z)I', stack, execute);
  const drain = (h, input, execute) => method(h, 'drain', '(' + (typeof input === 'number' ? 'I' : FS) + 'Z)' + FS, input, execute);
  class Concatenate {
    constructor(handlers, isArray) { this.subHandlers = isArray ? array(handlers) : [...items(handlers)]; }
    getTankProperties() { return properties(this.subHandlers); }
    fill(input, execute) {
      if (!input || input.amount <= 0) return 0;
      const rest = input.copy();
      for (const h of this.subHandlers) {
        rest.amount -= fill(h, rest, execute);
        if (rest.amount <= 0) break;
      }
      return input.amount - rest.amount;
    }
    drain(input, execute) {
      const byAmount = typeof input === 'number';
      let left = byAmount ? input : input?.amount ?? 0;
      if (left <= 0) return null;
      let result = null;
      for (const h of this.subHandlers) {
        const match = byAmount ? result : input;
        const request = match?.copy() ?? left;
        if (match) request.amount = left;
        const retrieved = drain(h, request, execute);
        if (!retrieved) continue;
        left -= retrieved.amount;
        if (result) result.amount += retrieved.amount;
        else result = retrieved;
        if (left <= 0) break;
      }
      return result;
    }
  }
  class FluidMap {
    constructor(map = new JavaMap()) { this.handlers = map; }
    addHandler(fluid, handler) { call(this.handlers, 'java.util.Map', 'put', '(' + OBJ + OBJ + ')' + OBJ, [fluid, handler]); return this; }
    getHandler(fluid) { return call(this.handlers, 'java.util.Map', 'get', '(' + OBJ + ')' + OBJ, [fluid]); }
    values() { return items(call(this.handlers, 'java.util.Map', 'values', '()Ljava/util/Collection;')); }
    getTankProperties() { return properties(this.values()); }
    fill(stack, execute) { const h = stack && this.getHandler(stack.getFluid()); return h == null ? 0 : fill(h, stack, execute); }
    drain(input, execute) {
      if (typeof input === 'number') {
        for (const h of this.values()) { const result = drain(h, input, execute); if (result != null) return result; }
        return null;
      }
      const h = input && this.getHandler(input.getFluid());
      return h == null ? null : drain(h, input, execute);
    }
  }
  const nbt = (tag, name, desc, ...args) => call(tag, 'net.minecraft.nbt.NBTTagCompound', name, desc, args);
  const stackCall = (stack, name, desc, ...args) => call(stack, 'net.minecraft.item.ItemStack', name, desc, args);
  const load = fluids.methods['net.minecraftforge.fluids.FluidStack'].loadFluidStackFromNBT;
  const KEY = 'Fluid';
  class StackHandler {
    constructor(container, capacity) { Object.assign(this, { container, capacity }); }
    getContainer() { return this.container; }
    getTag() { return stackCall(this.container, 'func_77978_p', '()' + NBT); }
    getCount() { return stackCall(this.container, 'func_190916_E', '()I'); }
    getFluid() {
      const tag = this.getTag();
      return tag != null && nbt(tag, 'func_74764_b', '(' + STR + ')Z', KEY) ? load(nbt(tag, 'func_74775_l', '(' + STR + ')' + NBT, KEY)) : null;
    }
    setFluid(fluid) {
      let tag = this.getTag();
      if (tag == null) {
        tag = create('net.minecraft.nbt.NBTTagCompound', '()V', []);
        stackCall(this.container, 'func_77982_d', '(' + NBT + ')V', tag);
      }
      nbt(tag, 'func_74782_a', '(' + STR + 'Lnet/minecraft/nbt/NBTBase;)V', KEY,
        fluid.writeToNBT(create('net.minecraft.nbt.NBTTagCompound', '()V', [])));
    }
    setContainerToEmpty() { nbt(this.getTag(), 'func_82580_o', '(' + STR + ')V', KEY); }
    getTankProperties() { return props([new cls(this.getFluid(), this.capacity)]); }
    canFillFluidType() { return true; }
    canDrainFluidType() { return true; }
    fill(stack, execute) {
      if (this.getCount() !== 1 || !stack || stack.amount <= 0 || !this.canFillFluidType(stack)) return 0;
      const current = this.getFluid();
      if (current && (this.binary || !current.isFluidEqual(stack))) return 0;
      const amount = Math.min(this.capacity - (current?.amount ?? 0), stack.amount);
      if (this.binary && amount !== this.capacity) return 0;
      if (execute && (!current || amount > 0)) {
        const result = current ?? stack.copy();
        result.amount = (current?.amount ?? 0) + amount;
        this.setFluid(result);
      }
      return amount;
    }
    drain(input, execute) {
      if (this.getCount() !== 1 || input == null) return null;
      const count = typeof input === 'number' ? input : input.amount;
      if (count <= 0) return null;
      const current = this.getFluid();
      if (!current || current.amount <= 0 || typeof input !== 'number' && !input.isFluidEqual(current) || !this.canDrainFluidType(current)) return null;
      const result = current.copy();
      result.amount = Math.min(current.amount, count);
      if (this.binary && result.amount !== this.capacity) return null;
      if (execute) {
        current.amount -= result.amount;
        if (current.amount === 0 || this.binary) this.setContainerToEmpty();
        else this.setFluid(current);
      }
      return result;
    }
    hasCapability(cap) { return cap === itemCapability; }
    getCapability(cap) { return this.hasCapability(cap) ? this : null; }
  }
  const blockType = 'net.minecraftforge.fluids.IFluidBlock';
  const fluidType = 'net.minecraftforge.fluids.Fluid';
  const stackType = 'net.minecraftforge.fluids.FluidStack';
  const worldPos = 'Lnet/minecraft/world/World;Lnet/minecraft/util/math/BlockPos;';
  class FluidBlockWrapper {
    constructor(fluidBlock, world, blockPos) { Object.assign(this, { fluidBlock, world, blockPos }); }
    getTankProperties() {
      const amount = Math.round(1000 * Math.abs(call(this.fluidBlock, blockType, 'getFilledPercentage', '(' + worldPos + ')F', [this.world, this.blockPos])));
      const fluid = amount > 0 ? new fluids.classes[stackType](call(this.fluidBlock, blockType, 'getFluid', '()' + ref(fluidType)), amount) : null;
      return props([new cls(fluid, 1000, false, true)]);
    }
    fill(resource, execute) {
      return resource == null ? 0 : call(this.fluidBlock, blockType, 'place', '(' + worldPos + FS + 'Z)I', [this.world, this.blockPos, resource, execute]);
    }
    drain(resource, execute) {
      if (resource == null || typeof resource === 'number' && resource <= 0 ||
          !call(this.fluidBlock, blockType, 'canDrain', '(' + worldPos + ')Z', [this.world, this.blockPos])) return null;
      const take = perform => call(this.fluidBlock, blockType, 'drain', '(' + worldPos + 'Z)' + FS, [this.world, this.blockPos, perform]);
      const simulated = take(false);
      if (simulated == null || !(typeof resource === 'number' ? simulated.amount <= resource :
          call(resource, stackType, 'containsFluid', '(' + FS + ')Z', [simulated]))) return null;
      return execute ? take(true) : simulated;
    }
  }
  const parents = { [ITEM]: [H], [blockType]: [] }, constructors = {}, fields = {};
  const type = (name, Base, signatures, parent) => {
    Object.defineProperty(Base.prototype, '$javaClass', { value: name });
    constructors[name] = signatures;
    parents[name] = parent;
  };
  type(P + 'wrappers.FluidBlockWrapper', FluidBlockWrapper, {
    ['(' + ref(blockType) + worldPos + ')V']: args => new FluidBlockWrapper(...args)
  }, [H]);
  type(T + 'FluidHandlerConcatenate', Concatenate, {
    ['([' + ref(H) + ')V']: ([handlers]) => new Concatenate(handlers, true),
    '(Ljava/util/Collection;)V': ([handlers]) => new Concatenate(handlers, false)
  }, [H]);
  type(T + 'FluidHandlerFluidMap', FluidMap, { '()V': () => new FluidMap(), '(Ljava/util/Map;)V': args => new FluidMap(...args) }, [H]);
  for (const binary of [false, true]) {
    const name = T + 'FluidHandlerItemStack' + (binary ? 'Simple' : '');
    const Base = class extends StackHandler { get binary() { return binary; } };
    type(name, Base, { ['(' + STACK + 'I)V']: args => new Base(...args) }, [ITEM, PROVIDER]);
    fields[name] = { FLUID_NBT_KEY: KEY };
    const Consumable = class extends Base {
      setContainerToEmpty() { super.setContainerToEmpty(); stackCall(this.container, 'func_190918_g', '(I)V', 1); }
    };
    const SwapEmpty = class extends Base {
      constructor(container, empty, capacity) { super(container, capacity); this.emptyContainer = empty; }
      setContainerToEmpty() { super.setContainerToEmpty(); this.container = this.emptyContainer; }
    };
    type(name + '$Consumable', Consumable, { ['(' + STACK + 'I)V']: args => new Consumable(...args) }, [name]);
    type(name + '$SwapEmpty', SwapEmpty, { ['(' + STACK + STACK + 'I)V']: args => new SwapEmpty(...args) }, [name]);
  }
  return { constructors, fields, parents };
}
module.exports = { createFluidHandlers };
