'use strict';
const { JavaThrowable } = require('./java-lang');
const { ImmutableJavaMap, ImmutableListView, ImmutableSetView, JavaMap, JavaSet, JavaIterator } = require('./jdk');
const { ResourceLocation } = require('./minecraft');
const P='net.minecraftforge.registries.', REG=P+'ForgeRegistry', API=P+'IForgeRegistry', INTERNAL=P+'IForgeRegistryInternal';
const MOD=P+'IForgeRegistryModifiable', ENTRY=P+'IForgeRegistryEntry', IMPL=ENTRY+'$Impl', MANAGER=P+'RegistryManager', BUILDER=P+'RegistryBuilder';
const ref=n=>'L'+n.replace(/\./g,'/')+';';
const LOC='Lnet/minecraft/util/ResourceLocation;', STR='Ljava/lang/String;', CLASS='Ljava/lang/Class;', OBJ='Ljava/lang/Object;';
const E=ref(ENTRY), M=ref(MANAGER), RI=ref(INTERNAL);
const fail=(n,m)=>{throw new JavaThrowable('java.lang.'+n,m);};
const callbacks={ AddCallback:['onAdd','('+RI+M+'I'+E+E+')V'], ClearCallback:['onClear','('+RI+M+')V'],
  CreateCallback:['onCreate','('+RI+M+')V'], ValidateCallback:['onValidate','('+RI+M+'I'+LOC+E+')V'] };
function createCustomRegistries({call,create,classToken,assignable,typeOf,findNative}) {
  const parents={ [INTERNAL]:[API], [MOD]:[API], [REG]:[MOD,INTERNAL], [API]:['java.lang.Iterable'] },constructors={},fields={};
  const run=(o,t,n,d,...a)=>call(o,t,n,d,a);
  const keyOf=k=>k==null?null:run(k,'net.minecraft.util.ResourceLocation','toString','()'+STR);
  const unbox = value => value?.data ?? value;
  const bind=(name,cls,desc,parent=[])=>{
    Object.defineProperty(cls.prototype,'$javaClass',{value:name}); constructors[name]={[desc]:args=>new cls(...args)}; parents[name]=parent;
  };
  class RegistryEntry {
    constructor(type=null) { this.entryType=type; this.registryName=null; this.delegate=null; }
    getRegistryType() { return this.entryType ?? classToken(typeOf(this)); }
    getRegistryName() { return this.delegate?.name() ?? this.registryName; }
    setRegistryName(name,path) {
      if (this.getRegistryName()!=null) fail('IllegalStateException','Registry name already assigned');
      if (name==null) fail('NullPointerException','Registry name');
      this.registryName=typeof name==='string' ? new ResourceLocation(name,path) : name;
      return this;
    }
  }
  class DataSerializerEntry extends RegistryEntry {
    constructor(serializer) { super(classToken(P+'DataSerializerEntry')); this.serializer=serializer; }
    getSerializer() { return this.serializer; }
  }
  bind(IMPL,RegistryEntry,'()V',[ENTRY]);
  bind(P+'DataSerializerEntry',DataSerializerEntry,'(Lnet/minecraft/network/datasync/DataSerializer;)V',[IMPL]);
  class Registry {
    constructor(options,stage) {
      this.options=options; this.stage=stage; this.names=new Map(); this.ids=new Map(); this.values=new Map();
      this.aliases=new Map(); this.slaves=new Map(); this.blocked=new Set(); this.overrides=new Map(); this.locked=false;
      this.fire('CreateCallback',[this,stage]);
    }
    fire(kind,args) {
      const [n,d]=callbacks[kind];
      for(const cb of this.options.callbacks[kind] ?? []) run(cb,API+'$'+kind,n,d,...args);
    }
    getRegistrySuperType() { return this.options.type; }
    getDefault() { return this.names.get(keyOf(this.options.defaultKey))?.value ?? null; }
    resolve(key) {
      const seen=new Set(); let text=keyOf(key);
      while(this.aliases.has(text) && !seen.has(text)) { seen.add(text); text=this.aliases.get(text); }
      return text;
    }
    containsKey(key) { return this.names.has(this.resolve(key)); }
    containsValue(value) { return this.values.has(value); }
    getValue(key) { return (typeof key==='number'?this.ids.get(key):this.names.get(this.resolve(key)))?.value ?? this.getDefault(); }
    getRaw(id) { return this.ids.get(id)?.value ?? null; }
    getKey(value) { return this.values.get(value)?.key ?? this.options.defaultKey; }
    getID(value) {
      const row=this.values.get(value) ?? (value!=null && (value instanceof ResourceLocation || typeOf(value)==='net.minecraft.util.ResourceLocation') ? this.names.get(this.resolve(value)):null);
      return row?.id ?? this.values.get(this.getDefault())?.id ?? -1;
    }
    getKeys() { return new ImmutableSetView([...this.names.values()].map(v=>v.key)); }
    getValues() { return new ImmutableListView([...this.names.values()].map(v=>v.value)); }
    getValuesCollection() { return this.getValues(); }
    getEntries() { return new ImmutableJavaMap([...this.names.values()].map(row=>[row.key,row.value])).entrySet(); }
    iterator() { return new JavaIterator([...this.ids].sort((a,b)=>a[0]-b[0]).map(([,row])=>row.value)); }
    getSlaveMap(name,type) {
      const value=this.slaves.get(keyOf(name)) ?? null;
      return value==null || !type?.$class || assignable(type.$class,typeOf(value)) ? value : fail('ClassCastException',type.$class);
    }
    setSlaveMap(name,value) { this.slaves.set(keyOf(name),value); }
    isLocked() { return this.locked; }
    freeze() { this.locked=true; }
    unfreeze() { this.locked=false; }
    block(id) { this.blocked.add(id); }
    addAlias(from,to) { this.aliases.set(keyOf(from),keyOf(to)); }
    register(value) { this.add(-1,value); }
    registerAll(values) { for(const value of unbox(values)) this.register(value); }
    add(requested,value) {
      if (this.locked) fail('IllegalStateException','Registry is locked');
      if(value==null) fail('NullPointerException','Registry entry');
      const key=run(value,ENTRY,'getRegistryName','()'+LOC), text=keyOf(key);
      if(text==null) fail('IllegalArgumentException','Registry entry has no name');
      const old=this.names.get(text);
      if(old?.value===value) return old.id;
      if(old && !this.options.overrides) fail('IllegalArgumentException','Duplicate registry entry '+text);
      if(this.values.has(value)) fail('IllegalArgumentException','Entry already registered');
      const {min,max}=this.options;
      let id=old?.id ?? requested;
      if(id<min || this.blocked.has(id) || !old && this.ids.has(id)) {
        for(id=min;id<=max && (this.ids.has(id)||this.blocked.has(id));id++);
      }
      if(id>max) fail('IllegalStateException','Registry ID range exhausted');
      if(old) { const history=this.overrides.get(text) ?? []; history.push(old.value); this.overrides.set(text,history); this.values.delete(old.value); }
      const row={key,value,id}; this.names.set(text,row); this.ids.set(id,row); this.values.set(value,row);
      if(value instanceof RegistryEntry) {
        value.delegate ??= create(P+'RegistryDelegate','('+OBJ+CLASS+')V',[value,value.getRegistryType()]);
        value.delegate.setName(key);
      }
      if(old?.value.delegate) old.value.delegate.changeReference(value);
      this.fire('AddCallback',[this,this.stage,id,value,old?.value ?? null]); return id;
    }
    ensureModifiable() { if(this.locked || !this.options.modifiable) fail('IllegalStateException','Registry does not allow modification'); }
    clear() { this.ensureModifiable(); this.fire('ClearCallback',[this,this.stage]); this.names.clear(); this.values.clear(); this.ids.clear(); this.aliases.clear(); this.overrides.clear(); }
    remove(key) {
      this.ensureModifiable(); const resolved=this.resolve(key), row=this.names.get(resolved);
      if(!row) return null; this.names.delete(resolved); this.values.delete(row.value); this.ids.delete(row.id); return row.value;
    }
    validateKey() { if(this.options.defaultKey!=null && this.getDefault()==null) fail('IllegalStateException','Missing default registry key'); }
    validateContent() { this.validateKey(); for(const {id,key,value} of this.names.values()) this.fire('ValidateCallback',[this,this.stage,id,key,value]); }
    makeSnapshot() {
      return { $javaClass:REG+'$Snapshot', ids:new JavaMap([...this.names.values()].map(({key,id})=>[key,id])),
        aliases:new JavaMap([...this.aliases].map(([a,b])=>[new ResourceLocation(a),new ResourceLocation(b)])), blocked:new JavaSet(this.blocked),
        dummied:new JavaSet(), overrides:new JavaMap() };
    }
    copy(stage) {
      const next=new Registry(this.options,stage);
      for(const property of ['names','values','ids','aliases','overrides']) next[property]=new Map(this[property]);
      next.blocked=new Set(this.blocked); next.locked=this.locked; return next;
    }
  }
  Object.defineProperty(Registry.prototype,'$javaClass',{value:REG});
  class Manager {
    constructor(name) { this.name=name; this.clean(); }
    getName(registry) { return registry===undefined?this.name:[...this.registries.values()].find(v=>v.registry===registry)?.key ?? null; }
    getSuperType(key) { return this.getRegistry(key)?.getRegistrySuperType() ?? null; }
    getRegistry(key,other) {
      if(key?.$class) return this.types.get(key.$class) ?? (this===active ? findNative(key) : null);
      const id=keyOf(key);
      if(!this.registries.has(id) && other) {
        const saved=other.registries.get(id);
        if(saved) this.install(saved.key,saved.registry.copy(this));
      }
      return this.registries.get(id)?.registry ?? null;
    }
    install(key,registry) { this.registries.set(keyOf(key),{key,registry}); this.types.set(registry.getRegistrySuperType().$class,registry); return registry; }
    create(options) {
      const {name,type,min,max}=options;
      if(name==null || !type?.$class) fail('IllegalArgumentException','A registry requires a name and entry type');
      if(min<0 || max<min) fail('IllegalArgumentException','Invalid registry ID range');
      if(this.registries.has(keyOf(name)) || [...this.types.keys()].some(t=>assignable(t,type.$class))) fail('IllegalArgumentException','Duplicate registry name or parent type');
      return this.install(name,new Registry(options,this));
    }
    takeSnapshot(saveToDisc) {
      return new JavaMap([...this.registries.values()].filter(v=>!saveToDisc||v.registry.options.persisted).map(v=>[v.key,v.registry.makeSnapshot()]));
    }
    clean() { this.registries=new Map(); this.types=new Map(); }
  }
  bind(MANAGER,Manager,'('+STR+')V');
  const active=new Manager('ACTIVE');
  fields[MANAGER]={ACTIVE:active,VANILLA:new Manager('VANILLA'),FROZEN:new Manager('FROZEN')};
  fields[REG]={DEBUG:false};
  class Builder {
    constructor() { this.options={min:0,max:2147483646,defaultKey:null,overrides:true,modifiable:false,persisted:true,callbacks:{}}; }
    setName(name) { this.options.name=name; return this; }
    setType(type) { this.options.type=type; return this; }
    setIDRange(min,max) { Object.assign(this.options,{min,max}); return this; }
    setMaxID(max) { return this.setIDRange(0,max); }
    setDefaultKey(defaultKey) { this.options.defaultKey=defaultKey; return this; }
    disableSaving() { this.options.persisted=false; return this; }
    disableOverrides() { this.options.overrides=false; return this; }
    allowModification() { this.options.modifiable=true; return this; }
    addKind(kind,callback) { (this.options.callbacks[kind] ??= []).push(callback); return this; }
    addCallback(callback) {
      for(const kind of Object.keys(callbacks)) if(assignable(API+'$'+kind,typeOf(callback))) this.addKind(kind,callback);
      for(const kind of ['DummyFactory','MissingFactory']) if(assignable(API+'$'+kind,typeOf(callback))) this.options[kind]=callback;
      return this;
    }
    create() {
      return active.create({...this.options,callbacks:Object.fromEntries(Object.entries(this.options.callbacks).map(([kind,cb])=>[kind,[...cb]]))});
    }
  }
  bind(BUILDER,Builder,'()V');
  const LOCK=P+'ILockableRegistry', WRAPPER=P+'NamespacedWrapper', DEFAULTED=P+'NamespacedDefaultedWrapper';
  class Wrapper {
    constructor(delegate) { this.delegate=delegate; this.locked=false; }
    register(id,key,value) {
      if(this.locked) fail('IllegalStateException','Registry wrapper is locked');
      if(value==null) fail('NullPointerException','Registry entry');
      if(run(value,ENTRY,'getRegistryName','()'+LOC)==null) run(value,ENTRY,'setRegistryName','('+LOC+')'+E,key);
      this.delegate.add(id,value);
    }
    putObject(key,value) { this.register(-1,key,value); }
    getObject(key) { return this.delegate.getValue(key); }
    getNameForObject(value) { return this.delegate.getKey(value); }
    containsKey(key) { return this.delegate.containsKey(key); }
    getIDForObject(value) { return this.delegate.getID(value); }
    getObjectById(id) { return this.delegate.getValue(id); }
    iterator() { return this.delegate.iterator(); }
    getKeys() { return this.delegate.getKeys(); }
    getRandomObject(random) {
      const values=this.delegate.getValues();
      return values.get(run(random,'java.util.Random','nextInt','(I)I',values.size()));
    }
    lock() { this.locked=true; }
    func_177775_a(...args) { this.register(...args); }
    func_82595_a(...args) { this.putObject(...args); }
    func_82594_a(key) { return this.getObject(key); }
    func_148757_b(value) { return this.getIDForObject(value); }
    func_148754_a(id) { return this.getObjectById(id); }
    func_177774_c(value) { return this.getNameForObject(value); }
    func_148742_b() { return this.getKeys(); }
    func_148741_d(key) { return this.containsKey(key); }
    func_186801_a(random) { return this.getRandomObject(random); }
  }
  class Defaulted extends Wrapper {
    getObject(key) { return this.delegate.getValue(key); }
    getIDForObject(value) { return this.delegate.getID(value); }
    getNameForObject(value) { return this.delegate.getKey(value); }
    getObjectById(id) { return this.delegate.getValue(id); }
    validateKey() { this.delegate.validateKey(); }
    func_177776_a() { this.validateKey(); }
  }
  bind(WRAPPER,Wrapper,'('+ref(REG)+')V',[LOCK,'net.minecraft.util.registry.RegistryNamespaced']);
  bind(DEFAULTED,Defaulted,'('+ref(REG)+')V',[LOCK,'net.minecraft.util.registry.RegistryNamespacedDefaultedByKey']);
  for(const [name,cls] of [[WRAPPER,Wrapper],[DEFAULTED,Defaulted]]) {
    const factory=name+'$Factory', id=new ResourceLocation('forge','registry_defaulted_wrapper');
    class Factory { onCreate(reg,stage) { reg.setSlaveMap(id,new cls(reg)); } }
    bind(factory,Factory,'()V',[API+'$CreateCallback']); fields[factory]={ID:id};
  }
  return {parents,constructors,fields,
    defaults(owner,name,desc,receiver,instanceOf) {
      if (name==='getValuesCollection' && desc==='()Ljava/util/Collection;' && receiver!=null &&
          typeof receiver[name]!=='function' && (owner===API || instanceOf(receiver,API))) {
        return () => call(receiver,API,'getValues','()Ljava/util/List;');
      }
      return null;
    }, types:[ENTRY,LOCK,REG+'$Snapshot',...Object.keys(callbacks).map(k=>API+'$'+k),API+'$DummyFactory',API+'$MissingFactory'],active,
    resolve(owner,name,desc,receiver,args) {
      if(owner!==BUILDER || !(receiver instanceof Builder)) return null;
      const [callback]=args;
      if(name==='add') for(const kind of Object.keys(callbacks)) if(desc==='('+ref(API+'$'+kind)+')'+ref(BUILDER)) return ()=>receiver.addKind(kind,callback);
      if(name==='set') for(const kind of ['DummyFactory','MissingFactory']) if(desc==='('+ref(API+'$'+kind)+')'+ref(BUILDER)) return ()=>{receiver.options[kind]=callback;return receiver;};
      return null;
    }
  };
}
module.exports={createCustomRegistries};
