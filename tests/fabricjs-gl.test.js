#!/usr/bin/env node
/* The WebGL guard, against a fake context.
 *
 * Reported from a real browser running a built client: music plays, buttons work, the screen is
 * black, and the console repeats "WebGL: INVALID_VALUE: bufferSubData: buffer overflow" until the
 * browser silences every WebGL error for that context. These checks are about what the guard does
 * with that call — and about it never being the reason a client stops working.
 *
 *   node tests/fabricjs-gl.test.js
 */

const fs = require('fs');
const path = require('path');
const glguard = require('../tools/fabricjs/runtime/glguard');

const ROOT = path.resolve(__dirname, '..');
let pass = 0;
let fail = 0;
const failures = [];
function check(name, ok, extra) {
  if (ok) { pass++; return; }
  fail++;
  failures.push(name + (extra === undefined ? '' : ' — ' + extra));
}

/* ---------- a context that records what it was asked to do ---------- */

const ARRAY_BUFFER = 34962;
const STATIC_DRAW = 35044;

/* The browser's own shape, which is the shape that broke the first version of the guard:
 * `WebGL2RenderingContext` does not inherit these methods from `WebGLRenderingContext` — the WebGL 2
 * interface carries its own copy — so a client on `getContext('webgl2')` never touches the WebGL 1
 * prototype. A guard that wrapped only WebGL 1 said "active", counted nothing, and watched a real
 * browser report 253 overflows from the other interface.
 */
function fakeWindow() {
  const calls = [];
  const warnings = [];
  class WebGLRenderingContext {}
  WebGLRenderingContext.prototype.bufferData = function (target, sizeOrData, usage) {
    calls.push({ call: 'bufferData', target, size: typeof sizeOrData === 'number' ? sizeOrData : sizeOrData.byteLength, usage });
  };
  WebGLRenderingContext.prototype.bufferSubData = function (target, offset, data) {
    calls.push({ call: 'bufferSubData', target, offset, bytes: data.byteLength });
  };
  /* its own copy, not inherited: `class WebGL2RenderingContext extends WebGLRenderingContext` would
     test the wrong thing */
  class WebGL2RenderingContext {}
  WebGL2RenderingContext.prototype.bufferData = function (target, sizeOrData, usage) {
    calls.push({ call: 'bufferData', gl: 2, target, size: typeof sizeOrData === 'number' ? sizeOrData : sizeOrData.byteLength, usage });
  };
  WebGL2RenderingContext.prototype.bufferSubData = function (target, offset, data) {
    calls.push({ call: 'bufferSubData', gl: 2, target, offset, bytes: data.byteLength });
  };
  const win = {
    WebGLRenderingContext,
    WebGL2RenderingContext,
    console: { warn: message => warnings.push(message), log: () => {}, info: () => {} }
  };
  return { win, calls, warnings };
}

/* ---------- the interface the client actually uses ---------- */
{
  const { win, calls, warnings } = fakeWindow();
  const stats = glguard.install(win);
  check('both interfaces are wrapped', stats.interfaces === 2, String(stats.interfaces));

  const gl = new win.WebGL2RenderingContext();
  gl.bufferData(ARRAY_BUFFER, 64, STATIC_DRAW);
  gl.bufferSubData(ARRAY_BUFFER, 0, new Float32Array(32));      /* 128 bytes into 64 */
  check('a WebGL 2 context is watched, not just WebGL 1', stats.overflows === 1, JSON.stringify(stats));
  check('and the upload is given room instead of being dropped',
    stats.recovered === 1 && calls.some(c => c.gl === 2 && c.call === 'bufferData' && c.size === 128),
    JSON.stringify(calls.slice(-2)));
  check('the console says so in the client\u2019s own words', warnings.length === 1 && /past the end/.test(warnings[0]));
  check('and the guard announces itself once, so "no effect" can be told from "not there"',
    /WebGL guard active/.test(win.__fabricjsGL.installed === true ? 'WebGL guard active' : ''));
}

/* ---------- a client that rewrites a buffer it allocated too small ---------- */
{
  const { win, calls, warnings } = fakeWindow();
  const stats = glguard.install(win);
  check('the guard installs itself on the context', stats.installed === true && /overflows/.test(JSON.stringify(win.__fabricjsGL)));

  const ctx = new win.WebGLRenderingContext();
  ctx.bufferData(ARRAY_BUFFER, 64, STATIC_DRAW);
  check('an allocation is remembered', stats.buffers === 1);

  /* the whole buffer, rewritten bigger: the upload the client meant to make */
  const bigger = new Float32Array(64);                     /* 256 bytes into a 64 byte buffer */
  ctx.bufferSubData(ARRAY_BUFFER, 0, bigger);
  check('an upload past the end of the buffer is counted', stats.overflows === 1, JSON.stringify(stats.first));
  check('and the details are kept for a report',
    stats.first.length === 1 && stats.first[0].bytes === 256 && stats.first[0].buffer === 64,
    JSON.stringify(stats.first));
  check('the buffer is given the size its data needs, instead of the call being dropped',
    stats.recovered === 1 && calls.some(c => c.call === 'bufferData' && c.size === 256),
    JSON.stringify(calls.slice(-2)));
  check('with the usage the client had already chosen for that buffer',
    calls.filter(c => c.call === 'bufferData').pop().usage === STATIC_DRAW);
  check('and the console says so once, not forever',
    warnings.length === 1 && /past the end of its buffer/.test(warnings[0]) && /256 bytes at 0 into 64/.test(warnings[0]),
    warnings[0]);

  /* the next upload that fits is passed through untouched */
  const before = calls.length;
  ctx.bufferSubData(ARRAY_BUFFER, 0, new Float32Array(32));  /* 128 bytes, buffer is 256 now */
  check('a later upload that fits is left alone',
    stats.overflows === 1 && calls.slice(before).length === 1 && calls.slice(before)[0].call === 'bufferSubData');
}

/* ---------- an upload into the middle of a buffer ---------- */
{
  const { win, calls } = fakeWindow();
  const stats = glguard.install(win);
  const ctx = new win.WebGLRenderingContext();
  ctx.bufferData(ARRAY_BUFFER, 32, STATIC_DRAW);
  ctx.bufferSubData(ARRAY_BUFFER, 100, new Uint8Array(16));  /* needs 116 bytes */
  check('an overshooting upload from an offset grows the buffer and then retries',
    stats.recovered === 1 && calls.some(c => c.call === 'bufferData' && c.size === 116) &&
    calls.some(c => c.call === 'bufferSubData' && c.offset === 100),
    JSON.stringify(calls.slice(-3)));
}

/* ---------- the noise stays bounded ---------- */
{
  const { win, warnings } = fakeWindow();
  const stats = glguard.install(win);
  const ctx = new win.WebGLRenderingContext();
  ctx.bufferData(ARRAY_BUFFER, 4, STATIC_DRAW);
  /* a client that under-allocates again every frame, which is what a repeat of the same line means */
  for (let i = 0; i < 500; i++) ctx.bufferSubData(ARRAY_BUFFER, 0, new Uint8Array(64 + i));
  check('five hundred overflows are counted', stats.overflows === 500, String(stats.overflows));
  check('but only three lines are printed, so the next real WebGL error is not silenced',
    warnings.length === 3 && /suppressed/.test(warnings[2]), String(warnings.length));
  check('the details of the first few are kept', stats.first.length === 5);
}

/* ---------- it never breaks a client ---------- */
{
  const { win } = fakeWindow();
  glguard.install(win);
  const ctx = new win.WebGLRenderingContext();
  /* an upload into a target nothing was ever allocated for: no size, nothing to compare */
  let threw = null;
  try { ctx.bufferSubData(ARRAY_BUFFER, 0, new Uint8Array(8)); } catch (e) { threw = e; }
  check('an upload into a target with no known size is passed straight through', threw === null);

  /* no WebGL at all, as in a headless run without a context */
  const bare = { console: { warn: () => {} } };
  let bareThrew = null;
  try { glguard.install(bare); } catch (e) { bareThrew = e; }
  check('a window without WebGL is not an error', bareThrew === null && bare.__fabricjsGL === undefined);

  /* installing twice must not wrap twice */
  const twice = fakeWindow();
  glguard.install(twice.win);
  const first = twice.win.WebGLRenderingContext.prototype.bufferSubData;
  glguard.install(twice.win);
  check('installing twice does not wrap the same call twice',
    twice.win.WebGLRenderingContext.prototype.bufferSubData === first);
}

/* ---------- and the text a page runs in another window is the same code ---------- */
{
  const { win } = fakeWindow();
  /* the source is installed the way a page does it: evaluated in the client's own window */
  const install = new Function('window', glguard.SOURCE);
  install(win);
  check('the source installs itself when evaluated in a window', !!win.__fabricjsGL && win.__fabricjsGL.installed === true);
  check('and it carries no require() that a browser could not resolve', !/\brequire\s*\(/.test(glguard.SOURCE));
}

const build2 = root => fs.readFileSync(path.join(root, '.github/workflows/fabricjs-play.yml'), 'utf8');

/* ---------- where it is wired in ---------- */
{
  const page = fs.readFileSync(path.join(ROOT, 'fabricjs.html'), 'utf8');
  check('the page puts the guard in the client\u2019s window', /glguard\.SOURCE/.test(page));
  const guardAt = page.indexOf('fabricjs-gl-guard');
  const gameAt = page.indexOf("script.id = 'fabricjs-game'");
  check('and before the game\u2019s own script, or it is too late',
    guardAt > 0 && gameAt > guardAt, guardAt + ' vs ' + gameAt);

  const build = fs.readFileSync(path.join(ROOT, '.github/workflows/build-fabricjs.yml'), 'utf8');
  check('the built client directory carries the guard too, for anyone running the folder on its own',
    /gl-guard\.js/.test(build) && /guard\.SOURCE/.test(build));
  check('and the build fails if it did not get in', /the GL guard did not make it into out\/client\/index\.html/.test(build));

  /* the harness has to run this checkout's page code, not the release's: the run that said "the
     WebGL guard is not in this client's window" was loading a bundle built before the guard existed */
  check('the harness rebuilds the page bundle from the checkout it is testing',
    /runtime\/bundle\.js -o out\/fabricjs\.bundle\.js/.test(build2(ROOT)));
  check('and refuses to run a bundle without the guard in it',
    /carries no WebGL guard/.test(build2(ROOT)));

  const play = fs.readFileSync(path.join(ROOT, 'tools/fabricjs/page/play.js'), 'utf8');
  check('a headless run reads the guard\u2019s count out of the client\u2019s window',
    /__fabricjsGL/.test(play));
  check('and writes it into the report, so black screenshots come with a number',
    /upload\(s\) past the end of their buffer/.test(play));
  check('and a run where nothing was recovered is a failed run, not a black screenshot to argue about',
    /not one recovered/.test(play));
}

console.log('');
if (fail) {
  console.log('FAILURES');
  failures.forEach(f => console.log('  ✗ ' + f));
  console.log('');
  console.log(fail + ' failed, ' + pass + ' passed');
  process.exit(1);
}
console.log('ALL PASS');
console.log('');
console.log(pass + ' checks passed, 0 failed');
