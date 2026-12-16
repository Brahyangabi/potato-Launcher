'use strict';
const sides=[[-1,0,0],[1,0,0],[0,0,-1],[0,0,1]],air={air:true};
const offset=(p,[x,y,z])=>({x:p.x+x,y:p.y+y,z:p.z+z});
class BlockFluidBase {
  constructor(fluid,{quanta=8,density=fluid.density??1000,temperature=fluid.temperature??300,tickRate=5,displacements=[]}={}){
    this.fluid=fluid;this.displacements=new Map(displacements);this.quanta=8;this.setQuantaPerBlock(quanta).setDensity(density).setTemperature(temperature).setTickRate(tickRate);
  }
  setQuantaPerBlock(n){this.quanta=Number.isInteger(n)&&n>=1&&n<=16?n:8;this.quantaFraction=this.quanta/(this.quanta+1);return this;}
  setDensity(n){this.density=n||1;this.densityDir=this.density>0?-1:1;return this;}
  setTemperature(n){this.temperature=n;return this;}setTickRate(n){this.tickRate=n>0?n:20;return this;}
  setRenderLayer(layer){this.layer=layer;return this;}setMaxScaledLight(value){this.light=value;return this;}
  getDensity(){return this.density;}getTemperature(){return this.temperature;}getFluid(){return this.fluid;}
  state(level=0){return {block:this,level,fluid:this.fluid};}
  vertical(p,direction=1){return offset(p,[0,direction*this.densityDir,0]);}
  get(w,p){return w.get(p)??air;}
  otherDensity(s){return s.block instanceof BlockFluidBase?s.block.density:(s.density??Infinity);}
  canDisplace(w,p){
    const s=this.get(w,p);if(s.air)return true;if(s.block===this)return false;
    if(this.displacements.has(s.block))return this.displacements.get(s.block);
    if(s.blocksMovement||s.material==='portal'||s.material==='structure_void')return false;
    const density=this.otherDensity(s);return density===Infinity||this.density>density;
  }
  displaceIfPossible(w,p){if(!this.canDisplace(w,p))return false;const s=this.get(w,p);if(!s.air&&!s.fluid&&s.block!=='snow_layer')w.drop?.(p,s);return true;}
  getQuantaValue(w,p){const s=this.get(w,p);return s.air?0:s.block!==this?-1:this.amount(s.level);}
  onBlockAdded(w,p){w.schedule(p,this,this.tickRate);}neighborChanged(w,p){this.onBlockAdded(w,p);}
}
class BlockFluidClassic extends BlockFluidBase {
  constructor(fluid,options={}){super(fluid,options);this.canCreateSources=!!options.canCreateSources;this.stack={fluid,amount:1000};}
  setFluidStack(stack){this.stack=stack;return this;}setFluidStackAmount(amount){this.stack={...this.stack,amount};return this;}
  amount(level){return this.quanta-level;}getMaxRenderHeightMeta(){return 0;}
  canCollideCheck(state,full){return full&&state.level===0;}
  isSourceBlock(w,p){const s=this.get(w,p);return s.block===this&&s.level===0;}
  canFlowInto(w,p){return this.get(w,p).block===this||this.canDisplace(w,p);}
  hasVerticalFlow(w,p){return this.get(w,this.vertical(p,-1)).block===this;}
  isFlowingVertically(w,p){return this.get(w,this.vertical(p)).block===this||(this.get(w,p).block===this&&this.canFlowInto(w,this.vertical(p)));}
  flowIntoBlock(w,p,level){if(level>=0&&this.displaceIfPossible(w,p))w.set(p,this.state(level));}
  calculateFlowCost(w,p,depth,side){
    let cost=1000;
    for(let i=0;i<4;i++){
      if(i===(side^1))continue;
      const q=offset(p,sides[i]);if(!this.canFlowInto(w,q)||this.isSourceBlock(w,q))continue;
      if(this.canFlowInto(w,this.vertical(q)))return depth;
      if(depth<this.quanta/2)cost=Math.min(cost,this.calculateFlowCost(w,q,depth+1,i));
    }return cost;
  }
  getOptimalFlowDirections(w,p){
    const costs=sides.map((side,i)=>{const q=offset(p,side);return !this.canFlowInto(w,q)||this.isSourceBlock(w,q)?1000:this.canFlowInto(w,this.vertical(q))?0:this.calculateFlowCost(w,q,1,i);});
    const min=Math.min(...costs);return costs.map(v=>v===min);
  }
  updateTick(w,p,state){
    const below=this.vertical(p);let remaining=this.amount(state.level);
    if(remaining<this.quanta){
      const sourceAllowed=w.canCreateSource?.(p,state,this.canCreateSources)??this.canCreateSources;
      const sources=sourceAllowed?sides.filter(side=>this.isSourceBlock(w,offset(p,side))).length:0;
      const expected=sources>=2&&(this.get(w,below).solid||this.isSourceBlock(w,below))?this.quanta:
        this.hasVerticalFlow(w,p)?this.quanta-1:Math.max(0,...sides.map(side=>{const q=offset(p,side);return this.hasVerticalFlow(w,q)&&this.get(w,q).block===this?this.quanta:this.getQuantaValue(w,q);}))-1;
      if(expected!==remaining){remaining=expected;if(expected<=0)w.clear(p);else{w.set(p,this.state(this.quanta-expected),2);this.onBlockAdded(w,p);w.notify?.(p,this);}}
    }
    if(this.canDisplace(w,below)){this.flowIntoBlock(w,below,1);return;}
    let level=this.quanta-remaining+1;if(level>=this.quanta)return;
    if(this.isSourceBlock(w,p)||!this.isFlowingVertically(w,p)){
      if(this.hasVerticalFlow(w,p))level=1;
      this.getOptimalFlowDirections(w,p).forEach((flow,i)=>{if(flow)this.flowIntoBlock(w,offset(p,sides[i]),level);});
    }
  }
  place(w,p,stack,commit){if(stack.amount<1000)return 0;if(commit){w.destroyForFluid?.(p);w.set(p,this.state(),11);}return 1000;}
  drain(w,p,commit){if(!this.canDrain(w,p))return null;if(commit)w.clear(p);return {...this.stack};}
  canDrain(w,p){return this.isSourceBlock(w,p);}
}
class BlockFluidFinite extends BlockFluidBase {
  amount(level){return level+1;}getMaxRenderHeightMeta(){return this.quanta-1;}canCollideCheck(_,full){return full;}
  getQuantaValueBelow(w,p,limit){const amount=this.getQuantaValue(w,p);return amount<limit?amount:-1;}
  tryToFlowVerticallyInto(w,p,quantity){
    const next=this.vertical(p);
    if(next.y<0||next.y>=w.height){w.clear(p);return 0;}
    const amount=this.getQuantaValueBelow(w,next,this.quanta);
    if(amount>=0){const total=amount+quantity,kept=Math.min(total,this.quanta);w.set(next,this.state(kept-1));this.onBlockAdded(w,next);if(total===kept)w.clear(p);return total-kept;}
    const other=this.get(w,next),density=this.otherDensity(other);
    if(density===Infinity){if(!this.displaceIfPossible(w,next))return quantity;w.set(next,this.state(quantity-1));this.onBlockAdded(w,next);w.clear(p);return 0;}
    if(this.densityDir<0?density<this.density:density>this.density){w.set(next,this.state(quantity-1));w.set(p,other);this.onBlockAdded(w,next);w.schedule(p,other.block,other.block?.tickRate??5);return 0;}
    return quantity;
  }
  updateTick(w,p,state,random){
    const before=this.amount(state.level),quantity=this.tryToFlowVerticallyInto(w,p,before);
    if(quantity<1)return;
    if(quantity===1){if(quantity!==before)w.set(p,this.state(0),2);return;}
    let total=quantity,count=1;
    const neighbors=sides.map(side=>{const q=offset(p,side);if(this.displaceIfPossible(w,q))w.clear(q);
      const amount=this.getQuantaValueBelow(w,q,quantity-1);if(amount>=0){count++;total+=amount;}return [q,amount];});
    if(count===1){if(quantity!==before)w.set(p,this.state(quantity-1),2);return;}
    const each=Math.trunc(total/count);let extra=total%count;
    for(const [q,amount] of neighbors)if(amount>=0){let next=each;if(extra===count||(extra>1&&random.nextInt(count-extra)!==0)){next++;extra--;}
      if(next!==amount){if(next===0)w.clear(q);else w.set(q,this.state(next-1),2);this.onBlockAdded(w,q);}count--;}
    w.set(p,this.state(each+(extra>0?1:0)-1),2);
  }
  place(w,p,stack,commit){
    const unit=1000/this.quanta,existing=this.get(w,p);let amount=1000,quanta=this.quanta;
    if(stack.amount<1000){amount=Math.floor(unit*Math.floor(stack.amount/unit));quanta=Math.floor(amount/unit);}
    if(existing.block===this){const old=this.amount(existing.level);amount=Math.min(amount,Math.floor((this.quanta-old)*unit));quanta=Math.min(this.quanta,quanta+old);}
    if(quanta<1||quanta>16)return 0;
    if(commit){w.destroyForFluid?.(p);w.set(p,this.state(quanta-1),11);}return amount;
  }
  canDrain(w,p){return this.get(w,p).block===this;}
  drain(w,p,commit){if(!this.canDrain(w,p))return null;const amount=Math.floor(this.getQuantaValue(w,p)/this.quanta*1000);if(commit)w.clear(p);return {fluid:this.fluid,amount};}
}
function dispenseFluidContainer(source,stack,host){
  const filled=host.getFluidContained(stack)!=null;
  const action=filled?host.dump(source,stack,1000):host.pickUp(source,stack);
  if(!action?.success||(!filled&&host.isEmpty(action.result)))return host.dispense(source,stack);
  const container=action.result;
  if((filled?host.count(container):host.count(stack))===1)return container;
  if(!host.isEmpty(container)&&host.insert(source,container)<0)host.dispense(source,container);
  const remainder=host.copy(filled?container:stack);host.shrink(remainder,1);return remainder;
}
module.exports={BlockFluidBase,BlockFluidClassic,BlockFluidFinite,dispenseFluidContainer};
