'use strict';
const { Event } = require('../eventbus');
const { ByteBufUtils } = require('./network-support');
const PART_SIZE = 0x100000 - 0x50;
const MULTIPART = 'FML|MP';
class FMLProxyPacket {
  #bytes;
  constructor(payload, channel) {
    if (!(payload instanceof Uint8Array) || typeof channel !== 'string' || !channel || channel.length > 20) throw new TypeError('Invalid custom payload');
    this.#bytes = payload.slice(); this.name = channel;
  }
  static get MAX_LENGTH() { return (PART_SIZE - 1) * 255; }
  channel() { return this.name; }
  payload() { return this.#bytes.slice(); }
  setDispatcher(dispatcher) { this.dispatcher = dispatcher; }
  getDispatcher() { return this.dispatcher ?? null; }
  getOrigin() { return this.dispatcher?.manager ?? null; }
  setTarget(target) { this.target = target; }
  getTarget() { return this.target ?? null; }
  copy() { const packet = new FMLProxyPacket(this.#bytes, this.name); packet.setTarget(this.target); packet.setDispatcher(this.dispatcher); return packet; }
  toC17Packet() {
    if (this.#bytes.length > 32767) throw new RangeError('Client custom payload exceeds 32767 bytes');
    return { channel: this.name, bytes: this.payload() };
  }
  toS3FPackets() {
    const length = this.#bytes.length;
    if (length < PART_SIZE) return [{ channel: this.name, bytes: this.payload() }];
    if (length > FMLProxyPacket.MAX_LENGTH) throw new RangeError('Too many Forge multipart segments');
    const parts = Math.ceil(length / (PART_SIZE - 1)), preamble = [];
    ByteBufUtils.writeUTF8String({ writeByte: value => preamble.push(value) }, this.name);
    preamble.push(parts, length >>> 24, length >>> 16, length >>> 8, length);
    const packets = [{ channel: MULTIPART, bytes: Uint8Array.from(preamble) }];
    for (let index = 0, offset = 0; index < parts; index++, offset += PART_SIZE - 1) {
      const segment = this.#bytes.subarray(offset, offset + PART_SIZE - 1);
      const bytes = new Uint8Array(segment.length + 1); bytes[0] = index; bytes.set(segment, 1);
      packets.push({ channel: MULTIPART, bytes });
    }
    return packets;
  }
}
class FMLIndexedMessageToMessageCodec {
  constructor() { this.types = new Map(); this.ids = new Map(); }
  addDiscriminator(id, type) {
    if (!Number.isInteger(id) || id < -128 || id > 255 || typeof type !== 'function') throw new TypeError('Invalid discriminator');
    id &= 255;
    if (this.ids.has(id) || this.types.has(type)) throw new Error('Duplicate discriminator or message type');
    this.ids.set(id, type); this.types.set(type, id); return this;
  }
  encode(context, message) {
    const id = this.types.get(message?.constructor);
    if (id === undefined) throw new Error(`Undefined discriminator on ${context.channel}`);
    const body = this.encodeInto(context, message);
    if (!(body instanceof Uint8Array) || body.length >= FMLProxyPacket.MAX_LENGTH) throw new RangeError('Invalid encoded message');
    const bytes = new Uint8Array(body.length + 1); bytes[0] = id; bytes.set(body, 1);
    const packet = new FMLProxyPacket(bytes, context.channel);
    packet.setDispatcher(context.inbound?.getDispatcher()); return packet;
  }
  decode(context, packet) {
    this.testMessageValidity(packet);
    const bytes = packet.payload(), type = this.ids.get(bytes[0]);
    if (!type) throw new Error(`Undefined message discriminator on ${packet.channel()}`);
    const message = new type(); this.decodeInto(context, bytes.subarray(1), message); return message;
  }
  testMessageValidity() {}
}
class FMLEmbeddedChannel {
  constructor(channel, source, handlers, send, container = null) {
    this.channel = channel; this.source = source; this.container = container;
    this.handlers = new Map(handlers); this.send = send; this.attributes = new Map();
  }
  findChannelHandlerNameForType(type) {
    for (const [name, handler] of this.handlers) if (handler instanceof type) return name;
    return null;
  }
  cleanAttributes() { for (const name of ['targetArgs', 'netHandler', 'dispatcher']) this.attributes.delete(name); }
  generatePacketFrom(object, context = {}) {
    let message = object;
    for (const handler of [...this.handlers.values()].reverse()) {
      if (handler.encode) message = handler.encode({ ...context, channel: this.channel, target: 'NOWHERE' }, message);
    }
    if (!(message instanceof FMLProxyPacket)) throw new Error('No outbound packet codec');
    return message;
  }
  async receive(packet, netHandler) {
    if (!(packet instanceof FMLProxyPacket) || packet.channel() !== this.channel) throw new Error('Wrong packet channel');
    let message = packet;
    const context = { side: this.source, channel: this.channel, netHandler, inbound: packet,
      reply: reply => this.send(this.generatePacketFrom(reply, { inbound: packet }), 'REPLY', packet.getDispatcher()) };
    for (const handler of this.handlers.values()) {
      if (handler.decode) message = handler.decode(context, message);
      if (handler.channelRead && await handler.channelRead(context, message)) return null;
    }
    return message;
  }
}
class SimpleChannelHandlerWrapper {
  constructor(handler, side, requestType) {
    if (typeof handler?.onMessage !== 'function') throw new TypeError('Expected a message handler');
    Object.assign(this, { handler, side, requestType });
  }
  async channelRead(context, message) {
    if (context.side !== this.side || !(message instanceof this.requestType)) return false;
    const response = await this.handler.onMessage(message, { side: this.side, netHandler: context.netHandler,
      getServerHandler: () => this.side === 'SERVER' ? context.netHandler : null,
      getClientHandler: () => this.side === 'CLIENT' ? context.netHandler : null });
    if (response != null) await context.reply(response);
    return true;
  }
}
class FMLNetworkEvent extends Event {
  constructor(manager, type) { super(); Object.assign(this, { manager, type, handler: manager.getNetHandler() }); }
  getHandlerType() { return this.type; }
  getHandler() { return this.handler; }
  getManager() { return this.manager; }
  getType() { return this.type; }
}
const client = 'net.minecraft.network.play.INetHandlerPlayClient', server = 'net.minecraft.network.play.INetHandlerPlayServer';
class ClientConnectedToServerEvent extends FMLNetworkEvent {
  constructor(manager, connectionType) { super(manager, client); this.local = manager.isLocalChannel(); this.connectionType = connectionType; }
  isLocal() { return this.local; }
  getConnectionType() { return this.connectionType; }
}
class ServerConnectionFromClientEvent extends FMLNetworkEvent {
  constructor(manager) { super(manager, server); this.local = manager.isLocalChannel(); }
  isLocal() { return this.local; }
}
class ClientDisconnectionFromServerEvent extends FMLNetworkEvent { constructor(manager) { super(manager, client); } }
class ServerDisconnectionFromClientEvent extends FMLNetworkEvent { constructor(manager) { super(manager, server); } }
class CustomPacketRegistrationEvent extends FMLNetworkEvent {
  #registrations;
  constructor(manager, registrations, operation, side, type) {
    super(manager, type); this.#registrations = new Set(registrations); Object.assign(this, { operation, registrationSide: side });
  }
  getRegistrations() { return new Set(this.#registrations); }
  getOperation() { return this.operation; }
  getSide() { return this.registrationSide; }
}
class CustomPacketEvent extends FMLNetworkEvent {
  constructor(manager, type, packet) { super(manager, type); this.packet = packet; this.reply = null; }
  getPacket() { return this.packet; }
  getReply() { return this.reply; }
  setReply(reply) { this.reply = reply; }
}
class ClientCustomPacketEvent extends CustomPacketEvent { constructor(manager, packet) { super(manager, client, packet); } side() { return 'CLIENT'; } }
class ServerCustomPacketEvent extends CustomPacketEvent { constructor(manager, packet) { super(manager, server, packet); } side() { return 'SERVER'; } }
const events = { ClientConnectedToServerEvent, ServerConnectionFromClientEvent, ClientDisconnectionFromServerEvent,
  ServerDisconnectionFromClientEvent, CustomPacketRegistrationEvent, CustomPacketEvent, ClientCustomPacketEvent, ServerCustomPacketEvent };
const eventType = 'net.minecraftforge.fml.common.network.FMLNetworkEvent';
Object.defineProperty(FMLNetworkEvent.prototype, '$javaClass', { value: eventType });
for (const [name, cls] of Object.entries(events)) Object.defineProperty(cls.prototype, '$javaClass', { value: eventType + '$' + name });
module.exports = { FMLProxyPacket, FMLIndexedMessageToMessageCodec, FMLEmbeddedChannel, SimpleChannelHandlerWrapper, FMLNetworkEvent, ...events };
