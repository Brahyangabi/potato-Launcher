# Potato Realms — Render Free pilot

A disposable Paper 1.12.2 world with EaglerXServer on the same Java process. This does not change the launcher or create a production Realm. ForgeJS 1.12.2 is the target; no protocol translation, Supabase, or Cloudflare is required for the test.

## Deploy on Render

1. Create a **Web Service**, connect this repository, and select the branch containing this folder. Choose **Docker** and **Free**. Do not add a paid instance, disk, or payment method for the pilot.
2. Set **Root Directory** to `tools/realms-render`. Leave Dockerfile Path and Docker Build Context at their defaults (`./Dockerfile` and `.` relative to the root directory). Leave HTTP Health Check Path blank so Render uses its default TCP check. Render terminates TLS and supplies `PORT`.
3. Add `EULA=TRUE` only after accepting the [Minecraft EULA](https://aka.ms/MinecraftEULA). Set `WHITELIST` to the two test Minecraft usernames, e.g. `PilotOne,PilotTwo` (use the exact capitalization of your in-game names, not launcher friend handles).
4. Deploy. Check the logs for Paper's `Done` message and that both EaglercraftXServer and LoginSecurity are enabled without errors. Add `wss://YOUR-SERVICE.onrender.com` in ForgeJS Multiplayer (no port). The first connection after sleep might time out while the game boots.
5. Each tester should claim their own nickname first with `/register` using a **new, disposable** password; `/login` on subsequent connections if needed. Offline-mode name filtering cannot verify who owns a name, and the first visitor who knows a permitted name could claim it. Do not advertise the endpoint, add operator accounts, or use real account credentials. Delete the service after the test.

## What this tests

Two players should join and explore in different directions for 10–15 minutes. Check for disconnects, lag, OOM/restarts, and sustained memory pressure in Render. A successful WebSocket upgrade is not a successful Minecraft login. A successful login is not a load test. Do not use the pilot for important builds: local world files and LoginSecurity registrations can disappear when Render sleeps, restarts, or redeploys. Durable snapshots are deliberately not implemented yet.

The `Render Realms pilot smoke test` GitHub workflow checks startup at 512 MiB and 0.1 CPU, plugin startup, the enabled whitelist setting, and a WebSocket upgrade. It does not test Render networking or authenticate a ForgeJS player.

References: [EaglerXServer and 1.12.2 support](https://github.com/lax1dude/eaglerxserver), [Paper container settings](https://docker-minecraft-server.readthedocs.io/en/latest/types-and-platforms/server-types/paper/), [Render Free limitations](https://render.com/docs/free). Plugin jars are downloaded at image build with pinned release hashes, not committed to this repository.

The image patches vanilla at build time: legacy Paperclip exceeded the runtime heap while applying that patch. The service starts from the prepared cache instead.
