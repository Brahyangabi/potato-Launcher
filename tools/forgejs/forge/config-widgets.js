'use strict';
const {JavaThrowable}=require('./java-lang');
const P='net.minecraftforge.fml.client.config.', GUI=P+'GuiUtils', EXT=P+'GuiButtonExt', CHECK=P+'GuiCheckBox', GLYPH=P+'GuiUnicodeGlyphButton', SLIDER=P+'GuiSlider';
const B='net.minecraft.client.gui.GuiButton', MC='net.minecraft.client.Minecraft', FONT='net.minecraft.client.gui.FontRenderer';
const GL='net.minecraft.client.renderer.GlStateManager', TES='net.minecraft.client.renderer.Tessellator', BUF='net.minecraft.client.renderer.BufferBuilder';
const VF='net.minecraft.client.renderer.vertex.VertexFormat', FMTS='net.minecraft.client.renderer.vertex.DefaultVertexFormats';
const ref=n=>'L'+n.replace(/\./g,'/')+';', LOC=ref('net.minecraft.util.ResourceLocation'), STR='Ljava/lang/String;';
const texture='net.minecraft.client.renderer.texture.TextureManager';
const colors=Object.assign([0,170,43520,43690,11141120,11141290,16755200,11184810,5592405,5592575,5635925,5636095,16733525,16733695,16777045,16777215,
  0,42,10752,10794,2752512,2752554,2763264,2763306,1381653,1381695,1392405,1392447,4134165,4134207,4144917,4144959],{$javaClass:'[I'});
function nativeItems(value) {
  if(value==null)return [];
  if(value instanceof Set||Array.isArray(value))return value;
  if(value.items)return value.items;
  if(value.$get2&&value.$size){const n=value.$size();return Array.from({length:n},(_,i)=>value.$get2(i));}
  if(typeof value.iterator==='function'){const out=[],it=value.iterator();while(it.hasNext())out.push(it.next());return out;}
  return [];
}
function createConfigWidgets({call,field,staticField,items=nativeItems,nativeArgument=(type,value)=>value}) {
  const invoke=(v,o,n,d,...a)=>call(v,o,n,d,a);
  const minecraft=()=>invoke(undefined,MC,'getMinecraft','()'+ref(MC));
  const font=mc=>field(MC,mc,'field_71466_p');
  const width=(f,s)=>invoke(f,FONT,'func_78256_a','('+STR+')I',s);
  const clip=(f,s,w)=>invoke(f,FONT,'func_78269_a','('+STR+'I)'+STR,s,w);
  const gl=(n,d,...a)=>invoke(undefined,GL,n,d,...a);
  const bindTexture=(mc,id)=>invoke(invoke(mc,MC,'func_110434_K','()'+ref(texture)),texture,'func_110577_a','('+LOC+')V',id);
  const drawLabel=(f,text,x,y,color)=>invoke(f,FONT,'func_175063_a','('+STR+'FFI)I',text,x,y,color);
  function gradient(z,left,top,right,bottom,start,end) {
    invoke({$zLevel:z},'net.minecraft.client.gui.Gui','func_73733_a','(IIIIII)V',left,top,right,bottom,start,end);
  }
  function tooltip(stack,text,x,y,screenWidth,screenHeight,maxWidth,renderer) {
    const lines=[];
    for(const line of items(text)) {
      if(line==null)continue;
      if(maxWidth>0 && renderer && width(renderer,line)>maxWidth) {
        const wrapped=invoke(renderer,FONT,'func_78271_c','('+STR+'I)Ljava/util/List;',line,maxWidth);
        for(const part of items(wrapped))if(part!=null)lines.push(part);
      } else lines.push(line);
    }
    if(!lines.length)return;
    const game=minecraft(), f=renderer||font(game);
    if(!f)return;
    const nativeLines=lines.map(line=>nativeArgument(STR,line));
    const list={$size:()=>nativeLines.length,$get2:i=>nativeLines[i],size:()=>nativeLines.length,get:i=>nativeLines[i]};
    const itemRender=game?.$renderItem||{$zLevel0:0};
    const screen={$width7:screenWidth,$height10:screenHeight,$fontRendererObj0:f,$itemRender:itemRender};
    invoke(screen,'net.minecraft.client.gui.GuiScreen','func_146283_a','(Ljava/util/List;II)V',list,x,y);
  }
  function rect(x,y,u,v,w,h,z) {
    const tess=invoke(undefined,TES,'func_178181_a','()'+ref(TES));
    const buffer=invoke(tess,TES,'func_178180_c','()'+ref(BUF));
    invoke(buffer,BUF,'func_181668_a','(I'+ref(VF)+')V',7,staticField(FMTS,'field_181707_g',ref(VF)));
    for(const [px,py,tu,tv] of [[x,y+h,u,v+h],[x+w,y+h,u+w,v+h],[x+w,y,u+w,v],[x,y,u,v]]) {
      const p=invoke(buffer,BUF,'func_181662_b','(DDD)'+ref(BUF),px,py,z);
      const t=invoke(p,BUF,'func_187315_a','(DD)'+ref(BUF),tu/256,tv/256);
      invoke(t,BUF,'func_181675_d','()V');
    }
    invoke(tess,TES,'func_78381_a','()V');
  }
  function box(mc,id,x,y,u,v,w,h,tw,th,top,bottom,left,right,z) {
    const spanX=tw-left-right,spanY=th-top-bottom,centerX=w-left-right,centerY=h-top-bottom;
    if(spanX<=0 || spanY<=0 || centerX<0 || centerY<0 || Math.ceil(centerX/spanX)*Math.ceil(centerY/spanY)>65536) {
      throw new JavaThrowable('java.lang.IllegalArgumentException','Invalid textured box dimensions');
    }
    if(id!=null) bindTexture(mc,id);
    gl('func_179131_c','(FFFF)V',1,1,1,1); gl('func_179147_l','()V'); gl('func_179120_a','(IIII)V',770,771,1,0);
    const xs=[[x,u,left]],ys=[[y,v,top]];
    for(let i=0;i<centerX;i+=spanX) xs.push([x+left+i,u+left,Math.min(spanX,centerX-i)]);
    for(let i=0;i<centerY;i+=spanY) ys.push([y+top+i,v+top,Math.min(spanY,centerY-i)]);
    xs.push([x+w-right,u+tw-right,right]); ys.push([y+h-bottom,v+th-bottom,bottom]);
    for(const [dx,sx,rw] of xs) for(const [dy,sy,rh] of ys) if(rw>0 && rh>0) rect(dx,dy,sx,sy,rw,rh,z);
  }
  function boxOverload(...args) {
    const id=typeof args[0]==='number'?null:args.shift();
    if(args.length===10) { const [border,z]=args.splice(8); args.push(border,border,border,border,z); }
    box(id==null?null:minecraft(),id,...args);
  }
  class Button {
    constructor(id,x,y,w,h,label) {
      if(label===undefined) { label=w;w=200;h=20; }
      Object.assign(this,{id,x,y,width:w,height:h,displayString:label,enabled:true,visible:true,hovered:false,zLevel:0,packedFGColour:0});
    }
    hit(x,y) { return x>=this.x&&y>=this.y&&x<this.x+this.width&&y<this.y+this.height; }
    getHoverState(hover) { return this.enabled?(hover?2:1):0; }
    getButtonWidth() { return this.width; }
    setWidth(width) {this.width=width;}
    mousePressed(mc,x,y) { return this.enabled&&this.visible&&this.hit(x,y); }
    mouseReleased() {}
    mouseDragged() {}
    isMouseOver() { return this.hovered; }
    getPackedFGColour() { return this.packedFGColour; }
    setPackedFGColour(value) { this.packedFGColour=value; }
    clearPackedFGColour() { this.packedFGColour=0; }
    fg() { return this.packedFGColour || (!this.enabled ? 10526880 : this.hovered ? 16777120 : 14737632); }
    background(mc,u,v,w,h,x=this.x,y=this.y) {
      box(mc,staticField(B,'field_146122_a',LOC),x,y,u,v,w,h,200,20,2,3,2,2,this.zLevel);
    }
    center(f,text,x,y,color) { drawLabel(f,text,x-Math.floor(width(f,text)/2),y,color); }
    drawButton(mc,x,y) {
      if(!this.visible) return;
      this.hovered=this.hit(x,y); this.background(mc,0,46+this.getHoverState(this.hovered)*20,this.width,this.height);
      this.mouseDragged(mc,x,y);
      this.drawContent(font(mc),this.fg());
    }
    elide(f,text,extra=0) {
      const dots=width(f,'...'), length=width(f,text)+extra;
      return length>this.width-6 && length>dots ? clip(f,text,this.width-6-dots).trim()+'...' :text;
    }
    drawContent(f,color) { this.center(f,this.elide(f,this.displayString),this.x+(this.width>>1),this.y+((this.height-8)>>1),color); }
  }
  for (const [alias,name] of Object.entries({func_191745_a:'drawButton',func_146116_c:'mousePressed',func_146118_a:'mouseReleased',func_146119_b:'mouseDragged',
    func_146114_a:'getHoverState',func_146117_b:'getButtonWidth',func_175211_a:'setWidth',func_146115_a:'isMouseOver'})) {
    Button.prototype[alias]=function (...args) {return this[name](...args);};
  }
  class Checkbox extends Button {
    constructor(id,x,y,label,checked) {
      super(id,x,y,11+2+width(font(minecraft()),label),11,label);this.checked=checked;this.boxWidth=11;
    }
    isChecked(){return this.checked;}
    setIsChecked(value){this.checked=value;}
    mousePressed(mc,x,y){if(!super.mousePressed(mc,x,y)) return false;this.checked=!this.checked;return true;}
    drawButton(mc,x,y) {
      if(!this.visible)return;
      this.hovered=this.hit(x,y)&&x<this.x+this.boxWidth; this.background(mc,0,46,this.boxWidth,this.height); this.mouseDragged(mc,x,y);
      const f=font(mc);
      if(this.checked) this.center(f,'x',this.x+6,this.y+1,14737632);
      drawLabel(f,this.displayString,this.x+this.boxWidth+2,this.y+2,this.packedFGColour || (this.enabled?14737632:10526880));
    }
  }
  class Glyph extends Button {
    constructor(id,x,y,w,h,label,glyph,glyphScale) {super(id,x,y,w,h,label);Object.assign(this,{glyph,glyphScale});}
    drawContent(f,color) {
      const s=this.glyphScale,g=Math.trunc(width(f,this.glyph)*s),text=this.elide(f,this.displayString,g),x=this.x+(this.width>>1);
      gl('func_179094_E','()V');
      try { gl('func_179152_a','(FFF)V',s,s,1);this.center(f,this.glyph,Math.trunc((x-(width(f,text)>>1))/s-g/(2*s)+2),Math.trunc((this.y+(this.height-8)/s/2-1)/s),color); }
      finally {gl('func_179121_F','()V');}
      this.center(f,text,Math.trunc(x+g/s),this.y+((this.height-8)>>1),color);
    }
  }
  const cb=SLIDER+'$ISlider';
  class Slider extends Button {
    constructor(id,x,y,w,h,prefix,suffix,min,max,current,showDecimal,drawString,parent=null) {
      super(id,x,y,w,h,prefix);
      Object.assign(this,{minValue:min,maxValue:max,dispString:prefix,suffix,parent,showDecimal,drawString,dragging:false});
      this.setValue(current); const v=this.getValue();
      this.precision=showDecimal?Math.min((String(v).split('.')[1] ?? '0').length,4):0;
      this.displayString=drawString?prefix+(showDecimal?(Number.isInteger(v)?v.toFixed(1):String(v)):Math.round(v))+suffix:'';
    }
    getHoverState(){return 0;}
    mousePressed(mc,x,y) {if(!super.mousePressed(mc,x,y))return false;this.move(x);this.dragging=true;return true;}
    mouseDragged(mc,x) {if(!this.visible)return;if(this.dragging)this.move(x);this.background(mc,0,66,8,this.height,this.x+Math.trunc(this.sliderValue*(this.width-8)));}
    mouseReleased(){this.dragging=false;}
    move(x){this.sliderValue=Math.fround((x-this.x-4)/(this.width-8));this.updateSlider();}
    updateSlider() {
      this.sliderValue=Math.max(0,Math.min(1,this.sliderValue));
      const v=this.getValue(),digits=10**this.precision;
      if(this.drawString)this.displayString=this.dispString+(this.showDecimal?(Math.trunc(v*digits)/digits).toFixed(this.precision):this.getValueInt())+this.suffix;
      if(this.parent!=null) invoke(this.parent,cb,'onChangeSliderValue','('+ref(SLIDER)+')V',this);
    }
    getValue(){return this.sliderValue*(this.maxValue-this.minValue)+this.minValue;}
    getValueInt(){return Math.round(this.getValue());}
    setValue(v){this.sliderValue=(v-this.minValue)/(this.maxValue-this.minValue);}
  }
  const constructors={},parents={};
  const bind=(n,C,parent,sigs)=>{
    Object.defineProperty(C.prototype,'$javaClass',{value:n});parents[n]=[parent];constructors[n]=sigs;
  };
  bind(EXT,Button,B,{['(III'+STR+')V']:a=>new Button(...a),['(IIIII'+STR+')V']:a=>new Button(...a)});
  bind(CHECK,Checkbox,B,{['(III'+STR+'Z)V']:a=>new Checkbox(...a)});
  bind(GLYPH,Glyph,EXT,{['(IIIII'+STR+STR+'F)V']:a=>new Glyph(...a)});
  const args='IIIII'+STR+STR+'DDDZZ';
  bind(SLIDER,Slider,EXT,{['('+args+')V']:a=>new Slider(...a),['('+args+ref(cb)+')V']:a=>new Slider(...a),
    ['(III'+STR+'DDD'+ref(cb)+')V']:([id,x,y,text,min,max,value,p])=>new Slider(id,x,y,150,20,text,'',min,max,value,true,true,p)});
  return {constructors,parents,types:[cb],fields:{[GUI]:{UNDO_CHAR:'\u21b6',RESET_CHAR:'\u2604',VALID:'\u2714',INVALID:'\u2715',colorCodes:colors.slice()}},
    statics:{[GUI]:{getColorCode(code,lighter) {
      const index='0123456789abcdef'.indexOf(typeof code==='number'?String.fromCharCode(code):code)+(lighter?0:16);
      if(index<0)throw new JavaThrowable('java.lang.ArrayIndexOutOfBoundsException'); return colors[index];
    },drawContinuousTexturedBox:boxOverload,drawTexturedModalRect:rect,drawGradientRect:gradient,drawHoveringText:tooltip}}};
}
module.exports={createConfigWidgets};
