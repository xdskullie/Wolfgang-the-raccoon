/**
 * Small debug panel for the Stage 1 test scene. Not part of the final
 * experience (the brief wants no UI) – press H to hide it.
 */
export class TestPanel {
  constructor(state, { modelInfo, onChange }) {
    this.state = state;
    this.onChange = onChange;
    const el = document.createElement('div');
    el.id = 'panel';
    el.innerHTML = `
      <h1>Wolfgang · test panel</h1>
      <h2>Mode</h2>
      <div class="row" data-group="mode">
        <button data-v="live">Live (all moods)</button>
        <button data-v="play">Play only</button>
        <button data-v="wander">Wander</button>
        <button data-v="walk">Walk circle</button>
        <button data-v="run">Run circle</button>
        <button data-v="inplace">In place</button>
      </div>
      <h2>Scenarios (scripted 3D target)</h2>
      <div class="row" data-group="mode">
        <button data-v="sc:lookup">Look up</button>
        <button data-v="sc:reach">Stand &amp; reach</button>
        <button data-v="sc:high">Too high</button>
        <button data-v="sc:face">Face</button>
        <button data-v="sc:sideways">Side to side</button>
        <button data-v="sc:snatch">Snatch away</button>
      </div>
      <h2>Poses</h2>
      <div class="row" data-group="mode">
        <button data-v="pose:sit">Sit</button>
        <button data-v="pose:lie">Lie</button>
        <button data-v="pose:sleep">Sleep</button>
        <button data-v="pose:crouch">Crouch</button>
        <button data-v="pose:bow">Stretch</button>
        <button data-v="pose:jump">Jump</button>
        <button data-v="pose:yawn">Yawn</button>
      </div>
      <label style="margin-top:6px" data-show="inplace">speed <input type="range" min="0" max="0.8" step="0.01" data-k="inPlaceSpeed"><span data-o="inPlaceSpeed"></span></label>
      <h2>Camera (keys 1 · 2 · 3)</h2>
      <div class="row" data-group="cam">
        <button data-v="free">1 Free</button>
        <button data-v="general">2 Fixed</button>
        <button data-v="sleep">3 Sleep</button>
      </div>
      <h2>Mood</h2>
      <label>excitement <input type="range" min="0" max="1" step="0.01" data-k="excitement"><span data-o="excitement"></span></label>
      <div class="row" style="margin-top:4px"><button data-act="tire">Exhaust</button><button data-act="refill">Energise</button><button data-act="excite">Jollify</button></div>
      <div class="row" style="margin-top:4px"><button data-act="swipeL">Swipe L</button><button data-act="swipeR">Swipe R</button></div>
      <h2>View</h2>
      <div class="row" data-group="timeScale">
        <button data-v="1">1×</button><button data-v="0.5">½×</button><button data-v="0.25">¼×</button>
      </div>
      <div class="row" data-group="pixelSize" style="margin-top:4px">
        <button data-v="1">crisp</button><button data-v="2">px 2</button><button data-v="3">px 3</button><button data-v="4">px 4</button>
      </div>
      <div class="row" style="margin-top:4px">
        <button data-t="tint">gray tint</button>
        <button data-t="overlay">procedural layer</button>
        <button data-t="skeleton">skeleton</button>
        <button data-t="showTarget">show target</button>
      </div>
      <h2>Live</h2>
      <pre data-live></pre>
      <h2>Model</h2>
      <pre>${modelInfo}</pre>
      <div class="hint">Left-click the raccoon to poke it. Move the mouse up over the raccoon to lift the target into the air; move it well away to put it back on the floor. WASD move (ZQSD on AZERTY) · scroll: zoom · Shift faster · right-drag look · H: hide panel</div>
    `;
    document.body.appendChild(el);
    this.el = el;
    this.live = el.querySelector('[data-live]');

    el.querySelectorAll('[data-group]').forEach((g) => {
      const key = g.dataset.group;
      g.querySelectorAll('button').forEach((b) =>
        b.addEventListener('click', () => {
          const raw = b.dataset.v;
          this.set(key, isNaN(+raw) ? raw : +raw);
        })
      );
    });
    el.querySelectorAll('[data-t]').forEach((b) =>
      b.addEventListener('click', () => this.set(b.dataset.t, !this.state[b.dataset.t]))
    );
    el.querySelectorAll('input[data-k]').forEach((inp) => {
      inp.value = this.state[inp.dataset.k];
      inp.addEventListener('input', () => this.set(inp.dataset.k, +inp.value));
    });
    el.querySelectorAll('[data-act]').forEach((b) =>
      b.addEventListener('click', () => onChange('action', b.dataset.act))
    );
    // Keep panel clicks from reaching the 3D view.
    el.addEventListener('pointerdown', (e) => e.stopPropagation());
    window.addEventListener('keydown', (e) => {
      if (e.key === 'h' || e.key === 'H') el.classList.toggle('hidden');
    });
    this.refresh();
  }

  set(key, value) {
    this.state[key] = value;
    this.onChange(key, value);
    this.refresh();
  }

  refresh() {
    const s = this.state;
    this.el.querySelectorAll('[data-group]').forEach((g) => {
      g.querySelectorAll('button').forEach((b) => {
        const raw = b.dataset.v;
        b.classList.toggle('on', (isNaN(+raw) ? raw : +raw) === s[g.dataset.group]);
      });
    });
    this.el.querySelectorAll('[data-t]').forEach((b) => b.classList.toggle('on', !!s[b.dataset.t]));
    this.el.querySelectorAll('[data-o]').forEach((o) => (o.textContent = (+s[o.dataset.o]).toFixed(2)));
    this.el.querySelectorAll('[data-show]').forEach((n) => (n.style.display = s.mode === n.dataset.show ? '' : 'none'));
  }

  setLive(text) {
    this.live.textContent = text;
  }
}
