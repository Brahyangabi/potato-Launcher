'use strict';
class MinecraftForgeClient {
  constructor(host){this.host=host;this.pass=-1;this.layer=null;this.available=255;this.images=new Map();this.regions=new Map();this.worldIds=new WeakMap();this.nextId=1;}
  getRenderPass(){return this.pass;}getRenderLayer(){return this.layer;}getLocale(){return this.host.locale();}
  reserveStencilBit(){for(let bit=0;bit<8;bit++)if(this.available&(1<<bit)){this.available&=~(1<<bit);return bit;}return -1;}
  releaseStencilBit(bit){if(Number.isInteger(bit)&&bit>=0&&bit<8)this.available|=1<<bit;}
  regionKey(world,pos){let id=this.worldIds.get(world);if(!id){id=this.nextId++;this.worldIds.set(world,id);}return [id,pos.x&~15,pos.y&~15,pos.z&~15].join(',');}
  onRebuildChunk(world,pos,cache){
    const key=this.regionKey(world,pos);this.regions.delete(key);this.regions.set(key,{cache,access:this.host.now()});
    if(this.regions.size>500)this.regions.delete(this.regions.keys().next().value);
  }
  getRegionRenderCache(world,pos){
    const key=this.regionKey(world,pos),previous=this.regions.get(key);
    if(previous&&this.host.now()-previous.access<1000){this.onRebuildChunk(world,pos,previous.cache);return previous.cache;}
    const min={x:(pos.x&~15)-1,y:(pos.y&~15)-1,z:(pos.z&~15)-1};
    const cache=this.host.chunkCache(world,min,{x:min.x+17,y:min.y+17,z:min.z+17},1);this.onRebuildChunk(world,pos,cache);return cache;
  }
  clearRenderCache(){this.regions.clear();}
  registerImageLayerSupplier(resource,supplier){this.images.set(String(resource),supplier);}
  getImageLayer(resource,manager){const supplier=this.images.get(String(resource));return supplier?supplier():this.host.readImage(manager,resource);}
}
class ForgeHooksClient {
  constructor(client,host){Object.assign(this,{client,host});}
  setRenderPass(pass){this.client.pass=pass;}
  setRenderLayer(layer){this.client.layer=layer;}
  fixDomain(base,complex){const i=complex.indexOf(':');return i<0?base+complex:(i>1?complex.slice(0,i+1):'')+base+complex.slice(i+1);}
  handleCameraTransforms(model,type,leftHand){
    const perspective=model?.handlePerspective??model?.$handlePerspective;
    if(typeof perspective!=='function')return model;
    const pair=perspective.call(model,type);
    const replacement=typeof pair?.getLeft==='function'?pair.getLeft():pair?.[0];
    const matrix=typeof pair?.getRight==='function'?pair.getRight():pair?.[1];
    if(matrix){const m=Array.from(matrix);if(leftHand)for(let i=0;i<16;i++)if((i<4)!==(i%4===0))m[i]=-m[i];this.host.multiplyMatrix(m);}
    return replacement;
  }
  dispatchRenderLast(context,partialTicks){this.host.post('RenderWorldLastEvent',{context,ticks:partialTicks});}
  onDrawBlockHighlight(context,player,target,subId,partialTicks){return this.host.post('DrawBlockHighlightEvent',{context,player,target,subId,partialTicks});}
  getOffsetFOV(player,fov){const event={player,fov,newfov:fov};this.host.post('FOVUpdateEvent',event);return event.newfov;}
  playSound(manager,sound){const event={manager,sound,result:sound};this.host.post('PlaySoundEvent',event);return event.result;}
}
class IRenderHandler {
  constructor(render){if(typeof render!=='function')throw new TypeError('Expected render callback');this.callback=render;}
  render(partialTicks,world,client){return this.callback(partialTicks,world,client);}
}
const texture='minecraft:textures/environment/clouds.png';
const frac=(a,b,t)=>a+(b-a)*t;
class CloudRenderer {
  constructor(host){this.host=host;this.mesh=null;this.mode=0;this.distance=0;this.textureSize=[256,256];}
  dispose(){if(this.mesh!=null)this.host.dispose(this.mesh);this.mesh=null;}
  getScale(){return this.mode===2?12:8;}
  build(){
    const scale=this.getScale(),fancy=this.mode===2,end=Math.ceil(this.distance*32/scale)*scale,step=Math.ceil((end/6)/scale)*scale,quads=[];
    const emit=(xyz,shade,sliceAxis,slice)=>quads.push(xyz.map(([x,y,z])=>{
      const uv=[x/(256*scale),z/(256*scale)];
      if(sliceAxis!==undefined)uv[sliceAxis]=(slice/scale+(y===4?1:0))/256;
      return {position:[x,y,z],uv,color:[shade,shade,shade,.8]};
    }));
    if(step<=0)return quads;
    for(let x=-end;x<end;x+=step)for(let z=-end;z<end;z+=step){
      const X=Math.min(x+step,end),Z=Math.min(z+step,end);
      emit([[x,0,z],[X,0,z],[X,0,Z],[x,0,Z]],fancy?.7:1);
      if(!fancy)continue;
      emit([[x,4,z],[x,4,Z],[X,4,Z],[X,4,z]],1);
      for(let i=x;i<X;i+=scale){
        if(i>-2*scale)emit([[i+.001,0,Z],[i+.001,4,Z],[i+.001,4,z],[i+.001,0,z]],.9,0,i);
        const j=i+scale-.001;if(j<=2*scale)emit([[j,0,z],[j,4,z],[j,4,Z],[j,0,Z]],.9,0,i);
      }
      for(let i=z;i<Z;i+=scale){
        if(i>-2*scale)emit([[x,0,i+.001],[x,4,i+.001],[X,4,i+.001],[X,0,i+.001]],.8,1,i);
        const j=i+scale-.001;if(j<=2*scale)emit([[X,0,j],[X,4,j],[x,4,j],[x,0,j]],.8,1,i);
      }
    }return quads;
  }
  checkSettings({enabled,mode,distance,world}){
    const available=enabled&&mode!==0&&world?.isSurfaceWorld();
    if(this.mesh!=null&&(!available||mode!==this.mode||distance!==this.distance))this.dispose();
    this.mode=mode;this.distance=distance;if(available&&this.mesh==null)this.mesh=this.host.upload(this.build());
  }
  async onResourceManagerReload(manager,predicate){if(predicate('TEXTURES')){this.textureSize=await this.host.textureSize(manager,texture);this.dispose();}}
  render(ticks,partial,world,entity,{anaglyph=false}={}){
    if(this.mesh==null)return false;
    const scale=this.getScale(),x=frac(entity.prevPosX,entity.posX,partial)+(ticks+partial)*.03,
      y=world.getCloudHeight()-frac(entity.lastTickPosY,entity.posY,partial)+.33,
      z=frac(entity.prevPosZ,entity.posZ,partial)+(this.mode===2?.33*scale:0);
    const grid=v=>Math.trunc(v/scale)-(v<0?1:0),u=grid(x),v=grid(z);
    let color=world.getCloudColor(partial);if(anaglyph){const [r,g,b]=color;color=[r*.3+g*.59+b*.11,r*.3+g*.7,r*.3+b*.7];}
    const draw={texture,color,offset:[u*scale-x,y,v*scale-z],uvOffset:[(u%(this.textureSize[0]||256))/256,(v%(this.textureSize[1]||256))/256]};
    this.host.draw(this.mesh,{...draw,depthOnly:true});this.host.draw(this.mesh,{...draw,depthOnly:false});return true;
  }
}
class ClientCommandHandler {
  constructor(host){this.host=host;this.commands=new Map();this.latestAutoComplete=null;}
  registerCommand(command){const id=command.getName();this.commands.set(id,command);for(const alias of command.getAliases?.()??[])if(this.commands.get(alias)?.getName()!==alias)this.commands.set(alias,command);return command;}
  executeCommand(sender,line){
    const message=line.trim(),slash=message.startsWith('/'),raw=slash?message.slice(1):message,[name,...args]=raw.split(' ');
    const command=this.commands.get(name),server=this.host.server();
    const fail=(key,...args)=>sender.sendMessage({color:'red',key,args});
    try{
      if(!command||(!slash&&command.allowUsageWithoutPrefix?.(sender,raw)===false))return 0;
      if(!command.checkPermission(server,sender)){fail('commands.generic.permission');return -1;}
      const event={command,sender,parameters:args,exception:null};
      if(this.host.post(event)){if(event.exception)throw event.exception;return 0;}
      command.execute(server,sender,event.parameters);return 1;
    }catch(error){if(error.key)fail(error.key,...(error.args??[]));else{fail('commands.generic.exception');this.host.log?.(error,raw);}return -1;}
  }
  autoComplete(left,sender){
    this.latestAutoComplete=null;
    if(!left.startsWith('/')||!this.host.inChat(sender))return [];
    const [name,...args]=left.slice(1).split(' '),server=this.host.server();
    let options;
    if(!args.length)options=[...this.commands].filter(([k,c])=>c.getName()===k&&k.startsWith(name)&&c.checkPermission(server,sender)).map(([k])=>'/'+k).sort();
    else {
      const command=this.commands.get(name);
      options=command?.checkPermission(server,sender)?command.getTabCompletions?.(server,sender,args,sender.getPosition()):[];
    }
    const values=[...new Set((options??[]).filter(value=>typeof value==='string'&&value.length))];
    if(values.length)this.latestAutoComplete=values.map(value=>'§7'+value+'§r');
    return values;
  }
}
module.exports={MinecraftForgeClient,ForgeHooksClient,IRenderHandler,CloudRenderer,ClientCommandHandler};
