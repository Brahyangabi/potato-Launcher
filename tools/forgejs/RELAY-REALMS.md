# Friends-only relay worlds: handoff pilot

This is a friends-only automation preview. Use disposable worlds until a full browser relay handoff has been verified. Render is not involved. Existing ForgeJS LAN sharing and relay joining carry gameplay. The next host loads the previous host's saved world into their own browser and starts a new relay session.

## Verified in the decoded-client harness

Run from the repository root:

```sh
node --max-old-space-size=3000 tools/forgejs/test/live-mixin.test.js --realm-archive-only
```

The native EPK exporter writes a fixture from one file store, and the native EPK importer reads those archive bytes into a separate store with a new world name. The test checks that the destination contains `level.dat` and the exact fixture bytes for a chunk and two player files. File IO uses in-memory stand-ins; the chunks and player files are opaque markers, not gameplay-generated data. This does not test IndexedDB, gameplay, account access, or a live relay.

## First browser proof

Use two browser profiles, two distinct Minecraft usernames and a disposable world. The current client's Singleplayer world backup/export and import controls are enough for a manual handoff; no hosted database is needed to prove the native world path.

1. A creates a world, shares it over relay LAN, and B joins. Give A and B distinguishable inventories and positions, and place a recognizable build.
2. A saves and quits the world, then exports its EPK backup. Transfer the file privately to B.
3. B imports it as a **new** world, opens it, and shares it over relay LAN. A joins B's new relay session. Verify the build and that each player gets **their own** inventory and position. Repeat in the opposite direction.
4. Do not automate handoff if inventory is swapped, duplicated, or reset. The decoded server writes a per-player file even for its current owner, but also writes a separate host NBT tag in world metadata. The round-trip test does not establish which record wins when a different player becomes host. If needed, normalize owner metadata in the imported copy before launch, preserving the original checkpoint.

## Automatic preview

- **Play** reserves the host. If there is a checkpoint, the client downloads it privately, validates native EPK framing, file paths, size and CRCs, removes `Data.Player` from `level.dat` and `level.dat_old`, and imports into a fresh local folder. Removing this tag avoids treating the previous host's inventory as the new host's; each per-player file is left intact. If there is no checkpoint, Play creates a survival world. It then opens hidden relay LAN and publishes the connection for members.
- **Join** uses the existing relay connection screen. For a guest observed in that relay session, a native disconnect triggers a bounded follow attempt: wait for the old lease/save to finish, connect to the next relay when available, or attempt to claim the single subsequent lease after a short randomized delay when a checkpoint exists. A voluntary quit does not start that process. The overlay offers **Cancel Auto Handoff** while a follow is pending.
- **Save and Quit** in a managed world (or **Save & Exit** in Crisps) saves and stops via the native game thread before requesting EPK export. The launcher uploads to private storage and atomically commits the pointer before releasing the lease. An unsuccessful upload can be retried or downloaded as a local backup; the previous cloud checkpoint is left intact.
- The checkpoint is explicit on save/quit, not periodic. An ungraceful browser close can roll back progress or leave a brand-new world without a cloud checkpoint. A suspended browser can lose the host lease. The upload cap is 20 MiB, and the menu displays the last checkpoint size and warns near the limit; uploads over 6 MiB resume after transient connection failures. The download, publish, upload and release controls remain available for manual recovery.
- Members who host receive a copy of the save. Hidden LAN keeps the code out of normal listing, but the relay code itself is not Minecraft username authentication; keep it in the group. Automated import is restricted to the native uncompressed EPK v2 format. Asset checks do not make an untrusted player or world safe.

The focused harness covers native archive normalization and traversal rejection, and exercises the queue against simulated worker replies (including suspension and resumption on the game tick thread). SQL was exercised locally with storage-policy fixtures. This does not establish that browser WebRTC, hosted Supabase or both real players' inventories work end to end. A two-browser handoff with distinct player inventories is the first deployment test.
