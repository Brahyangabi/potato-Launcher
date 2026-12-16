'use strict';
// Small, synthetic Java 8 classfiles. No Mojang classes or copied method bodies.
const internal = 'net/minecraft/block/state/BlockStateContainer';
const owner = internal.replace(/\//g, '.');
const state = internal + '$StateImplementation';
const args = 'Lnet/minecraft/block/Block;Lcom/google/common/collect/ImmutableMap;';
const desc = '(' + args + 'Lcom/google/common/collect/ImmutableMap;)L' + state + ';';
const u2 = n => Buffer.from([n >>> 8, n & 255]);
const u4 = n => Buffer.from([n >>> 24, n >>> 16, n >>> 8, n]);
const cat = (...parts) => Buffer.concat(parts);
const tag = (n, ...indices) => cat(Buffer.from([n]), ...indices.map(u2));
const utf = s => cat(Buffer.from([1]), u2(s.length), Buffer.from(s));
function build(name, extra, methods, attributes = [], interfaces = []) {
 const constants = [utf(name),tag(7,1),utf('java/lang/Object'),tag(7,3),utf('Code'),...extra];
 const bodies = methods.map(({ access, name, desc, stack, locals, code, attributes: memberAttributes = [] }) => {
   const id = constants.push(utf(name)), type = constants.push(utf(desc));
   return cat(u2(access),u2(id),u2(type),u2(1+memberAttributes.length),u2(5),u4(code.length+12),u2(stack),u2(locals),u4(code.length),Buffer.from(code),u2(0),u2(0),...memberAttributes);
 });
 return cat(Buffer.from('cafebabe00000034','hex'),u2(constants.length+1),...constants,
   u2(0x21),u2(2),u2(4),u2(interfaces.length),...interfaces.map(u2),u2(0),u2(bodies.length),...bodies,u2(attributes.length),...attributes);
}
const container = build(internal,[utf('java/util/Collections'),tag(7,6),utf('emptyList'),utf('()Ljava/util/List;'),tag(12,8,9),tag(10,7,10)], [
 { access:4,name:'createState',desc,stack:1,locals:4,code:[1,176] },
 { access:1,name:'func_177623_d',desc:'()Ljava/util/Collection;',stack:1,locals:1,code:[184,0,11,176] },
]);
const baseState = build(state,[utf('<init>'),utf('()V'),tag(12,6,7),tag(10,4,8)], [
 { access:4,name:'<init>',desc:'('+args+')V',stack:1,locals:3,code:[42,183,0,9,177] },
]);
module.exports = { owner, desc, container, state, baseState, build, tag, utf, u2, u4, cat };
