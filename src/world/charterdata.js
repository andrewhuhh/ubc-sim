// Charter boats: sportfishers anchored offshore that players swim or row out to, walk around on and fish from. Pure
// data and maths, so the Worker checks a deck cast with the same answers the game gives (economy/actions.js) and
// tools/charter-check.mjs checks the anchorages against the sea in Node. Hull-local axes: +z to the bow, +x to the
// right of the hull's heading as vehicles.js lays seats out (world x = cx + lx·cos a + lz·sin a, z = cz − lx·sin a +
// lz·cos a), y up from the waterline.

/**
 * The hull: `L` m long and `W` wide, deck `deck` m above the waterline aft, rising `sheer` m to the bow from `rise`
 * of the length (the bow tapers from `taper`, as seascape.js draws its hulls). The cabin is a box from z `cabin[0]`
 * to `cabin[1]`, `cabin[2]` m to each side and `cabin[3]` m tall above the deck. The rail stands `rail` m above the
 * deck, `inset` m inside the hull's edge, open across the transom where |x| < `gate`. Behind the transom a swim
 * platform `swim` = [aft z, half-width, height] with a `step` up to the gate at `step` = [depth, height].
 */
export const CHARTER = { L: 13, W: 4.2, deck: 1.25, sheer: 0.36, rise: 0.7, taper: 0.6, cabin: [-0.8, 2.2, 1, 2.1], rail: 0.9, inset: 0.08, gate: 0.55, swim: [-7.25, 1.6, 0.45], step: [0.3, 0.85] };

/** A small boat left within MOOR m of a charter's hull stays tied up there instead of drifting home (player/driving.js DRIFT). */
export const MOOR = 20;

/** Marks a deck-local movement state: drive = [charter, DECK, ly, lx, lz, YAW + yaw + π] (player/aboard.js, net.js). */
export const DECK = -1;
export const YAW = 100;

/**
 * Each charter swings on its anchor: the hull's bow points at the anchor `rode` m ahead and its heading wanders
 * `amp` rad either side of the anchorage's over `period` s, heaving `heave` m and pitching and rolling `pitch` and
 * `roll` rad on their own slower swells. All of it is a function of the server's clock, so every player sees the same hull.
 * `range`: drawn within this many metres.
 */
export const SWING = { rode: 9, amp: 0.12, period: 74, heave: 0.07, bob: 5.3, pitch: 0.012, pitchT: 7.1, roll: 0.02, rollT: 6.2, range: 1500 };

/**
 * The anchorages: the hull's mean centre (x, z) and heading `a` in degrees, bow out to sea so the swim platform faces
 * the beach. Each lies 255 m+ from the coast over its whole deck and swing (tools/charter-check.mjs), past the
 * Deep-Sea Rod's line (roddata.js deep.off).
 */
export const ANCHORAGES = [
  { id: 'spanish', name: 'Spanish Banks charter', x: 1524.6, z: -2210.8, a: -172 },
  { id: 'fraser', name: 'Fraser charter', x: 281.6, z: 1906, a: -37 },
  { id: 'wreck', name: 'Wreck Beach charter', x: -1579.6, z: -120.3, a: -102 },
];

const TAU = Math.PI * 2, DEG = Math.PI / 180;

const edge = (u) => {
  const C = CHARTER, w = u > C.taper ? 1 - Math.pow((u - C.taper) / (1 - C.taper), 1.7) * 0.97 : u < 0.05 ? 0.9 : 1;
  return (C.W / 2) * w;
};
/** The deck's half-width at hull-local z (0 off the hull): the drawn hull's edge, straight between its 10 sections (seascape.js hull). */
export function halfWidth(lz) {
  const u = (lz / CHARTER.L + 0.5) * 10, k = Math.floor(u);
  if (u < 0 || u > 10) return 0;
  if (k >= 10) return edge(1);
  return edge(k / 10) + (edge((k + 1) / 10) - edge(k / 10)) * (u - k);
}

/** The deck's height above the waterline at hull-local z. */
export function deckAt(lz) {
  const C = CHARTER, u = lz / C.L + 0.5;
  return C.deck + Math.max(0, u - C.rise) * (C.sheer / (1 - C.rise));
}

/** Charter i's pose at server time t (s): { x, y (the waterline's height offset), z, a, pitch, roll }. */
export function charterPose(i, t, out = {}) {
  const A = ANCHORAGES[i], S = SWING, a0 = A.a * DEG, ph = i * 2.39;
  const fx = Math.sin(a0), fz = Math.cos(a0), arm = S.rode + CHARTER.L / 2;
  const px = A.x + fx * arm, pz = A.z + fz * arm, a = a0 + S.amp * Math.sin((TAU * t) / S.period + ph);
  out.x = px - Math.sin(a) * arm;
  out.z = pz - Math.cos(a) * arm;
  out.a = a;
  out.y = S.heave * Math.sin((TAU * t) / S.bob + ph * 1.3);
  out.pitch = S.pitch * Math.sin((TAU * t) / S.pitchT + ph * 0.7);
  out.roll = S.roll * Math.sin((TAU * t) / S.rollT + ph * 1.9);
  return out;
}

/** World (x, z) in the hull frame of pose p: [lx, lz]. */
export function toLocal(p, x, z, out = [0, 0]) {
  const dx = x - p.x, dz = z - p.z, c = Math.cos(p.a), s = Math.sin(p.a);
  out[0] = dx * c - dz * s;
  out[1] = dx * s + dz * c;
  return out;
}

/** Hull-local (lx, lz) in world (x, z) for pose p: [x, z]. */
export function toWorld(p, lx, lz, out = [0, 0]) {
  const c = Math.cos(p.a), s = Math.sin(p.a);
  out[0] = p.x + lx * c + lz * s;
  out[1] = p.z - lx * s + lz * c;
  return out;
}

/** The world height of a hull-local point at height ly above the waterline, with the hull's pitch and roll. */
export const heightOn = (p, lx, ly, lz, water) => water + p.y + ly - lz * Math.sin(p.pitch) + lx * Math.sin(p.roll);

/** Whether hull-local (lx, lz) is on the deck or the swim platform, grown by pad m. */
export function onHull(lx, lz, pad = 0) {
  const C = CHARTER;
  if (lz >= -C.L / 2 - pad && lz <= C.L / 2 + pad && Math.abs(lx) <= Math.max(halfWidth(Math.max(-C.L / 2, Math.min(C.L / 2, lz))), 0) + pad) return true;
  return lz >= C.swim[0] - pad && lz <= -C.L / 2 && Math.abs(lx) <= C.swim[1] + pad;
}

const _p = {}, _l = [0, 0];
/** The charter whose deck holds world (x, z) at server time t (s), grown by pad m, or -1. */
export function charterAt(x, z, t, pad = 0) {
  for (let i = 0; i < ANCHORAGES.length; i++) {
    const A = ANCHORAGES[i];
    if (Math.hypot(x - A.x, z - A.z) > CHARTER.L + SWING.rode + pad) continue;
    toLocal(charterPose(i, t, _p), x, z, _l);
    if (onHull(_l[0], _l[1], pad)) return i;
  }
  return -1;
}
