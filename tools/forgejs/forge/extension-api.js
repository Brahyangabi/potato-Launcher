'use strict';
const {JavaList,JavaMap}=require('./jdk');
const {JavaThrowable}=require('./java-lang');
const ref=n=>'L'+n.replace(/\./g,'/')+';';
const STR='Ljava/lang/String;', CL='Ljava/lang/Class;', L='Ljava/util/List;', O='Ljava/lang/Object;', OPT='Ljava/util/Optional;';
const MAP='Lcom/google/common/collect/ImmutableMap;', LIST='Lcom/google/common/collect/ImmutableList;';
const model='net.minecraftforge.common.model.', A=model+'animation.', CON='Lnet/minecraft/item/ItemStack;', NBT='Lnet/minecraft/nbt/NBTTagCompound;';
function createExtensionApi({call,create,items,instanceOf,classToken,staticField,getCapability}){
 const statics={},fields={},parents={},constructors={};
 const bind=(name,sig,fn)=>(constructors[name]??={})[sig]=args=>Object.assign(fn(...args),{$javaClass:name});
 const inv=(v,o,n,d,...args)=>call(v,o,n,d,args);
 const fail=(type,msg)=>{throw new JavaThrowable('java.lang.'+type,msg);};
 const selector='net.minecraftforge.common.command.SelectorHandler', manager=selector+'Manager', native='net.minecraft.command.EntitySelector';
 const sender='Lnet/minecraft/command/ICommandSender;', classify='('+STR+')Z', match='('+sender+STR+CL+')'+L;
 parents[selector]=[];
 const handlers=new JavaMap(), owners=new JavaMap();
 const fallback={$javaClass:selector,matchEntities:(...args)=>inv(undefined,native,'matchEntities',match,...args),
   matchesMultiplePlayers:s=>inv(undefined,native,'matchesMultiplePlayers',classify,s),isSelector:s=>inv(undefined,native,'isSelector',classify,s)};
 for(const prefix of ['@p','@a','@r','@e','@s']){handlers.put(prefix,fallback);owners.put(prefix,'minecraft');}
 const getHandler=token=>{let best='';for(const prefix of items(handlers.keySet()))if(prefix.length>best.length&&token.startsWith(prefix))best=prefix;return best?handlers.get(best):fallback;};
 fields[manager]={selectorHandlers:handlers,registeringMods:owners};
 statics[manager]={getHandler,register(prefix,handler){if(!prefix)fail('IllegalArgumentException','Empty selector prefix');handlers.put(prefix,handler);const loader=inv(undefined,'net.minecraftforge.fml.common.Loader','instance','()Lnet/minecraftforge/fml/common/Loader;');const mod=inv(loader,'net.minecraftforge.fml.common.Loader','activeModContainer','()Lnet/minecraftforge/fml/common/ModContainer;');owners.put(prefix,mod?.getModId?.()??'minecraft');},
   matchEntities:(s,t,c)=>inv(getHandler(t),selector,'matchEntities',match,s,t,c),
   matchesMultiplePlayers:t=>inv(getHandler(t),selector,'matchesMultiplePlayers',classify,t),isSelector:t=>inv(getHandler(t),selector,'isSelector',classify,t)};

 const state=A+'AnimationStateMachine', stateInterface=A+'IAnimationStateMachine', clip=A+'IClip', joint=A+'IJoint', jointClip=A+'IJointClip', transform=model+'TRSRTransformation';
 const pair='org.apache.commons.lang3.tuple.Pair', event='net.minecraftforge.common.animation.Event';
 const pairOf=(l,r)=>inv(undefined,pair,'of','('+O+O+')'+ref(pair),l,r);
 const opt=v=>inv(undefined,'java.util.Optional','ofNullable','('+O+')'+OPT,v);
 const valueOf=v=>inv(v,'java.util.Optional','orElse','('+O+')'+O,null);
 const mapGet=(m,k)=>inv(m,'java.util.Map','get','('+O+')'+O,k);
 class StateMachine {
   constructor(parameters,clips,states,transitions,start,multi){Object.assign(this,{parameters,clips,states,transitions,multi,last:undefined,special:true});this.setState(start);}
   setState(name){const clip=mapGet(this.clips,name);if(!clip||![...items(this.states)].includes(name))fail('IllegalStateException','Unknown state: '+name);this.current=name;this.clip=clip;}
   currentState(){return this.current;}
   shouldHandleSpecialEvents(value){this.special=value;}
   transition(name){
     if(!mapGet(this.clips,name)||![...items(this.states)].includes(name))fail('IllegalStateException','Unknown state: '+name);
     const allowed=this.multi?inv(this.transitions,'com.google.common.collect.Multimap','containsEntry','('+O+O+')Z',this.current,name):mapGet(this.transitions,this.current)===name;
     if(!allowed)fail('IllegalArgumentException','No transition from '+this.current+' to '+name);this.setState(name);
   }
   apply(time){
     const c=this.clip, events=inv(c,clip,'pastEvents','(FF)Ljava/lang/Iterable;',this.last??time,time);this.last=time;
     const pose={$javaClass:model+'IModelState',apply(part){
       const member=valueOf(part);if(!member||!instanceOf(member,joint))return opt(null);
       const sample=j=>inv(inv(c,clip,'apply','('+ref(joint)+')'+ref(jointClip),j),jointClip,'apply','(F)'+ref(transform),time);
       const compose=(a,b)=>inv(a,transform,'compose','('+ref(transform)+')'+ref(transform),b);
       let result=compose(sample(member),inv(member,joint,'getInvBindPose','()'+ref(transform)));
       const seen=new Set([member]);let j=member;
       while((j=valueOf(inv(j,joint,'getParent','()'+OPT)))!=null){if(seen.has(j))fail('IllegalStateException','Cyclic joint hierarchy');seen.add(j);result=compose(sample(j),result);}
       return opt(result);
     }};
     if(!this.special)return pairOf(pose,events);
     const output=[];
     for(const value of [...items(events)].reverse()) {const name=inv(value,event,'event','()'+STR);if(name.startsWith('!transition:'))this.transition(name.slice(12));else if(!name.startsWith('!'))output.push(value);}
     return pairOf(pose,new JavaList(output.reverse()));
   }
 }
 for(const [m,multi] of [[MAP,false],['Lcom/google/common/collect/ImmutableMultimap;',true]])bind(state,'('+MAP+MAP+LIST+m+STR+')V',(...args)=>new StateMachine(...args,multi));
 parents[state]=[stateInterface];parents[stateInterface]=[];
 statics[state]={getMissing:()=>({$javaClass:state,currentState:()=> 'missing',shouldHandleSpecialEvents(){},transition:()=>fail('IllegalStateException','Missing animation state machine'),apply:()=>pairOf({$javaClass:model+'IModelState',apply:()=>opt(null)},new JavaList())})};

 const animationCapability=A+'CapabilityAnimation', ap=animationCapability+'$DefaultItemAnimationCapabilityProvider';
 const capManager='net.minecraftforge.common.capabilities.CapabilityManager';
 let registered=null;
 Object.defineProperty(fields[animationCapability]={},'ANIMATION_CAPABILITY',{enumerable:true,get:()=>registered});
 statics[animationCapability]={register(){
   const manager=staticField(capManager,'INSTANCE',ref(capManager));
   manager.register(classToken(stateInterface),{writeNBT:()=>null,readNBT(){}}, {call:()=>statics[state].getMissing()});
   registered=getCapability(stateInterface);
 }};
 bind(ap,'('+ref(stateInterface)+')V',asm=>({hasCapability:c=>registered!==null&&c===registered,getCapability:c=>registered!==null&&c===registered?asm:null}));
 parents[ap]=['net.minecraftforge.common.capabilities.ICapabilityProvider'];

 const cap='net.minecraftforge.fluids.capability.', fluidHandler=cap+'IFluidHandler', tile=cap+'TileFluidHandler', container=cap+'ItemFluidContainer', provider='net.minecraftforge.common.capabilities.ICapabilityProvider';
 const tank='net.minecraftforge.fluids.FluidTank', properties=cap+'FluidTankPropertiesWrapper', fluidStack='Lnet/minecraftforge/fluids/FluidStack;';
 bind(properties,'('+ref(tank)+')V',tank=>({getContents:()=>inv(tank,fluidHandler,'getTankProperties','()['+ref(cap+'IFluidTankProperties'))[0].getContents(),
   getCapacity:()=>inv(tank,'net.minecraftforge.fluids.FluidTank','getCapacity','()I'),canFill:()=>inv(tank,'net.minecraftforge.fluids.FluidTank','canFill','()Z'),canDrain:()=>inv(tank,'net.minecraftforge.fluids.FluidTank','canDrain','()Z'),
   canFillFluidType:f=>inv(tank,'net.minecraftforge.fluids.FluidTank','canFillFluidType','('+fluidStack+')Z',f),canDrainFluidType:f=>inv(tank,'net.minecraftforge.fluids.FluidTank','canDrainFluidType','('+fluidStack+')Z',f)}));
 parents[properties]=[cap+'IFluidTankProperties'];
 const capability=()=>staticField(cap+'CapabilityFluidHandler','FLUID_HANDLER_CAPABILITY','Lnet/minecraftforge/common/capabilities/Capability;');
 bind(tile,'()V',()=>{const t=create(tank,'(I)V',[1000]);return {tank:t,hasCapability:c=>c!=null&&c===capability(),getCapability:c=>c!=null&&c===capability()?t:null,
   readFromNBT:tag=>{t.readFromNBT(tag);},writeToNBT:tag=>t.writeToNBT(tag)};});
 parents[tile]=['net.minecraft.tileentity.TileEntity',provider];
 bind(container,'(I)V',capacity=>({capacity,initCapabilities:stack=>create(cap+'templates.FluidHandlerItemStack','('+CON+'I)V',[stack,capacity])}));
 parents[container]=['net.minecraft.item.Item'];

 const info='net.minecraftforge.fml.client.ExtendedServerListData';
 bind(info,'('+STR+'ZLjava/util/Map;Z)V',(type,isCompatible,modData,isBlocked)=>({type,isCompatible,modData,isBlocked}));
 const version='net.minecraftforge.common.ForgeVersion', v={MOD_ID:'forge',majorVersion:14,minorVersion:23,revisionVersion:5,buildVersion:0,mcVersion:'1.12.2',mcpVersion:'9.42'};
 fields[version]=v;
 statics[version]={getMajorVersion:()=>v.majorVersion,getMinorVersion:()=>v.minorVersion,getRevisionVersion:()=>v.revisionVersion,getBuildVersion:()=>v.buildVersion,getVersion:()=>[v.majorVersion,v.minorVersion,v.revisionVersion,v.buildVersion].join('.')};

 const slot='net.minecraftforge.items.SlotItemHandler', handler='net.minecraftforge.items.IItemHandler', modifiable=handler+'Modifiable', stack='net.minecraft.item.ItemStack';
 const stackCall=(obj,n,d,...args)=>inv(obj,stack,n,d,...args), count=o=>stackCall(o,'func_190916_E','()I');
 bind(slot,'('+ref(handler)+'III)V',(h,index,xPos,yPos)=>{
   const get=()=>inv(h,handler,'getStackInSlot','(I)'+CON,index), set=s=>inv(h,modifiable,'setStackInSlot','(I'+CON+')V',index,s);
   const extract=(n,sim)=>inv(h,handler,'extractItem','(IIZ)'+CON,index,n,sim);
   const simulate=s=>{
     if(!instanceOf(h,modifiable))return count(s)-count(inv(h,handler,'insertItem','(I'+CON+'Z)'+CON,index,s,true));
     const current=get();set(staticField(stack,'field_190927_a',CON));
     try{return count(s)-count(inv(h,handler,'insertItem','(I'+CON+'Z)'+CON,index,s,true));}finally{set(current);}
   };
   return {index,xPos,yPos,itemHandler:h,getItemHandler:()=>h,getStack:get,putStack:set,onSlotChange(){},
    isItemValid:s=>!stackCall(s,'func_190926_b','()Z')&&inv(h,handler,'isItemValid','(I'+CON+')Z',index,s)&&simulate(s)>0,
    getSlotStackLimit:()=>inv(h,handler,'getSlotLimit','(I)I',index),getItemStackLimit:s=>{const copy=stackCall(s,'func_77946_l','()'+CON);stackCall(copy,'func_190920_e','(I)V',stackCall(s,'func_77976_d','()I'));return (instanceOf(h,modifiable)?0:count(get()))+simulate(copy);},
    canTakeStack:()=>!stackCall(extract(1,true),'func_190926_b','()Z'),decrStackSize:n=>extract(n,false),isSameInventory:other=>other?.$javaClass===slot&&other.getItemHandler()===h};
 });
 parents[slot]=['net.minecraft.inventory.Slot'];
 return {statics,fields,parents,constructors};
}
module.exports={createExtensionApi};
