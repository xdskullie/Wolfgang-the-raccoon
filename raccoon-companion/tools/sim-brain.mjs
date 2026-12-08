// Long headless run of the full mood brain with a scripted visitor:
// plays with the cursor, goes still, pokes, leaves it alone.
import * as THREE from 'three';
import fs from 'fs';
import { loadRaccoon } from '../src/raccoon/RaccoonModel.js';
import { RaccoonAnimator } from '../src/raccoon/RaccoonAnimator.js';
import { Locomotion } from '../src/raccoon/Locomotion.js';
import { PlayController } from '../src/raccoon/PlayController.js';
import { Brain } from '../src/raccoon/Brain.js';
import { Obstacle } from '../src/world/Obstacle.js';
import { ROOM, BOX, START } from '../src/world/layout.js';
const buf = fs.readFileSync(new URL('../public/models/raccoon-base.glb', import.meta.url));
const model = await loadRaccoon(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
const holder = new THREE.Group(); holder.add(model.root); new THREE.Scene().add(holder);
const bounds = { minX: -ROOM.width / 2, maxX: ROOM.width / 2, minZ: -ROOM.depth / 2, maxZ: ROOM.depth / 2 };
const box = new Obstacle({ x: BOX.x, z: BOX.z, hx: BOX.w / 2, hz: BOX.d / 2, height: BOX.h, rot: BOX.rot });
const an = new RaccoonAnimator(model), loco = new Locomotion(holder, { bounds, obstacles: [box] });
loco.position.set(START.raccoon.x, 0, START.raccoon.z);
const play = new PlayController({ holder, loco, animator: an });
const camera = { position: new THREE.Vector3(0.9, 0.8, 1.4) };
const brain = new Brain({ holder, loco, animator: an, play, box, bounds, camera });
const cur = { valid: true, point: new THREE.Vector3(0.5, 0, 0.8), isAir: false, idleTime: 99, speed: 0 };
const minutes = +(process.argv[2] || 10), dt = 1 / 30;
// Visitor script (seconds → behaviour)
const script = (t) => { const c = t % 240; if (c < 50) return 'idle'; if (c < 120) return 'play'; if (c < 135) return 'poke'; return 'away'; };
const pos0 = () => holder.position.toArray().map(v=>v.toFixed(2));
const P = (n) => model.parts[n].getWorldPosition(new THREE.Vector3());
let last = '', timeline = [], acts = {}, moods = {}, boxIn = 0, boxOut = 0, wasIn = false, issues = [], pokes = 0, sleepT = 0, curAct = '', actT = 0, maxAct = {};
let nextPoke = 0;
for (let t = 0; t < minutes * 60; t += dt) {
  const mode = script(t);
  if (mode === 'play') {
    const a = t * 0.9; const prev = cur.point.clone();
    const air = Math.sin(t * 0.3) > 0.4;
    cur.point.set(Math.sin(a) * 1.1, air ? 0.45 : 0, Math.cos(a * 0.7) * 1.0);
    if (air) cur.point.add(holder.position).setY(0.45).sub(new THREE.Vector3(0, 0, 0)).lerp(new THREE.Vector3(holder.position.x, 0.45, holder.position.z + 0.15), 0.8);
    cur.isAir = air; cur.speed = prev.distanceTo(cur.point) / dt; cur.idleTime = 0;
  } else { cur.speed = 0; cur.idleTime += dt; if (mode === 'away') cur.valid = t % 240 < 200; else cur.valid = true; }
  if (mode === 'poke' && t >= nextPoke) { brain.poke(P('Chest')); pokes++; nextPoke = t + 2 + Math.random() * 3; }
  const out = brain.update(dt, cur);
  an.update(dt, out);
  // bookkeeping
  const m = brain.mood + ':' + brain.act.name;
  moods[brain.mood] = (moods[brain.mood] || 0) + dt; acts[brain.act.name] = (acts[brain.act.name] || 0) + dt;
  if (brain.act.name === curAct) actT += dt; else { curAct = brain.act.name; actT = 0; }
  if (curAct !== 'rest') maxAct[curAct] = Math.max(maxAct[curAct] || 0, actT);
  if (process.env.TRACE && brain.act.name === 'toBox' && Math.round(t * 30) % 30 === 0) { const A = brain.act; console.log('toBox', t.toFixed(0), 'pos', pos0(), 'end', A.end && A.end.out.toArray().map(v=>v.toFixed(2)), 'there', A.there, 'spd', loco.speed.toFixed(2), 'arr', loco.arrived, 'det', loco.detouring, 'goal', loco.goal.toArray().map(v=>v.toFixed(2)), 'proj', loco.goalProjected); }
  if (m !== last) { timeline.push(`${t.toFixed(0)}s ${m}`); last = m; }
  if (brain.inBox && !wasIn) boxIn++; if (!brain.inBox && wasIn) boxOut++; wasIn = brain.inBox;
  if (brain.act.name === 'rest' && brain.act.asleep) sleepT += dt;
  const pos = holder.position;
  if (!brain.inBox && !brain.jumpMove && box.contains(pos.x, pos.z, 0.02)) issues.push(`in box footprint w/o jumping @${t.toFixed(0)}`);
  if (brain.inBox && !brain.jumpMove && !box.contains(pos.x, pos.z, -0.05)) issues.push(`inBox but outside @${t.toFixed(0)}`);
  if (pos.x < bounds.minX || pos.x > bounds.maxX || pos.z < bounds.minZ || pos.z > bounds.maxZ) issues.push(`out of room @${t.toFixed(0)}`);
  for (const b of an.bones) if (!Number.isFinite(b.quaternion.x)) { issues.push('NaN @' + t.toFixed(0)); break; }
  if (!Number.isFinite(pos.x)) issues.push('NaN pos');
}
const r = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, +v.toFixed(1)]));
console.log('moods (s):', r(moods));
console.log('activities (s):', r(acts));
console.log('longest stretch per activity (s):', r(maxAct));
console.log({ pokes, boxIn, boxOut, sleepSeconds: +sleepT.toFixed(0), finalEnergy: +brain.energy.toFixed(2), issues: [...new Set(issues)].slice(0, 10), issueCount: issues.length });
console.log('timeline:', timeline.slice(0, 70).join(' | '));
