'use strict';
const { parse } = require('../../mod2efi/lib/classfile');
const { compat } = require('../bytes');
const { ImmutableJavaMap, ImmutableSetView } = require('./jdk');

// Expose class-file discoveries without running class initializers. Candidate
// filesystem paths and the per-container Guava multimap are separate APIs.
function createAsmDataTable(classes, side) {
  let index;
  function build() {
    const all = new Map();
    function add(annotationName, className, objectName, values) {
      const info = values == null ? null : new ImmutableJavaMap(Object.entries(values));
      const entry = Object.freeze({ getAnnotationName: () => annotationName, getClassName: () => className,
        getObjectName: () => objectName, getAnnotationInfo: () => info });
      if (!all.has(annotationName)) all.set(annotationName, []);
      all.get(annotationName).push(entry);
    }
    if (classes) for (const entry of classes.entries()) {
      let cls;
      try {
        const owner = entry.slice(0, -6);
        cls = typeof classes.readClassBytes === 'function'
          ? parse(compat(classes.readClassBytes(owner)), { invisibleAnnotations: true })
          : classes.get(owner);
      }
      catch { continue; } // Discovery must not define classes or initialize a wrong-side class.
      const wrongSide = annotations => side && annotations?.some(a =>
        a.type === 'net.minecraftforge.fml.relauncher.SideOnly' && a.values.value?.name !== side);
      if (!cls || wrongSide(cls.annotations)) continue;
      const record = (annotations, name) => {
        if (wrongSide(annotations)) return;
        for (const annotation of annotations || []) add(annotation.type, cls.name, name, annotation.values || {});
      };
      record(cls.annotations, cls.name);
      for (const field of cls.fields) record(field.annotations, field.name);
      for (const method of cls.methods.values()) record(method.annotations, method.name + method.desc);
      for (const intf of cls.interfaces) add(intf.replace(/\./g, '/'), cls.name.replace(/\./g, '/'), null, null);
    }
    return all;
  }
  return { getAll(name) { if (!index) index = build(); return new ImmutableSetView(index.get(name) || []); } };
}

module.exports = { createAsmDataTable };
