# Launcher accounts

The GitHub Pages launcher supports optional Google sign-in via hosted Supabase Auth. Guest play remains available. Sign-in creates a stable launcher identity; it does not create a Minecraft account, sync world files, or let users join a world yet.

## Enable Google sign-in

1. Create a hosted Supabase project. In **Authentication → Providers → Google**, enable Google and note the Supabase callback URL shown there.
2. In Google Cloud, create a **Web application** OAuth client. Add the Supabase callback URL (normally `https://<project-ref>.supabase.co/auth/v1/callback`) as an authorized redirect URI. Configure the consent screen and add test users if the app is in testing mode. Paste the Google client ID and secret into the **Supabase dashboard**, not into the repository.
3. In Supabase **Authentication → URL Configuration**, set the Site URL to the deployed launcher URL and allow that exact launcher URL as a redirect. The return URL preserves the current page path, e.g. `https://<owner>.github.io/potato-Launcher/`. For local testing, allow the exact local test URL separately; don't allow wildcard production redirects.
4. Fill `account-config.js` with the public HTTPS project URL and **publishable** key (`sb_publishable_…`), then deploy. Never put the Google secret, database password, `service_role` key, or Supabase secret key in the repo or in browser code. Until the public config is filled in, the menu explains that sign-in is not set up and the launcher remains playable.

The SDK is vendored from the npm release `@supabase/supabase-js@2.120.0` (UMD build); its license is included. No extra service or database schema is required for sign-in.

## Enable profile and settings sync

Run [`supabase/migrations/202612090001_launcher_sync.sql`](supabase/migrations/202612090001_launcher_sync.sql) in the hosted project’s **SQL Editor**. It creates the settings table and enables row-level security: signed-in players can read and write only rows with their own user ID. Without this migration, sign-in still works and the menu reports that cloud sync is unavailable.

- **Launcher profile:** username, uploaded skin, and slim/classic choice. The existing profile bridge applies them to supported Minecraft clients at launch. Changes in a client’s separate skin/profile editor do not flow back to the launcher.
- **Launcher preferences:** theme, launcher style, UI scale, launch method, and sprint key. Custom connection URLs and credentials stay local.
- **Game options:** native settings for each supported storage namespace, including options written by the in-game menus. Several builds intentionally share a namespace. Options can include local resource pack names, but do not include the pack files. Leave the signed-in launcher open while playing to upload changes automatically. The running client will not hot-reload restored settings; close it before restoring, then launch it again.

When cloud and browser data differ on sign-in or after **Check cloud settings**, choose which copy to use. Restoring reloads the launcher and keeps a local backup of the previous supported settings under `potato.accountSyncBackup`. Sync saves only locally changed keys during a session, with last write winning if two devices edit the same setting. Guest play never saves to the account. Worlds, mod JARs, pack ZIPs, and sign-in tokens are not part of the settings backup or sync payload.

## Enable Friends

Run [`supabase/migrations/202612090002_launcher_friends.sql`](supabase/migrations/202612090002_launcher_friends.sql) in the hosted project's **SQL Editor**. Signed-in players open the Friends icon next to the bell and claim a unique Friends name (3–24 letters, digits or underscores, case-insensitive). This is separate from their Minecraft username; share this name to receive a request. Use **Refresh** to check for updates while the popup is open.

The account holder can see only their own relationship list. Only the recipient can accept; either side can remove a relationship. The Friends popup does not expose Google emails or account IDs. This step adds friendship only, not presence or world joining.

To show skin pictures, also run [`supabase/migrations/202612090003_friend_avatars.sql`](supabase/migrations/202612090003_friend_avatars.sql). The launcher publishes only a small PNG head crop from the equipped launcher skin, not the full skin. Only accepted friends can fetch it; pending requests and guests use the placeholder. Without this migration, Friends still works with placeholders.

## ForgeJS 1.12.2 Friends and public server join

Run [`supabase/migrations/202612090004_forgejs_presence.sql`](supabase/migrations/202612090004_forgejs_presence.sql) after the Friends and avatar migrations. Keep the signed-in launcher tab open when launching ForgeJS. The title-screen **Friends** button takes the former Edit Profile slot; change the equipped profile from the launcher. Open ForgeJS Friends to see your accepted friends' avatars and online status. A client heartbeat expires after 75 seconds if it stops reaching the service. This status means ForgeJS is online, not simply that the account is signed in on the launcher.

Players can opt in to sharing their current public server using the checkbox in the ForgeJS Friends menu. The address is visible to accepted friends only. The client does not advertise hidden servers, local/LAN games, addresses with credentials or queries, or endpoints without a public-looking hostname and secure WebSocket transport. Server cookies are never shared or used by the Join action. Join is available from the title screen, checks the friend's current endpoint again, and uses the client's normal multiplayer connection, so any server-side restrictions still apply. For invites and LAN presence, also run [`supabase/migrations/202612090005_forgejs_invites.sql`](supabase/migrations/202612090005_forgejs_invites.sql). The pause menu's **Invite Friends** button can send a two-minute invitation to an accepted friend while you are connected to a public server or hosting via **Start LAN World**. The recipient can accept from their title screen without copying a code. A hidden LAN world is never published in the list, but you can explicitly invite a friend to it. As with normal Eaglercraft LAN, the host and relay have to stay connected and peer-to-peer networking can expose the host IP to the guest. Use **Whitelist** next to **Hidden** before starting a LAN world to allow only the Minecraft usernames you list. The setting is saved in this browser and takes effect when you start sharing. An enabled empty list blocks all guests. This is a username check on the host, not account authentication: an offline client that can claim an allowed username is not independently verified.

## Joining friends: two separate pieces

- **Social and discovery (Supabase):** accounts, accepted friend invites, and short-lived joinable-world announcements. Use row-level policies so only accepted friends see a friends-only session. Host opt-in, expiry, and revocation are part of the design; never make IP addresses or session secrets public. The launcher can display a Join action once a compatible game client can consume the session ticket.
- **Gameplay transport:** first target one Eaglercraft build and verify its existing **Share to LAN / Join Shared World** flow with a relay it supports. If supported, the host shares a world while their game is open and Supabase distributes the invite privately. Supabase Realtime is not the Minecraft game relay. If nobody should have to keep a game open, use a managed game host with a compatible Eaglercraft WebSocket gateway instead; that is a separate service and usually a separate cost.

Start with one private invitation and two browsers on the same supported build. Then add friends and presence. Do not expose Join for a build until the actual connection and access controls work.

### ForgeJS Crisps preview

Run [`202612090006_forgejs_crisps.sql`](supabase/migrations/202612090006_forgejs_crisps.sql), [`202612090007_forgejs_crisp_relay.sql`](supabase/migrations/202612090007_forgejs_crisp_relay.sql), then [`202612090008_forgejs_crisp_upload_limit.sql`](supabase/migrations/202612090008_forgejs_crisp_upload_limit.sql) after the Friends migrations. The **Crisps** title-screen menu stores one private listing per account, with up to eight explicitly added accepted friends. Both listing and save access require a current friendship for guests. Keep the launcher tab open so the game can use the signed-in account without receiving its token.

In ForgeJS, click **Crisps → Play** to open a sleeping world or **Join** to connect to its existing host. The first player to reserve an idle Crisp starts a new world if no checkpoint exists, or downloads and imports the latest save before opening hidden relay LAN. For the host, **Save and Quit** or **Save & Exit** in Crisps stops the integrated server, exports its EPK and publishes the checkpoint. Guests joined through Crisps can follow an unexpected relay disconnect once the next checkpoint/host is available. Closing the browser instead of saving preserves only the last committed checkpoint (if any). The private bucket caps each upload at 20 MiB. The EPK buttons remain available for recovery. See [`RELAY-REALMS.md`](tools/forgejs/RELAY-REALMS.md) before using real worlds.
