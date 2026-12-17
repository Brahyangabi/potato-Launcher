'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {compat}=require('../tools/forgejs/bytes');
const {parse}=require('../tools/mod2efi/lib/classfile');
const t=require('../tools/forgejs/jvm/forge-transformers');
const l=require('../tools/forgejs/forge/launch-lifecycle');
const r=require('../tools/forgejs/forge/client-render-services');
const b=require('../tools/forgejs/forge/block-lighting');
const {owner,desc,container,baseState}=require('./fixtures/coremod-block-state');

test('client and server launch prepare exclusions, coremods and ordered tweakers',()=>{
  for(const [Tweaker,side,target] of [[l.FMLTweaker,'CLIENT','net.minecraft.client.main.Main'],[l.FMLServerTweaker,'SERVER','net.minecraft.server.MinecraftServer']]){
    const trace=[],blackboard=new Map(),host={blackboard,properties:new Map(),setupLibraries:dir=>trace.push(dir),handleCoremods:()=>trace.push('coremods'),injectTransformers:()=>trace.push('inject'),
      accessTransformers:()=>['test.Access'],injectLoaderData:data=>trace.push(data[6]),initializeLoader:()=>trace.push('initialized'),injectCoremodTweaks:()=>trace.push('queued'),sortTweaks:()=>trace.push('sorted')};
    const loader={addClassLoaderExclusion:n=>trace.push(n),addTransformerExclusion:n=>trace.push(n),registerTransformer:n=>trace.push(n)};
    const tweak=new Tweaker(host);tweak.acceptOptions(['standalone','--mods','test.jar','--demo=true'],'game','assets','profile');tweak.injectIntoClassLoader(loader);
    assert.equal(tweak.handler.side,side);assert.equal(tweak.getLaunchTarget(),target);assert.deepEqual(trace.slice(-3),['game','coremods','inject']);
    assert.equal(tweak.getLaunchArguments().includes('--mods'),side==='SERVER');
    const deobf=new l.FMLDeobfTweaker(host,tweak.handler.injection);deobf.injectIntoClassLoader(loader);assert.match(trace.at(-9),/DeobfuscationTransformer$/);assert.equal(trace.at(-8),'test.Access');assert.deepEqual(trace.slice(-2),['game','initialized']);
    const sorting=new l.FMLInjectionAndSortingTweaker(host);sorting.acceptOptions();sorting.acceptOptions();assert.equal(blackboard.get('TweakClasses').length,1);new l.TerminalTweaker().injectIntoClassLoader(loader);assert.match(trace.at(-1),/TerminalTransformer$/);
  }
  assert.deepEqual(l.serverLaunch(['nogui'],{launch:a=>a}).slice(-1),['nogui']);assert.equal(new l.FMLCorePlugin().getASMTransformerClass().length,4);
});
test('access rules and manifest rules rewrite classfile flags and keep bytecode intact',()=>{
  const access=new t.ModAccessTransformer(),rules=`public+f ${owner} createState${desc}\npublic ${owner}`;
  access.addJar('test.jar',new Map([['META-INF/MANIFEST.MF',Buffer.from('Manifest-Version: 1.0\r\nFMLAT: test.cfg\r\n\r\n')],['META-INF/test.cfg',Buffer.from(rules)]]));
  const before=parse(container),after=parse(compat(access.transform(owner,owner,container)));
  assert.equal(after.methods[0].access&23,17);assert.equal(before.methods[0].access&23,4);assert.deepEqual(after.methods[0].insns,before.methods[0].insns);
  const patch=new t.PatchingTransformer({applyPatch:(raw,mapped,bytes)=>[raw,mapped,bytes]});assert.deepEqual(patch.transform('a',owner,container),['a',owner,container]);
  assert.throws(()=>new t.ASMTransformerWrapper('plugin','transformer',()=>{throw Error('bad');}).transform('',owner,container),/plugin.*transformer.*bad/);
  assert.equal(new t.SideTransformer('CLIENT').transform(owner,owner,baseState),baseState);
});
test('block renderer samples lighting once, respects culled faces and applies tint/AO',()=>{
  const format=['POSITION','COLOR','UV','NORMAL'].map(usage=>({usage,index:usage==='UV'?1:0}));
  const rows=[],consumer={getVertexFormat:()=>format,put:(i,data)=>rows.push([i,data])};
  const state={isFullCube:()=>true,getOffset:()=>({x:.125,y:0,z:0}),getPackedLightmapCoords:(_w,p)=>((p.y?12:8)<<20)|(4<<4),getLightOpacity:()=>0,getAmbientOcclusionLightValue:()=>.5,doesSideBlockRendering:()=>false,shouldSideBeRendered:(_w,_p,side)=>side==='UP'};
  const world={getBlockState:()=>state},pos={x:0,y:0,z:0},quad={pipe(lighter){lighter.setQuadTint(0);for(const [x,z] of [[0,0],[0,1],[1,1],[1,0]])[[x,1,z],[1,1,1,1],[0,0],[0,1,0]].forEach((d,i)=>lighter.put(i,d));}};
  const renderer=new b.ForgeBlockModelRenderer({consumer:()=>consumer,color:()=>0xff8000}),model={getQuads:(_s,side)=>side?[quad]:[]};
  assert.equal(renderer.renderModelFlat(world,model,state,pos,null,true,1),true);assert.deepEqual(rows[0][1],[.125,1,0]);assert.deepEqual(rows[2][1],[4*32/65535,12*32/65535]);assert.equal(rows.length,16);
  rows.length=0;assert.equal(renderer.renderModelSmooth(world,model,state,pos,null,true,1),true);assert.deepEqual(rows[1][1],[.5,64/255,0,1]);assert.ok(rows[2][1].every(Number.isFinite));assert.equal(renderer.smooth.blockInfo.world,null);
});
test('client render caching, camera reflection, cloud lifecycle and command hooks',async()=>{
  assert.equal(new r.IRenderHandler((partial,_world,client)=>partial+client).render(.5,null,1),1.5);
  let now=0, matrix;const world={isSurfaceWorld:()=>true,getCloudHeight:()=>128,getCloudColor:()=>[1,.5,0]};
  const client=new r.MinecraftForgeClient({now:()=>now,chunkCache:(_w,min,max)=>({min,max}),readImage:()=>0});
  assert.deepEqual(Array.from({length:9},()=>client.reserveStencilBit()),[0,1,2,3,4,5,6,7,-1]);client.releaseStencilBit(3);assert.equal(client.reserveStencilBit(),3);
  const pos={x:-1,y:0,z:0},cached=client.getRegionRenderCache(world,pos);assert.equal(cached.min.x,-17);assert.equal(client.getRegionRenderCache(world,pos),cached);now=1001;assert.notEqual(client.getRegionRenderCache(world,pos),cached);
  client.registerImageLayerSupplier('test',()=>42);assert.equal(client.getImageLayer('test'),42);
  const hooks=new r.ForgeHooksClient(client,{multiplyMatrix:m=>{matrix=m;}});hooks.setRenderPass(1);assert.equal(client.getRenderPass(),1);assert.equal(hooks.fixDomain('base/','test:name'),'test:base/name');
  const source=new Array(16).fill(1);assert.equal(hooks.handleCameraTransforms({handlePerspective:()=>[7,source]},null,true),7);assert.deepEqual(matrix.slice(0,6),[1,-1,-1,-1,-1,1]);assert.equal(source[1],1);
  const vanilla={};assert.equal(hooks.handleCameraTransforms(vanilla,null,true),vanilla);assert.equal(hooks.handleCameraTransforms({$handlePerspective:()=>({getLeft:()=>8,getRight:()=>null})},null,false),8);
  const calls=[],cloud=new r.CloudRenderer({upload:q=>(assert.ok(q.length>0),q),draw:(_mesh,draw)=>calls.push(draw),dispose:()=>calls.push('dispose'),textureSize:()=>[128,128]});
  cloud.checkSettings({enabled:true,mode:2,distance:4,world});assert.equal(cloud.render(0,0,world,{prevPosX:0,posX:0,lastTickPosY:64,posY:64,prevPosZ:0,posZ:0}),true);assert.deepEqual(calls.map(c=>c.depthOnly),[true,false]);await cloud.onResourceManagerReload(null,()=>true);assert.equal(calls.at(-1),'dispose');
  const handler=new r.ClientCommandHandler({server:()=>null,inChat:()=>true,post:e=>(e.parameters.push('event'),false)});
  handler.registerCommand({getName:()=> 'ping',allowUsageWithoutPrefix:()=>false,checkPermission:()=>true,execute:(_s,_p,args)=>assert.deepEqual(args,['one','event'])});
  assert.equal(handler.executeCommand({},'ping one'),0);assert.equal(handler.executeCommand({},'/ping one'),1);handler.autoComplete('/pi',{});assert.deepEqual(handler.latestAutoComplete,['§7/ping§r']);
});

test('side transformer removes annotated members and rejects wrong-side classes; terminal calls preserve stack shape',()=>{
  const {build,tag,utf,u2,u4,cat}=require('./fixtures/coremod-block-state');
  const constants=[utf('RuntimeVisibleAnnotations'),utf('Lnet/minecraftforge/fml/relauncher/SideOnly;'),utf('value'),utf('Lnet/minecraftforge/fml/relauncher/Side;'),utf('CLIENT')];
  const annotation=cat(u2(6),u4(13),u2(1),u2(7),u2(1),u2(8),Buffer.from('e'),u2(9),u2(10));
  const method={access:9,name:'tick',desc:'()V',stack:0,locals:0,code:[177]};
  const mixed=build('fixture/Mixed',constants,[{...method,name:'clientTick',attributes:[annotation]},method]);
  assert.equal(new t.SideTransformer('CLIENT').transform('', 'fixture.Mixed', mixed),mixed);
  const server=new t.SideTransformer('SERVER');assert.deepEqual(parse(compat(server.transform('','fixture.Mixed',mixed))).methods.map(m=>m.name),['tick']);
  assert.throws(()=>server.transform('','fixture.Mixed',build('fixture/Mixed',constants,[method],[annotation])),/invalid side SERVER/);
  const exit=build('fixture/Exit',[utf('java/lang/Runtime'),tag(7,6),utf('exit'),utf('(I)V'),tag(12,8,9),tag(10,7,10)],
    [{...method,desc:'(Ljava/lang/Runtime;)V',stack:2,locals:1,code:[42,3,182,0,11,177]}]);
  const patched=parse(compat(new t.TerminalTransformer().transform('','fixture.Exit',exit))).methods[0].insns[2];
  assert.equal(patched.op,184);assert.match(patched.ref.owner,/TerminalTransformer\$ExitVisitor$/);assert.equal(patched.ref.desc,'(Ljava/lang/Runtime;I)V');
});

test('native flat lightmap uses face samples for full cubes and center samples for inset quads', () => {
  const { flatQuadBrightness } = require('../tools/forgejs/forge/block-lighting');
  const f = new Float32Array(28), words = new Int32Array(f.buffer);
  const packed = new Map([[null, 0x100010], ['UP', 0xf00020]]);
  const write = y => [[0,y,0],[0,y,1],[1,y,1],[1,y,0]].forEach((p, i) => f.set(p, i * 7));
  write(.5);
  assert.deepEqual(flatQuadBrightness(words, true, packed), Array(4).fill(0xf00020));
  assert.deepEqual(flatQuadBrightness(words, false, packed), Array(4).fill(0x100010));
  write(1);
  assert.deepEqual(flatQuadBrightness(words, false, packed), Array(4).fill(0xf00020));
  assert.equal(flatQuadBrightness(words.subarray(0, 11), true, packed), null);
});

test('native meshing hooks preserve vanilla writes outside their buffer and resume flat sampling', () => {
  const vm = require('node:vm');
  const fs = require('node:fs');
  const page = fs.readFileSync(require.resolve('../tools/forgejs/page/epilogue'), 'utf8');
  const start = page.indexOf('  var forgeLightPipelineEnabled =');
  const end = page.indexOf('  C.installForgeRenderContext =', start);
  assert.ok(start >= 0 && end > start);
  const buffer = {}, unrelated = {}, thread = {}, writes = [], samples = [];
  const positions = new Float32Array(28);
  [[0,1,0],[0,1,1],[1,1,1],[1,1,0]].forEach((xyz, i) => positions.set(xyz, i * 7));
  const vertices = { data: new Int32Array(positions.buffer) };
  let resuming = false, suspending = false, pauses = 0, pauseShade = true;
  const region = function RegionRenderCache() {};
  const context = {
    nmcr_RegionRenderCache: region,
    nmcr_RegionRenderCache_getBlockState: () => state,
    C: {}, window: { ForgeJS: { require: () => require('../tools/forgejs/forge/block-lighting') } },
    $rt_nativeThread: () => thread, $rt_resuming: () => resuming, $rt_suspending: () => suspending,
    nmum_BlockPos__init_0: (x, y, z) => ({ $x0: x, $y0: y, $z0: z }),
    nmbs_BlockStateContainer$StateImplementation_isFullCube: () => true,
    nmbs_BlockStateContainer$StateImplementation_getAmbientOcclusionLightValue: () => {
      if (pauseShade) { pauseShade = false; suspending = true; return; }
      resuming = false;
      return 0.5;
    },
    nmbs_BlockStateContainer$StateImplementation_getPackedLightmapCoords: (_, __, pos) => {
      if (!pauses++) { suspending = true; return; }
      resuming = false;
      samples.push(pos);
      return pos.$y0 === 1 ? 0xf00020 : 0x100010;
    },
    nleo_WorldRenderer_addVertexData() {},
    nleo_WorldRenderer_putBrightness4: (...args) => writes.push(args),
    nmcr_BlockModelRenderer_renderQuadsSmooth() {
      context.nleo_WorldRenderer_addVertexData(buffer, vertices);
      context.nleo_WorldRenderer_putBrightness4(buffer, 1, 2, 3, 4);
    },
    nmcr_BlockModelRenderer_renderQuadsFlat() {
      context.nleo_WorldRenderer_addVertexData(buffer, vertices);
      context.nleo_WorldRenderer_putBrightness4(unrelated, 1, 2, 3, 4);
      context.nleo_WorldRenderer_putBrightness4(buffer, 1, 2, 3, 4);
    }
  };
  context.C.wrap = (symbol, make) => { context[symbol] = make(context[symbol]); return 'wrapped'; };
  vm.runInNewContext(page.slice(start, end), context);
  let enabled = true;
  assert.equal(context.C.installForgeFlatLighting(() => enabled), 'wrapped');
  const state = { $block: { $lightOpacity: 0, $isFullCube0() {}, $getPackedLightmapCoords0() {}, $getAmbientOcclusionLightValue() {} } };
  context.nmcr_BlockModelRenderer_renderQuadsFlat({}, {}, state, { $x0: 0, $y0: 0, $z0: 0 }, 0, false, buffer);
  assert.equal(writes.length, 0);
  resuming = true; suspending = false;
  context.nmcr_BlockModelRenderer_renderQuadsFlat();
  assert.equal(samples.length, 7);
  assert.deepEqual(writes, [[unrelated, 1, 2, 3, 4], [buffer, ...Array(4).fill(0xf00020)]]);
  assert.equal(context.C.forgeFlatLightingStats.changedFlat, 1);
  assert.equal(context.C.installForgeSmoothLightmap(), 'wrapped');
  const cache = new region(), pos = { $x0: 0, $y0: 0, $z0: 0 };
  const aoFace = { $vertexColorMultiplier: { data: new Float32Array([1, 1, 1, 1]) } };
  context.nmcr_BlockModelRenderer_renderQuadsSmooth({}, cache, state, pos, buffer, null, null, null, aoFace);
  assert.equal(samples.length, 8, 'only one packed light was read before AO suspended');
  resuming = true; suspending = false;
  context.nmcr_BlockModelRenderer_renderQuadsSmooth();
  assert.deepEqual(Array.from(aoFace.$vertexColorMultiplier.data), [0.5, 0.5, 0.5, 0.5]);
  assert.equal(context.C.forgeFlatLightingStats.smoothShadedQuads, 1);
  assert.equal(samples.length, 34);
  assert.equal(context.C.forgeFlatLightingStats.smoothQuads, 1);
  assert.equal(context.C.forgeFlatLightingStats.changedSmooth, 1);
  assert.ok(writes.at(-1).slice(1).every(light => light > 0x100010));
  context.nmcr_BlockModelRenderer_renderQuadsSmooth({}, cache, state, pos, buffer);
  assert.equal(samples.length, 34, 'another face batch reuses the same 27 light samples');
  pos.$x0++;
  context.nmcr_BlockModelRenderer_renderQuadsSmooth({}, cache, state, pos, buffer);
  assert.equal(samples.length, 61, 'moving the mutable position samples a different block');
  enabled = false;
  context.nmcr_BlockModelRenderer_renderQuadsFlat({}, {}, state, {}, 0, false, buffer);
  context.nmcr_BlockModelRenderer_renderQuadsSmooth({}, new region(), state, {}, buffer);
  assert.equal(samples.length, 61);
  assert.deepEqual(writes.at(-1), [buffer, 1, 2, 3, 4]);
});

test('native smooth lightmap interpolates sky and block channels independently', () => {
  const { nativeSmoothLightmap } = require('../tools/forgejs/forge/block-lighting');
  const vertices = new Float32Array(28);
  [[0,1,0],[0,1,1],[1,1,1],[1,1,0]].forEach((xyz, i) => vertices.set(xyz, i * 7));
  const words = new Int32Array(vertices.buffer);
  const uniform = Array.from({ length: 27 }, () => ({ packed: 0xd00030, opacity: 0 }));
  assert.deepEqual(nativeSmoothLightmap(uniform, false)(words), Array(4).fill(0xd00030));
  const varied = uniform.map((sample, i) => i < 9 ? { ...sample, packed: 0x200070 } : sample);
  const values = nativeSmoothLightmap(varied, false)(words);
  assert.ok(values[0] >>> 16 < values[2] >>> 16);
  assert.ok((values[0] & 0xffff) > (values[2] & 0xffff));
  assert.equal(nativeSmoothLightmap(uniform.slice(0, 26), false), null);
});


test('ForgeModContainer exposes the default-on pipeline and honors config or Java writes', () => {
  const { createRuntime } = require('../tools/forgejs/forge/runtime');
  const field = ['net.minecraftforge.common.ForgeModContainer', 'forgeLightPipelineEnabled', 'Z'];
  const runtime = createRuntime();
  assert.equal(runtime.getStatic(...field), true);
  runtime.putStatic(...field, false);
  assert.equal(runtime.getStatic(...field), false);
  assert.equal(createRuntime({ forgeLightPipelineEnabled: false }).getStatic(...field), false);
});
