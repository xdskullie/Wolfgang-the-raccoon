/**
 * The controls bar at the bottom of the screen (at the top on touch screens).
 * It stays until you close it with its × (it comes back on the next visit).
 */
export function showControlsHint({ touch = false } = {}) {
  const el = document.createElement('div');
  el.id = 'hint';
  el.className = 'retro-hint';
  const text = document.createElement('span');
  text.textContent = touch
    ? 'DRAG A FINGER TO PLAY · TAP HIM TO POKE · TWO FINGERS TO LOOK · PINCH TO ZOOM · ' +
      'TIP: BEST WITH MOUSE AND KEYBOARD'
    : 'RIGHT-DRAG LOOK · SCROLL ZOOM · 1 / 2 CAMERA · MOVE THE MOUSE TO PLAY · CLICK TO POKE';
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
