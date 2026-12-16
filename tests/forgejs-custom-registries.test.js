'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const {createRuntime}=require('../tools/forgejs/forge/runtime');
const P='net.minecraftforge.registries.', R=P+'IForgeRegistry', M=P+'RegistryManager', B=P+'RegistryBuilder';
const ref=n=>'L'+n.replace(/\./g,'/')+';', LOC='net.minecraft.util.ResourceLocation';
const make=(rt,n,d,...args)=>{const v=rt.newObject(n);rt.construct(v,n,d,args);return v.$instance;};
const call=(rt,v,owner,name,desc,...args)=>rt.invoke({receiver:v,owner,name,desc,args,kind:v===undefined?'invokestatic':'invokevirtual'});
const location=(rt,path)=>make(rt,LOC,'(Ljava/lang/String;)V',path);
test('custom registry assigns bounded IDs, invokes callbacks in order and exposes read-only snapshots',()=> {
  const rt=createRuntime(), name=location(rt,'fixture:serializers'), type=P+'DataSerializerEntry';
  const builder=make(rt,B,'()V').setName(name).setType(rt.classToken(type)).setIDRange(4,5).allowModification().disableOverrides();
  const factory=make(rt,P+'NamespacedDefaultedWrapper$Factory','()V');
  const calls=[];
  for(const [kind,callback] of [['CreateCallback',factory],['AddCallback',{onAdd:(reg,stage,id,v)=>calls.push([stage.getName(),id,v])}]]) {
    call(rt,builder,B,'add','('+ref(R+'$'+kind)+')'+ref(B),callback);
  }
  const reg=builder.create(), manager=rt.getStatic(M,'ACTIVE',ref(M));
  assert.equal(manager.getRegistry(location(rt,'fixture:serializers')),reg);
  assert.equal(manager.getRegistry(rt.classToken(type)),reg);
  const a=make(rt,type,'(Lnet/minecraft/network/datasync/DataSerializer;)V',{}).setRegistryName(location(rt,'fixture:a'));
  reg.register(a); assert.equal(reg.getID(a),4);
  const wrapper=reg.getSlaveMap(rt.getStatic(P+'NamespacedDefaultedWrapper$Factory','ID',ref(LOC)),rt.classToken(P+'NamespacedDefaultedWrapper'));
  const b=make(rt,type,'(Lnet/minecraft/network/datasync/DataSerializer;)V',{});
  wrapper.register(4,location(rt,'fixture:b'),b);
  assert.equal(wrapper.getIDForObject(b),5); assert.deepEqual(calls,[['ACTIVE',4,a],['ACTIVE',5,b]]);
  assert.throws(()=>reg.getValues().clear(),/UnsupportedOperationException/);
  assert.equal(manager.takeSnapshot(true).get(name).ids.get(b.getRegistryName()),5);
  assert.throws(()=>reg.register(make(rt,type,'(Lnet/minecraft/network/datasync/DataSerializer;)V',{}).setRegistryName('fixture:c')),/exhausted/);
  reg.freeze(); assert.equal(reg.isLocked(),true); assert.throws(()=>reg.remove(a.getRegistryName()),/modification/);
  reg.unfreeze(); assert.equal(reg.remove(a.getRegistryName()),a);
  wrapper.lock(); assert.throws(()=>wrapper.putObject(location(rt,'fixture:locked'),a),/locked/);
});
test('independent registry stages preserve resource lookup and default fallback',()=> {
  const rt=createRuntime(), type=P+'DataSerializerEntry', key=location(rt,'fixture:key'), name=location(rt,'fixture:items');
  const builder=make(rt,B,'()V').setName(name).setType(rt.classToken(type)).setDefaultKey(key).disableSaving().allowModification();
  const reg=builder.create(), a=make(rt,type,'(Lnet/minecraft/network/datasync/DataSerializer;)V',{}).setRegistryName(key);
  reg.register(a); reg.addAlias(location(rt,'fixture:alias'),key);
  assert.equal(reg.getValue(location(rt,'fixture:alias')),a);
  assert.equal(reg.getValue(location(rt,'fixture:missing')),a);
  assert.equal(reg.containsKey(location(rt,'fixture:missing')),false);
  const active=rt.getStatic(M,'ACTIVE',ref(M)), frozen=rt.getStatic(M,'FROZEN',ref(M));
  const copy=frozen.getRegistry(name,active);
  assert.notEqual(copy,reg); assert.equal(copy.getValue(key),a);
  reg.clear(); assert.equal(reg.getValue(key),null); assert.equal(copy.getValue(key),a);
  assert.equal(active.takeSnapshot(true).size(),0);
});

test('registry events expose generic type, mod-filtered missing mappings and remap validation',()=> {
  const rt=createRuntime(), api='net.minecraftforge.event.RegistryEvent', missing=api+'$MissingMappings', mapping=missing+'$Mapping';
  const type=rt.classToken(P+'DataSerializerEntry'), name=location(rt,'fixture:registry'), entry={};
  const reg={getRegistrySuperType:()=>type,getKey:v=>v===entry?name:null};
  const a=make(rt,mapping,'('+ref(R)+ref(R)+ref(LOC)+'I)V',reg,reg,location(rt,'fixture:old'),1);
  const b=make(rt,mapping,'('+ref(R)+ref(R)+ref(LOC)+'I)V',reg,reg,location(rt,'other:old'),2);
  const {JavaList}=require('../tools/forgejs/forge/jdk');
  const event=make(rt,missing,'('+ref(LOC)+ref(R)+'Ljava/util/Collection;)V',name,reg,new JavaList([a,b]));
  assert.equal(event.getGenericType(),type); event.setModContainer({getModId:()=> 'fixture'});
  assert.deepEqual([...rt.collectionItems(event.getMappings())],[a]);
  assert.deepEqual([...rt.collectionItems(event.getAllMappings())],[a,b]);
  assert.throws(()=>a.remap({}),/not registered/); a.remap(entry);
  assert.equal(a.getAction().$enumName,'REMAP'); assert.equal(a.getTarget(),entry);
  b.ignore(); assert.equal(b.getAction().$enumName,'IGNORE');
});
