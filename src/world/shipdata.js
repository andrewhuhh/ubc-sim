// Ships offshore: freighters riding at anchor well out from the coast and tugs towing barges along a lane past the
// west shore. Pure data and maths, like world/charterdata.js: every pose is a function of the server's clock, so every
// player sees the same ships with nothing sent, the Worker checks a deck cast against the same hulls
// (economy/actions.js) and tools/ships-check.mjs walks every hull point over each ship's whole path. Hull-local axes
// are charterdata.js's: +z to the bow, x across, y up from the waterline; toLocal, toWorld and heightOn work on these
// poses too. world/ships.js draws them and makes their decks walkable.

import { toLocal } from './charterdata.js';

/** Marks a ship-deck movement state: drive = [ship, SHIP, ly, lx, lz, YAW + yaw + π] (player/aboard.js, net.js). */
export const SHIP = -3;

/**
 * Least distance (m) from any hull point to the coast (fishing/offshore.js coastDist) over a ship's whole swing or
 * lane: `anchor` for the freighters, `lane` for the tugs and their barges (tools/ships-check.mjs).
 */
export const CLEAR = { anchor: 600, lane: 400 };

const TAU = Math.PI * 2, DEG = Math.PI / 180;

/** Container bays along a container ship: [lz from, lz to, tiers] of 12.4 m bays with 1.6 m lashing walks between. */
const bays = (z0, z1, tiers, beam) => {
  const out = [];
  for (let z = z0; z + 12.4 <= z1; z += 14) out.push([0, z + 6.2, beam / 2, 6.2, 0, tiers * 2.6]);
  return out;
};

/**
 * Ship kinds. `sections`: the hulls laid along the keel, each { z (its middle, hull-local), L, W, depth (deck to keel),
 * deck (above the waterline aft) }, drawn and walked as seascape.js hull() shapes them (the bow tapers past 0.6 of the
 * length and the deck rises past 0.7 by 0.18 of the depth). `rail`: the bulwark's height above the deck and `inset`
 * inside the hull's edge. `solids`: boxes standing on the deck, [x, z, half-width, half-length, from, to] in metres
 * above the deck there; their tops are floors. `way`: the accommodation ladder down one side, { s (side, ±1), foot,
 * top (lz), w (width out from the hull), pad (the landing's length forward of the foot), h (its height) }: a ramp from
 * the landing up to the deck at `top`, a rail along its outer edge and a gap in the bulwark at its head. `moving`:
 * under way, so walkers keep the normal gait (traverse.js) as on a charter away from home.
 */
export const KINDS = {
  container: {
    sections: [{ z: 0, L: 190, W: 30, depth: 20, deck: 8 }],
    rail: 1.1, inset: 0.4,
    solids: [[0, -70, 12, 8, 0, 20], [0, -80, 3, 3, 20, 26], ...bays(-56, 34, 3, 26)],
    way: { s: 1, foot: -18, top: -38, w: 1.6, pad: 2.4, h: 0.45 },
  },
  bulk: {
    sections: [{ z: 0, L: 180, W: 30, depth: 20, deck: 8 }],
    rail: 1.1, inset: 0.4,
    solids: [[0, -68, 12, 8, 0, 18], [0, -78, 3, 3, 18, 24], ...[-46, -24, -2, 20].map((z) => [0, z, 9, 8, 0, 1.6]), ...[-35, -13, 9].map((z) => [0, z, 1, 1, 0, 14])],
    way: { s: -1, foot: -20, top: -40, w: 1.6, pad: 2.4, h: 0.45 },
  },
  tanker: {
    sections: [{ z: 0, L: 180, W: 30, depth: 20, deck: 7 }],
    rail: 1.1, inset: 0.4,
    solids: [[0, -68, 12, 8, 0, 18], [0, -78, 3, 3, 18, 24], [2, 0, 2.4, 60, 0, 0.9], [0, -10, 11, 1.4, 0, 1.6]],
    way: { s: 1, foot: -18, top: -36, w: 1.6, pad: 2.4, h: 0.45 },
  },
  tow: {
    sections: [{ z: 0, L: 18, W: 6, depth: 3, deck: 1.3 }, { z: -50, L: 40, W: 11, depth: 2.6, deck: 1 }],
    rail: 0.7, inset: 0.15,
    solids: [[0, 1.2, 2, 2.75, 0, 2.4], [0, -61, 3.6, 3.1, 0, 2.6], [0, -54, 3.6, 3.1, 0, 2.6], [0, -42, 3.6, 3.1, 0, 5.2]],
    moving: true,
  },
};

/**
 * The freighters swing on their anchors as the charters do (charterdata.js SWING), on a longer `rode` m ahead of the
 * bow, `amp` rad either side over `period` s, slow enough everywhere on deck to fish from (BOAT_FISH.drift), with
 * swells too small to feel. `range`: ships are drawn within this many metres.
 */
export const RIDE = { rode: 70, amp: 0.1, period: 560, heave: 0.05, bob: 9.1, pitch: 0.0015, pitchT: 11.3, roll: 0.004, rollT: 10.2, range: 2600 };

/**
 * The tow lane: a closed loop of corners (x, z) rounded into a smooth path, which each tug follows at `speed` m/s, its
 * heading along the path. Well west of Wreck Beach and the southwest beaches (CLEAR.lane), out of the charters' and
 * freighters' water.
 */
export const LANE = {
  speed: 2.4,
  corners: [[-2030, -1250], [-2030, -400], [-2030, 1500], [-2080, 2130], [-2250, 2160], [-2285, 1300], [-2285, -400], [-2240, -1650]],
};

/**
 * The ships. An anchored one rides at (x, z) heading `a` degrees, its bow toward the anchor; a tug runs the tow lane
 * from `at` of the way round at time 0. Append only: the index is the networked ship ID.
 */
export const SHIPS = [
  { id: 'english-bay', kind: 'container', x: -1745, z: -2205, a: 25 },
  { id: 'point-grey', kind: 'bulk', x: -1960, z: -1880, a: -35 },
  { id: 'sturgeon', kind: 'tanker', x: -1640, z: 1840, a: 160 },
  { id: 'north-arm', kind: 'container', x: -1700, z: 1500, a: -150 },
  { id: 'tow-1', kind: 'tow', lane: 0 },
  { id: 'tow-2', kind: 'tow', lane: 0.5 },
];

/** Chaikin's corner cutting, four times round the closed loop: a dense smooth path with its running length. */
function path(corners) {
  let p = corners;
  for (let k = 0; k < 5; k++) {
    const q = [];
    for (let i = 0; i < p.length; i++) {
      const a = p[i], b = p[(i + 1) % p.length];
      q.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    p = q;
  }
  const run = [0];
  for (let i = 0; i < p.length; i++) run.push(run[i] + Math.hypot(p[(i + 1) % p.length][0] - p[i][0], p[(i + 1) % p.length][1] - p[i][1]));
  return { pts: p, run, total: run[p.length] };
}
export const PATH = path(LANE.corners);

/** The point s m round the tow lane and its heading, into out. */
export function laneAt(s, out = {}) {
  const P = PATH, n = P.pts.length;
  s = ((s % P.total) + P.total) % P.total;
  let lo = 0, hi = n;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (P.run[m] <= s) lo = m;
    else hi = m;
  }
  const a = P.pts[lo], b = P.pts[(lo + 1) % n], u = (s - P.run[lo]) / (P.run[lo + 1] - P.run[lo] || 1);
  out.x = a[0] + (b[0] - a[0]) * u;
  out.z = a[1] + (b[1] - a[1]) * u;
  out.a = Math.atan2(b[0] - a[0], b[1] - a[1]);
  return out;
}

/** The length of a ship kind from its stern to its bow: [aft lz, fore lz]. */
export function extent(K) {
  let lo = Infinity, hi = -Infinity;
  for (const s of K.sections) {
    lo = Math.min(lo, s.z - s.L / 2);
    hi = Math.max(hi, s.z + s.L / 2);
  }
  return [lo, hi];
}

/** Ship i's pose at server time t (s): { x, y (the waterline's offset), z, a, pitch, roll }. */
export function shipPose(i, t, out = {}) {
  const S = SHIPS[i], K = KINDS[S.kind], R = RIDE, ph = i * 2.17;
  if (S.lane != null) {
    laneAt(LANE.speed * t + S.lane * PATH.total, out);
    out.y = 0.06 * Math.sin((TAU * t) / 4.7 + ph);
    out.pitch = 0.006 * Math.sin((TAU * t) / 5.9 + ph);
    out.roll = 0.01 * Math.sin((TAU * t) / 6.6 + ph * 1.3);
    return out;
  }
  const a0 = S.a * DEG, arm = R.rode + extent(K)[1], fx = Math.sin(a0), fz = Math.cos(a0), a = a0 + R.amp * Math.sin((TAU * t) / R.period + ph);
  out.x = S.x + fx * arm - Math.sin(a) * arm;
  out.z = S.z + fz * arm - Math.cos(a) * arm;
  out.a = a;
  out.y = R.heave * Math.sin((TAU * t) / R.bob + ph);
  out.pitch = R.pitch * Math.sin((TAU * t) / R.pitchT + ph * 0.7);
  out.roll = R.roll * Math.sin((TAU * t) / R.rollT + ph * 1.9);
  return out;
}

const edge = (u) => (u > 0.6 ? 1 - Math.pow((u - 0.6) / 0.4, 1.7) * 0.97 : u < 0.05 ? 0.9 : 1);
/** Section sec's half-width at hull-local z (0 off it): the drawn hull's edge, straight between its 10 sections. */
export function halfWidth(sec, lz) {
  const u = ((lz - sec.z) / sec.L + 0.5) * 10, k = Math.floor(u);
  if (u < 0 || u > 10) return 0;
  if (k >= 10) return (sec.W / 2) * edge(1);
  return (sec.W / 2) * (edge(k / 10) + (edge((k + 1) / 10) - edge(k / 10)) * (u - k));
}

/** Section sec's deck height above the waterline at hull-local z. */
export function deckAt(sec, lz) {
  const u = (lz - sec.z) / sec.L + 0.5;
  return sec.deck + Math.max(0, Math.min(1, u) - 0.7) * sec.depth * 0.6;
}

/** The section of kind K under hull-local z (within pad m of its ends), or null. */
export function sectionAt(K, lz, pad = 0) {
  for (const s of K.sections) if (lz >= s.z - s.L / 2 - pad && lz <= s.z + s.L / 2 + pad) return s;
  return null;
}

/** The accommodation ladder's outer reach and its floor at hull-local z, or null off its length: { x0, x1 (|lx| from, to), y }. */
export function wayAt(K, lz) {
  const W = K.way;
  if (!W) return null;
  const lo = Math.min(W.top - 1.6, W.foot), hi = Math.max(W.top - 1.6, W.foot + W.pad);
  if (lz < lo || lz > hi) return null;
  const sec = sectionAt(K, W.top), hw = halfWidth(sec, (W.foot + W.top) / 2), top = deckAt(sec, W.top);
  const y = lz >= W.foot ? W.h : lz <= W.top ? top : W.h + ((W.foot - lz) / (W.foot - W.top)) * (top - W.h);
  return { x0: hw, x1: hw + W.w, y };
}

/** Whether hull-local (lx, lz) is on kind K's decks or its ladder, grown by pad m. */
export function onShip(K, lx, lz, pad = 0) {
  for (const s of K.sections) {
    if (lz < s.z - s.L / 2 - pad || lz > s.z + s.L / 2 + pad) continue;
    if (Math.abs(lx) <= halfWidth(s, Math.max(s.z - s.L / 2, Math.min(s.z + s.L / 2, lz))) + pad) return true;
  }
  const w = wayAt(K, lz);
  return !!w && lx * K.way.s >= w.x0 - pad && lx * K.way.s <= w.x1 + pad;
}

const REACH = SHIPS.map((S) => {
  const K = KINDS[S.kind], [lo, hi] = extent(K);
  return Math.max(-lo, hi) + 4;
});
const _p = {}, _l = [0, 0];
/** The ship whose deck or ladder holds world (x, z) at server time t (s), grown by pad m, or -1. */
export function shipAt(x, z, t, pad = 0) {
  for (let i = 0; i < SHIPS.length; i++) {
    const S = SHIPS[i];
    if (S.lane == null && Math.hypot(x - S.x, z - S.z) > 2 * REACH[i] + RIDE.rode + pad) continue;
    shipPose(i, t, _p);
    if (Math.hypot(x - _p.x, z - _p.z) > REACH[i] + pad) continue;
    toLocal(_p, x, z, _l);
    if (onShip(KINDS[S.kind], _l[0], _l[1], pad)) return i;
  }
  return -1;
}
