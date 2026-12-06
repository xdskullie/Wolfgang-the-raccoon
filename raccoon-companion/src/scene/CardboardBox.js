import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Cardboard colours (sRGB): outside, inside (shaded), flap undersides.
const OUTSIDE = new THREE.Color('#b58552');
const INSIDE = new THREE.Color('#7d5a36');
const FLAP_INNER = new THREE.Color('#c79c68');
const TAPE = new THREE.Color('#cfae7d');

/**
 * Low-poly open cardboard box: four thin walls, a floor, four flaps flopped
 * open at uneven angles, and a strip of tape left on one flap. Vertex
 * colours only (no textures), flat shaded like the raccoon.
 *
 * Size is chosen so the raccoon (0.56 m long) can curl up inside it later.
 */
export function createCardboardBox({ w = 0.64, d = 0.48, h = 0.3, t = 0.012 } = {}) {
  const parts = [];
  const colorize = (geo, colorFn) => {
    geo = geo.toNonIndexed();
    const pos = geo.attributes.position, nor = geo.attributes.normal;
    const col = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i += 3) {
      // one colour per triangle, by which way its normal faces
      const n = new THREE.Vector3(nor.getX(i), nor.getY(i), nor.getZ(i));
      const p = new THREE.Vector3(
        (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3,
        (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3,
        (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3
      );
      colorFn(c, n, p);
      // Tiny per-face variation, like printed cardboard under flat light.
      const j = 1 + (Math.sin(p.x * 91 + p.y * 57 + p.z * 33) * 0.5) * 0.04;
      for (let k = 0; k < 3; k++) {
        col[(i + k) * 3] = c.r * j;
        col[(i + k) * 3 + 1] = c.g * j;
        col[(i + k) * 3 + 2] = c.b * j;
      }
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return geo;
  };
  const add = (geo, colorFn) => parts.push(colorize(geo, colorFn));

  // Faces pointing towards the box's middle are the inside.
  const wallColor = (c, n, p) => {
    const toCenter = new THREE.Vector3(-p.x, 0, -p.z);
    const inward = n.y === 0 && n.dot(toCenter) > 0;
    c.copy(inward ? INSIDE : OUTSIDE);
    if (n.y > 0.5) c.copy(OUTSIDE).lerp(FLAP_INNER, 0.4); // cut top edges
  };

  // Walls
  const box = (sx, sy, sz, x, y, z) => new THREE.BoxGeometry(sx, sy, sz).translate(x, y, z);
  add(box(w, h, t, 0, h / 2, d / 2 - t / 2), wallColor);
  add(box(w, h, t, 0, h / 2, -d / 2 + t / 2), wallColor);
  add(box(t, h, d - 2 * t, w / 2 - t / 2, h / 2, 0), wallColor);
  add(box(t, h, d - 2 * t, -w / 2 + t / 2, h / 2, 0), wallColor);
  // Floor (inside face up = shaded inside)
  add(box(w - 2 * t, t, d - 2 * t, 0, t / 2, 0), (c, n) => c.copy(n.y > 0 ? INSIDE : OUTSIDE).multiplyScalar(n.y > 0 ? 0.85 : 1));

  // Flaps: hinged on each top edge, flopped outwards by uneven angles
  // (radians from standing straight up). Long sides get d/2-deep flaps.
  const flapDepth = d / 2 - 0.01;
  const flaps = [
    { edge: 'front', len: w - 0.01, angle: 2.6 }, // hanging down the outside
    { edge: 'back', len: w - 0.01, angle: 1.35 }, // sticking out, a bit up
    { edge: 'left', len: d - 0.01, angle: 2.05 }, // flopped out
    { edge: 'right', len: d - 0.01, angle: 0.7 }, // still half standing
  ];
  const place = {
    front: (g) => g.translate(0, h, d / 2 - t / 2),
    back: (g) => g.rotateY(Math.PI).translate(0, h, -d / 2 + t / 2),
    left: (g) => g.rotateY(-Math.PI / 2).translate(-w / 2 + t / 2, h, 0),
    right: (g) => g.rotateY(Math.PI / 2).translate(w / 2 - t / 2, h, 0),
  };
  for (const f of flaps) {
    // Built standing up from its hinge (y = 0) with the inner face towards -z,
    // coloured in that space, then flopped outwards and moved to its edge.
    const pieces = [
      colorize(new THREE.BoxGeometry(f.len, flapDepth, t * 0.8).translate(0, flapDepth / 2, 0), (c, n) =>
        c.copy(n.z < -0.5 ? FLAP_INNER : OUTSIDE)
      ),
    ];
    if (f.edge === 'back') {
      // A strip of old packing tape on the outside.
      pieces.push(
        colorize(new THREE.BoxGeometry(0.06, flapDepth * 0.75, t * 0.35).translate(0, flapDepth * 0.375, t * 0.55), (c) =>
          c.copy(TAPE)
        )
      );
    }
    for (const g of pieces) {
      g.rotateX(f.angle);
      place[f.edge](g);
      parts.push(g);
    }
  }

  const geo = mergeGeometries(parts);
  geo.computeBoundingBox();
  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide })
  );
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = 'CardboardBox';
  mesh.userData.size = { w, d, h };
  return mesh;
}
