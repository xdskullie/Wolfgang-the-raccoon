// Room and prop layout in one place (metres). Everything that needs the
// room's size or the box's position reads it from here.

export const ROOM = { width: 3.6, depth: 3.6, height: 2.4 };

// Back-left area, turned a little. Leaves ~65–80 cm between the box and the
// walls so the raccoon can walk round behind it without getting wedged.
export const BOX = { x: -0.75, z: -0.65, rot: 0.38, w: 0.64, d: 0.48, h: 0.3 };

// Where things start.
export const START = {
  raccoon: { x: 0.3, z: 0.3, heading: 0.5 },
  camera: { pos: [0.95, 0.75, 1.45], lookAt: [0.25, 0.15, 0.3] },
};

// Fixed camera spots (camera modes 2 and 3). They stay put and turn to keep
// the raccoon in view.
export const CAMERAS = {
  general: [1.65, 0.69, 1.65],
  sleep: [-0.17, 1.4, 0.34],
};
