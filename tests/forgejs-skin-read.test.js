#!/usr/bin/env node
/**
 * A 3D layer mod, end to end: read the player's skin out of the GPU, extrude it.
 *
 * 3dSkinLayers does two things that meet at this port's seams — it asks the GPU
 * for the skin's pixels (`glGetTexImage`, which WebGL has no call for, so the seam
 * attaches the client's own texture to a framebuffer) and it builds a cube for
 * every opaque pixel of each of the six overlay regions of a 64x64 skin.
 *
 * Both halves work on their own; this file runs the jar's own code through both,
 * with nothing faked but the GPU, because "the head is 3D and the arms are flat"
 * has two very different causes that look identical from the outside:
 *
 *   * the picture has no opaque pixels in the sleeve/jacket/trouser regions, so
 *     there is nothing to extrude — that is the mod behaving correctly, and real
 *     Forge on the same skin draws the same flat arms;
 *   * the port lost the picture, so a skin that does have those pixels extrudes
 *     nothing.
 *
 * The first check is the one that separates them: a normal skin — every pixel
 * painted, as a player's skin is — must come back with cubes for every part.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const zip = require('../tools/mod2efi/lib/zip');
const { JarModule } = require('../tools/forgejs/jvm/bind');
const { createRuntime } = require('../tools/forgejs/forge/runtime');
const { createGl } = require('../tools/forgejs/forge/gl');
const srgModule = require('../tools/forgejs/symbols/srg');

let pass = 0;
const failures = [];
const check = (label, cond, extra) => {
    if (cond) pass++;
    else failures.push(label + (extra !== undefined ? ' — ' + extra : ''));
};

const ROOT = path.join(__dirname, '..');
const JAR = path.join(ROOT, '3dSkinLayers-forge-mc1.12.2-1.2.0.jar');

/* ---------- the client's GPU, holding one 64x64 skin ---------- */
const SKIN_ID = 3;
const textures = { [SKIN_ID]: { $ptr0: { name: 'the player\'s skin' }, $width5: 64, $height6: 64 } };
const state = { bound: { data: [SKIN_ID, 0, 0, 0] }, active: 0 };
const textureMap = {
    $size6: 8,
    $values4: {
        data: (() => {
            const values = new Array(8).fill(null);
            Object.keys(textures).forEach(id => { values[Number(id) - 1] = textures[id]; });
            return values;
        })()
    }
};

let picture = null;
const calls = [];
const fakeContext = {
    FRAMEBUFFER: 0x8d40, COLOR_ATTACHMENT0: 0x8ce0, TEXTURE_2D: 0x0de1,
    RGBA: 0x1908, UNSIGNED_BYTE: 0x1401, FRAMEBUFFER_COMPLETE: 0x8cd5,
    getParameter: () => null,
    createFramebuffer: () => ({}),
    bindFramebuffer: () => {},
    framebufferTexture2D: (target, attachment, kind, texture) => { calls.push(['attach', texture && texture.name]); },
    checkFramebufferStatus: () => 0x8cd5,
    /* WebGL hands a texture back the way it was uploaded: the first row first */
    readPixels: (x, y, w, h, format, type, out) => {
        calls.push(['readPixels', w, h, out.length]);
        out.set(picture.subarray(0, out.length));
    },
    deleteFramebuffer: () => {}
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
const srg = srgModule.fromJson(fs.readFileSync(path.join(ROOT, 'tools/forgejs/data/mcp-1.12.2.json'), 'utf8'));
const runtime = createRuntime({ loadedMods: [], gl, srg });
const files = zip.readAll(fs.readFileSync(JAR));
const jar = new JarModule({ files, runtime });
runtime.useJar(jar);

/* The mod's shape tables are `Vec3i`s, which are the client's class. Everything
 * else here is the jar's own code; this is the one client object it needs. */
runtime.client.useConstructor((owner, desc, args) => owner === 'net.minecraft.util.math.Vec3i'
    ? { ok: true, value: { $x: args[0] | 0, $y: args[1] | 0, $z: args[2] | 0 } }
    : { ok: false });
[['getX', '$x'], ['getY', '$y'], ['getZ', '$z']].forEach(([name, field]) => {
    runtime.client.mount('net.minecraft.util.math.Vec3i', name, receiver => receiver[field] | 0);
});

/* ---------- the jar's own calls ---------- */
const IMAGE = 'dev.tr7zw.skinlayers.opengl.NativeImage';
const WRAPPER = 'dev/tr7zw/skinlayers/render/SolidPixelWrapper';
const WRAP_DESC = '(Ldev/tr7zw/skinlayers/opengl/NativeImage;IIIIIZF)'
    + 'Ldev/tr7zw/skinlayers/render/CustomizableModelPart;';

/* the six regions `SkinUtil.setup3dLayers` and the head layer ask for, copied
 * from the jar's own `wrapBox` calls: width, height, depth, u, v */
const PARTS = {
    hat: [8, 8, 8, 32, 0, 0.6],
    'left leg': [4, 12, 4, 0, 48, 0],
    'right leg': [4, 12, 4, 0, 32, 0],
    'left sleeve': [3, 12, 4, 48, 48, 0],
    'right sleeve': [3, 12, 4, 40, 32, 0],
    jacket: [8, 12, 4, 16, 32, 0]
};

/** a skin whose pixels are painted where `paint` says so, read and extruded the
 *  way the mod does it: allocate the image, download the bound texture, wrap each region */
function extrude(paint) {
    picture = new Uint8Array(64 * 64 * 4);
    for (let y = 0; y < 64; y++) {
        for (let x = 0; x < 64; x++) {
            const at = (x + y * 64) * 4;
            picture[at] = 200;
            picture[at + 1] = 160;
            picture[at + 2] = 130;
            picture[at + 3] = paint(x, y) ? 255 : 0;
        }
    }
    const image = jar.instanceOf(IMAGE);
    jar.invokeJar(IMAGE, '<init>', '(IIZ)V', [64, 64, false], image);
    /* the mod binds the skin first, then asks for level 0 of what is bound */
    jar.invokeJar(IMAGE, 'downloadTexture', '(IZ)V', [0, false], image);
    const counts = {};
    Object.keys(PARTS).forEach(name => {
        const args = PARTS[name];
        const box = jar.invokeJar(WRAPPER, 'wrapBox', WRAP_DESC,
            [image, args[0], args[1], args[2], args[3], args[4], name !== 'hat', args[5]], undefined);
        const cubes = box && box.$fields && box.$fields.get('cubes');
        counts[name] = cubes && cubes.items ? cubes.items.length : -1;
    });
    return counts;
}

/* ---------- a normal skin ---------- */
const normal = extrude(() => true);
check('the read went through the port, at the size the client recorded',
    calls.some(c => c[0] === 'readPixels' && c[1] === 64 && c[2] === 64 && c[3] === 64 * 64 * 4),
    JSON.stringify(calls));
check('the port read the skin the client had bound, not another texture',
    calls.some(c => c[0] === 'attach' && c[1] === 'the player\'s skin'), JSON.stringify(calls));
check('a normal skin — every pixel painted — gets cubes for all six parts',
    normal.hat > 0 && normal['left leg'] > 0 && normal['right leg'] > 0
    && normal['left sleeve'] > 0 && normal['right sleeve'] > 0 && normal.jacket > 0,
    JSON.stringify(normal));
check('and the counts are the ones the six regions hold', JSON.stringify(normal) === JSON.stringify({
    hat: 384, 'left leg': 224, 'right leg': 224, 'left sleeve': 192, 'right sleeve': 192, jacket: 352
}), JSON.stringify(normal));

/* ---------- a skin with nothing in the sleeve regions ---------- */
const hatOnly = extrude((x, y) => y < 16 && x >= 32);
check('a picture with no sleeve, trouser or jacket pixels builds the head and nothing else',
    hatOnly.hat === 384 && hatOnly['left sleeve'] === 0 && hatOnly['right sleeve'] === 0
    && hatOnly['left leg'] === 0 && hatOnly['right leg'] === 0 && hatOnly.jacket === 0,
    JSON.stringify(hatOnly));

/* ---------- a picture the read lost the bottom of ---------- */
/* This is the shape of the complaint — "the head is 3D and the arms are flat" —
 * produced by a picture whose bottom half never arrived: the hat is in the top
 * rows, the sleeves, trousers and jacket are all below row 32. So the symptom says
 * the regions are empty, and what it does not say is *why* they are empty. */
const shortRead = extrude((x, y) => y < 32);
check('a picture whose bottom half is missing builds the head and leaves the other five flat',
    shortRead.hat === 384 && shortRead.jacket === 0 && shortRead['left sleeve'] === 0
    && shortRead['right sleeve'] === 0 && shortRead['left leg'] === 0 && shortRead['right leg'] === 0,
    JSON.stringify(shortRead));

if (failures.length) {
    failures.forEach(f => console.log('  FAIL ' + f));
    console.log('\nskin read: ' + pass + ' passed, ' + failures.length + ' failed');
    process.exit(1);
}
console.log('skin read: ' + pass + ' passed, 0 failed');
console.log('SKIN READ OK — the jar reads the client\'s skin and extrudes every region that has pixels');
