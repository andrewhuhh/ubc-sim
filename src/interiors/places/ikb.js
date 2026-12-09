import * as THREE from 'three';
import { override } from '../templates.js';
import { bake } from '../kits/place.js';
import { box as kbox, cyl as kcyl, legs, registerKit } from '../kits/parts.js';
import { indoorShops } from '../types/shops.js';
import { fitShop } from '../shopfit.js';
import { IKB_H } from '../../landmarks/ikb.js';

// Irving K. Barber Learning Centre, laid out from UBC's official floor maps (IKBLC accessibility guide, 2020 edition,
// vectorised and registered on the OSM footprint) and the 2023-2026 room program (UBC Library, Learning Commons,
// Chung | Lind Gallery, UBC Food Services). Sources and what could not be sourced: the IKB dossier in the Mapper drive
// (handoffs/UBCS-295). Local frame: s runs from the North Wing (-s) to the South Wing (+s), t from East Mall (-t) to
// Main Mall (+t). Level 1 is at grade on East Mall and a basement under Main Mall; Level 2 is the Main Mall door level.

const LEVELS = [-3.1, 0, 4.4, 8.8];
const [L1, L2, L3, L4] = [0, 1, 2, 3];
// The 1925 heritage core (landmarks/ikb.js draws its granite): the Concourse (Chapman) between BACK and RANGE, the
// front range (Peña, the entrance stair hall, Dodson) from RANGE to the Main Mall face.
const CORE = { s0: -6.4, s1: 28.1, back: -1.7, range: 14.1, hall: [4.8, 16.8] };
/** How far the ground outside the Agricultural Road door stands over Level 1, metres (terrain at the door's foot). */
const AG_SILL = 0.46;
const VOID = [4.8, 13.3, -12.8, -5.6], SLOT = [25.2, 27.2, -12.8, -5.6];
const C = {
  plaster: '#ece6d8', stone: '#d6c8a6', oak: '#8a6239', truss: '#3e2a1c', walnut: '#5a3a24', cherry: '#8a4a2e', maple: '#c9a272',
  white: '#ecebe6', grey: '#9a9c9a', charcoal: '#3a3c40', steel: '#8d949b', rail: '#b9c3c8', glass: '#cfe0e6', mustard: '#d4a334',
  sage: '#9aab8a', crimson: '#6e1f24', red: '#c8362f', maroon: '#7a2a2e', teal: '#2f6f73', slate: '#6f766c', terrazzo: '#c9c9c4',
  carpet: '#6b6e6a', olive: '#7a7a52', gold: '#b8902f', beige: '#cdbb9a', blueGrey: '#6d766c', lime: '#8ea33a', amber: '#e8b860',
};

registerKit({
  ikbLongTable: {
    foot: [3.6, 1.1, 0.76],
    build(L) {
      kbox(L, 3.6, 0.05, 1.1, 0, 0.72, 0, C.charcoal);
      kbox(L, 3.5, 0.06, 1.0, 0, 0.66, 0, C.oak);
      for (const x of [-1.6, 1.6]) kbox(L, 0.12, 0.66, 0.9, x, 0, 0, C.oak);
      for (const x of [-1.2, 0, 1.2]) {
        kcyl(L, 0.02, 0.02, 0.32, x, 0.77, 0, C.steel);
        kcyl(L, 0.05, 0.16, 0.12, x, 1.06, 0, '#f4f1e8');
      }
    },
  },
  ikbMacRow: {
    foot: [3.6, 0.9, 0.76],
    build(L) {
      kbox(L, 3.6, 0.05, 0.9, 0, 0.72, 0, '#d8d4c8');
      legs(L, 3.6, 0.9, 0.72, C.steel);
      for (const x of [-1.2, 0, 1.2]) {
        kbox(L, 0.62, 0.42, 0.03, x, 0.95, -0.2, '#d9dbdd');
        kbox(L, 0.56, 0.32, 0.01, x, 1.0, -0.18, '#30363e');
        kbox(L, 0.06, 0.2, 0.06, x, 0.77, -0.24, '#d9dbdd');
      }
    },
  },
  ikbClubChair: {
    foot: [0.85, 0.85, 0.8],
    build(L) {
      kbox(L, 0.85, 0.42, 0.8, 0, 0, 0, '#6b3e22');
      kbox(L, 0.85, 0.4, 0.18, 0, 0.42, -0.31, '#5e341c');
      for (const x of [-0.36, 0.36]) kbox(L, 0.14, 0.24, 0.8, x, 0.42, 0, '#5e341c');
    },
  },
  ikbSlatChair: {
    foot: [0.5, 0.5, 0.95],
    build(L) {
      kbox(L, 0.48, 0.05, 0.46, 0, 0.44, 0, C.oak);
      legs(L, 0.48, 0.46, 0.44, C.oak);
      for (const x of [-0.16, 0, 0.16]) kbox(L, 0.06, 0.48, 0.03, x, 0.48, -0.21, C.oak);
      kbox(L, 0.48, 0.06, 0.04, 0, 0.92, -0.21, C.oak);
    },
  },
  ikbRoundTable: {
    foot: [1.5, 1.5, 0.75],
    build(L) {
      kcyl(L, 0.75, 0.75, 0.04, 0, 0.71, 0, C.white, 16);
      kcyl(L, 0.05, 0.05, 0.71, 0, 0, 0, C.charcoal);
      kcyl(L, 0.3, 0.3, 0.03, 0, 0, 0, C.charcoal, 12);
    },
  },
  ikbCafeTable: {
    foot: [0.7, 0.7, 0.75],
    build(L) {
      kcyl(L, 0.35, 0.35, 0.03, 0, 0.72, 0, '#f4f4f2', 14);
      kcyl(L, 0.04, 0.04, 0.72, 0, 0, 0, C.charcoal);
    },
  },
  ikbBlackChair: {
    foot: [0.45, 0.45, 0.85],
    build(L) {
      kbox(L, 0.44, 0.04, 0.42, 0, 0.44, 0, '#1f2124');
      legs(L, 0.44, 0.42, 0.44, '#1f2124', 0.025);
      kbox(L, 0.44, 0.4, 0.04, 0, 0.48, -0.19, '#1f2124');
    },
  },
  ikbCarrel: {
    foot: [1.0, 0.8, 1.4],
    build(L) {
      kbox(L, 1.0, 0.04, 0.7, 0, 0.72, 0.05, C.maple);
      for (const x of [-0.49, 0.49]) kbox(L, 0.03, 1.4, 0.8, x, 0, 0, C.maple);
      kbox(L, 1.0, 0.68, 0.03, 0, 0.72, -0.38, C.maple);
      kbox(L, 0.44, 0.04, 0.42, 0, 0.44, 0.55, '#1f2124');
    },
  },
  ikbStack: {
    foot: [2.7, 0.6, 2.1],
    build(L) {
      kbox(L, 2.7, 2.1, 0.04, 0, 0, 0, C.steel);
      for (const x of [-1.33, 1.33]) kbox(L, 0.05, 2.1, 0.6, x, 0, 0, '#8a2a2a');
      const books = ['#7a3a2a', '#2f4f6f', '#c8b07a', '#3f5f3f', '#8a7a6a', '#5a2a4a'];
      for (let r = 0; r < 6; r++) {
        kbox(L, 2.6, 0.02, 0.58, 0, 0.08 + r * 0.34, 0, C.steel);
        for (const z of [-0.15, 0.15]) kbox(L, 2.5, 0.26, 0.22, 0, 0.1 + r * 0.34, z, books[(r + (z > 0 ? 3 : 0)) % books.length]);
      }
    },
  },
  ikbLantern: {
    foot: [0.6, 0.6, 0],
    build(L) {
      kbox(L, 0.03, 2.2, 0.03, 0, 1.0, 0, '#1e1a16');
      kcyl(L, 0.3, 0.24, 0.9, 0, 0.1, 0, C.amber, 8);
      kcyl(L, 0.32, 0.32, 0.06, 0, 1.0, 0, '#1e1a16', 8);
      kcyl(L, 0.26, 0.26, 0.06, 0, 0.06, 0, '#1e1a16', 8);
    },
  },
  ikbTiers: {
    foot: [1.0, 1.0, 0],
    build(L) {
      kbox(L, 0.9, 0.03, 0.4, 0, 0.75, 0.1, C.maple);
      kbox(L, 0.5, 0.05, 0.5, 0, 0.44, -0.3, '#b52a2a');
      kbox(L, 0.5, 0.45, 0.06, 0, 0.48, -0.55, '#b52a2a');
    },
  },
});

/** One storey's walls drawn so far, by axis line, so two rooms sharing a wall draw it once. */
class Walls {
  constructor(room) {
    this.room = room;
    this.done = new Map();
  }

  /** An axis-aligned wall on level from (s0, t0) to (s1, t1), minus what is drawn there already; gaps are [at, width] along it. */
  line(level, s0, t0, s1, t1, { gaps = [], color = C.white, h = null, y = 0, glass = false } = {}) {
    const along = t0 === t1, at = along ? t0 : s0, [a0, a1] = along ? [Math.min(s0, s1), Math.max(s0, s1)] : [Math.min(t0, t1), Math.max(t0, t1)];
    const key = level + (along ? 't' : 's') + at.toFixed(2), have = this.done.get(key) || [];
    let spans = [[a0, a1]];
    for (const [b0, b1] of have) spans = spans.flatMap(([c0, c1]) => (b1 <= c0 || b0 >= c1 ? [[c0, c1]] : [[c0, b0], [b1, c1]].filter(([x, z]) => z - x > 0.05)));
    have.push([a0, a1]);
    this.done.set(key, have);
    for (const [c0, c1] of spans) {
      const g = gaps.filter(([u]) => u > c0 && u < c1).map(([u, w]) => [u - c0, w]);
      if (glass) {
        const R = this.room, hh = h ?? R.top(level) - R.ly(level), m = (c0 + c1) / 2, len = c1 - c0;
        const [s, t] = along ? [m, at] : [at, m];
        R.box(s, t, R.ly(level) + y, along ? len : 0.05, hh, along ? 0.05 : len, C.glass, { mat: 'glass' });
        for (let u = c0; u <= c1 + 0.01; u += 1.5) R.box(along ? u : at, along ? at : u, R.ly(level) + y, 0.06, hh, 0.06, C.steel);
        R.solid(s, t, R.ly(level) + y, R.ly(level) + y + hh, along ? len : 0.1, along ? 0.1 : len);
        continue;
      }
      if (along) this.room.wall(level, c0, at, c1, at, { gaps: g, color, h, y });
      else this.room.wall(level, at, c0, at, c1, { gaps: g, color, h, y });
    }
  }

  /** A room's four walls inside rect [s0, s1, t0, t1]; doors are { s0 | s1 | t0 | t1: [at, width?], ... } lists, open lists sides to leave out, outer walls (on the shell) are left out. */
  rect(level, [s0, s1, t0, t1], { doors = {}, open = [], color = C.white, glass = [] } = {}) {
    const R = this.room, outer = (s, t) => !R.inside(s, t);
    const sides = {
      t0: [s0, t0, s1, t0, (s0 + s1) / 2, t0 - 0.8], t1: [s0, t1, s1, t1, (s0 + s1) / 2, t1 + 0.8],
      s0: [s0, t0, s0, t1, s0 - 0.8, (t0 + t1) / 2], s1: [s1, t0, s1, t1, s1 + 0.8, (t0 + t1) / 2],
    };
    for (const [k, [a, b, c, d, ps, pt]] of Object.entries(sides)) {
      if (open.includes(k) || outer(ps, pt)) continue;
      this.line(level, a, b, c, d, { gaps: (doors[k] || []).map((g) => (Array.isArray(g) ? [g[0], g[1] ?? 1.8] : [g, 1.8])), color, glass: glass.includes(k) });
    }
  }
}

// One generator per part of the building, each compiled when the build reaches it: as one function the layout took
// milliseconds to compile in the step that opened it.
override({ name: 'Irving K. Barber Learning Centre' }, function* (room, entry) {
  room.levels = LEVELS.slice();
  room.names = ['Level 1', 'Level 2', 'Level 3', 'Level 4'];
  const kit = kitFor(room);
  yield* core(room, kit);
  yield* levelOne(room, kit);
  yield* levelTwo(room, entry, kit);
  yield* levelThree(room, kit);
  yield* southWing(room, kit);
});

/** The layout's shared helpers, drawing into room. */
function kitFor(room) {
  const W = new Walls(room), ly = (f) => room.ly(f), top = (f) => room.top(f);
  const fin = (f, [s0, s1, t0, t1], color) => room.box((s0 + s1) / 2, (t0 + t1) / 2, ly(f), s1 - s0, 0.02, t1 - t0, color);
  const label = (f, r, name) => room.label(f, r, name);
  const sign = (f, s, t, text, { rot = 0, color = '#c9ccce' } = {}) => {
    room.box(s, t, ly(f) + 1.55, 0.6, 0.5, 0.03, color, { rot });
    room.box(s, t, ly(f) + 1.78, 0.4, 0.08, 0.035, '#3a3c40', { rot });
  };
  const lights = (f, [s0, s1, t0, t1], step = 7, o = {}) => {
    for (let s = s0 + step / 2; s < s1; s += step) for (let t = t0 + step / 2; t < t1; t += step) if (room.inside(s, t)) room.light(s, t, f, { power: 0.45, range: step * 1.6, w: 1.2, d: 0.3, ...o });
  };
  const column = (f, s, t, h = null, r = 0.42, color = C.white) => room.cyl(s, t, ly(f), r, h ?? top(f) - ly(f), color, { solid: true, seg: 14 });
  const rail = (f, s0, t0, s1, t1) => {
    const along = t0 === t1, len = along ? Math.abs(s1 - s0) : Math.abs(t1 - t0), m = [(s0 + s1) / 2, (t0 + t1) / 2];
    room.box(m[0], m[1], ly(f), along ? len : 0.03, 1.05, along ? 0.03 : len, C.glass, { mat: 'glass', solid: true });
    room.box(m[0], m[1], ly(f) + 1.05, along ? len + 0.05 : 0.06, 0.05, along ? 0.06 : len + 0.05, C.steel);
  };
  const ring = (f, [s0, s1, t0, t1], skip = []) => {
    if (!skip.includes('t0')) rail(f, s0, t0, s1, t0);
    if (!skip.includes('t1')) rail(f, s0, t1, s1, t1);
    if (!skip.includes('s0')) rail(f, s0, t0, s0, t1);
    if (!skip.includes('s1')) rail(f, s1, t0, s1, t1);
  };
  const cls = function* (f, r, name, { rows = 5, face = '-s', doors = {} } = {}) {
    W.rect(f, r, { doors, color: C.white });
    label(f, r, name);
    const [s0, s1, t0, t1] = r, along = face[1] === 's';
    const front = face[0] === '-' ? (along ? s0 : t0) : along ? s1 : t1, dir = face[0] === '-' ? 1 : -1;
    if (along) {
      room.box(front + dir * 0.15, (t0 + t1) / 2, ly(f) + 0.9, 0.05, 1.3, Math.min(4, t1 - t0 - 2), '#f1f3f4');
      bake(room, 'lectern', front + dir * 1.6, (t0 + t1) / 2, f, { rot: dir > 0 ? -Math.PI / 2 : Math.PI / 2 });
      for (let k = 0; k < rows; k++) {
        for (let t = t0 + 1.4; t < t1 - 1.2; t += 0.9) bake(room, 'chair', front + dir * (3.4 + k * 1.3), t, f, { rot: dir > 0 ? -Math.PI / 2 : Math.PI / 2 });
        yield;
      }
    } else {
      room.box((s0 + s1) / 2, front + dir * 0.15, ly(f) + 0.9, Math.min(4, s1 - s0 - 2), 1.3, 0.05, '#f1f3f4');
      for (let k = 0; k < rows; k++) {
        for (let s = s0 + 1.4; s < s1 - 1.2; s += 0.9) bake(room, 'chair', s, front + dir * (3.4 + k * 1.3), f, { rot: dir > 0 ? Math.PI : 0 });
        yield;
      }
    }
  };
  const rm = (f, r, name, o = {}) => { W.rect(f, r, { color: C.white, ...o }); label(f, r, name); };
  return { W, ly, top, fin, label, sign, lights, column, rail, ring, cls, rm };
}

/** The shell, the entrances, the lifts and stairs through every level and the heritage core. */
function* core(room, { W, ly, top, label, column, rail, ring }) {
  // Entrances, placed before the shell so its walls open across them: East Mall doors at grade on Level 1, the heritage
  // door on Level 2 up the landmark's granite steps, the Agricultural Road door on Level 1 at the foot of the south-east
  // stair tower and the South Wing's Learners' Walk door. Agricultural Road stands about half a metre over Level 1
  // there, so that door is that much taller and opens onto a landing with a step down inside.
  room.doors = [];
  room.door(10.5, -29.66, { w: 3.6, level: L1 });
  room.door(10.8, 29.66, { w: 2.6, h: 3.0, frame: false, steps: false });
  room.door(65.44, -25.4, { w: 2.2, h: 2.2 + AG_SILL, level: L1 });
  room.door(68.4, 18.6, { w: 2.2 });
  yield* room.shelling({ wall: C.white, floor: C.carpet, ceiling: '#f1efe9', windows: true, grade: LEVELS[L1], band: (i, hh, s, t) => (i === L1 && t > -20 ? null : [0.15, hh - 0.35]) });

  yield;

  // ---------- Vertical circulation, every level ----------
  for (const s of [22.6, 25.2]) room.lift(s, -19.5, { rot: 0 });
  W.rect(L1, [21.2, 27.4, -23.2, -19.8], { open: ['t1'] });
  for (const f of [L2, L3, L4]) W.rect(f, [21.2, 27.4, -23.2, -19.8], { open: ['t1'] });
  room.lift(-12.2, -7.2, { rot: 0 });
  for (const f of [L1, L2, L3, L4]) W.rect(f, [-14.6, -9.8, -11.4, -7.6], { open: ['t1'], color: C.white });

  yield;
  // The feature stair from the East Mall lobby to the Level 2 foyer (no supports between floors, glass balustrades).
  room.stairs(L1, [5.6, 16.4, -25.4, -19.3], '+t', { color: '#7c8186', rail: C.steel });
  ring(L2, [5.6, 16.4, -25.4, -19.3], ['t1']);
  // The atrium stair: scissor flights beside the void, Level 2 to 3 rising toward East Mall, 3 to 4 back again.
  room.stairs(L2, [13.4, 16.6, -12.8, -5.6], '-t', { color: '#7c8186', rail: C.steel });
  room.stairs(L3, [17.4, 20.6, -12.8, -5.6], '+t', { color: '#7c8186', rail: C.steel });
  for (const f of [L3, L4]) {
    room.void(f, VOID);
    room.void(f, SLOT);
    ring(f, [VOID[0], 20.8, VOID[2], VOID[3]], f === L3 ? ['t0'] : []);
    ring(f, SLOT, ['s1']);
  }
  room.void(L4, [13.4, 16.6, -12.8, -5.6]);
  for (const [s, t] of [[4.2, -13.6], [13.9, -13.6], [4.2, -4.8], [21.6, -4.8], [21.6, -13.6]]) for (const f of [L1, L2, L3, L4]) if (f > L1 || t < -15) column(f, s, t);
  yield;
  // John Nutter's "Atrium": 57 etched starfire-glass panels hung from steel rings down the void to Level 2.
  {
    const cs = (VOID[0] + VOID[1]) / 2, ct = (VOID[2] + VOID[3]) / 2, ceil = top(L4);
    for (const [r, y] of [[2.6, ceil - 0.2], [1.9, ceil - 0.6], [1.2, ceil - 1.0]]) room.add(() => new THREE.TorusGeometry(r, 0.035, 4, 32).rotateX(Math.PI / 2), C.steel, cs, y, ct);
    for (let k = 0; k < 57; k++) {
      const a = k * 2.39996, r = 0.5 + ((k * 37) % 21) / 10, len = 2.5 + ((k * 53) % 70) / 10;
      room.box(cs + Math.cos(a) * r, ct + Math.sin(a) * r, ceil - 0.3 - len, 0.32, len, 0.012, '#e8f2f0', { mat: 'glass', rot: a });
    }
    room.box(cs, ct, 0, 1.6, 0.35, 1.6, C.charcoal, { solid: true });
  }

  yield;
  // The south-east stair tower (Belle Verre, 200 blown-glass plates down its crimson walls) and the other stairs.
  const flights = (rect, dirs, levels = [L1, L2, L3]) => levels.forEach((f, k) => {
    const [s0, s1, t0, t1] = rect, half = (s1 - s0) / 2 - 0.1, r = k % 2 ? [s0 + half + 0.2, s1, t0 + 1.4, t1 - 1.4] : [s0, s0 + half, t0 + 1.4, t1 - 1.4];
    room.stairs(f, r, dirs[k % 2], { color: '#d9d6cf', rail: C.steel });
  });
  const tower = (rect, color, name, levels) => {
    for (const f of levels) {
      W.rect(f, rect, { color, doors: { t1: [[(rect[0] + rect[1]) / 2, 1.6]] } });
      label(f, rect, name);
    }
  };
  flights([58.8, 65.0, -29.2, -21.6], ['-t', '+t']);
  tower([58.8, 65.0, -29.2, -21.6], C.crimson, 'South-east stair', [L1, L2, L3, L4]);
  // The Agricultural Road door's landing at the ground outside, and its step down to Level 1.
  room.box(64.15, -25.4, ly(L1), 2.5, AG_SILL, 3.2, C.terrazzo);
  room.box(62.65, -25.4, ly(L1), 0.5, AG_SILL / 2, 3.2, C.terrazzo);
  for (const f of [L1, L2, L3, L4]) for (let k = 0; k < 9; k++) room.box(60.2 + (k % 3) * 1.6, -28.95, ly(f) + 0.6 + Math.floor(k / 3) * 1.2, 1.1, 0.9, 0.05, ['#e8c13a', '#e86a2a', '#c8362f', '#3f9a6a', '#2f8a9a', '#3a5ab0', '#7a4aa0', '#d85a8a', '#f0e070'][(k + f * 4) % 9], { mat: 'glow' });
  yield;
  flights([59.8, 64.4, 10.4, 17.2], ['+t', '-t']);
  tower([59.8, 64.4, 10.4, 17.2], C.white, 'South stair', [L1, L2, L3, L4]);
  yield;
  flights([-58.6, -53.4, -24.2, -16.2], ['+t', '-t']);
  tower([-58.6, -53.4, -24.2, -16.2], C.white, 'North stair', [L1, L2, L3, L4]);
  yield;
  flights([-58.6, -53.4, 5.2, 13.2], ['-t', '+t']);
  tower([-58.6, -53.4, 5.2, 13.2], C.white, 'North stair', [L1, L2, L3, L4]);
  yield;
  flights([-22.2, -15.6, -29.2, -21.4], ['+t', '-t'], [L3]);
  tower([-22.2, -15.6, -29.2, -21.4], C.white, 'Library Stairwell', [L3, L4]);

  yield;
  // ---------- The heritage core ----------
  // Its granite walls stand inside the footprint (landmarks/ikb.js); interior walls face them a hand's width off.
  const heritage = (f, h = null) => {
    W.line(f, CORE.s0 + 0.3, CORE.back - 0.25, CORE.s1 - 0.3, CORE.back - 0.25, { color: C.white, h, gaps: f === L2 ? [[1, 2], [10.8, 3], [21, 2]] : f === L3 ? [[1, 2], [10.8, 3], [21, 2]] : f === L4 ? [] : [[10.8, 2]] });
    W.line(f, CORE.s0 + 0.3, CORE.back + 0.25, CORE.s1 - 0.3, CORE.back + 0.25, { color: f === L3 || f === L4 ? C.stone : C.plaster, h, gaps: f === L2 ? [[1, 2], [10.8, 3], [21, 2]] : f === L3 ? [[1, 2], [10.8, 3], [21, 2]] : f === L4 ? [] : [[10.8, 2]] });
  };
  for (const f of [L1, L2, L3, L4]) {
    heritage(f);
    yield;
  }
  for (const f of [L1, L2]) for (const s of [CORE.s0 - 0.25, CORE.s1 + 0.25]) W.line(f, s, CORE.back, s, 19.4, { color: C.white, gaps: f === L2 ? [[4, 2]] : [] });

  yield;
}

/** Level 1. */
function* levelOne(room, { W, ly, top, fin, label, sign, lights, cls }) {
  // ================= Level 1 =================
  label(L1, [CORE.s0, 27.4, -29.66, -15], 'East Mall lobby');
  fin(L1, [-6.2, 27.2, -29.4, -15.2], C.slate);
  W.rect(L1, [CORE.s0, 27.4, -29.66, -15], { doors: { t1: [[-2, 2.2], [11, 2.4], [22, 2.2]], s0: [[-22, 2]], s1: [[-17, 3]] } });
  bake(room, 'directory', 2, -27.6, L1);
  room.box(-4.8, -21.2, ly(L1) + 0.9, 0.05, 1.5, 1.5, '#9ccab8', { mat: 'glass' });
  sign(L1, 18.6, -28.8, 'Glass Bookcases');
  for (const s of [-1.5, 2.5, 18.8]) bake(room, 'benchSlat', s, -17.2, L1);
  lights(L1, [CORE.s0, 27.4, -29.66, -15], 6);
  yield;
  // Rare Books & Special Collections and University Archives (reading room on Level 1), the George Bowering Reading Room
  // (2026, in the former Chung Collection room 111), CTLT, the Digitization Centre.
  const rbsc = [0.9, 18.9, -15, 3.2];
  W.rect(L1, rbsc, { doors: { t0: [[10, 2]] }, color: C.white });
  label(L1, rbsc, 'Rare Books and Special Collections');
  fin(L1, rbsc, '#7b7f7c');
  for (let s = 4; s < 17; s += 4.2) for (const t of [-10, -4]) { bake(room, 'readingTable', s, t, L1); room.spot('seat', s, t + 1.0, L1); }
  for (let s = 3; s < 17; s += 3.6) bake(room, 'displayCase', s, 1.6, L1);
  W.rect(L1, [18.9, 27.4, -15, -4.3], { doors: { s0: [[-10, 1.2]] } });
  label(L1, [18.9, 27.4, -15, -4.3], 'RBSC 112');
  W.rect(L1, [CORE.s0, 0.9, -15, 3.2], { doors: { t0: [[-2.5, 1.8]], s1: [[-6, 1.2]] } });
  label(L1, [CORE.s0, 0.9, -15, 3.2], 'University Archives');
  for (let t = -13; t < 1; t += 1.3) bake(room, 'stackRange', -3.0, t, L1, { y: 0.02 });
  yield;
  const bowering = [5.2, 17.3, 3.2, 16.4];
  W.rect(L1, bowering, { doors: { t0: [[11, 2]] }, color: C.white });
  label(L1, bowering, 'George Bowering Reading Room');
  fin(L1, bowering, '#8d8d88');
  for (const t of [5.2, 15.8]) for (let s = 6.2; s < 16.8; s += 1.1) room.box(s, t, ly(L1), 1.0, 2.6, 0.4, C.cherry);
  for (const t of [8.5, 11.5]) { bake(room, 'longTable', 11.2, t, L1); room.spot('table', 11.2, t, L1); }
  W.rect(L1, [17.3, 27.4, 3.2, 13.4], { doors: { t0: [[22, 1.8]] } });
  label(L1, [17.3, 27.4, 3.2, 13.4], 'Centre for Teaching, Learning and Technology');
  W.rect(L1, [CORE.s0, 5.2, 3.2, 29.4], { doors: { t0: [[0, 1.8]] } });
  label(L1, [CORE.s0, 5.2, 3.2, 29.4], 'Digitization Centre');
  for (let t = 6; t < 26; t += 4) bake(room, 'officeDesk', -0.6, t, L1);
  fin(L1, [CORE.s0 + 0.3, 27.2, -15, 3.2], C.terrazzo);
  yield;
  // North Wing: the ASRS vault (four cranes in 45 ft racks, two storeys from here up through Level 2), the rare-collections
  // vault and the staff wing (room 142).
  const asrs = [-68.4, -17.2, -14.6, 3.6];
  W.rect(L1, asrs, { color: '#cfd2d4' });
  W.rect(L2, [-68.4, -14.2, -14.6, 6.2], { color: '#cfd2d4', glass: ['t0'] });
  room.void(L2, [-68.2, -17.4, -14.4, 3.4]);
  label(L1, asrs, 'Automated Storage and Retrieval System');
  label(L2, [-68.4, -14.2, -14.6, 6.2], 'Automated Storage and Retrieval System');
  for (const t of [-12.2, -7.6, -3.0, 1.4]) {
    room.box(-42.8, t, ly(L1), 50, top(L2) - ly(L1) - 0.2, 1.4, '#7f8a92');
    for (let s = -66; s < -19; s += 0.9) room.box(s, t, ly(L1) + 0.2, 0.04, top(L2) - ly(L1) - 0.6, 1.42, '#5b646b');
    yield;
  }
  for (const [s, t] of [[-50, -9.9], [-36, -5.3], [-28, -0.8], [-58, -9.9]]) {
    room.box(s, t, ly(L1), 0.6, top(L2) - ly(L1) - 0.3, 0.8, '#e8b52a');
    room.box(s, t, top(L2) - 0.6, 0.8, 0.3, 4.6, '#e8b52a');
  }
  W.rect(L1, [-58.8, -16.6, -29.4, -17], { doors: { t1: [[-40, 1.8], [-28, 1.8]] } });
  label(L1, [-58.8, -16.6, -29.4, -17], 'Library staff (142)');
  W.rect(L1, [-58.4, -16.6, 3.6, 19.4], { color: '#cfd2d4', doors: { s1: [[10, 1.6]] } });
  label(L1, [-58.4, -16.6, 3.6, 19.4], 'Rare collections vault');
  label(L1, [-17.2, CORE.s0, -17, 19.4], 'North Wing corridor');
  yield;
  // South Wing: the 1st Floor Learning Concourse along the classrooms (cherry-clad columns, lime banquettes, high tops).
  const conc1 = [27.4, 68.2, -19, -15];
  label(L1, conc1, '1st Floor Learning Concourse');
  fin(L1, [27.4, 58.6, -19, -15], C.terrazzo);
  W.line(L1, 27.4, -19, 58.8, -19, { gaps: [[33, 1.6], [42.3, 1.6], [47.9, 1.6], [53.6, 1.6]], color: '#d9cdb6' });
  for (const [a, b, n] of [[27.4, 39.2, 'Washrooms'], [39.2, 45.3, 'Classroom 156'], [45.3, 50.6, 'Classroom 157'], [50.6, 56.6, 'Classroom 158']]) {
    W.rect(L1, [a, b, -29.66, -19], { color: '#d9cdb6' });
    label(L1, [a, b, -29.66, -19], n);
    if (b - a < 8) for (let r = 0; r < 3; r++) for (let s = a + 1.2; s < b - 0.8; s += 1.2) bake(room, 'chair', s, -26 + r * 2, L1, { rot: Math.PI });
    yield;
  }
  for (const s of [31, 36, 41]) { room.box(s, -15.6, ly(L1), 3.0, 0.45, 0.7, C.lime, { solid: true }); room.box(s, -15.2, ly(L1) + 0.45, 3.0, 0.5, 0.16, C.lime); room.spot('seat', s, -15.9, L1, { heading: Math.PI }); }
  for (const s of [30, 34, 38]) room.box(s, -17.4, ly(L1), 0.5, top(L1) - ly(L1), 0.5, C.cherry, { solid: true });
  lights(L1, conc1, 5);
  yield* cls(L1, [27.4, 41.2, -15, -6], 'Parliamentary Classroom 155', { face: '-t', rows: 4, doors: { s1: [[-10.5, 1.6]] } });
  yield* cls(L1, [27.4, 41.2, -6, 3.2], 'Moresby Classroom 185', { face: '+t', rows: 4, doors: { s1: [[-1.5, 1.6]] } });
  label(L1, [41.2, 47, -15, 10], '1st Floor Learning Concourse');
  for (let t = -12; t < 8; t += 3.2) { bake(room, 'highTable', 44, t, L1); room.spot('stand', 44.8, t, L1); }
  yield;
  // The Victoria Learning Theatre (182): a fan of curved maple tiers with red tablet chairs, entered from the concourse.
  const thr = [47, 68.2, -15, 10];
  W.rect(L1, thr, { color: C.maple, doors: { s0: [[-12.5, 1.6], [7.5, 1.6]] } });
  label(L1, thr, 'Victoria Learning Theatre 182');
  fin(L1, thr, '#7d847c');
  room.box(48.2, -2.5, ly(L1), 1.6, 0.25, 12, C.maple, { solid: true });
  bake(room, 'lectern', 49.2, -2.5, L1, { rot: -Math.PI / 2 });
  room.box(47.15, -2.5, ly(L1) + 0.9, 0.05, 1.8, 6, '#f1f3f4');
  for (let k = 0; k < 7; k++) {
    const r = 5 + k * 1.15, rise = 0.13 * (k + 1), n = Math.round(r * 1.3);
    for (let i = 0; i <= n; i++) {
      const a = -0.95 + (1.9 * i) / n, s = 48.6 + Math.cos(a) * r, t = -2.5 + Math.sin(a) * r;
      if (s > 67.6 || t < -14.4 || t > 9.4) continue;
      room.box(s, t, ly(L1), 0.95, rise, 1.15, '#7d847c', { rot: -a, solid: true });
      bake(room, 'ikbTiers', s, t, L1, { y: rise, rot: Math.PI / 2 - a, solid: false });
    }
    yield;
  }
  lights(L1, thr, 6, { power: 0.35 });
  W.rect(L1, [47, 53, -15, -9], { doors: { t1: [[49, 1]] } });
  label(L1, [47, 53, -15, -9], 'Control room 181');
  yield;
  // Emerging Media Lab (183) at the end of the wing: chroma-green walls, screens on stands.
  label(L1, [58.6, 68.2, -21.6, -15], 'Emerging Media Lab 183');
  W.rect(L1, [58.6, 68.2, -21.4, -15], { color: '#3aa64a', doors: { s0: [[-18, 1.6]] } });
  for (const s of [61, 64, 66.6]) { room.box(s, -16.2, ly(L1), 0.6, 1.0, 0.5, C.charcoal); room.box(s, -16.2, ly(L1) + 1.0, 1.3, 0.75, 0.06, '#1c2024'); }
  yield;
  // The group study rooms 192 to 195 and 191 along the Learners' Walk side.
  W.line(L1, 34.2, 15.2, 59.8, 15.2, { gaps: [[38, 1], [42.5, 1], [46, 1], [49.5, 1], [53.5, 1]] });
  label(L1, [27.4, 59.8, 10, 15.2], '1st Floor Learning Concourse');
  for (const [a, b, n] of [[34.2, 40.4, 'Study room 191'], [40.4, 44.4, 'Study room 192'], [44.4, 48, 'Study room 193'], [48, 51.6, 'Study room 194'], [51.6, 55.6, 'Study room 195']]) {
    W.rect(L1, [a, b, 15.2, 20.6], { color: '#efece6' });
    label(L1, [a, b, 15.2, 20.6], n);
    bake(room, 'tableSet', (a + b) / 2, 18, L1);
    room.spot('table', (a + b) / 2, 18, L1);
  }
  yield;
  for (let s = 29; s < 58; s += 3.4) { bake(room, 'booth', s, 12.6, L1); room.spot('seat', s, 12.6, L1); }
  W.line(L1, 27.4, 10, 47, 10, { gaps: [[32, 2], [44, 2]] });
  W.line(L1, 41.2, -15, 41.2, 10, { gaps: [[-10.5, 1.6], [-1.5, 1.6], [6, 1.6]] });

  yield;
}

/** Level 2. */
function* levelTwo(room, entry, { W, ly, top, fin, label, sign, lights, column, rail, cls, rm }) {
  // ================= Level 2 =================
  // The foyer: the open "2nd Floor Learning Concourse" over the lobby stair, refurbished 2023 (grey and olive carpet,
  // mustard and sage booths, white round tables), printers and PCs, exhibits.
  const foyer = [CORE.s0, 27.4, -29.66, CORE.back];
  label(L2, foyer, '2nd Floor Learning Concourse');
  fin(L2, [-6.2, 5.2, -29.4, -2.2], C.olive);
  fin(L2, [16.8, 27.2, -18.8, -2.2], C.olive);
  W.rect(L2, foyer, { open: ['t1'], doors: { s0: [[-22, 2], [-8, 2]], s1: [[-17, 3], [-6, 3]] } });
  for (const [s, t] of [[-2.5, -24], [0.5, -24], [-2.5, -20], [0.5, -20]]) { bake(room, 'ikbRoundTable', s, t, L2); for (const a of [0, 1.57, 3.14, 4.71]) bake(room, 'ikbBlackChair', s + Math.cos(a) * 1.05, t + Math.sin(a) * 1.05, L2, { rot: -a - Math.PI / 2 }); room.spot('table', s, t, L2); }
  for (const [s, c] of [[-4.6, C.mustard], [-1.4, C.sage], [1.8, C.mustard]]) { room.box(s, -15.2, ly(L2), 2.8, 1.3, 0.12, c, { solid: true }); bake(room, 'booth', s, -14.3, L2); room.spot('seat', s, -14.3, L2); }
  yield;
  for (let t = -11; t < -3; t += 2.2) { bake(room, 'pcDesk', -4, t, L2, { rot: Math.PI / 2 }); bake(room, 'pcDesk', -0.6, t, L2, { rot: -Math.PI / 2 }); room.spot('seat', -3.2, t, L2, { heading: -Math.PI / 2 }); }
  for (const s of [17.6, 19.4]) bake(room, 'kiosk', s, -16.2, L2);
  sign(L2, 22.6, -23.4, 'Information');
  room.box(24, -14, ly(L2), 2.2, 1.0, 0.7, C.maple, { solid: true });
  label(L2, [21.2, 27.4, -16, -12], 'Emerging Media Lab info booth');
  lights(L2, foyer, 6.5);
  yield;
  // The heritage entrance hall: the Main Mall vestibule under the Canadian Jubilee window, the twin stone stairs up to
  // the Chapman Commons, the Office of the University Librarian (202) and IKBLC Program Services (203). The passage
  // between the stairs runs on through the hall to the foyer and its glass stair (CTLT wayfinding: from Learners' Walk
  // "walk straight through the lobby to the open area with a glass staircase").
  const hall = [CORE.hall[0], CORE.hall[1], CORE.range, 29.66];
  label(L2, [3.6, 18.2, 19.4, 29.66], 'Heritage entrance hall');
  fin(L2, [CORE.hall[0] + 0.3, CORE.hall[1] - 0.3, 19.4, 29.3], '#a39a88');
  for (let k = 0; k < 7; k++) for (let j = 0; j < 4; j++) if ((k + j) % 2) room.box(CORE.hall[0] + 1 + k * 1.45, 21 + j * 2, ly(L2) + 0.02, 1.0, 0.01, 1.0, '#3b3a36');
  room.stairs(L2, [4.9, 8.3, 11.5, 19.3], '-t', { color: '#b9b2a2', rail: '#8c6a3f' });
  room.stairs(L2, [13.9, 17.2, 11.5, 19.3], '-t', { color: '#b9b2a2', rail: '#8c6a3f' });
  W.line(L2, CORE.hall[0] - 0.25, CORE.range, CORE.hall[0] - 0.25, 29.4, { color: C.plaster, gaps: [[24, 1.6]] });
  W.line(L2, CORE.hall[1] + 0.25, CORE.range, CORE.hall[1] + 0.25, 29.4, { color: C.plaster, gaps: [[24, 1.6]] });
  W.line(L2, 8.3, 14.1, 8.3, 19.3, { color: C.stone });
  W.line(L2, 13.9, 14.1, 13.9, 19.3, { color: C.stone });
  for (const s of [8.4, 13.8]) room.box(s, 22.2, ly(L2) + 2.6, 0.5, 0.5, 0.5, '#1e1a16');
  bake(room, 'ikbLantern', 11.1, 25, L2, { y: 4.2, solid: false });
  W.line(L2, CORE.s0 + 0.3, CORE.range, CORE.hall[0] - 0.25, CORE.range, { color: C.plaster });
  W.line(L2, CORE.hall[1] + 0.25, CORE.range, CORE.s1 - 0.3, CORE.range, { color: C.plaster });
  yield;
  const o202 = [CORE.s0, CORE.hall[0], CORE.back, 29.66], o203 = [CORE.hall[1], CORE.s1, CORE.back, 29.66];
  label(L2, o202, 'Office of the University Librarian 202');
  label(L2, o203, 'IKBLC Program Services 203');
  for (const [r, s] of [[o202, -0.8], [o203, 22.4]]) for (let t = 2; t < 27; t += 4.5) bake(room, 'officeDesk', s, t, L2);
  W.line(L2, CORE.s0 + 0.3, 8, CORE.hall[0] - 0.25, 8, { color: C.plaster, gaps: [[0, 1.6]] });
  W.line(L2, CORE.hall[1] + 0.25, 8, CORE.s1 - 0.3, 8, { color: C.plaster, gaps: [[22, 1.6]] });
  W.line(L2, CORE.hall[0] - 0.25, CORE.back + 0.25, CORE.hall[0] - 0.25, CORE.range, { color: C.plaster, gaps: [[10, 1.6]] });
  W.line(L2, CORE.hall[1] + 0.25, CORE.back + 0.25, CORE.hall[1] + 0.25, CORE.range, { color: C.plaster, gaps: [[10, 1.6]] });
  label(L2, [CORE.hall[0], CORE.hall[1], CORE.back, CORE.range], 'Heritage entrance hall');
  fin(L2, [CORE.hall[0] + 0.3, CORE.hall[1] - 0.3, CORE.back + 0.5, 11.3], '#a39a88');
  yield;
  // The Chung | Lind Gallery (2024): directly across from the lifts, a dim loop of light-wood pylons and lit vitrines.
  const gal = [27.4, 45.6, -15.3, -3.3];
  W.rect(L2, gal, { color: C.sage, doors: { t0: [[29.6, 2.2]] } });
  label(L2, gal, 'Chung | Lind Gallery');
  fin(L2, gal, '#2e2f31');
  room.box(36.5, -9.3, top(L2) - 0.06, 18, 0.05, 12, '#1d1d1f');
  room.box(36.5, -15.0, ly(L2) + 2.0, 6, 0.6, 0.04, '#e8e0c8');
  room.box(30.4, -13.6, ly(L2), 1.6, 1.0, 0.7, '#e7a37e', { solid: true });
  for (const [s, t, w, d] of [[34, -9.5, 0.4, 6], [38.5, -9.5, 0.4, 6], [43, -9.5, 0.4, 6], [36.2, -4.2, 6, 0.4]]) {
    room.box(s, t, ly(L2), w, 2.4, d, C.maple, { solid: true });
    for (let k = -1; k <= 1; k++) room.box(s + (w < 1 ? 0.22 : k * 1.8), t + (w < 1 ? k * 1.8 : 0.22), ly(L2) + 1.0, w < 1 ? 0.04 : 1.2, 0.8, w < 1 ? 1.2 : 0.04, '#fff3d6', { mat: 'glow' });
  }
  room.box(40.5, -12.8, ly(L2), 2.6, 0.9, 1.2, '#6f8fa8', { solid: true });
  room.box(40.5, -12.8, ly(L2) + 0.9, 1.6, 0.9, 0.4, '#f2efe6');
  for (const [s, t] of [[32, -6], [38, -12.5], [44, -6.8]]) room.light(s, t, L2, { power: 0.25, range: 5, w: 0.3, d: 0.3, color: '#ffe6c0' });
  yield;
  rm(L2, [33.8, 45.6, -3.3, 5.8], 'Gold River Room 272', { doors: { s0: [[1, 1.6]] } });
  for (let s = 36; s < 45; s += 3) { bake(room, 'tableSet', s, 1.2, L2); room.spot('table', s, 1.2, L2); }
  yield* cls(L2, [45.6, 57.6, -15.3, 5.6], 'Peace River Classroom 261', { face: '+s', rows: 6, doors: { t0: [[47, 1.6]] } });
  yield;
  for (let k = 0; k < 4; k++) {
    const r = [57.6, 62, -15.3 + k * 5.2, -10.1 + k * 5.2];
    rm(L2, r, 'Study room ' + (263 + k), { doors: { s1: [[r[2] + 2.6, 1]] } });
    bake(room, 'tableSet', 59.8, r[2] + 2.6, L2, { rot: Math.PI / 2 });
  }
  yield;
  label(L2, [27.4, 68.2, -19.1, -15.3], 'South Wing corridor');
  W.line(L2, 27.4, -19.1, 58.8, -19.1, { gaps: [[33, 1.6], [42.3, 1.6], [51, 1.6]] });
  rm(L2, [27.4, 39.2, -29.66, -19.1], 'Washrooms');
  rm(L2, [39.2, 45.4, -29.66, -19.1], 'Library HR 255');
  rm(L2, [45.4, 56.6, -29.66, -19.1], 'Chilcotin Boardroom 256');
  bake(room, 'diningTable', 51, -24.4, L2);
  yield;
  // DaBao Dim Sum & Bakery (UBC Food Services, since fall 2024, in the old Ike's Café): the counter against the Gold
  // River block, the mustard-walled dining room along the Learners' Walk windows with doors to the outdoor seating.
  const din = [27.4, 57.6, 5.8, 22.6];
  label(L2, [33.8, 57.6, 5.8, 22.6], 'DaBao Dim Sum & Bakery');
  fin(L2, [27.6, 57.4, 6, 22.4], '#34363a');
  for (const s of [34.2, 55.8]) W.line(L2, s, 15.6, s, 22.6, { color: C.mustard });
  W.line(L2, 27.4, 5.8, 33.8, 5.8, { color: C.mustard });
  for (const [s, t] of [[36, 13.5], [40.5, 13.5], [45, 13.5], [49.5, 13.5], [54, 13.5]]) column(L2, s, t, null, 0.36, C.mustard);
  const shop = indoorShops(entry.b)[0];
  if (shop) {
    const back = 5.8, D = 4.4, W0 = 10.6, sc = 41.6;
    const put = {
      box: (a, d, y, wa, h, dd, color, o = {}) => room.box(sc + a, back + D - d, ly(L2) + y, Math.max(wa, 0.01), Math.max(h, 0.01), Math.max(dd, 0.01), color, { solid: !!o.solid, mat: o.mat || 'paint' }),
      light: (a, d) => room.light(sc + a, back + D - d, L2, { power: 0.4, range: 6, color: '#fff2dc' }),
      spot: (kind, a, d, o = {}) => {
        if (kind === 'counter') room.spot('counter', sc + a, back + D - d, L2, { heading: 0, tag: { shirt: shop.look.fascia, pants: '#24282c' } });
        if (o.role) room.spot('venue', sc + a, back + D - d, L2, { heading: o.heading ?? 0, tag: { venue: 'dabao', role: o.role, y: o.y } });
      },
    };
    room.box(sc, back + 0.1, ly(L2), W0, 3.6, 0.1, '#3a3c40');
    room.box(sc, back + 0.2, ly(L2) + 2.9, 4.6, 0.6, 0.06, shop.look.fascia);
    room.box(sc, back + 0.24, ly(L2) + 3.15, 3.6, 0.16, 0.02, shop.look.ink, { mat: 'glow' });
    yield;
    fitShop(put, { W: W0, D, H: 3.8, door: 0, room: shop.look.t?.room ?? 'cafe', template: shop.kind.template, look: { ...shop.look, tier3: shop.kind.tier === 3 }, brand: shop.kind.brand, seed: 2116, venue: 'dabao' });
    label(L2, [sc - W0 / 2, sc + W0 / 2, back, back + D], shop.shop.n);
  }
  yield;
  for (let s = 36.2; s < 56; s += 2.2) {
    for (const t of [16.4, 18.6, 20.8]) {
      if (Math.abs(s - 41.5) < 1 && t > 20) continue;
      bake(room, 'ikbCafeTable', s, t, L2);
      bake(room, 'ikbBlackChair', s - 0.55, t, L2, { rot: Math.PI / 2 });
      bake(room, 'ikbBlackChair', s + 0.55, t, L2, { rot: -Math.PI / 2 });
      room.spot('table', s, t, L2);
    }
    yield;
  }
  bake(room, 'vending', 56.8, 8, L2, { rot: -Math.PI / 2 });
  bake(room, 'vending', 56.8, 9.2, L2, { rot: -Math.PI / 2 });
  yield;
  lights(L2, din, 4.5, { color: '#f4f6ff', power: 0.5 });
  label(L2, [27.4, 33.8, -3.3, 5.8], '2nd Floor Learning Concourse');
  for (let k = 0; k < 3; k++) bake(room, 'pcDesk', 29, -1.8 + k * 2.4, L2, { rot: Math.PI / 2 });
  yield;
  // North Wing, Level 2: CTLT's main office (214), Library Administration (241), Fraser River Room (227), Circulation by the ASRS.
  rm(L2, [-58.8, -16, -29.66, -17.4], 'Centre for Teaching, Learning and Technology 214', { doors: { t1: [[-22, 1.6], [-40, 1.6]] } });
  for (let s = -50; s < -20; s += 4) bake(room, 'officeDesk', s, -24, L2);
  rm(L2, [-58.8, -52, -29.66, -24.2], 'Fraser River Room 227', { doors: { t1: [[-55.4, 1.4]] } });
  rm(L2, [-58.4, -14.2, 6.2, 19.4], 'Library Administration 241', { doors: { s1: [[12, 1.6]] } });
  for (let s = -50; s < -18; s += 4) bake(room, 'officeDesk', s, 14, L2);
  label(L2, [-14.2, CORE.s0, -17.4, 19.4], 'Circulation');
  room.box(-10.5, -14.2, ly(L2), 4.0, 1.05, 0.8, C.cherry, { solid: true });

  yield;
}

/** Level 3, and the North Wing and Ridington Room up to Level 4. */
function* levelThree(room, { W, ly, top, fin, label, sign, lights, rail, ring, rm }) {
  // ================= Level 3 =================
  // The Library Entrance: Qualicum Reading Room 305 (the Chapman Learning Commons Help Desk, writing centre, piano,
  // round shared desks and long window desks), the Learning Lounge strip and the Writing Pavilion by the lifts.
  const q305 = [0.8, 21.2, -29.66, -17.8];
  label(L3, [CORE.s0, 21.2, -17.8, CORE.back], 'Library Entrance');
  label(L3, q305, 'Qualicum Reading Room 305');
  label(L3, [CORE.s0, 0.8, -29.66, -17.8], 'Learning Lounge');
  W.line(L3, 0.8, -29.66, 0.8, -21, { color: C.cherry });
  for (const [s, t] of [[4.5, -22.4], [9.8, -22.4], [15, -22.4]]) { bake(room, 'ikbRoundTable', s, t, L3); for (const a of [0, 1.57, 3.14, 4.71]) bake(room, 'ikbBlackChair', s + Math.cos(a) * 1.05, t + Math.sin(a) * 1.05, L3, { rot: -a - Math.PI / 2 }); room.spot('table', s, t, L3); }
  for (let s = 3; s < 19; s += 3.8) { bake(room, 'barCounter', s, -28.9, L3); bake(room, 'stool', s - 0.6, -28.2, L3); bake(room, 'stool', s + 0.6, -28.2, L3); room.spot('seat', s, -28.2, L3, { heading: Math.PI }); }
  bake(room, 'piano', 18.8, -19.4, L3);
  for (let t = -28; t < -19; t += 2.2) { bake(room, 'loungeChair', -4.6, t, L3, { rot: Math.PI / 2 }); room.spot('seat', -4.6, t, L3); }
  yield;
  rm(L3, [16.1, 21.2, -29.66, -23.4], 'Writing Pavilion', { doors: { t1: [[18.6, 1.4]] } });
  room.box(1.2, -10, ly(L3), 0.9, 1.05, 4.6, '#1f2328', { solid: true });
  room.box(1.2, -10, ly(L3) + 1.05, 0.95, 0.04, 4.65, '#2a2e33');
  for (let t = -12.2; t < -7.6; t += 0.18) room.box(0.45, t, ly(L3), 0.06, top(L3) - ly(L3), 0.1, C.maple);
  sign(L3, 1.8, -12.8, 'Help Desk');
  label(L3, [-1.5, 3.5, -13, -7], 'Chapman Learning Commons Help Desk');
  lights(L3, [CORE.s0, 21.2, -29.66, CORE.back], 6.5);
  yield;
  // The Chapman Learning Commons (300), the 1925 Concourse: 100 x 50 ft, stone-finished walls about 40 ft high, exposed
  // dark trusses to a ridge about 60 ft up, the 25 university-crest clerestory windows, a checkerboard stone aisle,
  // long oak tables with desk lamps, iMac rows and leather club chairs, wrought-iron lanterns.
  const ch = [CORE.s0 + 0.55, CORE.s1 - 0.55, CORE.back + 0.4, CORE.range - 0.4];
  label(L3, [CORE.s0, CORE.s1, CORE.back, CORE.range], 'Chapman Learning Commons 300');
  label(L4, [CORE.s0, CORE.s1, CORE.back, CORE.range], 'Chapman Learning Commons 300');
  room.void(L4, [CORE.s0 + 0.3, CORE.s1 - 0.3, CORE.back + 0.3, CORE.range - 0.3]);
  room.void(LEVELS.length, [CORE.s0 + 0.3, CORE.s1 - 0.3, CORE.back + 0.3, CORE.range - 0.3]);
  fin(L3, ch, '#8b8d8c');
  for (let k = 0; k < 26; k++) for (let j = 0; j < 3; j++) room.box(ch[0] + 2 + k * 1.15, 5.6 + j * 1.15, ly(L3) + 0.02, 0.8, 0.012, 0.8, ['#1e1e1e', '#8a8a86', '#efece4'][(k + j) % 3], { rot: Math.PI / 4 });
  yield;
  const wallTop = IKB_H.walls, ridge = IKB_H.ridge, halfT = (ch[3] - ch[2]) / 2, mt = (ch[2] + ch[3]) / 2;
  const free = (make) => make && room.free.add(make);
  for (const t of [ch[2] - 0.15, ch[3] + 0.15]) {
    room.box((ch[0] + ch[1]) / 2, t, ly(L3), ch[1] - ch[0], 3.0, 0.3, C.stone);
    room.box((ch[0] + ch[1]) / 2, t, ly(L3) + 3.0, ch[1] - ch[0], 0.2, 0.4, '#c4b48e');
    room.box((ch[0] + ch[1]) / 2, t, ly(L3) + 3.2, ch[1] - ch[0], wallTop - ly(L3) - 3.2, 0.3, C.plaster, { above: true });
    room.box((ch[0] + ch[1]) / 2, t, wallTop - 0.6, ch[1] - ch[0], 0.6, 0.45, '#6a4a2e', { above: true });
    for (let k = 0; k < 13; k++) {
      const s = ch[0] + 1.3 + k * ((ch[1] - ch[0] - 2.6) / 12), side = t < mt ? 1 : -1;
      room.box(s, t + side * 0.17, wallTop - 4.6, 1.3, 3.2, 0.04, k % 6 === 0 ? '#e0b24a' : '#f2d898', { mat: 'glow', above: true });
      room.box(s, t + side * 0.18, wallTop - 3.0, 0.5, 0.5, 0.03, ['#2f5a9a', '#9a2f2f', '#2f7a4a', '#c8a03a'][k % 4], { mat: 'glow', above: true });
    }
    for (let k = 0; k < 7; k++) {
      const s = ch[0] + 2 + k * ((ch[1] - ch[0] - 4) / 6);
      room.box(s, t + (t < mt ? 0.16 : -0.16), ly(L3), 1.6, 2.6, 0.05, '#4a3a2a');
      room.box(s, t + (t < mt ? 0.17 : -0.17), ly(L3) + 2.6, 1.1, 0.5, 0.05, '#4a3a2a');
    }
    yield;
  }
  for (const s of [ch[0] - 0.15, ch[1] + 0.15]) {
    room.box(s, mt, ly(L3), 0.3, wallTop - ly(L3), ch[3] - ch[2], C.plaster, { above: true });
    room.box(s + (s < 10 ? 0.16 : -0.16), mt, ly(L3) + 6, 0.04, wallTop - ly(L3) - 4, 4.2, '#e8b860', { mat: 'glow', above: true });
    const gab = new THREE.Shape([new THREE.Vector2(-halfT, 0), new THREE.Vector2(halfT, 0), new THREE.Vector2(0, ridge - wallTop)]);
    free(room.add(() => new THREE.ExtrudeGeometry(gab, { depth: 0.3, bevelEnabled: false }).rotateY(Math.PI / 2).translate(-0.15, 0, 0), C.plaster, s, wallTop, mt));
  }
  yield;
  const pitch = Math.atan2(ridge - wallTop, halfT), slope = Math.hypot(ridge - wallTop, halfT);
  for (const side of [-1, 1]) {
    free(room.add(() => new THREE.BoxGeometry(ch[1] - ch[0], 0.08, slope).rotateX(side * pitch), '#efe6d2', (ch[0] + ch[1]) / 2, (wallTop + ridge) / 2 - 0.1, mt + side * (halfT / 2)));
  }
  for (let k = 0; k < 9; k++) {
    const s = ch[0] + 1.6 + k * ((ch[1] - ch[0] - 3.2) / 8);
    room.box(s, mt, wallTop - 0.5, 0.35, 0.4, ch[3] - ch[2], C.truss, { above: true });
    for (const side of [-1, 1]) free(room.add(() => new THREE.BoxGeometry(0.3, 0.45, slope).rotateX(side * pitch), C.truss, s, (wallTop + ridge) / 2 - 0.35, mt + side * (halfT / 2)));
    room.box(s, mt, wallTop, 0.25, ridge - wallTop - 0.4, 0.25, C.truss, { above: true });
    for (const side of [-1, 1]) free(room.add(() => new THREE.TorusGeometry(2.6, 0.12, 4, 12, Math.PI / 2).rotateY(Math.PI / 2).rotateX(side > 0 ? 0 : Math.PI / 2), C.truss, s, wallTop - 0.4, mt + side * 0.1));
    for (const t of [mt - 3.5, mt + 3.5]) bake(room, 'ikbLantern', s, t, L3, { y: 6.2, solid: false });
    yield;
  }
  for (const t of [1.2, 3.6, 9.4, 11.8]) {
    for (const s of [-1.8, 3.4, 18.6, 23.8]) { bake(room, 'ikbLongTable', s, t, L3); for (const ds of [-1.2, 0, 1.2]) { bake(room, 'ikbSlatChair', s + ds, t - 0.85, L3); bake(room, 'ikbSlatChair', s + ds, t + 0.85, L3, { rot: Math.PI }); } room.spot('table', s, t, L3); }
    yield;
  }
  for (const t of [1.2, 3.6]) { bake(room, 'ikbMacRow', 11, t, L3); bake(room, 'ikbMacRow', 11, t + 1.2, L3, { rot: Math.PI }); room.spot('seat', 11, t - 0.7, L3); }
  for (const [s, t] of [[9.4, 9.0], [12.6, 9.0], [9.4, 10.8], [12.6, 10.8]]) { bake(room, 'ikbClubChair', s, t, L3, { rot: s < 11 ? -Math.PI / 2 : Math.PI / 2 }); room.spot('seat', s, t, L3); }
  room.box(11, 9.9, ly(L3), 0.7, 0.5, 0.7, '#4a4644');
  for (const [s0, s1] of [[4.9, 8.3], [13.9, 17.2]]) {
    for (const s of [s0 - 0.1, s1 + 0.1]) room.box(s, 12.4, ly(L3), 0.2, 1.0, 1.8, C.plaster, { solid: true });
    room.box((s0 + s1) / 2, 11.4, ly(L3), s1 - s0 + 0.4, 1.0, 0.2, C.plaster, { solid: true });
  }
  for (const [s, t] of [[2, 6], [20, 6], [2, 8], [20, 8]]) room.light(s, t, L3, { power: 0.5, range: 12, w: 0.4, d: 0.4, color: '#ffd9a0', drop: -8.5 });
  yield;
  // Peña (301) and Dodson (302): the 1925 side reading rooms, double height to dark trusses, tall Main Mall windows.
  const pena = [CORE.s0, CORE.hall[0], CORE.range, 29.66], dodson = [CORE.hall[1], CORE.s1, CORE.range, 29.66];
  for (const [r, name, tables] of [[pena, 'Peña Room 301', 'round'], [dodson, 'Dodson Room 302', 'long']]) {
    const [s0, s1, t0, t1] = r, sm = (s0 + s1) / 2, inner = s0 < 10 ? s1 - 0.25 : s0 + 0.25;
    label(L3, r, name);
    label(L4, r, name);
    room.void(L4, [s0 + 0.3, s1 - 0.3, t0 + 0.3, t1 - 0.3]);
    W.line(L3, inner, t0 + 0.25, inner, t1 - 0.3, { color: '#e6dccb', h: 7.0 });
    W.line(L3, s0 + 0.3, t0 + 0.25, s1 - 0.3, t0 + 0.25, { color: '#e6dccb', h: 7.0, gaps: [[sm, 2.4]] });
    fin(L3, [s0 + 0.4, s1 - 0.4, t0 + 0.4, t1 - 0.4], C.blueGrey);
    room.box(sm, (t0 + t1) / 2, ly(L3) + 7.0, s1 - s0 - 0.6, 0.12, t1 - t0 - 0.6, '#efe9dc');
    for (let t = t0 + 2; t < t1 - 1; t += 3) {
      room.box(sm, t, ly(L3) + 5.2, s1 - s0 - 0.7, 0.3, 0.25, C.truss);
      room.box(sm, t, ly(L3) + 5.5, 0.2, 1.5, 0.2, C.truss);
      room.box(sm, t, ly(L3) + 5.3, (s1 - s0) * 0.45, 0.06, 0.18, '#a8443a');
    }
    room.box(sm, t1 - 0.36, ly(L3) + 1.0, s1 - s0 - 4.6, 5.8, 0.05, '#cfe0e8', { mat: 'glass' });
    for (const s of [s0 + 1.2, s1 - 1.2]) room.box(s, t1 - 0.4, ly(L3), 1.0, 6.6, 0.1, '#3a2a2a');
    for (const t of [t0 + 4, t1 - 5]) bake(room, 'ikbLantern', sm, t, L3, { y: 3.6, solid: false });
    if (tables === 'round') for (const [s, t] of [[-2.8, 18.4], [1.6, 18.4], [-2.8, 22.6], [1.6, 22.6]]) { bake(room, 'roundTable', s, t, L3, { color: C.cherry }); room.spot('table', s, t, L3); }
    else for (const t of [17.6, 20.2, 22.8]) for (const s of [19.6, 25.2]) { bake(room, 'studyTable', s, t, L3, { color: C.cherry }); room.spot('table', s, t, L3); }
    if (tables === 'long') for (let t = 16.4; t < 27; t += 2.4) bake(room, 'tubChairBlue', s1 - 0.9, t, L3, { rot: -Math.PI / 2 });
    bake(room, 'lectern', sm, t1 - 2.2, L3, { rot: Math.PI });
    room.light(sm, (t0 + t1) / 2, L3, { power: 0.4, range: 9, w: 0.4, d: 0.4, color: '#ffd9a0', drop: -2.8 });
    yield;
  }
  room.void(L3, [CORE.hall[0] + 0.3, CORE.hall[1] - 0.3, 19.4, 29.3]);
  room.void(L4, [CORE.hall[0] + 0.3, CORE.hall[1] - 0.3, CORE.range + 0.3, 29.3]);
  ring(L3, [8.3, 13.9, CORE.range, 19.4], ['t0']);
  label(L3, [8.3, 13.9, CORE.range, 19.4], 'Heritage stair landing');
  room.box(11.1, 29.3, ly(L2) + 5.0, 4.0, 7.6, 0.05, '#e8c070', { mat: 'glow' });
  for (let k = 0; k < 9; k++) room.box(9.2 + (k % 3) * 1.3, 29.25, ly(L2) + 6.0 + Math.floor(k / 3) * 2.2, 0.8, 1.2, 0.03, k === 4 ? '#c8362f' : ['#2f5a9a', '#9a2f2f', '#2f7a4a', '#c8a03a'][k % 4], { mat: 'glow' });
  yield;
  // The North Wing, Levels 3 and 4: the Music, Art and Architecture Library (red-ended stacks, window bars, carrels),
  // Circulation and Research Help at its door, Digital Media rooms, group rooms 315-318 and the Ridington Room.
  label(L3, [-53.4, CORE.s0, -29.66, 19.7], 'Music, Art and Architecture Library');
  label(L4, [-53.4, CORE.s0, -29.66, 19.7], 'Music, Art and Architecture Library');
  W.line(L3, CORE.s0 - 0.25, -29.4, CORE.s0 - 0.25, CORE.back, { color: C.white, gaps: [[-10, 2.4]] });
  W.line(L4, CORE.s0 - 0.25, -29.4, CORE.s0 - 0.25, CORE.back, { color: C.white });
  for (const f of [L3, L4]) W.line(f, CORE.s0 - 0.25, CORE.back, CORE.s0 - 0.25, 19.4, { color: C.white });
  room.box(-9.2, -8.6, ly(L3), 0.8, 1.05, 4.2, C.cherry, { solid: true });
  sign(L3, -8.6, -11.2, 'Circulation Services');
  sign(L3, -8.6, -5.8, 'Research Help');
  label(L3, [-14, CORE.s0, -13, -4], 'Circulation Services and Research Help');
  for (const f of [L3, L4]) {
    for (const [a, b, n] of [[-58.8, -50, 318], [-47.3, -41.2, 317], [-38.2, -32.3, 316], [-29.4, -23.4, 315]]) {
      const k = n + (f === L4 ? 100 : 0);
      rm(f, [a, b, -29.66, -24.6], (f === L4 && (k === 417) ? 'Graduate Reading Room 417' : 'Group study room ' + k), { doors: { t1: [[(a + b) / 2, 1.2]] } });
      room.box(b - 0.2, -27.1, ly(f), 0.2, top(f) - ly(f) - 0.1, 4.6, '#c8622c');
      bake(room, 'ikbRoundTable', (a + b) / 2, -27.2, f);
      room.spot('table', (a + b) / 2, -27.2, f);
    }
    yield;
    for (let s = -50; s < -12; s += 3.4) {
      for (let t = -20.6; t < 14; t += 1.7) {
        if ((s > -30 && s < -19 && t > -3 && t < 12.5 && f === L3) || (s > -18 && t < -3)) continue;
        bake(room, 'ikbStack', s, t, f);
      }
      yield;
    }
    for (let s = -52; s < -8; s += 2.2) { bake(room, 'barCounter', s, 18.8, f); bake(room, 'stool', s, 18.0, f); room.spot('seat', s, 18.0, f, { heading: 0 }); }
    lights(f, [-53.4, CORE.s0, -29.66, 19.7], 6);
    yield;
  }
  for (const [t0, t1, n] of [[-1.6, 2.2, 'Digital Media Room 323'], [2.2, 6, 'Digital Media Room 324'], [6, 9.6, 'Digital Media Room 325'], [9.6, 12.4, 'DIY Media Studio 326']]) {
    rm(L3, [-29.4, -20.2, t0, t1], n, { doors: { s1: [[(t0 + t1) / 2, 1]] } });
    room.box(-29.1, (t0 + t1) / 2, ly(L3) + 1.0, 0.05, 0.8, 1.6, '#1c2024');
  }
  yield;
  rm(L3, [-12.8, CORE.s0, 2, 14], 'Room 314', { doors: { s0: [[8, 1.4]] } });
  rm(L3, [-58.8, -53.4, 13.4, 19.7], 'Room 322', { doors: { s1: [[16.5, 1]] } });
  rm(L4, [-58.8, -53.4, 13.4, 19.7], 'Graduate Reading Room 422', { doors: { s1: [[16.5, 1]] } });
  rm(L4, [-30, -14, -2, 12], 'Research Librarians Office 414', { doors: { s1: [[5, 1.4]] } });
  yield;
  // The Ridington Room (2005): a double-height reading room in the North Wing's bay, gilt-framed portraits of UBC's
  // presidents and chancellors on a grey concrete wall, a spiral stair to the Level 4 mezzanine, John Nutter's
  // compass-etched glass panels by the window wall, oak tables with slat armchairs and lamps.
  const rid = [-68.6, -53.4, -13.4, 5.95];
  label(L3, rid, 'Ridington Room 321');
  label(L4, [-59, -53.4, -13.4, 5.95], 'Ridington Room mezzanine');
  W.line(L3, -53.4, -13.4, -53.4, 5.2, { color: '#a7a6a2', gaps: [[-4, 2.4]] });
  W.line(L4, -53.4, -13.4, -53.4, 5.2, { color: '#a7a6a2', gaps: [[-4, 2.4]] });
  room.void(L4, [-68.4, -59, -13.2, 5.8]);
  rail(L4, -59, -13.2, -59, 5.8);
  fin(L3, [-68.3, -53.6, -13.1, 5.7], '#bdb3a0');
  for (let t = -11.5; t < 5; t += 2.3) for (const y of [1.6, 3.4]) {
    room.box(-53.6, t, ly(L3) + y, 0.06, 1.2, 0.95, '#b08a3a');
    room.box(-53.64, t, ly(L3) + y + 0.1, 0.03, 1.0, 0.75, ['#5a3a2a', '#3a3a4a', '#4a3a2a', '#6a4a3a'][Math.round(t + y) & 3]);
  }
  room.box(-61, -13.1, ly(L3), 15, top(L4) - ly(L3), 0.12, C.cherry);
  room.box(-60.8, -4, top(L4) - 0.1, 15, 0.08, 19, C.maple);
  for (const t of [-8.5, -2, 3.8]) { bake(room, 'readingTable', -63, t, L3); for (const ds of [-1, 0, 1]) bake(room, 'ikbSlatChair', -63 + ds, t - 0.9, L3); room.spot('table', -63, t, L3); }
  for (const t of [-11, -6, -1, 4]) { bake(room, 'armchair', -67.6, t, L3, { rot: -Math.PI / 2, color: '#8a8c8e' }); room.spot('seat', -67.6, t, L3); }
  yield;
  const spiral = { s: -61.8, t: -10.5 };
  room.cyl(spiral.s, spiral.t, ly(L3), 0.08, LEVELS[3] - LEVELS[2] + 1, C.steel, { solid: true });
  for (let k = 0; k < 22; k++) {
    const a = k * 0.42, y = (k + 1) * ((LEVELS[3] - LEVELS[2]) / 22);
    room.box(spiral.s + Math.cos(a) * 0.65, spiral.t + Math.sin(a) * 0.65, ly(L3) + y - 0.05, 1.2, 0.05, 0.38, C.maple, { rot: -a });
    room.box(spiral.s + Math.cos(a) * 1.25, spiral.t + Math.sin(a) * 1.25, ly(L3) + y, 0.03, 1.0, 0.03, C.steel);
  }
  for (let k = 0; k < 45; k++) room.box(-67.9 + (k % 3) * 0.5, -12 + (k * 0.38), ly(L3) + 2.2 + (k % 5) * 0.4, 0.02, 2.5 + (k % 4) * 0.6, 0.22, k % 3 ? '#cfe0f0' : '#8a7ac8', { mat: 'glass' });
  for (let t = -12; t < 5; t += 1.4) bake(room, 'ikbCarrel', -56.2, t, L4, { rot: Math.PI / 2 });
  for (const f of [L3, L4]) room.light(-61, -4, f, { power: 0.5, range: 12 });

  yield;
}

/** The South Wing, Levels 3 and 4. */
function* southWing(room, { W, ly, fin, label, lights, column, rm }) {
  // ---------- South Wing, Levels 3 and 4 ----------
  label(L3, [27.4, 68.2, -18.4, -14.2], 'South Wing corridor');
  W.line(L3, 27.4, -18.4, 58.8, -18.4, { gaps: [[33, 1.6], [45, 1.6], [52, 1.6]] });
  rm(L3, [27.4, 38.8, -29.66, -18.4], 'Washrooms');
  rm(L3, [38.8, 56.6, -29.66, -18.4], 'Room 355', { doors: { t1: [[45, 1.6], [52, 1.6]] } });
  for (let s = 41; s < 55; s += 3.4) { bake(room, 'tableSet', s, -24, L3); room.spot('table', s, -24, L3); }
  yield;
  // Gateway Programs (Arts One, Science One, Coordinated Arts and Science, 379) and its offices and seminar rooms.
  const gw = [28.4, 68.2, -14.2, 14.6];
  label(L3, gw, 'Gateway Programs 379');
  W.line(L3, 28.4, -14.2, 68.2, -14.2, { gaps: [[33, 1.8], [50, 1.8], [60, 1.8]] });
  W.line(L3, 28.4, -14.2, 28.4, 19.4, { gaps: [[-10, 1.6], [8, 1.6]] });
  for (const [r, n] of [[[34.2, 38.4, -13.6, -8], 'Seminar room 361'], [[38.4, 42.2, -13.6, -8], 'Office 362'], [[42.2, 46.2, -13.6, -8], 'Office 371'], [[34.2, 38.4, -1.2, 4.2], 'Office 366'], [[38.4, 46.2, -1.2, 4.2], 'Seminar room 374'], [[51.2, 58.6, -10, -4.4], 'Office 377'], [[37, 46.2, 6.6, 14.6], 'Room 384'], [[48.8, 54.6, 6.6, 14.6], 'Office 381']]) {
    rm(L3, r, n, { doors: { t1: [[(r[0] + r[1]) / 2, 1]] } });
    bake(room, 'officeDesk', (r[0] + r[1]) / 2, (r[2] + r[3]) / 2, L3);
  }
  yield;
  for (let s = 48; s < 66; s += 3.8) for (const t of [0, 3.4]) { bake(room, 'tableSet', s, t, L3); room.spot('table', s, t, L3); }
  label(L3, [28.4, 59.8, 14.6, 21.2], 'Room 385');
  lights(L3, [27.4, 68.2, -29.66, 21], 6.5);
  yield;
  // Level 4: the Golden Jubilee Room (400) on top of the glass box over the East Mall entrance (gold swirl carpet,
  // white tables, the bronze book plaque the Queen unveiled in 2002), the School of Information, the silent Musqueam
  // Reading Room (455, McGary Point's weavings) and the Nass Reading Room (459) with Hazelton and Wells classrooms.
  const gj = [CORE.s0, 27.4, -29.66, CORE.back];
  label(L4, gj, 'Golden Jubilee Room 400');
  fin(L4, [-6.2, 27.2, -29.4, -14.2], C.gold);
  fin(L4, [-6.2, 4.6, -14.2, -2.2], C.gold);
  for (const [s, t] of [[-2.4, -24.8], [2.4, -24.8], [7.2, -24.8], [12, -24.8], [-2.4, -19.6], [2.4, -19.6], [7.2, -19.6], [12, -19.6], [-2.4, -9.2], [-2.4, -5]]) {
    bake(room, 'ikbRoundTable', s, t, L4);
    for (const a of [0.4, 2.0, 3.6, 5.2]) bake(room, 'ikbBlackChair', s + Math.cos(a) * 1.05, t + Math.sin(a) * 1.05, L4, { rot: -a - Math.PI / 2 });
    room.spot('table', s, t, L4);
  }
  yield;
  for (let s = 16.5; s < 21; s += 1.2) { bake(room, 'barCounter', s, -29.1, L4); room.spot('seat', s, -28.3, L4, { heading: Math.PI }); }
  room.box(24.4, -23.6, ly(L4) + 1.2, 1.6, 0.4, 0.04, '#5a5f66');
  room.box(24.4, -21.4, ly(L4), 1.2, 0.9, 0.6, C.maple, { solid: true });
  room.box(24.4, -21.4, ly(L4) + 0.9, 0.7, 0.1, 0.5, '#5a3e22');
  for (let k = 0; k < 24; k++) room.box(16.6 + (k % 8) * 0.42, -23.55, ly(L4) + 1.0 + Math.floor(k / 8) * 0.42, 0.36, 0.36, 0.03, ['#9ccab8', '#c8e0d8', '#7ab0a0'][k % 3], { mat: 'glass' });
  for (const [s, t] of [[-1, -16], [9, -16], [18, -16]]) column(L4, s, t, null, 0.5);
  label(L4, [16.8, 27.4, -4.6, CORE.back], 'School of Information entrance');
  lights(L4, gj, 7);
  yield;
  label(L4, [27.4, 68.2, -18.4, -14.2], 'South Wing corridor');
  W.line(L4, 27.4, -18.4, 58.8, -18.4, { gaps: [[33, 1.6], [45, 1.6]] });
  rm(L4, [27.4, 34.2, -29.66, -18.4], 'Washrooms');
  const mus = [34.2, 56.6, -29.66, -18.4];
  rm(L4, mus, 'Musqueam Reading Room 455', { doors: { t1: [[45, 1.6]] } });
  for (let s = 36.5; s < 55; s += 4.2) { bake(room, 'longTable', s, -25.4, L4); room.spot('table', s, -25.4, L4); }
  for (let s = 36; s < 55; s += 1.2) { bake(room, 'ikbCarrel', s, -19.4, L4, { rot: Math.PI }); }
  for (const s of [38, 45.4, 52.8]) { room.box(s, -29.2, ly(L4) + 1.0, 1.4, 2.2, 0.04, '#9a9fa4'); room.box(s, -29.15, ly(L4) + 1.15, 1.1, 1.9, 0.03, '#d8d0c0'); for (let k = 0; k < 5; k++) room.box(s, -29.12, ly(L4) + 1.4 + k * 0.32, 1.1, 0.08, 0.02, ['#5a4a3a', '#2f2f32', '#8a7a62'][k % 3]); }
  yield;
  rm(L4, [28.4, 53, -14.2, -6.4], 'School of Information 470', { doors: { s0: [[-10, 1.6]] } });
  for (let s = 31; s < 52; s += 3.4) bake(room, 'officeDesk', s, -10.3, L4);
  rm(L4, [53, 58, -14.2, -6.4], 'Hazelton Classroom 460', { doors: { s0: [[-8, 1]] } });
  rm(L4, [52.6, 58, -3.2, 8.8], 'Wells Classroom 461', { doors: { s0: [[2.8, 1]] } });
  yield;
  const nass = [58, 68.2, -14.2, 19.4];
  W.line(L4, 58, -14.2, 58, 19.4, { color: C.maroon, gaps: [[-10, 1.8], [12, 1.8]] });
  label(L4, nass, 'Nass Reading Room 459');
  for (let t = -12; t < 9; t += 1.1) for (const s of [60.2, 63.2]) bake(room, 'ikbCarrel', s, t, L4, { rot: -Math.PI / 2 });
  for (let t = -12; t < 18; t += 1.0) { bake(room, 'stool', 67.4, t, L4); room.spot('seat', 67.4, t, L4, { heading: -Math.PI / 2 }); }
  for (const t of [12.2, 15.6]) { bake(room, 'diningTable', 62, t, L4); room.spot('table', 62, t, L4); }
  yield;
  for (const [r, n] of [[[29.6, 34.2, -3, 2], 'Office 473'], [[36, 39.6, -3, 2], 'Office 478'], [[41.2, 48.4, -3, 2], 'Group study rooms 483-489'], [[50, 52.6, -3, 2], 'Office 495'], [[29.6, 34.2, 4, 12], 'Terrace Lab'], [[36, 46.4, 13.6, 19.8], 'Room 490'], [[36, 39.6, 4, 12], 'Room 480']]) {
    rm(L4, r, n, { doors: { t0: [[(r[0] + r[1]) / 2, 1]] } });
    bake(room, 'officeDesk', (r[0] + r[1]) / 2, (r[2] + r[3]) / 2, L4);
  }
  yield;
  lights(L4, [27.4, 68.2, -29.66, 21], 6.5);
}
