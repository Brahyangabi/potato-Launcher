/* Website-owned F11 handling: keep the game document's HUD and overlays in fullscreen. */
function installPotatoGameFullscreen(view) {
    if (view.__potatoGameFullscreenInstalled) return;
    view.__potatoGameFullscreenInstalled = true;
    view.addEventListener('keydown', event => {
        if (event.key !== 'F11' || !event.isTrusted || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        const doc = view.document;
        let stageDoc = doc;
        // Only an explicitly marked launcher wrapper may take over a child game's fullscreen.
        try {
            if (view.frameElement?.closest('[data-potato-game-stage]')) stageDoc = view.parent.document;
        } catch { /* cross-origin parent: fullscreen the game document instead */ }
        const stage = stageDoc.querySelector('[data-potato-game-stage]') || stageDoc.documentElement;
        if (!stageDoc.fullscreenEnabled || typeof stage.requestFullscreen !== 'function') return;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (event.repeat) return;
        const operation = stageDoc.fullscreenElement === stage ? stageDoc.exitFullscreen() : stage.requestFullscreen();
        Promise.resolve(operation).catch(error => console.warn('Potato fullscreen:', error.message));
    }, true);
}

if (typeof window !== 'undefined' && document.currentScript?.hasAttribute('data-potato-game-fullscreen')) {
    installPotatoGameFullscreen(window);
}
if (typeof module !== 'undefined') module.exports = { installPotatoGameFullscreen };
