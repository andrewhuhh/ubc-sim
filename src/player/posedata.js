// The poses a look can hold: the Closet app's avatar (ui/phone/lookctl.js) and the camera mode's avatar.
// Pure data, so peers and tools can read it.

export const POSES = { idle: 'Idle', walk: 'Walk', run: 'Run', sit: 'Sit', hero: 'Hero', wave: 'Wave' };

/** Each pose as the avatar animation it plays: mode, speed and whether the hero keys go on top. */
export const GAIT = {
  idle: ['idle', 0],
  walk: ['walk', 1.4],
  run: ['walk', 5.5],
  sit: ['sit', 0],
  hero: ['idle', 0, true],
  wave: ['idle', 0],
  ready: ['ready', 0],
  floor: ['floorSit', 0],
};

/** Pose keys laid over the idle animation: fists on hips, feet apart, chin up. */
export const HERO = { spX: -0.06, chX: -0.08, hdX: -0.12, hdY: 0.15, thX0: 0.02, thX1: 0.02, thZ0: -0.16, thZ1: 0.16, kn0: 0.04, kn1: 0.04, ft0: -0.06, ft1: -0.06, shX0: 0, shX1: 0, shY0: 0, shY1: 0, shZ0: -0.75, shZ1: 0.75, elX0: 0, elX1: 0, elZ0: 1.6, elZ1: -1.6, haX0: 0, haX1: 0 };

/** The movement state's pose byte for the hero keys (0 to 2 are standing, crouched and sliding). */
export const HERO_BYTE = 3;

/** The sit mode's pose byte for sitting on the ground (the floor-sit emote); 1 is a bench and 0 any other seat. */
export const FLOOR_BYTE = 2;

/** The pose bytes for a wall-run with the wall on the right and on the left. */
export const WALL_BYTE = { right: 4, left: 5 };
