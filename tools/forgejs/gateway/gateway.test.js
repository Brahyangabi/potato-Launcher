'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const net = require('node:net');
const { WebSocket } = require('ws');
const { createGateway, frame, unpack, varInt, readVarInt } = require('./gateway');
const { HandshakeDispatcher, createRemoteClient } = require('../forge/handshake');

const b = (...values) => Buffer.from(values);
const cat = (...parts) => Buffer.concat(parts);
const ascii = value => cat(b(value.length), Buffer.from(value));
const uuid = 'b50ad385-829d-3141-a216-7e7d7539ba7f';
const offer = cat(b(1, 2, 0, 3, 0, 3, 0, 4, 0, 5, 0, 1, 1, 84), ascii('fixture'), ascii('1'), b(0), ascii('Notch'));
const request = cat(b(4), ascii('Notch'), ascii('default'), b(0));
const channelPacket = (id, channel, bytes) => cat(b(id), ascii(channel), Buffer.from(bytes));
function payload(packet, id) {
  assert.equal(packet[0], id);
  return { channel: packet.subarray(2, 2 + packet[1]).toString(), bytes: packet.subarray(2 + packet[1]) };
}
function tcpPackets(socket, handle) {
  let input = Buffer.alloc(0);
  socket.on('data', chunk => {
    input = cat(input, chunk);
    for (;;) {
      const size = readVarInt(input);
      if (!size || input.length < size.end + size.value) break;
      const end = size.end + size.value;
      const body = input.subarray(size.end, end);
      input = input.subarray(end);
      handle(body);
    }
  });
}
async function connect(t, backendHandler) {
  const backend = net.createServer(backendHandler);
  backend.listen(0, '127.0.0.1');
  await once(backend, 'listening');
  const gateway = createGateway({ port: 0, backendPort: backend.address().port, allowedOrigin: 'https://fixture.invalid' });
  await once(gateway, 'listening');
  const client = new WebSocket(`ws://127.0.0.1:${gateway.address().port}/forge`, { origin: 'https://fixture.invalid' });
  t.after(() => {
    client.terminate();
    for (const socket of gateway.clients) socket.terminate();
    gateway.close(); backend.close();
  });
  const frames = [], waiters = [];
  client.on('message', packet => {
    if (waiters.length) waiters.shift()(packet);
    else frames.push(packet);
  });
  await once(client, 'open');
  return { client, next: () => frames.length ? Promise.resolve(frames.shift()) : new Promise(resolve => waiters.push(resolve)) };
}

test('WebSocket login injects the FML marker and carries the compressed Forge conversation over TCP', { timeout: 5000 }, async t => {
  let javaState = 0, backendComplete = false, clientComplete = false;
  const threshold = 16;
  const join = cat(b(0x23, 0, 0, 0, 7, 0, 0, 0, 0, 0, 2, 16), ascii('default'), b(0));
  const { client, next } = await connect(t, socket => {
    const send = ({ channel, bytes }) => socket.write(frame(channelPacket(0x18, channel, bytes), threshold));
    const fml = new HandshakeDispatcher('SERVER', {
      mods: new Map([['forge', '14.23.5.2860']]), send,
      checkMods(mods) { assert.equal(mods.get('fixturemod'), '1'); },
      takeSnapshot: () => new Map([['minecraft:blocks', { ids: new Map([['minecraft:stone', 1]]), dummied: [], overrides: [] }]]),
      complete() { backendComplete = true; }
    });
    tcpPackets(socket, data => {
      if (javaState === 0) {
        assert.deepEqual(data, cat(b(0), varInt(340), ascii('127.0.0.1\0FML\0'), (() => {
          const port = Buffer.alloc(2); port.writeUInt16BE(socket.localPort); return port;
        })(), b(2)));
        javaState++;
      } else if (javaState === 1) {
        assert.deepEqual(data, cat(b(0), ascii('Notch')));
        javaState++;
        const initial = cat(frame(cat(b(3), varInt(threshold))), frame(cat(b(2), ascii(uuid), ascii('Notch')), threshold));
        // Split the login frame and let play data arrive while the gateway is
        // still awaiting the browser's Finish Login.
        socket.write(initial.subarray(0, 2));
        setImmediate(() => { socket.write(initial.subarray(2)); fml.accept(null); });
      } else {
        const packet = payload(unpack(data, threshold), 0x09);
        fml.receive(packet);
        if (packet.channel === 'FML|HS' && packet.bytes[0] === 255 && packet.bytes[1] === 5) {
          assert.equal(backendComplete, true);
          socket.write(frame(join, threshold));
        }
      }
    });
  });
  client.send(offer);
  assert.deepEqual((await next()).subarray(0, 5), b(2, 0, 3, 1, 84));
  client.send(request);
  assert.deepEqual(await next(), cat(b(5), ascii('Notch'), Buffer.from(uuid.replaceAll('-', ''), 'hex')));
  client.send(cat(b(7), ascii('skin_v1'), b(0, 1, 5)));
  client.send(b(8));
  assert.deepEqual(await next(), b(9));
  const fml = createRemoteClient({
    mods: new Map([['fixturemod', '1']]), send: ({ channel, bytes }) => client.send(channelPacket(9, channel, bytes)),
    reject: reason => assert.fail(reason),
    injectSnapshot: snapshot => { assert.equal(snapshot.get('minecraft:blocks').ids.get('minecraft:stone'), 1); return []; },
    complete() { clientComplete = true; }
  });
  for (;;) {
    const packet = await next();
    if (packet[0] === 0x23) { assert.deepEqual(packet, join); break; }
    fml.receive(payload(packet, 0x18));
  }
  assert.equal(fml.canJoin(), true);
  assert.equal(clientComplete, true);
});

test('an online-mode Java login is rejected before Eagler Allow Login', { timeout: 5000 }, async t => {
  const { client, next } = await connect(t, socket => {
    let received = 0;
    tcpPackets(socket, () => { if (++received === 2) socket.write(frame(b(1))); });
  });
  client.send(offer);
  assert.equal((await next())[0], 2);
  client.send(request);
  const error = await next();
  assert.deepEqual(error.subarray(0, 2), b(255, 8));
  assert.match(error.subarray(4).toString(), /online-mode/);
});

test('untrusted Origin is denied and non-loopback configuration requires an explicit Origin', { timeout: 5000 }, async t => {
  assert.throws(() => createGateway({ host: '0.0.0.0' }), /explicit allowed Origin/);
  const server = createGateway({ port: 0, allowedOrigin: 'https://fixture.invalid' });
  t.after(() => server.close());
  await once(server, 'listening');
  const client = new WebSocket(`ws://127.0.0.1:${server.address().port}/forge`, { origin: 'https://other.invalid' });
  assert.match((await once(client, 'error'))[0].message, /401/);
});
