import * as THREE from 'three';
import { GAIT } from './gaitData.js';
import { REAR, POSTURES, FRONT_PAW_SPOTS, HIND_FOOT_REST, MUZZLE_OFFSET, ELBOW_LIMITS, SWIPE } from './poses.js';

const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _q3 = new THREE.Quaternion();
const _e = new THREE.Euler();
const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const X_AXIS = new THREE.Vector3(1, 0, 0);
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const IDENTITY = new THREE.Quaternion();

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const mixPose = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const bump = (u) => Math.sin(Math.PI * clamp(u, 0, 1)); // 0 → 1 → 0
// Frame-rate independent exponential smoothing.
const damp = (cur, target, lambda, dt) => lerp(cur, target, 1 - Math.exp(-lambda * dt));

/** Rotate a joint in its parent's frame, on top of whatever is already there. */
function addRot(bone, x, y, z, order = 'YXZ') {
  if (!bone || (x === 0 && y === 0 && z === 0)) return;
  _q.setFromEuler(_e.set(x, y, z, order));
  bone.quaternion.premultiply(_q);
}

/** Damped spring (critically damped when zeta = 1, slight overshoot below). */
class Spring {
  constructor(freq = 6, zeta = 0.8) {
    this.x = 0;
    this.v = 0;
    this.k = (2 * Math.PI * freq) ** 2;
    this.c = 2 * zeta * Math.sqrt(this.k);
  }
  step(target, dt) {
    const n = Math.ceil(dt / (1 / 120));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      this.v += (this.k * (target - this.x) - this.c * this.v) * h;
      this.x += this.v * h;
    }
    return this.x;
  }
}

// Tail lift/curl per posture [Tail, Tail1, Tail2] (rad, + = up), so the tail
// lies along the floor behind instead of through it (tools/check-postures.mjs).
const TAIL_CURL = { rear: [1.0, -0.2, -0.25], sit: [1.2, -0.25, -0.25], lie: [0.6, -0.1, -0.1], bow: [-0.2, 0, 0] };

// How quickly each floor posture blends in/out (1/s).
const POSTURE_RATE = { sit: 3.2, lie: 2.4, crouch: 16, bow: 4 };

/**
 * Layered animation for the imported raccoon. Each layer only touches the
 * joints it owns, in a fixed order, so nothing fights:
 *
 *  1. Locomotion – the GLB's Idle / Walk / Run clips, cross-faded by ground
 *                  speed with stride-matched time scaling.
 *  2. Posture    – weighted blend of tuned whole-body poses over the clip:
 *                  standing up (rear), sit, lie, crouch, play-bow stretch.
 *                  Hind paws stay flat and pinned; breathing; sleep curl.
 *  3. Balance    – wobble, upper-body sway, banking, tail (wag, counterbalance,
 *                  droop when tired, wrapped round when asleep, up when startled).
 *  4. Ears       – flicks, perk, flattened (startle), drooped (tired/asleep).
 *  5. Front paws – analytic two-bone IK: begging/reaching when standing,
 *                  planted on the floor spot of each floor posture; floor swipe.
 *  6. Jump       – crouch → flight arc → landing squash, legs tucked in flight.
 *  7. Head       – neck + head aimed in model space; tilt, sniffing, yawn.
 *  8. Jaw        – bite, yawn, chitter.
 *  9. Eyes       – blinking, sleepy blinks, closed while asleep (vertex-colour lids).
 *
 * Inputs are plain values; the behaviour layer never touches bones.
 */
export class RaccoonAnimator {
  constructor(model) {
    this.model = model;
    this.p = model.parts;
    this.mixer = new THREE.AnimationMixer(model.root);

    this.actions = {};
    for (const key of ['idle', 'walk', 'run']) {
      const clip = model.clips[GAIT[key].clip];
      if (!clip) continue;
      const a = this.mixer.clipAction(clip);
      a.play();
      a.setEffectiveWeight(0);
      if (key !== 'idle') a.timeScale = 0;
      this.actions[key] = a;
    }
    if (this.actions.idle) this.actions.idle.setEffectiveWeight(1);

    this.phase = 0;
    this.globalSpeed = 1;
    this.enabledOverlay = true;

    // Three.js only rewrites a joint when the clip value changes, so the
    // procedural layers undo themselves before each mixer update.
    this.bones = [];
    model.root.traverse((o) => {
      if (o.isBone) this.bones.push(o);
    });
    this.clipPose = this.bones.map((b) => b.quaternion.clone());

    this.look = { yaw: 0, pitch: 0, tilt: 0, weight: 0 };
    this.tail = { phase: 0, swing: 0, curl: 0, droop: 0 };
    this.lean = 0;
    this.ears = { L: 0, R: 0, timer: 2 + Math.random() * 3, which: null, t: 0, back: 0, droop: 0 };
    this.swipe = null;
    this.bite = null;
    this.yawn = null;
    this.chitter = null;
    this.startle = null;
    this.jump = null;

    this.rearSpring = new Spring(1.6, 0.82);
    this.rear = 0;
    this.pw = { sit: 0, lie: 0, crouch: 0, bow: 0 };
    this.stretch = 0;
    this.sway = 0;
    this.curl = 0;
    this.wobble = new Spring(2.2, 0.25);
    this.paws = {
      Left: { w: 0 },
      Right: { w: 0 },
    };
    this.reachPoint = new THREE.Vector3();
    this.hasReachPoint = false;
    this.pin = new THREE.Vector3();
    this.lunge = new THREE.Vector3();
    this.lift = 0; // jump height this frame
    this.time = 0;

    this.eye = { open: 1, blinkT: 0, nextBlink: 2 + Math.random() * 3, target: 1 };
    this.sniffAmt = 0;
    this.headDown = 0;
    this.tiltIn = 0;

    this.debug = { idleW: 1, walkW: 0, runW: 0, walkScale: 0, runScale: 0, phase: 0 };
  }

  // ── Read-outs for the behaviour layer ──
  get rearAmount() {
    return clamp(this.rear, 0, 1);
  }
  /** How far into any non-standing posture (sit/lie/crouch/bow/rear). */
  get postureAmount() {
    return clamp(this.rear + this.pw.sit + this.pw.lie + this.pw.crouch + this.pw.bow, 0, 1);
  }
  posture(name) {
    return name === 'rear' ? this.rearAmount : this.pw[name] ?? 0;
  }
  get biting() {
    return !!this.bite;
  }
  get busy() {
    return !!(this.bite || this.yawn || this.jump || this.swipe);
  }
  /** Jump state: null, or { phase: 'crouch'|'flight'|'land', u: 0..1 in flight }. */
  get jumpState() {
    const J = this.jump;
    if (!J) return null;
    const ft = J.t - J.crouchT;
    if (J.t < J.crouchT) return { phase: 'crouch', u: 0 };
    if (ft < J.flight) return { phase: 'flight', u: ft / J.flight };
    return { phase: 'land', u: 1 };
  }

  muzzleWorld(out = new THREE.Vector3()) {
    return this.p.Head.localToWorld(out.set(...MUZZLE_OFFSET));
  }
  shoulderWorld(out = new THREE.Vector3()) {
    this.p.LeftFrontUpLeg.getWorldPosition(out);
    this.p.RightFrontUpLeg.getWorldPosition(_v3);
    return out.add(_v3).multiplyScalar(0.5);
  }

  // ── One-shot actions ──
  triggerSwipe(side = Math.random() < 0.5 ? 'Left' : 'Right') {
    if (this.swipe || this.postureAmount > 0.15 || this.jump) return false;
    this.swipe = { side, t: 0, dur: 0.48 + Math.random() * 0.1 };
    return true;
  }
  triggerBite(target) {
    if (this.bite || this.yawn) return false;
    this.bite = {
      t: 0,
      dur: 0.5 + Math.random() * 0.12,
      open: 0.42 + Math.random() * 0.12,
      shake: Math.random() < 0.45 ? (Math.random() < 0.5 ? -1 : 1) : 0,
      target: target.clone(),
    };
    return true;
  }
  triggerYawn() {
    if (this.yawn || this.bite) return false;
    this.yawn = { t: 0, dur: 1.7 + Math.random() * 0.5 };
    return true;
  }
  triggerChitter(dur = 0.5) {
    this.chitter = { t: 0, dur };
  }
  /** Ears flat, tail up, eyes wide for a moment (pair with a hop). */
  triggerStartle(strength = 1) {
    this.startle = { t: 0, dur: 1.3, s: strength };
    this.eye.open = 1;
    this.eye.nextBlink = 1.5;
  }
  /**
   * Hop: crouch, fly an arc `height` m high for `flight` s, land with a squash.
   * The behaviour layer moves the raccoon over the ground during the flight
   * (read jumpState.u); the animator does the vertical arc and the body.
   */
  triggerJump({ height = 0.15, flight = 0.32, crouchT = 0.16, landT = 0.2 } = {}) {
    if (this.jump) return false;
    this.jump = { t: 0, height, flight, crouchT, landT };
    return true;
  }
  addWobble(impulse) {
    this.wobble.v += impulse;
  }

  /**
   * @param {object} s
   *   speed, angVel, lookAt, excitement          (as before)
   *   rear, stretch, sway, reachPoint, reachL/R  (standing up to reach)
   *   posture     'stand' | 'sit' | 'lie' | 'crouch' | 'bow'
   *   curl        0..1 sleep curl (body + tail wrap round)
   *   eyes        0..1 target eye openness (0 = asleep)
   *   sleepy      0..1 slower, more frequent blinks
   *   earsBack, earsDroop, tailDroop  0..1
   *   headDown    rad, extra downward head pitch (tired)
   *   tilt        rad, curious head tilt
   *   sniff       0..1
   *   breath      breathing size (1 = normal); breathRate (rad/s)
   */
  update(dt, s) {
    dt *= this.globalSpeed;
    this.time += dt;
    const speed = Math.max(0, s.speed || 0);
    const angVel = s.angVel || 0;
    const excitement = clamp(s.excitement ?? 0.3, 0, 1);

    const turnStep = Math.min(0.09, Math.abs(angVel) * 0.05) * (1 - this.postureAmount);
    const gaitSpeed = this.jump ? 0 : Math.max(speed, turnStep);

    this._updateGait(dt, gaitSpeed);
    this.bones.forEach((b, i) => b.quaternion.copy(this.clipPose[i]));
    this.mixer.update(dt);
    this.bones.forEach((b, i) => this.clipPose[i].copy(b.quaternion));
    this.model.root.position.set(0, 0, 0);

    this._updateTimers(dt);

    // Smooth the inputs.
    this.rear = this.rearSpring.step(s.rear ? 1 : 0, dt);
    if (this.rear < 0) (this.rear = 0), (this.rearSpring.v = Math.max(0, this.rearSpring.v));
    const want = s.posture || 'stand';
    const jp = this.jumpState;
    for (const k in this.pw) {
      let target = want === k ? 1 : 0;
      if (k === 'crouch' && jp) {
        const J = this.jump;
        if (jp.phase === 'crouch') target = 1;
        else if (jp.phase === 'land') target = J.t - J.crouchT - J.flight < J.landT * 0.55 ? 1 : 0;
        else target = 0;
      }
      if (jp && k !== 'crouch') target = 0;
      this.pw[k] = damp(this.pw[k], target, POSTURE_RATE[k], dt);
    }
    if (jp && jp.phase === 'land' && this.jump.justLanded) this.pw.crouch = Math.max(this.pw.crouch, 0.8);
    this.stretch = damp(this.stretch, clamp(s.stretch || 0, 0, 1), 3, dt);
    this.sway = damp(this.sway, clamp(s.sway || 0, -0.45, 0.45), 4, dt);
    this.curl = damp(this.curl, clamp(s.curl || 0, 0, 1), 1.5, dt);
    this.sniffAmt = damp(this.sniffAmt, clamp(s.sniff || 0, 0, 1), 5, dt);
    this.headDown = damp(this.headDown, s.headDown || 0, 2, dt);
    this.tiltIn = damp(this.tiltIn, s.tilt || 0, 3, dt);
    if (s.reachPoint) {
      if (!this.hasReachPoint) this.reachPoint.copy(s.reachPoint);
      this.reachPoint.lerp(s.reachPoint, 1 - Math.exp(-14 * dt));
      this.hasReachPoint = true;
    } else this.hasReachPoint = false;
    this.paws.Left.w = damp(this.paws.Left.w, s.reachPoint ? s.reachL || 0 : 0, 13, dt);
    this.paws.Right.w = damp(this.paws.Right.w, s.reachPoint ? s.reachR || 0 : 0, 13, dt);

    this._updateEyes(dt, s);
    if (!this.enabledOverlay) return;

    const root = this.model.root;
    root.parent?.updateMatrixWorld(true);
    this._layerPosture(dt, s);
    this._layerBalance(dt, speed, angVel, excitement, s);
    this._layerEars(dt, excitement, s);
    this._pinFeet();
    this._layerFrontPaws(dt);
    this._layerJump();
    root.position.copy(this.pin);
    root.position.y += this.lift;
    root.updateMatrixWorld(true);
    this._layerHead(dt, s.lookAt);
    this._layerJaw(dt);
    root.position.copy(this.pin).add(this.lunge);
    root.position.y += this.lift;
    root.updateMatrixWorld(true);
  }

  _updateTimers(dt) {
    for (const k of ['yawn', 'chitter', 'startle']) {
      const a = this[k];
      if (a && (a.t += dt) >= a.dur) this[k] = null;
    }
    const J = this.jump;
    if (J) {
      const wasFlying = J.t >= J.crouchT && J.t - J.crouchT < J.flight;
      J.t += dt;
      const flying = J.t >= J.crouchT && J.t - J.crouchT < J.flight;
      J.justLanded = wasFlying && !flying;
      if (J.t >= J.crouchT + J.flight + J.landT) this.jump = null;
    }
  }

  // ── 1. Locomotion clips ─────────────────────────────────────────────────
  _updateGait(dt, v) {
    const W = GAIT.walk, R = GAIT.run;
    const moving = smoothstep(GAIT.standStill * 0.5, GAIT.standStill * 4, v);
    const runBlend = smoothstep(GAIT.walkToRunStart, GAIT.walkToRunEnd, v);
    const walkScale = clamp(v / W.nativeSpeed, W.minScale, W.maxScale);
    const runScale = clamp(v / R.nativeSpeed, R.minScale, R.maxScale);
    const freq = lerp(walkScale / W.duration, runScale / R.duration, runBlend);
    if (moving > 0.001) this.phase = (this.phase + freq * dt) % 1;
    const a = this.actions;
    if (a.walk) {
      a.walk.time = ((this.phase + W.phaseOffset) % 1) * W.duration;
      a.walk.setEffectiveWeight(moving * (1 - runBlend));
    }
    if (a.run) {
      a.run.time = ((this.phase + R.phaseOffset) % 1) * R.duration;
      a.run.setEffectiveWeight(moving * runBlend);
    }
    if (a.idle) a.idle.setEffectiveWeight(1 - moving);
    Object.assign(this.debug, { idleW: 1 - moving, walkW: moving * (1 - runBlend), runW: moving * runBlend, walkScale, runScale, phase: this.phase });
  }

  // ── 2. Postures ─────────────────────────────────────────────────────────
  _layerPosture(dt, s) {
    const p = this.p;
    const weights = { rear: this.rearAmount, ...this.pw };
    let sum = 0;
    const body = [0, 0, 0], hind = [0, 0, 0];
    for (const k in weights) {
      const w = weights[k];
      if (w < 0.001) continue;
      const pose = k === 'rear'
        ? { body: mixPose(REAR.crouch.body, REAR.stretch.body, this.stretch), hind: mixPose(REAR.crouch.hind, REAR.stretch.hind, this.stretch) }
        : POSTURES[k];
      for (let i = 0; i < 3; i++) {
        body[i] += pose.body[i] * w;
        hind[i] += pose.hind[i] * w;
      }
      sum += w;
    }
    // Breathing (bigger and slower when asleep).
    const br = (s.breath ?? 1) * 0.022 * Math.sin(this.time * (s.breathRate ?? 2.4));
    if (sum < 0.001) {
      addRot(p.Chest, -br * 0.5, 0, 0);
      return;
    }
    const W = Math.min(1, sum);
    for (let i = 0; i < 3; i++) (body[i] /= sum), (hind[i] /= sum);
    const set = (bone, x) => {
      _q.setFromAxisAngle(X_AXIS, x);
      bone.quaternion.slerp(_q, W);
    };
    set(p.Hips, body[0]);
    set(p.Spine, body[1] + br * 0.5);
    set(p.Chest, body[2] - br);
    const footFlat = -(body[0] + hind[0] + hind[1] + hind[2]);
    for (const S of ['Left', 'Right']) {
      set(p[`${S}HindUpLeg`], hind[0]);
      set(p[`${S}HindLeg`], hind[1]);
      set(p[`${S}HindHock`], hind[2]);
      set(p[`${S}HindFoot`], footFlat);
    }
    // Sleep curl: bend the body sideways round towards the tail.
    if (this.curl > 0.001) {
      const c = this.curl * this.pw.lie;
      this._addRotModelAxis(p.Hips, Y_AXIS, -0.12 * c);
      this._addRotModelAxis(p.Spine, Y_AXIS, 0.3 * c);
      this._addRotModelAxis(p.Chest, Y_AXIS, 0.3 * c);
    }
  }

  // ── 3. Balance & tail ───────────────────────────────────────────────────
  _layerBalance(dt, speed, angVel, excitement, s) {
    const p = this.p;
    const r = this.rearAmount;
    const down = clamp(this.pw.sit + this.pw.lie + this.pw.bow, 0, 1);
    const running = this.debug.runW;

    const idleSway = Math.sin(this.time * 1.7) * 0.025 * this.stretch;
    const roll = this.wobble.step(idleSway, dt) * r;
    addRot(p.Hips, 0, 0, roll);
    if (r > 0.01 && Math.abs(this.sway) > 1e-4) {
      this._addRotModelAxis(p.Spine, Y_AXIS, this.sway * 0.45 * r);
      this._addRotModelAxis(p.Chest, Y_AXIS, this.sway * 0.35 * r);
    }
    const level = 1 - this.postureAmount;
    this.lean = damp(this.lean, clamp(-angVel * speed * 0.55, -0.22, 0.22), 6, dt);
    addRot(p.Hips, 0, 0, this.lean * level);
    addRot(p.Chest, 0, 0, this.lean * 0.5 * level);

    // Tail
    const T = this.tail;
    T.droop = damp(T.droop, clamp(s.tailDroop || 0, 0, 1), 2, dt);
    T.curl = damp(T.curl, this.curl * this.pw.lie, 1.5, dt);
    const st = this.startle ? bump(this.startle.t / this.startle.dur) * this.startle.s : 0;
    const exc = clamp(excitement + st * 0.6, 0, 1);
    const wagFreq = lerp(1.2, 3.4, exc) * (1 + running * 0.4) * lerp(1, 0.6, T.droop);
    T.phase += wagFreq * Math.PI * 2 * dt;
    const still = lerp(1, 0.15, Math.max(T.curl, this.pw.lie * 0.6));
    const wagAmp = lerp(0.06, 0.38, exc) * lerp(1, 0.4, running) * lerp(1, 0.45, r) * lerp(1, 0.35, T.droop) * still;
    T.swing = damp(T.swing, clamp(-angVel * 0.22 - roll * 2.2 - this.sway * 0.8 * r, -0.6, 0.6), 5, dt);
    const lift = (lerp(-0.1, 0.25, excitement) + running * 0.15 - 0.3 * T.droop + 0.55 * st) * (1 - r) * (1 - down * 0.6);
    // Standing: tail props behind. Sitting/lying: tail lies on the floor.
    // Asleep: wraps round the body.
    const curlFor = { rear: TAIL_CURL.rear, sit: TAIL_CURL.sit, lie: TAIL_CURL.lie, bow: TAIL_CURL.bow };
    const wts = { rear: r, sit: this.pw.sit, lie: this.pw.lie, bow: this.pw.bow };
    const wrap = [0.85, 0.75, 0.7];
    [p.Tail, p.Tail1, p.Tail2].forEach((bone, i) => {
      const lag = i * 0.75;
      const k = 0.7 + i * 0.35;
      let prop = 0;
      for (const key in wts) prop += curlFor[key][i] * wts[key];
      addRot(
        bone,
        lift * (i === 0 ? 1 : 0.35) + prop,
        wagAmp * k * Math.sin(T.phase - lag) + T.swing * k + wrap[i] * T.curl,
        0
      );
    });
  }

  // ── 4. Ears ─────────────────────────────────────────────────────────────
  _layerEars(dt, excitement, s) {
    const p = this.p;
    const E = this.ears;
    E.timer -= dt;
    if (E.timer <= 0) {
      E.which = Math.random() < 0.25 ? 'B' : Math.random() < 0.5 ? 'L' : 'R';
      E.t = 0;
      E.timer = lerp(4, 1.5, excitement) + Math.random() * 3;
    }
    if (E.which) {
      E.t += dt;
      const f = E.t < 0.22 ? Math.sin((E.t / 0.22) * Math.PI) : 0;
      if (E.t >= 0.22) E.which = null;
      E.L = E.which === 'L' || E.which === 'B' ? f : 0;
      E.R = E.which === 'R' || E.which === 'B' ? f : 0;
    } else E.L = E.R = 0;
    const st = this.startle ? bump(this.startle.t / (this.startle.dur * 0.7)) : 0;
    const yw = this.yawn ? bump(this.yawn.t / this.yawn.dur) : 0;
    E.back = damp(E.back, clamp((s.earsBack || 0) + st + yw * 0.6, 0, 1), 8, dt);
    E.droop = damp(E.droop, clamp(s.earsDroop || 0, 0, 1), 2, dt);
    // X: + tips forward. Z: tips outward = droop.
    const fwd = 0.12 * excitement + 0.1 * this.rearAmount + 0.08 * this.sniffAmt - 0.65 * E.back - 0.15 * E.droop;
    addRot(p.LeftEar, fwd + E.L * 0.25, 0, -E.L * 0.55 - 0.45 * E.droop);
    addRot(p.RightEar, fwd + E.R * 0.25, 0, E.R * 0.55 + 0.45 * E.droop);
  }

  // ── 5. Front paws ───────────────────────────────────────────────────────
  _layerFrontPaws(dt) {
    const p = this.p;
    const r = this.rearAmount;
    const fw = { sit: this.pw.sit, lie: this.pw.lie, crouch: this.pw.crouch, bow: this.pw.bow };
    const floorSum = fw.sit + fw.lie + fw.crouch + fw.bow;
    const jp = this.jumpState;
    const flying = jp && jp.phase === 'flight' ? 1 : 0;
    const W = clamp(r + floorSum, 0, 1) * (1 - flying);
    const holder = this.model.root.parent;

    if (W > 0.01 && holder) {
      const rootQ = this.model.root.getWorldQuaternion(_q3);
      for (const S of ['Left', 'Right']) {
        const paw = this.paws[S];
        const up = p[`${S}FrontUpLeg`], el = p[`${S}FrontElbow`], wr = p[`${S}FrontLeg`], ft = p[`${S}FrontFoot`];
        const saved = [up.quaternion.clone(), el.quaternion.clone(), wr.quaternion.clone()];
        const side = S === 'Left' ? 1 : -1;
        const shoulder = up.getWorldPosition(new THREE.Vector3());
        const target = new THREE.Vector3();
        let tw = 0;

        if (r > 0.001) {
          // Standing: ready spot in front of the chest ↔ reach point.
          const t = _v.set(side * -0.012, -0.075, 0.075).applyQuaternion(rootQ).add(shoulder);
          if (this.hasReachPoint && paw.w > 0.001) {
            const aim = _v2.set(side * 0.022, 0, 0).applyQuaternion(rootQ).add(this.reachPoint);
            t.lerp(aim, paw.w);
          }
          target.addScaledVector(t, r);
          tw += r;
        }
        if (floorSum > 0.001) {
          // Floor postures: paws on a floor spot in the raccoon's own space.
          const sh = holder.worldToLocal(shoulder.clone());
          for (const k in fw) {
            if (fw[k] < 0.001) continue;
            const spot = FRONT_PAW_SPOTS[k];
            let x = side * spot.x;
            let z = spot.z ?? sh.z + spot.dz;
            if (k === "lie" && this.curl > 0.01) x += 0.05 * this.curl;
            const t = holder.localToWorld(_v.set(x, 0.006, z));
            target.addScaledVector(t, fw[k]);
            tw += fw[k];
          }
        }
        target.multiplyScalar(1 / tw);

        // Wrist: droop when begging, straight when reaching / on the floor.
        const droop = (r / tw) * lerp(0.85, 0.1, paw.w);
        wr.quaternion.setFromAxisAngle(X_AXIS, droop);
        up.updateMatrixWorld(true);
        this._solveArm(up, el, ft, target);

        up.quaternion.copy(saved[0].slerp(up.quaternion.clone(), W));
        el.quaternion.copy(saved[1].slerp(el.quaternion.clone(), W));
        wr.quaternion.copy(saved[2].slerp(wr.quaternion.clone(), W));
        up.updateMatrixWorld(true);
        // Paws flat on the floor in floor postures.
        const flat = (floorSum / tw) * W;
        if (flat > 0.01) {
          this._setModelRot(ft, IDENTITY, flat, rootQ);
          ft.updateMatrixWorld(true);
        }
      }
    }

    // On all fours: the floor-level swipe.
    const S = this.swipe;
    if (S) {
      S.t += dt;
      const u = clamp(S.t / S.dur, 0, 1);
      let pose;
      if (u < 0.42) pose = mixPose(SWIPE.rest, SWIPE.raise, smoothstep(0, 0.42, u));
      else if (u < 0.58) pose = mixPose(SWIPE.raise, SWIPE.strike, smoothstep(0.42, 0.58, u));
      else pose = mixPose(SWIPE.strike, SWIPE.rest, smoothstep(0.62, 1, u));
      const w = this.debug.idleW * (1 - this.postureAmount);
      const sideSign = S.side === 'Left' ? 1 : -1;
      const raiseAmt = clamp(-pose[0] / 1.7, 0, 1);
      addRot(p[`${S.side}FrontUpLeg`], pose[0] * w, 0, -0.18 * sideSign * raiseAmt * w, 'XYZ');
      addRot(p[`${S.side}FrontElbow`], pose[1] * w, 0, 0);
      addRot(p[`${S.side}FrontLeg`], pose[2] * w, 0, 0);
      addRot(p.Chest, pose[3] * w, 0, 0.07 * sideSign * raiseAmt * w);
      if (u >= 1) this.swipe = null;
    }
  }

  _solveArm(up, el, eff, target) {
    const wrist = eff.parent;
    const cvec = _v.copy(eff.position).applyQuaternion(wrist.quaternion).add(wrist.position);
    const avec = el.position;
    const tmp = new THREE.Vector3();
    const D = (phi) => tmp.copy(cvec).applyAxisAngle(X_AXIS, phi).add(avec).length();
    const lo = ELBOW_LIMITS[0], hi = ELBOW_LIMITS[1];
    let best = lo, bestD = 0;
    for (let i = 0; i <= 24; i++) {
      const phi = lerp(lo, hi, i / 24);
      const d = D(phi);
      if (d > bestD) (bestD = d), (best = phi);
    }
    const shoulder = up.getWorldPosition(new THREE.Vector3());
    const want = Math.min(shoulder.distanceTo(target), bestD * 0.995);
    let a = lo, b = best;
    for (let i = 0; i < 18; i++) {
      const m = (a + b) / 2;
      if (D(m) < want) a = m;
      else b = m;
    }
    el.quaternion.setFromAxisAngle(X_AXIS, (a + b) / 2);
    up.updateMatrixWorld(true);
    for (let it = 0; it < 2; it++) {
      const toE = eff.getWorldPosition(_v2).sub(shoulder).normalize();
      const toT = _v3.copy(target).sub(shoulder).normalize();
      const delta = _q.setFromUnitVectors(toE, toT);
      const world = up.getWorldQuaternion(_q2).premultiply(delta);
      const parentInv = up.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
      up.quaternion.copy(parentInv.multiply(world));
      up.updateMatrixWorld(true);
    }
  }

  // ── 6. Jump ─────────────────────────────────────────────────────────────
  _layerJump() {
    this.lift = 0;
    const jp = this.jumpState;
    if (!jp || jp.phase !== 'flight') return;
    const J = this.jump;
    const u = jp.u;
    const env = Math.sqrt(bump(u));
    this.lift = 4 * J.height * u * (1 - u);
    const p = this.p;
    // Nose up on the way up, down on the way down.
    addRot(p.Hips, lerp(-0.32, 0.28, u) * env, 0, 0);
    // Front legs reach forward then fold; hind legs push back then tuck.
    const fore = lerp(-1.0, -0.55, u) * env;
    const hindSwing = lerp(0.75, -0.45, smoothstep(0.15, 0.75, u)) * env;
    for (const S of ['Left', 'Right']) {
      addRot(p[`${S}FrontUpLeg`], fore, 0, 0);
      addRot(p[`${S}FrontElbow`], -0.5 * env, 0, 0);
      addRot(p[`${S}HindUpLeg`], hindSwing, 0, 0);
      addRot(p[`${S}HindLeg`], -0.3 * env, 0, 0);
    }
    addRot(p.Tail, 0.25 * env, 0, 0);
  }

  // ── 7. Head & neck ──────────────────────────────────────────────────────
  _layerHead(dt, lookAt) {
    const p = this.p;
    const L = this.look;
    const r = this.rearAmount;
    const down = this.postureAmount;
    let tYaw = 0, tPitch = 0, tWeight = Math.max(r, this.pw.sit, this.pw.lie) * 0.9;
    if (lookAt) {
      const head = p.Head.getWorldPosition(_v);
      const d = _v2.copy(lookAt).sub(head);
      d.applyQuaternion(this.model.root.getWorldQuaternion(_q).invert());
      tYaw = Math.atan2(d.x, d.z);
      tPitch = -Math.atan2(d.y, Math.hypot(d.x, d.z));
      tWeight = Math.max(down, 1 - smoothstep(1.7, 2.4, Math.abs(tYaw)));
      tYaw = clamp(tYaw, -1.2, 1.2);
      tPitch = clamp(tPitch, lerp(-0.7, -1.25, r), 0.9);
    }
    tWeight *= lerp(1, 0.35, this.debug.runW);
    L.weight = damp(L.weight, tWeight, 5, dt);
    L.yaw = damp(L.yaw, tYaw, 8, dt);
    L.pitch = damp(L.pitch, tPitch, 8, dt);
    const idleTilt = lookAt ? clamp(-L.pitch * 0.25, -0.12, 0.3) * Math.sin(this.time * 0.35) : 0;
    L.tilt = damp(L.tilt, idleTilt + this.tiltIn, 3, dt);

    let yaw = L.yaw, pitch = L.pitch + this.headDown, tilt = L.tilt;
    const B = this.bite;
    if (B) {
      const u = B.t / B.dur;
      pitch += 0.18 * Math.sin(Math.PI * clamp(u / 0.45, 0, 1));
      if (B.shake) yaw += B.shake * 0.16 * Math.sin(clamp((u - 0.35) / 0.5, 0, 1) * Math.PI * 3);
    }
    if (this.yawn) pitch -= 0.38 * bump(this.yawn.t / this.yawn.dur);
    if (this.startle) pitch -= 0.12 * bump(this.startle.t / 0.5);
    // Sniffing: quick little nose bobs in bursts.
    const burst = smoothstep(0.1, 0.4, Math.sin(this.time * 4.2) * 0.5 + 0.5);
    pitch += this.sniffAmt * burst * 0.035 * Math.sin(this.time * 44);
    const w = Math.max(L.weight, this.yawn || this.sniffAmt > 0.05 ? 0.6 : 0);
    if (w < 0.001) return;

    const rootQ = this.model.root.getWorldQuaternion(_q3);
    const headModel = new THREE.Quaternion().setFromEuler(_e.set(pitch, yaw, tilt, 'YXZ'));
    const chestModel = p.Chest.getWorldQuaternion(new THREE.Quaternion()).premultiply(rootQ.clone().invert());
    const neckModel = chestModel.slerp(headModel, 0.55);
    this._setModelRot(p.Neck, neckModel, w * 0.85, rootQ);
    p.Neck.updateMatrixWorld(true);
    this._setModelRot(p.Head, headModel, w * 0.9, rootQ);
    p.Head.updateMatrixWorld(true);
  }

  // ── 8. Jaw ──────────────────────────────────────────────────────────────
  _layerJaw(dt) {
    this.lunge.set(0, 0, 0);
    let open = 0;
    if (this.yawn) {
      const u = this.yawn.t / this.yawn.dur;
      open += 0.72 * smoothstep(0.1, 0.45, u) * (1 - smoothstep(0.7, 0.95, u));
    }
    if (this.chitter) open += 0.08 * Math.abs(Math.sin(this.chitter.t * 70)) * bump(this.chitter.t / this.chitter.dur);
    open += this.sniffAmt * 0.015 * (Math.sin(this.time * 44) * 0.5 + 0.5);

    const B = this.bite;
    if (B) {
      B.t += dt;
      const u = clamp(B.t / B.dur, 0, 1);
      if (u < 0.38) open += smoothstep(0, 0.38, u) * B.open;
      else if (u < 0.48) open += (1 - smoothstep(0.38, 0.48, u)) * B.open - 0.03 * smoothstep(0.38, 0.48, u);
      else if (u < 0.75) open += 0.12 * Math.sin(((u - 0.55) / 0.2) * Math.PI) * (u > 0.55 ? 1 : 0) - 0.03;
      else open += -0.03 * (1 - smoothstep(0.75, 1, u));
      const reach = Math.sin(Math.PI * clamp(u / 0.6, 0, 1));
      const muzzle = this.muzzleWorld(_v);
      const toT = _v2.copy(B.target).sub(muzzle);
      if (toT.length() > 1e-4) {
        toT.applyQuaternion(this.model.root.getWorldQuaternion(_q).invert()).setY(0);
        const hl = toT.length();
        if (hl > 1e-4) toT.multiplyScalar(Math.min(hl, 0.03) / hl);
        this.lunge.copy(toT).multiplyScalar(reach);
      }
      if (u >= 1) this.bite = null;
    }
    if (open !== 0) addRot(this.p.Jaw, open, 0, 0);
  }

  // ── 9. Eyes ─────────────────────────────────────────────────────────────
  _updateEyes(dt, s) {
    const E = this.eye;
    const sleepy = clamp(s.sleepy || 0, 0, 1);
    let target = s.eyes ?? 1;
    if (this.yawn) target = Math.min(target, 0.25);
    if (this.startle) target = 1;
    E.target = damp(E.target, target, target < E.target ? 2.5 : 6, dt);
    let open = E.target;
    // Blinks while awake; slower and more often when sleepy.
    if (E.target > 0.4) {
      E.nextBlink -= dt;
      if (E.nextBlink <= 0 && E.blinkT <= 0) {
        E.blinkT = lerp(0.14, 0.4, sleepy);
        E.blinkDur = E.blinkT;
        E.nextBlink = lerp(2.5, 1.2, sleepy) + Math.random() * lerp(4, 2, sleepy);
      }
    }
    if (E.blinkT > 0) {
      E.blinkT -= dt;
      open *= 1 - bump(1 - E.blinkT / E.blinkDur);
    }
    open *= lerp(1, 0.6, sleepy); // heavy lids
    E.open = open;
    this.model.setEyes?.(open);
  }

  // ── Keep the hind paws planted in any posture ───────────────────────────
  _pinFeet() {
    const root = this.model.root;
    this.pin.set(0, 0, 0);
    const jp = this.jumpState;
    const w = this.postureAmount * (jp && jp.phase === 'flight' ? 0 : 1);
    if (w > 0.001) {
      root.updateMatrixWorld(true);
      const holder = root.parent;
      const a = this.p.LeftHindFoot.getWorldPosition(_v);
      const b = this.p.RightHindFoot.getWorldPosition(_v2);
      a.add(b).multiplyScalar(0.5);
      if (holder) holder.worldToLocal(a);
      this.pin.set(-a.x, HIND_FOOT_REST.y - a.y, HIND_FOOT_REST.z - a.z).multiplyScalar(w);
    }
    root.position.copy(this.pin);
    root.updateMatrixWorld(true);
  }

  _setModelRot(bone, qModel, w, rootQ) {
    const parentWorld = bone.parent.getWorldQuaternion(_q2);
    const targetWorld = _q.copy(rootQ).multiply(qModel);
    const local = parentWorld.invert().multiply(targetWorld);
    bone.quaternion.slerp(local, w);
  }

  _addRotModelAxis(bone, axisModel, angle) {
    bone.parent.updateMatrixWorld(true);
    const rootQ = this.model.root.getWorldQuaternion(_q3);
    const parentWorld = bone.parent.getWorldQuaternion(_q2);
    const axis = _v.copy(axisModel).applyQuaternion(rootQ).applyQuaternion(parentWorld.invert());
    _q.setFromAxisAngle(axis.normalize(), angle);
    bone.quaternion.premultiply(_q);
  }
}
