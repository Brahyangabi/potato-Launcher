'use strict';

// Forge 1.12.x uses inclusive bounds and reads moving button bounds on every check.
class HoverChecker {
  constructor(args, now = Date.now) {
    this.now = now;
    if (args.length === 2) {
      [this.button, this.threshold] = args;
      this.hoverStart = 0; // The button constructor leaves Java's default long value.
    } else {
      this.updateBounds(...args);
      this.threshold = args[4];
      this.resetHoverTimer();
    }
  }
  updateBounds(top, bottom, left, right) {
    this.bounds = [top, bottom, left, right];
  }
  checkHover(x, y, canHover = true) {
    const b = this.button;
    if (b != null) {
      const left = b.$xPosition2 ?? b.x ?? b.xPosition;
      const top = b.$yPosition ?? b.y ?? b.yPosition;
      this.updateBounds(top, top + (b.$height21 ?? b.height), left, left + (b.$width19 ?? b.width));
      canHover = canHover && (b.$visible0 ?? b.visible);
    }
    const [top, bottom, left, right] = this.bounds || [0, 0, 0, 0];
    if (!canHover || y < top || y > bottom || x < left || x > right) this.resetHoverTimer();
    else if (this.hoverStart === -1) this.hoverStart = this.now();
    return !!canHover && this.hoverStart !== -1 && this.now() - this.hoverStart >= this.threshold;
  }
  resetHoverTimer() { this.hoverStart = -1; }
}
module.exports = { HoverChecker };
