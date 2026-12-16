'use strict';
const directions=new Map([['DOWN',[0,-1,0]],['UP',[0,1,0]],['NORTH',[0,0,-1]],['SOUTH',[0,0,1]],['WEST',[-1,0,0]],['EAST',[1,0,0]]]);
const offset=(pos,[x,y,z])=>({x:pos.x+x,y:pos.y+y,z:pos.z+z});
const grid=(n,fn)=>Array.from({length:n},(_,x)=>Array.from({length:n},(_,y)=>Array.from({length:n},(_,z)=>fn(x,y,z))));
const toLight=n=>n*32/65535,clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
const lights=packed=>[(packed>>>4)&15,(packed>>>20)&15];
const add=(x,y)=>x.map((n,i)=>n+y[i]);
class BlockInfo {
  constructor(colors){this.colors=colors;this.reset();}
  reset(){this.world=null;this.state=null;this.pos=null;this.tint=null;this.shift=[0,0,0];}
  setWorld(w){this.world=w;this.tint=null;}setState(s){this.state=s;this.tint=null;}setBlockPos(p){this.pos=p;this.tint=null;}
  getColorMultiplier(tint){if(tint!==this.tint){this.color=this.colors(this.state,this.world,this.pos,tint);this.tint=tint;}return this.color;}
  updateShift(){const v=this.state.getOffset?.(this.world,this.pos);this.shift=v?[v.x,v.y,v.z]:[0,0,0];}
  updateFlatLighting(){
    this.full=this.state.isFullCube();const sample=p=>this.state.getPackedLightmapCoords(this.world,p);
    this.packed=new Map([[null,sample(this.pos)],...[...directions].map(([side,v])=>[side,sample(offset(this.pos,v))])]);
  }
  updateLightMatrix(){
    const w=this.world,p=this.pos;
    const cells=grid(3,(x,y,z)=>{const at=offset(p,[x-1,y-1,z-1]),s=w.getBlockState(at);return {light:lights(s.getPackedLightmapCoords(w,at)),clear:s.getLightOpacity(w,at)<15,ao:s.getAmbientOcclusionLightValue()};});
    this.updateSampleMatrix(cells, side => this.state.doesSideBlockRendering(w, p, side));
  }
  updateSampleMatrix(cells, blocksSide) {
    const get=([x,y,z])=>cells[x][y][z];
    for(const [side,v] of directions)if(!blocksSide(side)){
      const sample=get(add(v,[1,1,1]));sample.light=sample.light.map((n,i)=>Math.max(n,cells[1][1][1].light[i]-1));
    }
    this.ao=grid(3,(x,y,z)=>cells[x][y][z].ao);
    this.smooth=[0,1,2].map(axis=>grid(2,(x,y,z)=>{
      const corner=[x*2,y*2,z*2],face=[1,1,1],a=face.slice(),b=face.slice();
      face[axis]=a[axis]=b[axis]=corner[axis];a[(axis+1)%3]=corner[(axis+1)%3];b[(axis+2)%3]=corner[(axis+2)%3];
      const c=get(face),s1=get(a),s2=get(b),s3=s1.clear||s2.clear?get(corner):c;
      return [0,1].map(i=>{let [v,one,two,three]=[c,s1,s2,s3].map(cell=>cell.light[i]);
        if(!v&&!c.clear)v=Math.max(0,Math.max(one,two)-1);if(!one&&!s1.clear)one=Math.max(0,v-1);if(!two&&!s2.clear)two=Math.max(0,v-1);
        if(!three&&!s3.clear)three=Math.max(0,Math.max(one,two)-1);return toLight((v+one+two+three)/4);});
    }));
  }
}
function faceNormal(points){const [a,b,c,d]=points, [x,y,z]=c.map((n,i)=>n-a[i]),[u,v,w]=d.map((n,i)=>n-b[i]);
  const out=[y*w-z*v,z*u-x*w,x*v-y*u];const length=Math.hypot(...out);return length?out.map(n=>n/length):[0,1,0];}
// Native BLOCK quads start each vertex with three IEEE-754 position words.
function quadPoints(words) {
  if (!words || words.length % 4 || words.length < 12) return null;
  const stride = words.length / 4, bits = new DataView(new ArrayBuffer(4));
  const points = Array.from({ length: 4 }, (_, v) => Array.from({ length: 3 }, (_, axis) => {
    bits.setInt32(0, words[v * stride + axis]);
    return bits.getFloat32(0);
  }));
  return points.flat().every(Number.isFinite) ? points : null;
}
function flatQuadBrightness(words, full, packed) {
  const points = quadPoints(words);
  if (!points) return null;
  const normal = faceNormal(points);
  return points.map(point => packed.get(flatLightSide(full, normal, point.map((v, i) => v - .5 + normal[i] * .5))));
}
function flatLightSide(full, normal, point) {
  for (const [name, direction] of directions) {
    const axis = direction.findIndex(n => n);
    if ((full || direction[axis] * point[axis] > .99) && direction[axis] * normal[axis] > .95) return name;
  }
  return null;
}
const attr=(format,usage,index=0)=>format.findIndex(a=>a.usage===usage&&a.index===index);
class VertexLighterFlat {
  constructor(colors){this.blockInfo=new BlockInfo(colors);this.rows=[];this.row=[];this.tint=-1;this.diffuse=true;}
  setParent(parent){this.parent=parent;this.out=parent.getVertexFormat();this.format=attr(this.out,'NORMAL')<0?[...this.out,{usage:'NORMAL',index:0,type:'FLOAT',count:4}]:this.out;
    this.indices=['POSITION','NORMAL','COLOR'].map(usage=>attr(this.format,usage)).concat(attr(this.format,'UV',1));if(this.indices.includes(-1))throw new Error('Vertex lighter requires position, color and lightmap');}
  getVertexFormat(){return this.format;}setQuadTint(v){this.tint=v;}setQuadOrientation(v){this.face=v;}setTexture(v){this.texture=v;}setApplyDiffuseLighting(v){this.diffuse=v;}
  setWorld(w){this.blockInfo.setWorld(w);}setState(s){this.blockInfo.setState(s);}setBlockPos(p){this.blockInfo.setBlockPos(p);}
  updateBlockInfo(){this.blockInfo.updateShift();this.blockInfo.updateFlatLighting();}
  resetBlockInfo(){this.blockInfo.reset();this.rows=[];this.row=[];}
  put(index,data){if(index!==this.row.length)throw new Error('Unexpected lighter vertex element');this.row.push(Array.from(data));
    if(this.row.length===this.format.length){this.rows.push(this.row);this.row=[];if(this.rows.length===4){const rows=this.rows;this.rows=[];this.processQuad(rows);}}}
  lightmap(normal,point){
    return lights(this.blockInfo.packed.get(flatLightSide(this.blockInfo.full, normal, point))).map(toLight);
  }
  ao(){return 1;}
  processQuad(rows){
    const info=this.blockInfo,[p,n,c,l]=this.indices,normal=faceNormal(rows.map(row=>row[p].slice(0,3))),tint=this.tint===-1?0xffffff:info.getColorMultiplier(this.tint),colors=[tint>>>16&255,tint>>>8&255,tint&255];
    this.parent.setQuadTint?.(this.tint);this.parent.setQuadOrientation?.(this.face);this.parent.setApplyDiffuseLighting?.(false);this.parent.setTexture?.(this.texture);
    for(const row of rows){
      const position=row[p].slice(),supplied=row[n];const axis=supplied.length>=3&&!supplied.slice(0,3).every(v=>v===-1)?supplied.slice(0,3):normal;
      for(let i=0;i<3;i++)position[i]+=info.shift[i];const point=axis.map((v,i)=>position[i]-.5+v*.5);
      const light=this.lightmap(axis,point).map((value,i)=>row[l].length>1?Math.max(value,row[l][i]):value);
      const diffuse=this.diffuse?Math.min(1,axis[0]**2*.6+axis[1]**2*((3+axis[1])/4)+axis[2]**2*.8):1,ao=this.ao(point);
      const color=colors.map((value,i)=>(row[c][i]??1)*value/255*diffuse*ao).concat(row[c][3]??1);
      for(let i=0;i<this.out.length;i++)this.parent.put(i,i===p?position:i===n?axis.concat(0):i===c?color:i===l?light:row[i]);
    }
    this.tint=-1;
  }
}
class VertexLighterSmoothAo extends VertexLighterFlat {
  updateBlockInfo(){this.blockInfo.updateShift();this.blockInfo.updateLightMatrix();}
  ao(point){
    const index=point.map(v=>v<0?0:1),p=point.map(v=>v<0?v+1:v);let value=0;
    for(let x=0;x<2;x++)for(let y=0;y<2;y++)for(let z=0;z<2;z++){
      const bits=[x,y,z];value+=this.blockInfo.ao[index[0]+x][index[1]+y][index[2]+z]*bits.reduce((n,k,i)=>n*(k?p[i]:1-p[i]),1);
    }return clamp(value,0,1);
  }
  lightmap(_normal,point){
    const q=point.map(v=>v*2),length=q.reduce((n,v)=>n+v*v,0),rescale=(scale,idx=[0,1,2])=>idx.forEach(i=>{q[i]*=scale;});
    if(length>5.98)rescale(Math.sqrt(5.98/length));
    let abs=q.map(Math.abs);const e=.0001;
    for(let i=0;i<3;i++)if(abs[i]>2-e&&abs[(i+1)%3]<=1+e&&abs[(i+2)%3]<=1+e){q[i]=Math.sign(q[i])*(2-e);break;}
    abs=q.map(Math.abs);let limited=false;
    for(let i=0;i<3;i++){const a=(i+1)%3,b=(i+2)%3,sum=abs[a]+abs[b];if(abs[i]<=1+e&&sum>3-e){rescale((3-e)/sum,[a,b]);limited=true;break;}}
    const sum=abs.reduce((a,b)=>a+b,0);if(!limited&&sum>4-e)rescale((4-e)/sum);
    let total=0;const light=[0,0];
    for(let x=0;x<2;x++)for(let y=0;y<2;y++)for(let z=0;z<2;z++){
      const v=q.map((n,i)=>n*(1-[x,y,z][i]*2)),sum=v.reduce((a,b)=>a+b,0);
      for(let i=0;i<3;i++){
        const a=(i+1)%3,b=(i+2)%3,weight=(sum+v[i]+6)/((sum+4)*(sum-v[a]+3)*(sum-v[b]+3)*(v[i]+2));
        total+=weight;const sample=this.blockInfo.smooth[i][x][y][z];light[0]+=weight*sample[0];light[1]+=weight*sample[1];
      }
    }
    return light.map(v=>clamp(v/total,0,toLight(15)));
  }
}
// The native adapter supplies the same 3x3x3 sample grid as BlockInfo.
// Native rendering applies the resulting shade to its usual tint and vertex colors.
function nativeSmoothLighting(samples, blocksSide) {
  if (samples.length !== 27 || !samples.every(s => Number.isInteger(s.packed) && Number.isFinite(s.opacity))) return null;
  const lighter = new VertexLighterSmoothAo();
  const cells = grid(3, (x, y, z) => {
    const sample = samples[x * 9 + y * 3 + z];
    return { light: lights(sample.packed), clear: sample.opacity < 15, ao: sample.ao ?? 1 };
  });
  lighter.blockInfo.updateSampleMatrix(cells, () => blocksSide);
  const hasShade = samples.every(sample => Number.isFinite(sample.ao));
  return words => {
    const points = quadPoints(words);
    if (!points) return null;
    const normal = faceNormal(points);
    const positions = points.map(point => point.map((v, i) => v - .5 + normal[i] * .5));
    const light = positions.map(point => {
      const uv = lighter.lightmap(normal, point);
      if (!uv.every(Number.isFinite)) return undefined;
      return (Math.round(uv[1] * 65535 / 2) << 16) | Math.round(uv[0] * 65535 / 2);
    });
    const shade = hasShade ? positions.map(point => lighter.ao(point)) : null;
    return { light, shade };

  };
}
function nativeSmoothLightmap(samples, blocksSide) {
  const calculate = nativeSmoothLighting(samples, blocksSide);
  return calculate && (words => calculate(words)?.light ?? null);
}
class ForgeBlockModelRenderer {
  constructor(host){this.host=host;this.flat=new VertexLighterFlat(host.color);this.smooth=new VertexLighterSmoothAo(host.color);}
  renderModelFlat(...args){return this.render(this.flat,...args);}renderModelSmooth(...args){return this.render(this.smooth,...args);}
  render(lighter,world,model,state,pos,buffer,checkSides,random){
    lighter.setParent(this.host.consumer(buffer,pos));lighter.setWorld(world);lighter.setState(state);lighter.setBlockPos(pos);
    let emitted=false;
    try{
      for(const side of [null,...directions.keys()]){
        if(side!=null&&checkSides&&!state.shouldSideBeRendered(world,pos,side))continue;
        for(const quad of model.getQuads(state,side,random)){if(!emitted){lighter.updateBlockInfo();emitted=true;}quad.pipe(lighter);}
      }
      return emitted;
    }finally{lighter.resetBlockInfo();}
  }
}
module.exports={flatQuadBrightness,nativeSmoothLightmap,nativeSmoothLighting,BlockInfo,VertexLighterFlat,VertexLighterSmoothAo,ForgeBlockModelRenderer};
