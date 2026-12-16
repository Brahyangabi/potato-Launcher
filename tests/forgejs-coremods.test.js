'use strict';
const test=require('node:test'), assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path');
const {readAll}=require('../tools/mod2efi/lib/zip');
const {JarModule}=require('../tools/forgejs/jvm/bind');
const {createRuntime}=require('../tools/forgejs/forge/runtime');
const {discoverCoremods,createCoremodPipeline}=require('../tools/forgejs/jvm/coremods');
const name='foamfix-0.10.15-1.12.2.jar';
const files=readAll(fs.readFileSync(path.join(__dirname,'..',name)));
const plugin='pl.asie.foamfix.coremod.FoamFixCore';
const transformer='pl.asie.foamfix.coremod.FoamFixTransformer';

test('reads the stock core plugin manifest and its actual loader annotations',()=>{
 const runtime=createRuntime(), jar=new JarModule({files,runtime});runtime.useJar(jar);
 const [spec]=discoverCoremods([{name,files}],jar);
 assert.equal(spec.plugin,plugin);assert.equal(spec.sortingIndex,1001);assert.ok(spec.exclusions.includes('pl.asie.foamfix'));
 const instance=jar.instanceOf(plugin);
 jar.invokeJar(plugin,'<init>','()V',[],instance);
 assert.deepEqual(Array.from(jar.invokeJar(plugin,'getASMTransformerClass','()[Ljava/lang/String;',[],instance)),[transformer]);
 assert.throws(()=>discoverCoremods([{name,files},{name,files}],jar),/Duplicate core plugin/);
});

test('chained transformer output reaches class definition once; exclusions and invalid output are enforced',()=>{
 const owners=['fixture.Plugin','fixture.A','fixture.B'];
 const classes={get:owner=>owners.includes(owner)?{interfaces:[owner===owners[0]?'net.minecraftforge.fml.relauncher.IFMLLoadingPlugin':'net.minecraft.launchwrapper.IClassTransformer'],annotations:[]}:null};
 const source=files.get(plugin.replace(/\./g,'/')+'.class');
 let seen=[], invalid=false;
 const module={classes,instanceOf:owner=>({owner}),invokeJar(owner,method,desc,args){
   if(method==='getASMTransformerClass')return owners.slice(1);
   if(method==='injectData'){assert.equal(args[0].get('runtimeDeobfuscationEnabled'),true);return;}
   if(method!=='transform')return;
   const bytes=args[2];seen.push([owner,bytes[5]]);
   if(invalid)return [];
   if(owner===owners[1])bytes[5]=1;
   return bytes;
 }};
 const pipeline=createCoremodPipeline(module,[{plugin:owners[0],exclusions:['skip.']}]);
 assert.deepEqual(pipeline.initialize(),owners.slice(1));
 const install=(target,bytes)=>[target,bytes[5]];
 assert.deepEqual(pipeline.define('x','fixture.Target',source,install),['fixture.Target',1]);
 assert.deepEqual(seen,[[owners[1],0],[owners[2],1]]);assert.equal(source[5],0);
 assert.throws(()=>pipeline.define('x','fixture.Target',source,install),/already defining or defined/);
 assert.deepEqual(pipeline.define('skip.Class','skip.Class',source,install),['skip.Class',0]);
 invalid=true;assert.throws(()=>pipeline.define('y','fixture.Invalid',source,()=>assert.fail('invalid definition installed')));
});

test('ordinary interpreter dispatch executes a transformed method from a lazy class source', () => {
 const { interpretedClassDefinitions } = require('../tools/forgejs/jvm/coremods');
 const u2 = n => Buffer.from([n >>> 8, n & 255]);
 const utf = s => Buffer.concat([Buffer.from([1]),u2(s.length),Buffer.from(s)]);
 const input = Buffer.concat([
   Buffer.from('cafebabe00000034','hex'),u2(8),utf('fixture/Target'),Buffer.from([7,0,1]),
   utf('java/lang/Object'),Buffer.from([7,0,3]),utf('answer'),utf('()I'),utf('Code'),
   Buffer.from('002100020004000000000001000900050006000100070000000e000100000000000204ac000000000000','hex')
 ]);
 const runtime = createRuntime(), jar = new JarModule({ runtime }); runtime.useJar(jar);
 const baselineRuntime = createRuntime(), baseline = new JarModule({ runtime: baselineRuntime, files: new Map([['fixture/Target.class',input]]) });
 baselineRuntime.useJar(baseline);
 const call = (module) => module.invokeFromHost({ kind:'invokestatic', owner:'fixture.Target',name:'answer',desc:'()I',args:[] });
 assert.equal(call(baseline),1);
 // Use a fixture transformer here to separate the class-definition/backend proof
 // from the dependencies needed by a real coremod's ASM implementation.
 const transformer = 'fixture.Transformer', core = 'fixture.Core';
 const fake = { classes:{get:owner=>({interfaces:[owner===core?'net.minecraftforge.fml.relauncher.IFMLLoadingPlugin':'net.minecraft.launchwrapper.IClassTransformer'],annotations:[]})},
   instanceOf:()=>({}), invokeJar(_,name,__,args){
     if(name==='getASMTransformerClass')return [transformer];
     if(name==='transform'){const bytes=args[2],index=bytes.findIndex((b,i)=>b===4&&bytes[i+1]===-84);assert.ok(index>=0);bytes[index]=5;return bytes;}
   } };
 const pipeline=createCoremodPipeline(fake,[{plugin:core,exclusions:[]}]);
 pipeline.initialize();let reads=0;
 interpretedClassDefinitions(jar,{has:n=>n==='fixture.Target',read(){reads++;return {bytes:input};}}).install(pipeline);
 assert.equal(jar.classes.has('fixture.Target'),true);assert.equal(reads,0);
 assert.equal(call(jar),2);assert.equal(call(jar),2);assert.equal(reads,1);
 assert.equal(call(baseline),1);
});

test('mutable table row and column views write through the same cells', () => {
 const rt=createRuntime(), type='com.google.common.collect.HashBasedTable';
 const table=rt.invoke({kind:'invokestatic',owner:type,name:'create',desc:'()Lcom/google/common/collect/HashBasedTable;',args:[]});
 const row=table.row('target'), col=table.column('desc');
 assert.equal(row.put('desc',1),null); assert.equal(col.get('target'),1);
 assert.equal(col.put('target',2),1); assert.equal(table.get('target','desc'),2);
 row.clear(); assert.equal(col.isEmpty(),true); assert.equal(table.isEmpty(),true);
});

test('property schema setters leave loaded values unchanged and defaults are copied', () => {
 const rt=createRuntime(), h=rt.newObject('net.minecraftforge.common.config.Configuration');
 const f=rt.newObject('java.io.File');rt.construct(f,'java.io.File','(Ljava/lang/String;)V',['fixture.cfg']);
 rt.construct(h,'net.minecraftforge.common.config.Configuration','(Ljava/io/File;)V',[f.$instance]);
 const property=h.$instance.get('general','enabled',true);
 assert.equal(property.setDefaultValue(false).setRequiresMcRestart(true),property);
 assert.equal(property.getBoolean(),true);assert.equal(property.requiresWorldRestart(),true);
 assert.equal(property.setMinValue(0).setMaxValue(1).getMaxValue(),'1');
 property.setToDefault();assert.equal(property.getBoolean(),false);assert.equal(property.isDefault(),true);
 const list=h.$instance.get('general','list',['a']);const next=['b'];list.setDefaultValues(next);next[0]='c';
 list.setToDefault();assert.deepEqual(list.getStringList(),['b']);
});

const asmDirectory = process.env.FORGEJS_ASM_DIR;
test('stock FoamFix with real ASM splices createState and adds its mapper field', {
 skip: !asmDirectory && 'Set FORGEJS_ASM_DIR to a directory containing ASM 6.0 JARs',
}, () => {
 const { parse } = require('../tools/mod2efi/lib/classfile');
 const target = 'net/minecraft/block/state/BlockStateContainer';
 const descriptor = '(Lnet/minecraft/block/Block;Lcom/google/common/collect/ImmutableMap;Lcom/google/common/collect/ImmutableMap;)L' + target + '$StateImplementation;';
 const u2 = n => Buffer.from([n >>> 8, n & 255]);
 const utf = s => Buffer.concat([Buffer.from([1]), u2(s.length), Buffer.from(s)]);
 // Synthetic class with Forge's target method signature. This exercises the real
 // transformer without distributing Minecraft bytecode or claiming game parity.
 const input = Buffer.concat([
   Buffer.from('cafebabe00000034','hex'), u2(8), utf(target), Buffer.from([7,0,1]),
   utf('java/lang/Object'), Buffer.from([7,0,3]), utf('createState'), utf(descriptor), utf('Code'),
   Buffer.from('002100020004000000000001000400050006000100070000000e000100040000000201b0000000000000','hex'),
 ]);
 const classpath = new Map(files);
 for (const library of fs.readdirSync(asmDirectory).filter(entry => entry.endsWith('.jar')).sort()) {
   for (const [entry, bytes] of readAll(fs.readFileSync(path.join(asmDirectory, library)))) {
     if (entry.endsWith('.class') && !classpath.has(entry)) classpath.set(entry, bytes);
   }
 }
 const runtime = createRuntime({ log: { log() {}, warn() {}, error() {} } });
 const jar = new JarModule({ files: classpath, runtime }); runtime.useJar(jar);
 const pipeline = createCoremodPipeline(jar, discoverCoremods([{ name, files }], jar), { installDeclaredAccess: true });
 assert.deepEqual(pipeline.initialize(), [transformer]);
 assert.deepEqual(pipeline.getAccessTransformers(), ['pl.asie.foamfix.coremod.FoamFixAT']);
 assert.deepEqual(pipeline.getModContainers(), ['pl.asie.foamfix.coremod.FoamFixCoreContainer']);
 assert.ok(jar.calls.includes('pl.asie.foamfix.coremod.FoamFixAT.<init>()V'));
 assert.equal(parse(input).fields.length, 0);
 const transformed = pipeline.define(target, target, input, (_, bytes) => parse(Buffer.from(bytes)));
 assert.ok(transformed.fields.some(field => field.name === 'foamfix_mapper'));
 assert.ok(transformed.refs.fields.some(field => field.startsWith(target.replace(/\//g, '.') + '#foamfix_mapper ')));
 assert.ok(transformed.methods.some(method => method.name === 'createState_foamfix_old' && method.desc === descriptor));
 assert.ok(transformed.methods.some(method => method.name === 'createState' && method.desc === descriptor));
 assert.ok(transformed.refs.methods.some(method => method.includes('FoamyBlockState') && method.includes('<init>')));
 // Use a second loader for an ordinary invokevirtual. The null block makes
 // FoamFix delegate to the renamed original without needing world objects.
 const liveRuntime = createRuntime({ log: { log() {}, warn() {}, error() {} } });
 const live = new JarModule({ files: classpath, runtime: liveRuntime }); liveRuntime.useJar(live);
 const livePipeline = createCoremodPipeline(live, discoverCoremods([{ name, files }], live));
 livePipeline.initialize();
 const { interpretedClassDefinitions } = require('../tools/forgejs/jvm/coremods');
 const dotted = target.replace(/\//g, '.');
 interpretedClassDefinitions(live, { has: name => name === dotted, read: () => ({ bytes: input }) }).install(livePipeline);
 const receiver = live.instanceOf(dotted);
 assert.equal(live.invokeFromHost({ kind: 'invokevirtual', owner: dotted, name: 'createState', desc: descriptor,
   receiver, args: [null, null, null] }), null);
 assert.ok(live.calls.includes(dotted + '.createState_foamfix_old' + descriptor));
});

test('compiler-provided native slot creates FoamyBlockState and reuses the receiver mapper', {
 skip: !asmDirectory && 'Set FORGEJS_ASM_DIR to a directory containing ASM 6.0 JARs',
}, () => {
 const { nativeCoremodBridge } = require('../tools/forgejs/jvm/native-coremods');
 const { parse } = require('../tools/mod2efi/lib/classfile');
 const { owner, desc, container: input, state, baseState } = require('./fixtures/coremod-block-state');
 const classpath = new Map(files);
 classpath.set(state + '.class', baseState);
 for (const entry of fs.readdirSync(asmDirectory).filter(n => n.endsWith('.jar')).sort()) {
   for (const [key,value] of readAll(fs.readFileSync(path.join(asmDirectory,entry)))) {
     if (key.endsWith('.class') && !classpath.has(key)) classpath.set(key,value);
   }
 }
 const bridge = nativeCoremodBridge({ has: n => n === owner, read: () => ({ bytes: input }) },
   [{ id: 0, owner, name: 'createState', desc }]);
 const runtime = createRuntime({ log: { log() {}, warn() {}, error() {} } });
 const jar = new JarModule({ files: classpath, runtime }); runtime.useJar(jar, { deferDiscovery: true });
 const receiver = {};
 function compiledFallback() { assert.equal(this, receiver); return 'native'; }
 assert.equal(bridge.dispatch(0, compiledFallback, receiver, [null,null,null]), 'native');
 const { prepareLaunch } = require('../tools/forgejs/forge/browser-launch');
 prepareLaunch(jar, [{ name, files }], { side: 'CLIENT', backend: bridge, log: {} });
 assert.equal(runtime.invoke({ owner: 'net.minecraftforge.fml.common.Loader', name: 'isModLoaded', args: ['foamfixcore'] }), true);
 assert.equal(bridge.dispatch(0, compiledFallback, receiver, [null,null,null]), null);
 assert.ok(jar.calls.includes(owner + '.createState_foamfix_old' + desc), jar.calls.slice(-8).join("\n"));
 const field = parse(input).fields.find(f => f.name === 'foamfix_mapper');
 assert.equal(field, undefined);
 const actual = jar.classes.get(owner).fields.find(f => f.name === 'foamfix_mapper');
 assert.ok(actual);
 const host = jar.host();
 assert.equal(host.getField(receiver, actual.name, actual.desc, owner), null);
 const args = [{ $javaClass: 'net.minecraft.block.Block' }, null, null];
 const created = bridge.dispatch(0, compiledFallback, receiver, args);
 assert.equal(created.$jar, 'pl.asie.foamfix.common.FoamyBlockState');
 const mapper = host.getField(receiver, actual.name, actual.desc, owner);
 assert.equal(mapper.$jar, 'pl.asie.foamfix.common.PropertyValueMapper');
 const next = bridge.dispatch(0, compiledFallback, receiver, args);
 assert.equal(next.$fields.get('owner'), mapper);
 assert.equal(host.getField(receiver, actual.name, actual.desc, owner), mapper);
 assert.equal(host.getField({}, actual.name, actual.desc, owner), null);
 assert.deepEqual(Object.keys(receiver), []);
});
