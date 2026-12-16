'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {readAll}=require('../tools/mod2efi/lib/zip');
const {createRuntime}=require('../tools/forgejs/forge/runtime');
const {modDiscovery:d,chunkIO:io,blockstateModels:m,runtimeNetwork:n,serverConsole:t}=createRuntime().hostedServices;
const root=path.join(__dirname,'..');
function table(){return {annotations:[],packages:[],mods:[],addASMData(...row){this.annotations.push(row);},registerPackage(...row){this.packages.push(row);},addContainer(mod){this.mods.push(mod);}};}
test('discovers original JAR entrypoints, metadata and member annotations without initializing classes',()=>{
 const data=table(),discoverer=new d.ModDiscoverer(data);
 for(const name of ['AppleSkin-mc1.12-1.0.14.jar','foamfix-0.10.15-1.12.2.jar','jei_1.12.2-4.24.0.1043.jar']){
   discoverer.addCandidate(new d.ModCandidate(name,readAll(fs.readFileSync(path.join(root,name)))));
 }
 discoverer.addCandidate(new d.ModCandidate('library.jar',new Map()));
 discoverer.addCandidate(new d.ModCandidate('game.jar',new Map(),d.ContainerType.JAR,{classpath:true,minecraft:true}));
 assert.deepEqual(discoverer.identifyMods().map(mod=>[mod.modid,mod.mainClass]),[
   ['appleskin','squeek.appleskin.AppleSkin'],['foamfix','pl.asie.foamfix.FoamFix'],['jei','mezz.jei.JustEnoughItems']]);
 assert.deepEqual(discoverer.getNonModLibs(),['library.jar']);
 assert.ok(data.annotations.some(([,type,owner,member])=>type==='net.minecraftforge.fml.common.Mod$EventHandler'&&owner==='squeek.appleskin.AppleSkin'&&member.includes('(')));
 assert.ok(data.packages.some(([,pkg])=>pkg==='pl.asie.foamfix'));
});
test('annotation cache resolves enums, arrays, typed longs and nested annotation values',()=>{
 const data=table(),candidate=new d.ModCandidate('cached.jar',new Map());
 const json=JSON.stringify({'fixture/Mod':{name:'fixture/Mod',interfaces:['fixture/Marker'],annotations:[
   {id:3,type:'SUBTYPE',name:'Lfixture/Sub;',target:'fixture/Mod',value:{type:'LONG',value:'9007199254740993'}},
   {type:'CLASS',name:'Lnet/minecraftforge/fml/common/Mod;',target:'fixture/Mod',values:{modid:{value:'fixture'},nested:{type:'ANNOTATION',value:'3'},mode:{type:'ENUM',value:'Lfixture/Mode;/FAST'},counts:{type:'INT',values:['4','5']}}}
 ]}});
 const found=d.loadJsonAnnotations(json,candidate,data);
 const [record]=found.get('net.minecraftforge.fml.common.Mod');
 assert.equal(record.owner,'fixture.Mod');assert.deepEqual(record.values,{modid:'fixture',nested:{value:9007199254740993n},mode:{enum:'fixture.Mode',value:'FAST'},counts:[4,5]});
 assert.equal(found.get('fixture/Marker')[0].member,null);
 candidate.files.set('META-INF/fml_cache_annotation.json',new TextEncoder().encode(json));
 assert.equal(candidate.explore(table(),{cache:true})[0].modid,'fixture');
 const dir=new d.ModCandidate('classes',new Map([['broken.class',Uint8Array.of(1)]]),d.ContainerType.DIR);
 assert.deepEqual(dir.explore(table()),[]);assert.equal(dir.problems[0].name,'broken.class');
});
function fixture(){
 const log=[],world={getTotalWorldTime:()=>42};let finish;
 const chunk={setLastSaveTime:v=>log.push(['saveTime',v]),onLoad:()=>log.push('load')};
 const nbt={getCompoundTag:k=>k};
 const loader={readChunk:()=>{log.push('read');return new Promise(resolve=>{finish=()=>resolve([chunk,nbt]);});},loadEntities:(_,tag)=>log.push(['entities',tag])};
 const provider={postDataLoad:()=>log.push('event'),recreateStructures:()=>log.push('structures'),installChunk:()=>log.push('install'),populate:()=>log.push('populate')};
 return {log,world,loader,provider,chunk,finished:()=>finish()};
}
test('chunk I/O coalesces callbacks and defers main-thread promotion until tick',async()=>{
 const {log,world,loader,provider,finished}=fixture(),exec=new io.ChunkIOExecutor();
 const a=()=>log.push('a'),b=()=>log.push('b');
 const task=exec.queueChunkLoad(world,loader,provider,1,2,a);
 assert.equal(task,exec.queueChunkLoad(world,loader,provider,1,2,b));
 assert.ok(exec.dropQueuedChunkLoad(world,1,2,a));
 await Promise.resolve();exec.tick();assert.deepEqual(log,['read']);
 finished();await task.pending;assert.deepEqual(log,['read']);exec.tick();exec.tick();
 assert.deepEqual(log,['read',['entities','Level'],'event',['saveTime',42],'structures','install','load','populate','b']);
 assert.ok(new io.QueuedChunk(1,2,world).equals(task.getChunkInfo()));
 assert.ok(!new io.QueuedChunk(1,2,{}).equals(task.getChunkInfo()));
});
test('foreground chunk load waits for an in-flight read and publishes exactly once',async()=>{
 const {log,world,loader,provider,finished,chunk}=fixture(),exec=new io.ChunkIOExecutor();
 exec.queueChunkLoad(world,loader,provider,1,2,()=>log.push('async callback'));
 const a=exec.syncChunkLoad(world,loader,provider,1,2),b=exec.syncChunkLoad(world,loader,provider,1,2);
 await Promise.resolve();finished();assert.deepEqual(await Promise.all([a,b]),[chunk,chunk]);exec.tick();
 assert.equal(log.filter(item=>item==='install').length,1);assert.equal(log.filter(item=>item==='async callback').length,1);
});
test('Forge blockstate v1 applies defaults, sorted properties, explicit overrides and weighted submodels',()=>{
 const variant=m.loadBlockstate({forge_marker:1,defaults:{model:'base',textures:{default:'d'},weight:2},variants:{
   powered:{true:{textures:{lit:'yes'}},false:{textures:{lit:'no'}}},facing:{north:{y:0},south:{y:180}},
   'facing=south,powered=true':{model:'override',submodels:{overlay:[{model:'one'},{model:'two',weight:3}]}}
 }},'fixture:state',()=>assert.fail('unexpected fallback'));
 const key='facing=south,powered=true';assert.equal(variant.variants.size,4);
 assert.deepEqual(variant.variants.get(key).map(v=>[v.model,v.y,v.weight,v.submodels.overlay.model]),[['override',180,2,'one'],['override',180,6,'two']]);
 assert.deepEqual(variant.variants.get(key)[0].submodels.overlay.textures,{default:'d',lit:'yes'});
 assert.equal(m.loadBlockstate('{"forge_marker":9}','fixture',(_json,name)=>name),'fixture');
 assert.throws(()=>m.expandV1({defaults:{submodel:{model:'bad'}},variants:{}}),/Defaults/);
});
test('smart variants bake replacements and multilayer quads follow the active render layer',()=>{
 const ops=[];let layer=null;
 const make=name=>({getDefaultState:()=>name+'-default',getDependencies:()=>['dep'],getTextures:()=>[name],
   process(data){ops.push([name,'process',Object.fromEntries(data)]);return this;},retexture(data){ops.push([name,'textures',Object.fromEntries(data)]);return this;},
   bake(state){ops.push([name,'bake',state]);return{getQuads:()=>[name],handlePerspective:()=>[null,null]};}});
 const models=new Map(['base','part','missing'].map(name=>[name,make(name)]));
 const host={missing:()=>models.get('missing'),lookup:name=>models.get(name),compose:(a,b)=>[a,b],state:v=>v.state,renderLayer:()=>layer,layers:['SOLID','CUTOUT']};
 const composite=m.processVariant({model:'base',custom:{value:'test'},submodels:{part:{model:'part',state:'part-state'}}},models.get('base'),host);
 assert.deepEqual(composite.getDependencies(),['dep']);assert.deepEqual(composite.bake('default',null,null).getQuads(),['base','part']);
 assert.ok(ops.some(([name,op,v])=>name==='base'&&op==='process'&&v.value==='"test"'));
 const baked=new m.MultiLayerModel([],host).process(new Map([['base','"base"'],['CUTOUT','"part"']])).bake('default',null,null);
 assert.deepEqual(baked.getQuads(),['base','part']);layer='CUTOUT';assert.deepEqual(baked.getQuads(),['part']);layer='SOLID';assert.deepEqual(baked.getQuads(),['missing']);
});
test('Forge and FML runtime messages use registered IDs and schedule host state changes',()=>{
 const dim={kind:'dimension',dimensionId:-19,providerId:'THE_END'};assert.deepEqual(n.decodeForge(n.encodeForge(dim)),dim);
 const ids=new Map([['water',1],['lava',2]]),defaultNames=new Map([['water','minecraft:water'],['lava','minecraft:lava']]);
 assert.deepEqual(n.decodeForge(n.encodeForge({kind:'fluids',ids,defaultNames})),{kind:'fluids',ids,defaults:new Set(defaultNames.values())});
 assert.deepEqual(n.decodeForge(n.encodeForge({kind:'fluids',ids})).defaults,new Set());
 const gui={kind:'openGui',windowId:5,modId:'mod',modGuiId:40,x:-100,y:71,z:32};assert.deepEqual(n.decodeFml(n.encodeFml(gui)),gui);
 const callbacks=[],opened=[],player={world:{},openContainer:{},openGui(...args){opened.push(args);}};
 n.handleOpenGui(gui,{player:()=>player,isMainThread:()=>false,schedule:fn=>callbacks.push(fn)});assert.deepEqual(opened,[]);callbacks.pop()();assert.equal(player.openContainer.windowId,5);
 assert.throws(()=>n.decodeFml([0,1,4]),/Invalid/);
});
test('Forge channel dispatch preserves dimension registrations and negotiates fluid IDs and versions',()=>{
 let message,event;const log=[];
 const channel={SERVER:{onEvent:f=>{event=f;},setOutboundTarget:target=>log.push(target),send:bytes=>log.push(n.decodeForge(bytes))},CLIENT:{onMessage:f=>{message=f;}}};
 const host={isDimensionRegistered:id=>id===0,dimensionType:id=>id.toLowerCase(),registerDimension:(...v)=>log.push(v),
   getFluid:name=>({name}),initFluidIDs:(ids,defaults)=>log.push([...ids.values()], [...defaults]),fluidSnapshot:()=>({ids:new Map([['water',1]]),defaultNames:new Map([['water','default']])})};
 n.registerForgeChannel({newChannel:(_,name)=>{assert.equal(name,'FORGE');return channel;}}, {},'CLIENT',host);
 message({kind:'dimension',dimensionId:0,providerId:'OVERWORLD'});message({kind:'dimension',dimensionId:10,providerId:'OTHER'});
 event({type:'NetworkHandshakeEstablished'});message(log.at(-1));
 assert.deepEqual(log.slice(0,2),['NOWHERE',[10,'other']]);assert.deepEqual(log.slice(-2),[[1],['default']]);
 const holder=new n.NetworkModHolder({modId:'fixture',version:'2',acceptableVersionRange:'[1,3)'});
 assert.equal(holder.check(new Map([['fixture','1.5']]),'CLIENT'),true);assert.equal(holder.check(new Map([['fixture','3']]),'CLIENT'),false);
 assert.equal(holder.acceptsVanillaClient,false);assert.equal(holder.acceptsVanillaServer,true);
 assert.equal(new n.NetworkModHolder({modId:'fixture',version:'2',acceptableVersionRange:'*'}).acceptsVanillaClient,true);
});
test('console completion runs on the server thread and logging redraws active prompts',async()=>{
 const log=[];const server={callFromMainThread:fn=>{log.push('main');return fn();},getTabCompletions:(_s,input)=>{assert.equal(input,'/for');return ['/forge','', 'help'];},getPosition:()=>null,
   isServerRunning:()=>true,isServerStopped:()=>false,addPendingCommand:line=>log.push(line),initiateShutdown:()=>log.push('shutdown')};
 assert.deepEqual(await new t.ConsoleCommandCompleter(server).complete('for'),['forge','help']);
 const terminal={writer:()=>({write:msg=>log.push(msg),flush:()=>log.push('flush')}),close:()=>log.push('closed')};
 const out=new t.TerminalConsoleAppender({terminal,layout:value=>value});let turn=0;
 await t.handleCommands(server,out,()=>({callWidget:cmd=>log.push(cmd),readLine(){
   if(turn++===0){out.append('message');return '  forge tps ';}
   const error=new Error();error.name='UserInterruptException';throw error;
 }}));
 assert.deepEqual(log,['main','clear','message','redraw-line','redisplay','flush','forge tps','shutdown']);
 assert.equal(out.getReader(),null);await out.close();assert.equal(await t.handleCommands(server,out,()=>assert.fail('closed')),false);
});
