import * as THREE from 'three';
import { override } from '../templates.js';
import { registerProps } from '../interior-props.js';
import { indoorShops } from '../types/shops.js';

// The AMS Student Nest (2015, DIALOG with B+H), from Wikimedia Commons photos of the Agora and the 2022 AMS building
// directory: a skylit atrium along the west glass wall facing the Knoll, with terraced wooden seating rising from the
// concourse, a floating wood-fin pod with a lounge on its roof, round concrete columns, timber trusses under the
// skylights and glass balconies. The Lower Level (the food court and the Pit) is a basement under the Level 1 entrances,
// reached by the Agora steps, the stair by the pod and two lifts; the roof level is left out. Local frame: s runs along the building (south-west to north-east), t = +24 is the west glass.

const LEVELS = [-4.0, 0, 3.6, 7.0];
const ATRIUM = [-36, 11, 6.5, 22.8];
const TERRACE = [-36, -20, 7, 22.5];
const POD = { s: -8, t: 15, a: 8, b: 6, y0: 6.4, y1: 11.0 };
const C = {
  floor: '#cdc6b8', upper: '#a39b8e', soffit: '#e4cfae', wall: '#e8e3da', wood: '#c9935a', woodDark: '#8f5f36',
  riser: '#4b4038', concrete: '#bdbab3', steel: '#f2f2ee', dark: '#2f3136', glassRail: '#cfe3ea', red: '#cf3a2c',
  black: '#2a2b2f', pit: '#26252b', grey: '#7d8288', yellow: '#e8b52a', blue: '#2f62b0',
};
const OUTLETS = [
  [0, ['The Delly', 'Grand Noodle Emporium', 'The Soup Market', 'Flavour Lab', 'INS Market', 'Campus Vision'], ['#c8553d', '#e0a23c', '#3d8b5a', '#7a5aa6', '#2f62b0', '#4aa3c8']],
  [1, ['Blue Chip Cafe', 'TeaDot', 'Thirstyyy', 'Seoul Hotdog', 'Honour Roll', 'RBC'], ['#1f3f8f', '#5aa36b', '#e0663a', '#d23a3a', '#c9a24a', '#2a5ba8']],
];

// OSM names for the same counters, and the OSM shops the layout places in rooms of their own.
const ALIAS = { internationalnewsmarket: 'insmarket' };
const OWN_ROOM = new Set(['thepit']);
const key = (n) => n.toLowerCase().replace(/[^a-z0-9]/g, '');

/** Counter rows: the directory's outlets, then the building's other indoor shops on the Lower Level, then Level 1. */
function outletRows(b) {
  const known = OUTLETS.flatMap(([, names]) => names.map(key));
  const extra = indoorShops(b).filter((it) => {
    const k = ALIAS[key(it.shop.n)] || key(it.shop.n);
    return !OWN_ROOM.has(k) && !known.some((n) => n.startsWith(k) || k.startsWith(n));
  });
  const rows = OUTLETS.map(([level, names, colors]) => ({ level, s0: -34, list: names.map((n, k) => [n, colors[k]]) }));
  extra.forEach((it, k) => {
    const level = k < 4 ? 0 : 1;
    let row = rows.find((r) => r.level === level && r.s0 > 0);
    if (!row) rows.push((row = { level, s0: 9.2, list: [] }));
    row.list.push([it.shop.n, it.look.fascia]);
  });
  return rows;
}

registerProps({
  nestChair: (L, { box }) => {
    box(L, 0.44, 0.05, 0.42, 0, 0.44, 0, '#ffffff');
    box(L, 0.44, 0.4, 0.04, 0, 0.49, -0.2, '#ffffff');
    for (const [x, z] of [[-0.19, -0.18], [0.19, -0.18], [-0.19, 0.18], [0.19, 0.18]]) box(L, 0.03, 0.44, 0.03, x, 0, z, '#3a3c40');
  },
  nestBooth: (L, { box }) => {
    box(L, 1.6, 0.42, 0.7, 0, 0, 0, '#ffffff');
    box(L, 1.6, 0.5, 0.18, 0, 0.42, -0.26, '#ffffff');
  },
  nestTable: (L, { box }) => {
    box(L, 1.2, 0.04, 0.8, 0, 0.72, 0, '#3b3d42');
    box(L, 0.08, 0.72, 0.08, 0, 0, 0, '#2a2b2f');
    box(L, 0.6, 0.03, 0.5, 0, 0, 0, '#2a2b2f');
  },
}, { nestChair: [0.45, 0.45, 0], nestTable: [1.2, 0.8, 0.75], nestBooth: [1.6, 0.7, 0.9] });

override({ id: 426 }, (room, entry) => {
  entry.name = 'AMS Student Nest';
  room.levels = LEVELS.slice();
  room.names = ['Lower Level', 'Level 1', 'Level 2', 'Level 3'];
  const r = room.rand, [A0, A1, A2, A3] = ATRIUM;
  for (const d of room.doors) if (Math.abs(d.t + 24) < 1.5) d.w = 4.4;

  room.shell({
    wall: C.wall, floor: C.floor, ceiling: C.soffit,
    band: (i, hh, ms, mt) => (mt > 20 ? [0.12, hh - 0.3] : [0.95, Math.min(2.8, hh - 0.4)]),
  });
  const Y0 = LEVELS[0], P = { ...POD, y0: POD.y0 + Y0, y1: POD.y1 + Y0 };
  // Level 1 keeps a walkway along the west glass from the Agora steps to the north end, so the west doors open onto a floor.
  const WALK = A3 - 3, STEPS_END = TERRACE[1];
  room.hole(1, [A0, STEPS_END, A2, A3]);
  room.hole(1, [STEPS_END, A1, A2, WALK]);
  for (const i of [2, 3]) room.hole(i, ATRIUM);
  room.hole(LEVELS.length, ATRIUM);
  room.hole(3, [28, 44, -23.6, -8]);
  room.cut([-45, 13.2, 23.3, 25.2], 0.1, entry.H + 0.5);

  // Terraced wooden seating from the concourse up to Level 1 along the glass (walkable as one slope).
  const steps = 10, rise = (LEVELS[1] - Y0) / steps, run = (TERRACE[1] - TERRACE[0]) / steps;
  for (let k = 0; k < steps; k++) {
    const sa = TERRACE[1] - (k + 1) * run, h = Y0 + (k + 1) * rise, w = TERRACE[3] - TERRACE[2];
    room.box(sa + run / 2, (TERRACE[2] + TERRACE[3]) / 2, Y0, run, h - Y0 - 0.06, w, C.riser);
    room.box(sa + run / 2, (TERRACE[2] + TERRACE[3]) / 2, h - 0.06, run, 0.06, w, C.wood);
    room.box(sa + run - 0.05, (TERRACE[2] + TERRACE[3]) / 2, h - 0.1, 0.06, 0.04, w, '#ffe7b0', { mat: 'glow' });
  }
  room.ramps.push({ rect: TERRACE, y0: Y0, y1: LEVELS[1], dir: '-s' });
  room.label(0, TERRACE, 'Agora steps');

  // Balconies round the atrium: glass guards with a wooden cap and a wooden slab edge.
  const guard = (level, s0, t0, s1, t1) => {
    const y = room.ly(level), len = Math.hypot(s1 - s0, t1 - t0), rot = Math.atan2(-(t1 - t0), s1 - s0), sm = (s0 + s1) / 2, tm = (t0 + t1) / 2;
    room.box(sm, tm, y, len, 1.05, 0.04, C.glassRail, { rot, mat: 'glass' });
    room.box(sm, tm, y + 1.05, len, 0.07, 0.1, C.wood, { rot });
    room.box(sm, tm, y - 0.6, len, 0.6, 0.12, C.wood, { rot });
    room.solid(sm, tm, y, y + 1.1, len, 0.12, rot);
  };
  for (const i of [1, 2, 3]) {
    guard(i, A0, A2, A1, A2);
    guard(i, A1, A2, A1, i === 1 ? WALK : A3);
    if (i > 1) guard(i, A0, A2, A0, A3);
  }
  guard(1, STEPS_END, WALK, A1, WALK);
  guard(1, STEPS_END, WALK, STEPS_END, A3);

  // Round concrete columns through the atrium edge and the concourse, and leaning glulam posts along the glass.
  for (const s of [-30, -18, -6, 6]) room.cyl(s, A2 - 0.7, Y0, 0.55, room.top(3) - Y0, C.concrete, { solid: true, seg: 16 });
  for (const s of [-30, -15, 0, 15, 30]) room.cyl(s, -6, Y0, 0.45, room.top(3) - Y0, C.concrete, { solid: true, seg: 14 });
  for (let s = -42; s <= 10; s += 6) {
    for (const [y0, y1, lean] of [[Y0, Y0 + 7, 0.5], [Y0 + 7, room.top(3), -0.5]]) {
      const h = y1 - y0, g = new THREE.BoxGeometry(0.32, h, 0.5).rotateX(Math.atan2(lean, h));
      room.add(g, C.woodDark, s, y0 + h / 2, 22.9 - Math.abs(lean) / 2, 0);
    }
  }

  // Skylit roof over the Agora: glulam trusses across, beams along and a glass plane.
  const ry = room.top(3) - 0.05;
  for (let s = A0; s <= A1; s += 3) {
    room.box(s, (A2 + A3) / 2, ry - 0.3, 0.3, 0.3, A3 - A2, C.wood);
    room.box(s, (A2 + A3) / 2, ry - 1.3, 0.22, 0.22, A3 - A2, C.wood);
    for (let t = A2 + 1; t < A3; t += 2.2) {
      const g = new THREE.BoxGeometry(0.08, 1.15, 0.08).rotateX((t / 2.2) % 2 < 1 ? 0.6 : -0.6);
      room.add(g, C.steel, s, ry - 0.75, t, 0);
    }
  }
  for (const t of [A2 + 0.2, (A2 + A3) / 2, A3 - 0.2]) room.box((A0 + A1) / 2, t, ry - 0.5, A1 - A0, 0.5, 0.3, C.woodDark);
  room.box((A0 + A1) / 2, (A2 + A3) / 2, ry + 0.02, A1 - A0, 0.04, A3 - A2, '#dff1ff', { mat: 'glass' });

  // The pod: a wood-fin ellipse hung over the concourse with a bowl soffit and a lounge on its roof.
  const fins = 96;
  const drum = new THREE.CylinderGeometry(1, 1, P.y1 - P.y0, 32).scale(P.a - 0.35, 1, P.b - 0.35);
  room.add(drum, '#a8743f', P.s, (P.y0 + P.y1) / 2, P.t, 0);
  for (let k = 0; k < fins; k++) {
    const th = (k / fins) * Math.PI * 2;
    room.add(new THREE.BoxGeometry(0.06, P.y1 - P.y0 + 0.3, 0.45), '#d6a066', P.s + P.a * Math.cos(th), (P.y0 + P.y1) / 2, P.t + P.b * Math.sin(th), Math.PI / 2 - th);
  }
  const bowl = new THREE.SphereGeometry(1, 28, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(P.a, 1.6, P.b);
  room.add(bowl, C.wood, P.s, P.y0, P.t, 0);
  room.add(new THREE.CylinderGeometry(1, 1, 0.12, 32).scale(P.a, 1, P.b), C.grey, P.s, P.y1 - 0.06, P.t, 0);
  room.add(new THREE.CylinderGeometry(1, 1, 1.0, 32, 1, true).scale(P.a - 0.5, 1, P.b - 0.5), C.grey, P.s, P.y1 + 0.5, P.t, 0);
  for (let k = 0; k < 16; k++) {
    const t0 = (k / 16) * Math.PI * 2, t1 = ((k + 1) / 16) * Math.PI * 2;
    const sa = P.s + (P.a - 0.5) * Math.cos(t0), ta = P.t + (P.b - 0.5) * Math.sin(t0), sb = P.s + (P.a - 0.5) * Math.cos(t1), tb = P.t + (P.b - 0.5) * Math.sin(t1);
    if (Math.abs((sa + sb) / 2 - P.s) < 1.3 && (ta + tb) / 2 < P.t) continue;
    room.solid((sa + sb) / 2, (ta + tb) / 2, P.y1, P.y1 + 1.0, Math.hypot(sb - sa, tb - ta), 0.1, Math.atan2(-(tb - ta), sb - sa));
  }
  room.slab('pod', [P.s - P.a + 1.5, P.s + P.a - 1.5, P.t - P.b + 1.2, P.t + P.b - 1.2], { color: C.grey, under: C.wood, y: P.y1 });
  room.slab('bridge', [P.s - 1.1, P.s + 1.1, A2 - 1, P.t - P.b + 1.3], { color: C.upper, under: C.wood, y: P.y1 });
  for (const ds of [-1.1, 1.1]) {
    room.box(P.s + ds, (A2 + P.t - P.b) / 2 + 0.2, P.y1, 0.04, 1.05, P.t - P.b - A2 + 1.4, C.glassRail, { mat: 'glass' });
    room.solid(P.s + ds, (A2 + P.t - P.b) / 2 + 0.2, P.y1, P.y1 + 1.1, 0.1, P.t - P.b - A2 + 1.4);
  }
  for (const ds of [-3.5, -1.2, 1.2, 3.5]) room.prop('nestBooth', P.s + ds, P.t + 2.6, 3, { color: C.red, rot: Math.PI });
  for (const ds of [-2.4, 2.4]) room.prop('nestBooth', P.s + ds, P.t - 1.2, 3, { color: '#e2672f' });
  room.label(3, [P.s - P.a, P.s + P.a, P.t - P.b, P.t + P.b], 'Lev Bukhman Lounge');
  for (const ds of [-3, 3]) room.cyl(P.s + ds, P.t, Y0, 0.16, P.y0 - 1.2 - Y0, C.dark, { solid: true, seg: 8 });
  room.light(P.s, P.t, 0, { power: 0.5, range: 12, w: 0.1, d: 0.1 });

  // Stairs: an escalator-like flight from the concourse, then flights up the east side.
  room.stairs(0, [0, 9, 3.0, 5.2], '+s', { color: '#d9d4c9', rail: C.yellow });
  room.box(4.5, 2.9, Y0, 9, 1.0, 0.1, C.yellow);
  room.box(4.5, 5.3, Y0, 9, 1.0, 0.1, C.yellow);
  room.stairs(1, [-30, -21, 2.0, 4.2], '-s', { color: C.wood });
  room.stairs(2, [0, 9, 3.0, 5.2], '+s', { color: C.wood });
  room.lift(6, -4.6, { rot: 0 });
  room.lift(-40, -10, { rot: Math.PI / 2 });

  // Food outlets along the east wall on the Lower Level and Level 1.
  const T0 = -23.6, T1 = -19.2;
  for (const { level, s0, list } of outletRows(entry.b)) {
    const y = room.ly(level), w = 7.2;
    list.forEach(([name, col], k) => {
      const sa = s0 + k * w, sm = sa + w / 2;
      room.wall(level, sa, T0, sa, T1 - 0.6, { color: C.wall });
      room.box(sm, T1, y, w - 1.2, 1.05, 0.7, col, { solid: true });
      room.box(sm, T1, y + 1.05, w - 1.1, 0.05, 0.8, '#ece8df');
      room.box(sm, T1 + 0.1, y + 2.55, w - 0.3, 0.7, 0.15, col);
      room.box(sm, T1 + 0.2, y + 2.7, 3.2, 0.36, 0.04, '#fff6e2', { mat: 'glow' });
      room.box(sm, T0 + 0.25, y + 1.6, w - 2, 0.9, 0.05, '#f7efe0', { mat: 'glow' });
      room.box(sm, (T0 + T1) / 2, y + 1.0, w - 2, 0.9, 0.5, '#9a9a96');
      room.label(level, [sa, sa + w, T0, T1 + 1.5], name);
      room.spot('counter', sm, T1 + 0.9, level, { heading: Math.PI, tag: name });
      if (k % 2 === 0) room.light(sm, T1 + 2, level, { power: 0.35, range: 9, color: '#ffdcb0', w: 0.5, d: 0.5 });
    });
    if (s0 > 0) room.wall(level, s0 + list.length * w, T0, s0 + list.length * w, T1 - 0.6, { color: C.wall });
  }

  // The Pit at the south end of the Lower Level: a dark pub behind a wall with one wide door.
  room.wall(0, -37, -23.6, -37, 6.4, { color: C.pit, gaps: [[22, 3]] });
  room.wall(0, -44.6, 6.4, -37, 6.4, { color: C.pit });
  room.slab(0, [-44.6, -37, -23.6, 6.4], { color: '#3a3533', under: C.pit, y: Y0 + 0.01 });
  room.box(-43.6, -8, Y0, 1.2, 1.1, 14, '#5a3a2a', { solid: true });
  room.box(-44.4, -8, Y0 + 1.0, 0.1, 2.2, 10, '#3b8fd1', { mat: 'glow' });
  for (let k = 0; k < 3; k++) room.light(-41, -18 + k * 9, 0, { power: 0.25, color: '#ff9a5a', range: 7, w: 0.4, d: 0.4 });
  room.label(0, [-45, -37, -24, 7], 'The Pit');
  room.label(0, [-36, 12, -19, 6.5], 'The Commons');

  // Concourse tables, red and black chairs.
  for (let s = -32; s <= 8; s += 3.4) {
    for (let t = -15.5; t <= 3.5; t += 3.1) {
      if (s > -1 && s < 10 && t > 1.5) continue;
      if ([-30, -15, 0].some((c) => Math.hypot(s - c, t + 6) < 1.6)) continue;
      const rot = r() < 0.5 ? 0 : Math.PI / 2;
      room.prop('nestTable', s, t, 0, { rot });
      for (const [ds, dt, a] of [[0, 0.65, Math.PI], [0, -0.65, 0]]) {
        const [cs, ct] = rot ? [s + dt, t + ds] : [s + ds, t + dt];
        room.prop('nestChair', cs, ct, 0, { rot: a + rot + (r() - 0.5) * 0.4, color: r() < 0.6 ? C.red : C.black, solid: false });
        if (r() < 0.3) room.spot('seat', cs, ct, 0, { heading: a + rot });
      }
    }
  }
  for (let s = -32; s <= 10; s += 7) room.light(s, -8, 0, { power: (s + 32) % 14 ? 0 : 0.4, range: 10, w: 0.9, d: 0.9, color: '#fff1d6' });

  // Level 2: Great Hall, Lev Bukhman Theatre, Hatch Art Gallery, the Ubyssey and the double-height climbing wall.
  const rooms2 = [
    [-44.6, -20, 4, 'Great Hall', [[10, 2.4]]], [-18, -2, -10, 'Lev Bukhman Theatre', [[7, 2]]],
    [0, 12, -12, 'Hatch Art Gallery', [[6, 2.2]]], [14, 24, -14, 'The Ubyssey', [[5, 1.8]]], [28, 44.6, -8, 'Climbing wall', [[8, 2.4]]],
  ];
  for (const [sa, sb, tb, name, gaps] of rooms2) {
    room.wall(2, sa, tb, sb, tb, { color: name === 'Great Hall' ? C.wood : C.wall, gaps, h: name === 'Climbing wall' ? room.top(3) - room.ly(2) : null });
    if (sa > -44) room.wall(2, sa, T0, sa, tb, { color: C.wall });
    room.label(2, [sa, sb, -24, tb], name);
  }
  for (let s = -42; s <= -22; s += 5) room.light(s, -10, 2, { power: s % 10 ? 0 : 0.4, range: 10, w: 1.2, d: 1.2 });
  room.box(36, -22.9, room.ly(2), 15, room.top(3) - room.ly(2), 0.3, '#f4f2ec', { solid: true });
  for (let k = 0; k < 90; k++) {
    room.box(29 + r() * 14, -22.7, room.ly(2) + 0.4 + r() * 6.4, 0.3, 0.22, 0.14, ['#e8452f', '#2f8fe8', '#f2c12e', '#36b25a', '#9a4fd0', '#f07a2a'][k % 6]);
  }
  room.slab(2, [28.2, 44.6, -23.6, -8.2], { color: '#3a6fa8', under: C.soffit, y: room.ly(2) + 0.05 });

  // Level 3: AMS offices and the Kingsmill Forum along the east side.
  room.wall(3, -44.6, -10, 12, -10, { color: C.wood, gaps: [[8, 1.8], [24, 1.8], [40, 2.2], [52, 2.2]] });
  for (const sa of [-36, -28, -20, -12]) room.wall(3, sa, T0, sa, -10, { color: C.wall });
  room.label(3, [-45, -4, -24, -10], 'AMS offices');
  room.label(3, [-4, 12, -24, -10], 'Michael Kingsmill Forum');
  for (const i of [1, 2, 3]) for (let s = -32; s <= 8; s += 8) room.light(s, 0, i, { power: (s + 32) % 16 ? 0 : 0.35, range: 10, w: 1.6, d: 0.25 });

  // Red armchairs along the west glass on the upper balconies.
  for (const i of [1, 2]) for (let s = -43; s <= -38; s += 2.2) room.prop('nestBooth', s, 22, i, { color: C.red, rot: Math.PI });
});

