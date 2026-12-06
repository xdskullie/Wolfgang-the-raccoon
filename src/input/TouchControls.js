import * as THREE from 'three';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

/** True on phones and tablets (or any device whose main pointer is a finger). */
export function isTouchDevice() {
  return (window.matchMedia?.('(pointer: coarse)').matches ?? false) || (navigator.maxTouchPoints > 0 && 'ontouchstart' in window);
}

/**
 * Touch controls, layered on the same camera and cursor as the mouse:
 *
 *   one finger      → the play target (Wolfgang chases your finger); a quick
 *                     tap on him is a poke (handled in poke.js)
 *   two fingers     → drag to look around, pinch to zoom in/out
 *   move pad        → bottom-left on-screen stick, moves like W A S D
 *
 * During a two-finger gesture the play target is paused, so looking around
 * never drags the raccoon with it (like holding the right mouse button).
 */
export class TouchControls {
  constructor({ dom, fly, director, cursor }) {
    Object.assign(this, { dom, fly, director, cursor });
    this.touches = new Map(); // pointerId → {x, y}
    this.gesture = null;
    this.lookSensitivity = 0.005;
    this.pinchPush = 0.012; // m/s of camera push per pixel of pinch

    dom.addEventListener('pointerdown', (e) => this._down(e));
    dom.addEventListener('pointermove', (e) => this._move(e));
    for (const ev of ['pointerup', 'pointercancel']) dom.addEventListener(ev, (e) => this._up(e));
    this._buildPad();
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
    // Two-finger drag: look around.
    this.fly.targetYaw -= (mid.x - g.mid.x) * this.lookSensitivity;
    this.fly.targetPitch = clamp(this.fly.targetPitch - (mid.y - g.mid.y) * this.lookSensitivity, -1.45, 1.45);
    // Pinch: zoom along the view.
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.fly.camera.quaternion);
    this.fly.velocity.addScaledVector(fwd, (dist - g.dist) * this.pinchPush);
    if (this.fly.velocity.length() > 3) this.fly.velocity.setLength(3);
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
    this.director.set('free');
  }

  /** On-screen move pad (bottom-left), shown only on touch screens. */
  _buildPad() {
    const pad = document.createElement('div');
    pad.id = 'movepad';
    pad.innerHTML = '<div class="knob"></div>';
    const knob = pad.firstChild;
    document.body.appendChild(pad);
    this.pad = pad;
    let id = null;
    const R = 44; // max knob travel (px)
    const set = (e) => {
      const r = pad.getBoundingClientRect();
      let dx = e.clientX - (r.left + r.width / 2);
      let dy = e.clientY - (r.top + r.height / 2);
      const len = Math.hypot(dx, dy);
      if (len > R) (dx *= R / len), (dy *= R / len);
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      this.fly.joy.x = dx / R;
      this.fly.joy.y = dy / R;
    };
    const reset = () => {
      id = null;
      knob.style.transform = '';
      this.fly.joy.x = this.fly.joy.y = 0;
    };
    pad.addEventListener('pointerdown', (e) => {
      e.stopPropagation(); // not a play target, not a poke
      id = e.pointerId;
      pad.setPointerCapture(e.pointerId);
      this.director.set('free');
      set(e);
    });
    pad.addEventListener('pointermove', (e) => {
      if (e.pointerId === id) set(e);
    });
    pad.addEventListener('pointerup', reset);
    pad.addEventListener('pointercancel', reset);
  }
}
