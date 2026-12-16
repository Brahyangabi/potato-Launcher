'use strict';
const { JavaList } = require('./jdk');
const { ImmutableList, ImmutableSet } = require('./immutable-collections');
const { JavaThrowable } = require('./java-lang');
const F = 'net.minecraftforge.common.', U = F + 'util.';
const ref = name => 'L' + name.replace(/\./g, '/') + ';';
const NBT = 'Lnet/minecraft/nbt/NBTTagCompound;', STR = 'Ljava/lang/String;';
const FIX = 'Lnet/minecraft/util/datafix/IFixType;', BASE = 'Lnet/minecraft/nbt/NBTBase;';
const throwJava = (name, text) => { throw new JavaThrowable('java.lang.' + name, text); };
function createWorldData({ call, create, items, field }) {
  const constructors = {}, statics = {}, fields = {}, parents = {}, enums = {};
  const bind = (owner, signature, fn) => (constructors[owner] ??= {})[signature] = args => Object.assign(fn(...args), { $javaClass: owner });
  const nbt = (tag, name, desc, ...args) => call(tag, 'net.minecraft.nbt.NBTTagCompound', name, desc, args);
  const key = resource => String(call(resource, 'java.lang.Object', 'toString', '()'+STR));
  const inv = (obj, owner, name, sig, ...args) => call(obj, owner, name, sig, args);
  const location = name => create('net.minecraft.util.ResourceLocation','('+STR+')V',[name]);
  const fixesName = U+'ModFixs', dataName = U+'IDataFixerData', compoundName = U+'CompoundDataFixer';
  const fixVersion = fix => inv(fix,'net.minecraft.util.datafix.IFixableData','getFixVersion','()I');
  class ModFixes {
    constructor(mod,version) { Object.assign(this, {mod,version,fixes:new Map(),$javaClass:fixesName}); }
    getFixes(type) { if (!this.fixes.has(type)) this.fixes.set(type,new JavaList()); return this.fixes.get(type); }
    registerFix(type, fix) {
      const version = fixVersion(fix);
      if (version > this.version) return;
      const list = this.getFixes(type);
      let i = 0; while (i < list.size() && fixVersion(list.get(i)) <= version) i++;
      list.addAt(i,fix);
    }
    apply(type,tag,version) {
      for(const fix of items(this.getFixes(type))) if(fixVersion(fix)>version)
        tag=inv(fix,'net.minecraft.util.datafix.IFixableData','fixTagCompound','('+NBT+')'+NBT,tag);
      return tag;
    }
  }
  class Compound {
    constructor(vanilla) {
      this.fixers=new Map(); this.walkers=new Map();
      this.vanilla=this.init('minecraft',field('net.minecraft.util.datafix.DataFixer',vanilla,'version') ?? 0);
    }
    init(mod,version) {
      if (mod!==mod.toLowerCase() || mod.length>64) throwJava('IllegalArgumentException',mod);
      if (this.fixers.has(mod)) throwJava('IllegalStateException','Data fixer already registered for '+mod);
      const result=new ModFixes(mod,version); this.fixers.set(mod,result); return result;
    }
    registerFix(type,fix) { this.vanilla.registerFix(type,fix); }
    registerWalker(type,walker) { this.registerVanillaWalker(type,walker); }
    registerVanillaWalker(type,walker) { if (!this.walkers.has(type)) this.walkers.set(type,[]);this.walkers.get(type).push(walker); }
    process(type,tag,version) {
      if (version!==undefined) {
        if ((type?.$enumName ?? type?.name) !== 'OPTIONS') throwJava('IllegalStateException','Direct recursive process is only supported for OPTIONS');
        return this.vanilla.apply(type,tag,version);
      }
      const has=(t,k,kind)=>nbt(t,'func_150297_b','('+STR+'I)Z',k,kind);
      const integer=(t,k)=>has(t,k,99)?nbt(t,'func_74762_e','('+STR+')I',k):-1;
      const versions=new Map([['minecraft',integer(tag,'DataVersion')]]);
      if (has(tag,'ForgeDataVersion',10)) {
        const nested=nbt(tag,'func_74775_l','('+STR+')'+NBT,'ForgeDataVersion');
        for (const k of items(nbt(nested,'func_150296_c','()Ljava/util/Set;'))) versions.set(k,integer(nested,k));
      }
      const holder={ $javaClass:dataName, getVersion:mod=>versions.get(mod)??-1,
        process:(type,tag,mcVersion)=>{
          for (const [mod,fixer] of this.fixers) {
            const version=holder.getVersion(mod);
            if(version>=fixer.version) continue;
            tag=fixer.apply(type,tag,version);
            for (const walker of this.walkers.get(type)??[]) tag=inv(walker,'net.minecraft.util.datafix.IDataWalker','process','(Lnet/minecraft/util/datafix/IDataFixer;'+NBT+'I)'+NBT,holder,tag,mcVersion);
          }
          return tag;
        }};
      return holder.process(type,tag,holder.getVersion('minecraft'));
    }
    writeVersionData(tag) {
      const sub=create('net.minecraft.nbt.NBTTagCompound','()V',[]);
      for(const [mod,fixer] of this.fixers) nbt(sub,'func_74768_a','('+STR+'I)V',mod,fixer.version);
      nbt(tag,'func_74782_a','('+STR+BASE+')V','ForgeDataVersion',sub);
    }
  }
  bind(compoundName,'(Lnet/minecraft/util/datafix/DataFixer;)V',v=>new Compound(v));
  parents[compoundName]=['net.minecraft.util.datafix.DataFixer']; parents[fixesName]=[];
  parents[dataName]=['net.minecraft.util.datafix.IDataFixer'];

  const dict=F+'BiomeDictionary', typeName=dict+'$Type', tags=new Map(), byBiome=new Map(), byType=new Map();
  function getType(name, children=[]) {
    name=String(name).toUpperCase();
    if (!tags.has(name)) tags.set(name,{$javaClass:typeName,getName:()=>name,toString:()=>name,getSubTypes:()=>new ImmutableSet(children)});
    return tags.get(name);
  }
  const values='HOT COLD SPARSE DENSE WET DRY SAVANNA CONIFEROUS JUNGLE SPOOKY DEAD LUSH NETHER END MUSHROOM MAGICAL RARE PLATEAU MODIFIED OCEAN RIVER WATER MESA FOREST PLAINS MOUNTAIN HILLS SWAMP SANDY SNOWY WASTELAND BEACH VOID';
  fields[typeName]=Object.fromEntries(values.split(' ').map(name=>[name,getType(name, name==='WATER'?[getType('OCEAN'),getType('RIVER')]:[])]));
  statics[typeName]={getType:(name,children)=>getType(name,children?.data??children),getAll:()=>new ImmutableSet([...tags.values()])};
  function tag(biome,type,seen) {
    if (seen.has(type)) return; seen.add(type);
    if (!byBiome.has(biome)) byBiome.set(biome,new Set());
    if (!byType.has(type)) byType.set(type,new Set());
    byBiome.get(biome).add(type); byType.get(type).add(biome);
    for (const parent of tags.values()) if (parent.getSubTypes().contains(type)) tag(biome,parent,seen);
  }
  statics[dict]={addTypes:(biome,types)=>{ for(const t of types?.data??types) tag(biome,t,new Set()); },
    getTypes:biome=>new ImmutableSet([...(byBiome.get(biome)??[])]),getBiomes:type=>new ImmutableSet([...(byType.get(type)??[])]),
    hasType:(biome,type)=>byBiome.get(biome)?.has(type)??false,hasAnyType:biome=>!!byBiome.get(biome)?.size,
    areSimilar:(a,b)=>[...(byBiome.get(a)??[])].some(t=>byBiome.get(b)?.has(t))};
  const manager=F+'BiomeManager', enumName=manager+'$BiomeType', entries=new Map(), edited=new Set(), spawn=new Set(), village=new Map();
  enums[enumName]=Object.fromEntries(['DESERT','WARM','COOL','ICY'].map((name,index)=>[name,{$javaClass:enumName,$enumName:name,$ordinal:index}]));
  fields[manager]={oceanBiomes:new JavaList(),strongHoldBiomes:new JavaList(),strongHoldBiomesBlackList:new JavaList()};
  const entryList=type=>{ if(!entries.has(type))entries.set(type,[]);return entries.get(type); };
  bind(manager+'$BiomeEntry','(Lnet/minecraft/world/biome/Biome;I)V',(biome,itemWeight)=>({biome,itemWeight}));
  statics[manager]={addBiome:(type,entry)=>{entryList(type).push(entry);edited.add(type);},removeBiome:(type,entry)=>{const list=entryList(type), index=list.indexOf(entry);if(index>=0){list.splice(index,1);edited.add(type);}},
    getBiomes:type=>new ImmutableList([...entryList(type)]),isTypeListModded:type=>edited.has(type),
    addVillageBiome:(biome,canSpawn)=>village.set(biome,canSpawn),removeVillageBiome:biome=>village.delete(biome),
    addSpawnBiome:biome=>spawn.add(biome),removeSpawnBiome:biome=>spawn.delete(biome),
    addStrongholdBiome:biome=>{fields[manager].strongHoldBiomesBlackList.remove(biome); if(!fields[manager].strongHoldBiomes.contains(biome))fields[manager].strongHoldBiomes.add(biome);},
    removeStrongholdBiome:biome=>{fields[manager].strongHoldBiomes.remove(biome);if(!fields[manager].strongHoldBiomesBlackList.contains(biome))fields[manager].strongHoldBiomesBlackList.add(biome);}};
  const dungeon=F+'DungeonHooks', mobs=new Map();
  const loadMobs=()=>{if(mobs.size||loadMobs.done)return;loadMobs.done=true;for(const [n,w] of [['skeleton',100],['zombie',200],['spider',100]]) {const r=location(n);mobs.set(key(r),[r,w]);}};
  statics[dungeon]={addDungeonMob:(name,rarity)=>{loadMobs(); if(rarity<=0) throwJava('IllegalArgumentException','Rarity must be positive'); const k=key(name), previous=mobs.get(k)?.[1]??0;mobs.set(k,[name,rarity+previous]);return rarity+previous;},
    removeDungeonMob:name=>{loadMobs();const k=key(name),w=mobs.get(k)?.[1]??0;mobs.delete(k); return w;},
    getRandomDungeonMob:random=>{loadMobs();const total=[...mobs.values()].reduce((a,[,w])=>a+w,0);if(!total)throwJava('IllegalArgumentException','No dungeon mobs configured');let n=inv(random,'java.util.Random','nextInt','(I)I',total);for(const [mob,weight] of mobs.values())if((n-=weight)<0)return mob;}};
  bind(dungeon+'$DungeonMob','(ILnet/minecraft/util/ResourceLocation;)V',(itemWeight,type)=>({type,itemWeight}));
  return { constructors, statics, fields, parents, enums };
}
module.exports = { createWorldData };
