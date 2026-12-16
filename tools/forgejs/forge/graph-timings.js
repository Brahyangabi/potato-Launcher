'use strict';
const {JavaList, JavaSet, ImmutableSetView, ImmutableJavaMap}=require('./jdk');
const {ImmutableList}=require('./immutable-collections');
const {JavaThrowable}=require('./java-lang');
const TOP='net.minecraftforge.fml.common.toposort.', S='net.minecraftforge.server.', T=S+'timings.';
const sort=TOP+'TopologicalSort', graph=sort+'$DirectedGraph', error=TOP+'ModSortingException';
const timings=T+'ForgeTimings', timer=T+'TimeTracker';
function createGraphTimings({call, items, now, instanceOf}) {
  const constructors={}, statics={}, parents={}, fields={};
  const bind=(name,sig,ctor)=>(constructors[name]??={})[sig]=args=>ctor(...args);
  const iterable='java.lang.Iterable', set='java.util.Set', object='Ljava/lang/Object;';
  class Graph {
    constructor(){this.nodes=new Map();this.$javaClass=graph;}
    addNode(node){if(this.nodes.has(node))return false;this.nodes.set(node,new Set());return true;}
    require(node){if(!this.nodes.has(node))throw new JavaThrowable('java.util.NoSuchElementException','Missing node');return this.nodes.get(node);}
    addEdge(from,to){this.require(to);this.require(from).add(to);}
    removeEdge(from,to){this.require(to);this.require(from).delete(to);}
    edgeExists(from,to){this.require(to);return this.require(from).has(to);}
    edgesFrom(from){const edges=this.require(from);return new ImmutableSetView([...this.nodes.keys()].filter(k=>edges.has(k)));}
    iterator(){return new JavaList([...this.nodes.keys()]).iterator();}
    size(){return this.nodes.size;}
    isEmpty(){return !this.size();}
  }
  class SortingError extends JavaThrowable {
    constructor(message,node,seen){super(error,message);this.$javaClass=error;this.data={$javaClass:error+'$SortingExceptionData',getFirstBadNode:()=>node,getVisitedNodes:()=>seen};}
    getExceptionData(){return this.data;}
  }
  const has=(s,x)=>call(s,set,'contains','('+object+')Z',[x]);
  const add=(s,x)=>call(s,set,'add','('+object+')Z',[x]);
  function explore(node,g,out,visited,expanded) {
    if(has(visited,node)) {if(!has(expanded,node))throw new SortingError('There was a cycle in the mod dependency graph',node,new ImmutableSetView([...items(visited)].filter(value=>!has(expanded,value))));return;}
    add(visited,node);
    for(const child of items(g.edgesFrom(node)))explore(child,g,out,visited,expanded);
    add(expanded,node);call(out,'java.util.List','add','('+object+')Z',[node]);
  }
  function reverse(g){const result=new Graph();for(const n of g.nodes.keys())result.addNode(n);for(const [from,edges] of g.nodes)for(const to of edges)result.addEdge(to,from);return result;}
  statics[sort]={reverse,explore,topologicalSort(g){const reversed=reverse(g),out=new JavaList(),visited=new JavaSet(),expanded=new JavaSet();for(const x of reversed.nodes.keys())explore(x,reversed,out,visited,expanded);return out;}};
  bind(graph,'()V',()=>new Graph());bind(error,'(Ljava/lang/String;Ljava/lang/Object;Ljava/util/Set;)V',(...args)=>new SortingError(...args));
  parents[graph]=[iterable];parents[error]=['java.lang.RuntimeException'];parents[error+'$SortingExceptionData']=[];

  class Timings {
    constructor(value,raw){this.$javaClass=timings;this.value=typeof WeakRef==='function'?new WeakRef(value):{deref:()=>value};this.raw=Array.from(raw.data??raw);}
    getObject(){return {$javaClass:'java.lang.ref.WeakReference',get:()=>this.value.deref()??null};}
    getRawTimingData(){return this.raw.slice();}
    getAverageTimings(){return this.raw.reduce((a,b)=>a+b,0)/this.raw.length;}
  }
  class Tracker {
    constructor(){this.$javaClass=timer;this.reset();}
    reset(){this.enabled=false;this.since=null;this.pending=null;this.samples=new Map();}
    enable(duration){this.duration=duration*1e9;this.enabled=true;this.since=null;}
    trackStart(object){if(!this.enabled)return;const t=now();this.since??=t;if(t-this.since>this.duration){this.enabled=false;this.pending=null;return;}this.pending=[object,t];}
    trackEnd(object){const pair=this.pending;this.pending=null;if(!this.enabled||pair?.[0]!==object)return;let sample=this.samples.get(object);if(!sample)this.samples.set(object,sample=[]);if(sample.length===100)sample.shift();sample.push((now()-pair[1])|0);}
    getTimingData(){return new ImmutableList([...this.samples].map(([object,data])=>new Timings(object,data.slice())));}
  }
  bind(timings,'(Ljava/lang/Object;[I)V',(o,a)=>new Timings(o,a));bind(timer,'()V',()=>new Tracker());
  fields[timer]={TILE_ENTITY_UPDATE:new Tracker(),ENTITY_UPDATE:new Tracker()};
  const legacy=S+'ForgeTimeTracker', trackers=fields[timer];
  const trackerFor=value=>instanceOf(value,'net.minecraft.tileentity.TileEntity')?trackers.TILE_ENTITY_UPDATE:trackers.ENTITY_UPDATE;
  fields[legacy]={tileEntityTracking:false,tileEntityTrackingDuration:0,tileEntityTrackingTime:0n};
  statics[legacy]={trackStart:v=>trackerFor(v).trackStart(v),trackEnd:v=>trackerFor(v).trackEnd(v),
    getTileTimings:()=>new ImmutableJavaMap([...items(trackers.TILE_ENTITY_UPDATE.getTimingData())].flatMap(t=>{
      const object=t.getObject().get();return object==null?[]:[[object,t.getRawTimingData()]];
    }))};
  return {constructors,statics,parents,fields};
}
module.exports={createGraphTimings};
