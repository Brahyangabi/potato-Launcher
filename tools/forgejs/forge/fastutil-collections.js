'use strict';
const {JavaMap, JavaSet, JavaList}=require('./jdk');
const {JavaThrowable}=require('./java-lang');
const P='it.unimi.dsi.fastutil.', C=P+'chars.Char2Object', I=P+'ints.Int', O=P+'objects.Object';
const owners=new Set([C+'OpenHashMap',C+'ArrayMap',I+'ArrayList',I+'OpenHashSet',I+'ArraySet']);
const fail=name=>{throw new JavaThrowable('java.lang.'+name);};
const char=key=>{if(key==null)fail('NullPointerException');return Number(key)&65535;};
const boxed=key=>Object.assign(new Number(key),{$char:true});
function objectView(view,type) {
  view.$javaClass=O+type;
  const iterator=view.iterator.bind(view);
  view.iterator=()=>Object.assign(iterator(),{$javaClass:O+'Iterator'});
  return view;
}
class CharMap extends JavaMap {
  constructor(owner,immutable=false) { super();this.$javaClass=owner;this.immutable=immutable; }
  put(key,value) { if(this.immutable)fail('UnsupportedOperationException');return super.put(char(key),value); }
  get(key) { return key==null?null:super.get(char(key)); }
  containsKey(key) { return key!=null&&super.containsKey(char(key)); }
  remove(key) { if(this.immutable)fail('UnsupportedOperationException');return key==null?null:super.remove(char(key)); }
  clear() { if(this.immutable&&this.size())fail('UnsupportedOperationException');super.clear(); }
  putAll(other) { if(this.immutable)fail('UnsupportedOperationException');super.putAll(other); }
  entrySet() {return objectView(new JavaSet([...this.map.keys()].map(key=>({getKey:()=>boxed(key),getCharKey:()=>key,
    getValue:()=>this.get(key),setValue:value=>this.put(key,value)}))),'Set');}
  values() {return objectView(super.values(),'Collection');}
  toString() {return '{'+[...this.map].map(([key,value])=>String.fromCharCode(key)+'=>'+String(value)).join(', ')+'}';}
}
class IntSet extends JavaSet {
  add(value){return super.add(value|0);}
  iterator(){const it=super.iterator();it.$javaClass=I+'Iterator';it.nextInt=()=>it.next();return it;}
  toIntArray(){return [...this.set];}
}
class IntList extends JavaList {trim(){}}
function create(owner,desc,args,items,call) {
  if(owner.startsWith(C)) {
    const map=new CharMap(owner);
    if(desc==='()V')return map;
    if(desc==='(L'+C.replaceAll('.','/')+'Map;)V') {
      if(args[0]==null)fail('NullPointerException');
      const entries=call(args[0],C+'Map','entrySet','()Lit/unimi/dsi/fastutil/objects/ObjectSet;');
      for(const entry of items(entries)) {
        const get=name=>call(entry,'java.util.Map$Entry',name,'()Ljava/lang/Object;');
        map.put(get('getKey'),get('getValue'));
      }
      return map;
    }
  } else if(desc==='()V'||desc==='(I)V') {
    if(args[0]<0)fail('IllegalArgumentException');
    return Object.assign(owner===I+'ArrayList'?new IntList():new IntSet(),{$javaClass:owner});
  }
  return null;
}
function statics(owner,name,desc,args) {
  if(owner!==C+'Maps')return null;
  const type='L'+C.replaceAll('.','/')+'Map;';
  if(name==='emptyMap'&&desc==='()'+type)return ()=>new CharMap(C+'Maps$EmptyMap',true);
  if(name==='singleton'&&['(Ljava/lang/Character;Ljava/lang/Object;)','(CLjava/lang/Object;)'].some(sig=>desc===sig+type))return ()=>{
    const map=new CharMap(C+'Maps$Singleton',true);map.map.set(char(args[0]),args[1]);return map;
  };
  return null;
}
function invoke(receiver,name,desc,args,items) {
  if(receiver instanceof IntSet&&['addAll','retainAll','removeAll'].includes(name)&&desc==='(Lit/unimi/dsi/fastutil/ints/IntCollection;)Z')return ()=>{
    if(args[0]==null)fail('NullPointerException');
    const values=new Set(items(args[0]));let changed=false;
    if(name==='addAll') {for(const value of values) if(receiver.add(value))changed=true;}
    else for(const value of receiver.set) if(values.has(value)===(name==='removeAll')) {receiver.remove(value);changed=true;}
    return changed;
  };
  return null;
}
function instanceOf(value,name) {
  return value instanceof CharMap&&[C+'Map',C+'Function'].includes(name)||
    value instanceof IntSet&&[I+'Set',I+'Collection',I+'Iterable'].includes(name)||
    value instanceof IntList&&[I+'List',I+'Collection',I+'Iterable'].includes(name);
}
module.exports={owns:owner=>owners.has(owner),create,statics,invoke,instanceOf};
