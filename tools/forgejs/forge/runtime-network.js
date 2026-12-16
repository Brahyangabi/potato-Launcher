'use strict';
const {CompleteHandshake}=require('./handshake');
const {VersionRange,DefaultArtifactVersion}=require('./versioning');
const utf8=new TextEncoder(), decodeText=new TextDecoder();
class Writer {
  constructor(){this.out=[];}
  byte(n){this.out.push(n&255);}
  short(n){this.byte(n>>8);this.byte(n);}
  int(n){this.short(n>>16);this.short(n);}
  bytes(bytes){for(const byte of bytes)this.byte(byte);}
  text(s,short=false){const b=utf8.encode(s);if(b.length>(short?32767:16383))throw new RangeError('Forge string length');
    if(short)this.short(b.length);else if(b.length>127){this.byte(b.length|128);this.byte(b.length>>7);}else this.byte(b.length);
    this.bytes(b);}
  result(){return Uint8Array.from(this.out);}
}
class Reader {
  constructor(bytes){this.input=bytes;this.at=0;}
  remaining(){return this.input.length-this.at;}
  byte(){if(!this.remaining())throw new RangeError('Truncated Forge packet');return this.input[this.at++]&255;}
  short(){return this.byte()<<8|this.byte();}
  int(){return this.short()<<16|this.short();}
  text(short=false){let n=short?this.short():this.byte();if(!short&&(n&128)){n=(n&127)|(this.byte()<<7);if(n>16383)throw new RangeError('Invalid Forge UTF length');}
    if((short&&n>32767)||n>this.remaining())throw new RangeError('Truncated Forge UTF');const b=this.input.slice(this.at,this.at+n);this.at+=n;return decodeText.decode(Uint8Array.from(b));}
  rest(){return Uint8Array.from(this.input.slice(this.at));}
}
function encodeForge(message){
  const w=new Writer();
  if(message.kind==='dimension'){w.byte(1);w.int(message.dimensionId);w.text(message.providerId,true);}
  else if(message.kind==='fluids'){
    const entries=[...message.ids];w.byte(2);w.int(entries.length);for(const [name,id] of entries){w.text(name);w.int(id);}
    if(message.defaultNames)for(const [name] of entries){if(!message.defaultNames.has(name))throw new Error('Missing default registration for '+name);w.text(message.defaultNames.get(name));}
  }else throw new Error('Unknown FORGE runtime message');
  return w.result();
}
function decodeForge(bytes){
  const r=new Reader(bytes);switch(r.byte()){
    case 1:return {kind:'dimension',dimensionId:r.int(),providerId:r.text(true)};
    case 2:{
      const count=r.int(),ids=new Map(),values=new Set(),defaults=new Set();if(count<0||count>r.remaining()/5)throw new RangeError('Invalid fluid ID count');
      for(let i=0;i<count;i++){const name=r.text(),id=r.int();if(ids.has(name)||values.has(id))throw new Error('Duplicate fluid ID');ids.set(name,id);values.add(id);}
      if(r.remaining())for(let i=0;i<count;i++)defaults.add(r.text());return {kind:'fluids',ids,defaults};
    }
    default:throw new Error('Unknown FORGE runtime message discriminator');
  }
}
function handleDimension(message,host){if(!host.isDimensionRegistered(message.dimensionId))host.registerDimension(message.dimensionId,host.dimensionType(message.providerId));}
function handleFluidIds(message,host){
  const fluids=new Map();for(const [name,id] of message.ids){const fluid=host.getFluid(name);if(!fluid)throw new Error('Unknown fluid '+name);fluids.set(fluid,id);}
  return host.initFluidIDs(fluids,message.defaults);
}
function onServerConnection(event,channel,host,next){
  if(event.type!=='NetworkHandshakeEstablished')return next(event);
  const {ids,defaultNames}=host.fluidSnapshot();return channel.send(encodeForge({kind:'fluids',ids,defaultNames}));
}
function registerForgeChannel(registry,mod,side,host){
  const pair=registry.newChannel(mod,'FORGE',{encode:encodeForge,decode:decodeForge});
  pair.SERVER.setOutboundTarget('NOWHERE');
  pair.SERVER.onEvent((event,next)=>onServerConnection(event,pair.SERVER,host,next));
  if(side==='CLIENT')pair.CLIENT.onMessage((message,next)=>{
    if(message.kind==='dimension')return handleDimension(message,host);
    if(message.kind==='fluids')return handleFluidIds(message,host);
    return next(message);
  });
  return pair;
}
function encodeFml(message,entityCodec){
  const w=new Writer();
  if(message instanceof CompleteHandshake){w.byte(0);w.bytes(message.toBytes());}
  else if(message.kind==='openGui'){w.byte(1);w.int(message.windowId);w.text(message.modId);for(const field of ['modGuiId','x','y','z'])w.int(message[field]);}
  else if(message.kind==='entitySpawn'&&entityCodec){w.byte(2);w.bytes(entityCodec.encode(message));}
  else throw new Error('Unsupported FML runtime message');return w.result();
}
function decodeFml(bytes,entityCodec){
  const r=new Reader(bytes);switch(r.byte()){
    case 0:if(r.remaining()!==1)throw new Error('Invalid FML completion packet');return CompleteHandshake.fromBytes([r.byte()]);
    case 1:return {kind:'openGui',windowId:r.int(),modId:r.text(),modGuiId:r.int(),x:r.int(),y:r.int(),z:r.int()};
    case 2:if(entityCodec)return entityCodec.decode(r.rest());break;
  }throw new Error('Unsupported FML runtime discriminator');
}
function handleOpenGui(message,client){
  const run=()=>{const player=client.player();player.openGui(message.modId,message.modGuiId,player.world,message.x,message.y,message.z);player.openContainer.windowId=message.windowId;};
  return client.isMainThread()?run():client.schedule(run);
}
let nextNetworkId=1;
class NetworkModHolder {
  constructor({modId,version,acceptableVersionRange,checkHandler,instance}){
    Object.assign(this,{modId,version,checkHandler,instance});this.localId=nextNetworkId++;this.networkId=this.localId;
    this.ignored=acceptableVersionRange==='*';this.range=null;
    if(acceptableVersionRange&&!this.ignored)try{this.range=VersionRange.createFromVersionSpec(acceptableVersionRange);}catch{ /* fall back to equality */ }
    this.acceptsVanillaClient=this.check(new Map(),'CLIENT');this.acceptsVanillaServer=this.check(new Map(),'SERVER');
  }
  acceptVersion(version){return this.range?this.range.containsVersion(new DefaultArtifactVersion(version)):this.version===version;}
  checkCompatible(remote,side){
    if(this.checkHandler){try{return this.checkHandler.call(this.instance,remote,side)?null:`Failed mod's custom NetworkCheckHandler ${this.modId}`;}
      catch{return `Error occurred invoking NetworkCheckHandler at ${this.modId}`;}}
    if(this.ignored||side==='SERVER')return null;
    const version=remote.get(this.modId);if(version!=null&&this.acceptVersion(version))return null;
    const expected=this.range?.toStringFriendly()??this.version;
    return version==null?`Requires version ${expected} but mod is not found on client.`:`Requires version ${expected} but client has ${version}.`;
  }
  check(remote,side){return this.checkCompatible(remote,side)==null;}
}
module.exports={encodeForge,decodeForge,handleDimension,handleFluidIds,onServerConnection,registerForgeChannel,encodeFml,decodeFml,handleOpenGui,NetworkModHolder};
