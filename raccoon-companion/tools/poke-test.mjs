// How poking affects energy: single pokes vs a rapid flurry, from full energy.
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
for (const [label, gap, n] of [['slow pokes (every 5 s)', 5, 12], ['rapid flurry (every 1 s)', 1, 30]]) {
  const model = await loadRaccoon(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  const holder = new THREE.Group(); holder.add(model.root); new THREE.Scene().add(holder);
  const bounds = { minX: -ROOM.width / 2, maxX: ROOM.width / 2, minZ: -ROOM.depth / 2, maxZ: ROOM.depth / 2 };
  const box = new Obstacle({ x: BOX.x, z: BOX.z, hx: BOX.w / 2, hz: BOX.d / 2, height: BOX.h, rot: BOX.rot });
  const an = new RaccoonAnimator(model), loco = new Locomotion(holder, { bounds, obstacles: [box] });
  loco.position.set(START.raccoon.x, 0, START.raccoon.z);
  const brain = new Brain({ holder, loco, animator: an, play: new PlayController({ holder, loco, animator: an }), box, bounds, camera: { position: new THREE.Vector3(0.9, 0.8, 1.4) } });
  const cur = { valid: true, point: new THREE.Vector3(0.6, 0, 0.9), isAir: false, idleTime: 99, speed: 0 };
  const dt = 1 / 30; let poked = 0, next = 1, log = [], tiredAt = null;
  for (let t = 0; t < gap * n + 20; t += dt) {
    if (poked < n && t >= next) { brain.poke(model.parts.Chest.getWorldPosition(new THREE.Vector3())); poked++; next = t + gap; if (poked % 5 === 0) log.push(`${poked} pokes → energy ${brain.energy.toFixed(2)}`); }
    an.update(dt, brain.update(dt, cur));
    if (tiredAt === null && (brain.mood === 'tired' || brain.mood === 'resting')) tiredAt = `${poked} pokes, ${t.toFixed(0)} s`;
  }
  console.log(label + ':', log.join(' · '), '| tired after:', tiredAt ?? 'not yet', '| final mood:', brain.mood + ':' + brain.act.name);
}
