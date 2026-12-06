/**
 * The controls bar at the bottom of the screen. It stays until you close it
 * with its × (it comes back on the next visit). Key labels follow the user's
 * keyboard layout where the browser can tell us (e.g. Z Q S D on AZERTY).
 */
export async function showControlsHint({ touch = false } = {}) {
  const codes = ['KeyW', 'KeyA', 'KeyS', 'KeyD'];
  let label = Object.fromEntries(codes.map((c) => [c, c.slice(3)]));
  try {
    const map = await navigator.keyboard?.getLayoutMap?.();
    if (map) for (const c of codes) if (map.get(c)) label[c] = map.get(c).toUpperCase();
  } catch {
    /* not supported – show QWERTY letters */
  }
  const el = document.createElement('div');
  el.id = 'hint';
  el.className = 'retro-hint';
  const text = document.createElement('span');
  text.textContent = touch
    ? 'DRAG A FINGER TO PLAY · TAP HIM TO POKE · TWO FINGERS TO LOOK · PINCH TO ZOOM · PAD TO MOVE · ' +
      'TIP: BEST WITH MOUSE AND KEYBOARD'
    : `${label.KeyW}${label.KeyA}${label.KeyS}${label.KeyD} MOVE · SCROLL ZOOM · RIGHT-DRAG LOOK · 1 2 3 CAMERA · ` +
      `MOVE THE MOUSE TO PLAY · CLICK TO POKE`;
  const close = document.createElement('button');
  close.className = 'hint-x';
  close.innerHTML = '&#215;';
  close.title = 'Close';
  close.setAttribute('aria-label', 'Close the controls bar');
  close.addEventListener('pointerdown', (e) => e.stopPropagation()); // not a poke
  close.addEventListener('click', () => el.remove());
  el.append(text, close);
  document.body.appendChild(el);
}
