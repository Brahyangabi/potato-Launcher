'use strict';
const sizes={FLOAT:4,INT:4,UINT:4,SHORT:2,USHORT:2,BYTE:1,UBYTE:1};
const attr=(usage,type,count,index=0)=>Object.freeze({usage,type,count,index});
const DEFAULT_BAKED_FORMAT=Object.freeze([attr('POSITION','FLOAT',3),attr('COLOR','UBYTE',4),attr('UV','FLOAT',2),attr('PADDING','BYTE',4)]);
const bytes=e=>sizes[e.type]*e.count;
function moreSpecific(first,second){
  if(first.reduce((n,e)=>n+bytes(e),0)!==second.reduce((n,e)=>n+bytes(e),0))return false;
  let j=0,padding=0;
  for(const a of first){
    while(second[j]?.usage==='PADDING')padding+=bytes(second[j++]);
    if(padding){padding-=bytes(a);if(padding<0)return false;}
    else{const b=second[j++];if(!b||['index','count','type','usage'].some(k=>a[k]!==b[k]))return false;}
  }
  return j===second.length&&padding===0;
}
class UnpackedBakedQuad {
  constructor(format,data,meta){this.format=format;this.data=data.map(row=>row.map(a=>Array.from(a)));Object.assign(this,meta);}
  getFormat(){return this.format;}getTintIndex(){return this.tint;}getFace(){return this.face;}getSprite(){return this.sprite;}shouldApplyDiffuseLighting(){return this.diffuse;}
  pipe(consumer){
    consumer.setQuadTint(this.tint);consumer.setQuadOrientation(this.face);consumer.setApplyDiffuseLighting(this.diffuse);consumer.setTexture(this.sprite);
    const mapping=consumer.getVertexFormat().map(target=>this.format.findIndex(source=>source.usage===target.usage&&source.index===target.index));
    for(const row of this.data)mapping.forEach((source,i)=>consumer.put(i,source<0?[]:row[source].slice()));
  }
}
class QuadBuilder {
  constructor(format){if(!format.length)throw new Error('Empty quad format');this.format=format;this.position=0;this.data=Array.from({length:4},()=>[]);this.meta={tint:-1,diffuse:true,face:null,sprite:null};}
  getVertexFormat(){return this.format;}setQuadTint(tint){this.meta.tint=tint;}setQuadOrientation(face){this.meta.face=face;}
  setTexture(sprite){this.meta.sprite=sprite;}setApplyDiffuseLighting(diffuse){this.meta.diffuse=diffuse;}
  put(index,values){const count=this.format.length;if(this.position>=count*4||index!==this.position%count)throw new Error('Unexpected quad vertex element');
    this.data[Math.floor(this.position++/count)].push([0,1,2,3].map(i=>values[i]??0));}
  build(){if(this.position!==this.format.length*4||!this.meta.sprite)throw new Error('Incomplete quad');return new UnpackedBakedQuad(this.format,this.data,this.meta);}
}
const normal={NORTH:[0,0,-1,0],SOUTH:[0,0,1,0],WEST:[-1,0,0,0],EAST:[1,0,0,0],UP:[0,1,0,0],DOWN:[0,-1,0,0]};
const pixel=(data,w,x,y)=>((data[y*w+x]>>>24)&255)!==0;
const color4=color=>[color>>>16&255,color>>>8&255,color&255,color>>>24].map(v=>v/255);
function texturedQuad(format,sprite,face,positions,uv,{tint=-1,color=-1,transform}={}){
  const builder=new QuadBuilder(format);builder.setQuadOrientation(face);builder.setQuadTint(tint);builder.setTexture(sprite);
  const n=normal[face];
  for(let v=0;v<4;v++)format.forEach((element,i)=>{
    let data=[];
    if(element.usage==='POSITION'){data=[...positions[v],1];data=transform?.position?.(data)??data;}
    if(element.usage==='COLOR')data=color4(color);
    if(element.usage==='NORMAL')data=transform?.normal?.(n.slice())??n;
    if(element.usage==='UV'&&element.index===0)data=[sprite.u(uv[v][0]),sprite.v(uv[v][1]),0,1];
    builder.put(i,data);
  });return builder.build();
}
function genQuad(format,transform,x1,y1,x2,y2,z,sprite,face,color=-1,tint=-1){
  // Input rectangle follows texture coordinates; geometry Y increases upward.
  const rect=[[x1,y2],[x2,y2],[x2,y1],[x1,y1]],winding=face==='SOUTH'?[0,1,2,3]:[0,3,2,1];
  return texturedQuad(format,sprite,face,winding.map(i=>[rect[i][0]/16,1-rect[i][1]/16,z]),winding.map(i=>rect[i]),{color,tint,transform});
}
function convertTextureDirection(format,transform,template,sprite,z,face,color,tint,transpose){
  const {width:w,height:h}=template,data=template.frames[0];
  const width=transpose?h:w,height=transpose?w:h;
  const at=(x,y)=>transpose?pixel(data,w,y,x):pixel(data,w,x,y);
  const out=[];
  for(let y=0;y<height;){
    let end=y+1;
    while(end<height&&Array.from({length:width},(_,x)=>at(x,y)===at(x,end)).every(Boolean))end++;
    for(let x=0;x<width;){
      if(!at(x,y)){x++;continue;}
      let last=x+1;while(last<width&&at(last,y))last++;
      const rect=transpose?[y*16/w,x*16/h,end*16/w,last*16/h]:[x*16/w,y*16/h,last*16/w,end*16/h];
      out.push(genQuad(format,transform,...rect,z,sprite,face,color,tint));x=last;
    }
    y=end;
  }
  return out;
}
const convertTextureHorizontal=(f,tr,t,s,z,face,c=-1,tint=-1)=>convertTextureDirection(f,tr,t,s,z,face,c,tint,false);
const convertTextureVertical=(f,tr,t,s,z,face,c=-1,tint=-1)=>convertTextureDirection(f,tr,t,s,z,face,c,tint,true);
function convertTexture(...args){const a=convertTextureHorizontal(...args),b=convertTextureVertical(...args);return a.length<=b.length?a:b;}
function layerQuads(tint,sprite,format,transform){
  const w=sprite.width,h=sprite.height,front=7.5/16,back=8.5/16;
  const any=(x,y)=>x>=0&&x<w&&y>=0&&y<h&&sprite.frames.some(data=>pixel(data,w,x,y));
  const exposed=(x,y,dx,dy)=>sprite.frames.some(data=>pixel(data,w,x,y)&&(x+dx<0||x+dx>=w||y+dy<0||y+dy>=h||!pixel(data,w,x+dx,y+dy)));
  const quad=(face,points,uv)=>texturedQuad(format,sprite,face,points,uv,{tint,transform});
  const quads=[genQuad(format,transform,0,0,16,16,front,sprite,'NORTH',-1,tint),genQuad(format,transform,0,0,16,16,back,sprite,'SOUTH',-1,tint)];
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(any(x,y)){
    const a=x/w,b=(x+1)/w,c=1-y/h,d=1-(y+1)/h,u=x*16/w,v=y*16/h,U=(x+1)*16/w,V=(y+1)*16/h;
    if(exposed(x,y,-1,0))quads.push(quad('WEST',[[a,d,front],[a,d,back],[a,c,back],[a,c,front]],[[u,V],[U,V],[U,v],[u,v]]));
    if(exposed(x,y,1,0))quads.push(quad('EAST',[[b,d,back],[b,d,front],[b,c,front],[b,c,back]],[[u,V],[U,V],[U,v],[u,v]]));
    if(exposed(x,y,0,-1))quads.push(quad('UP',[[a,c,back],[b,c,back],[b,c,front],[a,c,front]],[[u,V],[U,V],[U,v],[u,v]]));
    if(exposed(x,y,0,1))quads.push(quad('DOWN',[[a,d,front],[b,d,front],[b,d,back],[a,d,back]],[[u,V],[U,V],[U,v],[u,v]]));
  }return quads;
}
class ItemLayerModel {
  constructor(textures,overrides=null){this.textures=Array.from(textures);this.overrides=overrides;}
  getTextures(){return this.textures.filter(v=>v!=null);}
  retexture(textures){const copy=this.textures.slice();for(const [k,value] of textures){const i=/^layer(\d+)$/.exec(k);if(i&&Number(i[1])<256)copy[Number(i[1])]=value||null;}return new ItemLayerModel(copy,this.overrides);}
  bake(state,format,getSprite){const quads=[],transform=state?.transform;let particle=null;
    this.textures.forEach((location,i)=>{if(!location)return;const sprite=getSprite(location);particle??=sprite;quads.push(...layerQuads(i,sprite,format,transform));});
    return {getQuads:(_state,side)=>side==null?quads.slice():[],getParticleTexture:()=>particle,getOverrides:()=>this.overrides,isGui3d:()=>false};
  }
}
module.exports={DEFAULT_BAKED_FORMAT,moreSpecific,UnpackedBakedQuad,QuadBuilder,texturedQuad,genQuad,convertTexture,convertTextureHorizontal,convertTextureVertical,layerQuads,ItemLayerModel};
