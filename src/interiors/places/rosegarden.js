import { override } from '../templates.js';
import { POST } from '../../world/colliders.js';
import { TYPES, vehicleGeometry, vehicleBuilding } from '../../world/vehicles.js';
import { NAME, LEVELS, NAMES, L, SPLIT, PORTAL, PED, LOBBY, NE_STAIR, LIFT, W_CORE, L5_DOOR } from './rosegarden/plan.js';
import { C, wallRun, words, disc, guard } from './rosegarden/kit.js';
import { cores, ceil, payStation, sign, crossWalls } from './rosegarden/cores.js';

// The Rose Garden Parkade (1994): five underground levels under the Rose Garden and Flagpole Plaza, Level 3 at the
// NW Marine Drive portal, Levels 1 and 2 below it and Levels 4 and 5 only under the plaza (plan.js and its dossier).
// Sourced: the footprint, the level names and count, the portal and its lanes, the cores and exits, the posted 2.03 m
// clearance, the round columns banded charcoal, black and white, the off-white walls over a charcoal dado, the grey
// deck and the paler Level 4 deck, the Level 4 "Movement" mural (2018), the Level 5 lobby, the pay stations on
// Levels 3 and 5, the accessible stalls and the ten EV chargers on Level 5. Inferred (no plan is published): the stall
// grid on 2.6 m bays in double-loaded rows, the aisles, the straight ramps, the column grid and the floor heights.
// Local frame: s from Marine Drive (-55) to the plaza (+55), t from the Chan Centre side (-31) to the west (+31).

const BAY = 2.6, DEPTH = 5.2, S0 = -44.3, BAYS = 34, GRID = 3, RAMP = 15;
/** Stall rows across t (face: the side the aisle is on), the drive aisles between them and the cross aisles at the ends. */
const ROWS = [
  { t: [-26.6, -21.4], face: 1 }, { t: [-14.8, -9.6], face: -1 }, { t: [-9.6, -4.4], face: 1 },
  { t: [2.2, 7.4], face: -1 }, { t: [7.4, 12.6], face: 1 }, { t: [19.2, 24.4], face: -1 },
];
const AISLES = { A: [-21.4, -14.8], B: [-4.4, 2.2], C: [12.6, 19.2] };
const COL_T = [-21.4, -14.8, -4.4, 2.2, 12.6, 19.2];
/** The ramps: Levels 1 to 3 up aisle C, Levels 3 to 5 up aisle A, each pair end to end toward +s. */
const RAMPS = [
  { from: L.L1, aisle: 'C', s: [17.5, 17.5 + RAMP] }, { from: L.L2, aisle: 'C', s: [34, 34 + RAMP] },
  { from: L.L3, aisle: 'A', s: [17.5, 17.5 + RAMP] }, { from: L.L4, aisle: 'A', s: [34, 34 + RAMP] },
];
const rampRect = (r) => [r.s[0], r.s[1], AISLES[r.aisle][0] + 0.45, AISLES[r.aisle][1] - 0.45];
const CARS = TYPES.filter((T) => T.cls === 'car' && T.weight && T.L <= 5.1 && !['boxtruck', 'coupe'].includes(T.kind));
const cache = new Map();
const car = (T, p) => {
  const k = T.kind + ':' + p;
  if (!cache.has(k)) cache.set(k, vehicleGeometry(T, T.paints[p]));
  return cache.get(k);
};
/** Has room make car(T, p) in steps before its parts are made. */
const warmCar = (room, T, p) => {
  const k = T.kind + ':' + p;
  room.warm('car:' + k, function* () {
    if (cache.has(k)) return;
    const v = yield* vehicleBuilding(T, T.paints[p]);
    if (!cache.has(k)) cache.set(k, v);
  });
};
const inRect = (r, s, t, m = 0) => s > r[0] - m && s < r[1] + m && t > r[2] - m && t < r[3] + m;
const overlaps = (a, b, m = 0) => a[0] < b[1] + m && a[1] > b[0] - m && a[2] < b[3] + m && a[3] > b[2] - m;

function inRing(r, s, t) {
  let c = false;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
    if ((r[i + 1] > t) !== (r[j + 1] > t) && s < ((r[j] - r[i]) * (t - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) c = !c;
  }
  return c;
}

/** The ring moved in by d with mitred corners (the centre line of walls d in from the footprint). */
function inset(r, d) {
  const n = r.length / 2, out = [];
  const edge = (i) => {
    const a = i * 2, b = ((i + 1) % n) * 2, ds = r[b] - r[a], dt = r[b + 1] - r[a + 1], len = Math.hypot(ds, dt);
    return { p: [r[a] - (dt / len) * d, r[a + 1] + (ds / len) * d], e: [ds / len, dt / len] };
  };
  for (let i = 0; i < n; i++) {
    const A = edge((i + n - 1) % n), B = edge(i), den = A.e[0] * B.e[1] - A.e[1] * B.e[0];
    if (Math.abs(den) < 1e-3) { out.push(...B.p); continue; }
    const k = ((B.p[0] - A.p[0]) * B.e[1] - (B.p[1] - A.p[1]) * B.e[0]) / den;
    out.push(A.p[0] + A.e[0] * k, A.p[1] + A.e[1] * k);
  }
  return out;
}

/** A door record (like Room.snap's) for an opening from u0 to u1 along edge k of ring r, h high, on the door level. */
function opening(room, r, k, u0, u1, h) {
  const n = r.length / 2, a = k * 2, b = ((k + 1) % n) * 2, ds = r[b] - r[a], dt = r[b + 1] - r[a + 1], len = Math.hypot(ds, dt);
  const es = ds / len, et = dt / len, u = (u0 + u1) / 2, qs = r[a] + es * u, qt = r[a + 1] + et * u;
  const [x, z] = room.at(qs, qt), [ex, ez] = room.axis(Math.atan2(-et, es));
  return { x, z, ex, ez, nx: ez, nz: -ex, y: room.y, level: null, w: u1 - u0, h, panels: false, frame: false, steps: false, edge: k, u, s: qs, t: qt, es, et };
}

override({ name: NAME }, function* (room) {
  room.levels = LEVELS.slice();
  room.names = NAMES.slice();
  const r = room.rand, ly = (i) => room.ly(i);
  const prints = [];
  for (let i = 0; i < LEVELS.length; i++) {
    prints.push(i <= L.L5 ? room.printAt(LEVELS[i]) : null);
    yield;
  }
  const deck = (i) => (i === L.L4 ? C.deck4 : C.deck);
  const ramps = RAMPS.map((q) => ({ ...q, rect: rampRect(q) }));
  const holes = (i) => ramps.filter((q) => q.from + 1 === i).map((q) => q.rect);
  // The cores, and on Levels 4 and 5 a cross aisle along the garden end.
  const keep = (i) => [LOBBY, NE_STAIR, LIFT, ...(i === L.L3 ? [W_CORE] : []), ...(i >= L.L4 ? [[SPLIT - 1, 4.2, -40, 40]] : [])];

  // Pedestrian doors and the portal lanes on Level 3, and the Level 5 lobby's doors to the Chan Centre forecourt: every
  // door before the perimeter walls, which leave their gaps.
  const r3 = prints[L.L3], n3 = r3.length / 2;
  for (const d of PED) room.door(d.s, d.t, { w: d.w, h: 2.2, frame: false, steps: false });
  room.door(L5_DOOR.s, L5_DOOR.t, { w: L5_DOOR.w, h: L5_DOOR.h, level: L.L5, frame: false, steps: false });
  for (let k = 0; k < n3; k++) {
    const a = k * 2, b = ((k + 1) % n3) * 2, ds = r3[b] - r3[a], dt = r3[b + 1] - r3[a + 1], len = Math.hypot(ds, dt);
    if (Math.min(r3[a], r3[b]) > -53 || Math.abs(dt) < len * 0.8) continue;
    for (const [ta, tb] of [PORTAL.exit, [PORTAL.entry[0], PORTAL.walk[1]]]) {
      const ua = (ta - r3[a + 1]) / (dt / len), ub = (tb - r3[a + 1]) / (dt / len);
      const u0 = Math.max(0.3, Math.min(ua, ub)), u1 = Math.min(len - 0.3, Math.max(ua, ub));
      if (u1 - u0 > 1) room.doors.push(opening(room, r3, k, u0, u1, PORTAL.h));
    }
  }

  yield;
  // Floors: Levels 1 to 3 over the whole footprint, Level 4 over it too (the lid of the garden part, under the soil),
  // Level 5 and the roof under the plaza only.
  for (let i = L.L1; i <= L.L5; i++) room.slab(i, null, { color: deck(i), under: C.ceiling, poly: prints[i === L.L4 ? L.L3 : i] });
  room.slab(L.PLAZA, null, { color: C.concrete, under: C.ceiling, y: LEVELS[L.L5] + 2.75, poly: prints[L.L5] });
  for (const q of ramps) {
    room.ramp(q.rect, ly(q.from), ly(q.from + 1), '+s', { color: deck(q.from), thick: 0.3 });
    room.hole(q.from + 1, q.rect);
  }

  for (let i = L.L1; i <= L.L5; i++) yield* level(i);
  yield* cores(room);

  function* level(i) {
    const y = ly(i), top = ceil(room, i), ring = prints[i], wall = inset(ring, 0.35), n = ring.length / 2;
    const ko = keep(i), up = ramps.filter((q) => q.from === i), down = holes(i), next = holes(i + 1);
    room.label(i, [-60, 60, -40, 40], NAMES[i]);
    yield;

    // Perimeter walls (door gaps on their level; at Level 3 the west core's shaft stands in for the wall). On Level 4
    // the north-facing wall (the far plaza end, facing back toward Marine Drive) carries the "Movement" mural, circles on
    // teal its whole length (UBC C+CP 2018: "the entire north-facing wall of Level Four").
    const dir = (k) => {
      const a = ((k + n) % n) * 2, b = ((k + 1 + n) % n) * 2, l = Math.hypot(ring[b] - ring[a], ring[b + 1] - ring[a + 1]);
      return [(ring[b] - ring[a]) / l, (ring[b + 1] - ring[a + 1]) / l];
    };
    // Where two walls meet, the inner faces cross 0.1 m (half a wall) times tan(turn / 2) short of the corner.
    const trimAt = (k) => {
      const [p, q] = [dir(k - 1), dir(k)], turn = Math.atan2(p[0] * q[1] - p[1] * q[0], p[0] * q[0] + p[1] * q[1]);
      return 0.1 * Math.tan(turn / 2) + 0.005;
    };
    for (let k = 0; k < n; k++) {
      yield;
      const a = k * 2, b = ((k + 1) % n) * 2, len = Math.hypot(ring[b] - ring[a], ring[b + 1] - ring[a + 1]);
      if (len < 0.3) continue;
      const gaps = room.doors.filter((d) => (d.level ?? L.L3) === i && d.edge === k).map((d) => [d.u, d.w + 0.1, d.h]);
      const [p, q] = [[wall[a], wall[a + 1]], [wall[b], wall[b + 1]]], wl = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const es = (q[0] - p[0]) / wl, et = (q[1] - p[1]) / wl;
      if (i === L.L3 && Math.abs(es) > 0.9 && p[1] > W_CORE[2] && p[1] < W_CORE[3] + 1 && Math.min(p[0], q[0]) < W_CORE[0] && Math.max(p[0], q[0]) > W_CORE[1]) {
        const u0 = (W_CORE[0] - p[0]) * es, u1 = (W_CORE[1] - p[0]) * es;
        gaps.push([(u0 + u1) / 2, Math.abs(u1 - u0) - 0.2, top]);
      }
      const breaks = Math.abs(es) < 0.9 ? [] : crossWalls(i).filter(([c, a, b]) => p[1] > a - 0.5 && p[1] < b + 0.5 && (c - p[0]) * (c - q[0]) < 0).map(([c]) => {
        const u = (c - p[0]) / es, h = 0.1 / Math.abs(es);
        return [u - h, u + h];
      });
      const mural = i === L.L4 && Math.abs(et) > 0.9 && p[0] > 45;
      wallRun(room, i, ...p, ...q, { y1: top - y, gaps, trim: [trimAt(k), trimAt(k + 1)], breaks, finish: mural ? { color: C.teal, top: top - y } : undefined });
      if (mural) {
        const cols = [C.orange, C.red, C.yellow, C.salmon];
        const t0 = Math.min(p[1], q[1]) + 1.4, t1 = Math.max(p[1], q[1]) - 1.4;
        let m = 0;
        for (let t = t0; t < t1; t += 2.3 + r() * 0.8, m++) {
          if (m % 4 === 3) yield;
          const rad = 0.6 + r() * 0.4;
          const ls = p[0] + ((t - p[1]) * es) / et, d = 0.105;
          disc(room, ls - et * d, y + rad + 0.25 + r() * Math.max(0, top - y - 2 * rad - 0.5), t + es * d, rad, cols[m % 4], Math.atan2(-et, es));
        }
        // Galvanized pipe guardrail in front of it, red and white delineators on the curb line.
        const gs = p[0] - 0.75, gl = t1 - t0 + 2;
        for (const h of [0.5, 1.0]) room.box(gs, (t0 + t1) / 2, y + h - 0.025, 0.05, 0.05, gl, C.galv, { solid: false });
        for (let t = t0 - 1; t <= t1 + 1.01; t += 1.5) room.box(gs, t, y, 0.06, 1.05, 0.06, C.galv, { solid: false });
        room.solid(gs, (t0 + t1) / 2, y + 0.2, y + 1.05, 0.06, gl, 0, POST);
        for (let t = t0; t <= t1; t += 6) { room.cyl(gs - 0.5, t, y, 0.05, 0.75, C.white, { solid: true }); room.cyl(gs - 0.5, t, y + 0.75, 0.05, 0.12, C.delineator, { solid: true }); }
      }
    }

    // Ramps up from here: side walls that follow the ramp; holes from the ramps up to here: guards along their sides
    // and across their low end.
    for (const q of up) {
      yield;
      const [s0, s1, t0, t1] = q.rect, h0 = ly(i), h1 = ly(i + 1);
      for (const tw of [t0 - 0.12, t1 + 0.12]) sideWall(s0, s1, tw, h0, h1, ceil(room, i));
    }
    for (const [s0, s1, t0, t1] of down) {
      for (const tw of [t0 - 0.12, t1 + 0.12]) guard(room, (s0 + s1) / 2, tw, y, s1 - s0, 1.05, 0.24, C.concrete);
      guard(room, s0 - 0.125, (t0 + t1) / 2, y, 0.25, 1.05, t1 - t0 + 0.5, C.concrete);
    }

    // Stalls: double-loaded rows on 2.6 m bays, each fully inside this level's floor and clear of the cores, ramps and
    // holes and of the aisles they block; lines, wheel stops, parked cars from the traffic fleet. Level 5 has the
    // accessible stalls facing the lobby and the EV chargers.
    const lines = new Set(), wallIn = inset(ring, 0.5);
    const busy = [...up.map((q) => q.rect), ...down, ...next].map((q) => [q[0] - 0.5, q[1] + 0.5, q[2] - 0.5, q[3] + 0.5]);
    const fill = i === L.L3 || i === L.L5 ? 0.42 : i === L.L1 ? 0.12 : 0.25;
    for (const row of ROWS) {
      const aisle = row.face > 0 ? [row.t[1], row.t[1] + 6.6] : [row.t[0] - 6.6, row.t[0]];
      for (let k = 0; k < BAYS; k++) {
        if (k % 4 === 0) yield;
        const s = S0 + k * BAY, rect = [s, s + BAY, row.t[0], row.t[1]];
        if (![[s, row.t[0]], [s + BAY, row.t[0]], [s, row.t[1]], [s + BAY, row.t[1]]].every(([a, c]) => inRing(wallIn, a, c))) continue;
        if (ko.some((o) => overlaps(rect, o, 0.3)) || busy.some((o) => overlaps(rect, o)) || busy.some((o) => overlaps([s, s + BAY, ...aisle], o, -0.6))) continue;
        stall(i, s, row, k);
      }
    }
    function stall(i, s, row, k) {
      const sc = s + BAY / 2, back = row.face > 0 ? row.t[0] : row.t[1], tm = (row.t[0] + row.t[1]) / 2;
      for (const e of [s, s + BAY]) {
        const key = e.toFixed(2) + ':' + row.t[0];
        if (lines.has(key)) continue;
        lines.add(key);
        room.box(e, tm + row.face * 0.5, y, 0.1, 0.01, DEPTH - 1.0, C.line);
      }
      room.box(sc, back + row.face * 0.55, y, 1.6, 0.12, 0.2, C.curb);
      const accessible = i === L.L5 && row.t[0] === -14.8 && s >= LOBBY[0] && s < LOBBY[1];
      const ev = i === L.L5 && (row.t[0] === -14.8 || row.t[0] === -9.6) && sc > LOBBY[1] + 0.5 && sc < LOBBY[1] + 0.5 + 5 * BAY;
      if (accessible) {
        room.box(sc, tm, y, 1.1, 0.012, 1.1, C.blue);
        room.box(sc, tm - 0.1, y, 0.12, 0.016, 0.42, C.white);
        room.box(sc - 0.12, tm + 0.12, y, 0.36, 0.016, 0.1, C.white);
        room.cyl(sc, tm + 0.25, y, 0.08, 0.016, C.white, { seg: 10 });
      }
      if (ev && row.t[0] === -14.8) {
        // One dual-port pedestal on the line between the back-to-back rows serves the stall on either side.
        room.box(sc, -9.6, y, 0.3, 1.35, 0.25, C.ev, { solid: true });
        for (const side of [-1, 1]) {
          room.box(sc, -9.6 + side * 0.13, y + 1.0, 0.18, 0.24, 0.01, C.black);
          room.box(sc, -9.6 + side * 0.15, y + 0.7, 0.16, 0.16, 0.05, C.white);
        }
      }
      if (ev) room.box(sc, back + row.face * 1.6, y, 0.12, 0.012, 1.2, C.ev);
      if (r() >= fill * (accessible || ev ? 0.6 : 1)) return;
      const T = CARS[Math.floor(r() * CARS.length)], p = Math.floor(r() * T.paints.length);
      const rot = (row.face > 0 ? Math.PI : 0) + (r() - 0.5) * 0.05, tc = back + row.face * (T.L / 2 + 0.3 + r() * Math.max(0, DEPTH - T.L - 0.45)), sj = sc + (r() - 0.5) * 0.25;
      warmCar(room, T, p);
      room.geometry(() => car(T, p).geo, sj, y, tc, rot);
      room.geometry(() => car(T, p).glass, sj, y, tc, rot, 'glass');
      room.solid(sj, tc, y + 0.25, y + Math.min(1.0, T.H - 0.45), T.W - 0.2, T.L - 0.2, rot);
    }

    // Columns on the aisle edges every three bays (round, banded: charcoal to 1.2 m, white, the black level band with
    // the level number), downstand beams across between them, strip lights over the aisles, a sprinkler main.
    const free = (s, t, m) => inRing(wallIn, s, t) && !ko.some((o) => inRect(o, s, t, m)) && ![...up.map((q) => q.rect), ...down, ...next].some((o) => inRect(o, s, t, m));
    for (let j = 0; j * GRID <= BAYS; j++) {
      const s = S0 + j * GRID * BAY;
      for (const t of COL_T) {
        yield;
        if (!free(s, t, 0.8)) continue;
        room.cyl(s, t, y, 0.3, 1.2, C.base, { solid: true, seg: 16 });
        room.cyl(s, t, y + 1.2, 0.3, 0.7, C.column, { solid: true, seg: 16 });
        room.cyl(s, t, y + 1.9, 0.3, 0.35, C.band, { solid: true, seg: 16 });
        room.cyl(s, t, y + 2.25, 0.3, top - y - 2.25, C.column, { solid: true, seg: 16 });
        for (const side of [-1, 1]) words(room, String(i + 1), s + side * 0.31, t, y + 2.075, 0, -side, 0.05);
      }
      // A beam across every run of floor at this column line that nothing rises through.
      let run = null;
      const flush = (t1) => {
        if (run && t1 - run > 1) room.box(s, (run + t1) / 2, top - 0.4, 0.4, 0.4, t1 - run, C.beam);
        run = null;
      };
      for (let t = -32; t <= 32; t += 0.25) {
        if (t % 8 === 0) yield;
        if (free(s, t, 0.5)) run ??= t;
        else flush(t - 0.25);
      }
      flush(32);
    }
    for (const [a0, a1] of Object.values(AISLES)) {
      const tm = (a0 + a1) / 2;
      let pipe = null;
      for (let j = 0; j * GRID < BAYS; j++) {
        yield;
        const s = S0 + (j * GRID + 1.5) * BAY;
        if (free(s, tm, 0.6)) room.light(s, tm, i, { power: j % 2 ? 0 : 0.3, range: 11, w: 1.2, d: 0.16, drop: i === L.L5 ? 0.25 : 0 });
      }
      for (let s = -50; s <= 52; s += 0.5) {
        if (s % 8 === 0) yield;
        const ok = free(s, tm + 1.2, 0.3);
        if (ok) pipe ??= s;
        if ((!ok || s >= 52) && pipe != null) {
          if (s - pipe > 2) room.box((pipe + s) / 2, tm + 1.2, top - 0.5, s - pipe, 0.1, 0.1, C.pipe);
          pipe = null;
        }
      }
    }
    yield;
    for (const sx of i <= L.L3 ? [-48.1, 47.9] : [0.9, 47.9]) {
      for (let t = -24; t <= 25; t += 7) if (free(sx, t, 0.6)) room.light(sx, t, i, { power: 0.2, range: 10, w: 1.2, d: 0.16, drop: i === L.L5 ? 0.25 : 0 });
    }

    // Level signs where the ramps arrive, and on Level 3 the pay station by the east pedestrian door, its "PAY BY
    // PLATE" wrap on the nearest column, lane lines from the portal and an EXIT over each pedestrian door.
    for (const q of ramps.filter((q) => q.from + 1 === i)) sign(room, i, q.rect[1] + 1.2, (q.rect[2] + q.rect[3]) / 2, -1, 0, 'LEVEL ' + (i + 1));
    yield;
    if (i === L.L3) {
      payStation(room, i, -50.9, -21.9, 1, 0);
      for (const t of [-11.5, -8.6, 1.45]) room.box(-50.5, t, y, 6, 0.01, 0.1, C.line);
      room.box(-50.5, -3.6, y, 6, 0.01, 0.12, C.hatch);
      for (const d of PED) sign(room, i, d.s + 0.9, d.t, 1, 0, 'EXIT', { both: false });
    }
    if (i === L.L5) for (let s = 5.6; s < 7.8; s += 0.6) room.box(s, (AISLES.A[0] + AISLES.A[1]) / 2, y, 0.3, 0.01, 6.2, C.hatch);
  }

  /** A wall along a ramp's side (t centre tw) on the level it climbs from: up to 1 m over the ramp, under the slab above. */
  function sideWall(s0, s1, tw, h0, h1, cap) {
    const n = 15, step = (s1 - s0) / n;
    for (let k = 0; k < n; k++) {
      const a = s0 + k * step, top = Math.min(h0 + ((k + 1) / n) * (h1 - h0) + 1.0, cap);
      guard(room, a + step / 2, tw, h0, step + 0.005, top - h0, 0.24, C.concrete);
    }
  }
});

