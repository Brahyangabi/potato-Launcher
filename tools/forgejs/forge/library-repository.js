'use strict';
const { ComparableVersion } = require('./versioning');
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const snapshotFile='maven-metadata.json';
class Artifact {
  constructor(repository,value,timestamp=null){
    const match=/^([^:@]+):([^:@]+):([^:@]+)(?::([^:@]+))?(?:@([^:@]+))?$/.exec(value);
    if(!match||match.slice(1).filter(Boolean).some(v=>v==='.'||v==='..'||/[\\/\0]/.test(v)))throw new Error('Invalid Maven coordinate: '+value);
    const [,group,id,version,classifier=null,extension='jar']=match;
    Object.assign(this,{repository,value,group,id,version:new ComparableVersion(version),classifier,extension});
    this.timestamp=this.isSnapshot()?timestamp:null;
    if(this.timestamp!=null&&!/^\d{8}\.\d{6}$/.test(this.timestamp))throw new Error('Invalid Maven snapshot timestamp');
  }
  toString(){return this.value;}
  getRepository(){return this.repository;}
  getVersion(){return this.version;}
  isSnapshot(){return this.version.toString().toLowerCase().endsWith('-snapshot');}
  getTimestamp(){if(!this.isSnapshot())throw new Error('Not a snapshot');return this.timestamp;}
  getFolder(){return `${this.group.replace(/\./g,'/')}/${this.id}/${this.version}`;}
  getFilename(){return [this.id,String(this.version),this.timestamp,this.classifier].filter(v=>v!=null).join('-')+'.'+this.extension;}
  getPath(){return this.getFolder()+'/'+this.getFilename();}
  getFile(){return this.repository.getFile(this.getPath());}
  getSnapshotMeta(){if(!this.isSnapshot())throw new Error('Not a snapshot');return this.repository.getFile(this.getFolder()+'/'+snapshotFile);}
  matchesID(other){return !!other&&this.group===other.group&&this.id===other.id&&this.classifier===other.classifier;}
  compareVersion(other){const v=this.version.compareTo(other.version);return v|| (this.isSnapshot()?cmp(this.timestamp??'',other.timestamp??''):0);}
  compareTo(other){return !other?1:cmp(this.group,other.group)||cmp(this.id,other.id)||cmp(this.classifier??'',other.classifier??'')||this.compareVersion(other);}
  in(repository,timestamp=this.timestamp){return new Artifact(repository,this.value,timestamp);}
}
class SnapshotJson {
  constructor(versions=[]){this.versions=versions.map(e=>({...e}));this.updateLatest();}
  static create(file){try{return new SnapshotJson(JSON.parse(file.read()).versions??[]);}catch{return new SnapshotJson();}}
  getLatest(){return this.latest;}
  updateLatest(){this.versions.sort((a,b)=>cmp(b.timestamp,a.timestamp));return this.latest=this.versions[0]?.timestamp??null;}
  add(entry){this.versions.push({...entry});this.updateLatest();}
  merge(other){for(const entry of other.versions)if(!this.versions.some(e=>e.timestamp===entry.timestamp))this.versions.push({...entry});this.updateLatest();}
  remove(timestamp){const old=this.versions.length;this.versions=this.versions.filter(e=>e.timestamp!==timestamp);this.updateLatest();return this.versions.length!==old;}
  write(file){file.write(JSON.stringify({latest:this.latest,versions:this.versions}));}
  compareTo(other){return cmp(this.latest??'',other.latest??'');}
}
class Repository {
  constructor(name,fs){this.name=name;this.fs=fs;}
  getFile(path){return this.fs.file(path);}
  resolve(artifact){
    if(!artifact.isSnapshot()||artifact.timestamp!=null){const candidate=artifact.in(this);return candidate.getFile().exists()?candidate:null;}
    for(const entry of SnapshotJson.create(artifact.in(this).getSnapshotMeta()).versions){const candidate=artifact.in(this,entry.timestamp);if(candidate.getFile().exists())return candidate;}
    return null;
  }
  archive(artifact,file,manifest){
    const local=artifact.in(this),target=local.getFile();
    if(target.exists()){if(file!==target&&!this.fs.sameFile?.(file,target))file.delete();return target;}
    this.fs.move(file,target);
    if(local.isSnapshot()&&local.timestamp){const meta=local.getSnapshotMeta(),json=SnapshotJson.create(meta);json.add({timestamp:local.timestamp,md5:this.fs.md5(target)});json.write(meta);}
    if(manifest!=null)this.getFile(local.getPath()+'.meta').write(manifest);
    return target;
  }
  filterLegacy(list){return list;}
}
class LinkRepository extends Repository {
  constructor(fs){super('MEMORY',fs);this.links=new Map();this.artifacts=new Map();this.known=new Set();}
  archive(artifact,file){
    this.known.add(file);const key=artifact.toString(),old=this.artifacts.get(key);
    if(!old||(artifact.isSnapshot()&&old.compareVersion(artifact)<0)){
      this.artifacts.set(key,artifact);this.links.set(artifact.getPath(),file);
    }return file;
  }
  resolve(artifact){const linked=this.artifacts.get(artifact.toString());if(linked&&this.links.get(linked.getPath())?.exists())return linked.in(this);return super.resolve(artifact);}
  getFile(path){return this.links.get(path)??super.getFile(path);}
  filterLegacy(list){for(let i=list.length-1;i>=0;i--)if(this.known.has(list[i]))list.splice(i,1);return list;}
}
class ModList {
  constructor(repository,file=null,parent=null,metadata={}){this.repository=repository;this.file=file;this.parent=parent;this.metadata=metadata;this.artifacts=new Map();for(const value of metadata.modRef??[])this.artifacts.set(value,new Artifact(repository,value));this.dirty=false;}
  static read(repository,file,parent=null){return new ModList(repository,file,parent,file.exists()?JSON.parse(file.read()):{});}
  getRepository(){return this.repository;}
  getName(){return this.file?.getAbsolutePath?.()??null;}
  add(artifact){this.artifacts.set(artifact.toString(),artifact);this.dirty=true;}
  getArtifacts(){return [...this.artifacts.values()];}
  changed(){return this.dirty;}
  flatten(){
    const result=this.parent?.flatten()??[];
    for(const a of this.artifacts.values()){const i=result.findIndex(b=>a.matchesID(b));if(i<0)result.push(a);else if(result[i].version.compareTo(a.version)<0)result[i]=a;}
    return result;
  }
  save(){this.file.write(JSON.stringify({...this.metadata,modRef:[...this.artifacts.keys()]}));}
}
class MemoryModList extends ModList { getName(){return 'MEMORY';} save(){} }
module.exports={Artifact,Repository,LinkRepository,SnapshotJson,ModList,MemoryModList};
