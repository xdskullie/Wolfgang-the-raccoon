import * as THREE from 'three';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
// Smooth start and finish for mode changes / resets.
const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const _e = new THREE.Euler(0, 0, 0, 'YXZ');

/**
 * Two fixed cameras:
 *
 *   1 Corner – stands in a corner of the room
 *   2 Sleep  – hangs above the cardboard box
 *
 * Each camera's POSITION NEVER CHANGES. The camera only turns and zooms its lens:
 *
 *   right mouse + drag  turn the view (horizontal inverted: drag left = look right;
 *                       drag up = look up)
 *   mouse wheel         lens zoom: up = zoom in (narrower field of view),
 *                       down = zoom out (wider)
 *   select a mode       that mode's own position, rotation and zoom, every time
 *                       (also when it's already the active mode)
 *
 * On a mode change the position is set to the new mode's exact coordinates
 * at once (never interpolated); rotation and zoom ease over ~0.7 s.
 *
 * camera.position is only ever *assigned* the fixed constants – drag, zoom and
 * transitions touch rotation and field of view only.
 */
export class CameraDirector {
  constructor({ camera, dom, modes }) {
    this.camera = camera;
    this.dom = dom;
    // Defaults per mode: fixed position, plus yaw/pitch from its look-at point.
    this.modes = {};
    for (const [name, m] of Object.entries(modes)) {
      const pos = Object.freeze([...m.position]);
      const d = new THREE.Vector3(...m.lookAt).sub(new THREE.Vector3(...pos));
      this.modes[name] = Object.freeze({
        position: pos,
        yaw: Math.atan2(-d.x, -d.z),
        pitch: Math.atan2(d.y, Math.hypot(d.x, d.z)),
        fov: m.fov,
      });
    }

    this.mode = null;
    this.onChange = null;

    // Limits
    this.minPitch = -1.35; // ~77° down: never past straight down (no flip)
    this.maxPitch = 1.2; // ~69° up
    this.minFov = 20; // zoomed in
    this.maxFov = 75; // zoomed out
    this.rotateSpeed = 0.004; // rad per pixel at 60° FOV (slower when zoomed in)
    this.zoomSpeed = 0.0011; // per wheel pixel

    // Current view and where drags/wheel are taking it (damped).
    this.yaw = 0;
    this.pitch = 0;
    this.fov = camera.fov;
    this.target = { yaw: 0, pitch: 0, fov: camera.fov };
    this.tween = null; // eased reset to a mode's defaults
    this.dragging = false;

    dom.addEventListener('contextmenu', (e) => e.preventDefault());
    dom.addEventListener('pointerdown', (e) => {
      if (e.button !== 2) return;
      this.dragging = true;
      dom.setPointerCapture?.(e.pointerId);
    });
    window.addEventListener('pointerup', (e) => {
      if (e.button === 2) this.dragging = false;
    });
    window.addEventListener('blur', () => (this.dragging = false));
    dom.addEventListener('pointermove', (e) => {
      if (this.dragging) this.rotate(e.movementX, e.movementY);
    });
    dom.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const px = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
        this.zoom(Math.exp(px * this.zoomSpeed));
      },
      { passive: false }
    );
    window.addEventListener('keydown', (e) => {
      if (e.target?.tagName === 'INPUT' && e.target.type !== 'range') return;
      if (e.code === 'Digit1' || e.code === 'Numpad1') this.set('corner');
      if (e.code === 'Digit2' || e.code === 'Numpad2') this.set('sleep');
    });
  }

  /** Activate a mode – or reset it, if it's already active – to its defaults. */
  set(mode) {
    const m = this.modes[mode];
    if (!m) return;
    const first = this.mode === null;
    this.mode = mode;
    // Position: the mode's exact coordinates, immediately.
    this.camera.position.set(m.position[0], m.position[1], m.position[2]);
    if (first) {
      // Page load: start exactly at the defaults, no animation.
      this.yaw = this.target.yaw = m.yaw;
      this.pitch = this.target.pitch = m.pitch;
      this.fov = this.target.fov = m.fov;
      this.tween = null;
      this._apply();
    } else {
      // Rotation and zoom ease from wherever they are to the defaults.
      this.tween = {
        t: 0,
        dur: 0.7,
        from: { yaw: this.yaw, pitch: this.pitch, fov: this.fov },
        to: { yaw: this.yaw + wrapAngle(m.yaw - this.yaw), pitch: m.pitch, fov: m.fov },
      };
    }
    this.onChange?.(mode);
  }

  /** Turn the view by a screen drag (pixels). Position is untouched. */
  rotate(dx, dy) {
    this._endTween();
    const k = this.rotateSpeed * (this.fov / 60);
    this.target.yaw += dx * k; // inverted: drag left → look right (like dragging the scene)
    this.target.pitch = clamp(this.target.pitch - dy * k, this.minPitch, this.maxPitch); // drag up → look up
  }

  /** Lens zoom: factor < 1 zooms in (narrower FOV), > 1 zooms out. Position is untouched. */
  zoom(factor) {
    this._endTween();
    this.target.fov = clamp(this.target.fov * factor, this.minFov, this.maxFov);
  }

  _endTween() {
    if (!this.tween) return;
    // Continue smoothly from where the reset had got to.
    this.tween = null;
    this.target.yaw = this.yaw;
    this.target.pitch = this.pitch;
    this.target.fov = this.fov;
  }

  update(dt) {
    const m = this.modes[this.mode];
    if (!m) return;
    if (this.tween) {
      const T = this.tween;
      T.t = Math.min(T.dur, T.t + dt);
      const u = easeInOutCubic(T.t / T.dur);
      this.yaw = T.from.yaw + (T.to.yaw - T.from.yaw) * u;
      this.pitch = T.from.pitch + (T.to.pitch - T.from.pitch) * u;
      this.fov = T.from.fov + (T.to.fov - T.from.fov) * u;
      if (T.t >= T.dur) {
        this.tween = null;
        this.target.yaw = this.yaw = T.to.yaw;
        this.target.pitch = this.pitch = T.to.pitch;
        this.target.fov = this.fov = T.to.fov;
      }
    } else {
      // Drags and wheel: glide to the target (frame-rate independent).
      const k = 1 - Math.exp(-14 * dt);
      this.yaw += (this.target.yaw - this.yaw) * k;
      this.pitch += (this.target.pitch - this.pitch) * k;
      this.fov += (this.target.fov - this.fov) * (1 - Math.exp(-10 * dt));
    }
    this._apply();
  }

  _apply() {
    const m = this.modes[this.mode];
    // Re-assert the fixed position (same constants, never computed).
    this.camera.position.set(m.position[0], m.position[1], m.position[2]);
    this.camera.quaternion.setFromEuler(_e.set(this.pitch, this.yaw, 0, 'YXZ'));
    if (Math.abs(this.camera.fov - this.fov) > 1e-6) {
      this.camera.fov = this.fov;
      this.camera.updateProjectionMatrix();
    }
  }
}
