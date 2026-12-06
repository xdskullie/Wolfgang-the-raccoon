import * as THREE from 'three';
import '@fontsource/press-start-2p/latin-400.css'; // pixel font, served with the site (no Google Fonts)
import { PIXEL_RACCOON_SVG } from './ui/pixelRaccoon.js';
import { TouchControls, isTouchDevice } from './input/TouchControls.js';
import { loadRaccoon, describeModel } from './raccoon/RaccoonModel.js';
import { RaccoonAnimator } from './raccoon/RaccoonAnimator.js';
import { Locomotion } from './raccoon/Locomotion.js';
import { PlayController } from './raccoon/PlayController.js';
import { Wander } from './raccoon/Wander.js';
import { Brain } from './raccoon/Brain.js';
import { setupPoking } from './input/poke.js';
import { CursorTarget } from './input/CursorTarget.js';
import { FlyCamera } from './camera/FlyCamera.js';
import { RetroRenderer } from './scene/RetroRenderer.js';
import { createRoom } from './scene/Room.js';
import { TestPanel } from './ui/TestPanel.js';
import { ScenarioCursor } from './ui/ScenarioCursor.js';
import { showControlsHint } from './ui/hint.js';
import { RetroPanel } from './ui/RetroPanel.js';
import { SoundFX } from './audio/SoundFX.js';
import { START, CAMERAS } from './world/layout.js';
import { CameraDirector } from './camera/CameraDirector.js';

// ── Raccoon companion ──────────────────────────────────────────────────────
// The normal page shows the room, the raccoon, the retro tool panel and the
// speaker button. Open the page with #dev on the address for the full test
// panel (poses, scenarios, gait tests, target markers).
const DEV = location.hash === '#dev';
const TOUCH = isTouchDevice();
if (TOUCH) document.body.classList.add('touch');
document.querySelector('#loading .load-art').innerHTML = PIXEL_RACCOON_SVG;

const MODEL_URL = `${import.meta.env.BASE_URL}models/raccoon-base.glb`;

const state = {
  mode: 'live',
  inPlaceSpeed: 0.15,
  excitement: 0.45,
  timeScale: 1,
  pixelSize: 2,
  tint: true,
  overlay: true,
  skeleton: false,
  showTarget: DEV,
  cam: 'free',
};

const retro = new RetroRenderer(document.getElementById('app'), { pixelSize: state.pixelSize });
const room = createRoom();
const { scene, marker, airMarker, airLine, boxObstacle, bounds } = room;

const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.02, 30);
retro.track(camera);
const fly = new FlyCamera(camera, retro.domElement, { bounds, obstacles: [boxObstacle] });
fly.setPose(new THREE.Vector3(...START.camera.pos), new THREE.Vector3(...START.camera.lookAt));

const camAim = new THREE.Vector3();
const director = new CameraDirector({
  camera,
  fly,
  dom: retro.domElement,
  spots: CAMERAS,
  getTarget: () => (model ? model.parts.Chest.getWorldPosition(camAim) : camAim.set(0, 0.15, 0)),
});
director.onChange = (mode) => {
  state.cam = mode;
  try {
    // (the panel may not exist yet while the model loads)
    if (DEV) panel.refresh();
    else panel.setCamera(mode);
  } catch {}
};

const walls = room.surfaces.children.filter((m) => m.name !== 'Floor');
const mouse = new CursorTarget(camera, retro.domElement, { props: [room.box], walls });
const scripted = new ScenarioCursor();

// Normal builds load the local file. The hosted preview (npm run build:embed)
// bundles the model into the JS because that host can't serve .glb files.
let modelSource = MODEL_URL;
if (import.meta.env.VITE_EMBED_MODEL === '1') {
  const { default: dataUrl } = await import('embedded-model');
  const bin = atob(dataUrl.slice(dataUrl.indexOf(',') + 1));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  modelSource = bytes.buffer;
}
const model = await loadRaccoon(modelSource);
const loadingEl = document.getElementById('loading');
loadingEl.classList.add('done'); // fade out, then remove
setTimeout(() => loadingEl.remove(), 600);

// The raccoon lives inside a holder so the GLB itself is never moved or
// re-oriented by game logic (easy to swap the asset later).
const raccoon = new THREE.Group();
raccoon.name = 'Raccoon';
raccoon.add(model.root);
scene.add(raccoon);

const animator = new RaccoonAnimator(model);
const loco = new Locomotion(raccoon, { bounds, obstacles: [boxObstacle] });
loco.position.set(START.raccoon.x, 0, START.raccoon.z);
loco.heading = START.raccoon.heading;
raccoon.rotation.y = loco.heading;
const play = new PlayController({ holder: raccoon, loco, animator });
const wander = new Wander({ loco, box: boxObstacle, bounds });
const brain = new Brain({ holder: raccoon, loco, animator, play, box: boxObstacle, bounds, camera });
setupPoking(retro.domElement, camera, model.parts, (point) => {
  if (state.mode === 'live') brain.poke(point);
});

const skeleton = new THREE.SkeletonHelper(model.root);
skeleton.visible = false;
scene.add(skeleton);

const sound = new SoundFX();
const doAction = (value) => {
  if (value === 'tire') brain.setEnergy(0.15);
  if (value === 'refill') {
    brain.setEnergy(1);
    // Wide awake again: stop heading to bed / wake up.
    if (brain.mood === 'tired') brain._setMood('curious');
    if (brain.mood === 'resting') brain._go('wake', { inBox: brain.inBox });
  }
  if (value === 'excite') brain.excitement = Math.min(1, brain.excitement + 0.5);
  if (value === 'swipeL') animator.triggerSwipe('Left');
  if (value === 'swipeR') animator.triggerSwipe('Right');
};
const panel = DEV
  ? new TestPanel(state, {
      modelInfo: describeModel(model),
      onChange(key, value) {
        if (key === 'pixelSize') retro.setPixelSize(value);
        if (key === 'cam') director.set(value);
        if (key === 'tint') model.setTint(value ? 0.25 : 0);
        if (key === 'overlay') animator.enabledOverlay = value;
        if (key === 'skeleton') skeleton.visible = value;
        if (key === 'mode') {
          if (String(value).startsWith('sc:')) scripted.start(value.slice(3), raccoon);
          play.enter('chase');
        }
        if (key === 'action') doAction(value);
      },
    })
  : new RetroPanel({ onCamera: (m) => director.set(m), onAction: doAction, sound });
if (!DEV) panel.setCamera(director.mode);
showControlsHint({ touch: TOUCH });
new TouchControls({ dom: retro.domElement, fly, director, cursor: mouse });

// ── Per-mode driving ───────────────────────────────────────────────────────
const tmp = new THREE.Vector3();
const headPos = new THREE.Vector3();
let target = mouse; // whichever cursor is active this frame
let poseTimer = 0;

function drive(dt) {
  const scenario = state.mode.startsWith('sc:');
  target = scenario ? scripted : mouse;
  const boost = (extra) => Math.min(1, state.excitement + extra + Math.min(0.3, loco.speed * 0.4));

  if (state.mode === 'live') {
    const out = brain.update(dt, mouse);
    animator.update(dt, { ...out, excitement: Math.min(1, out.excitement + (state.excitement - 0.45)) });
    return;
  }
  if (state.mode === 'play' || scenario) {
    const out = play.update(dt, target);
    animator.update(dt, { ...out, speed: loco.speed, angVel: loco.angVel, excitement: boost(out.excitement) });
    return;
  }
  if (state.mode.startsWith('pose:')) {
    // Pose test: hold a posture (or fire an action) in place.
    const k = state.mode.slice(5);
    loco.setTarget(null);
    loco.hold = false;
    loco.update(dt);
    const sleep = k === 'sleep';
    const posture = { sit: 'sit', lie: 'lie', sleep: 'lie', crouch: 'crouch', bow: 'bow' }[k] || 'stand';
    poseTimer -= dt;
    if (poseTimer <= 0) {
      if (k === 'jump') animator.triggerJump({ height: 0.16, flight: 0.34 });
      if (k === 'yawn') animator.triggerYawn();
      poseTimer = 2.2;
    }
    animator.update(dt, {
      speed: 0, angVel: 0, posture, excitement: sleep ? 0 : boost(0),
      lookAt: sleep ? raccoon.localToWorld(tmp.set(0.18, 0.0, 0.25)) : mouse.valid ? mouse.point : null,
      curl: sleep ? 1 : 0, eyes: sleep ? 0 : 1, breath: sleep ? 1.6 : 1, breathRate: sleep ? 1.5 : 2.4,
      earsDroop: sleep ? 1 : 0, sleepy: k === 'yawn' ? 0.6 : 0,
    });
    return;
  }
  if (state.mode === 'wander') {
    const out = wander.update(dt);
    animator.update(dt, { ...out, speed: loco.speed, angVel: loco.angVel, excitement: boost(out.excitement - 0.2) });
    return;
  }

  // Gait test modes.
  loco.hold = false;
  loco.turnScale = 1;
  let lookAt = null;
  if (state.mode === 'walk' || state.mode === 'run') {
    // Circle centred away from the box so the test lap stays clear of it.
    const C = { x: 0.35, z: 0.35 };
    const R = state.mode === 'walk' ? 0.55 : 0.8;
    loco.maxSpeed = state.mode === 'walk' ? 0.16 : 0.7;
    loco.cruise = true;
    loco.arriveRadius = 0.01;
    const a = Math.atan2(raccoon.position.x - C.x, raccoon.position.z - C.z) + (state.mode === 'walk' ? 0.55 : 0.55);
    tmp.set(C.x + Math.sin(a) * R, 0, C.z + Math.cos(a) * R);
    loco.setTarget(tmp);
    lookAt = tmp.clone().setY(0.05);
  } else {
    loco.cruise = false;
    loco.setTarget(null);
    if (mouse.valid) lookAt = mouse.point;
  }
  loco.update(dt);
  const inPlace = state.mode === 'inplace';
  animator.update(dt, {
    speed: inPlace ? state.inPlaceSpeed : loco.speed,
    angVel: inPlace ? 0 : loco.angVel,
    lookAt,
    excitement: boost(0),
  });
}

// ── Loop ───────────────────────────────────────────────────────────────────
const clock = new THREE.Clock();

// Automatic quality: if the frame rate stays low on a slower computer or
// phone, use chunkier pixels (px 3), then simpler shadows. Only ever steps down.
const perf = { t: 0, frames: 0, warm: 3, level: 0 };
function autoQuality(rawDt) {
  if (DEV) return;
  perf.t += rawDt;
  perf.frames++;
  if (perf.t < (perf.warm > 0 ? perf.warm : 2.5)) return;
  const fps = perf.frames / perf.t;
  if (perf.warm > 0) perf.warm = 0;
  else if (fps < 32 && perf.level === 0) {
    perf.level = 1;
    if (state.pixelSize < 3) retro.setPixelSize((state.pixelSize = 3));
  } else if (fps < 26 && perf.level === 1) {
    perf.level = 2;
    room.sun.shadow.mapSize.set(512, 512);
    room.sun.shadow.map?.dispose();
    room.sun.shadow.map = null;
  }
  perf.t = 0;
  perf.frames = 0;
}

function frame() {
  const rawDt = clock.getDelta();
  autoQuality(rawDt);
  const realDt = Math.min(rawDt, 1 / 20);
  const dt = realDt * state.timeScale;

  director.update(realDt);
  // The play plane goes through the raccoon's head.
  model.parts.Head.getWorldPosition(headPos);
  mouse.setAnchor(headPos, realDt);
  mouse.update(realDt);
  scripted.update(dt);
  drive(dt);
  sound.update(realDt, { animator, brain: state.mode === 'live' ? brain : null, holder: raccoon, camera });

  // Target markers (test aid; the final experience shows none).
  const usesTarget = state.mode === 'play' || state.mode === 'live' || state.mode.startsWith('sc:');
  const showT = state.showTarget && target.valid && usesTarget;
  marker.visible = showT;
  airMarker.visible = airLine.visible = showT && target.isAir;
  if (showT) {
    marker.position.set(target.point.x, 0.001, target.point.z);
    if (target.isAir) {
      airMarker.position.copy(target.point);
      airLine.position.set(target.point.x, 0, target.point.z);
      airLine.scale.y = Math.max(0.001, target.point.y);
    }
  }

  const d = play.debug;
  if (!DEV) {
    panel.update(brain, play);
    retro.render(scene, camera);
    requestAnimationFrame(frame);
    return;
  }
  panel.setLive(
    [
      `speed   ${(state.mode === 'inplace' ? state.inPlaceSpeed : loco.speed).toFixed(2)} m/s   turn ${loco.angVel.toFixed(2)} rad/s${loco.detouring ? '  (round box)' : ''}`,
      `weights idle ${animator.debug.idleW.toFixed(2)}  walk ${animator.debug.walkW.toFixed(2)}  run ${animator.debug.runW.toFixed(2)}`,
      state.mode === 'live'
        ? `mood    ${brain.mood} · ${brain.act.name}${brain.inBox ? ' (in box)' : ''}\nenergy  ${'█'.repeat(Math.round(brain.energy * 10)).padEnd(10, '·')} ${brain.energy.toFixed(2)}   excitement ${brain.excitement.toFixed(2)}`
        : '',
      usesTarget ? `play    ${play.state}${d.mode ? ' · ' + d.mode : ''}${animator.biting ? ' · bite' : ''}   upright ${animator.rearAmount.toFixed(2)}` : '',
      usesTarget && d.h !== undefined ? `target  ${d.air ? 'air' : 'floor'} h ${d.h.toFixed(2)}  dist ${d.hDist.toFixed(2)}  muzzle ${d.mDist.toFixed(2)}` : '',
      state.mode === 'wander' ? `wander  ${wander.phase}${wander.lookAtBox ? ' · box' : ''}` : '',
      `cursor  ${mouse.rightHeld ? 'paused (looking)' : mouse.valid ? 'tracking' : '—'}`,
      `camera  ${director.mode}  ${camera.position.toArray().map((v) => v.toFixed(2)).join(' ')}`,
    ].filter(Boolean).join('\n')
  );

  retro.render(scene, camera);
  requestAnimationFrame(frame);
}
frame();

// Handy for poking at things from the browser console.
window.raccoonDebug = { perf, model, animator, loco, play, wander, brain, director, sound, panel, mouse, scripted, state, camera, fly, scene, raccoon, room };
