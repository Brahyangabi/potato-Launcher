const session = chrome.storage.session;
const youtube = url => {
  try { return new URL(url).origin === 'https://www.youtube.com'; }
  catch { return false; }
};

chrome.action.onClicked.addListener(async tab => {
  try {
    if (youtube(tab.url)) {
      const { source } = await session.get('source');
      await session.set({ source: tab.id });
      if (source != null && source !== tab.id) {
        await chrome.action.setBadgeText({ tabId: source, text: '' }).catch(() => {});
      }
      await chrome.action.setBadgeText({ tabId: tab.id, text: 'ON' });
    } else if (/^https?:/.test(tab.url || '')) {
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['overlay.js'] });

    }
  } catch (error) { console.warn('Potato Media:', error.message); }
});

chrome.tabs.onRemoved.addListener(async tabId => {
  const { source } = await session.get('source');
  if (source === tabId) await session.remove('source');
});

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.id !== chrome.runtime.id || !sender.tab ||
      !['status', 'toggle', 'seek', 'disconnect'].includes(message?.media)) return;
  (async () => {
    const { source } = await session.get('source');
    if (source == null) return null;
    if (message.media === 'disconnect') {
      await session.remove('source');
      await chrome.action.setBadgeText({ tabId: source, text: '' }).catch(() => {});
      return null;
    }
    const tab = await chrome.tabs.get(source);
    if (!youtube(tab.url)) return null;
    const [reply] = await chrome.scripting.executeScript({
      target: { tabId: source },
      args: [message.media, Number.isFinite(message.time) ? message.time : null],
      func: async (command, time) => {
        if (location.origin !== 'https://www.youtube.com') return null;
        const video = document.querySelector('#movie_player video') || document.querySelector('video');
        if (!video) return null;
        if (command === 'toggle') {
          if (video.paused) await video.play();
          else video.pause();
        }
        const duration = Number.isFinite(video.duration) ? video.duration : null;
        if (command === 'seek' && time !== null && duration !== null) video.currentTime = Math.max(0, Math.min(duration, time));
        const id = new URLSearchParams(location.search).get('v');
        return { title: document.title.replace(/\s*- YouTube$/, ''), paused: video.paused,
          current: video.currentTime, duration, artwork: /^[\w-]{11}$/.test(id || '')
            ? `https://i.ytimg.com/vi/${id}/mqdefault.jpg` : null };
      }
    });
    return reply?.result ?? null;
  })().then(state => respond({ state }), () => respond({ error: 'Source unavailable. Reconnect the YouTube tab.' }));
  return true;
});
