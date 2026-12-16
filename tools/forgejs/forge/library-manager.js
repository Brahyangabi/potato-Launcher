'use strict';

// In-memory library selection and legacy discovery; the host owns the
// filesystem and supplies repository instances. No implicit downloads.
class LibraryManager {
  constructor(host) { this.host = host; }
  getDefaultRepo() { return this.host.defaultRepository ?? null; }
  flattenLists(directory) {
    const merged = [];
    for (const list of this.host.getBasicLists(directory)) for (const artifact of list.flatten()) {
      const index = merged.findIndex(other => artifact.matchesID(other));
      if (index < 0) merged.push(artifact);
      else if (merged[index].getVersion().compareTo(artifact.getVersion()) < 0) merged[index] = artifact;
    }
    return merged;
  }
  gatherLegacyCanidates(directory) {
    const host = this.host, results = new Map();
    const add = file => { if (host.exists(file)) results.set(host.identity(file), file); };
    for (const value of String(host.launchArgs?.['--mods'] ?? '').split(',').filter(Boolean)) add(host.resolve(directory, value));
    for (const folder of ['mods', `mods/${host.minecraftVersion}`]) {
      const root = host.resolve(directory, folder);
      if (host.isDirectory(root)) for (const path of host.list(root)) if (/\.(jar|zip)$/i.test(host.basename(path))) add(path);
    }
    const candidates = [...results.values()];
    if (!host.enableAutoModMovement) host.memoryModList?.getRepository?.()?.filterLegacy?.(candidates);
    return candidates.sort((a, b) => {
      const lower = value => host.basename(value).toLowerCase();
      return lower(a) < lower(b) ? -1 : lower(a) > lower(b) ? 1 : 0;
    });
  }
}
module.exports = { LibraryManager };
