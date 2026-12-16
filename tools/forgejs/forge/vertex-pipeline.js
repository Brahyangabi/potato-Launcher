'use strict';
const { JavaThrowable } = require('./java-lang');
const P = 'net.minecraftforge.client.model.pipeline.';
const C = P + 'IVertexConsumer', PRODUCER = P + 'IVertexProducer';
const FORMAT = 'net.minecraft.client.renderer.vertex.VertexFormat', ELEMENT = FORMAT + 'Element';
const TR = 'net.minecraftforge.common.model.TRSRTransformation';
const ref = name => 'L' + name.replace(/\./g, '/') + ';';
const metadata = { setQuadTint: '(I)V', setQuadOrientation: '(Lnet/minecraft/util/EnumFacing;)V',
  setApplyDiffuseLighting: '(Z)V', setTexture: '(Lnet/minecraft/client/renderer/texture/TextureAtlasSprite;)V' };
const floats = list => Object.assign(list, { $javaClass: '[F' });
function createVertexPipeline({ call, staticField }) {
  const parents = {}, constructors = {};
  const bind = (name, Ctor, signature, parent) => {
    name = P + name; Object.defineProperty(Ctor.prototype, '$javaClass', { value: name });
    constructors[name] = { [signature]: args => new Ctor(...args) }; parents[name] = [parent];
  };
  const send = (parent, name, desc, ...args) => call(parent, C, name, desc, args);
  class VertexTransformer {
    constructor(parent) { this.parent = parent; }
    getVertexFormat() { return send(this.parent, 'getVertexFormat', '()' + ref(FORMAT)); }
    put(index, data) { send(this.parent, 'put', '(I[F)V', index, data); }
  }
  for (const [name, desc] of Object.entries(metadata)) VertexTransformer.prototype[name] = function (value) {
    send(this.parent, name, desc, value);
  };
  class TransformerConsumer extends VertexTransformer {
    put(index, data) {
      const output = call(this, P + 'TransformerConsumer', 'transform', '(I[F)[F', [index,data]);
      super.put(index, output);
    }
  }
  class TRSRTransformer extends VertexTransformer {
    constructor(parent, transform) { super(parent); this.transform = transform; }
    put(index, values) {
      const format = this.getVertexFormat();
      const element = call(format, FORMAT, 'func_177348_c', '(I)' + ref(ELEMENT), [index]);
      const usage = call(element, ELEMENT, 'func_177375_c', '()' + ref(ELEMENT + '$EnumUsage'));
      const kind = call(usage, 'java.lang.Enum', 'name', '()Ljava/lang/String;');
      if (kind === 'POSITION' || kind === 'NORMAL') {
        const data = values.data ?? values, [x,y,z,w] = data;
        const position = kind === 'POSITION', vector = position ? { x,y,z,w } : { x,y,z };
        call(this.transform, TR, position ? 'transformPosition' : 'transformNormal', position ? '(Ljavax/vecmath/Vector4f;)V' : '(Ljavax/vecmath/Vector3f;)V', [vector]);
        data[0] = vector.x; data[1] = vector.y; data[2] = vector.z;
        if (position) data[3] = vector.w;
      }
      super.put(index, values);
    }
  }
  class QuadGatheringTransformer {
    constructor() { this.parent = null; this.format = null; this.vertices = 0; this.dataLength = null; this.quadData = null; }
    setParent(parent) { this.parent = parent; }
    setVertexFormat(format) {
      this.format = format;
      const count = call(format, FORMAT, 'func_177345_h', '()I');
      this.dataLength = Object.assign(Array(count).fill(0), { $javaClass: '[B' });
      this.quadData = Object.assign(Array.from({ length: count }, () => Object.assign(
        Array.from({ length: 4 }, () => floats([0,0,0,0])), { $javaClass: '[[F' })), { $javaClass: '[[[F' });
    }
    getVertexFormat() { return this.format; }
    put(index, values) {
      const input = values.data ?? values, output = this.quadData[index]?.[this.vertices];
      if (!output || input.length > output.length) throw new JavaThrowable('java.lang.ArrayIndexOutOfBoundsException');
      for (let i = 0; i < input.length; i++) output[i] = input[i];
      if (this.vertices === 0) this.dataLength[index] = input.length;
      if (index === this.quadData.length - 1 && ++this.vertices === 4) {
        this.vertices = 0;
        call(this, P + 'QuadGatheringTransformer', 'processQuad', '()V');
      }
    }
  }
  bind('VertexTransformer', VertexTransformer, '(' + ref(C) + ')V', C);
  bind('TransformerConsumer', TransformerConsumer, '(' + ref(C) + ')V', C);
  bind('TRSRTransformer', TRSRTransformer, '(' + ref(C) + ref(TR) + ')V', P + 'VertexTransformer');
  bind('QuadGatheringTransformer', QuadGatheringTransformer, '()V', C);
  const FACE='net.minecraft.util.EnumFacing', BUFFER='net.minecraft.client.renderer.BufferBuilder';
  const light=P+'LightUtil';
  const callElement=(e,name,d)=>call(e,ELEMENT,name,d);
  const enumName=e=>call(e,'java.lang.Enum','name','()Ljava/lang/String;');
  const usage=e=>callElement(e,'func_177375_c','()'+ref(ELEMENT+'$EnumUsage'));
  const element=(format,i)=>call(format,FORMAT,'func_177348_c','(I)'+ref(ELEMENT),[i]);
  const count=format=>call(format,FORMAT,'func_177345_h','()I');
  const stride=format=>call(format,FORMAT,'func_177338_f','()I');
  const binary=new DataView(new ArrayBuffer(4));
  const words=v=>v.data??v, typedInt=a=>Object.assign(a,{$javaClass:'[I'});
  function layout(format,vertex,index) {
    const entry=element(format,index), owner=ELEMENT+'$EnumType';
    const type=callElement(entry,'func_177367_b','()'+ref(owner));
    return { type:enumName(type), size:call(type,owner,'func_177395_a','()I'), count:callElement(entry,'func_177370_d','()I'),
      offset:vertex*stride(format)+call(format,FORMAT,'func_181720_d','(I)I',[index]) };
  }
  const valueMask=size=>2**(size*8)-1;
  function unpack(input,output,format,vertex,index) {
    const info=layout(format,vertex,index), source=words(input), dest=words(output);
    const {type,size}=info, mask=valueMask(size);
    for(let i=0;i<Math.min(4,dest.length);i++) {
      if(i>=info.count) { dest[i]=0; continue; }
      let raw=0;
      for(let b=0;b<size;b++) {
        const offset=info.offset+i*size+b;
        raw|=((source[offset>>2]>>>((offset&3)*8))&255)<<(b*8);
      }
      if(type==='FLOAT') { binary.setInt32(0,raw); dest[i]=binary.getFloat32(0); }
      else if(type[0]==='U') dest[i]=Math.fround((raw>>>0)/mask);
      else if(type==='INT') dest[i]=Math.fround((raw>>>0)/Math.floor(mask/2));
      else { const bits=32-size*8; dest[i]=Math.fround((raw<<bits>>bits)/Math.floor(mask/2)); }
    }
  }
  function pack(input,output,format,vertex,index) {
    const info=layout(format,vertex,index), source=words(input), dest=words(output);
    const {type,size}=info, mask=valueMask(size);
    for(let i=0;i<Math.min(4,info.count);i++) {
      const value=source[i]??0;
      let raw;
      if(type==='FLOAT') { binary.setFloat32(0,value); raw=binary.getInt32(0); }
      else raw=Math.round(value*(type[0]==='U'?mask:Math.floor(mask/2)));
      for(let b=0;b<size;b++) {
        const offset=info.offset+i*size+b, shift=(offset&3)*8, word=offset>>2;
        dest[word]=(dest[word]&~(255<<shift))|(((raw>>>(b*8))&255)<<shift);
      }
    }
  }
  function mapFormats(expected,source) {
    const entries=Array.from({length:count(source)},(_,i)=>element(source,i));
    const idx=e=>callElement(e,'func_177369_e','()I');
    return typedInt(Array.from({length:count(expected)},(_,i)=> {
      const from=element(expected,i), at=entries.findIndex(entry=>usage(entry)===usage(from)&&idx(entry)===idx(from));
      return at<0?entries.length:at;
    }));
  }
  function putBakedQuad(consumer,quad) {
    const quadClass='net.minecraft.client.renderer.block.model.BakedQuad';
    const get=(name,desc)=>call(quad,quadClass,name,desc);
    send(consumer,'setTexture',metadata.setTexture,get('func_187508_a','()Lnet/minecraft/client/renderer/texture/TextureAtlasSprite;'));
    send(consumer,'setQuadOrientation',metadata.setQuadOrientation,get('func_178210_d','()'+ref(FACE)));
    if(get('func_178212_b','()Z')) send(consumer,'setQuadTint',metadata.setQuadTint,get('func_178211_c','()I'));
    send(consumer,'setApplyDiffuseLighting',metadata.setApplyDiffuseLighting,get('shouldApplyDiffuseLighting','()Z'));
    const expected=send(consumer,'getVertexFormat','()'+ref(FORMAT)), source=get('getFormat','()'+ref(FORMAT));
    const indices=mapFormats(expected,source), packed=get('func_178209_a','()[I'), sourceCount=count(source);
    for(let vertex=0;vertex<4;vertex++) for(let i=0;i<indices.length;i++) {
      const data=floats(indices[i]===sourceCount?[]:[0,0,0,0]);
      if(data.length) unpack(packed,data,source,vertex,indices[i]);
      send(consumer,'put','(I[F)V',i,data);
    }
  }
  class BufferConsumer {
    constructor(buffer=null) { this.vertex=0; this.offset=[0,0,0]; if(buffer) this.setBuffer(buffer); }
    getVertexFormat() { return call(this.renderer,BUFFER,'func_178973_g','()'+ref(FORMAT)); }
    setBuffer(renderer) { this.renderer=renderer; const size=stride(this.getVertexFormat()); if(this.quadData?.length!==size) this.quadData=typedInt(Array(size).fill(0)); }
    setOffset(pos) { this.offset=['func_177958_n','func_177956_o','func_177952_p'].map(name=>call(pos,'net.minecraft.util.math.BlockPos',name,'()I')); }
    put(index,values) {
      const format=this.getVertexFormat();
      if(enumName(usage(element(format,index)))==='COLOR' && call(this.renderer,BUFFER,'isColorDisabled','()Z')) values=floats([1,1,1,1]);
      pack(values,this.quadData,format,this.vertex,index);
      if(index===count(format)-1 && ++this.vertex===4) {
        call(this.renderer,BUFFER,'func_178981_a','([I)V',[this.quadData]);
        call(this.renderer,BUFFER,'func_178987_a','(DDD)V',this.offset); this.vertex=0;
      }
    }
  }
  for(const name of Object.keys(metadata)) BufferConsumer.prototype[name]=function () {};
  bind('VertexBufferConsumer',BufferConsumer,'()V',C);
  constructors[P+'VertexBufferConsumer']['('+ref(BUFFER)+')V']=([buffer])=>new BufferConsumer(buffer);
  const statics={ [light]:{ pack,unpack,mapFormats,putBakedQuad,
    diffuseLight(x,y,z) {
      if(y===undefined) return Math.fround({DOWN:0.5,UP:1,NORTH:0.8,SOUTH:0.8,WEST:0.6,EAST:0.6}[enumName(x)]);
      return Math.fround(Math.min(x*x*.6+y*y*(3+y)/4+z*z*.8,1));
    },
    toSide(x,y,z) {
      const side=Math.abs(x)>Math.abs(y)&&Math.abs(x)>Math.abs(z)?x<0?'WEST':'EAST':Math.abs(y)>=Math.abs(x)&&Math.abs(y)>Math.abs(z)?y<0?'DOWN':'UP':z<0?'NORTH':'SOUTH';
      return staticField(FACE,side,ref(FACE));
    }
  } };
  return { parents, constructors, statics, types: [C, PRODUCER] };
}
module.exports = { createVertexPipeline };
