'use strict';
const { fireConfigChanged } = require('./config-changed-event');
const array=value=>Array.from(value?.data??value?.items??value??[]);
const copy=value=>Array.isArray(value)?value.map(copy):value;
const equal=(a,b)=>Object.is(a,b)||(Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((v,i)=>equal(v,b[i])));
const read=(e,list,defaults=false)=>list?array(defaults?e.getDefaults():e.getList()):defaults?e.getDefault():e.get();
class ConfigEntry {
  constructor(element,policy={}){
    this.element=element;this.policy=policy;this.list=!!element.isList?.();
    if(!element.isProperty?.())this.children=new GuiConfigEntries(element.getChildElements(),policy);
    else{this.before=read(element,this.list);this.value=copy(this.before);}
  }
  enabled(){return !(this.policy.worldRunning&&(this.policy.worldRestart||this.element.requiresWorldRestart?.()));}
  set(value){if(!this.children&&this.enabled())this.value=copy(value);}
  isChanged(deep=true){return this.children?(deep&&this.children.isChanged(true)):!equal(this.before,this.value);}
  isDefault(deep=true){return this.children?(!deep||this.children.isDefault(true)):equal(this.value,read(this.element,this.list,true));}
  defaults(deep){if(!this.enabled())return;if(this.children){if(deep)this.children.setAllToDefault(true);}else this.set(read(this.element,this.list,true));}
  undo(deep){if(this.children){if(deep)this.children.undoAllChanges(true);}else this.value=copy(this.before);}
  save(){
    if(!this.enabled())return false;
    if(this.children)return this.children.saveConfigElements();
    if(!this.isChanged())return false;
    const values=this.list?this.value:[this.value];
    if(this.list&&(!Array.isArray(values)||!validLength(this.element,values.length,this.before.length)))return false;
    if(!values.every(value=>validValue(this.element,value)))return false;
    this.element.set(copy(this.value));this.before=copy(this.value);
    return !!(this.policy.mcRestart||this.element.requiresMcRestart?.());
  }
}
function validValue(element,value){
  const valid=array(element.getValidValues?.());if(valid.length&&!valid.some(v=>String(v)===String(value)))return false;
  const regex=element.getValidationPattern?.();if(regex instanceof RegExp){regex.lastIndex=0;if(!regex.test(String(value)))return false;}
  const min=element.getMinValue?.(),max=element.getMaxValue?.();
  if(min!=null||max!=null){const n=Number(value);if(String(value).trim()===''||!Number.isFinite(n)||(min!=null&&n<Number(min))||(max!=null&&n>Number(max)))return false;}
  return true;
}
function validLength(e,n,original){const max=e.getMaxListLength?.()??-1;return (!e.isListLengthFixed?.()||n===original)&&(max<0||n<=max);}
class GuiConfigEntries {
  constructor(elements,policy={}){this.entries=array(elements).filter(e=>e.showInGui?.()!==false).map(e=>new ConfigEntry(e,policy));}
  getSize(){return this.entries.length;}getListEntry(i){return this.entries[i];}
  isChanged(deep=true){return this.entries.some(e=>e.isChanged(deep));}
  isDefault(deep=true){return this.entries.every(e=>e.isDefault(deep));}
  setAllToDefault(deep=true){for(const e of this.entries)e.defaults(deep);}
  undoAllChanges(deep=true){for(const e of this.entries)e.undo(deep);}
  saveConfigElements(){let restart=false;for(const e of this.entries)restart=e.save()||restart;return restart;}
}
class GuiConfig {
  constructor(parent,elements,{host,modId,configId=null,worldRunning=false,worldRestart=false,mcRestart=false}={}){
    Object.assign(this,{parent,host,modId,configId,worldRunning});this.entries=new GuiConfigEntries(elements,{worldRunning,worldRestart,mcRestart});
  }
  done(){
    if(!this.entries.isChanged()){this.host.show(this.parent);return false;}
    const restart=this.entries.saveConfigElements();
    if (!(this.parent instanceof GuiConfig) || this.configId != null) {
      fireConfigChanged(this.host,this.modId,this.configId,this.worldRunning,restart);
    }
    this.host.show(restart?new GuiMessageDialog(this.parent,'fml.configgui.gameRestartTitle','fml.configgui.gameRestartRequired','gui.done',this.host):this.parent);
    return restart;
  }
  cancel(){this.entries.undoAllChanges(true);this.host.show(this.parent);}
}
class GuiEditArrayEntries {
  constructor(configElement,before,current=before,enabled=true){Object.assign(this,{element:configElement,before:copy(before),current:copy(current),enabled});}
  addNewEntry(index,value){if(!this.enabled||!validLength(this.element,this.current.length+1,this.before.length))return false;this.current.splice(index,0,value);return true;}
  removeEntry(index){if(!this.enabled||index<0||index>=this.current.length||!validLength(this.element,this.current.length-1,this.before.length))return false;this.current.splice(index,1);return true;}
  set(index,value){if(this.enabled&&index>=0&&index<this.current.length)this.current[index]=value;}
  isChanged(){return !equal(this.before,this.current);}
  isDefault(){return equal(this.current,read(this.element,true,true));}
  undo(){this.current=copy(this.before);}
  defaults(){if(this.enabled)this.current=read(this.element,true,true);}
  saveListChanges(){return this.enabled&&validLength(this.element,this.current.length,this.before.length)&&this.current.every(value=>validValue(this.element,value))?copy(this.current):null;}
}
class GuiEditArray {
  constructor(parent,entry,host){Object.assign(this,{parent,entry,host});this.entries=new GuiEditArrayEntries(entry.element,entry.before,entry.value,entry.enabled());}
  done(){const values=this.entries.saveListChanges();if(values!==null)this.entry.set(values);this.host.show(this.parent);return values!==null;}
  cancel(){this.host.show(this.parent);}
}
class GuiSelectStringEntries {
  constructor(element,choices,current,enabled=true){Object.assign(this,{element,choices:new Map(choices),before:current,current,enabled});}
  select(value){if(this.enabled&&this.choices.has(value)){this.current=value;return true;}return false;}
  isChanged(){return !equal(this.before,this.current);}isDefault(){return equal(this.current,this.element.getDefault());}
  undo(){this.current=this.before;}defaults(){this.select(this.element.getDefault());}
}
class GuiSelectString {
  constructor(parent,entry,choices,host){Object.assign(this,{parent,entry,host});this.entries=new GuiSelectStringEntries(entry.element,choices,entry.value,entry.enabled());}
  done(){if(this.entries.isChanged())this.entry.set(this.entries.current);this.host.show(this.parent);}
  cancel(){this.host.show(this.parent);}
}
class GuiMessageDialog {
  constructor(nextScreen,title,message,buttonText,host){Object.assign(this,{nextScreen,title,message,buttonText,host});}
  lines(width){return this.host.wrapText(this.message,width);}
  confirm(){this.host.show(this.nextScreen);}
}
class HoverChecker {
  constructor(top,bottom,left,right,threshold,clock=Date.now){
    if(top&&typeof top==='object'){this.button=top;this.threshold=bottom;this.clock=typeof left==='function'?left:Date.now;}
    else{this.updateBounds(top,bottom,left,right);this.threshold=threshold;this.clock=clock;}
    this.resetHoverTimer();
  }
  updateBounds(top,bottom,left,right){Object.assign(this,{top,bottom,left,right});}
  resetHoverTimer(){this.hoverStart=null;}
  checkHover(x,y,allowed=true){
    if(this.button){const b=this.button;this.updateBounds(b.y,b.y+b.height,b.x,b.x+b.width);allowed=allowed&&b.visible;}
    if(!allowed||x<this.left||x>this.right||y<this.top||y>this.bottom){this.resetHoverTimer();return false;}
    const now=this.clock();this.hoverStart??=now;return now-this.hoverStart>=this.threshold;
  }
}
module.exports={ConfigEntry,GuiConfig,GuiConfigEntries,GuiEditArray,GuiEditArrayEntries,GuiSelectString,GuiSelectStringEntries,GuiMessageDialog,HoverChecker};
