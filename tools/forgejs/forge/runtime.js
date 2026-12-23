/* The Forge side of the port: the objects a mod's bytecode asks for by name.
 *
 * The interpreter asks this module for every symbol the jar does not implement
 * itself. There are three kinds of answer, and they are kept apart on purpose:
 *
 *   - Forge API (this file + config.js + eventbus.js): written here, one
 *     implementation for every mod.
 *   - Client API (`net.minecraft.*`): bound to the client's own JS functions.
 *     Not this file's job, so an unbound one is recorded, not invented.
 *   - Anything else: recorded as unbound and thrown by name. A loader that
 *     silently returns `undefined` for a missing symbol produces a mod that
 *     half-works, which is worse than a message saying which symbol is missing.
 */

const { Configuration, ConfigCategory, Property } = require('./config');
const { NetworkRegistry, SimpleNetworkWrapper, FMLEventChannel, TargetPoint } = require('./network');
const { encodeFml, decodeFml } = require('./runtime-network');
const { OWNER: PROGRESS_OWNER, BAR: PROGRESS_BAR, createProgressManager } = require('./progress');
const { Stopwatch, TIME_UNIT } = require('./stopwatch');
const { BUS: FML_GUAVA_BUS, connectLifecycleContainer } = require('./fml-lifecycle-bus');
const { createAsmDataTable } = require('./asm-data');
const { TYPES: IMC_TYPES, createRuntimeMailbox } = require('./inter-mod-comms');
const { BASES: ABSTRACT_COLLECTIONS, abstractMethod, isAbstractCollectionType } = require('./abstract-collections');
const { createRegistryView } = require('./registry-view');
const { createCollectionDefaults } = require('./collection-defaults');
const { createOreDictionary, OWNER: ORE_OWNER, WILDCARD: ORE_WILDCARD } = require('./ore-dictionary');
const { createBrewing, REGISTRY: BREWING_REGISTRY, RECIPE: BREWING_RECIPE, STACK: BREWING_STACK } = require('./brewing');
const { createComparators } = require('./comparators');
const { createObjects } = require('./objects');
const INT_MAPS = require('./int-maps');
const FASTUTIL = require('./fastutil-collections');
const { createFurnaceRecipes } = require('./furnace-recipes');
const { createPairs } = require('./pairs');
const { createIngredients } = require('./ingredients');
const { precondition } = require('./preconditions');
const { findRecipeMatches } = require('./recipe-matcher');
const { createAnimationValues } = require('./animation-values');
const REGEX = require('./regex');
const { createModelState } = require('./model-state');
const { createPropertyApi } = require('./property-api');
const { createWorldData } = require('./world-data');
const { createRegistrations } = require('./registrations');
const { createGraphTimings } = require('./graph-timings');
const { createGDiff } = require('./gdiff');
const SIDED_COMMON_METHODS = new Set(['getMinecraftServerInstance', 'getWorldThread', 'getClientToServerNetworkManager',
  'getClientPlayHandler', 'getCurrentLanguage', 'showGuiScreen', 'reloadRenderers', 'resetClientRecipeBook',
  'reloadSearchTrees', 'reloadCreativeSettings', 'getDataFixer', 'shouldAllowPlayerLogins', 'allowLogins']);
const recipeContainer = require('./recipe-container');
const eventContracts = require('./event-contracts');
const plantContract = require('./plant-types');
const loaderContext = require('../loader-context');
const teleporter = require('./teleporter');
const messageContext = require('./message-context');
const simpleMessage = require('./simple-message');
const fileResourcePack = require('./fml-file-resource-pack');
const hostedServices = Object.freeze({
  eventContracts,
  plantContract,
  packageContracts: require('./package-contracts'),
  recipeContainer,
  teleporter,
  messageContext,
  simpleMessage,
  fileResourcePack,
  folderResourcePack: require('./fml-folder-resource-pack'),
  fmlClientHandler: require('./fml-client-handler'),
  fmlCommonHandler: require('./fml-common-handler'),
  networkCheckHandler: require('./network-check-handler'),
  sidedHandler: require('./sided-handler'),
  fmlWorldData: require('./fml-world-data'),
  forgeModContainer: require('./forge-mod-container'),
  proxyInjector: require('./proxy-injector'),
  fmlSecurityManager: require('./fml-security-manager'),
  fmlModContainer: require('./fml-mod-container'),
  fmlOutboundHandler: require('./fml-outbound-handler'),
  automaticEventSubscriber: require('./automatic-event-subscriber'),
  fmlNetworkHandler: require('./fml-network-handler'),
  embeddedNetwork: require('./embedded-network'),
  entitySpawn: require('./entity-spawn-handler'),
  libraryManager: require('./library-manager'),
  languageAdapters: require('./language-adapters'),
  configChangedEvents: require('./config-changed-event'),
  serverLifecycle: require('./server-lifecycle'),
  gameData: require('./game-data'),
  launchLifecycle: require('./launch-lifecycle'),
  yggdrasil: require('./yggdrasil'),
  browserLaunch: require('./browser-launch'),
  modContainers: require('./mod-containers'),
  startupServices: require('./startup-services'),
  worldBackup: require('./world-backup'),
  classTransformers: require('../jvm/forge-transformers'),
  blockLighting: require('./block-lighting'),
  clientRender: require('./client-render-services'),
  handshake: require('./handshake'),
  modDiscovery: require('./mod-discovery'),
  chunkIO: require('./chunk-io'),
  blockstateModels: require('./blockstate-models'),
  runtimeNetwork: require('./runtime-network'),
  serverConsole: require('./server-console'),
  fluidBlocks: require('./fluid-blocks'),
  configScreens: require('./config-screens'),
  animationRender: require('./animation-render'),
  itemMesh: require('./item-mesh'),
  geometryModels: require('./geometry-models'),
  specialModels: require('./special-models'),
  classPatches: require('./class-patches'),
  serverCommands: require('./server-commands'),
  libraryRepository: require('./library-repository'),
  terminalFormat: require('./terminal-format'),
  startupScreens: require('./gui/startup-screens'),
  networkSupport: require('./network-support'),
  worldHostAdapters: require('./world-host-adapters'),
  vanillaInventory: require('./vanilla-inventory'),
  loadingSupport: require('./gui/loading-support'),
  loaderDiagnostics: require('./loader-diagnostics'),
  gameHostExtras: require('./game-host-extras'),
  fluidHostExtras: require('./fluid-host-extras'),
  stateHostExtras: require('./state-host-extras'),
  loaderHostExtras: require('./loader-host-extras'),
  lifecycleHostExtras: require('./lifecycle-host-extras'),
  registryExtras: require('./registry-extras'),
  forgeRemapping: require('../jvm/forge-remapping')
});
const { createExtensionApi } = require('./extension-api');
const { createForgeHelpers } = require('./forge-helpers');
const { createConfigWidgets } = require('./config-widgets');
const { createConfigReflection } = require('./config-reflection');
const { createModelLoaders } = require('./model-loaders');
const forgeConstants = require('./forge-constants');
const { createCustomRegistries } = require('./custom-registries');
const { createGameRegistry } = require('./game-registry');
const { createFileUtilities } = require('./file-utilities');
const { createItemPredicates } = require('./item-predicates');
const { createVertexPipeline } = require('./vertex-pipeline');
const { createConfigElements } = require('./config-elements');
const { createPlantTypes } = require('./plant-types');
const { createCraftingApi } = require('./crafting-api');
const { createSelectiveReload, TYPE: RESOURCE_TYPE } = require('./selective-reload');
const { createWorldTickets } = require('./world-tickets');
const { createCapabilities } = require('./capabilities');
const { createItems } = require('./items');
const { createPermissions } = require('./permissions');
const { createFluidHandlers } = require('./fluid-handlers');
const { createFluids } = require('./fluids');
const { arrayMethod } = require('./arrays');
const JDK_COLLECTIONS = require('./jdk');
const MINECRAFT = require('./minecraft');
const { createReflection } = require('./reflect');
const { createJarReflection } = require('./jar-reflection');
const BIGMATH = require('./bigmath');
const NIO = require('./nio');
const { createGson } = require('./gson');
const { createKeyBindings, KEY_BINDING } = require('./keybinds');
/* LWJGL's vectors: geometry a mod builds itself, in LWJGL 2's own terms */
const VECMATH = require('./vecmath');
const { createJavaLang, JavaThrowable, PARENTS } = require('./java-lang');
const { Scanner, byteStream } = require('./scanner');
const { createFileSystem } = require('./files');
const { createShims } = require('./shims');
const { createClientBindings } = require('./client');
const { EventBus, Event, EventPriority, ListenerList } = require('../eventbus');
const { memoryFile } = require('./file');

const GAMEPLAY_EVENTS = require('./gameplay-events');
const IMMUTABLE = require('./immutable-collections');
const HASH_BIMAP = require('./hash-bimap');
const HASH_TABLE = require('./hash-table');
const TABLES = require('./immutable-table');
const { HoverChecker } = require('./gui/hover-checker');
const HOVER_CHECKER = 'net.minecraftforge.fml.client.config.HoverChecker';

const SIDE = {
  CLIENT: { name: 'CLIENT', ordinal: 0, isClient: () => true, isServer: () => false, toString: () => 'CLIENT' },
  SERVER: { name: 'SERVER', ordinal: 1, isClient: () => false, isServer: () => true, toString: () => 'SERVER' }
};

/* JS classes a mod may construct by name, as Forge spells them */
const { EnergyStorage, INTERFACE: ENERGY_INTERFACE, STORAGE: ENERGY_STORAGE } = require('./energy');
const EVENT_LISTENER_PREFIX = 'net.minecraftforge.fml.common.eventhandler.';
const EVENT_LISTENER = EVENT_LISTENER_PREFIX + 'IEventListener';
const LISTENER_LIST = EVENT_LISTENER_PREFIX + 'ListenerList';
const EVENT_INVOKE_DESC = '(Lnet/minecraftforge/fml/common/eventhandler/Event;)V';
const GENERIC_EVENT_INTERFACE = eventContracts.GENERIC_EVENT;
const VERSION = require('./versioning');
const { createLoaderApi, TYPES: LOADER_TYPES } = require('./loader-api');
const ARTIFACT_VERSION = VERSION.PREFIX + 'ArtifactVersion';
const COMPARATOR = 'java.util.Comparator';
const EXTRA_TYPES = new Set([eventContracts.CANCELABLE, ARTIFACT_VERSION, LOADER_TYPES.TELEPORTER, LOADER_TYPES.CONTEXT, LOADER_TYPES.SHORT_NAME,
  LOADER_TYPES.JSON, ...Object.keys(PARENTS).filter(name => name.startsWith('net.minecraftforge.'))]);
/* ConfigLib is a library mod a jar links against, not Forge: its static block
 * asks for a builder and reads every value back through `Supplier.get`. The
 * builder answers with the value the jar passed to `define` — the mod's own
 * default — which is the truth until a real config file says otherwise. */
function configLibSupplier(value) {
  return { get() { return value; } };
}
function configLibBuilder() {
  const builder = {
    push() { return builder; },
    pop() { return builder; },
    build() { return builder; },
    dontSync() { return builder; },
    comment() { return builder; },
    define(name, value) { return configLibSupplier(value); }
  };
  return builder;
}
const CLASSES = {
  [ENERGY_STORAGE]: EnergyStorage,
  ...Object.fromEntries(Object.entries(VERSION.classes).map(([name, type]) => [VERSION.PREFIX + name, type])),
  'net.minecraftforge.common.config.Configuration': Configuration,
  'net.minecraftforge.common.config.ConfigCategory': ConfigCategory,
  'net.minecraftforge.common.config.Property': Property,
  'net.minecraftforge.fml.common.eventhandler.EventBus': EventBus,
  'net.minecraftforge.fml.common.network.NetworkRegistry$TargetPoint': TargetPoint,
  'net.minecraftforge.fml.common.network.simpleimpl.SimpleNetworkWrapper': SimpleNetworkWrapper,
  'net.minecraft.util.ResourceLocation': MINECRAFT.ResourceLocation,
  'com.supermartijn642.configlib.api.ConfigBuilders': {
    newTomlConfig() { return configLibBuilder(); }
  }
};

/* A mod logs, and log4j is what Forge gives it. The logger is a real object with
 * real methods, so `logger.info(...)` from bytecode works; the output goes to the
 * console until the page wants to show it in the Mods menu instead. */
class Logger {
  constructor(name) {
    this.name = String(name || 'mod');
    this.lines = [];
  }
  _write(level, args) {
    const message = args.map(a => (typeof a === 'string' ? a : String(a))).join(' ');
    this.lines.push({ level, message });
    if (typeof console !== 'undefined' && console.log) console.log('[' + this.name + '/' + level + '] ' + message);
  }
  isEnabled(level) { return ['FATAL', 'ERROR', 'WARN', 'INFO'].includes(String(level)); }
  log(level, ...args) { this._write(String(level), args); }
  trace(...a) { this._write('TRACE', a); }
  debug(...a) { this._write('DEBUG', a); }
  info(...a) { this._write('INFO', a); }
  warn(...a) { this._write('WARN', a); }
  error(...a) { this._write('ERROR', a); }
  fatal(...a) { this._write('FATAL', a); }
  isDebugEnabled() { return false; }
  isInfoEnabled() { return true; }
  getName() { return this.name; }
}

/* Forge's enums. A mod compares against these constants and switches on them, so
 * each one is an object with a name and an ordinal (Java gives enums both). */
const makeEnum = (typeName, names) => {
  const constants = {};
  names.forEach((name, ordinal) => {
    constants[name] = { name, ordinal, toString: () => name, $enum: typeName };
  });
  return constants;
};

const GL_BLEND = 'net.minecraft.client.renderer.GlStateManager';
const blendFactorEnum = (type, entries) => Object.fromEntries(entries.map(([name, gl], ordinal) =>
  [name, Object.freeze({ $javaClass: GL_BLEND + '$' + type, $enumName: name, ordinal, gl, toString: () => name })]));
const blendFactors = [ ['ZERO', 0], ['ONE', 1], ['SRC_COLOR', 768], ['ONE_MINUS_SRC_COLOR', 769],
  ['SRC_ALPHA', 770], ['ONE_MINUS_SRC_ALPHA', 771], ['DST_ALPHA', 772], ['ONE_MINUS_DST_ALPHA', 773],
  ['DST_COLOR', 774], ['ONE_MINUS_DST_COLOR', 775], ['SRC_ALPHA_SATURATE', 776],
  ['CONSTANT_COLOR', 32769], ['ONE_MINUS_CONSTANT_COLOR', 32770], ['CONSTANT_ALPHA', 32771], ['ONE_MINUS_CONSTANT_ALPHA', 32772] ];

const ENUMS = {
  [GL_BLEND + '$SourceFactor']: blendFactorEnum('SourceFactor', blendFactors.filter(([name]) => !['SRC_COLOR', 'ONE_MINUS_SRC_COLOR'].includes(name))),
  [GL_BLEND + '$DestFactor']: blendFactorEnum('DestFactor', blendFactors.filter(([name]) => !['DST_COLOR', 'ONE_MINUS_DST_COLOR', 'SRC_ALPHA_SATURATE'].includes(name))),
  'java.util.concurrent.TimeUnit': TIME_UNIT,
  'net.minecraftforge.fml.relauncher.Side': SIDE,
  'net.minecraftforge.fml.common.gameevent.TickEvent$Phase': makeEnum('Phase', ['START', 'END']),
  'net.minecraftforge.fml.common.gameevent.TickEvent$Type': makeEnum('Type', ['WORLD', 'PLAYER', 'CLIENT', 'SERVER', 'RENDER']),
  'net.minecraftforge.client.event.RenderGameOverlayEvent$ElementType': makeEnum('ElementType', [
    'ALL', 'HELMET', 'PORTAL', 'CROSSHAIRS', 'HOTBAR', 'ARMOR', 'HEALTH', 'FOOD', 'AIR',
    'EXPERIENCE', 'TEXT', 'HEALTHMOUNT', 'JUMPBAR', 'CHAT', 'PLAYER_LIST', 'DEBUG',
    'POTION_ICONS', 'SUBTITLES', 'FPS_GRAPH', 'BOSSHEALTH', 'BOSSINFO', 'SLEEP'
  ]),
  'net.minecraftforge.fml.common.eventhandler.EventPriority': makeEnum('EventPriority',
    ['HIGHEST', 'HIGH', 'NORMAL', 'LOW', 'LOWEST'])
};

/* `GuiIngameForge`'s layout counters.
 *
 * Forge's own class holds ints that say how tall the HUD has grown on each side;
 * mods read them to place their overlay under the hunger bar. In a running client
 * these are written by the HUD renderer each frame — so these defaults are the
 * vanilla 1.12.2 values, and the page overwrites them as the client draws. They
 * are Forge state, not client objects, which is why they can live here at all. */
/* LWJGL 2's `GL11`, as constants.
 *
 * A 1.12.2 overlay blends by hand — `GlStateManager.enableBlend();
 * GlStateManager.blendFunc(GL11.GL_SRC_ALPHA, GL11.GL_ONE_MINUS_SRC_ALPHA)` — and
 * those two names are *static ints on a class nobody ships in a browser*. They are
 * plain OpenGL enumerants, so they are data, not behaviour: the numbers below are
 * the ones LWJGL declares, and the client's own `GlStateManager.blendFunc(int,int)`
 * is what receives them.
 *
 * This is not a mod-specific path. A mod that draws anything with alpha on 1.12.2
 * names GL11, and before these existed every such draw stopped with
 * "static field org.lwjgl.opengl.GL11.GL_SRC_ALPHA is not bound" — which is what
 * kept a certain exhaustion bar invisible while everything drawn at full alpha
 * worked.
 */
const GL11 = {
  GL_FALSE: 0, GL_TRUE: 1,
  GL_ZERO: 0, GL_ONE: 1,
  GL_SRC_COLOR: 0x300, GL_ONE_MINUS_SRC_COLOR: 0x301,
  GL_SRC_ALPHA: 0x302, GL_ONE_MINUS_SRC_ALPHA: 0x303,
  GL_DST_ALPHA: 0x304, GL_ONE_MINUS_DST_ALPHA: 0x305,
  GL_DST_COLOR: 0x306, GL_ONE_MINUS_DST_COLOR: 0x307,
  GL_SRC_ALPHA_SATURATE: 0x308,
  GL_BLEND: 0xbe2, GL_BLEND_SRC: 0xbe1, GL_BLEND_DST: 0xbe0,
  GL_DEPTH_TEST: 0xb71, GL_ALPHA_TEST: 0xbc0, GL_LIGHTING: 0xb50,
  GL_CULL_FACE: 0xb44, GL_TEXTURE_2D: 0xde1, GL_NORMALIZE: 0xba1,
  GL_RESCALE_NORMAL: 0x803a, GL_COLOR_MATERIAL: 0xb57, GL_FOG: 0xb60,
  GL_SCISSOR_TEST: 0xc11, GL_STENCIL_TEST: 0xb90, GL_LINE_SMOOTH: 0xb20,
  GL_QUADS: 0x7, GL_TRIANGLES: 0x4, GL_LINES: 0x1, GL_POINTS: 0x0,
  GL_TEXTURE: 0x1702, GL_TEXTURE0: 0x84c0, GL_TEXTURE1: 0x84c1,
  GL_SMOOTH: 0x1d01, GL_FLAT: 0x1d00,
  GL_LEQUAL: 0x203, GL_LESS: 0x201, GL_EQUAL: 0x202, GL_ALWAYS: 0x207,
  GL_KEEP: 0x1e00, GL_REPLACE: 0x1e01,
  GL_RGBA: 0x1908, GL_RGB: 0x1907, GL_BGRA: 0x80e1,
  GL_MODULATE: 0x2100, GL_NEAREST: 0x2600, GL_LINEAR: 0x2601
};

/* the packages a jar names for these, side by side: LWJGL keeps one class per
 * version number and a mod picks whichever constant it wants */
const LWJGL_STATICS = {
  'org.lwjgl.opengl.GL11': GL11,
  'org.lwjgl.opengl.GL12': GL11,
  'org.lwjgl.opengl.GL13': GL11,
  'org.lwjgl.opengl.GL14': GL11,
  'org.lwjgl.opengl.GL20': GL11,
  'org.lwjgl.opengl.GL30': GL11,
  'org.lwjgl.opengl.GL': GL11
};

const FLUID_CAPABILITY = Object.freeze({ name: 'net.minecraftforge.fluids.capability.IFluidHandler' });
const ITEM_FLUID_CAPABILITY = Object.freeze({ name: 'net.minecraftforge.fluids.capability.IFluidHandlerItem' });
const CAPABILITY_QUERY = '(Lnet/minecraftforge/common/capabilities/Capability;Lnet/minecraft/util/EnumFacing;)';

const CAPABILITY_PROVIDER = 'net.minecraftforge.common.capabilities.ICapabilityProvider';
const CAPABILITY_HOSTS = ['net.minecraft.entity.Entity', 'net.minecraft.world.World',
  'net.minecraft.world.chunk.Chunk', 'net.minecraft.item.ItemStack', 'net.minecraft.tileentity.TileEntity', 'net.minecraft.village.Village'];

const FORGE_STATICS = {
  'net.minecraftforge.fluids.capability.CapabilityFluidHandler': {
    FLUID_HANDLER_CAPABILITY: FLUID_CAPABILITY,
    FLUID_HANDLER_ITEM_CAPABILITY: ITEM_FLUID_CAPABILITY
  },
  'net.minecraftforge.client.GuiIngameForge': {
    left_height: 39,
    right_height: 39,
    recordImages: false,
    renderCrosshairs: true,
    renderHotbar: true,
    renderHealth: true,
    renderFood: true,
    renderAir: true,
    renderArmor: true,
    renderExperience: true
  }
};

/* Hosted Java locale constants and stable default locale tokens. */
const LOCALES = {
  ROOT: { name: 'ROOT', tag: '' },
  ENGLISH: { name: 'ENGLISH', tag: 'en' },
  US: { name: 'US', tag: 'en-US' },
  UK: { name: 'UK', tag: 'en-GB' },
  FRENCH: { name: 'FRENCH', tag: 'fr' },
  FRANCE: { name: 'FRANCE', tag: 'fr-FR' },
  GERMAN: { name: 'GERMAN', tag: 'de' },
  GERMANY: { name: 'GERMANY', tag: 'de-DE' },
  ITALIAN: { name: 'ITALIAN', tag: 'it' },
  ITALY: { name: 'ITALY', tag: 'it-IT' },
  JAPANESE: { name: 'JAPANESE', tag: 'ja' },
  JAPAN: { name: 'JAPAN', tag: 'ja-JP' },
  KOREAN: { name: 'KOREAN', tag: 'ko' },
  KOREA: { name: 'KOREA', tag: 'ko-KR' },
  CHINESE: { name: 'CHINESE', tag: 'zh' },
  SIMPLIFIED_CHINESE: { name: 'SIMPLIFIED_CHINESE', tag: 'zh-CN' },
  TRADITIONAL_CHINESE: { name: 'TRADITIONAL_CHINESE', tag: 'zh-TW' }
};

function localeToken(tag) {
  const parts = tag.split('-');
  const country = parts.find((part,index) => index > 0 && /^(?:[A-Z]{2}|[0-9]{3})$/.test(part)) ?? '';
  return Object.freeze({ $javaClass:'java.util.Locale',tag, getLanguage:()=>parts[0],getCountry:()=>country,
    toLanguageTag:()=>tag||'und',toString:()=>[parts[0],country].filter(Boolean).join('_') });
}
for (const name of Object.keys(LOCALES)) LOCALES[name] = localeToken(LOCALES[name].tag);
function defaultLocaleTag(preferred) {
  try { return Intl.getCanonicalLocales(String(preferred ?? Intl.DateTimeFormat().resolvedOptions().locale).replace(/_/g,'-'))[0] ?? 'en-US'; }
  catch { return 'en-US'; }
}

const loggers = new Map();
const loggerFor = name => {
  const key = String(name || 'mod');
  if (!loggers.has(key)) loggers.set(key, new Logger(key));
  return loggers.get(key);
};

const LOG_LEVELS = new Map(['OFF', 'FATAL', 'ERROR', 'WARN', 'INFO', 'DEBUG', 'TRACE', 'ALL'].map(name =>
  [name, Object.freeze({ $javaClass: 'org.apache.logging.log4j.Level', name: () => name, toString: () => name })]));

const LOG4J = {
  'org.apache.logging.log4j.LogManager': {
    getLogger: name => loggerFor(name),
    getRootLogger: () => loggerFor('root')
  },
  'org.apache.logging.log4j.Logger': {
    getLogger: name => loggerFor(name)
  }
};

/* the JDK's collections, which are the mod's own language runtime */
const { JavaMap, JavaList, JavaSet } = JDK_COLLECTIONS;

/* Forge's event classes, only as far as their methods: a mod calls these from
 * bytecode, so they have to exist for a handler to run at all. */
const resultType = GAMEPLAY_EVENTS.ROOT + '$Result';
const gameplayResults = Object.fromEntries(['DENY', 'DEFAULT', 'ALLOW'].map((name, ordinal) => [name, Object.freeze({
  $javaClass: resultType, $enumName: name, $ordinal: ordinal, name: () => name, ordinal: () => ordinal, toString: () => name
})]));
GAMEPLAY_EVENTS.enums[resultType] = gameplayResults;
ENUMS[resultType] = gameplayResults;

const EVENT_SPECS = {
  'net.minecraftforge.fml.client.event.ConfigChangedEvent$OnConfigChangedEvent': {
    cancelable: true,
    methods: {
      getModID() { return this.modID || ''; },
      isConfigChanged() { return this.configChanged !== false; },
      getConfigPath() { return this.configPath || null; }
    }
  },
  'net.minecraftforge.fml.client.event.ConfigChangedEvent$PostConfigChangedEvent': {
    methods: { getModID() { return this.modID || ''; } }
  },
  'net.minecraftforge.fml.common.gameevent.TickEvent': {
    cancelable: false, methods: { getPhase() { return this.phase || null; } }
  },
  'net.minecraftforge.fml.common.gameevent.TickEvent$ClientTickEvent': {
    parent: 'net.minecraftforge.fml.common.gameevent.TickEvent', cancelable: false
  },
  'net.minecraftforge.fml.common.gameevent.TickEvent$ServerTickEvent': {
    parent: 'net.minecraftforge.fml.common.gameevent.TickEvent', cancelable: false
  },
  'net.minecraftforge.fml.common.gameevent.TickEvent$WorldTickEvent': {
    parent: 'net.minecraftforge.fml.common.gameevent.TickEvent', cancelable: false
  },
  'net.minecraftforge.fml.common.gameevent.TickEvent$PlayerTickEvent': {
    parent: 'net.minecraftforge.fml.common.gameevent.TickEvent', cancelable: false
  },
  'net.minecraftforge.fml.common.gameevent.TickEvent$RenderTickEvent': {
    parent: 'net.minecraftforge.fml.common.gameevent.TickEvent', cancelable: false
  },
  'net.minecraftforge.fml.common.gameevent.PlayerEvent$PlayerLoggedInEvent': {
    methods: { getPlayer() { return this.player || null; } }
  },
  'net.minecraftforge.client.event.RenderGameOverlayEvent$Pre': {
    cancelable: true,
    methods: {
      getType() { return this.elementType || null; },
      getResolution() { return this.resolution || null; },
      getPartialTicks() { return this.partialTicks || 0; }
    }
  },
  'net.minecraftforge.client.event.RenderGameOverlayEvent$Post': {
    cancelable: true,
    methods: {
      getType() { return this.elementType || null; },
      getResolution() { return this.resolution || null; }
    }
  },
  'net.minecraftforge.client.event.RenderGameOverlayEvent$Text': {
    cancelable: true,
    methods: {
      getType() { return this.elementType || null; },
      getResolution() { return this.resolution || null; },
      getPartialTicks() { return this.partialTicks || 0; }
    }
  },
  /* Fired at the end of GuiScreen.drawHoveringText — after the client has drawn
   * its own box, which is the moment a mod is allowed to add to it. The geometry
   * is the box's, not the mouse's: `getX`/`getY` are where the box was asked to
   * start and `getWidth`/`getHeight` are the widest line and the box height, which
   * is what Forge's own event carries. */
  'net.minecraftforge.client.event.RenderTooltipEvent$PostText': {
    cancelable: true,
    methods: {
      getLines() { return this.lines || []; },
      getStack() { return this.stack || null; },
      getX() { return this.x | 0; },
      getY() { return this.y | 0; },
      getWidth() { return this.width | 0; },
      getHeight() { return this.height | 0; },
      getFontRenderer() { return this.font || null; }
    }
  }
};

/* The JDK is not optional either: a mod's own logic calls String.equals and
 * Math.max, and those are the mod's code, not the client's. */
const JDK = {
  'java.lang.String': {
    equals: (a, b) => String(a) === String(b),
    equalsIgnoreCase: (a, b) => String(a).toLowerCase() === String(b).toLowerCase(),
    length: a => String(a).length,
    isEmpty: a => String(a).length === 0,
    contains: (a, b) => String(a).indexOf(String(b)) >= 0,
    indexOf: (a, b) => String(a).indexOf(String(b)),
    startsWith: (a, b) => String(a).startsWith(String(b)),
    endsWith: (a, b) => String(a).endsWith(String(b)),
    toLowerCase: (a, locale) => locale?.tag ? String(a).toLocaleLowerCase(locale.tag) : String(a).toLowerCase(),
    toUpperCase: (a, locale) => locale?.tag ? String(a).toLocaleUpperCase(locale.tag) : String(a).toUpperCase(),
    trim: a => String(a).trim(),
    substring: (a, from, to) => String(a).substring(from, to === undefined ? String(a).length : to),
    charAt: (a, i) => String(a).charAt(i),
    hashCode: a => {
      let h = 0;
      const s = String(a);
      for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
      return h;
    },
    valueOf: v => String(v)
  },
  'java.lang.Math': {
    max: (a, b) => Math.max(a, b),
    min: (a, b) => Math.min(a, b),
    abs: a => Math.abs(a),
    floor: a => Math.floor(a),
    ceil: a => Math.ceil(a),
    round: a => Math.round(a),
    sqrt: a => Math.sqrt(a),
    pow: (a, b) => Math.pow(a, b),
    sin: a => Math.sin(a),
    cos: a => Math.cos(a),
    random: () => Math.random(),
    clamp: (v, lo, hi) => Math.min(Math.max(v, lo), hi)
  },
  'java.lang.Integer': {
    compare: (left, right) => {
      const a = left | 0, b = right | 0;
      return a < b ? -1 : a > b ? 1 : 0;
    },
    valueOf: v => v | 0,
    parseInt: (s, radix) => parseInt(String(s), radix === undefined ? 10 : radix),
    max: (a, b) => Math.max(a, b),
    min: (a, b) => Math.min(a, b)
  },
  'java.lang.Float': {
    valueOf: v => v,
    parseFloat: s => parseFloat(String(s)),
    isNaN: v => (v !== v ? 1 : 0)
  }
};

const FML_PRE_INIT = 'net.minecraftforge.fml.common.event.FMLPreInitializationEvent';
const FML_INIT = 'net.minecraftforge.fml.common.event.FMLInitializationEvent';
const FML_POST_INIT = 'net.minecraftforge.fml.common.event.FMLPostInitializationEvent';

function createRuntime(opts = {}) {
  const localeTag = defaultLocaleTag(opts.defaultLocale);
  const defaultLocale = Object.values(LOCALES).find(locale => locale.tag === localeTag) ?? localeToken(localeTag);
  const log = opts.log || (typeof console !== 'undefined' ? console : { log() {}, warn() {}, error() {} });
  /* LWJGL's GL functions need the client's GPU state, which only the page has: it
   * passes the seam in, and this runtime never reaches for the client itself. */
  const glc = opts.gl || null;
  const bus = opts.bus || new EventBus();
  const progress = createProgressManager(() => typeof performance === 'object' ? performance.now() : Date.now(),
    message => { if (typeof log.debug === 'function') log.debug(message); });
  const collectionDefaults = createCollectionDefaults(collectionCall, collectionItems, value => readOnlyCollections.has(value));
  const oreStackOwner = 'net.minecraft.item.ItemStack';
  const stackCall = (stack, name, desc) => collectionCall(stack, oreStackOwner, name, desc);
  const makeOreStack = (value, type, meta) => {
    const made = client.construct(oreStackOwner, '(' + type + (meta === undefined ? '' : 'II') + ')V',
      meta === undefined ? [value] : [value, 1, meta]);
    if (!made.ok) throw miss(oreStackOwner, '<init>', type, 'ore ItemStack constructor');
    return made.value;
  };
  const ores = createOreDictionary({
    vanilla: (kind, field, meta) => {
      if (!client.canConstruct()) return null;
      const type = kind === 'B' ? 'Lnet/minecraft/block/Block;' : 'Lnet/minecraft/item/Item;';
      const owner = kind === 'B' ? 'net.minecraft.init.Blocks' : 'net.minecraft.init.Items';
      if (!clientClassesInitialized.has(owner)) { client.initClass(owner); clientClassesInitialized.add(owner); }
      const found = client.call(owner, field, [], undefined, '');
      return found.called && found.value != null ? makeOreStack(found.value, type, meta) : null;
    },
    describe: stack => {
      const empty = !!stackCall(stack, 'func_190926_b', '()Z');
      const item = stackCall(stack, 'func_77973_b', '()Lnet/minecraft/item/Item;');
      const key = item == null ? null : collectionCall(item, 'net.minecraft.item.Item', 'getRegistryName', '()Lnet/minecraft/util/ResourceLocation;');
      const registryID = key == null ? null : collectionCall(undefined, 'net.minecraft.item.Item', 'func_150891_b', '(Lnet/minecraft/item/Item;)I', [item]);
      const damage = stackCall(stack, 'func_77952_i', '()I');
      return { empty, item, key: registryID, damage, meta: stackCall(stack, 'func_77960_j', '()I') };
    },
    copy: stack => stackCall(stack, 'func_77946_l', '()Lnet/minecraft/item/ItemStack;'),
    fromValue: (value, desc) => desc.includes('Lnet/minecraft/item/ItemStack;') ? value :
      makeOreStack(value, desc.includes('Lnet/minecraft/block/Block;') ? 'Lnet/minecraft/block/Block;' : 'Lnet/minecraft/item/Item;'),
    items: value => Array.isArray(value?.data ?? value) ? (value.data ?? value) : collectionItems(value),
    onRegister: (name, ore) => bus.postFromClient(makeEvent(ORE_OWNER + '$OreRegisterEvent', {
      getName: () => name, getOre: () => ore
    }))
  });
  const brewing = createBrewing({ call: collectionCall, items: collectionItems, ores, access: {
    empty: stack => stack == null || stackCall(stack, 'func_190926_b', '()Z'),
    count: stack => stackCall(stack, 'func_190916_E', '()I'),
    copy: stack => stackCall(stack, 'func_77946_l', '()' + BREWING_STACK),
    emptyStack: () => getStatic(oreStackOwner, 'field_190927_a', BREWING_STACK),
    vanillaInput: stack => {
      const item = stackCall(stack, 'func_77973_b', '()Lnet/minecraft/item/Item;');
      return ['POTIONITEM', 'SPLASH_POTION', 'LINGERING_POTION', 'GLASS_BOTTLE'].some(name =>
        item === getStatic('net.minecraft.init.Items', name, 'Lnet/minecraft/item/Item;'));
    },
    reagent: stack => collectionCall(undefined, 'net.minecraft.potion.PotionHelper', 'func_185205_a', '(' + BREWING_STACK + ')Z', [stack]),
    reaction: (ingredient, input) => collectionCall(undefined, 'net.minecraft.potion.PotionHelper', 'func_185212_d',
      '(' + BREWING_STACK + BREWING_STACK + ')' + BREWING_STACK, [ingredient, input])
  } });
  const comparators = createComparators(collectionCall);
  const objects = createObjects(collectionCall);
  const pairs = createPairs(collectionCall, value => !!value.$jar && classAssignable('java.util.Map$Entry', value.$jar));
  const fluids = createFluids({
    activeModId: () => (loaderContext.active() ?? activeLifecycleContainer)?.getModId(),
    tankEvent: (leaf, tank, amount) => {
      const tile = tank.tile;
      const world = collectionCall(tile, 'net.minecraft.tileentity.TileEntity', 'func_145831_w', '()Lnet/minecraft/world/World;');
      const pos = collectionCall(tile, 'net.minecraft.tileentity.TileEntity', 'func_174877_v', '()Lnet/minecraft/util/math/BlockPos;');
      const owner = 'net.minecraftforge.fluids.FluidEvent$' + leaf;
      bus.post(createHosted(owner, '(Lnet/minecraftforge/fluids/FluidStack;Lnet/minecraft/world/World;Lnet/minecraft/util/math/BlockPos;Lnet/minecraftforge/fluids/IFluidTank;I)V',
        [tank.fluid, world, pos, tank, amount]));
    },
    invokeTank: (tank, name, desc) => collectionCall(tank, 'net.minecraftforge.fluids.IFluidTank', name, desc),
    invokeFluid: (receiver, owner, name, desc, args) => collectionCall(receiver, owner, name, desc, args),
    block: name => getStatic('net.minecraft.init.Blocks', name, 'Lnet/minecraft/block/Block;'),
    rarity: () => getStatic('net.minecraft.item.EnumRarity', 'COMMON', 'Lnet/minecraft/item/EnumRarity;'),
    translate: key => invoke({ kind: 'invokestatic', owner: 'net.minecraft.util.text.translation.I18n',
      name: 'translateToLocal', desc: '(Ljava/lang/String;)Ljava/lang/String;', args: [key] }),
    nbt: (receiver, name, desc, args = []) => invoke({ kind: 'invokevirtual',
      owner: 'net.minecraft.nbt.NBTTagCompound', receiver, name, desc, args })
  });
  const readOnlyCollections = new WeakMap();
  const readOnlyMaps = new WeakMap();
  const mapMutators = new Set(['put', 'putAll', 'remove', 'clear', 'putIfAbsent', 'replace', 'replaceAll',
    'computeIfAbsent', 'computeIfPresent', 'compute', 'merge']);
  const collectionWrappers = { unmodifiableCollection: 'Collection', unmodifiableList: 'List', unmodifiableSet: 'Set' };
  const collectionMutators = new Set(['add', 'addAll', 'remove', 'removeAll', 'removeIf', 'retainAll', 'clear', 'set', 'replaceAll', 'sort']);
  const abstractCollections = new WeakMap();
  const nativeRegistries = new Map();
  const assignedRegistryNames = new WeakMap();
  const loadedMods = new Set((opts.loadedMods || []).map(m => String(m).toLowerCase()));
  const modContainers = new Map();
  const modInstances = new WeakMap();
  function findMod(mod) {
    if (typeof mod === 'string') return modContainers.get(mod);
    return mod && modInstances.get(mod);
  }
  const imc = createRuntimeMailbox(findMod, messages => new JDK_COLLECTIONS.ImmutableListView(messages));
  const statics = new Map();                 /* owner.name -> value */
  const eventClasses = new Map();
  const unbound = new Map();                 /* 'owner.name(desc)' -> count */
  /* client classes whose `<clinit>` this port has already asked for: `getstatic`
   * initialises a class once, and asking twice would re-run a static initialiser */
  const clientClassesInitialized = new Set();
  // One registry per launch, shared by all JARs in that runtime.
  const physicalSide = opts.side === 'SERVER' ? SIDE.SERVER : SIDE.CLIENT;
  const modNetworkChecks = new hostedServices.networkCheckHandler.NetworkCheckRegistry(SIDE, log);
  const sidedHandler = opts.sidedHost ? new hostedServices.sidedHandler.SidedHandler(physicalSide.name, opts.sidedHost, physicalSide) : null;
  const messageContracts = simpleMessage.messageContracts((receiver, _owner, method, desc, args) => {
    if (!receiver?.$jar) throw new TypeError('Expected an interpreted simple-channel implementation');
    return jarModule.invokeJar(receiver.$jar, method, desc, args, receiver);
  });
  function encodeMessage(message, writer) {
    if (!jarModule) throw new Error('network: no JAR for outgoing message');
    messageContracts.encode(message, writer);
    return writer.finish();
  }
  const registry = new NetworkRegistry(
    physicalSide === SIDE.SERVER && typeof opts.sendToPlayer === 'function'
      ? (channel, player, message, writer) => opts.sendToPlayer(channel, player, encodeMessage(message, writer)) : null,
    physicalSide === SIDE.CLIENT && typeof opts.sendToServer === 'function'
      ? (channel, message, writer) => opts.sendToServer(channel, encodeMessage(message, writer)) : null,
    physicalSide === SIDE.SERVER && typeof opts.broadcastPayload === 'function'
      ? (channel, route, target, message, writer) => opts.broadcastPayload(channel, route, target, encodeMessage(message, writer)) : null,
    mod => typeof mod === 'string' ? modContainers.get(mod) ?? null : modInstances.get(mod) ?? null);
  function receivePayload(channel, bytes, netHandler) {
    const registered = registry.getChannel(channel);
    if (!registered) return false;
    if (registered instanceof FMLEventChannel) return registered.receivePacket(bytes, netHandler, makeEvent, physicalSide.name);
    if (registered && registered.$fmlRuntime) return registered.receiveRaw(bytes, physicalSide);
    if (!jarModule) return false;
    return registered.receive(bytes, physicalSide, (registration, buffer) => {
      const create = type => {
        const name = reflection.className(type);
        if (!name || !jarModule.classes.has(name)) throw new Error('network: registered class not in the JAR');
        const instance = jarModule.instanceOf(name);
        jarModule.invokeJar(name, '<init>', '()V', [], instance);
        return instance;
      };
      const message = create(registration.message);
      messageContracts.decode(message, buffer);
      let handler = registration.handler?.$jar ? registration.handler : messageHandlers.get(registration);
      if (!handler) {
        handler = create(registration.handler);
        messageHandlers.set(registration, handler);
      }
      const context = new messageContext.MessageContext(netHandler, physicalSide);
      const reply = messageContracts.handle(handler, message, context);
      if (reply != null) {
        if (physicalSide === SIDE.CLIENT) registered.sendToServer(reply);
        else if (netHandler?.$playerEntity) registered.sendTo(reply, netHandler.$playerEntity);
        else throw new Error('network: no player for server reply');
      }
    });
  }
  /* Forge's EntityPlayer.openGui stack: EntityPlayer.openGui delegates to
   * FMLNetworkHandler.openGui, which (server player, not FakePlayer) takes the
   * handler's server container, advances the window id, ships FMLMessage.OpenGui
   * and sets openContainer; the client half — OpenGuiHandler.process — re-enters
   * player.openGui with the modId and shows the screen, then copies the window
   * id across. FakePlayer answers through its own no-op stub (the generic
   * receiver-method check in invoke() runs first). */
  /* A headless runtime (a test, a server-only embed) has no Minecraft to show
   * a screen on, and asking misses rather than answering null. */
  function clientGameOrNull() {
    try { return minecraft(); } catch (error) { return null; }
  }
  function guiOpen(player, mod, modGuiId, world, x, y, z) {
    const mc = registry.containerFor(mod);
    if (!mc) {
      log.warn('[forgejs] openGui: no mod container for ' + mod);
      return;
    }
    const modid = mc.modid;
    if (world && !world.$isRemote && typeof player.$getNextWindowId === 'function') {
      const remote = registry.getRemoteGuiContainer(modid, player, modGuiId, world, x, y, z);
      if (remote == null) return;
      invoke({ kind: 'invokevirtual', owner: 'net.minecraft.entity.player.EntityPlayerMP',
        name: 'getNextWindowId', desc: '()V', receiver: player, args: [] });
      invoke({ kind: 'invokevirtual', owner: 'net.minecraft.entity.player.EntityPlayerMP',
        name: 'closeContainer', desc: '()V', receiver: player, args: [] });
      const windowId = player.$currentWindowId | 0;
      if (typeof opts.sendOpenGui === 'function') {
        opts.sendOpenGui(player, encodeFml({ kind: 'openGui', windowId, modId: modid,
          modGuiId: modGuiId | 0, x: x | 0, y: y | 0, z: z | 0 }));
      } else {
        log.warn('[forgejs] openGui: no transport for the OpenGui message');
      }
      player.$openContainer = remote;
      remote.$windowId = windowId;
      invoke({ kind: 'invokevirtual', owner: 'net.minecraft.inventory.Container',
        name: 'addListener', desc: '(Lnet/minecraft/entity/player/EntityPlayer;)V',
        receiver: remote, args: [player] });
      try {
        bus.postFromClient(makeEvent('net.minecraftforge.event.entity.player.PlayerContainerEvent$Open',
          { player, container: remote }));
      } catch (error) {
        log.warn('[forgejs] PlayerContainerEvent.Open: ' + (error && error.message));
      }
      return;
    }
    if (world && world.$isRemote) {
      const game = clientGameOrNull();
      if (!game) return;
      const local = registry.getLocalGuiContainer(modid, player, modGuiId, world, x, y, z);
      if (local == null) return;
      invoke({ kind: 'invokevirtual', owner: 'net.minecraft.client.Minecraft',
        name: 'displayGuiScreen', desc: '(Lnet/minecraft/client/gui/GuiScreen;)V',
        receiver: game, args: [local] });
    }
    /* A dedicated server opening a GUI for a non-MP player: Forge logs debug
     * and does nothing, and so does this. */
  }
  /* OpenGui arrives on the FML runtime channel as a one-byte discriminator
   * packet (runtime-network.js codec); the client half is the same re-entry
   * Forge's OpenGuiHandler.process performs. */
  function receiveOpenGui(message) {
    const game = clientGameOrNull();
    if (!game) return;
    const player = client.field('net.minecraft.client.Minecraft', game, 'field_71439_g').value || null;
    if (!player) return;
    const world = client.field('net.minecraft.client.Minecraft', game, 'field_71441_e').value || null;
    invoke({ kind: 'invokevirtual', owner: 'net.minecraft.entity.player.EntityPlayer',
      name: 'openGui', desc: '(Ljava/lang/Object;ILnet/minecraft/world/World;III)V', receiver: player,
      args: [String(message.modId), message.modGuiId | 0, world, message.x | 0, message.y | 0, message.z | 0] });
    if (player.$openContainer) player.$openContainer.$windowId = message.windowId | 0;
  }
  registry.channels.set('FML', {
    $fmlRuntime: true,
    receiveRaw(bytes) {
      try {
        const message = decodeFml(bytes, null);
        if (message && message.kind === 'openGui') { receiveOpenGui(message); return true; }
        return message != null;
      } catch (error) {
        return false;
      }
    }
  });
  const messageHandlers = new WeakMap();
  const minecraft = () => invoke({ owner: 'net.minecraft.client.Minecraft', name: 'getMinecraft',
    desc: '()Lnet/minecraft/client/Minecraft;', kind: 'invokestatic', args: [] });
  const modResourcePacks = new Map();
  const fmlClientHandler = new hostedServices.fmlClientHandler.FMLClientHandler({
    client: minecraft, side: SIDE.CLIENT,
    player: game => game ? client.field('net.minecraft.client.Minecraft', game, 'field_71439_g').value || null : null,
    world: game => game ? client.field('net.minecraft.client.Minecraft', game, 'field_71441_e').value || null : null,
    checkMods: (versions, side) => modNetworkChecks.checkModList(versions, side),
    description: server => String(server.serverMOTD ?? ''),
    language: () => sidedHandler?.getCurrentLanguage(),
    playHandler: () => sidedHandler?.getClientPlayHandler(),
    resourcePackFor: id => modResourcePacks.get(String(id)) ?? opts.resourcePackFor?.(id),
    textureError: issue => log.warn?.('[forgejs] texture issue', issue)
  });
  let jarModule = null;
  /* Gson is built on the jar reflection above, because what it serialises is a mod's
   * own class: `fromJson(reader, Config.class)` fills the fields the class file
   * declares, which is a question only that reflection can answer. */
  let gson = null;
  const jarReflection = createJarReflection({
    jar: () => jarModule,
    miss: (owner, name, desc, what) => miss(owner, name, desc, what),
    readStatic: (owner, name) => {
      if (!jarModule || typeof jarModule.readStaticField !== 'function') return undefined;
      return jarModule.readStaticField(owner, name);
    }
  });
  const gsonModule = () => {
    if (!gson) {
      gson = createGson({ reflection: jarReflection, isJarClass: jarReflection.isJarClass });
    }
    return gson;
  };
  let nativeEnumValues = null;
  let classResolver = null;               /* java class name -> the client's constructor */
  const classTokens = new Map();
  function classToken(name) {
    const key = String(name).replace(/\//g, '.');
    if (!classTokens.has(key)) {
      classTokens.set(key, { $class: key, equals: other => other?.$class === key,
        hashCode: () => JDK_COLLECTIONS.javaStringHash(key), toString: () => 'class ' + key });
    }
    const token = classTokens.get(key);
    if (jarModule?.classes?.has(key)) token.$jarClass = true;
    return token;
  }
  function classOf(value) {
    if (value.$jar) return classToken(value.$jar);
    if (value.$class) return classToken('java.lang.Class');
    const native = value.constructor?.$meta;
    if (native?.name) return classToken(native.name);
    if (value instanceof Event) return classToken(value.$type || GAMEPLAY_EVENTS.ROOT);
    if (value.$javaClass) return classToken(value.$javaClass);
    if (value instanceof EnergyStorage) return classToken(ENERGY_STORAGE);
    for (const [name, Ctor] of Object.entries(fluids.classes)) if (value instanceof Ctor) return classToken(name);
    if (Array.isArray(value)) return classToken('[Ljava.lang.Object;');
    const boxed = { string: 'String', number: 'Integer', boolean: 'Boolean', bigint: 'Long' }[typeof value];
    return classToken(boxed ? 'java.lang.' + boxed : 'java.lang.Object');
  }
  const canonicalClassResult = value => value?.$class ? classToken(value.$class) : value;

  /* ---------- enum reflection ----------
   * `Enum.getDeclaringClass()` and `Class.getEnumConstants()` are how a config
   * library validates and serialises an enum-valued option. Enums live in four
   * places — jar classes with their own static constant fields, Forge tables in
   * `ENUMS`/`GAMEPLAY_EVENTS.enums`, the loader's and capability ports' enums,
   * and the client's own compiled enums — and a constant's shape differs by
   * source, so the declaring class is read from whichever marker it carries and
   * the constants are read from the table or class file that owns it. */
  const enumTables = () => [ENUMS, GAMEPLAY_EVENTS.enums, loaderApi.enums, capabilityEnums];
  function enumDeclaringName(receiver) {
    if (!receiver) return null;
    if (receiver.$javaClass) return String(receiver.$javaClass).replace(/\//g, '.');
    if (receiver.$jar) return String(receiver.$jar).replace(/\//g, '.');
    const meta = receiver.constructor?.$meta;
    if (meta?.name) return String(meta.name).replace(/\//g, '.');
    for (const table of enumTables()) {
      for (const [key, group] of Object.entries(table || {})) {
        if (group && typeof group === 'object' && Object.values(group).includes(receiver)) return key;
      }
    }
    if (receiver.$enum) {
      const short = String(receiver.$enum);
      for (const table of enumTables()) {
        for (const key of Object.keys(table || {})) {
          if (key === short || key.endsWith('$' + short) || key.endsWith('.' + short)) return key;
        }
      }
      const known = {
        KeyConflictContext: 'net.minecraftforge.client.settings.KeyConflictContext',
        KeyModifier: 'net.minecraftforge.client.settings.KeyModifier'
      }[short];
      if (known) return known;
      return short;
    }
    return null;
  }
  function enumConstantsOf(className) {
    const type = String(className || '').replace(/\//g, '.');
    if (!type) return null;
    for (const table of enumTables()) {
      const group = table && table[type];
      if (group && typeof group === 'object') {
        return Object.values(group).sort((a, b) => Number(a?.ordinal ?? a?.$ordinal ?? 0) - Number(b?.ordinal ?? b?.$ordinal ?? 0));
      }
    }
    if (jarModule && typeof jarModule.classes?.get === 'function') {
      const model = jarModule.classes.get(type);
      if (model && (model.access & 0x4000)) {
        if (typeof jarModule.ensureInitialized === 'function') jarModule.ensureInitialized(type);
        const host = jarModule.host ? jarModule.host() : null;
        const fields = (model.fields || []).filter(field => (field.access & 0x4000) && (field.access & 0x0008));
        if (fields.length && host && typeof host.getStatic === 'function') {
          return fields.map(field => host.getStatic(type, field.name, field.desc));
        }
        const values = host && typeof host.getStatic === 'function' ? host.getStatic(type, '$VALUES', '[L' + type.replace(/\./g, '/') + ';') : null;
        if (Array.isArray(values)) return values.slice();
      }
    }
    if (nativeEnumValues) {
      try {
        const values = nativeEnumValues(type);
        if (Array.isArray(values)) return values.slice();
      } catch (e) { /* a client table that cannot answer is not an enum */ }
    }
    return null;
  }

  /* the client symbols: mounted by the page, empty in Node */
  const client = opts.client || createClientBindings({ srg: opts.srg });
  /* the keyboard, which a browser does not have as org.lwjgl.input.Keyboard:
   * a 1.12.2 mod gates its tooltip on Keyboard.isKeyDown(42), and LWJGL's input
   * class is not part of any JS build. The page answers from the client's own
   * input state; null means this build has none, and that stays a named miss
   * rather than a guess at "not held". */
  const keys = typeof opts.keyDown === 'function' ? opts.keyDown : null;

  /* Keybinds are Forge surface with a client-shaped state: the class and the
   * registry are the port's, the answer to "is this key held" is the page's. */
  /* The game directory a mod writes its config into. In a browser it is memory; the
   * page can persist what it writes, but the answers `Files.exists` gives the mod
   * have to be true for the session, or the mod rewrites its defaults every launch. */
  const files = createFileSystem({
    home: opts.home || '/.minecraft',
    note: typeof opts.note === 'function' ? opts.note : null,
    onWrite: opts.onFileWrite || null
  });

  const keybinds = createKeyBindings({
    keyDown: keys ? key => keys(key) : null,
    guiOpen: opts.guiOpen,
    note: typeof opts.note === 'function' ? opts.note : null
  });

  /* `java.lang.Class` / `java.lang.invoke`: the classes a jar can be told about are
   * the ones that exist — its own, the client's, and the API this file implements.
   * `opts.hasClass` adds the page's answer for the client's compiled classes. */
  const readFieldOf = (obj, name, owner) => {
    if (obj === undefined || obj === null) return undefined;
    if (obj.$fields && obj.$fields.has(name)) return obj.$fields.get(name);
    if (Object.prototype.hasOwnProperty.call(obj, name)) return obj[name];
    if (/^net\.minecraft\./.test(String(owner || ''))) {
      const attempt = client.field(owner, obj, name);
      if (attempt.found) return attempt.value;
    }
    return obj[name];
  };
  const writeFieldOf = (obj, name, value) => { if (obj) obj[name] = value; };

  function createHosted(type, signature, values) {
    const target = newObject(type);
    construct(target, type, signature, values);
    return target.$instance;
  }
  const loaderApi = createLoaderApi({ call: collectionCall, create: createHosted,
    readField: (owner, value, name) => readFieldOf(value, name, owner),
    modifiers: keybinds.modifiers, getActiveModifier: keybinds.getActiveModifier, log });

  const permissions = createPermissions({ call: collectionCall, create: createHosted, classToken,
    canSendCommands: opts.canSendCommands });
  const items = createItems({ call: collectionCall, create: createHosted, staticField: getStatic,
    field: (owner, object, name) => readFieldOf(object, name, owner),
    writeField: (owner, object, name, value) => {
      const found = client.field(owner, object, name);
      object[found.found && ('$' + found.name) in object ? '$' + found.name : name] = value;
    }, isInstance: isInstanceOf });
  const fluidHandlers = createFluidHandlers({ call: collectionCall, create: createHosted, items: collectionItems,
    itemCapability: ITEM_FLUID_CAPABILITY, fluids });
  const animation = createAnimationValues(collectionCall);
  const makeOptional = value => ({ $javaClass: 'java.util.Optional', $optionalValue: value });
  const modelState = createModelState({ call: collectionCall, field: (owner, value, name) => readFieldOf(value, name, owner),
    items: collectionItems, optional: makeOptional });
  const propertyApi = createPropertyApi({ call: collectionCall, classToken });
  const capabilityPort = createCapabilities({ call: collectionCall, create: createHosted, items: collectionItems,
    instanceOf: isInstanceOf, log, injectTarget(owner, target, capability) {
      const cls = jarModule?.classes.get(owner);
      const at = target.indexOf('(');
      const desc = 'Lnet/minecraftforge/common/capabilities/Capability;';
      if (!cls) throw new Error('Capability injection target is not in the JAR: ' + owner);
      if (at >= 0) {
        const method = cls.methods.get(target);
        if (!method || !(method.access & 8) || target.slice(at) !== '(' + desc + ')V') {
          throw new Error('Capability injection requires a static single-capability callback: ' + target);
        }
        jarModule.invokeJar(owner, target.slice(0, at), target.slice(at), [capability], undefined);
      } else {
        const field = cls.fields.find(field => field.name === target);
        if (!field || !(field.access & 8) || field.desc !== desc) throw new Error('Capability injection requires a static capability field: ' + target);
        jarModule.ensureInitialized(owner);
        jarModule.staticsOf(owner).set(target + desc, capability);
      }
    }
  });
  const craftingApi = createCraftingApi({ call: collectionCall, create: createHosted, items: collectionItems,
    instanceOf: isInstanceOf, typeOf: value => classOf(value).$class, staticField: getStatic, ores });
  const reloadApi = createSelectiveReload({ call: collectionCall, enabled: () => getStatic('net.minecraftforge.common.ForgeModContainer', 'selectiveResourceReloadEnabled', 'Z') });
  const ticketApi = createWorldTickets({ call: collectionCall, create: createHosted,
    field: (owner, receiver, name) => readFieldOf(receiver, name, owner) });
  const fileUtilities = createFileUtilities({ call: collectionCall, files, log });
  const itemPredicates = createItemPredicates({ call: collectionCall, ores });
  const vertexApi = createVertexPipeline({ call: collectionCall, staticField: getStatic });
  const configElements = createConfigElements({ call: collectionCall });
  const plantTypes = createPlantTypes();
  const customRegistries = createCustomRegistries({ call: collectionCall, create: createHosted, classToken,
    assignable: classAssignable, typeOf: value => classOf(value).$class, findNative: key => nativeRegistries.get(key.$class) ?? null });
  const modelLoaders = createModelLoaders({ call: collectionCall, items: collectionItems, create: createHosted,
    instanceOf: (value, name) => value != null && classAssignable(name, classOf(value).$class), staticField: getStatic,
    missingModel: opts.missingModel, registerNative: opts.registerModelReloadListener, log });
  const configWidgets = createConfigWidgets({ call: collectionCall, field: (owner,value,name) => readFieldOf(value,name,owner), staticField: getStatic });
  const configReflection = createConfigReflection({ call: collectionCall, classToken, assignable: classAssignable, items: collectionItems });
  const forgeHelpers = createForgeHelpers({ fieldValue:getStatic, call: collectionCall, items: collectionItems, create: createHosted, classToken,
    terrain: () => terrainBus, ore: () => oreGenBus, bus: () => bus,
    field: (owner,value,name) => readFieldOf(value,name,owner),
    writeField: (owner,value,name,next) => {
      const native = client.field(owner,value,name);
      if (native.found && ('$' + native.name) in value) value['$' + native.name] = next;
      else value[name] = next;
    }, instanceOf: (value,name) => value != null && classAssignable(name,classOf(value).$class) });
  function instantiateClass(owner, desc, args) {
    if (!jarModule?.classes?.has(owner)) return createHosted(owner, desc, args);
    const object = jarModule.instanceOf(owner);
    jarModule.invokeFromHost({ kind: 'invokespecial', owner, name: '<init>', desc, args, receiver: object });
    return object;
  }
  const worldData = createWorldData({call: collectionCall, create: createHosted, items: collectionItems, field: (owner, value, name) => readFieldOf(value, name, owner)});
  const registrations = createRegistrations({call: collectionCall, create: createHosted, items: collectionItems, assignable: classAssignable, classToken, instantiate: instantiateClass});
  const graphTimings = createGraphTimings({call: collectionCall, items: collectionItems, instanceOf: isInstanceOf, now: opts.nanoTime || (() => (globalThis.performance?.now() ?? Date.now()) * 1e6)});
  const gdiff = createGDiff({call: collectionCall, log});
  const extensions = createExtensionApi({call: collectionCall, create: createHosted, items: collectionItems, instanceOf: isInstanceOf, classToken, staticField: getStatic, getCapability: capabilityPort.getRegistered});
  const additionalApis = [worldData, registrations, graphTimings, gdiff, extensions];
  const additional = key => Object.assign({}, ...additionalApis.map(api => api[key]));
  const dummyPort = require('./dummy-mod-container').createDummyModContainer(opts.minecraftVersion ?? '1.12.2');
  const capabilityParents = { ...dummyPort.parents, [fileResourcePack.TYPE]: [fileResourcePack.RESOURCE_PACK], ...additional('parents'), ...configWidgets.parents, ...configReflection.parents, ...forgeHelpers.parents, ...modelLoaders.parents, ...customRegistries.parents, ...itemPredicates.parents, ...vertexApi.parents, ...configElements.parents, ...craftingApi.parents, ...reloadApi.parents, ...ticketApi.parents, ...permissions.parents, ...items.parents, ...fluids.parents, ...fluidHandlers.parents, ...animation.parents, ...modelState.parents, ...propertyApi.parents, ...capabilityPort.parents };
  const capabilityConstructors = { ...dummyPort.constructors, ...additional('constructors'), ...configWidgets.constructors, ...configReflection.constructors, ...forgeHelpers.constructors, ...modelLoaders.constructors, ...customRegistries.constructors, ...itemPredicates.constructors, ...vertexApi.constructors, ...configElements.constructors, ...craftingApi.constructors, ...ticketApi.constructors, ...permissions.constructors, ...items.constructors, ...fluidHandlers.constructors, ...animation.constructors, ...modelState.constructors, ...propertyApi.constructors, ...capabilityPort.constructors };
  const capabilityEnums = { ...dummyPort.enums, ...additional('enums'), ...configReflection.enums, ...forgeHelpers.enums, ...configElements.enums, ...plantTypes.enums, ...reloadApi.enums, ...permissions.enums, ...animation.enums, ...modelState.enums, ...capabilityPort.enums };
  const capabilityStatics = { ...additional('statics'), ...configWidgets.statics, ...configReflection.statics, ...forgeHelpers.statics, ...modelLoaders.statics, ...vertexApi.statics, ...itemPredicates.statics, ...fileUtilities.statics, ...configElements.statics, ...plantTypes.statics, ...craftingApi.statics, ...reloadApi.statics, ...ticketApi.statics, ...permissions.statics, ...items.statics, ...modelState.statics, ...propertyApi.statics,
    'net.minecraftforge.common.util.RecipeMatcher': {
      findMatches(inputs, predicates) {
        const result = findRecipeMatches([...collectionItems(inputs)], [...collectionItems(predicates)],
          (predicate, input) => collectionCall(predicate, 'com.google.common.base.Predicate', 'apply', '(Ljava/lang/Object;)Z', [input]));
        if (result) Object.defineProperty(result, '$javaClass', { value: '[I' });
        return result;
      }
    }
  };
  const capabilityFields = { ...dummyPort.fields, ...additional('fields'), ...configWidgets.fields, ...configReflection.fields, ...forgeConstants.fields, ...customRegistries.fields, ...permissions.fields, ...items.fields, ...fluidHandlers.fields, ...propertyApi.fields };
  const capabilityTypes = new Set([simpleMessage.MESSAGE, simpleMessage.HANDLER, fileResourcePack.RESOURCE_PACK, messageContext.OWNER, EVENT_LISTENER, LISTENER_LIST, 'net.minecraftforge.fml.common.ObfuscationReflectionHelper', ...configWidgets.types, ...configReflection.types, ...modelLoaders.types, ...forgeConstants.types, ...customRegistries.types, ...vertexApi.types, ...configElements.types, ...plantTypes.types, ...craftingApi.types, ...reloadApi.types, ...ticketApi.types, ...animation.types, ...modelState.types, ...propertyApi.types, ...capabilityPort.types, ...permissions.interfaces, ...items.interfaces, ...fluids.interfaces,
    ...Object.keys(capabilityParents), ...Object.keys(capabilityConstructors), ...Object.keys(capabilityEnums),
    ...Object.keys(capabilityStatics), ...Object.keys(capabilityFields), 'net.minecraftforge.common.util.INBTSerializable', 'net.minecraftforge.common.ForgeModContainer']);

  const javaLang = createJavaLang({
    hasClass: name => {
      if (name === 'net.minecraftforge.common.ForgeHooks') return true;
      if (name === 'net.minecraftforge.client.ForgeHooksClient') return physicalSide === SIDE.CLIENT;
      if (name === RESOURCE_TYPE && physicalSide === SIDE.SERVER) return false;
      if (name === ENERGY_INTERFACE || name === GENERIC_EVENT_INTERFACE || EXTRA_TYPES.has(name) ||
          loaderApi.constructors[name] || loaderApi.enums[name] || capabilityTypes.has(name)) return true;
      if (/^java\./.test(name)) return true;
      if (CLASSES[name] || brewing.classes[name] || name === BREWING_REGISTRY || name === BREWING_RECIPE || INT_MAPS.owns(name) || FASTUTIL.owns(name) || pairs.classes[name] || name === pairs.PREFIX + 'Pair' || fluids.classes[name] || fluids.fields[name] || ENUMS[name] || JDK_COLLECTIONS.CLASSES[name]
        || JDK_COLLECTIONS.STATICS[name] || MINECRAFT.CLASSES[name] || MINECRAFT.STATICS[name]) return true;
      /* Forge surface this port answers itself. `Class.forName("cpw.mods.fml.client
       * .registry.ClientRegistry")` and `ClassLoader.getResource` are how a mod asks
       * *what loader it is running on*, and 1.12.2 Forge really does have that class
       * — the port implements `registerKeyBinding` on it, so saying it is missing
       * would be a lie the mod then acts on (zume refuses to start without it). */
      if (name === KEY_BINDING || (keybinds && typeof keybinds.isRegistry === 'function'
          && keybinds.isRegistry(name))) return true;
      /* LWJGL's own classes ship with the game, not with Minecraft: a mod that
       * builds a `Vector3f` is using its loader's library, so this host has it */
      if (VECMATH.CLASSES[name]) return true;
      if (name === 'net.minecraftforge.fml.common.eventhandler.EventBus') return true;
      if (eventClasses.has(name) || GAMEPLAY_EVENTS.specs[name] || GAMEPLAY_EVENTS.enums[name] || name === GAMEPLAY_EVENTS.ROOT) return true;
      if (jarModule && typeof jarModule.classes.has === 'function' && jarModule.classes.has(name)) return true;
      if (typeof opts.hasClass === 'function') {
        try { return !!opts.hasClass(name); } catch (e) { return false; }
      }
      return false;
    },
    call: spec => invoke(spec),
    construct: (owner, desc, args) => {
      const holder = newObject(owner);
      construct(holder, owner, desc, args);
      return holder.$instance;
    },
    readField: (owner, receiver, name) => readFieldOf(receiver, name, owner),
    writeField: (owner, receiver, name, value) => writeFieldOf(receiver, name, value),
    isInstance: (value, name) => isInstanceOf(value, name),
    enumConstants: name => enumConstantsOf(name),
    note: typeof opts.note === 'function' ? opts.note : null
  });
  /* told every time the mod reads a field off a client object: the page uses it
   * to report the numbers a blank overlay is made of */
  const onField = typeof opts.onField === 'function' ? opts.onField : null;
  /* told every time a client method answers the mod: a `boolean` answer is how a
   * renderer decides whether it has anything to draw, so the answer is a number the
   * report can print instead of "the renderer ran and drew nothing" */
  const onAnswer = typeof opts.onAnswer === 'function' ? opts.onAnswer : null;

  /**
   * A Forge event class, made on demand (the listener list is per class).
   *
   * The methods matter: a mod's handler calls them from bytecode, so an event
   * without `getModID()` is an event whose handler cannot run. The ones below are
   * the Forge events this port has met so far; anything else gets a plain Event
   * with a name, and a handler that calls a method it lacks fails by name.
   */
  function eventType(name) {
    const dottedName = String(name).replace(/\//g, '.');
    if (eventClasses.has(dottedName)) return eventClasses.get(dottedName);
    if (dottedName === GAMEPLAY_EVENTS.ROOT) return Event;
    const gameplay = GAMEPLAY_EVENTS.specs[dottedName];
    const spec = gameplay || EVENT_SPECS[dottedName] || {};
    const parent = spec.valueType && spec.parent === 'java.lang.Object' ? Object : spec.parent ? eventType(spec.parent) : Event;
    const made = class ForgeEvent extends parent {
      constructor(cancelable) {
        super(cancelable === undefined ? (gameplay ? !!spec.cancelable : spec.cancelable !== false) : cancelable);
        if (spec.valueType) this.$javaClass = dottedName;
        else this.$type = dottedName;
      }
      getName() { return dottedName; }
    };
    if (gameplay && !spec.valueType) {
      made.prototype.isCancelable = function () { return !!spec.cancelable; };
      made.prototype.hasResult = function () { return !!spec.hasResult; };
      made.prototype.setCanceled = function (value) {
        if (!this.isCancelable()) throw new JavaThrowable('java.lang.UnsupportedOperationException', 'Event is not cancelable');
        this.$canceled = !!value;
      };
    }
    Object.keys(spec.methods || {}).forEach(method => {
      made.prototype[method] = spec.methods[method];
    });
    if (spec.interfaces?.includes(eventContracts.CONTEXT_SETTER)) made[eventContracts.contextAware] = true;
    Object.defineProperty(made, 'name', { value: dottedName.split('.').pop() });
    made.$forgeName = dottedName;
    eventClasses.set(dottedName, made);
    return made;
  }

  /** build an event object, for tests and for the loader firing lifecycle events */
  function makeEvent(name, init) {
    const cls = eventType(name);
    const event = new cls();
    Object.keys(init || {}).forEach(k => { event[k] = init[k]; });
    return event;
  }

  const capabilityAttachments = new WeakMap();
  function capabilityHost(target, hint) {
    if (!target || typeof target !== 'object') return null;
    if (CAPABILITY_HOSTS.includes(hint)) return hint;
    const type = classOf(target).$class;
    return CAPABILITY_HOSTS.find(host => classAssignable(host, type)) ?? null;
  }
  function attachCapabilities(target, hint) {
    const type = capabilityHost(target, hint);
    if (!type) return null;
    if (capabilityAttachments.has(target)) return capabilityAttachments.get(target);
    // Reserve the slot before posting: a listener may query its own target.
    capabilityAttachments.set(target, null);
    const event = createHosted('net.minecraftforge.event.AttachCapabilitiesEvent', '(Ljava/lang/Class;Ljava/lang/Object;)V', [classToken(type), target]);
    bus.postFromClient(event);
    const map = event.getCapabilities();
    const dispatcher = collectionCall(map, 'java.util.Map', 'isEmpty', '()Z', []) ? null :
      createHosted('net.minecraftforge.common.capabilities.CapabilityDispatcher', '(Ljava/util/Map;)V', [map]);
    capabilityAttachments.set(target, dispatcher);
    return dispatcher;
  }

  /** `new String(...)`: every constructor form, from the descriptor */
  function buildString(desc, args) {
    const chars = (list, from, length) => {
      const start = from === undefined ? 0 : (Number(from) | 0);
      const end = length === undefined ? list.length : start + (Number(length) | 0);
      let out = '';
      for (let i = start; i < end; i++) {
        const value = list[i];
        out += typeof value === 'number' ? String.fromCharCode(value) : String(value === undefined ? '' : value);
      }
      return out;
    };
    const text = String(desc || '');
    if (text.indexOf('[C') === 0 || text.indexOf('([C') === 0) {
      return args.length > 1 ? chars(args[0], args[1], args[2]) : chars(args[0] || []);
    }
    if (text.indexOf('[B') === 0 || text.indexOf('([B') === 0) {
      return args.length > 1 ? chars(args[0], args[1], args[2]) : chars(args[0] || []);
    }
    if (args.length === 0) return '';
    if (typeof args[0] === 'string') return args[0];
    if (Array.isArray(args[0])) return chars(args[0], args[1], args[2]);
    if (args[0] && args[0].$sb !== undefined) return String(args[0].toString());
    return String(args[0]);
  }

  /* ---------- System properties ----------
   * A mod asks where the game directory, the user and the platform are, and builds
   * paths out of the answers: `System.getProperty("user.home")` names the directory
   * its config lives in. Answering a made-up string produced a relative path with no
   * parent, and the mod's file watcher then had nothing to watch. These are the
   * properties a 1.12.2 client has, pointed at the game directory this port made.
   */
  const systemProperties = Object.assign({
    'os.name': 'Linux',
    'os.arch': 'amd64',
    'os.version': '5.15.0',
    'java.version': '1.8.0_392',
    'java.vendor': 'ForgeJS',
    'java.vm.name': 'OpenJDK 64-Bit Server VM',
    'java.vm.version': '25.392-b08',
    'java.class.version': '52.0',
    'java.io.tmpdir': '/tmp',
    'java.class.path': '',
    'file.separator': '/',
    'path.separator': ':',
    'line.separator': '\n',
    'file.encoding': 'UTF-8',
    'sun.jnu.encoding': 'UTF-8',
    'user.name': 'Player',
    'user.language': 'en',
    'user.country': 'US',
    'user.dir': files.home().getAbsolutePath(),
    'user.home': files.home().getAbsolutePath()
  }, opts.systemProperties || {});

  /* ---------- java.lang.Thread ----------
   * A mod starts a thread for work it does not want on the game loop: a watcher, a
   * download, a disk scan. This port has one thread, so `start()` has to decide
   * rather than pretend. A daemon thread is by definition optional (the JVM would
   * exit without it), and in practice it is the one that loops forever on a blocking
   * call, so it is left dormant and named in the report. Any other thread runs its
   * body once, which is what a one-shot worker wanted anyway.
   */
  let threadCount = 0;
  const threads = [];
  const sidedThreadGroups = hostedServices.worldHostAdapters.createSidedThreadGroups(SIDE, (group, runnable) => {
    const thread = makeThread(runnable);
    thread.getThreadGroup = () => group;
    return thread;
  });
  let currentThread = null;
  function makeThread(runnable, name) {
    const thread = {
      $javaClass: 'java.lang.Thread',
      runnable: runnable || null,
      daemon: false,
      started: false,
      finished: false,
      name: name === undefined || name === null ? 'Thread-' + (++threadCount) : String(name),
      setDaemon(value) { thread.daemon = !!value; },
      isDaemon() { return thread.daemon; },
      getName() { return thread.name; },
      setName(value) { thread.name = String(value); },
      getPriority() { return 5; },
      setPriority() {},
      getId() { return threadCount; },
      isAlive() { return thread.started && !thread.finished; },
      isInterrupted() { return false; },
      interrupt() {},
      setUncaughtExceptionHandler() {},
      start() {
        thread.started = true;
        threads.push(thread);
        if (thread.daemon) {
          if (typeof opts.note === 'function') {
            opts.note('thread ' + thread.name + ': left dormant — this port runs one thread, '
              + 'and the body waits on a blocking call');
          }
          return undefined;
        }
        return runThread(thread);
      },
      run() { return runThread(thread); },
      join() {},
      toString() { return 'Thread[' + thread.name + ']'; }
    };
    return thread;
  }

  function runThread(thread) {
    const runnable = thread.runnable;
    try {
      if (!runnable) return undefined;
      if (typeof runnable.run === 'function') return runnable.run();
      if (runnable.$jar && jarModule) {
        return jarModule.invokeJar(runnable.$jar, 'run', '()V', [], runnable);
      }
      return undefined;
    } finally {
      thread.finished = true;
    }
  }

  /* the classes whose instances the interpreter may throw */
  const isThrowableName = name => !!PARENTS[name] || /(?:Exception|Error|Throwable)$/.test(String(name))
    && !/^(?:net\.minecraft|net\.minecraftforge\.fml\.common\.registry)/.test(String(name));

  /**
   * A table lookup that is allowed to find nothing.
   *
   * `table[name]` finds `Object.prototype` when `name` is `valueOf` or `toString`,
   * and a plain object's `valueOf` answers *itself*: `Integer.valueOf(12)` was
   * returning the `Integer` statics table, which a config mapper then stored where
   * the number belonged. Every dispatch table here is read through this.
   */
  const own = (table, key) => (table && Object.prototype.hasOwnProperty.call(table, key) ? table[key] : undefined);

  const miss = (owner, name, desc, what) => {
    const symbol = owner + '.' + name + (desc || '');
    unbound.set(symbol, (unbound.get(symbol) || 0) + 1);
    const error = new Error('runtime: ' + (what || 'symbol') + ' ' + symbol + ' is not bound');
    error.symbol = symbol;
    error.unbound = true;
    return error;
  };

  /* ---------- descriptors ---------- */

  /**
   * The parameter types of a method descriptor, one entry per argument.
   *
   * `char` is the one type this port cannot recover from a value: Java passes it
   * as a number, and so does everything here. Only the descriptor says that
   * `append(C)` meant the character `'z'` and not the number 122, and only the
   * receiver can say whether it wanted one. Receivers that do mark themselves
   * with `$chars`; for those the `C` arguments are tagged so the method can tell.
   */
  function paramTypes(desc) {
    const text = String(desc || '');
    const open = text.indexOf('(');
    const close = text.indexOf(')', open + 1);
    if (open < 0 || close < 0) return [];
    const kinds = [];
    let at = open + 1;
    while (at < close) {
      const kind = text[at];
      let end;
      if (kind === '[') {
        end = at + 1;
        while (text[end] === '[') end++;
        if (text[end] === 'L') end = text.indexOf(';', end) + 1; else end += 1;
      } else if (kind === 'L') {
        end = text.indexOf(';', at) + 1;
      } else {
        end = at + 1;
      }
      if (end <= at) break;
      kinds.push(kind);
      at = end;
    }
    return kinds;
  }

  /** arguments a `$chars` receiver can tell apart: the `char`s arrive tagged */
  function charArgs(receiver, desc, args) {
    if (!receiver || receiver.$chars !== true || !Array.isArray(args)) return args;
    const kinds = paramTypes(desc);
    if (kinds.indexOf('C') < 0) return args;
    return args.map((value, at) => (kinds[at] === 'C'
      ? { $char: true, code: typeof value === 'number' ? value : String(value).charCodeAt(0) }
      : value));
  }

  /* ---------- allocation ---------- */

  function newObject(owner) {
    if (GAMEPLAY_EVENTS.specs[owner] || loaderApi.constructors[owner] || capabilityConstructors[owner] || owner === GAMEPLAY_EVENTS.ROOT) return { $new: owner };
    if (owner === HOVER_CHECKER || CLASSES[owner] || fluids.classes[owner] || pairs.classes[owner] || brewing.classes[owner]) return { $new: owner };
    if (owner === FML_PRE_INIT || owner === FML_INIT || owner === FML_POST_INIT) return { $new: owner };
    if (owner === 'java.io.File' || owner === 'java.util.Scanner' || owner === 'java.io.ByteArrayInputStream' || owner === 'java.net.URL' || files.IO[owner]) return { $new: owner };
    if (owner === 'java.lang.Thread') return { $new: owner };
    if (BIGMATH.CLASSES[owner]) return { $new: owner };
    if (gsonModule().CLASSES[owner]) return { $new: owner };
    if (owner === KEY_BINDING) return { $new: owner };
    if (VECMATH.CLASSES[owner]) return { $new: owner };
    if (owner === 'java.lang.Object') return {};
    /* a String built in bytecode: `new String(char[])` is how a jar assembles text */
    if (owner === 'java.lang.String') return { $new: owner };
    if (JDK_COLLECTIONS.CLASSES[owner] || INT_MAPS.owns(owner) || FASTUTIL.owns(owner)) return { $new: owner };
    if (MINECRAFT.CLASSES[owner]) return { $new: owner };
    if (owner === 'net.minecraftforge.fml.common.eventhandler.EventBus') return { $new: owner };
    /* A class of the live client. The object has to be the client's own — a mod's
     * `new Vec3i(0, -1, 0)` is a client object with the client's fields and methods,
     * not a bag of numbers — so the allocation is left to `construct`, which asks
     * the page for the constructor this build compiled. */
    if (/^net\.minecraft\./.test(owner) && typeof client.canConstruct === 'function' && client.canConstruct()) {
      return { $new: owner, $client: true };
    }
    /* An exception is a java class the mod throws, not something to fake: the
     * interpreter's `athrow` and a `catch` clause both match on its type name. */
    if (isThrowableName(owner)) return { $new: owner };
    /* a class the runtime cannot allocate yet: still throw by name, but keep the
     * box so the caller sees which class it was */
    const error = miss(owner, '<init>', '', 'class');
    throw error;
  }

  const nativeSuperclassOwners = new WeakMap();

  function attachSuperclass(holder, parent) {
    const ownPrototype = Object.getPrototypeOf(holder);
    // Keep the JAR's TeaVM-facing virtual shims while inheriting runtime storage and methods.
    const prototype = Object.create(Object.getPrototypeOf(parent));
    if (ownPrototype) Object.defineProperties(prototype, Object.getOwnPropertyDescriptors(ownPrototype));
    Object.setPrototypeOf(holder, prototype);
    Object.defineProperties(holder, Object.getOwnPropertyDescriptors(parent));
  }

  function makeConfiguration(desc, args) {
    const config = new Configuration(args[0], {
      version: desc.includes('Ljava/lang/String;') ? args[1] : null,
      caseSensitive: desc.endsWith('Z)V') && !!args[args.length - 1]
    });
    return args[0] == null ? config : config.load();
  }

  const dimensionRenderers = new WeakMap();
  const renderHandlerType = 'net.minecraftforge.client.IRenderHandler';
  const providerRenderMethod = /^(get|set)(Sky|Cloud|Weather)Renderer$/;
  const forgeClient = new hostedServices.clientRender.MinecraftForgeClient({
    now: () => Date.now(), locale: () => opts.getClientLocale?.() ?? 'en_us',
    chunkCache: opts.createRenderChunkCache, readImage: opts.readRenderImage
  });
  const clientHooks = new hostedServices.clientRender.ForgeHooksClient(forgeClient, {
    post(name, fields) {
      const event = makeEvent('net.minecraftforge.client.event.' + name, name === 'FOVUpdateEvent' ? { ...fields, entity: fields.player } : fields);
      const canceled = bus.postFromClient(event);
      if (name === 'FOVUpdateEvent') fields.newfov = event.newfov;
      return canceled;
    },
    multiplyMatrix: opts.multiplyRenderMatrix
  });
  const clientCommands = new hostedServices.clientRender.ClientCommandHandler({
    server: () => opts.getIntegratedServer?.() ?? null,
    inChat: sender => sender?.inChat === true || !!opts.inChat?.(),
    post(event) {
      const wrapped = makeEvent('net.minecraftforge.event.CommandEvent', { ...event, sender: event.sender.player, command: event.command.original });
      Object.assign(wrapped, { getCommand() { return this.command; }, getSender() { return this.sender; },
        getParameters() { return this.parameters; }, setParameters(value) { this.parameters = value; },
        getException() { return this.exception; }, setException(value) { this.exception = value; } });
      const canceled = bus.postFromClient(wrapped);
      event.parameters = wrapped.parameters;
      event.exception = wrapped.exception;
      return canceled;
    },
    log: error => log.error?.('[forgejs] Client command failed', error)
  });
  const commandSingleton = { $javaClass: 'net.minecraftforge.client.ClientCommandHandler' };
  function registerClientCommand(command) {
    const owner = 'net.minecraft.command.ICommand';
    const STR = 'Ljava/lang/String;', SERVER = 'Lnet/minecraft/server/MinecraftServer;', SENDER = 'Lnet/minecraft/command/ICommandSender;';
    const srgNames = { getName: 'func_71517_b', getAliases: 'func_71514_a', checkPermission: 'func_184882_a', execute: 'func_184881_a', getTabCompletions: 'func_184883_a' };
    function call(method, desc, args) {
      const name = command.$jar && jarModule.declaresMethod(command.$jar, srgNames[method], desc) ? srgNames[method] : method;
      return collectionCall(command, owner, name, desc, args);
    }
    clientCommands.registerCommand({
      original: command,
      getName: () => call('getName', '()' + STR),
      getAliases: () => Array.from(collectionItems(call('getAliases', '()Ljava/util/List;'))),
      allowUsageWithoutPrefix(sender, message) {
        const type = command.$jar;
        return !type || !jarModule.declaresMethod(type, 'allowUsageWithoutPrefix', '(' + SENDER + STR + ')Z') ||
          !!jarModule.invokeJar(type, 'allowUsageWithoutPrefix', '(' + SENDER + STR + ')Z', [sender.player, message], command);
      },
      checkPermission: (server, sender) => !!call('checkPermission', '(' + SERVER + SENDER + ')Z', [server, sender.player]),
      execute: (server, sender, args) => call('execute', '(' + SERVER + SENDER + '[' + STR + ')V', [server, sender.player, args]),
      getTabCompletions: (server, sender, args, pos) => Array.from(collectionItems(call('getTabCompletions', '(' + SERVER + SENDER + '[' + STR + 'Lnet/minecraft/util/math/BlockPos;)Ljava/util/List;', [server, sender.player, args, pos])))
    });
    return command;
  }
  function collectionCall(receiver, owner, name, desc, args = []) {
    const spec = { kind: receiver === undefined ? 'invokestatic' : 'invokeinterface', receiver, owner, name, desc, args };
    return jarModule ? jarModule.invokeFromHost(spec) : invoke(spec);
  }

  const gameRegistry = createGameRegistry({
    call: collectionCall, items: collectionItems,
    registerSelectorArgument: opts.registerSelectorArgument,
    selectorError: (factory, error) => log.warn?.('[forgejs] entity selector factory failed', error),
    itemBurnTime(stack) {
      const item = stackCall(stack, 'func_77973_b', '()Lnet/minecraft/item/Item;');
      return collectionCall(item, 'net.minecraft.item.Item', 'getItemBurnTime', '(Lnet/minecraft/item/ItemStack;)I', [stack]);
    },
    fireFuelEvent(stack, burnTime) {
      const event = createHosted('net.minecraftforge.event.furnace.FurnaceFuelBurnTimeEvent', '(Lnet/minecraft/item/ItemStack;I)V', [stack, burnTime]);
      bus.post(event);
      return event.getBurnTime();
    }
  });

  function* collectionItems(source) {
    if (source == null) throw new JavaThrowable('java.lang.NullPointerException');
    const iterator = collectionCall(source, 'java.lang.Iterable', 'iterator', '()Ljava/util/Iterator;');
    while (collectionCall(iterator, 'java.util.Iterator', 'hasNext', '()Z')) {
      yield collectionCall(iterator, 'java.util.Iterator', 'next', '()Ljava/lang/Object;');
    }
  }

  function mapPair(entry) {
    if (entry == null) throw new JavaThrowable('java.lang.NullPointerException');
    return ['getKey', 'getValue'].map(name => collectionCall(entry, 'java.util.Map$Entry', name, '()Ljava/lang/Object;'));
  }

  function concreteCollection(owner) {
    return /^java\.util\.(?:ArrayList|LinkedList|HashSet|LinkedHashSet|HashMap|LinkedHashMap|IdentityHashMap|EnumMap|concurrent\.ConcurrentHashMap)$/.test(owner);
  }

  const startupQuery = new hostedServices.startupServices.StartupQuery({
    side: () => physicalSide.name, effectiveSide: () => physicalSide.name,
    property: key => systemProperties[key],
    queryUserSync: opts.queryStartupUser,
    info: message => log.log?.(message), warn: message => log.warn?.(message)
  });
  const accessTransformerType = 'net.minecraftforge.fml.common.asm.transformers.AccessTransformer';
  const accessRules = new WeakMap();
  let injectionData;
  function construct(holder, owner, desc, args) {
    if (owner === renderHandlerType && desc === '()V' && holder?.$jar) return;
    if (owner === accessTransformerType && desc === '(Ljava/lang/String;)V') {
      const path = String(args[0]).replace(/^\//, '');
      const resource = jarModule?.classes.files?.get(path);
      if (!resource) throw new Error('Access transformer rules not found: ' + path);
      accessRules.set(holder, new hostedServices.classTransformers.AccessTransformer(new TextDecoder().decode(resource)));
      return;
    }
    const constructors = loaderApi.constructors[owner] || capabilityConstructors[owner];
    if (constructors) {
      const initializer = constructors[desc];
      if (!initializer) throw miss(owner, '<init>', desc, 'loader API constructor');
      const built = initializer(args);
      if (holder?.$jar) attachSuperclass(holder, built);
      else holder.$instance = built;
      return;
    }
    if (GAMEPLAY_EVENTS.specs[owner] || owner === GAMEPLAY_EVENTS.ROOT) {
      const initializer = GAMEPLAY_EVENTS.specs[owner]?.constructors[desc];
      if (!initializer && !(owner === GAMEPLAY_EVENTS.ROOT && desc === '()V')) throw miss(owner, '<init>', desc, 'event constructor');
      const built = new (eventType(owner))();
      initializer?.call(built, args, { call: collectionCall, items: collectionItems, isInstance: isInstanceOf, File: files.File, getStatic,
        readField: (type, value, name) => readFieldOf(value, name, type),
        create: createHosted, physicalSide
      });
      if (holder?.$jar) {
        attachSuperclass(holder, built);
        // Java event overrides are not JS methods. Forward this query so
        // Event#setCanceled and the hosted bus both see transformed metadata.
        if (jarModule?.findMethod(holder.$jar, 'isCancelable', '()Z')) {
          holder.isCancelable = () => !!jarModule.invokeJar(holder.$jar, 'isCancelable', '()Z', [], holder);
        }
      } else holder.$instance = built;
      return;
    }
    if (holder && holder.$client) {
      const made = client.construct(owner, desc, args);
      if (!made || !made.ok) throw miss(owner, '<init>', desc, 'client constructor');
      holder.$instance = made.value;
      return undefined;
    }
    /* An enum's `<init>` calls `Enum.<init>(String,int)` on the instance the jar
     * allocated, and that is where `name()` and `ordinal()` get their answers. The
     * jar's own field table has no room for them (the superclass is the runtime's),
     * so they are recorded on the instance beside its fields. */
    if (owner === 'java.lang.Enum') {
      if (holder) {
        holder.$enumName = args[0] === undefined || args[0] === null ? null : String(args[0]);
        holder.$ordinal = Number(args[1] || 0);
        if (holder.$fields && typeof holder.$fields.set === 'function') {
          holder.$fields.set('name', holder.$enumName);
          holder.$fields.set('ordinal', holder.$ordinal);
        }
      }
      return undefined;
    }
    /* every class's chain ends at one of these, and none of them stores anything */
    if (owner === 'java.lang.Object' || owner === 'java.lang.Record'
      || owner === 'java.lang.Number') return undefined;
    if (holder && holder.$jar && ABSTRACT_COLLECTIONS.has(owner) && desc === '()V') {
      abstractCollections.set(holder, owner);
      if (owner === 'java.util.AbstractList' || owner === 'java.util.AbstractSequentialList') holder.modCount = 0;
      return;
    }
    if (holder && holder.$jar && /^net\.minecraft\./.test(owner)) {
      const made = client.construct(owner, desc, args);
      if (!made?.ok) {
        const error = miss(owner, '<init>', desc, 'client superclass constructor');
        if (made?.why) error.message += ' (' + made.why + ')';
        throw error;
      }
      attachSuperclass(holder, made.value);
      nativeSuperclassOwners.set(holder, owner);
      if (owner === 'net.minecraft.client.gui.GuiScreen' && jarModule) {
        const methods = [
          ['drawScreen', 'func_73863_a', '(IIF)V'], ['initGui', 'func_73866_w_', '()V'],
          ['updateScreen', 'func_73876_c', '()V'], ['handleMouseInput', 'func_146274_d', '()V'],
          ['mouseClicked', 'func_73864_a', '(III)V'], ['keyTyped', 'func_73869_a', '(CI)V'],
          ['doesGuiPauseGame', 'func_73868_f', '()Z'], ['onGuiClosed', 'func_146281_b', '()V'],
          ['actionPerformed', 'func_146284_a', '(Lnet/minecraft/client/gui/GuiButton;)V']
        ];
        const module = jarModule;
        for (const [slot, srg, signature] of methods) {
          const method = [srg, slot].find(name => module.findMethod(holder.$jar, name, signature));
          if (!method) continue;
          const native = holder['$' + slot];
          let failed = false;
          holder['$' + slot] = (...values) => {
            if (!failed) {
              try { return module.invokeJar(holder.$jar, method, signature, values, holder); }
              catch (error) {
                failed = true;
                opts.onHostedGuiError?.(holder.$jar, slot, error);
              }
            }
            return typeof native === 'function' ? native.apply(holder, values) : undefined;
          };
        }
      }
      return undefined;
    }
    if (holder && holder.$jar && owner === 'net.minecraftforge.common.config.Configuration') {
      attachSuperclass(holder, makeConfiguration(desc, args));
      return undefined;
    }
    if (holder && holder.$jar && brewing.classes[owner]) {
      attachSuperclass(holder, new brewing.classes[owner](...args));
      return;
    }
    if (holder && holder.$jar && (fluids.classes[owner] || owner === ENERGY_STORAGE)) {
      const Ctor = fluids.classes[owner] || EnergyStorage;
      attachSuperclass(holder, new Ctor(...args));
      return undefined;
    }
    if (holder && holder.$jar && (concreteCollection(owner) || owner === HOVER_CHECKER)) {
      const parent = { $new: owner };
      construct(parent, owner, desc, args);
      attachSuperclass(holder, parent.$instance);
      return;
    }
    if (!holder || holder.$new === undefined) {
      throw new Error('runtime: construct asked to fill something that is not a new-object holder (' + owner + ')');
    }
    let built;
    if (owner === HOVER_CHECKER) {
      if (!['(IIIII)V', '(Lnet/minecraft/client/gui/GuiButton;I)V'].includes(desc)) throw miss(owner, '<init>', desc, 'constructor');
      built = new HoverChecker(args);
      built.$javaClass = owner;
    }
    else if (owner === FML_PRE_INIT) built = preInitEvent(args);
    else if (owner === FML_INIT) built = initEvent(args);
    else if (owner === FML_POST_INIT) built = initEvent(args);
    else if (owner === 'java.io.File') built = args.length > 1 ? new files.File(args[0], args[1]) : new files.File(args[0] || '');
    else if (owner === 'java.util.Scanner') {
      if (!/^\(L(?:java\/lang\/(?:String|Readable)|java\/io\/(?:InputStream|File));(?:Ljava\/lang\/String;)?\)V$/.test(desc)) throw miss(owner, '<init>', desc, 'constructor');
      built = new Scanner(args[0], args[1], desc, file => {
        if (!file?.isFile?.()) throw new JavaThrowable('java.io.FileNotFoundException', String(file));
        return byteStream(Uint8Array.from(files.Files.readAllBytes(file.toPath())));
      });
    }
    else if (owner === 'java.io.ByteArrayInputStream') {
      if (desc !== '([B)V' && desc !== '([BII)V') throw miss(owner, '<init>', desc, 'constructor');
      if (args[0] == null) throw new JavaThrowable('java.lang.NullPointerException');
      const bytes = Uint8Array.from(args[0].data ?? args[0]);
      built = byteStream(desc === '([B)V' ? bytes : bytes.subarray(args[1], args[1] + args[2]));
    }
    else if (owner === 'java.net.URL' && desc === '(Ljava/lang/String;)V') {
      let url;
      try { url = new URL(String(args[0])); }
      catch (_) { throw new JavaThrowable('java.net.MalformedURLException', String(args[0])); }
      built = { $javaClass: owner, toString: () => url.href, toExternalForm: () => url.href, openStream() {
        // A browser cannot do Java's synchronous URL fetch. Hosts may supply
        // an exact preloaded resource; do not grant mods arbitrary network I/O.
        const bytes = url.protocol === 'https:' && !url.username && !url.password ? opts.urlResources?.get(url.href) : null;
        if (!(bytes instanceof Uint8Array)) throw new JavaThrowable('java.io.IOException', 'URL is not available to the hosted runtime: ' + url.origin);
        return byteStream(bytes);
      } };
    }
    else if (files.IO[owner]) built = files.IO[owner](args);
    else if (owner === 'java.lang.String') built = buildString(desc, args);
    else if (owner === 'java.lang.Thread') built = makeThread(args[0], args[1]);
    else if (BIGMATH.CLASSES[owner]) built = new BIGMATH.CLASSES[owner](...args);
    else if (gsonModule().CLASSES[owner]) built = new (gsonModule().CLASSES[owner])(...args);
    else if (owner === 'net.minecraftforge.fml.common.LoaderException') {
      let message, cause = null;
      if (desc === '(Ljava/lang/Throwable;)V') {
        cause = args[0] ?? null;
        if (cause != null) message = collectionCall(cause, 'java.lang.Throwable', 'toString', '()Ljava/lang/String;');
      } else if (desc === '(Ljava/lang/String;)V' || desc === '(Ljava/lang/String;Ljava/lang/Throwable;)V') {
        message = args[0] ?? undefined;
        cause = args[1] ?? null;
      } else if (desc !== '()V') throw miss(owner, '<init>', desc, 'constructor');
      built = new JavaThrowable(owner, message);
      built.$cause = cause;
    }
    else if (isThrowableName(owner)) {
      /* `new SomeException("why")`, `new RuntimeException(cause)` and the four-arg
       * `(String, Throwable, boolean, boolean)` form all land here */
      const message = args.find(a => typeof a === 'string');
      built = new JavaThrowable(owner, message === undefined ? null : message);
      const cause = args.find(a => a && (a instanceof JavaThrowable || a.$throwable));
      if (cause) built.$cause = cause;
    }
    else if (owner === KEY_BINDING) {
      const contextual = desc.includes('Lnet/minecraftforge/client/settings/IKeyConflictContext;');
      const modified = desc.includes('Lnet/minecraftforge/client/settings/KeyModifier;');
      const code = contextual ? (modified ? 3 : 2) : 1;
      built = new keybinds.KeyBinding(args[0], args[code], args[code + 1],
        contextual ? args[1] : undefined, modified ? args[2] : undefined);
    }
    else if (VECMATH.CLASSES[owner]) built = new VECMATH.CLASSES[owner](...args);
    else if (owner === 'net.minecraftforge.common.config.Configuration') built = makeConfiguration(desc, args);
    else if (FASTUTIL.owns(owner)) {
      built = FASTUTIL.create(owner, desc, args, collectionItems, collectionCall);
      if (!built) throw miss(owner, '<init>', desc, 'constructor');
    }
    else if (INT_MAPS.owns(owner)) {
      built = INT_MAPS.create(owner, desc, args, collectionItems, collectionCall);
      if (!built) throw miss(owner, '<init>', desc, 'constructor');
    }
    else if (brewing.classes[owner]) built = new brewing.classes[owner](...args);
    else if (pairs.classes[owner]) built = pairs.make(owner, args);
    else if (CLASSES[owner] || fluids.classes[owner]) {
      const Ctor = CLASSES[owner] || fluids.classes[owner];
      built = new Ctor(...args);
    }
    else if (JDK_COLLECTIONS.CLASSES[owner]) {
      if (owner === 'java.awt.Color' && desc === '(FFFF)V') {
        args = args.map(x => {
          if (!(x >= 0 && x <= 1)) throw new JavaThrowable('java.lang.IllegalArgumentException');
          return Math.round(x * 255);
        });
      } else if (owner === 'java.awt.Color' && !['(I)V', '(IZ)V', '(III)V', '(IIII)V'].includes(desc)) {
        throw miss(owner, '<init>', desc, 'constructor');
      }
      const Ctor = JDK_COLLECTIONS.CLASSES[owner];
      if (owner === 'java.util.EnumMap') {
        if (desc !== '(Ljava/lang/Class;)V') throw miss(owner, '<init>', desc, 'constructor');
        if (args[0] == null) throw new JavaThrowable('java.lang.NullPointerException');
        const type = args[0].$class;
        const model = jarModule && jarModule.classes.get(type);
        const universe = (GAMEPLAY_EVENTS.enums[type] || ENUMS[type]) ? Object.values(GAMEPLAY_EVENTS.enums[type] || ENUMS[type]) : nativeEnumValues?.(type);
        if (!(model && (model.access & 0x4000)) && !universe) {
          throw new JavaThrowable('java.lang.ClassCastException', 'EnumMap key class is not a supported enum');
        }
        built = new Ctor(args[0], universe || null);
      } else if ((Ctor === JDK_COLLECTIONS.JavaList || Ctor === JDK_COLLECTIONS.JavaSet) && desc === '(Ljava/util/Collection;)V') {
        built = new Ctor([...collectionItems(args[0])]);
      } else if (Ctor === JDK_COLLECTIONS.JavaMap && desc === '(Ljava/util/Map;)V') {
        if (args[0] == null) throw new JavaThrowable('java.lang.NullPointerException');
        const entries = collectionCall(args[0], 'java.util.Map', 'entrySet', '()Ljava/util/Set;');
        built = new Ctor([...collectionItems(entries)].map(mapPair));
      } else if ([JDK_COLLECTIONS.JavaList, JDK_COLLECTIONS.JavaSet, JDK_COLLECTIONS.JavaMap].includes(Ctor) &&
          ['(I)V', '(IF)V'].includes(desc)) {
        if (args[0] < 0 || (desc === '(IF)V' && !(args[1] > 0))) throw new JavaThrowable('java.lang.IllegalArgumentException');
        built = new Ctor(); // capacity is a storage hint, not initial elements
      } else built = new Ctor(...args);
      /* the java class it was built as, so `getClass()` and a report can name it */
      if (!built.$javaClass) built.$javaClass = owner;
    }
    else if (MINECRAFT.CLASSES[owner]) {
      built = new MINECRAFT.CLASSES[owner](...args);
      if (!built.$javaClass) built.$javaClass = owner;
    } else {
      throw miss(owner, '<init>', desc, 'constructor');
    }
    holder.$instance = built;
    return undefined;
  }

  /* ---------- the FML lifecycle events ---------- */

  const injectedLifecycle = new Map();
  let activeLifecycleContainer = null;
  let modLifecycleLoader = null;
  let serverLifecycle = null;
  const lifecycleStates = loaderApi.enums[LOADER_TYPES.STATE];
  let currentLifecycleState = lifecycleStates.NOINIT;
  const lifecycleStages = {
    FMLConstructionEvent:'CONSTRUCTING', FMLPreInitializationEvent:'PREINITIALIZATION', FMLInitializationEvent:'INITIALIZATION',
    FMLPostInitializationEvent:'POSTINITIALIZATION', FMLLoadCompleteEvent:'AVAILABLE', FMLServerAboutToStartEvent:'SERVER_ABOUT_TO_START',
    FMLServerStartingEvent:'SERVER_STARTING', FMLServerStartedEvent:'SERVER_STARTED', FMLServerStoppingEvent:'SERVER_STOPPING',
    FMLServerStoppedEvent:'SERVER_STOPPED'
  };
  const modLifecycleController = {
    $javaClass: 'net.minecraftforge.fml.common.LoadController',
    activeContainer: () => activeLifecycleContainer,
    isInState: state => state === currentLifecycleState,
    hasReachedState: state => state != null && currentLifecycleState !== lifecycleStates.ERRORED && currentLifecycleState.$ordinal >= state.$ordinal,
    getActiveModList: () => new JDK_COLLECTIONS.ImmutableListView([...modContainers.values()].filter(mod => !injectedLifecycle.get(mod.getModId())?.failed)),
    checkErrors() {},
    checkErrorsAfterAvailable() {},
    errorOccurred(container, error) {
      const registration = injectedLifecycle.get(container.getModId());
      if (registration) registration.failed = true;
      log.error?.('[forgejs] lifecycle failed for ' + container.getModId(), error);
    }
  };
  function postInjectedLifecycle(name, args = []) {
    if (lifecycleStages[name]) currentLifecycleState = lifecycleStates[lifecycleStages[name]];
    for (const registration of injectedLifecycle.values()) {
      if (registration.failed) continue;
      const { container, channel } = registration;
      const type = 'net.minecraftforge.fml.common.event.' + name;
      const event = name === 'FMLPreInitializationEvent' ? preInitEvent([null, container.getMetadata()]) :
        createHosted(type, '([Ljava/lang/Object;)V', [args]);
      if (name === 'FMLConstructionEvent') {
        event.loader = modLifecycleLoader;
        event.asmData = asmDataTable ??= createAsmDataTable(jarModule?.classes, opts.side ?? 'CLIENT');
        event.reverseDependencies = null; // Browser startup does not yet build Forge's reverse dependency multimap.
      }
      const previous = activeLifecycleContainer;
      activeLifecycleContainer = container;
      try { channel.post(event); }
      finally { activeLifecycleContainer = previous; }
    }
  }
  function postServerLifecycle(name, server) {
    if (physicalSide !== SIDE.SERVER) return;
    postInjectedLifecycle(name, [server]);
    serverLifecycle?.(name, server);
  }
  let asmDataTable;
  function preInitEvent(args) {
    const file = args[0] || null;
    const mod = args[1] || null;
    return Object.assign(createHosted(FML_PRE_INIT, '([Ljava/lang/Object;)V', [[]]), {
      suggestedConfig: file,
      modMetadata: mod,
      side: physicalSide,
      getSuggestedConfigurationFile() { return this.suggestedConfig; },
      getAsmData() { return asmDataTable || (asmDataTable = createAsmDataTable(jarModule?.classes, opts.side ?? 'CLIENT')); },
      getModConfigurationDirectory() { return this.suggestedConfig?.getParentFile?.() || new files.File('config'); },
      getModMetadata() { return this.modMetadata; },
      getSide() { return this.side; },
      getModLogFile() { return null; },
      /* `FMLPreInitializationEvent.getModLog()` is log4j's Logger, and a mod logs
       * through it before it does anything else — often as its very first call.
       * The port answers with the console the page already has: a logger that
       * drops the message would silently lose the one thing a mod says about
       * itself, so the level and the mod id are kept in the line. */
      getModLog() { return modLogger((this.modMetadata && (this.modMetadata.id || this.modMetadata.name)) || 'mod'); },
      describeTo() {}
    });
  }

  /**
   * A log4j `Logger`, as much of it as a 1.12.2 mod actually calls.
   *
   * log4j is not shipped in any JS build and a mod configures none of it, so the
   * methods are the ones in the interface with the same names: info/warn/error/
   * debug/trace/fatal, `isXxxEnabled`, and the message-format overloads. The page's
   * console is the sink, which is where a browser puts everything else anyway.
   */
  function modLogger(name) {
    const write = (level) => (...parts) => {
      const text = parts.filter(p => p !== undefined && p !== null).map(p => {
        if (typeof p === 'string') return p;
        if (p && p.$str !== undefined) return String(p.$str);
        return String(p);
      }).join(' ');
      if (level === 'error' || level === 'fatal') log.error('[' + name + '] ' + text);
      else if (level === 'warn') log.warn('[' + name + '] ' + text);
      else log.log('[' + name + '] ' + text);
    };
    return {
      $modLog: name,
      getName: () => name,
      debug: write('debug'), info: write('info'), warn: write('warn'),
      error: write('error'), fatal: write('fatal'), trace: write('trace'),
      isDebugEnabled: () => false,
      isInfoEnabled: () => true,
      isWarnEnabled: () => true,
      isErrorEnabled: () => true,
      isTraceEnabled: () => false,
      isFatalEnabled: () => true
    };
  }

  function loaderPhaseEvent(owner, args) {
    return Object.assign(createHosted(owner, '([Ljava/lang/Object;)V', [[]]), {
      modMetadata: args[0] || null,
      getModMetadata() { return this.modMetadata; }
    });
  }
  function postInitEvent(args) { return loaderPhaseEvent(FML_POST_INIT, args); }
  function initEvent(args) { return loaderPhaseEvent(FML_INIT, args); }
  function loadCompleteEvent(args) { return loaderPhaseEvent('net.minecraftforge.fml.common.event.FMLLoadCompleteEvent', args); }

  /* ---------- calls ---------- */

  /**
   * `instanceof`, answered by whoever owns the class.
   *
   * A mod asks `stack.getItem() instanceof ItemFood`, and that answer decides
   * whether the food overlay draws at all — so "yes for everything" is a wrong
   * answer that looks like a mod that does nothing.
   *
   * Three kinds of object reach this, and each has its own truth:
   *   * a Forge event this port modelled     -> a JS class of its own;
   *   * an object the jar allocated          -> its class chain is in the jar;
   *   * an object the *client* allocated     -> this build links JS prototypes
   *     along the java hierarchy (`cls.prototype = Object.create(super.prototype)`),
   *     so the client's own `instanceof` is the answer.
   */
  function isInstanceOf(value, className) {
    const name = String(className).replace(/\//g, '.');
    const cls = eventClasses.get(name) || ((GAMEPLAY_EVENTS.specs[name] || name === GAMEPLAY_EVENTS.ROOT) && eventType(name));
    if (cls) return value instanceof cls;
    if (value === null || value === undefined) return false;
    if (value.$throwable && (PARENTS[value.$throwable] || PARENTS[name])) return classAssignable(name, value.$throwable);
    if (name === ARTIFACT_VERSION) return value instanceof VERSION.DefaultArtifactVersion || !!(value.$jar && classAssignable(name, value.$jar));
    if (name === LOADER_TYPES.CONTEXT || name === LOADER_TYPES.TELEPORTER || name === COMPARATOR && value.$javaClass === LOADER_TYPES.CHUNKS) {
      return classAssignable(name, classOf(value).$class);
    }
    if (name.startsWith(VERSION.PREFIX) && CLASSES[name]) return value instanceof CLASSES[name];
    if (loaderApi.constructors[name] || loaderApi.enums[name]) return value.$javaClass === name;

    if (value instanceof IMMUTABLE.ImmutableList || value instanceof IMMUTABLE.ImmutableSet) {
      if (name === value.$javaClass || name === IMMUTABLE.PREFIX + 'Collection') return true;
    }
    if (value instanceof IMMUTABLE.Builder && [value.$javaClass, IMMUTABLE.PREFIX + 'Collection$Builder'].includes(name)) return true;
    if (value.$javaClass === 'java.util.ListIterator' && ['java.util.Iterator', 'java.util.ListIterator'].includes(name)) return true;
    if (value instanceof HASH_BIMAP.HashBiMap && [HASH_BIMAP.TYPE, 'com.google.common.collect.BiMap', 'java.util.Map'].includes(name)) return true;
    if (value instanceof HASH_TABLE.HashBasedTable && [HASH_TABLE.TYPE, 'com.google.common.collect.Table'].includes(name)) return true;
    if (value instanceof TABLES.ImmutableTable && ['com.google.common.collect.Table', TABLES.TABLE].includes(name)) return true;
    if (readOnlyMaps.has(value) && ['java.util.Map', 'java.lang.Object', 'java.io.Serializable'].includes(name)) return true;
    const view = readOnlyCollections.get(value);
    if (view && ['java.lang.Object', 'java.lang.Iterable', 'java.util.Collection', view.type].includes(name)) return true;
    if (isAbstractCollectionType(abstractCollections.get(value), name)) return true;
    if (name === 'net.minecraftforge.common.IRarity' && !value.$jar) return classOf(value).$class === 'net.minecraft.item.EnumRarity';
    if (name === 'net.minecraftforge.registries.IForgeRegistryEntry' && nativeRegistryFor(value)) return true;
    if (name === BREWING_RECIPE && brewing.isRecipe(value)) return true;
    if (brewing.classes[name]) return value instanceof brewing.classes[name];
    if (FASTUTIL.instanceOf(value,name)) return true;
    if (value instanceof INT_MAPS.IntMap && [value.$javaClass,
      INT_MAPS.PREFIX + 'Int2' + value.valueKind + 'Map', INT_MAPS.PREFIX + 'Int2' + value.valueKind + 'Function'].includes(name)) return true;
    if (value instanceof pairs.Pair && [pairs.PREFIX + 'Pair', value.$javaClass, 'java.util.Map$Entry', 'java.lang.Comparable', 'java.io.Serializable'].includes(name)) return true;
    if (name === CAPABILITY_PROVIDER && !value.$jar && capabilityHost(value)) return true;
    if (capabilityTypes.has(name)) return classAssignable(name, classOf(value).$class);
    if (fluids.classes[name] && value instanceof fluids.classes[name]) return true;
    if ((name === ENERGY_INTERFACE || name === ENERGY_STORAGE) && value instanceof EnergyStorage) return true;
    if (name === GENERIC_EVENT_INTERFACE && value instanceof eventType('net.minecraftforge.fml.common.eventhandler.GenericEvent')) return true;

    /* a mixin's `implements`: the target object is that interface, because the
     * mixin added its methods to it */
    if (jarModule && typeof jarModule.mixinInterfaceTarget === 'function') {
      const target = jarModule.mixinInterfaceTarget(name);
      if (target && classResolver) {
        const ctor = classResolver(target);
        if (typeof ctor === 'function') {
          try { return value instanceof ctor; } catch (e) { /* not that class */ }
        }
      }
    }

    if (value.$jar && concreteCollection(value.$javaClass)) {
      const shape = value instanceof JavaList ? ['java.util.List', 'java.util.AbstractList', 'java.util.Collection', 'java.lang.Iterable'] :
        value instanceof JDK_COLLECTIONS.JavaSet ? ['java.util.Set', 'java.util.AbstractSet', 'java.util.Collection', 'java.lang.Iterable'] :
        ['java.util.Map', 'java.util.AbstractMap'];
      if ([value.$javaClass, 'java.lang.Object', ...shape].includes(name)) return true;
    }
    if (jarModule && value.$jar) {
      let model = jarModule.classes.get(String(value.$jar).replace(/\//g, '.'));
      let guard = 0;
      while (model && guard++ < 32) {
        if (model.name === name) return true;
        model = model.superName ? jarModule.classes.get(String(model.superName).replace(/\//g, '.')) : null;
      }
      return false;
    }

    /* The JDK's own types, which this port models as JS values: a `LinkedHashMap`
     * is a `JavaMap`, a boxed `Integer` is a number. Answering these by name is
     * what makes a jar's `instanceof Map` false for a number — the answer `!!value`
     * gave, and it sent a serialiser down the object branch for every int field. */
    const collections = JDK_COLLECTIONS;
    const JDK_TYPE = {
      'java.lang.String': () => typeof value === 'string',
      'java.lang.CharSequence': () => typeof value === 'string',
      'java.lang.Comparable': () => typeof value === 'string' || typeof value === 'number'
        || typeof value.compareTo === 'function',
      'java.lang.Number': () => typeof value === 'number',
      'java.lang.Integer': () => typeof value === 'number',
      'java.lang.Long': () => typeof value === 'number',
      'java.lang.Short': () => typeof value === 'number',
      'java.lang.Byte': () => typeof value === 'number',
      'java.lang.Double': () => typeof value === 'number',
      'java.lang.Float': () => typeof value === 'number',
      /* A boxed `Character` and a boxed `Integer` are both a number here, and a
       * serialiser that asks "is this a Character" is looking for text: answering
       * `true` made it escape the digits of every int as if they were characters.
       * A `Boolean` is a JS boolean, which is what reflection hands back for a `Z`
       * field, so `instanceof Boolean` is a real answer. */
      'java.lang.Character': () => value.$char === true,
      'java.lang.Boolean': () => typeof value === 'boolean',
      'java.lang.Enum': () => value.$enumName !== undefined,
      'java.lang.Throwable': () => !!(value.$throwable || value instanceof JavaThrowable),
      'java.lang.Iterable': () => Array.isArray(value) || value instanceof collections.JavaList
        || value instanceof collections.JavaSet || typeof value.iterator === 'function',
      'java.util.Collection': () => value instanceof collections.JavaList || value instanceof collections.JavaSet,
      'java.util.List': () => value instanceof collections.JavaList,
      'java.util.Set': () => value instanceof collections.JavaSet,
      'java.util.Map': () => value instanceof collections.JavaMap,
      'java.util.Map.Entry': () => typeof value.getKey === 'function' && typeof value.getValue === 'function',
      'java.util.Iterator': () => value instanceof collections.JavaIterator,
      'java.io.File': () => value instanceof files.File,
      'java.nio.file.Path': () => value.$javaClass === 'java.nio.file.Path',
      'java.lang.Appendable': () => typeof value.append === 'function'
    };
    const jdkType = JDK_TYPE[name];
    if (jdkType) return jdkType();
    // A resolved class has a real identity. Do not accept arbitrary host values
    // (such as the String entries in an ASM stack-map frame) as its instances.
    if (jarModule?.classes.has(name)) return classAssignable(name, classOf(value).$class);

    if (classResolver) {
      const ctor = classResolver(name);
      if (typeof ctor === 'function') {
        try { return value instanceof ctor; } catch (e) { /* not that class */ }
      }
    }
    return !!value;
  }

  function nativeRegistryFor(value) {
    if (!value || (typeof value !== 'object' && typeof value !== 'function')) return null;
    const name = classOf(value).$class;
    for (const [type, registry] of nativeRegistries) if (type === name || classAssignable(type, name)) return registry;
    return null;
  }

  function classAssignable(target, source) {
    if (!target || !source) return false;
    if (target === RESOURCE_TYPE && physicalSide === SIDE.SERVER) return false;
    if (target === source) return true;
    const primitive = /^(?:boolean|byte|char|short|int|long|float|double|void)$/;
    if (primitive.test(target) || primitive.test(source)) return false;
    if (target === 'java.lang.Object') return true;
    if (source.startsWith('[')) {
      if (target === 'java.lang.Cloneable' || target === 'java.io.Serializable') return true;
      if (!target.startsWith('[')) return false;
      const component = name => name.slice(1).replace(/^L(.*);$/, '$1');
      const from = component(source), to = component(target);
      if (/^[ZBCSIJFD]$/.test(source.slice(1)) || /^[ZBCSIJFD]$/.test(target.slice(1))) return false;
      return classAssignable(to, from);
    }
    const visited = new Set();
    const nativeTarget = classResolver && classResolver(target);
    function walk(name) {
      if (!name || visited.has(name)) return false;
      if (name === target) return true;
      if (target === CAPABILITY_PROVIDER && CAPABILITY_HOSTS.includes(name)) return true;
      visited.add(name);
      const cls = jarModule && jarModule.classes.get(name);
      if (cls) return cls.interfaces.some(walk) || walk(cls.superName);
      if (capabilityParents[name]) return capabilityParents[name].some(walk);
      if (capabilityEnums[name]) return walk('java.lang.Enum');
      if (PARENTS[name]) return walk(PARENTS[name]);
      if (name === ENERGY_STORAGE && target === ENERGY_INTERFACE) return true;
      if (name === VERSION.PREFIX + 'DefaultArtifactVersion' && target === ARTIFACT_VERSION) return true;
      if (name === LOADER_TYPES.CHUNKS && target === COMPARATOR) return true;
      if (name === 'net.minecraft.world.Teleporter' && target === LOADER_TYPES.TELEPORTER) return true;
      if (GAMEPLAY_EVENTS.specs[name]) {
        const shape = GAMEPLAY_EVENTS.specs[name];
        return (shape.interfaces || []).some(walk) || walk(shape.parent);
      }
      if (GAMEPLAY_EVENTS.enums[name]) return walk('java.lang.Enum');
      const ctor = classResolver && classResolver(name);
      if (!ctor || !nativeTarget) return false;
      const seen = new Set();
      function walkNative(type) {
        if (!type || seen.has(type)) return false;
        if (type === nativeTarget) return true;
        seen.add(type);
        return (type.$meta?.supertypes || []).some(walkNative) || !!(type.prototype instanceof nativeTarget);
      }
      return walkNative(ctor);
    }
    return walk(source);
  }

  const rawEventListeners = new WeakMap(), rawEventTargets = new WeakMap();
  function rawEventListener(target) {
    if (target == null) throw new JavaThrowable('java.lang.NullPointerException');
    if (typeof target.invoke === 'function') return target;
    let callback = rawEventListeners.get(target);
    if (!callback) {
      callback = { invoke: event => collectionCall(target, EVENT_LISTENER, 'invoke', EVENT_INVOKE_DESC, [event]) };
      rawEventListeners.set(target, callback);
      rawEventTargets.set(callback, target);
    }
    return callback;
  }

  const subscriberShims = new WeakMap();

  const exitGuard = new hostedServices.fmlSecurityManager.FMLSecurityManager();
  const javaRuntime = Object.freeze({ $javaClass: 'java.lang.Runtime' });
  /* The rest of `java.util.List` on the client's own ArrayList. A jar that holds
   * one walks it with `size`/`indexOf`/`remove` the moment a tooltip or a recipe
   * runs, and `indexOf` compares text across representations: the client's own
   * strings and the ones a listener passes are not always the same value. */
  const listText = value => {
    if (typeof value === 'string') return value;
    if (value == null) return null;
    if (typeof value.$toString === 'function') {
      const text = value.$toString();
      return typeof text === 'string' ? text : String(text);
    }
    return String(value);
  };
  const nativeListIndexOf = (list, value) => {
    const want = listText(value);
    const size = list.$size();
    for (let i = 0; i < size; i++) if (listText(list.$get2(i)) === want) return i;
    return -1;
  };

  function invoke(spec) {
    /* a class file spells a class with slashes; every table here is dotted, and a
     * jar's call reaching the runtime undotted used to miss tables it was in */
    const owner = String(spec.owner).replace(/\//g, '.');
    let receiver = spec.receiver;
    const args = spec.args || [];

    if (owner === 'net.minecraft.client.renderer.texture.TextureAtlasSprite' && receiver && spec.desc === '()F') {
      const method = client.translate(spec.name);
      if (['getMinU', 'getMaxU', 'getMinV', 'getMaxV'].includes(method)) {
        const uv = client.getGuiSpriteUv?.(receiver, method);
        if (uv !== undefined) return uv;
      }
    }
    if (owner === 'net.minecraft.client.renderer.texture.TextureManager' && client.translate(spec.name) === 'bindTexture' &&
        spec.desc === '(Lnet/minecraft/util/ResourceLocation;)V' && receiver && client.has(owner, spec.name)) {
      return client.call(owner, spec.name, args, receiver, spec.desc).value;
    }
    if (owner === 'java.lang.Math' && spec.kind === 'invokestatic' && spec.name === 'toIntExact' && spec.desc === '(J)I') {
      const n = BigInt(args[0]);
      if (BigInt.asIntN(32, n) !== n) throw new JavaThrowable('java.lang.ArithmeticException', 'integer overflow');
      return Number(n);
    }
    if (owner === 'net.minecraft.util.text.TextFormatting' && spec.name === 'toString' &&
        spec.desc === '()Ljava/lang/String;' && receiver?.$controlString != null) {
      const format = client.call(owner, spec.name, args, receiver, spec.desc);
      if (format.called) return format.value;
    }
    if (owner === 'net.minecraftforge.fml.client.config.GuiUtils' && spec.kind === 'invokestatic' && client.has(owner, spec.name)) {
      if (spec.name === 'drawGradientRect' && spec.desc === '(IIIIIII)V') {
        return client.call(owner, spec.name, args, undefined, spec.desc).value;
      }
      const signature = 'Ljava/util/List;IIIIILnet/minecraft/client/gui/FontRenderer;)V';
      if (spec.name === 'drawHoveringText' && (spec.desc === '(' + signature || spec.desc === '(Lnet/minecraft/item/ItemStack;' + signature)) {
        const [stack, lines, x, y, width, height, maxWidth, font] = args.length === 8 ? args : [null, ...args];
        return client.call(owner, spec.name, [stack, [...collectionItems(lines)], x, y, width, height, maxWidth, font], undefined, spec.desc).value;
      }
    }
    if (owner === 'net.minecraftforge.client.ForgeHooksClient' && spec.kind === 'invokestatic' &&
        spec.name === 'handleCameraTransforms' && spec.desc === '(Lnet/minecraft/client/renderer/block/model/IBakedModel;Lnet/minecraft/client/renderer/block/model/ItemCameraTransforms$TransformType;Z)Lnet/minecraft/client/renderer/block/model/IBakedModel;' &&
        typeof args[0]?.$getItemCameraTransforms === 'function') {
      const native = client.call(owner, spec.name, args, undefined, spec.desc);
      if (native.called) return native.value;
    }
    if (owner === 'net.minecraftforge.event.ForgeEventFactory' && spec.kind === 'invokestatic' &&
        spec.name === 'onItemTooltip' && spec.desc === '(Lnet/minecraft/item/ItemStack;Lnet/minecraft/entity/player/EntityPlayer;Ljava/util/List;Lnet/minecraft/client/util/ITooltipFlag;)Lnet/minecraftforge/event/entity/player/ItemTooltipEvent;') {
      const event = createHosted('net.minecraftforge.event.entity.player.ItemTooltipEvent',
        spec.desc.slice(0, spec.desc.indexOf(')') + 1) + 'V', args);
      bus.post(event);
      return event;
    }
    if (owner === 'java.time.Duration' && spec.kind === 'invokestatic' &&
        ['ofHours', 'ofSeconds'].includes(spec.name) && spec.desc === '(J)Ljava/time/Duration;') {
      const checkedLong = value => {
        if (BigInt.asIntN(64, value) !== value) throw new JavaThrowable('java.lang.ArithmeticException', 'long overflow');
        return value;
      };
      const seconds = checkedLong(BigInt(args[0]) * (spec.name === 'ofHours' ? 3600n : 1n));
      return { $javaClass: owner, toMillis: () => checkedLong(seconds * 1000n) };
    }
    if (owner === 'java.lang.String' && spec.name === 'regionMatches' &&
        spec.desc === '(ILjava/lang/String;II)Z') {
      const [start, other, offset, length] = args;
      if (receiver == null || other == null) throw new JavaThrowable('java.lang.NullPointerException');
      const self = String(receiver), text = String(other);
      return start >= 0 && offset >= 0 && start <= self.length - length && offset <= text.length - length &&
        (length <= 0 || self.slice(start, start + length) === text.slice(offset, offset + length));
    }
    if (owner === 'java.lang.String' && spec.kind !== 'invokestatic' &&
        (spec.name === 'toLowerCase' || spec.name === 'toUpperCase')) {
      if (receiver == null || spec.desc === '(Ljava/util/Locale;)Ljava/lang/String;' && args[0] == null) {
        throw new JavaThrowable('java.lang.NullPointerException');
      }
      if (spec.desc === '()Ljava/lang/String;') return JDK[owner][spec.name](receiver, defaultLocale);
      if (spec.desc === '(Ljava/util/Locale;)Ljava/lang/String;') return JDK[owner][spec.name](receiver, args[0]);
    }

    if (owner === 'net.minecraft.util.NonNullList' && spec.kind !== 'invokestatic' &&
        spec.name === 'sort' && spec.desc === '(Ljava/util/Comparator;)V') {
      if (receiver == null) throw new JavaThrowable('java.lang.NullPointerException');
      const object = 'Ljava/lang/Object;', comparator = args[0];
      const size = collectionCall(receiver, owner, 'size', '()I');
      const values = Array.from({length:size}, (_, i) => collectionCall(receiver, owner, 'get', '(I)' + object, [i]));
      values.sort((a,b) => {
        if (comparator != null) return collectionCall(comparator, 'java.util.Comparator', 'compare', '(' + object.repeat(2) + ')I', [a,b]);
        if (a == null || b == null) throw new JavaThrowable('java.lang.NullPointerException');
        if (typeof a === 'string' && typeof b === 'string') return a < b ? -1 : a > b ? 1 : 0;
        if (!isInstanceOf(a, 'java.lang.Comparable')) throw new JavaThrowable('java.lang.ClassCastException');
        return collectionCall(a, 'java.lang.Comparable', 'compareTo', '(' + object + ')I', [b]);
      });
      values.forEach((value, i) => collectionCall(receiver, owner, 'set', '(I' + object + ')' + object, [i,value]));
      return;
    }

    if (receiver instanceof fileResourcePack.FMLFileResourcePack &&
        (owner === fileResourcePack.RESOURCE_PACK || owner === fileResourcePack.TYPE)) {
      const signature = spec.name + spec.desc;
      if (signature === 'getPackName()Ljava/lang/String;') return receiver.getPackName();
      if (signature === 'getResourceDomains()Ljava/util/Set;') return new JavaSet(receiver.namespaces());
      const locDesc = '(Lnet/minecraft/util/ResourceLocation;)';
      if (signature === 'resourceExists' + locDesc + 'Z' || signature === 'getInputStream' + locDesc + 'Ljava/io/InputStream;') {
        const loc = args[0];
        if (loc == null) throw new JavaThrowable('java.lang.NullPointerException');
        const path = loc instanceof MINECRAFT.ResourceLocation ? String(loc) : {
          namespace: collectionCall(loc, 'net.minecraft.util.ResourceLocation', 'getResourceDomain', '()Ljava/lang/String;'),
          path: collectionCall(loc, 'net.minecraft.util.ResourceLocation', 'getResourcePath', '()Ljava/lang/String;')
        };
        if (spec.name === 'resourceExists') return receiver.hasResource(path);
        const data = receiver.getResource(path);
        if (data == null) throw new JavaThrowable('java.io.FileNotFoundException', String(loc));
        return byteStream(data);
      }
    }
    if (owner === recipeContainer.OWNER && receiver instanceof recipeContainer.RecipeContainer &&
        (spec.kind === 'invokeinterface' || spec.kind === 'invokevirtual')) {
      const method = recipeContainer.methods.get(spec.name + spec.desc);
      if (method) return receiver[method]();
    }
    if (owner === EVENT_LISTENER && spec.name === 'invoke' && spec.desc === EVENT_INVOKE_DESC &&
        (spec.kind === 'invokeinterface' || spec.kind === 'invokevirtual')) {
      if (receiver instanceof EventPriority) return receiver.invoke(args[0]);
      if (receiver && ENUMS[EVENT_LISTENER_PREFIX + 'EventPriority'][receiver.name] === receiver) return EventPriority[receiver.name].invoke(args[0]);
      if (typeof receiver?.invoke === 'function') return receiver.invoke(args[0]);
    }
    if (owner === LISTENER_LIST && receiver instanceof ListenerList) {
      const id = args[0];
      if (spec.name === 'register' && spec.desc === '(ILnet/minecraftforge/fml/common/eventhandler/EventPriority;Lnet/minecraftforge/fml/common/eventhandler/IEventListener;)V') {
        receiver.register(id, EventPriority[args[1].name], rawEventListener(args[2]));
        return;
      }
      if (spec.name === 'unregister' && spec.desc === '(ILnet/minecraftforge/fml/common/eventhandler/IEventListener;)V') {
        receiver.unregister(id, rawEventListener(args[1]));
        return;
      }
      if (spec.name === 'getListeners' && spec.desc === '(I)[Lnet/minecraftforge/fml/common/eventhandler/IEventListener;') {
        const listeners = receiver.getListeners(id);
        const results = listeners.map(listener => rawEventTargets.get(listener) ?? listener);
        Object.defineProperty(results, '$javaClass', { value: '[L' + EVENT_LISTENER + ';' });
        return results;
      }
    }

    if (owner === 'java.lang.System' && spec.kind === 'invokestatic') {
      if (spec.name === 'exit' && spec.desc === '(I)V') return exitGuard.checkPermission('exitVM.' + (args[0] | 0));
      if (spec.name === 'setSecurityManager' && spec.desc === '(Ljava/lang/SecurityManager;)V') return exitGuard.checkPermission('setSecurityManager');
    }
    if (owner === 'java.lang.Runtime') {
      if (spec.kind === 'invokestatic' && spec.name === 'getRuntime' && spec.desc === '()Ljava/lang/Runtime;') return javaRuntime;
      if (receiver === javaRuntime && spec.desc === '(I)V' && (spec.name === 'exit' || spec.name === 'halt')) {
        return exitGuard.checkPermission('exitVM.' + (args[0] | 0));
      }
    }
    if (owner === 'net.minecraftforge.fml.common.asm.transformers.TerminalTransformer$ExitVisitor' && spec.kind === 'invokestatic') {
      if (spec.name === 'systemExitCalled' && spec.desc === '(I)V') return exitGuard.checkPermission('exitVM.' + (args[0] | 0));
      if ((spec.name === 'runtimeExitCalled' || spec.name === 'runtimeHaltCalled') && spec.desc === '(Ljava/lang/Runtime;I)V') {
        return exitGuard.checkPermission('exitVM.' + (args[1] | 0));
      }
    }

    if (spec.kind === 'invokestatic' && owner === 'net.minecraftforge.fml.common.network.ByteBufUtils' &&
      ['varIntByteCount', 'readVarInt', 'writeVarInt', 'readVarShort', 'writeVarShort', 'readUTF8String', 'writeUTF8String'].includes(spec.name)) {
      return hostedServices.networkSupport.ByteBufUtils[spec.name](...args);
    }
    if (owner === 'net.minecraftforge.fml.common.StartupQuery' && spec.kind === 'invokestatic') {
      try {
        if (spec.name === 'confirm') return startupQuery.executeSync(String(args[0]), true);
        if (spec.name === 'notify') return startupQuery.executeSync(String(args[0]), false);
        if (spec.name === 'abort') return startupQuery.abort();
        if (spec.name === 'reset') return startupQuery.reset();
        if (spec.name === 'check') return !startupQuery.aborted;
      } catch (error) {
        if (error instanceof hostedServices.startupServices.AbortedException) {
          throw new JavaThrowable('net.minecraftforge.fml.common.StartupQuery$AbortedException', error.message);
        }
        throw new JavaThrowable('java.lang.IllegalStateException', error.message);
      }
    }
    if (owner === 'net.minecraftforge.fml.relauncher.FMLInjectionData' && spec.name === 'data' && injectionData) return injectionData;
    if (owner === FML_GUAVA_BUS && receiver?.$javaClass === FML_GUAVA_BUS &&
        ['register', 'unregister', 'post'].includes(spec.name)) return receiver[spec.name](...args);
    if (owner === accessTransformerType && spec.name === 'transform' && accessRules.has(receiver)) {
      const bytes = args[2]?.data ?? args[2];
      if (bytes == null) return null;
      const output = accessRules.get(receiver).transform(args[0], args[1], Uint8Array.from(bytes));
      return Array.from(output, byte => byte << 24 >> 24);
    }
    if (owner === 'net.minecraftforge.fluids.FluidEvent' && spec.kind === 'invokestatic' && spec.name === 'fireEvent' &&
        spec.desc === '(Lnet/minecraftforge/fluids/FluidEvent;)V') { bus.post(args[0]); return; }
    if (owner === 'org.lwjgl.input.Keyboard' && spec.kind === 'invokestatic' &&
        ['getEventCharacter', 'getEventKey', 'getEventKeyState', 'enableRepeatEvents', 'areRepeatEventsEnabled'].includes(spec.name)) {
      const native = client.call(owner, spec.name, args, undefined, spec.desc);
      if (native.called) return native.value;
    }
    if (owner === 'org.lwjgl.input.Mouse' && spec.kind === 'invokestatic' &&
        /^get(?:X|Y|Event(?:X|Y|DX|DY|DWheel|Button|ButtonState|Nanoseconds))$/.test(spec.name)) {
      const attempt = client.call(owner, spec.name, args, undefined, spec.desc);
      if (attempt.called) return attempt.value;
      throw miss(owner, spec.name, spec.desc, 'mouse event sampling');
    }
    const gameplayEnum = GAMEPLAY_EVENTS.enums[owner] || loaderApi.enums[owner] || capabilityEnums[owner];
    if (spec.kind === 'invokestatic') {
      if (owner === 'net.minecraftforge.fml.client.registry.RenderingRegistry' && ['registerEntityRenderingHandler', 'loadEntityRenderers'].includes(spec.name)) {
        return registrations.statics[owner].invoke(spec.name, spec.desc, args);
      }
      const methods = loaderApi.statics[owner] || capabilityStatics[owner] || REGEX.statics[owner];
      if (own(methods, spec.name)) return methods[spec.name](...args);
      if ([VERSION.PREFIX + 'VersionParser', VERSION.PREFIX + 'VersionRange'].includes(owner)) {
        const permitted = owner.endsWith('VersionParser') ? ['parseVersionReference', 'parseRange', 'satisfies'] :
          ['newRange', 'createFromVersion', 'createFromVersionSpec'];
        if (permitted.includes(spec.name)) return CLASSES[owner][spec.name](...args);
      }
    }
    if (owner === LOADER_TYPES.CONTEXT && spec.name === 'setModContainer' && receiver != null && typeof receiver.setModContainer !== 'function') return;
    if (owner === teleporter.OWNER && spec.name === 'placeEntity' && spec.desc === teleporter.PLACE &&
        (spec.kind === 'invokeinterface' || spec.kind === 'invokevirtual')) {
      if (receiver instanceof teleporter.HostedTeleporter) return receiver.placeEntity(...args);
      if (receiver != null && classAssignable(teleporter.OWNER, classOf(receiver).$class) && opts.teleporterHost?.placeEntity) {
        opts.teleporterHost.placeEntity(receiver, args[0], args[1], Math.fround(args[2]));
        return;
      }
    }
    if (owner === LOADER_TYPES.TELEPORTER && spec.name === 'isVanilla' && receiver != null && typeof receiver.isVanilla !== 'function') {
      return classOf(receiver).$class === 'net.minecraft.world.Teleporter';
    }
    if (gameplayEnum && spec.kind === 'invokestatic') {
      const descriptor = 'L' + owner.replace(/\./g, '/') + ';';
      if (spec.name === 'values' && spec.desc === '()[' + descriptor) return Object.values(gameplayEnum);
      if (spec.name === 'valueOf' && spec.desc === '(Ljava/lang/String;)' + descriptor) {
        if (args[0] == null) throw new JavaThrowable('java.lang.NullPointerException');
        if (!own(gameplayEnum, args[0])) throw new JavaThrowable('java.lang.IllegalArgumentException', String(args[0]));
        return gameplayEnum[args[0]];
      }
    }
    if (receiver instanceof Event && spec.kind === 'invokespecial' && spec.name === 'isCancelable' && spec.desc === '()Z') {
      const Parent = owner === GAMEPLAY_EVENTS.ROOT || GAMEPLAY_EVENTS.specs[owner] ? eventType(owner) : null;
      if (Parent) return Parent.prototype.isCancelable.call(receiver);
    }
    if (receiver instanceof Event && spec.kind !== 'invokestatic') {
      if (spec.name === 'setCanceled' && spec.desc === '(Z)V' && !receiver.isCancelable()) {
        throw new JavaThrowable('java.lang.UnsupportedOperationException', 'Event is not cancelable');
      }
      const result = 'Lnet/minecraftforge/fml/common/eventhandler/Event$Result;';
      if (spec.name === 'getResult' && spec.desc === '()' + result) return gameplayResults[receiver.getResult()];
      if (spec.name === 'setResult' && spec.desc === '(' + result + ')V') {
        Event.prototype.setResult.call(receiver, args[0]?.$enumName ?? args[0]);
        return;
      }
    }

    /* A mixin's handler runs with the *target object* as `this`, which is Mixin's
     * own semantics: its fields were merged into the target. Anything it does with
     * that object through the client has to reach the client's object, not this
     * port's view of it. */
    if (receiver && receiver.$clientTarget) receiver = receiver.$clientTarget;

    /* Mixin's callback objects: the only thing an injected handler can say back to
     * the method it was woven into. Handled by name so a jar's `ci.cancel()` is the
     * call the bytecode wrote, not a class it has to ship. */
    if (owner.indexOf('org.spongepowered.asm.mixin.injection.callback.') === 0) {
      if (receiver && typeof receiver[spec.name] === 'function') return receiver[spec.name](...args);
      throw miss(owner, spec.name, spec.desc, 'mixin callback');
    }

    if (receiver && spec.kind !== 'invokestatic') {
      const base = abstractCollections.get(receiver);
      if (base && (owner === 'java.lang.Object' || owner.startsWith('java.util.'))) {
        const method = abstractMethod(base, spec.name, spec.desc, receiver, args,
          call => jarModule ? jarModule.invokeFromHost(call) : invoke(call), isInstanceOf);
        if (method) return method();
      }
    }

    if (spec.kind !== 'invokestatic' && spec.name === 'getClass' && spec.desc === '()Ljava/lang/Class;') {
      if (receiver == null) throw new JavaThrowable('java.lang.NullPointerException');
      return classOf(receiver);
    }

    /* `java.lang.Thread`: the JVM's static surface. There is one thread here —
     * `currentThread()` names it, and `sleep`/`yield` do not block the only
     * thread the port has. */
    if (owner === 'java.lang.Thread' && spec.kind === 'invokestatic') {
      if (spec.name === 'currentThread' && spec.desc === '()Ljava/lang/Thread;') {
        currentThread ??= makeThread(null, 'main');
        return currentThread;
      }
      if (spec.name === 'sleep' && ['(J)V', '(JI)V'].includes(spec.desc)) return undefined;
      if (spec.name === 'yield' && spec.desc === '()V') return undefined;
      if (spec.name === 'interrupted' && spec.desc === '()Z') return false;
      if (spec.name === 'holdsLock' && spec.desc === '(Ljava/lang/Object;)Z') return false;
    }

    /* `System.getProperty`, answered from the table above */
    if (owner === 'java.lang.System') {
      if (spec.name === 'getProperty') {
        const key = String(args[0]);
        if (Object.prototype.hasOwnProperty.call(systemProperties, key)) return systemProperties[key];
        return args.length > 1 ? args[1] : null;
      }
      if (spec.name === 'setProperty') {
        const previous = Object.prototype.hasOwnProperty.call(systemProperties, String(args[0]))
          ? systemProperties[String(args[0])] : null;
        systemProperties[String(args[0])] = String(args[1]);
        return previous;
      }
      if (spec.name === 'clearProperty') { delete systemProperties[String(args[0])]; return null; }
      if (spec.name === 'getenv') {
        if (args.length === 0) return new JDK_COLLECTIONS.JavaMap();
        return null;
      }
      if (spec.name === 'getProperties') {
        const map = new JDK_COLLECTIONS.JavaMap();
        Object.keys(systemProperties).forEach(key => map.put(key, systemProperties[key]));
        return map;
      }
    }

    /* `java.lang.String`: the methods a JS string does not answer, or answers with
     * the wrong type (a `char` is a code unit here, not a one-character string) */
    if (typeof receiver === 'string' && spec.kind !== 'invokestatic'
      && own(JDK_COLLECTIONS.STRING_METHODS, spec.name)) {
      if (spec.name === 'replace' && spec.desc === '(CC)Ljava/lang/String;') {
        return JDK_COLLECTIONS.STRING_METHODS.replace(receiver, ...args.map(code => String.fromCharCode(code)));
      }
      return JDK_COLLECTIONS.STRING_METHODS[spec.name](receiver, ...args);
    }

    /* a boxed `Boolean`: a JS boolean, so `booleanValue()` has nothing to receive it */
    if (spec.kind !== 'invokestatic' && typeof receiver === 'boolean'
      && own(JDK_COLLECTIONS.BOOLEAN_METHODS, spec.name)) {
      return JDK_COLLECTIONS.BOOLEAN_METHODS[spec.name](receiver, ...args);
    }

    /* a boxed `Character`: a code unit like every other boxed primitive is a
     * number here, but its text and hash are the character, not the digits of
     * its code — `Character.valueOf('a').toString()` is "a" in java. Three shapes
     * reach here: a plain code (`Character.valueOf`), a `Number` marked `$char`
     * (fastutil's char keys), and the interpreter's tagged `{ $char, code }`. */
    const charUnit = value => {
      if (typeof value === 'number') return value & 0xffff;
      if (value instanceof Number) return Number(value) & 0xffff;
      if (value && value.$char === true && typeof value.code === 'number') return value.code & 0xffff;
      return null;
    };
    const charReceiver = spec.kind !== 'invokestatic' ? charUnit(receiver) : null;
    if (charReceiver !== null && owner === 'java.lang.Character') {
      if (spec.name === 'charValue' || spec.name === 'intValue') return charReceiver;
      if (spec.name === 'toString' && spec.desc === '()Ljava/lang/String;') return String.fromCharCode(charReceiver);
      if (spec.name === 'hashCode' && spec.desc === '()I') return charReceiver;
      if (spec.name === 'equals' && spec.desc === '(Ljava/lang/Object;)Z') {
        const other = charUnit(args[0]);
        return other !== null && other === charReceiver;
      }
      if (spec.name === 'compareTo' && spec.desc === '(Ljava/lang/Character;)I') {
        const other = charUnit(args[0]);
        return charReceiver - (other === null ? 0 : other);
      }
    }

    /* a boxed primitive: `((Short) entry).shortValue()` is arithmetic on a JS
     * number, and the declared owner (`Number`, `Integer`, `Character`) does not
     * change which conversion it is */
    if (spec.kind !== 'invokestatic' && (typeof receiver === 'number' || receiver instanceof Number)
      && own(JDK_COLLECTIONS.NUMBER_METHODS, spec.name)) {
      return JDK_COLLECTIONS.NUMBER_METHODS[spec.name](typeof receiver === 'number' ? receiver : Number(receiver), ...args);
    }

    /* a throwable the mod built or caught: its message and cause are data the mod
     * reads, and log4j prints them */
    if (receiver && (receiver instanceof JavaThrowable || receiver.$throwable)) {
      if (spec.name === 'getMessage' || spec.name === 'getLocalizedMessage') return receiver.$javaMessage ?? null;
      if (spec.name === 'getCause') return receiver.$cause || null;
      if (spec.name === 'initCause') { receiver.$cause = args[0] || null; return receiver; }
      if (spec.name === 'addSuppressed') return undefined;
      if (spec.name === 'getSuppressed') return [];
      if (spec.name === 'toString') return (receiver.$throwable || 'java.lang.Throwable') + (receiver.$javaMessage ? ': ' + receiver.$javaMessage : '');
      if (spec.name === 'printStackTrace') {
        if (classAssignable('net.minecraftforge.fml.common.EnhancedRuntimeException', receiver.$throwable)) {
          const trace = receiver.stack || receiver.message;
          if (!args[0]) log.error(trace);
          else if (typeof args[0].println === 'function') args[0].println(trace);
        }
        return undefined;
      }
      if (spec.name === 'getStackTrace') return [];
      if (spec.name === 'setStackTrace') return undefined;
      if (spec.name === 'fillInStackTrace') return receiver;
    }

    /* The `java.io` streams: `FileWriter.write`, `Reader.readLine` and the rest are
     * declared on the abstract class, and the object behind them is the stream this
     * session opened. Dispatch by the receiver's own shape. */
    if (receiver && (owner === 'java.io.Writer' || owner === 'java.io.Reader'
      || owner === 'java.lang.Appendable' || owner === 'java.lang.Readable'
      || owner === 'java.io.Closeable' || owner === 'java.io.Flushable'
      || owner === 'java.io.OutputStream' || owner === 'java.io.InputStream')
      && typeof receiver[spec.name] === 'function') {
      return receiver[spec.name](...args);
    }

    /* `java.lang.Enum`'s own methods: a jar enum's `name()`/`ordinal()` are
     * inherited from a class the jar does not ship. */
    if (owner === 'java.lang.Enum' && receiver) {
      let name = receiver.$enumName !== undefined ? receiver.$enumName
        : (receiver.$fields && receiver.$fields.get('name'));
      if (name === undefined && !receiver.constructor?.$meta && typeof receiver.name === 'string') name = receiver.name;
      let ordinal = receiver.$ordinal !== undefined ? receiver.$ordinal
        : (receiver.$fields && receiver.$fields.get('ordinal'));
      if (ordinal === undefined && typeof receiver.ordinal === 'number') ordinal = receiver.ordinal;
      if (spec.name === 'name') {
        if (name !== undefined || !receiver.constructor?.$meta) return name;
        const native = client.call(owner, spec.name, args, receiver, spec.desc);
        if (native.called) return native.value;
        const field = client.field(owner, receiver, 'name');
        if (field.found) return String(field.value);
      }
      if (spec.name === 'toString') return name;
      if (spec.name === 'ordinal') return Number(ordinal || 0);
      if (spec.name === 'compareTo') return Number(ordinal || 0) - Number((args[0] && (args[0].$ordinal !== undefined ? args[0].$ordinal : (args[0].$fields && args[0].$fields.get('ordinal')))) || 0);
      if (spec.name === 'equals') return receiver === args[0];
      if (spec.name === 'hashCode') return (typeof name === 'string' ? name.length : 0) + Number(ordinal || 0);
      if (spec.name === 'getDeclaringClass') {
        const declared = enumDeclaringName(receiver, name);
        return declared ? classToken(declared) : null;
      }
    }

    /* An array is a JS array here, and the only methods `[Lfoo;` has are Object's.
     * `clone` is the one mods call in practice: a defensive copy of a static table
     * before they sort or filter it. */
    if (Array.isArray(receiver) && (owner.charAt(0) === '[' || owner === 'java.lang.Object')) {
      if (spec.name === 'clone') return receiver.slice();
      if (spec.name === 'length' || spec.name === 'getLength') return receiver.length;
      if (spec.name === 'equals') return receiver === args[0];
      if (spec.name === 'hashCode') return objects.identity(receiver);
      if (spec.name === 'toString') return '[' + owner + '@' + receiver.length;
      throw miss(owner, spec.name, spec.desc, 'array method');
    }

    /* A bare JS array standing in for a java collection — a shim that returns
     * `[...keys]` where java returns a Set — still has to answer the collection
     * methods (`toArray`, `iterator`, `contains`, `stream`). Treat it as the view
     * of its elements rather than failing the call outright. */
    if (Array.isArray(receiver) && spec.kind !== 'invokestatic' &&
        ['java.util.Collection', 'java.util.List', 'java.util.Set', 'java.util.ArrayList',
         'java.util.AbstractCollection', 'java.util.AbstractList', 'java.util.AbstractSet',
         'java.lang.Iterable'].includes(owner)) {
      const isSet = /Set$/.test(owner);
      const view = isSet ? new JDK_COLLECTIONS.JavaSet(receiver.slice()) : new JavaList(receiver.slice());
      return invoke({ ...spec, receiver: view });
    }

    /* The event bus is the one call that has to understand a jar's objects: a
     * mod passes itself, and the bus wants JS functions with annotations. */
    if (receiver instanceof EventBus) {
      if (spec.name === 'register' && args[0] && args[0].$jar) {
        let shims = subscriberShims.get(receiver);
        if (!shims) subscriberShims.set(receiver, shims = new WeakMap());
        if (shims.has(args[0])) return;
        const shim = jarModule ? jarModule.handlersFor(args[0], eventType) : null;
        if (shim) {
          shim.$handlers.forEach(h => {
            const priority = (EventPriority && EventPriority[h.priority]) || EventPriority.NORMAL;
            shim[h.key].$subscribeEvent.priority = priority;
          });
          shims.set(args[0], shim);
          return receiver.register(shim);
        }
        return receiver.register(args[0]);
      }
      if (spec.name === 'unregister' && args[0] && args[0].$jar) {
        const shims = subscriberShims.get(receiver);
        const shim = shims && shims.get(args[0]);
        if (shim) shims.delete(args[0]);
        return receiver.unregister(shim || args[0]);
      }
    }

    /* a call on an object the jar allocated, named by an interface: the method is in
     * the object's class, not in the interface the call names. This is what makes a
     * jar's own lambda usable as a `java.util.function.Predicate`. */
    if ((spec.kind === 'invokevirtual' || spec.kind === 'invokeinterface') &&
        jarModule && receiver && receiver.$jar && typeof jarModule.findMethod === 'function') {
      const found = jarModule.findMethod(receiver.$jar, spec.name, spec.desc);
      if (found) return jarModule.invokeJar(receiver.$jar, spec.name, spec.desc, args, receiver);
    }

    if (spec.kind === 'invokestatic') {
      const forgeHelper = forgeHelpers.resolve(owner, spec.name, spec.desc, args);
      if (forgeHelper) return forgeHelper();
      const craftingFunction = craftingApi.resolve(owner, spec.name, spec.desc, args);
      if (craftingFunction) return craftingFunction();
      const objectFunction = objects.resolve(owner, spec.name, spec.desc);
      if (objectFunction) return objectFunction(...args);
    }
    const modelDefault = modelLoaders.defaults(owner, spec.name, spec.desc, receiver, args);
    if (modelDefault) return modelDefault();
    const reloadDefault = reloadApi.defaults(owner, spec.name, spec.desc, receiver, args, isInstanceOf);
    if (reloadDefault) return reloadDefault();
    if (receiver != null && typeof receiver[spec.name] !== 'function') {
      const inherited = ticketApi.defaults(owner, spec.name, spec.desc, receiver) ||
        configElements.defaults(owner, spec.name, spec.desc, receiver, isInstanceOf);
      if (inherited) return inherited();
    }
    const registryDefault = customRegistries.defaults(owner, spec.name, spec.desc, receiver, isInstanceOf);
    if (registryDefault) return registryDefault();
    const registryFunction = customRegistries.resolve(owner, spec.name, spec.desc, receiver, args);
    if (registryFunction) return registryFunction();
    if (owner === 'java.lang.Object' && receiver != null && (typeof receiver === 'object' || typeof receiver === 'function')) {
      if (spec.name === 'toString' && spec.desc === '()Ljava/lang/String;') {
        if (spec.kind !== 'invokespecial') {
          if (receiver.$controlString != null) {
            const format = client.call('net.minecraft.util.text.TextFormatting', 'toString', [], receiver, spec.desc);
            if (format.called && format.value != null) return format.value;
          }
          if (receiver.constructor?.$meta) {
            const native = client.call(owner, spec.name, args, receiver, spec.desc);
            if (native.called) return native.value;
          }
          if (typeof receiver.toString === 'function' && receiver.toString !== Object.prototype.toString) return receiver.toString();
        }
        return classOf(receiver).$class + '@' + (objects.identity(receiver) >>> 0).toString(16);
      }
      if (spec.name === 'equals' && spec.desc === '(Ljava/lang/Object;)Z') {
        if (typeof receiver.equals === 'function') return receiver.equals(args[0]);
        if (typeof receiver.$equals === 'function') return receiver.$equals(args[0]);
        return receiver === args[0];
      }
      if (spec.name === 'hashCode' && spec.desc === '()I') {
        if (typeof receiver.hashCode === 'function') return receiver.hashCode();
        if (typeof receiver.$hashCode === 'function') return receiver.$hashCode();
        return objects.identity(receiver);
      }
    }

    if (owner === 'java.lang.Class' && receiver?.$class && spec.kind !== 'invokestatic') {
      const self = receiver.$class.replace(/\//g, '.');
      if (spec.name === 'desiredAssertionStatus' && spec.desc === '()Z') return false; // JVM default: assertions disabled.
      const native = classResolver && classResolver(self)?.$meta;
      if (spec.name === 'cast' && spec.desc === '(Ljava/lang/Object;)Ljava/lang/Object;') {
        if (args[0] != null && !classAssignable(self, classOf(args[0]).$class) && !isInstanceOf(args[0], self)) {
          throw new JavaThrowable('java.lang.ClassCastException', self);
        }
        return args[0];
      }
      if (spec.name === 'isInstance' && spec.desc === '(Ljava/lang/Object;)Z') {
        return args[0] != null && (classAssignable(self, classOf(args[0]).$class) || isInstanceOf(args[0], self));
      }
      if (spec.name === 'isArray') return self.startsWith('[');
      if (spec.name === 'getComponentType') {
        if (!self.startsWith('[')) return null;
        const component = self.slice(1);
        return classToken(({ Z: 'boolean', B: 'byte', C: 'char', S: 'short', I: 'int', J: 'long', F: 'float', D: 'double' })[component]
          || component.replace(/^L(.*);$/, '$1'));
      }
      if (spec.name === 'isEnum' && spec.desc === '()Z') {
        if (native) return !!native.enum;
        const known = enumConstantsOf(self);
        if (known) return true;
      }
      if (spec.name === 'getEnumConstants' && (spec.desc === '()[Ljava/lang/Object;' || spec.desc === '()[Ljava/lang/Enum;')) {
        const values = enumConstantsOf(self);
        return values ? values.slice() : null;
      }
      if (native && spec.name === 'getSuperclass') return native.superclass?.$meta?.name ? classToken(native.superclass.$meta.name) : null;
      if (native && spec.name === 'getInterfaces') return (native.supertypes || []).filter(type => type !== native.superclass && type.$meta?.name)
        .map(type => classToken(type.$meta.name));
    }

    if (owner === 'java.lang.Class' && receiver?.$class && spec.kind !== 'invokestatic' &&
        (spec.name === 'asSubclass' && spec.desc === '(Ljava/lang/Class;)Ljava/lang/Class;' ||
         spec.name === 'isAssignableFrom' && spec.desc === '(Ljava/lang/Class;)Z')) {
      if (args[0] == null) throw new JavaThrowable('java.lang.NullPointerException');
      const self = receiver.$class.replace(/\//g, '.'), other = args[0].$class?.replace(/\//g, '.');
      if (spec.name === 'isAssignableFrom') return classAssignable(self, other);
      if (!classAssignable(other, self)) throw new JavaThrowable('java.lang.ClassCastException', self);
      return receiver;
    }

    /* Reflection over the jar's own classes, before the client's `java.lang.Class`
     * answers: a config class walking its own `getDeclaredFields()` is asking about
     * metadata only the class file has. */
    if (jarModule) {
      const reflected = jarReflection.invoke(spec);
      if (reflected.handled) return canonicalClassResult(reflected.value);
    }

    /* `java.lang.Class`, `java.lang.invoke`, `java.lang.reflect` and the one stream
     * shape a probe uses: the classes a jar can be told exist */
    if ((owner === 'java.lang.Class' || owner === 'java.lang.ClassLoader') && spec.name === 'getResourceAsStream'
        && spec.desc === '(Ljava/lang/String;)Ljava/io/InputStream;' && jarModule) {
      if (args[0] == null) throw new JavaThrowable('java.lang.NullPointerException');
      const name = String(args[0]);
      const binary = String(receiver?.$class ?? '');
      const base = owner === 'java.lang.Class' && !name.startsWith('/') ? binary.slice(0, binary.lastIndexOf('.') + 1).replace(/\./g, '/') : '';
      const key = base + (owner === 'java.lang.Class' ? name.replace(/^\//, '') : name);
      const bytes = jarModule.classes.files?.get(key);
      if (bytes instanceof Uint8Array) return byteStream(bytes);
    }
    if (javaLang.owns(owner)) {
      const answer = javaLang.invoke(spec);
      if (answer && answer.handled) return canonicalClassResult(answer.value);
    }

    if (owner === 'net.minecraftforge.fml.common.event.FMLInterModComms' && spec.kind === 'invokestatic') {
      if (spec.name === 'sendRuntimeMessage') {
        const prefix = '(Ljava/lang/Object;Ljava/lang/String;Ljava/lang/String;';
        const type = spec.desc.slice(prefix.length, -2);
        if (spec.desc === prefix + type + ')V' && Object.hasOwn(IMC_TYPES, type)) return imc.send(...args, type);
      }
      if (spec.name === 'fetchRuntimeMessages' && spec.desc === '(Ljava/lang/Object;)Lcom/google/common/collect/ImmutableList;') {
        return imc.fetch(args[0]);
      }
    }

    if (owner === 'net.minecraft.item.Item' && spec.kind !== 'invokestatic' &&
        spec.name === 'getCreatorModId' && spec.desc === '(Lnet/minecraft/item/ItemStack;)Ljava/lang/String;') {
      return forgeHelpers.creatorModId(args[0]);
    }
    if (spec.kind !== 'invokestatic' && receiver && ['getRegistryName', 'setRegistryName', 'getRegistryType'].includes(spec.name)) {
      const registry = nativeRegistryFor(receiver);
      if (registry) {
        const location = 'Lnet/minecraft/util/ResourceLocation;';
        const entry = 'Lnet/minecraftforge/registries/IForgeRegistryEntry;';
        const getName = () => registry.getKey(receiver) ?? assignedRegistryNames.get(receiver) ?? null;
        if (spec.name === 'getRegistryName' && spec.desc === '()' + location) return getName();
        if (spec.name === 'getRegistryType' && spec.desc === '()Ljava/lang/Class;') return classToken(registry.getRegistrySuperType().$class);
        if (spec.name === 'setRegistryName' && ['(' + location + ')' + entry, '(Ljava/lang/String;)' + entry,
            '(Ljava/lang/String;Ljava/lang/String;)' + entry].includes(spec.desc)) {
          if (args.some(arg => arg == null)) throw new JavaThrowable('java.lang.NullPointerException');
          if (getName() != null) throw new JavaThrowable('java.lang.IllegalStateException', 'Registry name is already set');
          const name = typeof args[0] === 'string' ? new MINECRAFT.ResourceLocation(...args) : args[0];
          assignedRegistryNames.set(receiver, name);
          return receiver;
        }
      }
    }

    if (spec.kind === 'invokestatic') {
      const method = gameRegistry.lookup(owner, spec.name, spec.desc);
      if (method) return method(...args);
    }
    if (owner === 'net.minecraft.item.Item' && spec.name === 'getItemBurnTime' && spec.desc === '(Lnet/minecraft/item/ItemStack;)I') {
      if (receiver == null) throw new JavaThrowable('java.lang.NullPointerException');
      return typeof receiver.getItemBurnTime === 'function' ? receiver.getItemBurnTime(args[0]) : -1;
    }

    if (owner === 'net.minecraftforge.fml.common.registry.GameRegistry' && spec.kind === 'invokestatic' &&
        spec.name === 'findRegistry' && spec.desc === '(Ljava/lang/Class;)Lnet/minecraftforge/registries/IForgeRegistry;') {
      if (args[0] == null) throw new JavaThrowable('java.lang.NullPointerException');
      return customRegistries.active.getRegistry(classToken(reflection.className(args[0])));
    }

    if (owner === BREWING_REGISTRY && spec.kind === 'invokestatic' && own(brewing.methods, spec.name)) {
      return brewing.methods[spec.name](...args);
    }

    const rarityType = 'net.minecraftforge.common.IRarity';
    const vanillaRarity = 'net.minecraft.item.EnumRarity';
    if (receiver && (owner === rarityType || owner === vanillaRarity) && classOf(receiver).$class === vanillaRarity) {
      if (spec.name === 'getColor' && spec.desc === '()Lnet/minecraft/util/text/TextFormatting;') return receiver.$rarityColor;
      if (spec.name === 'getName' && spec.desc === '()Ljava/lang/String;') return receiver.$rarityName;
    }
    if (receiver && spec.name === 'getForgeRarity') {
      if (owner === 'net.minecraft.item.Item' && spec.desc === '(Lnet/minecraft/item/ItemStack;)Lnet/minecraftforge/common/IRarity;') {
        return collectionCall(receiver, owner, 'func_77613_e', '(Lnet/minecraft/item/ItemStack;)Lnet/minecraft/item/EnumRarity;', args);
      }
      if (owner === oreStackOwner && spec.desc === '()Lnet/minecraftforge/common/IRarity;') {
        const item = stackCall(receiver, 'func_77973_b', '()Lnet/minecraft/item/Item;');
        return collectionCall(item, 'net.minecraft.item.Item', 'getForgeRarity',
          '(Lnet/minecraft/item/ItemStack;)Lnet/minecraftforge/common/IRarity;', [receiver]);
      }
    }
    const shareStack = 'Lnet/minecraft/item/ItemStack;', shareTag = 'Lnet/minecraft/nbt/NBTTagCompound;';
    if (owner === oreStackOwner && spec.kind === 'invokestatic' && spec.name === 'areItemStackShareTagsEqual' &&
        spec.desc === '(' + shareStack.repeat(2) + ')Z') {
      const [a,b] = args;
      const emptyA = !!stackCall(a,'func_190926_b','()Z'), emptyB = !!stackCall(b,'func_190926_b','()Z');
      if (emptyA || emptyB) return emptyA && emptyB;
      const tagOf = value => collectionCall(stackCall(value,'func_77973_b','()Lnet/minecraft/item/Item;'),
        'net.minecraft.item.Item','getNBTShareTag','(' + shareStack + ')' + shareTag,[value]);
      const x=tagOf(a), y=tagOf(b);
      return x === y || x != null && y != null && collectionCall(x,'java.lang.Object','equals','(Ljava/lang/Object;)Z',[y]);
    }
    if (receiver && owner === 'net.minecraft.item.Item') {
      if (spec.name === 'getNBTShareTag' && spec.desc === '(' + shareStack + ')' + shareTag) return stackCall(args[0],'func_77978_p','()' + shareTag);
      const stackDesc = 'Lnet/minecraft/item/ItemStack;';
      const enchantDesc = 'Lnet/minecraft/enchantment/Enchantment;';
      if (spec.name === 'isBookEnchantable' && spec.desc === '(' + stackDesc.repeat(2) + ')Z') return true;
      if (spec.name === 'getItemEnchantability' && spec.desc === '(' + stackDesc + ')I') {
        return collectionCall(receiver, owner, 'func_77619_b', '()I');
      }
      if (spec.name === 'canApplyAtEnchantingTable' && spec.desc === '(' + stackDesc + enchantDesc + ')Z') {
        const item = stackCall(args[0], 'func_77973_b', '()Lnet/minecraft/item/Item;');
        return collectionCall(args[1].$type3, 'net.minecraft.enchantment.EnumEnchantmentType', 'func_77557_a',
          '(Lnet/minecraft/item/Item;)Z', [item]);
      }
    }
    if (receiver && owner === 'net.minecraft.enchantment.Enchantment') {
      if (spec.name === 'isAllowedOnBooks' && spec.desc === '()Z') return true;
      if (spec.name === 'canApplyAtEnchantingTable' && spec.desc === '(Lnet/minecraft/item/ItemStack;)Z') {
        const item = stackCall(args[0], 'func_77973_b', '()Lnet/minecraft/item/Item;');
        return collectionCall(item, 'net.minecraft.item.Item', 'canApplyAtEnchantingTable',
          '(Lnet/minecraft/item/ItemStack;Lnet/minecraft/enchantment/Enchantment;)Z', [args[0], receiver]);
      }
    }
    if (receiver && owner === oreStackOwner && client.translate(spec.name) === 'isItemEnchantable' && spec.desc === '()Z') {
      if (stackCall(receiver, 'func_190926_b', '()Z')) return false;
      const item = stackCall(receiver, 'func_77973_b', '()Lnet/minecraft/item/Item;');
      return !!collectionCall(item, 'net.minecraft.item.Item', 'func_77616_k', '(Lnet/minecraft/item/ItemStack;)Z', [receiver]) &&
        !stackCall(receiver, 'func_77948_v', '()Z');
    }
    if (receiver && owner === 'net.minecraft.item.Item' && client.translate(spec.name) === 'isEnchantable' &&
        spec.desc === '(Lnet/minecraft/item/ItemStack;)Z') {
      const native = client.call(owner, spec.name, args, receiver, spec.desc);
      if (native.called) return native.value;
      if (classOf(receiver).$class === 'net.minecraft.item.ItemBook') return stackCall(args[0], 'func_190916_E', '()I') === 1;
      return collectionCall(receiver, owner, 'func_77639_j', '()I') === 1 &&
        !!collectionCall(receiver, owner, 'func_77645_m', '()Z');
    }
    if (owner === 'net.minecraft.block.BlockShulkerBox' && spec.kind === 'invokestatic') {
      const method = client.translate(spec.name);
      if ((method === 'getColoredItemStack' || spec.name === 'func_190953_b') && spec.desc === '(Lnet/minecraft/item/EnumDyeColor;)Lnet/minecraft/item/ItemStack;') {
        const block = collectionCall(undefined, owner, 'func_190952_a', '(Lnet/minecraft/item/EnumDyeColor;)Lnet/minecraft/block/Block;', args);
        return makeOreStack(block, 'Lnet/minecraft/block/Block;');
      }
      if ((method === 'getColorFromItem' || spec.name === 'func_190955_b') && spec.desc === '(Lnet/minecraft/item/Item;)Lnet/minecraft/item/EnumDyeColor;') {
        const block = collectionCall(undefined, 'net.minecraft.block.Block', 'func_149634_a', '(Lnet/minecraft/item/Item;)Lnet/minecraft/block/Block;', args);
        return collectionCall(undefined, owner, 'func_190954_c', '(Lnet/minecraft/block/Block;)Lnet/minecraft/item/EnumDyeColor;', [block]);
      }
    }

    if (owner === 'net.minecraftforge.oredict.DyeUtils' && spec.kind === 'invokestatic') {
      const colors = ['White', 'Orange', 'Magenta', 'LightBlue', 'Yellow', 'Lime', 'Pink', 'Gray',
        'LightGray', 'Cyan', 'Purple', 'Blue', 'Brown', 'Green', 'Red', 'Black'];
      const stack = args[0];
      let meta = -1;
      if (!stackCall(stack, 'func_190926_b', '()Z')) {
        for (const id of ores.getOreIDs(stack)) {
          const name = ores.getOreName(id);
          if (!name.startsWith('dye')) continue;
          meta = colors.indexOf(name.slice(3));
          if (meta !== -1) break;
        }
      }
      const damage = meta < 0 ? -1 : 15 - meta;
      const optional = (type, value) => ({ $javaClass: 'java.util.' + type, $optionalValue: value });
      switch (spec.name) {
        case 'isDye': return meta >= 0;
        case 'rawMetaFromStack': return meta;
        case 'rawDyeDamageFromStack': return damage;
        case 'metaFromStack': return optional('OptionalInt', meta < 0 ? null : meta);
        case 'dyeDamageFromStack': return optional('OptionalInt', damage < 0 ? null : damage);
        case 'colorFromStack': return optional('Optional', meta < 0 ? null : invoke({ kind: 'invokestatic',
          owner: 'net.minecraft.item.EnumDyeColor', name: 'byMetadata', desc: '(I)Lnet/minecraft/item/EnumDyeColor;', args: [meta] }));
      }
    }
    if (owner === 'java.util.Optional' && spec.kind === 'invokestatic') {
      if (spec.name === 'empty' && spec.desc === '()Ljava/util/Optional;') return makeOptional(null);
      if (['of', 'ofNullable'].includes(spec.name) && spec.desc === '(Ljava/lang/Object;)Ljava/util/Optional;') {
        if (spec.name === 'of' && args[0] == null) throw new JavaThrowable('java.lang.NullPointerException');
        return makeOptional(args[0] ?? null);
      }
    }
    if ((owner === 'java.util.Optional' || owner === 'java.util.OptionalInt') && receiver?.$javaClass === owner) {
      const value = receiver.$optionalValue;
      if (spec.name === 'isPresent') return value != null;
      if (spec.name === 'ifPresent') {
        if (value != null) collectionCall(args[0], 'java.util.function.' + (owner.endsWith('Int') ? 'IntConsumer' : 'Consumer'),
          'accept', owner.endsWith('Int') ? '(I)V' : '(Ljava/lang/Object;)V', [value]);
        return;
      }
      if (spec.name === 'orElse') return value ?? args[0];
      if (spec.name === (owner === 'java.util.Optional' ? 'get' : 'getAsInt')) {
        if (value == null) throw new JavaThrowable('java.util.NoSuchElementException', 'No value present');
        return value;
      }
    }

    if (owner === ORE_OWNER && spec.kind === 'invokestatic' && own(ores, spec.name)) {
      return spec.name === 'registerOre' ? ores.registerOre(args[0], args[1], spec.desc) : ores[spec.name](...args);
    }

    if (spec.kind === 'invokestatic' && spec.name === 'of' &&
        (pairs.classes[owner] || owner === pairs.PREFIX + 'Pair') &&
        spec.desc === '(Ljava/lang/Object;Ljava/lang/Object;)L' + owner.replace(/\./g, '/') + ';') {
      return pairs.make(owner, args);
    }

    if (spec.kind === 'invokestatic' && own(fluids.methods[owner], spec.name)) {
      return fluids.methods[owner][spec.name](...args);
    }

    if (receiver != null && spec.kind !== 'invokestatic' &&
        ((spec.name === 'hasCapability' && spec.desc === CAPABILITY_QUERY + 'Z') ||
         (spec.name === 'getCapability' && spec.desc === CAPABILITY_QUERY + 'Ljava/lang/Object;')) &&
        !receiver.$jar && typeof receiver[spec.name] !== 'function' && capabilityHost(receiver, owner)) {
      const dispatcher = attachCapabilities(receiver, owner);
      return dispatcher ? dispatcher[spec.name](...args) : spec.name === 'hasCapability' ? false : null;
    }

    if (owner === PROGRESS_OWNER && spec.kind === 'invokestatic') {
      if (spec.name === 'push' && ['(Ljava/lang/String;I)' + PROGRESS_BAR,
          '(Ljava/lang/String;IZ)' + PROGRESS_BAR].includes(spec.desc)) return progress.push(...args);
      if (spec.name === 'pop' && spec.desc === '(' + PROGRESS_BAR + ')V') return progress.pop(args[0]);
      if (spec.name === 'barIterator' && spec.desc === '()Ljava/util/Iterator;') return progress.barIterator();
    }

    if (owner === 'com.google.common.base.Stopwatch' && spec.kind === 'invokestatic' &&
        ['createStarted', 'createUnstarted'].includes(spec.name) && spec.desc === '()Lcom/google/common/base/Stopwatch;') {
      const watch = new Stopwatch();
      return spec.name === 'createStarted' ? watch.start() : watch;
    }

    if (owner === 'com.google.common.base.Preconditions' && spec.kind === 'invokestatic') {
      const method = precondition(spec.name, spec.desc);
      if (method) return method(...args);
    }

    if (owner === 'java.util.Collections' && spec.kind === 'invokestatic' &&
        spec.name === 'newSetFromMap' && spec.desc === '(Ljava/util/Map;)Ljava/util/Set;') {
      const map = args[0], object = 'Ljava/lang/Object;';
      if (map == null) throw new JavaThrowable('java.lang.NullPointerException');
      const call = (name, desc, ...args) => collectionCall(map, 'java.util.Map', name, desc, args);
      if (!call('isEmpty', '()Z')) throw new JavaThrowable('java.lang.IllegalArgumentException', 'Map is non-empty');
      const result = new JavaSet();
      result.set = {
        get size() { return call('size', '()I'); },
        has: value => call('containsKey', '(' + object + ')Z', value),
        add: value => call('put', '(' + object + object + ')' + object, value, true),
        delete(value) {
          if (!this.has(value)) return false;
          call('remove', '(' + object + ')' + object, value);
          return true;
        },
        clear: () => call('clear', '()V'),
        [Symbol.iterator]: () => collectionItems(call('keySet', '()Ljava/util/Set;'))
      };
      result.iterator = () => new JDK_COLLECTIONS.JavaIterator([...result.set], value => result.set.delete(value));
      return result;
    }

    if (owner === 'java.util.Collections' && spec.kind === 'invokestatic' && spec.name === 'unmodifiableMap' &&
        spec.desc === '(Ljava/util/Map;)Ljava/util/Map;') {
      if (args[0] == null) throw new JavaThrowable('java.lang.NullPointerException');
      const wrapper = {};
      readOnlyMaps.set(wrapper, args[0]);
      return wrapper;
    }
    const mapSource = receiver && readOnlyMaps.get(receiver);
    if (mapSource && spec.kind !== 'invokestatic') {
      const reject = () => { throw new JavaThrowable('java.lang.UnsupportedOperationException'); };
      if (mapMutators.has(spec.name)) return reject();
      if (['keySet', 'values', 'entrySet'].includes(spec.name)) {
        const project = () => {
          const items = [...collectionItems(collectionCall(mapSource, 'java.util.Map', spec.name, spec.desc))];
          if (spec.name === 'values') return new JDK_COLLECTIONS.ImmutableListView(items);
          return new JDK_COLLECTIONS.ImmutableSetView(spec.name === 'keySet' ? items : items.map(entry => ({
            getKey: () => collectionCall(entry, 'java.util.Map$Entry', 'getKey', '()Ljava/lang/Object;'),
            getValue: () => collectionCall(entry, 'java.util.Map$Entry', 'getValue', '()Ljava/lang/Object;'),
            setValue: reject
          })));
        };
        const view = {};
        readOnlyCollections.set(view, { project, type: spec.name === 'values' ? 'java.util.Collection' : 'java.util.Set' });
        return view;
      }
      return collectionCall(mapSource, owner, spec.name, spec.desc, args);
    }

    if (owner === 'java.util.Collections' && spec.kind === 'invokestatic' && own(collectionWrappers, spec.name)) {
      const type = 'java.util.' + collectionWrappers[spec.name];
      const typeDesc = 'L' + type.replace(/\./g, '/') + ';';
      if (spec.desc === '(' + typeDesc + ')' + typeDesc) {
        if (args[0] == null) throw new JavaThrowable('java.lang.NullPointerException');
        const view = {};
        readOnlyCollections.set(view, { source: args[0], type });
        return view;
      }
    }
    const readOnly = receiver && readOnlyCollections.get(receiver);
    if (readOnly && spec.kind !== 'invokestatic') {
      const reject = () => { throw new JavaThrowable('java.lang.UnsupportedOperationException'); };
      if (collectionMutators.has(spec.name)) return reject();
      const source = readOnly.project ? readOnly.project() : readOnly.source;
      if (spec.name === 'iterator' || spec.name === 'listIterator') {
        const cursor = collectionCall(source, owner, spec.name, spec.desc, args);
        const type = spec.name === 'iterator' ? 'java.util.Iterator' : 'java.util.ListIterator';
        const iterator = new JDK_COLLECTIONS.JavaIterator([]);
        iterator.hasNext = () => collectionCall(cursor, type, 'hasNext', '()Z');
        iterator.next = () => collectionCall(cursor, type, 'next', '()Ljava/lang/Object;');
        iterator.remove = iterator.set = iterator.add = reject;
        if (spec.name === 'listIterator') {
          for (const [name, desc] of [['hasPrevious', '()Z'], ['previous', '()Ljava/lang/Object;'], ['nextIndex', '()I'], ['previousIndex', '()I']]) {
            iterator[name] = () => collectionCall(cursor, type, name, desc);
          }
        }
        return iterator;
      }
      if (spec.name === 'subList' && spec.desc === '(II)Ljava/util/List;') {
        return invoke({ kind: 'invokestatic', owner: 'java.util.Collections', name: 'unmodifiableList',
          desc: '(Ljava/util/List;)Ljava/util/List;', args: [collectionCall(source, owner, spec.name, spec.desc, args)] });
      }
      if (!['stream', 'parallelStream', 'spliterator', 'forEach'].includes(spec.name)) {
        return collectionCall(source, owner, spec.name, spec.desc, args);
      }
    }

    if (spec.kind !== 'invokestatic') {
      const primitiveMapMethod = INT_MAPS.invoke(receiver, spec.name, spec.desc, args);
      if (primitiveMapMethod) return primitiveMapMethod();
    }
    if (owner === 'java.util.Comparator') {
      const comparatorFactory = comparators(spec.name, spec.desc, spec.kind === 'invokestatic');
      if (comparatorFactory) return comparatorFactory(receiver, ...args);
    }
    const fastutilMethod = spec.kind === 'invokestatic' ? FASTUTIL.statics(owner,spec.name,spec.desc,args) :
      FASTUTIL.invoke(receiver,spec.name,spec.desc,args,collectionItems);
    if (fastutilMethod) return fastutilMethod();
    if (receiver instanceof JavaSet && spec.kind !== 'invokestatic' &&
        spec.name === 'equals' && spec.desc === '(Ljava/lang/Object;)Z') {
      const other = args[0];
      if (receiver === other) return true;
      if (!isInstanceOf(other, 'java.util.Set') || receiver.size() !== collectionCall(other, 'java.util.Set', 'size', '()I')) return false;
      for (const value of collectionItems(other)) if (!receiver.contains(value)) return false;
      return true;
    }
    if (receiver instanceof JavaSet && receiver.constructor === JavaSet && spec.kind !== 'invokestatic' &&
        spec.name === 'addAll' && spec.desc === '(Ljava/util/Collection;)Z') {
      let changed = false;
      for (const value of collectionItems(args[0])) changed = receiver.add(value) || changed;
      return changed;
    }
    if (receiver instanceof JavaList && spec.kind !== 'invokestatic' &&
        spec.name === 'addAll' && spec.desc === '(Ljava/util/Collection;)Z') {
      const values = [...collectionItems(args[0])];
      if (!values.length) return false;
      return receiver.addAll(values);
    }
    if (receiver instanceof JavaList && spec.kind !== 'invokestatic' &&
        ['removeAll', 'retainAll'].includes(spec.name) && spec.desc === '(Ljava/util/Collection;)Z') {
      if (args[0] == null) throw new JavaThrowable('java.lang.NullPointerException');
      const keep = spec.name === 'retainAll';
      const values = receiver.items.filter(value =>
        !!collectionCall(args[0], 'java.util.Collection', 'contains', '(Ljava/lang/Object;)Z', [value]) === keep);
      const changed = values.length !== receiver.items.length;
      if (changed) {
        receiver.items.length = 0;
        for (const value of values) receiver.items.push(value);
      }
      return changed;
    }
    const defaultCollectionMethod = collectionDefaults({ ...spec, owner, receiver, args });
    if (defaultCollectionMethod) return defaultCollectionMethod();

    if (owner === HASH_BIMAP.TYPE && spec.kind === 'invokestatic' && spec.name === 'create') {
      const type = 'Lcom/google/common/collect/HashBiMap;';
      if (spec.desc === '()' + type || spec.desc === '(I)' + type) {
        if (args[0] < 0) throw new JavaThrowable('java.lang.IllegalArgumentException');
        return new HASH_BIMAP.HashBiMap();
      }
      if (spec.desc === '(Ljava/util/Map;)' + type) {
        const map = new HASH_BIMAP.HashBiMap();
        for (const entry of collectionItems(collectionCall(args[0], 'java.util.Map', 'entrySet', '()Ljava/util/Set;'))) {
          map.put(...['getKey','getValue'].map(name => collectionCall(entry, 'java.util.Map$Entry', name, '()Ljava/lang/Object;')));
        }
        return map;
      }
    }

    if (owner === HASH_TABLE.TYPE && spec.kind === 'invokestatic' && spec.name === 'create') {
      const type = 'Lcom/google/common/collect/HashBasedTable;';
      if (spec.desc === '()' + type || spec.desc === '(II)' + type) {
        if (args.some(n => n < 0)) throw new JavaThrowable('java.lang.IllegalArgumentException');
        return new HASH_TABLE.HashBasedTable();
      }
      if (spec.desc === '(Lcom/google/common/collect/Table;)' + type) {
        const table = new HASH_TABLE.HashBasedTable();
        for (const cell of collectionItems(collectionCall(args[0], 'com.google.common.collect.Table', 'cellSet', '()Ljava/util/Set;'))) {
          table.put(...['getRowKey','getColumnKey','getValue'].map(name => collectionCall(cell, TABLES.CELL, name, '()Ljava/lang/Object;')));
        }
        return table;
      }
    }

    if (owner === TABLES.TABLE || owner === TABLES.BUILDER) {
      const object = 'Ljava/lang/Object;';
      const table = 'Lcom/google/common/collect/Table;';
      const desc = 'Lcom/google/common/collect/ImmutableTable;';
      const builder = 'Lcom/google/common/collect/ImmutableTable$Builder;';
      const cell = 'Lcom/google/common/collect/Table$Cell;';
      const putCell = (target, entry) => target.put(...['getRowKey', 'getColumnKey', 'getValue'].map(name =>
        collectionCall(entry, TABLES.CELL, name, '()' + object)));
      const putTable = (target, source) => {
        if (source == null) throw new JavaThrowable('java.lang.NullPointerException');
        for (const entry of collectionItems(collectionCall(source, 'com.google.common.collect.Table', 'cellSet', '()Ljava/util/Set;'))) putCell(target, entry);
        return target;
      };
      if (spec.kind === 'invokestatic' && owner === TABLES.TABLE) {
        if (spec.name === 'builder' && spec.desc === '()' + builder) return new TABLES.Builder();
        if (spec.name === 'of' && ['()' + desc, '(' + object.repeat(3) + ')' + desc].includes(spec.desc)) {
          const fresh = new TABLES.Builder();
          return (args.length ? fresh.put(...args) : fresh).build();
        }
        if (spec.name === 'copyOf' && spec.desc === '(' + table + ')' + desc) {
          return args[0] instanceof TABLES.ImmutableTable ? args[0] : putTable(new TABLES.Builder(), args[0]).build();
        }
      }
      if (receiver instanceof TABLES.Builder) {
        if (spec.name === 'put' && spec.desc === '(' + cell + ')' + builder) return putCell(receiver, args[0]);
        if (spec.name === 'putAll' && spec.desc === '(' + table + ')' + builder) return putTable(receiver, args[0]);
        if (['orderRowsBy', 'orderColumnsBy'].includes(spec.name) && spec.desc === '(Ljava/util/Comparator;)' + builder) {
          if (args[0] == null) throw new JavaThrowable('java.lang.NullPointerException');
          receiver[spec.name === 'orderRowsBy' ? 'rowCompare' : 'columnCompare'] = (a, b) =>
            collectionCall(args[0], 'java.util.Comparator', 'compare', '(' + object.repeat(2) + ')I', [a, b]);
          return receiver;
        }
      }
    }

    const immutableMap = 'com.google.common.collect.ImmutableMap';
    const immutableMapDesc = 'Lcom/google/common/collect/ImmutableMap;';
    const mapBuilderDesc = 'Lcom/google/common/collect/ImmutableMap$Builder;';
    if (owner === immutableMap || owner === immutableMap + '$Builder') {
      const addEntries = (builder, source, isMap) => {
        if (source == null) throw new JavaThrowable('java.lang.NullPointerException');
        if (isMap) source = collectionCall(source, 'java.util.Map', 'entrySet', '()Ljava/util/Set;');
        for (const entry of collectionItems(source)) builder.put(...mapPair(entry));
        return builder;
      };
      if (owner === immutableMap && spec.kind === 'invokestatic' && spec.name === 'copyOf' &&
          ['(Ljava/util/Map;)', '(Ljava/lang/Iterable;)'].some(prefix => spec.desc === prefix + immutableMapDesc)) {
        return addEntries(JDK_COLLECTIONS.GUAVA_STATIC_METHODS[owner].builder(), args[0], spec.desc.startsWith('(Ljava/util/Map;')).build();
      }
      if (owner.endsWith('$Builder') && receiver && spec.kind !== 'invokestatic') {
        if (spec.name === 'putAll' && ['(Ljava/util/Map;)', '(Ljava/lang/Iterable;)'].some(prefix => spec.desc === prefix + mapBuilderDesc)) {
          return addEntries(receiver, args[0], spec.desc.startsWith('(Ljava/util/Map;'));
        }
        if (spec.name === 'put' && spec.desc === '(Ljava/util/Map$Entry;)' + mapBuilderDesc) return receiver.put(...mapPair(args[0]));
        if (spec.name === 'orderEntriesByValue' && spec.desc === '(Ljava/util/Comparator;)' + mapBuilderDesc) {
          if (args[0] == null) throw new JavaThrowable('java.lang.NullPointerException');
          return receiver.orderEntriesByValue((a, b) => collectionCall(args[0], 'java.util.Comparator', 'compare', '(Ljava/lang/Object;Ljava/lang/Object;)I', [a, b]));
        }
      }
    }

    if (/^com\.google\.common\.collect\.(?:(?:ArrayList|Immutable(?:List|Set)?|List|Set)?Multimap)(?:\$Builder)?$/.test(owner)) {
      const multimap = 'Lcom/google/common/collect/Multimap;';
      const call = (target, type, name, desc, args = []) =>
        invoke({ kind: 'invokeinterface', owner: type, name, desc, receiver: target, args });
      const items = function* (values) {
        if (values == null) throw new JavaThrowable('java.lang.NullPointerException');
        const it = call(values, 'java.lang.Iterable', 'iterator', '()Ljava/util/Iterator;');
        while (call(it, 'java.util.Iterator', 'hasNext', '()Z')) {
          yield call(it, 'java.util.Iterator', 'next', '()Ljava/lang/Object;');
        }
      };
      const entries = source => {
        if (source == null) throw new JavaThrowable('java.lang.NullPointerException');
        return [...items(call(source, 'com.google.common.collect.Multimap', 'entries', '()Ljava/util/Collection;'))].map(entry =>
          ['getKey', 'getValue'].map(name => call(entry, 'java.util.Map$Entry', name, '()Ljava/lang/Object;')));
      };
      const factory = JDK_COLLECTIONS.GUAVA_STATIC_METHODS[owner];
      const resultType = 'L' + owner.replace(/\./g, '/') + ';';
      if (spec.kind === 'invokestatic' && factory?.builder && spec.name === 'copyOf' && spec.desc === '(' + multimap + ')' + resultType) {
        const builder = factory.builder();
        for (const [key, value] of entries(args[0])) builder.put(key, value);
        return builder.build();
      }
      if (spec.kind === 'invokestatic' && owner === 'com.google.common.collect.ArrayListMultimap' &&
          spec.name === 'create' && spec.desc === '(' + multimap + ')' + resultType) {
        const result = factory.create();
        for (const [key, value] of entries(args[0])) result.put(key, value);
        return result;
      }
      if (receiver?.putValues && spec.kind !== 'invokestatic') {
        if (spec.name === 'putAll' && spec.desc.startsWith('(' + multimap + ')')) {
          let changed = false;
          for (const [key, value] of entries(args[0])) changed = !!receiver.put(key, value) || changed;
          return owner.endsWith('$Builder') ? receiver : changed;
        }
        if (spec.name === 'putAll' && spec.desc.startsWith('(Ljava/lang/Object;Ljava/lang/Iterable;)')) {
          return receiver.putValues(args[0], items(args[1]));
        }
        if (spec.name === 'putAll' && owner.endsWith('$Builder') && spec.desc.startsWith('(Ljava/lang/Object;[Ljava/lang/Object;)')) {
          if (args[1] == null) throw new JavaThrowable('java.lang.NullPointerException');
          return receiver.putValues(args[0], args[1].data ?? args[1]);
        }
        if (spec.name === 'replaceValues' && spec.desc.startsWith('(Ljava/lang/Object;Ljava/lang/Iterable;)') && receiver.replaceValues) {
          return receiver.replaceValues(args[0], items(args[1]));
        }
      }
    }

    if (owner.startsWith(IMMUTABLE.PREFIX)) {
      const type = owner.slice(IMMUTABLE.PREFIX.length);
      const arrayValues = value => Array.from(IMMUTABLE.nonNull(value).data || value);
      const iteratorValues = function* (cursor) {
        IMMUTABLE.nonNull(cursor);
        while (collectionCall(cursor, 'java.util.Iterator', 'hasNext', '()Z')) {
          yield collectionCall(cursor, 'java.util.Iterator', 'next', '()Ljava/lang/Object;');
        }
      };
      if (spec.kind === 'invokestatic' && ['List', 'Set'].includes(type)) {
        const builder = new IMMUTABLE.Builder(type);
        if (spec.name === 'builder') return builder;
        if (spec.name === 'of') {
          const values = spec.desc.includes('[Ljava/lang/Object;)') ? args.slice(0, -1).concat(arrayValues(args.at(-1))) : args;
          return builder.addAll(values).build();
        }
        if (spec.name === 'copyOf') {
          const param = spec.desc.slice(1, spec.desc.indexOf(')'));
          if (param === 'Ljava/util/Iterator;') return builder.addAll(iteratorValues(args[0])).build();
          if (param === '[Ljava/lang/Object;') return builder.addAll(arrayValues(args[0])).build();
          if (['Ljava/lang/Iterable;', 'Ljava/util/Collection;'].includes(param)) {
            return builder.addAll(collectionItems(args[0])).build();
          }
        }
      }
      if (receiver instanceof IMMUTABLE.Builder && spec.kind !== 'invokestatic') {
        if (spec.name === 'add' && spec.desc.startsWith('([Ljava/lang/Object;)')) return receiver.addAll(arrayValues(args[0]));
        if (spec.name === 'addAll' && spec.desc.startsWith('(Ljava/util/Iterator;)')) return receiver.addAll(iteratorValues(args[0]));
        if (spec.name === 'addAll' && spec.desc.startsWith('(Ljava/lang/Iterable;)')) return receiver.addAll(collectionItems(args[0]));
      }
    }

    if (owner === 'java.util.Collections' && spec.kind === 'invokestatic' && spec.name === 'addAll' &&
        spec.desc === '(Ljava/util/Collection;[Ljava/lang/Object;)Z') {
      const [target, array] = args;
      if (target == null || array == null) throw new JavaThrowable('java.lang.NullPointerException');
      let changed = false;
      for (const value of array.data || array) {
        changed = !!invoke({ kind: 'invokeinterface', owner: 'java.util.Collection', name: 'add',
          desc: '(Ljava/lang/Object;)Z', receiver: target, args: [value] }) || changed;
      }
      return changed;
    }

    if (owner === 'java.util.EnumSet' && spec.kind === 'invokestatic' &&
        ['allOf', 'noneOf'].includes(spec.name) && spec.desc === '(Ljava/lang/Class;)Ljava/util/EnumSet;') {
      if (args[0] == null) throw new JavaThrowable('java.lang.NullPointerException');
      const type = args[0].$class;
      const model = jarModule && jarModule.classes.get(type);
      let universe;
      if (model && (model.access & 0x4000)) {
        const host = jarModule.host();
        universe = model.fields.filter(field => (field.access & 0x4000) !== 0)
          .map(field => host.getStatic(type, field.name, field.desc));
      } else if (GAMEPLAY_EVENTS.enums[type] || ENUMS[type]) universe = Object.values(GAMEPLAY_EVENTS.enums[type] || ENUMS[type]);
      else if (nativeEnumValues) universe = nativeEnumValues(type);
      if (!universe) throw new JavaThrowable('java.lang.ClassCastException', 'EnumSet element class is not a supported enum');
      return new JDK_COLLECTIONS.JavaEnumSet(universe, spec.name === 'allOf' ? universe : []);
    }

    if (owner === 'java.util.Arrays' && spec.kind === 'invokestatic') {
      const method = arrayMethod(spec.name, spec.desc);
      if (method) return method(...args);
    }

    /* `Arrays.stream` a jar calls with its own array type (`String[]` for a
     * blacklist split), not only `Object[]` — the stream reads `.data` either way. */
    if (owner === 'java.util.Arrays' && spec.kind === 'invokestatic' && spec.name === 'stream' &&
        spec.desc.startsWith('([') && spec.desc.endsWith(')Ljava/util/stream/Stream;')) return javaLang.streamOf(args[0]);
    if (owner === 'java.util.stream.Collectors' && spec.kind === 'invokestatic' && spec.name === 'toList' &&
        spec.desc === '()Ljava/util/stream/Collector;') return { $collect: items => new JavaList([...items]) };
    if (owner === 'java.util.stream.Collectors' && spec.kind === 'invokestatic' && spec.desc.endsWith(')Ljava/util/stream/Collector;')) {
      if (spec.name === 'toSet' && spec.desc.startsWith('()')) return { $collect: items => new JavaSet(items) };
      if (spec.name === 'joining' && spec.desc.startsWith('(Ljava/lang/CharSequence;)')) {
        if (args[0] == null) throw new JavaThrowable('java.lang.NullPointerException');
        return { $collect: items => Array.from(items,String).join(String(args[0])) };
      }
    }
    if (receiver != null && spec.kind !== 'invokestatic' &&
        ['java.util.Collection', 'java.util.List', 'java.util.Set', 'java.util.ArrayList', 'net.minecraft.util.NonNullList'].includes(owner) &&
        spec.name === 'stream' && spec.desc === '()Ljava/util/stream/Stream;') {
      return javaLang.streamOf(function* () {
        const iterator = invoke({ kind: 'invokeinterface', owner, name: 'iterator',
          desc: '()Ljava/util/Iterator;', receiver });
        const step = (name, desc) => invoke({ kind: 'invokeinterface', owner: 'java.util.Iterator', name, desc, receiver: iterator });
        while (step('hasNext', '()Z')) yield step('next', '()Ljava/lang/Object;');
      });
    }
    if ((owner === 'java.util.List' || owner === 'java.util.Collection') && spec.kind !== 'invokestatic' &&
        spec.name === 'clear' && spec.desc === '()V' && typeof receiver?.$add === 'function' && typeof receiver.clear !== 'function') {
      const native = client.call('java.util.List', 'clear', args, receiver, spec.desc);
      if (native.called) return native.value;
    }
    if ((owner === 'java.util.List' || owner === 'java.util.Collection') && spec.kind !== 'invokestatic' &&
        spec.name === 'add' && spec.desc === '(Ljava/lang/Object;)Z' && typeof receiver?.$add === 'function') {
      const native = client.call('java.util.List', 'add', args, receiver, spec.desc);
      if (native.called) return native.value;
    }
    if (owner === 'java.util.List' && spec.kind !== 'invokestatic' && spec.name === 'get' &&
        spec.desc === '(I)Ljava/lang/Object;' && typeof receiver?.$get2 === 'function') {
      const native = client.call(owner,spec.name,args,receiver,spec.desc);
      if (native.called) return native.value;
    }
    if (receiver instanceof JavaList && spec.kind !== 'invokestatic') {
      if (spec.name === 'add' && spec.desc === '(ILjava/lang/Object;)V') return receiver.addAt(...args);
      if (spec.name === 'remove' && spec.desc === '(I)Ljava/lang/Object;') return receiver.removeAt(args[0]);
    }
    /* The native list a tooltip, an inventory or a recipe hands a jar: the rest of
     * List's surface, answered on the client's own object the way add/get/clear
     * already are. The `$size` marker keeps hosted lists on their own path. */
    if (spec.kind !== 'invokestatic' && receiver && typeof receiver.$size === 'function' &&
        (owner === 'java.util.List' || owner === 'java.util.Collection')) {
      const desc = spec.desc;
      if (spec.name === 'size' && desc === '()I') return receiver.$size();
      if (spec.name === 'isEmpty' && desc === '()Z') {
        return !!(typeof receiver.$isEmpty === 'function' ? receiver.$isEmpty() : receiver.$size() === 0);
      }
      if (spec.name === 'set' && desc === '(ILjava/lang/Object;)Ljava/lang/Object;' && typeof receiver.$set === 'function') {
        return receiver.$set(args[0], args[1]);
      }
      if (spec.name === 'indexOf' && desc === '(Ljava/lang/Object;)I' && typeof receiver.$get2 === 'function') {
        return nativeListIndexOf(receiver, args[0]);
      }
      if (spec.name === 'contains' && desc === '(Ljava/lang/Object;)Z' && typeof receiver.$get2 === 'function') {
        return nativeListIndexOf(receiver, args[0]) >= 0;
      }
      if (spec.name === 'remove' && desc === '(I)Ljava/lang/Object;' && typeof receiver.$remove0 === 'function') {
        return receiver.$remove0(args[0]);
      }
      if (spec.name === 'remove' && desc === '(Ljava/lang/Object;)Z' && typeof receiver.$remove0 === 'function') {
        const at = typeof receiver.$get2 === 'function' ? nativeListIndexOf(receiver, args[0]) : -1;
        if (at < 0) return false;
        receiver.$remove0(at);
        return true;
      }
      if (spec.name === 'add' && desc === '(ILjava/lang/Object;)V' && typeof receiver.$add3 === 'function') {
        receiver.$add3(args[0], args[1]);
        return undefined;
      }
    }

    /* Forge's keybind registry, in every spelling a 1.12.2-era jar may have been
     * compiled against. The object handed in is the mod's own `KeyBinding`, which
     * this port built, so registering it is bookkeeping plus the tick that makes
     * `isPressed()` an edge rather than a held key. */
    if (keybinds.isRegistry(owner) && spec.name === 'registerKeyBinding') {
      keybinds.register(args[0], owner);
      return args[0];
    }

    /* `java.nio.file.Files`: the static half of the file API a mod configures itself
     * through. The tree behind it is this session's, so `exists` is a true answer. */
    if (owner === 'java.nio.file.Files') {
      const entry = files.Files[spec.name];
      if (typeof entry === 'function') return entry(...args);
      throw miss(owner, spec.name, spec.desc, 'Files method');
    }
    /* which side are we on: a mod asks before it builds anything client-only */
    /* `Paths.get(...)`: how a mod names a path when it has the string parts */
    if (owner === 'java.nio.file.Paths' && (spec.name === 'get' || spec.name === 'of')) {
      const parts = [args[0]].concat(Array.isArray(args[1]) ? args[1] : []);
      return files.makePath(parts.map(p => (p === undefined || p === null ? '' : String(p))).join('/'));
    }
    if (owner === 'java.io.File' && spec.name === 'separator') return '/';
    if (owner === 'java.nio.file.FileSystems' && spec.name === 'getDefault') return files.fileSystem;


    if (owner === 'net.minecraftforge.fml.relauncher.FMLLaunchHandler'
      && (spec.name === 'side' || spec.name === 'getSide')) {
      return physicalSide;
    }

    if (physicalSide === SIDE.CLIENT && spec.name === 'registerCommand' &&
        (owner === 'net.minecraftforge.client.ClientCommandHandler' || spec.receiver === commandSingleton)) return registerClientCommand(args[0]);
    if (physicalSide === SIDE.CLIENT && receiver && owner.startsWith('net.minecraft.') &&
        spec.desc?.includes('Lnet/minecraftforge/client/IRenderHandler;')) {
      const method = providerRenderMethod.exec(spec.name);
      if (method) {
        const kind = method[2];
        let registered = dimensionRenderers.get(receiver);
        if (method[1] === 'get') return registered?.[kind] ?? null;
        if (!registered) dimensionRenderers.set(receiver, registered = Object.create(null));
        if (args[0] == null) delete registered[kind];
        else registered[kind] = args[0];
        return;
      }
    }
    if (physicalSide === SIDE.CLIENT && owner === 'net.minecraftforge.client.MinecraftForgeClient') {
      if (['getRenderPass', 'getRenderLayer', 'reserveStencilBit', 'releaseStencilBit', 'clearRenderCache'].includes(spec.name)) return forgeClient[spec.name](...args);
    }
    if (physicalSide === SIDE.CLIENT && owner === 'net.minecraftforge.client.ForgeHooksClient' && spec.kind === 'invokestatic') {
      const signatures = { setRenderLayer:'(Lnet/minecraft/util/BlockRenderLayer;)V', setRenderPass:'(I)V',
        fixDomain:'(Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;',
        dispatchRenderLast:'(Lnet/minecraft/client/renderer/RenderGlobal;F)V', getOffsetFOV:'(Lnet/minecraft/entity/player/EntityPlayer;F)F' };
      if (own(signatures,spec.name) && signatures[spec.name] === spec.desc) return clientHooks[spec.name](...args);
    }
    if (owner === 'net.minecraftforge.fml.common.Loader') {
      if (spec.name === 'isModLoaded') return loadedMods.has(String(args[0] || '').toLowerCase());
      if (spec.name === 'isModActive') return loadedMods.has(String(args[0] || '').toLowerCase());
      if (spec.name === 'instance') return loaderStub;
    }

    if (owner === 'net.minecraftforge.fml.relauncher.Side' && spec.name === 'values') {
      return [SIDE.CLIENT, SIDE.SERVER];
    }

    if (owner === 'net.minecraftforge.fml.client.FMLClientHandler' && spec.name === 'instance' && spec.kind === 'invokestatic') {
      return fmlClientHandler;
    }

    if (owner === 'net.minecraftforge.fml.common.FMLCommonHandler') {
      if (spec.name === 'instance') return fmlStub;
    }

    if (owner === 'net.minecraftforge.fml.common.FMLCommonHandler' && typeof fmlStub[spec.name] === 'function' &&
        spec.name !== 'constructor' && spec.name !== 'tick') {
      return fmlStub[spec.name](...args);
    }
    if (sidedHandler && owner === 'net.minecraftforge.fml.common.FMLCommonHandler' && SIDED_COMMON_METHODS.has(spec.name)) {
      return sidedHandler[spec.name === 'getMinecraftServerInstance' ? 'server' : spec.name](...args);
    }

    /* LWJGL's input: `Keyboard.isKeyDown(int)`, which the client keeps in its own
     * platform input state under another name */
    if (owner === 'org.lwjgl.input.Keyboard' && spec.name === 'isKeyDown' && keys) {
      const down = keys(args[0] | 0);
      if (down !== null && down !== undefined) return down ? 1 : 0;
    }

    /* A pruned client method, before anything asks the object for it: the build
     * may still have the *other* overload under the same name, and picking that
     * one is worse than not answering (it would bind the wrong object). */
    if (spec.kind !== 'invokestatic' && receiver && receiver.constructor && receiver.constructor.$meta) {
      const shim = shims.get(owner, client.translate(spec.name));
      if (shim) return shim(spec);
    }

    /* Forge's reflection helper, and a Field/Method receiver */
    if (owner === 'net.minecraftforge.fml.common.ObfuscationReflectionHelper' && spec.kind === 'invokestatic') {
      const [type, instance, value, name] = args;
      const names = v => (v?.data ?? (Array.isArray(v) ? v : [v])).map(n => client.translate(n));
      if (spec.name === 'remapFieldNames') return names(instance);
      if (spec.name === 'findField') return reflection.helper(spec, [type, names(instance)]);
      if (spec.name === 'findConstructor') return javaLang.invoke({ owner: 'java.lang.Class', name: 'getConstructor', kind: 'invokevirtual', receiver: type, args: [instance?.data ?? instance] }).value;
      if (spec.name === 'getPrivateValue' && typeof value !== 'number') return reflection.helper(spec, [instance, names(value)]);
      if (spec.name === 'setPrivateValue' && typeof name !== 'number') return reflection.helper(spec, [instance, names(name), value]);
    }
    if (owner === 'net.minecraftforge.fml.relauncher.ReflectionHelper') {
      const helped = reflection.helper(spec, args);
      if (helped && helped.handled !== false) return helped;
    }
    if (receiver?.$reflection === 'constructor' && spec.name === 'newInstance') {
      return instantiateClass(receiver.owner, receiver.desc, args[0]?.data ?? args[0] ?? []);
    }
    const reflected = reflection.reflective(spec, receiver, args);
    if (reflected.handled) return canonicalClassResult(reflected.value);

    if ((owner === 'java.lang.StringBuilder' || owner === 'java.lang.StringBuffer') &&
        spec.name === 'append' && spec.desc.startsWith('(Ljava/lang/Object;)') && receiver?.$chars &&
        args[0]?.$controlString != null) {
      const format = client.call('net.minecraft.util.text.TextFormatting', 'toString', [], args[0], '()Ljava/lang/String;');
      if (format.called && format.value != null) return receiver.append(format.value);
    }

    if (owner === 'net.minecraft.client.gui.GuiTextField' && receiver &&
        ['getText', 'setText'].includes(client.translate(spec.name)) && client.has(owner, spec.name)) {
      return client.call(owner, spec.name, args, receiver, spec.desc).value;
    }

    // TeaVM's virtual font methods take a Java String, not the interpreter's JS string.
    if (owner === 'net.minecraft.client.gui.FontRenderer' && typeof receiver?.$drawString === 'function' &&
        spec.desc.startsWith('(Ljava/lang/String;') && ['drawString', 'drawStringWithShadow', 'getStringWidth'].includes(client.translate(spec.name))) {
      const native = client.call(owner, spec.name, args, receiver, spec.desc);
      if (native.called) return native.value;
    }

    // A superclass call must not hit a virtual override installed on its receiver.
    if (spec.kind === 'invokespecial' && receiver && owner.startsWith('net.minecraft.')) {
      const base = client.call(owner, spec.name, args, receiver, spec.desc);
      if (base.called) return base.value;
    }

    /* anything with a JS method of that name: Forge's own objects, and the
     * lifecycle event we just handed the mod. Argument count is not checked
     * because Java overloads are erased here. */
    if (receiver && typeof receiver[spec.name] === 'function') {
      return receiver[spec.name](...charArgs(receiver, spec.desc, args));
    }

    /* the same object, named the way Forge names it: a mod calls `func_78326_a`
     * and the thing that answers is a model built in MCP terms
     * (`getScaledWidth`). Forge's own events need no translation; anything
     * carrying client data does.
     *
     * This is for objects that *carry* their methods — Forge's own models, and
     * test doubles. The client does not: its instance methods are scope functions
     * taking `$this` as their first parameter, so those go through
     * `client.call`, which hands the receiver over. A `$`-named method on the
     * object is therefore neither the real shape nor evidence about it. */
    if (receiver) {
      const deobf = client.translate(spec.name);
      const candidates = deobf === spec.name ? [deobf] : [deobf, spec.name];
      for (const name of candidates) {
        if (typeof receiver[name] === 'function') return receiver[name](...args);
        if (typeof receiver['$' + name] === 'function') return receiver['$' + name](...args);
      }
    }

    /* Forge's EntityPlayer.openGui (EntityPlayer.java.patch: one line to
     * FMLNetworkHandler.openGui). It lands here, after the JS-method checks,
     * so FakePlayer's no-op openGui(){} stub still answers first; a payload
     * player has no openGui of its own — the method is Forge's, not vanilla's.
     * The descriptor is Forge's exact openGui(Object, int, World, int, int, int). */
    if (spec.kind !== 'invokestatic' && spec.name === 'openGui' &&
        spec.desc === '(Ljava/lang/Object;ILnet/minecraft/world/World;III)V' && receiver != null) {
      return guiOpen(receiver, args[0], args[1] | 0, args[2], args[3] | 0, args[4] | 0, args[5] | 0);
    }

    if (owner === 'net.minecraft.item.Item' && receiver && spec.name === 'getFontRenderer' &&
        spec.desc === '(Lnet/minecraft/item/ItemStack;)Lnet/minecraft/client/gui/FontRenderer;') return null;
    if (items.invokeDefault(owner, spec.name, spec.desc, receiver)) return true;
    // Vanilla TeaVM ItemStacks have no Forge capability providers. A jar/native
    // override above wins; otherwise two unextended stacks are compatible.
    if (owner === 'net.minecraft.item.ItemStack' && spec.name === 'areCapsCompatible' &&
        spec.desc === '(Lnet/minecraft/item/ItemStack;)Z' && receiver != null) return true;
    if (owner === 'net.minecraft.item.Item' && spec.name === 'isValidArmor' && receiver != null &&
        spec.desc === '(Lnet/minecraft/item/ItemStack;Lnet/minecraft/inventory/EntityEquipmentSlot;Lnet/minecraft/entity/EntityLivingBase;)Z') {
      return collectionCall(undefined, 'net.minecraft.entity.EntityLiving', 'func_184640_d',
        '(Lnet/minecraft/item/ItemStack;)Lnet/minecraft/inventory/EntityEquipmentSlot;', [args[0]]) === args[1];
    }

    /* a JS class asked to answer a static call */
    if (own(CLASSES, owner) && own(CLASSES[owner], spec.name)) {
      return CLASSES[owner][spec.name](...args);
    }

    if (own(LOG4J, owner) && own(LOG4J[owner], spec.name)) {
      return LOG4J[owner][spec.name](...args);
    }

    if (own(MINECRAFT.STATICS, owner) && own(MINECRAFT.STATICS[owner], spec.name)) {
      return MINECRAFT.STATICS[owner][spec.name](...args);
    }

    if (own(JDK_COLLECTIONS.STATICS, owner) && own(JDK_COLLECTIONS.STATICS[owner], spec.name)) {
      return JDK_COLLECTIONS.STATICS[owner][spec.name](...args);
    }

    /* a static call on a JDK class: String.format, System.currentTimeMillis */
    if (spec.kind === 'invokestatic' && own(JDK_COLLECTIONS.STATIC_METHODS, owner)) {
      const methods = JDK_COLLECTIONS.STATIC_METHODS[owner];
      const signature = spec.name + (spec.desc || '');
      if (own(methods, signature)) return methods[signature](...args);
      if (own(methods, spec.name)) return methods[spec.name](...args);
    }

    /* `Enum.valueOf(SomeEnum.class, "NAME")` — every jar enum's generated
     * `valueOf(String)` is three lines ending in this call, and it is how a config
     * string becomes a constant (`Direction` read out of 3dSkinLayers' config). The
     * constants are the class's own static fields, so they are read, never invented:
     * a name the enum does not have is java's `IllegalArgumentException`. */
    if (owner === 'java.lang.Enum' && spec.name === 'valueOf') {
      const asked = args[0] || {};
      const className = String(asked.$class || asked.$name || asked.name || '').replace(/\//g, '.');
      const wanted = String(args[1]);
      const known = ENUMS[className] || GAMEPLAY_EVENTS.enums[className] || loaderApi.enums[className] || capabilityEnums[className];
      if (known && Object.prototype.hasOwnProperty.call(known, wanted)) return known[wanted];
      if (jarModule && typeof jarModule.classes?.get === 'function' && className) {
        const model = jarModule.classes.get(className);
        if (model && (model.access & 0x4000)) {
          if (typeof jarModule.ensureInitialized === 'function') jarModule.ensureInitialized(className);
          const field = (model.fields || []).find(f => f.name === wanted && (f.access & 0x4000) && (f.access & 0x0008));
          if (field) {
            const host = jarModule.host ? jarModule.host() : null;
            if (host && typeof host.getStatic === 'function') return host.getStatic(className, field.name, field.desc);
          }
        }
        if (typeof jarModule.staticsOf === 'function') {
          let found = null;
          jarModule.staticsOf(className).forEach(value => {
            if (found) return;
            if (value && value.$enumName === wanted) found = value;
          });
          if (found) return found;
        }
      }
      if (nativeEnumValues) {
        try {
          const values = nativeEnumValues(className);
          if (Array.isArray(values)) {
            const match = values.find(value => value && (value.$enumName === wanted || value.name === wanted));
            if (match) return match;
          }
        } catch (e) { /* not a client enum */ }
      }
      throw new JavaThrowable('java.lang.IllegalArgumentException',
        'no enum constant ' + className + '.' + wanted);
    }

    if (owner === 'com.google.common.collect.Maps' && spec.kind === 'invokestatic') {
      const factories = { newHashMap: 'HashMap', newLinkedHashMap: 'LinkedHashMap',
        newIdentityHashMap: 'IdentityHashMap', newConcurrentMap: 'concurrent.ConcurrentHashMap' };
      const sized = { newHashMapWithExpectedSize: 'HashMap', newLinkedHashMapWithExpectedSize: 'LinkedHashMap' };
      const type = factories[spec.name] || sized[spec.name];
      const ctorDesc = sized[spec.name] && spec.desc.startsWith('(I)') ? '(I)V' :
        factories[spec.name] && spec.desc.startsWith('()') ? '()V' :
        ['newHashMap', 'newLinkedHashMap'].includes(spec.name) && spec.desc.startsWith('(Ljava/util/Map;)') ? '(Ljava/util/Map;)V' : null;
      if (type && ctorDesc) {
        const javaType = 'java.util.' + type;
        const holder = newObject(javaType);
        construct(holder, javaType, ctorDesc, args);
        return holder.$instance;
      }
    }

    if (owner === 'com.google.common.collect.Sets' && spec.kind === 'invokestatic' &&
        spec.name === 'newIdentityHashSet' && spec.desc === '()Ljava/util/Set;') return new JDK_COLLECTIONS.JavaSet();

    if (owner === 'com.google.common.io.Files' && spec.kind === 'invokestatic' && spec.name === 'write' &&
        spec.desc === '(Ljava/lang/CharSequence;Ljava/io/File;Ljava/nio/charset/Charset;)V') {
      const [text, file, charset] = args;
      if (text == null || file == null || charset == null) throw new JavaThrowable('java.lang.NullPointerException');
      if (typeof file.write === 'function' && charset.name?.() === 'UTF-8') { file.write(String(text)); return; }
    }

    if (owner === 'net.minecraft.launchwrapper.LaunchClassLoader' && receiver?.$classLoader &&
        spec.name === 'getClassBytes' && spec.desc === '(Ljava/lang/String;)[B') {
      const bytes = jarModule?.classes.readClassBytes(args[0]);
      return bytes ? Array.from(bytes, byte => byte << 24 >> 24) : null;
    }

    if (owner === 'net.minecraft.launchwrapper.LaunchClassLoader' && receiver?.$classLoader &&
        spec.name === 'addTransformerExclusion' && spec.desc === '(Ljava/lang/String;)V') {
      launchTransformerExclusions.add(String(args[0]).replace(/\//g, '.'));
      return;
    }

    /* Guava's collection factories: `Sets.newHashSet(...)` is how a Forge mod
     * builds a set, and Forge ships Guava, so a mod is entitled to it */
    if (own(JDK_COLLECTIONS.GUAVA_STATIC_METHODS, owner)
        && own(JDK_COLLECTIONS.GUAVA_STATIC_METHODS[owner], spec.name)) {
      return JDK_COLLECTIONS.GUAVA_STATIC_METHODS[owner][spec.name](...args);
    }

    /* the libraries this port supplies: Gson's `JsonParser`, `java.math`'s factories */
    if (own(gsonModule().STATIC_METHODS, owner) && own(gsonModule().STATIC_METHODS[owner], spec.name)) {
      return gsonModule().STATIC_METHODS[owner][spec.name](...args);
    }
    if (own(BIGMATH.STATIC_METHODS, owner) && own(BIGMATH.STATIC_METHODS[owner], spec.name)) {
      return BIGMATH.STATIC_METHODS[owner][spec.name](...args);
    }

    /* `java.nio`: the buffers a mod builds geometry in. A direct buffer is not
     * mapped into native memory here — there is none — so it is a byte array with
     * java's position/limit contract on top, which is what a GL read can write
     * into (`forge/gl.js`). */
    if (own(NIO.STATIC_METHODS, owner) && own(NIO.STATIC_METHODS[owner], spec.name)) {
      return NIO.STATIC_METHODS[owner][spec.name](...args);
    }

    /* LWJGL's *functions*: the GL calls that are not the client's own code. The
     * page hands over the client's GPU state for them, so they answer with the
     * textures the client actually uploaded. */
    if (glc && glc.functions && /^org\.lwjgl\.(opengl\.)?/.test(String(owner))
        && own(glc.functions, spec.name)) {
      return glc.functions[spec.name](...args);
    }

    /* the JDK: the mod's own logic, not the client's. A static call has no
     * receiver; an instance call has the JS primitive (a string) as one. */
    if (owner === 'java.util.Locale' && spec.kind === 'invokestatic' && spec.name === 'getDefault' &&
        spec.desc === '()Ljava/util/Locale;') return defaultLocale;
    if (own(JDK, owner) && own(JDK[owner], spec.name)) {
      return spec.kind === 'invokestatic'
        ? JDK[owner][spec.name](...args)
        : JDK[owner][spec.name](receiver, ...args);
    }

    /* anything in Minecraft is the client's, and is either bound by the page or
     * reported by its *translated* name, so the message is about MCP and not about
     * an srg string nobody can search for */
    if (/^net\.minecraft\./.test(owner)) {
      /* a null receiver is not a missing symbol: the client object exists in this
       * build, and the game has not made one yet (no HUD before a world). Saying
       * so is the difference between "port it" and "play a world first". */
      if (spec.kind !== 'invokestatic' && (receiver === null || receiver === undefined)) {
        const named = client.translate(spec.name);
        const error = new Error('runtime: ' + owner + '.' + named + '() was called on null — '
          + 'the client has not made that object yet');
        error.unbound = true;
        error.nullReceiver = true;
        throw error;
      }
      const attempt = client.call(owner, spec.name, args, receiver, spec.desc);
      if (attempt.called) {
        /* a question with a yes/no answer, handed out: the caller decides what is
         * worth reporting, and a probe must never change the answer */
        if (onAnswer && attempt.value !== undefined && attempt.value !== null) {
          const kind = String(spec.desc || '').charAt(String(spec.desc || '').length - 1);
          if (kind === 'Z') {
            try {
              onAnswer(owner, client.translate(spec.name), attempt.value === true || attempt.value === 1
                ? true : (attempt.value === false || attempt.value === 0 ? false : attempt.value));
            } catch (e) { /* reported elsewhere or not at all, never fatal */ }
          }
        }
        return attempt.value;
      }
      /* The call can name an interface that carries no code of its own:
       * `flag.isAdvanced()` is `invokeinterface ITooltipFlag`, and the method
       * lives on the enum that implements it — the interface resolves to nothing
       * above, but a JVM dispatches on the receiver, so the receiver's own class
       * is asked next, same call, before this is called a miss. */
      if (spec.kind !== 'invokestatic' && receiver != null) {
        let receiverJava = null;
        try { receiverJava = classOf(receiver)?.$class; } catch (e) { receiverJava = null; }
        if (receiverJava && receiverJava !== owner) {
          const viaReceiver = client.call(receiverJava, spec.name, args, receiver, spec.desc);
          if (viaReceiver.called) return viaReceiver.value;
        }
      }
      /* The client's own code is asked first, and only then the methods this build
       * pruned but the 1.12.2 API has. A static method has no receiver to carry the
       * shim lookup above (`bindTexture` is an instance method and gets there), so
       * the pruned statics a mod calls — `DefaultPlayerSkin.getDefaultSkin(UUID)` —
       * are answered here, in the client's terms, and only when it has no answer of
       * its own. */
      if (spec.kind === 'invokestatic') {
        const shim = shims.get(owner, client.translate(spec.name));
        if (shim) return shim(spec);
      }
      throw miss(owner, attempt.name, spec.desc, 'client method (' + spec.name + ')');
    }

    /* An interface a *mixin* merged into a client class. The jar calls
     * `((ModelAccessor) model).hasThinArms()` — the interface is the mod's own, so
     * its name is in neither the client's class table nor the JDK, but the object
     * on the stack is the client's and the method was added to it. Answering it from
     * the receiver is what a JVM does, and the alternative is not neutral: a 3D
     * layer mod asks this in its body renderer's *constructor*, before it builds
     * any layer, so an unanswered call leaves a renderer that exists, runs, and
     * iterates an empty list on every frame. */
    if (spec.kind !== 'invokestatic' && receiver && jarModule
        && typeof jarModule.mixinInterfaceTarget === 'function') {
      const target = jarModule.mixinInterfaceTarget(owner);
      if (target) {
        const attempt = client.call(target, spec.name, args, receiver, spec.desc);
        if (attempt.called) return attempt.value;
        throw miss(owner, attempt.name || spec.name, spec.desc, 'mixin interface method');
      }
    }

    /* A method call on `null` is a NullPointerException, and a jar around one has a
     * `catch (RuntimeException)` that expects to handle it. Reporting a missing
     * symbol instead would make the mod's own recovery look like a port defect. */
    if (spec.kind !== 'invokestatic' && (receiver === null || receiver === undefined)
      && (owner === 'java.lang.Object' || owner === 'java.lang.String' || owner === 'java.lang.Enum')) {
      throw new JavaThrowable('java.lang.NullPointerException',
        'cannot invoke ' + owner + '.' + spec.name + '() on null');
    }

    throw miss(owner, spec.name, spec.desc, 'method');
  }

  /* Minecraft.getMinecraft() is the most-used call in any mod; the client binds
   * it, so this runtime does not pretend to. Reported instead. */
  const loaderStub = {
    getConfigDir: () => new files.File('config'),
    isModLoaded: id => loadedMods.has(String(id).toLowerCase()),
    activeModContainer: () => loaderContext.active() ?? activeLifecycleContainer,
    getModList: () => new JDK_COLLECTIONS.ImmutableListView([...modContainers.values()]),
    getIndexedModList: () => new JDK_COLLECTIONS.ImmutableJavaMap([...modContainers])
  };

  const tickPrefix = 'net.minecraftforge.fml.common.gameevent.TickEvent$';
  let renderTickTime = 0;
  const fmlStub = new hostedServices.fmlCommonHandler.FMLCommonHandler({
    bus, log, makeEvent, physicalSide, delegate: sidedHandler, sides: SIDE,
    types: ENUMS[tickPrefix + 'Type'], phases: ENUMS[tickPrefix + 'Phase'],
    versions: { minecraft: opts.minecraftVersion ?? '1.12.2', mcp: 'MCP 9.42', forge: opts.forgeVersion },
    modCounts: () => ({ total: modContainers.size, active: modContainers.size }),
    findContainer: mod => typeof mod === 'string' ? modContainers.get(mod) ?? null : modInstances.get(mod) ?? null,
    playerSide: player => isInstanceOf(player, 'net.minecraft.entity.player.EntityPlayerMP') ? SIDE.SERVER : SIDE.CLIENT,
    setRenderTime: value => { renderTickTime = value; },
    addCrashDetail(category, detail) {
      const name = collectionCall(detail, 'net.minecraftforge.fml.common.ICrashCallable', 'getLabel', '()Ljava/lang/String;');
      return collectionCall(category, 'net.minecraft.crash.CrashReportCategory', 'func_189529_a',
        '(Ljava/lang/String;Lnet/minecraft/crash/ICrashReportDetail;)V', [name, detail]);
    }
  });

  /* ---------- statics ---------- */

  /* `Integer.TYPE` and friends: the Class of a primitive, which is how a jar names
   * `(int, int)` in a `MethodType` it builds by hand */
  const PRIMITIVE_TYPES = {
    'java.lang.Void': 'void', 'java.lang.Boolean': 'boolean', 'java.lang.Integer': 'int',
    'java.lang.Long': 'long', 'java.lang.Float': 'float', 'java.lang.Double': 'double',
    'java.lang.Byte': 'byte', 'java.lang.Short': 'short', 'java.lang.Character': 'char'
  };

  const launchTransformerExclusions = new Set();
  const launchBlackboard = new JDK_COLLECTIONS.JavaMap([['fml.deobfuscatedEnvironment', false]]);
  function consoleStream(method) {
    let tracer = null;
    let pending = '';
    return { $javaClass: 'java.io.PrintStream',
      print(value) { pending += String(value); },
      println(value = '') {
        const line = pending + String(value); pending = '';
        if (tracer) tracer.println(line); else log[method]?.(line);
      },
      trace() {
        tracer ??= new hostedServices.startupServices.TracingPrintStream(
          { info: line => log[method]?.(line) }, this, () => jarModule?.getTraceFrames?.() ?? []);
      },
      flush() { if (pending) this.println(); }
    };
  }
  const systemStreams = { out: consoleStream('log'), err: consoleStream('error') };
  function getStatic(owner, name, desc) {
    if (owner === 'java.awt.Color' && desc === 'Ljava/awt/Color;') {
      const color = JDK_COLLECTIONS.CLASSES[owner].colors[name];
      if (color) return color;
    }
    if (owner === 'org.apache.logging.log4j.Level' && desc === 'Lorg/apache/logging/log4j/Level;' && LOG_LEVELS.has(name)) return LOG_LEVELS.get(name);
    if (owner === 'net.minecraftforge.fml.common.thread.SidedThreadGroups' && Object.hasOwn(sidedThreadGroups, name)) return sidedThreadGroups[name];
    if (owner === 'net.minecraftforge.client.ClientCommandHandler' && name === 'instance' && physicalSide === SIDE.CLIENT) return commandSingleton;
    if (owner === 'java.lang.System' && desc === 'Ljava/io/PrintStream;' && Object.hasOwn(systemStreams, name)) return systemStreams[name];
    if (owner === 'java.io.File' && desc === 'Ljava/lang/String;') {
      if (name === 'separator') return '/';
      if (name === 'separatorChar') return 47;
      if (name === 'pathSeparator') return ':';
      if (name === 'pathSeparatorChar') return 58;
    }
    if (owner === 'java.lang.System' && desc === 'Ljava/lang/String;') {
      if (name === 'lineSeparator') return '\n';
    }
    if (owner === 'com.google.common.base.Charsets' && desc === 'Ljava/nio/charset/Charset;') owner = 'java.nio.charset.StandardCharsets';
    if (owner === 'java.nio.charset.StandardCharsets' && desc === 'Ljava/nio/charset/Charset;') {
      const charset = { UTF_8: 'UTF-8', US_ASCII: 'US-ASCII', ISO_8859_1: 'ISO-8859-1', UTF_16: 'UTF-16', UTF_16BE: 'UTF-16BE', UTF_16LE: 'UTF-16LE' }[name];
      if (charset) return { $javaClass: 'java.nio.charset.Charset', name: () => charset, toString: () => charset };
    }
    if (owner === 'net.minecraft.launchwrapper.Launch' && name === 'blackboard' && desc === 'Ljava/util/Map;') return launchBlackboard;
    if (owner === 'net.minecraftforge.common.ForgeModContainer' && name === 'forgeLightPipelineEnabled' && desc === 'Z') {
      return statics.get(owner + '.' + name + desc) ?? opts.forgeLightPipelineEnabled !== false;
    }
    if (owner === 'net.minecraftforge.common.ForgeModContainer' && name === 'selectiveResourceReloadEnabled' && desc === 'Z') {
      return statics.get(owner + '.' + name + desc) ?? opts.selectiveResourceReloadEnabled === true;
    }
    /* batch17: the ForgeModContainer crash-report flags World.updateEntities
     * reads (removeErroringEntities/removeErroringTileEntities). Vanilla
     * default false; putStatic can flip them, and the tick-hook bridge in
     * epilogue's singleplayer() surfaces them as a boolean. */
    if (owner === 'net.minecraftforge.common.ForgeModContainer' && name === 'removeErroringEntities' && desc === 'Z') {
      return statics.get(owner + '.' + name + desc) ?? false;
    }
    if (owner === 'net.minecraftforge.common.ForgeModContainer' && name === 'removeErroringTileEntities' && desc === 'Z') {
      return statics.get(owner + '.' + name + desc) ?? false;
    }
    if (own(REGEX.fields[owner], name) !== undefined) return REGEX.fields[owner][name];
    if (owner === ORE_OWNER && name === 'WILDCARD_VALUE') return ORE_WILDCARD;
    if (own(fluids.fields[owner], name) !== undefined) return fluids.fields[owner][name];
    if (name === 'TYPE' && PRIMITIVE_TYPES[owner]) return javaLang.token(PRIMITIVE_TYPES[owner]);
    if (owner === 'net.minecraftforge.common.MinecraftForge' && name === 'EVENT_BUS') return bus;
    if (owner === 'net.minecraftforge.common.MinecraftForge' && name === 'TERRAIN_GEN_BUS') return terrainBus;
    if (owner === 'net.minecraftforge.common.MinecraftForge' && name === 'ORE_GEN_BUS') return oreGenBus;
    if (owner === 'net.minecraftforge.client.settings.KeyConflictContext' && Object.hasOwn(keybinds.contexts, name)) return keybinds.contexts[name];
    if (owner === 'net.minecraftforge.client.settings.KeyModifier' && Object.hasOwn(keybinds.modifiers, name)) return keybinds.modifiers[name];
    if (owner === 'net.minecraftforge.fml.relauncher.Side' && (name === 'CLIENT' || name === 'SERVER')) return SIDE[name];
    /* the game directory: `Launch.minecraftHome` is a File in launchwrapper, and a
     * mod takes its config path from it */
    if (owner === 'net.minecraft.launchwrapper.Launch' && name === 'minecraftHome') return files.home();
    /* `StandardWatchEventKinds.ENTRY_MODIFY` and friends: each is a `Kind` whose
     * `name()` is its own name, and a mod registers a few of them */
    if (owner === 'java.nio.file.StandardWatchEventKinds') {
      return {
        $javaClass: 'java.nio.file.StandardWatchEventKinds',
        name: () => name,
        type: () => name.replace('ENTRY_', ''),
        toString: () => name
      };
    }
    if (owner === 'net.minecraftforge.fml.common.network.NetworkRegistry' && name === 'INSTANCE') return registry;
    if (GAMEPLAY_EVENTS.enums[owner] && own(GAMEPLAY_EVENTS.enums[owner], name)) return GAMEPLAY_EVENTS.enums[owner][name];
    if (loaderApi.enums[owner] && own(loaderApi.enums[owner], name)) return loaderApi.enums[owner][name];
    if (own(capabilityEnums[owner], name)) return capabilityEnums[owner][name];
    if (own(capabilityFields[owner], name) !== undefined) return capabilityFields[owner][name];
    if (owner === VERSION.PREFIX + 'Restriction' && name === 'EVERYTHING') return VERSION.Restriction.EVERYTHING;
    if (ENUMS[owner] && ENUMS[owner][name]) return ENUMS[owner][name];
    /* Locale constants are only ever passed back into String.toLowerCase(locale) */
    if (owner === 'java.util.Locale') return LOCALES[name] || LOCALES.ROOT;
    if (owner === 'net.minecraftforge.fml.common.Loader') {
      if (name === 'instance') return () => loaderStub;
    }
    const key = owner + '.' + name + (desc || '');
    if (statics.has(key)) return statics.get(key);
    if (owner === 'net.minecraftforge.fluids.FluidActionResult' && name === 'FAILURE') {
      const empty = getStatic('net.minecraft.item.ItemStack', 'field_190927_a', BREWING_STACK);
      const result = new fluids.classes[owner](empty, false);
      statics.set(key, result);
      return result;
    }
    if (owner === 'net.minecraftforge.client.event.ScreenshotEvent' && name === 'DEFAULT_CANCEL_REASON') {
      const target = newObject('net.minecraft.util.text.TextComponentString');
      construct(target, 'net.minecraft.util.text.TextComponentString', '(Ljava/lang/String;)V', ['Screenshot canceled']);
      statics.set(key, target.$instance);
      return target.$instance;
    }

    if (FORGE_STATICS[owner] && Object.prototype.hasOwnProperty.call(FORGE_STATICS[owner], name)) {
      return FORGE_STATICS[owner][name];
    }
    /* LWJGL's constants: the numbers `GlStateManager.blendFunc` takes */
    if (LWJGL_STATICS[owner] && Object.prototype.hasOwnProperty.call(LWJGL_STATICS[owner], name)) {
      return LWJGL_STATICS[owner][name];
    }
    if (gsonModule().STATICS[owner] && Object.prototype.hasOwnProperty.call(gsonModule().STATICS[owner], name)) {
      return gsonModule().STATICS[owner][name];
    }
    /* `java.math`: exact numbers, so `1.0` stays a decimal */
    if (BIGMATH.STATICS[owner] && Object.prototype.hasOwnProperty.call(BIGMATH.STATICS[owner], name)) {
      return BIGMATH.STATICS[owner][name];
    }
    if (NIO.STATICS[owner] && Object.prototype.hasOwnProperty.call(NIO.STATICS[owner], name)) {
      return NIO.STATICS[owner][name];
    }
    /* the JDK's constants: `Boolean.TRUE`, `Integer.MAX_VALUE`, `Character.CONTROL` */
    const jdkStatics = JDK_COLLECTIONS.STATICS[owner];
    if (jdkStatics && Object.prototype.hasOwnProperty.call(jdkStatics, name)) return jdkStatics[name];
    if (/^net\.minecraft\./.test(owner)) {
      /* `getstatic` initialises the class on the JVM, and a mod is entitled to that:
       * `EnumPlayerModelParts.LEFT_PANTS_LEG` is a variable this build fills in its
       * `<clinit>`, and reading it before the client touched the class would hand
       * the mod `null` for a constant it treats as present. */
      if (!clientClassesInitialized.has(owner)) {
        clientClassesInitialized.add(owner);
        if (typeof client.initClass === 'function') client.initClass(owner);
      }
      const attempt = client.call(owner, name, [], undefined, '');
      if (attempt.called) return attempt.value;
      throw miss(owner, attempt.name, desc, 'client static (' + name + ')');
    }
    throw miss(owner, name, desc, 'static field');
  }

  function putStatic(owner, name, desc, value) {
    statics.set(owner + '.' + name + (desc || ''), value);
  }

  const terrainBus = new EventBus();
  const oreGenBus = new EventBus();

  /* `java.lang.reflect` and Forge's helper: a reflected read is the same `$name`
   * lookup a direct one is, so it is the same seam. */
  /* methods this client build pruned but the 1.12.2 API has */
  const shims = createShims({ invoke: spec => invoke(spec), log, textures: opts.textures || null });

  const reflection = createReflection({
    client,
    miss: (owner, name, desc, what) => miss(owner, name, desc, what),
    invokeClient: spec => invoke(spec)
  });

  function nativeResourceListener(listener, manager) {
    const desc = '(Lnet/minecraft/client/resources/IResourceManager;)V';
    const srgName = 'func_110549_a', mcpName = 'onResourceManagerReload';
    const name = typeof listener[srgName] === 'function' ||
      (listener.$jar && jarModule?.findMethod(listener.$jar, srgName, desc)) ? srgName : mcpName;
    return collectionCall(listener, 'net.minecraft.client.resources.IResourceManagerReloadListener', name, desc, [manager]);
  }

  return {
    hostedServices,
    getHostedSelectorArguments: gameRegistry.getSelectorArguments,
    createHostedFMLContainer(host) {
      const data = new hostedServices.gameData.GameData(customRegistries.active, host);
      return new hostedServices.fmlWorldData.FMLContainer({ ...host,
        takeSnapshot: () => data.takePersistentSnapshot(),
        injectSnapshot: snapshots => data.injectPersistentSnapshot(snapshots)
      });
    },
    createHostedGameData: host => new hostedServices.gameData.GameData(customRegistries.active, host),
    launchTransformerExclusions,
    bus,
    terrainBus,
    nativeResourceListener,
    nativeModelReload(manager) {
      modelLoaders.reload(manager, nativeResourceListener);
    },
    getHostedRenderTickTime: () => renderTickTime,
    nativeTick(phaseName) {
      const type = physicalSide.name;
      if (!ENUMS[tickPrefix + 'Phase'][phaseName]) throw new Error('Invalid native tick phase: ' + phaseName);
      if (physicalSide === SIDE.SERVER) ticketApi.statics['net.minecraftforge.common.WorldWorkerManager'].tick(phaseName === 'START');
      fmlStub.tick(type, phaseName, {}, true);
    },
    nativeGeneration(phase, world, rand, pos, extra = {}) {
      const prefix = 'net.minecraftforge.event.terraingen.';
      const isOre = phase.startsWith('Ore');
      const name = prefix + (isOre ? 'OreGenEvent$' + phase.slice(3) : phase);
      const event = makeEvent(name, { world, rand, pos, ...extra });
      (isOre ? oreGenBus : terrainBus).postFromClient(event);
      return event;
    },
    nativeFarmlandWater(world, pos) {
      return physicalSide === SIDE.SERVER && ticketApi.statics['net.minecraftforge.common.FarmlandWaterManager'].hasBlockWaterTicket(world, pos);
    },
    nativeNoise(context, world, rand, values) {
      const owner = 'net.minecraftforge.event.terraingen.InitNoiseGensEvent';
      const base = owner + '$Context';
      const octaves = 'Lnet/minecraft/world/gen/NoiseGeneratorOctaves;';
      const types = context === 'Overworld' ? [octaves, octaves, octaves, 'Lnet/minecraft/world/gen/NoiseGeneratorPerlin;', octaves, octaves, octaves]
        : context === 'End' ? [...Array(5).fill(octaves), 'Lnet/minecraft/world/gen/NoiseGeneratorSimplex;'] : Array(7).fill(octaves);
      const original = createHosted(base + context, '(' + types.join('') + ')V', values);
      const event = createHosted(owner, '(Lnet/minecraft/world/World;Ljava/util/Random;Lnet/minecraftforge/event/terraingen/InitNoiseGensEvent$Context;)V', [world, rand, original]);
      terrainBus.postFromClient(event);
      return event.getNewValues();
    },
    nativeMapGenerator(world, original, kind) {
      const prefix = 'net.minecraftforge.event.terraingen.InitMapGenEvent$EventType';
      const type = getStatic(prefix, kind, 'L' + prefix.replace(/\./g, '/') + ';');
      return this.nativeGeneration('InitMapGenEvent', world, null, null, { type, original, gen: original }).getNewGen();
    },
    nativeDecoration(world, rand, pos, chunk, placement, kind) {
      const prefix = 'net.minecraftforge.event.terraingen.DecorateBiomeEvent$Decorate$EventType';
      const type = getStatic(prefix, kind, 'L' + prefix.replace(/\./g, '/') + ';');
      const event = this.nativeGeneration('DecorateBiomeEvent$Decorate', world, rand, pos, { chunk, placement, type });
      return event.getResult()?.$enumName !== 'DENY' && event.getResult() !== 'DENY';
    },
    nativeOre(world, rand, pos, generator, kind) {
      const prefix = 'net.minecraftforge.event.terraingen.OreGenEvent$GenerateMinable$EventType';
      const type = getStatic(prefix, kind, 'L' + prefix.replace(/\./g, '/') + ';');
      const event = this.nativeGeneration('OreGenerateMinable', world, rand, pos, { generator, type });
      return event.getResult()?.$enumName !== 'DENY' && event.getResult() !== 'DENY';
    },
    nativePrepareItemModels(registerTexture) { return modelLoaders.prepareItems(registerTexture); },
    nativeBakeItemModels(prepared, format, texture, blockFormat) { return modelLoaders.bakeItems(prepared, format, texture, blockFormat); },
    nativeItemModel(item, metadata) { return modelLoaders.renderItem(item, metadata); },
    nativeBlockModel(state) { return modelLoaders.renderBlock(state); },
    nativePerspective(model, type) {
      const owner = 'net.minecraft.client.renderer.block.model.IBakedModel';
      const pair = 'org.apache.commons.lang3.tuple.Pair';
      const desc = '(Lnet/minecraft/client/renderer/block/model/ItemCameraTransforms$TransformType;)Lorg/apache/commons/lang3/tuple/Pair;';
      if (typeof model.handlePerspective !== 'function' && !(model.$jar && jarModule?.findMethod(model.$jar, 'handlePerspective', desc))) return null;
      const result = collectionCall(model, owner, 'handlePerspective', desc, [type]);
      if (result == null) return null;
      return {
        model: collectionCall(result, pair, 'getLeft', '()Ljava/lang/Object;', []) ?? model,
        matrix: collectionCall(result, pair, 'getRight', '()Ljava/lang/Object;', [])
      };
    },
    nativePopulation(phase, gen, world, rand, x, z, village, kind) {
      const base = 'net.minecraftforge.event.terraingen.PopulateChunkEvent$';
      const event = makeEvent(base + phase, { gen, world, rand, x, z, village });
      if (phase === 'Populate') {
        const type = base + 'Populate$EventType';
        event.type = getStatic(type, kind, 'L' + type.replace(/\./g, '/') + ';');
      }
      terrainBus.postFromClient(event);
      return event.getResult()?.$enumName !== 'DENY' && event.getResult() !== 'DENY';
    },
    nativeModelCall(model, name, desc, args) { return collectionCall(model, 'net.minecraft.client.renderer.block.model.IBakedModel', name, desc, args); },
    nativeServerAboutToStart(server) { postServerLifecycle('FMLServerAboutToStartEvent', server); },
    nativeServerStarting(server) { postServerLifecycle('FMLServerStartingEvent', server); },
    nativeServerStarted(server) { postServerLifecycle('FMLServerStartedEvent', server); },
    nativeServerStopping(server) {
      postServerLifecycle('FMLServerStoppingEvent', server);
      if (physicalSide === SIDE.SERVER) ticketApi.statics['net.minecraftforge.common.WorldWorkerManager'].clear();
    },
    nativeServerStopped(server) { postServerLifecycle('FMLServerStoppedEvent', server); },
    installServerLifecycle(listener) { serverLifecycle = listener; },
    postInjectedLifecycle,
    modLifecycleController,
    fingerprintViolationEvent(name, expected) {
      const source = { getName: () => name, getPath: () => name, getAbsolutePath: () => name,
        exists: () => true, isFile: () => true, isDirectory: () => false, toString: () => name };
      return createHosted('net.minecraftforge.fml.common.event.FMLFingerprintViolationEvent',
        '(ZLjava/io/File;Lcom/google/common/collect/ImmutableSet;Ljava/lang/String;)V',
        [false, source, new JDK_COLLECTIONS.ImmutableSetView([]), expected]);
    },
    serverLifecycleEvent(name, server) { return createHosted('net.minecraftforge.fml.common.event.' + name, '([Ljava/lang/Object;)V', [[server]]); },
    nativeAttachEntity(entity) { attachCapabilities(entity, 'net.minecraft.entity.Entity'); },
    /* batch21: expose the generic attach/query so the payload-side
     * ICapabilityProvider methods (Entity/World has/get, ForgeCaps NBT) can
     * reach the same WeakMap-cached dispatcher the interop interceptor uses. */
    capabilityDispatcher(target, hint) { return attachCapabilities(target, hint); },
    nativeWorld(phase, world) {
      if (phase === 'Load') attachCapabilities(world, 'net.minecraft.world.World');
      bus.postFromClient(makeEvent('net.minecraftforge.event.world.WorldEvent$' + phase, { world }));
    },
    /* Forge's server timings: the decoded World call sites reach the same
     * Tracker instances /forge timings reads (graph-timings registers them
     * under net.minecraftforge.server.timings.TimeTracker). Disabled by
     * default, so every call is a map lookup and a null check. */
    trackTick(kind, phase, object) {
      const table = graphTimings.fields && graphTimings.fields['net.minecraftforge.server.timings.TimeTracker'];
      const tracker = table && table[kind];
      if (!tracker) return;
      if (phase === 'start') tracker.trackStart(object); else tracker.trackEnd(object);
    },
    nativeChunk(phase, chunk, world, x, z) {
      if (phase === 'Load') attachCapabilities(chunk, 'net.minecraft.world.chunk.Chunk');
      if (physicalSide === SIDE.SERVER && phase === 'Unload') ticketApi.unloadChunk(world, `${x},${z}`);
      bus.postFromClient(makeEvent('net.minecraftforge.event.world.ChunkEvent$' + phase, { world, chunk }));
    },
    mountNativeRegistry(field, className, access) {
      const view = createRegistryView({ ...access, type: () => javaLang.token(className) });
      nativeRegistries.set(className, view);
      putStatic('net.minecraftforge.fml.common.registry.ForgeRegistries', field,
        'Lnet/minecraftforge/registries/IForgeRegistry;', view);
      return view;
    },
    createFurnaceRecipes,
    createIngredients: access => createIngredients(access),
    collectionItems,
    classToken,
    loadedMods,
    SIDE,
    CLASSES,
    jdkClasses: JDK_COLLECTIONS.CLASSES,
    minecraftClasses: MINECRAFT.CLASSES,
    vecmathClasses: VECMATH.CLASSES,
    shims,
    keybinds,
    files,
    systemProperties: () => Object.assign({}, systemProperties),
    threads: () => threads.slice(),
    gson: () => gsonModule(),
    gl: () => glc,
    ENUMS,
    client,
    receiveClientPayload: (channel, bytes, handler) => physicalSide === SIDE.CLIENT && receivePayload(channel, bytes, handler),
    receiveServerPayload: (channel, bytes, handler) => physicalSide === SIDE.SERVER && receivePayload(channel, bytes, handler),
    clientCommands,
    forgeClient,
    clientHooks,
    showClientCommandError(player, message) {
      const owner = 'net.minecraft.util.text.TextComponentString';
      const desc = '(Ljava/lang/String;)V';
      const component = client.construct(owner, desc, ['§c' + message.key + (message.args.length ? ': ' + message.args.join(', ') : '')]);
      if (component.ok) client.call('net.minecraft.client.entity.EntityPlayerSP', 'addChatMessage', [component.value], player, '(Lnet/minecraft/util/text/ITextComponent;)V');
    },
    renderDimensionOverride(kind, partialTicks, world, clientInstance) {
      const provider = world?.$provider;
      const registered = provider && dimensionRenderers.get(provider);
      const renderer = registered?.[kind];
      if (!renderer) return false;
      try {
        collectionCall(renderer, renderHandlerType, 'render', '(FLnet/minecraft/client/multiplayer/WorldClient;Lnet/minecraft/client/Minecraft;)V',
          [partialTicks, world, clientInstance]);
        return true;
      } catch (error) {
        // Do not repeatedly invoke a broken renderer every frame.
        if (registered[kind] === renderer) delete registered[kind];
        log.error?.('[forgejs] ' + kind + ' renderer disabled: ' + (error.message || error));
        return false;
      }
    },
    completeClientCommand(player, leftOfCursor, inChat) {
      if (!player) return [];
      return clientCommands.autoComplete(leftOfCursor, { player, inChat, getPosition() {
        const position = client.call('net.minecraft.entity.Entity', 'getPosition', [], player, '()Lnet/minecraft/util/math/BlockPos;');
        return position.called ? position.value : null;
      } });
    },
    runClientCommand(player, message, sendMessage) {
      return clientCommands.executeCommand({ player, sendMessage }, message);
    },
    useInjectionData(injection) {
      injectionData = injection.data();
      injectionData[6] = new files.File(injectionData[6]);
      injectionData[7] = new JDK_COLLECTIONS.JavaList(injectionData[7]);
    },
    redirectLaunchOutput() { systemStreams.out.trace(); systemStreams.err.trace(); },
    useModLifecycleLoader(loader) { modLifecycleLoader = loader; },
    registerInjectedContainer(container, owner, instance) {
      const id = container.getModId();
      if (!id || modContainers.has(id)) throw new Error('Invalid or duplicate coremod container ID: ' + id);
      modContainers.set(id, container);
      loadedMods.add(id.toLowerCase());
      const lifecycle = connectLifecycleContainer(jarModule, owner, instance, container, modLifecycleController, (type, event) => isInstanceOf(event, type),
        error => modLifecycleController.errorOccurred(container, error));
      if (lifecycle) injectedLifecycle.set(id, lifecycle);
    },
    useDiscoveredAPIs(api) {
      const containers = [];
      api.injectAPIModContainers(containers, modContainers);
    },
    registerModResourcePack({ id, name, source, logoFile }, entries) {
      if (physicalSide !== SIDE.CLIENT || !id || !entries) return null;
      const container = { getModId: () => id, getName: () => name || id,
        getSource: () => source, getMetadata: () => ({ logoFile }) };
      const pack = new fileResourcePack.FMLFileResourcePack(container, entries, opts.decodePackImage);
      modResourcePacks.set(id, pack);
      return pack;
    },
    registerMod(id, name, instance, version = '') {
      if (!id || !instance) return;
      const container = Object.freeze({ getModId: () => id, getName: () => name || id,
        getVersion: () => version, getMod: () => instance });
      modContainers.set(id, container);
      modInstances.set(instance, container);
      modInstances.set(container, container);
      loadedMods.add(id.toLowerCase());
      modNetworkChecks.register(jarModule, container, instance);
    },
    registry,
    sidedHandler,
    checkRemoteMods: (versions, side) => modNetworkChecks.checkModList(versions, side),
    remoteModList: () => new Map([...modContainers].map(([id, container]) => [id, container.getVersion() || ''])),
    eventType,
    makeEvent,
    eventTypes: eventClasses,
    newObject,
    construct,
    invoke,
    getStatic,
    putStatic,
    /* A field read: the object's own property first (jar objects and Forge's
     * models keep their fields under the java name), then anything in
     * `net.minecraft` is the client's, whose fields are `$mcpName`. */
    getField: (obj, name, desc, owner) => {
      if (obj === undefined || obj === null) return undefined;
      if (obj.$fields && obj.$fields.has(name)) return obj.$fields.get(name);
      if (owner === 'net.minecraftforge.common.ticket.SimpleTicket' && name === 'isValid' && desc === 'Z') return obj.valid;
      if (Object.prototype.hasOwnProperty.call(obj, name)) return obj[name];
      const nativeOwner = nativeSuperclassOwners.get(obj);
      if (nativeOwner && !String(owner || '').startsWith('net.minecraft.')) {
        const inherited = client.field(nativeOwner, obj, name);
        if (inherited.found) return inherited.value;
      }
      if (/^net\.minecraft\./.test(String(owner || ''))) {
        const attempt = client.field(owner, obj, name);
        /* A field a mod asks for is often the whole reason its overlay is blank:
         * an exhaustion of zero draws a strip zero pixels wide. Hand the reading
         * out so the page can say the number instead of "nothing drew". */
        if (onField) {
          try { onField(owner, attempt.name, attempt.found ? attempt.value : undefined, attempt.found); }
          catch (e) { /* a probe must never be the reason a read fails */ }
        }
        if (attempt.found) return attempt.value;
        throw miss(owner, attempt.name, desc, 'client field (' + name + ')');
      }
      return obj[name];
    },
    writeInheritedClientField(obj, name, value, owner) {
      const base = nativeSuperclassOwners.get(obj);
      return !!base && client.writeField(String(owner || '').startsWith('net.minecraft.') ? owner : base, obj, name, value);
    },
    putField: (obj, name, desc, value, owner) => {
      if (!obj) return;
      if (!client.writeField(nativeSuperclassOwners.get(obj) || owner, obj, name, value)) obj[name] = value;
    },
    newArray: (kind, length, component) => {
      const array = new Array(length).fill(kind === 'ref' ? null : kind === 'long' ? 0n : 0);
      const name = String(component || 'java.lang.Object').replace(/\//g, '.');
      const primitive = { boolean: 'Z', byte: 'B', char: 'C', short: 'S', int: 'I', long: 'J', float: 'F', double: 'D' };
      Object.defineProperty(array, '$javaClass', { value: '[' + (primitive[kind] || (name.startsWith('[') ? name : 'L' + name + ';')) });
      return array;
    },
    getResourceStream: () => null,
    /** see `isInstanceOf`: the port's answer to `instanceof` */
    isInstance: (value, className) => isInstanceOf(value, className),
    queryPlant(plant, world, pos) { return plantContract.queryPlant(collectionCall, plant, world, pos); },
    placeEntityWithTeleporter(receiver, world, entity, yaw) {
      if (receiver == null) throw new JavaThrowable('java.lang.NullPointerException');
      return collectionCall(receiver, teleporter.OWNER, 'placeEntity', teleporter.PLACE, [world, entity, Math.fround(yaw)]);
    },
    /** let the binder answer for jar objects (the bus needs it) */
    useJar(jar, { deferDiscovery = false } = {}) {
      jarModule = jar;
      asmDataTable = null;
      if (!deferDiscovery && jar?.classes?.entries) {
        asmDataTable = createAsmDataTable(jar.classes, opts.side ?? 'CLIENT');
        capabilityPort.manager.injectCapabilities(asmDataTable);
      }
      return jarModule;
    },
    /** let the client answer `instanceof` for its own objects */
    useNativeEnumValues(resolver) { nativeEnumValues = resolver; },
    useClassResolver(resolver) {
      classResolver = typeof resolver === 'function' ? resolver : null;
      return classResolver !== null;
    },
    /** unbound symbols, most-asked first: the binding backlog, in order */
    unbound() {
      return [...unbound.entries()].sort((a, b) => b[1] - a[1]).map(([symbol, count]) => ({ symbol, count }));
    },
    preInitEvent,
    initEvent,
    postInitEvent,
    loadCompleteEvent,
    enterInit: permissions.enterInit,
    modMetadata: loaderApi.metadata,
    log
  };
}

module.exports = { createRuntime, SIDE, FML_PRE_INIT, FML_INIT, FML_POST_INIT };
