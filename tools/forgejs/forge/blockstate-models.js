'use strict';
// Forge marker-v1 blockstates. State composition and model lookup are supplied
// by the renderer so this parser does not depend on TeaVM object layouts.
const list=value=>Array.isArray(value)?value:[value];
const object=value=>value!=null&&typeof value==='object'&&!Array.isArray(value);
const map=(value,key)=>Object.entries(value?.[key]??{});
const compare=(a,b)=>a<b?-1:a>b?1:0;
function readVariant(json,key){
  if(!object(json))throw new Error('Expected Forge variant object: '+key);
  const out={...json};
  if(json.weight!=null&&(!Number.isInteger(json.weight)||json.weight<1))throw new Error('Variant weights must be positive integers');
  for(const k of ['x','y'])if(json[k]!=null&&(!Number.isInteger(json[k])||json[k]%90!==0))throw new Error('Invalid model rotation: '+json[k]);
  if(json.submodel!=null){if(!key)throw new Error('Defaults may not contain a simple submodel');out.submodel={...json.submodel};}
  if(json.submodels!=null){
    out.submodels=Object.fromEntries(map(json,'submodels').map(([name,variants])=>[name,list(variants).map(v=>readVariant(v,null))]));
  }
  return out;
}
function inherit(child,parent){
  return {...parent,...child,textures:{...parent?.textures,...child?.textures},custom:{...parent?.custom,...child?.custom},
    submodels:{...parent?.submodels,...child?.submodels}};
}
function products(groups,accept,prefix=[],index=0){
  if(index===groups.length){accept(prefix);return;}
  for(const item of groups[index])products(groups,accept,prefix.concat([item]),index+1);
}
function expandV1(json){
  if(!object(json.variants))throw new Error('Forge blockstate requires variants');
  const defaults=readVariant(json.defaults??{},null),condensed=new Map(),specific=new Map(),expanded=new Map();
  for(const [key,value] of Object.entries(json.variants)){
    if(!key.includes('=')&&object(value)&&Object.keys(value).length&&Object.values(value).every(object)&&
      !Object.keys(value).some(name=>['model','textures','transform','custom','submodel','submodels'].includes(name))){
      condensed.set(key,Object.entries(value).map(([v,json])=>[key+'='+v,readVariant(json,key+'='+v)]));
    }else specific.set(key,list(value).map(v=>readVariant(v,key)));
  }
  if(condensed.size)products([...condensed].sort(([a],[b])=>compare(a,b)).map(([,v])=>v),permutation=>{
    const key=permutation.map(([name])=>name).join(',');
    expanded.set(key,[permutation.reduce((base,[,value])=>inherit(base,value),{})]);
  });
  for(const [key,variants] of specific){const base=expanded.get(key)??[{}];expanded.set(key,variants.flatMap(v=>base.map(b=>inherit(v,b))));}
  const out=new Map();
  for(const [key,variants] of expanded){
    const result=[];
    for(const variant of variants){
      const expandedVariant=inherit(variant,defaults),parts={...expandedVariant.submodels};
      if(expandedVariant.submodel)parts[key]=[readVariant(expandedVariant.submodel,null)];
      products(Object.keys(parts).sort().map(name=>parts[name].map(part=>[name,{...part,textures:{...expandedVariant.textures,...part.textures}}])),chosen=>{
        const submodels=Object.fromEntries(chosen);
        result.push({...expandedVariant,submodels,weight:(expandedVariant.weight??1)*chosen.reduce((w,[,part])=>w*(part.weight??1),1),uvlock:expandedVariant.uvlock??false});
      });
    }
    out.set(key,result);
  }
  return out;
}
function loadBlockstate(input,location,vanilla){
  const json=typeof input==='string'?JSON.parse(input):input;
  if(json?.forge_marker!==1)return vanilla(json,location);
  return {location,variants:expandV1(json),multipart:null};
}
const apply=(model,name,...args)=>typeof model[name]==='function'?model[name](...args):model;
function processVariant(variant,base,host){
  const missing=host.missing(),hasBase=base!=null&&base!==missing;
  const hooks=(model,v)=>{
    model=apply(model,'process',new Map(map(v,'custom').map(([k,value])=>[k,value===null?null:JSON.stringify(value)])));
    model=apply(model,'retexture',new Map(map(v,'textures')));
    if(v.smooth!=null)model=apply(model,'smoothLighting',v.smooth);
    if(v.gui3d!=null)model=apply(model,'gui3d',v.gui3d);
    return apply(model,'uvlock',v.uvlock??false);
  };
  const parts=new Map(map(variant,'submodels').map(([name,v])=>[name,[hooks(v.model?host.lookup(v.model)??missing:missing,v),host.state(v)]]));
  if(!parts.size)return hasBase?hooks(base,variant):missing;
  return new MultiModel(variant.model,hasBase?hooks(base,variant):null,parts,host);
}
const forwards=['isAmbientOcclusion','isGui3d','isBuiltInRenderer','getParticleTexture','getItemCameraTransforms'];
function forward(target,base){for(const name of forwards)target[name]=(...args)=>base[name]?.(...args);return target;}
function buildComposite(location,base,parts,host){
  const first=base??parts.values().next().value;
  if(!first)throw new Error('No base model or submodel provided for '+location);
  const model=forward({ getQuads(...args){return [...(base?.getQuads(...args)??[]),...[...parts.values()].flatMap(part=>Array.from(part.getQuads(...args)))];} },first);
  model.handlePerspective=type=>{
    const [next,matrix]=base?.handlePerspective?.(type)??[base,null];
    return [next!==base?buildComposite(location,next,parts,host):model,matrix];
  };
  model.getOverrides=()=>({handleItemState(original,...args){
    if(original!==model)return original;
    const override=child=>child?.getOverrides?.().handleItemState(child,...args)??child;
    const next=override(base),children=new Map([...parts].map(([key,child])=>[key,override(child)]));
    return next!==base||[...parts].some(([key,child])=>children.get(key)!==child)?buildComposite(location,next,children,host):model;
  }});
  return model;
}
class MultiModel {
  constructor(location,base,parts,host){Object.assign(this,{location,base,parts:new Map(parts),host});}
  collect(method){const unique=new Map();for(const model of [this.base,...[...this.parts.values()].map(([p])=>p)].filter(Boolean))for(const value of model[method]?.()??[])unique.set(String(value),value);return [...unique.values()];}
  getDependencies(){return this.collect('getDependencies');}getTextures(){return this.collect('getTextures');}
  bake(state,format,texture){
    const base=this.base?.bake(state,format,texture),parts=new Map([...this.parts].map(([name,[part,local]])=>[name,part.bake(this.host.compose(state,local),format,texture)]));
    if(!base&&!parts.size)return this.host.missing().bake(state,format,texture);
    return buildComposite(this.location,base,parts,this.host);
  }
}
class MultiLayerModel {
  constructor(models,host){this.models=new Map(models);this.host=host;}
  getDependencies(){return [...this.models.values()];}
  process(custom){
    const models=new Map();for(const [key,value] of custom)if(key==='base'||this.host.layers.includes(key)){
      const location=JSON.parse(value);models.set(key,typeof location==='string'?location:'builtin/missing#missing');
    }return new MultiLayerModel(models,this.host);
  }
  bake(state,format,texture){
    const host=this.host, missing=host.missing(),fallback=missing.bake(missing.getDefaultState(),format,texture);
    const models=new Map();
    for(const [layer,loc] of this.models){const model=host.lookup(loc)??missing;models.set(layer,model.bake(host.compose(state,model.getDefaultState()),format,texture));}
    const base=models.get('base')??fallback;
    const model=forward({getQuads(...args){const layer=host.renderLayer();return layer==null?[...models.values()].flatMap(m=>Array.from(m.getQuads(...args))):(models.get(layer)??fallback).getQuads(...args);},
      getOverrides:()=>base.getOverrides?.(),handlePerspective:type=>[model,host.perspective?.(state,type)??null]},base);
    return model;
  }
}
module.exports={loadBlockstate,expandV1,processVariant,MultiModel,MultiLayerModel};
