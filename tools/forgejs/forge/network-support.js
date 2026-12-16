'use strict';
class FMLNetworkException extends Error {
  constructor(message, cause) { super(message, { cause }); this.name = 'FMLNetworkException'; }
}
function width(max) { if (!Number.isInteger(max) || max < 1 || max > 5) throw new RangeError('VarInt width must be 1–5'); }
const ByteBufUtils = {
  varIntByteCount(value) { let n = 1; for (value >>>= 0; value >= 128; value >>>= 7) n++; return n; },
  readVarInt(buf, max) {
    width(max);
    let value = 0;
    for (let i = 0; i < max; i++) {
      const byte = buf.readByte() & 255;
      value |= (byte & 127) << (7 * i);
      if (!(byte & 128)) return value;
    }
    throw new FMLNetworkException('VarInt too big');
  },
  writeVarInt(buf, value, max) {
    width(max);
    if (ByteBufUtils.varIntByteCount(value) > max) throw new RangeError('VarInt too big');
    for (value >>>= 0; value >= 128; value >>>= 7) buf.writeByte((value & 127) | 128);
    buf.writeByte(value);
  },
  readVarShort(buf) {
    const low = buf.readShort() & 65535;
    return low & 32768 ? (low & 32767) | ((buf.readByte() & 255) << 15) : low;
  },
  writeVarShort(buf, value) {
    const high = (value >>> 15) & 255;
    buf.writeShort((value & 32767) | (high ? 32768 : 0));
    if (high) buf.writeByte(high);
  },
  readUTF8String(buf) {
    const length = ByteBufUtils.readVarInt(buf, 2);
    if (length > buf.readableBytes()) throw new FMLNetworkException('Truncated UTF-8 string');
    return new TextDecoder().decode(Uint8Array.from({ length }, () => buf.readByte()));
  },
  writeUTF8String(buf, text) {
    const bytes = new TextEncoder().encode(String(text));
    ByteBufUtils.writeVarInt(buf, bytes.length, 2);
    for (const byte of bytes) buf.writeByte(byte);
  },
  writeRegistryEntry(buf, entry) { ByteBufUtils.writeUTF8String(buf, entry.getRegistryName()); },
  readRegistryEntry(buf, registry, resource = value => value) { return registry.getValue(resource(ByteBufUtils.readUTF8String(buf))); },
  getContentDump(bytes) {
    const rows = [];
    for (let i = 0; i < bytes.length; i += 16) {
      const row = [...bytes.subarray(i, i + 16)].map(byte => byte & 255);
      rows.push(`${i.toString(16).padStart(4, '0')}: ${row.map(b => b.toString(16).padStart(2, '0')).join(' ').padEnd(47)} |${row.map(b => b >= 32 && b < 127 ? String.fromCharCode(b) : '.').join('')}|`);
    }
    return rows.join('\n');
  }
};
class NetworkHandshakeEstablished {
  constructor(dispatcher, netHandler, side) { Object.assign(this, { dispatcher, netHandler, side, type: 'NetworkHandshakeEstablished' }); }
}
class NetworkEventFiringHandler {
  constructor(channel, logger) { this.channel = channel; this.logger = logger; }
  channelRead0(context, packet) { return this.channel.fireRead(packet, context); }
  userEventTriggered(context, event) { return this.channel.fireUserEvent(event, context); }
  exceptionCaught(context, error) { try { this.logger?.error('NetworkEventFiringHandler exception', error); } finally { context.fireExceptionCaught(error); } }
}
class PacketLoggingHandler {
  // The host supplies read/write taps at its framing boundary. Passive: no
  // reader index or payload is changed, and packet tracing is opt-in.
  static register(manager, logger) {
    const server = manager.getDirection() === 'SERVERBOUND';
    return manager.tapPackets((flow, packet, name) => {
      const incoming = flow === 'in';
      const arrow = incoming === server ? 'C->S' : 'S->C';
      logger.debug(`${server ? 'SERVER' : 'CLIENT'}: ${arrow}${name ? ' ' + name : ''}:\n${ByteBufUtils.getContentDump(packet)}`);
    });
  }
}
const IGuiHandler = Object.freeze({
  open(handler, side, id, player, world, x, y, z) {
    return (side === 'SERVER' ? handler.getServerGuiElement : handler.getClientGuiElement).call(handler, id, player, world, x, y, z);
  }
});
const IEntityAdditionalSpawnData = Object.freeze({
  write(entity, buf) { entity.writeSpawnData(buf); return buf; },
  read(entity, buf) { entity.readSpawnData(buf); return entity; }
});
const IThrowableEntity = Object.freeze({
  write(entity, buf, idOf) {
    buf.writeInt(idOf(entity.getThrower() ?? entity));
    for (const axis of ['motionX', 'motionY', 'motionZ']) buf.writeInt(Math.trunc(Math.max(-3.9, Math.min(3.9, entity[axis])) * 8000));
  },
  read(entity, buf, resolve) {
    const id = buf.readInt();
    if (id !== 0) {
      for (const axis of ['motionX', 'motionY', 'motionZ']) entity[axis] = buf.readInt() / 8000;
      entity.setThrower(resolve(id) ?? null);
    }
    return entity;
  }
});
module.exports = { ByteBufUtils, FMLNetworkException, NetworkHandshakeEstablished, NetworkEventFiringHandler,
  PacketLoggingHandler, IGuiHandler, IEntityAdditionalSpawnData, IThrowableEntity };
