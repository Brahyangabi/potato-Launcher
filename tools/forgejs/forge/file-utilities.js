'use strict';
const { JavaThrowable } = require('./java-lang');
const { ImmutableJavaMap } = require('./jdk');
const F = 'Ljava/io/File;', STR = 'Ljava/lang/String;', UUID = 'java.util.UUID';
const validUUID = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const fail = (type,message) => { throw new JavaThrowable('java.lang.'+type,message); };
function createFileUtilities({ call, files, log }) {
  function sortFileList(input, filter) {
    let array=input;
    if (arguments.length===2) {
      array=call(input,'java.io.File','listFiles','()['+F);
      if (array!=null) array=Object.assign(Array.from(array.data ?? array).filter(file=>!filter ||
        call(filter,'java.io.FilenameFilter','accept','('+F+STR+')Z',[input,call(file,'java.io.File','getName','()'+STR)])),{ $javaClass:'[Ljava.io.File;' });
    }
    if (array==null) fail('NullPointerException');
    const name=file=>call(file,'java.io.File','getName','()'+STR).toLowerCase();
    (array.data ?? array).sort((a,b)=> {
      if (a===b) return 0;
      if (a==null || b==null) return a==null ? -1 : 1;
      const x=name(a), y=name(b); return x<y ? -1 : x>y ? 1 : 0;
    });
    return array;
  }
  const cacheFile=new files.File(files.home(),'usernamecache.json');
  let entries=new Map(), loaded=false;
  function load() {
    loaded=true;
    if (!cacheFile.exists()) return;
    try {
      const data=JSON.parse(cacheFile.read()) ?? {};
      if (typeof data!=='object' || Array.isArray(data)) throw new Error('Expected a UUID-to-name object');
      const next=new Map();
      for (const [id,name] of Object.entries(data)) {
        if (!validUUID.test(id) || typeof name!=='string') throw new Error('Invalid username cache entry');
        next.set(id.toLowerCase(),{name, uuid:null});
      }
      entries=next;
    } catch (error) {
      log.error?.('Could not read username cache; deleting file',error);
      cacheFile.delete();
    }
  }
  const ensure=()=> { if (!loaded) load(); };
  const key = value => {
    if (value==null) fail('NullPointerException');
    const id=call(value,UUID,'toString','()'+STR);
    if (!validUUID.test(id)) fail('IllegalArgumentException','Invalid UUID: '+id);
    return id.toLowerCase();
  };
  const save=()=> { ensure(); cacheFile.write(JSON.stringify(Object.fromEntries([...entries].map(([id,v])=>[id,v.name])),null,2)); };
  return { statics:{
    'net.minecraftforge.fml.relauncher.FileListHelper':{ sortFileList },
    'net.minecraftforge.common.UsernameCache':{
      load,save,
      getLastKnownUsername(uuid) { ensure(); return entries.get(key(uuid))?.name ?? null; },
      containsUUID(uuid) { ensure(); return entries.has(key(uuid)); },
      setUsername(uuid,name) {
        const id=key(uuid); if (name==null) fail('NullPointerException'); ensure();
        if (entries.get(id)?.name!==name) { entries.set(id,{uuid,name}); save(); }
      },
      removeUsername(uuid) { ensure(); if (!entries.delete(key(uuid))) return false; save(); return true; },
      getMap() {
        ensure(); const pairs=[...entries].map(([id,v])=>[v.uuid ??= call(undefined,UUID,'fromString','('+STR+')Ljava/util/UUID;',[id]),v.name]);
        return new ImmutableJavaMap(pairs);
      }
    }
  } };
}
module.exports={ createFileUtilities };
