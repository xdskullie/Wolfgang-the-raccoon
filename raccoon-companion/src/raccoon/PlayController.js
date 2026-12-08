import * as THREE from 'three';
import { HIND_FOOT_REST } from './poses.js';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (weights) => {
  let sum = 0;
  for (const k in weights) sum += weights[k];
  let x = Math.random() * sum;
  for (const k in weights) if ((x -= weights[k]) <= 0) return k;
  return Object.keys(weights)[0];
};

// Heights in metres (the raccoon is ~33 cm tall to the ear tips).
const AIR_MIN = 0.14; // below this a target counts as "on the floor"
const REAR_MIN = 0.3; // worth standing up for (above the head)
const REAR_EAGER = 0.38; // clearly above the head: stand up quickly
const TOO_HIGH = 0.95; // hopeless: mostly just look
const NEAR = 0.32; // horizontal distance (from the chest) to count as "under it"
const LEAVE = 0.5; // further than this: go after it
const ARM = 0.2; // shoulder → paw reach while standing

const _v = new THREE.Vector3();
const _m = new THREE.Vector3();
const _s = new THREE.Vector3();
const _f0 = new THREE.Vector3();
const _f1 = new THREE.Vector3();
const FEET_LOCAL = new THREE.Vector3(0, 0, HIND_FOOT_REST.z);

/**
 * Cursor-play behaviour: a small state machine that decides what the raccoon
 * does with a 3D target. It drives Locomotion (where to go / face) and returns
 * plain inputs for the animator; it never touches bones.
 *
 *   chase – target on the floor, or in the air but out of range: go to it.
 *   watch – under an air target: stop, look up, decide (stand up or not).
 *   rear  – standing on the hind legs, pawing at the target.
 *   + bite – an overlay that can fire in any state when the target is at the face.
 *
 * Each choice has cooldowns, random timing and boredom, so the raccoon
 * doesn't repeat itself or freeze in a pose.
 *
 * This becomes the "Excited / Playful" branch of the Stage 3 mood FSM.
 */
export class PlayController {
  constructor({ holder, loco, animator }) {
    this.holder = holder;
    this.loco = loco;
    this.animator = animator;
    this.state = 'chase';
    this.stateT = 0;
    this.cool = { bite: 0, rear: 0, swipe: 0 };
    this.biteUrge = 0;
    this.biteNeed = rand(0.08, 0.4);
    this.mode = 'beg';
    this.modeT = 0;
    this.modePhase = 0;
    this.altSide = 'Left';
    this.wobbleT = rand(0.8, 1.8);
    this.reach = { L: 0, R: 0 };
    this.speedScale = 1; // set by the mood layer (tired = slower)
    this.staminaScale = 1; // tired = gives up standing sooner
    this.debug = {};
  }

  enter(state) {
    if (state === this.state) return;
    this.state = state;
    this.stateT = 0;
    if (state === 'watch') {
      this.decideAt = rand(0.25, 0.7);
      this.lookLongAt = rand(1.2, 2.6);
      this.tryHighAt = rand(2.2, 4);
    }
    if (state === 'rear') {
      this.boredom = rand(3.5, 7) * this.staminaScale;
      this.modeT = 0;
    }
  }

  /**
   * @param cursor { valid, point, isAir, idleTime, speed }
   * @returns animator inputs (without speed/angVel, which come from loco)
   */
  update(dt, cursor) {
    const a = this.animator;
    const loco = this.loco;
    this.stateT += dt;
    for (const k in this.cool) this.cool[k] -= dt;

    const out = {
      rear: false, stretch: 0, sway: 0, lookAt: null,
      reachPoint: null, reachL: 0, reachR: 0, excitement: 0,
    };
    loco.hold = false;
    loco.turnScale = 1;
    loco.cruise = false;

    if (!cursor.valid) {
      loco.setTarget(null);
      this._move(dt);
      return out;
    }

    const T = cursor.point;
    const local = this.holder.worldToLocal(_v.copy(T));
    const hDist = Math.hypot(local.x, local.z - 0.1);
    const h = T.y;
    const air = cursor.isAir && h > AIR_MIN;
    const r = a.rearAmount;
    const muzzle = a.muzzleWorld(_m);
    const mDist = muzzle.distanceTo(T);
    const moving = cursor.speed > 0.12;
    out.lookAt = T;

    // ── State machine ──────────────────────────────────────────────────
    switch (this.state) {
      case 'chase': {
        if (air && hDist < NEAR && loco.speed < 0.2) {
          this.enter('watch');
          break;
        }
        loco.setTarget(T);
        if (air) {
          // Get underneath it (chest just behind the point).
          loco.maxSpeed = 0.6 * this.speedScale;
          loco.arriveRadius = 0.18;
        } else {
          loco.maxSpeed = 0.75 * this.speedScale;
          loco.arriveRadius = 0.36; // stop with the nose at the cursor
          // Floor-level paw swipe when it wiggles within reach.
          if (loco.arrived && this.cool.swipe <= 0 && cursor.idleTime < 0.5 && local.z > 0.2 && local.z < 0.58 && Math.abs(local.x) < 0.22) {
            if (a.triggerSwipe(local.x >= 0 ? 'Left' : 'Right')) this.cool.swipe = rand(0.7, 1.6);
          }
        }
        out.excitement = 0.1;
        break;
      }

      case 'watch': {
        loco.setTarget(T);
        loco.hold = true;
        loco.turnScale = 0.8;
        if (!air || hDist > LEAVE) {
          this.enter('chase');
          break;
        }
        if (this.stateT > this.decideAt && this.cool.rear <= 0) {
          const eager = h > REAR_EAGER && h < TOO_HIGH;
          const patient = h > REAR_MIN && h < TOO_HIGH && this.stateT > this.lookLongAt;
          const tryHigh = h >= TOO_HIGH && this.stateT > this.tryHighAt;
          if (eager || patient) this.enter('rear');
          else if (tryHigh) {
            if (Math.random() < 0.5) {
              this.enter('rear');
              this.boredom = rand(1.0, 1.8); // gives up quickly
            } else this.tryHighAt = this.stateT + rand(2, 4);
          }
        }
        out.excitement = 0.2;
        break;
      }

      case 'rear': {
        loco.setTarget(T);
        loco.hold = true;
        loco.turnScale = 0.45;
        out.rear = true;
        const snatched = cursor.speed > 1.1 && hDist > 0.3;
        if (!air || snatched || hDist > LEAVE) {
          this.cool.rear = rand(0.6, 1.4);
          this.enter(hDist > NEAR || !air ? 'chase' : 'watch');
          out.rear = false;
          break;
        }
        if (h < 0.22 || this.stateT > this.boredom || (h > TOO_HIGH && this.stateT > 1.6)) {
          this.cool.rear = rand(0.8, 2.2);
          this.enter('watch');
          out.rear = false;
          break;
        }
        out.stretch = clamp((h - 0.4) / 0.16, 0, 1);
        out.sway = clamp(Math.atan2(local.x, Math.max(0.05, local.z)) * 0.6, -0.4, 0.4);
        out.reachPoint = T;

        // Can the paws get there? Use the real shoulders once up.
        const sh = r > 0.8 ? a.shoulderWorld(_s) : this.holder.localToWorld(_s.set(0, 0.3 + 0.05 * out.stretch, 0.07));
        const reachable = sh.distanceTo(T) < ARM;
        this._paws(dt, moving, reachable, out);

        // Over-reaching makes it wobble.
        this.wobbleT -= dt;
        if (this.wobbleT <= 0) {
          const strain = (reachable ? 0 : 0.7) + Math.abs(local.x) * 3;
          if (strain > 0.3 && r > 0.9) a.addWobble((Math.random() < 0.5 ? -1 : 1) * rand(0.5, 1.1) * clamp(strain, 0, 1.2));
          this.wobbleT = rand(0.9, 2.0);
        }
        out.excitement = 0.35;
        break;
      }
    }

    // ── Bite overlay (any state, when the cursor is at the face) ─────────
    const stillEnough = this.state !== 'chase' || (loco.arrived && loco.speed < 0.05);
    const atFace = mDist < 0.09 + 0.025 * r && T.y < muzzle.y + 0.05;
    if (stillEnough && atFace && this.cool.bite <= 0 && !a.biting && cursor.idleTime < 2.5) {
      this.biteUrge += dt;
      if (this.biteUrge > this.biteNeed) {
        // Standing up, paws come first: only snap now and then.
        if (r < 0.5 || Math.random() < 0.3) {
          a.triggerBite(T);
          // Pause and look before the next one; sometimes a longer pause.
          this.cool.bite = Math.random() < 0.2 ? rand(3, 4.5) : rand(1.2, 2.6);
        } else this.cool.bite = rand(0.8, 1.6);
        this.biteUrge = 0;
        this.biteNeed = rand(0.08, 0.45);
      }
    } else this.biteUrge = Math.max(0, this.biteUrge - dt * 0.5);
    if (a.biting) {
      // Paws drop back to ready while snapping.
      out.reachL *= 0.3;
      out.reachR *= 0.3;
    }

    // Can't run off while still upright.
    if (r > 0.25) loco.hold = true;

    this._move(dt);
    Object.assign(this.debug, { h, hDist, mDist, air, mode: this.state === 'rear' ? this.mode : '' });
    return out;
  }

  /** Paw choreography while standing. */
  _paws(dt, moving, reachable, out) {
    this.modeT -= dt;
    if (this.modeT <= 0) {
      const w = !reachable
        ? { alt: 0.55, track: 0.3, beg: 0.15 }
        : moving
          ? { alt: 0.45, track: 0.4, beg: 0.15 }
          : { grab: 0.35, track: 0.3, beg: 0.2, alt: 0.15 };
      this.mode = pick(w);
      this.modeT = { beg: rand(0.5, 1.2), track: rand(0.8, 1.6), alt: rand(1.0, 2.0), grab: rand(0.9, 1.4) }[this.mode];
      this.modePhase = 0;
      this.period = this.mode === 'grab' ? rand(0.5, 0.7) : rand(0.32, 0.46);
    }
    this.modePhase += dt / this.period;
    const u = this.modePhase % 1;
    // Quick out, slower back: a swipe.
    const pulse = u < 0.4 ? Math.sin((u / 0.4) * Math.PI * 0.5) : Math.cos(((u - 0.4) / 0.6) * Math.PI * 0.5);
    let L = 0, R = 0;
    switch (this.mode) {
      case 'beg':
        L = R = 0.08;
        break;
      case 'track':
        L = R = reachable ? 0.95 : 1;
        break;
      case 'alt': {
        const leftTurn = Math.floor(this.modePhase) % 2 === 0;
        L = leftTurn ? pulse : 0.2;
        R = leftTurn ? 0.2 : pulse;
        break;
      }
      case 'grab':
        L = R = 0.25 + 0.75 * pulse;
        break;
    }
    out.reachL = L;
    out.reachR = R;
  }

  /** Move, keeping the hind paws as the pivot when turning upright. */
  _move(dt) {
    const r = this.animator.rearAmount;
    this.holder.updateMatrixWorld();
    this.holder.localToWorld(_f0.copy(FEET_LOCAL));
    this.loco.update(dt);
    this.holder.updateMatrixWorld();
    this.holder.localToWorld(_f1.copy(FEET_LOCAL));
    if (r > 0.01) {
      this.holder.position.addScaledVector(_f0.sub(_f1), r);
      this.loco.resolveCollisions();
    }
  }
}
