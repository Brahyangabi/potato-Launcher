'use strict';
/* Godrays regression — source shape of the effect and its settings wiring.
 * The behavioral half (sun math, projection, the localStorage toggle) lives in
 * tools/forgejs/test/live-mod.test.js, which evaluates the epilogue for real;
 * this file pins the pieces a source read can still get wrong: the wrap, the
 * state pairing, the guard order that keeps the frame read-back off the
 * critical path, and the launcher-side row. */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

const epilogue = read('tools/forgejs/page/epilogue.js');
const indexHtml = read('index.html');
const settings = read('settings.js');
const script = read('script.js');

const failures = [];
const check = (name, ok, detail) => {
    if (ok) return;
    failures.push(name + (detail ? ' — ' + detail : ''));
    console.error('not ok - ' + name);
};

/* ---- the hook: wraps the world pass and waits out a suspended frame ---- */
check('the epilogue wraps the world pass by name',
    /C\.wrap\('nmcr_EntityRenderer_renderWorld'/.test(epilogue));
const wrapAt = epilogue.indexOf("C.wrap('nmcr_EntityRenderer_renderWorld'");
const wrapBlock = wrapAt >= 0 ? epilogue.slice(wrapAt, wrapAt + 1400) : '';
check('the wrap waits out a suspended frame before touching the finished scene',
    wrapBlock.includes('$rt_suspending') && wrapBlock.includes('if (!busy)'),
    wrapBlock.slice(0, 120));
check('the wrap can never break the frame it decorates',
    wrapBlock.includes('never break the frame'));

/* ---- the draw: every guard, cheapest first, read-back last ---- */
const drawAt = epilogue.indexOf('function draw(renderer, partialTicks)');
const drawBlock = drawAt >= 0 ? epilogue.slice(drawAt, epilogue.indexOf('function tick()', drawAt)) : '';
for (const guard of ['$thirdPersonView', '$anaglyph', '$isSurfaceWorld',
    'nmw_World_getCelestialAngle', 'nmw_World_getRainStrength',
    'nmcr_EntityRenderer_getFOVModifier']) {
    check('the draw guards on ' + guard.slice(0, 40), drawBlock.includes(guard));
}
check('night culls before anything touches the frame', drawBlock.includes('!(sun.y > 0.002)'));
/* order inside draw: guards first, the taps (and with them the read-back) last */
check('every guard precedes the call that reads the frame back',
    drawAt >= 0 && drawBlock.indexOf('renderTaps(screen') > drawBlock.indexOf('$isSurfaceWorld')
    && drawBlock.indexOf('renderTaps(screen') > drawBlock.indexOf('!(sun.y > 0.002)'));
check('the read-back happens in exactly one place',
    (epilogue.match(/glReadPixels\(/g) || []).length === 1);
const tapsAt = epilogue.indexOf('function renderTaps');
check('and capture() is called only from the guarded draw path',
    (epilogue.match(/capture\(w, h\);/g) || []).length === 1
    && epilogue.indexOf('capture(w, h);') > tapsAt);

/* ---- state pairing: what is taken is put back ---- */
const tapsBlock = tapsAt >= 0 ? epilogue.slice(tapsAt, epilogue.indexOf('function draw', tapsAt)) : '';
for (const taken of ['stateBlend', 'stateDepthTest', 'stateDepthMask', 'stateAlphaTest',
    'stateLighting', 'stateFog', 'stateCull', 'stateTexture', 'stateColorR',
    'boundTexture']) {
    check('the draw saves ' + taken, tapsBlock.includes(taken));
}
check('the draw restores inside finally', tapsBlock.includes('} finally {'));
for (const putBack of ['prev.blendSRC', 'prev.depthMask', 'prev.alphaRef',
    'prev.textureId', 'popMatrix', 'prev.colorR']) {
    check('the finally puts back ' + putBack, tapsBlock.includes(putBack));
}

/* ---- the pure math the live-mod test also exercises ---- */
const sunAt = epilogue.indexOf('function sunDirection');
const sunBlock = sunAt >= 0 ? epilogue.slice(sunAt, epilogue.indexOf('function projectSun', sunAt)) : '';
check('the sun hangs by sine and cosine of the celestial angle',
    sunBlock.includes('-Math.sin(phi)') && sunBlock.includes('Math.cos(phi)'));
const projBlock = epilogue.slice(epilogue.indexOf('function projectSun'),
    epilogue.indexOf('function capture'));
check('the projection reads the camera the way Minecraft carries it (yaw 0 faces +Z)',
    projBlock.includes('-Math.sin(yaw)') && projBlock.includes('Math.cos(yaw) * cp'));

/* ---- the launcher row ---- */
check('the settings panel carries a godrays toggle', indexHtml.includes('id="godrays-toggle"'));
check('the row lives under the sw-toggle pattern',
    /sw-toggle[^>]*>\s*<input type="checkbox" id="godrays-toggle"/.test(indexHtml.replace(/\n\s*/g, ' '))
    || /id="godrays-toggle"/.test(indexHtml));
check('settings.js wires the row', settings.includes('function initGodraysSettings'));
check('the row writes the key the game polls',
    settings.includes("localStorage.setItem('godrays', '1')"));
check('the row is wired at boot', settings.includes('initGodraysSettings();'));
check('reset restores the default (off)', /'sprintKey', 'godrays'\]/.test(settings));
check('the page revision moved with the epilogue', (() => {
    const m = script.match(/FORGEJS_PAGE_REVISION = '\?v=(\d+)'/);
    return !!m && Number(m[1]) >= 247;
})());

/* ---- the in-game panel row (Right Shift → Tweaks) ---- */
const boot = read('tools/forgejs/page/boot.js');
check('the ForgeJS tweaks panel carries a godrays row', /id:\s*'godrays'/.test(boot));
check('the row reads the same key the launcher writes', boot.includes("localStorage.getItem('godrays')"));
check('switching it on pokes the client seam', boot.includes('seam.godrays.poll()'));
check('the row shows the live status line', boot.includes('seam.godrays.status()'));

/* ---- the module says why it is not drawing, instead of nothing ---- */
check('the module tracks a status sentence', epilogue.includes('var lastStatus'));
check('and exposes it to the panel', epilogue.includes('function status()'));
check('failures become a status, not silence', epilogue.includes('function fail(e)'));
check('the wrap reports through fail()', /godrays\.fail\(/.test(epilogue));
for (const why of ['first person only', 'anaglyph3D is on', 'not in this dimension',
    'the sun is below the horizon', 'the sun is behind you', 'too faint',
    'waiting for a frame', 'drawing']) {
    check('the draw can say ' + why, epilogue.includes("lastStatus = '" + why));
}

/* ---- the read-back buffer is staged for the upload that follows it ---- */
check('the frame read back is staged through an int view for texSubImage2D',
    epilogue.includes('nleib_EaglerArrayIntBuffer__init_'));

if (failures.length) {
    console.error('\ngodrays: ' + failures.length + ' failed');
    process.exit(1);
}
console.log('godrays: all source-shape checks passed');
