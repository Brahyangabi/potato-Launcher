'use strict';

// Hosted screen logic. A renderer supplies drawing and browser-safe actions;
// desktop file opening is never assumed to exist.
const list = value => value instanceof Map ? [...value] : Array.from(value ?? []);
const label = value => value?.getName?.() ?? value?.getModId?.() ?? String(value ?? '');
class Screen {
  constructor(host = {}) { this.host = host; this.buttons = []; }
  initGui() {}
  lines() { return []; }
  drawScreen(x, y, partialTicks) {
    const lines = this.lines();
    this.host.background?.();
    this.host.drawLines?.(lines);
    this.host.drawButtons?.(this.buttons, x, y, partialTicks);
    return lines;
  }
  choose(id) {
    const button = this.buttons.find(button => button.id === id);
    if (!button || button.enabled === false) return false;
    return this.actionPerformed(button);
  }
  actionPerformed() { return false; }
}
class DismissScreen extends Screen {
  constructor(host, parent) { super(host); this.parent = parent; }
  initGui() { this.buttons = [{ id: 1, text: 'Done' }]; }
  actionPerformed({ id, enabled = true }) {
    if (!enabled || id !== 1) return false;
    this.host.show?.(this.parent ?? null); return true;
  }
}
class GuiAccessDenied extends DismissScreen {
  constructor(parent, data, host) { super(host, parent); this.data = data; }
  lines() { return ['Forge Mod Loader could not connect to this server', `The server ${this.data.serverName ?? this.data.$serverName} has forbidden modded access`]; }
}
class GuiBackupFailed extends DismissScreen {
  constructor(parent, archive, host) { super(host, parent); this.archive = archive; }
  lines() { return [`There was an error saving the archive ${this.archive?.getName?.() ?? this.archive}`, 'Please fix the problem and try again']; }
}
class GuiNotification extends Screen {
  constructor(query, host) { super(host); this.query = query; this.finished = false; }
  initGui() { this.buttons = [{ id: 0, text: 'Done' }]; }
  lines() { return String(this.query.getText?.() ?? this.query.text).split('\n'); }
  finish(answer) {
    if (this.finished) return false;
    this.finished = true;
    this.host.show?.(null);
    if (answer !== undefined) this.query.setResult(answer);
    this.query.finish(); return true;
  }
  actionPerformed({ id, enabled = true }) { return enabled && id === 0 && this.finish(); }
}
class GuiConfirmation extends GuiNotification {
  initGui() { this.buttons = [{ id: 0, text: 'Yes' }, { id: 1, text: 'No' }]; }
  actionPerformed({ id, enabled = true }) { return enabled && (id === 0 || id === 1) && this.finish(id === 0); }
}
class GuiErrorBase extends Screen {
  initGui() { this.buttons = [{ id: 10, text: 'Open Mods Folder' }, { id: 11, text: 'Open latest.log' }]
    .filter(({ id }) => typeof (id === 10 ? this.host.openMods : this.host.openLog) === 'function'); }
  actionPerformed({ id, enabled = true }) {
    if (!enabled) return false;
    if (id === 10 && this.host.openMods) { this.host.openMods(); return true; }
    if (id === 11 && this.host.openLog) { this.host.openLog(); return true; }
    return false;
  }
}
const missingLines = error => list(error.getMissingModInfos?.() ?? error.missingMods ?? error.missing).map(info => {
  const accepted = info.getAcceptedVersion?.() ?? info;
  return `${accepted.getLabel?.() ?? accepted.modId ?? label(accepted)} : ${accepted.getRangeString?.() ?? accepted.range ?? ''}`;
});
class GuiDupesFound extends GuiErrorBase {
  constructor(error, host) { super(host); this.error = error; }
  lines() {
    return ['Duplicate mods found', ...list(this.error.dupes ?? this.error.duplicates).flatMap(([mod, sources]) =>
      list(typeof sources === 'string' ? [sources] : sources).map(source => `${label(mod)} : ${source?.getName?.() ?? source}`))];
  }
}
class GuiModsMissing extends GuiErrorBase {
  constructor(error, host) { super(host); this.error = error; }
  lines() { return ['Required mods are missing', ...missingLines(this.error)]; }
}
class GuiModsMissingForServer extends DismissScreen {
  constructor(error, host) { super(host, null); this.error = error; }
  lines() { return ['The following mods are required to play on this server', ...missingLines(this.error)]; }
}
class GuiWrongMinecraft extends GuiErrorBase {
  constructor(error, host) { super(host); this.error = error; }
  lines() {
    const e = this.error;
    return ['Wrong Minecraft version', `${label(e.mod ?? e.modId)} requires ${e.range ?? e.expected ?? e.versionRange ?? e.mod?.acceptableMinecraftVersionRange?.() ?? ''}`];
  }
}
class GuiMultipleModsErrored extends GuiErrorBase {
  constructor(error, host) { super(host); this.error = error; this.offset = 0; }
  rows() {
    return [...list(this.error.wrongMinecraftExceptions ?? this.error.getWrongMinecraftExceptions?.()).flatMap(e => new GuiWrongMinecraft(e).lines()),
      ...list(this.error.missingModsExceptions ?? this.error.getMissingModsExceptions?.()).flatMap(e => new GuiModsMissing(e).lines())];
  }
  scroll(delta) { this.offset = Math.max(0, Math.min(this.offset + Math.trunc(delta), Math.max(0, this.rows().length - (this.host.visibleRows ?? 8)))); }
  lines() { return ['Multiple mods failed to load', ...this.rows().slice(this.offset, this.offset + (this.host.visibleRows ?? 8))]; }
}
class GuiSortingProblem extends Screen {
  constructor(error, host) { super(host); this.cycle = error.getExceptionData?.() ?? error; }
  lines() {
    const cycle = this.cycle;
    return ['A mod sorting cycle was detected', `First mod: ${label(cycle.getFirstBadNode?.() ?? cycle.firstBadNode)}`,
      ...list(cycle.getVisitedNodes?.() ?? cycle.visitedNodes).map(mod => `${label(mod)} : before: ${mod.getDependants?.() ?? []}, after: ${mod.getDependencies?.() ?? []}`)];
  }
}
class GuiOldSaveLoadConfirm extends Screen {
  constructor(folder, saveName, parent, host) { super(host); Object.assign(this, { folder, saveName, parent }); }
  initGui() { this.buttons = [{ id: 0, text: 'Yes' }, { id: 1, text: 'No' }]; }
  lines() { return [`The world ${this.saveName} contains pre-update modding data`, 'Back up this world before continuing?']; }
  async actionPerformed({ id, enabled = true }) {
    if (!enabled || this.pending || (id !== 0 && id !== 1)) return false;
    if (id === 1) { this.host.show?.(this.parent); return true; }
    this.pending = true;
    try {
      let archive = `${this.folder}.zip`;
      try { archive = await this.host.backup(this.folder) ?? archive; }
      catch { this.host.show?.(new GuiBackupFailed(this.parent, archive, this.host)); return false; }
      this.host.show?.(null);
      await this.host.launch(this.folder, this.saveName);
      return true;
    } finally { this.pending = false; }
  }
}
class GuiCustomModLoadingErrorScreen extends Screen {
  constructor(error, host) { super(host); this.error = error; }
  initGui() { this.error.initGui(this, this.host.font); }
  drawScreen(x, y, ticks) { this.host.background?.(); return this.error.drawScreen(this, this.host.font, x, y, ticks); }
}
class CustomModLoadingErrorDisplayException extends Error {
  constructor(message, cause) { super(message, { cause }); this.name = 'CustomModLoadingErrorDisplayException'; }
  createGui(host) { return new GuiCustomModLoadingErrorScreen(this, host); }
}
const IDisplayableError = Object.freeze({
  createGui(error, host) {
    if (typeof error?.createGui !== 'function') throw new TypeError('Error does not implement IDisplayableError');
    return error.createGui(host);
  }
});
module.exports = { GuiAccessDenied, GuiBackupFailed, GuiNotification, GuiConfirmation, GuiErrorBase, GuiDupesFound,
  GuiModsMissing, GuiModsMissingForServer, GuiWrongMinecraft, GuiMultipleModsErrored, GuiSortingProblem,
  GuiOldSaveLoadConfirm, GuiCustomModLoadingErrorScreen, CustomModLoadingErrorDisplayException, IDisplayableError };
