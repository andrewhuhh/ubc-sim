// Hidden aircraft (CRAFT_OPEN in core/flags.js): one floatplane moored far off the southwest coast and one helicopter
// in a clearing of Ecological Reserve #74, each flown by one player with passengers in its cabin. Pure data and maths,
// shared by the game (world/crafts.js, player/pilot.js, player/cabin.js), the Worker (server/crafts.js) and the checks
// (tools/craft-check.mjs). World axes: +x east, +z south, y up (metres); a heading a faces (sin a, cos a), as
// world/charterdata.js. Craft-local axes: +z to the nose, +x to the craft's left (an avatar facing +z has its left side at +x), y up from its origin (the
// floatplane's waterline afloat, the helicopter's skid bottoms), so world x = cx + lx·cos a + lz·sin a,
// z = cz − lx·sin a + lz·cos a before pitch and roll.

export const FLOAT = 0, HELI = 1;

/**
 * The craft. Append only: the index is the stored and networked craft ID. `home` is the fixed spawn (x, z, heading in
 * degrees); `y` there is the water level for the floatplane and the ground (terrain.heightAt) for the helicopter, so the
 * client places it and the region keeps only x, z and a for a craft at home.
 *
 * - Floatplane: 1564 m off the nearest coast in the bottom-left (southwest) corner of the sea, 9 m deep, inside SAFE
 *   (296 m from the sea mask's west edge, 410 m from the south edge), nose to the northeast into open water: more
 *   than 1.4 km of clear sea ahead for the take-off run (tools/craft-check.mjs). The southwest charter is 1.4 km away.
 * - Helicopter: the widest tree gap deep in Ecological Reserve #74 (156 m inside its edge, 167 m from the nearest
 *   path): no crown within 17.9 m and no trunk within 23 m of the pad, 0.38 m of relief within its rotor; the firs
 *   around it stand 39–48 m, so it climbs out vertically (CORRIDOR) before it moves off.
 */
export const CRAFTS = [
  { id: 'floatplane', kind: FLOAT, name: 'Floatplane', home: { x: -1800, z: 1900, a: 135 } },
  { id: 'helicopter', kind: HELI, name: 'Helicopter', home: { x: 1534, z: 1858.5, a: -30 } },
];

/** The helicopter's clearing: the pad's free radius to the nearest crown and the height it climbs straight up to before moving off (m above the pad). */
export const CORRIDOR = { r: 17.9, trunk: 23, clear: 55 };

/**
 * Shapes, craft-local metres. `hull` boxes [lx0, ly0, lz0, lx1, ly1, lz1] are the solid parts walkers, swimmers and
 * other craft meet; `floors` boxes are tops a walker stands on (the floats); `sweep` is the disc of the rotor or the
 * propeller [lx, ly, lz, r] that must stay clear of trees and buildings; `span` the wing's half-span. `rest` is the
 * origin's height above a hard surface (the floats' or skids' bottoms). `draft` how deep the floats sit afloat.
 * Seats: [lx, ly, lz] of the hip point, yaw relative to the nose, `side` the door (-1 the craft's left, +x; 1 its right, −x), `pilot` the
 * controls. `eye` is the first-person eye above the hip. `doors` are where a player standing outside takes a seat
 * (lx, ly, lz of the step, the seats it reaches). `feet` are the craft-local [lx, lz] points under the origin a craft
 * rests on over land (the helicopter's skids: world/craftfly.js support), `tail` [lx, lz, up] the lowest point behind
 * them (the tail rotor's bottom, up m above the skids) that must clear the ground it sets down on, `belly` the points
 * along the cabin's floor (`up` m above the skids) that must too.
 */
export const SHAPE = [
  {
    L: 10.4, span: 7.3, rest: 0.25, draft: 0.25, eye: 0.78,
    hull: [
      [-0.7, 1.75, -1.2, 0.7, 3.25, 3.4], [-0.55, 1.85, -5.2, 0.55, 2.9, -1.2], [-0.45, 2.3, 3.4, 0.45, 2.9, 4.1],
      [-1.65, -0.25, -3.6, -1.05, 0.75, 4.0], [1.05, -0.25, -3.6, 1.65, 0.75, 4.0],
      [-7.3, 3.35, -0.3, 7.3, 3.55, 1.4], [-2.6, 2.6, -5.3, 2.6, 2.75, -4.4], [-0.05, 2.75, -5.3, 0.05, 4.3, -4.3],
    ],
    floors: [[-1.6, 0.6, -3.4, -1.1, 0.75, 3.6], [1.1, 0.6, -3.4, 1.6, 0.75, 3.6]],
    sweep: [[0, 2.55, 4.25, 1.3]],
    seats: [
      { lx: 0.34, ly: 2.3, lz: 1.6, yaw: 0, side: -1, pilot: true },
      { lx: -0.34, ly: 2.3, lz: 1.6, yaw: 0, side: 1 },
      { lx: 0.34, ly: 2.3, lz: 0.6, yaw: 0, side: -1 },
      { lx: -0.34, ly: 2.3, lz: 0.6, yaw: 0, side: 1 },
      { lx: 0.34, ly: 2.3, lz: -0.4, yaw: 0, side: -1 },
      { lx: -0.34, ly: 2.3, lz: -0.4, yaw: 0, side: 1 },
    ],
    doors: [
      { lx: 1.35, ly: 0.75, lz: 1.5, seats: [0, 2, 4] },
      { lx: -1.35, ly: 0.75, lz: 1.5, seats: [1, 3, 5] },
    ],
  },
  {
    L: 12.9, span: 5.35, rest: 0, draft: 0, eye: 0.78,
    hull: [
      [-0.85, 0.45, -1.5, 0.85, 2.3, 2.6], [-0.3, 1.2, -7.9, 0.3, 1.7, -1.5], [-0.05, 1.3, -8.1, 0.05, 2.6, -7.2],
      [-1.2, 0, -1.6, -1.0, 0.12, 1.9], [1.0, 0, -1.6, 1.2, 0.12, 1.9], [-0.45, 2.3, -1.2, 0.45, 2.95, 0.9],
    ],
    floors: [],
    sweep: [[0, 3.05, 0, 5.35], [-0.35, 1.9, -7.7, 0.8]],
    feet: [[1.1, -1.55], [1.1, 0], [1.1, 1.55], [-1.1, -1.55], [-1.1, 0], [-1.1, 1.55]],
    tail: [-0.35, -7.9, 1.1],
    belly: { up: 0.45, at: [[0, 2.5], [0, 0], [0, -1.4]] },
    seats: [
      { lx: -0.42, ly: 1.15, lz: 1.25, yaw: 0, side: 1, pilot: true },
      { lx: 0.42, ly: 1.15, lz: 1.25, yaw: 0, side: -1 },
      { lx: 0.5, ly: 1.15, lz: 0.1, yaw: 0, side: -1 },
      { lx: 0, ly: 1.15, lz: 0.1, yaw: 0, side: -1 },
      { lx: -0.5, ly: 1.15, lz: 0.1, yaw: 0, side: 1 },
    ],
    doors: [
      { lx: -1.5, ly: 0, lz: 1.1, seats: [0, 4] },
      { lx: 1.5, ly: 0, lz: 1.1, seats: [1, 2, 3] },
    ],
  },
];

/**
 * Flight limits per kind, which the client's flight model (world/craftfly.js) keeps inside and the region allows
 * `slack` times. Speeds m/s, rates rad/s, angles rad.
 * - Floatplane: `stall` the slowest it flies, `rotate` the water speed it lifts off at, `taxi` its top water speed
 *   below that, `top` its fastest, `climb`/`sink` vertical rates, `turn` its fastest heading change, `touch` the
 *   hardest vertical speed a water landing takes.
 * - Helicopter: `top` forward speed, `climb`/`sink`, `yaw` rate, `touch` the hardest landing, `slope` the
 *   steepest ground (rise over run of the plane its skids rest on) it sets down on.
 */
export const FLIGHT = [
  { top: 55, stall: 25, rotate: 27, taxi: 9, climb: 7, sink: 9, turn: 0.45, pitch: 0.35, bank: 0.6, touch: 3 },
  { top: 48, climb: 8, sink: 7, yaw: 1.2, pitch: 0.3, bank: 0.45, touch: 2.5, slope: 0.22 },
];

/**
 * The region's craft record, one per craft away from home (server/crafts.js), as the hulls' records:
 * [i, mode, x, y, z, a, pitch, roll, vx, vy, vz, w, t, pilot, g]. `mode` PARKED (at rest away from home), FLOWN (a
 * pilot holds the controls) or SETTLING (the pilot let go or dropped: it slows evenly over SETTLE.coast s and sinks
 * at SETTLE.sink m/s to `g`, the surface height the pilot last reported under it, then is PARKED there); `x, y, z`
 * and `a`, `pitch`, `roll` its pose at server time `t` (ms), `vx, vy, vz` m/s and `w` rad/s; `pilot` the holder's
 * tid (0 without one). `t` 0 is a craft at home. Parked away from home with nobody seated and nobody within
 * HOME.pad m for HOME.ms, a craft goes home; one with anyone seated never does.
 */
/**
 * What the region takes from a pilot it can't check against the terrain (server/crafts.js has none): the water level
 * (terrain.js WATER_LEVEL, kept equal by tools/craft-check.mjs), the lowest and highest surface a craft can rest on in the
 * play area (the lowest dry ground and the tallest building's roof, with a margin) and the highest a craft may fly.
 */
export const SKY = { water: -1.1, ground: [-12, 160], ceiling: 700 };

export const PARKED = 0, FLOWN = 1, SETTLING = 2;
export const REC = 15;
export const SETTLE = { coast: 6, sink: 4 };
export const HOME = { ms: 600000, pad: 12, stale: 3000, reach: 10, slack: 1.25 };

/** Marks a seat in a movement state: drive = [craft, CABIN, seat, c0, c1, c2], c0–c2 the pilot's controls (−1..1) or a passenger's posture. */
export const CABIN = -2;

const DEG = Math.PI / 180;

/** Craft i's home pose (y filled in by the caller: water level or the ground). */
export const homePose = (i, out = {}) => Object.assign(out, { x: CRAFTS[i].home.x, y: NaN, z: CRAFTS[i].home.z, a: CRAFTS[i].home.a * DEG, pitch: 0, roll: 0 });

/** Craft i's record at home. */
export const homeCraft = (i) => [i, PARKED, CRAFTS[i].home.x, NaN, CRAFTS[i].home.z, CRAFTS[i].home.a * DEG, 0, 0, 0, 0, 0, 0, 0, 0, NaN];

/** How many seconds of its starting speed a settling craft has covered dt s after the pilot let go. */
const glide = (dt) => {
  const d = Math.min(Math.max(dt, 0), SETTLE.coast);
  return d - (d * d) / (2 * SETTLE.coast);
};

/** Record rec's pose at server time now (ms): { x, y, z, a, pitch, roll }. A flown record runs on for at most HOME.stale ms. */
export function craftPose(rec, now, out = {}) {
  if (!rec[12]) return homePose(rec[0], out);
  const dt = Math.max(0, now - rec[12]) / 1000;
  out.pitch = rec[6];
  out.roll = rec[7];
  if (rec[1] === PARKED) {
    out.x = rec[2];
    out.y = rec[3];
    out.z = rec[4];
    out.a = rec[5];
  } else if (rec[1] === SETTLING) {
    const s = glide(dt), k = Math.max(0, 1 - dt / SETTLE.coast);
    out.x = rec[2] + rec[8] * s;
    out.z = rec[4] + rec[10] * s;
    out.a = rec[5] + rec[11] * s;
    out.y = Number.isFinite(rec[14]) ? Math.max(rec[14], rec[3] - SETTLE.sink * dt) : rec[3];
    out.pitch *= k;
    out.roll *= k;
  } else {
    const s = Math.min(dt, HOME.stale / 1000);
    out.x = rec[2] + rec[8] * s;
    out.y = rec[3] + rec[9] * s;
    out.z = rec[4] + rec[10] * s;
    out.a = rec[5] + rec[11] * s;
  }
  return out;
}

/** World (x, z) in the frame of pose p (heading only): [lx, lz]. */
export function toLocal(p, x, z, out = [0, 0]) {
  const dx = x - p.x, dz = z - p.z, c = Math.cos(p.a), s = Math.sin(p.a);
  out[0] = dx * c - dz * s;
  out[1] = dx * s + dz * c;
  return out;
}

/**
 * Craft-local (lx, ly, lz) in world [x, y, z] for pose p, exactly as a mesh with rotation order 'YXZ' and rotation
 * (pitch, a, roll) draws it: pitch is three's x rotation (positive puts the nose down), roll its z rotation (positive
 * lifts the +x side, the craft's left: a bank to the right).
 */
export function toWorld(p, lx, ly, lz, out = [0, 0, 0]) {
  const cp = Math.cos(p.pitch || 0), sp = Math.sin(p.pitch || 0), cr = Math.cos(p.roll || 0), sr = Math.sin(p.roll || 0);
  const x1 = lx * cr - ly * sr, y1 = lx * sr + ly * cr;
  const y2 = y1 * cp - lz * sp, z2 = y1 * sp + lz * cp;
  const c = Math.cos(p.a), s = Math.sin(p.a);
  out[0] = p.x + x1 * c + z2 * s;
  out[1] = p.y + y2;
  out[2] = p.z - x1 * s + z2 * c;
  return out;
}

/** Shortest signed angle from a to b. */
export const turnTo = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

/** World (x, y, z) in craft-local [lx, ly, lz] for pose p: the inverse of toWorld. */
export function toCraft(p, x, y, z, out = [0, 0, 0]) {
  const dx = x - p.x, dy = y - p.y, dz = z - p.z, c = Math.cos(p.a), s = Math.sin(p.a);
  const x1 = dx * c - dz * s, z2 = dx * s + dz * c;
  const cp = Math.cos(p.pitch || 0), sp = Math.sin(p.pitch || 0), cr = Math.cos(p.roll || 0), sr = Math.sin(p.roll || 0);
  const y1 = dy * cp + z2 * sp, lz = -dy * sp + z2 * cp;
  out[0] = x1 * cr + y1 * sr;
  out[1] = -x1 * sr + y1 * cr;
  out[2] = lz;
  return out;
}

/** The origin's height over a surface at height h: afloat at the waterline, or resting on its floats or skids. */
export const restOn = (i, h, water) => h + (water ? 0 : SHAPE[CRAFTS[i].kind].rest);

/** Landed, for the pilot and every passenger alike: slower than `speed` (m/s) with its origin within `up` m of where it rests on the surface sf under it (under the helicopter's hover over ground too steep to land on, craftfly FLY.heli.hover). */
export const LANDED = { speed: 1.5, up: 0.25 };

/** Boarding from outside with seat holders `row` (0 free): the controls while they are free, else seat `want` if free, else the first free seat; -1 when full. */
export const boardSeat = (row, want) => (!row[0] ? 0 : want > 0 && !row[want] ? want : row.findIndex((t, k) => k > 0 && !t));
export const landed = (i, y, speed, sf) => speed < LANDED.speed && y - restOn(i, sf.h, sf.water) < LANDED.up;
