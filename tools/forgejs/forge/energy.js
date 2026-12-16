'use strict';

// Forge 1.12.x IEnergyStorage and EnergyStorage, independent of capability registration.
const INTERFACE = 'net.minecraftforge.energy.IEnergyStorage';
const STORAGE = 'net.minecraftforge.energy.EnergyStorage';
class EnergyStorage {
  constructor(capacity, maxReceive = capacity, maxExtract = maxReceive, energy = 0) {
    this.capacity = capacity | 0;
    this.maxReceive = maxReceive | 0;
    this.maxExtract = maxExtract | 0;
    this.energy = Math.max(0, Math.min(this.capacity, energy | 0));
  }
  receiveEnergy(maxReceive, simulate) {
    if (!this.canReceive()) return 0;
    const moved = Math.min((this.capacity - this.energy) | 0, this.maxReceive, maxReceive | 0);
    if (!simulate) this.energy = (this.energy + moved) | 0;
    return moved;
  }
  extractEnergy(maxExtract, simulate) {
    if (!this.canExtract()) return 0;
    const moved = Math.min(this.energy, this.maxExtract, maxExtract | 0);
    if (!simulate) this.energy = (this.energy - moved) | 0;
    return moved;
  }
  getEnergyStored() { return this.energy; }
  getMaxEnergyStored() { return this.capacity; }
  canExtract() { return this.maxExtract > 0; }
  canReceive() { return this.maxReceive > 0; }
}
module.exports = { EnergyStorage, INTERFACE, STORAGE };
