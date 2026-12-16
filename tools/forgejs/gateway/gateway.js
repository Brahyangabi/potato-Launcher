'use strict';
const net = require('node:net');
const { deflateSync, inflateSync } = require('node:zlib');
const { WebSocketServer, WebSocket } = require('ws');

const MAX = 2 * 1024 * 1024;
const PROTOCOL = 340;
const bytes = (...values) => Buffer.from(values);
const concat = (...values) => Buffer.concat(values);
function short(value) {
  const result = Buffer.alloc(2);
  result.writeUInt16BE(value);
  return result;
}
function varInt(value) {
  if (!Number.isInteger(value) || value < 0 || value > 0x7fffffff) throw new Error('Invalid VarInt value');
  const result = [];
  while (value >= 128) { result.push((value & 127) | 128); value >>>= 7; }
  return bytes(...result, value);
}
function readVarInt(buffer, offset = 0) {
  let value = 0;
  for (let i = 0; i < 5; i++) {
    if (offset + i >= buffer.length) return null;
    const byte = buffer[offset + i];
    if (i === 4 && byte > 7) throw new Error('Invalid positive VarInt');
    value += (byte & 127) * 2 ** (7 * i);
    if (!(byte & 128)) return { value, end: offset + i + 1 };
  }
  throw new Error('Invalid VarInt width');
}
function mcText(text) {
  const body = Buffer.from(text, 'utf8');
  return concat(varInt(body.length), body);
}
function eaglerText(text) {
  const body = Buffer.from(text, 'ascii');
  if (body.length > 255) throw new Error('Eagler string too large');
  return concat(bytes(body.length), body);
}
function reader(buffer) {
  let offset = 0;
  const take = n => {
    if (offset + n > buffer.length) throw new Error('Truncated login packet');
    const body = buffer.subarray(offset, offset + n);
    offset += n;
    return body;
  };
  const u8 = () => take(1)[0];
  const u16 = () => take(2).readUInt16BE();
  const vint = () => {
    const field = readVarInt(buffer, offset);
    if (!field) throw new Error('Truncated VarInt');
    offset = field.end;
    return field.value;
  };
  const ascii = () => take(u8()).toString('latin1');
  return { take, u8, u16, vint, ascii, text: () => take(vint()).toString('utf8'),
    end: () => { if (offset !== buffer.length) throw new Error('Unexpected trailing login data'); } };
}
function frame(packet, threshold = null) {
  if (!packet.length || packet.length > MAX) throw new Error('Java packet exceeds limit');
  const data = threshold === null ? packet : packet.length >= threshold
    ? concat(varInt(packet.length), deflateSync(packet)) : concat(bytes(0), packet);
  if (data.length > MAX) throw new Error('Java frame exceeds limit');
  return concat(varInt(data.length), data);
}
function unpack(data, threshold) {
  if (threshold === null) return data;
  const size = readVarInt(data);
  if (!size || size.value > MAX) throw new Error('Invalid Java compression header');
  const body = data.subarray(size.end);
  if (!size.value) {
    if (!body.length || body.length >= threshold) throw new Error('Expected compressed Java packet');
    return body;
  }
  if (size.value < threshold) throw new Error('Unexpected compressed Java packet');
  const packet = inflateSync(body, { maxOutputLength: size.value });
  if (packet.length !== size.value) throw new Error('Invalid compressed Java packet size');
  return packet;
}
function bridge(ws, options) {
  let state = 'version', username, tcp, threshold = null, pending = Buffer.alloc(0), profiles = new Set();
  const timer = setTimeout(() => fail('Forge login timed out'), options.loginTimeout);
  timer.unref();
  function send(packet) {
    if (ws.readyState !== WebSocket.OPEN || ws.bufferedAmount + packet.length > MAX * 2) throw new Error('WebSocket output unavailable');
    ws.send(packet, { binary: true });
  }
  function fail(reason) {
    if (state === 'closed') return;
    if (ws.readyState === WebSocket.OPEN && state !== 'play') {
      const message = Buffer.from(JSON.stringify({ text: reason.slice(0, 512) }));
      try { send(concat(bytes(255, 8), short(message.length), message)); } catch { /* transport already closing */ }
    }
    state = 'closed'; clearTimeout(timer); tcp?.destroy();
    ws.close(1008, 'Gateway connection closed');
  }
  function onJavaPacket(packet) {
    if (state === 'play') { send(packet); return; }
    if (state !== 'upstream') throw new Error('Unexpected packet from Java server');
    const r = reader(packet);
    switch (r.vint()) {
      case 0: {
        const text = r.text();
        throw new Error('Java login rejected: ' + text.slice(0, 380));
      }
      case 1: throw new Error('Java backend requires online-mode authentication; this private gateway supports offline backends only');
      case 3:
        if (threshold !== null) throw new Error('Duplicate Java compression negotiation');
        threshold = r.vint(); r.end(); break;
      case 2: {
        const uuid = r.text().replace(/-/g, '');
        const name = r.text(); r.end();
        if (!/^[0-9a-f]{32}$/i.test(uuid) || name !== username) throw new Error('Unexpected Java Login Success identity');
        send(concat(bytes(5), eaglerText(name), Buffer.from(uuid, 'hex')));
        // The client still needs to send its profile frames and Finish Login.
        state = 'profile'; tcp.pause();
        break;
      }
      default: throw new Error('Unexpected Java login packet');
    }
  }
  function drainJava() {
    while (pending.length && (state === 'upstream' || state === 'play')) {
      const size = readVarInt(pending);
      if (!size) return;
      if (!size.value || size.value > MAX) throw new Error('Invalid Java frame size');
      const end = size.end + size.value;
      if (pending.length < end) return;
      const packet = unpack(pending.subarray(size.end, end), threshold);
      pending = pending.subarray(end);
      onJavaPacket(packet);
    }
  }
  function connect() {
    state = 'upstream';
    tcp = net.createConnection({ host: options.backendHost, port: options.backendPort });
    tcp.setNoDelay(true);
    tcp.once('connect', () => {
      // Fixed operator-supplied destination; the browser cannot pick a route.
      const markedHost = options.backendHost + '\0FML\0';
      tcp.write(concat(frame(concat(bytes(0), varInt(PROTOCOL), mcText(markedHost), short(options.backendPort), bytes(2))),
        frame(concat(bytes(0), mcText(username)))));
    });
    tcp.on('data', chunk => {
      try {
        if (pending.length + chunk.length > MAX * 2) throw new Error('Java ingress buffer exceeds limit');
        pending = concat(pending, chunk);
        drainJava();
      } catch (error) { fail(error.message); }
    });
    tcp.on('error', () => fail('Could not connect to the configured Forge backend'));
    tcp.on('close', () => {
      if (state === 'play') { state = 'closed'; ws.close(1000); }
      else fail('Forge backend disconnected before login finished');
    });
  }
  ws.on('message', (buffer, binary) => {
    try {
      if (state === 'closed') return;
      if (!binary || !buffer.length) throw new Error('Expected a binary packet');
      if (state === 'play') {
        if (!readVarInt(buffer) || tcp.writableLength > MAX * 2) throw new Error('Java output unavailable');
        tcp.write(frame(buffer, threshold)); return;
      }
      if (buffer.length > 65536) throw new Error('Eagler login frame exceeds limit');
      const r = reader(buffer), kind = r.u8();
      if (state === 'version' && kind === 1) {
        if (r.u8() !== 2) throw new Error('Unsupported Eagler version negotiation');
        const versions = count => {
          if (count < 1 || count > 32) throw new Error('Invalid version offer');
          return Array.from({ length: count }, () => r.u16());
        };
        if (!versions(r.u16()).includes(3) || !versions(r.u16()).includes(PROTOCOL)) throw new Error('Requires Eagler v3 and Minecraft 1.12.2');
        r.ascii(); r.ascii(); r.u8(); r.ascii(); r.end();
        state = 'request';
        send(concat(bytes(2), short(3), short(PROTOCOL), eaglerText('ForgeJS Gateway'), eaglerText('1.0'), bytes(0), short(0)));
      } else if (state === 'request' && kind === 4) {
        username = r.ascii(); r.ascii();
        if (r.u8()) throw new Error('Password authentication is not supported by this gateway');
        r.end();
        if (!/^[A-Za-z0-9_]{1,16}$/.test(username)) throw new Error('Invalid Minecraft username');
        connect();
      } else if (state === 'profile' && kind === 7) {
        const key = r.ascii();
        r.take(r.u16()); r.end();
        if (profiles.size >= 12 || profiles.has(key)) throw new Error('Invalid Eagler profile data');
        profiles.add(key);
      } else if (state === 'profile' && kind === 8) {
        r.end(); state = 'play'; clearTimeout(timer); profiles.clear();
        send(bytes(9)); drainJava(); tcp.resume();
      } else throw new Error('Unexpected Eagler login packet');
    } catch (error) { fail(error.message); }
  });
  ws.on('error', () => fail('WebSocket transport failed'));
  ws.on('close', () => { state = 'closed'; clearTimeout(timer); tcp?.destroy(); });
}
function createGateway({ host = '127.0.0.1', port = 8081, backendHost = '127.0.0.1', backendPort = 25565,
  allowedOrigin, loginTimeout = 8000, maxClients = 16 } = {}) {
  if (!['127.0.0.1', '::1'].includes(host) && !allowedOrigin) throw new Error('An explicit allowed Origin is required for non-loopback listeners');
  if (!/^[\w.:-]{1,200}$/.test(backendHost) || !Number.isInteger(backendPort) || backendPort < 1 || backendPort > 65535) throw new Error('Invalid backend address');
  const server = new WebSocketServer({ host, port, path: '/forge', maxPayload: MAX, perMessageDeflate: false,
    verifyClient: ({ origin }) => (!allowedOrigin || origin === allowedOrigin) && server.clients.size < maxClients });
  server.on('connection', client => bridge(client, { backendHost, backendPort, loginTimeout }));
  return server;
}
if (require.main === module) {
  const server = createGateway({ host: process.env.FORGEJS_BIND, port: Number(process.env.FORGEJS_PORT ?? 8081),
    backendHost: process.env.FORGEJS_BACKEND, backendPort: Number(process.env.FORGEJS_BACKEND_PORT ?? 25565),
    allowedOrigin: process.env.FORGEJS_ORIGIN });
  server.on('listening', () => console.log('ForgeJS gateway listening on %j at /forge', server.address()));
}
module.exports = { createGateway, frame, unpack, varInt, readVarInt };
