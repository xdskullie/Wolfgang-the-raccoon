// Finds the eye vertices (black + white glint) and the surrounding mask colour.
import * as THREE from 'three';
import fs from 'fs';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
const buf = fs.readFileSync(new URL('../public/models/raccoon-base.glb', import.meta.url));
const g = await new Promise((r) => new GLTFLoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '', r));
let mesh; g.scene.traverse((o) => { if (o.isSkinnedMesh) mesh = o; });
const P = mesh.geometry.attributes.position, C = mesh.geometry.attributes.color;
const eye = [0.0263, 0.2511, 0.2318];
const near = {};
for (let i = 0; i < P.count; i++) {
  const d = Math.hypot(Math.abs(P.getX(i)) - eye[0], P.getY(i) - eye[1], P.getZ(i) - eye[2]);
  if (d < 0.03) { const k = [C.getX(i), C.getY(i), C.getZ(i)].map((v) => v.toFixed(2)).join(','); (near[k] ??= []).push(+d.toFixed(3)); }
}
for (const [k, ds] of Object.entries(near)) console.log(k, ds.length, 'min', Math.min(...ds), 'max', Math.max(...ds));
// nose
const nose = [0, 0.2195, 0.2823]; const nn = {};
for (let i = 0; i < P.count; i++) { const d = Math.hypot(P.getX(i) - nose[0], P.getY(i) - nose[1], P.getZ(i) - nose[2]); if (d < 0.02) { const k = [C.getX(i), C.getY(i), C.getZ(i)].map((v) => v.toFixed(2)).join(','); nn[k] = (nn[k] || 0) + 1; } }
console.log('nose', nn);
