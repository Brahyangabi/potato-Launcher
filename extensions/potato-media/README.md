# Potato Media Companion (Chromium)

Free, unpacked Manifest V3 extension. No Chrome Web Store account or release.

1. Open `chrome://extensions` (or `edge://extensions`), enable **Developer mode**, and choose **Load unpacked**. Select this `extensions/potato-media` folder.
2. Pin **Potato Media Companion** from the browser's Extensions menu.
3. Open and play a video on `https://www.youtube.com`. Click the extension icon on that tab. The **ON** badge marks the source.
4. Open Potato Launcher and click the extension icon there. The overlay displays the source video and can play, pause, or seek. Click **Disconnect** to forget the source, or **×** to hide the overlay.

The overlay is injected into the current top-level tab, not into ForgeJS. Reopen it after reloading or navigating. Use **Fullscreen** in the media overlay to fullscreen the entire game tab and keep the overlay visible. Open the overlay in the tab or window that actually contains the game first. If a game uses its own fullscreen shortcut to fullscreen only a canvas or iframe, exit that mode first and use the overlay button instead. If the YouTube tab closes or loses its temporary permission, connect it again. Live streams have no seek slider when the player reports an unknown duration. Ads, embedded players, YouTube Music, other services, and desktop apps are not first-version targets.

The extension requests temporary `activeTab` access only when you click its icon and uses session storage for the source tab ID. Metadata and commands stay in the browser extension; the overlay loads public thumbnail images directly from YouTube's image host. Audio stays in YouTube. No account, backend, or audio capture is used.
