'use strict';
class DefaultGuiFactory {
  constructor(modid, title, host) { Object.assign(this, { modid, title, host }); }
  static forMod(mod, host) { return new DefaultGuiFactory(mod.getModId(), mod.getName(), host); }
  hasConfigGui() { return true; }
  initialize(minecraft) { this.minecraft = minecraft; }
  createConfigGui(parent) { return this.host.createConfigScreen({ parent, modid: this.modid, title: this.title }); }
  runtimeGuiCategories() { return null; }
}
class FMLConfigGuiFactory extends DefaultGuiFactory {
  constructor(host) { super('FML', 'Forge Mod Loader', host); }
  createConfigGui(parent) {
    return this.host.createConfigScreen({ parent, modid: this.modid, title: this.title, elements: this.host.fmlConfigElements() });
  }
}
class ForgeGuiFactory extends DefaultGuiFactory {
  constructor(host) { super('forge', 'Minecraft Forge', host); }
  createConfigGui(parent) {
    return this.host.createConfigScreen({ parent, modid: this.modid, title: this.title, elements: this.host.forgeConfigElements() });
  }
}
class NotificationModUpdateScreen {
  constructor(modButton, host) { Object.assign(this, { modButton, host, checked: false, outdated: false }); }
  static init(menu, modButton, host) {
    const screen = new NotificationModUpdateScreen(modButton, host);
    screen.width = menu.width; screen.height = menu.height; screen.initGui(); return screen;
  }
  initGui() {
    if (this.checked) return;
    this.checked = true;
    this.outdated = !!this.modButton && Array.from(this.host.mods()).some(mod => ['OUTDATED', 'BETA_OUTDATED'].includes(this.host.result(mod)?.status));
  }
  drawScreen() {
    if (!this.outdated || this.host.disabled?.()) return false;
    const { x, y, width, height } = this.modButton, half = height >> 1;
    this.host.drawUpdateBadge({ x: x + width - half - 4, y: y + half - 4, size: 8, frame: Math.floor(this.host.now() / 800) & 1 });
    return true;
  }
}
// Cooperative hosted splash lifecycle, not the Forge desktop GL thread.
class SplashProgress {
  constructor(host) { this.host = host; this.state = 'idle'; }
  start() { if (this.state !== 'idle') return false; this.host.start(); this.state = 'running'; return true; }
  pause() { if (this.state !== 'running') return false; this.host.pause(); this.state = 'paused'; return true; }
  resume() { if (this.state !== 'paused') return false; this.host.resume(); this.state = 'running'; return true; }
  finish() { if (this.state !== 'running' && this.state !== 'paused') return false; this.state = 'finished'; this.host.finish(); return true; }
  getMaxTextureSize() { return this.host.maxTextureSize(); }
  drawVanillaScreen(renderer) { return this.host.drawVanillaScreen(renderer); }
  clearVanillaResources(renderer, logo) { return this.host.clearVanillaResources(renderer, logo); }
  checkGLError(where) { const error = this.host.glError(); if (error) throw new Error(`${where}: GL error ${error}`); }
}
module.exports = { DefaultGuiFactory, FMLConfigGuiFactory, ForgeGuiFactory, NotificationModUpdateScreen, SplashProgress };
