'use strict';
class ForgeChunkManager {
  constructor(host) { this.host = host; this.worlds = new WeakMap(); this.callbacks = new Map(); }
  loadWorld(world) { if (!this.worlds.has(world)) this.worlds.set(world, new Set()); }
  setForcedChunkLoadingCallback(mod, callback) { this.callbacks.set(this.host.modId(mod), callback); }
  ticketCountAvailableFor(mod, world) {
    const id = this.host.modId(mod);
    const tickets = [...(this.worlds.get(world) ?? [])].filter(ticket => ticket.modId === id);
    return Math.max(0, this.host.maxTickets(id) - tickets.length);
  }
  requestTicket(mod, world, type) {
    const modId = this.host.modId(mod), tickets = this.worlds.get(world);
    if (!tickets || !this.callbacks.has(modId) || this.ticketCountAvailableFor(mod, world) === 0) return null;
    if (type !== 'NORMAL' && type !== 'ENTITY') throw new TypeError('Invalid chunk ticket type');
    const maxDepth = this.host.maxDepth(modId), chunks = new Map(), modData = this.host.newTag();
    const ticket = { world, modId, type, chunks, depth: maxDepth, entity: null,
      getModId: () => modId, getType: () => type, getModData: () => modData, getMaxChunkListDepth: () => maxDepth,
      getChunkList: () => new Set(chunks.values()), getEntity: () => ticket.entity, getChunkListDepth: () => ticket.depth,
      bindEntity(entity) { if (type !== 'ENTITY') throw new Error('Not an entity ticket'); ticket.entity = entity; },
      setChunkListDepth(value) { if (!Number.isInteger(value) || value < 0 || (maxDepth > 0 && (value === 0 || value > maxDepth))) throw new RangeError('Invalid chunk depth'); ticket.depth = value; } };
    tickets.add(ticket); return ticket;
  }
  key(chunk) { return `${chunk.x},${chunk.z}`; }
  active(ticket) { return ticket && this.worlds.get(ticket.world)?.has(ticket); }
  forceChunk(ticket, chunk) {
    if (!this.active(ticket) || !chunk) return;
    if (ticket.type === 'ENTITY' && !ticket.entity) throw new Error('Entity ticket must be bound first');
    ticket.chunks.set(this.key(chunk), chunk); this.host.force?.(ticket, chunk);
    if (ticket.depth > 0 && ticket.chunks.size > ticket.depth) this.unforceChunk(ticket, ticket.chunks.values().next().value);
  }
  reorderChunk(ticket, chunk) {
    if (!this.active(ticket) || !chunk) return;
    const key = this.key(chunk);
    if (ticket.chunks.delete(key)) ticket.chunks.set(key, chunk);
  }
  unforceChunk(ticket, chunk) { if (this.active(ticket) && chunk && ticket.chunks.delete(this.key(chunk))) this.host.unforce?.(ticket, chunk); }
  releaseTicket(ticket) {
    if (!this.active(ticket)) return;
    for (const chunk of ticket.chunks.values()) this.unforceChunk(ticket, chunk);
    this.worlds.get(ticket.world).delete(ticket);
  }
  getPersistentChunksFor(world) {
    const result = new Map();
    for (const ticket of this.worlds.get(world) ?? []) for (const key of ticket.chunks.keys()) {
      if (!result.has(key)) result.set(key, new Set()); result.get(key).add(ticket);
    }
    return result;
  }
  unloadWorld(world) { for (const ticket of this.worlds.get(world) ?? []) this.releaseTicket(ticket); this.worlds.delete(world); }
}
class GuiScrollingList {
  constructor(list, { left, width, top, bottom, entryHeight }, host) {
    if (!(width > 0 && bottom > top && entryHeight > 0)) throw new RangeError('Invalid list bounds');
    Object.assign(this, { list, left, width, top, bottom, entryHeight, host, scroll: 0, selectedIndex: -1, lastClick: -Infinity });
  }
  getContentHeight() { return this.list.getSize() * this.entryHeight; }
  scrollBy(delta) { this.scroll = Math.min(Math.max(0, this.getContentHeight() - (this.bottom - this.top)), Math.max(0, this.scroll + delta)); }
  click(x, y, time) {
    if (x < this.left || x >= this.left + this.width || y < this.top || y >= this.bottom) return false;
    const index = Math.floor((y - this.top + this.scroll) / this.entryHeight);
    if (index >= this.list.getSize()) return false;
    this.list.elementClicked(index, index === this.selectedIndex && time - this.lastClick < 250);
    this.selectedIndex = index; this.lastClick = time; return true;
  }
  drawScreen() {
    this.list.drawBackground(); this.scrollBy(0);
    this.host.clip(this.left, this.top, this.width, this.bottom - this.top, () => {
      const end = Math.min(this.list.getSize(), Math.ceil((this.scroll + this.bottom - this.top) / this.entryHeight));
      for (let index = Math.floor(this.scroll / this.entryHeight); index < end; index++) {
        const y = this.top + index * this.entryHeight - this.scroll;
        if (this.list.isSelected(index)) this.host.highlight(this.left, y, this.width, this.entryHeight);
        this.list.drawSlot(index, this.left + this.width, y, this.entryHeight - 4, this.host.tessellator);
      }
    });
  }
}
class CapabilityItemHandler {
  constructor(host) { this.host = host; this.ITEM_HANDLER_CAPABILITY = null; }
  register() {
    const host = this.host;
    this.ITEM_HANDLER_CAPABILITY = host.register('net.minecraftforge.items.IItemHandler', {
      writeNBT(_cap, handler) {
        const list = host.newList();
        for (let slot = 0; slot < handler.getSlots(); slot++) {
          const stack = handler.getStackInSlot(slot);
          if (!stack.isEmpty()) { const tag = host.newTag(); tag.setInteger('Slot', slot); host.append(list, stack.writeToNBT(tag)); }
        }
        return list;
      },
      readNBT(_cap, handler, _side, list) {
        if (typeof handler.setStackInSlot !== 'function') throw new TypeError('Item handler is not modifiable');
        for (const tag of host.tags(list)) {
          const slot = tag.getInteger('Slot');
          if (slot >= 0 && slot < handler.getSlots()) handler.setStackInSlot(slot, host.readStack(tag));
        }
      }
    }, () => host.newItemStackHandler());
    return this.ITEM_HANDLER_CAPABILITY;
  }
}
class ForgeEventFactory {
  constructor(host) { this.host = host; }
  post(type, ...args) { const event = this.host.create(type, args); return [event, this.host.post(event)]; }
  doPlayerHarvestCheck(player, state, success) { return this.post('PlayerEvent$HarvestCheck', player, state, success)[0].canHarvest(); }
  getBreakSpeed(player, state, speed, pos) {
    const [event, canceled] = this.post('PlayerEvent$BreakSpeed', player, state, speed, pos);
    return canceled ? -1 : event.getNewSpeed();
  }
  canEntityDespawn(entity) { return this.post('LivingSpawnEvent$AllowDespawn', entity)[0].getResult(); }
  getExperienceDrop(entity, player, amount) { return this.post('LivingExperienceDropEvent', entity, player, amount)[0].getDroppedExperience(); }
  getMaxSpawnPackSize(entity) {
    const [event] = this.post('LivingPackSizeEvent', entity);
    return (event.getResult()?.name ?? event.getResult()) === 'ALLOW' ? event.getMaxPackSize() : entity.getMaxSpawnedInChunk();
  }
}
class IEventHandler {
  constructor(handler) { this.handler = handler; this.last = new WeakMap(); }
  poll(instance, clip, time, initial = 0) {
    const last = this.last.get(instance) ?? initial;
    if (time < last) throw new RangeError('Animation clock moved backwards; reset before seeking');
    const events = [...clip.pastEvents(last, time)];
    this.last.set(instance, time);
    this.handler.handleEvents(instance, time, events);
  }
  reset(instance) { this.last.delete(instance); }
}
module.exports = { ForgeChunkManager, GuiScrollingList, CapabilityItemHandler, ForgeEventFactory, IEventHandler };
