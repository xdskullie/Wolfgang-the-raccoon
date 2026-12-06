import * as THREE from 'three';

const rand = (a, b) => a + Math.random() * (b - a);

/**
 * Pottering about the room on its own: pick a free spot, amble or trot over
 * (around the box if it's in the way), stop, look around, repeat. Sometimes
 * it goes over to the box and looks at it.
 *
 * Used as a test mode now; Stage 3's Curious state builds on it.
 */
export class Wander {
  constructor({ loco, box, bounds, visitBox = true }) {
    this.visitBox = visitBox;
    this.loco = loco;
    this.box = box; // Obstacle
    this.bounds = bounds;
    this.goal = new THREE.Vector3();
    this.look = new THREE.Vector3();
    this.phase = 'pause';
    this.timer = rand(0.5, 1.5);
    this.lookTimer = 0;
    this.speed = 0.15;
  }

  reset() {
    this.phase = 'pause';
    this.timer = rand(0.3, 1);
  }

  _pickGoal() {
    const b = this.bounds;
    if (this.visitBox && Math.random() < 0.25) {
      // Go and inspect the box.
      const [x, z] = this.box.nearestEdge(this.loco.position.x, this.loco.position.z, 0.2);
      this.goal.set(x, 0, z);
      this.lookAtBox = true;
      return;
    }
    this.lookAtBox = false;
    for (let i = 0; i < 30; i++) {
      const x = rand(b.minX + 0.4, b.maxX - 0.4), z = rand(b.minZ + 0.4, b.maxZ - 0.4);
      const far = Math.hypot(x - this.loco.position.x, z - this.loco.position.z) > 0.8;
      if (far && this.loco.isFree(x, z, 0.3)) {
        this.goal.set(x, 0, z);
        return;
      }
    }
    this.goal.set(0, 0, 0);
  }

  /** @returns animator inputs (lookAt, excitement) */
  update(dt) {
    const loco = this.loco;
    loco.hold = false;
    loco.turnScale = 1;
    loco.cruise = false;
    this.timer -= dt;

    if (this.phase === 'pause') {
      loco.setTarget(null);
      // Glance around now and then.
      this.lookTimer -= dt;
      if (this.lookTimer <= 0) {
        const a = loco.heading + rand(-1.2, 1.2);
        this.look.set(loco.position.x + Math.sin(a), rand(0.05, 0.5), loco.position.z + Math.cos(a));
        this.lookTimer = rand(0.8, 2.2);
      }
      if (this.timer <= 0) {
        this._pickGoal();
        this.speed = Math.random() < 0.7 ? rand(0.1, 0.2) : rand(0.4, 0.65);
        this.phase = 'go';
        this.timer = 20; // give up eventually
      }
    } else {
      loco.maxSpeed = this.speed;
      loco.arriveRadius = 0.15;
      loco.setTarget(this.lookAtBox ? new THREE.Vector3(this.box.x, 0, this.box.z) : this.goal);
      this.look.copy(loco.waypoint).setY(0.08);
      if ((loco.arrived && loco.speed < 0.02) || this.timer <= 0) {
        this.phase = 'pause';
        this.timer = rand(1.2, 4);
        this.lookTimer = this.lookAtBox ? 2.5 : 0;
        if (this.lookAtBox) this.look.set(this.box.x, 0.3, this.box.z);
      }
    }
    loco.update(dt);
    return { lookAt: this.look, excitement: 0.15 };
  }
}
