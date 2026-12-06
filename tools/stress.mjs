// 3 minutes of random cursor play: floor, face, reach height, too high, fast snatches.
import * as THREE from 'three';
import fs from 'fs';
import { loadRaccoon } from '../src/raccoon/RaccoonModel.js';
import { RaccoonAnimator } from '../src/raccoon/RaccoonAnimator.js';
import { Locomotion } from '../src/raccoon/Locomotion.js';
import { PlayController } from '../src/raccoon/PlayController.js';
const buf = fs.readFileSync(new URL('../public/models/raccoon-base.glb', import.meta.url));
const model = await loadRaccoon(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
const holder = new THREE.Group(); holder.add(model.root); new THREE.Scene().add(holder);
const an = new RaccoonAnimator(model), loco = new Locomotion(holder), play = new PlayController({ holder, loco, animator: an });
const cur = { valid: true, point: new THREE.Vector3(), isAir: false, idleTime: 0, speed: 0 };
const goal = new THREE.Vector3(); let next = 0, kind = '';
const P = (n) => model.parts[n].getWorldPosition(new THREE.Vector3());
let t = 0, dt = 1 / 60, issues = [], counts = {}, timeIn = {}, bites = 0, wasB = false, swipeAndRear = 0, uprightWhileMoving = 0, maxStuck = 0, stuckT = 0;
while (t < 180) {
  if (t >= next) {
    const local = (x, y, z) => holder.localToWorld(new THREE.Vector3(x, 0, z)).setY(y);
    const opts = ['floor', 'face', 'reach', 'high', 'tooHigh', 'side', 'farAir'];
    kind = opts[Math.floor(Math.random() * opts.length)];
    counts[kind] = (counts[kind] || 0) + 1;
    goal.copy({ floor: local((Math.random() - 0.5) * 2, 0, Math.random() * 1.5 - 0.3), face: local(0, 0.22, 0.36), reach: local(0, 0.46, 0.17),
      high: local(0, 0.62, 0.15), tooHigh: local(0, 1.0, 0.15), side: local(0.15, 0.45, 0.17), farAir: local(0.7, 0.4, 0.6) }[kind]);
    goal.x = Math.max(-1.7, Math.min(1.7, goal.x)); goal.z = Math.max(-1.7, Math.min(1.7, goal.z));
    next = t + 1 + Math.random() * 5;
  }
  const prev = cur.point.clone();
  cur.point.lerp(goal, 1 - Math.exp(-(kind === 'floor' ? 10 : 4) * dt));
  cur.point.x += Math.sin(t * 2.3) * 0.0004;
  cur.isAir = cur.point.y > 0.02; cur.speed = prev.distanceTo(cur.point) / dt; cur.idleTime = cur.speed > 0.01 ? 0 : cur.idleTime + dt;
  const out = play.update(dt, cur);
  an.update(dt, { ...out, speed: loco.speed, angVel: loco.angVel, excitement: 0.5 + out.excitement });
  timeIn[play.state] = (timeIn[play.state] || 0) + dt;
  if (an.biting && !wasB) bites++; wasB = an.biting;
  if (an.swipe && an.rearAmount > 0.2) swipeAndRear++;
  if (an.rearAmount > 0.3 && loco.speed > 0.05) uprightWhileMoving++;
  // stuck: upright while state says chase for long
  if (play.state === 'chase' && an.rearAmount > 0.5) { stuckT += dt; maxStuck = Math.max(maxStuck, stuckT); } else stuckT = 0;
  for (const b of an.bones) if (!Number.isFinite(b.quaternion.x)) issues.push('NaN at ' + t.toFixed(1));
  if (an.rearAmount > 0.9) { const y = Math.min(P('LeftHindFoot').y, P('RightHindFoot').y); if (y < -0.01 || y > 0.03) issues.push(`hind paw y ${y.toFixed(3)} at ${t.toFixed(1)}`); }
  t += dt;
}
console.log({ counts, timeIn: Object.fromEntries(Object.entries(timeIn).map(([k, v]) => [k, +v.toFixed(1)])), bites, swipeWhileUpright: swipeAndRear, uprightWhileMovingFrames: uprightWhileMoving, maxUprightInChase: +maxStuck.toFixed(2), issues: issues.slice(0, 8), issueCount: issues.length });
