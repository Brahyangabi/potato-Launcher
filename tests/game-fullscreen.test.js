'use strict';
const assert = require('node:assert/strict');
const { installPotatoGameFullscreen } = require('../game-fullscreen');

const doc = { fullscreenEnabled: true, fullscreenElement: null, querySelector: () => null,
    exitFullscreen() { this.fullscreenElement = null; } };
doc.documentElement = { requestFullscreen() { doc.fullscreenElement = this; } };
const listeners = [];
const view = { document: doc, addEventListener(...args) { listeners.push(args); } };
installPotatoGameFullscreen(view);
installPotatoGameFullscreen(view);
assert.equal(listeners.length, 1);
const [type, keydown, capture] = listeners[0];
assert.equal(type, 'keydown');
assert.equal(capture, true);
let intercepted = 0;
const press = (fields = {}) => keydown({ key: 'F11', isTrusted: true,
    preventDefault() { intercepted++; }, stopImmediatePropagation() {}, ...fields });
press({ key: 'F10' });
press({ isTrusted: false });
assert.equal(intercepted, 0);
press();
assert.equal(doc.fullscreenElement, doc.documentElement);
press({ repeat: true });
assert.equal(doc.fullscreenElement, doc.documentElement);
press();
assert.equal(doc.fullscreenElement, null);
const stage = { requestFullscreen() { parent.fullscreenElement = this; } };
const parent = { ...doc, querySelector: () => stage };
view.parent = { document: parent };
view.frameElement = { closest: () => stage };
press();
assert.equal(parent.fullscreenElement, stage);
console.log('game fullscreen: F11 targets the game document or launcher stage');
