'use strict';

// Forge 1.12.2 permission registry and typed request contexts. No browser
// metadata is accepted as evidence that a profile is a server operator.
const { JavaThrowable } = require('./java-lang');
const { JavaSet } = require('./jdk');
const PREFIX = 'net.minecraftforge.server.permission.';
const CONTEXT = PREFIX + 'context.';
const ref = name => 'L' + name.replace(/\./g, '/') + ';';
const STR = 'Ljava/lang/String;', PROFILE = 'Lcom/mojang/authlib/GameProfile;';
const PLAYER = 'Lnet/minecraft/entity/player/EntityPlayer;', WORLD = 'Lnet/minecraft/world/World;';
const POS = 'Lnet/minecraft/util/math/BlockPos;', STATE = 'Lnet/minecraft/block/state/IBlockState;', FACE = 'Lnet/minecraft/util/EnumFacing;';
const LEVEL = PREFIX + 'DefaultPermissionLevel', HANDLER = PREFIX + 'IPermissionHandler';
const fail = (type, msg) => { throw new JavaThrowable('java.lang.' + type, msg); };
const requireValue = (value, label) => { if (value == null) fail('NullPointerException', label); return value; };
const typed = (name, value) => Object.defineProperty(value, '$javaClass', { value: name });

function createPermissions(ctx) {
  const { call, create, classToken } = ctx;
  const enumValue = (type, name, index, values = {}) => typed(type, Object.assign(values, {
    $enumName: name, $ordinal: index, name: () => name, ordinal: () => index, toString: () => name
  }));
  const levels = Object.fromEntries(['ALL', 'OP', 'NONE'].map((name, i) => [name, Object.freeze(enumValue(LEVEL, name, i))]));
  class ContextKey {
    constructor(id, type) {
      requireValue(id, 'ContextKey ID'); requireValue(type, 'ContextKey type');
      if (!id.length) fail('IllegalArgumentException', 'ContextKey ID cannot be empty');
      Object.assign(this, { id, type });
      typed(CONTEXT + 'ContextKey', this);
    }
    toString() { return this.id; }
    getTypeClass() { return this.type; }
    equals(other) { return other != null && String(other) === this.id; }
    hashCode() { let n = 0; for (let i = 0; i < this.id.length; i++) n = (Math.imul(n, 31) + this.id.charCodeAt(i)) | 0; return n; }
  }
  const keys = Object.fromEntries(Object.entries({ POS: ['pos', POS], TARGET: ['target', 'Lnet/minecraft/entity/Entity;'],
    FACING: ['facing', FACE], AREA: ['area', 'Lnet/minecraft/util/math/AxisAlignedBB;'], BLOCK_STATE: ['blockstate', STATE] })
    .map(([name, [id, descriptor]]) => [name, new ContextKey(id, classToken(descriptor.slice(1, -1).replace(/\//g, '.')))]));
  class Context {
    constructor() { this.data = new Map(); }
    getWorld() { return null; }
    getPlayer() { return null; }
    get(key) { return this.data.get(String(key)) ?? null; }
    has(key) { return this.covers(key) || this.data.has(String(key)); }
    set(key, value) { if (!this.covers(key)) this.data.set(String(key), value); return this; }
    covers() { return false; }
  }
  class WorldContext extends Context {
    constructor(world) { super(); this.world = requireValue(world, 'world'); }
    getWorld() { return this.world; }
  }
  class PlayerContext extends Context {
    constructor(player) { super(); this.player = requireValue(player, 'player'); }
    getPlayer() { return this.player; }
    getWorld() { return call(this.player, 'net.minecraft.entity.player.EntityPlayer', 'func_130014_f_', '()' + WORLD); }
  }
  class AreaContext extends PlayerContext {
    constructor(player, area) { super(player); this.area = requireValue(area, 'area'); }
    covers(key) { return keys.AREA.equals(key); }
    get(key) { return this.covers(key) ? this.area : super.get(key); }
  }
  class TargetContext extends PlayerContext {
    constructor(player, target) { super(player); this.target = target; }
    covers(key) { return this.target != null && keys.TARGET.equals(key); }
    get(key) { return keys.TARGET.equals(key) ? this.target : super.get(key); }
  }
  class BlockPosContext extends PlayerContext {
    constructor(player, pos, state, facing) { super(player); Object.assign(this, { pos: requireValue(pos, 'pos'), state, facing }); }
    covers(key) { return keys.POS.equals(key) || keys.BLOCK_STATE.equals(key) || this.facing != null && keys.FACING.equals(key); }
    get(key) {
      if (keys.POS.equals(key)) return this.pos;
      if (keys.FACING.equals(key)) return this.facing;
      if (keys.BLOCK_STATE.equals(key)) {
        this.state ??= call(this.getWorld(), 'net.minecraft.world.World', 'func_180495_p', '(' + POS + ')' + STATE, [this.pos]);
        return this.state;
      }
      return super.get(key);
    }
  }
  const classes = { Context, WorldContext, PlayerContext, AreaContext, TargetContext, BlockPosContext, ContextKey };
  for (const [name, type] of Object.entries(classes)) if (name !== 'ContextKey') typed(CONTEXT + name, type.prototype);
  const constructors = {
    [CONTEXT + 'Context']: { '()V': () => new Context() },
    [CONTEXT + 'WorldContext']: { ['(' + WORLD + ')V']: ([world]) => new WorldContext(world) },
    [CONTEXT + 'PlayerContext']: { ['(' + PLAYER + ')V']: ([player]) => new PlayerContext(player) },
    [CONTEXT + 'AreaContext']: { ['(' + PLAYER + 'Lnet/minecraft/util/math/AxisAlignedBB;)V']: args => new AreaContext(...args) },
    [CONTEXT + 'TargetContext']: { ['(' + PLAYER + 'Lnet/minecraft/entity/Entity;)V']: args => new TargetContext(...args) },
    [CONTEXT + 'BlockPosContext']: {
      ['(' + PLAYER + POS + STATE + FACE + ')V']: args => new BlockPosContext(...args),
      ['(' + PLAYER + 'Lnet/minecraft/util/math/ChunkPos;)V']: ([player, chunk]) => {
        const coordinate = name => call(chunk, 'net.minecraft.util.math.ChunkPos', name, '()I');
        const pos = create('net.minecraft.util.math.BlockPos', '(III)V', [coordinate('func_180334_c') + 8, 0, coordinate('func_180333_d') + 8]);
        return new BlockPosContext(player, pos, null, null);
      }
    }
  };
  const nodes = new Map(), descriptions = new Map();
  const nodeSet = new JavaSet();
  nodeSet.set = { [Symbol.iterator]: () => nodes.keys(), get size() { return nodes.size; }, has: key => nodes.has(key) };
  nodeSet.iterator = () => new JavaSet([...nodes.keys()]).iterator();
  nodeSet.size = () => nodes.size;
  nodeSet.contains = key => nodes.has(key);
  nodeSet.isEmpty = () => nodes.size === 0;
  // Create it lazily: runtime collections are configured after this module is installed.
  let nodeView = null;
  const implementation = enumValue(PREFIX + 'DefaultPermissionHandler', 'INSTANCE', 0, {
    registerNode(node, level, description) {
      nodes.set(node, level);
      if (description.length) descriptions.set(node, description);
    },
    getRegisteredNodes() {
      return nodeView ??= call(undefined, 'java.util.Collections', 'unmodifiableSet', '(Ljava/util/Set;)Ljava/util/Set;', [nodeSet]);
    },
    getNodeDescription(node) { return descriptions.get(node) ?? ''; },
    getDefaultPermissionLevel(node) { return nodes.get(node) ?? levels.NONE; },
    hasPermission(profile, node) {
      const level = this.getDefaultPermissionLevel(node);
      if (level === levels.ALL) return true;
      if (level !== levels.OP) return false;
      // Ask only a trusted server adapter. With no server, deny like Forge.
      return ctx.canSendCommands?.(profile) === true;
    }
  });
  let current = implementation, afterPreInit = false;
  const validateNode = node => { requireValue(node, 'permission node'); if (!node.length) fail('IllegalArgumentException', 'Permission node cannot be empty'); };
  const has = (profile, node, context) => {
    requireValue(profile, 'profile'); validateNode(node);
    return !!call(current, HANDLER, 'hasPermission', '(' + PROFILE + STR + ref(CONTEXT + 'IContext') + ')Z', [profile, node, context]);
  };
  const statics = {
    [CONTEXT + 'ContextKey']: { create: (id, type) => new ContextKey(id, type) },
    [PREFIX + 'PermissionAPI']: {
      getPermissionHandler: () => current,
      setPermissionHandler(handler) {
        requireValue(handler, 'permission handler');
        if (afterPreInit) fail('IllegalStateException', 'Cannot replace the permission handler after PreInit');
        current = handler;
      },
      registerNode(node, level, description) {
        validateNode(node); requireValue(level, 'permission level'); requireValue(description, 'description');
        if (!afterPreInit) fail('IllegalStateException', 'Cannot register permission nodes before Init');
        call(current, HANDLER, 'registerNode', '(' + STR + ref(LEVEL) + STR + ')V', [node, level, description]);
        return node;
      },
      hasPermission(...args) {
        if (args.length !== 2) return has(...args);
        const [player, node] = args;
        requireValue(player, 'player');
        return has(call(player, 'net.minecraft.entity.player.EntityPlayer', 'func_146103_bH', '()' + PROFILE), node, new PlayerContext(player));
      }
    }
  };
  const parents = { [CONTEXT + 'Context']: [CONTEXT + 'IContext'], [CONTEXT + 'WorldContext']: [CONTEXT + 'Context'],
    [CONTEXT + 'PlayerContext']: [CONTEXT + 'Context'], [CONTEXT + 'AreaContext']: [CONTEXT + 'PlayerContext'],
    [CONTEXT + 'TargetContext']: [CONTEXT + 'PlayerContext'], [CONTEXT + 'BlockPosContext']: [CONTEXT + 'PlayerContext'],
    [PREFIX + 'DefaultPermissionHandler']: [HANDLER, 'java.lang.Enum'] };
  return { constructors, statics, parents, enums: { [LEVEL]: levels, [PREFIX + 'DefaultPermissionHandler']: { INSTANCE: implementation } },
    fields: { [CONTEXT + 'ContextKeys']: keys }, interfaces: [CONTEXT + 'IContext', HANDLER], enterInit() { afterPreInit = true; } };
}
module.exports = { createPermissions };
