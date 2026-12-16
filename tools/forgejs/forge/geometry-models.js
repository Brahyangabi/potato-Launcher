'use strict';
const str=(location)=>{const s=String(location).split('#')[0],p=s.indexOf(':');return p<0?['minecraft',s]:[s.slice(0,p),s.slice(p+1)];};
const resource=(base,path)=>{const [namespace,file]=str(base);return path.includes(':')?path:namespace+':'+file.slice(0,file.lastIndexOf('/')+1)+path;};
class ResourceModelLoader {
  constructor(suffix,read,parse){Object.assign(this,{suffix,read,parse,domains:new Set(),manager:null});}
  addDomain(domain){this.domains.add(domain.toLowerCase());}
  onResourceManagerReload(manager){this.manager=manager;}
  accepts(location){const [namespace,file]=str(location);return this.domains.has(namespace)&&file.endsWith(this.suffix);}
  async loadModel(location){
    const [domain,file]=str(location);let at=domain+':'+file,content;
    try{content=await this.manager[this.read](at);}catch(e){
      const alt=/^models\/(block|item)\/(.+)$/.exec(file);if(e?.code!=='ENOENT'||!alt)throw e;
      at=domain+':models/'+(alt[1]==='block'?'item':'block')+'/'+alt[2];content=await this.manager[this.read](at);
    }
    return this.parse(content,at,this.manager);
  }
}
function records(text){return text.replace(/\\\r?\n/g,' ').split(/\r?\n/).map(line=>/^\s*map_Kd\s+#\S/.test(line)?line.trim():line.replace(/\s+#.*$/,'').trim()).filter(line=>line&&!line.startsWith('#')).map(line=>line.split(/\s+/));}
function materialLibrary(text,location){
  const out=new Map();let material;
  for(const [kind,...args] of records(text)){
    if(kind==='newmtl'){material={color:[1,1,1,1],texture:null};out.set(args.join(' '),material);}
    else if(material&&kind==='Kd')material.color.splice(0,3,...args.slice(0,3).map(Number));
    else if(material&&kind==='d')material.color[3]=Number(args[0]);
    else if(material&&kind==='Tr')material.color[3]=1-Number(args[0]);
    else if(material&&kind==='map_Kd'){const texture=args.at(-1);material.texture=texture?.startsWith('#')?texture:texture?.includes(':')?texture:`${str(location)[0]}:${texture?.replace(/\.png$/i,'')}`;}
  }
  return out;
}
async function parseOBJ(text,location,manager){
  const positions=[],uv=[],normals=[],faces=[],materials=new Map();let groups=['default'],name=null;
  const resolve=(index,data,optional)=>{if(!index&&optional)return null;const n=Number(index),i=n<0?data.length+n:n-1;if(!Number.isInteger(n)||n===0||!data[i])throw new Error('Invalid OBJ index: '+index);return data[i];};
  const vector=(args,n)=>{const values=args.slice(0,n).map(Number);if(values.length<n||values.some(v=>!Number.isFinite(v)))throw new Error('Invalid OBJ vector');return values;};
  for(const [kind,...args] of records(text))switch(kind){
    case 'v':positions.push(vector(args,3));break;
    case 'vt':uv.push(vector(args,2));break;
    case 'vn':normals.push(vector(args,3));break;
    case 'g':case 'o':groups=args.length?args:['default'];break;
    case 'mtllib':for(const name of args){const path=resource(location,name);for(const [k,v] of materialLibrary(await manager.readText(path),path))materials.set(k,v);}break;
    case 'usemtl':name=args.join(' ');break;
    case 'f':{
      if(args.length<3)throw new Error('OBJ face has fewer than three vertices');
      const vertices=args.map(spec=>{const [v,t,n]=spec.split('/');return {position:resolve(v,positions),uv:resolve(t,uv,true),normal:resolve(n,normals,true)};});
      if(vertices.length<=4)faces.push({vertices,material:name,groups});
      else for(let i=2;i<vertices.length;i++)faces.push({vertices:[vertices[0],vertices[i-1],vertices[i]],material:name,groups});
      break;
    }
  }
  return new OBJModel(location,faces,materials);
}
class OBJModel {
  constructor(location,faces,materials,options={}){Object.assign(this,{location,faces,materials,options});}
  getTextures(){return [...new Set([...this.materials.values()].map(m=>m.texture).filter(Boolean))];}
  getMatLib(){return new Map(this.materials);}
  process(custom){const options={...this.options};for(const name of ['flip-v','ambient','diffuse','detectCullableFaces'])if(custom.has(name))options[name]=JSON.parse(custom.get(name));return new OBJModel(this.location,this.faces,this.materials,options);}
  retexture(textures){return new OBJModel(this.location,this.faces,new Map([...this.materials].map(([name,m])=>[name,{...m,texture:textures.get(name)??textures.get(m.texture?.replace(/^#/,''))??m.texture}])),this.options);}
  bake(state,format,texture,host){
    const quads=[];
    for(const face of this.faces){
      if(state?.visible&&!face.groups.some(group=>state.visible(group)))continue;
      const material=this.materials.get(face.material),sprite=texture(material?.texture??'minecraft:missingno');
      const vertices=face.vertices.map(v=>({...v,uv:v.uv?[v.uv[0],this.options['flip-v']?1-v.uv[1]:v.uv[1]]:null}));
      if(vertices.length===3)vertices.push(vertices[2]);
      quads.push(host.quad({format,vertices,sprite,color:material?.color??[1,1,1,1],state,options:this.options}));
    }
    return {getQuads:(_state,side)=>quads.filter(quad=>(quad.cullFace??null)===(side??null)),getParticleTexture:()=>texture(this.getTextures()[0]??'minecraft:missingno')};
  }
}
class OBJLoader extends ResourceModelLoader {constructor(){super('.obj','readText',parseOBJ);}}
class B3DReader {
  constructor(input){this.bytes=input instanceof Uint8Array?input:Uint8Array.from(input);this.view=new DataView(this.bytes.buffer,this.bytes.byteOffset,this.bytes.byteLength);this.pos=0;this.end=this.bytes.length;}
  take(n){if(n<0||this.pos+n>this.end)throw new RangeError('Truncated B3D chunk');const at=this.pos;this.pos+=n;return at;}
  int(){return this.view.getInt32(this.take(4),true);}float(){return this.view.getFloat32(this.take(4),true);}
  vector(n){return Array.from({length:n},()=>this.float());}
  quat(){const [w,x,y,z]=this.vector(4);return [x,y,z,w];}
  string(){const start=this.pos;while(this.bytes[this.take(1)]){}return new TextDecoder().decode(this.bytes.subarray(start,this.pos-1));}
  children(callback){while(this.pos<this.end)this.chunk(callback);}
  chunk(callback){
    const at=this.take(4),type=String.fromCharCode(...this.bytes.subarray(at,at+4)),size=this.int(),old=this.end;
    if(size<0||size>old-this.pos)throw new RangeError('Invalid B3D chunk size for '+type);
    this.end=this.pos+size;
    try{return callback(type);}finally{this.pos=this.end;this.end=old;}
  }
}
class B3DModel {
  constructor(textures,brushes,root,meshes){Object.assign(this,{textures,brushes,root,meshes});}
  getTextures(){return this.textures.slice();}getBrushes(){return this.brushes.slice();}getRoot(){return this.root;}getMeshes(){return new Map(this.meshes);}
  static parse(input){
    const r=new B3DReader(input),textures=[],brushes=[],meshes=new Map();let root=null;
    const at=(list,index)=>{if(index===-1)return null;if(index<0||index>=list.length)throw new Error('Invalid B3D reference: '+index);return list[index];};
    function node(depth){
      if(depth>128)throw new Error('Too many nested B3D nodes');
      const n={name:r.string(),position:r.vector(3),scale:r.vector(3),rotation:r.quat(),children:[],keys:new Map(),animation:null};
      r.children(type=>{
        if(type==='NODE')n.children.push(node(depth+1));
        if(type==='ANIM')n.animation={flags:r.int(),frames:r.int(),fps:r.float()};
        if(type==='KEYS'){const flags=r.int();while(r.pos<r.end){const frame=r.int(),key=n.keys.get(frame)??{};
          if(flags&1)key.position=r.vector(3);if(flags&2)key.scale=r.vector(3);if(flags&4)key.rotation=r.quat();n.keys.set(frame,key);}}
        if(type==='BONE'){n.weights=new Map();while(r.pos<r.end)n.weights.set(r.int(),r.float());}
        if(type==='MESH'){
          n.mesh={brush:at(brushes,r.int()),vertices:[],faces:[]};meshes.set(n.name,n);
          r.children(type=>{
            if(type==='VRTS'){
              const flags=r.int(),sets=r.int(),width=r.int();if(sets<0||sets>16||width<0||width>4)throw new Error('Invalid B3D texture coordinate layout');
              while(r.pos<r.end)n.mesh.vertices.push({position:r.vector(3),normal:flags&1?r.vector(3):null,color:flags&2?r.vector(4):null,uv:Array.from({length:sets},()=>r.vector(width))});
            }
            if(type==='TRIS'){const brush=at(brushes,r.int());while(r.pos<r.end)n.mesh.faces.push({brush,vertices:[at(n.mesh.vertices,r.int()),at(n.mesh.vertices,r.int()),at(n.mesh.vertices,r.int())]});}
          });
        }
      });return n;
    }
    r.chunk(type=>{
      if(type!=='BB3D')throw new Error('Expected BB3D header');const version=r.int();if(version<0||version>=200)throw new Error('Unsupported BB3D version: '+version);
      r.children(type=>{
        if(type==='TEXS')while(r.pos<r.end)textures.push({path:r.string(),flags:r.int(),blend:r.int(),position:r.vector(2),scale:r.vector(2),rotation:r.float()});
        if(type==='BRUS'){const count=r.int();if(count<0||count>64)throw new Error('Invalid BB3D brush texture count');while(r.pos<r.end)brushes.push({name:r.string(),color:r.vector(4),shininess:r.float(),blend:r.int(),fx:r.int(),textures:Array.from({length:count},()=>at(textures,r.int()))});}
        if(type==='NODE')root=node(0);
      });
    });
    if(!root)throw new Error('No root node in BB3D model');return new B3DModel(textures,brushes,root,meshes);
  }
}
class B3DLoader extends ResourceModelLoader {constructor(){super('.b3d','readBytes',bytes=>B3DModel.parse(bytes));}}
class B3DClip {
  constructor(host){this.host=host;}
  apply(joint){
    const h=this.host,node=joint?.node;
    if(!node)return {apply:()=>h.identity()};
    const transform=key=>h.transform(key?.position??node.position,key?.rotation??node.rotation,key?.scale??node.scale);
    return {apply(time){const start=Math.max(1,Math.floor(time)),end=Math.min(start+1,Math.ceil(time)),progress=time-Math.floor(time);
      const a=node.keys.get(start),b=node.keys.get(end);if(!a)return transform(b);if(!b||progress<1e-5)return transform(a);return h.slerp(transform(a),transform(b),progress);}};
  }
  pastEvents(){return [];}
}
module.exports={OBJLoader,OBJModel,B3DLoader,B3DModel,B3DClip,parseOBJ};
