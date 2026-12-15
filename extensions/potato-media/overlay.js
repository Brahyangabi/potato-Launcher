(() => {
  const id = 'potato-media-companion';
  const existing = document.getElementById(id);
  if (existing) { existing.remove(); return; }
  const host = document.createElement('div');
  host.id = id;
  const shadow = host.attachShadow({ mode: 'closed' });
  shadow.innerHTML = `<style>
    :host{all:initial;position:fixed;right:16px;top:16px;z-index:2147483647;color:#fff}
    section{box-sizing:border-box;width:min(320px,calc(100vw - 32px));padding:14px;background:#171923;border:1px solid #45485c;border-radius:12px;font:14px system-ui;box-shadow:0 10px 30px #0008}
    header,.track,.controls{display:flex;gap:10px;align-items:center}header{justify-content:space-between;margin-bottom:10px}
    img{width:64px;border-radius:5px}p{margin:0;overflow-wrap:anywhere}input{width:100%;margin:10px 0;accent-color:#a9a0ff}
    button{font:inherit;color:inherit;background:#303247;border:1px solid #575975;border-radius:6px;padding:4px 9px;cursor:pointer}button:disabled{opacity:.5}
    header div{display:flex;gap:5px}
    [hidden]{display:none!important}small{color:#c4c5d1}
  </style><section aria-label="Potato Media"><header><strong>Potato Media</strong><div><button id="fullscreen" aria-label="Toggle fullscreen with overlay" aria-pressed="false">Fullscreen</button><button id="close" aria-label="Close media overlay">×</button></div></header>
  <p id="fullscreen-error" role="status" hidden></p>
  <div class="track"><img alt="" referrerpolicy="no-referrer" hidden><p id="title">Connect a YouTube tab with the extension icon.</p></div>
  <input aria-label="Playback position" type="range" min="0" step="0.1" hidden>
  <div class="controls" hidden><button id="toggle">Play</button><small id="time"></small><button id="disconnect">Disconnect</button></div></section>`;
  const find = selector => shadow.querySelector(selector);
  const slider = find('input');
  const picture = find('img');
  let busy = false;
  let pending;
  let seeking = false;
  const format = value => `${Math.floor(value / 60)}:${String(Math.floor(value % 60)).padStart(2, '0')}`;
  async function update(media = 'status', time) {
    if (busy) { if (media !== 'status') pending = [media, time]; return; }
    busy = true;
    try {
      const { state, error } = await chrome.runtime.sendMessage({ media, time });
      find('#title').textContent = state?.title || error || 'Connect a YouTube tab with the extension icon.';
      find('.controls').hidden = !state;
      slider.hidden = state?.duration == null;
      picture.hidden = !state?.artwork;
      if (state?.artwork && picture.getAttribute('src') !== state.artwork) picture.src = state.artwork;
      if (state) {
        if (!seeking && state.duration != null) { slider.max = state.duration; slider.value = state.current; }
        find('#toggle').textContent = state.paused ? 'Play' : 'Pause';
        find('#time').textContent = format(state.current) + (state.duration == null ? ' · Live' : ' / ' + format(state.duration));
      }
    } catch { find('#title').textContent = 'Extension disconnected. Reopen this overlay.'; }
    finally {
      busy = false;
      if (pending && host.isConnected) { const next = pending; pending = null; update(...next); }
    }
  }
  const fullscreen = find('#fullscreen');
  const fullscreenError = find('#fullscreen-error');
  const stage = document.documentElement;
  function syncFullscreen() {
    const active = document.fullscreenElement === stage;
    fullscreen.textContent = active ? 'Exit fullscreen' : 'Fullscreen';
    fullscreen.setAttribute('aria-pressed', String(active));
  }
  fullscreen.hidden = !document.fullscreenEnabled || typeof stage.requestFullscreen !== 'function';
  fullscreen.onclick = async () => {
    fullscreenError.hidden = true;
    try {
      if (document.fullscreenElement === stage) await document.exitFullscreen();
      else await stage.requestFullscreen();
    } catch {
      fullscreenError.textContent = 'Fullscreen could not start. Exit game fullscreen first, then try again.';
      fullscreenError.hidden = false;
    }
  };
  document.addEventListener('fullscreenchange', syncFullscreen);
  syncFullscreen();
  find('#close').onclick = () => host.remove();
  find('#toggle').onclick = () => update('toggle');
  find('#disconnect').onclick = () => update('disconnect');
  slider.oninput = () => { seeking = true; };
  slider.onchange = () => { seeking = false; update('seek', Number(slider.value)); };
  document.documentElement.append(host);
  const timer = setInterval(() => { if (host.isConnected) update(); else { clearInterval(timer); document.removeEventListener('fullscreenchange', syncFullscreen); } }, 1000);
  update();
})();
