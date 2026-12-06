/**
 * The tool panel: a small retro game menu in the top-left corner.
 * Closed, it's a little "WOLFGANG" tab (the raccoon's name); click it or press H to open.
 *
 *   MOOD / DOING   what the raccoon is up to
 *   ENERGY/JOLLY   block meters (jolly = excitement)
 *   CAMERA         1 Free · 2 Fixed · 3 Sleep
 *   JOLLIFY / ENERGISE / EXHAUST
 *
 * Plus a speaker button in the top-right corner (M also mutes).
 */
const ACTIVITY = {
  look: 'looking around',
  wander: 'wandering',
  boxVisit: 'sniffing the box',
  toBox: 'going to the box',
  boxEnter: 'jumping in',
  inBox: 'in the box',
  boxExit: 'jumping out',
  cameraVisit: 'visiting you',
  notice: 'stalking the cursor',
  tiredWalk: 'looking for a bed',
  wake: 'waking up',
  startle: 'startled!',
};
const PLAY = { chase: 'chasing', watch: 'watching', rear: 'reaching' };

const blocks = (v, n = 10) => {
  const k = Math.round(Math.max(0, Math.min(1, v)) * n);
  return '<i class="on"></i>'.repeat(k) + '<i></i>'.repeat(n - k);
};

export class RetroPanel {
  constructor({ onCamera, onAction, sound }) {
    this.onCamera = onCamera;
    this.onAction = onAction;
    this.sound = sound;
    this.open = false;
    try {
      this.open = localStorage.getItem('raccoon-panel') === 'open';
    } catch {
      /* ignore */
    }

    const tab = document.createElement('button');
    tab.id = 'rtab';
    tab.className = 'retro';
    tab.textContent = 'WOLFGANG';
    tab.title = 'Open the panel (H)';
    tab.addEventListener('click', () => this.toggle(true));

    const el = document.createElement('div');
    el.id = 'rpanel';
    el.className = 'retro';
    el.innerHTML = `
      <div class="rhead"><span>WOLFGANG</span><button class="rx" title="Close (H)">&#215;</button></div>
      <div class="rrow"><b>MOOD</b><span data-mood></span></div>
      <div class="rrow"><b>DOING</b><span data-doing></span></div>
      <div class="rrow"><b>ENERGY</b><span class="meter" data-energy></span></div>
      <div class="rrow"><b>JOLLY</b><span class="meter excite" data-excite></span></div>
      <div class="rrow cam"><b>CAMERA</b>
        <span class="rbtns">
          <button data-cam="free">1 FREE</button><button data-cam="general">2 FIXED</button><button data-cam="sleep">3 SLEEP</button>
        </span>
      </div>
      <div class="rbtns wide">
        <button data-act="excite">JOLLIFY</button><button data-act="refill">ENERGISE</button><button data-act="tire">EXHAUST</button>
      </div>
      <div class="rfoot">H HIDE &#183; M MUTE &#183; CLICK TO POKE<br />
        RACCOON MODEL BY <a href="https://polyfork.dev/asset/raccoon-base" target="_blank" rel="noopener">POLYFORK</a></div>`;
    el.querySelector('.rx').addEventListener('click', () => this.toggle(false));
    el.querySelectorAll('[data-cam]').forEach((b) => b.addEventListener('click', () => onCamera(b.dataset.cam)));
    el.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', () => onAction(b.dataset.act)));
    // Clicks on the panel shouldn't poke or steer anything behind it.
    for (const n of [el, tab]) n.addEventListener('pointerdown', (e) => e.stopPropagation());

    const mute = document.createElement('button');
    mute.id = 'rmute';
    mute.className = 'retro';
    mute.title = 'Sound on/off (M)';
    mute.addEventListener('pointerdown', (e) => e.stopPropagation());
    mute.addEventListener('click', () => sound.toggleMute());
    sound.onMuteChange = () => this._drawMute();

    document.body.append(tab, el, mute);
    Object.assign(this, { el, tab, mute });
    this.fields = {
      mood: el.querySelector('[data-mood]'),
      doing: el.querySelector('[data-doing]'),
      energy: el.querySelector('[data-energy]'),
      excite: el.querySelector('[data-excite]'),
    };

    window.addEventListener('keydown', (e) => {
      if (e.target?.tagName === 'INPUT' && e.target.type !== 'range') return;
      if (e.code === 'KeyH') this.toggle();
      if (e.code === 'KeyM') sound.toggleMute();
    });
    this._drawMute();
    this.toggle(this.open);
  }

  toggle(open = !this.open) {
    this.open = open;
    this.el.classList.toggle('hidden', !open);
    this.tab.classList.toggle('hidden', open);
    try {
      localStorage.setItem('raccoon-panel', open ? 'open' : 'closed');
    } catch {
      /* ignore */
    }
  }

  setCamera(mode) {
    this.el.querySelectorAll('[data-cam]').forEach((b) => b.classList.toggle('on', b.dataset.cam === mode));
  }

  /** Refresh the read-outs (call a few times a second). */
  update(brain, play) {
    if (!this.open) return;
    const asleep = brain.act.name === 'rest' && brain.act.asleep;
    let doing = ACTIVITY[brain.act.name] || brain.act.name;
    if (brain.act.name === 'play') doing = PLAY[play.state] || 'playing';
    if (brain.act.name === 'rest') doing = asleep ? 'sleeping z z z' : 'resting';
    if (brain.inBox && !['inBox', 'boxEnter', 'boxExit'].includes(brain.act.name)) doing += ' (box)';
    const set = (n, html) => {
      if (n._v !== html) (n.innerHTML = html), (n._v = html);
    };
    set(this.fields.mood, brain.mood.toUpperCase());
    set(this.fields.doing, doing.toUpperCase());
    set(this.fields.energy, blocks(brain.energy));
    set(this.fields.excite, blocks(brain.excitement));
  }

  _drawMute() {
    const m = this.sound.muted;
    // A tiny pixel speaker; with waves when on, a cross when muted.
    this.mute.innerHTML = `<svg viewBox="0 0 16 16" width="16" height="16" shape-rendering="crispEdges" aria-hidden="true">
      <path d="M2 6h3l4-3v10l-4-3H2z" fill="currentColor"/>
      ${m ? '<path d="M11 6l4 4M15 6l-4 4" stroke="currentColor" stroke-width="2"/>' : '<path d="M11 5v1h1v4h-1v1M13 3v1h1v8h-1v1" stroke="currentColor" stroke-width="1.2" fill="none"/>'}
    </svg>`;
    this.mute.setAttribute('aria-label', m ? 'Sound off' : 'Sound on');
    this.mute.classList.toggle('muted', m);
  }
}
