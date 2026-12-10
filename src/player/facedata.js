// The face an avatar wears: where the brows and mouth sit on the head (body space, metres), how a blink runs, and the
// expression each body state shows. Pure data: player/look.js builds the parts and player/avatar.js moves their bones.

export const FACE = {
  ink: '#18181c',
  /** The eyes' pivot (the bone a blink squashes). */
  eyes: [0, 1.692, 0.134],
  /** One brow: a bar over each eye, mirrored in x. */
  brow: { at: [0.05, 1.736, 0.131], w: 0.042, h: 0.011, d: 0.02 },
  /** The mouth: an arc that opens upward, its lowest point at `at`; the bone's y scale flattens it. */
  mouth: { at: [0, 1.616, 0.134], r: 0.036, tube: 0.0055, arc: 1.5, flat: 1.6 },
};

/** A blink: how long the lids stay shut (seconds), the two periods whose beats close them, and the y scale when shut. */
export const BLINK = { shut: 0.12, every: [4.7, 7.3], scale: 0.12 };

/**
 * Expressions: smile (0 flat line to 1 full arc), up (brows raised, -1 to 1), tilt (brows' inner ends down, radians;
 * negative lifts them), shut (eyes closed, 0 or 1). `rest` is the face at ease; the others ease in over it.
 */
export const EXPRESSION = {
  rest: { smile: 0.45, up: 0, tilt: 0, shut: 0 },
  wave: { smile: 1, up: 0.6, tilt: 0, shut: 0 },
  cheer: { smile: 1, up: 1, tilt: 0, shut: 0 },
  hero: { smile: 0.7, up: 0, tilt: 0.22, shut: 0 },
  relaxed: { smile: 0.75, up: 0.25, tilt: 0, shut: 0 },
  crossed: { smile: 0.08, up: -0.3, tilt: 0.32, shut: 0 },
  fall: { smile: 0, up: 1, tilt: -0.3, shut: 0 },
  doze: { smile: 0.15, up: -0.2, tilt: 0, shut: 1 },
};

/** How far a raised brow travels (metres), the mouth's y scale at smile 0, and how fast a face eases (per second). */
export const FACE_MOVE = { up: 0.011, flat: 0.06, ease: 9 };
