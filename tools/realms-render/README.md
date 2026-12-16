# Potato Realms — Render Free pilot

A disposable Paper 1.12.2 world with EaglerXServer on the same Java process. This does not change the launcher or create a production Realm. ForgeJS 1.12.2 is the target; no protocol translation, Supabase, or Cloudflare is required for the test.

## Deploy on Render

1. Create a **Web Service**, connect this repository, and select the branch containing this folder. Choose **Docker** and **Free**. Do not add a paid instance, disk, or payment method for the pilot.
2. Set **Root Directory** to `tools/realms-render`. Leave Dockerfile Path and Docker Build Context at their defaults (`./Dockerfile` and `.` relative to the root directory). Leave HTTP Health Check Path blank so Render uses its default TCP check. Render terminates TLS and supplies `PORT`.
3. Add `EULA=TRUE` only after accepting the [Minecraft EULA](https://aka.ms/MinecraftEULA). Set `WHITELIST` to a comma-separated list of trusted Minecraft usernames, e.g. `PilotOne,PilotTwo` (use the exact capitalization of your in-game names, not launcher friend handles).
4. Deploy. Check the logs for Paper's `Done` message and that both EaglercraftXServer and LoginSecurity are enabled without errors. Add `wss://YOUR-SERVICE.onrender.com` in ForgeJS Multiplayer (no port). The first connection after sleep might time out while the game boots.
5. Each tester should claim their own nickname first with `/register` using a **new, disposable** password; `/login` on subsequent connections if needed. Offline-mode name filtering cannot verify who owns a name, and the first visitor who knows a permitted name could claim it. Do not advertise the endpoint, add operator accounts, or use real account credentials. Delete the service after the test.

## What this tests

Two players should join and explore in different directions for 10–15 minutes. Check for disconnects, lag, OOM/restarts, and sustained memory pressure in Render. A successful WebSocket upgrade is not a successful Minecraft login. A successful login is not a load test. Do not use the pilot for important builds: local world files and LoginSecurity registrations can disappear when Render sleeps, restarts, or redeploys. Durable snapshots are deliberately not implemented yet.

The `Render Realms pilot smoke test` GitHub workflow checks startup at 512 MiB and 0.1 CPU, plugin startup, the enabled whitelist setting, and a WebSocket upgrade. It does not test Render networking or authenticate a ForgeJS player.

References: [EaglerXServer and 1.12.2 support](https://github.com/lax1dude/eaglerxserver), [Paper container settings](https://docker-minecraft-server.readthedocs.io/en/latest/types-and-platforms/server-types/paper/), [Render Free limitations](https://render.com/docs/free). Plugin jars are downloaded at image build with pinned release hashes, not committed to this repository.

The image patches vanilla at build time: legacy Paperclip exceeded the runtime heap while applying that patch. The service starts from the prepared cache instead.

## Next pilot: private cloud checkpoints (opt-in)

Cloud checkpoints also save the Realm's LoginSecurity SQLite database after a
confirmed shutdown. Existing registrations then survive Save & Stop and the
next wake; `/login` may still be required. Older checkpoints did not include
registrations, so affected players may need to register once more and complete
a successful checkpoint. The database contains password hashes: keep these
archives private. This does not add persistence to standalone mode without
cloud checkpoints.

This is an **operator-run** A → B → A rehearsal, not the launcher’s slot allocator.
The normal service is unchanged unless `REALMS_SLOT_MODE` is set. Use disposable
worlds. Do not enable this on top of an existing world you want to keep: the pilot
requires an empty slot and will refuse to replace existing `/data/world*` folders.

1. Apply [migration 009](../../supabase/migrations/202612090009_render_realms_pilot_bucket.sql)
   to create a separate private 40 MiB bucket. It does not grant browser access or
   change Crisps. In Supabase Storage, enable the project's S3 protocol and obtain
   S3 credentials **for local use only**. Never paste those credentials into Render,
   the launcher, or chat. Use the S3 region shown by Supabase.
2. With `boto3` installed locally and the AWS credential provider configured, run
   `python3 tools/realms-render/mint-ticket.py PROJECT REGION world-a`. The helper
   prints a signed PUT ticket for a new random checkpoint ID. Set those variables
   in Render's secret environment settings, excluding the comment. Keep the pilot's
   existing EULA and whitelist. Signed URLs are secrets too; use a new output ticket
   each run and don't put them in logs or Git. Turn off auto-deploy for the rehearsal.
3. Play A, then stop the service gracefully within the ticket lifetime. The process
   asks Paper to `stop`, waits for save/shutdown, compresses the three world folders,
   and uploads the next checkpoint. Confirm **`REALM CHECKPOINT UPLOADED`** and the
   new object in Storage before moving on. Render may cut shutdown short; if that
   happens, do not treat the new checkpoint as saved. Prior generations use different
   object names and aren't deleted by the pilot. This pilot doesn't back up plugin
   credentials, enforce Crisp membership, or handle ungraceful process death.
4. Start a fresh deployment with a `world-b` ticket (`new` mode). After B, do the
   same for A with `mint-ticket.py PROJECT REGION world-a --restore CHECKPOINT_ID`,
   where the ID is the printed name for the completed A upload, without `.tar.gz`.
   `restore` refuses to generate a blank replacement if the download is denied,
   missing, malformed, or belongs to a different world. Verify your blocks and
   inventory. Return the service to normal by removing `REALMS_SLOT_MODE`.

The storage adapter has local protocol/format fixtures, not a verified hosted
Supabase or Render recovery run. Delete disposable pilot objects after testing;
there is no automatic cloud retention and project quota still applies.

## Managed ForgeJS Realms (one-time operator setup)

Managed mode replaces the manual ticket workflow for the existing Render service.
Use a fresh ephemeral `/data`; back up any world you already care about before
switching modes. Keep Realm management restricted to trusted operators.

1. Apply migrations 009 and 010, then allowlist the pilot operator by inserting
   their Supabase Auth user UUID into `public.render_realm_operators` in the SQL
   editor. This is an account-level permission to create/start/stop owned worlds;
   the existing Paper whitelist separately controls Minecraft logins.
2. Deploy the updated Docker image on the **existing** Render service and set
   `REALMS_SLOT_MODE=managed`, `REALMS_STORAGE_PROJECT` to the Supabase project
   reference, and `REALMS_STORAGE_SERVICE_KEY` to a server-only legacy service-role JWT.
   Remove any old manual checkpoint ticket variables. Keep the existing `EULA`
   and `WHITELIST`. Do not put the key in Git, the launcher, or chat. `/realms-wake`
   is a public wake-up URL, not a control API. Leave the Render HTTP health-check
   path unset: idle mode has an HTTP listener; Paper takes that port while active.
3. Once deployed, sign in to the launcher and keep it open. In ForgeJS 1.12.2,
   open **Right Shift → Realms → Create Realm**. Choose settings, click **Play**,
   wait for readiness and click **Join** from the title screen. Use **Save & Stop**
   from the Realms tab, wait for the saved checkpoint, then play another Realm.
   There are no Render visits or signed tickets during normal use.

Verify A → B → A on the hosted service with a block and inventory marker in A.
After the last player disconnects, the managed worker waits 45 seconds, then
uses the same save-and-stop path as the manual button. Reconnecting within the
grace period cancels that automatic stop. A Realm nobody has joined is not
stopped by this rule. Apply `202612090016_render_realms_save_when_empty.sql`
before deploying the updated worker; on older schemas the automatic transition
is not enabled. This requires the worker to stay alive long enough to finish the
checkpoint and cannot protect against an abrupt infrastructure shutdown.

Managed workers log `Realm checkpoint committed: <generation>` only after storage
and the checkpoint pointer are confirmed. Paper's `Saving worlds` log alone
is not a cloud-save confirmation. A failed LoginSecurity snapshot no longer
blocks saving the world: the worker logs a warning and saves terrain and player
data without that optional database. Players may need to register again after
restoring such a checkpoint. If cloud save is not confirmed, retry before
restarting or redeploying the worker; do not assume the newest edits are durable.

The last committed checkpoint is the recovery point after container loss or
Render spin-down. The pilot does not save when the last player disconnects; save
explicitly before leaving. Do not use this with untrusted players: launcher
permissions authorize slot operations, not individual Minecraft connections.
Players on the active Realm’s whitelist can connect directly to that world.
If the owner saves a blank list, anyone with the address can connect while the
Realm is running.
Crisps and its storage are not changed by managed mode.

### Settings the pilot exposes

| Environment setting | Options | When it matters |
| --- | --- | --- |
| `REALMS_SEED` | Empty for random, or a number/text seed | New world only |
| `REALMS_WORLD_TYPE` | `default`, `flat`, `large-biomes`, `amplified` | New world only; amplified is a heavier experiment |
| `REALMS_DIFFICULTY` | `peaceful`, `easy` (default), `normal`, `hard` | Set on startup; Paper may retain a world's locked difficulty |
| `REALMS_GAME_MODE` | `survival` (default), `creative`, `adventure`, `spectator` | Default mode; does not force a returning player's saved mode |

Future per-Realm settings could include PvP, Keep Inventory, mob spawning/griefing,
fire spread, day/night and weather cycles, structures, Nether access, and the world
border. Keep player cap, view distance and resource-heavy knobs operator-controlled
until there's a load test at the Free limit. The default server cap is now 20;
this is not a tested capacity. `REALMS_MAX_PLAYERS` can override it. Add players to each Realm in ForgeJS, or use the existing `WHITELIST` as a
server-wide fallback.

### ForgeJS customization and legacy worlds

The title screen's **Realms** button opens managed Realms. The **Legacy Crisps**
tab still opens existing relay saves; there is no conversion or deletion.
Apply migration 012 and deploy the updated image before using the new settings.
No new environment variables or credentials are required for this upgrade.

World creation supports seed, world type and structure generation. Use **Edit
settings** on a stopped Realm to change its name, difficulty, default game mode,
PvP, Nether access, and flight allowance. Flight allowance does not grant flight
permissions. The Overworld game-rule toggles are Keep Inventory, mob griefing,
mob spawning, fire tick, daylight cycle, weather cycle, natural regeneration,
and death messages. Settings apply at the next Play; the game rules are sent by
the controller's private Paper console. Existing worlds keep their creation
settings. User command permissions and plugins are not editable from ForgeJS.

**Per-Realm whitelist:** Apply migrations 014 and 015 and deploy the updated image. In
**Realms → Edit settings**, enter exact Minecraft names separated by commas or
new lines. A nonempty list replaces (does not extend) the fallback `WHITELIST`
for that Realm; include yourself. A blank list opens it to anyone with the
server address, subject to the normal login plugin and player cap. Existing
Realms that inherit the fallback keep it until you save an explicit list or
save the field blank. Only the owner can edit access, and changes apply on
the next Play. This is not launcher-account verification or a command role.

**Delete Realm:** Apply migration 013, then use **Delete Realm** on a stopped
Realm. Deletion removes it from ForgeJS and frees one of the owner’s Realm
slots. Its private checkpoint data is retained; deletion does not purge
cloud storage. An active or queued Realm cannot be deleted.
