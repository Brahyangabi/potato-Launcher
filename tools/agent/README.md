# tools/agent

Persistent home for the Arena agent's client-payload tooling. These scripts
used to live in `/tmp` and were wiped at every rebranch, so they got
reconstructed from memory each time — they live here now. The *outputs* stay
in `/tmp` on purpose: they are 60+ MB and fully regenerable, so they must
never be committed.

## Scripts

```sh
node tools/agent/extract-payload.js [outfile]
```
Decodes the shipped 1.12.2 client payload the way the page does (decoder
script from `game/1.12.2/index.html` + `eaglerDecode("eagler-js-0", len)` +
`TextDecoder("utf-8", { ignoreBOM: true })`), mirroring `RUNJS_PATCHED`.
Default outfile: `/tmp/forge-api-client.js` (61,130,043 B).

```sh
node tools/agent/build-worker.js [payload] [outfile]
```
Rebuilds the spliced client text exactly as `__forgejsSplice` does for
`eagler-js-0`: the four `forgeJs*CallSites` passes (lifted from `script.js`
between the ASSET SOURCE / MOD COMPATIBILITY WARNING markers, the same way
`tests/forgejs-instance.test.js` lifts them), then the epilogue inserted at
`lastIndexOf('}))')`. Defaults: `/tmp/forge-api-client.js` →
``/tmp/worker-new.js`` (sanity band ~60.18–60.20 MB; grows as patches are
added).

npm aliases: `npm run extract-payload`, `npm run build-worker`.

## Recipes that also live outside the repo

- **Forge checkout** (for `audit-patch-surface.js` / `audit-coverage.js`):
  ```sh
  curl -sL -o /tmp/forge112.tgz \
    https://codeload.github.com/MinecraftForge/MinecraftForge/tar.gz/refs/heads/1.12.x
  tar xzf /tmp/forge112.tgz -C /tmp     # -> /tmp/MinecraftForge-1.12.x, 525 .java.patch
  ```
  Then:
  ```sh
  node tools/forgejs/tools/audit-patch-surface.js \
    /tmp/MinecraftForge-1.12.x/patches/minecraft /tmp/forge-api-client.js
  node tools/forgejs/tools/audit-coverage.js /tmp/MinecraftForge-1.12.x
  ```
- **`node_modules/`** is wiped at every rebranch too: run `npm install`
  before `npm test`.
- `/tmp` itself is wiped at rebranch — anything durable belongs here.
