'use strict';
const screens = require('./gui/startup-screens');
const IFMLHandledException = Object.freeze({ isHandled: error => error instanceof screens.CustomModLoadingErrorDisplayException });
class EnhancedRuntimeException extends Error {
  constructor(message, cause) { super(message, { cause }); this.name = new.target.name; }
  diagnosticLines() { return []; }
  getMessage() { return [this.message, ...this.diagnosticLines()].filter(Boolean).join('\n'); }
  printStackTrace(stream) {
    for (const line of this.diagnosticLines()) stream.println(line);
    stream.println(this.stack ?? this.message);
    if (this.cause) stream.println(`Caused by: ${this.cause.stack ?? this.cause}`);
  }
}
class MissingModsException extends EnhancedRuntimeException {
  constructor(id, name, legacyName) {
    let missing = [];
    if (typeof id !== 'string') { missing = id; id = name; name = legacyName; }
    super(`Missing dependencies for ${name || id}`); this.id = id; this.modName = name; this.missingMods = new Set(); this.infos = [];
    for (const mod of missing) this.addMissingMod(mod, null, true);
  }
  addMissingMod(accepted, current, required) {
    this.missingMods.add(accepted);
    this.infos.push({ getAcceptedVersion: () => accepted, getCurrentVersion: () => current, isRequired: () => !!required });
  }
  getModName() { return this.modName; }
  getMissingModInfos() { return this.infos.slice(); }
  diagnosticLines() { return this.infos.map(info => {
    const version = info.getAcceptedVersion();
    return `${info.isRequired() ? 'Required' : 'Optional'} ${version.getLabel()}: ${version.getRangeString()}` +
      (info.getCurrentVersion() ? `; found ${info.getCurrentVersion()}` : '; not installed');
  }); }
  createGui(host) { return new screens.GuiModsMissing(this, host); }
}
class MultipleModsErrored extends EnhancedRuntimeException {
  constructor(wrong, missing) { super('Multiple mods failed to load'); this.wrongMinecraftExceptions = [...wrong]; this.missingModsExceptions = [...missing]; }
  diagnosticLines() { return [...this.wrongMinecraftExceptions, ...this.missingModsExceptions].map(error => error.getMessage?.() ?? error.message); }
  createGui(host) { return new screens.GuiMultipleModsErrored(this, host); }
}
class LoaderExceptionModCrash extends Error {
  constructor(message, cause) { super(message, { cause }); this.name = 'LoaderExceptionModCrash'; delete this.stack; }
  fillInStackTrace() { return this; }
}
const FMLContainerHolder = Object.freeze({ getFMLContainer(pack) { return pack?.getFMLContainer?.() ?? null; } });
const WorldAccessContainer = Object.freeze({
  write(container, handler, worldInfo) { return container.getDataForWriting(handler, worldInfo); },
  read(container, handler, worldInfo, properties, tag) { return container.readData(handler, worldInfo, properties, tag); }
});
const SaveInspectionHandler = Object.freeze({
  dispatch(table, tag, resolver) {
    const results = [];
    for (const entry of table.getAll('net.minecraftforge.fml.common.SaveInspectionHandler')) {
      const method = resolver(entry.getClassName(), entry.getObjectName());
      if (typeof method !== 'function') throw new TypeError('Invalid save inspection method');
      results.push(method(tag));
    }
    return results;
  }
});
module.exports = { EnhancedRuntimeException, MissingModsException, MultipleModsErrored, LoaderExceptionModCrash,
  IFMLHandledException, FMLContainerHolder, WorldAccessContainer, SaveInspectionHandler };
