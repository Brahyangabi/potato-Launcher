# forgejs — running real Forge jars, dynamically, in the page

The goal, stated so it can be checked: **pick Forge jars in the launcher, and
they run — the jar's own code, not a reimplementation of what the jar does.**
No baked client per modpack, no per-mod hand-writing.

## Why this shape

Three routes were on the table:

| route | what it is | why not |
|---|---|---|
| JVM in the browser (CheerpJ-style) | run real Java Forge | a JVM draws nothing: LWJGL2 is native code over OpenGL, so this needs LWJGL → WebGL, which is the largest single thing Eaglercraft already did. You would rebuild the renderer bridge to run the game you already have running. |
| Forge + TeaVM, built ahead of time | compile Forge-patched MC to JS | real Forge, real ASM — but it produces a *fixed* client build per modpack. Mods cannot be chosen at runtime. That is the thing being ruled out. |
| Forge-in-JS with stubs | translate jars, stub what is missing | this is the failure mode to avoid: a stub returns `undefined`, the mod "loads", behaves wrong, and nobody knows why. |

What this does instead: **bind, don't pretend.** Every symbol a jar references
must resolve to something real — either a class of the live client (through
`ModAPI.reflect`, which exposes real constructors, methods, static fields and
subclassing; `mods/Duck` already subclasses `EntityAnimal` and registers a
renderer with it) or an implementation of the Forge API whose semantics are
ported from Forge's own source. Anything unresolved is a **hard failure for that
jar, with the symbol named**. Nothing is silently skipped, because a silently
skipped symbol is how a port becomes a lie.

The one genuine boundary: **coremods**. A jar whose `FMLCorePlugin` / mixin
config patches Minecraft's own bytecode cannot be supported by binding — there
is no bytecode to rewrite at the point we run. Those jars are detected and
refused **by name**, before anything else happens.

## Status

| # | milestone | state |
|---|---|---|
| 1 | jar → contract: parse every class in the page, list `@Mod`, phases, handlers, every Forge and Minecraft symbol, assets, coremod markers | **done** (30 checks, `test/run.js`) |
| 2 | Forge core in JS: `EventBus` (priorities, cancelable, `receiveCanceled`), `Configuration`/`Property`, the Forge pause menu, `Loader` phases | **in progress** — `eventbus.js`, `forge/config.js`, `forge/gui/ingamemenu.js` and `loader.js` are ported and tested; what is left is the emitter and the binding |
| 2b | symbol resolution against the live client: class table from the bundle, inheritance-aware member lookup, srg bridge, per-class report | **done** — `symbols/`; AppleSkin goes from 3.4% to 98.3% of its `net.minecraft` calls with no new game code |
| 3 | binding layer: symbol → real client class or Forge implementation, hard fail otherwise; wired to `ModAPI.reflect` in the page | |
| 4 | emitter: the jar's own bytecode → JS classes (a class loader, not a `mod.js` scaffold — this is the part `tools/mod2efi` does not do) | |
| 5 | **AppleSkin runs**: 9 handlers, HUD overlay + tooltip, hunger read from the client's real `FoodStats` | |
| 6 | content mods: `GameRegistry`/`ForgeRegistries` + the jar's own `assets/` models and textures into the client's model loader | |
| 7 | site: choose jars in the launcher, see the contract, mount the loader | |

Out of scope by nature, not by laziness: coremods/ASM/mixins, shaders and
OptiFine-style renderers, anything that needs Forge's patched-binary Minecraft
where the client has a different compiled shape (reported per symbol, never
guessed).

## What milestone 1 already says about a real jar

`node tools/forgejs/inspect.js AppleSkin-mc1.12-1.0.14.jar`:

```
mod: appleskin "" 1.0.14  @ squeek.appleskin.AppleSkin
classes: 22
phases: preInit(preInit), init(init)
@SubscribeEvent handlers: 9
  HUDOverlayHandler#onClientTick  <- TickEvent$ClientTickEvent
  HUDOverlayHandler#onPreRender   <- RenderGameOverlayEvent$Pre  priority LOW
  TooltipOverlayHandler#onRenderTooltip <- RenderTooltipEvent$PostText
  ...
Forge API symbols: 29      Minecraft symbols: 20
coremod: no
verdict: needs-forge-runtime — 29 Forge API symbols to provide, 20 Minecraft symbols to bind
```

That list is the work order for milestones 2 and 3 — not a guess about what
AppleSkin needs, but what its bytecode names.

## Testing it in the launcher, today

There is a **1.12.2 ForgeJS** entry in the Versions tab. It is not a second
client and there is no `game/1.12.2-forgejs` folder: the catalog entry carries

```js
{ id: '1.12.2-forgejs', base: '1.12.2', patch: 'forgejs', … }
```

so `resolveGameUrl()` asks the same mirror for `game/1.12.2/index.html` that the
plain 1.12.2 entry asks for, and `injectForgeJsIntoHtml()` adds
`tools/forgejs/page/boot.js` to the HTML the launcher was already rewriting.
Launching it therefore tells you two things at once: the mirror path works for a
build that is not in the deploy, and the loader script runs inside the client's
own document.

What you should see: a small panel bottom-left reading
`ForgeJS · 1.12.2-forgejs`, a `[forgejs] patched into …` line in the console,
and `forgejs.status()` in the console answering with the instance, its client
version and the client-script blob once the client hands its classes to its
worker. `forgejs.ready` is false: no jar is executed yet, and the panel says so
rather than implying otherwise.

Regular mode opens the raw URL, which would skip the patch entirely, so a
patched instance is launched as a blob even when Regular is selected.

## What the symbol layer already says

`node tools/forgejs/resolve-jar.js AppleSkin-mc1.12-1.0.14.jar <bundle> --mcp <mcp_stable dir>`

```
bundle  eag12.bin  (5778 classes, 5612 named, 5614 from the deobf table, 30680 functions)
mapping 19659 srg names from MCP

net.minecraft method references
  flat owner#member      2/59    3.4%
  with inheritance       58/59   98.3%
```

Two facts that only come out of reading the client's own tables:

- 2,933 of the 5,778 classes are **unnamed** in `$rt_metadata` — including
  `Minecraft` and `GuiScreen`. Their names live in
  `nleit_TeaVMRuntimeDeobfuscator_getAllClasses()`: a string pool plus
  base64 five-bit varint indices into it. Parsing that is what turns
  "class not in this client" into `nmc_Minecraft`.
- the client is **not uniformly deobfuscated**: most symbols are
  `Class_getFoodStats`, but some kept srg names (`nmi_ItemStack_func_190926_b`).
  Resolution tries both, and reports which one it found.
- `net.minecraft.client.renderer.GlStateManager` **does not exist** in this
  build; the client's own copy is
  `net.lax1dude.eaglercraft.opengl.GlStateManager`. That is in
  `symbols/aliases.js`, declared by hand, because fuzzy name matching would be
  a lie.

The single remaining `net.minecraft` miss in AppleSkin is
`FoodStats#func_75119_b` (`setFoodSaturationLevel`): the client pruned it,
since nothing in the client calls it. The field is `$foodSaturationLevel`, so
the port writes the field. That is the difference between "98.3% and a named
gap" and "loads and behaves wrong".

## Files

- `bytes.js` — Buffer-shaped reads over a `Uint8Array`, so `mod2efi/lib/classfile.js`
  is reused unchanged in the page (no forked parser; the `subarray`-must-stay-
  adapted bug is covered by a test).
- `contract.js` — jar files (`Map<name, Uint8Array>`, exactly what `packs.js`
  produces from `DecompressionStream`) → the contract. Optional `resolve(name)`
  callback turns it into pass/fail against the live client.
- `inspect.js` — Node CLI wrapper.
- `symbols/metadata.js` — the client's class table, read out of the bundle:
  `$rt_packages`, `$rt_metadata`, and the deobf name table (base64 five-bit
  varints into a string pool).
- `symbols/resolve.js` — inheritance-aware `owner#member` resolution plus a
  per-class report; srg and deobf symbol names, declared class aliases.
- `symbols/aliases.js` — classes this build moved, listed explicitly.
- `resolve-jar.js` — `node tools/forgejs/resolve-jar.js <jar> <bundle> --mcp <dir>`.
- `eventbus.js` — `EventBus`, `ListenerList`, `Event`, `EventPriority` ported
  from `fml/common/eventhandler`, including the priority markers in the cache
  and `receiveCanceled` handling inside the listener (as `ASMEventHandler`).
- `forge/config.js`, `forge/file.js` — `Configuration`/`Property` with the real
  `.cfg` dialect; writes go through a File shim (IndexedDB in the page).
- `loader.js` — `Loader`: `@Mod` containers, `@Instance`, `@SidedProxy`, the
  phase order (`preInit`, `init`, `postInit`, `loadComplete`), with the active
  container stamped around every phase so the bus can blame the right jar.
- `page/boot.js` — what the launcher injects into a `1.12.2-forgejs` instance:
  the status panel, the `createObjectURL` watch that finds the client's own
  compiled script, and `window.forgejs`.
- `forge/gui/ingamemenu.js` — Forge's pause menu from
  `GuiIngameMenu.java.patch`: rows, button ids, `showInGameModOptions`, and a
  collision check so a Forge slot that this client already uses (Invite, in the
  Options row) is reported instead of drawn over.
- `test/run.js` — runs the whole thing in a sandbox with **no Buffer, no process,
  no require**, on the real AppleSkin jar. That is the page constraint, enforced.
