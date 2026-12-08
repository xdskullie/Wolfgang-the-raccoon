// Runs each scripted scenario through the real PlayController + animator
// headlessly and reports what the raccoon did.
import * as THREE from 'three';
import fs from 'fs';
import { loadRaccoon } from '../src/raccoon/RaccoonModel.js';
import { RaccoonAnimator } from '../src/raccoon/RaccoonAnimator.js';
import { Locomotion } from '../src/raccoon/Locomotion.js';
import { PlayController } from '../src/raccoon/PlayController.js';
import { ScenarioCursor, SCENARIO_NAMES } from '../src/ui/ScenarioCursor.js';
const buf = fs.readFileSync(new URL('../public/models/raccoon-base.glb', import.meta.url));
const only = process.argv[2];
for (const name of SCENARIO_NAMES) {
  if (only && name !== only) continue;
  const model = await loadRaccoon(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  const holder = new THREE.Group(); holder.add(model.root); new THREE.Scene().add(holder);
  const an = new RaccoonAnimator(model), loco = new Locomotion(holder), play = new PlayController({ holder, loco, animator: an });
  const cur = new ScenarioCursor(); cur.start(name, holder);
  const dt = 1 / 60; let log = [], last = '', bites = 0, wasBiting = false, maxR = 0, minFoot = 9, nan = false, modes = new Set(), pawErr = [];
  const P = (n) => model.parts[n].getWorldPosition(new THREE.Vector3());
  for (let i = 0; i < 60 * 20; i++) {
    const t = i * dt;
    cur.update(dt);
    const out = play.update(dt, cur);
    an.update(dt, { ...out, speed: loco.speed, angVel: loco.angVel, excitement: 0.5 + out.excitement });
    const st = play.state + (play.state === 'rear' ? ':' + play.mode : '');
    if (st.split(':')[0] !== last) { log.push(`${t.toFixed(1)}s ${play.state}`); last = st.split(':')[0]; }
    if (play.state === 'rear') modes.add(play.mode);
    if (an.biting && !wasBiting) { bites++; log.push(`${t.toFixed(1)}s BITE muzzle→target ${play.debug.mDist.toFixed(3)}`); }
    wasBiting = an.biting;
    maxR = Math.max(maxR, an.rearAmount);
    if (an.rearAmount > 0.95) minFoot = Math.min(minFoot, P('LeftHindFoot').y, P('RightHindFoot').y);
    if (an.rearAmount > 0.95 && play.mode === 'track') pawErr.push(Math.min(P('LeftFrontFoot').distanceTo(cur.point), P('RightFrontFoot').distanceTo(cur.point)));
    for (const b of an.bones) if (!Number.isFinite(b.quaternion.x)) nan = true;
    if (!Number.isFinite(holder.position.x)) nan = true;
  }
  const avgErr = pawErr.length ? (pawErr.reduce((a, b) => a + b) / pawErr.length).toFixed(3) : '-';
  console.log(`\n== ${name}: bites ${bites}, max upright ${maxR.toFixed(2)}, hind paw min y ${minFoot === 9 ? '-' : minFoot.toFixed(3)}, paw modes [${[...modes]}], track paw err ${avgErr}, NaN ${nan}, end pos ${holder.position.toArray().map(v=>v.toFixed(2))}`);
  console.log(log.slice(0, 26).join(' | '));
}
