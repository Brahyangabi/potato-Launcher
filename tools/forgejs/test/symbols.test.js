#!/usr/bin/env node
/* Class table + hierarchy-aware resolution.
 *
 * The fixture is a hand-written bundle fragment in the same shape TeaVM emits,
 * so the parser is tested against metadata syntax rather than against a regex
 * that happens to match one build. */
const assert = require('assert');
const { classTable, packagesOf } = require('../symbols/metadata');
const { createResolver, report, render, parseRef } = require('../symbols/resolve');

let pass = 0;
let fail = 0;
function check(name, fn) {
  try {
    fn();
    pass++;
    console.log('  ok   ' + name);
  } catch (e) {
    fail++;
    console.log('  FAIL ' + name + ' — ' + (e && e.message));
  }
}

const BUNDLE = `
function $rt_packages(data) { }
$rt_packages([-1, "net", 0, "minecraft", 1, "client", 2, "gui", -1, "java", 4, "lang"]);

function $rt_metadata(data) { }
$rt_metadata([jl_Object, "Object", 5, 0, [], 0, 3, [0,0,0], 0, 0,
    nmcg_GuiScreen, "GuiScreen", 3, jl_Object, [], 0, 3, [0,0,0], 0, 0,
    nmcg_GuiIngameMenu, "GuiIngameMenu", 3, nmcg_GuiScreen, [], 0, 3, [0,0,0], 0, 0,
    nmcg_GuiButton, "GuiButton", 3, nmcg_GuiScreen, [], 0, 3, [0,0,0], 0, 0]);

function nmcg_GuiScreen__init_() { }
function nmcg_GuiScreen_drawScreen() { }
function nmcg_GuiScreen_getStringWidth() { }
function nmcg_GuiIngameMenu_drawScreen() { }
function nmcg_GuiIngameMenu__init_0() { }
function nmcg_GuiScreen_initGui() { }
`;

const table = classTable(BUNDLE);
const functions = new Set(BUNDLE.match(/function (nm\w+|jl_\w+)/g).map(s => s.slice(9)));

check('packages rebuild the prefix table', () => {
  const p = packagesOf(BUNDLE);
  assert.strictEqual(p[0], 'net.');
  assert.strictEqual(p[3], 'net.minecraft.client.gui.');
  assert.strictEqual(p[5], 'java.lang.');
});

check('classes map JS names to java names, unnamed classes included', () => {
  assert.strictEqual(table.byJava.get('net.minecraft.client.gui.GuiIngameMenu').js, 'nmcg_GuiIngameMenu');
  assert.strictEqual(table.byJs.get('jl_Object').java, 'java.lang.Object');
  assert.strictEqual(table.named, 4);
});

check('superclass chain walks to the root', () => {
  assert.deepStrictEqual(table.javaChain('nmcg_GuiIngameMenu'),
    ['net.minecraft.client.gui.GuiIngameMenu', 'net.minecraft.client.gui.GuiScreen', 'java.lang.Object']);
  assert.strictEqual(table.chain('nmcg_GuiIngameMenu').length, 3);
});

check('parseRef handles method refs, class refs and inner names', () => {
  assert.deepStrictEqual(parseRef('net.minecraft.client.gui.GuiScreen#drawScreen (FII)V'),
    { owner: 'net.minecraft.client.gui.GuiScreen', member: 'drawScreen', desc: '(FII)V' });
  assert.strictEqual(parseRef('net/minecraft/client/gui/GuiScreen').owner, 'net.minecraft.client.gui.GuiScreen');
  assert.strictEqual(parseRef('a.b.C#d').member, 'd');
});

const resolver = createResolver({ table, functions });

check('a symbol declared on the owner resolves on the owner', () => {
  const r = resolver.resolve('net.minecraft.client.gui.GuiIngameMenu#drawScreen');
  assert.strictEqual(r.resolved, true);
  assert.strictEqual(r.symbol, 'nmcg_GuiIngameMenu_drawScreen');
  assert.deepStrictEqual(r.via, ['nmcg_GuiIngameMenu']);
});

check('a symbol declared on a superclass resolves through inheritance', () => {
  const r = resolver.resolve('net.minecraft.client.gui.GuiIngameMenu#getStringWidth');
  assert.strictEqual(r.resolved, true);
  assert.strictEqual(r.symbol, 'nmcg_GuiScreen_getStringWidth');
  assert.deepStrictEqual(r.via, ['nmcg_GuiIngameMenu', 'nmcg_GuiScreen']);
});

check('a constructor resolves to any __init_ of the class', () => {
  const r = resolver.resolve('net.minecraft.client.gui.GuiIngameMenu#<init>');
  assert.strictEqual(r.resolved, true);
  assert.strictEqual(r.js, 'nmcg_GuiIngameMenu');
});

check('a class with no constructor of its own constructs through its ancestor', () => {
  const r = resolver.resolve('net.minecraft.client.gui.GuiButton#<init>');
  assert.strictEqual(r.resolved, true);
  assert.strictEqual(r.js, 'nmcg_GuiScreen');
  assert.strictEqual(r.inherited, true);
  const own = resolver.resolve('net.minecraft.client.gui.GuiIngameMenu#<init>');
  assert.strictEqual(own.inherited, false);
});

check('a symbol that kept its srg name still resolves', () => {
  /* the client mixes deobf and srg function names; both are real symbols */
  const r = resolver.resolve('net.minecraft.client.gui.GuiScreen#func_146281_b');
  assert.strictEqual(r.resolved, false);
  const srgResolver = createResolver({
    table,
    functions: new Set(functions).add('nmcg_GuiScreen_func_146281_b')
  });
  assert.strictEqual(srgResolver.resolve('net.minecraft.client.gui.GuiScreen#func_146281_b').resolved, true);
});

check('an alias maps a class this build moved', () => {
  const withAlias = createResolver({
    table,
    functions,
    aliases: new Map([
      ['net.minecraft.client.renderer.GlStateManager', 'net.minecraft.client.gui.GuiScreen']
    ])
  });
  /* the alias is followed for both the class and its members */
  const cls = withAlias.resolve('net.minecraft.client.renderer.GlStateManager', 'class');
  assert.strictEqual(cls.resolved, true);
  assert.strictEqual(cls.js, 'nmcg_GuiScreen');
  const method = withAlias.resolve('net.minecraft.client.renderer.GlStateManager#drawScreen');
  assert.strictEqual(method.resolved, true);
  assert.strictEqual(method.symbol, 'nmcg_GuiScreen_drawScreen');
});

check('a genuine miss stays a miss, with a reason', () => {
  const r = resolver.resolve('net.minecraft.client.gui.GuiIngameMenu#flushToDisk');
  assert.strictEqual(r.resolved, false);
  assert.ok(/no symbol/.test(r.reason));
});

check('an unknown class is reported as such, not guessed', () => {
  const r = resolver.resolve('net.minecraft.client.gui.GuiNotHere#drawScreen');
  assert.strictEqual(r.resolved, false);
  assert.ok(/owner class/.test(r.reason));
  const c = resolver.resolve('net.minecraft.entity.Entity', 'class');
  assert.strictEqual(c.resolved, false);
});

check('fields are marked unverifiable rather than resolved or missing', () => {
  const r = resolver.resolve('net.minecraft.client.gui.GuiScreen#width', 'field');
  assert.strictEqual(r.resolved, null);
  assert.strictEqual(r.ownerKnown, true);
  assert.ok(/live instance/.test(r.reason));
});

check('the report separates own, inherited and missing symbols', () => {
  const rep = report(resolver, [{
    cls: 'demo.Hud',
    refs: {
      classes: ['net.minecraft.client.gui.GuiIngameMenu', 'net.minecraft.client.gui.GuiNope'],
      methods: [
        'net.minecraft.client.gui.GuiIngameMenu#drawScreen',
        'net.minecraft.client.gui.GuiIngameMenu#getStringWidth',
        'net.minecraft.client.gui.GuiIngameMenu#flushToDisk'
      ],
      fields: ['net.minecraft.client.gui.GuiScreen#width']
    }
  }]);
  assert.strictEqual(rep.totals.methods.resolved, 2);
  assert.strictEqual(rep.totals.methods.inherited, 1);
  assert.strictEqual(rep.totals.methods.missing, 1);
  assert.strictEqual(rep.totals.classes.resolved, 1);
  assert.strictEqual(rep.totals.classes.missing, 1);
  assert.strictEqual(rep.totals.fields.unverifiable, 1);
  const text = render(rep, 'demo');
  assert.ok(/1 missing/.test(text));
  assert.ok(/GuiIngameMenu#flushToDisk/.test(text), 'missing symbol is named in the render');
});

check('a rename table resolves srg names', () => {
  const srg = createResolver({
    table,
    functions,
    rename: new Map([['func_146278_c', 'drawScreen']])
  });
  assert.strictEqual(srg.resolve('net.minecraft.client.gui.GuiIngameMenu#func_146278_c').resolved, true);
});

check('a malformed metadata group does not invent classes', () => {
  const broken = '$rt_metadata([nmcg_Thing, "Thing", 0, jl_Object, OOPS]);';
  const t = classTable(broken);
  assert.strictEqual(t.byJs.has('nmcg_Thing'), false);
});

console.log('\nsymbols: ' + pass + ' passed, ' + fail + ' failed');
if (fail) process.exit(1);
