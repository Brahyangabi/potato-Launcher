# ForgeJS: a browser port of Minecraft Forge 1.12.2

ForgeJS runs original Forge 1.12.2 mod JARs against Potato Launcher's browser
client. It interprets a mod's JVM bytecode and connects it to ported Forge APIs
and the running Minecraft client. A ported API is shared by every mod that
calls it; there is no separately compiled Minecraft client per modpack.

ForgeJS is not desktop Forge under a different launcher. It does not ship a
full JVM, and it cannot assume that every class or method from desktop
Minecraft survived compilation into the browser client. A JAR appearing in
Mods confirms it is present in the launch configuration, not that its code ran
successfully.

- [Launch an instance](#launch-an-instance)
- [Using the native Mods screen](#using-the-native-mods-screen)
- [Current Forge coverage](#current-forge-coverage)
- [How a JAR runs](#how-a-jar-runs)
- [Ported APIs and their limits](#ported-apis-and-their-limits)
- [Development and testing](#development-and-testing)
- [Troubleshooting](#troubleshooting)
- [Source-file milestones](#source-file-milestones)

## Launch an instance

1. Select **1.12.2 ForgeJS** for a launcher instance. It uses the existing
   1.12.2 game with the ForgeJS launch patch, not a second game directory.
2. In that instance's JAR panel, select which repository JARs to include or use
   **Add jar** to supply your own. Check that you have the Forge build for
   Minecraft 1.12.2.
3. Launch through the instance. Opening the unpatched 1.12.2 game URL directly
   does not load the ForgeJS runtime or apply the instance's mod selection.
4. Open **Mods** from the Minecraft title menu or the in-game pause menu. If
   a mod fails during startup, check the ForgeJS run report or the browser
   console before assuming that opening Mods means it loaded.

The repository manifest describes distributed JARs. Local uploads are kept in
browser IndexedDB by `jar-store.js`; uploading one does not add it to the
repository or to another browser profile. The launcher assembles the selected
classpath for the client document. Repository JARs use URLs, while local JAR
bytes are passed in the launch configuration. Changing an instance's selection
is a change for its next launch, not a way to hot-unload a running mod.

### Standalone preview

From the repository root, build the browser bundle and stage a Forge 1.12.2 JAR. Substitute your JAR path, its `@Mod` entry
class, and its mod ID:

```sh
node tools/forgejs/tools/build-page-bundle.js
node tools/forgejs/tools/build-jar-preview.js \
  path/to/mod.jar example.package.EntryPoint example_id
python3 -m http.server 8051 --bind 0.0.0.0 --directory out/forgejs-jar-preview
```

Open the server's URL and interact with the canvas if the browser is waiting
for input. The builder writes `out/forgejs-jar-preview/index.html`; rerunning it
for a different JAR replaces that entry point. Use separate output copies and
ports if you need multiple previews at once.

The standalone preview enables an opt-in native startup gate: it lets JAR
pre-init run before the first native resource refresh, then resumes the client
before init. The regular launcher path does not enable this preview gate.
Report which path you tested, since they do not exercise identical startup
ordering.

## Using the native Mods screen

**Mods** opens a Minecraft `GuiScreen` with native widgets, drawing and input.
Select a row to see the mod details, type into search to filter the list, and
use the sort controls for the original or name-sorted order. **Done** or
**Escape** returns to the screen that opened the list. The menu finds space
among the buttons the client actually created, so exact placement can vary
between the title screen, pause screen and different game layouts.

The list uses launch metadata, including fields from `mcmod.info` when
available. It does not execute a mod to get its name or description. A supported
logo declared in JAR metadata can be decoded and uploaded as a native dynamic
texture, then fitted within the Forge logo bounds. That texture belongs to the
screen; it is separate from loading the JAR's world or HUD assets. A missing
logo does not prevent the mod from being listed.

**Config** and **Disable** are available through registered host callbacks.
ForgeJS does not automatically discover and instantiate arbitrary Forge config
GUI factories, and clicking a host Disable action is not an implementation of
Forge class unloading. Use the launcher instance's JAR selection and relaunch
when you need to change which mods are loaded.

The list state lives in `forge/gui/mod-list.js`. `page/epilogue.js` creates and
opens the actual screen inside the compiled client and owns its widgets, input,
textures and navigation. Test the menu by opening it and interacting with the
controls, not by checking a log message or a modification to the button label.

### Java text streams

The interpreter supports Scanner text tokens and lines, including the
`useDelimiter("\\A")` whole-stream pattern, UTF-8 `InputStream` input, and
JAR resource streams. `URL.openStream()` only reads exact HTTPS entries from a
host-supplied `createRuntime({ urlResources })` map of preloaded bytes. It does
not perform synchronous browser network requests, and the default launcher
does not supply remote resources this way. This supports the Scanner part of
Emojiful 1.0.3's pre-init, not its live catalog download or renderer. JDK
bindings do not count toward the Forge source-file audit.

## Current Forge coverage

**695 of 695 upstream Forge 1.12.x Java source files (100%)** now have named
entries in the coverage inventory, including package metadata. This is a breadth
measure, not a measure of
complete method coverage or working mods. The 50% milestone adds custom
registries, model loading and baking interfaces, config controls and adapters,
and world-generation helpers. The 55% milestone adds entity registration and
renderer factories, biome and dungeon tables, versioned data fixes, animation
state transitions, fluid-host and inventory adapters, selector dispatch,
dependency graphs, timing samples, and byte-array GDiff support. The 60%
milestone adds hosted FML handshake transitions and packet codecs, Forge
binary patch records and application, server commands and chunk generation
workers, Maven-style mod lists and repositories, and console formatting. The
65% milestone adds class-file and cached annotation discovery, chunk I/O
coordination, Forge blockstate variants and composite models, runtime network
message handlers, and terminal command I/O. The 70% milestone adds classic
and finite fluid simulation, config editing, animation rendering adapters, OBJ
and Blitz3D loading, and item and fluid mesh generation. The 75% milestone adds
hosted launch sequencing, class transformers, mod container and API resolution,
client lighting and render services, startup prompts, and ZIP world backups.
The 80% milestone adds startup screen behavior, network helpers, sided thread
groups, world-state adapters, and vanilla inventory wrappers. The 85% milestone
adds loader diagnostics, config and startup UI adapters, registry helpers,
dependency ordering, and class remapping and transformation counterparts.
The 90% milestone adds hosted dimension and ticket management, fluid placement
and containers, extended block states, object holders, loader callbacks, and
additional client, capability and event adapters.

The port runs original JAR bytecode through client lifecycle phases and provides
native Mods screen interaction, configuration, event dispatch, registry reads,
and item, fluid, and energy APIs. Chromium checks exercise title-screen startup,
search and sorting in the native Mods screen, logo rendering, host actions, and
returning to the parent menu. The compiled-client harness also exercises the
singleplayer server-to-client exhaustion update and HUD drawing. These are
checks of ForgeJS features, not a list of supported mods.

ForgeJS supports selected Mixin method-edge injections (`HEAD`, `RETURN`, and
`TAIL`). Arbitrary ASM transforms and bytecode rewriting such as `@Redirect`
and `@Overwrite` are outside that mechanism. Custom Skies and connected
textures are supported resource-pack formats. Shader packs are not supported.

### Coremod startup groundwork

The startup loader now recognizes `FMLCorePlugin` declarations per JAR, reads
loading-plugin annotations, and has an interpreter-backed pipeline for chaining
`IClassTransformer` calls before a class definition is installed. Tests cover
real plugin discovery and transformer declaration, plus class-definition
ordering, exclusions and failure handling, and ordinary interpreter dispatch
through a lazily defined transformed class. To diagnose an original plugin's
startup dependencies, run:

```sh
node tools/forgejs/tools/probe-coremod.js <mod.jar> [library.jar ...]
```

By default this command runs plugin startup only. Add
`--transform <raw-name> <mapped-name> <input.class> <output.class>` to run the
transformer chain on a single class file without starting the game.

With ASM 6.0 (`asm`, `asm-tree`, `asm-analysis`, `asm-commons`, `asm-util`)
JARs in a directory, run the stock FoamFix regression:

```sh
FORGEJS_ASM_DIR=/path/to/asm-jars node --test tests/forgejs-coremods.test.js
```

The test uses a synthetic class with Forge's `BlockStateContainer.createState`
signature. It verifies that FoamFix adds `foamfix_mapper`, splices `createState`,
and runs the new body through an ordinary interpreter call. A second fixture
passes a non-null block across a dispatch slot, creates `FoamyBlockState`, and
verifies that two state creations reuse the same `PropertyValueMapper`.

To compare the same dispatch fixture with and without the stock JAR in Chromium,
build and open this standalone page (a successful run sets `window.result`
with the two outcomes):

```sh
node tests/fixtures/build-coremod-browser.js /path/to/asm-jars /tmp/coremod-fixture.html
```

This is a browser fixture, not an in-game test.

`jvm/native-coremods.js` supplies a dispatch adapter for compiler builds that
preserve method boundaries: those builds must provide original class bytes and
slot metadata, and route normal compiled calls through `dispatch`. Unchanged
classes keep the compiled implementation; transformed calls keep the native
receiver, with transformer-added instance fields stored per object. The test
suite exercises the adapter with a fixture slot. The shipped TeaVM client has
neither those generated slots nor matching transformable Minecraft definitions. Startup reports that missing backend explicitly instead of
running a coremod as if it were a plain mod. This is groundwork, not verified
in-game transformation support, and it does not change the milestone inventory.

### Native integration checkpoint

Lifecycle wiring does not change the file inventory. The compiled client
now posts client tick START and END from its own game loop, not a webpage
timer. The integrated server posts its own tick phases, runs world workers on
server ticks, and clears pending workers when it stops. The two logical sides
keep separate event buses. World transitions and server saves emit world
events, and native chunk load/unload emits chunk events; server chunk unload
also updates active farmland water tickets.

Resource managers call registered JAR listeners from their native listener
list. Selective listeners receive the active Forge predicate through that
callback. For explicit `ModelLoader.setCustomModelResourceLocation` item and
metadata registrations, native atlas reload collects loader and dependency
textures before stitching, then bakes against the stitched atlas. The native
item mesher selects the resulting model. Models that cannot be loaded or baked
leave vanilla rendering in place. `setCustomStateMapper` also routes explicit
block-state mappings backed by custom loaders through texture stitching and
baking with the block vertex format. Native block-model lookup selects the
baked result by state. Held and GUI item rendering honor a custom baked
model’s `handlePerspective` result, including a replacement model and an
optional matrix. This does not implement every built-in Forge loader or replace
all special renderers.

In the integrated server, biome decoration posts pre/post events and consults
Forge decisions for supported feature categories: flowers, grass, cactus,
reeds, lily pads, dead bushes and pumpkins. Standard ore generation posts its
own pre/post events and skips denied ore groups; sapling growth also honors
`DENY`. The overworld generator exposes initialization events for its map and
structure generators; replacements must be compatible with the concrete
compiled generator type. Nether and End generation also expose compatible map
and noise-generator replacement before their first chunk. Overworld and flat
population, Nether population, and End population emit scoped pre/post events.
Supported gates include lakes, dungeons, animals, ice/snow, Nether fire,
glowstone, lava, magma and quartz, and End islands and gateways. Population
pre-events bracket entry to the native call and do not promise Forge’s exact
RNG checkpoint. Valid water tickets keep server farmland hydrated on its
native update path; untracked blocks still use vanilla hydration.

## How a JAR runs

### 1. Read the mod contract and stage the client

`jar-meta.js` reads metadata for the launcher and Mods screen. `contract.js`
looks at class files and annotations to discover mod entry points, phase
handlers, subscribers, external references and coremod markers. The two jobs
are different: metadata helps display a JAR, while class analysis determines
what it asks the runtime to execute.

Inspect a Forge JAR without opening Minecraft:

```sh
node tools/forgejs/inspect.js path/to/mod.jar
node tools/forgejs/inspect.js path/to/mod.jar --json
```

A static inventory lists what the bytecode references, including paths a mod
might not take. It neither proves those references are bound nor demonstrates
that a mod fails on every unresolved reference listed. Check the actual run
report to see which path it took.

The launcher supplies the instance data to the patched game document. That
document loads the page bootstrap plus the runtime bundle. The epilogue is
inserted inside the decoded client script so it can access TeaVM's game
symbols in their real scope. A global script appended after the client loads
cannot reach those declarations just because they have recognizable names.

### 2. Initialize classes and interpret mod code

`jvm/classes.js` represents JAR classes and their members. `jvm/interp.js`
executes bytecode, maintaining locals, the operand stack and JVM value widths.
`jvm/bind.js` handles class initialization and invocation across JAR and host
objects. Method descriptors distinguish overloads and describe what crosses
the Java/JavaScript boundary. That distinction matters for APIs such as
`List.remove(int)` and `List.remove(Object)`, which have the same source name
but different behavior. The interpreter supports the instructions and standard
library paths implemented in the port, not the whole JVM or JDK.

`page/forge.js` mounts client bindings and dispatches the supported lifecycle
phases. `loader.js` and the runtime provide containers, sided proxies and
related loader behavior. During a phase the mod can use its own JAR classes,
ported Java libraries and Forge APIs. FML lifecycle payloads are distinct
from gameplay events passed through `MinecraftForge.EVENT_BUS`.

### 3. Bind Minecraft calls to the running game

Minecraft bytecode references commonly use SRG names such as `func_71410_x`.
The mapping table in `data/mcp-1.12.2.json` and `symbols/` translate and resolve
those references against the compiled client's names and class hierarchy.
`forge/client.js` is the call/field boundary. Known naming differences belong
in aliases or explicit bindings, not in a guess based on a coincidentally
matching method name.

These are different failure cases:

- A mapping can exist even though TeaVM pruned the method from this build.
- A scope function can exist but need a receiver, argument conversion, or an
  exact descriptor to distinguish an overload.
- A ported JavaScript value can behave correctly in the interpreter while a
  native consumer needs a real compiled-client object or array.
- A method may be callable at the right game phase but not from a timer. Some
  TeaVM calls can suspend and need the client's scheduler and continuation.

When a member is unavailable, the useful report is the exact class, method or
field, and descriptor. If the runtime can implement the missing operation in
terms of verified native members, that belongs in a generic bridge. A missing
binding should not be turned into a success return merely to push one JAR
through startup.

## Ported APIs and their limits

### Lifecycle, events and configuration

`eventbus.js` provides listener registration, priority ordering and delivery
rules including cancellation and `receiveCanceled`. `forge/gameplay-events.js`
contains typed event and lifecycle payloads. A payload can have the correct
constructor, inheritance and result handling without having a corresponding
native engine firing point. This applies especially to terrain, render and
server events. Constructible FML server payloads likewise do not establish
that the integrated server emits the full Forge lifecycle.

The configuration port reads and writes the Forge `.cfg` dialect and lets
stored values override defaults. Mod metadata, loader state, version
comparison/ranges and dependency parsing are available on supported paths.
Those dependency utilities do not enforce the complete Forge dependency graph
and ordering. Error counterparts cover message, cause and catch ancestry, not
all enhanced Forge error formatting.

### Registries, crafting and gameplay helpers

Read-only views expose vanilla registry keys, values, iteration and reverse
lookup over native entries. The views are not a general Forge registration,
remapping or synchronization implementation. Ore dictionary lookups, brewing
and furnace APIs cover ported data and operations; not every native crafting
or brewing call is redirected through those APIs. `RecipeMatcher.findMatches`
computes a one-to-one assignment of inputs to recipe predicates. It does not
register a recipe or install a crafting hook.

### Item, fluid and energy storage

`ItemStackHandler` tracks slots, limits, insertion remainders and extraction.
Simulation lets a caller check a transfer without changing inventory or NBT.
The range and combined wrappers translate slot indices, the sided wrapper
checks directional rules, and player and entity equipment wrappers reach the
appropriate native inventory or equipment slots when the client exposes them.

`FluidTank` handles transfer, NBT, fill/drain controls and live tank properties.
Empty and void handlers retain no fluid. Concatenated handlers try children in
order and keep a drain to one fluid; fluid-map handlers route typed requests
by fluid. Item fluid handlers store fluid in the passed item's NBT. The partial
and all-or-nothing templates have different transfer rules and support
consumable and swap-empty variants. Energy storage implements capacity and
transfer limits, also with simulation.

The capability manager registers a
capability by its interface type and supplies its factory and NBT storage hooks.
It scans JAR annotations for static capability fields and callbacks, and injects
registered capabilities at those sites. A dispatcher queries explicit providers
in order (parent first) and serializes those that implement the NBT contract.
Native world and chunk load and integrated-server entity hooks gather providers
via `AttachCapabilitiesEvent`. Supported native hosts without a lifecycle hook
gather them on the first capability query. Providers are scoped to each runtime
and object instance. Typed JAR subscribers with a concrete class argument are
filtered by the event’s declared generic type. Native `ForgeCaps` persistence,
stack copy propagation, and item-supplied default providers are not wired. Stock
stacks do not gain a fluid capability just because the item fluid handler exists.

### Model states, transforms and block properties

Model states can look up named or wrapped parts, apply a default state, compose
transforms, and scope a state to the indexed children of a multi-model state.
The transformation counterpart covers matrix and component construction,
composition, inversion, and transforming vectors. General decomposition of
arbitrary matrices and the full set of rendering conversions are separate
paths. Joint clips provide identity or delegate sampling to a model clip; they
are usable without installing a full animation state machine.

Baked model wrappers forward calls to an existing model. That is distinct
from registering model loaders or wiring into native model baking. Unlisted
float properties support range and predicate validation, and a property adapter
exposes a listed property's name, type and allowed values through the unlisted
contract. Registry delegates keep a type and a name while allowing their
referent to change. They are not a native registry remapping pipeline.

### Crafting, config elements, and explicit world services

The crafting API registers condition, ingredient, and recipe factories separately.
A JSON context resolves mod-local names and ingredient constants. Compound
ingredients aggregate alternatives; ore ingredients read live ore registrations;
NBT ingredients compare item identity, damage, and the item's shared tag without
comparing stack count. Shaped ore recipes check offsets and mirroring, and
shapeless recipes use an assignment matcher so an overlapping ingredient does
not consume the only input another ingredient can use. The factory API does not
by itself scan the client's recipe assets or install native recipes.

Config elements expose categories, visibility, typed property lists and defaults.
Dummy elements provide configurable entries without needing a backing file.
These are the models that a config screen can consume, not a new screen renderer.
Vertex consumers can forward metadata, transform positions and normals, and
assemble four vertices into a quad. They are explicit rendering APIs, not a
replacement for native model loading or tessellation.

Selective reload supplies resource predicates to compatible reload listeners.
Ticket managers support validation, invalidation and master/secondary chunk
membership. Explicit farmland queries are scoped to their server world. Worker
callbacks can yield until the next tick; tick and unload calls are explicit,
not new hooks installed on the stock server. Fluid blocks can be wrapped as
handlers with simulated placement or drainage. The username cache uses the
virtual game directory and exposes a read-only snapshot.

### Custom registries, model loading, and configuration controls

`RegistryBuilder` creates an explicit Forge registry with a type, name, ID range,
and optional default entry. Registry stages support key and type lookup,
callbacks, and snapshots. Namespaced wrappers expose these registries through
Minecraft's registry method shapes. Registration and missing-mapping event
payloads carry the registry's generic type; missing mappings support per-mod
filtering and validated remap targets. These are explicit registries and event
contracts, not a native save migration or a replacement for the client's
vanilla registries.

Custom model loaders can opt in to locations, cache returned models, and
contribute dependency and texture lists to registered item models. The registry can detect competing
loaders and alias cycles. Perspective wrappers and baked item models expose
camera transforms and GUI-specific quads. The vertex helpers pack and unpack
attributes and write completed quads to a buffer. These paths do not replace the compiled client's entire asset pipeline.

Forge config controls provide button text fitting, checkbox toggling, Unicode
labels, slider callbacks, and tiled button backgrounds. Field wrappers and
type adapters connect reflected config fields to backing properties. The world helpers post to the appropriate Forge bus; supported native generation sites are listed in the integration checkpoint above.

### Permissions and animation

`PermissionAPI` supports registration after pre-init with a handler chosen
through pre-init. Contexts describe the player, world, area, target or block;
block state is looked up on demand. Operator checks require a trusted server
adapter. Profile metadata supplied in the browser is not proof of operator
status.

The animation value classes support time expressions, constants, variables,
composition, lazy parameter resolution and event ordering. They do not
install an animation state machine or renderer/model pipeline. The JSON
adapters for time values are not part of this ported subset.

### Resources, rendering and networking

Mod assets follow resource paths under `assets/<namespace>/`. Forge 1.12.2's
mod packs are not intended to appear as a separate toggle in the
Resource Packs screen. ForgeJS has selected mod pack and texture loading paths;
this is not a guarantee that any JAR's custom atlas entries or models will
load. Custom Skies and CTM read supported files from the game's mounted packs
in resource-manager priority order. They do not infer what is active from
repository files, display names or launcher storage.

The HUD and tooltip integration uses native draw positions and game state.
For the tested exhaustion path, the integrated game updates exhaustion on
its server side and the mod sends a payload through the player's native
connection. The client dispatches it to the JAR's registered message handler;
it does not estimate exhaustion from movement. In supported singleplayer
paths the server runtime is separate from the client runtime, so their JAR
statics and listeners are not shared. In play state, registered simple channels
can send client `IMessage`s through native `CPacketCustomPayload`, and the
integrated server dispatches server-side discriminators or raw event-channel
packets. A server-side `IMessageHandler` may return an `IMessage` to reply
to the requesting player on the same channel. The native send can suspend
without invoking the handler twice. The native hook leaves vanilla and FML control channels alone and
copies payload bytes without advancing the native reader. The compiled-client
test exercises packet construction and integrated-server dispatch; it does not
establish compatibility with a remote Forge server. During bridged server
events and inbound packet handlers, `sendToAll`, `sendToDimension`, and
`sendToAllAround` select recipients from the integrated server’s live player
list. `sendToAllTracking` uses the native entity tracker for an entity or the
native chunk watch list for a `TargetPoint`; it does not substitute a distance
check. ForgeJS on Realms servers is not implemented.

### Remote Forge handshake through a compatible gateway

After the normal Eagler WebSocket login, ForgeJS recognizes an incoming Forge
1.12 `FML|HS` hello on that connection. It sends channel registration, the
loaded mod list, and acknowledgements as native play-state custom payloads,
and blocks `Join Game` if an active Forge handshake has not completed. Vanilla
connections that never send an FML hello do not enter this path.

The [private ForgeJS gateway](gateway/README.md) supplies the Java-side FML
login marker and forwards FML payloads in both directions. The browser does
not open a raw Minecraft TCP connection. The bundled gateway supports offline
Java backends only; its WebSocket endpoint must be kept private. Registry
snapshots are checked against supported client IDs; unknown registries,
missing entries, overrides, and remaps are rejected rather
than applied. The compiled-client fixture verifies packet exchange and the
Join Game gate, but no live gateway/Forge server join has been verified.

## Development and testing

### Where to work

| Path | Responsibility |
| --- | --- |
| `contract.js`, `inspect.js`, `jar-meta.js` | Mod contract inspection and launch metadata. |
| `jar-store.js`, `jar-panel.js`, `tools/list-jars.js` | Local JAR storage, instance UI, repository manifest. |
| `jvm/` | Interpreted classes, instruction execution, initialization and calls. |
| `symbols/`, `data/mcp-1.12.2.json`, `forge/client.js` | Native class/member resolution and invocation. |
| `forge/runtime.js`, `forge/loader-api.js`, `forge/versioning.js` | Main port dispatch, loader APIs and version handling. |
| `eventbus.js`, `forge/gameplay-events.js` | Event bus and payload contracts. |
| `forge/items.js`, `forge/fluids.js`, `forge/fluid-handlers.js`, `forge/energy.js` | Storage and inventory API counterparts. |
| `forge/permissions.js`, `forge/animation-values.js`, `forge/recipe-matcher.js` | Contexts and permissions, animation values, recipe assignment. |
| `forge/model-state.js`, `forge/capabilities.js`, `forge/property-api.js` | Model state and transforms, capability registration and dispatch, properties and registry delegates. |
| `forge/crafting-api.js`, `forge/config-elements.js` | Factory dispatch, ingredients, ore recipes and config entry models. |
| `forge/world-tickets.js`, `forge/selective-reload.js`, `forge/vertex-pipeline.js` | Explicit world tickets and workers, selective reload, and vertex consumers. |
| `forge/custom-registries.js`, `forge/model-loaders.js` | Explicit custom registries, stage snapshots, model loading and perspective contracts. |
| `forge/config-reflection.js`, `forge/config-widgets.js`, `forge/forge-helpers.js` | Config field adapters and controls; terrain and item-stack helpers. |
| `forge/packs.js`, `forge/textures.js`, `forge/customsky.js`, `forge/ctm.js` | Resource and rendering paths. |
| `forge/network.js`, `page/forge.js` | Network APIs and their startup/client integration. |
| `forge/gui/mod-list.js`, `page/epilogue.js` | Native Mods screen and compiled-client hooks. |
| `page/boot.js`, `page/runtime.js` | Page startup/diagnostics and generated browser bundle. |

Use upstream 1.12.x behavior as the reference for an API. Bind by owner and JVM
descriptor. Test the real observable behavior: for a transfer, check both the
simulation and the committed operation; for a new event payload, test the
listener inheritance, cancellation or result as appropriate. Then test the
native firing point separately if the change adds one. Avoid mod IDs as runtime
behavior switches. Use mod-specific JARs as integration fixtures, not as API
implementations.

### Test commands

Run from the repository root:

```sh
npm run test:forgejs
node --test tests/forgejs-{runtime,jvm,page,instance,loader-api,mod-list,storage-permissions,next-batch,model-capabilities,ticket-reload-crafting,custom-registries,50-api,55-api}.test.js
node tools/forgejs/tools/build-page-bundle.js
git diff --check
```

The aggregate ForgeJS suite and the focused Node tests cover runtime behavior,
launch configuration and startup integration without requiring a browser.
The brace expansion in the focused command uses Bash; in another shell,
pass the test paths explicitly. Rebuild `page/runtime.js` after changing its
inputs. Do not hand-edit the generated bundle. `npm test` is the wider launcher
suite and should be reported separately.

For paths that require the compiled game, use the scripts defined in the root
`package.json`:

```sh
npm run test:live-client
npm run test:live-mod
npm run test:live-mixin
```

Those harnesses exercise the compiled client and relevant JAR paths. They do
not replace a browser test of a real world or menu interaction. For a Mods
screen browser check, start at the title screen, open the list, select a mod,
search, change sort direction, and return via both Done and Escape. For a logo
check, use a JAR with a valid declared logo. Check Config/Disable separately
with host actions installed; disabled controls without host actions are not
a mod-load failure.

## Troubleshooting

| Symptom | What to check first |
| --- | --- |
| No Mods button | Confirm you launched the ForgeJS instance instead of the raw vanilla URL. Check whether the client patch loaded. |
| JAR is not listed | Check the instance's enabled JARs, Minecraft version and loader type; confirm local uploads are present in the current browser profile. |
| JAR is listed, but does nothing | Check the lifecycle outcome and first exception. Metadata and a rendered logo do not exercise class initialization. |
| Missing texture or model | Check whether it is a screen logo, a mod-JAR asset, or an active resource-pack asset. These follow different loading paths. |
| Unbound method or field | Capture the exact owner, SRG/MCP name and descriptor, and whether the receiver was native or a JAR object if the log provides it. |
| Preview works but launcher does not | Compare JAR selection, entry point and native startup ordering. The standalone gate is not enabled by the normal launcher. |

The browser console and `window.__forgejsRun` are useful for tracking per-mod
startup. Include the JAR filename and version, the phase that failed, the
first exception or unresolved symbol, and whether a title screen or actual
world was reached. A section around the first failure plus the nearby call
trace is more useful than an entire unfiltered console log. Native errors
while the client is shutting down can be consequences of an earlier failure.

Treat Java library and native Minecraft errors as separate binding layers. For
example, passing a Java regex call says nothing about whether a later native
registry lookup succeeds. The regex bridge implements compilation, splitting,
and selected matcher operations as shared runtime APIs.

## Source-file milestones

The denominator counts Java source files under upstream Forge 1.12.x's
production `net/minecraftforge` tree. A file with nested classes still counts
as one. A reference with no implemented contract does not count. Extending a
file already counted does not add another file, and Java-library shims,
Minecraft bindings, generated bundles and native hooks add nothing to this
numerator by themselves.

| Files | Batch |
| ---: | --- |
| 60 | Baseline and initial world, block, entity and living event batch. |
| 73 | Player events and the two native mod-list GUI counterparts. |
| 105 | More entity-item, minecart and living event contracts. |
| 139 | Client, chat, player, brewing and terrain events. |
| 174 | Sound, gameplay, capability, UI and terrain events; fluid and energy APIs. |
| 209 | FML lifecycle payloads, version utilities, loader metadata/helpers and errors. |
| 244 | Permission/context types, item handlers and wrappers, fluid tanks and properties. |
| 253 | Five fluid handler counterparts, three animation counterparts and `RecipeMatcher`. |
| 278 | Fifteen model/state and joint-clip counterparts, five capability counterparts, three property counterparts and two registry delegates. |
| 313 | 35 additional crafting, ticket, reload, vertex, config, fluid and utility counterparts. |
| 348 | 35 additional registry, model, config, terrain, event and data counterparts. |
| 384 | 36 world-data, entity, rendering, animation, inventory, selector, timing, graph and GDiff counterparts. |
| 418 | 34 handshake, binary patch, command, repository and terminal counterparts. |
| 453 | 35 discovery, chunk I/O, blockstate/model, runtime channel and terminal counterparts. |
| 487 | 34 fluid block, config screen, animation, geometry and mesh counterparts. |
| 522 | 35 launch, transformation, rendering, mod-container, startup and backup counterparts. |
| 556 | 34 startup screen, network, world, thread and inventory counterparts. |
| **591** | 35 loader UI, diagnostics, registry, ordering, remapping and transformation counterparts. |

The [75% inventory](milestones/75-percent.txt) records 35 additions after 70%.
`launchLifecycle` and `classTransformers` cover hosted launch sequencing and
classfile access, side and optional API transforms. `blockLighting` and
`clientRender` cover light sampling, ambient occlusion, cloud draw planning,
render caches and client commands. `modContainers` resolves API packages and
dependencies and exposes hosted class-loader and container adapters.
`startupServices` provides queries, diagnostics, tracing and certificate
fingerprints. `worldBackup` emits a standard stored ZIP, in memory, through
the host filesystem adapter. It does not support ZIP64.

### Progress toward 100%

The [current inventory](milestones/100-percent-progress.txt) adds all 11
upstream `package-info.java` counterparts. `hostedServices.packageContracts`
exposes each package's nonnull parameter and return defaults and an opt-in
validator for adapter calls. It matches exact packages, honors explicit
nullable overrides, and does not change Java call semantics in production.
These entries represent metadata contracts, not new executable Forge classes.

Four runtime contracts are now inventoried as well. `IContextSetter` scopes
the active mod to the registering listener's owner and restores the prior
context on failure. `IGenericEvent` type filtering is shared by instance and
automatic static subscribers. `FluidTankPropertiesWrapper` reads live tank
state and returns a defensive copy of its contents. `LoaderException`
implements the message and cause semantics of its four Java constructors.
Simple channels exercise interpreted `IMessage` serialization and
`IMessageHandler` dispatch, including an already-instantiated handler.
`IFMLLoadingPlugin` and `IFMLCallHook` receive separate early-startup data
maps, with setup hooks called after plugin injection. The default browser
client still needs a class-definition backend for coremods. `SideOnly`
checks the declared Forge enum and uses the same side filter across JAR
transformations and annotation discovery.
Interpreted `ICapabilityProvider` and `INBTSerializable` implementations
round-trip through `CapabilityDispatcher`. Hosted plant queries call both
`IPlantable` methods without patching native plant growth. Custom client
`IResourceType` markers are selected by identity and are unavailable to
server-side class probes. Runtime-visible `@Cancelable` now drives
cancellation through interpreted event construction and hosted bus dispatch.
Package `@API` discovery excludes the versioned provider from its own
dependants. `@Optional` strips missing integrations from class definitions.
`DummyModContainer` supplies passive metadata and version information without
registering itself on the lifecycle bus.
`ForgeHooks` dispatches living fall and jump events; `ForgeHooksClient`
exposes render-last and FOV callbacks. These are partial hook surfaces, not
patches to every native call site. The `IForgeRegistry` default collection
method also works with interpreted implementations and preserves overrides.

The [historical inventory](milestones/historical-baseline.txt) now names all
278 previously aggregate entries without adding them to the count again. The
[reference map](milestones/historical-baseline-evidence.tsv) records a Git
revision and path for each. Event families were matched against the runtime's
constructor and payload definitions, collapsing nested event types to their
outer Java source file. Loader, item, fluid, permission, and other contracts
were matched against their implementations and milestone notes. The final three entries are `Config`, `LoadController`, and `Mod`.
Classfile fixtures verify config defaults and mod metadata discovery. The
hosted lifecycle controller exposes the current phase and active containers;
it does not replace the native Forge loader.

```sh
node tools/forgejs/tools/audit-coverage.js /path/to/MinecraftForge-1.12.x --list-unmapped
node tools/forgejs/tools/audit-coverage.js /path/to/MinecraftForge-1.12.x --require-complete
```

The strict check fails unless every upstream path is named once and no
unnamed historical entries remain. Passing it would establish an exhaustive
source inventory, not complete Forge behavior or support for every mod.

### 95% additions

The [95% inventory](milestones/95-percent.txt) adds thirty-five
counterparts since the 90% milestone. `createRuntime().createHostedGameData(host)` stages, freezes and
restores the active hosted registries, refreshes delegates and supports ordered
registry-event dispatch. Native registries and remote snapshot remapping are
not changed. Hosted `GuiConfig` emits typed config change events through an
optional host bus; a `DENY` result suppresses only the post-change event.
`hostedServices.serverLifecycle.FMLServerHandler` sequences dedicated-server
loader callbacks and handles startup confirmations through a cooperative
command adapter; it is not installed into the browser's integrated server.
`embeddedNetwork` adds a named hosted channel pipeline, indexed packet codecs,
origin-scoped asynchronous replies, network events, and server-side multipart
packet generation. `entitySpawn` applies registered entity spawn data through a
host world-thread adapter. `libraryManager` selects artifacts and scans legacy
candidates through host adapters, without downloading files. `languageAdapters`
implements hosted Java factory and Scala singleton/proxy behavior. None of
these adapters enables native desktop LaunchWrapper or makes an unsupported
coremod load in the browser. The JAR launcher now discovers public static `@Mod.EventBusSubscriber`
methods and registers them before pre-init, filtering by owning JAR, mod and
physical side. The event bus calls a configured exception handler before
rethrowing the listener failure. Hosted FML mod containers add metadata and
language-adapter lifecycle dispatch; the hosted internal network handler and
outbound handler add mod-list diagnostics, status metadata, explicit packet
forwarding and embedded output routing. They do not replace the native gateway
or its handshake state machine. The JAR launcher also discovers side- and owner-filtered `@SidedProxy` fields
outside the main mod class, with Forge's conventional nested proxy fallback.
Interpreted exit and security-manager replacement calls are trapped; this
policy is not a desktop JVM security manager. `createHostedFMLContainer(host)` adds the FML save compound: saved mod
versions, registry ID/alias records, legacy-format reading, and missing
mapping diagnostics. The hosted `GameData` stage validates all supplied
registries before restoring IDs in place. `fmlWorldData.WorldDataHandler`
coordinates injected containers and backup confirmations through a host NBT
adapter. This is not installed in the compiled client's `level.dat` reader;
it does not update native registries or change the remote handshake. Interpreted JARs can now register `GameRegistry` fuel handlers, entity-selector
factories and weighted world generators. Explicit runtime calls exercise
Forge's fuel event/legacy precedence and Java-compatible chunk seeding.
Native furnace, command-parser and chunk-generation call sites are not hooked
by these bindings. Public `@NetworkCheckHandler` methods in interpreted JARs now receive a
per-handler copy of the remote mod-version map and a Forge `Side` before the
client acknowledges the remote Forge mod list. Hosted `IFMLSidedHandler`
delegation supports world threads, client connections, sided packet events
and client-only operations through an explicit `sidedHost` adapter. It does
not install a new native server or status-query hook. `FMLCommonHandler` now builds sided tick payloads (including the existing
compiled-client tick path), exposes hosted mod lookup and branding, and
registers crash details. `FMLClientHandler` adds hosted server-list Forge
metadata, compatibility diagnostics, and deduplicated texture errors. These
server-list and texture reporting APIs do not install native ping or texture
loader hooks. Hosted `Yggdrasil.login` exchanges legacy development launch
arguments through an explicit authentication adapter. It does not contact Mojang
or change browser launcher authentication. The JAR class pipeline now promotes
classes and non-private methods with runtime-visible `@SubscribeEvent`
annotations to public and rejects private subscribers. It does not rewrite
compiled client classes in the default browser launch. The default mod JAR
pipeline now runs `EventSubscriptionTransformer` for event subclasses whose
ancestry is visible in raw JAR headers or known hosted event types. It generates
annotation-derived boolean queries without overriding existing methods. It does
not generate JVM listener lists or constructors or transform compiled client
classes.
`TerminalTransformer` now runs after mod transformers on eligible JAR
classes. It reports and reroutes direct exit calls to the hosted exit trap;
it cannot terminate the browser. Hosted `ForgeModContainer` saves dimension
data and fluid defaults through its host, handles Forge-only config changes,
and refreshes caches after remaps. It is not wired to native world saves.
Interpreted `IEventListener` implementations can now register on hosted
listener lists, run in priority order, and unregister by Java object identity.
Hosted `IRecipeContainer` exposes the live crafting matrix and result inventory
through Java-interface calls. The hosted `FMLFolderResourcePack` reads a mod
folder through a directory adapter, with logo lookup and fallback metadata.
Neither adds a native recipe-book or filesystem hook. Hosted `FMLFileResourcePack`
snapshots the archive index while exposing Forge pack metadata, logo and container
identity. The browser JAR launcher registers each mod's owning archive by mod ID
before construction; interpreted mods can use `FMLClientHandler.getResourcePackFor`
to query domains and open resource streams. This does not change native resource
pack ordering or mounting. Simple-network dispatch now uses `MessageContext` with read-only side
and handler fields and checked sided accessors. `ITeleporter` can invoke hosted
or interpreted placement callbacks without a native dimension-transfer hook.
The audited source-file target of 661 has been
reached.

### 90% additions

The [90% inventory](milestones/90-percent.txt) records 35 new production Java
source counterparts. They are callable under `createRuntime().hostedServices`:

- `gameHostExtras`: hosted enum extension, bucket model/color registration,
  client commands and render context, dimension registration and unload,
  internal lifecycle callbacks, minecart/shearing/armor contracts, annotation
  config synchronization, and default energy capability storage.
- `fluidHostExtras`: simulation/commit transfer, block and liquid placement,
  bucket handlers, and universal bucket data and creative entries.
- `stateHostExtras`: extended block state, object-holder refresh and model clip
  lookup; `loaderHostExtras`: GUI factories, selector predicates, fuel and
  deterministic world generation callbacks, crash details, logging and dummy
  containers.
- `lifecycleHostExtras`: in-memory chunk tickets, clipped scrolling-list
  behavior, sparse item capability storage, selected event factory methods,
  and animation event polling.

These are hosted counterparts, not complete Java APIs or new automatic hooks
in the compiled game. Hosts supply rendering, registry, NBT and world adapters.
Chunk tickets do not persist across world reloads in this implementation; the
universal bucket does not install native right-click handling, and the enum
helper does not mutate native enums. The audit checks upstream membership and
uniqueness across the named historical baseline and later milestones. The
[100% audit plan](#progress-toward-100) describes the remaining unmapped paths. Gateway verification still uses a local protocol fixture,
not an end-to-end browser join against a real Java Forge server.

### 85% additions

The [85% inventory](milestones/85-percent.txt) records 35 additional upstream
source paths. The new hosted services are:

- `loadingSupport`: default, FML and Forge config factories, update badge
  placement, and cooperative splash lifecycle.
- `loaderDiagnostics`: dependency and crash reports, mod ownership lookup,
  and hosted world-data and save-inspection callback dispatch.
- `registryExtras`: item stack holder injection, villager career and trade
  registration, dye lookup, recipe ordering, mod ordering, and seekable I/O.
- `forgeRemapping`: SRG name and descriptor mapping, inherited member lookup,
  field type and lambda remapping, marker interfaces, and field redirect
  transforms for item blocks, item stacks, and potion effects.

The field redirects and marker transforms edit class bytes and are tested on
synthetic Java 8 classes. The sound transform currently only adds the
`Source.removed` field; it does not rewrite the Library or StreamThread loops.
The general deobfuscation adapter requires a host class rewriter, and LZMA
input requires a host decoder. The hosted sanity policy consumes verified
fingerprints supplied by its host; it does not verify JVM JAR signatures.
The hosted screens, registry callbacks, and transforms are not installed as
new global native hooks in this batch.

### 80% additions

The [80% inventory](milestones/80-percent.txt) lists 34 new upstream paths.
The hosted APIs are available from `createRuntime().hostedServices`:

- `startupScreens`: notification and confirmation actions, backup-before-load
  gating, and diagnostics for duplicate, missing, incompatible, and cyclic mods.
- `networkSupport`: variable-width integers and UTF-8 (`ByteBufUtils`), channel
  event forwarding, opt-in packet dumps, sided GUI dispatch, and spawn-data
  adapters. The primitive/string codec calls and event forwarding are used by
  the JAR runtime.
- `worldHostAdapters`: sided cooperative threads, a throwing event bus, block
  snapshots, delayed capability-NBT attachment, per-dimension save delegation,
  and hosted fake-player identity caching and cleanup.
- `vanillaInventory`: double-chest slot routing, hopper cooldowns, and sided
  inventory capability lookup and transfer helpers.

These additions are partial counterparts. The hosted screen models are not all
installed as native game screens, inventory wrappers are not automatic hopper
patches, fake players are not native entities, and cooperative threads are not
JVM threads. Run `node --test tests/forgejs-80-api.test.js` for the focused
behavior checks. To validate the listed deltas against an upstream checkout, run
`node tools/forgejs/tools/audit-coverage.js /path/to/MinecraftForge-1.12.x`.
The audit checks that each inventoried path exists upstream and appears only
once, including paths already reconstructed from the historical baseline.

### 75% wiring status

- Browser client and worker startup now use JAR discovery and the launch
  handler. The definition pipeline applies side and optional API transforms,
  manifest access rules, and binary patches when the backend supplies them.
  Discovery reads class bytes without defining them. Duplicate IDs fail startup; Minecraft
  version mismatches appear as warnings to preserve existing 1.12-targeted
  browser instances.
- When a coremod-capable backend is supplied, the pipeline also invokes the
  original plugin-declared access transformers and constructs declared mod
  containers. The stock FoamFix browser fixture exercises that path. The
  shipped TeaVM build still lacks the original class definitions and preserved
  `createState` dispatch needed for normal gameplay. It still rejects a
  coremod launch rather than silently running it without transforms.
- Native chat dispatch runs registered client commands before sending text.
  Native world-pass and block-layer calls scope the renderer context exposed by
  `MinecraftForgeClient`, and the player FOV path posts `FOVUpdateEvent`.
  The client merges Forge command candidates into the native tab-completion
  response when vanilla sends a request. Local matches can also complete without
  sending a request.
  Dimension providers can replace native sky, cloud, and weather rendering via
  `IRenderHandler`, with vanilla fallback when no handler is registered. The
  Forge light pipeline is on by default. Set
  `__forgejsConfig.forgeLightPipelineEnabled = false` before launch to use
  vanilla lighting, or change the corresponding `ForgeModContainer` field
  from a mod. The native hooks replace flat and smooth lightmaps and supply
  smooth ambient-occlusion multipliers. Vanilla still handles geometry, tint,
  and the final color writes.
  Face batches reuse the last block’s light samples within each chunk rebuild.
  Chromium verified both paths on terrain streamed by the integrated server
  and meshed by the ordinary client render loop. The verification did not call
  the block dispatcher directly or inject client chunks.
- Full client chunk packets post `ChunkEvent.Load` after native decoding, not
  when the empty chunk is allocated. Partial updates do not post load events.
  Replaced or removed chunks and chunks discarded on world exit post unload
  once per loaded chunk.
- `forgejsClient.backupForgeWorld(folder)` writes a ZIP next to a stopped
  singleplayer world's save through the same VFS as the save picker. The backup
  runs in memory (128 MiB input limit), and is available from Edit World.
  It requires `level.dat`, rejects overlapping backups of the same save, and
  checks that the new archive exists in the VFS before reporting success.
  **Restore Backup** in Edit World restores a ForgeJS ZIP from that directory
  into a new save, without overwriting an existing world. The API is
  `forgejsClient.restoreForgeWorld(zipFilename, newFolder)`. The restore checks
  archive paths and CRCs before writing, verifies `level.dat` with the native
  save loader, then adds the save to the world list. Reopen Singleplayer to
  refresh the picker.
- Injected containers with an accepted `registerBus` receive FML lifecycle
  events on their own Guava-style channels. The integrated server emits startup
  and shutdown callbacks. `Starting` runs after world and player-save setup,
  before the server marks itself running; `Started` follows successful startup.
- Interpreted `StartupQuery` uses browser dialogs on the client. The worker
  needs an explicit `__forgejsConfig.startupQueryResult` (`confirm` or `cancel`)
  for confirmations. Launch output from
  interpreted Java `System.out` and `System.err` carries interpreter call-site
  context when available.
- A launch can pin the exact JAR bytes: set `sha256` on a trusted launch JAR
  entry and optionally set `requireJarSha256: true` to reject unpinned JARs.
  Pins are checked before archive parsing on both client and worker. A mod
  declaring `@Mod(certificateFingerprint=...)` gets a fingerprint violation
  event before pre-init when ForgeJS cannot establish a matching signer.
  SHA-256 byte pins are not Java signer certificates. Java signed-JAR trust
  verification and the desktop LaunchWrapper tweaker chain remain incomplete.

The [70% inventory](milestones/70-percent.txt) records the additions in six
hosted services. `fluidBlocks` handles displacement, finite quanta transfer,
classic source recovery and container dispensing. `configScreens` provides
validation, default/undo, selection, array editing and restart notifications.
`animationRender` samples animation time and passes poses to item, entity and
tile rendering adapters. `geometryModels` reads OBJ materials and BB3D chunks,
and samples BB3D joint keys. `itemMesh` generates and pipes quads;
`specialModels` builds item, bucket, fluid and missing-model geometry and
provides delegate-based item model lookup. This is hosted coverage: the new
flows do not yet replace the native renderer, config screens or world fluids.
The BB3D path parses mesh and bone data but does not perform full in-game
skinning, and the hosted fluid mesh is not a native fluid-render hookup.

The [65% inventory](milestones/65-percent.txt) records the new hosted paths.
`forge/mod-discovery.js` discovers entrypoints in stock AppleSkin, FoamFix and
JEI JARs and reads cached FML annotation values. `forge/chunk-io.js` coalesces
reads and separates data loading from main-thread chunk publication.
`forge/blockstate-models.js` handles Forge marker-v1 properties, overrides,
weighted submodels, smart variant hooks and layered quads. Runtime dimension,
fluid and GUI packets and mod-version checking live in
`forge/runtime-network.js`; `forge/server-console.js` supplies hosted prompt,
completion and command handling. The tests use injected hosts: this does not
switch the live loader, renderer, chunk store, multiplayer transport or console
to the new paths.

The [60% inventory](milestones/60-percent.txt) lists the new files. The hosted
implementations are exposed under `createRuntime().hostedServices`:

| Source family | Implementation | Verified behavior |
| --- | --- | --- |
| FML handshake and completion | `forge/handshake.js` | Packet widths and discriminators, channel registration, client/server state exchange, local login, registry and mod rejection. |
| Class patcher | `forge/class-patches.js` | Read/write `.binpatch` records, Adler-32 checks, side selection, ordered GDiff application, cache isolation. |
| Server commands | `forge/server-commands.js` | Command/alias dispatch, permission-filtered help, dimension and TPS queries, generation spiral and save backpressure, entity listing and transfer requests. |
| FML libraries | `forge/library-repository.js` | Artifact paths and versions, linked snapshots, repository lookups, parent/child list flattening. |
| Terminal formatters | `forge/terminal-format.js` | Section-sign formatting, warning/error highlighting, and logger-name pattern selection. |

The hosted handshake tests use an in-memory transport; the separate remote
fixture exercises the compiled client packet path described above. The patch
manager takes **unpacked** Forge patch entries,
commands take an injected server adapter, and repositories take an injected file
store. The hosted patch manager does not load `binpatches.pack.lzma` or retrofit
coremod dispatch into the shipped TeaVM client. Automatic library installation
and native `/forge` command registration are not claimed here.

The [55% inventory](milestones/55-percent.txt) lists only newly counted upstream
files. These are working hosted paths, not a claim that all methods or vanilla
call sites are wired. The biome and entity registries do not replace vanilla
registries; the data fixer is callable but is not installed in the save pipeline.
Renderer factories, selectors, animation state machines and profiling have no
new automatic game hooks in this batch. GDiff supports in-memory patches, not
Forge’s desktop class patch manager or every file/stream overload.

Native integration and method coverage need separate verification; a source-file
milestone does not certify them.

The [50% inventory](milestones/50-percent.txt) lists the 35 additions. It
includes four previously uncounted crafting and advancement contracts.
Additional work in a previously counted file, such as the JSON type adapters,
does not increment the count.


The [45% inventory](milestones/45-percent.txt) lists the 35 new upstream files
one per line. The count is conservative: it excludes additional factory and
advancement-predicate work, marker-only contracts, and the native
`ResourceLocation` namespace binding.

The 40% batch adds these distinct upstream counterparts:

- **Model and joint contracts (15):** `HiddenModelPart`, `IModelPart`,
  `IModelState`, `ITransformation`, `Models`, `TRSRTransformation`,
  `MapModelState`, `ModelStateComposition`, `MultiModelState`,
  `SimpleModelState`, `BakedModelWrapper`, `IClip`, `IJoint`, `IJointClip`, and
  `JointClips`.
- **Capabilities (5):** `Capability`, `CapabilityManager`,
  `CapabilityDispatcher`, `ICapabilitySerializable`, and `CapabilityInject`.
- **Properties (3):** `IUnlistedProperty`, `Properties`, and `PropertyFloat`.
- **Registry delegates (2):** `IRegistryDelegate` and `RegistryDelegate`.

Matrix and Optional runtime support, nested classes, and integration with
existing provider interfaces are not counted as additional Forge files.

### JEI compatibility testing

Run `npm run test:live-jei` to boot the checked-in JEI 1.12.2 JAR against
the shipped TeaVM client and ForgeJS page loader. This is a startup probe,
not a recipe UI test. It exits nonzero on startup failure and reports the
mod's stage and first blocking binding. For interactive testing, generate
the single-JAR page with `node tools/forgejs/tools/build-jar-preview.js`
and serve `out/forgejs-jar-preview` over HTTP.

`npm run test:live-jei-preinit` checks the narrower milestone: the real JEI
`preInit` callback must return successfully. The headless harness initializes
TeaVM's calendar and timezone classes normally initialized by native `main()`;
without them, logging inside `TextureMap` construction fails before pre-init.
`npm run test:live-jei-init` also requires `init` to return and checks that
JEI registered a tickable texture in the compiled client's real texture manager.
The headless fixture constructs that manager and its resource manager without
booting WebGL. Full startup still stops in JEI's `loadComplete` resource callback
with a `NullPointerException`. These probes do not verify the recipe UI.

The native texture atlas now dispatches `TextureStitchEvent.Pre` before
stitching and `Post` after completion, including on launches without the
startup gate. The compiled-client regression checks event order and atlas
identity. JEI listens to `Pre` to create its GUI sprite descriptors; the
headless JEI startup probe still does not run the block-atlas reload that
would deliver that event during a browser launch.
