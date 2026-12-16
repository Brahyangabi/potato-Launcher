'use strict';
const {JavaThrowable}=require('./java-lang');
const P='net.minecraftforge.common.config.', TYPE=P+'Property$Type', TYPES=P+'TypeAdapters', API=P+'ITypeAdapter', FIELD=P+'FieldWrapper', IFIELD=P+'IFieldWrapper';
const ref=n=>'L'+n.replace(/\./g,'/')+';', STR='Ljava/lang/String;', OBJ='Ljava/lang/Object;', CLS='Ljava/lang/Class;', F='java.lang.reflect.Field';
const strings=values=>Object.assign([...values],{$javaClass:'[Ljava.lang.String;'});
const typed=(values,type)=>Object.assign([...values],{$javaClass:type});
const fail=(n,m)=>{throw new JavaThrowable('java.lang.'+n,m);};
function createConfigReflection({call,classToken,assignable,items}) {
  const run=(v,o,n,d,...a)=>call(v,o,n,d,a);
  const enumValues=Object.fromEntries(['STRING','INTEGER','BOOLEAN','DOUBLE','COLOR','MOD_ID'].map((name,i)=>[name,
    Object.freeze({$javaClass:TYPE,$enumName:name,$ordinal:i,name:()=>name,toString:()=>name})]));
  const adapters=new Map(), named={};
  const defs=[['bool','boolean','Z','Boolean','BOOLEAN'],['flt','float','F','Float','DOUBLE'],['dbl','double','D','Double','DOUBLE'],
    ['byt','byte','B','Byte','INTEGER'],['chr','char','C','Character','INTEGER'],['shrt','short','S','Short','INTEGER'],['int_','int','I','Integer','INTEGER']];
  const letters={STRING:'S',INTEGER:'I',BOOLEAN:'B',DOUBLE:'D',COLOR:'C',MOD_ID:'M'};
  function install(name,key,kind,type,scalar,array) {
    const read=raw=>{
      if(kind==='boolean')return String(raw).toLowerCase()==='true';
      if(kind==='char')return Number(raw)&65535;
      if(kind==='float')return Math.fround(Number(raw));
      if(kind==='double')return Number(raw);
      if(kind==='byte')return Number(raw)<<24>>24;
      if(kind==='short')return Number(raw)<<16>>16;
      if(kind==='int')return Number(raw)|0;
      return String(raw);
    };
    const normalize=v=>kind==='char'?typeof v==='number'?String(v&65535):String(String(v).charCodeAt(0)):String(v);
    const values=v=>[...(v?.data??v)].map(normalize);
    const adapter={$javaClass:API,getType:()=>enumValues[type],isArrayAdapter:()=>array,
      getValue(prop){return array?typed(prop.getStringList().map(read),scalar):read(prop.getString());},
      setValue(prop,value){prop.setValue(array?values(value):normalize(value));},
      setDefaultValue(prop,value){prop.defaultValue=array?values(value):normalize(value);}, letter:letters[type]};
    adapters.set(key,adapter);named[name]=adapter;return adapter;
  }
  for(const [name,kind,descriptor,wrapper,type] of defs) {
    const box='java.lang.'+wrapper, title=name[0].toUpperCase()+name.slice(1).replace('_','');
    install(name,kind,kind,type,null,false);
    install(name.replace('_','')+'A','['+descriptor,kind,type,'['+descriptor,true);
    install(title,box,kind,type,null,false);
    install(title+'A','[L'+box+';',kind,type,'[L'+box+';',true);
  }
  install('Str','java.lang.String','string','STRING',null,false);
  install('StrA','[Ljava.lang.String;','string','STRING','[Ljava.lang.String;',true);
  const fieldType=f=>run(f,F,'getType','()'+CLS);
  const annotation=(f,name)=>run(f,F,'getAnnotation','('+CLS+')Ljava/lang/annotation/Annotation;',classToken(P+'Config$'+name));
  class Single {
    constructor(category,field,instance,type,enumType) {
      Object.assign(this,{category,field,instance,type,enumType});
      const renamed=annotation(field,'Name');
      this.name=renamed?run(renamed,P+'Config$Name','value','()'+STR):run(field,F,'getName','()'+STR);
      run(field,F,'setAccessible','(Z)V',true);
      this.full=category+'.'+this.name;
    }
    getCategory(){return this.category;}
    getKeys(){return strings([this.full]);}
    handlesKey(key){return key===this.full;}
    hasKey(key){return this.handlesKey(key);}
    getTypeAdapter(){return this.enumType?named.Str:adapters.get(this.type.$class);}
    requireKey(key){if(!this.hasKey(key))fail('IllegalArgumentException','Unknown config key: '+key);}
    getValue(key) {
      this.requireKey(key);const value=run(this.field,F,'get','('+OBJ+')'+OBJ,this.instance);
      return this.enumType?run(value,'java.lang.Enum','name','()'+STR):value;
    }
    setValue(key,value) {
      this.requireKey(key);if(this.enumType)value=run(undefined,'java.lang.Enum','valueOf','('+CLS+STR+')Ljava/lang/Enum;',this.type,value);
      run(this.field,F,'set','('+OBJ+OBJ+')V',this.instance,value);
    }
    setupConfiguration(cfg,description,langKey,mcRestart,worldRestart,sliding=false) {
      const category=cfg.getCategory(this.category), prop=category.get(this.name);
      if(prop==null)fail('NullPointerException','Missing property '+this.full);
      prop.setComment(description);prop.setLanguageKey(langKey);Object.assign(prop,{mcRestart,worldRestart,slidingControl:sliding});
      for(const kind of ['RangeInt','RangeDouble']) {
        const range=annotation(this.field,kind); if(!range)continue;
        const d=kind==='RangeInt'?'I':'D', lo=run(range,P+'Config$'+kind,'min','()'+d),hi=run(range,P+'Config$'+kind,'max','()'+d);
        prop.minValue=lo;prop.maxValue=hi;prop.setComment([description,'Min: '+lo,'Max: '+hi].filter(v=>v!=null).join('\n'));
      }
      if(this.enumType) {
        const wrapper=run(this.type,'java.lang.Class','getEnumConstants','()[Ljava/lang/Object;');
        const values=wrapper.data??wrapper;
        prop.validValues=strings(values.map(v=>run(v,'java.lang.Enum','name','()'+STR)));
        prop.validValuesDisplay=strings(values.map(v=>run(v,'java.lang.Object','toString','()'+STR)));
        prop.validationPattern=run(undefined,'java.util.regex.Pattern','compile','('+STR+')Ljava/util/regex/Pattern;',prop.validValues.join('|'));
        prop.setComment([description,'Valid values:',...prop.validValues].filter(v=>v!=null).join('\n'));
      }
    }
  }
  class MapField extends Single {
    constructor(category,field,instance,type) {
      super(category,field,instance,type,false);
      const p=run(field,F,'getGenericType','()Ljava/lang/reflect/Type;');
      const args=run(p,'java.lang.reflect.ParameterizedType','getActualTypeArguments','()[Ljava/lang/reflect/Type;');
      const [k,v]=args?.data??args??[];
      this.valueType=v;this.valueEnum=assignable('java.lang.Enum',v?.$class);
      this.adapter=this.valueEnum?named.Str:adapters.get(v?.$class);
      if(k?.$class!=='java.lang.String'||!this.adapter) fail('IllegalArgumentException','Config maps require string keys and primitive or enum values');
      this.map=run(field,F,'get','('+OBJ+')'+OBJ,instance);
      this.base=category==null?'':category+'.'+this.name.toLowerCase()+'.';
    }
    getCategory(){return this.base.slice(0,-1);}
    getTypeAdapter(){return this.adapter;}
    handlesKey(key){return typeof key==='string'&&key.startsWith(this.base);}
    hasKey(key){return this.handlesKey(key)&&run(this.map,'java.util.Map','containsKey','('+OBJ+')Z',key.slice(this.base.length));}
    getKeys(){return strings([...items(run(this.map,'java.util.Map','keySet','()Ljava/util/Set;'))].map(k=>this.base+k));}
    getValue(key){return run(this.map,'java.util.Map','get','('+OBJ+')'+OBJ,key.slice(this.base.length));}
    setValue(key,value){run(this.map,'java.util.Map','put','('+OBJ+OBJ+')'+OBJ,key.slice(this.base.length),value);}
    setupConfiguration(cfg,desc,langKey,mcRestart,worldRestart) {
      const category=cfg.getCategory(this.getCategory());category.setComment(desc);category.setLanguageKey(langKey);Object.assign(category,{mcRestart,worldRestart});
    }
  }
  class BeanEntry {
    constructor(key,value){this.key=key;this.value=value;}
    getKey(){return this.key;}
    getValue(){return this.value;}
    setValue(){fail('UnsupportedOperationException','This is a static bean.');}
  }
  const parents={[FIELD]:[IFIELD]},constructors={};
  for(const [name,cls,parent] of [[FIELD+'$SingleValueFieldWrapper',Single,FIELD],[FIELD+'$MapWrapper',MapField,FIELD],[FIELD+'$BeanEntry',BeanEntry,'java.util.Map$Entry']]) {
    Object.defineProperty(cls.prototype,'$javaClass',{value:name});parents[name]=[parent];
  }
  constructors[FIELD+'$BeanEntry']={['('+OBJ+OBJ+')V']:args=>new BeanEntry(...args)};
  return {enums:{[TYPE]:enumValues},fields:{[TYPES]:named},constructors,parents,types:[IFIELD,API],statics:{[FIELD]:{
    hasWrapperFor(field){const type=fieldType(field).$class;return adapters.has(type)||assignable('java.lang.Enum',type)||assignable('java.util.Map',type);},
    get(instance,field,category){const type=fieldType(field),name=type.$class,isEnum=assignable('java.lang.Enum',name);
      if(adapters.has(name)||isEnum)return new Single(category,field,instance,type,isEnum);
      if(assignable('java.util.Map',name))return new MapField(category,field,instance,type);
      fail('IllegalArgumentException','Unsupported configuration field type: '+name);
    }
  }}};
}
module.exports={createConfigReflection};
