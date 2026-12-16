/* `net.minecraftforge.common.config` — Configuration, ConfigCategory, Property.
 *
 * This is the file a Forge mod actually writes and reads, so the on-disk
 * dialect has to be the real one, not JSON behind a familiar name:
 *
 *   # Configuration file
 *
 *   general {
 *       # whether the HUD is drawn
 *       B:showHud=true
 *       I:xOffset=4
 *       D:scale=1.0
 *       S:mode=normal
 *       I:list <
 *           1
 *           2
 *       >
 *       nested {
 *           B:deep=false
 *       }
 *   }
 *
 * Type letters come from `Property.Type` (`B`oolean, `I`nteger, `D`ouble,
 * `S`tring); a list is the same key with `<` … `>` and one value per line.
 * `get(category, key, default, comment)` creates the property when it is absent
 * and appends ` [default: x]` to the comment, which is why every Forge config
 * in the wild reads the way it does.
 *
 * Writes go through the File shim (file.js): the page persists to IndexedDB,
 * tests use a plain object.
 */

const TYPES = { B: 'boolean', I: 'integer', D: 'double', S: 'string' };

function typeOfDefault(value) {
  if (typeof value === 'boolean') return 'B';
  if (typeof value === 'number') return Number.isInteger(value) ? 'I' : 'D';
  return 'S';
}

function coerce(type, raw) {
  switch (type) {
    case 'B': return String(raw).trim().toLowerCase() === 'true';
    case 'I': {
      const n = parseInt(String(raw).trim(), 10);
      return Number.isNaN(n) ? 0 : n;
    }
    case 'D': {
      const n = parseFloat(String(raw).trim());
      return Number.isNaN(n) ? 0 : n;
    }
    default: return String(raw);
  }
}

function unquote(text) {
  const s = String(text);
  return s.length >= 2 && s[0] === '"' && s[s.length - 1] === '"' ? s.slice(1, -1) : s;
}

function quote(text) {
  const s = String(text);
  if (!s.length) return s;
  if (/^[^\s].*[^\s]$/.test(s) && !/^["<>=#]/.test(s)) return s;
  return '"' + s.replace(/"/g, '\\"') + '"';
}

class Property {
  constructor(name, value, type = 'S', isList = false, comment = null) {
    this.name = name;
    this.type = isList ? type : type;
    this.isListValue = isList;
    this.value = isList ? [].concat(value).map(String) : String(value);
    this.defaultValue = this.value;
    this.comment = comment;
    this.wasRead = false;
    this.changed = false;
  }

  getName() { return this.name; }
  getType() { return this.type; }
  getTypeName() { return TYPES[this.type] || 'string'; }
  isList() { return this.isListValue; }
  getComment() { return this.comment || ''; }
  setComment(text) { this.comment = text; return this; }

  setValidValues(values) { this.validValues = values; return this; }
  getValidValues() { return this.validValues ?? null; }
  setLanguageKey(key) { this.languageKey = key; return this; }
  getLanguageKey() { return this.languageKey ?? this.name; }
  setShowInGui(show) { this.visibleInGui = !!show; return this; }
  showInGui() { return this.visibleInGui !== false; }
  hasChanged() { return this.changed; }
  set(value) { this.setValue(value); }
  setRequiresWorldRestart(value) { this.worldRestart = !!value; return this; }
  setRequiresMcRestart(value) { this.mcRestart = this.worldRestart = !!value; return this; }
  requiresWorldRestart() { return !!this.worldRestart; }
  requiresMcRestart() { return !!this.mcRestart; }
  setMinValue(value) { this.minValue = String(value); return this; }
  setMaxValue(value) { this.maxValue = String(value); return this; }
  getMinValue() { return this.minValue ?? null; }
  getMaxValue() { return this.maxValue ?? null; }
  setDefaultValue(value) { this.defaultValue = String(value); return this; }
  setDefaultValues(values) { this.defaultValue = Array.from(values?.data ?? values, String); return this; }
  setToDefault() { this.setValue(this.defaultValue); return this; }
  isDefault() {
    return this.isListValue ? Array.isArray(this.defaultValue) && this.value.length === this.defaultValue.length &&
      this.value.every((value, index) => value === this.defaultValue[index]) : this.value === this.defaultValue;
  }

  getString() { return this.isListValue ? this.value[0] : this.value; }
  getStringList() { return this.isListValue ? this.value.slice() : [this.value]; }

  /* Forge reads a boolean out of whatever the file holds: a property that was
   * written as `I:name=0` (an int, which older versions of a mod may have used)
   * still answers false here. Requiring type 'B' made every value read back as
   * its default, which looks exactly like the file being ignored. */
  getBoolean(_default = false) {
    const raw = this.isListValue ? (this.value.length ? this.value[0] : null) : this.value;
    if (raw === null || raw === undefined) return _default;
    const text = String(raw).trim().toLowerCase();
    if (text === 'true' || text === '1') return true;
    if (text === 'false' || text === '0') return false;
    return _default;
  }
  getInt(_default = 0) {
    if (this.type !== 'I') return _default;
    if (this.isListValue) return this.value.length ? coerce('I', this.value[0]) : _default;
    return coerce('I', this.value);
  }
  getDouble(_default = 0) {
    if (this.type !== 'D' && this.type !== 'I') return _default;
    if (this.isListValue) return this.value.length ? coerce('D', this.value[0]) : _default;
    return coerce(this.type, this.value);
  }
  getIntList(_default = []) {
    if (this.type !== 'I') return _default;
    return this.isListValue ? this.value.map(v => coerce('I', v)) : [coerce('I', this.value)];
  }
  getDoubleList(_default = []) {
    if (this.type !== 'D' && this.type !== 'I') return _default;
    return this.isListValue ? this.value.map(v => coerce('D', v)) : [coerce(this.type, this.value)];
  }

  setValue(next) {
    const normalized = this.isListValue ? Array.from(next?.data || (Array.isArray(next) ? next : [next]), String) : String(next);
    const same = this.isListValue
      ? normalized.length === this.value.length && normalized.every((v, i) => v === this.value[i])
      : normalized === this.value;
    if (!same) {
      this.value = normalized;
      this.changed = true;
    }
    return this;
  }

  /* the raw text Forge writes after `Name=`, or one entry per line for a list */
  toLines(indent) {
    const pad = ' '.repeat(indent);
    const out = [];
    if (this.comment) {
      String(this.comment).split('\n').forEach(line => out.push(pad + '# ' + line));
    }
    const key = pad + this.type + ':' + this.name;
    if (this.isListValue) {
      out.push(key + ' <');
      this.value.forEach(v => out.push(pad + '    ' + quote(v)));
      out.push(pad + '>');
    } else {
      out.push(key + '=' + (this.type === 'S' ? quote(this.value) : this.value));
    }
    return out;
  }
}

class ConfigCategory {
  constructor(name, comment = null) {
    this.name = name;
    this.comment = comment;
    this.properties = new Map();
    this.children = new Map();
  }
  getName() { return this.name; }
  setLanguageKey(key) { this.languageKey = key; return this; }
  getLanguageKey() { return this.languageKey == null ? this.name : this.languageKey; }
  hasChanged() {
    return !!this.changed || [...this.properties.values()].some(property => property.hasChanged());
  }
  isChild() { return false; }
  get(key) {
    const want = String(key).toLowerCase();
    for (const [k, v] of this.properties) if (k.toLowerCase() === want) return v;
    return null;
  }
  put(property) {
    this.properties.set(property.name.toLowerCase(), property);
    return property;
  }
  remove(key) {
    if (typeof key !== 'string') return null;
    const name = key.toLowerCase();
    const previous = this.properties.get(name) || null;
    if (this.properties.delete(name)) this.changed = true;
    return previous;
  }
  getValues() {
    const out = {};
    for (const [k, p] of this.properties) out[k] = p.isList() ? p.getStringList() : p.getString();
    return out;
  }
  getChildren() { return [...this.children.values()]; }
  setComment(text) { this.comment = text; return this; }

  toLines(indent) {
    const pad = ' '.repeat(indent);
    const out = [];
    if (this.comment) {
      String(this.comment).split('\n').forEach(line => out.push(pad + '# ' + line));
    }
    out.push(pad + this.name + ' {');
    for (const p of this.properties.values()) out.push(...p.toLines(indent + 4));
    for (const child of this.children.values()) {
      out.push('');
      out.push(...child.toLines(indent + 4));
    }
    out.push(pad + '}');
    return out;
  }
}

class Configuration {
  constructor(file, options = {}) {
    this.file = file;
    this.caseSensitive = !!options.caseSensitive;
    this.root = new ConfigCategory('');
    this.definedConfigVersion = options.version ?? null;
    this.loadedConfigVersion = null;
    this.loaded = false;
    this.hasChangedFlag = false;
  }

  getConfigFile() { return this.file; }
  getDefinedConfigVersion() { return this.definedConfigVersion; }
  getLoadedConfigVersion() { return this.loadedConfigVersion; }
  hasChanged() {
    if (this.hasChangedFlag) return true;
    for (const category of this.allCategories()) {
      if (category.hasChanged()) return true;
    }
    return false;
  }
  getCategories() { return this.root.getChildren(); }

  *allCategories(category = this.root) {
    yield category;
    for (const child of category.children.values()) yield* this.allCategories(child);
  }

  *allProperties() {
    for (const category of this.allCategories()) yield* category.properties.values();
  }

  categoryNamed(name, create, comment) {
    const want = this.caseSensitive ? name : String(name).toLowerCase();
    let cat = this.root.children.get(want);
    if (!cat && create) {
      cat = new ConfigCategory(name, comment || null);
      this.root.children.set(want, cat);
    }
    return cat || null;
  }

  hasCategory(name) { return this.categoryNamed(name, false) != null; }

  getCategory(name) {
    return this.categoryNamed(name, true);
  }

  removeCategory(category) {
    function remove(parent) {
      for (const [name, child] of parent.children) {
        if (child === category) return parent.children.delete(name);
        if (remove(child)) return true;
      }
      return false;
    }
    if (category && remove(this.root)) this.hasChangedFlag = true;
  }

  setCategoryLanguageKey(name, key) {
    this.getCategory(name).setLanguageKey(key);
    return this;
  }

  setCategoryComment(name, comment) {
    const category = this.getCategory(name);
    if (category.comment !== comment) {
      category.setComment(comment);
      this.hasChangedFlag = true;
    }
    return this;
  }

  /* ---------- parsing ---------- */

  load() {
    if (!this.file || !this.file.exists()) {
      this.loadedConfigVersion = this.definedConfigVersion;
      this.loaded = true;
      return this;
    }
    const text = typeof this.file.read === 'function' ? this.file.read() : '';
    this.parse(text);
    this.loaded = true;
    return this;
  }

  parse(text) {
    this.loadedConfigVersion = text === '' ? this.definedConfigVersion : null;
    const lines = String(text).split(/\r?\n/);
    let stack = [this.root];
    let comment = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) { comment = []; continue; }
      const version = line.match(/^~CONFIG_VERSION:\s*(.*)$/);
      if (version) { this.loadedConfigVersion = version[1]; comment = []; continue; }
      if (line[0] === '#') {
        comment.push(line.replace(/^#\s?/, ''));
        continue;
      }
      if (line === '}') {
        if (stack.length > 1) stack.pop();
        comment = [];
        continue;
      }
      const open = line.match(/^(.+?)\s*\{$/);
      if (open && line.indexOf('=') < 0) {
        const cat = new ConfigCategory(open[1].trim(), comment.length ? comment.join('\n') : null);
        stack[stack.length - 1].children.set(
          this.caseSensitive ? cat.name : cat.name.toLowerCase(), cat);
        stack.push(cat);
        comment = [];
        continue;
      }
      const listOpen = line.match(/^(?:([BIDS]):)?([^=<>]+?)\s*<\s*$/);
      if (listOpen) {
        const values = [];
        for (i++; i < lines.length; i++) {
          const t = lines[i].trim();
          if (t === '>') break;
          if (t) values.push(unquote(t));
        }
        this.addParsed(stack[stack.length - 1], listOpen[1] || 'S', listOpen[2].trim(), values, true, comment);
        comment = [];
        continue;
      }
      const scalar = line.match(/^(?:([BIDS]):)?([^=<>]+?)\s*=\s*(.*)$/);
      if (scalar) {
        this.addParsed(stack[stack.length - 1], scalar[1] || 'S', scalar[2].trim(), unquote(scalar[3]), false, comment);
        comment = [];
        continue;
      }
      /* unparseable line: Forge throws; a loader should not lose the rest of
         the file over it, so it is recorded and skipped */
      this.parseErrors = (this.parseErrors || []).concat(line);
    }
    return this;
  }

  addParsed(cat, type, name, value, isList, comment) {
    if (!cat) return;
    const prop = new Property(name, value, type, isList, comment.length ? comment.join('\n') : null);
    prop.wasRead = true;
    if (!cat.properties.has(name.toLowerCase())) cat.properties.set(name.toLowerCase(), prop);
  }

  /* ---------- API used by mods ---------- */

  get(category, key, defaultValue, comment) {
    const cat = this.getCategory(category);
    const existing = cat.get(key);
    if (existing) {
      /* Forge appends the default to a comment it has not seen before */
      if (comment) {
        const withDefault = comment + ' [default: ' + String(defaultValue) + ']';
        if (!existing.comment) existing.comment = withDefault;
      }
      return existing;
    }
    const type = typeOfDefault(defaultValue);
    const prop = new Property(key, defaultValue, type, Array.isArray(defaultValue),
      comment ? comment + ' [default: ' + String(defaultValue) + ']' : null);
    cat.put(prop);
    this.hasChangedFlag = true;
    return prop;
  }

  getBoolean(category, key, defaultValue, comment) {
    return this.get(category, key, defaultValue, comment).getBoolean(defaultValue);
  }
  getInt(category, key, defaultValue, comment) {
    return this.get(category, key, defaultValue, comment).getInt(defaultValue);
  }
  getFloat(category, key, defaultValue, comment) {
    return this.get(category, key, defaultValue, comment).getDouble(defaultValue);
  }
  getString(category, key, defaultValue, comment) {
    return this.get(category, key, defaultValue, comment).getString();
  }

  /* ---------- writing ---------- */

  serialize() {
    const out = ['# Configuration file', ''];
    if (this.definedConfigVersion != null) out.push('~CONFIG_VERSION: ' + this.definedConfigVersion, '');
    for (const cat of this.root.children.values()) {
      out.push(...cat.toLines(0));
      out.push('');
    }
    return out.join('\n');
  }

  save() {
    const text = this.serialize();
    if (this.file) {
      if (typeof this.file.createNewFile === 'function' && !this.file.exists()) this.file.createNewFile();
      this.file.write(text);
    }
    for (const category of this.allCategories()) {
      category.changed = false;
      for (const property of category.properties.values()) property.changed = false;
    }
    this.hasChangedFlag = false;
    return text;
  }
}

module.exports = { Configuration, ConfigCategory, Property, TYPES, typeOfDefault, coerce };
