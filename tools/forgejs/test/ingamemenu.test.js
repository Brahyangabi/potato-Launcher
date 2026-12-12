#!/usr/bin/env node
/* Forge's pause-menu layout, taken from GuiIngameMenu.java.patch, and the
 * collision check that a hand-rolled button learns the hard way. */
const assert = require('assert');
const menu = require('../forge/gui/ingamemenu');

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

/* the scaled size from the crash report: 326 x 328 */
const W = 326;
const H = 328;
const buttons = menu.layout(W, H);
const at = id => buttons.find(b => b.id === id);

/* H/4 = 82 for a 328-high scaled screen; -16 gives the rows the client reports
 * in its own button table (90 / 114 / 138 / 162 / 186) */
check('rows are H/4 + {24,48,72,96,120} - 16', () => {
  assert.strictEqual(at(4).y, 90);
  assert.strictEqual(at(5).y, 114);
  assert.strictEqual(at(6).y, 114);
  assert.strictEqual(at(7).y, 138);
  assert.strictEqual(at(0).y, 162);
  assert.strictEqual(at(12).y, 162);
  assert.strictEqual(at(1).y, 186);
});

check('columns are W/2-100 and W/2+2, widths 200 or 98', () => {
  assert.strictEqual(at(4).x, 63);
  assert.strictEqual(at(12).x, 165);
  assert.strictEqual(at(4).w, 200);
  assert.strictEqual(at(12).w, 98);
  assert.deepStrictEqual(at(12), Object.assign({}, at(12), { x: 165, y: 162, w: 98, h: 20 }));
});

check('Mod Options sits in the right half of the Options row, as in the patch', () => {
  assert.strictEqual(at(12).label, 'fml.menu.modoptions');
  assert.strictEqual(at(12).x, at(0).x + 102);
  assert.strictEqual(at(12).y, at(0).y);
});

check('Open to LAN gets its own full-width row above Options', () => {
  assert.strictEqual(at(7).w, 200);
  assert.strictEqual(at(7).y, 138);
  assert.ok(at(7).y < at(0).y);
});

check('shareToLan is gated on a running integrated server that is not public', () => {
  assert.strictEqual(at(7).enabled, true);
  assert.strictEqual(menu.layout(W, H, { integratedServerRunning: false }).find(b => b.id === 7).enabled, false);
  assert.strictEqual(menu.layout(W, H, { lanPublic: true }).find(b => b.id === 7).enabled, false);
});

check('rowOffset shifts every row, like vanilla i', () => {
  const shifted = menu.layout(W, H, { rowOffset: 8 });
  assert.strictEqual(shifted.find(b => b.id === 4).y, 114);
  assert.strictEqual(shifted.find(b => b.id === 12).y, 186);
});

check('clicking 12 returns the in-game mod options screen', () => {
  const action = menu.actionPerformed(12, {
    parent: { name: 'pause' },
    mods: [{ modid: 'appleskin', name: 'AppleSkin', version: '1.0.14', hasConfig: true }]
  });
  assert.strictEqual(action.screen, 'fml:mods');
  assert.strictEqual(action.kind, 'GuiIngameModOptions');
  assert.strictEqual(action.entries.length, 1);
  assert.strictEqual(action.entries[0].modid, 'appleskin');
  assert.strictEqual(action.buttons[1].enabled, true);
});

check('every other id maps to its screen and unknown ids do nothing', () => {
  assert.strictEqual(menu.actionPerformed(4).screen, 'resume');
  assert.strictEqual(menu.actionPerformed(0).screen, 'options');
  assert.strictEqual(menu.actionPerformed(5).screen, 'advancements');
  assert.strictEqual(menu.actionPerformed(6).screen, 'stats');
  assert.strictEqual(menu.actionPerformed(7).screen, 'lan');
  assert.strictEqual(menu.actionPerformed(1).screen, 'mainMenu');
  assert.strictEqual(menu.actionPerformed(99), null);
});

/* EaglercraftX's own pause menu, as measured in game: rows +8 / +32 / +56 /
 * +80 / +104, with Invite in the right half of the Options row. */
const clientButtons = [
  { id: 4, label: 'Back to Game', x: 63, y: 90, w: 200, h: 20 },
  { id: 5, label: 'Advancements', x: 63, y: 114, w: 98, h: 20 },
  { id: 6, label: 'Statistics', x: 165, y: 114, w: 98, h: 20 },
  { id: 0, label: 'Options...', x: 63, y: 162, w: 98, h: 20 },
  { id: 7, label: 'Invite', x: 165, y: 162, w: 98, h: 20 },
  { id: 1, label: 'Save and Quit to Title', x: 63, y: 186, w: 200, h: 20 }
];

check('the collision with the client menu is detected, not drawn over', () => {
  const clash = menu.conflicts(buttons, clientButtons);
  assert.ok(clash.length >= 1);
  const mods = clash.find(c => c.forge.id === 12);
  assert.ok(mods, 'Mod Options collides with Invite');
  assert.strictEqual(mods.client.label, 'Invite');
});

check('the freed LAN row is a free home for Mod Options on this client', () => {
  const { slot, used } = menu.freeSlotForModOptions(buttons, clientButtons);
  assert.strictEqual(used, 'forge-lan-row');
  assert.deepStrictEqual([slot.x, slot.y, slot.w, slot.h], [63, 138, 200, 20]);
});

check('with the server-info button present, the LAN row is taken too', () => {
  const withServerInfo = clientButtons.concat([{ id: 9, label: 'Server Info', x: 63, y: 138, w: 200, h: 20 }]);
  const res = menu.freeSlotForModOptions(buttons, withServerInfo);
  assert.strictEqual(res.slot, null);
  assert.ok(res.clash.length >= 1);
});

check('no client buttons means no collisions and Forge keeps its own slot', () => {
  assert.deepStrictEqual(menu.conflicts(buttons, []), []);
  assert.strictEqual(menu.freeSlotForModOptions(buttons, []).used, 'forge-modoptions');
});

check('modList() turns jar contracts into GuiIngameModOptions entries', () => {
  const list = menu.modList([
    { mod: { modid: 'appleskin', name: 'AppleSkin', version: '1.0.14', description: 'food' },
      configClasses: ['squeek.appleskin.ModConfig'], handlers: [{}, {}], phases: ['preInit', 'init'] }
  ]);
  assert.deepStrictEqual(list[0], {
    modid: 'appleskin', name: 'AppleSkin', version: '1.0.14', description: 'food',
    hasConfig: true, phases: ['preInit', 'init'], handlers: 2
  });
});

console.log('\ningamemenu: ' + pass + ' passed, ' + fail + ' failed');
if (fail) process.exit(1);
