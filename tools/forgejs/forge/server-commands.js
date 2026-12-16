'use strict';
const order=(a,b)=>a<b?-1:a>b?1:0;
class CommandError extends Error { constructor(key,...args){super(key);this.key=key;this.args=args;} }
const text=(sender,key,...args)=>sender.isVanilla?.() ? {text:sender.translate(key,...args)} : {key,args};
const send=(sender,key,...args)=>sender.sendMessage(text(sender,key,...args));
function command(name,usage,level,execute,aliases=[],complete=()=>[]) {
  return {getName:()=>name,getUsage:()=>usage,getRequiredPermissionLevel:()=>level,getAliases:()=>aliases.slice(),
    checkPermission:(_,sender)=>level===0||sender.canUseCommand(level,name),execute,getTabCompletions:complete,isUsernameIndex:()=>false};
}
class CommandTree {
  constructor(name,usage,level){Object.assign(this,command(name,usage,level));delete this.execute;delete this.getTabCompletions;delete this.isUsernameIndex;this.commands=new Map();this.aliases=new Map();}
  addSubcommand(cmd){this.commands.set(cmd.getName(),cmd);for(const alias of cmd.getAliases())this.aliases.set(alias,cmd);}
  getSubCommand(name){return this.commands.get(name)??this.aliases.get(name)??null;}
  getSubCommands(){return [...this.commands.values()];}
  getCommandMap(){return new Map(this.commands);}
  getSortedCommandList(){return this.getSubCommands().sort((a,b)=>order(a.getName(),b.getName()));}
  allowed(server,sender){return this.getSortedCommandList().filter(c=>c.checkPermission(server,sender));}
  execute(server,sender,args){
    const list=()=>this.allowed(server,sender).map(c=>c.getName()).join(', ');
    if(!args.length)return send(sender,'commands.tree_base.available_subcommands',list());
    const cmd=this.getSubCommand(args[0]);if(!cmd)throw new CommandError('commands.tree_base.invalid_cmd.list_subcommands',args[0],list());
    if(!cmd.checkPermission(server,sender))throw new CommandError('commands.generic.permission');
    return cmd.execute(server,sender,args.slice(1));
  }
  getTabCompletions(server,sender,args,pos){
    if(args.length===1)return this.allowed(server,sender).map(c=>c.getName()).filter(name=>name.toLowerCase().startsWith(args[0].toLowerCase()));
    return this.getSubCommand(args[0])?.getTabCompletions(server,sender,args.slice(1),pos)??[];
  }
  isUsernameIndex(args,index){return index>0&&args.length>1&&(this.getSubCommand(args[0])?.isUsernameIndex(args.slice(1),index-1)??false);}
}
class CommandTreeHelp extends CommandTree {
  constructor(parent){super('help','commands.forge.usage.help',0);this.parent=parent;for(const c of parent.getSubCommands()){
    const sub=command(c.getName(),c.getUsage(),0,(_,s)=>send(s,c.getUsage(s)));sub.checkPermission=(srv,s)=>c.checkPermission(srv,s);this.addSubcommand(sub);
  }}
  execute(server,sender,args){if(args.length)return super.execute(server,sender,args);send(sender,this.parent.getUsage(sender));for(const sub of this.allowed(server,sender))sub.execute(server,sender,[]);}
}
const int=(s,min=-2147483648,max=2147483647)=>{const n=Number(s);if(!/^[+-]?\d+$/.test(s)||!Number.isInteger(n)||n<min||n>max)throw new CommandError('commands.generic.num.invalid',s);return n;};
const pos=(x,y,z)=>({x,y,z});
function spiral(start,total){
  const queue=[start];const add=(x,z)=>{if(queue.length<total)queue.push(pos(start.x+x,start.y,start.z+z));};
  for(let r=1;queue.length<total;r++){
    for(let q=1-r;q<=r&&queue.length<total;q++)add(r,q);
    for(let q=r-1;q>=-r&&queue.length<total;q--)add(q,r);
    for(let q=r-1;q>=-r&&queue.length<total;q--)add(-r,q);
    for(let q=1-r;q<=r&&queue.length<total;q++)add(q,-r);
  }return queue;
}
class ChunkGenWorker {
  constructor(sender,start,total,dimension,interval=-1){Object.assign(this,{sender,start,total,dimension,queue:spiral(start,total),done:0,generated:0,sinceNotification:0,keepingLoaded:null,last:null,interval:interval===-1?Math.max(100,Math.trunc(total/20)):interval});}
  getStartMessage(){const {sender,total,start,dimension}=this;return text(sender,'commands.forge.gen.start',total,start.x,start.z,dimension);}
  hasWork(){return this.done<this.queue.length;}
  doWork(server,now=Date.now()){
    if(!this.hasWork())return false;
    this.last??=now;
    let world=server.world(this.dimension);if(!world){server.initDimension(this.dimension);world=server.world(this.dimension);}
    if(!world){send(this.sender,'commands.forge.gen.dim_fail',this.dimension);this.done=this.queue.length;return false;}
    const progress=()=>{send(this.sender,'commands.forge.gen.progress',this.done,this.total);this.last=now;};
    if(world.pendingSaves?.()>100){if(now-this.last>10000)progress();return false;}
    if(this.keepingLoaded===null)this.keepingLoaded=!!server.keepDimensionLoaded(this.dimension,true);
    const p=this.queue[this.done++];
    if(++this.sinceNotification>=this.interval||now-this.last>60000){this.sinceNotification=0;progress();}
    const target=world.getChunk(p.x,p.z),chunks=[target];
    if(!target.isTerrainPopulated()){
      chunks.push(world.getChunk(p.x+1,p.z),world.getChunk(p.x+1,p.z+1),world.getChunk(p.x,p.z+1));
      try{world.saveChunk(target);}catch(error){send(this.sender,'commands.forge.gen.saveerror',error.message);}
      this.generated++;
    }
    for(const chunk of chunks)if(!world.isWatched(chunk))world.queueUnload(chunk);
    if(this.hasWork())return true;
    send(this.sender,'commands.forge.gen.complete',this.generated,this.total,this.dimension);
    if(this.keepingLoaded)server.keepDimensionLoaded(this.dimension,false);
    return false;
  }
}
function dimensions(){return command('dimensions','commands.forge.dimensions.usage',0,(server,sender)=>{
  send(sender,'commands.forge.dimensions.list');const byType=new Map();
  for(const [id,type] of server.dimensions()){const ids=byType.get(type)??[];ids.push(id);byType.set(type,ids);}
  for(const [type,ids] of byType)sender.sendMessage({text:`${type}: [${ids.join(', ')}]`});
});}
const mean=values=>values.length ? Math.trunc(values.reduce((a,b)=>a+Number(b),0)/values.length)/1e6:0;
function tps(){return command('tps','commands.forge.tps.usage',0,(server,sender,args)=>{
  const summary=(label,values)=>{const ms=mean(values);send(sender,'commands.forge.tps.summary',label,ms.toFixed(3),Math.min(20,1000/ms).toFixed(3));};
  const ticks=new Map(server.dimensionTimes());const ids=args.length?[int(args[0])]:[...ticks.keys()];
  for(const id of ids){const times=ticks.get(id);if(!times)throw new CommandError('commands.forge.tps.dimension.unknown',id);const type=server.dimensionType(id);summary(`Dim ${String(id).padStart(2,' ')}${type?` (${type})`:''}`,times);}
  if(!args.length)summary('Overall',server.tickTimes());
});}
function setDimension(){return command('setdimension','commands.forge.setdim.usage',2,(server,sender,args)=>{
  if(![2,5].includes(args.length))throw new CommandError('commands.forge.setdim.usage');
  const entity=server.resolveEntity(sender,args[0]),dim=int(args[1]);
  if(entity.isRiding()||entity.isBeingRidden()||!entity.isNonBoss())throw new CommandError('commands.forge.setdim.invalid.entity',args[0]);
  if(!server.hasDimension(dim))throw new CommandError('commands.forge.setdim.invalid.dim',dim);
  if(dim===entity.dimension)throw new CommandError('commands.forge.setdim.invalid.nochange',entity.getName(),dim);
  return entity.changeDimension(dim,args.length===5?server.parseBlockPos(sender,args,2):sender.getPosition());
},['setdim'],(srv,_,args,p)=>args.length>=3&&args.length<=5?srv.completeCoordinate(args,2,p):[]);}
function generate(){return command('generate','commands.forge.gen.usage',4,(server,sender,args)=>{
  if(args.length<4)throw new CommandError('commands.forge.gen.usage');
  const p=server.parseBlockPos(sender,args,0),total=int(args[3],10),dim=args.length>=5?int(args[4]):sender.dimension();
  const worker=new ChunkGenWorker(sender,pos(p.x>>4,0,p.z>>4),total,dim,args.length>=6?int(args[5]):-1);
  sender.sendMessage(worker.getStartMessage());server.scheduleChunkWorker(worker);return worker;
},['gen'],(srv,_,args,p)=>args.length<=3?srv.completeCoordinate(args,0,p):[]);}
function entity(){
  const tree=new CommandTree('entity','commands.forge.entity.usage',2);
  tree.addSubcommand(command('list','commands.forge.entity.list.usage',2,(srv,s,args)=>{
    const filter=args[0]??'*',dim=args.length>1?int(args[1]):s.dimension(),world=srv.world(dim);
    if(!world)throw new CommandError('commands.forge.entity.list.invalidworld',dim);
    const pattern=new RegExp('^'+filter.split('*').map(v=>v.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('.*')+'$');
    const types=new Map();
    for(const e of world.entities()){const name=e.typeName();if(!name||!pattern.test(name))continue;const p=e.getPosition();const chunk=(p.x>>4)+', '+(p.z>>4);
      const item=types.get(name)??{count:0,chunks:new Map()};item.count++;item.chunks.set(chunk,(item.chunks.get(chunk)??0)+1);types.set(name,item);}
    const rank=(map,count)=>[...map].sort(([a,x],[b,y])=>count(y)-count(x)||order(a,b));
    if(types.size===1){const [[name,item]]=types;send(s,'commands.forge.entity.list.single.header',name,item.count);for(const [p,n] of rank(item.chunks,n=>n))s.sendMessage({text:`  ${n}: ${p}`});}
    else{send(s,'commands.forge.entity.list.multiple.header',[...types.values()].reduce((n,t)=>n+t.count,0));for(const [k,v] of rank(types,t=>t.count))s.sendMessage({text:`  ${v.count}: ${k}`});}
  })); tree.addSubcommand(new CommandTreeHelp(tree));return tree;
}
function track(){
  const root=new CommandTree('track','commands.forge.tracking.usage',2);
  for(const action of ['start','reset'])root.addSubcommand(command(action,`commands.forge.tracking.${action}.usage`,2,(srv,s,args)=>{
    const [type,duration]=args;if(!['te','entity'].includes(type)||args.length!==(action==='start'?2:1))throw new CommandError(`commands.forge.tracking.${action}.usage`);
    const tracker=srv.tracker(type);if(action==='reset'){tracker.reset();send(s,'commands.forge.tracking.reset');}
    else{const n=int(duration,1,60);tracker.start(n);send(s,`commands.forge.tracking.${type}.enabled`,n);}
  },[],(_srv,_sender,args)=>args.length===1?['te','entity'].filter(k=>k.startsWith(args[0])):[]));
  root.addSubcommand(new CommandTreeHelp(root));return root;
}
function forgeCommand(){const root=new CommandTree('forge','commands.forge.usage',0);for(const c of [tps(),track(),generate(),entity(),setDimension(),dimensions()])root.addSubcommand(c);root.addSubcommand(new CommandTreeHelp(root));root.addSubcommand=()=>{throw new Error("Don't add sub-commands to /forge, create your own command.");};return root;}
module.exports={CommandError,CommandTree,CommandTreeHelp,ChunkGenWorker,spiral,text,dimensions,tps,setDimension,generate,entity,track,forgeCommand};
