# ForgeJS — a browser port of Minecraft Forge 1.12.2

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

**Coremods and bytecode rewriting remain out of scope.** The loaded client is
already compiled JavaScript. ForgeJS can apply supported Mixin wrappers at
method boundaries, but cannot apply arbitrary ASM transformers or rewrite
instructions in the middle of compiled client methods. Unsupported injection
points are reported by name.

## Current status

**60 of 695 upstream Forge 1.12.x source files (8.6%)** have a partial or
complete runtime counterpart. This is a source-file footprint, not method or
mod coverage. The port runs original JAR bytecode through its JVM interpreter;
where an API belongs to Minecraft, it binds to the compiled client instead.

- **AppleSkin:** the page harness verifies startup and HUD hooks. The compiled
  client checks described below cover the singleplayer exhaustion/HUD path.
- **JEI:** the original 4.24.0.1043 JAR reaches ingredient indexing in the opt-in
  Chromium preview, but does not complete startup. Recipe browsing, world
  entry with JEI enabled, and JEI custom resources are not verified.
- **World and entity events:** the new event families can be constructed and
  posted with superclass listeners, cancellation, and results where applicable.
  Their native firing points and integrated-server behavior are separate work.

### Milestones

| # | milestone | state |
|---|---|---|
| 1 | jar → contract: parse every class in the page, list `@Mod`, phases, handlers, every Forge and Minecraft symbol, assets, coremod markers | **done** (30 checks, `test/run.js`) |
| 1b | **visible proof inside the client**: the epilogue spliced into the classes' own scope installs a Forge-shaped Mods button in the pause menu | **done** — `page/epilogue.js`, verified against the real client by `npm run test:live-client` |
| 2 | Forge core in JS: `EventBus` (priorities, cancelable, `receiveCanceled`), `Configuration`/`Property`, the Forge pause menu, `Loader` phases | **in progress** — `eventbus.js`, `forge/config.js`, `forge/gui/ingamemenu.js` and `loader.js` are ported and tested; native event coverage remains partial |
| 2b | symbol resolution against the live client: class table from the bundle, inheritance-aware member lookup, srg bridge, per-class report | **done** — `symbols/`; AppleSkin goes from 3.4% to 98.3% of its `net.minecraft` calls with no new game code |
| 3 | binding layer: symbol → real client class or a ported API | **in progress** — the page binds against the client symbol table and the runtime; unresolved or ambiguous members remain |
| 4 | execute the JAR’s bytecode and link classes at runtime | **in progress** — `jvm/` interprets bytecode, class loading, and method dispatch; it is not a complete JVM |
| 5 | **AppleSkin**: startup, HUD and tooltip, backed by native `FoodStats` | **verified for the paths described below** |
| 6 | content mods: registry and asset loading | **partial** — native-backed registry reads, no general Forge registry writes or custom content pipeline |
| 7 | launcher JAR selection and lifecycle | **available for supported paths**; JEI’s native startup gate is still preview-only |

| 5b | **Mixin, without a bytecode rewriter**: a jar's `zume.mixins.json` /
`3dskinlayers.mixins.json` read into targets, `@Inject` points and refmap names,
then placed as wrappers on the client's own methods | **done for the edges** —
`forge/mixins.js` plans and applies `HEAD`/`RETURN`/`TAIL`; `@Redirect`,
`@ModifyArg`, `@ModifyVariable`, `@Overwrite`, `@Accessor` are named as
unsupported, never half-applied. `npm run test:live-mixin` puts a real jar's
injections on the real client |

Out of scope by nature, not by laziness: coremods/ASM and injectors that rewrite a
method's body (a wrapper can add an edge to a method, not change a call inside
it), **shaders**, anything that needs Forge's patched-binary Minecraft
where the client has a different compiled shape (reported per symbol, never
guessed).

Renderer *formats* are a different question from renderer *mods*. A shader pack
needs a GLSL pipeline this build does not have, so `isShaders` stays false and says
so. A custom sky does not: it is a stack of PNGs and a properties file in a
resource pack (`assets/minecraft/optifine/sky/world0/…`), and reading that is data,
not surgery — `forge/customsky.js` reads it the way the client's own resource
manager would, and reports what a pack ships (layers in order, the blend mode it
asks for, and every part of the format it cannot honour) instead of drawing
something else. The drawing half is the seam in `page/forge.js`; it is a facility
of this port, never a claim that OptiFine itself runs here.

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
plain 1.12.2 entry asks for, and `injectForgeJsIntoHtml()` patches the HTML the
launcher was already rewriting.

**The patch cannot be a script at the end of the body.** That page does not ship
its classes as text: they sit in a `<script type="text/plain" id="eagler-js-0">`
payload, and `eaglerRunJS()` decodes and evaluates them at runtime. A script
appended at `</body>` runs in global scope and cannot see `nmc_Minecraft` or
`jl_String` — the first version of this patch did exactly that, and the client
launched looking completely unchanged. The launcher therefore does three things:

1. puts `page/epilogue.js` in the document, in a text/plain element, **before**
   the `eaglerRunJS("eagler-js-0", …)` call;
2. rewrites the one decode statement inside `eaglerRunJS` so the decoded text
   goes through `__forgejsSplice(id, text)`, which appends the epilogue just
   before the last `}))` of the client script — the end of the function body that
   holds the classes;
3. carries `page/boot.js` inline (fetched before the rewrite, so a patched
   client does not depend on a second request) and sets `window.__forgejsConfig`
   with the instance it was patched into.

What you should see, on a 1.12.2 ForgeJS launch: a **Mods** button in the pause
menu, full width, in the row Forge frees for "Open to LAN" (this client's own
`initGui` leaves it empty — `Back to Game` is a row above, `Options…`/`Invite` a
row below), a panel bottom-left reading `ForgeJS · 1.12.2-forgejs` with
`menu: Mods button in (forge-lan-row via ju_ArrayList_add)`, and a
`[forgejs] Mods button added into …` line in the console. Clicking Mods is the
proof that code inside the client is running: the label becomes `Mods OK` and
the console records the click.

`forgejs.status()` answers with the instance, the client version, the
client-script blob once the client hands its classes to its worker, and
`bridge: { ok, added, where, how, handler, clicks, tries }`.

`forgejs.ready` is false: no jar is executed yet, and the panel says so rather
than implying otherwise.

### Which jars a launch carries

A launch carries a **classpath**, not one jar. The list has two sources:

* **the repository.** `tools/forgejs/tools/list-jars.js` scans the repo for `*.jar`
  and writes `tools/forgejs/jars.json`; the deploy runs it again so the published
  manifest always matches the published files. Dropping a jar into the repository
  is all it takes for it to appear — no code, no build step remembered by hand.
  A jar is marked `forge` by the same reader that will read it (`mcmod.info` inside
  it), and one that is not a Forge 1.12.2 mod is listed **by name with that
  reason** rather than dropped: the Fabric build products in this repository share
  the folder. The same reader names the `@Mod` class — from the annotation cache
  when the jar ships one, and otherwise by reading class files for the `@Mod`
  annotation — and flags a jar whose manifest says `MixinTweaker`/`MixinConfigs` as
  a **Mixin mod**: this port runs the Forge events a jar asks for, it does not weave
  bytecode, and a row that said nothing would read as a broken mod.
* **this browser.** The launcher's instance panel has an **Add jar** button (and
  drag-and-drop still works). The bytes go to IndexedDB (`tools/forgejs/jar-store.js`),
  because a web page has no folder to copy into, and `Remove` takes them back out.

The client runs in a *different document* — a blob page, or a window written after
a fetch — so it cannot read the launcher's storage. A jar added here therefore
travels as a `data:` URL in `__forgejsConfig.jars`, while a repository jar travels
as an absolute URL. `page/forge.js` merges every jar into one file map (first jar
wins a duplicate path, the way a classpath does), runs each `@Mod` class through
its own `preInit`/`init`, and reports **per mod**: `run.mods` says which class,
which jar and how many calls, and one mod stopping does not unload the rest.

### How that is verified without a browser

`npm run test:live-client` takes `game/1.12.2/index.html`, decodes the
`eagler-js-0` payload **with the page's own decoder**, splices the real epilogue
in at the same offset, and evaluates the resulting 61 MB client in a sandbox. It
then builds a real `ju_ArrayList`, real `GuiButtonWithStupidIcons` and a real
`GuiIngameMenu`, and asserts that

* `typeof nmc_Minecraft` at the splice point is `function` — the splice is in the
  class scope, which is the mistake that made the first launch a no-op;
* the button is appended with the client's own `ju_ArrayList_add(list, item)`,
  lands in the LAN row at `(W/2-100, H/4+72-16, 200×20)`, and the list's `$size0`
  grows by exactly one;
* the label is a real `jl_String` that reads `Mods`, with the donor's icons
  cleared;
* the click handler is installed on `$actionPerformed`, which is what
  `GuiScreen.mouseClicked` actually calls (`$this.$actionPerformed(button)` —
  patching `actionPerformed` does nothing), and clicking relabels the button to
  `Mods OK` and counts the click.

## SRG names: the reason this looked impossible

A Forge mod jar is compiled against **SRG** names — `func_71410_x`,
`field_71432_P` — because that is what Forge's reobfuscation leaves behind. This
client is a TeaVM build of a *deobfuscated* 1.12.2, so its symbols are named
`Minecraft_getMinecraft`, `FontRenderer_drawStringWithShadow`. Nothing is missing;
the two sides simply use different naming schemes, and only MCP's mappings join
them.

Resolving AppleSkin with and without the table, same client, same code:

| | without MCP | with MCP |
|---|---|---|
| `net.minecraft` method refs resolved | **5 / 59** (8.5%) | **58 / 59** (98.3%) |
| methods resolved | 57 | 110 |
| methods missing | 167 | 114 |

The one reference that still does not resolve is Forge's own code, which is the
loader's job, not the client's.

* `tools/build-mappings.js` regenerates `data/mcp-1.12.2.json` from MCP stable_39
  for 1.12.2 (`--csv <dir>` or `--download` from the MCP archive mirror). The
  file holds 9,654 method names and 10,005 field names — names only, no code.
* `symbols/srg.js` reads it: `isSrg()`, `method()`, `field()`, `translate()`, and
  `renameMap()` in the shape `createResolver` already wanted.
* `resolve-jar.js` uses it by default; `--mcp <dir>` overrides with CSVs on disk.

## The interpreter

`jvm/interp.js` executes the jar's own bytecode. It is one stack machine for
**every** mod, which is the point: `invokevirtual` is implemented once, not
translated per method shape.

* Java's slots are honoured: a `double` takes two locals and two operand-stack
  slots, with a hole marker for the second. Collapsing them works until a method
  mixes doubles and references, then reads the wrong local silently.
* Integer arithmetic wraps as Java's does (`Math.imul`, `| 0`), `dcmpl`/`dcmpg`
  differ on NaN as they must, and `i2b`/`i2s` sign-extend.
* Fields, calls, allocation and casts go through a `host` object, which is the seam
  where the client's symbols get bound (next step).
* Unimplemented opcodes (`invokedynamic`, `long` arithmetic, `jsr`, `wide`) throw
  **by name** instead of computing something plausible.

Against AppleSkin: **92 methods, 2,058 instructions, all decodable and all
executable** — the decoder reports no desync and the opcode set covers 100% of
what the jar contains. What is still missing is not instructions but bindings:
every `getstatic` and `invoke*` in AppleSkin points at a client symbol that exists
(it resolves) and has no JS entry point attached yet.

## First light: a mod's own bytecode writes its own config

`preInit` is where FML hands a mod its lifecycle event, and it is the smallest
honest test of the whole stack — jar, interpreter, binder, Forge classes, event
bus — because its result is a file.

What runs today, with nothing written for any particular jar:

1. the jar is opened and its classes modelled (`jvm/classes.js`);
2. FML's order is followed: the mod class is instantiated, then `preInit` is
   invoked on that instance with a `FMLPreInitializationEvent`;
3. every call the bytecode makes is dispatched by *whether the jar ships the
   class*: its own methods are interpreted, Forge's come from `forge/runtime.js`,
   and the JDK (`String.equals`, `Math.max`) is bound because that is the mod's own
   logic, not the client's;
4. `MinecraftForge.EVENT_BUS.register(this)` is answered with a real registration:
   the jar's `@SubscribeEvent` methods become listeners whose event type comes from
   the descriptor and whose priority comes from the annotation;
5. posting the event runs the mod's handler, which re-syncs its settings.

The observable result, from `tests/forgejs-bind.test.js`:

```
# Configuration file

# These config settings are client-side only
client {
    # If true, shows the hunger and saturation values of food ...
    I:show.food.values.in.tooltip=1
    ...
}
```

That file is written by the mod's bytecode through the ported `Configuration`,
and reading it back works too — a value already in the file overrides the default,
which is the difference between "we can write a file" and "the config system works".

Two conversion bugs this found, both the kind that look like the port failing:

* a JS `false` returned from `Loader.isModLoaded` is not the Java `int` 0, so
  `ifne` branched on it and the mod believed an absent mod was installed. Returns
  are now converted by their descriptor.
* `Property.getBoolean` insisted the property be typed `B`, so a value written as
  `I:name=0` read back as its default. It now parses the value, as Forge does.

What is still unbound is named, in order: `runtime.unbound()` is the binding
backlog, and it is empty for `preInit` — the first phase needs no client symbols
at all. The rendering handlers are where `net.minecraft.*` starts.

## init, and the wall that is the client itself

`init` runs to completion as well — 25 interpreted calls, no unbound symbols — and
the mod's static state is real: it opens its network channel, registers two
messages on two discriminators, and registers five handlers on the event bus.

Running it needed three things that are easy to miss and impossible to fake:

* **`<clinit>` runs before a class is used.** A mod builds its channel and its
  config object in a static initialiser, so calling a static method without one
  sees `null` where the mod expects its own object. Classes initialise once,
  superclasses first, as the JVM does.
* **Networking exists even offline.** `registerMessage` must succeed and be
  recorded; the client-to-server Forge route is not implemented, so those sends are
  accepted and marked undelivered instead of pretending.
* **The JDK is the mod's own language runtime** — `HashMap.put` answering the
  previous value, `List.add` answering a boolean, an iterator running out,
  `String.format`, `Locale.ROOT`, `DecimalFormat`. All of `forge/jdk.js`.

Then the HUD path runs, and stops at exactly one thing:

```
runtime: client method (func_71410_x) net.minecraft.client.Minecraft.getMinecraft() is not bound
```

That message is the seam. Three names stand between a mod and a pixel:

| | | |
|---|---|---|
| `func_71410_x` | SRG, what the jar's bytecode says | `symbols/srg.js` |
| `getMinecraft` | MCP, what Minecraft calls it | `symbols/resolve.js` |
| `nmc_Minecraft_getMinecraft` | this client's symbol | the page at runtime |

`forge/client.js` is the third column: `mount(owner, member, fn)` and `wanted()`.
Nothing is mounted in Node because the client's methods are TeaVM code that needs
its own runtime — so the honest state is "translated, resolved, not callable yet",
and the error says so in MCP terms with the SRG name in parentheses.

`minecraft.js` holds the Minecraft classes that are **values** — `ResourceLocation`
is two strings and a `toString`, so a JS object behaves identically for everything
a mod does with it, and the two strings can be copied into the client's own
instance when it wants one. Classes with real client state are not there.

## Inside the running client: the client is the symbol table

The starter (`page/forge.js`) now does in the page what the Node runs did: it
fetches the jar and the mapping table, builds the runtime and a `JarModule`, and
runs `preInit` and `init`. Against the client that actually ships — decoded,
spliced, and evaluated by `tools/forgejs/test/live-mod.test.js` — that is:

```
[preInit] 11 calls so far
[init]    25 calls so far
[phases]  done: 25 interpreted calls, 0 unbound
```

with the config written through localStorage and **5,614 class names** taken from
the client itself. Four pieces make that possible, and none of them is specific to
a mod:

* **A field is `$name` on the object.** TeaVM emits `this.$player`, so an SRG
  field reference is three steps: `field_71439_g` → MCP `player` → `$player`. The
  middle step is the mapping table, the last is a property read — nothing that
  can suspend, which is why fields work everywhere methods cannot yet.
  Where this build disagrees with MCP stable_39 (`fontRenderer` is
  `$fontRendererObj`), that is data in `symbols/field-aliases.js`, verified
  against the client's own field list, and a field that is neither is *named* in
  the error instead of arriving as a null.
* **`getResolution()` comes from the client.** Forge hands its overlay events a
  `ScaledResolution`; the client keeps exactly that object at
  `Minecraft.$scaledResolution`, updated every frame, so the event carries a view
  of the client's own numbers rather than a second calculation that could
  disagree with the screen.
* **`java.lang.reflect`, because mods read private client state.** `forge/reflect.js`
  answers `ReflectionHelper.findField(FoodStats.class, "foodExhaustionLevel",
  "field_75125_b", "c")` with the list of names, and `Field.getFloat(player)` with
  the first of them that exists on the object. A `Method` invokes back through the
  same seam as a direct call.
* **Statics come from the client's own scope.** A client static is
  `jsClass_method` — a plain function declaration inside the client's function
  body, so nothing outside that body can reach it by name. The epilogue is inside
  it, which is the whole reason it exists: `forgejsClient.lookup(name)` evaluates
  the name there and returns the client's own function. The java class → js class
  direction is the client's own obfuscation map
  (`nleit_TeaVMRuntimeDeobfuscator_getAllClasses`), decoded in the page; the
  classes this build moved to another package are `symbols/aliases.js`. Nothing
  is generated and nothing is guessed: a name that does not resolve is reported.

**The client's classes are not page globals.** The client is evaluated as one big
function body, so `nmc_Minecraft`, `nmc_Minecraft_theMinecraft` and friends are
bindings *in that function's scope*. The page read `window.nmc_Minecraft_theMinecraft`,
which is undefined in a browser — and the sandbox agreed with the page only because
the fake client was a global there. The result was a launcher that reported "waiting
for a running game: the client has no ScaledResolution yet" while the game was
running. Everything on the page now goes through the epilogue's
`forgejsClient.lookup(name)`, `window[name]` is a fallback that is never first, and
the sandbox reaches its fake client the same way so it can fail the same way.

**A client method takes its receiver as its first parameter.** The client's
methods are scope functions in the same body, written the way TeaVM emits them:

```js
function nmep_EntityPlayer_getFoodStats($this) { return $this.$foodStats; }
```

They are *not* properties of the object. So an instance call has to be
`nmep_EntityPlayer_getFoodStats(player)`, and a static call has to be bare — the
seam in `forge/client.js` decides that from whether the call has a receiver. The
first launch that reached the overlay reported
`stopped at Cannot read properties of undefined (reading '$foodStats')`: a raw
TypeError from inside the client, because the call had dropped its receiver and
`$this` was `undefined`. The sandbox had missed it by faking the client with
`player.$getFoodStats = function () { … this.$foodStats … }`, a shape this build
does not have; it now stands up the same scope functions, so the mistake fails in
`npm test` instead of in a world.

**An inherited method is declared by the class that owns it.** A jar names the
class it *called* — `EntityPlayer.getHeldItemMainhand` — while the build emits the
method on the class that declares it, `nme_EntityLivingBase_getHeldItemMainhand`.
So the resolver tries the owner's own js name first, then the member's single
declaration in the client's table. "Single" is the whole rule: a name this build
declares in exactly one class is that method, and a name it declares in several is
reported instead of guessed at. The substitution is recorded in the report
(`run.inherited`) so a reader can see which symbol answered.

**The client is a different document.** The launcher page loads `jar-meta.js` as a
script; the client runs in a blob (or a window written after a fetch), where that
global does not exist. The first launch of this stage reported exactly that —
`Load: stopped at no jar reader in the page (jar-meta.js)` — so the jar reader now
travels in the patched document with the runtime and the starter, like everything
else that has to be there.

**The frame hook.** A probe from a timer can only ask "is there a game yet". The
loader now wraps the client's own HUD render — `nmcg_GuiIngame_renderGameOverlay`,
a plain function declaration inside the client's body, replaced by a direct `eval`
assignment from the epilogue (strict mode forbids eval from *creating* bindings in
that scope, but assignment resolves to the existing one). The wrapper runs the
client's code first, unchanged, then hands the frame to the page if the frame did
not suspend; three failures and it stops rather than costing a frame forever. The
live client proves the assignment works in the real scope (24 checks), because that
part cannot be tested anywhere else.

**Methods this build pruned.** A TeaVM build keeps only what something inside it
calls. `TextureManager.bindTexture` exists as `bindTexture(ITextureObject)` but not
as `bindTexture(ResourceLocation)` — which is the one every 1.12.2 overlay calls and
the one that *loads* a texture. `forge/shims.js` writes the pruned method back in
vanilla's terms (`getTexture` + `GlStateManager.bindTexture`), distinguishes the two
overloads by the argument, and where the client has no texture it names the missing
location instead of binding whatever was left over. Loading it needs the jar's
assets in the client's resource manager, which is the next piece of work.

**`instanceof`, and the difference between "not yet" and "stopped".** A mod's
`stack.getItem() instanceof ItemFood` decides whether it draws anything, and the old
fallback answered *yes* for every object — which looks exactly like a mod that does
nothing. The client links JS prototypes along the java hierarchy
(`cls.prototype = Object.create(super.prototype)`), so a client object answers its
own `instanceof`, a jar object answers from the jar's class chain, and only an
object nobody claims falls back to "truthy".

A frame is also allowed to be too early. A client method called on `null` is
`the client has not made that object yet` — the HUD is measured before a world
exists — so the frame hook skips it, the probe retries instead of failing, and a
frame that later draws clears the earlier miss. The launch that reported
`196 frames … stopped at getFoodStats() was called on null` was that: 196 good
frames and one early one, with the menu reading the early one as the verdict.

**Textures for assets the client never had.** A mod ships its own PNGs in its jar
(`assets/<domain>/<path>`) and binds them exactly like a vanilla one —
`TextureManager.bindTexture(new ResourceLocation(...))`. This build cannot answer
that: the location overload was pruned, and the method that would load it
(`SimpleTexture` → `TextureUtil.readBufferedImage`) *suspends*, because it goes
through the client's async resource manager. So the port puts the texture into the
client's GL state a different way, and reads nothing through the client:

* the page decodes the jar's PNG with the browser (`createImageBitmap`) and uploads
  it with plain WebGL into a texture **the client generated**
  (`GlStateManager.generateTexture`), so the handle is in the client's own texture
  map and its `bindTexture(int)` accepts it — a texture the page made on its own
  would be a number the client has never heard of;
* the first bind of a location that is still uploading is not a failure: it is
  `pending`, the frame is skipped, and the menu says
  `the overlay is ready; its texture is uploading (…)` instead of "stopped at";
* a location that no loaded jar ships stays a named miss
  (`the client has no texture loaded for …`), and a PNG that will not decode says
  so rather than drawing whatever was left bound.

The upload trick is why the overlay now draws: the sandbox drives the whole chain
(handle generated by the fake client, `texImage2D`, then the next frame binding it)
and the live client proves the two statics it needs exist in that scope.

**Inheritance and overloads come from the client, not from a guess.** A jar calls
`GuiIngame.drawTexturedModalRect(...)`; this build declares it on `Gui`, as one of
three overloads that share the java name and are numbered by TeaVM
(`nmcg_Gui_drawTexturedModalRect`, `…0`, `…1`). Two pieces of client data answer
both halves: every class constructor carries `$meta.superclass`, so the hierarchy
is walkable (and `$meta.name` — the *java* name — is null for classes no jar has
reflected on, so the superclass is identified by its declared function name), and
each js function's parameter count selects the overload the descriptor asks for. When
two overloads share an arity the unsuffixed one wins, because that is the first
declared; nothing is ever swapped for a call with a different shape than the jar
made. The launch that reported `drawTexturedModalRect(IIIIII)V is not bound` is what
put this in.

**A method the client only names once.** `ItemStack.isEmpty` is in this build, but
as `nmi_ItemStack_func_190926_b`: MCP never named it, because nothing the build kept
called it. So the resolver tries both spellings — the MCP name and the one the jar
carried — and the client's own function table decides which exists.

**Values, from both sides.** A mod's `ResourceLocation` is used by the client's own
code (`map.get(location)` asks `location.$hashCode0()`, `SimpleTexture` reads
`$resourcePath`), so the model carries both spellings of one object: MCP names for
the jar, `$`-names and `$resourceDomain`/`$resourcePath` for the client —
`minecraft.js`, `bridgeClientNames`.

What the overlay probe does *not* do is invent a game. At launch the client has
loaded but no world is open: there is no `ScaledResolution` and no player, and
Forge would not have fired an overlay event either. So the probe waits, and says
so —

```
[hud] waiting: a running game: the client has no ScaledResolution yet
```

— which is a different state from "stopped at a missing symbol", and the Mods menu
shows which one it is. The next step is to post the event from the client's own
HUD render, where both exist by construction.

```
npm test              # 20 suites, page included
npm run test:live-mod # the mod, running in the client that ships
```

## The rule: port the API, not the callers

Forge is a contract, and the way to run Forge mods is to honour it:

* a jar declares `@Mod(modid = ..., version = ...)`, and FML constructs its
  `@Mod.Instance` object, injects `@Mod.Metadata` / `@SidedProxy`, and calls
  `preInit` / `init` / `postInit`;
* it then asks to be told about events through `MinecraftForge.EVENT_BUS`,
  `@Mod.EventBusSubscriber`, `@SubscribeEvent`, and the registry events;
* everything else it does is ordinary Minecraft and Forge API calls, and those
  are what has to exist and behave.

So **no loader path may know a mod by name.** No `if (mod.id === ...)`, no
special case for the two or three classes one jar happens to touch, no "this mod
needs these five methods" table. If a mod fails, the fix is the missing piece of
the API it called — because that piece is missing for **any 1.12.2 mod**, and the
next jar will need it too. `tests/forgejs-generic-loader.test.js` enforces this:
no file under `tools/forgejs/` (outside its own test fixtures) may name a mod,
and the in-client shim may not branch on a mod id.

What *is* mod-specific is data, and stays data: which jars to show in the list,
which jar a test fixture uses. Those never decide behaviour.

### Mod resources: one pack per mod, and 1.12.2 does not show it

A mod's textures and lang files are resource-pack files under `assets/<modid>/`,
and Forge makes them work by wrapping each mod jar in an `IResourcePack`
(`FMLFileResourcePack`) and handing it to Minecraft alongside the other packs.
`forge/packs.js` is that wrapper, plus the `FMLClientHandler` lookup table.

The Fabric comparison is worth answering precisely, because it looks the same and
is arranged differently:

| | Fabric | Forge 1.12.2 | Forge 1.13+ |
|---|---|---|---|
| packs | one per mod | one per mod | one per mod |
| shown in the Resource Packs screen | yes, as one **"Fabric Mods"** marker | **no — invisible** | yes, as **"Mod Resources"** |
| can the player disable mod resources | no | no | no |

So the "Fabric Mods" row you see is a *placeholder for hidden packs*, added
because modern Minecraft's pack list needs something to click. 1.12.2 predates
that: mod packs go into Minecraft's default pack list, which is always on and is
never drawn. A faithful 1.12.2 port therefore gains **no row** in that screen —
adding one would be a Fabric-ism, not Forge.

Priority is user packs, then mod packs, then vanilla, which is what lets a
resource pack retexture a mod while a mod still retextures vanilla.
`tests/forgejs-resource-packs.test.js` checks that order, that a miss is `null`
rather than an exception, and that the pack is not listed.

`jar-meta.js` also counts what each jar would contribute (`resources: {assets,
data, textures, lang}`), and the Mods menu prints it — for AppleSkin, one file:
`assets/appleskin/textures/icons.png`, the hunger icons its HUD draws. That single
texture is the whole resource-pack surface between AppleSkin and a working overlay.

### The Mods menu, and where the mod list comes from

The pause menu's **Mods** button opens a real menu, laid out like Forge's own mod
list: the mods on the left with their versions, the selected one's details on the
right (name, version, modid, Minecraft version, credits, authors, description,
file), a Done button at the bottom, and Up/Down walking the list.

It is a **DOM overlay**, not a `GuiScreen`, and that is a safety decision, not a
shortcut. Drawing inside the client means calling `nmcg_FontRenderer_drawString`
and `nmcg_Gui_drawRect`, which TeaVM compiles as resumable functions: safe only
while a runtime thread is live, and quietly fatal when a call suspends (see the
next section). A DOM panel has none of that risk, uses the launcher's real
Minecraft font (`resources/fonts/Minecraft.ttf`, passed to the page as
`assetBase`), scrolls for free, and can draw a jar's **logo PNG** — which the GL
path cannot do without a texture pipeline that does not exist yet.

So: **images work in the mod list, textures in the world do not.** A logo from
`mcmod.info` is turned into a data URL by the launcher and shown at 32×32; the
mod's own in-game textures are still unread by anything.

The list is built **before the game starts**, by reading the jars themselves:

* `tools/forgejs/jar-meta.js` opens a jar in the page — central directory by
  hand, `DecompressionStream('deflate-raw')` — and inflates only `mcmod.info`
  and the logo, not the classes, which is 57 ms for both sample jars.
* `mcmod.info` supplies what Forge would show: modid, name, version, authors,
  credits, description, `mcversion`, `logoFile`. No metadata is invented: a jar
  without `mcmod.info` is listed under its file name and says so in the footer.
* Drop `.jar` files on the launcher and they are added to the list (deduplicated,
  stored in localStorage). The sample jars in the repository are listed by
  default so the menu is not empty on a fresh profile.
* `window.__forgejsMods` carries the list into the client page; the menu renders
  it. Nothing is executed, and the footer says exactly that.

### Where the Mods button goes, and why it is not a search

The pause menu has a hole Forge itself leaves for "Open to LAN" (`H/4+72-16`, full
width), so the button goes there. The **title screen has no hole**: every row is
full, and the logo sits *above* the first row — so "find a free cell, searching
from the top" lands on the logo, which is what the first attempt did.

The order is now the one a person would use, and every candidate is checked
against the buttons the client actually put on screen:

1. on the title screen, **Forge's own patch**: the 200-wide row that has no
   sibling is split in two and the client's button keeps the right half. That is
   literally what Forge does to the "Minecraft Realms" row, and it is why a
   modded title screen says `Mods | Minecraft Realms` and not "Mods, under the
   menu" — a row of our own at the bottom covers the copyright line and looks
   bolted on;
2. the two rows Forge itself frees (`forge-lan-row`, `forge-modoptions`);
3. the left half of a half-width row whose right half is taken;
4. a row of its own, directly under the lowest button the client drew;
5. and only then a search, which also starts under the menu.

At 854×480 the title screen splits its `Credits` row: `Mods` at
`(327, 216, 98×20)`, `Credits` moved to `(429, 216, 98×20)` — same size, same
click handler, the row the client already had.

The client's real title-screen rows were read out of `nmcg_GuiMainMenu_initGui`,
not guessed: `j = H/4+48`, three 200×20 rows at `j`, `j+24`, `j+48`, then a split
row at `j+84` (98+98) and the language button at `W/2-124`. Every cell is taken,
so at 854×480 the button lands at `(327, 280, 200×20)` — a row under the menu,
covering nothing. `tools/forgejs/test/live-client.test.js` seeds exactly those
rows and asserts the button overlaps none of them.

### The two seams a food overlay needs, and the tick it animates in

Forge's food support is three separate events, and a port that fires fewer of them
draws half a feature:

* `RenderGameOverlayEvent.Pre(FOOD)`, before the client draws the hunger row —
  this is where the exhaustion underlay (the dark strip that grows as you get
  closer to losing a hunger point) is drawn *behind* the icons;
* `Post(FOOD)`, after that row — the saturation overlay and the food values;
* `TickEvent.ClientTickEvent` — the "food you are about to eat" flash steps its
  alpha here, so with no ticks it is a still frame at alpha 0.

The epilogue therefore wraps `GuiIngame.renderPlayerStats` (the pass that draws
food in this build) and hands the page `pre` and `post` callbacks, and the page
posts Forge's client tick on a 50 ms timer — twenty a second, Forge's own rate.

`RenderTooltipEvent.PostText` is the same idea one screen up: the epilogue wraps
`GuiScreen.renderToolTip` (which is handed the `ItemStack`) and
`GuiScreen.drawHoveringText` (which draws the box), and posts the event after the
client has drawn it. The width and height are Forge's definition — the widest
line and the box height, measured with the client's own `FontRenderer` — because
the client does not hand those two numbers out and a constant would put the mod's
numbers somewhere the tooltip is not.

**`Pre(FOOD)` needs LWJGL.** It is the one draw in a food overlay that blends:
`GlStateManager.color(1,1,1,.75)` then
`GlStateManager.blendFunc(GL11.GL_SRC_ALPHA, GL11.GL_ONE_MINUS_SRC_ALPHA)`, and
those two constants live on `org.lwjgl.opengl.GL11`, a class no browser ships. A
`getstatic` of an unbound static is a *named miss* and therefore a throw — so the
exhaustion underlay stopped before it drew a pixel, while everything drawn at
full alpha (which returns from `enableAlpha` before the blend call) worked. The
numbers are OpenGL's, `770` and `771`, and `forge/runtime.js` now binds them
alongside `GL12`…`GL30`, which is API, not a mod.

A half of the food event that throws is no longer silent: the epilogue catches it
inside the client so the frame survives, forwards it to the page, and the menu
prints `one half of the food event stopped: <symbol>`.

**The loader's line on the title screen.** Forge prints `Forge 1.12.2-… (2 mods
loaded)` there, and it is the only place the answer is visible without opening a
menu. The epilogue wraps `GuiMainMenu.drawScreen` and draws
`ForgeJS <version> (<n> mods installed)` with the client's own `FontRenderer` and
`Gui.drawString`, one line above the copyright, in Forge's yellow (`0xFFFF55`).

**Two more classes of miss, found the same way.**

*The client's texture map cannot be keyed by a jar object.* `bindTexture(ResourceLocation)`
is a shim, and its first move is the client's own `TextureManager.getTexture(location)`
— a java `HashMap` lookup with a `ResourceLocation` the *jar* made. Asking for that
key can throw inside the client (a jar object has no java `hashCode`), and the throw
used to take the whole frame with it. A lookup that cannot answer means "this
location is not in the client's map", which is exactly the case the mod's own
`assets/` are for; only a suspension is re-thrown. `forge/shims.js`.

*A keyboard no browser has.* The tooltip gate is `Keyboard.isKeyDown(42)` on
`org.lwjgl.input.Keyboard`. `forge/runtime.js` now answers it from the client's own
platform input state (`nlei_PlatformInput_keyboardIsKeyDown`, via `forgejsClient.keyDown`),
and keeps it a named miss when the page has no input state yet — "not held" would
look exactly like a working gate. The upload also targets the client's own
`WebGLTexture` (the `$ptr0` inside `EaglercraftGPU.mapTexturesGL`) instead of asking
GL what happens to be bound.

**The frame report says what was drawn.** "Drew nothing" and "drew where nobody can
see" are the same picture, and a status line that only says "ran" cannot tell them
apart. `C.hookDrawTrace` wraps the client's own `Gui.drawTexturedModalRect` (keeping
each overload's declared arity, because this build separates them by it) and
`forgejsRenderHalf` records the blits a half makes; the menu prints
`pre drew 60x9 at (458,441) from sprite (21,18)` or `pre drew nothing`. It records,
it never draws.

**The title line is a *virtual* draw, and the string is a java String.** Rebinding a
global function only reaches call sites that name it. `GuiMainMenu.drawScreen` is
dispatched as `$currentScreen.$drawScreen(..)`, and its prototype entry came out of
`$rt_wrapFunction3` at load time — so `C.wrapMethod` replaces the prototype entry,
and wrapping the global name (the first attempt) reported "wrapped" and drew
nothing. `Gui.drawString` and `FontRenderer.getStringWidth` take a `jl_String`, not
a JS string: passing one is a `Cannot read properties of undefined (reading 'data')`
inside the font, caught and reported as text nobody read. `$rt_str` is the client's
own conversion and is what the line now goes through.

What is verified where: `tools/forgejs/test/live-client.test.js` asserts both seams
replace what the client actually dispatches, that the title line is drawn at
`(854 - width - 2, 460)` in `0xFFFF55` with the version string, and that nothing is
posted for a tooltip with no `ItemStack` behind it; `tools/forgejs/test/live-mod.test.js`
gives the mod the objects Forge would (a Minecraft, a player at exhaustion 3.0, a
texture manager) and checks the blit its own handler issues — `(458, 441)`, sprite
`(21, 18)`, 60x9, after `blendFunc(770,771)`, with the mod's texture bound first and
the vanilla icons rebound after — and that `Keyboard.isKeyDown(42)` answers from the
client's input state; `tests/forgejs-page.test.js` posts the same `Pre(FOOD)` and
checks the same numbers, including when the client's texture map throws on the
location the jar made.

### Never call a resumable client method from a timer

The first version of the epilogue asked the client for its instance the obvious
way — `nmc_Minecraft_getMinecraft()` — from a `setInterval` callback. TeaVM
compiles any Java method that can suspend into a resumable function: it checks
`$rt_resuming()`, and when a class initializer it touches suspends, it does
`$rt_nativeThread().push($ptr)` and returns, expecting the scheduler to resume it
later. Called from outside a TeaVM thread, that push lands on the game's own
thread and corrupts the scheduler. The client then died at startup:

```
java.util.Date.setTime()  <- oall_Logger_dateInstance is null
org.apache.logging.log4j.Logger.log()  <- EagRuntime.create()
```

because `oall_Logger`'s class initializer had been started (and its
`$clinitCalled` flag set) but never resumed, leaving `dateInstance` null.

So the epilogue only ever **reads fields**, and only calls client functions whose
source shows no scheduler machinery (`isResumable()` in the epilogue). In this
build the instance is the plain static `nmc_Minecraft_theMinecraft`;
`getMinecraft()` is resumable and is not called. `ju_ArrayList_add` is a plain
function, which is why appending through it is safe. The live test poisons
`getMinecraft()` and fails if the epilogue ever enters it.

Three things that run only in the live test, because they need the real classes:
the class name is `net.minecraft.client.gui.GuiIngameMenu` (TeaVM reports the
Java binary name, not its own `nmcg_GuiIngameMenu`), the button list is a
`java.util.ArrayList` the client grows through `ju_ArrayList_add`, and clicks
arrive on `$actionPerformed`. Each of those was wrong in the first draft and
would have looked exactly like "nothing changed".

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
- `symbols/field-aliases.js` — fields this build spells differently from MCP
  stable_39, listed explicitly and verified against the client's field list.
- `symbols/metadata.js` — also `classesFromDeobf(raw)`: the same table built from
  the *running* client's own obfuscation map, which is what the page uses.
- `forge/shims.js` — methods this client build pruned but the 1.12.2 API has
  (`TextureManager.bindTexture(ResourceLocation)` first), written back in vanilla's
  terms from methods the build kept.
- `forge/reflect.js` — `ReflectionHelper.findField` / `findMethod`,
  `java.lang.reflect.Field` (`get`, `getInt`, `getFloat`, `set`, …) and `Method`,
  over the same `$name` field seam.
- `forge/client.js` — the seam: `mount`, `mountField`, `useStaticResolver`,
  `field`, `wanted` (with `kind: 'method' | 'field'`), `fromClient`.
- `forge/mixins.js` — Mixin as this port can honour it: `plan` reads a config's
  `package`, its mixin entries (relative to the package even when dotted), each
  mixin's `@Mixin` targets, its `@Shadow` fields and methods, its `@Inject`/`@At`
  points and the refmap; `apply` asks a seam for each target method's address and
  installs a wrapper that runs the jar's handler at the edge. The config's
  `plugin` is honoured too (`shouldApplyMixin`), which is how one jar carries the
  mixins of several game versions and declines the ones for this one.
- `page/forge.js` — the starter: jar + mapping table, the runtime and a
  `JarModule`, the client mounts, `preInit`/`init`, then the overlay probe (which
  waits for a world rather than inventing one). Its whole outcome is
  `window.__forgejsRun`.
- `page/runtime.js` — the loader flattened into one script by
  `tools/build-page-bundle.js`; regenerate after any loader edit.
- `test/live-mixin.test.js` — a Mixin jar's config read and its injections placed
  on the real client, with the wrapper shown to run the jar's handler
  (`npm run test:live-mixin`).
- `test/live-mod.test.js` — the starter and the real runtime inside the real
  client's own classes, with the jar served from disk
  (`npm run test:live-mod`).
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
- `page/epilogue.js` — the part that runs **inside** the client's compiled
  script, spliced in by `__forgejsSplice`: finds `nmc_Minecraft`, waits for
  `GuiIngameMenu`, clones a real button, and installs the Mods handler on
  `$actionPerformed`. Everything it does is guarded: a broken button must cost
  the button, not the launch.
- `test/live-client.test.js` — the epilogue against the real client's own
  classes, decoded and evaluated in node (`npm run test:live-client`).
- `jar-meta.js` — the jar reader for the page: zip central directory by hand,
  `DecompressionStream` for the inflate, `mcmod.info` and logos out of it.
- `jar-store.js` — the jars added in this browser: IndexedDB, one record per file
  name, bytes plus what the reader found in them.
- `jar-panel.js` — the instance panel's jar list and **Add jar** button: the
  repository's jars beside the ones added here, each saying where it came from.
- `jars.json` / `tools/list-jars.js` — the manifest of `*.jar` files in the
  repository, written by the script and refreshed by the deploy.
- `test/../tests/forgejs-jar-*.test.js` — the store, the panel, the manifest and
  what a launch carries out of them.
- `page/boot.js` also owns `window.forgejsUI`: the Mods overlay (layout, list,
  selection, Done/Esc), which reads `window.__forgejsMods`.
- `forge/gui/ingamemenu.js` — Forge's pause menu from
  `GuiIngameMenu.java.patch`: rows, button ids, `showInGameModOptions`, and a
  collision check so a Forge slot that this client already uses (Invite, in the
  Options row) is reported instead of drawn over.
- `test/run.js` — runs the whole thing in a sandbox with **no Buffer, no process,
  no require**, on the real AppleSkin jar. That is the page constraint, enforced.

### Custom Skies and connected-texture pack source

Both features use the pack objects passed to the running client's
`SimpleReloadableResourceManager.reloadResources`, in the manager's highest-first
priority order. For each supported mounted folder pack, reads use the game's
`VFile2` with that object's exact `$prefix` and `$resourcePackFile` — the same
path construction the native folder pack uses. No IndexedDB discovery, repository
packs, launcher settings, name matching, or mod-JAR fallback is used by these
features. Unmounted or unsupported packs are not substituted. File reads wait
until the client is up, and a new resource reload replaces the previous snapshot.
CTM still writes to the live atlas without requesting an atlas rebuild.

### Item tooltip geometry and authoritative exhaustion

The compiled 1.12.2 `GuiScreen.drawHoveringText` takes the lines and cursor
coordinates, then reads `GuiScreen.$fontRendererObj0` and offsets/clamps the text
box. `RenderTooltipEvent.PostText` describes the drawn box (as in Forge 1.12.x's
`GuiUtils`), not the cursor. The live-client fixture now compares the event
against the native font calls near a screen edge. The live-mod fixture follows
an item tooltip through the real jar to its food-icon blits, with canvas draws
stubbed. `new ScaledResolution(Minecraft)` uses the existing client allocation
and `ScaledResolution.update(Minecraft)`; `Float.compare` follows the client's
NaN and signed-zero ordering.

The exhaustion rendering fixture supplies a nonzero value deliberately. It does
not prove the live client receives one. Vanilla `SPacketUpdateHealth` contains
health, food level and saturation, not exhaustion, and the compiled player's
`addExhaustion` only updates the authoritative (non-remote) world. The jar's
server-side `SyncHandler` sends `MessageExhaustionSync` via Forge networking.
In singleplayer, the integrated worker loads the selected JARs and server-side
ForgeJS runtime before continuing native startup. Forced same-thread mode also
uses an isolated runtime, so server listeners and JAR statics do not overwrite
the client ones. The compiled server posts `LivingUpdateEvent` at the head of
the living update and `PlayerLoggedInEvent` after connection setup.

`SimpleNetworkWrapper.sendTo` calls the registered JAR message's `toBytes`,
prefixes the discriminator, and sends a native `SPacketCustomPayload` on the
player's existing connection. The client uses the registered JAR's `fromBytes`
and `onMessage`, including any task the handler schedules. Neither the server
transport nor the HUD infers exhaustion from movement.

The compiled-client test exercises worker bootstrap, native player exhaustion,
JAR event handling, native packet framing across a TeaVM suspension, client
packet decoding, and the HUD after the JAR's scheduled task. In a separate
Chromium smoke test, moving and jumping in a real singleplayer world increased
server exhaustion from zero and the client HUD grew an 11-pixel underlay.
These hooks are not a full Forge server lifecycle or network stack: client-to-server messages, broadcasts, mod handshakes, and
Realms servers are not added by this feature.

### Shared Java collection compatibility

Indexed `List.add` and `List.remove` dispatch by JVM descriptor rather than
falling through to the element overload. Object arrays (including TeaVM
backing arrays) and collections support sequential, single-use streams with
lazy map/filter/sort, short-circuit matching, `findFirst`, and the `toList`
collector. Callbacks dispatch through the same JVM interface path as other
mod calls. This is not the full Java streams API (for example, primitive
streams and arbitrary collectors are not covered).

### Original-JAR startup preview

Run `node tools/forgejs/tools/build-jar-preview.js` and serve
`out/forgejs-jar-preview` over HTTP. This standalone preview enables the opt-in
native startup gate for the original JEI JAR. The gate pauses the first native
resource refresh for pre-init and resumes the TeaVM continuation before init.
In Chromium, the original JAR reaches pre-init and init, runs the native atlas
callbacks, and enters load-complete. It enumerates vanilla item, fluid and
enchantment ingredients and processes recipes through JEI's registry. The
previous `List.iterator()` error was caused by `NonNullList.from` binding to a
same-named Guava method outside the requested class. The bridge now selects
`NonNullList` factories by descriptor and uses the native array-backed list
for `from`, preserving its backing array rather than substituting a JS list.

The current blocker is `java.util.regex.Pattern.compile(String)` during
ingredient indexing, after **748,083 interpreted calls**. That is not a
successful JEI launch. Mod resource packs and custom sprite loading are still
unverified for this preview. The event channel supports registration and
inbound client events, not outbound Forge packet delivery. The regular
launcher does not enable the preview gate.

To verify the related code outside Chromium, run `npm run test:forgejs` and
`node tests/forgejs-page.test.js`. The page tests exercise all three
`NonNullList` factory forms, check array aliasing and null/size errors, and
ensure an unrelated `Ordering.from` cannot satisfy a missing list factory.

### Ported batches and remaining gaps

JEI is an integration check, not the definition of the API surface. The array
batch covers primitive `Arrays.copyOf`, `copyOfRange`, `fill` and `equals`,
plus erased object-array copy/fill overloads. The native bridge marshals
reference arrays and primitive arrays; long-array interop has not been exercised
end to end here. This is not all of `Arrays`: typed object copies, object
equality, sorting and search remain separate work.

The fluid data batch covers isolated registry defaults and lookups, vanilla
water/lava properties, custom fluid registration, and FluidStack copy, comparison
and NBT persistence. Registration events, Forge world remapping, Forge universal
buckets, vanilla bucket adapters and capability providers are not implemented.

Earlier startup bridges are still partial. Eight vanilla-backed Forge registry facades provide lookup, reverse lookup,
iteration, snapshot collections and `GameRegistry.findRegistry`. Registry
mutation, callbacks, synchronization, and Forge-only entity, profession and
data serializer entries are not implemented. The fluid item capability query reports absence
on stock stacks; it does not model providers or containers. The multimap batch covers bulk insertion, replacement/removal, immutable
snapshots and inversion, plus mutable per-key lists and read-only live aggregate
views. Full Guava support still needs writable aggregate views, `asMap` for
mutable multimaps, key multisets, comparator ordering, and fail-fast iterators. Treat these as subsystem gaps even if a future JEI
run no longer exercises the missing methods.

The abstract collection batch supports JAR superclass construction and inherited
collection traversal, bulk operations, array conversion and set equality/hash,
with virtual dispatch back to the JAR. It also supplies basic indexed-list
iteration and queue defaults. Full abstract map/list skeletons, fail-fast list
iterators, and typed array allocation are still missing.

The collection copy/view batch adds Java iterator-based copy constructors,
Guava ImmutableMap copy and bulk builder operations, and read-only live
collection/list/set wrappers. A later batch added an unmodifiable map wrapper
with live reads and snapshot traversal. Full list-iterator and spliterator
coverage still remains.

The JVM long batch preserves exact classfile literals, signed 64-bit arithmetic,
wide locals, long field and array operations, and two-slot method arguments.
Native long-array marshalling and the legacy bytecode translator's long support
remain separate from the interpreted JAR path.

The class identity batch gives interpreted literals, `getClass()`, and class
lookups canonical tokens within a runtime. Native instance metadata supplies
class names and hierarchy; interpreted arrays expose component classes. Native
member reflection and full JDK type metadata are not provided by this batch.

The number-format batch covers localized decimal, integer and percentage
factories, grouping and digit settings, and parsing of common numeric forms.
Currency formatting, custom decimal affixes, and the full DecimalFormat
pattern and ParsePosition APIs are not covered. The Guava precondition batch
covers argument/state/null guards, formatted messages, and element and position
bounds checks.

The ingredient batch preserves raw wildcard matching and expands concrete
stacks for display and packed recipe lookup. It also covers simplicity checks,
merge and invalidation for native vanilla ingredients. Forge custom ingredient
factories and ore dictionary integration remain separate. The Commons Lang pair
batch covers mutable and immutable pairs and their Map.Entry methods.

The Java 8 collection defaults batch adds filtering, traversal, replacement and
comparator sorting, plus Map compute, merge, conditional updates and traversal.
Concurrent map atomicity and iterator fail-fast behavior are not modeled.

Constructor method references now allocate through the interpreter, and JAR
subclasses of the supported concrete collections retain Java state and their
virtual method shims. The furnace batch exposes the native smelting map, follows
Forge's conflicting input rule, and resolves experience through item overrides
and native recipe data.

The fastutil batch covers common int-key array and open-hash map operations
for boolean, int, long and object values, including primitive defaults distinct
from boxed Map lookups. It does not model fastutil storage/performance, fast
iterators, or all specialist collection views. The ore dictionary batch adds
vanilla tags and per-runtime registration and lookup, including wildcard matching
and live read-only ore lists. Forge's automatic recipe rewriting and custom ore
ingredient factories are not implemented here.

The brewing batch covers vanilla reactions, stack and ore recipes, registry
queries and brewing selected slots. It does not route the native brewing stand
through Forge's registry. Shared Objects and Comparator helpers cover hashing,
null checks, comparison factories and chaining.

The native bridge also marshals reference arrays and restores the pruned
shapeless recipe constructor. Mounted native registry entries expose their names
and registry types, with one-time naming for unregistered entries; this does
not enable registry writes. Native enum constants work as EnumMap keys.
DyeUtils provides ore-based color, metadata, and dye-damage lookups; its
Optional values support basic reads and consumer callbacks, not the full JDK API.
Shulker box color helpers use the native block mappings; the item rarity bridge
exposes vanilla rarity through Forge’s `IRarity`. Guava map factories reuse
the existing Java map shims rather than adding full Guava or concurrent semantics.
JDK empty and singleton collections protect their contents, and the read-only
map adapter reads through to the backing map; traversal snapshots its views.
The enchantment bridge snapshots runtime maps for the native enchantment writer
and implements Forge’s default book and enchanting-table hooks. HoverChecker
supports explicit bounds, moving buttons, timers and JAR subclasses.

The December 2026 footprint estimate is about **8.6%** (60 of 695 upstream
Forge 1.12.x Java source files with a partial or complete runtime counterpart).
This is a source-file footprint, not method coverage or mod compatibility.
The Guava immutable table, list, and set batches and JVM/client thread work do
not change the Forge source-file count. These ports cover builders and snapshots,
ordered table queries, list traversal, and set deduplication; they are not full
Guava implementations.
The pre-event inventory starts with 40 fully qualified top-level Forge names matched in
runtime/bridge source, excludes the referenced-only `IFluidHandlerItem`, and
adds `Fluid`, `FluidStack` and six brewing types whose names are assembled from
prefixes. Minecraft patches and non-Forge library shims are not counted.


The gameplay-event batch adds thirteen top-level counterparts to that previous
47-file inventory: `WorldEvent`, `ChunkEvent`, `ChunkDataEvent`,
`ChunkWatchEvent`, `ExplosionEvent`, `GetCollisionBoxesEvent`, `BlockEvent`,
`NoteBlockEvent`, `EntityEvent`, `LivingAttackEvent`, `LivingDamageEvent`,
`LivingDeathEvent`, and `LivingHealEvent`. `LivingEvent` already had a partial
counterpart (`LivingUpdateEvent`) and is not counted again. These definitions
port construction, event inheritance and listener dispatch, payloads, and the
applicable cancellation/result behavior. They do not install new engine firing
points or provide integrated-server parity. Block placement payloads expect a
compatible snapshot object; `BlockEvent.BreakEvent` harvest/XP integration and
the `BlockSnapshot` implementation are not included.
