// Random search for hind-leg angles for each posture, measuring the skinned
// mesh itself (belly must not sink into the floor). Results → src/raccoon/poses.js
import * as THREE from 'three';
import fs from 'fs';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
const buf = fs.readFileSync(new URL('../public/models/raccoon-base.glb', import.meta.url));
const g = await new Promise((r) => new GLTFLoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '', r));
const s = g.scene; const B = (n) => s.getObjectByName(n); const V = () => new THREE.Vector3();
let mesh; s.traverse((o) => { if (o.isSkinnedMesh) mesh = o; });
const bones = []; s.traverse((o) => { if (o.isBone) bones.push(o); });
const W = (o) => o.getWorldPosition(V());
const pos = mesh.geometry.attributes.position, skinIdx = mesh.geometry.attributes.skinIndex;
const boneNames = mesh.skeleton.bones.map((b) => b.name);
// sample vertices, tagging body (not paws/legs) ones
const sample = [];
for (let i = 0; i < pos.count; i += 3) {
  const n = boneNames[skinIdx.getX(i)];
  sample.push({ i, body: ['Hips', 'Spine', 'Chest', 'Neck', 'Head', 'Jaw'].includes(n) });
}
function pose(body, hind) {
  bones.forEach((b) => b.quaternion.identity());
  B('Hips').rotation.x = body[0]; B('Spine').rotation.x = body[1]; B('Chest').rotation.x = body[2];
  for (const S of ['Left', 'Right']) {
    B(S + 'HindUpLeg').rotation.x = hind[0]; B(S + 'HindLeg').rotation.x = hind[1]; B(S + 'HindHock').rotation.x = hind[2];
    B(S + 'HindFoot').rotation.x = -(body[0] + hind[0] + hind[1] + hind[2]);
  }
  s.position.set(0, 0, 0); s.updateMatrixWorld(true);
  const foot = W(B('LeftHindFoot'));
  const dy = 0.007 - foot.y, dz = -0.057 - foot.z;
  let bodyMin = 9; const v = V();
  for (const smp of sample) { if (!smp.body) continue; v.fromBufferAttribute(pos, smp.i); mesh.applyBoneTransform(smp.i, v); v.applyMatrix4(mesh.matrixWorld); bodyMin = Math.min(bodyMin, v.y + dy); }
  const hock = W(B('LeftHindHock')), knee = W(B('LeftHindLeg')), hip = W(B('LeftHindUpLeg')), hips = W(B('Hips')), sh = W(B('LeftFrontUpLeg'));
  return { hipsY: hips.y + dy, hockH: hock.y - foot.y, kneeFwd: knee.z - hip.z, kneeY: knee.y + dy, bodyMin, shY: sh.y + dy, shZ: sh.z + dz, hipsZ: hips.z + dz };
}
function search(name, body, cost, iters = 30000) {
  let best = null;
  for (let i = 0; i < iters; i++) {
    const h = [Math.random() * 3.2 - 0.6, Math.random() * 4 - 2, Math.random() * 4 - 2];
    const m = pose(body, h); const c = cost(m);
    if (!best || c < best.c) best = { c, h, m };
  }
  // local refine
  for (let i = 0; i < 6000; i++) {
    const h = best.h.map((x) => x + (Math.random() - 0.5) * 0.08);
    const m = pose(body, h); const c = cost(m);
    if (c < best.c) best = { c, h, m };
  }
  console.log(name, JSON.stringify(best.h.map((x) => +x.toFixed(3))), Object.entries(best.m).map(([k, v]) => k + ' ' + v.toFixed(3)).join('  '), 'cost', best.c.toExponential(1));
}
const base = (m) => (m.hockH - 0.012) ** 2 * 300 + Math.max(0, 0.02 - m.kneeY) ** 2 * 400 + Math.max(0, -m.bodyMin) ** 2 * 3000;
console.log('rest', JSON.stringify(pose([0, 0, 0], [0, 0, 0])));
search('sit', [-0.45, -0.22, -0.15], (m) => base(m) + (m.hipsY - 0.105) ** 2 * 60 + Math.max(0, 0.02 - m.kneeFwd) ** 2 * 200 + Math.max(0, m.bodyMin - 0.02) ** 2 * 400);
search('lie', [0.04, 0.02, 0.02], (m) => base(m) + (m.bodyMin - 0.004) ** 2 * 3000 + Math.max(0, 0.0 - m.kneeFwd) ** 2 * 100);
search('crouch', [0.06, 0, 0], (m) => base(m) + (m.hipsY - 0.145) ** 2 * 80 + Math.max(0, 0.01 - m.kneeFwd) ** 2 * 100);
search('bow', [0.3, 0.1, 0.05], (m) => base(m) + (m.hipsY - 0.2) ** 2 * 60);
