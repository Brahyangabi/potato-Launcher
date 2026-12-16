'use strict';
const {JavaThrowable}=require('./java-lang');
// Rolling checksum table from Forge 1.12's bundled GDiff implementation.
const hash=[
        /* Random numbers generated using SLIB's pseudo-random number generator. */
        0xbcd1, 0xbb65, 0x42c2, 0xdffe, 0x9666, 0x431b, 0x8504, 0xeb46,
        0x6379, 0xd460, 0xcf14, 0x53cf, 0xdb51, 0xdb08, 0x12c8, 0xf602,
        0xe766, 0x2394, 0x250d, 0xdcbb, 0xa678, 0x02af, 0xa5c6, 0x7ea6,
        0xb645, 0xcb4d, 0xc44b, 0xe5dc, 0x9fe6, 0x5b5c, 0x35f5, 0x701a,
        0x220f, 0x6c38, 0x1a56, 0x4ca3, 0xffc6, 0xb152, 0x8d61, 0x7a58,
        0x9025, 0x8b3d, 0xbf0f, 0x95a3, 0xe5f4, 0xc127, 0x3bed, 0x320b,
        0xb7f3, 0x6054, 0x333c, 0xd383, 0x8154, 0x5242, 0x4e0d, 0x0a94,
        0x7028, 0x8689, 0x3a22, 0x0980, 0x1847, 0xb0f1, 0x9b5c, 0x4176,
        0xb858, 0xd542, 0x1f6c, 0x2497, 0x6a5a, 0x9fa9, 0x8c5a, 0x7743,
        0xa8a9, 0x9a02, 0x4918, 0x438c, 0xc388, 0x9e2b, 0x4cad, 0x01b6,
        0xab19, 0xf777, 0x365f, 0x1eb2, 0x091e, 0x7bf8, 0x7a8e, 0x5227,
        0xeab1, 0x2074, 0x4523, 0xe781, 0x01a3, 0x163d, 0x3b2e, 0x287d,
        0x5e7f, 0xa063, 0xb134, 0x8fae, 0x5e8e, 0xb7b7, 0x4548, 0x1f5a,
        0xfa56, 0x7a24, 0x900f, 0x42dc, 0xcc69, 0x02a0, 0x0b22, 0xdb31,
        0x71fe, 0x0c7d, 0x1732, 0x1159, 0xcb09, 0xe1d2, 0x1351, 0x52e9,
        0xf536, 0x5a4f, 0xc316, 0x6bf9, 0x8994, 0xb774, 0x5f3e, 0xf6d6,
        0x3a61, 0xf82c, 0xcc22, 0x9d06, 0x299c, 0x09e5, 0x1eec, 0x514f,
        0x8d53, 0xa650, 0x5c6e, 0xc577, 0x7958, 0x71ac, 0x8916, 0x9b4f,
        0x2c09, 0x5211, 0xf6d8, 0xcaaa, 0xf7ef, 0x287f, 0x7a94, 0xab49,
        0xfa2c, 0x7222, 0xe457, 0xd71a, 0x00c3, 0x1a76, 0xe98c, 0xc037,
        0x8208, 0x5c2d, 0xdfda, 0xe5f5, 0x0b45, 0x15ce, 0x8a7e, 0xfcad,
        0xaa2d, 0x4b5c, 0xd42e, 0xb251, 0x907e, 0x9a47, 0xc9a6, 0xd93f,
        0x085e, 0x35ce, 0xa153, 0x7e7b, 0x9f0b, 0x25aa, 0x5d9f, 0xc04d,
        0x8a0e, 0x2875, 0x4a1c, 0x295f, 0x1393, 0xf760, 0x9178, 0x0f5b,
        0xfa7d, 0x83b4, 0x2082, 0x721d, 0x6462, 0x0368, 0x67e2, 0x8624,
        0x194d, 0x22f6, 0x78fb, 0x6791, 0xb238, 0xb332, 0x7276, 0xf272,
        0x47ec, 0x4504, 0xa961, 0x9fc8, 0x3fdc, 0xb413, 0x007a, 0x0806,
        0x7458, 0x95c6, 0xccaa, 0x18d6, 0xe2ae, 0x1b06, 0xf3f6, 0x5050,
        0xc8e8, 0xf4ac, 0xc04c, 0xf41c, 0x992f, 0xae44, 0x5f1b, 0x1113,
        0x1738, 0xd9a8, 0x19ea, 0x2d33, 0x9698, 0x2fe9, 0x323f, 0xcde2,
        0x6d71, 0xe37d, 0xb697, 0x2c4f, 0x4373, 0x9102, 0x075d, 0x8e25,
        0x1672, 0xec28, 0x6acb, 0x86cc, 0x186e, 0x9414, 0xd674, 0xd1a5
    ];
const PREFIX='net.minecraftforge.fml.repackage.com.nothome.delta.';
const magic=[209,255,209,255,4];
const patchError=message=>new JavaThrowable(PREFIX+'PatchException',message);
const asBytes=value=>{const bytes=value?.data??value;if(!Array.isArray(bytes)&&!ArrayBuffer.isView(bytes))throw new JavaThrowable('java.lang.IllegalArgumentException','Expected byte array');return bytes instanceof Uint8Array?bytes:Uint8Array.from(bytes);};
const javaBytes=value=>Array.from(value,b=>(b<<24)>>24);
function sum(bytes,start,n){let low=0,high=0;for(let j=0;j<n;j++){low+=hash[bytes[start+j]^128];high+=low;}return (high<<16)|(low&65535);}
function advance(checksum,out,input,size){const old=hash[(out&255)^128],lo=(checksum-old+hash[(input&255)^128])&65535;return (((checksum>>16)-old*size+lo)<<16)|lo;}
class Seekable {
  constructor(bytes){this.bytes=asBytes(bytes);this.offset=0;this.$javaClass=PREFIX+'ByteBufferSeekableSource';}
  seek(pos){const at=Number(pos);if(!Number.isSafeInteger(at)||at<0||at>this.bytes.length)throw patchError('Invalid source offset');this.offset=at;}
  take(length){const end=Math.min(this.offset+length,this.bytes.length),result=this.bytes.subarray(this.offset,end);this.offset=end;return result;}
  close(){}
}
class Checksum {
  constructor(source,n){this.$javaClass=PREFIX+'Checksum';this.table=new Map();if(n<=0)throw new JavaThrowable('java.lang.IllegalArgumentException','chunk size');let i=0;for(let bytes;(bytes=source.take(n)).length===n;i++)this.table.set(sum(bytes,0,n),i);}
  findChecksumIndex(value){return this.table.get(Number(value))??-1;}
}
class Writer {
  constructor(emit,close,flush){Object.assign(this,{emit,endStream:close,flushStream:flush,buffer:[],closed:false,$javaClass:PREFIX+'GDiffWriter'});this.emit(magic);}
  encode(value,n){let v=BigInt(value);const out=new Array(n);for(let i=n-1;i>=0;i--){out[i]=Number(v&255n);v>>=8n;}return out;}
  data(){const b=this.buffer;if(!b.length)return;this.emit(b.length<=246?[b.length]:[247,...this.encode(b.length,2)]);this.emit(b);this.buffer=[];}
  addData(byte){if(this.closed)throw patchError('Writer closed');this.buffer.push(byte&255);if(this.buffer.length===32767)this.data();}
  addCopy(offset,length){if(this.closed||offset<0||!Number.isInteger(length)||length<=0||length>0x7fffffff)throw patchError('Invalid copy');this.data();const small=offset<=65535,medium=offset<=0x7fffffff,n=length<=255?1:length<=65535?2:4;
    const op=medium?(small?249:252)+(n===1?0:n===2?1:2):255;this.emit([op,...this.encode(offset,small?2:medium?4:8),...this.encode(length,medium?n:4)]);}
  flush(){this.data();this.flushStream?.();}
  close(){if(this.closed)return;this.flush();this.emit([0]);this.closed=true;this.endStream?.();}
}
function patch(source,delta){
  source=asBytes(source);delta=asBytes(delta);let at=0;const spans=[];let size=0;
  function read(n){if(at+n>delta.length)throw patchError('Truncated GDiff');let v=0n;while(n--)v=(v<<8n)|BigInt(delta[at++]);if(v>BigInt(Number.MAX_SAFE_INTEGER))throw patchError('GDiff offset too large');return Number(v);}
  for(const byte of magic)if(read(1)!==byte)throw patchError('Invalid GDiff header');
  while(true){const op=read(1);if(!op)break;let start,n,b;
    if(op<=248){n=op<=246?op:read(op===247?2:4);start=at;at+=n;b=delta;}
    else {const k=(op-249)%3;start=read(op<=251?2:op<=254?4:8);n=read(op===255?4:[1,2,4][k]);b=source;}
    if(start+n>b.length||size+n>0x7fffffff)throw patchError('GDiff range outside buffer');spans.push(b.subarray(start,start+n));size+=n;}
  const out=new Uint8Array(size);let pos=0;for(const span of spans){out.set(span,pos);pos+=span.length;}return out;
}
function diff(source,target,chunk,writer){
  const dictionary=new Map();let rolling=null;
  for(let j=0;j+chunk<=source.length;j+=chunk)dictionary.set(sum(source,j,chunk),j);
  for(let i=0;i<target.length;){
    if(i+chunk<=target.length){rolling??=sum(target,i,chunk);const j=dictionary.get(rolling);
      if(j!==undefined){let matched=0;while(i+matched<target.length&&j+matched<source.length&&target[i+matched]===source[j+matched])matched++;
        if(matched>=chunk){writer.addCopy(j,matched);i+=matched;rolling=null;continue;}}
      rolling=i+chunk<target.length?advance(rolling,target[i],target[i+chunk],chunk):null;
    }
    writer.addData(target[i++]);
  }
}
function createGDiff({call,log}){
  const constructors={},statics={},parents={},fields={};
  const debug=(log.info??log.log)?.bind(log)??(()=>{});
  const bind=(name,sig,fn)=>(constructors[PREFIX+name]??={})[sig]=args=>Object.assign(fn(...args),{$javaClass:PREFIX+name});
  const bb='java.nio.ByteBuffer', B='Ljava/nio/ByteBuffer;', ref=n=>'L'+(PREFIX+n).replace(/\./g,'/')+';';
  const stream='java.io.OutputStream';
  const write=(dest,bytes)=>call(dest,stream,'write','([B)V',[javaBytes(bytes)]);
  bind('ByteBufferSeekableSource','([B)V',bytes=>new Seekable(bytes));
  constructors[PREFIX+'ByteBufferSeekableSource']['('+B+')V']=([buffer])=>{
    const view=call(buffer,bb,'duplicate','()'+B,[]), n=call(view,bb,'remaining','()I',[]), bytes=new Uint8Array(n);
    for(let i=0;i<n;i++)bytes[i]=call(view,bb,'get','()B',[]);return new Seekable(bytes);
  };
  Seekable.prototype.read=function(dest){const expected=call(dest,bb,'remaining','()I',[]),data=this.take(expected);for(const b of data)call(dest,bb,'put','(B)'+B,[(b<<24)>>24]);return data.length||(!expected?0:-1);};
  bind('Checksum','('+ref('SeekableSource')+'I)V',(source,size)=>new Checksum(source,size));
  statics[PREFIX+'Checksum']={queryChecksum(buffer,len){const view=call(buffer,bb,'duplicate','()'+B,[]),bytes=new Uint8Array(len);for(let i=0;i<len;i++)bytes[i]=call(view,bb,'get','()B',[]);return BigInt(sum(bytes,0,len));},incrementChecksum:(s,a,b,n)=>BigInt(advance(Number(s),a,b,n)),getSingleHash:()=>hash.slice()};
  for(const sig of ['()V','(Ljava/lang/String;)V'])bind('PatchException',sig,patchError);
  parents[PREFIX+'PatchException']=['java.io.IOException'];
  parents[PREFIX+'SeekableSource']=['java.io.Closeable'];parents[PREFIX+'ByteBufferSeekableSource']=[PREFIX+'SeekableSource'];
  parents[PREFIX+'DiffWriter']=[];
  for(const name of ['GDiffWriter','DebugDiffWriter'])parents[PREFIX+name]=[PREFIX+'DiffWriter'];
  bind('GDiffWriter','(Ljava/io/DataOutputStream;)V',dest=>new Writer(bytes=>write(dest,bytes),()=>call(dest,stream,'close','()V',[]),()=>call(dest,stream,'flush','()V',[])));
  bind('DebugDiffWriter','()V',()=>({addData:b=>debug('DATA '+(b&255)),addCopy:(pos,n)=>debug('COPY '+pos+' '+n),flush(){},close(){}}));
  bind('GDiffPatcher','()V',()=>({patch:(source,delta)=>javaBytes(patch(source,delta))}));
  bind('Delta','()V',()=>({chunk:16,setChunkSize(n){if(!Number.isInteger(n)||n<=0)throw new JavaThrowable('java.lang.IllegalArgumentException','chunk size');this.chunk=n;},
    compute(source,target,dest){const bytes=[],writer=new Writer(value=>{for(const b of value)bytes.push(b);});diff(asBytes(source),asBytes(target),this.chunk,writer);writer.close();if(dest)write(dest,bytes);else return javaBytes(bytes);}}));
  fields[PREFIX+'Delta']={DEFAULT_CHUNK_SIZE:16};
  fields[PREFIX+'GDiffWriter']={CHUNK_SIZE:32767,EOF:0,DATA_MAX:246,DATA_USHORT:247,DATA_INT:248,COPY_USHORT_UBYTE:249,COPY_USHORT_USHORT:250,COPY_USHORT_INT:251,COPY_INT_UBYTE:252,COPY_INT_USHORT:253,COPY_INT_INT:254,COPY_LONG_INT:255};
  return {constructors,statics,parents,fields};
}
module.exports={createGDiff, patch, diff, Writer};
