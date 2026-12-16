'use strict';
const { findRecipeMatches } = require('./recipe-matcher');
const { JavaThrowable } = require('./java-lang');
const { JavaList } = require('./jdk');
const { ResourceLocation } = require('./minecraft');
const P = 'net.minecraftforge.common.crafting.', H = P + 'CraftingHelper', CTX = P + 'JsonContext';
const I = 'net.minecraft.item.crafting.Ingredient', ST = 'net.minecraft.item.ItemStack';
const N = 'Lnet/minecraft/nbt/NBTTagCompound;', O = 'Ljava/lang/Object;', S = 'Ljava/lang/String;';
const JO = 'Lcom/google/gson/JsonObject;', JE = 'Lcom/google/gson/JsonElement;', JA = 'Lcom/google/gson/JsonArray;';
const ref = n => 'L' + n.replace(/\./g, '/') + ';';
const IR = ref(I), SR = ref(ST), CT = ref(CTX), RR = 'Lnet/minecraft/item/crafting/IRecipe;';
const IL = 'Lit/unimi/dsi/fastutil/ints/IntList;';
const arr = v => v?.data ?? v;
const fail = (type, message) => { throw new JavaThrowable(type, message); };
const syntax = message => fail('com.google.gson.JsonSyntaxException', message);
function createCraftingApi({ call, create, items, instanceOf, typeOf, staticField, ores }) {
  const constructors = {}, parents = { [P + 'IShapedRecipe']: ['net.minecraft.item.crafting.IRecipe'] };
  const callJ = (value, name, desc, ...args) => call(value, 'com.google.gson.JsonElement', name, desc, args);
  const member = (object, key) => call(object, 'com.google.gson.JsonObject', 'get', '(' + S + ')' + JE, [key]);
  const child = (value, key) => {
    const v = member(value, key);
    if (v == null) syntax('Missing ' + key);
    return v;
  };
  const text = (object, key, fallback) => {
    const value = member(object, key);
    if (value == null) { if (fallback !== undefined) return fallback; syntax('Missing ' + key); }
    return callJ(value, 'getAsString', '()' + S);
  };
  const integer = (o, key, fallback) => { const v = member(o, key); return v == null ? fallback : callJ(v, 'getAsInt', '()I'); };
  const object = (value, label) => {
    if (value == null || !callJ(value, 'isJsonObject', '()Z')) syntax('Expected object for ' + label);
    return callJ(value, 'getAsJsonObject', '()' + JO);
  };
  const array = (value, label) => {
    if (value == null || !callJ(value, 'isJsonArray', '()Z')) syntax('Expected array for ' + label);
    return callJ(value, 'getAsJsonArray', '()' + JA);
  };
  const ing = (value, name, desc, args) => call(value, I, name, desc, args);
  const stack = (value, name, desc, args) => call(value, ST, name, desc, args);
  const ingredients = new Map(), recipes = new Map(), conditions = new Map();
  const kind = { IIngredientFactory: [ingredients, IR], IRecipeFactory: [recipes, RR], IConditionFactory: [conditions, 'Ljava/util/function/BooleanSupplier;'] };
  const registry = () => staticField('net.minecraftforge.fml.common.registry.ForgeRegistries', 'ITEMS', 'Lnet/minecraftforge/registries/IForgeRegistry;');
  const namedItem = name => call(registry(), 'net.minecraftforge.registries.IForgeRegistry', 'getValue', '(Lnet/minecraft/util/ResourceLocation;)Lnet/minecraftforge/registries/IForgeRegistryEntry;', [new ResourceLocation(name)]);
  function typedStackArray(values) { return Object.defineProperty(values, '$javaClass', { value: '[L' + ST + ';' }); }
  class Packed extends JavaList {
    getInt(i) { return this.get(i); }
    toIntArray() { return Object.assign([...this.items], { $javaClass: '[I' }); }
  }
  Object.defineProperty(Packed.prototype, '$javaClass', { value: 'it.unimi.dsi.fastutil.ints.IntList' });
  class Compound {
    constructor(children) { this.children = children; this.simple = [...items(children)].every(v => ing(v, 'isSimple', '()Z')); }
    isSimple() { return this.simple; }
    getMatchingStacks() { return this.cache ??= typedStackArray([...items(this.children)].flatMap(v => [...arr(ing(v, 'getMatchingStacks', '()[' + SR))])); }
    func_193365_a() { return this.getMatchingStacks(); }
    getValidItemStacksPacked() {
      return this.packed ??= new Packed([...items(this.children)].flatMap(v => [...items(ing(v, 'getValidItemStacksPacked', '()' + IL))]).sort((a,b) => a - b));
    }
    func_194139_b() { return this.getValidItemStacksPacked(); }
    apply(target) { return target != null && [...items(this.children)].some(v => ing(v, 'apply', '(' + SR + ')Z', [target])); }
    invalidate() { this.cache = this.packed = null; }
    getChildren() { return call(undefined, 'java.util.Collections', 'unmodifiableCollection', '(Ljava/util/Collection;)Ljava/util/Collection;', [this.children]); }
  }
  class NBTIngredient {
    constructor(value) { this.stack = value; }
    getMatchingStacks() { return typedStackArray([this.stack]); }
    func_193365_a() { return this.getMatchingStacks(); }
    getValidItemStacksPacked() { return ing(fromStacks([this.stack]), 'getValidItemStacksPacked', '()' + IL); }
    func_194139_b() { return this.getValidItemStacksPacked(); }
    isSimple() { return false; }
    apply(input) {
      return input != null && stack(input, 'func_77973_b', '()Lnet/minecraft/item/Item;') === stack(this.stack, 'func_77973_b', '()Lnet/minecraft/item/Item;') &&
        stack(input, 'func_77952_i', '()I') === stack(this.stack, 'func_77952_i', '()I') &&
        call(undefined,ST,'areItemStackShareTagsEqual','('+SR+SR+')Z',[this.stack,input]);
    }
  }
  class JsonContext {
    constructor(modId) { this.modId = modId; this.constants = new Map(); }
    getModId() { return this.modId; }
    appendModId(input) { return input.includes(':') ? input : `${this.modId}:${input}`; }
    getConstant(name) { return this.constants.get(name) ?? null; }
    loadConstants(values) {
      for (const v of arr(values)) if (processConditions(v, 'conditions', this)) {
        this.constants.set(text(v, 'name'), getIngredient(child(v, 'ingredient'), this));
      }
    }
  }
  for (const [name, cls, desc, supers] of [[P + 'CompoundIngredient', Compound, '(Ljava/util/Collection;)V', [I]],
    [P + 'IngredientNBT', NBTIngredient, '(' + SR + ')V', [I]], [CTX, JsonContext, '(' + S + ')V', []]]) {
    Object.defineProperty(cls.prototype, '$javaClass', { value: name }); constructors[name] = { [desc]: args => new cls(...args) }; parents[name] = supers;
  }
  const fromStacks = values => ing(undefined, 'func_193369_a', '([' + SR + ')' + IR, [typedStackArray(values)]);
  function getIngredient(input, context) {
    if (context === undefined) {
      if (typeof input === 'string') return new OreIngredient(input);
      if (instanceOf(input, I)) return input;
      if (instanceOf(input, ST)) return fromStacks([stack(input, 'func_77946_l', '()' + SR)]);
      if (instanceOf(input, 'net.minecraft.item.Item')) return fromStacks([create(ST, '(Lnet/minecraft/item/Item;)V', [input])]);
      if (instanceOf(input, 'net.minecraft.block.Block')) return fromStacks([create(ST, '(Lnet/minecraft/block/Block;II)V', [input, 1, 32767])]);
      if (instanceOf(input, 'com.google.gson.JsonElement')) fail('java.lang.IllegalArgumentException', 'JSON ingredients require a JsonContext');
      return null;
    }
    if (context == null) fail('java.lang.IllegalArgumentException', 'Ingredient context cannot be null');
    if (input == null) syntax('Ingredient cannot be null');
    if (callJ(input, 'isJsonArray', '()Z')) {
      const parts = [...items(array(input, 'ingredient'))].map(value => getIngredient(value, context));
      if (!parts.length) syntax('Item array cannot be empty');
      const simple = parts.filter(part => typeOf(part) === I);
      const others = parts.filter(part => typeOf(part) !== I);
      if (simple.length) others.push(simple.length === 1 ? simple[0] : ing(undefined, 'merge', '(Ljava/util/Collection;)' + IR, [new JavaList(simple)]));
      return others.length === 1 ? others[0] : new Compound(new JavaList(others));
    }
    const value = object(input, 'ingredient');
    const type = context.appendModId(text(value, 'type', 'minecraft:item'));
    if (type === 'minecraft:item') {
      const name = text(value, 'item');
      if (name.startsWith('#')) { const found = context.getConstant(name.slice(1)); if (!found) syntax('Unknown ingredient constant: ' + name); return found; }
    }
    return parse('IIngredientFactory', value, context, type);
  }
  function parse(name, json, context, key) {
    if (context == null) fail('java.lang.IllegalArgumentException', 'Factory context cannot be null');
    const [table, result] = kind[name], type = new ResourceLocation(key ?? context.appendModId(text(json, 'type'))).toString();
    const factory = table.get(type);
    if (!factory) syntax('Unknown ' + name + ' type: ' + type);
    return call(factory, P + name, 'parse', '(' + CT + JO + ')' + result, [context, json]);
  }
  const condition = (json, ctx) => parse('IConditionFactory', json, ctx);
  const truth = supplier => call(supplier, 'java.util.function.BooleanSupplier', 'getAsBoolean', '()Z');
  function processConditions(value, key, context) {
    if (context !== undefined) { const v = member(value, key); return v == null || processConditions(array(v, key), context); }
    return [...items(value)].every(c => truth(condition(object(c, 'condition'), key)));
  }
  function itemStack(json, context, basic = false) {
    const key = context.appendModId(text(json, 'item')), item = namedItem(key);
    if (item == null) syntax('Unknown item ' + key);
    if (call(item, 'net.minecraft.item.Item', 'func_77614_k', '()Z') && member(json, 'data') == null) syntax('Missing data for item ' + key);
    const count = basic ? 1 : integer(json, 'count', 1), damage = integer(json, 'data', 0), data = member(json, 'nbt');
    if (basic || data == null) return create(ST, '(Lnet/minecraft/item/Item;II)V', [item, count, damage]);
    const raw = callJ(data, 'isJsonObject', '()Z') ? call(data, 'java.lang.Object', 'toString', '()' + S) : callJ(data, 'getAsString', '()' + S);
    let tag;
    try { tag = call(undefined, 'net.minecraft.nbt.JsonToNBT', 'func_180713_a', '(' + S + ')' + N, [raw]); }
    catch (error) { if (error.$throwable === 'net.minecraft.nbt.NBTException') syntax('Invalid NBT: ' + error.message); throw error; }
    const root = create('net.minecraft.nbt.NBTTagCompound', '()V', []);
    const put = (name, value) => call(root, 'net.minecraft.nbt.NBTTagCompound', 'func_74782_a', '(' + S + 'Lnet/minecraft/nbt/NBTBase;)V', [name,value]);
    const caps = call(tag, 'net.minecraft.nbt.NBTTagCompound', 'func_74781_a', '(' + S + ')Lnet/minecraft/nbt/NBTBase;', ['ForgeCaps']);
    if (caps != null) { put('ForgeCaps', caps); call(tag, 'net.minecraft.nbt.NBTTagCompound', 'func_82580_o', '(' + S + ')V', ['ForgeCaps']); }
    put('tag', tag);
    call(root, 'net.minecraft.nbt.NBTTagCompound', 'func_74778_a', '(' + S + S + ')V', ['id',key]);
    for (const [name,value] of [['Count',count],['Damage',damage]]) call(root, 'net.minecraft.nbt.NBTTagCompound', 'func_74768_a', '(' + S + 'I)V', [name,value]);
    return create(ST, '(' + N + ')V', [root]);
  }
  const ORE = 'net.minecraftforge.oredict.', OI = ORE+'OreIngredient';
  const EMPTY = () => staticField(I,'field_193370_a',IR);
  const NON = 'net.minecraft.util.NonNullList', LIST = ref(NON);
  const makeList = () => call(undefined,NON,'func_191196_a','()'+LIST);
  const listAdd = (ls,v) => call(ls,'java.util.List','add','('+O+')Z',[v]);
  const listGet = (ls,i) => call(ls,'java.util.List','get','(I)'+O,[i]);
  const recipeMatch = (v,input) => ing(v,'apply','('+SR+')Z',[input]);
  class OreIngredient {
    constructor(name) { this.ores=ores.getOres(name); this.invalidate(); }
    isSimple() { return true; }
    invalidate() { this.size=-1; this.stacks=this.packed=null; }
    refresh() {
      const current=[...items(this.ores)];
      if (this.size===current.length) return;
      this.stacks=typedStackArray(current.flatMap(v=> {
        if (stack(v,'func_77960_j','()I')!==32767) return [v];
        const variants=makeList(), item=stack(v,'func_77973_b','()Lnet/minecraft/item/Item;');
        const tabs='net.minecraft.creativetab.CreativeTabs';
        call(item,'net.minecraft.item.Item','func_150895_a','('+ref(tabs)+LIST+')V',[staticField(tabs,'field_78027_g',ref(tabs)),variants]);
        return [...items(variants)];
      }));
      this.size=current.length; this.packed=null;
    }
    apply(target) { return target!=null && [...items(this.ores)].some(v=>ores.itemMatches(v,target,false)); }
    getMatchingStacks() { this.refresh(); return this.stacks; }
    func_193365_a() { return this.getMatchingStacks(); }
    getValidItemStacksPacked() {
      this.refresh();
      return this.packed ??= new Packed(this.stacks.map(v=>call(undefined,'net.minecraft.client.util.RecipeItemHelper','func_194113_b','('+SR+')I',[v])).sort((a,b)=>a-b));
    }
    func_194139_b() { return this.getValidItemStacksPacked(); }
  }
  Object.defineProperty(OreIngredient.prototype,'$javaClass',{value:OI}); parents[OI]=[I];
  constructors[OI]={['('+S+')V']:([name])=>new OreIngredient(name)};
  const LOC='Lnet/minecraft/util/ResourceLocation;', INV='net.minecraft.inventory.InventoryCrafting';
  const shapes=P+'IShapedRecipe', SH=ORE+'ShapedOreRecipe', SL=ORE+'ShapelessOreRecipe', PR=H+'$ShapedPrimer';
  const entry='net.minecraftforge.registries.IForgeRegistryEntry';
  const primer=()=>({$javaClass:PR,width:0,height:0,mirrored:true,input:null});
  constructors[PR]={'()V':primer};
  function buildPattern(rows, key, mirrored) {
    if (!rows.length || !rows[0].length || rows.some(row=>row.length!==rows[0].length)) syntax('Invalid shaped recipe pattern');
    const unused=new Set(key.keys());
    const out=Object.assign(primer(),{width:rows[0].length,height:rows.length,mirrored,input:makeList()});
    for (const row of rows) for (let i=0;i<row.length;i++) {
      const symbol=row[i];
      if (symbol!==' ' && !key.has(symbol)) syntax('Pattern references undefined symbol '+symbol);
      listAdd(out.input,symbol===' ' ? EMPTY() : key.get(symbol)); unused.delete(symbol);
    }
    if (unused.size) syntax('Unused recipe keys: '+[...unused].join(', '));
    return out;
  }
  function parseShaped(raw) {
    let args=[...arr(raw)], mirrored=true;
    if (typeof args[0]==='boolean') { mirrored=args.shift(); if (Array.isArray(arr(args[0])) && !args[0].$javaClass?.includes('String')) args=[...arr(args[0])]; }
    const rows=[];
    if (Array.isArray(arr(args[0]))) rows.push(...arr(args.shift()));
    else while (typeof args[0]==='string') rows.push(args.shift());
    const key=new Map();
    for (let i=0;i<args.length;i+=2) {
      const symbol=typeof args[i]==='number' ? String.fromCharCode(args[i]) : String(args[i]);
      const part=getIngredient(args[i+1]);
      if (symbol.length!==1 || symbol===' ' || part==null) syntax('Invalid shaped recipe key: '+symbol);
      key.set(symbol,part);
    }
    return buildPattern(rows,key,mirrored);
  }
  const inv=(v,name,desc,args)=>call(v,INV,name,desc,args);
  class OreRecipe {
    constructor(group,result,input) { this.group=group; this.output=stack(result,'func_77946_l','()'+SR); this.input=input; this.registryName=null; }
    getGroup() { return this.group==null ? '' : call(this.group,'net.minecraft.util.ResourceLocation','toString','()'+S); }
    getRecipeOutput() { return this.output; }
    getCraftingResult() { return stack(this.output,'func_77946_l','()'+SR); }
    getIngredients() { return this.input; }
    getRegistryType() { return call(undefined,'java.lang.Class','forName','('+S+')Ljava/lang/Class;',['net.minecraft.item.crafting.IRecipe']); }
    getRegistryName() { return this.registryName; }
    setRegistryName(name,path) {
      if (this.registryName) fail('java.lang.IllegalStateException','Registry name is already set');
      this.registryName=typeof name==='string' ? new ResourceLocation(name,path) : name; return this;
    }
    func_192400_c() { return this.getIngredients(); }
    func_193358_e() { return this.getGroup(); }
    func_77571_b() { return this.getRecipeOutput(); }
    func_77572_b() { return this.getCraftingResult(); }
    func_77569_a(inv,w) { return this.matches(inv,w); }
    func_194133_a(w,h) { return this.canFit(w,h); }
  }
  class Shaped extends OreRecipe {
    constructor(group,result,p) { super(group,result,p.input); this.width=p.width; this.height=p.height; this.mirrored=p.mirrored; }
    getWidth() { return this.width; }
    getHeight() { return this.height; }
    getRecipeWidth() { return this.getWidth(); }
    getRecipeHeight() { return this.getHeight(); }
    setMirrored(v) { this.mirrored=v; return this; }
    canFit(w,h) { return w>=this.width && h>=this.height; }
    checkMatch(v,sx,sy,mirror) {
      const w=inv(v,'func_174922_i','()I'), h=inv(v,'func_174923_h','()I');
      for (let x=0;x<w;x++) for (let y=0;y<h;y++) {
        const dx=x-sx,dy=y-sy;
        const slot=dx>=0 && dy>=0 && dx<this.width && dy<this.height ? listGet(this.input,(mirror ? this.width-1-dx : dx)+this.width*dy) : EMPTY();
        if (!recipeMatch(slot,inv(v,'func_70463_b','(II)'+SR,[x,y]))) return false;
      }
      return true;
    }
    matches(v) {
      const w=inv(v,'func_174922_i','()I'),h=inv(v,'func_174923_h','()I');
      for (let x=0;x<=w-this.width;x++) for (let y=0;y<=h-this.height;y++) if (this.checkMatch(v,x,y,false) || this.mirrored && this.checkMatch(v,x,y,true)) return true;
      return false;
    }
  }
  class Shapeless extends OreRecipe {
    canFit(w,h) { return w*h>=call(this.input,'java.util.List','size','()I'); }
    matches(v) {
      const supplied=[];
      for (let i=0,n=inv(v,'func_70302_i_','()I');i<n;i++) {
        const slot=inv(v,'func_70301_a','(I)'+SR,[i]);
        if (!stack(slot,'func_190926_b','()Z')) supplied.push(slot);
      }
      const wanted=[...items(this.input)];
      return findRecipeMatches(supplied,wanted,recipeMatch)!=null;
    }
  }
  for (const [name,cls,parent] of [[SH,Shaped,shapes],[SL,Shapeless,'net.minecraft.item.crafting.IRecipe']]) {
    Object.defineProperty(cls.prototype,'$javaClass',{value:name}); parents[name]=[parent,entry]; constructors[name]={};
    for (const result of [ST,'net.minecraft.block.Block','net.minecraft.item.Item']) constructors[name]['('+LOC+ref(result)+'['+O+')V']=([group,value,args])=> {
      const output=result===ST ? value : create(ST,'('+ref(result)+')V',[value]);
      if (name===SH) return new Shaped(group,output,parseShaped(args));
      const input=makeList();
      for (const v of arr(args)) { const part=getIngredient(v); if (part==null) syntax('Invalid shapeless recipe ingredient'); listAdd(input,part); }
      return new Shapeless(group,output,input);
    };
  }
  constructors[SH]['('+LOC+SR+ref(PR)+')V']=a=>new Shaped(...a);
  constructors[SL]['('+LOC+LIST+SR+')V']=([group,list,result])=>new Shapeless(group,result,list);
  function recipeFactory(shaped,ctx,json) {
    const name=text(json,'group',''),group=name ? new ResourceLocation(name) : null;
    const result=itemStack(object(child(json,'result'),'result'),ctx);
    if (!shaped) {
      const list=makeList(), entries=[...items(array(child(json,'ingredients'),'ingredients'))];
      if (!entries.length) syntax('No ingredients for shapeless recipe');
      for (const v of entries) listAdd(list,getIngredient(v,ctx));
      return new Shapeless(group,result,list);
    }
    const keys=object(child(json,'key'),'key'), bySymbol=new Map();
    for (const entry of items(call(keys,'com.google.gson.JsonObject','entrySet','()Ljava/util/Set;'))) {
      const sym=call(entry,'java.util.Map$Entry','getKey','()'+O);
      if (sym.length!==1 || sym===' ') syntax('Invalid shaped recipe symbol: '+sym);
      bySymbol.set(sym,getIngredient(call(entry,'java.util.Map$Entry','getValue','()'+O),ctx));
    }
    const rows=[...items(array(child(json,'pattern'),'pattern'))].map(v=>callJ(v,'getAsString','()'+S));
    const mirrored=member(json,'mirrored');
    return new Shaped(group,result,buildPattern(rows,bySymbol,mirrored==null || callJ(mirrored,'getAsBoolean','()Z')));
  }
  function init() {
    ingredients.clear(); conditions.clear(); recipes.clear();
    const add = (key, get) => conditions.set(key, { parse: (ctx, json) => ({ getAsBoolean: get(ctx,json) }) });
    add('forge:false', () => () => false);
    add('forge:not', (ctx, json) => { const test = condition(object(child(json,'value'),'value'),ctx); return () => !truth(test); });
    for (const type of ['or','and']) add('forge:' + type, (ctx,json) => {
      const tests = [...items(array(child(json,'values'),'values'))].map(j => condition(object(j,type),ctx));
      return () => type === 'or' ? tests.some(truth) : tests.every(truth);
    });
    add('forge:mod_loaded', (_,json) => { const id = text(json,'modid'); return () => call(undefined,'net.minecraftforge.fml.common.Loader','isModLoaded','(' + S + ')Z',[id]); });
    add('minecraft:item_exists', (ctx,json) => { const id = ctx.appendModId(text(json,'item')); return () => namedItem(id) != null; });
    ingredients.set('minecraft:empty', { parse: EMPTY });
    ingredients.set('forge:ore_dict', { parse: (_,json) => new OreIngredient(text(json,'ore')) });
    recipes.set('forge:ore_shaped', { parse: (ctx,json) => recipeFactory(true,ctx,json) });
    recipes.set('forge:ore_shapeless', { parse: (ctx,json) => recipeFactory(false,ctx,json) });
    ingredients.set('minecraft:item', { parse: (ctx,json) => fromStacks([itemStack(json,ctx,true)]) });
    ingredients.set('minecraft:item_nbt', { parse: (ctx,json) => new NBTIngredient(itemStack(json,ctx)) });
  }
  init();
  return { constructors, parents, types: [...Object.keys(kind).map(n => P + n), P + 'IRecipeContainer'],
    statics: { [SH]: { factory: (ctx,json) => recipeFactory(true,ctx,json) },
      [SL]: { factory: (ctx,json) => recipeFactory(false,ctx,json) },
      [H]: { init, getIngredient, parseShaped, getCondition: condition, processConditions, getRecipe: (json,ctx) => parse('IRecipeFactory',json,ctx),
      getItemStack: itemStack, getItemStackBasic: (json,ctx) => itemStack(json,ctx,true) } },
    resolve(owner, name, desc, [key,factory]) {
      if (owner !== H || name !== 'register') return null;
      for (const [n,[table]] of Object.entries(kind)) if (desc === '(Lnet/minecraft/util/ResourceLocation;' + ref(P+n) + ')V') return () => {
        const id = call(key, 'net.minecraft.util.ResourceLocation', 'toString', '()' + S);
        if (table.has(id)) fail('java.lang.IllegalStateException', 'Duplicate crafting factory: ' + id);
        table.set(id,factory);
      };
      return null;
    } };
}
module.exports = { createCraftingApi };
