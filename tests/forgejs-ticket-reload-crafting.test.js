'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventPriority } = require('../tools/forgejs/eventbus');
const { createRuntime } = require('../tools/forgejs/forge/runtime');
const ref = n => 'L' + n.replace(/\./g, '/') + ';';
const call = (rt, receiver, owner, name, desc, ...args) => rt.invoke({ receiver, owner, name, desc, args, kind: receiver === undefined ? 'invokestatic' : 'invokevirtual' });
const make = (rt, owner, desc, ...args) => {
  const object = rt.newObject(owner); rt.construct(object, owner, desc, args); return object.$instance;
};
test('ticket validation, invalidation and unloading update the master and secondary managers', () => {
  const rt = createRuntime(), p = 'net.minecraftforge.common.ticket.';
  const t = make(rt, p + 'SimpleTicket', '()V');
  const seen = [];
  const manager = id => ({ add(ticket) { seen.push([id,'add',ticket]); }, remove(ticket) { seen.push([id,'remove',ticket]); } });
  const master = manager('master'), dummy = manager('dummy'), m = ref(p + 'ITicketManager');
  const invoke = (name, desc, ...args) => call(rt,t,p+'SimpleTicket',name,desc,...args);
  invoke('setManager','('+m+'['+m+')V',master,[dummy]);
  invoke('validate','()V'); invoke('validate','()V');
  assert.equal(invoke('unload','('+m+')Z',dummy),false);
  assert.equal(invoke('unload','('+m+')Z',master),true);
  assert.equal(invoke('isValid','()Z'),false);
  assert.deepEqual(seen, [['master','add',t],['dummy','add',t],['dummy','remove',t]]);
});
test('selective reload scopes vanilla resource requirements and rejects recursive reloads', () => {
  const rt = createRuntime({ selectiveResourceReloadEnabled: true }), p = 'net.minecraftforge.client.resource.';
  const type = p+'VanillaResourceType', state = p+'SelectiveReloadStateHandler', pred = 'Ljava/util/function/Predicate;';
  const value = name => rt.getStatic(type,name,ref(type));
  const singleton = rt.getStatic(state,'INSTANCE',ref(state));
  const filter = call(rt,undefined,p+'ReloadRequirements','include','(['+ref(p+'IResourceType')+')'+pred,[value('TEXTURES')]);
  const selected = () => call(rt,singleton,state,'get','()'+pred);
  const accept = name => call(rt,selected(),'java.util.function.Predicate','test','(Ljava/lang/Object;)Z',value(name));
  call(rt,singleton,state,'beginReload','('+pred+')V',filter);
  assert.equal(accept('TEXTURES'),true); assert.equal(accept('SOUNDS'),false);
  assert.throws(() => call(rt,singleton,state,'beginReload','('+pred+')V',filter),/Recursive/);
  call(rt,singleton,state,'endReload','()V'); assert.equal(accept('SOUNDS'),true);
});
test('crafting factory registration dispatches by Java overload and rejects duplicate keys', () => {
  const rt = createRuntime(), p = 'net.minecraftforge.common.crafting.', h = p+'CraftingHelper';
  const ctx = make(rt,p+'JsonContext','(Ljava/lang/String;)V','test');
  const key = make(rt,'net.minecraft.util.ResourceLocation','(Ljava/lang/String;)V','test:conditional');
  const json = { get: name => name === 'type' ? { getAsString: () => 'conditional' } : null };
  const condition = { getAsBoolean: () => true };
  const register = () => call(rt,undefined,h,'register','(Lnet/minecraft/util/ResourceLocation;'+ref(p+'IConditionFactory')+')V',key,
    { parse(c,j) { assert.equal(c,ctx); assert.equal(j,json); return condition; } });
  register(); assert.throws(register,/Duplicate/);
  assert.equal(call(rt,undefined,h,'getCondition','(Lcom/google/gson/JsonObject;'+ref(p+'JsonContext')+')Ljava/util/function/BooleanSupplier;',json,ctx),condition);
});

test('fluid block handler simulates before draining and reports absolute fill level', () => {
  const rt = createRuntime(), p = 'net.minecraftforge.fluids.', owner = p+'capability.wrappers.FluidBlockWrapper';
  const fluid = make(rt,p+'Fluid','(Ljava/lang/String;Lnet/minecraft/util/ResourceLocation;Lnet/minecraft/util/ResourceLocation;)V','fixture',null,null);
  call(rt,undefined,p+"FluidRegistry","registerFluid","("+ref(p+"Fluid")+")Z",fluid);
  const volume = make(rt,p+'FluidStack','('+ref(p+'Fluid')+'I)V',fluid,400);
  const drains = [];
  const block = { getFilledPercentage: () => -0.4, getFluid: () => fluid, canDrain: () => true,
    drain(world,pos,execute) { drains.push(execute); return volume; }, place: () => 400 };
  const handler = make(rt,owner,'('+ref(p+'IFluidBlock')+'Lnet/minecraft/world/World;Lnet/minecraft/util/math/BlockPos;)V',block,{},{});
  const tank = call(rt,handler,owner,'getTankProperties','()['+ref(p+'capability.IFluidTankProperties'))[0];
  assert.equal(tank.getCapacity(),1000);
  assert.equal(tank.getContents().amount,400);
  assert.equal(call(rt,handler,owner,'drain','(IZ)'+ref(p+'FluidStack'),399,true),null);
  assert.equal(call(rt,handler,owner,'drain','(IZ)'+ref(p+'FluidStack'),400,true),volume);
  assert.deepEqual(drains,[false,false,true]);
});

const { JavaList } = require('../tools/forgejs/forge/jdk');
const { Property, ConfigCategory } = require('../tools/forgejs/forge/config');
const ST='net.minecraft.item.ItemStack', IN='net.minecraft.item.crafting.Ingredient';
const stackRef=ref(ST), ingredientRef=ref(IN);
function nativeFixtures(rt) {
  const item={getRegistryName:()=>make(rt,'net.minecraft.util.ResourceLocation','(Ljava/lang/String;)V','fixture:ore')};
  const stack=(meta=0,tag=null)=>({ $javaClass:ST, func_190926_b:()=>meta===-1, func_77973_b:()=>item,
    func_77952_i:()=>meta, func_77960_j:()=>meta, func_77978_p:()=>tag, func_77946_l:()=>stack(meta,tag) });
  const ingredient=(...wanted)=>({ $javaClass:IN, isSimple:()=>true, getMatchingStacks:()=>wanted,
    getValidItemStacksPacked:()=>new JavaList(wanted.map(v=>v.func_77952_i())),
    apply:value=>wanted.some(v=>v.func_77952_i()===value.func_77952_i()) });
  rt.client.mount('net.minecraft.util.NonNullList','func_191196_a',()=>new JavaList());
  rt.client.mount(ST,'areItemStackShareTagsEqual',(_,a,b)=>a.func_77978_p()===b.func_77978_p());
  rt.client.mount('net.minecraft.item.Item','func_150891_b',()=>23);
  rt.client.mount(IN,'func_193369_a',(_,stacks)=>ingredient(...stacks));
  rt.putStatic(IN,'field_193370_a',ingredientRef,ingredient(stack(-1)));
  return { stack,ingredient };
}
test('world workers yield to peers and support the legacy work default',()=> {
  const rt=createRuntime(), owner='net.minecraftforge.common.WorldWorkerManager', iface=owner+'$IWorker', seen=[];
  let legacyPending=true;
  const first={ doWork(){ seen.push('yield'); return false; },hasWork:()=>true };
  const second={ work(){ seen.push('legacy'); legacyPending=false; },hasWork:()=>legacyPending };
  for (const worker of [first,second]) call(rt,undefined,owner,'addWorker','('+ref(iface)+')V',worker);
  for (let i=0;i<2;i++) {
    call(rt,undefined,owner,'tick','(Z)V',true); call(rt,undefined,owner,'tick','(Z)V',false);
  }
  assert.deepEqual(seen,['yield','legacy','yield']);
  call(rt,undefined,owner,'clear','()V');
});
test('chunk and multi managers propagate tickets and AABB tickets test position',()=> {
  const rt=createRuntime(), p='net.minecraftforge.common.ticket.', cm=p+'ChunkTicketManager', t=p+'AABBTicket', multi=p+'MultiTicketManager';
  const a=make(rt,cm,'(Lnet/minecraft/util/math/ChunkPos;)V',{}), b=make(rt,cm,'(Lnet/minecraft/util/math/ChunkPos;)V',{});
  const delegate=make(rt,multi,'(['+ref(p+'ITicketGetter')+')V',[a,b]);
  const box={ func_72318_a:p=>p.x>0 && p.x<2 }, ticket=make(rt,t,'(Lnet/minecraft/util/math/AxisAlignedBB;)V',box);
  assert.equal(rt.isInstance(a,p+'ITicketGetter'),true);
  assert.equal(rt.isInstance(delegate,p+'ITicketManager'),true);
  call(rt,ticket,t,'setBackend','('+ref(p+'ITicketManager')+')V',delegate);
  call(rt,ticket,t,'validate','()V');
  for (const manager of [a,b]) assert.deepEqual([...rt.collectionItems(call(rt,manager,cm,'getTickets','()Ljava/util/Collection;'))],[ticket]);
  assert.equal(call(rt,ticket,t,'matches','(Ljava/lang/Object;)Z',{x:1}),true);
  assert.equal(call(rt,ticket,t,'matches','(Lnet/minecraft/util/math/Vec3d;)Z',{x:2}),false);
  call(rt,ticket,t,'invalidate','()V');
  assert.equal(a.getTickets().size(),0); assert.equal(b.getTickets().size(),0);
});
test('explicit farmland registrations are server-only and follow ticket activation',()=> {
  const rt=createRuntime({ side: 'SERVER' }), farm='net.minecraftforge.common.FarmlandWaterManager', p='net.minecraftforge.common.ticket.';
  const w='Lnet/minecraft/world/World;', c='Lnet/minecraft/util/math/ChunkPos;', posRef='Lnet/minecraft/util/math/BlockPos;';
  const ticket=make(rt,p+'AABBTicket','(Lnet/minecraft/util/math/AxisAlignedBB;)V',{func_72318_a:point=>point.x===16.5});
  rt.client.useConstructor((owner,desc,args)=>({ok:true,value:{x:args[0],y:args[1],z:args[2]}}));
  const world={field_72995_K:false}, other={field_72995_K:true}, chunk={field_77276_a:1,field_77275_b:0};
  const pos={func_177958_n:()=>16,func_177956_o:()=>5,func_177952_p:()=>1};
  const add=world=>call(rt,undefined,farm,'addCustomTicket','('+w+ref(p+'SimpleTicket')+'['+c+')'+ref(p+'SimpleTicket'),world,ticket,[chunk]);
  const has=()=>call(rt,undefined,farm,'hasBlockWaterTicket','('+w+posRef+')Z',world,pos);
  assert.throws(()=>add(other),/server-side/); assert.equal(has(),false);
  assert.equal(add(world),ticket); assert.equal(has(),true);
  assert.equal(rt.nativeFarmlandWater(world,pos),true);
  rt.nativeChunk('Unload', {}, world, 9, 9); assert.equal(has(),true);
  rt.nativeChunk('Unload', {}, world, 1, 0); assert.equal(has(),false);
  assert.equal(ticket.isValid(),false);
  assert.equal(rt.nativeFarmlandWater(world,pos),false);
});
test('selective listeners receive the active filter through the vanilla callback',()=> {
  const rt=createRuntime({selectiveResourceReloadEnabled:true}), p='net.minecraftforge.client.resource.';
  const predicate={test:()=>false}, resource={}, pred='Ljava/util/function/Predicate;', handler=p+'SelectiveReloadStateHandler';
  const singleton=rt.getStatic(handler,'INSTANCE',ref(handler)), listener={ $javaClass:p+'ISelectiveResourceReloadListener' };
  const invocations=[];
  listener.onResourceManagerReload=(...args)=>invocations.push(args);
  call(rt,singleton,handler,'beginReload','('+pred+')V',predicate);
  call(rt,listener,'net.minecraft.client.resources.IResourceManagerReloadListener','func_110549_a','(Lnet/minecraft/client/resources/IResourceManager;)V',resource);
  assert.deepEqual(invocations,[[resource,predicate]]);
});
test('ore recipes accept mirrored offsets and shapeless matching backtracks across overlapping ingredients',()=> {
  const rt=createRuntime(), {stack,ingredient}=nativeFixtures(rt), ore='net.minecraftforge.oredict.', h='net.minecraftforge.common.crafting.CraftingHelper';
  const layout=call(rt,undefined,h,'parseShaped','([Ljava/lang/Object;)'+ref(h+'$ShapedPrimer'),['AB',65,ingredient(stack(1)),66,ingredient(stack(2))]);
  const loc='Lnet/minecraft/util/ResourceLocation;', list='Lnet/minecraft/util/NonNullList;';
  const shaped=make(rt,ore+'ShapedOreRecipe','('+loc+stackRef+ref(h+'$ShapedPrimer')+')V',null,stack(9),layout);
  const slots=[stack(-1),stack(2),stack(1),stack(-1),stack(-1),stack(-1)];
  const inv={ func_174922_i:()=>3,func_174923_h:()=>2,func_70463_b:(x,y)=>slots[y*3+x],func_70302_i_:()=>6,func_70301_a:i=>slots[i] };
  const can=(recipe,type)=>call(rt,recipe,ore+type,'func_77569_a','(Lnet/minecraft/inventory/InventoryCrafting;Lnet/minecraft/world/World;)Z',inv,{});
  assert.equal(can(shaped,'ShapedOreRecipe'),true);
  call(rt,shaped,ore+'ShapedOreRecipe','setMirrored','(Z)'+ref(ore+'ShapedOreRecipe'),false);
  assert.equal(can(shaped,'ShapedOreRecipe'),false);
  assert.equal(rt.isInstance(shaped,'net.minecraftforge.common.crafting.IShapedRecipe'),true);
  const shapeless=make(rt,ore+'ShapelessOreRecipe','('+loc+list+stackRef+')V',null,new JavaList([ingredient(stack(1),stack(2)),ingredient(stack(2))]),stack(9));
  assert.equal(can(shapeless,'ShapelessOreRecipe'),true);
  slots[2]=stack(3); assert.equal(can(shapeless,'ShapelessOreRecipe'),false);
});
test('compound and NBT ingredients preserve tag-sensitive matching and invalidate packed results',()=> {
  const rt=createRuntime(), {stack,ingredient}=nativeFixtures(rt), p='net.minecraftforge.common.crafting.';
  const tag={};
  const nbt=make(rt,p+'IngredientNBT','('+stackRef+')V',stack(5,tag));
  const cmp=make(rt,p+'CompoundIngredient','(Ljava/util/Collection;)V',new JavaList([nbt,ingredient(stack(2))]));
  assert.equal(call(rt,cmp,IN,'isSimple','()Z'),false);
  assert.equal(call(rt,cmp,IN,'apply','('+stackRef+')Z',stack(5,tag)),true);
  assert.equal(call(rt,cmp,IN,'apply','('+stackRef+')Z',stack(5,{})),false);
  assert.equal(call(rt,cmp,IN,'apply','('+stackRef+')Z',stack(2)),true);
  const pack=()=>call(rt,cmp,IN,'getValidItemStacksPacked','()Lit/unimi/dsi/fastutil/ints/IntList;');
  const before=pack(); assert.deepEqual([...rt.collectionItems(before)],[2,5]);
  call(rt,cmp,IN,'invalidate','()V'); assert.notEqual(pack(),before);
});
test('config element adapters read typed lists, hide properties and reset to defaults',()=> {
  const rt=createRuntime(), p='net.minecraftforge.common.config.', g='net.minecraftforge.fml.client.config.', owner=p+'ConfigElement';
  const prop=new Property('weights',[2,4],'I',true), hidden=new Property('private','hidden'); hidden.setShowInGui(false);
  const root=new ConfigCategory('general'); root.put(prop); root.put(hidden); root.children.set('child',new ConfigCategory('child'));
  const adapter=make(rt,owner,'('+ref(p+'ConfigCategory')+')V',root), iface=g+'IConfigElement';
  const children=()=>[...rt.collectionItems(call(rt,adapter,iface,'getChildElements','()Ljava/util/List;'))];
  assert.deepEqual(children().map(v=>v.getName()),['child','weights']);
  adapter.listCategoriesFirst(false); assert.deepEqual(children().map(v=>v.getName()),['weights','child']);
  const value=children()[0]; assert.equal(rt.isInstance(value,iface),true);
  assert.equal(value.getType(),rt.getStatic(g+'ConfigGuiType','INTEGER',ref(g+'ConfigGuiType')));
  value.set(['1','9']); assert.deepEqual([...value.getList()],[1,9]); assert.equal(value.isDefault(),false);
  value.setToDefault(); assert.deepEqual([...value.getList()],[2,4]);
  const dummy=make(rt,g+'DummyConfigElement$DummyListElement','(Ljava/lang/String;[Ljava/lang/Object;'+ref(g+'ConfigGuiType')+'Ljava/lang/String;I)V','weights',[2,4],value.getType(),'config.weights',4);
  assert.equal(dummy.getMaxListLength(),4); dummy.set([9]); assert.equal(dummy.isDefault(),false);
  dummy.setToDefault(); assert.deepEqual([...dummy.getList()],[9]);
  dummy.setRequiresMcRestart(true); assert.equal(dummy.requiresWorldRestart(),true);
});
test('plant types reuse standard and dynamically added enum values',()=> {
  const rt=createRuntime(), p='net.minecraftforge.common.EnumPlantType';
  const type=name=>call(rt,undefined,p,'getPlantType','(Ljava/lang/String;)'+ref(p),name);
  assert.equal(type('cRoP'),rt.getStatic(p,'Crop',ref(p)));
  assert.equal(type('Cavern'),type('cavern'));
  assert.equal(type('Cavern').$ordinal,7);
});
test('vertex transformers forward metadata, transform positions and collect four vertices',()=> {
  const rt=createRuntime(), p='net.minecraftforge.client.model.pipeline.', c=ref(p+'IVertexConsumer');
  const tr='net.minecraftforge.common.model.TRSRTransformation';
  const transform=make(rt,tr,'(Ljavax/vecmath/Vector3f;Ljavax/vecmath/Quat4f;Ljavax/vecmath/Vector3f;Ljavax/vecmath/Quat4f;)V',{x:2,y:3,z:4},null,null,null);
  const format={func_177348_c:i=>({func_177375_c:()=>({$enumName:i===0?'POSITION':'UV'})}),func_177345_h:()=>2};
  const written=[], out={getVertexFormat:()=>format,put:(i,value)=>written.push([i,[...value]]),setQuadTint:v=>written.push(v)};
  const t=make(rt,p+'TRSRTransformer','('+c+ref(tr)+')V',out,transform);
  assert.equal(rt.isInstance(t,p+'IVertexConsumer'),true);
  t.setQuadTint(7); t.put(0,[1,1,1,1]); t.put(1,[.5,.25]);
  assert.deepEqual(written,[7,[0,[3,4,5,1]],[1,[.5,.25]]]);
  const adapter=make(rt,p+'TransformerConsumer','('+c+')V',out);
  adapter.transform=(i,data)=>data.map(v=>2*v); adapter.put(1,[.5,.25]); assert.deepEqual(written.at(-1),[1,[1,.5]]);
  const gather=make(rt,p+'QuadGatheringTransformer','()V'); gather.setVertexFormat(format);
  let quads=0;
  gather.processQuad=()=>{ quads++; assert.deepEqual([...gather.quadData[0][3]],[3,2,1,1]); };
  for (let i=0;i<4;i++) { gather.put(0,[i,2,1,1]); gather.put(1,[.5,.25]); }
  assert.equal(quads,1);
});
test('file list ordering and username writes use the virtual game directory',()=> {
  const rt=createRuntime(), u='net.minecraftforge.common.UsernameCache', uuidDesc='Ljava/util/UUID;';
  const file=n=>make(rt,'java.io.File','(Ljava/lang/String;)V',n);
  const dir=file('/.minecraft/scan'); dir.mkdirs();
  for (const name of ['z.txt','Bravo.txt','ALPHA.txt','skip']) file('/.minecraft/scan/'+name).createNewFile();
  const all=call(rt,undefined,'net.minecraftforge.fml.relauncher.FileListHelper','sortFileList','(Ljava/io/File;Ljava/io/FilenameFilter;)[Ljava/io/File;',dir,{accept:(_,name)=>name.endsWith('.txt')});
  assert.deepEqual(all.map(v=>v.getName()),['ALPHA.txt','Bravo.txt','z.txt']);
  const id='d8880000-0101-4202-a987-901234567890', uuid={toString:()=>id};
  const api=(name,sig,...args)=>call(rt,undefined,u,name,sig,...args);
  api('setUsername','('+uuidDesc+'Ljava/lang/String;)V',uuid,'Fixture');
  const snapshot=api('getMap','()Ljava/util/Map;');
  assert.equal(snapshot.get(uuid),'Fixture'); assert.throws(()=>snapshot.clear(),/UnsupportedOperationException/);
  assert.match(file('/.minecraft/usernamecache.json').read(),/Fixture/);
  assert.equal(api('removeUsername','('+uuidDesc+')Z',uuid),true);
  assert.equal(api('getLastKnownUsername','('+uuidDesc+')Ljava/lang/String;',uuid),null);
  assert.equal(snapshot.get(uuid),'Fixture');
});

test('ingredient and recipe factories with the same key use their own descriptor tables',()=> {
  const rt=createRuntime(), p='net.minecraftforge.common.crafting.', h=p+'CraftingHelper';
  const ctx=make(rt,p+'JsonContext','(Ljava/lang/String;)V','fixture');
  const loc='net.minecraft.util.ResourceLocation', key=make(rt,loc,'(Ljava/lang/String;)V','fixture:shared');
  const ingredient={ $javaClass:IN },recipe={}, json={isJsonObject:()=>true,isJsonArray:()=>false,getAsJsonObject(){return this;},
    get:name=>name==='type'?{getAsString:()=>'shared'}:null};
  for (const [type,value] of [['IIngredientFactory',ingredient],['IRecipeFactory',recipe]]) {
    call(rt,undefined,h,'register','('+ref(loc)+ref(p+type)+')V',key,{parse:(context,source)=> {
      assert.equal(context,ctx); assert.equal(source,json); return value;
    }});
  }
  assert.equal(call(rt,undefined,h,'getIngredient','(Lcom/google/gson/JsonElement;'+ref(p+'JsonContext')+')'+ingredientRef,json,ctx),ingredient);
  assert.equal(call(rt,undefined,h,'getRecipe','(Lcom/google/gson/JsonObject;'+ref(p+'JsonContext')+')Lnet/minecraft/item/crafting/IRecipe;',json,ctx),recipe);
});
test('ore ingredients pick up registrations; criterion factories are keyed by ResourceLocation value',()=> {
  const rt=createRuntime(), {stack}=nativeFixtures(rt), ore='net.minecraftforge.oredict.', p='net.minecraftforge.advancements.critereon.';
  const stack1=stack(1), oreName='fixtureOre';
  const ingredient=make(rt,ore+'OreIngredient','(Ljava/lang/String;)V',oreName);
  assert.equal(ingredient.apply(stack1),false);
  call(rt,undefined,ore+'OreDictionary','registerOre','(Ljava/lang/String;'+stackRef+')V',oreName,stack1);
  assert.equal(ingredient.apply(stack1),true);
  assert.equal(ingredient.getMatchingStacks().length,1);
  const map=call(rt,undefined,p+'ItemPredicates','getPredicates','()Ljava/util/Map;');
  const key=make(rt,'net.minecraft.util.ResourceLocation','(Ljava/lang/String;)V','forge:ore_dict');
  const factory=call(rt,map,'java.util.Map','get','(Ljava/lang/Object;)Ljava/lang/Object;',key);
  const json={get:()=>({getAsString:()=>oreName})};
  const predicate=call(rt,factory,'java.util.function.Function','apply','(Ljava/lang/Object;)Ljava/lang/Object;',json);
  assert.equal(predicate.test(stack1),true); assert.equal(predicate.test(stack(-1)),false);
});

test('native lifecycle dispatches to the correct side and runs server workers at END', () => {
  const server = createRuntime({ side: 'SERVER' }), client = createRuntime();
  const prefix = 'net.minecraftforge.fml.common.gameevent.TickEvent$', workers = 'net.minecraftforge.common.WorldWorkerManager';
  const seen = [];
  const listen = (runtime, name, fn) => runtime.bus.registerOne(runtime.eventType(name), {}, fn, { priority: EventPriority.NORMAL });
  listen(server, prefix + 'ServerTickEvent', event => seen.push([event.side.name, event.getPhase().name]));
  listen(client, prefix.slice(0, -1), event => seen.push([event.side.name, event.getPhase().name]));
  let pending = true;
  call(server, undefined, workers, 'addWorker', '(' + ref(workers+'$IWorker') + ')V', {
    doWork() { seen.push('work'); pending = false; return true; }, hasWork: () => pending
  });
  server.nativeTick('START'); client.nativeTick('START'); client.nativeTick('END'); server.nativeTick('END');
  assert.deepEqual(seen, [['SERVER','START'],['CLIENT','START'],['CLIENT','END'],'work',['SERVER','END']]);
  const world = {}, chunk = {};
  listen(server, 'net.minecraftforge.event.world.WorldEvent$Load', event => assert.equal(event.getWorld(), world));
  listen(server, 'net.minecraftforge.event.world.ChunkEvent$Unload', event => {
    seen.push('unload'); assert.equal(event.getWorld(), world); assert.equal(event.getChunk(), chunk);
  });
  server.nativeWorld('Load', world); server.nativeChunk('Unload', chunk, world, 2, 3);
  assert.equal(seen.at(-1), 'unload');
  assert.equal(server.bus.lastFailure, null);
  pending = true;
  server.nativeServerStopping();
  server.nativeTick('START'); server.nativeTick('END');
  assert.equal(seen.filter(value => value === 'work').length, 1);
});

test('native resource callbacks forward filters and model reload evicts cached models', () => {
  const rt = createRuntime({ selectiveResourceReloadEnabled: true });
  const resource = 'net.minecraftforge.client.resource.', owner = resource+'SelectiveReloadStateHandler';
  const state = rt.getStatic(owner, 'INSTANCE', ref(owner)), filter = {test:()=>false}, manager = {};
  state.beginReload(filter);
  const seen = [];
  rt.nativeResourceListener({ $javaClass:resource+'ISelectiveResourceReloadListener',
    onResourceManagerReload(resources, predicate) { seen.push([resources,predicate]); } }, manager);
  assert.deepEqual(seen, [[manager,filter]]);
  state.endReload();
  const p='net.minecraftforge.client.model.', registry=p+'ModelLoaderRegistry', model={$javaClass:p+'IModel'};
  const loc=make(rt,'net.minecraft.util.ResourceLocation','(Ljava/lang/String;)V','fixture:model');
  const loader={ accepts:()=>true, loadModel:()=>model, func_110549_a: value=>seen.push(value) };
  call(rt,undefined,registry,'registerLoader','('+ref(p+'ICustomModelLoader')+')V',loader);
  call(rt,undefined,registry,'getModel','(Lnet/minecraft/util/ResourceLocation;)'+ref(p+'IModel'),loc);
  const loaded=()=>call(rt,undefined,registry,'loaded','(Lnet/minecraft/util/ResourceLocation;)Z',loc);
  assert.equal(loaded(),true);
  rt.nativeModelReload(manager);
  assert.equal(loaded(),false); assert.equal(seen.at(-1),manager);
});
