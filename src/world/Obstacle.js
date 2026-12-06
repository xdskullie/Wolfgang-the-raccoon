/**
 * A box-shaped obstacle on the floor (oriented rectangle footprint + height),
 * used by both the raccoon and the camera for collision. Rotation follows
 * three.js rotation.y.
 */
export class Obstacle {
  constructor({ x, z, hx, hz, height, rot = 0 }) {
    Object.assign(this, { x, z, hx, hz, height, rot });
    this.c = Math.cos(rot);
    this.s = Math.sin(rot);
  }

  /** World (x, z) → local [lx, lz]. */
  toLocal(x, z) {
    const dx = x - this.x, dz = z - this.z;
    return [this.c * dx - this.s * dz, this.s * dx + this.c * dz];
  }

  /** Local (lx, lz) → world [x, z]. */
  toWorld(lx, lz) {
    return [this.x + lx * this.c + lz * this.s, this.z - lx * this.s + lz * this.c];
  }

  contains(x, z, pad = 0) {
    const [lx, lz] = this.toLocal(x, z);
    return Math.abs(lx) < this.hx + pad && Math.abs(lz) < this.hz + pad;
  }

  /** Nearest point on the padded rectangle's edge (world [x, z]). */
  nearestEdge(x, z, pad = 0) {
    const [lx, lz] = this.toLocal(x, z);
    const ex = this.hx + pad, ez = this.hz + pad;
    let px = Math.max(-ex, Math.min(ex, lx));
    let pz = Math.max(-ez, Math.min(ez, lz));
    if (Math.abs(lx) < ex && Math.abs(lz) < ez) {
      // inside: push out through the closest side
      if (ex - Math.abs(lx) < ez - Math.abs(lz)) px = Math.sign(lx || 1) * ex;
      else pz = Math.sign(lz || 1) * ez;
    }
    return this.toWorld(px, pz);
  }

  /** Does the segment a→b cross the padded rectangle? (slab test) */
  segmentHits(ax, az, bx, bz, pad = 0) {
    const [x0, z0] = this.toLocal(ax, az);
    const [x1, z1] = this.toLocal(bx, bz);
    const ex = this.hx + pad, ez = this.hz + pad;
    let t0 = 0, t1 = 1;
    const dx = x1 - x0, dz = z1 - z0;
    for (const [p, d, e] of [[x0, dx, ex], [z0, dz, ez]]) {
      if (Math.abs(d) < 1e-9) {
        if (p < -e || p > e) return false;
      } else {
        let ta = (-e - p) / d, tb = (e - p) / d;
        if (ta > tb) [ta, tb] = [tb, ta];
        t0 = Math.max(t0, ta);
        t1 = Math.min(t1, tb);
        if (t0 > t1) return false;
      }
    }
    return true;
  }

  /** Corners of the padded rectangle in world space. */
  corners(pad = 0) {
    const ex = this.hx + pad, ez = this.hz + pad;
    return [[ex, ez], [-ex, ez], [-ex, -ez], [ex, -ez]].map(([a, b]) => this.toWorld(a, b));
  }

  /**
   * Push a circle (x, z, r) out of the footprint. Returns [dx, dz] to apply,
   * or null if not touching.
   */
  pushCircle(x, z, r) {
    const [lx, lz] = this.toLocal(x, z);
    const cx = Math.max(-this.hx, Math.min(this.hx, lx));
    const cz = Math.max(-this.hz, Math.min(this.hz, lz));
    let nx = lx - cx, nz = lz - cz;
    let d = Math.hypot(nx, nz);
    let depth;
    if (d > 1e-6) {
      if (d >= r) return null;
      depth = r - d;
      nx /= d;
      nz /= d;
    } else {
      // centre inside: leave through the nearest side
      const ox = this.hx - Math.abs(lx), oz = this.hz - Math.abs(lz);
      if (ox < oz) (nx = Math.sign(lx || 1)), (nz = 0), (depth = ox + r);
      else (nx = 0), (nz = Math.sign(lz || 1)), (depth = oz + r);
    }
    // local normal → world
    return [(nx * this.c + nz * this.s) * depth, (-nx * this.s + nz * this.c) * depth];
  }
}
