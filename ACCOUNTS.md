# Launcher accounts

The GitHub Pages launcher supports optional Google sign-in via hosted Supabase Auth. Guest play, the local Minecraft name and skin, packs, and worlds are not affected. Sign-in creates a stable launcher identity; it does not create a Minecraft account, sync game files, or let users join a world yet.

## Enable Google sign-in

1. Create a hosted Supabase project. In **Authentication → Providers → Google**, enable Google and note the Supabase callback URL shown there.
2. In Google Cloud, create a **Web application** OAuth client. Add the Supabase callback URL (normally `https://<project-ref>.supabase.co/auth/v1/callback`) as an authorized redirect URI. Configure the consent screen and add test users if the app is in testing mode. Paste the Google client ID and secret into the **Supabase dashboard**, not into the repository.
3. In Supabase **Authentication → URL Configuration**, set the Site URL to the deployed launcher URL and allow that exact launcher URL as a redirect. The return URL preserves the current page path, e.g. `https://<owner>.github.io/potato-Launcher/`. For local testing, allow the exact local test URL separately; don't allow wildcard production redirects.
4. Fill `account-config.js` with the public HTTPS project URL and **publishable** key (`sb_publishable_…`), then deploy. Never put the Google secret, database password, `service_role` key, or Supabase secret key in the repo or in browser code. Until the public config is filled in, the menu explains that sign-in is not set up and the launcher remains playable.

The SDK is vendored from the npm release `@supabase/supabase-js@2.120.0` (UMD build); its license is included. No extra service or database schema is required for sign-in.

## Joining friends: two separate pieces

- **Social and discovery (Supabase):** accounts, accepted friend invites, and short-lived joinable-world announcements. Use row-level policies so only accepted friends see a friends-only session. Host opt-in, expiry, and revocation are part of the design; never make IP addresses or session secrets public. The launcher can display a Join action once a compatible game client can consume the session ticket.
- **Gameplay transport:** first target one Eaglercraft build and verify its existing **Share to LAN / Join Shared World** flow with a relay it supports. If supported, the host shares a world while their game is open and Supabase distributes the invite privately. Supabase Realtime is not the Minecraft game relay. If nobody should have to keep a game open, use a managed game host with a compatible Eaglercraft WebSocket gateway instead; that is a separate service and usually a separate cost.

Start with one private invitation and two browsers on the same supported build. Then add friends and presence. Do not expose Join for a build until the actual connection and access controls work.
