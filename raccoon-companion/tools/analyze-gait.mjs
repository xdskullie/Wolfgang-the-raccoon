import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import fs from 'fs';
const buf = fs.readFileSync(process.argv[2]);
new GLTFLoader().parse(buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.byteLength),'',(g)=>{
  const s=g.scene; const mixer=new THREE.AnimationMixer(s);
  for(const clip of g.animations){ if(clip.name==='Idle')continue;
    mixer.stopAllAction(); mixer.clipAction(clip).play();
    const f=s.getObjectByName('LeftFrontFoot'); const N=400; const zs=[],ys=[];
    for(let i=0;i<N;i++){mixer.setTime(clip.duration*i/N); s.updateMatrixWorld(true); const p=f.getWorldPosition(new THREE.Vector3()); zs.push(p.z); ys.push(p.y);}
    const imax=zs.indexOf(Math.max(...zs)), imin=zs.indexOf(Math.min(...zs));
    // stance = from max z (touchdown) to min z (liftoff) going backwards
    let stance=(imin-imax+N)%N;
    const stride=Math.max(...zs)-Math.min(...zs);
    console.log(clip.name,'touchdownPhase',(imax/N).toFixed(3),'liftoffPhase',(imin/N).toFixed(3),'duty',(stance/N).toFixed(2),'stride',stride.toFixed(3),'speed',(stride/(stance/N*clip.duration)).toFixed(3), 'maxLift',(Math.max(...ys)-Math.min(...ys)).toFixed(3));
  }});
