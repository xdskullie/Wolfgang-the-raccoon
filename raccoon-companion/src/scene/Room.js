import * as THREE from 'three';
import { createCardboardBox } from './CardboardBox.js';
import { Obstacle } from '../world/Obstacle.js';
import { ROOM, BOX } from '../world/layout.js';

/**
 * Stage 2 set: an empty white room (floor, four walls, ceiling) and one
 * cardboard box. No furniture, no decoration.
 *
 * The white surfaces get a soft darkening towards their edges and corners
 * baked into vertex colours (cheap fake ambient occlusion). Without it a white
 * room reads as a flat white screen; with it you can see the space.
 */
export function createRoom({ width = ROOM.width, depth = ROOM.depth, height = ROOM.height } = {}) {
  const scene = new THREE.Scene();
  const WHITE = new THREE.Color('#f4f3ef');
  scene.background = WHITE.clone();

  const hw = width / 2, hd = depth / 2;
  const surfaces = new THREE.Group();
  surfaces.name = 'Room';
  scene.add(surfaces);

  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });

  /**
   * One room surface as a subdivided plane. `edges(u, v)` returns the
   * distance (m) to the nearest corner-line of the room for a point on it.
   */
  function surface(w, h, segW, segH, place, edges, strength = 0.16, reach = 0.55) {
    const g = new THREE.PlaneGeometry(w, h, segW, segH);
    const pos = g.attributes.position;
    const col = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const d = edges(pos.getX(i), pos.getY(i));
      const k = 1 - strength * Math.exp(-d / reach) - 0.05 * Math.exp(-d / 0.08);
      col[i * 3] = WHITE.r * k;
      col[i * 3 + 1] = WHITE.g * k;
      col[i * 3 + 2] = WHITE.b * k;
    }
    // Colours were picked in sRGB; vertex colours are linear.
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      c.setRGB(col[i * 3], col[i * 3 + 1], col[i * 3 + 2], THREE.SRGBColorSpace);
      col[i * 3] = c.r;
      col[i * 3 + 1] = c.g;
      col[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const m = new THREE.Mesh(g, mat);
    place(m);
    m.receiveShadow = true;
    surfaces.add(m);
    return m;
  }

  // Floor: plane's (x, y) → world (x, -z)
  const floor = surface(width, depth, 40, 40, (m) => (m.rotation.x = -Math.PI / 2),
    (x, y) => Math.min(hw - Math.abs(x), hd - Math.abs(y)), 0.2, 0.45);
  floor.name = 'Floor';
  // Ceiling
  surface(width, depth, 20, 20, (m) => {
    m.rotation.x = Math.PI / 2;
    m.position.y = height;
  }, (x, y) => Math.min(hw - Math.abs(x), hd - Math.abs(y)), 0.12, 0.6);
  // Walls: plane's x runs along the wall, y is height from the middle.
  const wall = (len, place) =>
    surface(len, height, 30, 16, place, (x, y) => Math.min(len / 2 - Math.abs(x), y + height / 2, height / 2 - y), 0.13, 0.45);
  wall(width, (m) => m.position.set(0, height / 2, -hd)); // back (faces +z)
  wall(width, (m) => {
    m.rotation.y = Math.PI;
    m.position.set(0, height / 2, hd);
  });
  wall(depth, (m) => {
    m.rotation.y = Math.PI / 2;
    m.position.set(-hw, height / 2, 0);
  });
  wall(depth, (m) => {
    m.rotation.y = -Math.PI / 2;
    m.position.set(hw, height / 2, 0);
  });

  // ── Lighting: soft fill + one low-res shadow-casting light ──────────────
  // Generous fill so white reads as white; the one directional light gives
  // shape and the shadows.
  scene.add(new THREE.HemisphereLight(0xffffff, 0xe4e0d8, 2.1));
  scene.add(new THREE.AmbientLight(0xffffff, 0.75));
  const sun = new THREE.DirectionalLight(0xffffff, 1.05);
  sun.position.set(1.6, 4.5, 2.2);
  sun.target.position.set(0, 0, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024); // chunky on purpose
  const s = Math.max(hw, hd) + 0.3;
  Object.assign(sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 0.5, far: 12 });
  sun.shadow.bias = -0.0012;
  sun.shadow.normalBias = 0.015;
  scene.add(sun, sun.target);

  // ── The cardboard box ───────────────────────────────────────────────────
  const box = createCardboardBox({ w: BOX.w, d: BOX.d, h: BOX.h });
  box.position.set(BOX.x, 0, BOX.z);
  box.rotation.y = BOX.rot;
  scene.add(box);
  const { w, d, h } = box.userData.size;
  const boxObstacle = new Obstacle({ x: box.position.x, z: box.position.z, hx: w / 2, hz: d / 2, height: h, rot: box.rotation.y });

  // ── Test aids: cursor target markers (hidden in the final experience) ──
  const marker = new THREE.Mesh(
    new THREE.RingGeometry(0.018, 0.028, 12),
    new THREE.MeshBasicMaterial({ color: 0x555555, transparent: true, opacity: 0.6 })
  );
  marker.rotation.x = -Math.PI / 2;
  marker.position.y = 0.001;
  const airMarker = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), new THREE.MeshBasicMaterial({ color: 0x444444 }));
  const airLine = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0015, 0.0015, 1, 4).translate(0, 0.5, 0),
    new THREE.MeshBasicMaterial({ color: 0x888888, transparent: true, opacity: 0.5 })
  );
  marker.visible = airMarker.visible = airLine.visible = false;
  scene.add(marker, airMarker, airLine);

  return {
    scene,
    sun,
    box,
    boxObstacle,
    surfaces,
    size: { width, depth, height },
    // Inner walls, for clamping things inside the room.
    bounds: { minX: -hw, maxX: hw, minZ: -hd, maxZ: hd, minY: 0, maxY: height },
    marker,
    airMarker,
    airLine,
  };
}
