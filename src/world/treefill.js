import { pointInRing } from './physics.js';
import { isClear } from './clear.js';
import { surveyed } from './survey.js';
import { SPECIES, OAK, MAPLE, ORNAMENTAL, FIR, CEDAR } from './trees.js';

// The forest filler (AGA-458): where the canopy height map shows forest the planted trees leave open, in the zones of
// data.veg.fill (the coast belt below NW Marine Drive and the ring around Nitobe, tools/build_campus_data.py
// forest_fill), filler stands drawn with the trees but with no collider, swing anchor or index the rest of the world
// knows, and wider crowns on the planted trees beside a gap (never on one world/trees.js narrows beside a street). The understory shrubs of the same zones are
// world/vegetation.js's.

const CELL = 12;
/** A stand is dropped when a planted tree stands this close (m), or reserved ground or a path edge is within CLEAR. */
const TAKEN = 4.5, CLEAR = 3;
/** Crown widening: directions probed at PROBE x the crown radius; each open one adds STEP to BASE, up to MAX. */
const PROBE = 1.3, DIRS = 12, MIN_OPEN = 4, BASE = 1.15, STEP = 0.03, MAX = 1.45;

function hash(x, z, k) {
  const s = Math.sin(x * 12.9898 + z * 78.233 + k * 37.719) * 43758.5453;
  return s - Math.floor(s);
}

/** Decodes a veg-style point list: base64 of uint16 x, uint16 z (decimetres from x0, z0) and a uint8 value. */
export function decodePoints(b64, x0, z0, each) {
  const s = atob(b64 || '');
  for (let i = 0; i + 4 < s.length; i += 5) each(x0 + (s.charCodeAt(i) | (s.charCodeAt(i + 1) << 8)) / 10, z0 + (s.charCodeAt(i + 2) | (s.charCodeAt(i + 3) << 8)) / 10, s.charCodeAt(i + 4));
}

/** The species a filler stand of canopy height h takes: the coast's conifer forest, or the canopy-map rule elsewhere. */
function species(kind, h, x, z) {
  const k = hash(x, z, 21);
  if (kind === 'conifer') return h >= 20 ? (k < 0.6 ? FIR : CEDAR) : h >= 12 ? (k < 0.5 ? CEDAR : k < 0.7 ? FIR : MAPLE) : MAPLE;
  return h >= 27 ? FIR : h >= 22 ? CEDAR : h >= 15 ? OAK : h >= 9.5 || k < 0.55 ? MAPLE : ORNAMENTAL;
}

/** The crown's radius on the ground (m) of a tree [x, z, scale, conifer, species]. */
function crownRadius(t) {
  const S = SPECIES[t[4] ?? (t[3] === 1 ? FIR : MAPLE)];
  return (S.conifer ? S.R * (0.72 + (t[2] - 0.7) * 0.55) : S.R * 0.92 * t[2]) * (t[5] ?? 1);
}

/**
 * Plans the filler against the planted trees (call after plantCampus, before addTrees): `trees`, the stands to draw
 * after data.trees, and `crown`, a crown width per planted tree (1 outside the zones).
 */
export function planFill(data) {
  const zones = data.veg?.fill?.zones || [], crown = new Float32Array(data.trees.length).fill(1), trees = [];
  if (!zones.length) return { trees, crown };
  const x0 = Math.floor(data.bounds[0]), z0 = Math.floor(data.bounds[1]), grid = new Map();
  const key = (x, z) => Math.floor(x / CELL) * 65536 + Math.floor(z / CELL);
  const add = (t, r) => {
    const k = key(t[0], t[1]);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(t, r);
  };
  const near = (x, z, reach, fn) => {
    const c = Math.ceil(reach / CELL), ix = Math.floor(x / CELL), iz = Math.floor(z / CELL);
    for (let i = -c; i <= c; i++) for (let j = -c; j <= c; j++) {
      const l = grid.get((ix + i) * 65536 + iz + j);
      if (l) for (let n = 0; n < l.length; n += 2) if (fn(l[n], l[n + 1])) return true;
    }
    return false;
  };
  for (const t of data.trees) add(t, crownRadius(t));
  for (const zone of zones) {
    decodePoints(zone.trees, x0, z0, (x, z, v) => {
      if (surveyed(data, x, z) || near(x, z, TAKEN, (t) => Math.hypot(t[0] - x, t[1] - z) < TAKEN) || !isClear(x, z, CLEAR)) return;
      const h = v / 5, sp = species(zone.kind, h, x, z), S = SPECIES[sp];
      const t = [Math.round(x * 10) / 10, Math.round(z * 10) / 10, Math.round(Math.min(1.4, Math.max(0.7, h / S.H)) * 100) / 100, S.conifer ? 1 : 0, sp];
      trees.push(t);
      add(t, crownRadius(t));
    });
  }
  const covered = (x, z) => near(x, z, CELL, (t, r) => Math.hypot(t[0] - x, t[1] - z) < r);
  for (const zone of zones) {
    let minx = Infinity, minz = Infinity, maxx = -Infinity, maxz = -Infinity;
    for (const r of zone.p) for (let i = 0; i < r.length; i += 2) {
      minx = Math.min(minx, r[i]); maxx = Math.max(maxx, r[i]);
      minz = Math.min(minz, r[i + 1]); maxz = Math.max(maxz, r[i + 1]);
    }
    data.trees.forEach((t, i) => {
      if (t[5] || t[0] < minx || t[0] > maxx || t[1] < minz || t[1] > maxz || !zone.p.some((r) => pointInRing(r, t[0], t[1]))) return;
      const r = crownRadius(t) * PROBE;
      let open = 0;
      for (let d = 0; d < DIRS; d++) {
        const a = (d / DIRS) * Math.PI * 2;
        if (!covered(t[0] + Math.cos(a) * r, t[1] + Math.sin(a) * r)) open++;
      }
      if (open >= MIN_OPEN) crown[i] = Math.min(MAX, BASE + open * STEP);
    });
  }
  return { trees, crown };
}
