/**
 * Small, soft sound effects generated in the browser (Web Audio) – no sound
 * files. Each sound is a few noise bursts or tiny tones, filtered to stay
 * quiet and a little retro. Volume falls off with distance from the camera
 * and sounds are panned left/right.
 *
 * Nothing here decides *when* the raccoon does things: `update()` watches the
 * animator and the mood brain for changes (a bite started, a paw landed, it
 * fell asleep…) and plays the matching sound.
 */
import * as THREE from 'three';

const _right = new THREE.Vector3();
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const rand = (a, b) => a + Math.random() * (b - a);

export class SoundFX {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    try {
      this.muted = localStorage.getItem('raccoon-muted') === '1';
    } catch {
      /* storage unavailable */
    }
    this.volume = 0.55;
    this.prev = {};
    this.breathPhase = 0;
    this.onMuteChange = null;
    // Browsers only allow audio after a click or key press.
    const unlock = () => this._init();
    window.addEventListener('pointerdown', unlock, { once: false });
    window.addEventListener('keydown', unlock, { once: false });
  }

  _init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
    } catch {
      return;
    }
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : this.volume;
    // Gentle low-pass on everything: softer, more "old game".
    this.tone = this.ctx.createBiquadFilter();
    this.tone.type = 'lowpass';
    this.tone.frequency.value = 6500;
    this.master.connect(this.tone).connect(this.ctx.destination);
    // One second of white noise, reused by every noisy sound.
    const len = this.ctx.sampleRate;
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }

  setMuted(m) {
    this.muted = m;
    try {
      localStorage.setItem('raccoon-muted', m ? '1' : '0');
    } catch {
      /* ignore */
    }
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : this.volume, this.ctx.currentTime, 0.05);
    this.onMuteChange?.(m);
  }
  toggleMute() {
    this.setMuted(!this.muted);
  }

  // ── Building blocks ─────────────────────────────────────────────────────
  /** Output chain for one sound: gain (distance) → pan → master. */
  _out(gain, pan) {
    const g = this.ctx.createGain();
    g.gain.value = gain;
    let node = g;
    if (this.ctx.createStereoPanner) {
      const p = this.ctx.createStereoPanner();
      p.pan.value = clamp(pan, -0.9, 0.9);
      g.connect(p);
      node = p;
    }
    node.connect(this.master);
    return g;
  }

  /** Filtered noise burst with a quick attack and decay. */
  _noise(out, { t = 0, dur = 0.05, type = 'bandpass', f = 2000, f2, q = 1, peak = 1, attack = 0.005 }) {
    const c = this.ctx, now = c.currentTime + t;
    const src = c.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = rand(0.9, 1.1);
    const flt = c.createBiquadFilter();
    flt.type = type;
    flt.frequency.setValueAtTime(f, now);
    if (f2) flt.frequency.exponentialRampToValueAtTime(f2, now + dur);
    flt.Q.value = q;
    const env = c.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.exponentialRampToValueAtTime(peak, now + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    src.connect(flt).connect(env).connect(out);
    src.start(now, Math.random() * 0.5, dur + 0.05);
  }

  /** Tiny tone with a pitch glide. */
  _tone(out, { t = 0, dur = 0.08, type = 'triangle', f = 1800, f2, peak = 0.5, attack = 0.004 }) {
    const c = this.ctx, now = c.currentTime + t;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, now);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, now + dur);
    const env = c.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.exponentialRampToValueAtTime(peak, now + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    o.connect(env).connect(out);
    o.start(now);
    o.stop(now + dur + 0.05);
  }

  // ── Sounds ──────────────────────────────────────────────────────────────
  step(out, soft) {
    this._noise(out, { dur: 0.035, type: 'lowpass', f: soft ? 700 : 1100, q: 0.7, peak: soft ? 0.18 : 0.3 });
  }
  sniff(out) {
    for (let i = 0; i < 2; i++) this._noise(out, { t: i * 0.11, dur: 0.07, f: rand(3200, 4200), q: 3, peak: 0.22, attack: 0.02 });
  }
  chitter(out, n = 7) {
    const base = rand(1900, 2400);
    for (let i = 0; i < n; i++) this._tone(out, { t: i * 0.045, dur: 0.035, type: 'square', f: base * rand(0.92, 1.12), f2: base * 0.8, peak: 0.07 });
  }
  chirp(out) {
    this._tone(out, { dur: 0.09, f: rand(1500, 1800), f2: rand(2400, 2800), peak: 0.12 });
  }
  squeak(out) {
    this._tone(out, { dur: 0.14, type: 'triangle', f: 1300, f2: 2600, peak: 0.2 });
    this._noise(out, { dur: 0.06, f: 2500, q: 1.5, peak: 0.12 });
  }
  snap(out) {
    this._noise(out, { t: 0.18, dur: 0.02, type: 'highpass', f: 2500, peak: 0.35, attack: 0.001 });
    this._tone(out, { t: 0.19, dur: 0.04, type: 'square', f: 900, f2: 600, peak: 0.05 });
  }
  yawn(out, dur) {
    // Breathy vowel sliding down.
    this._noise(out, { dur, f: 900, f2: 380, q: 4, peak: 0.16, attack: 0.25 });
    this._tone(out, { dur: dur * 0.8, type: 'sawtooth', f: 260, f2: 170, peak: 0.018, attack: 0.3 });
  }
  whoosh(out) {
    this._noise(out, { dur: 0.22, f: 600, f2: 2200, q: 0.8, peak: 0.12, attack: 0.05 });
  }
  land(out, cardboard) {
    this._noise(out, { dur: cardboard ? 0.12 : 0.07, type: 'lowpass', f: cardboard ? 420 : 800, q: 1, peak: cardboard ? 0.55 : 0.32, attack: 0.002 });
    this._tone(out, { dur: 0.09, type: 'sine', f: cardboard ? 110 : 150, f2: 70, peak: cardboard ? 0.3 : 0.15 });
  }
  breathe(out, inhale, strength) {
    this._noise(out, { dur: inhale ? 1.1 : 1.5, f: inhale ? 1300 : 900, f2: inhale ? 1600 : 600, q: 1.2, peak: 0.045 * strength, attack: 0.5 });
  }
  sigh(out) {
    this._noise(out, { dur: 0.9, f: 1100, f2: 500, q: 1.5, peak: 0.1, attack: 0.15 });
  }

  // ── Watch the raccoon and play what fits ───────────────────────────────
  update(dt, { animator: a, brain, holder, camera }) {
    if (!this.ctx || this.muted || this.ctx.state !== 'running') {
      this._remember(a, brain);
      return;
    }
    // Distance and stereo position relative to the camera.
    const dx = holder.position.x - camera.position.x;
    const dy = holder.position.y + 0.15 - camera.position.y;
    const dz = holder.position.z - camera.position.z;
    const dist = Math.hypot(dx, dy, dz);
    const gain = clamp(1.1 / (0.5 + dist), 0.08, 1.4);
    const right = _right.set(1, 0, 0).applyQuaternion(camera.quaternion);
    const pan = dist > 0.01 ? (dx * right.x + dy * right.y + dz * right.z) / dist : 0;
    const out = () => this._out(gain, pan);
    const P = this.prev;

    // Paw steps: four per gait cycle while moving.
    const moving = 1 - a.debug.idleW;
    if (moving > 0.3 && !a.jump && a.postureAmount < 0.2) {
      const q = Math.floor(a.phase * 4);
      if (P.stepQ !== undefined && q !== P.stepQ) this.step(out(), a.debug.runW < 0.5);
      P.stepQ = q;
    } else P.stepQ = undefined;

    // One-shots, on the frame they start.
    if (a.bite && !P.bite) this.snap(out());
    if (a.yawn && !P.yawn) this.yawn(out(), a.yawn.dur * 0.9);
    if (a.chitter && !P.chitter) this.chitter(out(), Math.round(a.chitter.dur * 14));
    if (a.startle && !P.startle) this.squeak(out());
    if (a.swipe && !P.swipe && Math.random() < 0.5) this.chirp(out());
    const js = a.jumpState;
    if (js?.phase === 'flight' && P.jump !== 'flight') this.whoosh(out());
    if (js?.phase === 'land' && P.jump === 'flight') this.land(out(), brain?.inBox || holder.position.y > 0.005);
    P.jump = js?.phase;

    // Sniffing comes in little pairs.
    if (a.sniffAmt > 0.5) {
      P.sniffT = (P.sniffT ?? 0) - dt;
      if (P.sniffT <= 0) {
        this.sniff(out());
        P.sniffT = rand(0.5, 0.9);
      }
    }

    if (brain) {
      // A happy chirp when it decides to play; a sigh now and then when tired.
      if (brain.mood === 'playful' && P.mood && P.mood !== 'playful' && P.mood !== 'startled') this.chirp(out());
      if (brain.mood === 'playful' && a.rearAmount > 0.9 && P.rear <= 0.9 && Math.random() < 0.6) this.chirp(out());
      if (brain.mood === 'tired') {
        P.sighT = (P.sighT ?? rand(5, 9)) - dt;
        if (P.sighT <= 0) (P.sighT = rand(7, 14)), this.sigh(out());
      }
      // Sleeping: slow, soft breathing in time with the chest.
      const asleep = brain.act?.name === 'rest' && brain.act.asleep;
      if (asleep) {
        this.breathPhase += dt * 1.5;
        const cyc = Math.floor(this.breathPhase / Math.PI);
        if (cyc !== P.breathCyc) this.breathe(out(), cyc % 2 === 0, 1), (P.breathCyc = cyc);
      }
      P.mood = brain.mood;
    }
    this._remember(a, brain);
  }

  _remember(a, brain) {
    const P = this.prev;
    P.bite = !!a.bite;
    P.yawn = !!a.yawn;
    P.chitter = !!a.chitter;
    P.startle = !!a.startle;
    P.swipe = !!a.swipe;
    P.rear = a.rearAmount;
    if (brain) P.mood = brain.mood;
  }
}
