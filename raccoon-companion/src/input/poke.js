import * as THREE from 'three';

const _ray = new THREE.Ray();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _p = new THREE.Vector3();

// The raccoon's body as a few capsules between joints (radius in m).
const CAPSULES = [
  ['Hips', 'Chest', 0.11],
  ['Chest', 'Head', 0.09],
  ['Head', 'Jaw', 0.08],
  ['Tail', 'TailTip', 0.05],
  ['LeftFrontUpLeg', 'LeftFrontFoot', 0.035],
  ['RightFrontUpLeg', 'RightFrontFoot', 0.035],
  ['LeftHindUpLeg', 'LeftHindFoot', 0.04],
  ['RightHindUpLeg', 'RightHindFoot', 0.04],
];

/**
 * Left-click poking: tests the click ray against capsules along the
 * raccoon's bones (cheap and follows every pose) and reports where it hit.
 */
export function setupPoking(dom, camera, parts, onPoke) {
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const tryPoke = (e) => {
    const r = dom.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    _ray.copy(raycaster.ray);
    let best = null;
    for (const [from, to, rad] of CAPSULES) {
      parts[from].getWorldPosition(_a);
      parts[to].getWorldPosition(_b);
      const onSeg = new THREE.Vector3();
      const d2 = _ray.distanceSqToSegment(_a, _b, _p, onSeg);
      if (d2 < rad * rad) {
        const dist = _p.distanceTo(_ray.origin);
        if (!best || dist < best.dist) best = { dist, point: _p.clone(), part: from };
      }
    }
    if (best) onPoke(best.point, best.part);
  };
  // Mouse / pen: poke on press. Touch: only a quick tap (a drag is play,
  // two fingers are looking around).
  const taps = new Map();
  dom.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch') {
      // A second finger turns everything into a gesture, not a tap.
      const multi = !e.isPrimary || taps.size > 0;
      if (multi) for (const v of taps.values()) v.multi = true;
      taps.set(e.pointerId, { x: e.clientX, y: e.clientY, t: performance.now(), multi });
      return;
    }
    if (e.button === 0) tryPoke(e);
  });
  const end = (e) => {
    if (e.pointerType !== 'touch') return;
    const s = taps.get(e.pointerId);
    taps.delete(e.pointerId);
    if (e.type !== 'pointerup' || !s || s.multi) return;
    const moved = Math.hypot(e.clientX - s.x, e.clientY - s.y);
    if (moved < 14 && performance.now() - s.t < 350) tryPoke(e);
  };
  dom.addEventListener('pointerup', end);
  dom.addEventListener('pointercancel', end);
}
