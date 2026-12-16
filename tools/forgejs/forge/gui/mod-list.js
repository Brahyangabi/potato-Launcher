'use strict';

// Port of Forge 1.12.x GuiModList and GuiSlotModList layout/state. Rendering
// and input are supplied by the compiled client's GuiScreen adapter.
const ROW = 35;
const strip = value => String(value ?? '').replace(/\u00a7[0-9a-fk-or]/gi, '');
const title = mod => strip(mod.name || mod.id || mod.jar || 'Unknown mod');
const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;

function layout(width, height, listWidth) {
  const left = 10, right = left + listWidth, top = 32, bottom = Math.max(top, height - 84);
  const sortWidth = Math.floor(listWidth / 3);
  return {
    left, right, top, bottom, listWidth, infoLeft: right + 10, infoRight: width - 10,
    titleX: Math.floor((width - listWidth - 38) / 2) + listWidth + 30,
    search: [12, bottom + 17, listWidth - 4, 14],
    buttons: [
      [6, Math.floor((right + width) / 2) - 100, height - 38, 200, 'Done'],
      [20, 10, height - 49, listWidth, 'Config'], [21, 10, height - 27, listWidth, 'Disable'],
      ...['Normal', 'A-Z', 'Z-A'].map((label, i) => [24 + i, 10 + i * (sortWidth + 1), 10, sortWidth - 1, label])
    ]
  };
}

class ModList {
  constructor(mods) {
    const entries = (mods || []).filter(Boolean);
    const ids = new Set(entries.map(mod => mod.id));
    this.all = entries.filter(mod => !mod.parent || !ids.has(mod.parent));
    this.children = entries.filter(mod => mod.parent && ids.has(mod.parent));
    this.filter = '';
    this.sort = 0;
    this.selected = null;
    this.scroll = 0;
    this.infoScroll = 0;
    this.rows = this.all.slice();
  }
  refresh(filter, sort = this.sort) {
    if (filter === this.filter && sort === this.sort) return;
    if (filter !== this.filter) this.scroll = 0;
    this.filter = filter;
    this.sort = sort;
    this.rows = this.all.filter(mod => title(mod).toLowerCase().includes(filter.toLowerCase()));
    if (sort) this.rows.sort((a, b) => compare(title(a).toLowerCase(), title(b).toLowerCase()) * (sort === 1 ? 1 : -1));
  }
  select(index) {
    if (index >= 0 && index < this.rows.length && this.selected !== this.rows[index]) {
      this.selected = this.rows[index];
      this.infoScroll = 0;
    }
  }
  childNames(mod) { return this.children.filter(child => child.parent === mod.id).map(title); }
  details() {
    const mod = this.selected;
    if (!mod) return [];
    const children = this.childNames(mod);
    const authors = mod.authors || mod.authorList || [];
    const version = mod.version || 'Unknown';
    return [title(mod), 'Version: ' + (mod.displayVersion || version) + ' (' + version + ')',
      "Mod ID: '" + (mod.id || mod.modid || 'unknown') + "'  Mod State: " + (mod.state || 'Unknown'),
      ...(mod.credits ? ['Credits: ' + mod.credits] : []),
      'Authors: ' + (Array.isArray(authors) ? authors.join(', ') : authors), 'URL: ' + (mod.url || ''),
      children.length ? 'Child mods: ' + children.join(', ') : 'No child mods for this mod', '',
      mod.description || 'No mod information found'];
  }
}

module.exports = { ModList, ROW, layout, title, strip };
