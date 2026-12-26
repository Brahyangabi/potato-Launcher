'use strict';
const { ImmutableListView } = require('./jdk');
const { JavaThrowable } = require('./java-lang');
const PREFIX = 'net.minecraftforge.fml.common.gameevent.TickEvent$';

class FMLCommonHandler {
  #crashCallables = [];
  constructor(host) { this.host = host; this.$javaClass = 'net.minecraftforge.fml.common.FMLCommonHandler'; }
  getSide() { return this.host.physicalSide; }
  getEffectiveSide() { return this.host.effectiveSide?.() ?? this.getSide(); }
  getInstance() { return this; }
  getSidedDelegate() { return this.host.delegate ?? null; }
  bus() { return this.host.bus; }
  findContainerFor(mod) { return this.host.findContainer(mod); }
  getBrandings(includeMC) {
    const { versions, delegate } = this.host;
    const { total, active } = this.host.modCounts();
    const count = value => `${value} mod${value === 1 ? '' : 's'}`;
    const items = [versions.minecraft, versions.mcp, versions.forge ? 'Powered by Forge ' + versions.forge : 'ForgeJS',
      ...(delegate?.getAdditionalBrandingInformation?.() ?? []), ...(versions.extra ? [versions.extra] : []), `${count(total)} loaded, ${count(active)} active`];
    return new ImmutableListView(includeMC ? items : items.slice(1));
  }
  raiseException(error, message, stopGame) {
    this.host.log?.error?.(message, error);
    if (stopGame) {
      const failure = new JavaThrowable('java.lang.RuntimeException', message);
      failure.$cause = error;
      throw failure;
    }
  }
  tick(type, phase, extra = {}, fromNative = false) {
    const side = type === 'SERVER' || type === 'WORLD' ? this.host.sides.SERVER : type === 'PLAYER' ? this.host.playerSide(extra.player) : this.host.sides.CLIENT;
    const title = type[0] + type.slice(1).toLowerCase();
    const event = this.host.makeEvent(PREFIX + title + 'TickEvent', { type: this.host.types[type], side, phase: this.host.phases[phase], ...extra });
    if (fromNative) return this.host.bus.postFromClient(event);
    return this.host.bus.post(event);
  }
  onPreServerTick() { return this.tick('SERVER','START'); }
  onPostServerTick() { return this.tick('SERVER','END'); }
  onPreClientTick() { return this.tick('CLIENT','START'); }
  onPostClientTick() { return this.tick('CLIENT','END'); }
  onPreWorldTick(world) { return this.tick('WORLD','START',{ world }); }
  onPostWorldTick(world) { return this.tick('WORLD','END',{ world }); }
  onPlayerPreTick(player) { return this.tick('PLAYER','START',{ player }); }
  onPlayerPostTick(player) { return this.tick('PLAYER','END',{ player }); }
  onRenderTickStart(renderTickTime) { this.host.setRenderTime(renderTickTime); return this.tick('RENDER','START',{ renderTickTime }); }
  onRenderTickEnd(renderTickTime) { return this.tick('RENDER','END',{ renderTickTime }); }
  /* Forge runs the task on the game thread. This port has one thread, so the
   * task runs now; its failure is kept on the task, as a FutureTask keeps it. */
  callFuture(task) {
    if (task == null) throw new JavaThrowable('java.lang.NullPointerException');
    task.run();
    return task;
  }
  registerCrashCallable(detail) {
    if (detail == null) throw new JavaThrowable('java.lang.NullPointerException');
    this.#crashCallables.push(detail);
  }
  enhanceCrashReport(_report, category) {
    for (const detail of this.#crashCallables.slice()) this.host.addCrashDetail(category, detail);
  }
}
module.exports = { FMLCommonHandler };
