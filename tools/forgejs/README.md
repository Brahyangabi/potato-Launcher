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
- [Current coverage and verified mods](#current-coverage-and-verified-mods)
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
   Minecraft 1.12.2, not the Fabric build or a build for another version.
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

From the repository root, build the browser bundle and stage a known JAR:

```sh
node tools/forgejs/tools/build-page-bundle.js
node tools/forgejs/tools/build-jar-preview.js \
  AppleSkin-mc1.12-1.0.14.jar squeek.appleskin.AppleSkin appleskin
python3 -m http.server 8051 --bind 0.0.0.0 --directory out/forgejs-jar-preview
```

Open the server's URL and interact with the canvas if the browser is waiting
for input. The builder writes `out/forgejs-jar-preview/index.html`; rerunning it
for a different JAR replaces that entry point. With no arguments it stages
`jei_1.12.2-4.24.0.1043.jar`. Use separate output copies and ports if you need
both previews at once.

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

## Current coverage and verified mods

**253 of 695 upstream Forge 1.12.x Java source files (36.4%)** have a partial or
complete ForgeJS counterpart. This is a breadth measure, not a measure of
complete method coverage or working mods. The next source milestone is
**278/695 (40.0%)**. Porting work is paused.

| Check | Observed result | Not established by the check |
| --- | --- | --- |
| AppleSkin 1.0.14 startup | Chromium reached the title screen. The native Mods screen passed selection, search, both sort directions, Done and Escape. | Every AppleSkin feature, or compatibility with other JARs. |
| AppleSkin exhaustion and HUD | Compiled-client coverage follows the singleplayer exhaustion update from the integrated server to the HUD. A separate browser smoke check observed the underlay changing after movement. | General Forge server lifecycle or packet transport. |
| Mods logo and host actions | A separate browser check displayed a real logo from `zume-1.2.2.jar` and exercised registered Config and Disable callbacks. | That Zume ran in-world, that Forge config factories are discovered, or that JARs can unload. |
| JEI 4.24.0.1043 | The preview passed the previous Java regex blocker, then stopped in `loadComplete` at **748,109 interpreted calls** on native `ResourceLocation.getNamespace()` (`func_110624_b`). | A playable JEI session, recipe browsing, or custom resources. |
| Forge APIs | Focused runtime tests and the ForgeJS regression suite validate the ported paths. | Native firing points for every event, or coverage of every method in a counted file. |

Some limitations apply across subsystems. ASM coremods cannot transform this
already-compiled JavaScript client. The Mixin bridge supports selected method
edge injections, including `HEAD`, `RETURN` and `TAIL`; it does not implement
arbitrary bytecode rewriting such as `@Redirect` or `@Overwrite`. Shader packs
and the full Forge mod handshake are outside the currently implemented paths.
Custom Skies and connected textures are pack formats, not evidence that OptiFine
itself runs.

## How a JAR runs

### 1. Read the mod contract and stage the client

`jar-meta.js` reads metadata for the launcher and Mods screen. `contract.js`
looks at class files and annotations to discover mod entry points, phase
handlers, subscribers, external references and coremod markers. The two jobs
are different: metadata helps display a JAR, while class analysis determines
what it asks the runtime to execute.

For example, inspect the original AppleSkin JAR without opening Minecraft:

```sh
node tools/forgejs/inspect.js AppleSkin-mc1.12-1.0.14.jar
node tools/forgejs/inspect.js AppleSkin-mc1.12-1.0.14.jar --json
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

These APIs support **explicit** handlers. They do not automatically attach
capabilities to arbitrary native items, entities, blocks or tiles. The event
that carries capability providers is distinct from capability attachment in
the game. In particular, having item fluid handlers does not make stock
Minecraft stacks advertise the fluid capability.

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
mod packs are not intended to appear as a separate Fabric-style toggle in the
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
statics and listeners are not shared. This does not implement general
client-to-server Forge messages, broadcasts, a full Forge mod handshake, or
ForgeJS on Realms servers.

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
node --test tests/forgejs-{runtime,jvm,page,instance,loader-api,mod-list,storage-permissions,next-batch}.test.js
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

For the currently reproduced JEI failure, compare the run against the native
namespace getter error in the verification table. Passing the earlier regex
call is not evidence that recipes load in-world. The Java regex bridge covers
selected compilation, split and matcher operations; it is not a complete
Java regex implementation.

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
| **253** | Five fluid handler counterparts, three animation counterparts and `RecipeMatcher`. |

The last nine source counterparts are `IFluidHandlerItem`,
`FluidHandlerConcatenate`, `FluidHandlerFluidMap`, `FluidHandlerItemStack`,
`FluidHandlerItemStackSimple`, `common.animation.Event`, `ITimeValue`,
`TimeValues` and `RecipeMatcher`. The regex bridge was developed alongside them
but is not a Forge source counterpart. The source count is unchanged by this
documentation rewrite.
