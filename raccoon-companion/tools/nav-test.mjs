// Headless navigation check in the Stage 2 room: random targets (some inside /
// behind the box) and wander. Reports penetration, escapes and stuck time.
import * as THREE from 'three';
import { Locomotion } from '../src/raccoon/Locomotion.js';
import { Wander } from '../src/raccoon/Wander.js';
import { Obstacle } from '../src/world/Obstacle.js';
import { ROOM, BOX, START } from '../src/world/layout.js';
const bounds = { minX: -ROOM.width / 2, maxX: ROOM.width / 2, minZ: -ROOM.depth / 2, maxZ: ROOM.depth / 2 };
const W = ROOM.width / 2 - 0.2;
const box = new Obstacle({ x: BOX.x, z: BOX.z, hx: BOX.w / 2, hz: BOX.d / 2, height: BOX.h, rot: BOX.rot });
const BODY = [{ z: 0.17, r: 0.1 }, { z: -0.14, r: 0.11 }];
function check(loco, stats) {
  const s = Math.sin(loco.heading), c = Math.cos(loco.heading);
  for (const b of BODY) {
    const x = loco.position.x + s * b.z, z = loco.position.z + c * b.z;
    const pen = box.pushCircle(x, z, b.r - 0.005);
    if (pen) stats.boxPen = Math.max(stats.boxPen, Math.hypot(...pen));
    stats.wallOut = Math.max(stats.wallOut, bounds.minX - (x - b.r), (x + b.r) - bounds.maxX, bounds.minZ - (z - b.r), (z + b.r) - bounds.maxZ, 0);
  }
}
const dt = 1 / 60;
{ // random targets
  const g = new THREE.Group(); const loco = new Locomotion(g, { bounds, obstacles: [box] }); loco.position.set(START.raccoon.x, 0, START.raccoon.z);
  const stats = { boxPen: 0, wallOut: 0, reached: 0, timeouts: 0, detours: 0, stuckMax: 0 };
  let minD = 9, hist = [], lastKind='', tgt = new THREE.Vector3(), tleft = 0, stuck = 0, kinds = { inBox: 0, behindBox: 0, wall: 0, open: 0 };
  for (let t = 0; t < 180; t += dt) {
    if (tleft <= 0 || (loco.arrived && loco.speed < 0.01)) {
      if (tleft > 0) stats.reached++; else if (t > 0) { stats.timeouts++; if (process.env.DBG) console.log('timeout', lastKind, 'pos', loco.position.toArray().map(v=>v.toFixed(2)), 'goal', loco.goal.toArray().map(v=>v.toFixed(2)), 'wp', loco.waypoint.toArray().map(v=>v.toFixed(2)), 'det', loco.detouring, 'spd', loco.speed.toFixed(2), 'blocked', loco.blocked.toFixed(2), 'minD', minD.toFixed(2), 'hist', hist.join(' ')); }
      const r = Math.random();
      if (r < 0.2) { tgt.set(box.x + (Math.random() - .5) * 0.4, 0, box.z + (Math.random() - .5) * 0.3); kinds.inBox++; lastKind='inBox'; }
      else if (r < 0.45) { // opposite side of the box from the raccoon
        const dx = box.x - loco.position.x, dz = box.z - loco.position.z, L = Math.hypot(dx, dz);
        tgt.set(box.x + dx / L * 0.7, 0, box.z + dz / L * 0.7); kinds.behindBox++; lastKind='behind';
      } else if (r < 0.55) { tgt.set((Math.random() < .5 ? -1 : 1) * (W + 0.4), 0, (Math.random() - .5) * 2 * W); kinds.wall++; lastKind='wall'; }
      else { tgt.set((Math.random() - .5) * 2 * W, 0, (Math.random() - .5) * 2 * W); kinds.open++; lastKind='open'; }
      minD = 9; hist = []; loco.setTarget(tgt); loco.maxSpeed = Math.random() < .5 ? 0.2 : 0.7; loco.arriveRadius = 0.36; tleft = 40;
    }
    const before = loco.position.clone();
    loco.update(dt); tleft -= dt;
    minD = Math.min(minD, loco.position.distanceTo(loco.goal)); if (Math.round(tleft*60) % 60 === 0) hist.push(loco.position.distanceTo(loco.goal).toFixed(2)+(loco.arrived?'A':''));
    if (loco.detouring) stats.detours++;
    if (!loco.arrived && before.distanceTo(loco.position) < 0.0005) { stuck += dt; stats.stuckMax = Math.max(stats.stuckMax, stuck); } else stuck = 0;
    check(loco, stats);
  }
  stats.detours = +(stats.detours * dt).toFixed(1) + 's';
  console.log('random targets', kinds, stats);
}
{ // wander
  const g = new THREE.Group(); const loco = new Locomotion(g, { bounds, obstacles: [box] }); loco.position.set(START.raccoon.x, 0, START.raccoon.z);
  const w = new Wander({ loco, box, bounds }); const stats = { boxPen: 0, wallOut: 0, boxVisits: 0, trips: 0 };
  let last = 'pause';
  for (let t = 0; t < 180; t += dt) { w.update(dt); check(loco, stats); if (w.phase === 'go' && last === 'pause') { stats.trips++; if (w.lookAtBox) stats.boxVisits++; } last = w.phase; }
  console.log('wander', stats);
}
