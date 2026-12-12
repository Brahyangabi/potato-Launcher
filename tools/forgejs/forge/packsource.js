/* The player's resource packs, out of the client's own filesystem.
 *
 * A sky lives in a resource pack, and the packs a player installs do not live in
 * the page: the client keeps them in its own IndexedDB filesystem
 * (`resourcepacks/manifest.json` plus the pack files, and a copy of each zip at
 * `resourcepacks/<folder>.zip`). The launcher writes there; the client reads
 * there. So the page reads there too, rather than inventing a second place for
 * packs to be.
 *
 * This module knows the *layout*, not the database: the page hands it the rows it
 * managed to read and it answers the pack objects, so the part that cannot run in
 * Node is the part that is not tested here, and the part that decides what is in a
 * pack is.
 *
 * Nothing is guessed:
 *
 *   * a pack is a zip under `resourcepacks/<folder>.zip` — that is the copy the
 *     launcher keeps, and the one the 26.x generation discovers — or the exploded
 *     files under `resourcepacks/<folder>/`;
 *   * a zip that will not open is a named problem, not an empty pack;
 *   * "which packs are *enabled*" is the client's options file, not this: every
 *     pack found is offered, and the caller is told that list was not filtered.
 */

/**
 * @param {object} opts
 * @param {() => Promise<Array<{path: string, data: any}>>} [opts.rows] the
 *        filesystem rows, as the page read them out of the client's storage
 * @param {(bytes: any) => Map<string, any>} [opts.unzip] a zip reader
 * @param {(spec: object) => object} [opts.pack] `packs.openPack`
 * @param {(stage: string, detail: string) => void} [opts.note]
 */
function createPackSource(opts = {}) {
  const rows = typeof opts.rows === 'function' ? opts.rows : null;
  const unzip = typeof opts.unzip === 'function' ? opts.unzip : null;
  const openPack = typeof opts.pack === 'function' ? opts.pack : null;
  const note = typeof opts.note === 'function' ? opts.note : () => {};

  /** `resourcepacks/<folder>.zip` -> folder; `resourcepacks/<folder>/<path>` -> folder */
  function foldersIn(list) {
    const zips = new Map();      /* folder -> zip bytes */
    const loose = new Map();     /* folder -> Map(path -> bytes) */
    list.forEach(row => {
      const path = String((row && row.path) || '');
      if (path.indexOf('resourcepacks/') !== 0) return;
      const rest = path.slice('resourcepacks/'.length);
      if (!rest) return;
      const slash = rest.indexOf('/');
      if (slash < 0) {
        if (/\.zip$/i.test(rest)) zips.set(rest.replace(/\.zip$/i, ''), row.data);
        return;
      }
      const folder = rest.slice(0, slash);
      const inside = rest.slice(slash + 1);
      if (!inside) return;
      if (!loose.has(folder)) loose.set(folder, new Map());
      loose.get(folder).set(inside, row.data);
    });
    return { zips, loose };
  }

  return {
    /**
     * Every pack the client's filesystem holds, as `IResourcePack`-shaped objects
     * in a stable order (zip first, then any exploded folder the zip does not
     * cover).
     *
     * @returns {Promise<{packs: object[], folders: string[], problems: string[],
     *                    filtered: boolean}>}
     */
    read() {
      const out = { packs: [], folders: [], problems: [], filtered: false };
      if (!rows || !unzip || !openPack) {
        out.problems.push('no resource-pack storage to read');
        return Promise.resolve(out);
      }
      let started;
      try { started = rows(); } catch (error) { started = Promise.reject(error); }
      return Promise.resolve(started).then(list => {
        const found = foldersIn(Array.isArray(list) ? list : []);
        const folders = [...new Set([...found.zips.keys(), ...found.loose.keys()])].sort();
        /* one folder at a time, in name order: a pack's zip opens asynchronously
         * in the page (the reader is a promise there), so the layout cannot
         * assume the bytes are already a Map */
        const one = folder => {
          const loose = found.loose.get(folder);
          const unzipped = found.zips.has(folder)
            ? Promise.resolve()
              .then(() => unzip(found.zips.get(folder)))
              .catch(error => {
                out.problems.push(folder + ': the zip will not open ('
                  + (error && error.message ? error.message : error) + ')');
                return null;
              })
            : Promise.resolve(null);
          return unzipped.then(files => {
            let map = files && files.size ? files : null;
            if (!map && loose && loose.size) map = loose;
            if (!map) {
              if (!found.zips.has(folder)) out.problems.push(folder + ': the folder has no files');
              return null;
            }
            out.folders.push(folder);
            out.packs.push(openPack({ modid: 'pack:' + folder, name: folder, files: map }));
            return null;
          });
        };
        return folders.reduce((chain, folder) => chain.then(() => one(folder)), Promise.resolve())
          .then(() => {
            /* "every pack found is applied" is a real difference from the client,
             * which filters by its own enabled list — say so rather than let a pack
             * the player switched off change their sky */
            out.filtered = out.packs.length > 0;
            if (out.packs.length) {
              note('packs', out.packs.length + ' resource pack' + (out.packs.length === 1 ? '' : 's')
                + ' read from the client\'s storage (' + out.folders.join(', ') + ')');
            }
            return out;
          });
      }).catch(error => {
        out.problems.push('no pack storage: ' + (error && error.message ? error.message : error));
        note('packs', out.problems[out.problems.length - 1]);
        return out;
      });
    }
  };
}

module.exports = { createPackSource };
