'use strict';
const {ItemLayerModel,convertTexture,genQuad,texturedQuad}=require('./item-mesh');
const white=-1;
function fluidContainerColor(stack,tint,host){const fluid=tint===1?host.getFluidContained(stack):null;return fluid?host.color(fluid.fluid,fluid):white;}
class ItemModelMesherForge {
  constructor(manager,{key=item=>item.delegate,metadata=stack=>stack.metadata,item=stack=>stack.item}={}){Object.assign(this,{manager,key,metadata,item,locations:new Map(),models:new Map()});}
  register(item,meta,location){const key=this.key(item),map=this.locations.get(key)??new Map(),baked=this.models.get(key)??new Map();map.set(meta,location);baked.set(meta,this.manager.getModel(location));this.locations.set(key,map);this.models.set(key,baked);}
  getItemModel(item,meta){return this.models.get(this.key(item))?.get(meta)??null;}
  getLocation(stack){return this.locations.get(this.key(this.item(stack)))?.get(this.metadata(stack))??null;}
  rebuildCache(){const next=new Map();for(const [key,locations] of this.locations)next.set(key,new Map([...locations].map(([meta,loc])=>[meta,this.manager.getModel(loc)])));this.models=next;}
}
const flag=(custom,key,before)=>{if(!custom.has(key))return before;const value=custom.get(key);if(value==='true')return true;if(value==='false')return false;throw new Error(`Expected boolean ${key}, got ${value}`);};
class ModelDynBucket {
  constructor(host,options={}){this.host=host;Object.assign(this,{base:null,liquid:null,cover:null,fluid:null,flipGas:false,tint:true},options);}
  getTextures(){return [...new Set([this.base,this.liquid,this.cover,this.fluid?.still].filter(Boolean))];}
  process(custom){return new ModelDynBucket(this.host,{...this,fluid:this.host.fluid(custom.get('fluid'))??this.fluid,flipGas:flag(custom,'flipGas',this.flipGas),tint:flag(custom,'applyTint',this.tint)});}
  retexture(textures){return new ModelDynBucket(this.host,{...this,base:textures.get('base')??this.base,liquid:textures.get('fluid')??this.liquid,cover:textures.get('cover')??this.cover});}
  bake(state,format,texture){
    const h=this.host,model=this,baseState=state,quads=[],cache=new Map(),perspective=h.perspective?.(state);
    if(this.flipGas&&this.fluid?.lighterThanAir)state=h.flipBucket(state);
    const transform=state?.transform;
    let particle=null;
    if(this.base){const base=new ItemLayerModel([this.base]).bake(state,format,texture);quads.push(...base.getQuads(null,null));particle=base.getParticleTexture();}
    if(this.liquid&&this.fluid){const mask=texture(this.liquid),fluid=texture(this.fluid.still),color=this.tint?(this.fluid.color??white):white;
      quads.push(...convertTexture(format,transform,mask,fluid,7.498/16,'NORTH',color,1),...convertTexture(format,transform,mask,fluid,8.502/16,'SOUTH',color,1));particle=fluid;}
    if(this.cover){const sprite=texture(this.cover);quads.push(genQuad(format,transform,0,0,16,16,7.496/16,sprite,'NORTH',white,2),genQuad(format,transform,0,0,16,16,8.504/16,sprite,'SOUTH',white,2));particle??=sprite;}
    const result={getQuads:(_state,side)=>side==null?quads.slice():[],getParticleTexture:()=>particle,handlePerspective:type=>[result,perspective?.get(type)??null],
      getOverrides:()=>({handleItemState(original,stack){
        const fluid=h.getFluidContained(stack)?.fluid;if(!fluid)return original;
        const key=fluid.name;if(!cache.has(key))cache.set(key,new ModelDynBucket(h,{...model,fluid}).bake(baseState,format,texture));return cache.get(key);
      }})};
    return result;
  }
}
class ModelFluid {
  constructor(fluid,host={}){Object.assign(this,{fluid,host});}
  getTextures(){return [...new Set([this.fluid.still,this.fluid.flowing,this.fluid.overlay].filter(Boolean))];}
  process(custom){return new ModelFluid(this.host.fluid?.(custom.get('fluid'))??this.fluid,this.host);}
  bake(state,format,texture){
    const fluid=this.fluid,gas=!!fluid.lighterThanAir,cache=new Map(),still=texture(fluid.still),flowing=texture(fluid.flowing),overlay=fluid.overlay?texture(fluid.overlay):null;
    const top=gas?'DOWN':'UP',bottom=gas?'UP':'DOWN',xz=[[0,0],[0,1],[1,1],[1,0]],flatUV=[[0,0],[0,16],[16,16],[16,0]],sideNames=['WEST','SOUTH','EAST','NORTH'];
    const quad=(side,sprite,positions,uv)=>texturedQuad(format,sprite,side,positions,uv,{tint:0,color:fluid.color??white,transform:state?.transform});
    function generate(s){
      if(!s)return new Map([['SOUTH',[genQuad(format,state?.transform,0,0,16,16,0,still,'SOUTH',fluid.color??white,0)]]]);
      const surface=s.corners.map(n=>gas?1-n:n),level=gas?1:0,
        positions=xz.map(([x,z],i)=>[x,surface[i],z]),isFlowing=s.flow>-999;
      const sin=Math.sin(s.flow)*4,cos=Math.cos(s.flow)*4,uv=isFlowing?[[-cos-sin,-cos+sin],[-cos+sin,cos+sin],[cos+sin,cos-sin],[cos-sin,-cos-sin]].map(([u,v])=>[8+u,8+v]):flatUV;
      const wind=gas?positions.slice().reverse():positions,topUV=gas?uv.slice().reverse():uv;
      const faces=new Map([[top,[quad(top,isFlowing?flowing:still,wind,topUV)]],[bottom,[quad(bottom,still,xz.slice().reverse().map(([x,z])=>[x,level,z]),flatUV)]]]);
      for(let i=0;i<4;i++){
        const j=(i+1)%4,[x,z]=xz[i],[X,Z]=xz[j],side=sideNames[i],useOverlay=overlay&&s.overlays[i];
        const vertices=[[x,level,z],[X,level,Z],[X,surface[j],Z],[x,surface[i],z]],sideUV=[[0,8],[8,8],[8,(1-s.corners[j])*8],[0,(1-s.corners[i])*8]];
        faces.set(side,[quad(side,useOverlay?overlay:flowing,gas?vertices.slice().reverse():vertices,gas?sideUV.slice().reverse():sideUV)]);
      }
      return faces;
    }
    return {getParticleTexture:()=>still,getQuads(input,side){
      const value=input?.corners?{corners:input.corners.map(v=>Math.max(0,Math.min(1023,Math.round(v*864)))/864),flow:Math.round((input.flow??-1000)*200)/200,overlays:input.overlays??[]}:null;
      const key=JSON.stringify(value);
      if(!cache.has(key)){if(cache.size>=200)cache.delete(cache.keys().next().value);cache.set(key,generate(value));}
      return cache.get(key).get(side)?.slice()??[];
    }};
  }
}
class SimpleModelFontRenderer {
  constructor(widths,format,transform){Object.assign(this,{widths,format,transform,sprite:null,fillBlanks:false,quads:[]});this.FONT_HEIGHT=9;}
  setSprite(sprite){this.sprite=sprite;}setFillBlanks(fillBlanks){this.fillBlanks=fillBlanks;}
  renderDefaultChar(index,italic,x,y,color){
    const width=this.widths[index]??0,w=width-1.01,h=this.FONT_HEIGHT-1.01,shift=italic?1:0,u=index%16,v=Math.trunc(index/16);
    if(width<=0)return width;
    const emit=(a,b,c,d,uv)=>this.quads.push(texturedQuad(this.format,this.sprite,'SOUTH',[[a+shift,b,0],[a-shift,d,0],[c+shift,d,0],[c-shift,b,0]],uv,{color,transform:this.transform}));
    emit(x,y,x+w,y+h,[[u,v],[u,v+h/8],[u+w/8,v+h/8],[u+w/8,v]]);
    if(this.fillBlanks){const blank=Array.from({length:4},()=>[15,15]);emit(x+w,y,x+width,y+h,blank);emit(x,y+h,x+width,y+this.FONT_HEIGHT,blank);}
    return width;
  }
  drawString(text,x,y,color){for(const ch of text){const c=ch.charCodeAt(0);if(c<256)x+=this.renderDefaultChar(c,false,x,y,color);}return x;}
  build(){return this.quads.splice(0);}
}
class FancyMissingModel {
  constructor(missing,message,host){Object.assign(this,{missing,message,host});}
  getTextures(){return ['minecraft:font/ascii'];}asVanillaModel(){return this.missing.asVanillaModel?.();}
  bake(state,format,texture){
    const h=this.host,font=h.font(format),sprite=texture('minecraft:font/ascii');
    const big=this.missing.bake(state,format,texture),small=this.missing.bake(h.smallState(state),format,texture);
    const build=(base,size)=>{let inline;const model={getParticleTexture:()=>sprite,isAmbientOcclusion:()=>true,isGui3d:()=>false,isBuiltInRenderer:()=>false,
      getQuads:(state,side,rand)=>{
        if(side!=null)return base.getQuads(state,side,rand);
        if(!inline){font.setSprite(sprite);font.setFillBlanks(true);const lines=this.message.split(/\r?\n/).flatMap(line=>h.wrap(line,128));
          lines.forEach((line,y)=>font.drawString(line,0,Math.trunc((y-lines.length/2)*font.FONT_HEIGHT)+64,0xff00ffff));inline=[...base.getQuads(state,side,rand),...font.build()];}
        return inline.slice();
      },handlePerspective:type=>{const zoom=type==='GUI'&&h.zoomInGui,smallView=zoom||type==='FIRST_PERSON_LEFT_HAND'||type==='FIRST_PERSON_RIGHT_HAND';return [smallView?smallModel:bigModel,h.transform(type,!!zoom,size)];}};return model;};
    const bigModel=build(big,true),smallModel=build(small,false);return bigModel;
  }
}
module.exports={fluidContainerColor,ItemModelMesherForge,ModelDynBucket,ModelFluid,SimpleModelFontRenderer,FancyMissingModel};
