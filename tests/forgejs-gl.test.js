#!/usr/bin/env node
/**
 * `GL11.glGetTexImage` — reading a texture back the way a mod does.
 *
 * 3dSkinLayers reads a player's skin pixels out of the GPU and builds 3D layers
 * from them. WebGL has no call for that, so the seam attaches the client's own
 * texture to a framebuffer and reads it — the pixels the client uploaded, not a
 * copy invented here.
 *
 * What this file proves, against a fake GL context that records its calls:
 *
 *   * the texture read is the one the client has *bound*, by its own state
 *   * the framebuffer is created, attached, read and deleted
 *   * the client's own framebuffer binding is put back afterwards (a mod reading
 *     a texture mid-frame must not leave the game drawing into nothing)
 *   * the bytes land in the jar's `java.nio` buffer, big-endian as java asks
 *   * every refusal says what is wrong, instead of returning a black texture
 */
'use strict';

const { createRuntime } = require('../tools/forgejs/forge/runtime');
const { createGl } = require('../tools/forgejs/forge/gl');

let pass = 0;
const failures = [];
const check = (label, cond, extra) => {
    if (cond) pass++;
    else failures.push(label + (extra !== undefined ? ' — ' + extra : ''));
};

/* ---------- a client-shaped GPU, and a GL context that records ---------- */
/* the client's own wrapper, as this build declares it: `$ptr0` is the raw WebGL
 * texture (it is what the client hands `bindTexture`), and the size is recorded at
 * upload. 33 is the id the shipped launcher died on. */
const textures = {
    7: { $ptr0: { name: 'client texture 7' }, $width5: 2, $height6: 2 },
    33: { $ptr0: { name: 'client texture 33' }, $width5: 2, $height6: 2 },
    34: { $ptr0: null, $width5: 2, $height6: 2 }
};
const state = { bound: { data: [7, 0, 0, 0] }, active: 0 };
const calls = [];
const fakeContext = {
    FRAMEBUFFER: 0x8d40, COLOR_ATTACHMENT0: 0x8ce0, TEXTURE_2D: 0x0de1,
    RGBA: 0x1908, UNSIGNED_BYTE: 0x1401, FRAMEBUFFER_COMPLETE: 0x8cd5,
    getParameter: name => { calls.push(['getParameter', name]); return { name: 'the client\'s framebuffer' }; },
    createFramebuffer: () => { calls.push(['createFramebuffer']); return { name: 'ours' }; },
    bindFramebuffer: (target, fb) => { calls.push(['bindFramebuffer', target, fb && fb.name]); },
    framebufferTexture2D: (a, b, c, tex, level) => { calls.push(['framebufferTexture2D', a, b, c, tex.name, level]); },
    checkFramebufferStatus: () => 0x8cd5,
    readPixels: (x, y, w, h, format, type, out) => {
        calls.push(['readPixels', x, y, w, h, format, type, out.length]);
        /* a 2x2 skin, as WebGL hands it over: bottom row first, so this is
         * red green on the bottom row and blue white on the top one */
        out.set([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 255, 255]);
    },
    deleteFramebuffer: fb => { calls.push(['deleteFramebuffer', fb && fb.name]); }
};

/* the client's texture map as the build keeps it: a `GLObjectMap`, 1-based */
const textureMap = {
    $size6: 40,
    $values4: { data: (() => {
        const values = new Array(40).fill(null);
        Object.keys(textures).forEach(id => { values[Number(id) - 1] = textures[id]; });
        return values;
    })() }
};
const bridge = {
    lookup: name => {
        if (name === 'nleo_GlStateManager_boundTexture') return state.bound;
        if (name === 'nleo_GlStateManager_activeTexture') return state.active;
        if (name === 'nleo_EaglercraftGPU_mapTexturesGL') return textureMap;
        if (name === 'nlei_PlatformOpenGL_ctx') return fakeContext;
        return null;
    }
};

const gl = createGl({ bridge });
const runtime = createRuntime({ loadedMods: [], gl });

const BYTE_BUFFER = 'Ljava/nio/ByteBuffer;';
const alloc = size => runtime.invoke({
    kind: 'invokestatic', owner: 'java.nio.ByteBuffer', name: 'allocateDirect',
    desc: '(I)' + BYTE_BUFFER, args: [size]
});
const readBack = (buffer, format) => runtime.invoke({
    kind: 'invokestatic', owner: 'org.lwjgl.opengl.GL11', name: 'glGetTexImage',
    desc: '(IIII' + BYTE_BUFFER + ')V',
    args: [0x0de1, 0, format === undefined ? 0x1908 : format, 0x1401, buffer]
});

/* ---------- the read ---------- */
/* a jar's own sequence: allocate, bind the texture the client has, read */
const pixels = alloc(2 * 2 * 4);
let readError = null;
try { readBack(pixels); } catch (error) { readError = error; }
check('glGetTexImage is bound, and answers', readError === null,
    readError && String(readError.message));

const attached = calls.find(c => c[0] === 'framebufferTexture2D');
check('it attached the texture the client had bound, not another one',
    !!attached && attached[4] === 'client texture 7', JSON.stringify(attached));
check('and it read a 2x2 RGBA texture at its own size',
    calls.some(c => c[0] === 'readPixels' && c[3] === 2 && c[4] === 2 && c[7] === 4 * 2 * 2),
    JSON.stringify(calls.filter(c => c[0] === 'readPixels')));
check('the framebuffer it made is deleted', calls.some(c => c[0] === 'deleteFramebuffer'));
const binds = calls.filter(c => c[0] === 'bindFramebuffer');
check('and the client\'s own framebuffer is put back afterwards',
    binds.length === 2 && binds[1][2] === 'the client\'s framebuffer', JSON.stringify(binds));

/* ---------- what landed in the jar's buffer ---------- */
/* java's `int` is signed, so a pixel word comes back negative: the comparison is
 * on the same 32 bits, not on a different number */
const word = (buffer, at) => runtime.invoke({ kind: 'invokevirtual', owner: 'java.nio.ByteBuffer',
    name: 'getInt', desc: '(I)I', args: [at], receiver: buffer }) >>> 0;
/* The rows are not turned over. `readPixels` starts at the framebuffer's
 * bottom-left, and what sits there is texel row 0 — the first row the client
 * uploaded, which is the top row of the image. So the bytes reach the mod row for
 * row in the order the texture holds them, which is the order `glGetTexImage`
 * gives a mod, and `v = 0` is the first row of a skin. */
check('the first row handed to the mod is the first row of the image, not the last',
    word(pixels, 0) === 0xff0000ff, word(pixels, 0).toString(16));
check('and the rows keep the order the context answered them in',
    word(pixels, 4) === 0x00ff00ff && word(pixels, 12) === 0xffffffff,
    [word(pixels, 4), word(pixels, 8), word(pixels, 12)].map(v => v.toString(16)).join(','));
check('every pixel survives the read, none is dropped or duplicated',
    [word(pixels, 0), word(pixels, 4), word(pixels, 8), word(pixels, 12)].sort().join(',')
    === [0xff0000ff, 0x00ff00ff, 0x0000ffff, 0xffffffff].sort().join(','),
    [word(pixels, 0), word(pixels, 4), word(pixels, 8), word(pixels, 12)].map(v => v.toString(16)).join(','));

/* ---------- a different format is converted, not misread ---------- */
const rgb = alloc(2 * 2 * 3);
readBack(rgb, 0x1907);
/* a java byte is signed: 255 reads as -1, which is what a jar's own `& 0xff` is for */
const byte = (buffer, at) => runtime.invoke({ kind: 'invokevirtual', owner: 'java.nio.ByteBuffer',
    name: 'get', desc: '(I)B', args: [at], receiver: buffer }) & 0xff;
check('reading RGB drops the alpha rather than shifting every pixel',
    byte(rgb, 0) === 255 && byte(rgb, 1) === 0 && byte(rgb, 2) === 0
    && byte(rgb, 3) === 0 && byte(rgb, 4) === 255,
    [byte(rgb, 0), byte(rgb, 1), byte(rgb, 2), byte(rgb, 3), byte(rgb, 4)].join(','));

/* ---------- the refusals, which are the useful half ---------- */
const refused = (fn) => {
    try { fn(); return null; } catch (error) { return String(error && error.message || error); }
};
state.bound.data[0] = 99;
const noTexture = refused(() => readBack(alloc(16)));
check('a texture the client does not have is named, not read as black',
    !!noTexture && /99/.test(noTexture), String(noTexture));
state.bound.data[0] = 7;

const smallBuffer = refused(() => readBack(alloc(4)));
check('a buffer too small says how much it needed',
    !!smallBuffer && /16 bytes/.test(smallBuffer), String(smallBuffer));

state.bound.data[0] = 34;
const noHandle = refused(() => readBack(alloc(16)));
check('a texture the client has, but with no GPU handle, says which of the two is missing',
    !!noHandle && /has no GPU handle/.test(noHandle), String(noHandle));
state.bound.data[0] = 33;
check('the texture id the shipped launcher died on (33) is read through the client\'s own map',
    (() => { const again = alloc(16); readBack(again); return word(again, 0) === 0xff0000ff; })(),
    gl.textureOf(33) ? 'found' : 'not found');
check('textureOf reads the map the way the client\'s own getter does (1-based)',
    gl.textureOf(7) === textures[7] && gl.textureOf(0) === null && gl.textureOf(41) === null,
    JSON.stringify([!!gl.textureOf(7), gl.textureOf(0), gl.textureOf(41)]));
state.bound.data[0] = 7;

const wrongLevel = refused(() => runtime.invoke({
    kind: 'invokestatic', owner: 'org.lwjgl.opengl.GL11', name: 'glGetTexImage',
    desc: '(IIII' + BYTE_BUFFER + ')V', args: [0x0de1, 3, 0x1908, 0x1401, alloc(16)]
}));
check('a mip level this build cannot read is refused by number',
    !!wrongLevel && /level 3/.test(wrongLevel), String(wrongLevel));

/* ---------- pack state: remembered, and honest about it ---------- */
runtime.invoke({ kind: 'invokestatic', owner: 'org.lwjgl.opengl.GL11', name: 'glPixelStorei',
    desc: '(II)V', args: [0x0d05, 1] });
check('glPixelStorei keeps what the mod set', gl.pack.alignment === 1, String(gl.pack.alignment));
check('and a read still produces tightly packed pixels, as java expects',
    (() => {
        const again = alloc(16);
        readBack(again);
        return word(again, 0) === 0xff0000ff;
    })());

/* ---------- "what is bound right now" as a fact the report can print ---------- */
/* A layer renderer binds nothing: it draws with whatever the client left bound. So
 * the port has to be able to say *which* texture that was, and what picture it is —
 * a skin drawn with the HUD's icon atlas has no error anywhere, only the wrong
 * picture. */
state.bound.data[0] = 7;
const described = gl.describeTexture(gl.boundTexture());
check('describeTexture names the bound texture, its size and its first pixel',
    described.found && described.width === 2 && described.height === 2
    /* the first pixel is the one at the top-left of the picture: the first row
     * the context answered, which is the first row of the image */
    && JSON.stringify(described.sample) === JSON.stringify([255, 0, 0, 255]),
    JSON.stringify(described));

const missing = gl.describeTexture(41);
check('a texture the client has no entry for is "not found", never a guess',
    !missing.found && missing.id === 41, JSON.stringify(missing));

const handleless = gl.describeTexture(34);
check('a texture with no GPU handle says so instead of reading another one',
    handleless.found && handleless.sample === null && /GPU handle/.test(String(handleless.why)),
    JSON.stringify(handleless));

const unreadable = gl.describeTexture((() => {
    textures[35] = { $ptr0: { name: 'unreadable' }, $width5: 2, $height6: 2 };
    textureMap.$values4.data[34] = textures[35];
    fakeContext.checkFramebufferStatus = () => 0;
    return 35;
})());
check('a texture the GPU will not part with reports why, and still names its size',
    unreadable.found && unreadable.width === 2 && unreadable.sample === null
    && /framebuffer status/.test(String(unreadable.why)), JSON.stringify(unreadable));
fakeContext.checkFramebufferStatus = () => 0x8cd5;

/* A 3D layer mod extrudes the six overlay regions of a skin, so "the head is 3D and
 * the arms are not" can be the player's own skin — no sleeve pixels, nothing to
 * extrude — or a port that read the picture the wrong way up. The panel shows the
 * picture; these two functions are what it shows and counts. */
const { mirrored, skinRegionCounts, pictureShape } = require('../tools/forgejs/forge/gl');

const skin = new Uint8Array(64 * 64 * 4);
for (let y = 0; y < 16; y++) {
    for (let x = 32; x < 64; x++) skin[(x + y * 64) * 4 + 3] = 255;   /* the hat only */
}
const counts = skinRegionCounts(skin, 64, 64);
check('the six overlay regions are counted: a skin with a hat and nothing else',
    counts.hat === 512 && counts.jacket === 0 && counts['right sleeve'] === 0
    && counts['left sleeve'] === 0 && counts['right trouser'] === 0 && counts['left trouser'] === 0,
    JSON.stringify(counts));
check('a picture that is not a skin is not counted as one', skinRegionCounts(skin, 2, 2) === null);

const corner = new Uint8Array(64 * 64 * 4);
corner[3] = 255;                                                        /* (0,0), the top-left */
const upsideDown = mirrored(corner, 64, 64);
check('mirroring a picture moves its top-left pixel to the bottom-left',
    upsideDown[(0 + 63 * 64) * 4 + 3] === 255 && upsideDown[3] === 0,
    'top ' + upsideDown[3] + ', bottom ' + upsideDown[(0 + 63 * 64) * 4 + 3]);
check('mirroring twice is the picture it started as',
    Buffer.compare(Buffer.from(mirrored(upsideDown, 64, 64)), Buffer.from(corner)) === 0);

/* A read that comes back with only its top rows filled is what makes a 3D layer mod
 * draw the hat and nothing else: every region below the last painted row is empty.
 * "Is the picture whole" is a property of the read, so the read reports it. */
const halfSkin = new Uint8Array(64 * 64 * 4);
for (let y = 0; y < 32; y++) for (let x = 0; x < 64; x++) halfSkin[(x + y * 64) * 4 + 3] = 255;
const half = pictureShape(halfSkin, 64, 64);
check('a picture that stops halfway says which row it stopped at',
    half.lastRow === 31 && half.painted === 32 * 64 && half.rows === 64, JSON.stringify(half));
const full = new Uint8Array(64 * 64 * 4).fill(255);
const whole = pictureShape(full, 64, 64);
check('a whole picture says its last row is painted', whole.lastRow === 63 && whole.painted === 64 * 64,
    JSON.stringify(whole));
const blank = pictureShape(new Uint8Array(64 * 64 * 4), 64, 64);
check('an empty read is named empty, not "complete"', blank.lastRow === -1 && blank.painted === 0,
    JSON.stringify(blank));

if (failures.length) {
    failures.forEach(f => console.log('  FAIL ' + f));
    console.log('\ngl: ' + pass + ' passed, ' + failures.length + ' failed');
    process.exit(1);
}
console.log('gl: ' + pass + ' passed, 0 failed');
console.log('GL OK — a mod reads the client\'s own texture back, and the client is left as it was');
