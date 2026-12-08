/** True on phones and tablets (or any device whose main pointer is a finger). */
export function isTouchDevice() {
  return (window.matchMedia?.('(pointer: coarse)').matches ?? false) || (navigator.maxTouchPoints > 0 && 'ontouchstart' in window);
}

/**
 * Touch controls, using the same camera and cursor as the mouse:
 *
 *   one finger   → the play target (Wolfgang chases your finger); a quick
 *                  tap on him is a poke (handled in poke.js)
 *   two fingers  → drag to turn the camera's view, pinch to zoom the lens
 *                  (the camera itself never moves)
 *
 * During a two-finger gesture the play target is paused, so moving the
 * camera never drags the raccoon with it (like holding the right mouse button).
 */
export class TouchControls {
  constructor({ dom, director, cursor }) {
    Object.assign(this, { dom, director, cursor });
    this.touches = new Map(); // pointerId → {x, y}
    this.gesture = null;
    dom.addEventListener('pointerdown', (e) => this._down(e));
    dom.addEventListener('pointermove', (e) => this._move(e));
    for (const ev of ['pointerup', 'pointercancel']) dom.addEventListener(ev, (e) => this._up(e));
  }

  _down(e) {
    if (e.pointerType !== 'touch') return;
    this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.touches.size >= 2) this._startGesture();
  }

  _move(e) {
    if (e.pointerType !== 'touch' || !this.touches.has(e.pointerId)) return;
    this.touches.get(e.pointerId).x = e.clientX;
    this.touches.get(e.pointerId).y = e.clientY;
    if (!this.gesture || this.touches.size < 2) return;
    const [a, b] = [...this.touches.values()];
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const dist = Math.hypot(a.x - b.x, a.y - b.y);
    const g = this.gesture;
    // Two-finger drag: turn the view. Pinch apart: zoom in; together: zoom out.
    this.director.rotate(mid.x - g.mid.x, mid.y - g.mid.y);
    if (g.dist > 1 && dist > 1) this.director.zoom(g.dist / dist);
    g.mid = mid;
    g.dist = dist;
  }

  _up(e) {
    if (e.pointerType !== 'touch') return;
    this.touches.delete(e.pointerId);
    if (this.touches.size < 2 && this.gesture) {
      this.gesture = null;
      // Resume play a moment later so the last finger lifting isn't read as play.
      setTimeout(() => {
        if (!this.gesture) this.cursor.suspended = false;
      }, 250);
    }
  }

  _startGesture() {
    const [a, b] = [...this.touches.values()];
    this.gesture = { mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, dist: Math.hypot(a.x - b.x, a.y - b.y) };
    this.cursor.suspended = true;
  }
}
