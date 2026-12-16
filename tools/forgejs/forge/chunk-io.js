'use strict';
class QueuedChunk {
  constructor(x,z,world){Object.assign(this,{x:x|0,z:z|0,world});}
  equals(other){return other instanceof QueuedChunk&&other.world===this.world&&other.x===this.x&&other.z===this.z;}
  toString(){return `${this.x}, ${this.z}`;}
  get key(){return `${this.x},${this.z}`;}
}
class ChunkIOProvider {
  constructor(info,loader,provider){Object.assign(this,{info,loader,provider,callbacks:[],state:'queued',chunk:null,nbt:null,error:null,promoted:false});}
  addCallback(callback){this.callbacks.push(callback);}
  removeCallback(callback){const i=this.callbacks.indexOf(callback);if(i>=0)this.callbacks.splice(i,1);}
  hasCallback(){return this.callbacks.length>0;}
  getChunk(){return this.chunk;}
  getChunkInfo(){return this.info;}
  runFinished(){return this.state==='finished';}
  async run(){
    if(this.state!=='queued')return this.pending;
    this.state='running';
    this.pending=Promise.resolve().then(()=>this.loader.readChunk(this.info.world,this.info.x,this.info.z)).then(data=>{
      if(data)[this.chunk,this.nbt]=data;
    },error=>{this.error=error;}).finally(()=>{this.state='finished';});
    return this.pending;
  }
  syncCallback(){
    if(!this.runFinished())throw new Error('Chunk I/O has not finished');
    if(this.error)throw this.error;
    if(this.promoted)return this.chunk;
    this.promoted=true;
    if(this.chunk){
      const {world,x,z}=this.info,p=this.provider;
      this.loader.loadEntities(world,this.nbt.getCompoundTag('Level'),this.chunk);
      p.postDataLoad(this.chunk,this.nbt);
      this.chunk.setLastSaveTime(world.getTotalWorldTime());
      p.recreateStructures(this.chunk,x,z);p.installChunk(x,z,this.chunk);
      this.chunk.onLoad();p.populate(this.chunk);
    }
    for(const callback of this.callbacks.splice(0))callback();
    return this.chunk;
  }
}
// The host may use a worker or asynchronous storage. Only tick/sync callers
// run entity loading, chunk publication and game callbacks.
class ChunkIOThreadPoolExecutor {
  constructor(core=1,onError=()=>{}){this.core=core;this.onError=onError;this.queue=[];this.running=0;}
  execute(task){this.queue.push(task);this.pump();}
  remove(task){const i=this.queue.indexOf(task);if(i<0)return false;this.queue.splice(i,1);return true;}
  setCorePoolSize(core){this.core=core;this.pump();}
  pump(){
    while(this.running<this.core&&this.queue.length){
      const task=this.queue.shift();this.running++;
      task.run().then(()=>{if(task.error)this.onError(task.error,task);}).finally(()=>{this.running--;this.pump();});
    }
  }
}
class ChunkIOExecutor {
  constructor({pool=new ChunkIOThreadPoolExecutor(),warn=()=>{}}={}){this.tasks=new Map();this.pool=pool;this.warn=warn;}
  coordinate(world,x,z,create=false){
    let row=this.tasks.get(world);if(!row&&create)this.tasks.set(world,row=new Map());
    return [row,new QueuedChunk(x,z,world)];
  }
  queueChunkLoad(world,loader,provider,x,z,callback){
    const [row,info]=this.coordinate(world,x,z,true);
    let task=row.get(info.key);
    if(!task){task=new ChunkIOProvider(info,loader,provider);task.addCallback(callback);row.set(info.key,task);this.pool.execute(task);}
    else task.addCallback(callback);
    return task;
  }
  dropQueuedChunkLoad(world,x,z,callback){
    const [row,info]=this.coordinate(world,x,z),task=row?.get(info.key);
    if(!task){this.warn('Attempted to dequeue chunk that was not queued',info);return false;}
    task.removeCallback(callback);
    if(!task.hasCallback()){row.delete(info.key);this.pool.remove(task);if(!row.size)this.tasks.delete(world);}
    return true;
  }
  async syncChunkLoad(world,loader,provider,x,z){
    const [row,info]=this.coordinate(world,x,z,true);
    let task=row.get(info.key);
    if(!task){task=new ChunkIOProvider(info,loader,provider);row.set(info.key,task);}
    // Share promotion with another foreground caller while the read is in flight.
    if(!task.foreground){
      this.pool.remove(task);
      task.foreground=task.run().then(()=>task.syncCallback()).finally(()=>{
        if(row.get(info.key)===task)row.delete(info.key);
        if(!row.size&&this.tasks.get(world)===row)this.tasks.delete(world);
      });
    }
    return task.foreground;
  }
  adjustPoolSize(players){this.pool.setCorePoolSize(Math.max(1,Math.trunc(players/50)));}
  tick(){
    for(const [world,row] of this.tasks){
      for(const [key,task] of row)if(task.runFinished()&&!task.foreground){row.delete(key);if(task.hasCallback())task.syncCallback();}
      if(!row.size)this.tasks.delete(world);
    }
  }
}
module.exports={QueuedChunk,ChunkIOProvider,ChunkIOThreadPoolExecutor,ChunkIOExecutor};
