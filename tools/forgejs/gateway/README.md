# Private ForgeJS gateway for Forge 1.12.2

This gateway connects ForgeJS multiplayer to **one operator-configured Minecraft
1.12.2 Forge server**. It accepts Eagler WebSocket protocol 3, performs Java
protocol 340 login with the `\0FML\0` handshake marker, translates Java TCP
framing and compression, and leaves the FML exchange to ForgeJS and Forge.
It is not a general proxy and does not accept a destination from the player.

## Run locally

1. Start a disposable Forge 1.12.2 test server with `online-mode=false`. Keep
   its Minecraft port private; preferably bind it to loopback on the same host.
   Use a server and mod set with registry IDs compatible with your ForgeJS client.
2. From the repository root:

   ```sh
   npm --prefix tools/forgejs/gateway ci
   FORGEJS_BACKEND=127.0.0.1 FORGEJS_BACKEND_PORT=25565 \
     npm --prefix tools/forgejs/gateway start
   ```

3. Open the **ForgeJS** 1.12.2 build and enter `ws://127.0.0.1:8081/forge`
   in Multiplayer → Direct Connect. The address is local to the **browser**,
   not the launcher host. If your browser blocks plain WebSockets from an HTTPS
   page, use a trusted TLS reverse proxy and connect to `wss://…/forge`.
4. For a live acceptance test, confirm the Forge server logs a **modded** login,
   the client enters the world, and the player can move, disconnect, and rejoin.
   A WebSocket upgrade alone does not verify Forge login.

`FORGEJS_BIND` and `FORGEJS_PORT` default to `127.0.0.1` and `8081`. Configure
`FORGEJS_ORIGIN` to the exact launcher origin (including the scheme and any
non-default port) when using a reverse proxy; it is mandatory on non-loopback
listeners. This is **not authentication**. Offline-mode usernames can be
impersonated, including whitelisted names. Do not expose the gateway unauthenticated
to the public Internet. Use a VPN or an access-controlled TLS reverse proxy;
keep the backend Minecraft port private. Java online-mode login, passwords,
Eagler skin/cape services and public server-list ping are not implemented.

ForgeJS rejects registry entries it cannot map to the same local IDs. This
means a successful transport login does not imply arbitrary modpack support.
The gateway transport tests run with real local WebSocket and TCP sockets to a
protocol fixture, including compressed packets through FML completion and a
Join Game frame. They do not run a Java Forge server:

```sh
npm --prefix tools/forgejs/gateway test
npm run test:live-mod
```
