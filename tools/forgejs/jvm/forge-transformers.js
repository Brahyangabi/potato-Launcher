'use strict';
const { parse }=require('../../mod2efi/lib/classfile');
const { compat }=require('../bytes');
const { wrongSide } = require('../forge/side-only');
const { CANCELABLE } = require('../forge/event-contracts');
const dotted=name=>String(name).replace(/\//g,'.');
const u2=n=>[n>>>8&255,n&255];
function concat(parts){const out=new Uint8Array(parts.reduce((n,b)=>n+b.length,0));let index=0;for(const part of parts){out.set(part,index);index+=part.length;}return out;}
function decodeClassUtf8(bytes){
  let value='';
  for(let i=0;i<bytes.length;i++){
    const first=bytes[i];
    const code=first<0x80?first:first<0xe0?(first&31)<<6|(bytes[++i]&63):(first&15)<<12|(bytes[++i]&63)<<6|(bytes[++i]&63);
    value+=String.fromCharCode(code);
  }
  return value;
}
function encodeClassUtf8(value){
  const bytes=[];
  for(let i=0;i<value.length;i++){
    const code=value.charCodeAt(i);
    if(code>0&&code<128)bytes.push(code);
    else if(code<2048)bytes.push(0xc0|(code>>6),0x80|(code&63));
    else bytes.push(0xe0|(code>>12),0x80|((code>>6)&63),0x80|(code&63));
  }
  return bytes;
}
// Offset table only: preserve every unknown attribute and constant unchanged.
function layout(bytes){
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),pool=[];let at=8;
  const u1=()=>view.getUint8(at++),short=()=>{const value=view.getUint16(at);at+=2;return value;},int=()=>{const value=view.getUint32(at);at+=4;return value;};
  const count=short();
  for(let i=1;i<count;i++){
    const kind=u1();switch(kind){
      case 1:{const n=short();pool[i]=decodeClassUtf8(bytes.subarray(at,at+n));at+=n;break;}
      case 7:pool[i]={name:short()};break;
      case 3:case 4:case 9:case 10:case 11:case 12:case 17:case 18:at+=4;break;
      case 5:case 6:at+=8;i++;break;
      case 8:case 16:case 19:case 20:at+=2;break;
      case 15:at+=3;break;
      default:throw new Error('Unknown classfile constant '+kind);
    }
  }
  const constantsEnd=at,access=at;short();const self=short(),superClass=short();const interfaceStart=at,interfaces=Array.from({length:short()},()=>short());
  function attributes(){const n=short(),out=[];for(let i=0;i<n;i++){const name=pool[short()],size=int(),start=at;at+=size;if(at>bytes.length)throw new RangeError('Truncated class attribute');out.push({name,start,size});}return out;}
  function members(){const start=at,n=short(),out=[];for(let i=0;i<n;i++){const flagAt=at,flags=short(),name=pool[short()],desc=pool[short()];attributes();out.push({flagAt,flags,name,desc,end:at});}return{start,members:out,end:at};}
  const fields=members(),methods=members(),classAttributes=attributes();
  return {view,count,constantsEnd,access,self,interfaceStart,interfaces,pool,name:pool[pool[self].name],superName:pool[pool[superClass]?.name],fields,methods,classAttributes};
}
class AccessTransformer {
  constructor(text=''){this.rules=new Map();this.addRules(text);}
  addRules(text){
    for(const raw of String(text).split(/\r?\n/)){
      const line=raw.split('#',1)[0].trim();if(!line)continue;
      const [mode,owner,member,...rest]=line.split(/\s+/),match=/^(private|default|protected|public)([+-]f)?$/.exec(mode);
      if(!match||!owner||rest.length)throw new Error('Invalid access transformer rule: '+raw);
      const at=member?.indexOf('(')??-1,key=dotted(owner),rules=this.rules.get(key)??[];
      rules.push({visibility:match[1],final:match[2],member:at>=0?member.slice(0,at):member,desc:at>=0?member.slice(at):null});this.rules.set(key,rules);
    }
  }
  transform(_raw,mapped,bytes){
    const rules=this.rules.get(dotted(mapped));if(bytes==null||!rules?.length)return bytes;
    const out=Uint8Array.from(bytes),meta=layout(out),override=new Set(),vis=[2,0,4,1],names=['private','default','protected','public'];
    function fix(at,rule){const old=meta.view.getUint16(at);const level=vis.indexOf(old&7);if(level<0)throw new Error('Invalid Java visibility');
      let next=(old&~7)|vis[Math.max(level,names.indexOf(rule.visibility))];if(rule.final)next=rule.final==='+f'?next|16:next&~16;
      meta.view.setUint16(at,next);return [old,next];}
    for(const rule of rules){
      if(!rule.member){
        fix(meta.access,rule);
        const inner=meta.classAttributes.find(a=>a.name==='InnerClasses');
        if(inner){const n=meta.view.getUint16(inner.start);for(let i=0;i<n;i++){const at=inner.start+2+8*i;if(meta.view.getUint16(at)===meta.self){fix(at+6,rule);break;}}}
      }else for(const m of (rule.desc?meta.methods:meta.fields).members){
        if(rule.member!=='*'&&(m.name!==rule.member||(rule.desc&&m.desc!==rule.desc)))continue;
        const [before,after]=fix(m.flagAt,rule);
        if(rule.desc&&m.name!=='<init>'&&(before&2)&&!(after&2))override.add(m.name+m.desc);
        if(rule.member!=='*')break;
      }
    }
    if(override.size)for(const method of parse(compat(out)).methods)for(const insn of method.insns??[]){
      if(insn.op===0xb7&&insn.ref?.owner===dotted(meta.name)&&override.has(insn.ref.name+insn.ref.desc))out[method.codeOffset+insn.pc]=0xb6;
    }
    return out;
  }
}
class ModAccessTransformer extends AccessTransformer {
  constructor(){super();this.inputs=new Set();}
  addJar(name,files){
    const mf=files.get('META-INF/MANIFEST.MF');if(!mf)return;
    const section=new TextDecoder().decode(mf).replace(/\r\n?/g,'\n').replace(/\n /g,'').split('\n\n')[0];
    const names=/^FMLAT:\s*(.+)$/im.exec(section)?.[1]?.trim().split(/\s+/)??[];
    for(const value of names){const path='META-INF/'+value,key=name+'!'+path;if(!this.inputs.has(key)&&files.has(path)){this.addRules(new TextDecoder().decode(files.get(path)));this.inputs.add(key);}}
  }
}
class SideTransformer {
  constructor(side){if(!['CLIENT','SERVER'].includes(side))throw new Error('Invalid side');this.side=side;}
  transform(_raw,mapped,bytes){
    if(bytes==null)return bytes;
    const model=parse(compat(bytes),{annotations:true}),wrong=annotations=>wrongSide(annotations,this.side);
    if(wrong(model.annotations))throw new Error('Attempted to load class '+mapped+' for invalid side '+this.side);
    const fields=new Set(model.fields.filter(f=>wrong(f.annotations)).map(f=>f.name+f.desc));
    const methods=new Set(model.methods.filter(m=>wrong(m.annotations)).map(m=>m.name+m.desc));
    // Strip synthetic lambda bodies reached only through a stripped method.
    const references=m=>(m.insns??[]).flatMap(i=>i.indy?.bootstrap?.args??[]).filter(a=>a?.owner===model.name).map(a=>a.name+a.desc);
    let changed=true;
    while(changed){changed=false;const removed=new Set(model.methods.filter(m=>methods.has(m.name+m.desc)).flatMap(references));
      const used=new Set(model.methods.filter(m=>!methods.has(m.name+m.desc)).flatMap(m=>references(m).filter(k=>!removed.has(m.name+m.desc)||k!==m.name+m.desc)));
      for(const m of model.methods){const key=m.name+m.desc;if((m.access&0x1000)&&removed.has(key)&&!used.has(key)&&!methods.has(key)){methods.add(key);changed=true;}}
    }
    if(!fields.size&&!methods.size)return bytes;
    const meta=layout(bytes),section=(kind,skip)=>{const kept=kind.members.filter(m=>!skip.has(m.name+m.desc));return [u2(kept.length),...kept.map(m=>bytes.subarray(m.flagAt,m.end))];};
    return concat([bytes.subarray(0,meta.fields.start),...section(meta.fields,fields),...section(meta.methods,methods),bytes.subarray(meta.methods.end)]);
  }
}
class EventSubscriberTransformer {
  transform(_raw, _mapped, bytes) {
    if (bytes == null) return bytes;
    const model = parse(compat(bytes), { annotations: true });
    const subscribers = model.methods.filter(method => method.annotations?.some(
      annotation => annotation.type === 'net.minecraftforge.fml.common.eventhandler.SubscribeEvent'));
    if (!subscribers.length) return bytes;
    const privateMethod = subscribers.find(method => method.access & 2);
    if (privateMethod) throw new Error(`Cannot apply @SubscribeEvent to private method ${model.name}/${privateMethod.name}${privateMethod.desc}`);
    const signatures = new Set(subscribers.map(method => method.name + method.desc));
    const output = Uint8Array.from(bytes), meta = layout(output);
    const publish = offset => meta.view.setUint16(offset, (meta.view.getUint16(offset) & ~7) | 1);
    publish(meta.access);
    for (const method of meta.methods.members) if (signatures.has(method.name + method.desc)) publish(method.flagAt);
    return output;
  }
}
// Hosted subset: synthesize annotation-derived queries. The interpreted
// event bus owns listener lists; this does not inject Forge's JVM fields.
class EventSubscriptionTransformer {
  constructor(isEventParent) { this.isEventParent = isEventParent; }
  transform(raw, _mapped, bytes) {
    const name = dotted(raw);
    const event = 'net.minecraftforge.fml.common.eventhandler.Event';
    if (bytes == null || !name.includes('.') || name.startsWith('net.minecraft.') || name === event) return bytes;
    const model = parse(compat(bytes), { annotations: true });
    const methods = [
      [CANCELABLE, 'isCancelable'],
      [event + '$HasResult', 'hasResult'],
    ].filter(([annotation, method]) => model.annotations?.some(entry => entry.type === annotation) &&
      !model.methods.some(entry => entry.name === method && entry.desc === '()Z'));
    if (!methods.length || !model.superName) return bytes;
    const parent = dotted(model.superName);
    if (parent !== event && !this.isEventParent?.(parent)) return bytes;
    const meta = layout(bytes), constants = [];
    let count = meta.count;
    const utf = value => {
      const encoded = encodeClassUtf8(value);
      if (count >= 65535) throw new Error('Class constant pool exhausted');
      constants.push([1, ...u2(encoded.length), ...encoded]);
      return count++;
    };
    const descriptor = utf('()Z'), code = utf('Code');
    const generated = methods.map(([, method]) => [
      ...u2(1), ...u2(utf(method)), ...u2(descriptor), ...u2(1), ...u2(code),
      0, 0, 0, 14, // Code attribute length
      0, 1, 0, 1, 0, 0, 0, 2, 0x04, 0xac, 0, 0, 0, 0, // iconst_1; ireturn
    ]);
    const size = meta.methods.members.length + generated.length;
    if (size > 65535) throw new Error('Class method table exhausted');
    return concat([bytes.subarray(0, 8), u2(count), bytes.subarray(10, meta.constantsEnd), ...constants,
      bytes.subarray(meta.constantsEnd, meta.methods.start), u2(size),
      bytes.subarray(meta.methods.start + 2, meta.methods.end), ...generated, bytes.subarray(meta.methods.end)]);
  }
}
class PatchingTransformer {constructor(manager){this.manager=manager;}transform(raw,mapped,bytes){return this.manager.applyPatch(raw,mapped,bytes);}}
class ASMTransformerWrapper {
  constructor(coremod,owner,transform){Object.assign(this,{coremod,owner,run:transform});}
  transform(raw,mapped,bytes){try{return this.run(raw,mapped,bytes);}catch(error){throw new Error(`${this.coremod}: ${this.owner} failed transforming ${mapped}: ${error.message}`,{cause:error});}}
}
const EXIT_OWNER='net.minecraftforge.fml.common.asm.transformers.TerminalTransformer$ExitVisitor';
class TerminalTransformer {
  constructor(warn = () => {}) { this.warn = warn; }
  transform(_raw,_mapped,bytes){
    if(bytes==null)return bytes;
    const out=Uint8Array.from(bytes),meta=layout(out),additions=[],refs=new Map();let count=meta.count;
    function add(...data){if(count>=65535)throw new Error('Class constant pool exhausted');additions.push(data);return count++;}
    const utf=s=>{const b=encodeClassUtf8(s);return add(1,...u2(b.length),...b);};
    function ref(name,desc){
      if(refs.has(name))return refs.get(name);
      const c=add(7,...u2(utf(EXIT_OWNER.replace(/\./g,'/')))),nt=add(12,...u2(utf(name)),...u2(utf(desc))),id=add(10,...u2(c),...u2(nt));refs.set(name,id);return id;
    }
    const quiet = /^(?:com\/jcraft\/jogg\/|scala\/sys\/|net\/minecraft\/server\/gui\/MinecraftServerGui|com\/sun\/jna\/)/.test(meta.name) ||
      ['net/minecraft/client/Minecraft', 'net/minecraft/server/dedicated/DedicatedServer',
        'net/minecraft/server/dedicated/ServerHangWatchdog', 'net/minecraft/server/dedicated/ServerHangWatchdog$1',
        'net/minecraftforge/fml/common/FMLCommonHandler'].includes(meta.name);
    for(const method of parse(compat(out)).methods)for(const insn of method.insns??[]){
      const r=insn.ref;if(r?.desc!=='(I)V')continue;
      let index;
      if(insn.op===0xb8&&r.owner==='java.lang.System'&&r.name==='exit')index=ref('systemExitCalled','(I)V');
      else if(insn.op===0xb6&&r.owner==='java.lang.Runtime'&&['halt','exit'].includes(r.name))index=ref(r.name==='halt'?'runtimeHaltCalled':'runtimeExitCalled','(Ljava/lang/Runtime;I)V');
      if(index!=null){
        if (!quiet) this.warn(`Rerouting ${r.owner}.${r.name} in ${meta.name}.${method.name}${method.desc} to FML`);
        const at=method.codeOffset+insn.pc;out[at]=0xb8;meta.view.setUint16(at+1,index);
      }
    }
    return additions.length?concat([out.subarray(0,8),u2(count),out.subarray(10,meta.constantsEnd),...additions,out.subarray(meta.constantsEnd)]):bytes;
  }
}
// Removing erased interfaces also requires updating the matching generic
// signature entry. Skip type arguments when locating top-level supertypes.
function signatureParts(signature){
  let start=0,depth=0;
  if(signature[0]==='<'){
    do{const c=signature[start++];if(c==='<')depth++;if(c==='>')depth--;}while(depth&&start<signature.length);
  }
  const parts=[signature.slice(0,start)];let end=start;
  for(;end<signature.length;end++){
    const c=signature[end];if(c==='<')depth++;if(c==='>')depth--;
    if(c===';'&&!depth){parts.push(signature.slice(start,end+1));start=end+1;}
  }
  if(start!==end||depth)throw new Error('Invalid class signature');return parts;
}
class ModAPITransformer {
  constructor({isModLoaded,hasAPI}){Object.assign(this,{isModLoaded,hasAPI});this.optionals=new Map();}
  initTable(table){
    this.optionals.clear();
    for(const kind of ['InterfaceList','Interface','Method'])for(const entry of table.getAll('net.minecraftforge.fml.common.Optional$'+kind)){
      const owner=dotted(entry.getClassName()),values=entry.getAnnotationInfo(),rules=this.optionals.get(owner)??[];
      for(const rule of kind==='InterfaceList'?values.value:[values])rules.push({rule,member:entry.getObjectName()});
      this.optionals.set(owner,rules);
    }
  }
  transform(raw,_mapped,bytes){
    const name=dotted(raw),rules=this.optionals.get(name.replace(/\$class$/,''));
    if(bytes==null||!rules?.length)return bytes;
    const meta=layout(bytes),removed=new Set(),methods=new Set();
    const internal=id=>meta.pool[meta.pool[id].name];
    for(const {rule,member} of rules){
      if(this.isModLoaded(rule.modid)||this.hasAPI(rule.modid))continue;
      if(rule.iface){
        const iface=rule.iface.replace(/\./g,'/');
        if(!meta.interfaces.some(id=>internal(id)===iface))continue;
        removed.add(iface);
        if(rule.striprefs === true)for(const m of meta.methods.members)if(m.desc.includes(iface))methods.add(m.name+m.desc);
      }else if(member){
        const key=meta.name.endsWith('$class')?member.replace('(','(L'+meta.name.slice(0,-6)+';'):member;
        methods.add(key);
      }
    }
    if(!removed.size&&!methods.size)return bytes;
    const kept=meta.interfaces.filter(id=>!removed.has(internal(id))),members=meta.methods.members.filter(m=>!methods.has(m.name+m.desc));
    const attr=meta.classAttributes.find(a=>a.name==='Signature'),constants=[];let tail=bytes.subarray(meta.methods.end);
    if(attr&&removed.size){
      const sig=meta.pool[meta.view.getUint16(attr.start)],parts=signatureParts(sig);
      const next=parts.filter((part,i)=>i<2||!removed.has(part.slice(1).split(/[<;]/,1)[0])).join('');
      if(next!==sig){
        // Keep modified UTF-8 encodings intact for unrelated signature text.
        const encoded=encodeClassUtf8(next);
        if(meta.count>=65535||encoded.length>65535)throw new Error('Unsupported rewritten class signature');
        constants.push([1,...u2(encoded.length),...encoded]);tail=Uint8Array.from(tail);new DataView(tail.buffer).setUint16(attr.start-meta.methods.end,meta.count);
      }
    }
    return concat([bytes.subarray(0,8),u2(meta.count+constants.length),bytes.subarray(10,meta.constantsEnd),...constants,
      bytes.subarray(meta.constantsEnd,meta.interfaceStart),u2(kept.length),...kept.map(u2),
      bytes.subarray(meta.fields.start,meta.methods.start),u2(members.length),...members.map(m=>bytes.subarray(m.flagAt,m.end)),tail]);
  }
}
module.exports={layout,concat,u2,encodeClassUtf8,AccessTransformer,ModAccessTransformer,SideTransformer,EventSubscriberTransformer,EventSubscriptionTransformer,PatchingTransformer,ASMTransformerWrapper,TerminalTransformer,ModAPITransformer,EXIT_OWNER};
