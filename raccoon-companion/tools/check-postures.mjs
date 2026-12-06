// Headless check of sit / lie / sleep / crouch / bow / jump on the real mesh.
import * as THREE from 'three';
import fs from 'fs';
import { loadRaccoon } from '../src/raccoon/RaccoonModel.js';
import { RaccoonAnimator } from '../src/raccoon/RaccoonAnimator.js';
const buf = fs.readFileSync(new URL('../public/models/raccoon-base.glb', import.meta.url));
const model = await loadRaccoon(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
const holder = new THREE.Group(); holder.add(model.root); new THREE.Scene().add(holder);
const an = new RaccoonAnimator(model);
const mesh = model.mesh, pos = mesh.geometry.attributes.position, si = mesh.geometry.attributes.skinIndex;
const names = mesh.skeleton.bones.map((b) => b.name);
const P = (n) => model.parts[n].getWorldPosition(new THREE.Vector3());
function meshMin() {
  const v = new THREE.Vector3(); let body = 9, tail = 9, all = 9;
  mesh.updateMatrixWorld(true); mesh.skeleton.update();
  for (let i = 0; i < pos.count; i += 2) {
    v.fromBufferAttribute(pos, i); mesh.applyBoneTransform(i, v); v.applyMatrix4(mesh.matrixWorld);
    const n = names[si.getX(i)];
    if (['Hips', 'Spine', 'Chest', 'Neck', 'Head', 'Jaw'].includes(n)) body = Math.min(body, v.y);
    if (n.startsWith('Tail')) tail = Math.min(tail, v.y);
    all = Math.min(all, v.y);
  }
  return { body, tail, all };
}
const f = (x) => x.toFixed(3);
function run(sec, s) { for (let t = 0; t < sec; t += 1 / 60) an.update(1 / 60, s); }
function report(label) {
  const m = meshMin();
  console.log(label.padEnd(10), 'hindY', f(P('LeftHindFoot').y), 'frontY', f(P('LeftFrontFoot').y), f(P('RightFrontFoot').y),
    'frontZ', f(P('LeftFrontFoot').z), 'head', P('Head').toArray().map(f).join(' '), '| mesh min body', f(m.body), 'tail', f(m.tail), 'all', f(m.all), '| eyes', an.eye.open.toFixed(2));
}
const look = new THREE.Vector3(0, 0.2, 1);
run(1, {}); report('stand');
run(3, { posture: 'sit', lookAt: look }); report('sit');
run(3, { posture: 'lie', lookAt: new THREE.Vector3(0, 0.05, 1) }); report('lie');
run(5, { posture: 'lie', curl: 1, eyes: 0, breath: 1.6, breathRate: 1.5, earsDroop: 1, lookAt: new THREE.Vector3(0.15, 0.0, 0.2) }); report('sleep');
run(3, { posture: 'crouch', lookAt: look }); report('crouch');
run(3, { posture: 'bow', lookAt: look }); report('bow');
run(2, { posture: 'sit', sleepy: 1, eyes: 0.8 }); report('sleepy sit');
run(2, {});
an.triggerJump({ height: 0.15, flight: 0.32 });
let maxLift = 0, minFeet = 9, phases = new Set();
for (let t = 0; t < 1.2; t += 1 / 60) { an.update(1 / 60, {}); const j = an.jumpState; if (j) phases.add(j.phase); maxLift = Math.max(maxLift, an.lift); minFeet = Math.min(minFeet, P('LeftHindFoot').y); }
console.log('jump phases', [...phases], 'max lift', f(maxLift), 'done', !an.jump); report('after jump');
let nan = false; for (const b of an.bones) if (!Number.isFinite(b.quaternion.x)) nan = true; console.log('NaN', nan, 'eye verts', model.eyeVertexCount);
function perBone() {
  const v = new THREE.Vector3(), mins = {};
  for (let i = 0; i < pos.count; i += 2) { v.fromBufferAttribute(pos, i); mesh.applyBoneTransform(i, v); v.applyMatrix4(mesh.matrixWorld); const n = names[si.getX(i)]; mins[n] = Math.min(mins[n] ?? 9, v.y); }
  return Object.entries(mins).filter(([, y]) => y < 0.0).map(([n, y]) => n + ' ' + y.toFixed(3)).join(', ');
}
run(3, { posture: 'lie' }); console.log('lie below floor:', perBone());
run(4, { posture: 'lie', curl: 1, eyes: 0 }); console.log('sleep below floor:', perBone());
run(3, { posture: 'sit' }); console.log('sit below floor:', perBone());
