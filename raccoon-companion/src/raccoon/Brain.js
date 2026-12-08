import * as THREE from 'three';
import { Wander } from './Wander.js';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a, b) => a + Math.random() * (b - a);
const chance = (p) => Math.random() < p;
const pick = (weights) => {
  let sum = 0;
  for (const k in weights) sum += Math.max(0, weights[k]);
  let x = Math.random() * sum;
  for (const k in weights) if ((x -= Math.max(0, weights[k])) <= 0) return k;
  return Object.keys(weights)[0];
};
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

const BOX_FLOOR = 0.012; // inside floor height of the cardboard box
const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();

/**
 * The raccoon's mind: a mood state machine on top of the movement and
 * animation layers.
 *
 *   Mood       What drives it                    What it looks like
 *   ─────────  ────────────────────────────────  ─────────────────────────────────
 *   playful    cursor moving near, pokes, energy chases, stands, paws, bites, hops
 *   curious    calm, rested, nothing happening   wanders, sniffs the box, peeks in,
 *                                                sits in it, visits the camera
 *   tired      energy low                        slower, droopy ears/tail, yawns,
 *                                                heads for a rest spot (often the box)
 *   resting    reached its rest spot             lies down, eyes close, sleeps, recovers
 *   startled   a poke (pokes also cost energy)   flinch / skitter / spin / play-bow
 *
 * Inside each mood an "activity" does the actual work, so one thing happens at
 * a time and changes are always handed over (e.g. it stands back up before it
 * runs, climbs out of the box before it chases).
 *
 * Two hidden values steer it: energy (drains with activity, refills with rest)
 * and excitement (pokes and a moving cursor raise it, it settles over time).
 * There is no on-screen meter – its body shows how it feels.
 */
export class Brain {
  constructor({ holder, loco, animator, play, box, bounds, camera }) {
    Object.assign(this, { holder, loco, animator, play, box, bounds, camera });
    this.wander = new Wander({ loco, box, bounds, visitBox: false });
    this.energy = 1;
    this.excitement = 0.35;
    this.mood = 'curious';
    this.act = { name: 'look', t: 0, dur: rand(2, 4) };
    this.inBox = false;
    this.jumpMove = null;
    this.pokes = [];
    this.pokeCount = 0;
    this.lastPokeT = -99;
    this.lastReaction = '';
    this.time = 0;
    this.idleLook = new THREE.Vector3();
    this.lookT = 0;
    this.hopT = rand(3, 7);
    this.yawnT = rand(3, 6);
    this.cool = { boxVisit: 0, cameraVisit: 0 };
    this.debug = {};
    this.tired = 0;
  }

  // ── Public ────────────────────────────────────────────────────────────
  /** Called on left-click hits. */
  poke(point) {
    this.pokes.push(point.clone());
  }

  setEnergy(e) {
    this.energy = clamp(e, 0, 1);
  }

  /** @returns animator inputs */
  update(dt, cursor) {
    this.time += dt;
    this.act.t += dt;
    for (const k in this.cool) this.cool[k] -= dt;
    const a = this.animator;
    const out = this._baseOut(cursor);

    // Pokes jump the queue.
    if (this.pokes.length) {
      const p = this.pokes.shift();
      this.pokes.length = 0;
      this._onPoke(p);
    }

    this._updateDrives(dt, cursor);
    this._chooseMood(cursor);

    // Run the current activity.
    const fn = this['_' + this.act.name];
    if (fn) fn.call(this, dt, cursor, out);

    this._updateJumpMove();
    if (!this.jumpMove && !this.inBox && !this.act.ownsMove) this.loco.update(dt);

    // How tired it looks.
    const t = (this.tired = clamp((0.45 - this.energy) / 0.33, 0, 1));
    if (this.mood !== 'resting') {
      out.earsDroop = Math.max(out.earsDroop, 0.55 * t);
      out.tailDroop = Math.max(out.tailDroop, t);
      out.headDown += 0.14 * t;
      out.sleepy = Math.max(out.sleepy, 0.75 * t);
    }
    out.excitement = clamp(Math.max(out.excitement, this.excitement * lerp(1, 0.5, t)), 0, 1);
    out.speed = this.loco.speed;
    out.angVel = this.loco.angVel;
    if (this.jumpMove) out.speed = out.angVel = 0;

    Object.assign(this.debug, {
      mood: this.mood, act: this.act.name, energy: this.energy, excitement: this.excitement, inBox: this.inBox,
    });
    return out;
  }

  // ── Drives ────────────────────────────────────────────────────────────
  _updateDrives(dt, cursor) {
    const a = this.animator;
    const speed = this.loco.speed;
    if (this.mood === 'resting') {
      const asleep = this.act.name === 'rest' && this.act.asleep;
      this.energy += (asleep ? 0.035 : 0.015) * dt;
    } else {
      this.energy -= (0.0018 + 0.018 * Math.min(1, speed / 0.7) + 0.009 * a.rearAmount + (a.biting ? 0.01 : 0)) * dt;
    }
    this.energy = clamp(this.energy, 0, 1);

    // Excitement: a moving cursor nearby winds it up; it settles otherwise.
    const near = cursor.valid && this.holder.position.distanceTo(_v.copy(cursor.point).setY(0)) < 1.6;
    const lively = near && cursor.speed > 0.15 && this.mood !== 'resting';
    const base = 0.2 + 0.15 * this.energy;
    if (lively) this.excitement += 0.12 * this.energy * dt;
    else this.excitement += (base - this.excitement) * (1 - Math.exp(-0.08 * dt));
    this.excitement = clamp(this.excitement, 0, 1);
  }

  _chooseMood(cursor) {
    if (this.jumpMove || this.mood === 'startled') return;
    const busyBox = ['boxEnter', 'boxExit'].includes(this.act.name);
    if (busyBox) return;
    const e = this.energy;
    const cursorActive = cursor.valid && cursor.idleTime < 2.5;
    switch (this.mood) {
      case 'playful':
        if (e < 0.2) return this._setMood('tired');
        // Loses interest when the cursor sits still for a while.
        if (cursor.idleTime > 7 && this.excitement < 0.45) return this._setMood('curious');
        break;
      case 'curious':
        if (e < 0.2) return this._setMood('tired');
        if (this.excitement > 0.62 && e > 0.3 && cursorActive) return this._setMood('playful');
        break;
      case 'tired':
        if (e > 0.5 && this.excitement > 0.6) return this._setMood('playful');
        break;
      case 'resting':
        // Wakes when rested (handled by the rest activity).
        break;
    }
  }

  _setMood(mood, act) {
    if (this.mood === mood && !act) return;
    this.mood = mood;
    if (act) return this._go(act.name, act);
    if (mood === 'playful') return this._go(this.inBox ? 'boxExit' : 'play', { then: 'play' });
    if (mood === 'curious') return this._go('look', { dur: rand(1.5, 3) });
    if (mood === 'tired') return this._go(this.inBox ? 'inBox' : 'tiredWalk', {});
  }

  _go(name, data = {}) {
    this.act = { ...data, name, t: 0 };
    if (name === 'play') this.play.enter('chase');
    if (name === 'wander') this.wander.reset();
  }

  _baseOut(cursor) {
    return {
      speed: 0, angVel: 0, lookAt: null, excitement: 0, posture: 'stand', rear: false, stretch: 0, sway: 0,
      reachPoint: null, reachL: 0, reachR: 0, curl: 0, eyes: 1, sleepy: 0, earsBack: 0, earsDroop: 0,
      tailDroop: 0, headDown: 0, tilt: 0, sniff: 0, breath: 1, breathRate: 2.4,
    };
  }

  // ── Movement helpers ──────────────────────────────────────────────────
  get speedScale() {
    return lerp(0.65, 1, clamp(this.energy / 0.6, 0, 1));
  }
  _goTo(p, speed, arrive = 0.12) {
    const L = this.loco;
    L.hold = false;
    L.turnScale = 1;
    L.cruise = false;
    L.maxSpeed = speed * this.speedScale;
    L.arriveRadius = arrive;
    L.setTarget(p);
    return L.arrived && L.speed < 0.03;
  }
  _face(p, turnScale = 0.8) {
    const L = this.loco;
    L.setTarget(p);
    L.hold = true;
    L.turnScale = turnScale;
    const d = _v.copy(p).sub(this.holder.position);
    return Math.abs(wrap(Math.atan2(d.x, d.z) - L.heading)) < 0.15;
  }
  _stop() {
    this.loco.setTarget(null);
    this.loco.hold = false;
  }
  _glance(dt, out, every = [1, 2.5]) {
    this.lookT -= dt;
    if (this.lookT <= 0) {
      const h = this.loco.heading + rand(-1.3, 1.3);
      const d = rand(0.6, 1.6);
      this.idleLook.set(this.holder.position.x + Math.sin(h) * d, rand(0.02, 0.7), this.holder.position.z + Math.cos(h) * d);
      this.lookT = rand(...every);
    }
    out.lookAt = this.idleLook;
  }
  _cameraFloor() {
    const c = this.camera.position, b = this.bounds, m = 0.35;
    const p = new THREE.Vector3(clamp(c.x, b.minX + m, b.maxX - m), 0, clamp(c.z, b.minZ + m, b.maxZ - m));
    if (this.box.contains(p.x, p.z, 0.25)) {
      const [x, z] = this.box.nearestEdge(p.x, p.z, 0.25);
      p.set(x, 0, z);
    }
    return p;
  }

  /** Hop from here to `to` (world), landing at height y1. */
  _jumpTo(to, y1, { height = 0.4, flight = 0.42, heading, onLand } = {}) {
    if (!this.animator.triggerJump({ height, flight, crouchT: 0.2, landT: 0.24 })) return false;
    this.jumpMove = { from: this.holder.position.clone(), to: to.clone(), y1, heading, onLand };
    this.loco.speed = 0;
    this.loco.angVel = 0;
    return true;
  }
  _updateJumpMove() {
    const J = this.jumpMove;
    if (!J) return;
    const js = this.animator.jumpState;
    const pos = this.holder.position;
    if (js && js.phase === 'flight') {
      pos.x = lerp(J.from.x, J.to.x, js.u);
      pos.z = lerp(J.from.z, J.to.z, js.u);
      pos.y = lerp(J.from.y, J.y1, js.u);
    } else if (!js || js.phase === 'land') {
      pos.set(J.to.x, J.y1, J.to.z);
      if (J.onLand) J.onLand(), (J.onLand = null); // touchdown
      if (!js) this.jumpMove = null;
    }
    if (J.heading !== undefined) {
      this.loco.heading = J.heading;
      this.holder.rotation.y = J.heading;
    }
  }

  // ── Box geometry ──────────────────────────────────────────────────────
  /** Outside spot at one short end of the box, and the heading into it. */
  _boxEnd(sign) {
    const b = this.box;
    const [x, z] = b.toWorld(sign * (b.hx + 0.34), 0);
    const [cx, cz] = b.toWorld(0, 0);
    return { out: new THREE.Vector3(x, 0, z), heading: Math.atan2(cx - x, cz - z) };
  }
  _nearestBoxEnd() {
    const p = this.holder.position;
    const ends = [1, -1].map((s) => ({ s, ...this._boxEnd(s) })).filter((e) => this.loco.isFree(e.out.x, e.out.z, 0.22));
    ends.sort((a, b) => a.out.distanceTo(p) - b.out.distanceTo(p));
    return ends[0];
  }
  /** Spot inside the box, `forward` m along the raccoon's heading from centre. */
  _boxInside(heading, forward = 0.04) {
    const [cx, cz] = this.box.toWorld(0, 0);
    return new THREE.Vector3(cx + Math.sin(heading) * forward, BOX_FLOOR, cz + Math.cos(heading) * forward);
  }
  _rimAhead(heading, up = 0.31) {
    // The middle of the box's end wall that the raccoon faces from inside.
    const b = this.box;
    const [cx, cz] = b.toWorld(0, 0);
    const d = b.hx - 0.01;
    return new THREE.Vector3(cx + Math.sin(heading) * d, up, cz + Math.cos(heading) * d);
  }

  // ── Pokes ─────────────────────────────────────────────────────────────
  _onPoke(point) {
    const quick = this.time - this.lastPokeT < 2.5;
    this.lastPokeT = this.time;
    this.pokeCount = quick ? this.pokeCount + 1 : 1;
    this.excitement = clamp(this.excitement + (this.mood === 'resting' ? 0.45 : 0.3), 0, 1);
    // Being poked is a little tiring: each poke costs energy, and rapid pokes
    // cost a bit more (1% for a single poke, up to 3% each in a flurry). Only
    // a long poking spree wears it out.
    const cost = 0.01 + 0.005 * Math.min(this.pokeCount - 1, 4);
    this.energy = clamp(this.energy - cost, 0, 1);
    // Poked awake: it gets a short groggy burst of play before going back to bed.
    if (this.mood === 'resting') this.energy = Math.max(this.energy, 0.24);
    if (this.jumpMove) return; // mid-air: just gets more excited

    const wasAsleep = this.mood === 'resting';
    let kind;
    if (wasAsleep) kind = 'wakeStartle';
    else if (this.inBox) kind = 'boxStartle';
    else {
      const opts = { flinch: 1, skitter: 0.8, spin: this.pokeCount >= 2 ? 0.8 : 0.2, bow: this.pokeCount >= 2 ? 0.9 : 0.4, chitter: 0.5 };
      delete opts[this.lastReaction];
      kind = pick(opts);
    }
    this.lastReaction = kind;
    this.mood = 'startled';
    this._go('startle', { kind, from: point.clone(), dur: { wakeStartle: 2.2, boxStartle: 1.2, flinch: 0.9, skitter: 1.1, spin: 1.2, bow: 1.6, chitter: 1.2 }[kind] });
  }

  // ── Activities ────────────────────────────────────────────────────────

  /** Startle reactions. */
  _startle(dt, cursor, out) {
    const A = this.act, a = this.animator;
    const cam = this.camera.position;
    out.lookAt = A.t < 0.6 ? A.from : _v2.copy(cam);
    if (!A.started) {
      A.started = true;
      a.triggerStartle(A.kind === 'wakeStartle' ? 1.3 : 1);
      this._stop();
      if (A.kind === 'wakeStartle') {
        a.triggerJump({ height: 0.09, flight: 0.24, crouchT: 0.05, landT: 0.18 });
      } else if (A.kind === 'boxStartle') {
        a.triggerJump({ height: 0.07, flight: 0.22, crouchT: 0.04, landT: 0.15 });
      } else if (A.kind === 'skitter') {
        // Hop away from where it was poked.
        const away = _v.copy(this.holder.position).sub(A.from).setY(0);
        if (away.lengthSq() < 1e-4) away.set(Math.sin(this.loco.heading), 0, Math.cos(this.loco.heading)).negate();
        away.normalize().multiplyScalar(0.3).add(this.holder.position);
        if (this.loco.isFree(away.x, away.z, 0.25)) this._jumpTo(away, 0, { height: 0.1, flight: 0.3 });
        else a.triggerJump({ height: 0.08, flight: 0.24, crouchT: 0.05 });
      } else if (A.kind !== 'bow') {
        a.triggerJump({ height: 0.07, flight: 0.22, crouchT: 0.05, landT: 0.15 });
      }
      if (A.kind === 'chitter' || A.kind === 'bow') a.triggerChitter(0.6);
    }
    if (A.kind === 'wakeStartle' || A.kind === 'boxStartle') {
      // Ears up, look round at what poked it.
      out.posture = this.inBox ? 'sit' : 'stand';
      out.earsBack = A.t < 0.6 ? 0.6 : 0;
      if (A.t > 1.0 && A.t < 1.6) out.lookAt = this.holder.localToWorld(_v2.set(Math.sin(A.t * 3) * 0.8, 0.3, 0.8));
    }
    if (A.kind === 'spin' && A.t > 0.25 && A.t < 0.95) {
      // A quick pirouette.
      this.loco.heading = wrap(this.loco.heading + dt * 9);
      this.holder.rotation.y = this.loco.heading;
    }
    if (A.kind === 'bow' && A.t > 0.2 && A.t < 1.3) out.posture = 'bow'; // "play with me!"
    if (A.t > 0.5 && !this.jumpMove && !this.inBox) this._face(_v.copy(cam).setY(0), 1);
    out.excitement = 0.9;
    if (A.t > A.dur && !this.jumpMove && !this.animator.jump) {
      this.mood = 'playful';
      if (this.inBox) this._go('boxExit', { then: 'play' });
      else this._go('play');
    }
  }

  /** Playing with the cursor (Stage 1 PlayController). */
  _play(dt, cursor, out) {
    const P = this.play;
    P.speedScale = this.speedScale;
    P.staminaScale = lerp(0.45, 1, clamp(this.energy / 0.5, 0, 1));
    this.act.ownsMove = true; // PlayController moves the raccoon itself
    Object.assign(out, P.update(dt, cursor));
    out.excitement = this.excitement;
    // Happy little hops when it's wound up and close to the cursor.
    this.hopT -= dt;
    if (this.hopT <= 0) {
      this.hopT = rand(3, 8);
      if (this.excitement > 0.65 && P.state === 'chase' && this.loco.arrived && this.animator.postureAmount < 0.1 && !this.animator.busy) {
        this.animator.triggerJump({ height: rand(0.06, 0.11), flight: 0.26, crouchT: 0.12, landT: 0.16 });
        if (chance(0.5)) this.animator.triggerChitter(0.45);
      }
    }
  }

  /** Curious: sit or stand and look about, then pick something to do. */
  _look(dt, cursor, out) {
    const A = this.act;
    this._stop();
    if (A.sit === undefined) A.sit = chance(0.45);
    out.posture = A.sit && A.t > 0.4 ? 'sit' : 'stand';
    this._glance(dt, out, [0.9, 2.2]);
    out.tilt = Math.sin(this.time * 0.7) * 0.18;
    this._noticeCursor(cursor, out);
    if (A.t > A.dur) this._nextCurious();
  }

  _nextCurious() {
    const camNear = this.camera.position.distanceTo(this.holder.position) < 4;
    const choice = pick({
      wander: 1,
      look: 0.5,
      boxVisit: this.cool.boxVisit <= 0 ? 0.9 : 0,
      cameraVisit: this.cool.cameraVisit <= 0 && camNear ? 0.7 : 0,
    });
    if (choice === 'wander') this._go('wander', { dur: rand(6, 14) });
    else if (choice === 'look') this._go('look', { dur: rand(2.5, 5) });
    else if (choice === 'boxVisit') this._go('boxVisit', {}), (this.cool.boxVisit = rand(15, 30));
    else this._go('cameraVisit', { dur: rand(5, 9) }), (this.cool.cameraVisit = rand(15, 30));
  }

  /** Curious: a moving cursor catches its eye → watch, then creep up on it. */
  _noticeCursor(cursor, out) {
    if (this.mood !== 'curious' || !cursor.valid || cursor.idleTime > 0.8 || cursor.speed < 0.1) return false;
    if (this.holder.position.distanceTo(_v.copy(cursor.point).setY(0)) > 1.8) return false;
    this._go('notice', {});
    return true;
  }

  _notice(dt, cursor, out) {
    const A = this.act;
    if (!cursor.valid) return this._go('look', { dur: 2 });
    out.lookAt = cursor.point;
    out.tilt = 0.22 * Math.sin(A.t * 2.2);
    out.earsBack = -0.3;
    if (A.t < 0.9) {
      this._face(cursor.point, 0.7); // freeze and stare
    } else {
      // Creep closer, low and slow.
      const arrived = this._goTo(cursor.point, 0.12, 0.45);
      out.headDown = 0.08;
      this.excitement = clamp(this.excitement + 0.1 * dt, 0, 1);
      if (arrived || A.t > 5) {
        if (this.energy > 0.3) this._setMood('playful');
        else this._go('look', { dur: 2 });
      }
    }
    if (cursor.idleTime > 4) this._go('look', { dur: rand(1.5, 3) });
  }

  _wander(dt, cursor, out) {
    const A = this.act;
    const w = this.wander.update(dt);
    this.act.ownsMove = true; // Wander moves the raccoon itself
    out.lookAt = w.lookAt;
    if (this._noticeCursor(cursor, out)) return;
    if (A.t > A.dur && this.wander.phase === 'pause') this._go('look', { dur: rand(1.5, 3) });
  }

  /** Curious: go and look at the visitor (the camera). */
  _cameraVisit(dt, cursor, out) {
    const A = this.act;
    const cam = this.camera.position;
    const spot = this._cameraFloor();
    const near = this._goTo(spot, 0.3, 0.55);
    out.lookAt = cam;
    if (near || this.holder.position.distanceTo(spot) < 0.6) {
      A.there = (A.there || 0) + dt;
      this._face(_v.copy(cam).setY(0), 0.7);
      out.tilt = 0.25 * Math.sin(A.there * 1.6);
      out.sniff = A.there < 1.5 ? 1 : 0;
      // If the camera is up high and close, stand up to look (begging pose).
      if (cam.y > 0.55 && this.holder.position.distanceTo(_v.copy(cam).setY(0)) < 1.1 && A.there > 1.2 && A.there < A.dur - 1) {
        out.rear = true;
        out.reachPoint = cam;
      }
    }
    if (this._noticeCursor(cursor, out)) return;
    if (A.t > A.dur + 4 || (A.there || 0) > A.dur) this._go('look', { dur: rand(1.5, 3) });
  }

  /** Curious: go to the box, sniff it, peek in, maybe hop in. */
  _boxVisit(dt, cursor, out) {
    const A = this.act;
    const b = this.box;
    if (!A.spot) {
      const [x, z] = b.nearestEdge(this.holder.position.x, this.holder.position.z, 0.2);
      A.spot = new THREE.Vector3(x, 0, z);
      const [cx, cz] = b.toWorld(0, 0);
      A.center = new THREE.Vector3(cx, 0, cz);
    }
    if (!A.arrived) {
      A.arrived = this._goTo(A.spot, 0.3, 0.08) || A.t > 15;
      out.lookAt = _v.copy(A.center).setY(0.2);
      A.t2 = 0;
      return;
    }
    A.t2 += dt;
    this._face(A.center, 0.8);
    if (A.t2 < 2.6) {
      // Sniff along the side of the box.
      out.lookAt = _v.copy(A.center).setY(0.12 + 0.05 * Math.sin(A.t2 * 1.3));
      out.sniff = 1;
      out.tilt = 0.15 * Math.sin(A.t2 * 0.9);
    } else if (A.t2 < 5.2) {
      // Paws up on the rim to peek inside.
      const [rx, rz] = b.nearestEdge(this.holder.position.x, this.holder.position.z, -0.01);
      const rim = _v.set(rx, b.height + 0.01, rz);
      out.rear = true;
      out.reachPoint = rim;
      out.reachL = out.reachR = 0.9;
      out.lookAt = _v2.copy(A.center).setY(0.05);
    } else {
      const wantIn = chance(this.mood === 'tired' ? 1 : 0.5);
      if (wantIn && this._nearestBoxEnd()) this._go('toBox', { then: this.mood === 'tired' ? 'sleep' : 'peek' });
      else this._go('look', { dur: rand(1.5, 3) });
    }
  }

  /** Walk round to an end of the box, line up, and hop in. */
  _toBox(dt, cursor, out) {
    const A = this.act;
    if (!A.end) {
      A.end = this._nearestBoxEnd();
      if (!A.end) return this._go('look', { dur: 2 });
    }
    const [bx, bz] = this.box.toWorld(0, 0);
    out.lookAt = _v2.set(bx, 0.25, bz);
    if (!A.there) {
      A.there = this._goTo(A.end.out, this.mood === 'tired' ? 0.2 : 0.3, 0.07);
      if (!A.there && A.t > 25) {
        // Couldn't get lined up: rest on the floor instead of a blind jump.
        if (this.mood === 'tired') (this.mood = 'resting'), this._go('rest', { inBox: false });
        else this._go('look', { dur: 2 });
      }
      return;
    }
    // Turn to face into the box, then jump.
    const [cx, cz] = this.box.toWorld(0, 0);
    if (!this._face(_v.set(cx, 0, cz), 0.9) && A.t < 30) return;
    if (this.holder.position.distanceTo(A.end.out) > 0.12) return this._go('toBox', { then: A.then }); // drifted: line up again
    this.act.ownsMove = true;
    this._go('boxEnter', { heading: A.end.heading, then: A.then });
  }

  _boxEnter(dt, cursor, out) {
    const A = this.act;
    this.act.ownsMove = true;
    if (!A.jumping) {
      const inside = this._boxInside(A.heading, 0.04);
      const land = () => {
        this.inBox = true;
        this.boxHeading = A.heading;
      };
      if (this._jumpTo(inside, BOX_FLOOR, { height: 0.42, flight: 0.44, heading: A.heading, onLand: land })) A.jumping = true;
      else return;
    }
    out.lookAt = this._rimAhead(A.heading, 0.2);
    if (!this.jumpMove) {
      this.loco.speed = 0;
      this._go('inBox', { then: A.then, dur: rand(5, 10) });
    }
  }

  /** In the box: peek over the rim, sit low, or curl up and sleep. */
  _inBox(dt, cursor, out) {
    const A = this.act;
    this.act.ownsMove = true;
    if (A.then === 'sleep' || this.mood === 'tired') {
      this.mood = 'resting';
      return this._go('rest', { inBox: true });
    }
    const rim = this._rimAhead(this.boxHeading);
    if (!A.mode || A.t > A.modeEnd) {
      A.mode = pick({ peek: 1, sitLow: 0.4 });
      A.modeEnd = A.t + rand(2.5, 5);
    }
    // Look out at whatever's interesting.
    const look = cursor.valid && cursor.idleTime < 2 ? cursor.point : this.camera.position;
    if (A.mode === 'peek') {
      out.rear = true;
      out.reachPoint = rim;
      out.reachL = out.reachR = 0.95;
      out.lookAt = look;
    } else {
      out.posture = 'sit';
      this._glance(dt, out, [1, 2]);
    }
    // A lively cursor tempts it out to play.
    if (this.excitement > 0.62 && this.energy > 0.3 && cursor.valid && cursor.idleTime < 1.5) {
      this.mood = 'playful';
      return this._go('boxExit', { then: 'play' });
    }
    if (A.t > A.dur) this._go('boxExit', { then: 'look' });
  }

  _boxExit(dt, cursor, out) {
    const A = this.act;
    this.act.ownsMove = true;
    if (!A.jumping) {
      // Out over the end it's facing (the far one if that's blocked).
      let h = this.boxHeading ?? this.loco.heading;
      const [cx, cz] = this.box.toWorld(0, 0);
      let to = new THREE.Vector3(cx + Math.sin(h) * (this.box.hx + 0.36), 0, cz + Math.cos(h) * (this.box.hx + 0.36));
      if (!this.loco.isFree(to.x, to.z, 0.22)) {
        h = wrap(h + Math.PI);
        to = new THREE.Vector3(cx + Math.sin(h) * (this.box.hx + 0.36), 0, cz + Math.cos(h) * (this.box.hx + 0.36));
      }
      out.posture = 'stand';
      if (this.animator.postureAmount > 0.2) return; // stand up first
      if (this._jumpTo(to, 0, { height: 0.42, flight: 0.44, heading: h, onLand: () => (this.inBox = false) })) A.jumping = true;
      return;
    }
    if (!this.jumpMove) {
      this.holder.position.y = 0;
      this.loco.heading = this.holder.rotation.y;
      this.loco.resolveCollisions();
      if (A.then === 'play') this._go('play');
      else this._go('look', { dur: rand(1.5, 3) });
    }
  }

  /** Tired: yawn, slow down, head for somewhere to rest (often the box). */
  _tiredWalk(dt, cursor, out) {
    const A = this.act;
    if (A.dest === undefined) {
      A.dest = chance(0.65) && this._nearestBoxEnd() ? 'box' : 'floor';
      if (A.dest === 'floor') {
        for (let i = 0; i < 20; i++) {
          const p = new THREE.Vector3(rand(this.bounds.minX + 0.5, this.bounds.maxX - 0.5), 0, rand(this.bounds.minZ + 0.5, this.bounds.maxZ - 0.5));
          if (this.loco.isFree(p.x, p.z, 0.35)) {
            A.spot = p;
            break;
          }
        }
        A.spot ??= this.holder.position.clone();
      }
      A.sitFirst = rand(1.2, 2.5);
    }
    this.yawnT -= dt;
    if (this.yawnT <= 0 && !this.animator.busy) {
      this.animator.triggerYawn();
      this.yawnT = rand(4, 8);
    }
    if (A.t < A.sitFirst) {
      // Plonk down for a moment first.
      this._stop();
      out.posture = 'sit';
      this._glance(dt, out, [1.5, 3]);
      return;
    }
    if (A.dest === 'box') return this._go('toBox', { then: 'sleep' });
    out.lookAt = _v.copy(A.spot).setY(0.05);
    if (this._goTo(A.spot, 0.2, 0.1) || A.t > 25) {
      this.mood = 'resting';
      this._go('rest', { inBox: false });
    }
  }

  /** Resting → asleep → wakes up rested. */
  _rest(dt, cursor, out) {
    const A = this.act;
    if (!A.inBox) this._stop();
    this.act.ownsMove = A.inBox;
    out.posture = 'lie';
    A.asleep = A.t > (A.dozeAt ??= rand(3, 6));
    if (!A.asleep) {
      // Lying awake, eyes heavy, glancing about.
      out.sleepy = 1;
      out.eyes = 0.75;
      out.earsDroop = 0.6;
      this._glance(dt, out, [2, 3.5]);
      out.headDown = 0.15;
    } else {
      out.curl = 1;
      out.eyes = 0;
      out.earsDroop = 1;
      out.breath = 1.7;
      out.breathRate = 1.5;
      out.lookAt = this.holder.localToWorld(_v.set(0.18, 0.0, 0.25));
      out.tailDroop = 1;
      // Dreamy twitches.
      if (chance(dt * 0.25)) this.animator.ears.timer = 0;
    }
    out.excitement = 0.05;
    // Wake up when rested.
    if (this.energy > (A.wakeAt ??= rand(0.88, 0.98))) this._go('wake', { inBox: A.inBox });
  }

  /** Wake-up: open eyes, yawn, get up, stretch. */
  _wake(dt, cursor, out) {
    const A = this.act;
    this.act.ownsMove = true;
    out.lookAt = this.holder.localToWorld(_v.set(Math.sin(A.t) * 0.5, 0.3, 1));
    if (A.t < 0.8) {
      out.posture = 'lie';
      out.eyes = A.t / 0.8;
      out.sleepy = 1;
    } else if (A.t < 2.6) {
      out.posture = 'lie';
      out.sleepy = 0.6;
      if (!A.yawned) (A.yawned = true), this.animator.triggerYawn();
    } else if (A.t < 4.2) {
      out.posture = A.inBox ? 'sit' : 'bow'; // a big stretch
    } else {
      this.mood = 'curious';
      if (A.inBox) this._go('inBox', { dur: rand(3, 6) });
      else this._go('look', { dur: rand(1.5, 3) });
    }
  }
}
