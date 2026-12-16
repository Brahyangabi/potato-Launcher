'use strict';
const BUCKET = 1000;
function withAmount(stack, amount) { const copy = stack.copy(); copy.amount = amount; return copy; }
const FluidUtil = Object.freeze({
  tryFluidTransfer(destination, source, request, execute) {
    if (!(typeof request === 'number' ? request > 0 : request?.amount > 0)) return null;
    const available = source.drain(request, false);
    if (!available || (typeof request !== 'number' && !request.isFluidEqual(available))) return null;
    const amount = Math.min(available.amount, destination.fill(available, false));
    if (!(amount > 0)) return null;
    if (!execute) return withAmount(available, amount);
    const drained = source.drain(withAmount(available, amount), true);
    return drained ? withAmount(drained, destination.fill(drained, true)) : null;
  },
  getFluidContained(container, host) {
    const copy = container.copy(); copy.setCount(1);
    return host.getFluidHandler(copy)?.drain(2147483647, false) ?? null;
  },
  destroyBlockOnFluidPlacement(world, pos) {
    if (world.isRemote) return;
    const state = world.getBlockState(pos), material = state.getMaterial();
    if ((!material.isSolid() || state.getBlock().isReplaceable(world, pos)) && !material.isLiquid()) world.destroyBlock(pos, true);
  }
});
class BlockWrapper {
  constructor(block, world, pos) { Object.assign(this, { block, world, pos }); }
  getTankProperties() { return []; }
  fill(resource, execute) {
    if (!resource || resource.amount < BUCKET) return 0;
    if (execute) { FluidUtil.destroyBlockOnFluidPlacement(this.world, this.pos); this.world.setBlockState(this.pos, this.block.getDefaultState(), 11); }
    return BUCKET;
  }
  drain() { return null; }
}
class BlockLiquidWrapper {
  constructor(block, world, pos, host) { Object.assign(this, { block, world, pos, host }); }
  source() {
    const state = this.world.getBlockState(this.pos);
    return state.getBlock() === this.block && this.host.level(state) === 0 ? this.host.stackForMaterial(state.getMaterial(), BUCKET) : null;
  }
  getTankProperties() { return [this.host.properties(this.source(), BUCKET, true, true)]; }
  fill(resource, execute) {
    if (!resource || resource.amount < BUCKET) return 0;
    if (execute) this.world.setBlockState(this.pos, this.host.flowingSource(this.block.getDefaultState().getMaterial()), 11);
    return BUCKET;
  }
  drain(request, execute) {
    if (!(typeof request === 'number' ? request >= BUCKET : request?.amount >= BUCKET)) return null;
    const source = this.source();
    if (!source || (typeof request !== 'number' && !request.isFluidEqual(source))) return null;
    if (execute) this.world.setBlockState(this.pos, this.host.air(), 11);
    return source;
  }
}
class FluidBucketWrapper {
  constructor(container, host) { Object.assign(this, { container, host }); }
  getContainer() { return this.container; }
  getFluid() { return this.host.contents(this.container); }
  getTankProperties() { return [this.host.properties(this.getFluid(), BUCKET, true, true)]; }
  canFillFluidType(resource) { return this.host.canBucket(resource); }
  fill(resource, execute) {
    if (this.container.getCount() !== 1 || !(resource?.amount >= BUCKET) || this.getFluid() || !this.canFillFluidType(resource)) return 0;
    const filled = this.host.filledBucket(withAmount(resource, BUCKET));
    if (!filled || filled.isEmpty()) return 0;
    if (execute) this.container = filled;
    return BUCKET;
  }
  drain(request, execute) {
    if (this.container.getCount() !== 1 || !(typeof request === 'number' ? request >= BUCKET : request?.amount >= BUCKET)) return null;
    const fluid = this.getFluid();
    if (!fluid || (typeof request !== 'number' && !request.isFluidEqual(fluid))) return null;
    if (execute) this.container = this.host.emptyBucket();
    return withAmount(fluid, BUCKET);
  }
  hasCapability(capability) { return capability != null && capability === this.host.itemCapability; }
  getCapability(capability) { return this.hasCapability(capability) ? this : null; }
}
class UniversalBucket {
  constructor(host, capacity = BUCKET, empty = host.emptyBucket(), nbtSensitive = false) { Object.assign(this, { host, capacity, empty, nbtSensitive }); }
  getCapacity() { return this.capacity; }
  getEmpty() { return this.empty; }
  isNbtSensitive() { return this.nbtSensitive; }
  hasContainerItem() { return !this.empty.isEmpty(); }
  getContainerItem() { return this.empty.copy(); }
  getFluid(container) { return this.host.readFluid(container); }
  getFilledBucket(fluid) {
    const stack = this.host.newBucketStack(this);
    this.host.writeFluid(stack, this.host.fluidStack(fluid, this.capacity));
    return stack;
  }
  getSubItems(tab, result) {
    if (!this.host.inCreativeTab(this, tab)) return;
    for (const fluid of this.host.bucketFluids()) result.push(this.getFilledBucket(fluid));
  }
  getItemStackDisplayName(stack) {
    const fluid = this.getFluid(stack);
    return fluid ? this.host.filledName(fluid) : this.host.emptyName(this);
  }
  initCapabilities(stack) { return new FluidBucketWrapper(stack, this.host); }
}
module.exports = { FluidUtil, BlockWrapper, BlockLiquidWrapper, FluidBucketWrapper, UniversalBucket };
