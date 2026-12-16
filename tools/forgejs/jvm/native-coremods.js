'use strict';
const { parse } = require('../../mod2efi/lib/classfile');
const { compat } = require('../bytes');
const { interpretedClassDefinitions } = require('./coremods');
const normalize = name => name.replace(/\//g, '.');

// Contract for a compiler build with preserved dispatch boundaries. Generated
// callers must call dispatch (including virtual calls that would otherwise be
// inlined). Loading a second definition cannot rewrite existing JS call sites.
function nativeCoremodBridge(source, entries, { libraries, pluginData } = {}) {
  const slots = new Map(), owners = new Set();
  let module;
  const changed = new Map();
  for (const entry of entries) {
    const { id, owner, name, desc } = entry;
    if (slots.has(id) || !source.has(owner) || !name || !desc) throw new Error('Invalid native coremod slot: ' + id);
    slots.set(id, entry);
    owners.add(owner);
  }
  if (!slots.size) throw new Error('No native coremod dispatch slots');
  return {
    libraries, pluginData,
    install(pipeline, jar) {
      if (module) throw new Error('Native coremod bridge already installed');
      const layouts = new Map();
      const nativeSource = {
        has: owner => owners.has(owner),
        read(owner) {
          const input = source.read(owner);
          const original = parse(compat(input.bytes));
          if (normalize(original.name) !== owner) throw new Error('Wrong original class definition: ' + owner);
          if (!layouts.has(owner)) layouts.set(owner, new Set(original.fields.map(f => f.name + ':' + f.desc)));
          return input;
        }
      };
      // Preserve native execution if the entire class is byte-identical.
      const tracked = { define(raw, owner, input, install) {
        return pipeline.define(raw, owner, input, (name, output) => {
          const model = install(name, output);
          changed.set(name, input.length !== output.length || output.some((byte, i) => byte !== input[i]));
          return model;
        });
      } };
      interpretedClassDefinitions(jar, nativeSource).install(tracked);
      jar.useNativeFieldLayout(owner => layouts.get(owner));
      module = jar;
    },
    dispatch(id, fallback, receiver, args) {
      const entry = slots.get(id);
      if (!entry) throw new Error('Unknown native coremod slot: ' + id);
      if (!module) return Reflect.apply(fallback, receiver, args);
      const model = module.classes.get(entry.owner);
      if (!changed.get(entry.owner)) return Reflect.apply(fallback, receiver, args);
      const found = model?.methods.get(entry.name + entry.desc);
      if (!found?.insns) throw new Error('Missing native coremod entry: ' + entry.owner + '.' + entry.name + entry.desc);
      if (!(found.access & 8)) module.bindNativeReceiver(receiver, entry.owner);
      return module.invokeJar(entry.owner, entry.name, entry.desc, args, receiver);
    }
  };
}
module.exports = { nativeCoremodBridge };
