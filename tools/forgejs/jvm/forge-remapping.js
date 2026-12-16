'use strict';
const { layout, concat, u2, encodeClassUtf8 } = require('./forge-transformers');
const { parse } = require('../../mod2efi/lib/classfile');
const { compat } = require('../bytes');
const slash = name => String(name).replace(/\./g, '/');
const dotted = name => String(name).replace(/\//g, '.');
const utf = value => { const bytes = encodeClassUtf8(value); if (bytes.length > 65535) throw new Error('Class name too long'); return [1, ...u2(bytes.length), ...bytes]; };
function appendConstants(bytes, meta, constants, tail = [bytes.subarray(meta.constantsEnd)]) {
  if (meta.count + constants.length > 65535) throw new Error('Class constant pool is full');
  return concat([bytes.subarray(0, 8), u2(meta.count + constants.length), bytes.subarray(10, meta.constantsEnd), ...constants, ...tail]);
}
class FieldRedirectTransformer {
  constructor(owner, type, bypass) { Object.assign(this, { owner, type, bypass }); }
  transform(raw, mapped, bytes) {
    if (!bytes || slash(mapped ?? raw) !== this.owner) return bytes;
    const parsed = parse(compat(bytes));
    const fields = parsed.fields.filter(field => field.desc === this.type);
    const getters = parsed.methods.filter(method => method.name !== this.bypass && method.desc === '()' + this.type);
    if (fields.length !== 1 || getters.length !== 1) throw new Error(`Ambiguous field redirect in ${mapped}`);
    const edits = [];
    for (const method of parsed.methods) {
      if (method.name === this.bypass || method === getters[0]) continue;
      for (const instruction of method.insns ?? []) {
        if (instruction.op === 0xb4 && slash(instruction.ref.owner) === this.owner && instruction.ref.name === fields[0].name && instruction.ref.desc === this.type) {
          edits.push(method.codeOffset + instruction.pc);
        }
      }
    }
    if (!edits.length) return bytes;
    const patched = Uint8Array.from(bytes), meta = layout(patched), n = meta.count;
    for (const at of edits) { patched[at] = 0xb6; meta.view.setUint16(at + 1, n + 3); }
    return appendConstants(patched, meta, [utf(getters[0].name), utf(getters[0].desc), [12, ...u2(n), ...u2(n + 1)], [10, ...u2(meta.self), ...u2(n + 2)]]);
  }
}
class ItemBlockTransformer extends FieldRedirectTransformer { constructor() { super('net/minecraft/item/ItemBlock', 'Lnet/minecraft/block/Block;', 'getBlockRaw'); } }
class ItemBlockSpecialTransformer extends FieldRedirectTransformer { constructor() { super('net/minecraft/item/ItemBlockSpecial', 'Lnet/minecraft/block/Block;', 'getBlockRaw'); } }
class ItemStackTransformer extends FieldRedirectTransformer { constructor() { super('net/minecraft/item/ItemStack', 'Lnet/minecraft/item/Item;', 'getItemRaw'); } }
class PotionEffectTransformer extends FieldRedirectTransformer { constructor() { super('net/minecraft/potion/PotionEffect', 'Lnet/minecraft/potion/Potion;', 'getPotionRaw'); } }
class MarkerTransformer {
  constructor(rules = '') {
    this.rules = new Map();
    for (const raw of rules.split(/\r?\n/)) {
      const line = raw.split('#')[0].trim(); if (!line) continue;
      const [owner, interfaces, ...extra] = line.split(/\s+/);
      const names = interfaces?.split(',');
      if (!names?.every(name => /^[\w$/]+(?:\.[\w$/]+)*$/.test(name)) || extra.length) throw new Error(`Invalid marker rule: ${raw}`);
      this.rules.set(slash(owner), new Set([...(this.rules.get(slash(owner)) ?? []), ...names.map(slash)]));
    }
  }
  transform(raw, mapped, bytes) {
    const wanted = this.rules.get(slash(raw)); if (!bytes || !wanted) return bytes;
    const meta = layout(bytes), present = new Set(meta.interfaces.map(id => meta.pool[meta.pool[id].name]));
    const interfaces = [...meta.interfaces], constants = [];
    for (const name of wanted) if (!present.has(name)) {
      const id = meta.count + constants.length;
      constants.push(utf(name), [7, ...u2(id)]); interfaces.push(id + 1);
    }
    if (!constants.length) return bytes;
    return appendConstants(bytes, meta, constants, [bytes.subarray(meta.constantsEnd, meta.interfaceStart), u2(interfaces.length),
      ...interfaces.map(u2), bytes.subarray(meta.fields.start)]);
  }
}
class SoundEngineFixTransformer {
  // Partial: declare the upstream stream-removal flag. Library and StreamThread
  // control-flow patches require frame-aware rewriting and are not applied.
  transform(raw, mapped, bytes) {
    if (!bytes || slash(mapped ?? raw) !== 'paulscode/sound/Source') return bytes;
    const meta = layout(bytes);
    if (meta.fields.members.some(field => field.name === 'removed')) return bytes;
    const n = meta.count;
    return appendConstants(bytes, meta, [utf('removed'), utf('Z')], [bytes.subarray(meta.constantsEnd, meta.fields.start),
      u2(meta.fields.members.length + 1), bytes.subarray(meta.fields.start + 2, meta.fields.end),
      [...u2(1), ...u2(n), ...u2(n + 1), ...u2(0)], bytes.subarray(meta.fields.end)]);
  }
}
class FMLDeobfuscatingRemapper {
  constructor(srg = '', { parents = () => [], staticFieldType = () => null } = {}) {
    Object.assign(this, { parents, staticFieldType });
    this.classes = new Map(); this.reverse = new Map(); this.fields = new Map(); this.methods = new Map();
    for (const row of srg.split(/\r?\n/)) {
      const [tag, from, descOrTo, methodTo, targetDesc] = row.trim().split(/\s+/);
      if (!row.trim() || row.trimStart().startsWith('#') || tag === 'PK:') continue;
      if (tag === 'CL:' && from && descOrTo) { this.classes.set(from, descOrTo); this.reverse.set(descOrTo, from); }
      else if (tag === 'FD:' && from && descOrTo) this.fields.set(from, descOrTo.slice(descOrTo.lastIndexOf('/') + 1));
      else if (tag === 'MD:' && from && descOrTo && methodTo && targetDesc) this.methods.set(from + descOrTo, methodTo.slice(methodTo.lastIndexOf('/') + 1));
      else throw new Error(`Invalid SRG mapping: ${row}`);
    }
  }
  lookupClass(table, name) {
    if (table.has(name)) return table.get(name);
    const nested = name.lastIndexOf('$');
    return nested < 0 ? name : this.lookupClass(table, name.slice(0, nested)) + name.slice(nested);
  }
  map(name) { return this.lookupClass(this.classes, name); }
  unmap(name) { return this.lookupClass(this.reverse, name); }
  mapDesc(desc) { return desc.replace(/L([^;]+);/g, (_match, type) => `L${this.map(type)};`); }
  member(table, owner, key, seen = new Set()) {
    if (!owner || seen.has(owner)) return undefined;
    seen.add(owner);
    const direct = table.get(`${owner}/${key}`);
    if (direct !== undefined) return direct;
    for (const parent of this.parents(owner)) {
      const inherited = this.member(table, parent, key, seen); if (inherited !== undefined) return inherited;
    }
  }
  mapFieldName(owner, name) { return this.member(this.fields, owner, name) ?? name; }
  mapMethodName(owner, name, desc) { return this.member(this.methods, owner, name + desc) ?? name; }
}
class FMLRemappingAdapter {
  constructor(remapper) { this.remapper = remapper; }
  mapField({ owner, name, desc, op, ...rest }) {
    const r = this.remapper, mapped = r.map(owner), field = r.mapFieldName(owner, name);
    const adjusted = (op === 'GETSTATIC' || op === 0xb2) && mapped.startsWith('net/minecraft/') && r.mapDesc(desc).startsWith('Lnet/minecraft/')
      ? r.staticFieldType(owner, name, mapped, field) : null;
    return { ...rest, op, owner: mapped, name: field, desc: r.mapDesc(adjusted ?? desc) };
  }
  mapMethod({ owner, name, desc, ...rest }) {
    const r = this.remapper;
    return { ...rest, owner: r.map(owner), name: r.mapMethodName(owner, name, desc), desc: r.mapDesc(desc) };
  }
  mapLambda({ name, desc, bootstrap, sam, ...rest }) {
    const r = this.remapper, returnType = /\)L([^;]+);$/.exec(desc)?.[1];
    return { ...rest, bootstrap, sam: r.mapDesc(sam), desc: r.mapDesc(desc), name: bootstrap === 'java/lang/invoke/LambdaMetafactory' && returnType
      ? r.mapMethodName(returnType, name, sam) : name };
  }
}
class DeobfuscationTransformer {
  constructor(remapper, rewrite, { development = false } = {}) { Object.assign(this, { remapper, rewrite, development }); }
  remapClassName(name) { return dotted(this.remapper.map(slash(name))); }
  unmapClassName(name) { return dotted(this.remapper.unmap(slash(name))); }
  transform(raw, mapped, bytes) {
    const name = dotted(raw);
    if (!bytes || /^(java\.|javax\.|sun\.|com\.(google|mojang|sun|ibm|jcraft)\.|io\.netty\.|org\.(objectweb|apache)\.|paulscode\.|scala\.|it\.unimi\.dsi\.fastutil\.|joptsimple\.|oshi\.)/.test(name)) return bytes;
    if (this.development && /^net\.(minecraft|minecraftforge)\./.test(name)) return bytes;
    return this.rewrite(bytes, new FMLRemappingAdapter(this.remapper), raw, mapped);
  }
}
const ReobfuscationMarker = Object.freeze({
  isPresent(bytes) { return !!parse(compat(bytes), { annotations: true }).annotations?.some(annotation => annotation.type === 'net.minecraftforge.fml.common.asm.ReobfuscationMarker'); }
});
class LZMAInputSupplier {
  constructor(open, decode) { Object.assign(this, { open, decode }); }
  getInput() {
    const source = this.open();
    try { return this.decode(source); } catch (error) { source.close?.(); throw error; }
  }
}
class FMLForgePlugin {
  getASMTransformerClass() { return []; }
  getModContainerClass() { return 'net.minecraftforge.common.ForgeModContainer'; }
  getSetupClass() { return null; }
  getAccessTransformerClass() { return null; }
  injectData(data) {
    const get = key => data.get ? data.get(key) : data[key];
    this.RUNTIME_DEOBF = !!get('runtimeDeobfuscationEnabled'); this.forgeLocation = get('coremodLocation');
  }
}
class FMLSanityChecker {
  // Policy over provenance reported by a trusted host. No code-signer or JVM
  // protection-domain verification is implemented by this adapter itself.
  constructor(host) { this.host = host; }
  injectData(data) {
    const get = key => data.get ? data.get(key) : data[key];
    this.liveEnv = !!get('runtimeDeobfuscationEnabled'); this.fmlLocation = get('coremodLocation');
    this.host.setupPatches?.(this.host.side);
    this.host.setupRemapper?.(get('mcLocation'), get('classLoader'), get('deobfuscationFileName'));
  }
  call() {
    const fml = this.host.verifiedFingerprints('fml').map(value => value.toLowerCase());
    if (!fml.some(id => ['510afb4cafa4a0f2f5cfc50eb4cc3c30244ae38e', 'e3c3d50c7c986df74c645c0ac54639741c90a557'].includes(id))) {
      // FML reports a missing signature; Minecraft failures are handled below.
      this.host.warn?.('FML signer could not be verified');
    }
    if (this.liveEnv && this.host.side === 'CLIENT' && !this.host.verifiedFingerprints('minecraft').some(id => id.toLowerCase() === 'cd99959656f753dc28d863b46769f7f8fbaefcfc')) {
      throw new Error('Minecraft signer could not be verified');
    }
    return null;
  }
}
module.exports = { FieldRedirectTransformer, ItemBlockTransformer, ItemBlockSpecialTransformer, ItemStackTransformer, PotionEffectTransformer,
  MarkerTransformer, SoundEngineFixTransformer, FMLDeobfuscatingRemapper, FMLRemappingAdapter, DeobfuscationTransformer,
  ReobfuscationMarker, LZMAInputSupplier, FMLForgePlugin, FMLSanityChecker };
