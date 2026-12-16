'use strict';
const { JavaList, JavaMap } = require('./jdk');
const {JavaThrowable}=require('./java-lang');
const ref=n=>'L'+n.replace(/\./g,'/')+';';
const OEM='Ljava/lang/Object;', STR='Ljava/lang/String;', CL='Ljava/lang/Class;', WORLD='Lnet/minecraft/world/World;';
const R='net.minecraftforge.fml.common.registry.', C='net.minecraftforge.fml.client.registry.';
function createRegistrations({call, create, items, classToken, assignable, instantiate}) {
  const constructors={}, statics={}, parents={}, fields={};
  const bind=(owner,sig,fn)=>(constructors[owner]??={})[sig]=args=>Object.assign(fn(...args),{$javaClass:owner});
  const invoke=(v,o,n,d,...args)=>call(v,o,n,d,args);
  const fail=(name,msg)=>{throw new JavaThrowable('java.lang.'+name,msg);};
  const entryName=R+'EntityEntry', builderName=R+'EntityEntryBuilder', registryName=R+'EntityRegistry';
  const location=n=>typeof n==='string'?create('net.minecraft.util.ResourceLocation','('+STR+')V',[n]):n;
  const key=n=>String(invoke(n,'java.lang.Object','toString','()'+STR));
  const byType=new Map(), byName=new Map(), byMod=new Map();
  class Entry {
    constructor(cls,name) { Object.assign(this,{cls,name,egg:null,id:null,$javaClass:entryName}); }
    getEntityClass(){return this.cls;}
    getName(){return this.name;}
    getEgg(){return this.egg;}
    setEgg(egg){this.egg=egg;}
    setRegistryName(name,path){this.id=location(path===undefined?name:name+':'+path);return this;}
    getRegistryName(){return this.id;}
    getRegistryType(){return classToken(entryName);}
    newInstance(world){
      if(this.factory)return invoke(this.factory,'java.util.function.Function','apply','('+OEM+')'+OEM,world);
      return instantiate(this.cls.$class, '('+WORLD+')V', [world]);
    }
  }
  const egg=(id,primaryColor,secondaryColor)=>({$javaClass:'net.minecraft.entity.EntityList$EntityEggInfo',spawnedID:id,primaryColor,secondaryColor});
  class Builder {
    constructor(){this.spawns=[];this.$javaClass=builderName;}
    entity(cls){this.cls=cls;return this;}
    factory(factory){this._factory=factory;return this;}
    id(id,network){this._id=location(id);this.network=network;return this;}
    name(name){this._name=name;return this;}
    tracker(range,frequency,velocity){this.tracking={range,frequency,velocity};return this;}
    spawn(type,weight,min,max,biomes){this.spawns.push({type,weight,min,max,biomes:[...items(biomes?.data??biomes)]});return this;}
    egg(primary,secondary){this.colors=[primary,secondary];return this;}
    build(){
      if(!this.cls||!this._id||!this._name)fail('IllegalStateException','Entity entry requires class, id and name');
      const entry=new Entry(this.cls,this._name).setRegistryName(this._id);
      Object.assign(entry,{factory:this._factory,network:this.network,tracking:this.tracking?{...this.tracking}:null,spawns:this.spawns.slice(),$javaClass:builderName+'$BuiltEntityEntry'});
      if(this.colors)entry.setEgg(egg(this._id,...this.colors));return entry;
    }
  }
  bind(entryName,'('+CL+STR+')V',(cls,name)=>new Entry(cls,name));
  parents[entryName]=['net.minecraftforge.registries.IForgeRegistryEntry'];parents[builderName+'$BuiltEntityEntry']=[entryName];
  statics[builderName]={create:()=>new Builder()};
  const registrationName=registryName+'$EntityRegistration';
  const registry={ $javaClass:registryName,lookupModSpawn(first,second){
    if(!first?.$class)return byMod.get(first)?.get(second)??null;
    const name=first.$class;
    if(byType.has(name))return byType.get(name);
    if(second)for(const [k,r] of byType)if(assignable(k,name))return r;
    return null;
  }};
  function registerModEntity(id,type,name,network,mod,range,frequency,velocity,...colors) {
    if (!byMod.has(mod))byMod.set(mod,new Map());
    if(byMod.get(mod).has(network)||byName.has(key(id))||byType.has(type.$class))fail('IllegalArgumentException','Duplicate entity registration');
    const entry=new Entry(type,name).setRegistryName(id);
    if(colors.length)entry.setEgg(egg(id,...colors));
    const record={$javaClass:registrationName,getEntityClass:()=>type,getEntityName:()=>name,getModEntityId:()=>network,getContainer:()=>mod,
      getTrackingRange:()=>range,getUpdateFrequency:()=>frequency,sendsVelocityUpdates:()=>velocity,entry};
    byMod.get(mod).set(network,record);byName.set(key(id),record);byType.set(type.$class,record);
  }
  parents[registrationName]=[];
  statics[registryName]={instance:()=>registry,registerModEntity,getEntry:cls=>byType.get(cls.$class)?.entry??null,
    registerEgg:(name,a,b)=>{const record=byName.get(key(name));if(record)record.entry.setEgg(egg(name,a,b));}};

  const render=C+'RenderingRegistry', factory=C+'IRenderFactory', fromFactory=new Map(), renderers=new Map();
  parents[factory]=[];
  statics[render]={invoke(name,desc,args){
    if(name==='registerEntityRenderingHandler') { const [type,value]=args; (desc.includes(ref(factory))?fromFactory:renderers).set(type,value); return; }
    if(name==='loadEntityRenderers') {
      const [mgr,target]=args.length===1?[null,args[0]]:args;
      const put=(type,v)=>invoke(target,'java.util.Map','put','('+OEM+OEM+')'+OEM,type,v);
      if(args.length===1)for(const [type,value] of renderers)put(type,value);
      if(args.length===2) for(const [type,value] of fromFactory)put(type,invoke(value,factory,'createRenderFor','(Lnet/minecraft/client/renderer/entity/RenderManager;)Lnet/minecraft/client/renderer/entity/Render;',mgr));
      return;
    }
  }};
  return {constructors,statics,parents,fields};
}
module.exports={createRegistrations};
