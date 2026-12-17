'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const boot = fs.readFileSync(path.join(__dirname,'../tools/forgejs/page/boot.js'),'utf8');
const splash = boot.slice(boot.indexOf('/* Forge 1.12.x SplashProgress:'));
function sandbox() {
  const calls=[], frames=new Map(); let id=0;
  const context={setTransform(){},save(){},restore(){},scale(){},translate(){},fillRect(){},
    getImageData:()=>({data:new Uint8Array(128*128*4)}),drawImage(image,...args){ calls.push([image.src,...args]); }};
  const body={appendChild(canvas){this.child=canvas;canvas.parentNode=this;},removeChild(){this.child=null;}};
  const window={ __forgejsConfig:{splashAssets:'https://example.test/tools/forgejs/assets/splash/'},
    innerWidth:800,innerHeight:600,document:{body,createElement:()=>({style:{},setAttribute(){},getContext:()=>context})},
    Image:class {set src(url){this.url=url;this.width=128;this.height=url.endsWith('forge.png')?4096:128;queueMicrotask(()=>this.onload());}get src(){return this.url;}},
    requestAnimationFrame(fn){frames.set(++id,fn);return id;},cancelAnimationFrame(key){frames.delete(key);},
    setTimeout(){return 1;},clearTimeout(){}};
  vm.runInNewContext(splash,{window,URL});
  return {window,body,calls,frames};
}
test('Forge splash draws the original logo quad and animated Forge sprite, then hands off to the native title',async()=>{
  const {window,body,calls,frames}=sandbox();
  await new Promise(setImmediate);
  assert.equal(body.child,undefined,'loaded assets must not cover the native splash');
  function tick(now){const [id,fn]=frames.entries().next().value;frames.delete(id);fn(now);}
  window.__forgejsSplash.nativeSplashDrawn();
  tick(0);
  assert.equal(body.child,undefined,'leave a paint for the original Mojang screen');
  tick(16);
  assert.ok(body.child);
  tick(32);tick(132);
  assert.ok(calls.some(([src,...args])=>src?.endsWith('mojang.png')&&String(args)==='-256,-256,512,512'));
  assert.ok(calls.some(([src,x,y])=>src?.endsWith('forge.png')&&x===0&&y===128));
  window.__forgejsSplash.titleReady();
  assert.ok(body.child,'native title alone must not hide ongoing mod loading');
  window.__forgejsSplash.finished();
  assert.equal(body.child,null);
  assert.equal(frames.size,0);
});
test('Forge splash teardown before asset load does not attach an overlay later',async()=>{
  const {window,body,frames}=sandbox();
  window.__forgejsSplash.close();
  await new Promise(setImmediate);
  assert.equal(body.child,undefined);
  assert.equal(frames.size,0);
});
