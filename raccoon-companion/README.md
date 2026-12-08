# Wolfgang – raccoon companion

An interactive 3D raccoon called **Wolfgang** living in an empty white room with one cardboard
box. Three.js, low-poly and retro-pixelated, using the Polyfork `raccoon-base.glb` model.

All four stages of the brief are done:
1. **Model and movement:** stride-matched gait, procedural head, tail and ears, and 3D cursor
   play (standing on hind legs, reaching, biting).
2. **Room, box and camera:** two fixed cameras, 1 Corner and 2 Sleep. They look around and zoom
   the lens, but never move.
3. **Moods and energy:** five moods, poking, box and camera visits, sleeping in the box.
4. **Polish:** the retro tool panel, generated sounds with mute, and camera modes.

**Website-ready:** page title and description, share image (`public/og-image.png`), pixel-art
favicon, a self-hosted pixel font (no Google Fonts), touch controls, a loading screen, the model
credit, and an automatic quality fallback.

Current settings: pixel size 2. The camera modes are 1 Corner and 2 Sleep (fixed positions). The panel says
WOLFGANG and has ENERGY (blue) and JOLLY (yellow) meters, and the buttons JOLLIFY · ENERGISE ·
EXHAUST. The controls bar at the bottom stays until it's closed with its ×.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # static site in dist/ (loads models/raccoon-base.glb)
npm run build:embed  # single-bundle preview with the model inlined, for hosts that can't serve .glb
```

The model is loaded locally from `public/models/raccoon-base.glb`.
Model: [Polyfork – Raccoon (low-poly)](https://polyfork.dev/asset/raccoon-base). Free for
commercial use; the mesh files are CC BY 4.0, so redistributing the model file
itself requires crediting Polyfork.

## Deploying (GitHub → Vercel)

1. Push this folder to a GitHub repository. `.gitignore` keeps out `node_modules/` and the builds.
2. On vercel.com, **Add New → Project**, pick the repository, and keep the suggested settings:
   framework *Vite*, build command `npm run build`, output folder `dist`.
3. Every push to GitHub redeploys the site automatically.

After the first deploy, put the full address into the two `og:image` / `twitter:image` tags in
`index.html` (e.g. `https://wolfgang.vercel.app/og-image.png`). Some link-preview services
only accept absolute image URLs.

## Website details

- **Title / description:** "Wolfgang · serving his forever crime in the whitespace" (`index.html`),
  with Open Graph and Twitter tags for link previews.
- **Icons:** pixel-art Wolfgang drawn by `tools/make-icons.py` → `public/favicon.svg`,
  `favicon-32.png`, `apple-touch-icon.png`; the loading screen uses the same art
  (`src/ui/pixelRaccoon.js`).
- **Share image:** `public/og-image.png` (1200 × 630), rendered from the scene with a title card.
- **Font:** Press Start 2P bundled from `@fontsource/press-start-2p` and served with the site.
  The page makes no requests to Google (GDPR-friendly).
- **Touch screens** (`src/input/TouchControls.js`):
  - drag one finger = play target
  - quick tap on Wolfgang = poke
  - two fingers = look around, pinch = lens zoom (the camera never moves)

  The controls bar shows touch instructions plus "best with mouse and keyboard". Browser zoom is
  disabled so pinch zooms the camera.
- **Loading screen:** pixel Wolfgang with blinking dots; fades out when the model is ready.
- **Model credit:** "Raccoon model by Polyfork" (linked) in the panel footer.
- **Auto quality:** if the frame rate stays under ~32 fps it switches to px 3; under ~26 fps it
  also uses a smaller shadow map. It only ever steps down.

## Controls

| Input | Action |
|---|---|
| Hold right mouse + drag | Look around: the camera turns where it stands (left/right/up/down). The play target is paused while held |
| Mouse wheel | Lens zoom: up = zoom in (narrower field of view), down = zoom out. Never moves the camera or the play target |
| Move the mouse on the floor | Raccoon chases it; swipes at it when it wiggles close |
| Move the mouse up over the raccoon | Target lifts into the air: it looks up, stands, paws at it, snaps when it's at its face |
| Point at the box / a wall | Target sits on the box / on the floor at the foot of the wall |
| 1 / 2 (or the panel buttons) | Camera: **1 Corner** (default) · **2 Sleep**. Selecting a mode, including the one already active, restores its default view |
| Left-click the raccoon | Poke it |
| Touch | One finger plays, tap pokes, two fingers look around, pinch zooms the lens |
| H | Open / close the tool panel |
| M (or the speaker icon) | Sound on / off (remembered) |

## Cameras

There are exactly two cameras (`src/camera/CameraDirector.js`, constants in `src/world/layout.js`):

| Mode | Key | Position (never changes) | Default view |
|---|---|---|---|
| **1 Corner View** | 1 | (1.65, 0.69, 1.65) | looking at the middle of the room, FOV 60° |
| **2 Sleep View** | 2 | (−0.17, 1.40, 0.34) | looking down into the box, FOV 60° |

- **The position is fixed.** Within a mode the camera's XYZ is only ever *assigned* the mode's
  constants. Looking around and zooming change rotation and field of view only. No orbiting,
  no dolly zoom, no free flying.
- **Look around:** right-drag (or two fingers on a touch screen) changes yaw and pitch around the
  camera's own position. Horizontal is inverted (drag left = look right, like dragging the
  scene); drag up/down looks up/down. Pitch is
  limited to −77°…+69°, so it never flips. It turns a little slower when zoomed in, so it
  stays controllable. Damped, so drags glide.
- **Lens zoom:** the mouse wheel (or a pinch) changes the field of view, from 20° (zoomed in) to
  75° (zoomed out). Damped, so zoom glides.
- **Every activation restores the defaults.** Selecting a mode (key 1/2 or the panel button),
  including the active one, restores its default rotation and FOV; adjustments aren't remembered.
- **Transitions:** on a mode change the camera's position switches to the new mode's exact
  coordinates at once (never interpolated). Rotation and FOV ease to the defaults over 0.7 s
  (ease-in-out cubic). A right-drag or wheel during a reset takes over smoothly from where it is.
- **No effect on play:** the play target is re-cast only when the mouse moves. While right-dragging
  it's frozen and the browser menu is blocked. Zooming never moves it. Left-click poking is
  unchanged.
- **The camera doesn't follow Wolfgang.** It shows the mode's default view until you look around;
  if he leaves the frame, right-drag to find him.

Verified in the browser: a per-frame log of the camera's XYZ through dragging, zooming, resets,
mode switches and touch gestures (about 2,000 frames). Every frame matched the active mode's
constants exactly.

Add **`#dev`** to the page address for the full test panel. It has the modes (**Live** = everything, the default / play only / wander / walk circle / run circle / in-place
gait), the scripted 3D scenarios (look up, stand & reach, too high, face, side to side, snatch
away), excitement, slow motion, pixel size, the gray tint, the procedural layer (on/off), a
skeleton view, and the target marker.

## What the model contains (inspected)

- 1 skinned mesh, 2,716 triangles, vertex colours, no textures. Faces +Z, left = +X,
  origin on the ground at body centre. Roughly 0.19 × 0.33 × 0.56 m.
- 28 joints: Hips, Spine, Chest, Neck, Head, Jaw, Left/RightEar, Tail, Tail1, Tail2,
  TailTip, and per leg UpLeg / Elbow or Leg / Leg or Hock / Foot. All 20 parts named in the
  brief are present. Rest rotations are identity.
- Clips: **Idle** (6 s), **Walk** (1.5 s), **Run** (0.55 s), all in place.

Measured gait (`npm run analyze-gait`):

| Clip | Stride | Duty | Native speed | Left-front touchdown |
|---|---|---|---|---|
| Walk | 0.068 m | 0.65 | 0.070 m/s | phase 0.477 |
| Run | 0.170 m | 0.47 | 0.656 m/s | phase 0.302 |

## Stage 4: tool panel and sounds

- **Tool panel** (`ui/RetroPanel.js`): a small retro game menu (pixel font *Press Start 2P*,
  boxy buttons with hard shadows) in the top-left, open from the start. When closed it's a
  "WOLFGANG" tab; click it or press H. It shows the mood and what the raccoon is doing, block meters for energy and
  JOLLY (excitement), the camera buttons (1 Corner · 2 Sleep) and Exhaust / Energise /
  Jollify.
  It's open when the page loads. The 3D cursor markers are hidden.
- **Sounds** (`audio/SoundFX.js`), generated in the browser with Web Audio (no sound files):
  - paw steps in time with the gait (four per stride, softer when walking)
  - sniffs in little pairs
  - chitters
  - a happy chirp when it starts playing or stands up to reach
  - a squeak when startled
  - a jaw snap
  - a breathy yawn
  - a whoosh on take-off; a landing thud (deeper on the cardboard)
  - tired sighs
  - slow sleeping breaths

  It's all quiet and slightly low-passed. Volume falls off with distance from the camera, and
  sounds are panned left/right. The speaker button (top-right) or M mutes; the choice is
  remembered. Audio starts after the first click or key press (a browser rule).
- **`#dev`:** the full Stage 1–3 test panel (poses, scenarios, gait tests, target markers,
  slow motion, pixel size).

## Stage 3: moods, energy, poking, the box

`Brain.js` is a mood state machine on top of the movement and animation layers. Inside each mood an
*activity* does the work, so only one thing happens at a time and hand-overs are explicit (it
stands back up before it runs, and hops out of the box before it chases).

| Mood | Entered when | Activities |
|---|---|---|
| curious | calm, rested, nothing happening | look about (sitting or standing, head tilts) · wander · **box visit** (sniff the side, paws on the rim to peek in, sometimes hop in) · **camera visit** (walks over, sniffs, tilts its head, stands up to look if you're high) · notices a moving cursor → freezes and stares → creeps closer → playful |
| playful | excitement high and cursor moving nearby | the Stage 1 cursor play (chase, stand, paw, bite) + happy hops and chitters; loses interest after ~7 s of a still cursor |
| tired | energy < 0.2 | sits down for a moment, yawns, walks slowly to a rest spot: usually **into the box**, otherwise a free spot on the floor |
| resting | reached its rest spot | lies down (eyes heavy, glancing about) → dozes off: eyes closed, curled up, tail round, slow deep breathing, dreamy ear twitches → wakes when rested: eyes open, yawn, stretch (play-bow) |
| startled | a poke | flinch hop · skitter away · spin · play-bow + chitter ("play with me!"). Never the same twice in a row; spin and bow get likelier with repeated pokes. Poked while asleep → wakes with a start; poked in the box → jumps, then hops out to play |

- **Energy** (hidden): drains slowly when awake, faster when running, standing and biting, and with
  every poke (1% for a single poke, rising to 3% each in a rapid flurry, so only a long poking
  spree wears it out); refills when resting, fastest when asleep. Low energy shows as slower movement, drooping ears and tail,
  the head carried lower, heavy-lidded slow blinks, yawns, standing up for less long, and finally
  going to bed. Poked awake, it gets a short groggy burst of play, then goes back to bed.
- **Excitement** (hidden): a moving cursor nearby and pokes raise it; it settles back towards a
  baseline. Shown by tail wag speed and size, and by ear perk.
- **The box:** it lines up at a short end, crouches and jumps over the wall (42 cm arc), landing on
  the box floor. Inside it peeks over the rim with both paws on the edge, sits low, or curls up to
  sleep. It jumps out over the far end (or the near one if that's blocked by a wall).
- **New poses**, tuned numerically on the mesh (`tools/tune-postures.mjs`, `tools/check-postures.mjs`):
  sit, lie (sphinx), crouch, play-bow; plus jump (crouch, flight with legs tucked, landing squash),
  yawn, chitter, startle (ears flat, tail up, eyes wide), sniffing, and sleep curl. Hind paws stay
  flat and planted, front paws are placed on the floor by IK, and the belly and tail stay above the
  floor in every posture.
- **Eyes:** blinking, slow sleepy blinks, and closed when asleep. The model has no eyelids, so the
  eye is recoloured from the top down to the surrounding fur (240 vertices).
- **Poking:** left-click is tested against capsules along the bones, so it hits wherever the
  raccoon is and whatever pose it's in.
- **No status display in the world itself:** mood and energy only show in the optional tool panel
  (H), which has JOLLIFY / ENERGISE / EXHAUST buttons. ENERGISE also snaps a tired or sleeping
  Wolfgang awake.

Verified headless: `npm run brain` (10 simulated minutes with a scripted visitor who plays, goes
still, pokes and leaves) cycles through all five moods, hops in and out of the box several times,
sleeps and wakes. No box, wall or floor penetration, no stuck activity, no NaNs. The Stage 1 and 2
checks still pass.

## Stage 2: room, box and camera

- **Room:** 3.6 × 3.6 m, 2.4 m high (set in `src/world/layout.js`), completely white. No furniture, no decoration. Edges and corners
  are softly darkened in vertex colours (a cheap ambient-occlusion stand-in), so the space reads
  as a room, not a white screen. Hemisphere and ambient fill, plus one shadow-casting light with a
  deliberately low-res 1024² shadow map.
- **Cardboard box:** the only object. 64 × 48 × 30 cm, big enough for the raccoon to curl up in
  later. Built from low-poly pieces: thin walls, a darker inside, four flaps flopped open at
  uneven angles, and a strip of old tape. Vertex colours, flat shading.
- **Camera:** see *Cameras* below.
- **Raccoon in the room (`Locomotion`):**
  - Its body is two circles along its length, kept inside the walls and out of the box.
  - If the box is in the way, it takes the shortest path round it (a tiny visibility graph over
    the box's padded corners).
  - A target on or in the box becomes the nearest spot beside the box. It walks there, stops and
    faces the box.
  - Pressing into a wall makes it slow down rather than walk on the spot.
- **Wander mode:** it picks free spots, ambles or trots over, pauses and looks around, and now and
  then goes over to inspect the box. Stage 3's Curious state builds on this.
- **Cursor:** besides the floor and the air above the raccoon, the cursor can rest on the box. If you
  point at a wall or the ceiling, the target is the floor at the foot of that spot. It's re-cast
  only when the mouse moves, and never while right-dragging.

Verified headless (`npm run nav`): 3 minutes of random targets (open floor, behind the box, inside
the box, past the walls) and 3 minutes of wandering. No box or wall penetration, and in those
runs every target was reached with stalls under 0.2 s (one rare long stall seen later; see *Next*).
The Stage 1 play checks (`npm run sim`, `npm run stress`) still pass.

## 3D cursor

A screen point has no depth, so `CursorTarget` tests the mouse ray against the floor **and** a
vertical *play plane* through the raccoon's head, facing the camera. If the ray reaches that
plane above the floor, within 60 cm of the raccoon and before it reaches the floor, the target is
in the air there. Otherwise it is on the floor. Moving the cursor up over the raccoon lifts the
target; moving it well away puts it back on the floor to chase. The target is re-cast only when
the mouse moves, and is frozen while the right button is held, so camera moves are never read as
play.

## Cursor play (PlayController)

A small state machine (this becomes the Playful branch of the Stage 3 mood FSM):

| State | When | What it does |
|---|---|---|
| chase | target on the floor, or in the air but out of range | runs/walks to it; floor paw swipe |
| watch | under an air target | stops, turns to it, looks up; after 0.25–0.7 s decides whether to stand. It stands quickly above 38 cm, only after watching a while at 30–38 cm, and only sometimes when the target is out of reach |
| rear | standing on hind legs | paws at the target; comes down when bored (3.5–7 s), when the target drops or leaves, or when it's snatched away fast |
| bite *(overlay)* | cursor within ~9 cm of the muzzle and not above it | open, snap, small chomp, sometimes a head shake; 1.2–2.6 s pause (sometimes 3–4.5 s); while standing, paws usually win |

While standing, the paws switch between **beg** (ready in front of the chest), **track** (both paws
follow the cursor), **alt** (alternating swipes), and **grab** (two-pawed clap). Which one is picked
depends on whether the cursor is moving and whether it's reachable. Over-reaching or reaching
sideways adds wobble. It can't run off until it's back on all fours.

## Architecture

```
src/
  raccoon/
    gaitData.js         measured clip constants
    RaccoonModel.js     load GLB, retro material, colour tint, part lookup   ← asset only
    poses.js            tuned key poses (standing, swipe) + rig constants
    RaccoonAnimator.js  clip blending + procedural layers                     ← takes numbers
    Locomotion.js       steering: accel, turn rate, arrival, bounds, face-only ← takes a target
    PlayController.js   cursor-play state machine (chase/watch/rear/bite)     ← takes a 3D target
  input/CursorTarget.js mouse → 3D target (floor or play plane), paused during right-drag
  scene/RetroRenderer.js low-res render, nearest-neighbour upscale
  world/layout.js       room size, box position, start positions
  scene/Room.js         white room, lights, box placement, target markers
  scene/CardboardBox.js low-poly open box
  camera/CameraDirector.js  two fixed cameras: yaw/pitch look + FOV lens zoom, resets (constants in world/layout.js)
  world/Obstacle.js     oriented box footprint: collision + path tests
  raccoon/Wander.js     potter about the room
  raccoon/Brain.js      mood state machine, energy, excitement, box & camera visits, pokes
  input/poke.js         left-click / tap hit test against bone capsules
  input/TouchControls.js  touch: finger play, two-finger look, pinch lens zoom
  ui/pixelRaccoon.js    pixel-art Wolfgang (generated by tools/make-icons.py)
  embed/                model inlining switch for the hosted preview build
  ui/hint.js            controls bar with a close ×
  ui/RetroPanel.js      the tool panel + speaker button
  audio/SoundFX.js      generated sound effects
  ui/TestPanel.js       full debug panel (only with #dev)
  ui/ScenarioCursor.js  scripted 3D targets for testing
tools/
  analyze-gait.mjs   stride / phase measurement      tune-rear.mjs   standing-pose search
  check-rear.mjs     planted paws, tail, reach error  sim-scenarios.mjs / stress.mjs  behaviour checks
  tune-postures.mjs / check-postures.mjs  sit, lie, crouch, bow   nav-test.mjs  navigation
  sim-brain.mjs      10-minute mood run              poke-test.mjs   poke energy cost
src/main.js          wires it together
```

The animator is driven only by plain values (`speed, angVel, lookAt, excitement, rear, stretch,
sway, reachPoint, reachL, reachR`) plus `triggerSwipe()`, `triggerBite()` and `addWobble()`, so the
behaviour layer never touches bones.

### Animation approach

- **Base layer:** the GLB's own clips. Walk and Run share one gait phase aligned
  on the left-front touchdown and are time-scaled to the real ground speed, so paws
  stay planted. Walk fades into Run between 0.20 and 0.42 m/s, and Idle fades in
  below about 0.02 m/s. When turning on the spot, the legs keep stepping.
- **Procedural layers**, applied in a fixed order each frame, each owning its own joints:
  1. **Rear:** Hips/Spine/Chest and the hind legs are blended towards a standing pose (spring
     with a slight settle). Two numerically tuned poses: crouched (hips 15 cm) and stretched
     (hips 18 cm). In both the hind paws stay flat, heels down and knees forward. There's
     breathing in the chest.
  2. **Balance:** a wobble spring on the hips, the upper body turning towards the target (about
     the true vertical), banking into turns on all fours, and the three-segment tail. The tail
     wags; when standing it lifts at the base and lies back along the floor as a prop, swinging
     against the wobble.
  3. **Feet pin:** the model is shifted so the hind paws stay where they stood. When turning
     while upright, it pivots on the hind paws.
  4. **Front paws:** while standing, an analytic two-bone IK per paw blends between the ready
     (begging) spot and the reach point; paws droop when ready and extend when reaching. On all
     fours: the floor swipe.
  5. **Head:** neck and head are aimed in the raccoon's own space, so looking works whether the
     body is level or upright (up to ~70° up when standing). There's a small curious tilt.
  6. **Jaw:** open, snap and chomp on the Jaw joint (408 skinned vertices), with a small
     horizontal lunge.
- The layers restore the clip pose before each mixer update. Three.js skips rewriting joints
  whose clip value hasn't changed, so otherwise the offsets would pile up.

### Verified (headless, real animator + controller)

`npm run sim` and `npm run stress` (3 min of random floor/face/reach/high/snatch play):
- no NaNs or stuck poses
- hind paws within ±1 cm of the floor while standing
- no running while upright
- tail stays above the floor
- paws land on reachable targets (within the 2 cm per-paw offset); maximum reach is about 53 cm

## Next

- **Deploy:** GitHub → Vercel (see above).
- **Known rare case (movement, not camera):** in one of nine random navigation test runs, a
  random target held Wolfgang up for ~36 s; it didn't recur in the other eight runs.
- **Upgrade the tool menu** (planned).
- **Tuning from play-testing:** timing, how often it does things, sound levels.
