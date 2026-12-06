import * as THREE from 'three';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const approach = (cur, target, rate, dt) =>
  cur < target ? Math.min(target, cur + rate * dt) : Math.max(target, cur - rate * dt);

// The raccoon's body as two circles along its length (local z, radius) –
// it's long and narrow, so one circle would be either too fat or too short.
const BODY = [
  { z: 0.17, r: 0.1 },
  { z: -0.14, r: 0.11 },
];
// How far from an obstacle the body's centre line should path.
const PATH_PAD = 0.2;

/**
 * Moves the raccoon's root over the floor towards a target point with
 * animal-like steering: limited acceleration, speed-dependent turn rate,
 * slowing down for sharp turns, pivoting on the spot when the target is
 * behind, and an arrival radius with hysteresis (no jitter at the target).
 *
 * In the room it also walks around obstacles (heads for a corner of the box
 * when the box is in the way), stops at the box's side when the target is on
 * or in the box, and is held inside the walls and out of the box by its two
 * body circles.
 *
 * Output: position, heading, speed (m/s) and angVel (rad/s) – the animator
 * turns these into gait and body motion.
 */
export class Locomotion {
  constructor(object3d, opts = {}) {
    this.obj = object3d;
    this.position = object3d.position; // shared reference
    this.heading = 0; // radians, 0 = facing +Z
    this.speed = 0;
    this.angVel = 0;

    this.maxSpeed = opts.maxSpeed ?? 0.75;
    this.accel = opts.accel ?? 1.3;
    this.decel = opts.decel ?? 2.2;
    this.arriveRadius = opts.arriveRadius ?? 0.2; // body-centre distance to stop at
    this.bounds = opts.bounds ?? { minX: -2.4, maxX: 2.4, minZ: -2.4, maxZ: 2.4 };
    this.obstacles = opts.obstacles ?? [];

    this.target = null;
    this.goal = new THREE.Vector3(); // target, moved out of obstacles
    this.waypoint = new THREE.Vector3(); // where we're actually steering
    this.detouring = false;
    this.arrived = true;
    this.hold = false; // true: turn to face the target but don't walk
    this.turnScale = 1; // < 1 turns more slowly (e.g. while standing up)
    this.cruise = false;
    this.blocked = 0; // how hard we're pressing into something (0..1)
  }

  setTarget(v) {
    // A new destination (not just a nudge of the old one) means not arrived yet.
    if (v && (!this.target || Math.hypot(v.x - this.target.x, v.z - this.target.z) > 0.05)) this.arrived = false;
    this.target = v ? (this.target ?? new THREE.Vector3()).copy(v) : null;
  }

  get forward() {
    return new THREE.Vector3(Math.sin(this.heading), 0, Math.cos(this.heading));
  }

  /** Is this floor point free for the raccoon to stand on? */
  isFree(x, z, margin = 0.25) {
    const b = this.bounds;
    if (x < b.minX + margin || x > b.maxX - margin || z < b.minZ + margin || z > b.maxZ - margin) return false;
    return !this.obstacles.some((o) => o.contains(x, z, margin));
  }

  update(dt) {
    let desiredSpeed = 0;
    let angErr = 0;
    let dist = 0;

    if (this.target) {
      this._planPath();
      const gx = this.goal.x - this.position.x, gz = this.goal.z - this.position.z;
      dist = Math.hypot(gx, gz);
      const wx = this.waypoint.x - this.position.x, wz = this.waypoint.z - this.position.z;
      angErr = wrap(Math.atan2(wx, wz) - this.heading);
      // When the goal was moved to the box's side, stop right there.
      const arrive = this.goalProjected ? Math.min(this.arriveRadius, 0.06) : this.arriveRadius;

      // Hysteresis: stop inside the radius, only restart well outside it.
      if (this.arrived && dist > arrive * 1.7 + 0.02) this.arrived = false;
      if (!this.arrived && dist < arrive) this.arrived = true;

      if (this.hold) {
        // Turning on the spot: face the target itself, not a path waypoint.
        const tx = this.target.x - this.position.x, tz = this.target.z - this.position.z;
        angErr = Math.hypot(tx, tz) > 0.02 ? wrap(Math.atan2(tx, tz) - this.heading) : 0;
        desiredSpeed = 0;
        if (Math.abs(angErr) < 0.12) angErr = 0;
      } else if (!this.arrived) {
        const far = this.cruise ? 1 : clamp((dist - arrive) / 0.8, 0, 1);
        desiredSpeed = 0.07 + (this.maxSpeed - 0.07) * Math.pow(far, 1.3);
        if (this.detouring) desiredSpeed = Math.min(desiredSpeed, 0.45);
        const facing = Math.max(0, Math.cos(angErr));
        desiredSpeed *= 0.15 + 0.85 * facing * facing;
      } else {
        // Arrived: face the real target (e.g. the box), not the stop point.
        const tx = this.target.x - this.position.x, tz = this.target.z - this.position.z;
        angErr = Math.hypot(tx, tz) > 0.05 ? wrap(Math.atan2(tx, tz) - this.heading) : 0;
        if (Math.abs(angErr) < 0.35) angErr = 0;
      }
    }

    this.speed = approach(this.speed, desiredSpeed, desiredSpeed > this.speed ? this.accel : this.decel, dt);

    const runFrac = clamp(this.speed / this.maxSpeed, 0, 1);
    const maxTurn = (3.6 - 1.8 * runFrac) * this.turnScale;
    const desiredAngVel = clamp(angErr * 4.5, -maxTurn, maxTurn);
    this.angVel = approach(this.angVel, desiredAngVel, 14, dt);
    this.heading = wrap(this.heading + this.angVel * dt);

    const px = this.position.x, pz = this.position.z;
    this.position.x += Math.sin(this.heading) * this.speed * dt;
    this.position.z += Math.cos(this.heading) * this.speed * dt;
    this.obj.rotation.y = this.heading;

    const pushed = this.resolveCollisions();
    // Pressing into a wall: slow down rather than walk on the spot.
    const moved = Math.hypot(this.position.x - px, this.position.z - pz);
    const intended = this.speed * dt;
    this.blocked = intended > 1e-5 ? clamp(1 - moved / intended, 0, 1) : 0;
    if (pushed && this.blocked > 0.5) this.speed = approach(this.speed, 0, this.decel * 2, dt);

    return { dist, angErr };
  }

  /** Goal = target moved out of obstacles; waypoint = goal or a box corner. */
  _planPath() {
    const t = this.target;
    this.goal.set(t.x, 0, t.z);
    this.goalProjected = false;
    const b = this.bounds;
    const m = 0.22;
    this.goal.x = clamp(this.goal.x, b.minX + m, b.maxX - m);
    this.goal.z = clamp(this.goal.z, b.minZ + m, b.maxZ - m);
    for (const o of this.obstacles) {
      if (o.contains(this.goal.x, this.goal.z, PATH_PAD)) {
        const [x, z] = o.nearestEdge(this.goal.x, this.goal.z, PATH_PAD);
        this.goal.set(x, 0, z);
        this.goalProjected = true;
      }
    }

    this.waypoint.copy(this.goal);
    this.detouring = false;
    const p = this.position;
    for (const o of this.obstacles) {
      if (!o.segmentHits(p.x, p.z, this.goal.x, this.goal.z, PATH_PAD - 0.03)) continue;
      // Shortest way round: tiny visibility graph of start, the box's
      // (padded) corners and the goal, solved with Dijkstra.
      const nodes = [[p.x, p.z], ...o.corners(PATH_PAD + 0.06), [this.goal.x, this.goal.z]];
      const n = nodes.length, goal = n - 1;
      // A corner squeezed against a wall can't be walked to: leave it out.
      const b = this.bounds, wm = 0.2; // body radius + a little slack
      const reachable = nodes.map(([x, z], i) => i === 0 || i === n - 1 || (x > b.minX + wm && x < b.maxX - wm && z > b.minZ + wm && z < b.maxZ - wm));
      const clear = (i, j) =>
        reachable[i] && reachable[j] && !o.segmentHits(nodes[i][0], nodes[i][1], nodes[j][0], nodes[j][1], PATH_PAD - 0.03);
      const dist = new Array(n).fill(Infinity), prev = new Array(n).fill(-1), done = new Array(n).fill(false);
      dist[0] = 0;
      for (let k = 0; k < n; k++) {
        let u = -1;
        for (let i = 0; i < n; i++) if (!done[i] && (u < 0 || dist[i] < dist[u])) u = i;
        if (u < 0 || dist[u] === Infinity) break;
        done[u] = true;
        for (let v = 0; v < n; v++) {
          if (done[v] || !clear(u, v)) continue;
          const d = dist[u] + Math.hypot(nodes[v][0] - nodes[u][0], nodes[v][1] - nodes[u][1]);
          if (d < dist[v]) (dist[v] = d), (prev[v] = u);
        }
      }
      if (dist[goal] === Infinity) continue;
      // First hop after the start; skip a corner we're already standing on.
      let hop = goal;
      const path = [];
      while (hop > 0) path.unshift(hop), (hop = prev[hop]);
      let next = path[0];
      if (next !== goal && Math.hypot(nodes[next][0] - p.x, nodes[next][1] - p.z) < 0.1 && path.length > 1) next = path[1];
      if (next !== goal) {
        this.waypoint.set(nodes[next][0], 0, nodes[next][1]);
        this.detouring = true;
      }
    }
  }

  /** Keep both body circles inside the room and out of obstacles. */
  resolveCollisions() {
    let pushed = false;
    const s = Math.sin(this.heading), c = Math.cos(this.heading);
    const b = this.bounds;
    for (let iter = 0; iter < 2; iter++) {
      for (const part of BODY) {
        const x = this.position.x + s * part.z;
        const z = this.position.z + c * part.z;
        let dx = 0, dz = 0;
        if (x < b.minX + part.r) dx = b.minX + part.r - x;
        if (x > b.maxX - part.r) dx = b.maxX - part.r - x;
        if (z < b.minZ + part.r) dz = b.minZ + part.r - z;
        if (z > b.maxZ - part.r) dz = b.maxZ - part.r - z;
        for (const o of this.obstacles) {
          const push = o.pushCircle(x + dx, z + dz, part.r);
          if (push) (dx += push[0]), (dz += push[1]);
        }
        if (dx || dz) {
          this.position.x += dx;
          this.position.z += dz;
          pushed = true;
        }
      }
    }
    return pushed;
  }
}
