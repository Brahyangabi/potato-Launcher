'use strict';
const { JavaThrowable } = require('./java-lang');
const P = 'net.minecraftforge.items.', W = P + 'wrapper.';
const H = P + 'IItemHandler', M = H + 'Modifiable';
const S = 'Lnet/minecraft/item/ItemStack;', N = 'Lnet/minecraft/nbt/NBTTagCompound;', T = 'Ljava/lang/String;';
const INV = 'Lnet/minecraft/inventory/IInventory;', SIDED = 'Lnet/minecraft/inventory/ISidedInventory;';
const PLAYER = 'Lnet/minecraft/entity/player/InventoryPlayer;', FACE = 'Lnet/minecraft/util/EnumFacing;';
const E = 'net.minecraft.inventory.EntityEquipmentSlot', ES = 'Lnet/minecraft/inventory/EntityEquipmentSlot;';
const LIVING = 'Lnet/minecraft/entity/EntityLivingBase;', LIST = 'Lnet/minecraft/nbt/NBTTagList;';
const ref = type => 'L' + type.replace(/\./g, '/') + ';';
const error = (type, message) => { throw new JavaThrowable('java.lang.' + type, message); };
function createItems({ call, create, field, writeField, staticField, isInstance }) {
  const stack = (s, name, desc, args) => call(s, 'net.minecraft.item.ItemStack', name, desc, args);
  const empty = () => staticField('net.minecraft.item.ItemStack', 'field_190927_a', S);
  const isEmpty = s => !!stack(s, 'func_190926_b', '()Z');
  const count = s => stack(s, 'func_190916_E', '()I');
  const max = s => stack(s, 'func_77976_d', '()I');
  const stackable = s => stack(s, 'func_77985_e', '()Z');
  const item = s => stack(s, 'func_77973_b', '()Lnet/minecraft/item/Item;');
  const meta = s => stack(s, 'func_77960_j', '()I');
  const copy = (s, n) => {
    if (!n) return empty();
    const result = stack(s, 'func_77946_l', '()' + S);
    stack(result, 'func_190920_e', '(I)V', [n]);
    return result;
  };
  function matches(a, b, relaxed = false) {
    if (isEmpty(a)) return false;
    if (relaxed ? isEmpty(b) || item(a) !== item(b) || !stackable(a) ||
      stack(a, 'func_77981_g', '()Z') && meta(a) !== meta(b) : !stack(a, 'func_77969_a', '(' + S + ')Z', [b])) return false;
    const ta = stack(a, 'func_77978_p', '()' + N), tb = stack(b, 'func_77978_p', '()' + N);
    if (ta !== tb && (ta == null || tb == null || !call(ta, 'net.minecraft.nbt.NBTTagCompound', 'equals', '(Ljava/lang/Object;)Z', [tb]))) return false;
    return !!stack(a, 'areCapsCompatible', '(' + S + ')Z', [b]);
  }
  const signatures = { getSlots: '()I', getStackInSlot: '(I)' + S, getSlotLimit: '(I)I',
    insertItem: '(I' + S + 'Z)' + S, extractItem: '(IIZ)' + S, setStackInSlot: '(I' + S + ')V', isItemValid: '(I' + S + ')Z' };
  const invoke = (target, name, ...args) => call(target, name === 'setStackInSlot' ? M : H, name, signatures[name], args);
  class EmptyHandler {
    getSlots() { return 0; }
    getSlotLimit() { return 0; }
    getStackInSlot() { return empty(); }
    extractItem() { return empty(); }
    insertItem(slot, s) { return s; }
    setStackInSlot() {}
    isItemValid() { return false; }
  }
  const emptyHandler = new EmptyHandler();
  class Storage {
    getSlotLimit() { return 64; }
    getStackLimit(slot, s) { return Math.min(this.getSlotLimit(slot), max(s)); }
    isItemValid() { return true; }
    insertItem(slot, s, simulate) {
      if (isEmpty(s)) return empty();
      const old = this.getStackInSlot(slot), had = !isEmpty(old);
      if (had && !matches(s, old)) return s;
      const amount = Math.min(count(s), this.getStackLimit(slot, s) - (had ? count(old) : 0));
      if (amount <= 0) return s;
      const left = count(s) - amount;
      if (!simulate) {
        if (had) { stack(old, 'func_190917_f', '(I)V', [amount]); this.onContentsChanged(slot); }
        else this.setStackInSlot(slot, left ? copy(s, amount) : s);
      }
      return left ? copy(s, left) : empty();
    }
    extractItem(slot, amount, simulate) {
      if (!amount) return empty();
      const old = this.getStackInSlot(slot);
      if (isEmpty(old)) return empty();
      const n = Math.min(amount, max(old), count(old)), left = count(old) - n;
      if (!simulate) this.setStackInSlot(slot, copy(old, left));
      return left ? copy(old, n) : old;
    }
    onContentsChanged() {}
  }
  const listSize = l => call(l, 'java.util.List', 'size', '()I');
  const listGet = (l, i) => call(l, 'java.util.List', 'get', '(I)Ljava/lang/Object;', [i]);
  const listSet = (l, i, s) => call(l, 'java.util.List', 'set', '(ILjava/lang/Object;)Ljava/lang/Object;', [i, s]);
  const nbt = (n, name, desc, ...args) => call(n, 'net.minecraft.nbt.NBTTagCompound', name, desc, args);
  const tags = (n, name, desc, ...args) => call(n, 'net.minecraft.nbt.NBTTagList', name, desc, args);
  class ItemStackHandler extends Storage {
    constructor(value = 1) { super(); if (typeof value === 'number') this.setSize(value); else this.stacks = value; }
    setSize(size) { this.stacks = call(undefined, 'net.minecraft.util.NonNullList', 'func_191197_a', '(ILjava/lang/Object;)Lnet/minecraft/util/NonNullList;', [size, empty()]); }
    getSlots() { return listSize(this.stacks); }
    validateSlotIndex(slot) {
      if (slot < 0 || slot >= this.getSlots()) error('RuntimeException', `Slot ${slot} not in valid range - [0,${this.getSlots()})`);
    }
    getStackInSlot(slot) { this.validateSlotIndex(slot); return listGet(this.stacks, slot); }
    setStackInSlot(slot, s) { this.validateSlotIndex(slot); listSet(this.stacks, slot, s); this.onContentsChanged(slot); }
    onLoad() {}
    serializeNBT() {
      const list = create('net.minecraft.nbt.NBTTagList', '()V', []);
      for (let i = 0; i < this.getSlots(); i++) {
        const s = this.getStackInSlot(i);
        if (isEmpty(s)) continue;
        const tag = create('net.minecraft.nbt.NBTTagCompound', '()V', []);
        nbt(tag, 'func_74768_a', '(' + T + 'I)V', 'Slot', i);
        stack(s, 'func_77955_b', '(' + N + ')' + N, [tag]);
        tags(list, 'func_74742_a', '(Lnet/minecraft/nbt/NBTBase;)V', tag);
      }
      const result = create('net.minecraft.nbt.NBTTagCompound', '()V', []);
      nbt(result, 'func_74768_a', '(' + T + 'I)V', 'Size', this.getSlots());
      nbt(result, 'func_74782_a', '(' + T + 'Lnet/minecraft/nbt/NBTBase;)V', 'Items', list);
      return result;
    }
    deserializeNBT(n) {
      this.setSize(nbt(n, 'func_150297_b', '(' + T + 'I)Z', 'Size', 3) ? nbt(n, 'func_74762_e', '(' + T + ')I', 'Size') : this.getSlots());
      const list = nbt(n, 'func_150295_c', '(' + T + 'I)' + LIST, 'Items', 10);
      for (let i = 0, length = tags(list, 'func_74745_c', '()I'); i < length; i++) {
        const tag = tags(list, 'func_150305_b', '(I)' + N, i), slot = nbt(tag, 'func_74762_e', '(' + T + ')I', 'Slot');
        if (slot >= 0 && slot < this.getSlots()) listSet(this.stacks, slot, create('net.minecraft.item.ItemStack', '(' + N + ')V', [tag]));
      }
      this.onLoad();
    }
  }
  class SlotRouter {
    route(name, slot, ...args) { const [target, local] = this.mapSlot(slot); return invoke(target, name, local, ...args); }
  }
  for (const name of Object.keys(signatures).filter(n => n !== 'getSlots')) {
    SlotRouter.prototype[name] = function (slot, ...args) { return this.route(name, slot, ...args); };
  }
  class RangedWrapper extends SlotRouter {
    constructor(handler, start, end) {
      super(); if (end <= start) error('IllegalArgumentException', 'Max slot must be greater than min slot');
      Object.assign(this, { handler, start, end });
    }
    getSlots() { return this.end - this.start; }
    mapSlot(slot) { return [slot + this.start < this.end ? this.handler : emptyHandler, slot + this.start]; }
  }
  class CombinedInvWrapper extends SlotRouter {
    constructor(handlers) {
      super(); this.itemHandler = handlers; this.slotCount = 0;
      this.baseIndex = Array.from(handlers, handler => this.slotCount += invoke(handler, 'getSlots'));
    }
    getSlots() { return this.slotCount; }
    getIndexForSlot(slot) { return slot < 0 ? -1 : this.baseIndex.findIndex(end => slot < end); }
    getHandlerFromIndex(i) { return this.itemHandler[i] ?? emptyHandler; }
    getSlotFromIndex(slot, i) { return i > 0 && i < this.baseIndex.length ? slot - this.baseIndex[i - 1] : slot; }
    mapSlot(slot) { const i = this.getIndexForSlot(slot); return [this.getHandlerFromIndex(i), this.getSlotFromIndex(slot, i)]; }
  }
  const vanillaInv = (i, name, desc, args, sided = false) => call(i, sided ? 'net.minecraft.inventory.ISidedInventory' : 'net.minecraft.inventory.IInventory', name, desc, args);
  const sideSlots = (i, side) => { const slots = vanillaInv(i, 'func_180463_a', '(' + FACE + ')[I', [side], true); return slots.data ?? slots; };
  class InvWrapper {
    constructor(inv) { this.inv = inv; }
    getInv() { return this.inv; }
    equals(other) { return this === other || !!other && this.$javaClass === other.$javaClass && this.side === other.side &&
      !!vanillaInv(this.inv, 'equals', '(Ljava/lang/Object;)Z', [other.inv]); }
    hashCode() { return vanillaInv(this.inv, 'hashCode', '()I'); }
    vanilla(name, desc, ...args) { return vanillaInv(this.inv, name, desc, args); }
    mapSlot(slot) { return slot; }
    getSlots() { return this.vanilla('func_70302_i_', '()I'); }
    getSlotLimit() { return this.vanilla('func_70297_j_', '()I'); }
    getStackInSlot(slot) { const s = this.mapSlot(slot); return s === -1 ? empty() : this.vanilla('func_70301_a', '(I)' + S, s); }
    isItemValid(slot, s) { const i = this.mapSlot(slot); return i !== -1 && this.vanilla('func_94041_b', '(I' + S + ')Z', i, s); }
    canInsert() { return true; }
    canExtract() { return true; }
    write(slot, s, notify) {
      this.vanilla('func_70299_a', '(I' + S + ')V', slot, s);
      if (notify) this.vanilla('func_70296_d', '()V');
    }
    setStackInSlot(slot, s) { const i = this.mapSlot(slot); if (i !== -1) this.write(i, s, false); }
    insertItem(slot, s, simulate) {
      if (isEmpty(s)) return empty();
      const i = this.mapSlot(slot);
      if (i === -1 || !this.canInsert(i, s) || !this.isItemValid(slot, s)) return s;
      const old = this.getStackInSlot(slot), had = !isEmpty(old);
      if (had && !matches(s, old)) return s;
      const existing = had ? count(old) : 0, n = Math.min(count(s), Math.min(max(s), this.getSlotLimit(slot)) - existing);
      if (n <= 0) return s;
      const left = count(s) - n;
      if (!simulate) this.write(i, had || left ? copy(s, n + existing) : s, true);
      return left ? copy(s, left) : empty();
    }
    extractItem(slot, amount, simulate) {
      if (!amount) return empty();
      const i = this.mapSlot(slot), s = this.getStackInSlot(slot);
      if (i === -1 || isEmpty(s) || !this.canExtract(i, s)) return empty();
      const n = Math.min(amount, count(s));
      if (simulate) return copy(s, n);
      const result = this.vanilla('func_70298_a', '(II)' + S, i, n);
      this.vanilla('func_70296_d', '()V');
      return result;
    }
  }
  class SidedInvWrapper extends InvWrapper {
    constructor(inv, side) { super(inv); this.side = side; }
    mapSlot(slot) { return sideSlots(this.inv, this.side)[slot] ?? -1; }
    getSlots() { return sideSlots(this.inv, this.side).length; }
    canInsert(i, s) { return vanillaInv(this.inv, 'func_180462_a', '(I' + S + FACE + ')Z', [i, s, this.side], true); }
    canExtract(i, s) { return vanillaInv(this.inv, 'func_180461_b', '(I' + S + FACE + ')Z', [i, s, this.side], true); }
    isItemValid(slot, s) { const i = this.mapSlot(slot); return i !== -1 && super.isItemValid(slot, s); }
    write(i, s) { this.vanilla('func_70296_d', '()V'); super.write(i, s, false); }
    hashCode() { return (31 * super.hashCode() + (this.side == null ? 0 : call(this.side, 'java.lang.Object', 'hashCode', '()I'))) | 0; }
  }
  const equipment = names => names.map(name => staticField(E, name, ES));
  const armors = () => equipment(['FEET', 'LEGS', 'CHEST', 'HEAD']);
  const hands = () => equipment(['MAINHAND', 'OFFHAND']);
  class EntityEquipmentInvWrapper extends Storage {
    constructor(entity, slots, armor) { super(); Object.assign(this, { entity, slots, armor }); }
    getSlots() { return this.slots.length; }
    validateSlotIndex(i) { if (i < 0 || i >= this.slots.length) error('IllegalArgumentException', `Invalid equipment slot ${i}`); return this.slots[i]; }
    getSlotLimit(i) { this.validateSlotIndex(i); return this.armor ? 1 : 64; }
    getStackInSlot(i) { return call(this.entity, 'net.minecraft.entity.EntityLivingBase', 'func_184582_a', '(' + ES + ')' + S, [this.validateSlotIndex(i)]); }
    setStackInSlot(i, s) {
      if (stack(undefined, 'func_77989_b', '(' + S + S + ')Z', [this.getStackInSlot(i), s])) return;
      call(this.entity, 'net.minecraft.entity.EntityLivingBase', 'func_184201_a', '(' + ES + S + ')V', [this.validateSlotIndex(i), s]);
    }
  }
  class EntityArmorInvWrapper extends EntityEquipmentInvWrapper { constructor(entity) { super(entity, armors(), true); } }
  class EntityHandsInvWrapper extends EntityEquipmentInvWrapper { constructor(entity) { super(entity, hands(), false); } }
  const playerInv = 'net.minecraft.entity.player.InventoryPlayer';
  const invField = (i, name) => field(playerInv, i, name);
  const sectionSize = (i, name) => listSize(invField(i, name));
  const main = i => sectionSize(i, 'field_70462_a'), armor = i => sectionSize(i, 'field_70460_b');
  class PlayerMainInvWrapper extends RangedWrapper {
    constructor(i) { super(new InvWrapper(i), 0, main(i)); this.inventoryPlayer = i; }
    getInventoryPlayer() { return this.inventoryPlayer; }
    insertItem(slot, s, simulate) {
      const rest = super.insertItem(slot, s, simulate);
      if (count(rest) !== count(s)) {
        const inSlot = this.getStackInSlot(slot), player = invField(this.inventoryPlayer, 'field_70458_d');
        if (!isEmpty(inSlot) && player) {
          const world = call(player, 'net.minecraft.entity.player.EntityPlayer', 'func_130014_f_', '()Lnet/minecraft/world/World;');
          if (field('net.minecraft.world.World', world, 'field_72995_K')) stack(inSlot, 'func_190915_d', '(I)V', [5]);
          else if (isInstance(player, 'net.minecraft.entity.player.EntityPlayerMP')) call(field('net.minecraft.entity.player.EntityPlayer', player, 'field_71070_bA'), 'net.minecraft.inventory.Container', 'func_75142_b', '()V');
        }
      }
      return rest;
    }
  }
  class PlayerArmorInvWrapper extends RangedWrapper {
    constructor(i) { super(new InvWrapper(i), main(i), main(i) + armor(i)); this.inventoryPlayer = i; }
    getInventoryPlayer() { return this.inventoryPlayer; }
    insertItem(slot, s, simulate) {
      if (slot < 0 || slot >= 4 || isEmpty(s)) return s;
      const player = invField(this.inventoryPlayer, 'field_70458_d');
      return call(item(s), 'net.minecraft.item.Item', 'isValidArmor', '(' + S + ES + LIVING + ')Z', [s, armors()[slot], player]) ? super.insertItem(slot, s, simulate) : s;
    }
  }
  class PlayerOffhandInvWrapper extends RangedWrapper {
    constructor(i) { const start = main(i) + armor(i); super(new InvWrapper(i), start, start + sectionSize(i, 'field_184439_c')); }
  }
  class PlayerInvWrapper extends CombinedInvWrapper {
    constructor(i) { super([new PlayerMainInvWrapper(i), new PlayerArmorInvWrapper(i), new PlayerOffhandInvWrapper(i)]); }
  }
  const types = { ItemStackHandler, EmptyHandler, InvWrapper, SidedInvWrapper, RangedWrapper, CombinedInvWrapper,
    EntityEquipmentInvWrapper, EntityArmorInvWrapper, EntityHandsInvWrapper, PlayerMainInvWrapper, PlayerArmorInvWrapper, PlayerOffhandInvWrapper, PlayerInvWrapper };
  const nameOf = name => (name === 'ItemStackHandler' ? P : W) + name;
  const parents = { [M]: [H] }, constructors = {};
  const descs = { ItemStackHandler: ['()V', '(I)V', '(Lnet/minecraft/util/NonNullList;)V'], EmptyHandler: ['()V'],
    InvWrapper: ['(' + INV + ')V'], SidedInvWrapper: ['(' + SIDED + FACE + ')V'], RangedWrapper: ['(' + ref(M) + 'II)V'],
    EntityEquipmentInvWrapper: ['(' + LIVING + ref(E + '$Type') + ')V'], CombinedInvWrapper: ['([' + ref(M) + ')V'], EntityArmorInvWrapper: ['(' + LIVING + ')V'], EntityHandsInvWrapper: ['(' + LIVING + ')V'] };
  for (const [name, cls] of Object.entries(types)) {
    Object.defineProperty(cls.prototype, '$javaClass', { value: nameOf(name) });
    const parent = Object.getPrototypeOf(cls.prototype).constructor.name;
    parents[nameOf(name)] = [types[parent] && name !== 'SidedInvWrapper' ? nameOf(parent) : M];
    if (name === 'ItemStackHandler') parents[nameOf(name)].push('net.minecraftforge.common.util.INBTSerializable');
    const signatures = descs[name] ?? (name.startsWith('Player') ? ['(' + PLAYER + ')V'] : []);
    if (signatures.length) constructors[nameOf(name)] = Object.fromEntries(signatures.map(sig => [sig, args => {
      if (name !== 'EntityEquipmentInvWrapper') return new cls(...args);
      const armor = args[1] === staticField(E + '$Type', 'ARMOR', ref(E + '$Type'));
      return new cls(args[0], armor ? armors() : hands(), armor);
    }]));
  }
  function insert(handler, s, simulate, stacked) {
    if (handler == null || isEmpty(s)) return s;
    const slots = invoke(handler, 'getSlots');
    if (!stacked || !stackable(s)) {
      for (let i = 0; i < slots && !isEmpty(s); i++) s = invoke(handler, 'insertItem', i, s, simulate);
      return s;
    }
    for (const merge of [true, false]) for (let i = 0; i < slots && !isEmpty(s); i++) {
      const old = invoke(handler, 'getStackInSlot', i);
      if (merge ? matches(old, s, true) : isEmpty(old)) s = invoke(handler, 'insertItem', i, s, simulate);
    }
    return s;
  }
  function giveItemToPlayer(player, s, preferred = -1) {
    if (isEmpty(s)) return;
    const owner = 'net.minecraft.entity.player.EntityPlayer', worldType = 'net.minecraft.world.World';
    const inventory = new PlayerMainInvWrapper(field(owner, player, 'field_71071_by'));
    const world = call(player, owner, 'func_130014_f_', '()' + ref(worldType));
    let rest = preferred >= 0 && preferred < inventory.getSlots() ? inventory.insertItem(preferred, s, false) : s;
    rest = insert(inventory, rest, false, true);
    const [x, y, z] = ['field_70165_t', 'field_70163_u', 'field_70161_v'].map(name => field(owner, player, name));
    if (isEmpty(rest) || count(rest) !== count(s)) {
      const sound = 'Lnet/minecraft/util/SoundEvent;', category = 'Lnet/minecraft/util/SoundCategory;';
      const random = field(worldType, world, 'field_73012_v');
      const next = () => call(random, 'java.util.Random', 'nextFloat', '()F');
      call(world, worldType, 'func_184148_a', '(' + ref(owner) + 'DDD' + sound + category + 'FF)V',
        [null, x, y + 0.5, z, staticField('net.minecraft.init.SoundEvents', 'field_187638_cR', sound),
          staticField('net.minecraft.util.SoundCategory', 'PLAYERS', category), 0.2, ((next() - next()) * 0.7 + 1) * 2]);
    }
    if (!isEmpty(rest) && !field(worldType, world, 'field_72995_K')) {
      const entityType = 'net.minecraft.entity.item.EntityItem';
      const dropped = create(entityType, '(' + ref(worldType) + 'DDD' + S + ')V', [world, x, y + 0.5, z, rest]);
      call(dropped, entityType, 'func_174867_a', '(I)V', [40]);
      writeField('net.minecraft.entity.Entity', dropped, 'field_70159_w', 0);
      writeField('net.minecraft.entity.Entity', dropped, 'field_70179_y', 0);
      call(world, worldType, 'func_72838_d', '(Lnet/minecraft/entity/Entity;)Z', [dropped]);
    }
  }
  function calc(handler) {
    if (handler == null) return 0;
    const slots = invoke(handler, 'getSlots');
    let fullness = 0, found = false;
    for (let i = 0; i < slots; i++) {
      const s = invoke(handler, 'getStackInSlot', i);
      if (!isEmpty(s)) { found = true; fullness = Math.fround(fullness + Math.fround(count(s) / Math.min(max(s), invoke(handler, 'getSlotLimit', i)))); }
    }
    return slots ? Math.floor(Math.fround(Math.fround(fullness / slots) * 14)) + Number(found) : 0;
  }
  return { constructors, parents, fields: { [W + 'EmptyHandler']: { INSTANCE: emptyHandler } }, interfaces: [H, M],
    statics: { [P + 'ItemHandlerHelper']: { insertItem: (...args) => insert(...args, false), insertItemStacked: (...args) => insert(...args, true),
      canItemStacksStack: matches, canItemStacksStackRelaxed: (a, b) => matches(a, b, true), copyStackWithSize: copy, giveItemToPlayer, calcRedstoneFromInventory: calc },
      [W + 'SidedInvWrapper']: { getSlot: (i, slot, side) => sideSlots(i, side)[slot] ?? -1 } },
    invokeDefault(owner, name, desc, receiver) { return owner === H && name === 'isItemValid' && desc === signatures.isItemValid && receiver != null; } };
}
module.exports = { createItems };
