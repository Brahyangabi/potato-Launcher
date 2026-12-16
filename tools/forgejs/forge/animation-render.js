'use strict';
function createAnimationClock(){
  let previous=null,epoch=0,partial=0;
  return {getWorldTime(world,progress=0){const now=world.getTotalWorldTime();if(world!==previous?.deref()){previous=new WeakRef(world);epoch=now;}return (Number(now-epoch)+progress)/20;},
    getPartialTickTime:()=>partial,setClientPartialTickTime(value){partial=value;}};
}
const pair=result=>Array.isArray(result)?result:[result.getLeft(),result.getRight()];
class AnimationItemOverrideList {
  constructor(model,state,format,textures,overrides,host){Object.assign(this,{model,state,format,textures,overrides,host});}
  handleItemState(original,stack,world,entity){
    const h=this.host,asm=h.animation(stack);if(!asm)return this.overrides.handleItemState(original,stack,world,entity);
    const time=h.clock.getWorldTime(world??entity?.world??h.clientWorld(),h.clock.getPartialTickTime());
    const [state]=pair(asm.apply(time));return this.model.bake(h.compose(state,this.state),this.format,this.textures);
  }
}
class FastTESR {
  constructor(host){this.host=host;}
  render(tile,x,y,z,ticks,stage,alpha){
    const h=this.host;h.bindBlockAtlas();h.disableItemLighting();
    try{h.setupBlend();h.disableCull();h.setSmooth(h.ambientOcclusion());const buffer=h.beginQuads(h.blockFormat);
      try{this.renderTileEntityFast(tile,x,y,z,ticks,stage,alpha,buffer);}finally{buffer.setTranslation(0,0,0);}
      h.draw();
    }finally{h.enableItemLighting();}
  }
}
class AnimationTESR extends FastTESR {
  renderTileEntityFast(tile,x,y,z,ticks,stage,alpha,buffer){
    const h=this.host,asm=h.animation(tile);if(!asm)return;
    const pos=tile.getPos(),world=h.region(tile.getWorld(),pos);
    let state=world.getBlockState(pos);
    if(h.hasStaticProperty(state))state=h.setStatic(state,false);
    if(!h.hasAnimationProperty(state))return;
    const time=h.clock.getWorldTime(tile.getWorld(),ticks),[pose,events]=pair(asm.apply(time));
    h.handleEvents?.(tile,time,events);
    const model=h.modelForState(h.cleanState(state));
    state=h.setAnimation(state,pose);buffer.setTranslation(x-pos.x,y-pos.y,z-pos.z);
    h.renderModel(world,model,state,pos,buffer,false);
  }
}
class AnimationModelBase {
  constructor(location,lighter,host){Object.assign(this,{location,lighter,host});}
  render(entity,timeAlive){
    const h=this.host,asm=h.animation(entity);if(!asm)return;
    const time=timeAlive/20,[state,events]=pair(asm.apply(time));h.handleEvents?.(entity,time,events);
    const baked=h.loadModel(this.location).bake(state,h.itemFormat,h.textures);
    const pos={x:Math.floor(entity.posX),y:Math.floor(entity.posY+entity.height),z:Math.floor(entity.posZ)};
    h.disableItemLighting();h.pushMatrix();
    try{
      h.rotate(180,0,0,1);const buffer=h.beginQuads(h.blockFormat);buffer.setTranslation(-.5,-1.5,-.5);
      try{
        this.lighter.setParent(h.vertexConsumer(buffer));this.lighter.setWorld(entity.world);this.lighter.setState(h.airState);this.lighter.setBlockPos(pos);
        let first=true;
        for(const face of [null,...h.faces])for(const quad of baked.getQuads(null,face,0n)){
          if(first){first=false;this.lighter.updateBlockInfo();}quad.pipe(this.lighter);
        }
      }finally{buffer.setTranslation(0,0,0);}h.draw();
    }finally{h.popMatrix();h.enableItemLighting();}
  }
}
class ModelBlockAnimation {
  constructor(joints={},clips={}){this.joints=joints;this.clips=new Map(Object.entries(clips));this.index=null;}
  getClips(){return new Map(this.clips);}
  getJoint(index){
    if(!this.index){this.index=new Map();for(const [joint,raw] of Object.entries(this.joints)){
      const weights=new Map(Object.entries(raw).map(([k,v])=>[Number(k),Array.from(v)]));
      for(const part of weights.keys()){const list=this.index.get(part)??[];list.push({name:joint,weights});this.index.set(part,list);}
    }}return this.index.get(index)?.slice()??[];
  }
  getPartTransform(state,_part,index,host){
    let total=0;const out=new Array(16).fill(0);
    for(const joint of this.getJoint(index)){
      const matrix=host.matrixFor(state,joint.name);if(!matrix||host.isIdentity(matrix))continue;
      const weight=joint.weights.get(index)[0];for(let i=0;i<16;i++)out[i]+=matrix[i]*weight;total+=weight;
    }
    return total>1e-5?host.transform(out.map(v=>v/total)):null;
  }
  static async loadVanillaAnimation(manager,location,host){
    try{const content=await manager.readText(location),data=JSON.parse(content);return new ModelBlockAnimation(data.joints,Object.fromEntries(Object.entries(data.clips??{}).map(([name,v])=>[name,host.decodeClip(v)])));}
    catch(error){if(error?.code!=='ENOENT')host.log?.(error);return new ModelBlockAnimation();}
  }
}
module.exports={createAnimationClock,AnimationItemOverrideList,FastTESR,AnimationTESR,AnimationModelBase,ModelBlockAnimation};
