'use strict';
const { AbortedException } = require('./startup-services');

// Cooperative analogue of the dedicated-server FML handler. There is no
// implicit integrated-client startup or blocking Java command polling here.
class FMLServerHandler {
  constructor(host) { this.host = host; this.server = null; this.phase = 'IDLE'; this.pending = null; }
  getSide() { return 'SERVER'; }
  getCurrentLanguage() { return 'en_US'; }
  getServer() { return this.server; }
  getWorldThread() { return this.server; }
  getSavesDirectory() { return this.host.savesDirectory(this.server); }
  getDataFixer() { return this.server?.getDataFixer() ?? null; }
  async beginServerLoading(server) {
    if (this.phase !== 'IDLE' || !server) throw new Error('Server loading already started or missing server');
    this.server = server; this.phase = 'LOADING';
    try {
      await this.host.loader.loadMods(this.host.injectedModContainers ?? []);
      if (this.phase !== 'LOADING') throw new AbortedException();
      await this.host.loader.preinitializeMods();
      if (this.phase !== 'LOADING') throw new AbortedException();
      this.phase = 'PREINITIALIZED';
    } catch (error) { if (this.phase === 'LOADING') this.phase = 'FAILED'; throw error; }
  }
  async finishServerLoading() {
    if (this.phase !== 'PREINITIALIZED') throw new Error('Server mods have not preinitialized');
    this.phase = 'INITIALIZING';
    try {
      await this.host.loader.initializeMods();
      if (this.phase !== 'INITIALIZING') throw new AbortedException();
      this.phase = 'READY';
    } catch (error) { if (this.phase === 'INITIALIZING') this.phase = 'FAILED'; throw error; }
  }
  shouldAllowPlayerLogins() { return this.phase === 'READY' && this.loginAllowed === true; }
  allowLogins() { if (this.phase !== 'READY') throw new Error('Server is not ready'); this.loginAllowed = true; }
  queryUser(query) {
    this.host.warn(query.getText());
    if (query.getResult() == null) { query.finish(); return; }
    if (!query.isSynchronous()) return;
    if (this.pending) throw new Error('Server already has a pending startup query');
    this.pending = query;
    this.host.warn('Use /fml confirm or /fml cancel to answer the startup query.');
  }
  handleStartupCommand(input) {
    if (!this.pending) return false;
    const command = String(input).trim().toLowerCase();
    if (!['/fml confirm', '/fml cancel', '/stop'].includes(command)) return false;
    const query = this.pending; this.pending = null;
    if (command === '/stop') {
      query.reject(new AbortedException()); this.serverStopped(); this.server?.initiateShutdown();
    } else { query.setResult(command === '/fml confirm'); query.finish(); }
    return true;
  }
  serverStopped() {
    this.phase = 'STOPPED'; this.loginAllowed = false;
    const query = this.pending; this.pending = null; query?.reject(new AbortedException());
  }
  haltGame(message, cause) { throw new Error(message, { cause }); }
}
module.exports = { FMLServerHandler };
