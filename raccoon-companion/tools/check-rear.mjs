// Headless check of the standing / reaching layers using the real animator.
import * as THREE from 'three';
import fs from 'fs';
import { loadRaccoon } from '../src/raccoon/RaccoonModel.js';
import { RaccoonAnimator } from '../src/raccoon/RaccoonAnimator.js';
const buf = fs.readFileSync(new URL('../public/models/raccoon-base.glb', import.meta.url));
const model = await loadRaccoon(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
const holder = new THREE.Group(); holder.add(model.root);
const scene = new THREE.Scene(); scene.add(holder);
const an = new RaccoonAnimator(model);
const P = (n) => model.parts[n].getWorldPosition(new THREE.Vector3());
const f = (v) => v.toArray().map((x) => x.toFixed(3)).join(' ');
function run(sec, input) { for (let t = 0; t < sec; t += 1 / 60) an.update(1 / 60, input); }
function report(label, target) {
  let minTail = 9; for (const n of ['Tail1','Tail2','TailTip']) minTail = Math.min(minTail, P(n).y);
  const out = [label, 'r=' + an.rearAmount.toFixed(2), 'hindL', f(P('LeftHindFoot')), 'hockL', f(P('LeftHindHock')),
    'tailMinY', minTail.toFixed(3), 'head', f(P('Head')), 'pawL', f(P('LeftFrontFoot')), 'pawR', f(P('RightFrontFoot'))];
  if (target) out.push('errL', P('LeftFrontFoot').distanceTo(target).toFixed(3), 'errR', P('RightFrontFoot').distanceTo(target).toFixed(3));
  console.log(out.join('  '));
}
const look = new THREE.Vector3(0, 0.45, 0.15);
run(1, { speed: 0 }); report('idle');
run(2.5, { rear: 1, lookAt: look, reachPoint: look, reachL: 0, reachR: 0 }); report('ready(beg)');
for (const [tgt, st] of [[new THREE.Vector3(0, 0.45, 0.14), 0], [new THREE.Vector3(0, 0.5, 0.12), 0.5], [new THREE.Vector3(0.1, 0.46, 0.12), 0.2], [new THREE.Vector3(0, 0.62, 0.1), 1]]) {
  run(2, { rear: 1, stretch: st, lookAt: tgt, reachPoint: tgt, reachL: 1, reachR: 1 }); report('reach ' + f(tgt) + ' st' + st, tgt);
}
run(2, { rear: 0 }); report('down');
{
  const tgt = new THREE.Vector3(0, 0.45, 0.14);
  run(2.5, { rear: 1, stretch: 0, lookAt: tgt, reachPoint: tgt, reachL: 1, reachR: 1 });
  const sh = P('LeftFrontUpLeg'), el = P('LeftFrontElbow'), wr = P('LeftFrontLeg'), ft = P('LeftFrontFoot');
  console.log('shoulder', f(sh), 'elbow', f(el), 'wrist', f(wr), 'foot', f(ft), 'dist sh->tgt', sh.distanceTo(tgt).toFixed(3), 'sh->foot', sh.distanceTo(ft).toFixed(3), 'elAngle', (2*Math.atan2(model.parts.LeftFrontElbow.quaternion.x, model.parts.LeftFrontElbow.quaternion.w)).toFixed(2));
}
run(2.5, { rear: 1, stretch: 0.3, lookAt: look, reachPoint: look, reachL: 0, reachR: 0 });
console.log('tail', ['Tail','Tail1','Tail2','TailTip'].map(n=>n+' '+f(P(n))).join(' | '));
