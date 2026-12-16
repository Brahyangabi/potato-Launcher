'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createRuntime}=require('../tools/forgejs/forge/runtime');
const {handshake:h,classPatches:p,serverCommands:c,libraryRepository:l,terminalFormat:f}=createRuntime().hostedServices;

test('Forge hello, ack, registration and registry use the real discriminators and wire widths',()=>{
 assert.deepEqual([...h.encode({kind:'serverHello',dimension:-2})],[0,2,255,255,255,254]);
 assert.deepEqual(h.decode([0,1]),{kind:'serverHello',protocol:1,dimension:0});
 assert.deepEqual([...h.encode({kind:'ack',phase:4})],[255,4]);
 assert.deepEqual(h.decode([254]),{kind:'reset'});
 assert.deepEqual([...new h.CompleteHandshake('SERVER').toBytes()],[1]);
 assert.equal(h.CompleteHandshake.fromBytes([0]).getSide(),'CLIENT');
 const mods=new Map([['forge','14.23.5.2860'],['fixture','á']]);
 assert.deepEqual(h.decode(h.encode({kind:'modList',mods})),{kind:'modList',mods});
 const data={kind:'registry',name:'minecraft:blocks',more:true,ids:new Map([['fixture:ore',4096]]),dummied:new Set(['fixture:old']),overrides:new Map([['fixture:ore','fixture']])};
 assert.deepEqual(h.decode(h.encode(data)),data);
 assert.throws(()=>h.decode([2,128,128]),/width/);
 assert.throws(()=>h.decode([2,1,8,65]),/Truncated/);
 assert.throws(()=>h.encode({...data,ids:new Map([['fixture:ore',2**21]])}),/out of range/);
 let registered;assert.ok(h.readRegistration(h.registration(['fixture']),(_,names)=>registered=names));
 assert.deepEqual([...registered],['FML|HS','FML','FML|MP','fixture']);
});
function conversation({local=false,reject=null,missing=null}={}){
 const queue=[], completed=[], errors=[], regs=[], dims=[], trace=[];
 const clientMods=new Map([['fixture','1']]),serverMods=new Map([['fixture','2']]);
 const entry={ids:new Map([['fixture:ore',2048]]),dummied:new Set(),overrides:new Map()};
 const pending=(peer,pkt)=>{queue.push([peer,pkt]);if(pkt.channel==='FML|HS')trace.push([peer,h.decode(pkt.bytes)]);};
 const hooks=(peer,mods)=>({local,mods,send:pkt=>pending(peer,pkt),reject:msg=>errors.push(msg),
   complete:msg=>h.completeHandshake(msg,{complete:side=>completed.push(side)},()=>assert.fail('not consumed'))});
 const client=new h.HandshakeDispatcher('CLIENT',{...hooks('server',clientMods),dimension:n=>dims.push(n),checkMods:()=>reject,
   injectSnapshot:snap=>{regs.push(snap);return missing;}});
 const server=new h.HandshakeDispatcher('SERVER',{...hooks('client',serverMods),initiate:()=>-4,
   takeSnapshot:()=>new Map([['minecraft:blocks',entry],['minecraft:items',entry]])});
 client.accept(null);server.accept(null);
 let steps=0;
 while(queue.length){assert.ok(++steps<30);const [peer,pkt]=queue.shift();(peer==='client'?client:server).receive(pkt);}
 return {client,server,completed,errors,regs,dims,trace};
}
test('remote handshake exchanges snapshots in order before completing both sides',()=>{
 const {client,server,completed,errors,regs,dims,trace}=conversation();
 assert.deepEqual(errors,[]);assert.deepEqual(dims,[-4]);assert.deepEqual(completed,['SERVER','CLIENT']);
 assert.equal(client.state,'DONE');assert.equal(server.state,'DONE');
 assert.deepEqual([...regs[0].keys()],['minecraft:blocks','minecraft:items']);
 assert.deepEqual(trace.filter(([,m])=>m.kind==='registry').map(([,m])=>m.more),[true,false]);
 assert.deepEqual([...server.mods],[['fixture','1']]);assert.ok(client.channels.has('FML|HS'));
 client.accept({kind:'reset'});assert.equal(client.state,'HELLO');
});
test('local and rejected handshakes do not apply remote registries',()=>{
 const local=conversation({local:true});assert.equal(local.client.state,'DONE');assert.deepEqual(local.regs,[]);
 const reject=conversation({reject:'incompatible'});assert.equal(reject.client.state,'ERROR');assert.deepEqual(reject.errors,['incompatible']);assert.deepEqual(reject.regs,[]);
 const missing=conversation({missing:new Set(['fixture:ore'])});assert.equal(missing.client.state,'ERROR');assert.ok(!missing.completed.includes('CLIENT'));
 const stages=new Map(), output=[];
 assert.equal(h.injectHandshakePacket({sendProxy:()=>assert.fail('not a proxy')},'ordinary'),false);
 const client=h.installHandshake({add:(name,fn)=>stages.set(name,fn)},'CLIENT',{send:pkt=>output.push(pkt),abort:v=>output.push(v)});
 const forwarded=[];stages.get('fml:registration')({channel:'other'},pkt=>forwarded.push(pkt));assert.equal(forwarded[0].channel,'other');
 client.accept(null);assert.equal(client.state,'DONE');assert.equal(output[1],'VANILLA');
});
test('Forge binpatch files round-trip and patch in archive order with Adler validation',()=>{
 const original=Uint8Array.from({length:96},(_,i)=>i), mid=original.slice(),final=original.slice();mid[10]=111;final[30]=222;
 const first=p.generatePatch('p\0😀','a','net.Test',original,mid),second=p.generatePatch('two','a','net.Test',mid,final);
 assert.equal(p.adler32(new TextEncoder().encode('Wikipedia')),0x11e60398);
 assert.equal(p.ClassPatch.decode(first.encode()).name,first.name);
 const manager=new p.ClassPatchManager();manager.setup([['binpatch/client/a.binpatch',first.encode()],['binpatch/client/b.binpatch',second.encode()],['binpatch/server/a.binpatch',second.encode()]],'CLIENT');
 assert.throws(()=>manager.applyPatch('a','net.Test',new Uint8Array([1])),/checksum/);
 const result=manager.getPatchedResource('a','net.Test',{getClassBytes:name=>{assert.equal(name,'a');return original;}});
 assert.deepEqual(result,final);result[0]=12;assert.deepEqual(manager.applyPatch('a','net.Test',original),final);
 assert.throws(()=>p.ClassPatch.decode(first.encode().subarray(0,-1)),/payload size/);
 manager.setup([['binpatch/client/new.binpatch',p.generatePatch('new','b','B',null,[1,2]).encode()]],'client');
 assert.deepEqual([...manager.applyPatch('b','B',null)],[1,2]);
});
function sender(level){const messages=[];return {messages,canUseCommand:n=>level>=n,sendMessage:m=>messages.push(m),dimension:()=>0,getPosition:()=>({x:0,y:64,z:0})};}
test('Forge command tree dispatches aliases, permissions, help and per-world TPS',()=>{
 const root=c.forgeCommand(),guest=sender(0),admin=sender(4),events=[];
 const srv={dimensionTimes:()=>[[0,[25e6,75e6]],[1,[100e6]]],tickTimes:()=>[40e6],dimensionType:id=>id?'END':'OVERWORLD',dimensions:()=>[[0,'OVERWORLD'],[1,'END']],
   tracker:type=>({start:n=>events.push([type,n]),reset:()=>events.push('reset')})};
 assert.deepEqual(root.getTabCompletions(srv,guest,[''],null),['dimensions','help','tps']);
 assert.equal(root.getSubCommand('gen'),root.getSubCommand('generate'));
 assert.throws(()=>root.execute(srv,guest,['gen']),/permission/);
 assert.throws(()=>root.execute(srv,admin,['unknown']),/invalid_cmd/);
 root.execute(srv,guest,['help','tps']);assert.equal(guest.messages.pop().key,'commands.forge.tps.usage');
 root.execute(srv,guest,['tps','1']);assert.deepEqual(guest.messages.pop().args,['Dim  1 (END)','100.000','10.000']);
 root.execute(srv,guest,['dimensions']);assert.deepEqual(guest.messages.pop(),{text:'END: [1]'});
 root.execute(srv,admin,['track','start','entity','5']);root.execute(srv,admin,['track','reset','te']);assert.deepEqual(events,[['entity',5],'reset']);
 assert.throws(()=>root.addSubcommand({}),/Don't add/);
});
test('chunk generation spirals, respects save backpressure, loads population neighbors and restores dimension',()=>{
 const root=c.forgeCommand(),op=sender(4),log=[];let scheduled,pending=101;
 const world={pendingSaves:()=>pending,getChunk:(x,z)=>{log.push([x,z]);return{x,z,isTerrainPopulated:()=>x!==0||z!==0};},
   saveChunk:chunk=>log.push(['save',chunk.x]),isWatched:chunk=>chunk.x===1,queueUnload:chunk=>log.push(['unload',chunk.x,chunk.z])};
 const srv={world:()=>world,keepDimensionLoaded:(id,on)=>{log.push([id,on]);return on;},
   parseBlockPos:()=>({x:0,z:0}),scheduleChunkWorker:w=>scheduled=w};
 root.execute(srv,op,['gen','0','64','0','10']);assert.ok(scheduled.hasWork());
 assert.deepEqual(scheduled.queue.slice(0,4).map(p=>[p.x,p.z]),[[0,0],[1,0],[1,1],[0,1]]);
 assert.equal(scheduled.doWork(srv,0),false);assert.deepEqual(log,[]);
 pending=0;assert.equal(scheduled.doWork(srv,10),true);
 assert.deepEqual(log.slice(0,6),[[0,true],[0,0],[1,0],[1,1],[0,1],['save',0]]);
 while(scheduled.hasWork())scheduled.doWork(srv,20);
 assert.deepEqual(log.at(-1),[0,false]);assert.deepEqual(op.messages.at(-1).args,[1,10,0]);
});
test('setdimension and entity list use injected command host state',()=>{
 const root=c.forgeCommand(),op=sender(2);let transfer;
 const e={dimension:0,getName:()=> 'mob',getPosition:()=>({x:32,z:0}),typeName:()=> 'fixture:mob',isRiding:()=>false,isBeingRidden:()=>false,isNonBoss:()=>true,changeDimension:(...args)=>transfer=args};
 const srv={resolveEntity:()=>e,hasDimension:d=>d===1,world:()=>({entities:()=>[e,e]})};
 root.execute(srv,op,['setdim','mob','1']);assert.deepEqual(transfer,[1,op.getPosition()]);
 root.execute(srv,op,['entity','list','fixture:*']);assert.deepEqual(op.messages.at(-1),{text:'  2: 2, 0'});
 assert.deepEqual(c.text({isVanilla:()=>true,translate:(key,n)=>key+n},'test',2),{text:'test2'});
});
function memoryFS(){
 const values=new Map(),files=new Map();
 const file=k=>{if(!files.has(k))files.set(k,{exists:()=>values.has(k),read:()=>values.get(k),write:v=>values.set(k,v),delete:()=>values.delete(k),getAbsolutePath:()=>k});return files.get(k);};
 return {file,move:(a,b)=>{b.write(a.read());a.delete();},md5:()=> 'checksum'};
}
test('artifact repositories resolve builds and snapshot links; flattened lists prefer newer versions',()=>{
 const fs=memoryFS(), repo=new l.Repository('fixture',fs), link=new l.LinkRepository(fs);
 const release=new l.Artifact(repo,'org.example:demo:1.0:client@zip');
 assert.equal(release.getPath(),'org/example/demo/1.0/demo-1.0-client.zip');
 assert.throws(()=>new l.Artifact(repo,'org.example:../demo:1'),/Invalid/);
 const a=new l.Artifact(repo,'org.example:demo:2-SNAPSHOT','20261001.010000'),b=a.in(repo,'20261002.020000');
 for(const item of [a,b]){const src=fs.file(item.timestamp);src.write(item.timestamp);repo.archive(item,src,'manifest');}
 assert.equal(repo.resolve(a.in(repo,null)).timestamp,b.timestamp);
 b.getFile().delete();assert.equal(repo.resolve(a.in(repo,null)).timestamp,a.timestamp);
 const legacy=fs.file('legacy');legacy.write('jar');link.archive(b,legacy);assert.equal(link.resolve(a).getFile(),legacy);
 assert.deepEqual(link.filterLegacy([legacy,release.getFile()]),[release.getFile()]);
 const parent=new l.MemoryModList(repo);parent.add(release);assert.equal(parent.getName(),'MEMORY');
 const child=new l.ModList(repo,fs.file('list.json'),parent);child.add(new l.Artifact(repo,'org.example:demo:1.1:client@zip'));
 child.save();assert.deepEqual(l.ModList.read(repo,fs.file('list.json'),parent).flatten().map(String),['org.example:demo:1.1:client@zip']);
});
test('terminal format strips only valid Minecraft codes and selects ANSI levels and logger patterns',()=>{
 assert.equal(f.minecraftFormatting('§aHi§Z!§',{strip:true}),'Hi§Z!§');
 assert.equal(f.minecraftFormatting('§aHi'),'\x1b[0;32;1mHi\x1b[m');
 assert.equal(f.minecraftFormatting('§aHi',{keep:true}),'§aHi');
 assert.equal(f.highlightError('WARN','warning'),'\x1b[33;1mwarning\x1b[m');
 assert.equal(f.highlightError('INFO','plain'),'plain');
 const selector=new f.LoggerNamePatternSelector('default',[['net.example.,Other','custom']]);
 assert.equal(selector.getFormatters({loggerName:'net.example.Foo'}),'custom');
 assert.equal(selector.getFormatters({loggerName:'net.examples.Foo'}),'default');
});
