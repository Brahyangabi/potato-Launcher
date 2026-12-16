'use strict';
const { patch, diff, Writer } = require('./gdiff');
function adler32(bytes) {
  let a=1,b=0;
  for(const n of bytes){a=(a+(n&255))%65521;b=(a+b)%65521;}
  return (b<<16|a)>>>0;
}
// DataInputStream modified UTF-8: Java encodes UTF-16 code units, including NUL.
function mutf(s) {
  const out=[];
  for(let i=0;i<s.length;i++){const c=s.charCodeAt(i);if(c&&c<128)out.push(c);else if(c<2048)out.push(192|c>>6,128|c&63);else out.push(224|c>>12,128|c>>6&63,128|c&63);}
  if(out.length>65535)throw new RangeError('binpatch UTF field too long');return [out.length>>8,out.length&255,...out];
}
class ClassPatch {
  constructor(name,source,target,exists,checksum,bytes){Object.assign(this,{name,sourceClassName:source,targetClassName:target,existsAtTarget:exists,inputChecksum:checksum>>>0,patch:Uint8Array.from(bytes)});}
  toString(){return `${this.name} : ${this.sourceClassName} => ${this.targetClassName} (${this.existsAtTarget}) size ${this.patch.length}`;}
  encode(){const i32=n=>[n>>>24,n>>>16&255,n>>>8&255,n&255];return Uint8Array.from([...mutf(this.name),...mutf(this.sourceClassName),...mutf(this.targetClassName),Number(this.existsAtTarget),...(this.existsAtTarget?i32(this.inputChecksum):[]),...i32(this.patch.length),...this.patch]);}
  static decode(input){
    const data=Uint8Array.from(input);let pos=0;const byte=()=>{if(pos>=data.length)throw new RangeError('Truncated binpatch');return data[pos++];};
    const i32=()=>((byte()<<24)|(byte()<<16)|(byte()<<8)|byte())>>>0;
    const utf=()=>{const len=byte()<<8|byte(),end=pos+len;if(end>data.length)throw new RangeError('Truncated binpatch UTF');let s='';
      const cont=()=>{if(pos>=end)throw new Error('Malformed binpatch UTF');const b=byte();if((b&192)!==128)throw new Error('Malformed binpatch UTF');return b&63;};
      while(pos<end){const a=byte();let c=a;if((a&224)===192)c=(a&31)<<6|cont();else if((a&240)===224)c=(a&15)<<12|cont()<<6|cont();else if(a>127)throw new Error('Malformed binpatch UTF');s+=String.fromCharCode(c);}return s;};
    const name=utf(),source=utf(),target=utf(),exists=byte()!==0,checksum=exists?i32():0,n=i32();
    if(n!==data.length-pos)throw new RangeError('Incorrect binpatch payload size');
    return new ClassPatch(name,source,target,exists,checksum,data.subarray(pos));
  }
}
function generatePatch(name,source,target,original,replacement){
  const out=[], writer=new Writer(bytes=>{for(const byte of bytes)out.push(byte);});
  const base=Uint8Array.from(original??[]);diff(base,Uint8Array.from(replacement),16,writer);writer.close();
  return new ClassPatch(name,source,target,original!=null,adler32(base),out);
}
class ClassPatchManager {
  constructor(){this.setup([], 'client');}
  setup(entries,side){
    const prefix='binpatch/'+String(side).toLowerCase()+'/',next=new Map();
    for(const [path,bytes] of entries)if(path.startsWith(prefix)&&path.endsWith('.binpatch')){
      const p=ClassPatch.decode(bytes),list=next.get(p.sourceClassName)??[];list.push(p);next.set(p.sourceClassName,list);
    }
    this.patches=next;this.cache=new Map();
  }
  applyPatch(name,mapped,input){
    const list=this.patches.get(name);if(!list)return input;
    if(this.cache.has(name))return this.cache.get(name).slice();
    let bytes=input==null?null:Uint8Array.from(input);
    for(const p of list){
      if(p.existsAtTarget&&(!bytes?.length||adler32(bytes)!==p.inputChecksum))throw new Error('Binary patch checksum mismatch: '+mapped);
      bytes=patch(bytes??new Uint8Array(),p.patch);
    }
    this.cache.set(name,bytes);return bytes.slice();
  }
  getPatchedResource(name,mapped,loader){return this.applyPatch(name,mapped,loader.getClassBytes(name));}
}
module.exports={adler32,ClassPatch,ClassPatchManager,generatePatch};
