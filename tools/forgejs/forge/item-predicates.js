'use strict';
const { ResourceLocation } = require('./minecraft');
const { JavaThrowable } = require('./java-lang');
const { JavaMap } = require('./jdk');
const PREFIX='net.minecraftforge.advancements.critereon.', NAME=PREFIX+'OredictItemPredicate';
const NATIVE='net.minecraft.advancements.critereon.ItemPredicate', ST='net.minecraft.item.ItemStack';
const STRING='Ljava/lang/String;', JSONOBJ='Lcom/google/gson/JsonObject;';
function createItemPredicates({ ores, call }) {
  class Predicate {
    constructor(ore) { this.ore=ore; }
    test(stack) {
      return !call(stack,ST,'func_190926_b','()Z') && ores.getOreIDs(stack).includes(ores.getOreID(this.ore));
    }
    func_192493_a(stack) { return this.test(stack); }
  }
  Object.defineProperty(Predicate.prototype,'$javaClass',{value:NAME});
  function fromJson(json) {
    const v=call(json,'com.google.gson.JsonObject','get','('+STRING+')Lcom/google/gson/JsonElement;',['ore']);
    if (v==null) throw new JavaThrowable('com.google.gson.JsonSyntaxException','Missing ore');
    return new Predicate(call(v,'com.google.gson.JsonElement','getAsString','()'+STRING));
  }
  const map=new JavaMap(), keys=new Map();
  function register(key,factory) {
    const id=call(key,'net.minecraft.util.ResourceLocation','toString','()'+STRING);
    if (!keys.has(id)) keys.set(id,key);
    map.put(keys.get(id),factory);
  }
  const vanillaKey=new ResourceLocation('forge:ore_dict');
  keys.set(vanillaKey.toString(),vanillaKey);
  map.put(vanillaKey,{ $javaClass:'java.util.function.Function', apply:fromJson });
  const canonical=key=>key==null ? null : keys.get(call(key,'net.minecraft.util.ResourceLocation','toString','()'+STRING));
  const get=map.get.bind(map), contains=map.containsKey.bind(map);
  map.get=key=>get(canonical(key)); map.containsKey=key=>contains(canonical(key));
  return { parents:{[NAME]:[NATIVE]}, constructors:{[NAME]:{['('+STRING+')V']:([name])=>new Predicate(name),['('+JSONOBJ+')V']:([json])=>fromJson(json)}},
    statics:{[PREFIX+'ItemPredicates']:{ register, getPredicates:()=>call(undefined,'java.util.Collections','unmodifiableMap','(Ljava/util/Map;)Ljava/util/Map;',[map]) }} };
}
module.exports={createItemPredicates};
