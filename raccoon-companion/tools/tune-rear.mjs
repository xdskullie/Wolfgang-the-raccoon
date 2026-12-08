// Random search for hind-leg angles that keep the paws flat and planted
// while the body is pitched upright (results are in src/raccoon/poses.js).
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import fs from 'fs';
const buf = fs.readFileSync(new URL('../public/models/raccoon-base.glb', import.meta.url));
const g = await new Promise(r=>new GLTFLoader().parse(buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.byteLength),'',r));
const s=g.scene; const B=n=>s.getObjectByName(n); const V=()=>new THREE.Vector3();
const bones=[]; s.traverse(o=>{if(o.isBone)bones.push(o)});
const W=o=>{s.updateMatrixWorld(true); return o.getWorldPosition(V());};
function pose(body,[u,k,h]){
  bones.forEach(b=>b.quaternion.identity());
  B('Hips').rotation.x=body[0]; B('Spine').rotation.x=body[1]; B('Chest').rotation.x=body[2];
  for(const S of ['Left','Right']){ B(S+'HindUpLeg').rotation.x=u; B(S+'HindLeg').rotation.x=k; B(S+'HindHock').rotation.x=h;
    // foot flat: cancel accumulated pitch
    B(S+'HindFoot').rotation.x=-(body[0]+u+k+h);}
  s.updateMatrixWorld(true);
  const foot=W(B('LeftHindFoot')), hock=W(B('LeftHindHock')), knee=W(B('LeftHindLeg')), hip=W(B('LeftHindUpLeg')), hips=W(B('Hips'));
  const dy=0.007-foot.y, dz=-0.070-foot.z; // pin
  const sh=W(B('LeftFrontUpLeg')), head=W(B('Head'));
  return {hipY:hips.y+dy, hockH:hock.y-foot.y, hockBack:foot.z-hock.z, kneeFwd:knee.z-hip.z, kneeY:knee.y+dy, shY:sh.y+dy, shZ:sh.z+dz, headY:head.y+dy, headZ:head.z+dz, hipsZ:hips.z+dz};
}
function search(body,H){
  let best=null;
  for(let i=0;i<40000;i++){
    const p=[Math.random()*3-0.5, Math.random()*4-2, Math.random()*4-2];
    const m=pose(body,p);
    const cost=(m.hipY-H)**2*40 + (m.hockH-0.012)**2*400 + Math.max(0,0.03-m.kneeFwd)**2*200 + Math.max(0,0.01-m.hockBack)**2*400 + Math.max(0,0.03-m.kneeY)**2*400 + (m.hipsZ+0.07)**2*20;
    if(!best||cost<best.cost) best={cost,p,m};
  }
  return best;
}
for (const [name,body,H] of [['crouch',[-0.7,-0.3,-0.25],0.15],['mid',[-0.75,-0.32,-0.28],0.165],['stretch',[-0.85,-0.38,-0.32],0.19]]){
  const b=search(body,H); console.log(name, b.p.map(v=>+v.toFixed(3)), Object.fromEntries(Object.entries(b.m).map(([k,v])=>[k,+v.toFixed(3)])), b.cost.toExponential(2));
}
