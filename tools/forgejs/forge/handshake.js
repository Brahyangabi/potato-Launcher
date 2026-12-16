'use strict';
// Forge 1.12 wire messages and a transport-independent login conversation.
const kinds = new Map([[0,'serverHello'],[1,'clientHello'],[2,'modList'],[3,'registry'],[255,'ack'],[254,'reset']]);
const ids = new Map([...kinds].map(([id,kind]) => [kind,id]));
function encode(message) {
  const id = ids.get(message.kind);
  if (id == null) throw new Error('Unknown FML handshake message');
  const out = [id];
  const byte = v => out.push(v & 255);
  const varint = (v,n) => {
    if (!Number.isInteger(v) || v < 0 || v >= 2 ** (n * 7)) throw new RangeError('FML VarInt out of range');
    while (v > 127) { byte(v | 128); v >>>= 7; }
    byte(v);
  };
  const text = v => { const bytes = new TextEncoder().encode(String(v)); varint(bytes.length,2); for (const b of bytes) byte(b); };
  const list = (items,n,write) => { const entries = Array.from(items); varint(entries.length,n); entries.forEach(write); };
  switch(message.kind) {
    case 'serverHello': byte(2); for (let shift=24;shift>=0;shift-=8) byte(message.dimension >> shift); break;
    case 'clientHello': byte(2); break;
    case 'modList': list(message.mods,2,([k,v])=>{text(k);text(v);}); break;
    case 'registry':
      byte(message.more); text(resourceName(message.name));
      list(message.ids,3,([k,v])=>{text(resourceName(k));varint(v,3);});
      list(message.dummied,3,k=>text(resourceName(k)));
      list(message.overrides,3,([k,v])=>{text(resourceName(k));text(v);}); break;
    case 'ack': byte(message.phase); break;
  }
  return Uint8Array.from(out);
}
const resourceName = s => String(s).includes(':') ? String(s) : 'minecraft:' + s;
function decode(input) {
  const bytes = Uint8Array.from(input); let pos = 0;
  const byte = () => { if (pos >= bytes.length) throw new RangeError('Truncated FML handshake message'); return bytes[pos++]; };
  const varint = n => {
    let value=0;
    for (let i=0;i<n;i++) { const b=byte(); value|=(b&127)<<(i*7); if(!(b&128)) return value; }
    throw new RangeError('FML VarInt exceeds field width');
  };
  const text = () => { const len=varint(2); if(len>bytes.length-pos) throw new RangeError('Truncated FML UTF-8 string'); const value=new TextDecoder().decode(bytes.subarray(pos,pos+len));pos+=len;return value; };
  const list = (n,read) => { const count=varint(n); if(count>bytes.length-pos) throw new RangeError('Truncated FML list'); return Array.from({length:count},read); };
  const kind=kinds.get(byte()); if(!kind) throw new Error('Unknown FML handshake discriminator');
  const msg={kind};
  switch(kind) {
    case 'serverHello': msg.protocol=byte(); msg.dimension=msg.protocol>1 ? (byte()<<24)|(byte()<<16)|(byte()<<8)|byte() : 0; break;
    case 'clientHello': msg.protocol=byte();break;
    case 'modList': msg.mods=new Map(list(2,()=>[text(),text()]));break;
    case 'registry':
      msg.more=byte()!==0;msg.name=resourceName(text());msg.ids=new Map(list(3,()=>[resourceName(text()),varint(3)]));
      msg.dummied=new Set(list(3,()=>resourceName(text())));msg.overrides=new Map(list(3,()=>[resourceName(text()),text()]));break;
    case 'ack': msg.phase=byte()<<24>>24;break;
  }
  return msg;
}
function registration(channels) {
  return { channel:'REGISTER', bytes:new TextEncoder().encode(['FML|HS','FML','FML|MP',...channels].join('\0')) };
}
function readRegistration(packet, fire) {
  if (packet.channel !== 'REGISTER' && packet.channel !== 'UNREGISTER') return false;
  const text=new TextDecoder().decode(packet.bytes);
  const names=text.split('\0'); while(names.length>1 && names.at(-1)==='')names.pop();
  fire(packet.channel,new Set(names));return true;
}
const sides=['CLIENT','SERVER'];
class CompleteHandshake {
  constructor(side) { if(!sides.includes(side))throw new Error('Invalid handshake target');this.side=side; }
  getSide(){return this.side;}
  toBytes(){return Uint8Array.of(sides.indexOf(this.side));}
  static fromBytes(bytes){return new CompleteHandshake(sides[bytes[0]]);}
}
// State implementations publish their transition before writing to the transport.
class HandshakeState {
  constructor(accept){this.handler=accept;}
  accept(context,message,advance){return this.handler(context,message,advance);}
}
function injectHandshakePacket(transport,packet){
  if(packet?.channel && packet.bytes instanceof Uint8Array){transport.sendProxy(packet);return true;}
  return false;
}
class HandshakeDispatcher {
  constructor(side, hooks) {
    if (!['CLIENT','SERVER'].includes(side)) throw new Error('Invalid FML handshake side');
    this.side=side;this.hooks=hooks;this.state='START';this.snapshot=new Map();this.mods=new Map();this.channels=new Set();
    this.stateHandler=new HandshakeState((ctx,msg,advance)=>side==='CLIENT'?ctx.client(msg,advance):ctx.server(msg,advance));
  }
  send(kind,data={}) { this.hooks.send({channel:'FML|HS',bytes:encode({kind,...data})}); }
  register() { this.hooks.send(registration(this.hooks.channels??[])); }
  ack(phase) { this.send('ack',{phase}); }
  reject(reason) { this.state='ERROR';this.snapshot.clear();this.hooks.reject(reason); }
  finish() { this.hooks.complete(new CompleteHandshake(this.side)); }
  receive(packet) {
    if (readRegistration(packet,(channel,entries)=>{
      for(const entry of entries) if(channel==='REGISTER')this.channels.add(entry);else this.channels.delete(entry);
      this.hooks.registration?.(channel,entries);
    })) return true;
    if(packet.channel!=='FML|HS')return false;
    this.accept(decode(packet.bytes));return true;
  }
  accept(msg) { return this.stateHandler.accept(this,msg,next=>{this.state=next;}); }
  client(m,advance) {
    const h=this.hooks;
    switch(this.state) {
      case 'START': advance('HELLO');h.listen?.();return;
      case 'HELLO':
        advance(m?'WAITINGSERVERDATA':'DONE');this.register();
        if(!m){h.abort?.('VANILLA');return;}
        expect(m,'serverHello');if(m.protocol>1)h.dimension?.(m.dimension);
        this.send('clientHello');this.send('modList',{mods:h.mods});return;
      case 'WAITINGSERVERDATA': {
        expect(m,'modList');this.mods=m.mods;const error=h.checkMods?.(m.mods,'SERVER');if(error!=null)return this.reject(error);
        advance(h.local?'PENDINGCOMPLETE':'WAITINGSERVERCOMPLETE');this.ack(2);return;
      }
      case 'WAITINGSERVERCOMPLETE':
        expect(m,'registry');this.snapshot.set(m.name,{ids:m.ids,dummied:m.dummied,overrides:m.overrides});
        if(m.more)return;
        { const snap=this.snapshot;this.snapshot=new Map();const missing=h.injectSnapshot(snap);
          if(missing?.size || missing?.length) return this.reject('Fatally missing registry entries'); }
        advance('PENDINGCOMPLETE');this.ack(3);return;
      case 'PENDINGCOMPLETE': expect(m,'ack');advance('COMPLETE');this.ack(4);return;
      case 'COMPLETE': expect(m,'ack');advance('DONE');this.ack(5);this.finish();return;
      case 'DONE': if(m?.kind==='reset'){advance('HELLO');h.revert?.();}return;
    }
  }
  server(m,advance) {
    const h=this.hooks;
    switch(this.state) {
      case 'START': advance('HELLO');{const dimension=h.initiate?.()??0;this.register();this.send('serverHello',{dimension});}return;
      case 'HELLO': {
        if(m?.kind==='clientHello')return;
        expect(m,'modList');this.mods=m.mods;const error=h.checkMods?.(m.mods,'CLIENT');if(error!=null)return this.reject(error);
        advance('WAITINGCACK');this.send('modList',{mods:h.mods});return;
      }
      case 'WAITINGCACK': {
        advance('COMPLETE');
        if(!h.local){const entries=[...h.takeSnapshot()];entries.forEach(([name,entry],i)=>this.send('registry',{...entry,name,more:i+1<entries.length}));}
        this.ack(2);h.handshake?.(this);return;
      }
      case 'COMPLETE': advance('DONE');this.ack(3);this.finish();return;
    }
  }
}
function expect(msg, kind) { if(msg?.kind!==kind)throw new Error('Expected FML '+kind+', got '+msg?.kind); }
// Hosted equivalent of the injector/handler stages. Ordinary packets continue downstream.
function installHandshake(pipeline,side,hooks) {
  const outgoing=hooks.sendProxy ? { ...hooks,send:packet=>injectHandshakePacket(hooks,packet) } : hooks;
  const dispatcher=new HandshakeDispatcher(side,outgoing);
  const registrationHandler=(packet,next)=>{if(packet.channel==='REGISTER'||packet.channel==='UNREGISTER')dispatcher.receive(packet);else next(packet);};
  const handshakeHandler=(packet,next)=>{if(!dispatcher.receive(packet))next(packet);};
  pipeline.add('fml:registration',registrationHandler);
  pipeline.add('fml:handshake',handshakeHandler);
  dispatcher.accept(null);return dispatcher;
}
function completeHandshake(message, transport, next) {
  if (!(message instanceof CompleteHandshake)) return next(message);
  return transport.complete(message.getSide());
}
// A relay has already performed the Eagler WebSocket login. The Forge
// conversation itself runs over play-state payloads before Join Game.
function createRemoteClient(hooks) {
  let dispatcher, failed = false, registryPackets = 0, registryBytes = 0;
  const registryNames = new Set();
  let multipart;
  const partSize = 0x100000 - 0x50;
  function reject(reason) {
    failed = true; multipart = null;
    if (dispatcher) { dispatcher.state = 'ERROR'; dispatcher.snapshot.clear(); }
    hooks.reject(String(reason));
  }
  return {
    receive(packet) {
      if (!['REGISTER', 'UNREGISTER', 'FML|HS', 'FML|MP'].includes(packet.channel)) return false;
      if (!dispatcher && packet.channel !== 'FML|HS') return false;
      if (failed) return true;
      try {
        if (!dispatcher) {
          dispatcher = new HandshakeDispatcher('CLIENT', { ...hooks, local: false, reject });
          dispatcher.accept(null);
        }
        if (packet.channel === 'FML|MP') {
          const part = packet.bytes;
          if (!multipart) {
            if (dispatcher.state === 'DONE') return false;
            // Multipart preamble: PacketBuffer string, unsigned part count, int length.
            if (part.length !== 12 || part[0] !== 6 || new TextDecoder().decode(part.subarray(1, 7)) !== 'FML|HS') {
              throw new Error('Invalid multipart FML handshake preamble');
            }
            const total = new DataView(part.buffer, part.byteOffset + 8, 4).getInt32(0);
            if (total < partSize || total > 8 * 1024 * 1024 || part[7] !== Math.ceil(total / (partSize - 1))) {
              throw new Error('Invalid multipart FML handshake size');
            }
            multipart = { bytes: new Uint8Array(total), offset: 0, index: 0 };
            return true;
          }
          const size = Math.min(partSize - 1, multipart.bytes.length - multipart.offset);
          if (part.length !== size + 1 || part[0] !== multipart.index++) throw new Error('Invalid multipart FML handshake part');
          multipart.bytes.set(part.subarray(1), multipart.offset);
          multipart.offset += size;
          if (multipart.offset < multipart.bytes.length) return true;
          packet = { channel: 'FML|HS', bytes: multipart.bytes };
          multipart = null;
        } else if (multipart) throw new Error('Incomplete multipart FML handshake');
        if (packet.channel !== 'FML|HS') return dispatcher.receive(packet);
        const message = decode(packet.bytes);
        if (dispatcher.state === 'HELLO' && (message.kind !== 'serverHello' || message.protocol !== 2)) {
          throw new Error('Expected Forge 1.12 FML protocol 2 ServerHello');
        }
        if (message.kind === 'registry') {
          if (++registryPackets > 256 || (registryBytes += packet.bytes.length) > 8 * 1024 * 1024) {
            throw new Error('FML registry snapshot exceeds limits');
          }
          if (registryNames.has(message.name)) throw new Error('Duplicate FML registry ' + message.name);
          registryNames.add(message.name);
        }
        const phase = { PENDINGCOMPLETE: 2, COMPLETE: 3 }[dispatcher.state];
        if (phase !== undefined && (message.kind !== 'ack' || message.phase !== phase)) {
          throw new Error('Unexpected FML acknowledgement; expected phase ' + phase);
        }
        if (dispatcher.state === 'DONE' && message.kind === 'reset') {
          registryNames.clear(); registryBytes = registryPackets = 0;
        }
        dispatcher.accept(message);
        return true;
      } catch (error) { reject(error.message); return true; }
    },
    canJoin: () => !failed && (!dispatcher || dispatcher.state === 'DONE'),
    state: () => dispatcher?.state ?? 'VANILLA',
    reject
  };
}
module.exports={createRemoteClient,encode,decode,registration,readRegistration,HandshakeDispatcher,HandshakeState,injectHandshakePacket,installHandshake,CompleteHandshake,completeHandshake};
