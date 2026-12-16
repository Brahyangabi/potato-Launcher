'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createRuntime}=require('../tools/forgejs/forge/runtime');
const {fluidBlocks:f,configScreens:c,animationRender:a,itemMesh:m,geometryModels:g,specialModels:s}=createRuntime().hostedServices;
const p=(x,y,z)=>({x,y,z});
const pos=p(0,3,0);
const stone={solid:true,blocksMovement:true};
function world(){
 const state=new Map(),scheduled=[],drops=[],key=p=>[p.x,p.y,p.z].join(',');
 return {height:16,state,scheduled,drops,get:p=>state.get(key(p)),set:(p,value)=>state.set(key(p),value),clear:p=>state.delete(key(p)),schedule:(...v)=>scheduled.push(v),drop:(...v)=>drops.push(v)};
}
test('classic fluids recover sources, schedule level changes and flow vertically first',()=>{
 const w=world(),water=new f.BlockFluidClassic({name:'water'},{canCreateSources:true});
 w.set(p(-1,3,0),water.state());w.set(p(1,3,0),water.state());w.set(p(0,2,0),stone);w.set(pos,water.state(3));
 water.updateTick(w,pos,w.get(pos));assert.equal(water.isSourceBlock(w,pos),true);assert.equal(w.scheduled[0][1],water);
 w.clear(p(0,2,0));water.updateTick(w,pos,w.get(pos));assert.equal(w.get(p(0,2,0)).level,1);
 assert.equal(water.drain(w,p(0,2,0),true),null);assert.equal(water.drain(w,pos,false).amount,1000);
 assert.equal(water.place(w,pos,{amount:999},false),0);assert.equal(water.canDrain(w,pos),true);
 const gas=new f.BlockFluidClassic({density:-100});w.set(pos,gas.state());gas.updateTick(w,pos,w.get(pos));assert.equal(w.get(p(0,4,0)).block,gas);
});
test('finite fluid spread conserves quanta, obeys density swaps, and simulates transfers without mutation',()=>{
 const w=world(),f1=new f.BlockFluidFinite({name:'dense',density:1600}),f2=new f.BlockFluidFinite({name:'light',density:300});
 w.set(p(0,2,0),stone);w.set(pos,f1.state(7));f1.updateTick(w,pos,w.get(pos),{nextInt:()=>0});
 assert.equal([...w.state.values()].filter(s=>s.block===f1).reduce((n,s)=>n+s.level+1,0),8);
 assert.equal(f1.place(w,p(2,3,0),{amount:300},false),250);assert.equal(w.get(p(2,3,0)),undefined);
 assert.equal(f1.place(w,p(2,3,0),{amount:300},true),250);assert.equal(f1.drain(w,p(2,3,0),true).amount,250);
 w.set(pos,f1.state(4));w.set(p(0,2,0),f2.state(3));assert.equal(f1.tryToFlowVerticallyInto(w,pos,5),0);
 assert.equal(w.get(pos).block,f2);assert.equal(w.get(p(0,2,0)).block,f1);
});
test('fluid dispenser returns single filled containers and spills overflow only when insertion fails',()=>{
 const overflow=[],host={getFluidContained:stack=>stack.fluid??null,isEmpty:stack=>stack.count===0,count:stack=>stack.count,
   pickUp:()=>({success:true,result:{count:1,fluid:'water'}}),insert:()=>-1,dispense:(_src,stack)=>{overflow.push(stack);return stack;},
   copy:s=>({...s}),shrink:(s,n)=>{s.count-=n;},dump:()=>({success:false})};
 const empty={count:3};assert.deepEqual(f.dispenseFluidContainer({},empty,host),{count:2});assert.equal(empty.count,3);
 assert.deepEqual(overflow,[{count:1,fluid:'water'}]);
 assert.deepEqual(f.dispenseFluidContainer({},{count:1},host),{count:1,fluid:'water'});
 assert.deepEqual(f.dispenseFluidContainer({},{count:1,fluid:'lava'},host),{count:1,fluid:'lava'});
});
function element(value,defaults,options={}){const list=Array.isArray(value);return {isProperty:()=>true,isList:()=>list,get:()=>value,getList:()=>value,getDefault:()=>defaults,getDefaults:()=>defaults,set:v=>{value=v;},...options};}
test('config entries safeguard world restart fields and apply changes through child editors',()=>{
 const number=element(3,1,{getMinValue:()=>0,getMaxValue:()=>5,requiresMcRestart:()=>true});
 const flags=element(['fast'],['normal'],{getValidValues:()=>['fast','normal'],getMaxListLength:()=>2});
 const mode=element('fast','normal'),locked=element(true,false,{requiresWorldRestart:()=>true});
 const emitted=[],forms=[],host={show:f=>forms.push(f),onConfigChanged:e=>emitted.push(e),wrapText:(msg)=>[msg]};
 const screen=new c.GuiConfig('parent',[number,flags,mode,locked],{host,modId:'fixture',worldRunning:true});
 screen.entries.getListEntry(0).set(4);screen.entries.getListEntry(3).set(false);
 const edit=new c.GuiEditArray(screen,screen.entries.getListEntry(1),host);
 assert.equal(edit.entries.addNewEntry(1,'normal'),true);assert.equal(edit.entries.addNewEntry(2,'normal'),false);
 assert.equal(edit.done(),true);
 const select=new c.GuiSelectString(screen,screen.entries.getListEntry(2),[['normal','Normal'],['fast','Fast']],host);
 assert.equal(select.entries.select('invalid'),false);select.entries.defaults();select.done();
 assert.equal(screen.done(),true);assert.equal(number.get(),4);assert.equal(locked.get(),true);
 assert.deepEqual(flags.getList(),['fast','normal']);assert.equal(mode.get(),'normal');assert.equal(emitted[0].requiresMcRestart,true);
 const dialog=forms.at(-1);assert.ok(dialog instanceof c.GuiMessageDialog);dialog.confirm();assert.equal(forms.at(-1),'parent');
});
test('config undo/default/validation and hover timers do not commit invalid or canceled input',()=>{
 const value=element(3,2,{getMinValue:()=>1,getMaxValue:()=>5});const entries=new c.GuiConfigEntries([value]);
 entries.getListEntry(0).set(99);entries.saveConfigElements();assert.equal(value.get(),3);
 entries.undoAllChanges();assert.equal(entries.isChanged(),false);entries.setAllToDefault();entries.saveConfigElements();assert.equal(value.get(),2);
 let now=0;const button={x:3,y:2,width:12,height:7,visible:true},hover=new c.HoverChecker(button,10,()=>now);
 assert.equal(hover.checkHover(4,3),false);now=10;assert.equal(hover.checkHover(4,3),true);button.visible=false;assert.equal(hover.checkHover(4,3),false);
 button.visible=true;now=25;assert.equal(hover.checkHover(4,3),false);
});
test('animation item poses compose with base state and world time resets across worlds',()=>{
 let now=200;const w={getTotalWorldTime:()=>now},clock=a.createAnimationClock();
 assert.equal(clock.getWorldTime(w),0);now+=20;clock.setClientPartialTickTime(.5);
 const calls=[],model={bake:(...args)=>{calls.push(args);return 'baked';}},fallback={handleItemState:()=> 'original'};
 const override=new a.AnimationItemOverrideList(model,'rest','item','sprites',fallback,{clock,animation:s=>s.asm,compose:(...v)=>v,clientWorld:()=>w});
 assert.equal(override.handleItemState('original',{},w), 'original');
 assert.equal(override.handleItemState('original',{asm:{apply:t=>[t,[]]}},null,{world:w}),'baked');
 assert.deepEqual(calls,[[[1.025,'rest'],'item','sprites']]);assert.equal(clock.getWorldTime({getTotalWorldTime:()=>500}),0);
});
test('animated TESR updates extended state and restores buffer and lighting after drawing',()=>{
 const log=[],w={getTotalWorldTime:()=>10},buffer={setTranslation:(...v)=>log.push(v)};
 const host={clock:a.createAnimationClock(),animation:()=>({apply:t=>['pose',[t]]}),region:()=>({getBlockState:()=>({static:true})}),
   hasStaticProperty:state=>state.static,setStatic:(_,v)=>({static:v}),hasAnimationProperty:()=>true,
   cleanState:v=>v,modelForState:()=> 'model',setAnimation:(state,pose)=>({...state,pose}),renderModel:(_,model,state)=>log.push([model,state]),handleEvents:(_,t,e)=>log.push([t,e]),
   bindBlockAtlas:()=>log.push('atlas'),disableItemLighting:()=>log.push('dark'),enableItemLighting:()=>log.push('lit'),setupBlend(){},disableCull(){},
   setSmooth(){},ambientOcclusion:()=>true,beginQuads:()=>buffer,draw:()=>log.push('draw')};
 new a.AnimationTESR(host).render({getPos:()=>p(1,2,3),getWorld:()=>w},5,6,7,0,0,1);
 assert.deepEqual(log,['atlas','dark',[0,[0]],[4,4,4],['model',{static:false,pose:'pose'}],[0,0,0],'draw','lit']);
});
test('animated entity pipes both general and face quads and weights block-part joint transforms',async()=>{
 const log=[],quad={pipe:()=>log.push('quad')},lighter={setParent(){},setWorld(){},setState(){},setBlockPos(){},updateBlockInfo:()=>log.push('light')};
 const host={animation:()=>({apply:()=>['pose',[]]}),loadModel:()=>({bake:()=>({getQuads:()=>[quad]})}),vertexConsumer:()=>({}),faces:['NORTH'],
   pushMatrix:()=>log.push('push'),popMatrix:()=>log.push('pop'),disableItemLighting(){},enableItemLighting(){},rotate(){},beginQuads:()=>({setTranslation(){}}),draw:()=>log.push('draw')};
 new a.AnimationModelBase('animated',lighter,host).render({posX:0,posY:0,posZ:0,height:2},20);
 assert.deepEqual(log,['push','light','quad','quad','draw','pop']);
 const model=await a.ModelBlockAnimation.loadVanillaAnimation({readText:async()=>'{"joints":{"a":{"1":[1]},"b":{"1":[3]}},"clips":{"walk":{"frames":3}}}'},'armature',{decodeClip:x=>x});
 assert.deepEqual(model.getClips().get('walk'),{frames:3});
 assert.deepEqual(model.getPartTransform({},null,1,{matrixFor:(_,name)=>Array(16).fill(name==='a'?2:4),isIdentity:()=>false,transform:v=>v}),Array(16).fill(3.5));
});
const sprite=(data=[0xffffffff],width=1,height=1)=>({width,height,frames:[data],u:v=>v/16,v:v=>v/16});
test('texture conversion merges opaque strips and pipes reordered vertex attributes',()=>{
 const original=m.DEFAULT_BAKED_FORMAT,normal={usage:'NORMAL',type:'BYTE',count:4,index:0};
 assert.equal(m.moreSpecific([...original.slice(0,3),normal],original),true);
 const texture=sprite([0xffffffff,0,0xffffffff,0],2,2),quads=m.convertTexture(original,null,texture,texture,.5,'SOUTH',0xff0080ff,3);
 assert.equal(quads.length,1);const q=quads[0];assert.equal(q.getTintIndex(),3);assert.equal(q.getFace(),'SOUTH');
 assert.equal(q.data[1][0][0],.5);assert.deepEqual(q.data[0][1],[0,128/255,1,1]);
 const trace=[];q.pipe({setQuadTint:v=>trace.push(v),setQuadOrientation(){},setApplyDiffuseLighting(){},setTexture(){},getVertexFormat:()=>[original[2],normal],put:(...v)=>trace.push(v)});
 assert.equal(trace[0],3);assert.deepEqual(trace[2],[1,[]]);
 const model=new m.ItemLayerModel(['test:one']).retexture(new Map([['layer0','test:two']]));assert.deepEqual(model.getTextures(),['test:two']);
 const baked=model.bake({},original,()=>sprite());assert.equal(baked.getQuads(null,null).length,6);assert.deepEqual(baked.getQuads(null,'NORTH'),[]);
});
test('OBJ loader resolves domain fallback, material UVs, negative indices, and retextures at bake',async()=>{
 const loader=new g.OBJLoader(),resources=new Map([
   ['fixture:models/item/tool.obj','mtllib tool.mtl\ng blade\nv 0 0 0\nv 1 0 0\nv 1 1 0\nvt 0 0\nvt 1 0\nvt 1 1\nusemtl iron\nf -3/1 -2/2 -1/3'],
   ['fixture:models/item/tool.mtl','newmtl iron\nKd 0.1 0.5 0.8\nmap_Kd fixture:metal']]);
 loader.addDomain('FIXTURE');loader.onResourceManagerReload({async readText(path){if(resources.has(path))return resources.get(path);const e=new Error('missing');e.code='ENOENT';throw e;}});
 assert.ok(loader.accepts('fixture:models/block/tool.obj#inventory'));assert.equal(loader.accepts('other:tool.obj'),false);
 const model=await loader.loadModel('fixture:models/block/tool.obj');
 assert.deepEqual(model.getTextures(),['fixture:metal']);
 const baked=model.retexture(new Map([['iron','fixture:gold']])).process(new Map([['flip-v','true']])).bake({visible:group=>group==='blade'},[],String,{quad:value=>value});
 const [face]=baked.getQuads(null,null);assert.equal(face.vertices.length,4);assert.deepEqual(face.vertices[0].uv,[0,1]);assert.equal(face.sprite,'fixture:gold');
});
const i=n=>{const b=Buffer.alloc(4);b.writeInt32LE(n);return b;};
const float=n=>{const b=Buffer.alloc(4);b.writeFloatLE(n);return b;};
const chunk=(tag,...chunks)=>{const bytes=Buffer.concat(chunks);return Buffer.concat([Buffer.from(tag),i(bytes.length),bytes]);};
test('BB3D parses real chunk layouts, validates bounds, and interpolates key frames',async()=>{
 const vertices=chunk('VRTS',i(0),i(0),i(0),...[0,0,0,1,0,0,0,1,0].map(float));
 const tris=chunk('TRIS',i(-1),i(0),i(1),i(2));
 const keys=chunk('KEYS',i(1),i(1),float(0),float(0),float(0),i(2),float(4),float(0),float(0));
 const node=chunk('NODE',Buffer.from('joint\0'),...[0,0,0,1,1,1,1,0,0,0].map(float),chunk('MESH',i(-1),vertices,tris),keys,chunk('ANIM',i(0),i(2),float(20)));
 const bytes=chunk('BB3D',i(100),node),loader=new g.B3DLoader();loader.addDomain('fixture');loader.onResourceManagerReload({readBytes:async()=>bytes});
 assert.ok(loader.accepts('fixture:models/item/test.b3d'));const model=await loader.loadModel('fixture:models/item/test.b3d');
 assert.equal(model.getMeshes().get('joint').mesh.faces.length,1);
 assert.deepEqual(model.getRoot().rotation,[0,0,0,1]);
 const clip=new g.B3DClip({transform:pos=>pos[0],slerp:(start,end,t)=>start+(end-start)*t});assert.equal(clip.apply({node:model.getRoot()}).apply(1.5),2);
 assert.throws(()=>g.B3DModel.parse(bytes.subarray(0,-1)),/size/);
});
test('bucket overrides cache fluid models and delegate-based item model locations survive replacement',()=>{
 const water={name:'water',still:'water',flowing:'flow',overlay:'foam',color:0xffaabbcc},get=()=>sprite(),bucket=new s.ModelDynBucket({fluid:name=>name==='water'?water:null,getFluidContained:item=>item.fluid},{base:'bucket',liquid:'mask',cover:'cover'});
 const baked=bucket.bake({},m.DEFAULT_BAKED_FORMAT,get),overrides=baked.getOverrides();
 const next=overrides.handleItemState(baked,{fluid:{fluid:water}});assert.notEqual(next,baked);
 assert.equal(overrides.handleItemState(baked,{fluid:{fluid:water}}),next);
 assert.ok(next.getQuads(null,null).some(q=>q.getTintIndex()===1));
 assert.equal(s.fluidContainerColor({},0,{}),-1);assert.equal(s.fluidContainerColor({},1,{getFluidContained:()=>({fluid:water}),color:f=>f.color}),water.color);
 let revision=1;const mesher=new s.ItemModelMesherForge({getModel:location=>[revision,location]});const delegate={};mesher.register({delegate},2,'fixture:item');revision++;
 assert.equal(mesher.getLocation({item:{delegate},metadata:2}),'fixture:item');mesher.rebuildCache();assert.deepEqual(mesher.getItemModel({delegate},2),[2,'fixture:item']);
 const surface=new s.ModelFluid(water).bake({},m.DEFAULT_BAKED_FORMAT,get);assert.equal(surface.getQuads({corners:[.5,.5,.5,.5],overlays:[true]},'WEST').length,1);
 assert.equal(surface.getQuads({corners:[.5,.5,.5,.5]},'UP')[0].data[0][0][1],.5);
});
test('missing model draws diagnostic glyphs only on the general face and caches them',()=>{
 const font=new s.SimpleModelFontRenderer(Array(256).fill(6),m.DEFAULT_BAKED_FORMAT),base={bake:()=>({getQuads:()=>['missing']})};
 const model=new s.FancyMissingModel(base,'AB',{font:()=>font,smallState:state=>state,wrap:x=>[x],zoomInGui:true,transform:()=>null}).bake({},m.DEFAULT_BAKED_FORMAT,()=>sprite());
 assert.deepEqual(model.getQuads(null,'NORTH'),['missing']);assert.equal(model.getQuads(null,null).length,7);assert.equal(font.build().length,0);
 assert.equal(model.getQuads(null,null)[1],model.getQuads(null,null)[1]);assert.notEqual(model.handlePerspective('GUI')[0],model);
});
