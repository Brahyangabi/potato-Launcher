'use strict';
const { JavaList } = require('./jdk');
const { JavaThrowable } = require('./java-lang');
const P = 'net.minecraftforge.fml.client.config.', Q = 'net.minecraftforge.common.config.';
const GUI = P+'ConfigGuiType', API = P+'IConfigElement', D = P+'DummyConfigElement', E = Q+'ConfigElement';
const S = 'Ljava/lang/String;', O = 'Ljava/lang/Object;', L = 'Ljava/util/List;', K = 'Ljava/lang/Class;', R = 'Ljava/util/regex/Pattern;';
const ref = name => 'L'+name.replace(/\./g,'/')+';';
const G = ref(GUI), A = '['+O, V = '['+S;
const valuesOf = a => a?.data ?? a;
const typed = (a, name = 'java.lang.Object') => Object.assign([...valuesOf(a)], { $javaClass: '[L'+name+';' });
const equal = (a,b) => a === b || a?.equals?.(b) === true || (Array.isArray(valuesOf(a)) && Array.isArray(valuesOf(b)) &&
  valuesOf(a).length === valuesOf(b).length && valuesOf(a).every((v,i) => equal(v,valuesOf(b)[i])));
function createConfigElements({ call }) {
  const enums = { [GUI]: Object.fromEntries('STRING INTEGER BOOLEAN DOUBLE COLOR MOD_ID CONFIG_CATEGORY'.split(' ').map((name,i) =>
    [name, Object.freeze({ $javaClass: GUI, $enumName: name, $ordinal: i, name: () => name, toString: () => name })])) };
  const g = enums[GUI], constructors = {}, parents = {};
  function bind(name, cls, signatures, parent = API) {
    Object.defineProperty(cls.prototype,'$javaClass',{value:name}); constructors[name] = signatures; parents[name] = [parent];
  }
  class Dummy {
    constructor(name,value,type,key,valid=null,display=null,pattern=null,min=null,max=null) {
      Object.assign(this,{ name,value,defaultValue:value,type,key,valid,display,pattern,min:min ?? (type===g.INTEGER ? -2147483648 : type===g.DOUBLE ? -Number.MAX_VALUE : null),
        max:max ?? (type===g.INTEGER ? 2147483647 : type===g.DOUBLE ? Number.MAX_VALUE : null), category:false, list:false, fixed:false, limit:-1,
        children:null, defaults:null, values:null, entry:null, arrayEntry:null, worldRestart:false, mcRestart:false });
    }
    getName() { return this.name; }
    getQualifiedName() { return this.name; }
    getLanguageKey() { return this.key; }
    getComment() { return call(undefined,'net.minecraft.client.resources.I18n','func_135052_a','('+S+A+')'+S,[this.key+'.tooltip',typed([])]); }
    isProperty() { return !this.category; }
    getChildElements() { return this.children; }
    getType() { return this.type; }
    isList() { return this.list; }
    isListLengthFixed() { return this.fixed; }
    getMaxListLength() { return this.limit; }
    getDefault() { return this.defaultValue; }
    getDefaults() { return this.defaults; }
    get() { return this.value; }
    getList() { return this.values; }
    set(value) { if (Array.isArray(valuesOf(value))) this.defaults = value; else this.defaultValue = value; }
    setToDefault() { if (this.list) this.values = typed(this.defaults); else this.value = this.defaultValue; }
    isDefault() { return this.category || (this.list ? equal(this.values,this.defaults) : equal(this.value,this.defaultValue)); }
    getValidationPattern() { return this.pattern; }
    getValidValues() { return this.valid; }
    getValidValuesDisplay() { return this.display; }
    getMinValue() { return this.min; }
    getMaxValue() { return this.max; }
    showInGui() { return true; }
    requiresWorldRestart() { return this.worldRestart; }
    requiresMcRestart() { return this.mcRestart; }
    setRequiresWorldRestart(value) { this.worldRestart=value; return this; }
    setRequiresMcRestart(value) { this.mcRestart=this.worldRestart=value; return this; }
    getConfigEntryClass() { return this.entry; }
    setConfigEntryClass(value) { this.entry=value; return this; }
    setCustomListEntryClass(value) { return this.setConfigEntryClass(value); }
    getArrayEntryClass() { return this.arrayEntry; }
    setArrayEntryClass(value) { this.arrayEntry=value; return this; }
    hasSlidingControl() { return false; }
  }
  const base = S+O+G+S;
  bind(D,Dummy,{
    ['('+base+')V']: a=>new Dummy(...a),
    ['('+base+V+')V']: a=>new Dummy(...a),
    ['('+base+V+V+')V']: a=>new Dummy(...a),
    ['('+base+R+')V']: ([n,v,t,k,r])=>new Dummy(n,v,t,k,null,null,r),
    ['('+base+O+O+')V']: ([n,v,t,k,lo,hi])=>new Dummy(n,v,t,k,null,null,null,lo,hi),
    ['('+base+V+R+O+O+')V']: ([n,v,t,k,valid,r,lo,hi])=>new Dummy(n,v,t,k,valid,null,r,lo,hi),
    ['('+base+V+V+R+O+O+')V']: a=>new Dummy(...a)
  });
  class Category extends Dummy {
    constructor(name,key,children,entry=null) { super(name,null,g.CONFIG_CATEGORY,key); Object.assign(this,{category:true,children,entry}); }
  }
  bind(D+'$DummyCategoryElement',Category,{
    ['('+S+S+L+')V']: a=>new Category(...a),
    ['('+S+S+K+')V']: ([n,k,e])=>new Category(n,k,new JavaList(),e),
    ['('+S+S+L+K+')V']: a=>new Category(...a)
  },D);
  class List extends Dummy {
    constructor(name,defaults,type,key,fixed=false,limit=-1,pattern=null,min=null,max=null) {
      super(name,null,type,key,null,null,pattern,min,max); Object.assign(this,{list:true,defaults,fixed,limit}); this.setToDefault();
    }
    getDefault() { return '['+Array.from(valuesOf(this.defaults),String).join(', ')+']'; }
    setCustomEditListEntryClass(value) { return this.setArrayEntryClass(value); }
  }
  const list = S+A+G+S, overloads = {};
  for (const [sig,map] of Object.entries({ '':()=>[], Z:([v])=>[v], I:([v])=>[false,v], [O+O]:([a,b])=>[false,-1,null,a,b],
    ['Z'+O+O]:([f,a,b])=>[f,-1,null,a,b], ['I'+O+O]:([l,a,b])=>[false,l,null,a,b], ['ZI'+O+O]:([f,l,a,b])=>[f,l,null,a,b],
    [R]:([p])=>[false,-1,p], ['Z'+R]:([f,p])=>[f,-1,p], ['I'+R]:([l,p])=>[false,l,p], ['ZI'+R+O+O]:a=>a })) {
    overloads['('+list+sig+')V']=a=>new List(...a.slice(0,4),...map(a.slice(4)));
  }
  bind(D+'$DummyListElement',List,overloads,D);
  const guiType = prop => g[{B:'BOOLEAN',I:'INTEGER',D:'DOUBLE',C:'COLOR',M:'MOD_ID'}[prop.getType()] ?? 'STRING'];
  class ConfigElement {
    constructor(target,property) { this.target=target; this.property=property; this.categoriesFirst=true; }
    listCategoriesFirst(value) { this.categoriesFirst=value; return this; }
    getChildElements() {
      if (this.property) return null;
      const categories=this.target.getChildren().map(v=>new ConfigElement(v,false));
      const order=this.target.propertyOrder ?? [];
      const list=[...this.target.properties.values()].sort((a,b)=> {
        const rank=v=>{ const i=order.indexOf(v.getName()); return i<0 ? Infinity : i; };
        return rank(a) === rank(b) ? (a.getName() < b.getName() ? -1 : a.getName() > b.getName() ? 1 : 0) : rank(a)-rank(b);
      }).map(v=>new ConfigElement(v,true));
      return new JavaList((this.categoriesFirst ? [...categories,...list] : [...list,...categories]).filter(v=>v.showInGui()));
    }
    getName() { return this.target.getName(); }
    getQualifiedName() { return this.property ? this.getName() : this.target.getQualifiedName?.() ?? this.getName(); }
    getType() { return this.property ? guiType(this.target) : g.CONFIG_CATEGORY; }
    isProperty() { return this.property; }
    isList() { return this.property && this.target.isList(); }
    isListLengthFixed() { return this.property && !!this.target.listLengthFixed; }
    getMaxListLength() { return this.property ? this.target.maxListLength ?? -1 : -1; }
    getComment() { return this.target.comment; }
    getLanguageKey() { return this.target.getLanguageKey(); }
    getConfigEntryClass() { return this.target.configEntryClass ?? null; }
    getArrayEntryClass() { return this.property ? this.target.arrayEntryClass ?? null : null; }
    showInGui() { return this.target.visibleInGui !== false; }
    requiresWorldRestart() { return this.target.worldRestart === true; }
    requiresMcRestart() { return this.target.mcRestart === true; }
    getValidValues() { return this.property ? this.target.getValidValues() : null; }
    getValidValuesDisplay() { return this.property ? this.target.validValuesDisplay ?? null : null; }
    getValidationPattern() { return this.property ? this.target.validationPattern ?? null : null; }
    getMinValue() { return this.property ? this.target.minValue ?? null : null; }
    getMaxValue() { return this.property ? this.target.maxValue ?? null : null; }
    hasSlidingControl() { return this.property && !!this.target.slidingControl; }
    getDefault() { return this.property && !this.isList() ? this.target.defaultValue : null; }
    getDefaults() { return this.property ? this.typedList(this.isList() ? this.target.defaultValue : []) : null; }
    get() { return this.property ? this.target.getString() : null; }
    getList() { return this.property ? this.typedList(this.target.getStringList()) : null; }
    typedList(items) {
      const t=this.getType();
      return typed(items.map(v=>this.convert(v)),t===g.INTEGER ? 'java.lang.Integer' : t===g.DOUBLE ? 'java.lang.Double' : t===g.BOOLEAN ? 'java.lang.Boolean' : 'java.lang.String');
    }
    convert(value) {
      const t=this.getType(), str=String(value);
      if (t===g.BOOLEAN) return str.toLowerCase()==='true';
      if (t===g.INTEGER || t===g.DOUBLE) {
        const v=Number(str);
        if (t===g.INTEGER ? !/^[+-]?\d+$/.test(str) || v < -2147483648 || v > 2147483647 : !str.trim() || Number.isNaN(v) && str.trim()!=='NaN') {
          throw new JavaThrowable('java.lang.NumberFormatException',str);
        }
        return v;
      }
      return str;
    }
    set(value) {
      if (!this.property) return;
      if (value == null) throw new JavaThrowable('java.lang.NullPointerException');
      this.target.set(Array.isArray(valuesOf(value)) ? valuesOf(value).map(v=>this.convert(v)) : this.convert(value));
    }
    isDefault() { return !this.property || equal(this.target.value,this.target.defaultValue); }
    setToDefault() { if (this.property) this.target.set(this.target.defaultValue); }
  }
  bind(E,ConfigElement,{
    ['('+ref(Q+'ConfigCategory')+')V']: ([v])=>new ConfigElement(v,false),
    ['('+ref(Q+'Property')+')V']: ([v])=>new ConfigElement(v,true)
  });
  return { enums, constructors, parents, types:[API], statics:{[E]:{ getType:guiType }},
    defaults(owner,name,desc,receiver,instanceOf) {
      if (!receiver || !(owner===API || instanceOf(receiver,API))) return null;
      if (name==='getValidValuesDisplay' && desc==='()['+S) return ()=>null;
      if (name==='hasSlidingControl' && desc==='()Z') return ()=>false;
      return null;
    } };
}
module.exports = { createConfigElements };
