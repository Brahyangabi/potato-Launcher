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
 *   * "which packs are *enabled*" is the client's own list, which the page hands
 *     over as `enabled`. When it is there, only those packs are opened, in the
 *     client's order — a pack the player switched off must not paint their sky —
 *     aimed at the case where a second sky pack in storage silently took the sky
 *     over. When it is not there every pack found is offered and `filtered` says
 *     the list was not filtered.
 */

/**
 * @param {object} opts
 * @param {() => Promise<Array<{path: string, data: any}>>} [opts.rows] the
 *        filesystem rows, as the page read them out of the client's storage
 * @param {(bytes: any) => Map<string, any>} [opts.unzip] a zip reader
 * @param {(spec: object) => object} [opts.pack] `packs.openPack`
 * @param {string[]} [opts.enabled] the folders the client has switched on, in its
 *        own priority order (first is on top); absent or empty means "no list"
 * @param {boolean} [opts.strict] `enabled` is the client's own answer, so a list
 *        that names nothing installed means *no pack*, not "all of them"
 * @param {(stage: string, detail: string) => void} [opts.note]
 */
function createPackSource(opts = {}) {
  const rows = typeof opts.rows === 'function' ? opts.rows : null;
  const unzip = typeof opts.unzip === 'function' ? opts.unzip : null;
  const openPack = typeof opts.pack === 'function' ? opts.pack : null;
  const note = typeof opts.note === 'function' ? opts.note : () => {};
  /* `null` means "no list was found"; an array — including an empty one — is the
   * client's answer, and an empty answer means every pack is switched off */
  const haveList = Array.isArray(opts.enabled);
  /* The client's own list is the truth. When it names a pack this storage does not
   * have, that pack is genuinely missing — offering every other pack instead is how
   * a build ended up drawing a sky from a pack belonging to a different version. */
  const strict = opts.strict === true && haveList;
  const enabled = haveList ? opts.enabled.filter(x => typeof x === 'string') : [];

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
      const out = { packs: [], folders: [], problems: [], filtered: false, ignored: [] };
      if (!rows || !unzip || !openPack) {
        out.problems.push('no resource-pack storage to read');
        return Promise.resolve(out);
      }
      let started;
      try { started = rows(); } catch (error) { started = Promise.reject(error); }
      return Promise.resolve(started).then(list => {
        const found = foldersIn(Array.isArray(list) ? list : []);
        const every = [...new Set([...found.zips.keys(), ...found.loose.keys()])].map(f => String(f));
        /* The client's list is the order, and it is the filter: a pack at the front
         * of that list is the pack on top, and a pack that is not in it is a pack the
         * player turned off. Matching is by folder name, case-insensitively, because
         * the folder is what both sides key on. */
        const wanted = enabled.map(e => e.toLowerCase());
        const onList = haveList ? wanted : null;
        /* A list that is present but *empty* is not the same as "everything is off":
         * a build can store its selection somewhere else (or write the line before
         * the packs land), and reading nothing on that basis is a sky that never
         * loads for a player who has a pack equipped. Only a list that names packs
         * filters; an empty one falls through to "read what is there". */
        /* A pack's own file name and the folder the launcher made for it are often
         * not spelled the same way — "Rem Sky.zip" against "RemSky", an apostrophe,
         * a version suffix — and exact matching turns that into "the pack is not in
         * storage", which is the wrong answer to give a player who can see it. */
        const norm = text => String(text).toLowerCase().replace(/[^a-z0-9]/g, '');
        const byName = (list, name) => {
          const exact = list.find(f => f.toLowerCase() === name);
          if (exact) return exact;
          const wanted = norm(name);
          if (!wanted) return null;
          const same = list.find(f => norm(f) === wanted);
          if (same) return same;
          /* a prefix only counts when it is long enough to mean something: otherwise
           * "rem" would claim "Remnant", and a wrong pack is worse than none */
          if (wanted.length < 4) return null;
          return list.find(f => norm(f).indexOf(wanted) === 0 || wanted.indexOf(norm(f)) === 0) || null;
        };
        let folders = onList && onList.length
          ? onList.map(w => every.find(f => f.toLowerCase() === w) || byName(every, w)).filter(f => !!f)
          : every.slice().sort();
        if (onList && !onList.length) out.listEmpty = true;
        /* A list that names nothing that is installed is a list for some other
         * build, or one written before the packs landed: honouring it would mean an
         * empty sky for a player who has packs, so it is not honoured — and the
         * answer says the list was not the one used rather than pretending. */
        let honoured = !!(onList && onList.length);
        /* The client's list is the *order* it draws in and the best answer to "which
         * packs are on" — but it is a list of names from the client's own filesystem,
         * and the launcher's storage spells the same pack with dots where the client
         * has underscores (BackportingGlassTextures-1.0 against
         * BackportingGlassTextures-1_0). When not one of those names is in storage, the
         * mismatch is the spelling, not an empty pack folder: reading everything and
         * saying the list was not the one used beats reading nothing at all, which is
         * what a launch with two packs on reported — and what emptied them out of the
         * sky and the rules a second after they had been read. */
        if (onList && onList.length && !folders.length && every.length) {
          folders = every.slice().sort();
          honoured = false;
        }
        if (strict && onList) {
          /* what the client has on but this storage does not hold, by name */
          out.missing = enabled.filter(name => !folders.some(f => f.toLowerCase() === name.toLowerCase()));
        }
        if (onList && honoured) {
          every.forEach(f => { if (folders.indexOf(f) < 0) out.ignored.push(f); });
        }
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
            /* `filtered` means "this list is NOT the client's": either there was no
             * list to read, or the list named nothing that is actually installed */
            const fromList = honoured && out.packs.length > 0;
            out.filtered = !fromList && out.packs.length > 0;
            if (out.packs.length) {
              note('packs', out.packs.length + ' resource pack' + (out.packs.length === 1 ? '' : 's')
                + (fromList ? ' switched on in this build' : ' read from storage')
                + ' (' + out.folders.join(', ') + ')'
                + (out.ignored.length ? '; ' + out.ignored.length + ' switched off' : '')
                + (out.listEmpty ? '; the build\'s own pack list was empty, so every pack found was read' : ''));
            } else if (out.missing && out.missing.length) {
              note('packs', 'the game has ' + out.missing.join(', ') + ' on and its storage '
                + 'spells no pack that way; read ' + out.packs.length
                + (out.packs.length === 1 ? ' pack' : ' packs') + ' from storage instead');
            } else if (out.ignored.length) {
              note('packs', 'the pack list names no pack that is installed, so all '
                + out.ignored.length + ' found are offered instead');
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
