'use strict';
const { ImmutableJavaMap, ImmutableSetView } = require('./jdk');

// Expose class-file discoveries without running class initializers. Candidate
// filesystem paths and the per-container Guava multimap are separate APIs.
function createAsmDataTable(classes) {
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
      const cls = classes.get(entry.slice(0, -6));
      if (!cls) continue;
      const record = (annotations, name) => {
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
