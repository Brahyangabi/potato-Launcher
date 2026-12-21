'use strict';
const {JavaThrowable}=require('./java-lang');
const {ImmutableList}=require('./immutable-collections');
const {ImmutableJavaMap}=require('./jdk');
const mc=n=>'Lnet/minecraft/'+n.replace(/\./g,'/')+';', ref=n=>'L'+n.replace(/\./g,'/')+';';
const TERRAIN='net.minecraftforge.event.terraingen.', UTIL='net.minecraftforge.common.util.', HOOK='net.minecraftforge.common.ForgeHooks';
const STR='Ljava/lang/String;', JE='Lcom/google/gson/JsonElement;', T='Ljava/lang/reflect/Type;', OBJ='Ljava/lang/Object;';
const ST=mc('item.ItemStack'), NB=mc('nbt.NBTTagCompound'), W=mc('world.World'), POS=mc('util.math.BlockPos'), CHUNK=mc('util.math.ChunkPos');
const RNG='Ljava/util/Random;', SOURCE=mc('util.DamageSource'), LIVING='net.minecraft.entity.EntityLivingBase';
function createForgeHelpers({call,items,create,terrain,ore,bus,instanceOf,classToken,field,writeField,fieldValue}) {
  const invoke=(v,o,n,d,...args)=>call(v,o,n,d,args);
  const event=(name,args,values)=>create(name,'('+args.join('')+')V',values);
  const post=(channel,name,args,values)=>{const value=event(name,args,values);channel().post(value);return value;};
  function creatorModId(stack) {
    const itemType='net.minecraft.item.Item', item=invoke(stack,'net.minecraft.item.ItemStack','func_77973_b','()'+ref(itemType));
    const location=mc('util.ResourceLocation');
    const namespace=key=>key==null?null:invoke(key,'net.minecraft.util.ResourceLocation','getNamespace','()'+STR);
    const id=namespace(invoke(item,itemType,'getRegistryName','()'+location));
    if(id!=='minecraft')return id;
    const registryKey=(field,value)=>value==null?null:invoke(
      fieldValue('net.minecraftforge.fml.common.registry.ForgeRegistries',field,'Lnet/minecraftforge/registries/IForgeRegistry;'),
      'net.minecraftforge.registries.IForgeRegistry','getKey','(Lnet/minecraftforge/registries/IForgeRegistryEntry;)'+location,value);
    if(instanceOf(item,'net.minecraft.item.ItemEnchantedBook')) {
      const list='net.minecraft.nbt.NBTTagList', tags=invoke(undefined,'net.minecraft.item.ItemEnchantedBook','getEnchantments','('+ST+')'+ref(list),stack);
      if(invoke(tags,list,'tagCount','()I')===1) {
        const tag=invoke(tags,list,'getCompoundTagAt','(I)'+NB,0);
        const enchantment=invoke(undefined,'net.minecraft.enchantment.Enchantment','getEnchantmentByID','(I)'+mc('enchantment.Enchantment'),
          invoke(tag,'net.minecraft.nbt.NBTTagCompound','getShort','('+STR+')S','id'));
        return namespace(registryKey('ENCHANTMENTS',enchantment))??id;
      }
    } else if(instanceOf(item,'net.minecraft.item.ItemPotion')||instanceOf(item,'net.minecraft.item.ItemTippedArrow')) {
      const potion=invoke(undefined,'net.minecraft.potion.PotionUtils','getPotionFromItem','('+ST+')'+mc('potion.PotionType'),stack);
      return namespace(registryKey('POTION_TYPES',potion))??id;
    } else if(instanceOf(item,'net.minecraft.item.ItemMonsterPlacer')) {
      const nbt='net.minecraft.nbt.NBTTagCompound', tag=invoke(stack,'net.minecraft.item.ItemStack','getTagCompound','()'+NB);
      if(tag!=null) {
        const entity=invoke(tag,nbt,'getCompoundTag','('+STR+')'+NB,'EntityTag');
        const name=invoke(entity,nbt,'getString','('+STR+')'+STR,'id');
        if(name) return name.includes(':')?name.split(':',1)[0].toLowerCase():id;
      }
    }
    return id;
  }
  const permitted=event=>event.getResult()!=='DENY' && event.getResult()?.$enumName!=='DENY';
  const D=TERRAIN+'DecorateBiomeEvent$Decorate', DTYPE=ref(D+'$EventType');
  const M=TERRAIN+'InitMapGenEvent', MT=mc('world.gen.MapGenBase');
  const N=TERRAIN+'InitNoiseGensEvent', NC=ref(N+'$Context');
  const P=TERRAIN+'PopulateChunkEvent$Populate', G=TERRAIN+'OreGenEvent$GenerateMinable';
  const terrainApi={
    getModdedNoiseGenerators:(...args)=>post(terrain,N,[W,RNG,NC],args).getNewValues(),
    getModdedMapGen:(original,type)=>post(terrain,M,[ref(M+'$EventType'),MT],[type,original]).getNewGen(),
    populate:(...args)=>permitted(post(terrain,P,[mc('world.gen.IChunkGenerator'),W,RNG,'I','I','Z',ref(P+'$EventType')],args)),
    generateOre:(...args)=>permitted(post(ore,G,[W,RNG,mc('world.gen.feature.WorldGenerator'),POS,ref(G+'$EventType')],args)),
    saplingGrowTree:(...args)=>permitted(post(terrain,TERRAIN+'SaplingGrowTreeEvent',[W,RNG,POS],args)),
    decorate(desc,args) {
      if(desc==='('+W+RNG+POS+DTYPE+')Z') return permitted(post(terrain,D,[W,RNG,POS,DTYPE],args));
      if(desc==='('+W+RNG+CHUNK+DTYPE+')Z') args=[...args.slice(0,3),null,args[3]];
      return permitted(post(terrain,D,[W,RNG,CHUNK,POS,DTYPE],args));
    }
  };
  function writeStack(buffer,stack) {
    const pb='net.minecraft.network.PacketBuffer',bb='Lio/netty/buffer/ByteBuf;';
    const write=(n,d,v)=>invoke(buffer,pb,n,d,v);
    const get=(n,d)=>invoke(stack,'net.minecraft.item.ItemStack',n,d);
    if(get('func_190926_b','()Z')) {write('writeShort','(I)'+bb,-1);return;}
    const item=get('func_77973_b','()'+mc('item.Item')), owner='net.minecraft.item.Item';
    write('writeShort','(I)'+bb,invoke(undefined,owner,'func_150891_b','('+mc('item.Item')+')I',item));
    write('writeByte','(I)'+bb,get('func_190916_E','()I'));
    write('writeShort','(I)'+bb,get('func_77960_j','()I'));
    const tag=invoke(item,owner,'func_77645_m','()Z')||invoke(item,owner,'func_77651_p','()Z')?get('func_77978_p','()'+NB):null;
    write('func_150786_a','('+NB+')'+mc('network.PacketBuffer'),tag);
  }
  const enums={}, parents={};
  for(const [name,map] of [['ImmutableListTypeAdapter',false],['ImmutableMapTypeAdapter',true]]) {
    const owner=UTIL+'JsonUtils$'+name;
    const type=original=>{
      const wrapper=invoke(original,'java.lang.reflect.ParameterizedType','getActualTypeArguments','()['+T),args=wrapper.data??wrapper;
      const raw=classToken(map?'java.util.Map':'java.util.List'), types=map?[classToken('java.lang.String'),args[1]]:[args[0]];
      return {$javaClass:'java.lang.reflect.ParameterizedType',getRawType:()=>raw,getOwnerType:()=>null,getActualTypeArguments:()=>types};
    };
    const value={ $javaClass:owner,$enumName:'INSTANCE',$ordinal:0,
      serialize(source,original,ctx){return invoke(ctx,'com.google.gson.JsonSerializationContext','serialize','('+OBJ+T+')'+JE,source,type(original));},
      deserialize(json,original,ctx){
        const source=invoke(ctx,'com.google.gson.JsonDeserializationContext','deserialize','('+JE+T+')'+OBJ,json,type(original));
        if(!map)return new ImmutableList([...items(source)]);
        const entries=invoke(source,'java.util.Map','entrySet','()Ljava/util/Set;');
        return new ImmutableJavaMap([...items(entries)].map(e=>['getKey','getValue'].map(n=>invoke(e,'java.util.Map$Entry',n,'()'+OBJ))));
      }
    };
    enums[owner]={INSTANCE:value};parents[owner]=['java.lang.Enum','com.google.gson.JsonSerializer','com.google.gson.JsonDeserializer'];
  }
  function looting(target,killer,source) {
    const level=instanceOf(killer,LIVING)?invoke(undefined,'net.minecraft.enchantment.EnchantmentHelper','func_185283_h','('+ref(LIVING)+')I',killer):0;
    return instanceOf(target,LIVING)?lootingEvent(target,source,level):level;
  }
  const lootingEvent=(target,source,level)=>post(bus,'net.minecraftforge.event.entity.living.LootingLevelEvent',[ref(LIVING),SOURCE,'I'],[target,source,level]).getLootingLevel();
  const biome='net.minecraft.world.biome.Biome', decorator='net.minecraft.world.biome.BiomeDecorator', deferred=TERRAIN+'DeferredBiomeDecorator';
  const decorateDesc='('+W+RNG+ref(biome)+POS+')V';
  const defaults={field_76807_J:0,field_76800_F:0,field_76806_I:1,field_76804_C:0,field_76802_A:2,field_76808_K:true,
    field_76803_B:1,field_76798_D:0,field_76799_E:0,field_76801_G:1,field_76805_H:3,field_76832_z:0,field_76833_y:0};
  class DeferredDecorator {
    constructor(wrapped){this.wrapped=wrapped;Object.assign(this,defaults);}
    fireCreateEventAndReplace(value) {
      for(const n of Object.keys(defaults)) writeField(decorator,this.wrapped,n,field(decorator,this,n));
      const change=post(terrain,TERRAIN+'BiomeEvent$CreateDecorator',[ref(biome),ref(decorator)],[value,this.wrapped]);
      writeField(biome,value,'field_76760_I',change.getNewBiomeDecorator());
    }
    decorate(world,rng,value,pos) {
      this.fireCreateEventAndReplace(value);
      invoke(field(biome,value,'field_76760_I'),decorator,'func_180292_a',decorateDesc,world,rng,value,pos);
    }
    func_180292_a(...args){return this.decorate(...args);}
  }
  Object.defineProperty(DeferredDecorator.prototype,'$javaClass',{value:deferred});parents[deferred]=[decorator];
  const constructors={[deferred]:{['('+ref(decorator)+')V']:([value])=>new DeferredDecorator(value)}};
  const {decorate,...terrainStatics}=terrainApi;
  return {creatorModId,enums,parents,constructors,statics:{[TERRAIN+'TerrainGen']:terrainStatics,[UTIL+'PacketUtil']:{writeItemStackFromClientToServer:writeStack}},
    resolve(owner,name,desc,args){
      if(owner===TERRAIN+'TerrainGen'&&name==='decorate')return ()=>decorate(desc,args);
      if(owner===HOOK && name==='getDefaultCreatorModId' && desc==='('+ST+')'+STR) return () => creatorModId(args[0]);
      if(owner===HOOK && name==='onLivingFall' && desc==='('+ref(LIVING)+'FF)[F') return () => {
        const event=post(bus,'net.minecraftforge.event.entity.living.LivingFallEvent',[ref(LIVING),'F','F'],args);
        return event.isCanceled()?null:[event.getDistance(),event.getDamageMultiplier()];
      };
      if(owner===HOOK && name==='onLivingJump' && desc==='('+ref(LIVING)+')V') return () => {
        post(bus,'net.minecraftforge.event.entity.living.LivingEvent$LivingJumpEvent',[ref(LIVING)],args);
      };
      if(owner===HOOK&&name==='getLootingLevel') {
        if(desc==='('+ref(LIVING)+SOURCE+'I)I')return ()=>lootingEvent(...args);
        if(desc==='('+mc('entity.Entity').repeat(2)+SOURCE+')I')return ()=>looting(...args);
      }
      if(owner===HOOK && name==='canContinueUsing' && desc==='('+ST+ST+')Z') return () => {
        const [a, b] = args;
        if (!a || !b) return false;
        try {
          const empty = invoke(a, 'net.minecraft.item.ItemStack', 'func_190926_b', '()Z');
          if (empty) return false;
          if (invoke(b, 'net.minecraft.item.ItemStack', 'func_190926_b', '()Z')) return false;
          const itemType = 'net.minecraft.item.Item';
          const itemA = invoke(a, 'net.minecraft.item.ItemStack', 'func_77973_b', '()'+ref(itemType));
          const itemB = invoke(b, 'net.minecraft.item.ItemStack', 'func_77973_b', '()'+ref(itemType));
          if (itemA && typeof itemA.$canContinueUsing === 'function')
            return !!itemA.$canContinueUsing(a, b);
          if (itemA !== itemB) return false;
          if (invoke(a, 'net.minecraft.item.ItemStack', 'func_190916_E', '()I') !==
              invoke(b, 'net.minecraft.item.ItemStack', 'func_190916_E', '()I')) return false;
          if (invoke(a, 'net.minecraft.item.ItemStack', 'func_77960_j', '()I') !==
              invoke(b, 'net.minecraft.item.ItemStack', 'func_77960_j', '()I')) return false;
          const tagsA = invoke(a, 'net.minecraft.item.ItemStack', 'func_77978_p', '()'+NB);
          const tagsB = invoke(b, 'net.minecraft.item.ItemStack', 'func_77978_p', '()'+NB);
          if (tagsA !== tagsB) return false;
          return true;
        } catch (error) { return false; }
      };
      return null;
    }
  };
}
module.exports={createForgeHelpers};
