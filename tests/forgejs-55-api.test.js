'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const {createRuntime}=require('../tools/forgejs/forge/runtime');
const {JavaList, JavaMap, ImmutableJavaMap}=require('../tools/forgejs/forge/jdk');
const ref=n=>'L'+n.replace(/\./g,'/')+';';
const rtCall=(rt,receiver,owner,name,desc,...args)=>rt.invoke({kind:receiver==null?'invokestatic':'invokevirtual',receiver,owner,name,desc,args});
const make=(rt,owner,desc,...args)=>{const h=rt.newObject(owner);rt.construct(h,owner,desc,args);return h.$instance;};
const stat=(rt,owner,name,desc,...args)=>rtCall(rt,null,owner,name,desc,...args);
const F='net.minecraftforge.', O='Ljava/lang/Object;', S='Ljava/lang/String;', C='Ljava/lang/Class;';

test('dependency graph sorts stably, reverses edges and reports cycles',()=>{
 const rt=createRuntime(), sort=F+'fml.common.toposort.TopologicalSort', g=make(rt,sort+'$DirectedGraph','()V');
 ['c','a','b'].forEach(x=>g.addNode(x));g.addEdge('a','b');g.addEdge('b','c');
 assert.deepEqual(stat(rt,sort,'topologicalSort','('+ref(sort+'$DirectedGraph')+')Ljava/util/List;',g).items,['a','b','c']);
 assert.equal(stat(rt,sort,'reverse','('+ref(sort+'$DirectedGraph')+')'+ref(sort+'$DirectedGraph'),g).edgeExists('c','b'),true);
 g.addEdge('c','a');assert.throws(()=>stat(rt,sort,'topologicalSort','('+ref(sort+'$DirectedGraph')+')Ljava/util/List;',g),e=>e.$throwable.endsWith('ModSortingException')&&e.getExceptionData().getFirstBadNode()==='c');
});

test('timers record matching samples, enforce expiry and return independent timing snapshots',()=>{
 let now=0;const rt=createRuntime({nanoTime:()=>now}), type=F+'server.timings.TimeTracker', obj={$javaClass:'net.minecraft.tileentity.TileEntity'};
 const tracker=rt.getStatic(type,'TILE_ENTITY_UPDATE',ref(type)),legacy=F+'server.ForgeTimeTracker';
 tracker.enable(1);stat(rt,legacy,'trackStart','(Lnet/minecraft/tileentity/TileEntity;)V',obj);now=20;stat(rt,legacy,'trackEnd','(Lnet/minecraft/tileentity/TileEntity;)V',obj);
 const recorded=tracker.getTimingData().get(0);assert.equal(recorded.getObject().get(),obj);assert.equal(recorded.getAverageTimings(),20);
 recorded.getRawTimingData()[0]=99;assert.equal(tracker.getTimingData().get(0).getAverageTimings(),20);
 assert.deepEqual(stat(rt,legacy,'getTileTimings','()Lcom/google/common/collect/ImmutableMap;').get(obj),[20]);
 now=2e9;tracker.trackStart(obj);now+=40;tracker.trackEnd(obj);assert.equal(tracker.getTimingData().get(0).getAverageTimings(),20);
});

test('biome tags support named hierarchies, reverse lookup and detached weighted lists',()=>{
 const rt=createRuntime(), dict=F+'common.BiomeDictionary', type=dict+'$Type', biome={}, manager=F+'common.BiomeManager';
 const water=rt.getStatic(type,'WATER',ref(type)), river=rt.getStatic(type,'RIVER',ref(type));
 stat(rt,dict,'addTypes','(Lnet/minecraft/world/biome/Biome;['+ref(type)+')V',biome,[river]);
 assert.equal(stat(rt,dict,'getTypes','(Lnet/minecraft/world/biome/Biome;)Ljava/util/Set;',biome).contains(water),true);
 assert.equal(stat(rt,dict,'getBiomes','('+ref(type)+')Ljava/util/Set;',river).contains(biome),true);
 const kind=rt.getStatic(manager+'$BiomeType','WARM',ref(manager+'$BiomeType')), entry=make(rt,manager+'$BiomeEntry','(Lnet/minecraft/world/biome/Biome;I)V',biome,4);
 stat(rt,manager,'addBiome','('+ref(manager+'$BiomeType')+ref(manager+'$BiomeEntry')+')V',kind,entry);
 const before=stat(rt,manager,'getBiomes','('+ref(manager+'$BiomeType')+')Lcom/google/common/collect/ImmutableList;',kind);
 stat(rt,manager,'removeBiome','('+ref(manager+'$BiomeType')+ref(manager+'$BiomeEntry')+')V',kind,entry);
 assert.equal(before.get(0).itemWeight,4);assert.equal(stat(rt,manager,'isTypeListModded','('+ref(manager+'$BiomeType')+')Z',kind),true);
});

test('dungeon weights add, remove and use the provided random source',()=>{
 const rt=createRuntime(), d=F+'common.DungeonHooks',loc='net.minecraft.util.ResourceLocation';
 const name=make(rt,loc,'('+S+')V','test:fixture');
 assert.equal(stat(rt,d,'addDungeonMob','('+ref(loc)+'I)F',name,12),12);
 assert.equal(stat(rt,d,'addDungeonMob','('+ref(loc)+'I)F',name,5),17);
 assert.equal(stat(rt,d,'getRandomDungeonMob','(Ljava/util/Random;)'+ref(loc),{nextInt:n=>n-1}),name);
 assert.equal(stat(rt,d,'removeDungeonMob','('+ref(loc)+')I',name),17);
});

test('compound data fixers sort and gate fixes by stored mod data version',()=>{
 const rt=createRuntime(), fixer=make(rt,F+'common.util.CompoundDataFixer','(Lnet/minecraft/util/datafix/DataFixer;)V',{version:1});
 const nbt='net.minecraft.nbt.NBTTagCompound', type={}, ran=[];
 class Tag {
   constructor(){this.values=new Map();}
   func_150297_b(k,t){const v=this.values.get(k);return t===99?typeof v==='number':v instanceof Tag;}
   func_74762_e(k){return this.values.get(k)??0;}
   func_74775_l(k){return this.values.get(k);}
   func_150296_c(){return new (require('../tools/forgejs/forge/jdk').JavaSet)([...this.values.keys()]);}
   func_74768_a(k,v){this.values.set(k,v);}
   func_74782_a(k,v){this.values.set(k,v);}
 }
 rt.client.useConstructor(owner=>({ok:owner===nbt,value:new Tag()}));
 const tag=make(rt,nbt,'()V');
 const mod=fixer.init('test',4);
 function fix(n){return {getFixVersion:()=>n,fixTagCompound:t=>{ran.push(n);return t;}};}
 mod.registerFix(type,fix(4));mod.registerFix(type,fix(2));mod.registerFix(type,fix(5));
 assert.equal(fixer.process(type,tag),tag);assert.deepEqual(ran,[2,4]);
 fixer.writeVersionData(tag);fixer.process(type,tag);assert.deepEqual(ran,[2,4]);
 assert.throws(()=>fixer.init('test',3),{ $throwable:'java.lang.IllegalStateException' });
});

test('entity builder creates an independent entry; registry lookups and renderer factories retain typed data',()=>{
 const rt=createRuntime(), r=F+'fml.common.registry.', b=stat(rt,r+'EntityEntryBuilder','create','()'+ref(r+'EntityEntryBuilder'));
 const type={$class:'fixture.Entity'}, obj={}, world={};
 const entry=b.entity(type).id('test:entity',4).name('entity').factory({apply:w=>w===world?obj:null}).tracker(48,2,true).egg(1,2).build();
 assert.equal(entry.newInstance(world),obj);assert.equal(entry.getEgg().secondaryColor,2);assert.equal(rt.isInstance(entry,r+'EntityEntry'),true);
 const id=entry.getRegistryName(), mod={};
 stat(rt,r+'EntityRegistry','registerModEntity','(Lnet/minecraft/util/ResourceLocation;'+C+S+'I'+O+'IIZ)V',id,type,'entity',4,mod,48,2,true);
 const registry=stat(rt,r+'EntityRegistry','instance','()'+ref(r+'EntityRegistry'));
 assert.equal(registry.lookupModSpawn(mod,4).getTrackingRange(),48);assert.equal(registry.lookupModSpawn(type,false).getEntityName(),'entity');
 const render=F+'fml.client.registry.RenderingRegistry', factory=F+'fml.client.registry.IRenderFactory', target=new JavaMap(), mgr={};
 stat(rt,render,'registerEntityRenderingHandler','('+C+ref(factory)+')V',type,{createRenderFor: m=>m===mgr?obj:null});
 stat(rt,render,'loadEntityRenderers','(Lnet/minecraft/client/renderer/entity/RenderManager;Ljava/util/Map;)V',mgr,target);assert.equal(target.get(type),obj);
});

test('GDiff binary round trip emits copies, matches format header, and rejects bad ranges',()=>{
 const rt=createRuntime(), p=F+'fml.repackage.com.nothome.delta.', delta=make(rt,p+'Delta','()V'), patch=make(rt,p+'GDiffPatcher','()V');
 const from=Array.from({length:128},(_,i)=>i), to=[-1,...from.slice(16,100),-2];
 const encoded=delta.compute(from,to);assert.deepEqual(encoded.slice(0,5),[-47,-1,-47,-1,4]);assert.ok(encoded.length<to.length);assert.deepEqual(patch.patch(from,encoded),to);
 assert.throws(()=>patch.patch([0],encoded),e=>e.$throwable===p+'PatchException');assert.throws(()=>patch.patch(from,encoded.slice(0,-2)),e=>e.$throwable===p+'PatchException');
 const source=make(rt,p+'ByteBufferSeekableSource','([B)V',from), check=make(rt,p+'Checksum','('+ref(p+'SeekableSource')+'I)V',source,16);
 assert.equal(check.table.size,8);assert.equal(rt.isInstance(source,p+'SeekableSource'),true);
});

test('selector registry dispatches to the most specific prefix',()=>{
 const rt=createRuntime(), type=F+'common.command.SelectorHandlerManager', h=F+'common.command.SelectorHandler', obj={};
 const register=(p,v)=>stat(rt,type,'register','('+S+ref(h)+')V',p,v);
 register('@x',{isSelector:()=>false});register('@x:local',{isSelector:()=>true,matchEntities:()=>new JavaList([obj])});
 assert.equal(stat(rt,type,'isSelector','('+S+')Z','@x:local[limit=1]'),true);
 assert.equal(stat(rt,type,'isSelector','('+S+')Z','@x:remote'),false);
 assert.equal(stat(rt,type,'matchEntities','(Lnet/minecraft/command/ICommandSender;'+S+C+')Ljava/util/List;',{},'@x:local',{}).get(0),obj);
});

test('animation state transitions consume special events and capability exposes a default machine',()=>{
 const rt=createRuntime(), A=F+'common.model.animation.', state=A+'AnimationStateMachine', IM='Lcom/google/common/collect/ImmutableMap;';
 const clip={pastEvents:()=>new JavaList([{event:()=> 'footstep'},{event:()=> '!transition:run'}])};
 const machine=make(rt,state,'('+IM+IM+'Lcom/google/common/collect/ImmutableList;'+IM+S+')V',new ImmutableJavaMap(),new ImmutableJavaMap([['idle',clip],['run',clip]]),new JavaList(['idle','run']),new ImmutableJavaMap([['idle','run']]),'idle');
 assert.equal(machine.apply(0).getRight().get(0).event(),'footstep');assert.equal(machine.currentState(),'run');
 assert.throws(()=>machine.transition('idle'),{$throwable:'java.lang.IllegalArgumentException'});
 stat(rt,A+'CapabilityAnimation','register','()V');
 const cap=rt.getStatic(A+'CapabilityAnimation','ANIMATION_CAPABILITY',ref(F+'common.capabilities.Capability'));
 assert.equal(cap.getDefaultInstance().currentState(),'missing');
 const provider=make(rt,A+'CapabilityAnimation$DefaultItemAnimationCapabilityProvider','('+ref(A+'IAnimationStateMachine')+')V',machine);
 assert.equal(provider.getCapability(cap),machine);
});

test('fluid hosts expose live tank properties and construct per-item providers',()=>{
 const rt=createRuntime(), c=F+'fluids.capability.', tile=make(rt,c+'TileFluidHandler','()V'), cap=rt.getStatic(c+'CapabilityFluidHandler','FLUID_HANDLER_CAPABILITY',ref(F+'common.capabilities.Capability'));
 assert.equal(tile.getCapability(cap).getCapacity(),1000);
 const props=make(rt,c+'FluidTankPropertiesWrapper','('+ref(F+'fluids.FluidTank')+')V',tile.tank);tile.tank.setCapacity(43);assert.equal(props.getCapacity(),43);
 const item=make(rt,c+'ItemFluidContainer','(I)V',250), stack={};assert.equal(item.initCapabilities(stack).getContainer(),stack);
});

test('extended server data and version constants preserve supplied metadata',()=>{
 const rt=createRuntime(), cls=F+'fml.client.ExtendedServerListData', data=new JavaMap([['fixture','1.0']]);
 assert.deepEqual(make(rt,cls,'('+S+'ZLjava/util/Map;Z)V','FML',true,data,false),{$javaClass:cls,type:'FML',isCompatible:true,modData:data,isBlocked:false});
 assert.equal(stat(rt,F+'common.ForgeVersion','getVersion','()'+S),'14.23.5.0');
 assert.equal(stat(rt,F+'fml.common.ObfuscationReflectionHelper','getPrivateValue','('+C+O+S+')'+O,{$class:'fixture.Object'},{$secret:42},'secret'),42);
});

test('GDiff writers serialize literals and copies into a byte stream and debug decisions are observable',()=>{
 const log=[],rt=createRuntime({log:{info:v=>log.push(v),warn(){},error(){}}}),p=F+'fml.repackage.com.nothome.delta.';
 const bytes=[], close=[];
 const writer=make(rt,p+'GDiffWriter','(Ljava/io/DataOutputStream;)V',{write:a=>bytes.push(...a),flush:()=>close.push('flush'),close:()=>close.push('close')});
 writer.addData(7);writer.addCopy(1n,2);writer.close();
 assert.deepEqual(make(rt,p+'GDiffPatcher','()V').patch([10,20,30],bytes),[7,20,30]);assert.deepEqual(close,['flush','close']);
 const debug=make(rt,p+'DebugDiffWriter','()V');debug.addData(7);debug.addCopy(1n,2);debug.close();assert.deepEqual(log,['DATA 7','COPY 1 2']);
});

test('slot capability adapter simulates insertion and restores the original stack',()=>{
 const rt=createRuntime(), type=F+'items.SlotItemHandler', H=F+'items.IItemHandler', S='Lnet/minecraft/item/ItemStack;';
 const makeStack=n=>({n,func_190926_b(){return this.n===0;},func_190916_E(){return this.n;},func_77976_d:()=>64,func_190920_e(n){this.n=n;},func_77946_l(){return makeStack(this.n);}});
 const empty=makeStack(0), old=makeStack(4), input=makeStack(2);
 rt.putStatic('net.minecraft.item.ItemStack','field_190927_a',S,empty);
 let data=old;
 const handler={$javaClass:H+'Modifiable',getStackInSlot:()=>data,setStackInSlot:(i,stack)=>{data=stack;},isItemValid:()=>true,
   insertItem:(i,stack,simulate)=>{assert.equal(simulate,true);assert.equal(data,empty);return makeStack(Math.max(0,stack.n-8));},
   extractItem:(i,n,simulate)=>{const out=makeStack(Math.min(data.n,n));if(!simulate)data=makeStack(data.n-out.n);return out;},getSlotLimit:()=>8};
 const slot=make(rt,type,'('+ref(H)+'III)V',handler,0,5,10);
 assert.equal(slot.isItemValid(input),true);assert.equal(slot.getItemStackLimit(input),8);assert.equal(slot.getStack(),old);
 assert.equal(slot.decrStackSize(2).n,2);assert.equal(slot.getStack().n,2);
});
