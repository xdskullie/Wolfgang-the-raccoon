// Measured from the clips inside raccoon-base.glb (see tools/analyze-gait.mjs).
// These numbers let us play the clips at exactly the speed the raccoon is
// moving over the floor, so the paws plant instead of sliding.
//
//   clip   duration  stride   duty   native ground speed  touchdown phase (left front)
//   Walk   1.50 s    0.068 m  0.65   0.070 m/s             0.477
//   Run    0.55 s    0.170 m  0.47   0.656 m/s             0.302
//   Idle   6.00 s    (stationary)

export const GAIT = {
  walk: {
    clip: 'Walk',
    duration: 1.5,
    nativeSpeed: 0.07,
    phaseOffset: 0.477, // shift so phase 0 = left front paw touches down
    minScale: 0.55,
    maxScale: 3.4,
  },
  run: {
    clip: 'Run',
    duration: 0.55,
    nativeSpeed: 0.656,
    phaseOffset: 0.302,
    minScale: 0.6,
    maxScale: 1.45,
  },
  idle: { clip: 'Idle' },

  // Speed band (m/s) where walk cross-fades into run.
  walkToRunStart: 0.2,
  walkToRunEnd: 0.42,
  // Below this the raccoon counts as standing still.
  standStill: 0.012,
};

// Names of the 20 animatable parts listed in the brief, plus the extra rig
// joints the GLB contains (Hips, Spine, Chest, feet, TailTip).
export const PART_NAMES = [
  'Hips', 'Spine', 'Chest', 'Neck', 'Head', 'Jaw', 'LeftEar', 'RightEar',
  'Tail', 'Tail1', 'Tail2', 'TailTip',
  'LeftFrontUpLeg', 'LeftFrontElbow', 'LeftFrontLeg', 'LeftFrontFoot',
  'RightFrontUpLeg', 'RightFrontElbow', 'RightFrontLeg', 'RightFrontFoot',
  'LeftHindUpLeg', 'LeftHindLeg', 'LeftHindHock', 'LeftHindFoot',
  'RightHindUpLeg', 'RightHindLeg', 'RightHindHock', 'RightHindFoot',
];
