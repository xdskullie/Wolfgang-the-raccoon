import * as THREE from 'three';

/**
 * Test-only stand-in for the mouse: moves a 3D target along a scripted path
 * so each interaction can be checked repeatably. Paths are defined in the
 * raccoon's frame at the moment the scenario starts (so the target doesn't
 * run away when the raccoon turns). Same interface as CursorTarget.
 */
const SCENARIOS = {
  // Just above the head, drifting slowly: should look up and follow.
  lookup: (t) => [0.07 * Math.sin(t * 0.45), 0.35 + 0.015 * Math.sin(t * 0.8), 0.16],
  // Chest height when standing: stands and reaches.
  reach: (t) => [0.03 * Math.sin(t * 0.9), 0.46 + 0.02 * Math.sin(t * 1.3), 0.17],
  // Just out of reach: stretches, swipes, wobbles.
  high: (t) => [0.04 * Math.sin(t * 0.6), 0.62, 0.15],
  // In front of the muzzle: playful bites.
  face: (t) => [0.012 * Math.sin(t * 3.1), 0.215 + 0.01 * Math.sin(t * 2.3), 0.35],
  // Side to side at reaching height: sways and alternates paws.
  sideways: (t) => [0.16 * Math.sin(t * 1.7), 0.46, 0.17],
  // Hover, then whip it away along the floor; repeat.
  snatch: (t) => {
    const c = t % 8;
    return c < 3.5 ? [0.02 * Math.sin(t), 0.46, 0.17] : [0.9, 0, 0.7];
  },
};

export const SCENARIO_NAMES = Object.keys(SCENARIOS);

export class ScenarioCursor {
  constructor() {
    this.point = new THREE.Vector3();
    this.floorPoint = new THREE.Vector3();
    this.velocity = new THREE.Vector3();
    this.valid = false;
    this.isAir = false;
    this.speed = 0;
    this.idleTime = 0;
    this.rightHeld = false;
    this.frame = new THREE.Matrix4();
    this.t = 0;
    this.name = null;
    this._prev = new THREE.Vector3();
  }

  start(name, holder) {
    this.name = name;
    this.t = 0;
    holder.updateMatrixWorld();
    this.frame.copy(holder.matrixWorld);
    this.valid = false;
  }

  update(dt) {
    if (!this.name) return;
    this.t += dt;
    const [x, y, z] = SCENARIOS[this.name](this.t);
    this._prev.copy(this.point);
    this.point.set(x, y, z).applyMatrix4(this.frame);
    this.point.y = y;
    this.floorPoint.copy(this.point).setY(0);
    this.isAir = y > 0.02;
    if (this.valid && dt > 0) {
      const v = this._prev.sub(this.point).multiplyScalar(-1 / dt);
      if (v.length() > 6) v.setLength(6);
      this.velocity.lerp(v, 1 - Math.exp(-12 * dt));
    }
    this.speed = this.velocity.length();
    this.idleTime = this.speed > 0.01 ? 0 : this.idleTime + dt;
    this.valid = true;
  }
}
