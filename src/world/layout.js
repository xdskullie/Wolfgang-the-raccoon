// Room and prop layout in one place (metres). Everything that needs the
// room's size or the box's position reads it from here.

export const ROOM = { width: 3.6, depth: 3.6, height: 2.4 };

// Back-left area, turned a little. Leaves ~65–80 cm between the box and the
// walls so the raccoon can walk round behind it without getting wedged.
export const BOX = { x: -0.75, z: -0.65, rot: 0.38, w: 0.64, d: 0.48, h: 0.3 };

// Where things start.
export const START = {
  raccoon: { x: 0.3, z: 0.3, heading: 0.5 },
};

// The two fixed cameras. `position` never changes; `lookAt` and `fov` are the
// default view the mode returns to every time it's selected (key 1 / 2).
export const CAMERAS = Object.freeze({
  corner: Object.freeze({ position: [1.65, 0.69, 1.65], lookAt: [0, 0.15, 0], fov: 60 }), // 1 Corner View
  sleep: Object.freeze({ position: [-0.17, 1.4, 0.34], lookAt: [-0.75, 0.05, -0.65], fov: 60 }), // 2 Sleep View
});
