'use strict';
class VanillaDoubleChestItemHandler {
  constructor(main, other, mainIsUpper, empty) { Object.assign(this, { main, other, mainIsUpper, empty }); }
  getChest(upper) { return upper === this.mainIsUpper ? this.main : (this.other?.isInvalid?.() ? null : this.other); }
  getSlots() { return 54; }
  route(slot) {
    if (!Number.isInteger(slot) || slot < 0 || slot >= 54) throw new RangeError('Chest slot out of range');
    const upper = slot < 27;
    return [this.getChest(upper), this.getChest(!upper), slot % 27];
  }
  getStackInSlot(slot) { const [chest, , at] = this.route(slot); return chest?.getStackInSlot(at) ?? this.empty; }
  getSlotLimit(slot) { return this.route(slot)[0]?.getInventoryStackLimit() ?? 0; }
  isItemValid(slot, stack) { const [chest, , at] = this.route(slot); return chest?.getSingleChestHandler().isItemValid(at, stack) ?? true; }
  setStackInSlot(slot, stack) {
    const [chest, partner, at] = this.route(slot);
    chest?.getSingleChestHandler().setStackInSlot?.(at, stack); partner?.markDirty();
  }
  insertItem(slot, stack, simulate) {
    const [chest, partner, at] = this.route(slot), before = stack.getCount();
    const result = chest?.getSingleChestHandler().insertItem(at, stack, simulate) ?? stack;
    if (!simulate && result.getCount() !== before) partner?.markDirty();
    return result;
  }
  extractItem(slot, amount, simulate) {
    const [chest, partner, at] = this.route(slot);
    const result = chest?.getSingleChestHandler().extractItem(at, amount, simulate) ?? this.empty;
    if (!simulate && !result.isEmpty()) partner?.markDirty();
    return result;
  }
}
class VanillaHopperItemHandler {
  constructor(hopper, inventory) { Object.assign(this, { hopper, inventory }); }
  insertItem(slot, stack, simulate) {
    const emptyBefore = !simulate && this.hopper.isEmpty(), count = stack.getCount();
    const result = this.inventory.insertItem(slot, stack, simulate);
    if (emptyBefore && count > result.getCount() && !this.hopper.mayTransfer()) this.hopper.setTransferCooldown(8);
    return result;
  }
}
for (const name of ['getSlots', 'getStackInSlot', 'setStackInSlot', 'getSlotLimit', 'isItemValid', 'extractItem']) {
  VanillaHopperItemHandler.prototype[name] = function (...args) { return this.inventory[name](...args); };
}
const VanillaInventoryCodeHooks = {
  getItemHandler(world, x, y, z, side, { blockPos, capability, pair = (left, right) => ({ left, right }) }) {
    const pos = blockPos(Math.floor(x), Math.floor(y), Math.floor(z));
    const state = world.getBlockState(pos);
    if (!state.getBlock().hasTileEntity(state)) return null;
    const tile = world.getTileEntity(pos);
    if (!tile?.hasCapability(capability, side)) return null;
    return pair(tile.getCapability(capability, side), tile);
  },
  putStackInInventoryAllSlots(source, destination, inventory, stack) {
    for (let slot = 0; slot < inventory.getSlots() && !stack.isEmpty(); slot++) {
      if (!inventory.insertItem(slot, stack, true).isEmpty()) continue;
      const emptyBefore = Array.from({ length: inventory.getSlots() }, (_, i) => inventory.getStackInSlot(i)).every(s => s.isEmpty());
      const beforeCount = stack.getCount();
      const result = inventory.insertItem(slot, stack, false);
      if (emptyBefore && result.getCount() < beforeCount && destination?.mayTransfer?.() === false) {
        const recent = source?.getLastUpdateTime && destination.getLastUpdateTime() >= source.getLastUpdateTime();
        destination.setTransferCooldown(recent ? 7 : 8);
      }
      stack = result;
    }
    return stack;
  }
};
module.exports = { VanillaDoubleChestItemHandler, VanillaHopperItemHandler, VanillaInventoryCodeHooks };
