'use strict';
const { JavaThrowable }=require('./java-lang');
const { ImmutableList }=require('./immutable-collections');
const { ImmutableJavaMap, ImmutableSetView }=require('./jdk');
const { ResourceLocation }=require('./minecraft');
const P='net.minecraftforge.client.model.', IM=P+'IModel', LOADER=P+'ICustomModelLoader', REG=P+'ModelLoaderRegistry';
const B='net.minecraft.client.renderer.block.model.', BM=B+'IBakedModel', CAM=B+'ItemCameraTransforms', KIND=CAM+'$TransformType';
const TR='net.minecraftforge.common.model.TRSRTransformation', STATE='net.minecraftforge.common.model.IModelState';
const SEL='net.minecraftforge.client.resource.ISelectiveResourceReloadListener', RES='net.minecraft.client.resources.IResourceManager';
const LOC='net.minecraft.util.ResourceLocation', TEX='net.minecraft.client.renderer.texture.TextureAtlasSprite';
const ref=n=>'L'+n.replace(/\./g,'/')+';', STR='Ljava/lang/String;', COL='Ljava/util/Collection;', LIST='Ljava/util/List;', OPT='Ljava/util/Optional;', MAP='Lcom/google/common/collect/ImmutableMap;', PRED='Ljava/util/function/Predicate;';
const MODEL=ref(IM), MR=ref(RES), BAKE='('+ref(STATE)+'Lnet/minecraft/client/renderer/vertex/VertexFormat;Ljava/util/function/Function;)'+ref(BM);
const PAIR='org.apache.commons.lang3.tuple.Pair', WRAP=P+'PerspectiveMapWrapper', ITEM=P+'BakedItemModel';
function createModelLoaders({call,items,create,instanceOf,staticField,registerNative,missingModel,log}) {
  const mountedLoaders = new Set();
  const parents={ [LOADER]:[SEL], [WRAP]:[BM], [ITEM]:[BM] },constructors={},statics={};
  const run=(v,o,n,d,...args)=>call(v,o,n,d,args);
  const empty=new ImmutableList([]), locText=v=>run(v,LOC,'toString','()'+STR);
  const none=()=>run(undefined,'java.util.Optional','empty','()'+OPT);
  const some=v=>run(undefined,'java.util.Optional','of','(Ljava/lang/Object;)'+OPT,v);
  const identity=()=>run(undefined,TR,'identity','()'+ref(TR));
  const orElse=(value,other)=>run(value,'java.util.Optional','orElse','(Ljava/lang/Object;)Ljava/lang/Object;',other);
  const bind=(name,C,sigs)=>{Object.defineProperty(C.prototype,'$javaClass',{value:name}); constructors[name]=Object.fromEntries(sigs.map(d=>[d,args=>new C(...args)]));};
  const key=location=>[instanceOf(location,B+'ModelResourceLocation')?'variant:':'location:',locText(location)].join('');
  const cache=new Map(),aliases=new Map(),textures=new Map(),loaders=new Set(),loading=[];
  const fail=(message,cause)=>{const e=new JavaThrowable(REG+'$LoaderException',message); e.$cause=cause??null; throw e;};
  const actual=location=> {
    if(instanceOf(location,B+'ModelResourceLocation')) return location;
    const p=run(location,LOC,'getPath','()'+STR);
    return p.startsWith('builtin/') ? location : new ResourceLocation(run(location,LOC,'getNamespace','()'+STR),'models/'+p);
  };
  const missing=()=> {
    const model=missingModel?.();
    if(!model) throw new JavaThrowable('java.lang.IllegalStateException','Using ModelLoaderRegistry before a missing model is available');
    return model;
  };
  function getModel(location) {
    const k=key(location); if(cache.has(k)) return cache.get(k);
    if(loading.includes(k)) fail('Circular model dependencies: '+[...loading,k].join(', '));
    loading.push(k); let value;
    try {
      if(aliases.has(k)) return getModel(aliases.get(k));
      const mapped=actual(location); let selected=null;
      for(const loader of loaders) {
        let accepts;
        try { accepts=run(loader,LOADER,'accepts','('+ref(LOC)+')Z',mapped); }
        catch(e) { fail('Exception checking if model '+locText(location)+' can be loaded',e); }
        if(!accepts) continue;
        if(selected) fail('Two loaders want to load model '+locText(location));
        selected=loader;
      }
      if(!selected) fail('No suitable loader found for model '+locText(location));
      try { value=run(selected,LOADER,'loadModel','('+ref(LOC)+')'+MODEL,mapped); }
      catch(e) { fail('Exception loading model '+locText(location),e); }
      if(value==null || value===missingModel?.()) fail('Loader returned a missing model for '+locText(location));
      for(const texture of items(run(value,IM,'getTextures','()'+COL))) textures.set(key(texture),texture);
    } finally { loading.pop(); }
    cache.set(k,value);
    for(const dependency of items(run(value,IM,'getDependencies','()'+COL))) getModelOrMissing(dependency);
    return value;
  }
  function getModelOrMissing(location) { try { return getModel(location); } catch(error) { return missing(); } }
  statics[REG]={ registerLoader(loader){ if (loaders.has(loader)) return; loaders.add(loader); if (registerNative?.(loader)) mountedLoaders.add(loader); }, loaded:v=>cache.has(key(v)),getActualLocation:actual,getModel,getModelOrMissing,
    getModelOrLogError(location,message) { try {return getModel(location);} catch(error) {log.error?.(message,error);return missing();} },
    getMissingModel:missing,addAlias:(from,to)=>{aliases.set(key(from),to);},
    clearModelCache(){ cache.clear(); aliases.clear(); textures.clear(); }, getTextures:()=>new ImmutableSetView(textures.values()) };
  // Explicit item/metadata registrations mirror Forge's ModelLoader entry
  // point. Bake against the active block atlas, never against a synthetic sprite.
  const itemLocations = new Map(), stateMappers = new Map();
  const stateMapper = 'net.minecraft.client.renderer.block.statemap.IStateMapper';
  let bakedItems = new Map(), bakedBlocks = new Map();
  statics[P+'ModelLoader'] = {
    setCustomStateMapper(block, mapper) {
      if (block == null || mapper == null) throw new JavaThrowable('java.lang.NullPointerException');
      stateMappers.set(block, mapper);
    },
    setCustomModelResourceLocation(item, metadata, location) {
      if (item == null || location == null) throw new JavaThrowable('java.lang.NullPointerException');
      let variants = itemLocations.get(item);
      if (!variants) itemLocations.set(item, variants = new Map());
      variants.set(metadata | 0, location);
    }
  };
  function prepareItems(registerTexture) {
    const planned = [];
    const seen = new Set(), visiting = new Set();
    function stitch(model) {
      if (seen.has(model) || visiting.has(model)) return;
      visiting.add(model);
      try {
        for (const texture of items(run(model, IM, 'getTextures', '()'+COL))) registerTexture(locText(texture));
        for (const dependency of items(run(model, IM, 'getDependencies', '()'+COL))) stitch(getModel(dependency));
        seen.add(model);
      } finally { visiting.delete(model); }
    }
    for (const [item, variants] of itemLocations) for (const [metadata, location] of variants) {
      try {
        const model = getModel(location);
        stitch(model);
        planned.push({ item, metadata, model });
      } catch (error) { log.error?.('Could not prepare item model ' + locText(location) + ': ' + error); }
    }
    for (const [block, mapper] of stateMappers) {
      try {
        const map = run(mapper, stateMapper, 'func_178130_a', '(Lnet/minecraft/block/Block;)Ljava/util/Map;', block);
        const entries = run(map, 'java.util.Map', 'entrySet', '()Ljava/util/Set;');
        for (const entry of items(entries)) {
          const blockState = run(entry, 'java.util.Map$Entry', 'getKey', '()Ljava/lang/Object;');
          const location = run(entry, 'java.util.Map$Entry', 'getValue', '()Ljava/lang/Object;');
          try {
            const model = getModel(location);
            stitch(model);
            planned.push({ blockState, model });
          } catch (error) { log.error?.('Could not prepare block-state model ' + locText(location) + ': ' + error); }
        }
      } catch (error) { log.error?.('Could not read block state mapper: ' + error); }
    }
    return planned;
  }
  function bakeItems(planned, format, sprite, blockFormat = format) {
    const next = new Map(), blocks = new Map();
    const lookup = { $javaClass: 'java.util.function.Function', apply: location => sprite(locText(location)) };
    for (const { item, metadata, model, blockState } of planned) {
      try {
        const state = run(model, IM, 'getDefaultState', '()'+ref(STATE));
        const baked = run(model, IM, 'bake', BAKE, state, blockState ? blockFormat : format, lookup);
        if (baked == null) continue;
        if (blockState) { blocks.set(blockState, baked); continue; }
        let variants = next.get(item);
        if (!variants) next.set(item, variants = new Map());
        variants.set(metadata, baked);
      } catch (error) { log.error?.('Could not bake custom model: ' + error); }
    }
    bakedItems = next;
    bakedBlocks = blocks;
  }
  function renderItem(item, metadata) { return bakedItems.get(item)?.get(metadata | 0) ?? null; }
  const pair=(a,b)=>run(undefined,PAIR,'of','(Ljava/lang/Object;Ljava/lang/Object;)'+ref(PAIR),a,b);
  const wrap=(parent)=>create(P+'BakedModelWrapper','('+ref(BM)+')V',[parent]);
  const transform=(a,type)=> a?.$javaClass?.includes('Map') || a instanceof ImmutableJavaMap ?
    run(a,'java.util.Map','get','(Ljava/lang/Object;)Ljava/lang/Object;',type) ?? identity() :
    orElse(run(a,STATE,'apply','('+OPT+')'+OPT,some(type)),identity());
  function perspective(model,transforms,type) {
    const tr=transform(transforms,type);
    return pair(model,run(tr,TR,'isIdentity','()Z')?null:run(run(undefined,TR,'blockCornerToCenter','('+ref(TR)+')'+ref(TR),tr),TR,'getMatrix','()Ljavax/vecmath/Matrix4f;'));
  }
  function stateTransforms(state) {
    const entries=[];
    const values=run(undefined,KIND,'values','()['+ref(KIND));
    for(const type of values.data??values) {
      const tr=orElse(run(state,STATE,'apply','('+OPT+')'+OPT,some(type)),null);
      if(tr!=null) entries.push([type,tr]);
    }
    return new ImmutableJavaMap(entries);
  }
  const bakedMethods=['getQuads','isAmbientOcclusion','isGui3d','isBuiltInRenderer','getParticleTexture','getItemCameraTransforms','getOverrides',
    'func_188616_a','func_177555_b','func_177556_c','func_188618_c','func_177554_e','func_177552_f','func_188617_f'];
  class Perspective {
    constructor(parent,transforms) {
      this.transforms=transforms; this.wrapper=wrap(parent);
    }
    handlePerspective(type) { return perspective(this,this.transforms,type); }
  }
  for(const name of bakedMethods) Perspective.prototype[name]=function (...args) { return this.wrapper[name](...args); };
  bind(WRAP,Perspective,['('+ref(BM)+MAP+')V','('+ref(BM)+ref(STATE)+')V']);
  statics[WRAP]={handlePerspective:perspective,getTransforms:stateTransforms};
  class BakedItem {
    constructor(quads,particle,transforms,overrides,untransformed=true) {
      Object.assign(this,{quads,particle,transforms,overrides}); this.guiModel=null;
      if(untransformed) {
        const gui=staticField(KIND,'GUI',ref(KIND));
        if(run(transform(transforms,gui),TR,'isIdentity','()Z')) this.guiModel=new GuiItem(this);
      }
    }
    getQuads(state,side) { return side==null?this.quads:empty; }
    isAmbientOcclusion() { return true; }
    isGui3d() { return false; }
    isBuiltInRenderer() { return false; }
    getParticleTexture() { return this.particle; }
    getOverrides() { return this.overrides; }
    getItemCameraTransforms() { return staticField(CAM,'field_178357_a',ref(CAM)); }
    handlePerspective(type) { return this.guiModel && run(type,'java.lang.Enum','name','()'+STR)==='GUI'?this.guiModel.handlePerspective(type):perspective(this,this.transforms,type); }
  }
  for(const [srg,name] of [['func_188616_a','getQuads'],['func_177555_b','isAmbientOcclusion'],['func_177556_c','isGui3d'],['func_188618_c','isBuiltInRenderer'],['func_177554_e','getParticleTexture'],['func_177552_f','getItemCameraTransforms'],['func_188617_f','getOverrides']]) {
    BakedItem.prototype[srg]=function (...args) { return this[name](...args); };
  }
  class GuiItem extends BakedItem {
    constructor(item) {
      const quads=new ImmutableList([...items(item.quads)].filter(q=>run(run(q,B+'BakedQuad','func_178210_d','()Lnet/minecraft/util/EnumFacing;'),'java.lang.Enum','name','()'+STR)==='SOUTH'));
      super(quads,item.particle,item.transforms,item.overrides,false); this.originalModel=item;
    }
    handlePerspective(type) { return run(type,'java.lang.Enum','name','()'+STR)==='GUI'?perspective(this,this.transforms,type):this.originalModel.handlePerspective(type); }
  }
  const bakedArgs='Lcom/google/common/collect/ImmutableList;'+ref(TEX)+MAP+ref(B+'ItemOverrideList');
  bind(ITEM,BakedItem,['('+bakedArgs+')V','('+bakedArgs+'Z)V']);
  bind(ITEM+'$BakedGuiItemModel',GuiItem,['('+ref(ITEM)+')V']); parents[ITEM+'$BakedGuiItemModel']=[ITEM];
  const defaults={getDependencies:['()'+COL,()=>empty],getTextures:['()'+COL,()=>empty],getDefaultState:['()'+ref(STATE),identity],
    getClip:['('+STR+')'+OPT,none],asVanillaModel:['()'+OPT,none],process:['('+MAP+')'+MODEL,v=>v],retexture:['('+MAP+')'+MODEL,v=>v],
    smoothLighting:['(Z)'+MODEL,v=>v],gui3d:['(Z)'+MODEL,v=>v],uvlock:['(Z)'+MODEL,v=>v]};
  function reload(manager, notify) {
    statics[REG].clearModelCache();
    for (const loader of loaders) {
      if (mountedLoaders.has(loader)) continue;
      try { notify(loader, manager); }
      catch (error) { log.error?.('Custom model loader reload failed', error); }
    }
  }
  return {parents,constructors,statics,reload,prepareItems,bakeItems,renderItem,renderBlock: state=>bakedBlocks.get(state) ?? null,types:[IM], defaults(owner,name,desc,receiver,args) {
    if(receiver==null) return null;
    if(typeof receiver[name] !== 'function' && (owner===IM || instanceOf(receiver,IM)) && defaults[name]?.[0]===desc) return ()=>defaults[name][1](receiver);
    if((owner===LOADER || owner===SEL && instanceOf(receiver,LOADER)) && name==='onResourceManagerReload' && desc==='('+MR+PRED+')V' &&
        (typeof receiver[name] !== 'function' || receiver[name].length<2)) {
      return ()=>{
        const resource='net.minecraftforge.client.resource.VanillaResourceType';
        if(run(args[1],'java.util.function.Predicate','test','(Ljava/lang/Object;)Z',staticField(resource,'MODELS',ref(resource)))) {
          run(receiver,LOADER,'onResourceManagerReload','('+MR+')V',args[0]);
        }
      };
    }
    return null;
  }};
}
module.exports={createModelLoaders};
