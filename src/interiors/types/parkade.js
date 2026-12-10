import { template } from '../templates.js';
import { COLORS } from '../room.js';
import { LIFT } from '../lifts.js';
import { TYPES, vehicleGeometry, vehicleBuilding } from '../../world/vehicles.js';
import { baseOf, heightAt, GROUND } from '../../world/terrain.js';
import { DECK, isDeck, decks } from '../../buildings/buildkit.js';

// UBC parkades (North, West, Health Sciences, Thunderbird, Fraser River): open-sided concrete decks about 3 m apart
// (2.0 m posted clearance), double-loaded stall rows on a column grid with downstand beams, a switchback ramp in the
// first aisle, a stair and lift core in one corner, strip lights over the aisles and parked cars from the traffic fleet.
// An open-deck parkade's shell (buildings.js) draws the parapets, edge columns and deck soffits; the interior lays the
// deck floors on the same planes (buildkit.decks) and everything that sits on them.

const BAY = 2.6;
const DEPTH = 5.2;
const AISLE = 6.6;
const END = 7.5;
const RAMP = 15;
const GRID = 3;
const MAX_CARS = 90;
const SEGS = ['abcdef', 'bc', 'abdeg', 'abcdg', 'bcfg', 'acdfg', 'acdefg', 'abc', 'abcdefg', 'abcdfg'];
const ROWS = ['abcefg', 'cdefg', 'adef', 'bcdeg', 'adefg', 'aefg', 'bcefg', 'bcde', 'def', 'abefg', 'bcdef'];
const C = {
  deck: '#9c9b96', aisle: '#6f7073', ceiling: '#b9b7b0', beam: '#adaba4', column: '#c4c1b8', line: '#eeeeea',
  hazard: '#e2b326', black: '#26282b', curb: '#c9c6bd', wall: '#a9a7a0', core: '#5f6f7d',
};
const LEVEL = ['#2f7fc1', '#3d9a5b', '#d6a21e', '#c8553d', '#7a5aa6', '#2aa198', '#b5487f'];
const CARS = TYPES.filter((T) => T.cls === 'car' && T.weight && T.kind !== 'boxtruck');
const cache = new Map();

function car(T, paint) {
  const k = T.kind + ':' + paint.getHexString();
  if (!cache.has(k)) cache.set(k, vehicleGeometry(T, paint));
  return cache.get(k);
}

/** Has room make car(T, paint) in steps before its parts are made. */
function warmCar(room, T, paint) {
  const k = T.kind + ':' + paint.getHexString();
  room.warm('car:' + k, function* () {
    if (cache.has(k)) return;
    const v = yield* vehicleBuilding(T, paint);
    if (!cache.has(k)) cache.set(k, v);
  });
}

// A painted seven-segment glyph on one face of a column: (s, t) the face centre, (us, ut) along the face.
function glyph(room, segs, s, t, y, us, ut, color) {
  const w = 0.22, h = 0.4, k = 0.05, rot = Math.atan2(-ut, us);
  const seg = { a: [0, h, w, k], b: [w / 2, h * 0.75, k, h / 2], c: [w / 2, h * 0.25, k, h / 2], d: [0, 0, w, k], e: [-w / 2, h * 0.25, k, h / 2], f: [-w / 2, h * 0.75, k, h / 2], g: [0, h / 2, w, k] };
  for (const c of segs) {
    const [u, v, sw, sh] = seg[c];
    room.box(s + us * u, t + ut * u, y + v - sh / 2, sw, sh, 0.02, color, { rot });
  }
}

function pickCar(r) {
  const total = CARS.reduce((s, T) => s + T.weight, 0);
  let x = r() * total;
  for (const T of CARS) if ((x -= T.weight) <= 0) return T;
  return CARS[0];
}

template('parkade', function* (room, entry) {
  const r = room.rand;
  const deck = isDeck(entry.b);
  if (deck) {
    // Every level is one of the shell's decks (buildkit.decks); the ground deck sits on the highest ground under it.
    const base = baseOf(entry.b), { tops } = decks(entry.b, (x, z) => heightAt(x, z) + GROUND - base);
    room.y = base + tops[0] + 0.02;
    room.H = entry.rec.H - room.y;
    room.levels = tops.map((top) => top - tops[0]);
  } else room.levels = Array.from({ length: Math.max(1, Math.floor((entry.H - 1.2) / DECK)) }, (_, i) => i * DECK);
  const n = room.levels.length;
  room.names = room.levels.map((_, i) => 'Level ' + (i + 1));
  const L = entry.frame.L, W = entry.frame.W, s0 = -L / 2 + 0.6, s1 = L / 2 - 0.6, t0 = -W / 2 + 0.6, t1 = W / 2 - 0.6;
  for (const d of room.doors) { d.w = Math.min(6, d.w * 2.5); d.panels = false; if (deck) d.frame = false; }

  if (deck) {
    yield* room.shelling({ walls: false, floors: false });
    room.levels.forEach((_, i) => room.slab(i, null, { color: C.deck, under: C.ceiling }));
  } else yield* room.shelling({ wall: C.wall, floor: C.deck, ceiling: C.ceiling, glass: false, band: (i, hh) => [1.05, hh - 0.55] });
  yield;

  // Stall rows across t: [stall, aisle, stall] modules, back to back, centred in the deck.
  const mods = Math.max(1, Math.floor((t1 - t0) / (2 * DEPTH + AISLE)));
  const span = mods * (2 * DEPTH + AISLE), tb = (t0 + t1) / 2 - span / 2;
  const rows = [];
  for (let m = 0; m < mods; m++) {
    const a = tb + m * (2 * DEPTH + AISLE);
    rows.push({ t0: a, t1: a + DEPTH, face: 1, aisle: [a + DEPTH, a + DEPTH + AISLE] });
    rows.push({ t0: a + DEPTH + AISLE, t1: a + 2 * DEPTH + AISLE, face: -1, aisle: [a + DEPTH, a + DEPTH + AISLE] });
  }
  const aisles = [];
  for (let m = 0; m < mods; m++) aisles.push([tb + m * (2 * DEPTH + AISLE) + DEPTH, tb + m * (2 * DEPTH + AISLE) + DEPTH + AISLE]);
  const sa = s0 + END, sb = s1 - END, bays = Math.max(0, Math.floor((sb - sa) / BAY)), sm = (sa + sb) / 2 - (bays * BAY) / 2;
  const rampAt = (i) => (i % 2 ? [sm + bays * BAY - RAMP, sm + bays * BAY] : [sm, sm + RAMP]);
  const [ra0, ra1] = aisles[0];
  const core = { s: s1 - 2.6, t: t1 - 2.6 };
  const fill = Math.min(0.7, MAX_CARS / Math.max(1, rows.length * bays * n));

  for (let i = 0; i < n; i++) {
    const y = room.ly(i), top = room.top(i), lc = LEVEL[i % LEVEL.length];
    room.label(i, [-L, L, -W, W], room.names[i]);
    for (const [a0, a1] of aisles) room.box((sa + sb) / 2, (a0 + a1) / 2, y, sb - sa + 2 * END - 2, 0.03, a1 - a0, C.aisle);
    const ramp = i + 1 < n ? rampAt(i) : null, rampBelow = i > 0 ? rampAt(i - 1) : null;
    if (ramp) {
      room.ramp([ramp[0], ramp[1], ra0 + 0.4, ra1 - 0.4], y, room.ly(i + 1), i % 2 ? '-s' : '+s', { color: C.aisle });
      room.hole(i + 1, [ramp[0], ramp[1], ra0 + 0.4, ra1 - 0.4]);
      if (deck) room.cut([ramp[0], ramp[1], ra0 + 0.4, ra1 - 0.4], room.ly(i + 1) - 0.45, room.ly(i + 1) + 0.05);
      for (const t of [ra0 + 0.25, ra1 - 0.25]) room.box((ramp[0] + ramp[1]) / 2, t, y, ramp[1] - ramp[0], 0.25, 0.3, C.curb, { solid: false });
    }
    if (rampBelow) {
      for (const t of [ra0 + 0.3, ra1 - 0.3]) room.box((rampBelow[0] + rampBelow[1]) / 2, t, y, rampBelow[1] - rampBelow[0], 1.05, 0.2, C.curb, { solid: true });
    }
    const blocked = (s) => [ramp, rampBelow].some((q) => q && s > q[0] - 0.3 && s < q[1] + 0.3);
    for (const row of rows) {
      const near = row.aisle[0] === ra0;
      for (let k = 0; k <= bays; k++) {
        if (k % 4 === 0) yield;
        const s = sm + k * BAY;
        room.box(s, (row.t0 + row.t1) / 2 + row.face * 0.6, y, 0.1, 0.035, DEPTH - 1.2, C.line);
        if (k === bays) break;
        const sc = s + BAY / 2;
        if (near && blocked(sc)) continue;
        const back = row.face > 0 ? row.t0 : row.t1;
        room.box(sc, back + row.face * 0.45, y, 1.5, 0.12, 0.18, C.curb);
        if (r() < fill * (n > 1 ? 1.5 - i / (n - 1) : 1)) {
          const T = pickCar(r), paint = T.paints[Math.floor(r() * T.paints.length)];
          const rot = (row.face > 0 ? Math.PI : 0) + (r() - 0.5) * 0.06, tc = back + row.face * ((T.m?.L ?? 4.6) / 2 + 0.55 + r() * 0.3);
          warmCar(room, T, paint);
          room.geometry(() => car(T, paint).geo, sc + (r() - 0.5) * 0.3, y, tc, rot);
          room.geometry(() => car(T, paint).glass, sc, y, tc, rot, 'glass');
        }
      }
    }
    // Column grid on the stall row lines, with a hazard base, a level colour band and beams across the deck.
    const lines = [...new Set(rows.flatMap((row) => [row.t0, row.t1]).map((v) => +v.toFixed(2)))];
    for (let k = 0; k <= bays; k += GRID) {
      const s = sm + k * BAY;
      for (const t of lines) {
        if (t < t0 + 0.4 || t > t1 - 0.4) continue;
        yield;
        room.box(s, t, y, 0.5, top - y + (deck ? 0.1 : 0), 0.5, C.column, { solid: true });
        room.box(s, t, y, 0.54, 0.9, 0.54, C.hazard);
        room.box(s, t, y + 0.9, 0.54, 0.12, 0.54, C.black);
        room.box(s, t, y + 1.5, 0.54, 0.5, 0.54, lc);
        for (const side of [-1, 1]) {
          glyph(room, SEGS[(i + 1) % 10], s - side * 0.14, t + side * 0.28, y + 1.55, side, 0, '#ffffff');
          glyph(room, ROWS[(k / GRID) % ROWS.length], s + side * 0.14, t + side * 0.28, y + 1.55, side, 0, '#ffffff');
        }
      }
      room.box(s, (t0 + t1) / 2, top - (deck ? 0.6 : 0.45), 0.4, 0.45, t1 - t0, C.beam);
      for (const [a0, a1] of aisles) {
        room.light(s + BAY * 1.5, (a0 + a1) / 2, i, { power: 0.3, range: 10, w: BAY * GRID - 1.2, d: 0.16, color: '#f4f7ff', drop: deck ? 0.1 : 0 });
      }
    }
    yield;
    // Level colour stripe along the parapet, and the stair/lift core in one corner.
    room.box(core.s + 0.9, core.t - 0.2, y, 2.2, top - y, 0.2, C.core, { solid: true });
    room.box(core.s - 2.3, core.t + 0.9, y, 0.2, top - y, 2.2, C.core, { solid: true });
    room.box(core.s + 0.9, core.t - 0.31, y + 1.6, 1.4, 0.5, 0.02, lc);
  }
  // The lift, where its shaft and landing stand inside the footprint (a corner of an odd outline can be outside it).
  if (room.holdsRect(core.s - 1.2, core.t - 0.3 + (LIFT.depth - 1.4) / 2, LIFT.w / 2, (LIFT.depth + 1.4) / 2, 0)) room.lift(core.s - 1.2, core.t - 0.3, { rot: Math.PI, clad: C.core });
  room.spot('stand', core.s - 1.2, core.t - 1.6, 0, { heading: Math.PI });
}, { grade: false });
