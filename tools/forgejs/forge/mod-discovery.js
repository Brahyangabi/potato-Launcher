'use strict';
const { parse } = require('../../mod2efi/lib/classfile');
const { compat } = require('../bytes');
const text = new TextDecoder();
const MOD='net.minecraftforge.fml.common.Mod';
const dotted=s=>String(s).replace(/\//g,'.');
const annotationName=s=>dotted(/^L.*;$/.test(s)?s.slice(1,-1):s);
const entries=files=>[...files].filter(([name])=>name.endsWith('.class')&&!/^(?:META-INF\/|__MACOSX)/.test(name));
const ANNOTATION_JSON='META-INF/fml_cache_annotation.json';

class ModAnnotation {
  constructor(type,name,member){Object.assign(this,{type,name:annotationName(name),member,values:Object.create(null)});}
  getType(){return this.type;} getASMType(){return this.name;} getMember(){return this.member;} getValues(){return this.values;}
}
class AnnotationVisitor {
  constructor(put){this.put=put;}
  visit(key,value){this.put(key,value);}
  visitEnum(key,desc,value){this.visit(key,{enum:annotationName(desc),value});}
  visitArray(key){const values=[];this.visit(key,values);return new AnnotationVisitor((_,value)=>values.push(value));}
  visitAnnotation(key,desc){const values=Object.create(null);this.visit(key,{type:annotationName(desc),values});return new AnnotationVisitor((name,value)=>{values[name]=value;});}
}
class MemberVisitor {
  constructor(parser,type,member){Object.assign(this,{parser,type,member});}
  visitAnnotation(name){const annotation=new ModAnnotation(this.type,name,this.member);this.parser.annotations.push(annotation);
    return new AnnotationVisitor((key,value)=>{annotation.values[key]=value;});}
}
class ModFieldVisitor extends MemberVisitor {constructor(parser,name){super(parser,'FIELD',name);}}
class ModMethodVisitor extends MemberVisitor {constructor(parser,name,desc){super(parser,'METHOD',name+desc);}}
class ModClassVisitor extends MemberVisitor {
  constructor(parser){super(parser,'CLASS',parser.name);}
  visitField(name){return new ModFieldVisitor(this.parser,name);}
  visitMethod(name,desc){return new ModMethodVisitor(this.parser,name,desc);}
}
function copyValue(visit,key,value){
  if(Array.isArray(value)){const array=visit.visitArray(key);for(const item of value)copyValue(array,null,item);}
  else if(value?.annotation){const {type,values}=value.annotation;const sub=visit.visitAnnotation(key,type);for(const [k,v] of Object.entries(values))copyValue(sub,k,v);}
  else if(value?.enum&&value?.name)visit.visitEnum(key,value.enum,value.name);
  else visit.visit(key,value);
}
class ASMModParser {
  constructor(bytes){
    const input=compat(bytes),model=parse(input,{annotations:true,invisibleAnnotations:true});
    Object.assign(this,{name:dotted(model.name),internalName:model.name,superName:model.superName?dotted(model.superName):null,
      version:input.readUInt16BE(6),interfaces:model.interfaces??[],annotations:[]});
    const cls=new ModClassVisitor(this);
    function scan(items,visitor){for(const a of items??[]){const v=visitor.visitAnnotation(a.type);for(const [k,value] of Object.entries(a.values??{}))copyValue(v,k,value);}}
    scan(model.annotations,cls);
    for(const field of model.fields)scan(field.annotations,cls.visitField(field.name));
    for(const method of model.methods)scan(method.annotations,cls.visitMethod(method.name,method.desc));
  }
  getASMType(){return this.name;}getASMSuperType(){return this.superName;}getClassVersion(){return this.version;}getAnnotations(){return this.annotations;}
  sendToTable(table,candidate){
    for(const name of this.interfaces)table.addASMData(candidate,name.replace(/\./g,'/'),this.internalName,null,null);
    for(const a of this.annotations)table.addASMData(candidate,a.name,this.name,a.member,a.values);
  }
}
class ASMInfo {
  constructor(data){this.data=data;this.byId=new Map((data.annotations??[]).filter(a=>a.id!=null).map(a=>[Number(a.id),a]));}
  getSubAnnotation(id){return this.byId.get(Number(id));}
  getValues(a,active=new Set()){
    if(active.has(a))throw new Error('Recursive FML annotation cache value');active.add(a);
    const convert=(type,value)=>{
      switch(type){
        case 'ANNOTATION': {const sub=this.getSubAnnotation(value);return sub?this.getValues(sub,active):null;}
        case 'BOOL': return /^true$/i.test(value);
        case 'BYTE':case 'SHORT':case 'INT':case 'FLOAT':case 'DOUBLE':return Number(value);
        case 'LONG':return BigInt(value);
        case 'CHAR':return String(value).charAt(0);
        case 'CLASS':return {cls:annotationName(value)};
        case 'ENUM':{const split=value.lastIndexOf('/');if(split<1)throw new Error('Invalid cached enum');return{enum:annotationName(value.slice(0,split)),value:value.slice(split+1)};}
        case 'NULL':return null;
        default:return value;
      }
    };
    function read(holder){if(!holder)return null;return holder.values!=null?holder.values.map(v=>convert(holder.type,v)):convert(holder.type,holder.value);}
    try{return Object.fromEntries(Object.entries(a.values??{value:a.value}).map(([k,v])=>[k,read(v)]));}finally{active.delete(a);}
  }
}
function loadJsonAnnotations(input,candidate,table){
  const found=new Map();
  const add=(annotation,owner,member,values,type)=>{
    table.addASMData(candidate,annotation,owner,member,values);
    const list=found.get(annotation)??[];list.push({annotation,owner,member,values,type});found.set(annotation,list);
  };
  const data=typeof input==='string'?JSON.parse(input):JSON.parse(text.decode(input));
  for(const [name,raw] of Object.entries(data)){
    if(name.startsWith('META-INF/')||name.endsWith('$'))continue;
    const info=new ASMInfo(raw);
    for(const type of raw.interfaces??[])add(type,raw.name,null,null,'INTERFACE');
    for(const a of raw.annotations??[])add(annotationName(a.name),dotted(raw.name),a.target!=null&&['CLASS','SUBTYPE'].includes(a.type)?dotted(a.target):a.target,info.getValues(a),a.type);
  }
  return found;
}
function metadata(bytes){
  if(!bytes)return new Map();
  const json=JSON.parse(text.decode(bytes));
  return new Map((Array.isArray(json)?json:json.modList??[]).map(value=>[value.modid,value]));
}
function discover(candidate,table,{cache=false,sorted=false,factory}={}){
  const files=candidate.files,classes=entries(files);
  if(sorted)classes.sort(([a],[b])=>a<b?-1:a>b?1:0);
  let info;
  try{info=metadata(files.get('mcmod.info'));}catch(error){candidate.problems.push(error);info=new Map();}
  const mods=[];
  function add(owner,values,version){
    if(typeof values.modid!=='string'||!values.modid)throw new Error('Missing mod ID for '+owner);
    const mod={...info.get(values.modid),...values,mainClass:owner,source:candidate.source,classVersion:version};
    table.addContainer?.(mod);mods.push(mod);
  }
  if(cache&&files.has(ANNOTATION_JSON)){
    for(const [name] of classes)candidate.addClassEntry(name,table);
    const cacheRecords=loadJsonAnnotations(files.get(ANNOTATION_JSON),candidate,table);
    for(const a of cacheRecords.get(MOD)??[])if(a.type==='CLASS')add(a.owner,a.values,null);
    return mods;
  }
  for(const [name,bytes] of classes){
    try{
      const model=new ASMModParser(bytes);candidate.addClassEntry(name,table);model.sendToTable(table,candidate);
      if(factory){
        const container=factory.build(model,candidate.source,candidate);
        if(container)add(model.name,container.annotation,model.version);
      }else for(const a of model.annotations)if(a.type==='CLASS'&&a.name===MOD)add(model.name,a.values,model.version);
    }catch(error){candidate.problems.push({name,error});if(!sorted)break;}
  }
  return mods;
}
class JarDiscoverer { discover(candidate,table,options){return discover(candidate,table,options);} }
class DirectoryDiscoverer { discover(candidate,table){return discover(candidate,table,{sorted:true});} }
function containerType(discoverer){return Object.freeze({findMods(candidate,table,options){return discoverer.discover(candidate,table,options);}});}
const ContainerType=Object.freeze({JAR:containerType(new JarDiscoverer()),DIR:containerType(new DirectoryDiscoverer())});
class ModCandidate {
  constructor(source,files,type=ContainerType.JAR,{minecraft=false,classpath=false,root=source}={}){
    Object.assign(this,{source,files,type,minecraft,classpath,root,classes:new Set(),packages:new Set(),mods:[],problems:[]});
  }
  getClassPathRoot(){return this.root;}getModContainer(){return this.source;}getSourceType(){return this.type;}
  getClassList(){return new Set(this.classes);}getContainedPackages(){return [...this.packages];}getContainedMods(){return this.mods.slice();}
  isMinecraftJar(){return this.minecraft;}isClasspath(){return this.classpath;}
  addClassEntry(entry,table){const name=entry.slice(0,-6),split=name.lastIndexOf('/');this.classes.add(name);if(split>=0){const pkg=dotted(name.slice(0,split));if(!this.packages.has(pkg))table.registerPackage?.(this,pkg);this.packages.add(pkg);}}
  explore(table,options){this.mods=this.type.findMods(this,table,options);return this.getContainedMods();}
}
// Hosted discovery index: unlike the JVM-facing read-only annotation view,
// this retains jar candidates and package memberships for API resolution.
class DiscoveryIndex {
  constructor(){this.annotations=new Map();this.packages=new Map();}
  addASMData(candidate,type,owner,member,values){
    const records=this.annotations.get(type)??[];
    records.push(Object.freeze({getAnnotationName:()=>type,getCandidate:()=>candidate,getClassName:()=>owner,
      getObjectName:()=>member,getAnnotationInfo:()=>values}));
    this.annotations.set(type,records);
  }
  registerPackage(candidate,pkg){const candidates=this.packages.get(pkg)??new Set();candidates.add(candidate);this.packages.set(pkg,candidates);}
  getAll(type){return (this.annotations.get(type)??[]).slice();}
  getCandidatesFor(pkg){return new Set(this.packages.get(pkg));}
}
class ModDiscoverer {
  constructor(table=new DiscoveryIndex()){this.table=table;this.candidates=[];this.libraries=[];}
  addCandidate(candidate){this.candidates.push(candidate);}
  identifyMods(options){
    this.libraries=[];
    return this.candidates.flatMap(candidate=>{
      try{const mods=candidate.explore(this.table,options);if(!mods.length&&!candidate.isClasspath()&&!candidate.problems.length)this.libraries.push(candidate.source);return mods;}
      catch(error){candidate.problems.push(error);return [];}
    });
  }
  getASMTable(){return this.table;}getNonModLibs(){return this.libraries.slice();}
}
module.exports={ASMModParser,ModAnnotation,AnnotationVisitor,ModClassVisitor,ModFieldVisitor,ModMethodVisitor,ASMInfo,loadJsonAnnotations,ContainerType,JarDiscoverer,DirectoryDiscoverer,ModCandidate,ModDiscoverer,DiscoveryIndex};
