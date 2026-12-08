import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { PART_NAMES } from './gaitData.js';

/**
 * Loads raccoon-base.glb and prepares it for the scene.
 * This module only knows about the *model* – it has no behaviour, so the GLB
 * can be swapped or restyled without touching the animator or (later) the AI.
 *
 * Model facts (from inspection):
 *  - One skinned mesh, 2,716 triangles, vertex colours, no textures.
 *  - Faces +Z, left side is +X, origin on the ground. ~0.19 × 0.33 × 0.56 m.
 *  - Skeleton rest rotations are identity, so each joint's local axes match
 *    the model's: X = left/right hinge, Y = up (yaw), Z = forward (roll).
 *  - Clips: Idle (6 s), Walk (1.5 s), Run (0.55 s), all in place.
 */
export async function loadRaccoon(source, { tintToGray = 0.25 } = {}) {
  const loader = new GLTFLoader();
  // source: a URL, or an ArrayBuffer of the .glb (used by the embedded preview build).
  const gltf =
    source instanceof ArrayBuffer
      ? await new Promise((res, rej) => loader.parse(source, '', res, rej))
      : await loader.loadAsync(source);
  const root = gltf.scene;

  let mesh = null;
  root.traverse((o) => {
    if (o.isSkinnedMesh) mesh = o;
  });
  if (!mesh) throw new Error('raccoon-base.glb: no skinned mesh found');

  // Keep the original colours so the tint can be toggled for comparison.
  const colorAttr = mesh.geometry.attributes.color;
  const originalColors = colorAttr.array.slice();

  // Retro material: flat shaded Lambert, vertex colours, no gloss.
  mesh.material = new THREE.MeshLambertMaterial({
    vertexColors: true,
    flatShading: true,
    side: THREE.DoubleSide,
  });
  mesh.castShadow = true;
  mesh.receiveShadow = false;
  mesh.frustumCulled = false; // skinned bounds don't follow the animation

  const parts = {};
  for (const name of PART_NAMES) {
    const bone = root.getObjectByName(name);
    if (bone) parts[name] = bone;
  }
  const missing = PART_NAMES.filter((n) => !parts[n]);

  const clips = {};
  for (const clip of gltf.animations) clips[clip.name] = clip;

  const eyes = findEyes(mesh);
  let eyeOpen = 1;
  let tint = tintToGray;

  const model = {
    root,
    mesh,
    parts,
    clips,
    missing,
    triangles: mesh.geometry.index ? mesh.geometry.index.count / 3 : colorAttr.count / 3,
    eyeVertexCount: eyes.length,
    setTint(amount) {
      tint = amount;
      applyTint(colorAttr, originalColors, amount);
      applyEyes(colorAttr, eyes, eyeOpen, true);
    },
    /**
     * Eyelids, faked with vertex colours: the eye is recoloured from the top
     * down to the surrounding fur, so it slides shut. 1 = open, 0 = closed.
     */
    setEyes(open) {
      open = Math.round(Math.min(1, Math.max(0, open)) * 20) / 20; // few steps: retro + cheap
      if (open === eyeOpen) return;
      eyeOpen = open;
      applyEyes(colorAttr, eyes, eyeOpen, false, tint);
    },
  };
  model.setTint(tintToGray);
  return model;
}

// Eye colours in the GLB (linear): pupil black and the little highlight.
const EYE_BLACK = [0.04, 0.02, 0.01];
const EYE_GLINT = [0.69, 0.63, 0.59];
const EYE_CENTRE = [0.0263, 0.2511, 0.2318]; // ±x, from the model's landmarks
const LID = [0.17, 0.13, 0.1]; // dark fur from the model's own palette

function findEyes(mesh) {
  const P = mesh.geometry.attributes.position, C = mesh.geometry.attributes.color;
  const near = (i, c) => Math.abs(C.getX(i) - c[0]) + Math.abs(C.getY(i) - c[1]) + Math.abs(C.getZ(i) - c[2]) < 0.03;
  const out = [];
  for (let i = 0; i < P.count; i++) {
    const d = Math.hypot(Math.abs(P.getX(i)) - EYE_CENTRE[0], P.getY(i) - EYE_CENTRE[1], P.getZ(i) - EYE_CENTRE[2]);
    if (d < 0.03 && (near(i, EYE_BLACK) || near(i, EYE_GLINT))) out.push({ i, y: P.getY(i) - EYE_CENTRE[1], orig: [C.getX(i), C.getY(i), C.getZ(i)] });
  }
  return out;
}

function applyEyes(attr, eyes, open, force) {
  // Lid edge comes down from above the eye (open) to below it (closed).
  const line = -0.013 + 0.026 * open;
  const a = attr.array;
  for (const e of eyes) {
    const c = e.y > line ? LID : e.orig;
    a[e.i * 3] = c[0];
    a[e.i * 3 + 1] = c[1];
    a[e.i * 3 + 2] = c[2];
  }
  if (eyes.length || force) attr.needsUpdate = true;
}

/**
 * Pulls the colours partway towards gray (keeping brightness) – the GLB's fur
 * is slightly warm/yellow; the brief asks for brownish-gray.
 */
function applyTint(attr, original, amount) {
  const a = attr.array;
  for (let i = 0; i < a.length; i += 3) {
    const r = original[i], g = original[i + 1], b = original[i + 2];
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    a[i] = r + (lum - r) * amount;
    a[i + 1] = g + (lum - g) * amount;
    a[i + 2] = b + (lum - b) * amount;
  }
  attr.needsUpdate = true;
}

/** Plain-text summary of what the GLB contains, for the test panel. */
export function describeModel(model) {
  const clipLines = Object.values(model.clips)
    .map((c) => `  ${c.name.padEnd(5)} ${c.duration.toFixed(2)} s · ${c.tracks.length} tracks`)
    .join('\n');
  return [
    `triangles ${Math.round(model.triangles)}`,
    `parts found ${Object.keys(model.parts).length}/${Object.keys(model.parts).length + model.missing.length}` +
      (model.missing.length ? ` (missing: ${model.missing.join(', ')})` : ''),
    'clips:',
    clipLines,
  ].join('\n');
}
