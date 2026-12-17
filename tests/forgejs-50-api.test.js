'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createRuntime}=require('../tools/forgejs/forge/runtime');
const {Configuration,Property}=require('../tools/forgejs/forge/config');
const {JavaList,ImmutableJavaMap}=require('../tools/forgejs/forge/jdk');
const {ImmutableList}=require('../tools/forgejs/forge/immutable-collections');
const {JavaThrowable}=require('../tools/forgejs/forge/java-lang');
const {EventPriority}=require('../tools/forgejs/eventbus');
const ref=n=>'L'+n.replace(/\./g,'/')+';', S='Ljava/lang/String;', O='Ljava/lang/Object;';
const make=(rt,n,d,...args)=>{const h=rt.newObject(n);rt.construct(h,n,d,args);return h.$instance;};
const call=(rt,v,owner,name,desc,...args)=>rt.invoke({receiver:v,owner,name,desc,args,kind:v===undefined?'invokestatic':'invokevirtual'});
const location=(rt,text)=>make(rt,'net.minecraft.util.ResourceLocation','('+S+')V',text);
const state=(rt,x=0)=>make(rt,'net.minecraftforge.common.model.TRSRTransformation','(Ljavax/vecmath/Vector3f;Ljavax/vecmath/Quat4f;Ljavax/vecmath/Vector3f;Ljavax/vecmath/Quat4f;)V',{x,y:0,z:0},null,null,null);
test('model loaders resolve normalized locations, use defaults, and reject ambiguous loaders',()=> {
  const missing={}, rt=createRuntime({missingModel:()=>missing}), p='net.minecraftforge.client.model.', registry=p+'ModelLoaderRegistry', loc='Lnet/minecraft/util/ResourceLocation;';
  const go=(n,d,...args)=>call(rt,undefined,registry,n,d,...args);
  const model={$javaClass:p+'IModel'}, first={accepts:v=>v.toString()==='fixture:models/one',loadModel:()=>model};
  go('registerLoader','('+ref(p+'ICustomModelLoader')+')V',first);
  const one=location(rt,'fixture:one'),other=location(rt,'fixture:other');
  assert.equal(go('getModel','('+loc+')'+ref(p+'IModel'),one),model);
  assert.equal(go('loaded','('+loc+')Z',one),true);
  assert.equal(go('getModelOrMissing','('+loc+')'+ref(p+'IModel'),other),missing);
  assert.equal(call(rt,model,p+'IModel','gui3d','(Z)'+ref(p+'IModel'),false),model);
  assert.equal(call(rt,model,p+'IModel','getDefaultState','()Lnet/minecraftforge/common/model/IModelState;').isIdentity(),true);
  go('registerLoader','('+ref(p+'ICustomModelLoader')+')V',{...first});
  go('clearModelCache','(Lnet/minecraft/client/resources/IResourceManager;)V',{});
  assert.throws(()=>go('getModel','('+loc+')'+ref(p+'IModel'),one),/Two loaders/);
  const reloads=[], listener={$javaClass:p+'ICustomModelLoader',onResourceManagerReload:manager=>reloads.push(manager)};
  const resources={}, desc='(Lnet/minecraft/client/resources/IResourceManager;Ljava/util/function/Predicate;)V';
  call(rt,listener,p+'ICustomModelLoader','onResourceManagerReload',desc,resources,{test:()=>false});
  call(rt,listener,p+'ICustomModelLoader','onResourceManagerReload',desc,resources,{test:type=>type.$enumName==='MODELS'});
  assert.deepEqual(reloads,[resources]);
});
test('perspective maps apply transformations and baked item models choose GUI-facing quads',()=> {
  const rt=createRuntime(), p='net.minecraftforge.client.model.', native='net.minecraft.client.renderer.block.model.', cam=native+'ItemCameraTransforms$TransformType';
  const gui={$enumName:'GUI'}, other={$enumName:'GROUND'};
  rt.putStatic(cam,'GUI',ref(cam),gui);
  const parent={func_177556_c:()=>true}, t=state(rt,3), map=new ImmutableJavaMap([[other,t]]);
  const baked=native+'IBakedModel', wrapper=make(rt,p+'PerspectiveMapWrapper','('+ref(baked)+'Lcom/google/common/collect/ImmutableMap;)V',parent,map);
  assert.equal(wrapper.isGui3d(),true);
  assert.equal(wrapper.handlePerspective(other).getRight().m03,3);
  assert.equal(wrapper.handlePerspective(gui).getRight(),null);
  const front={func_178210_d:()=>({$enumName:'SOUTH'})}, back={func_178210_d:()=>({$enumName:'NORTH'})};
  const item=make(rt,p+'BakedItemModel','(Lcom/google/common/collect/ImmutableList;Lnet/minecraft/client/renderer/texture/TextureAtlasSprite;Lcom/google/common/collect/ImmutableMap;Lnet/minecraft/client/renderer/block/model/ItemOverrideList;)V',new ImmutableList([front,back]),{},map,{});
  assert.equal(item.getQuads(null,null).size(),2);
  assert.deepEqual([...rt.collectionItems(item.handlePerspective(gui).getLeft().getQuads(null,null))],[front]);
  assert.equal(item.getQuads(null,{}).size(),0);
});
test('LightUtil round trips float and normalized byte elements and batches four vertices into a buffer',()=> {
  const rt=createRuntime(), p='net.minecraftforge.client.model.pipeline.', f='Lnet/minecraft/client/renderer/vertex/VertexFormat;';
  const kind={$enumName:'POSITION'}, color={$enumName:'COLOR'};
  const entry=(name,size,n,u)=>({func_177367_b:()=>({$enumName:name,func_177395_a:()=>size}),func_177370_d:()=>n,func_177375_c:()=>u,func_177369_e:()=>0});
  const elements=[entry('FLOAT',4,1,kind),entry('UBYTE',1,4,color)];
  const format={func_177345_h:()=>2,func_177338_f:()=>8,func_181720_d:i=>i*4,func_177348_c:i=>elements[i]};
  const light=(n,d,...args)=>call(rt,undefined,p+'LightUtil',n,d,...args);
  const packed=Array(8).fill(0); light('pack','([F[I'+f+'II)V',[1.25],packed,format,1,0);
  const data=[0,0,0,0]; light('unpack','([I[F'+f+'II)V',packed,data,format,1,0);
  assert.equal(data[0],1.25);
  const out=[];
  const buffer={func_178973_g:()=>format,isColorDisabled:()=>false,func_178981_a:d=>out.push([...d]),func_178987_a:(...a)=>out.push(a)};
  const consumer=make(rt,p+'VertexBufferConsumer','(Lnet/minecraft/client/renderer/BufferBuilder;)V',buffer);
  consumer.setOffset({func_177958_n:()=>1,func_177956_o:()=>2,func_177952_p:()=>3});
  for(let v=0;v<4;v++){consumer.put(0,[v+.5]);consumer.put(1,[1,0,.5,1]);}
  assert.equal(out.length,2); assert.deepEqual(out[1],[1,2,3]);
  light('unpack','([I[F'+f+'II)V',out[0],data,format,3,1);
  assert.deepEqual(data,[1,0,Math.fround(128/255),1]);
});
test('config fields map typed values and apply metadata to backing properties',()=> {
  const rt=createRuntime(), p='net.minecraftforge.common.config.', holder={enabled:true};
  const field={name:'enabled',getType:()=>rt.classToken('boolean'),getName:()=> 'enabled',getAnnotation:()=>null,setAccessible:()=>{},get:o=>o.enabled,set:(o,v)=>{o.enabled=v;}};
  const key='general.enabled', wrapper=call(rt,undefined,p+'FieldWrapper','get','(Ljava/lang/Object;Ljava/lang/reflect/Field;'+S+')'+ref(p+'IFieldWrapper'),holder,field,'general');
  assert.equal(rt.isInstance(wrapper,p+'IFieldWrapper'),true);
  assert.deepEqual([...wrapper.getKeys()],[key]); assert.equal(wrapper.getValue(key),true);
  wrapper.setValue(key,false); assert.equal(holder.enabled,false);
  const cfg=new Configuration(null), prop=new Property('enabled','true','B');
  cfg.getCategory('general').put(prop); wrapper.setupConfiguration(cfg,'Example','fixture.enabled',true,false,true);
  assert.equal(prop.getLanguageKey(),'fixture.enabled');assert.equal(prop.mcRestart,true);
  const adapter=wrapper.getTypeAdapter(); assert.equal(adapter.getType().$enumName,'BOOLEAN'); assert.equal(adapter.getValue(prop),true);
  adapter.setDefaultValue(prop,false);adapter.setValue(prop,false); assert.equal(prop.defaultValue,'false');assert.equal(adapter.getValue(prop),false);
  const boxed=rt.getStatic(p+'TypeAdapters','IntA',ref(p+'ITypeAdapter')), list=new Property('list',['5','7'],'I',true);
  assert.equal(boxed.isArrayAdapter(),true); assert.deepEqual([...boxed.getValue(list)],[5,7]);
});
test('config widget clicks, visibility, truncation and slider updates use Forge control rules',()=> {
  const rt=createRuntime(), p='net.minecraftforge.fml.client.config.', mc='net.minecraft.client.Minecraft';
  const font={func_78256_a:s=>s.length*6,func_78269_a:(s,w)=>s.slice(0,Math.max(0,Math.floor(w/6))),func_175063_a:()=>0};
  const game={field_71466_p:font}; rt.client.mount(mc,'getMinecraft',()=>game);
  const chk=make(rt,p+'GuiCheckBox','(III'+S+'Z)V',1,5,5,'On',false);
  assert.equal(chk.mousePressed(game,7,7),true); assert.equal(chk.isChecked(),true);
  chk.enabled=false;assert.equal(chk.mousePressed(game,7,7),false);
  const ext=make(rt,p+'GuiButtonExt','(IIIII'+S+')V',2,0,0,42,20,'large title');
  assert.equal(ext.elide(font,'large title'),'lar...');
  const glyph=make(rt,p+'GuiUnicodeGlyphButton','(IIIII'+S+S+'F)V',3,0,0,80,20,'Try','✓',2);
  assert.equal(rt.isInstance(glyph,p+'GuiButtonExt'),true); assert.equal(glyph.glyph,'✓');
  const updates=[], s=make(rt,p+'GuiSlider','(III'+S+'DDD'+ref(p+'GuiSlider$ISlider')+')V',4,0,0,'Quality ',0,10,5,{onChangeSliderValue:v=>updates.push(v.getValue())});
  s.mousePressed(game,4,5); s.move(1000); s.mouseReleased();
  assert.deepEqual(updates,[0,10]);assert.equal(s.dragging,false); assert.equal(s.displayString,'Quality 10.0');
  assert.equal(call(rt,undefined,p+'GuiUtils','getColorCode','(CZ)I',97,true),5635925);
});
test('Forge gradient and tooltip delegate to native GUI using the supplied z and boxed lines',()=> {
  const p='net.minecraftforge.fml.client.config.', mc='net.minecraft.client.Minecraft', gui='net.minecraft.client.gui.Gui', screen='net.minecraft.client.gui.GuiScreen';
  const srg=require('../tools/forgejs/symbols/srg').fromJson(require('../tools/forgejs/data/mcp-1.12.2.json'));
  const rt=createRuntime({srg,nativeArgument:(type,value)=>({$characters:{data:[...value].map(c=>c.charCodeAt(0))}})});
  const calls=[], font={}, game={$renderItem:{$zLevel0:0},field_71466_p:font};
  rt.client.mount(mc,'getMinecraft',()=>game);
  rt.client.mount(gui,'drawGradientRect',(receiver,...args)=>calls.push(['gradient',receiver.$zLevel,...args]));
  rt.client.mount(screen,'drawHoveringText',(receiver,list,x,y)=>calls.push(['tooltip',receiver.$width7,receiver.$height10,receiver.$fontRendererObj0,list.$size(),list.$get2(0).$characters.data,x,y]));
  call(rt,undefined,p+'GuiUtils','drawGradientRect','(IIIIIII)V',0,2,3,4,5,6,7);
  call(rt,undefined,p+'GuiUtils','drawHoveringText','(Lnet/minecraft/item/ItemStack;Ljava/util/List;IIIIILnet/minecraft/client/gui/FontRenderer;)V',{},new JavaList(['x']),8,9,100,80,-1,font);
  assert.deepEqual(calls,[['gradient',0,2,3,4,5,6,7],['tooltip',100,80,font,1,[120],8,9]]);
});
test('terrain helpers post to the proper bus and carry generator changes and denial',()=> {
  const rt=createRuntime(), p='net.minecraftforge.event.terraingen.', terrain=p+'TerrainGen', source={}, out={};
  const mapName=p+'InitMapGenEvent', oreName=p+'OreGenEvent$GenerateMinable';
  const set=rt.eventType(mapName), get=rt.eventType(oreName);
  rt.terrainBus.registerOne(set,{},e=>e.setNewGen(out),{priority:EventPriority.NORMAL,receiveCanceled:false});
  const oreBus=rt.getStatic('net.minecraftforge.common.MinecraftForge','ORE_GEN_BUS','Lnet/minecraftforge/fml/common/eventhandler/EventBus;');
  let seen=0;
  oreBus.registerOne(get,{},e=>{seen++;e.setResult('DENY');},{priority:EventPriority.NORMAL,receiveCanceled:false});
  const mapGen='Lnet/minecraft/world/gen/MapGenBase;';
  assert.equal(call(rt,undefined,terrain,'getModdedMapGen','('+mapGen+ref(mapName+'$EventType')+')'+mapGen,source,{}),out);
  assert.equal(call(rt,undefined,terrain,'generateOre','(Lnet/minecraft/world/World;Ljava/util/Random;Lnet/minecraft/world/gen/feature/WorldGenerator;Lnet/minecraft/util/math/BlockPos;'+ref(oreName+'$EventType')+')Z',{},{},{},{},{}),false);
  assert.equal(seen,1);
});
test('PacketUtil keeps full item tags, and JSON NBT parsing wraps syntax failures',()=> {
  const rt=createRuntime(), util='net.minecraftforge.common.util.', stack='net.minecraft.item.ItemStack';
  const tag={}, item={func_77645_m:()=>false,func_77651_p:()=>true};
  const value={func_190926_b:()=>false,func_77973_b:()=>item,func_190916_E:()=>3,func_77960_j:()=>12,func_77978_p:()=>tag};
  rt.client.mount('net.minecraft.item.Item','func_150891_b',()=>41);
  const output=[], buffer={writeShort:x=>output.push(['short',x]),writeByte:x=>output.push(['byte',x]),func_150786_a:x=>output.push(['tag',x])};
  const w=v=>call(rt,undefined,util+'PacketUtil','writeItemStackFromClientToServer','(Lnet/minecraft/network/PacketBuffer;'+ref(stack)+')V',buffer,v);
  w(value); w({func_190926_b:()=>true});
  assert.deepEqual(output,[['short',41],['byte',3],['short',12],['tag',tag],['short',-1]]);
  assert.equal(rt.getStatic(util+'Constants$NBT','TAG_LONG_ARRAY','I'),12);
  rt.client.mount('net.minecraft.util.JsonUtils','func_151204_g',(_,json,key)=>key in json);
  rt.client.mount('net.minecraft.util.JsonUtils','func_151200_h',(_,json,key)=>json[key]);
  rt.client.mount('net.minecraft.nbt.JsonToNBT','func_180713_a',(_,s)=>{if(s!=='{}')throw new JavaThrowable('net.minecraft.nbt.NBTException','bad');return tag;});
  const read=json=>call(rt,undefined,util+'JsonUtils','readNBT','(Lcom/google/gson/JsonObject;'+S+')Lnet/minecraft/nbt/NBTTagCompound;',
    {has:k=>k in json,get:k=>({getAsString:()=>json[k]})},'tag');
  assert.equal(read({}),null);assert.equal(read({tag:'{}'}),tag);assert.throws(()=>read({tag:'bad'}),/Malformed NBT tag/);
});
test('player drop events carry Forge looting callback results and the original mutable drops',()=> {
  const rt=createRuntime();
  const event='net.minecraftforge.event.entity.player.PlayerDropsEvent', living='net.minecraft.entity.EntityLivingBase';
  const target={$javaClass:living}, source={func_76346_g:()=>target}, drops=new JavaList([{}]);
  rt.client.mount('net.minecraft.enchantment.EnchantmentHelper','func_185283_h',()=>2);
  rt.bus.registerOne(rt.eventType('net.minecraftforge.event.entity.living.LootingLevelEvent'),{},e=>e.setLootingLevel(e.getLootingLevel()+2),{priority:EventPriority.NORMAL,receiveCanceled:false});
  const payload=make(rt,event,'(Lnet/minecraft/entity/player/EntityPlayer;Lnet/minecraft/util/DamageSource;Ljava/util/List;Z)V',target,source,drops,true);
  assert.equal(payload.getEntityPlayer(),target);assert.equal(payload.getDrops(),drops);assert.equal(payload.getLootingLevel(),4);assert.equal(payload.isCancelable(),true);
});

test('deferred biome decorators transfer configuration and use event-supplied replacements',()=> {
  const rt=createRuntime(), p='net.minecraftforge.event.terraingen.', owner=p+'DeferredBiomeDecorator';
  const wrapped={}, calls=[], replacement={func_180292_a:(...args)=>calls.push(args)};
  const d=make(rt,owner,'(Lnet/minecraft/world/biome/BiomeDecorator;)V',wrapped);
  d.field_76802_A=7;
  rt.terrainBus.registerOne(rt.eventType(p+'BiomeEvent$CreateDecorator'),{},event=>{
    assert.equal(event.getOriginalBiomeDecorator().field_76802_A,7); event.setNewBiomeDecorator(replacement);
  },{priority:EventPriority.NORMAL,receiveCanceled:false});
  const biome={}, world={}, random={}, pos={};
  d.decorate(world,random,biome,pos);
  assert.equal(biome.field_76760_I,replacement);assert.deepEqual(calls,[[world,random,biome,pos]]);
});

test('immutable JSON adapters pass a transformed list type to Gson and freeze the resulting collection',()=> {
  const rt=createRuntime(), name='net.minecraftforge.common.util.JsonUtils$ImmutableListTypeAdapter';
  const adapter=rt.getStatic(name,'INSTANCE',ref(name)), json={}, item=rt.classToken('java.lang.String');
  const type={getActualTypeArguments:()=>[item]}, ctx={deserialize(value,token){
    assert.equal(value,json);assert.equal(token.getRawType().$class,'java.util.List');assert.deepEqual(token.getActualTypeArguments(),[item]);
    return new JavaList(['fixture']);
  }};
  const result=call(rt,adapter,name,'deserialize','(Lcom/google/gson/JsonElement;Ljava/lang/reflect/Type;Lcom/google/gson/JsonDeserializationContext;)Lcom/google/common/collect/ImmutableList;',json,type,ctx);
  assert.equal(result.get(0),'fixture');assert.throws(()=>result.clear(),/UnsupportedOperationException/);
});

test('item model registrations register dependency textures before baking and select exact metadata', () => {
  const rt = createRuntime(), p='net.minecraftforge.client.model.', item={}, format={}, sprite={}, baked={};
  const modelLoc=location(rt,'fixture:item'), depLoc=location(rt,'fixture:dependency');
  const tex=location(rt,'fixture:items/main'), depTex=location(rt,'fixture:items/dependency');
  const seen=[];
  const dependency={$javaClass:p+'IModel', getTextures:()=>new JavaList([depTex])};
  const model={$javaClass:p+'IModel', getTextures:()=>new JavaList([tex]), getDependencies:()=>new JavaList([depLoc]),
    bake(state, useFormat, getSprite) {
      assert.equal(state.isIdentity(),true); assert.equal(useFormat,format);
      assert.equal(call(rt,getSprite,'java.util.function.Function','apply','(Ljava/lang/Object;)Ljava/lang/Object;',tex),sprite);
      seen.push('bake'); return baked;
    }};
  call(rt,undefined,p+'ModelLoaderRegistry','registerLoader','('+ref(p+'ICustomModelLoader')+')V',{
    accepts: loc=>loc.toString().startsWith('fixture:models/'), loadModel: loc=>loc.toString().endsWith('/dependency')?dependency:model
  });
  call(rt,undefined,p+'ModelLoader','setCustomModelResourceLocation','(Lnet/minecraft/item/Item;ILnet/minecraft/client/renderer/block/model/ModelResourceLocation;)V',item,2,modelLoc);
  const plan=rt.nativePrepareItemModels(name=>seen.push(name));
  assert.deepEqual(seen,['fixture:items/main','fixture:items/dependency']);
  assert.equal(rt.nativeItemModel(item,2),null);
  rt.nativeBakeItemModels(plan,format,name=>{assert.equal(name,'fixture:items/main');return sprite;});
  assert.equal(rt.nativeItemModel(item,2),baked);
  assert.equal(rt.nativeItemModel(item,1),null);
  assert.deepEqual(seen,['fixture:items/main','fixture:items/dependency','bake']);
});
