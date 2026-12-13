#!/usr/bin/env node
/**
 * A mixin's own interface, called on the client's object.
 *
 * 3dSkinLayers declares `PlayerEntityModelAccessor` and its `PlayerRendererMixin`
 * adds `hasThinArms()` to `RenderPlayer`. Its body renderer then asks for it in the
 * *constructor*, before it builds a single layer:
 *
 *     public BodyLayerFeatureRenderer(RenderPlayer renderer) {
 *         this.bodyLayers = new ArrayList<>();
 *         this.playerRenderer = renderer;
 *         this.thinArms = ((PlayerEntityModelAccessor) renderer).hasThinArms();
 *         this.bodyLayers.add(new Layer(0, false, LEFT_PANTS_LEG, LEGS, ...));
 *         ...
 *
 * The interface is the mod's own name, so it is in neither the client's class table
 * nor the JDK. A port that cannot answer it does not fail loudly and stop: the
 * constructor throws inside the client's renderer setup, the renderer object still
 * exists, its `renderLayers` is still called every frame — and it iterates a list
 * that was never filled. The visible result is a player whose head and first-person
 * arm are 3D and whose body, sleeves and trousers are flat, with every counter
 * saying the renderer ran.
 *
 * This file pins both halves: the call is answered from the client's object (the
 * class the mixin was merged into), and the layer list is built when it is.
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
const JAR = '3dSkinLayers-forge-mc1.12.2-1.2.0.jar';
const BODY = 'dev.tr7zw.skinlayers.renderlayers.BodyLayerFeatureRenderer';
const ACCESSOR = 'dev.tr7zw.skinlayers.accessor.PlayerEntityModelAccessor';
const RENDER_PLAYER = 'net.minecraft.client.renderer.entity.RenderPlayer';

/** a runtime with the mod, and a client made of the few objects the renderer reads */
function build() {
    const gl = createGl({ bridge: { lookup: () => null } });
    const srg = srgModule.fromJson(fs.readFileSync(path.join(ROOT, 'tools/forgejs/data/mcp-1.12.2.json'), 'utf8'));
    const runtime = createRuntime({ loadedMods: [], gl, srg });
    const jar = new JarModule({
        files: zip.readAll(fs.readFileSync(path.join(ROOT, JAR))), runtime
    });
    runtime.useJar(jar);

    /* the shape tables are `Vec3i`s, the client's class */
    runtime.client.useConstructor((owner, desc, args) => owner === 'net.minecraft.util.math.Vec3i'
        ? { ok: true, value: { $x: args[0] | 0, $y: args[1] | 0, $z: args[2] | 0 } }
        : { ok: false });
    [['getX', '$x'], ['getY', '$y'], ['getZ', '$z']].forEach(([name, field]) => {
        runtime.client.mount('net.minecraft.util.math.Vec3i', name, receiver => receiver[field] | 0);
    });

    const part = () => ({ $isHidden: 0, $showModel: 1, $boxList: [] });
    const model = {
        $bipedHead: part(), $bipedBody: part(), $bipedLeftArm: part(), $bipedRightArm: part(),
        $bipedLeftLeg: part(), $bipedRightLeg: part()
    };
    const renderPlayer = { $mainModel: model, getMainModel: () => model };

    runtime.client.mount(RENDER_PLAYER, 'getMainModel', () => model);
    runtime.client.mount(RENDER_PLAYER, 'hasThinArms', () => false);
    runtime.client.mount('net.minecraft.client.Minecraft', 'getMinecraft', () => ({ $world: null, $player: null }));
    runtime.client.mount('net.minecraft.client.entity.AbstractClientPlayer', 'isWearing', () => true);
    ['LEFT_PANTS_LEG', 'RIGHT_PANTS_LEG', 'LEFT_SLEEVE', 'RIGHT_SLEEVE', 'JACKET'].forEach(name => {
        runtime.client.mount('net.minecraft.entity.player.EnumPlayerModelParts', name, () => ({ $name: name }));
    });
    return { runtime, jar, renderPlayer };
}

/** the mod's body renderer, born the way the client's mixin gives birth to it */
function construct(jar, renderPlayer) {
    const renderer = jar.instanceOf(BODY);
    jar.invokeJar(BODY, '<init>', '(L' + RENDER_PLAYER.replace(/\./g, '/') + ';)V', [renderPlayer], renderer);
    return renderer;
}

/* ---------- an interface the mixin merged into the client's class ---------- */
{
    const { jar, renderPlayer } = build();
    jar.mixinInterfaces.set(ACCESSOR, RENDER_PLAYER);

    let renderer = null;
    let failure = null;
    try { renderer = construct(jar, renderPlayer); } catch (error) { failure = error; }
    check('a mixin interface is answered by the client class it was merged into',
        failure === null, failure && failure.message);

    const layers = renderer && renderer.$fields.get('bodyLayers');
    check('the body renderer builds its five layers once the interface answers',
        layers && layers.items && layers.items.length === 5,
        layers && layers.items ? layers.items.length + ' layers' : String(layers));
    check('and it remembers the answer it was given', renderer && !renderer.$fields.get('thinArms'),
        renderer && String(renderer.$fields.get('thinArms')));
}

/* ---------- the same call, unanswered: the shape of the bug ---------- */
{
    const { jar, renderPlayer } = build();
    /* no mapping: the interface is a name nothing in this build knows */
    let failure = null;
    let renderer = null;
    try { renderer = construct(jar, renderPlayer); } catch (error) { failure = error; }
    check('an interface nothing implements is reported by name, not swallowed',
        !!failure && /PlayerEntityModelAccessor/.test(String(failure.message)), failure && failure.message);
    const layers = renderer && renderer.$fields.get('bodyLayers');
    check('and a renderer whose constructor stopped has no layers to draw, though it exists',
        !layers || !layers.items || layers.items.length === 0,
        layers && layers.items ? layers.items.length + ' layers' : 'no list');
}

if (failures.length) {
    failures.forEach(f => console.log('  FAIL ' + f));
    console.log('\nbody layer: ' + pass + ' passed, ' + failures.length + ' failed');
    process.exit(1);
}
console.log('body layer: ' + pass + ' passed, 0 failed');
console.log('BODY LAYER OK — a mixin\'s interface is answered by the client object, and its layers get built');
