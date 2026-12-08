// Procedural key poses, tuned numerically against raccoon-base.glb's rig
// (tools/tune-rear.mjs). Angles are local X rotations in radians; the rig's
// rest rotations are identity, so these are absolute joint angles.
// Negative X on Hips/Spine/Chest raises the front of the body.

// Standing up on the hind legs. CROUCH = relaxed sit-up (hips 15 cm, head
// pivot ~35 cm); STRETCH = reaching up high (hips 18 cm, head ~38 cm).
// Both keep the hind paws flat, heels down and knees forward of the hips.
export const REAR = {
  crouch: {
    body: [-0.7, -0.3, -0.25], // Hips, Spine, Chest
    hind: [0.622, 0.532, -1.261], // HindUpLeg, HindLeg (stifle), HindHock
  },
  stretch: {
    body: [-0.85, -0.38, -0.32],
    hind: [0.968, -0.007, -0.869],
  },
};

// Other postures (tools/tune-postures.mjs, measured on the skinned mesh:
// hind paws flat, heels down, belly never below the floor). Front legs are
// placed by IK onto floor spots per posture (see RaccoonAnimator).
export const POSTURES = {
  // Sitting: bottom down (hips 10.5 cm), chest up ~45°, front legs straight.
  sit: { body: [-0.45, -0.22, -0.15], hind: [0.065, 1.247, -1.616] },
  // Lying on the belly: belly 4 mm off the floor, hind legs folded.
  lie: { body: [0.02, -0.2, -0.3], hind: [-0.58, 1.147, 0.846] },
  // Crouch: the squat before a jump and after landing (hips 14.5 cm).
  crouch: { body: [0.06, 0, 0], hind: [-0.563, 0.667, -0.918] },
  // Play-bow stretch: front down, bottom up (waking up / inviting play).
  bow: { body: [0.3, 0.1, 0.05], hind: [0.185, -0.767, -0.472] },
};

// Where the front paws go for each floor posture, in the raccoon's own
// space: z relative to the shoulder (or absolute for crouch), x per side.
export const FRONT_PAW_SPOTS = {
  sit: { dz: 0.02, x: 0.04 },
  lie: { dz: 0.1, x: 0.045 }, // far enough forward that the elbows stay above the floor
  crouch: { z: 0.132, x: 0.041 },
  bow: { dz: 0.17, x: 0.045 },
};

// Where the hind paws rest in the raccoon's own space (pinned while rearing).
export const HIND_FOOT_REST = { y: 0.007, z: -0.057 }; // idle-clip stance

// Muzzle tip relative to the Head joint (from the model's landmarks).
export const MUZZLE_OFFSET = [0, -0.023, 0.124];

// Front-leg limits for the paw IK (elbow is a hinge about local X;
// negative = flex, forearm swinging forward/up).
export const ELBOW_LIMITS = [-2.3, 1.05]; // straight arm ≈ +1.04 on this rig

// Floor-level swipe key poses: [upperLeg, elbow, wrist, chest].
export const SWIPE = {
  rest: [0, 0, 0, 0],
  raise: [-1.7, 0.6, 0.6, -0.28],
  strike: [-0.7, 0.55, 0.45, -0.05],
};
