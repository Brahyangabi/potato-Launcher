/* Forge 1.12.2's `GuiIngameMenu`, ported as data plus dispatch.
 *
 * Source: patches/minecraft/net/minecraft/client/gui/GuiIngameMenu.java.patch
 *
 *   this.buttonList.add(new GuiButton(4,  W/2-100, H/4+24-16,            "menu.returnToGame"));
 *   this.buttonList.add(new GuiButton(0,  W/2-100, H/4+96-16,  98, 20,   "menu.options"));
 *   this.buttonList.add(new GuiButton(12, W/2+2,   H/4+96+i,   98, 20,   "fml.menu.modoptions"));
 *   GuiButton lan = this.addButton(
 *        new GuiButton(7, W/2-100, H/4+72-16, 200, 20, "menu.shareToLan"));
 *   this.buttonList.add(new GuiButton(5,  W/2-100, H/4+48-16,  98, 20,   "gui.advancements"));
 *   this.buttonList.add(new GuiButton(6,  W/2+2,   H/4+48-16,  98, 20,   "gui.stats"));
 *   // id 12 -> FMLClientHandler.instance().showInGameModOptions(this);
 *
 * Two things this makes explicit rather than discovering them in game:
 *
 *  1. Forge puts Mod Options in the *right half of the Options row* and moves
 *     "Open to LAN" to its own full-width row above it. EaglercraftX's own
 *     pause menu has already spent that right half on "Invite", so the layouts
 *     are not compatible slot for slot — `conflicts()` says so instead of
 *     drawing one button on top of another (which is how a hand-made demo
 *     ends up with a "Mods" label that quits the world).
 *  2. `i` is vanilla's own row offset for this menu; it is -16 on the normal
 *     path. It is a parameter here because inventing a constant and calling it
 *     "Forge's layout" is exactly the kind of guess this port is avoiding.
 */

const ID = {
  returnToGame: 4,
  options: 0,
  modOptions: 12,
  shareToLan: 7,
  advancements: 5,
  stats: 6,
  returnToMenu: 1
};

const LABEL = {
  4: 'menu.returnToGame',
  0: 'menu.options',
  12: 'fml.menu.modoptions',
  7: 'menu.shareToLan',
  5: 'gui.advancements',
  6: 'gui.stats',
  1: 'menu.returnToMenu'
};

/**
 * The menu as Forge lays it out, in the order Forge adds the buttons.
 *
 * @param {number} width scaled GUI width
 * @param {number} height scaled GUI height
 * @param {object} [opts]
 * @param {number} [opts.rowOffset=-16] vanilla's `i`
 * @param {boolean} [opts.integratedServerRunning=true] gates "Open to LAN"
 * @param {boolean} [opts.lanPublic=false]
 */
function layout(width, height, opts = {}) {
  const i = opts.rowOffset == null ? -16 : opts.rowOffset;
  const W = width | 0;
  const H = height | 0;
  const left = (W / 2 | 0) - 100;
  const right = (W / 2 | 0) + 2;
  const row = v => ((H / 4 | 0) + v) + i;
  const integrated = opts.integratedServerRunning !== false;

  return [
    { id: ID.returnToGame, label: LABEL[4], x: left, y: row(24), w: 200, h: 20, enabled: true },
    { id: ID.options, label: LABEL[0], x: left, y: row(96), w: 98, h: 20, enabled: true },
    { id: ID.modOptions, label: LABEL[12], x: right, y: row(96), w: 98, h: 20, enabled: true },
    { id: ID.shareToLan, label: LABEL[7], x: left, y: row(72), w: 200, h: 20,
      enabled: integrated && !opts.lanPublic },
    { id: ID.advancements, label: LABEL[5], x: left, y: row(48), w: 98, h: 20, enabled: true },
    { id: ID.stats, label: LABEL[6], x: right, y: row(48), w: 98, h: 20, enabled: true },
    { id: ID.returnToMenu, label: LABEL[1], x: left, y: row(120), w: 200, h: 20, enabled: true }
  ];
}

/**
 * Buttons in `existing` (the client's own menu, e.g. EaglercraftX's) that sit
 * on top of a Forge slot. Returns the collisions, with the Forge button named.
 *
 * A collision is not cosmetic: the later button draws over the earlier one and
 * the earlier one still wins the hit test, so the user sees one label and
 * presses another. Report it, do not draw it.
 */
function conflicts(forgeButtons, existing = []) {
  const out = [];
  const overlaps = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  for (const f of forgeButtons) {
    for (const e of existing) {
      if (overlaps(f, e)) {
        out.push({
          forge: { id: f.id, label: f.label, x: f.x, y: f.y, w: f.w, h: f.h },
          client: { id: e.id, label: e.label || e.text, x: e.x, y: e.y, w: e.w, h: e.h }
        });
      }
    }
  }
  return out;
}

/**
 * Where Forge's mod-options button may go without landing on a client button.
 * Preference order: Forge's own slot, then the full-width row it freed for
 * "Open to LAN" (empty in EaglercraftX unless the server-info option is on),
 * then anywhere the caller allows.
 */
function freeSlotForModOptions(forgeButtons, existing, opts = {}) {
  const mods = forgeButtons.find(b => b.id === ID.modOptions);
  const lan = forgeButtons.find(b => b.id === ID.shareToLan);
  const candidates = [mods, lan].filter(Boolean);
  for (const cand of candidates) {
    const clash = conflicts([cand], existing);
    if (!clash.length) return { slot: cand, used: cand === mods ? 'forge-modoptions' : 'forge-lan-row' };
    if (opts.force) return { slot: cand, used: 'forced', clash };
  }
  return { slot: null, used: null, clash: conflicts(candidates, existing) };
}

/* ---------- what the buttons do ---------- */

/**
 * `GuiIngameMenu.actionPerformed` for the Forge-patched menu.
 * Returns a description of the screen to show, or null.
 *
 * @param {number} id button id
 * @param {object} ctx { parent, mods, loaderPhase, optionsScreen, statsScreen, ... }
 */
function actionPerformed(id, ctx = {}) {
  switch (id) {
    case ID.returnToGame: return { screen: 'resume' };
    case ID.options: return { screen: 'options', parent: ctx.parent || null };
    case ID.advancements: return { screen: 'advancements' };
    case ID.stats: return { screen: 'stats' };
    case ID.shareToLan: return { screen: 'lan', parent: ctx.parent || null };
    case ID.returnToMenu: return { screen: 'mainMenu', prompt: 'menu.confirm' };
    case ID.modOptions: return showInGameModOptions(ctx.parent || null, ctx);
    default: return null;
  }
}

/**
 * `FMLClientHandler.instance().showInGameModOptions(GuiScreen parent)`.
 *
 * Forge builds a `GuiIngameModOptions` screen: a scrolling list of the loaded
 * mods with their metadata, and Config/Back buttons for the selected one. The
 * descriptor carries the same data so the client layer can draw it with the
 * client's own widgets (a 1.12.2 GuiSlot + GuiButton list).
 */
function showInGameModOptions(parent, ctx = {}) {
  const mods = (ctx.mods || []).map(m => ({
    modid: m.modid || m.id || '',
    name: m.name || m.modid || '',
    version: m.version || '',
    description: m.description || '',
    hasConfig: !!m.hasConfig
  }));
  return {
    screen: 'fml:mods',
    kind: 'GuiIngameModOptions',
    parent: parent || null,
    title: 'Mod Options',
    entries: mods,
    buttons: [
      { id: 0, label: 'gui.done', enabled: true },
      { id: 1, label: 'fml.menu.mods.config', enabled: mods.some(m => m.hasConfig) }
    ]
  };
}

/** `Loader.getModList()` shaped data from the jar contracts forgejs already builds. */
function modList(contracts = []) {
  return contracts.map(c => ({
    modid: (c.mod && c.mod.modid) || '',
    name: (c.mod && c.mod.name) || (c.mod && c.mod.modid) || '',
    version: (c.mod && c.mod.version) || '',
    description: (c.mod && c.mod.description) || '',
    hasConfig: !!c.configClasses && c.configClasses.length > 0,
    phases: (c.phases || []).slice(),
    handlers: (c.handlers || []).length
  }));
}

module.exports = {
  ID, LABEL, layout, conflicts, freeSlotForModOptions,
  actionPerformed, showInGameModOptions, modList
};
