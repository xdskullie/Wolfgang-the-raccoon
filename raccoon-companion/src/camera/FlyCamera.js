import * as THREE from 'three';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// Physical key positions (KeyboardEvent.code), so the layout works the same on
// QWERTY and AZERTY: on AZERTY these are Z/Q/S/D to move and A/E for down/up.
const KEYS = {
  forward: ['KeyW', 'ArrowUp'],
  back: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  fast: ['ShiftLeft', 'ShiftRight'],
};

/**
 * Invisible first-person observer. No body, no avatar, no head bob – just a
 * point of view floating in the room.
 *
 *  • W/S forward/back along the view direction, A/D strafe.
 *  • Mouse wheel zooms: scroll up moves in along the view, scroll down
 *    moves back out (a glide, like the rest of the movement).
 *  • Smooth acceleration and gliding to a stop (velocity eases towards the
 *    input, never jumps). Shift moves faster.
 *  • Hold the right mouse button and drag to look; release to stop. The
 *    view eases towards the dragged angle, so it never jerks.
 *  • Stays inside the room and out of the cardboard box.
 */
export class FlyCamera {
  constructor(camera, dom, { bounds, obstacles = [], margin = 0.15 } = {}) {
    this.camera = camera;
    this.dom = dom;
    this.bounds = bounds;
    this.obstacles = obstacles;
    this.margin = margin;

    this.velocity = new THREE.Vector3();
    this.maxSpeed = 1.3; // m/s
    this.fastMultiplier = 2.2;
    this.accelTime = 0.22; // seconds to reach ~63% of target speed
    this.lookSensitivity = 0.0032; // rad per pixel
    this.lookSmoothing = 22; // higher = snappier
    this.wheelPush = 0.0075; // m/s of push along the view per wheel pixel

    this.yaw = 0;
    this.pitch = 0;
    this.targetYaw = 0;
    this.targetPitch = 0;
    this.dragging = false;
    this.pressed = new Set();
    this.joy = { x: 0, y: 0 }; // on-screen move pad (touch), -1..1
    this.enabled = true;

    dom.addEventListener('pointerdown', (e) => {
      if (e.button !== 2) return;
      this.dragging = true;
      dom.setPointerCapture?.(e.pointerId);
    });
    window.addEventListener('pointerup', (e) => {
      if (e.button === 2) this.dragging = false;
    });
    dom.addEventListener('pointermove', (e) => {
      if (!this.dragging || !this.enabled) return;
      this.targetYaw -= e.movementX * this.lookSensitivity;
      this.targetPitch = clamp(this.targetPitch - e.movementY * this.lookSensitivity, -1.45, 1.45);
    });
    // Wheel = zoom: each notch gives a push along the view that glides out
    // (~15 cm per notch). Scroll up = in, scroll down = out.
    dom.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        if (!this.enabled) return;
        const px = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
        const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
        this.velocity.addScaledVector(fwd, -px * this.wheelPush);
        if (this.velocity.length() > 3) this.velocity.setLength(3);
      },
      { passive: false }
    );
    window.addEventListener('keydown', (e) => {
      if (isTyping(e)) return;
      this.pressed.add(e.code);
      if (e.code.startsWith('Arrow')) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.pressed.delete(e.code));
    window.addEventListener('blur', () => {
      this.pressed.clear();
      this.dragging = false;
    });
  }

  /** Place the camera and aim it at a point. */
  setPose(position, lookAt) {
    this.camera.position.copy(position);
    const d = lookAt.clone().sub(position);
    this.yaw = this.targetYaw = Math.atan2(-d.x, -d.z);
    this.pitch = this.targetPitch = Math.atan2(d.y, Math.hypot(d.x, d.z));
    this._applyRotation();
  }

  key(name) {
    return KEYS[name].some((c) => this.pressed.has(c));
  }

  update(dt) {
    // Look
    const k = 1 - Math.exp(-this.lookSmoothing * dt);
    this.yaw += (this.targetYaw - this.yaw) * k;
    this.pitch += (this.targetPitch - this.pitch) * k;
    this._applyRotation();

    // Move: forward follows the full view direction (it's a floating
    // observer), strafing stays level; the wheel pushes along the view.
    const input = new THREE.Vector3();
    if (this.enabled) {
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
      const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
      if (this.key('forward')) input.add(fwd);
      if (this.key('back')) input.sub(fwd);
      if (this.key('right')) input.add(right);
      if (this.key('left')) input.sub(right);
      // Touch move pad: up = forward, sideways = strafe.
      if (this.joy.x || this.joy.y) input.addScaledVector(fwd, -this.joy.y).addScaledVector(right, this.joy.x);
      if (input.lengthSq() > 1) input.normalize();
    }
    const speed = this.maxSpeed * (this.key('fast') ? this.fastMultiplier : 1);
    const target = input.multiplyScalar(speed);
    this.velocity.lerp(target, 1 - Math.exp(-dt / this.accelTime));
    if (this.velocity.lengthSq() < 1e-8) this.velocity.set(0, 0, 0);

    this.camera.position.addScaledVector(this.velocity, dt);
    this._collide();
  }

  _applyRotation() {
    this.camera.quaternion.setFromEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ'));
  }

  _collide() {
    const p = this.camera.position;
    const b = this.bounds;
    const m = this.margin;
    const before = p.clone();
    p.x = clamp(p.x, b.minX + m, b.maxX - m);
    p.z = clamp(p.z, b.minZ + m, b.maxZ - m);
    p.y = clamp(p.y, b.minY + 0.06, b.maxY - m);
    // Box: push out sideways, or rest on top if above it.
    for (const o of this.obstacles) {
      if (p.y > o.height + m) continue;
      const push = o.pushCircle(p.x, p.z, m);
      if (!push) continue;
      if (p.y > o.height - 0.05) p.y = o.height + m; // gently lift over the rim
      else (p.x += push[0]), (p.z += push[1]);
    }
    // Kill velocity into whatever we hit.
    const d = p.clone().sub(before);
    if (d.x) this.velocity.x = 0;
    if (d.y) this.velocity.y = 0;
    if (d.z) this.velocity.z = 0;
  }
}

function isTyping(e) {
  const t = e.target;
  return t && (t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && t.type !== 'range' && t.type !== 'button'));
}
