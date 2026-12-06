import * as THREE from 'three';

const _q = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _target = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

/**
 * Camera modes on top of the free-flying camera.
 *
 *   free     – WASD / wheel / right-drag, as before (the default)
 *   general  – fixed spot in a corner, turning to keep the raccoon in view
 *   sleep    – fixed spot above the box, turning to keep the raccoon in view
 *
 * Switching glides to the new spot instead of cutting. In a fixed mode, any
 * movement key, the wheel or a right-drag hands control back to free mode
 * from wherever the camera is.
 */
export class CameraDirector {
  constructor({ camera, fly, dom, spots, getTarget }) {
    Object.assign(this, { camera, fly, spots, getTarget });
    this.mode = 'free';
    this.onChange = null;
    this.look = new THREE.Vector3();
    this.hasLook = false;

    const toFree = () => {
      if (this.mode !== 'free') this.set('free');
    };
    window.addEventListener('keydown', (e) => {
      if (e.target?.tagName === 'INPUT' && e.target.type !== 'range') return;
      if (e.code === 'Digit1' || e.code === 'Numpad1') this.set('free');
      else if (e.code === 'Digit2' || e.code === 'Numpad2') this.set('general');
      else if (e.code === 'Digit3' || e.code === 'Numpad3') this.set('sleep');
      else if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) toFree();
    });
    dom.addEventListener('wheel', toFree, { passive: true });
    dom.addEventListener('pointerdown', (e) => {
      if (e.button === 2) toFree();
    });
  }

  set(mode) {
    if (!(mode === 'free' || this.spots[mode])) return;
    if (mode === this.mode) return;
    const wasFixed = this.mode !== 'free';
    this.mode = mode;
    if (mode === 'free') {
      // Carry on flying from exactly where the fixed camera was looking.
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
      this.fly.setPose(this.camera.position.clone(), this.camera.position.clone().add(fwd));
      this.fly.velocity.set(0, 0, 0);
      this.fly.enabled = true;
    } else {
      this.fly.enabled = false;
      this.fly.velocity.set(0, 0, 0);
      if (!wasFixed) this.hasLook = false;
    }
    this.onChange?.(mode);
  }

  update(dt) {
    if (this.mode === 'free') {
      this.fly.update(dt);
      return;
    }
    // Glide to the spot…
    const spot = this.spots[this.mode];
    this.camera.position.lerp(_target.set(...spot), 1 - Math.exp(-2.5 * dt));
    // …and keep the raccoon in frame, with a gentle lag.
    const t = this.getTarget();
    if (!this.hasLook) {
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
      this.look.copy(this.camera.position).addScaledVector(fwd, this.camera.position.distanceTo(t));
      this.hasLook = true;
    }
    this.look.lerp(t, 1 - Math.exp(-3 * dt));
    _m.lookAt(this.camera.position, this.look, UP);
    _q.setFromRotationMatrix(_m);
    this.camera.quaternion.slerp(_q, 1 - Math.exp(-6 * dt));
  }
}
