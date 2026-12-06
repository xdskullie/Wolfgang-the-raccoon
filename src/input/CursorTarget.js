import * as THREE from 'three';

const _ray = new THREE.Ray();
const _n = new THREE.Vector3();

/**
 * Turns the mouse cursor into a 3D play target.
 *
 * A screen point has no depth, so we pick one the way a person would read
 * the picture: the mouse ray is tested against
 *   • the floor, and
 *   • a vertical "play plane" through the raccoon's head, facing the camera.
 * If the ray reaches the play plane above the floor, near the raccoon, before
 * it reaches the floor, the target is in the air at that spot. Otherwise it is
 * on the floor. So moving the cursor up over the raccoon lifts the target; moving it
 * well away puts it back on the floor to chase.
 *
 * The target is re-cast when the mouse moves, not every frame.
 *
 * While the right mouse button is held (camera look), the target is frozen
 * at its last value. Mouse moves are still tracked so there's no jump when
 * the button is released.
 */
export class CursorTarget {
  constructor(camera, dom, { floorY = 0, maxAirHeight = 1.1, playRadius = 0.6, props = [], walls = [] } = {}) {
    this.props = props; // things the cursor can rest on (the box)
    this.walls = walls; // walls/ceiling: pointing at one means the floor below it
    this._lastCam = new THREE.Matrix4();
    this.camera = camera;
    this.dom = dom;
    this.floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), -floorY);
    this.play = new THREE.Plane();
    this.maxAirHeight = maxAirHeight;
    this.playRadius = playRadius;
    this.raycaster = new THREE.Raycaster();
    this.ndc = new THREE.Vector2();
    this.anchor = new THREE.Vector3();
    this.hasAnchor = false;

    this.point = new THREE.Vector3();
    this.floorPoint = new THREE.Vector3();
    this.isAir = false;
    this.valid = false;
    this.rightHeld = false;
    this.suspended = false; // set during two-finger touch gestures
    this.inside = false;
    this.lastMoveTime = -Infinity;
    this.velocity = new THREE.Vector3(); // m/s, smoothed
    this.speed = 0;
    this._prev = new THREE.Vector3();
    this._hasPointer = false;

    dom.addEventListener('contextmenu', (e) => e.preventDefault());
    dom.addEventListener('pointerdown', (e) => {
      if (e.button === 2) this.rightHeld = true;
    });
    window.addEventListener('pointerup', (e) => {
      if (e.button === 2) {
        this.rightHeld = false;
        this._needsCast = true; // pick up wherever the mouse is now
      }
    });
    window.addEventListener('blur', () => (this.rightHeld = false));
    dom.addEventListener('pointermove', (e) => {
      this.inside = true;
      const r = dom.getBoundingClientRect();
      this.ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      this._hasPointer = true;
      this.pointerType = e.pointerType;
      if (!this.rightHeld && !this.suspended) {
        this.lastMoveTime = performance.now() / 1000;
        this._needsCast = true;
      }
    });
    dom.addEventListener('pointerleave', () => (this.inside = false));
  }

  /** Where the play plane sits: call each frame with the raccoon's head. */
  setAnchor(p, dt) {
    if (!this.hasAnchor) this.anchor.copy(p);
    // Follow slowly so the plane doesn't chase the raccoon's own movements.
    this.anchor.lerp(p, 1 - Math.exp(-1.5 * dt));
    this.hasAnchor = true;
  }

  get idleTime() {
    return performance.now() / 1000 - this.lastMoveTime;
  }

  update(dt) {
    // Re-cast when the mouse moves or the user flies the camera (the cursor
    // then sits over a different spot). Never while right-drag looking.
    this.camera.updateMatrixWorld();
    if (!this._lastCam.equals(this.camera.matrixWorld)) {
      this._lastCam.copy(this.camera.matrixWorld);
      // (A finger isn't hovering: on touch, only re-cast when it actually moves.)
      if (!this.rightHeld && !this.suspended && this.pointerType !== 'touch') this._needsCast = true;
    }
    if (!this._hasPointer || this.rightHeld || this.suspended || !this._needsCast) {
      this.velocity.multiplyScalar(Math.exp(-8 * dt));
      this.speed = this.velocity.length();
      return;
    }
    this._needsCast = false;
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const ray = _ray.copy(this.raycaster.ray);

    const floorHit = ray.intersectPlane(this.floor, new THREE.Vector3());
    const tFloor = floorHit ? floorHit.distanceTo(ray.origin) : Infinity;

    let air = null;
    if (this.hasAnchor) {
      // Vertical plane through the anchor, facing the camera horizontally.
      _n.copy(this.camera.position).sub(this.anchor).setY(0);
      if (_n.lengthSq() > 1e-6) {
        _n.normalize();
        this.play.setFromNormalAndCoplanarPoint(_n, this.anchor);
        const hit = ray.intersectPlane(this.play, new THREE.Vector3());
        if (hit) {
          const tPlane = hit.distanceTo(ray.origin);
          const lateral = Math.hypot(hit.x - this.anchor.x, hit.z - this.anchor.z);
          if (tPlane < tFloor && hit.y > 0 && hit.y < this.maxAirHeight && lateral < this.playRadius) air = hit;
        }
      }
    }

    // Whatever the ray meets first wins: the box, a wall, the play plane or the floor.
    const cands = [];
    if (floorHit) cands.push({ t: tFloor, p: floorHit, air: false });
    if (air) cands.push({ t: air.distanceTo(ray.origin), p: air, air: true });
    if (this.props.length) {
      const hit = this.raycaster.intersectObjects(this.props, false)[0];
      if (hit) cands.push({ t: hit.distance, p: hit.point.clone(), air: hit.point.y > 0.03 });
    }
    if (this.walls.length) {
      const hit = this.raycaster.intersectObjects(this.walls, false)[0];
      if (hit) {
        // The floor at the foot of the wall, a little into the room.
        const p = hit.point.clone().setY(0);
        if (hit.face) p.addScaledVector(hit.face.normal.clone().transformDirection(hit.object.matrixWorld).setY(0), 0.08);
        cands.push({ t: hit.distance, p, air: false });
      }
    }
    if (!cands.length) return;
    cands.sort((a, b) => a.t - b.t);
    const next = cands[0].p;
    air = cands[0].air ? next : null;
    if (floorHit) this.floorPoint.copy(floorHit);
    this._prev.copy(this.point);
    this.point.copy(next);
    this.isAir = !!air;
    if (this.valid && dt > 0) {
      const v = this._prev.sub(this.point).multiplyScalar(-1 / dt);
      if (v.length() > 6) v.setLength(6);
      this.velocity.lerp(v, 1 - Math.exp(-12 * dt));
    }
    this.speed = this.velocity.length();
    this.valid = true;
  }
}
