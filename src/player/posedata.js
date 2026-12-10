// The poses a look can hold: the Closet app's avatar (ui/phone/lookctl.js) and the camera mode's avatar.
// Pure data, so peers and tools can read it.

export const POSES = { idle: 'Idle', walk: 'Walk', run: 'Run', sit: 'Sit', hero: 'Hero', relaxed: 'Relax', crossed: 'Cross', wave: 'Wave' };

/** Each pose as the avatar animation it plays: mode (as peers receive it), speed and the stance whose keys go on top. */
export const GAIT = {
  idle: ['idle', 0],
  walk: ['walk', 1.4],
  run: ['walk', 5.5],
  sit: ['sit', 0],
  hero: ['idle', 0, 'hero'],
  relaxed: ['stance', 0, 'relaxed'],
  crossed: ['stance', 0, 'crossed'],
  wave: ['idle', 0],
  ready: ['ready', 0],
  floor: ['floorSit', 0],
};

/** Pose keys laid over the idle animation: fists on hips, feet apart, chin up. */
export const HERO = { spX: -0.06, chX: -0.08, hdX: -0.12, hdY: 0.15, thX0: 0.02, thX1: 0.02, thZ0: -0.16, thZ1: 0.16, kn0: 0.04, kn1: 0.04, ft0: -0.06, ft1: -0.06, shX0: 0, shX1: 0, shY0: 0, shY1: 0, shZ0: -0.75, shZ1: 0.75, elX0: 0, elX1: 0, elZ0: 1.6, elZ1: -1.6, haX0: 0, haX1: 0 };

/** Weight on one leg, the other knee soft, head turned off the shoulders. */
const RELAXED = { hipRoll: 0.07, spZ: -0.06, chY: 0.12, hdY: -0.22, hdZ: 0.05, thZ0: -0.05, thZ1: 0.12, thX1: -0.16, kn1: 0.32, ft1: -0.12, shZ0: -0.13, shZ1: 0.16, elX0: -0.3, elX1: -0.18, elZ0: 0.2, elZ1: -0.1 };

/** Arms folded across the chest, feet a little apart. */
const CROSSED = { spX: -0.04, hdY: 0.2, hipRoll: -0.05, thZ0: -0.1, thZ1: 0.08, shX0: -0.55, shX1: -0.55, shZ0: 0.2, shZ1: -0.2, shY0: 0.7, shY1: -0.7, elX0: -1.75, elX1: -1.6, elZ0: 0, elZ1: 0 };

/** The standing stances by id: pose keys laid over the idle animation (player/avatar.js animate, o.stance). */
export const STANCE = { hero: HERO, relaxed: RELAXED, crossed: CROSSED };

/** The movement state's pose byte for the hero keys (0 to 2 are standing, crouched and sliding). */
export const HERO_BYTE = 3;

/**
 * The pose byte each stance is sent with. The byte has two bits on the wire. Hero rides the idle mode; the others ride
 * the 'stance' mode with a byte a client from before that mode still draws sensibly: it reads the mode as idle, so 0 is
 * plain standing and 3 the hero keys.
 */
export const STANCE_BYTE = { hero: HERO_BYTE, relaxed: 0, crossed: 3 };

/** The sit mode's pose byte for sitting on the ground (the floor-sit emote); 1 is a bench and 0 any other seat. */
export const FLOOR_BYTE = 2;

/** The pose bytes for a wall-run with the wall on the right and on the left (two bits on the wire, so both stay under 4). */
export const WALL_BYTE = { right: 0, left: 1 };

/**
 * What a received movement state's mode and pose byte mean for the body: the stance to lay over the idle, the wall's
 * side in a wall-run (1 right, -1 left, 0 none), and whether it is crouched or sliding. Seats and study read the byte
 * their own way (net/players.js).
 */
export function peerPose(mode, pose) {
  const afoot = mode !== 'sit' && mode !== 'study' && mode !== 'wallrun' && mode !== 'stance';
  return {
    stance: mode === 'stance' ? (pose === STANCE_BYTE.crossed ? 'crossed' : 'relaxed') : mode !== 'study' && pose === HERO_BYTE ? 'hero' : null,
    wall: mode === 'wallrun' ? (pose === WALL_BYTE.left ? -1 : 1) : 0,
    crouch: afoot && (pose === 1 || pose === 2),
    slide: afoot && pose === 2,
  };
}
