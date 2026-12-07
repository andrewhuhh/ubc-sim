import { override } from '../templates.js';
import { bake, partition, floor } from '../kits/place.js';

const TILE = '#bdbab3';
const VINYL = '#7a7266';
const DARK = '#4b4b4f';
const GLULAM = '#c98b4b';
const SLATS = '#c79a62';
const YELLOW = '#f2d21b';
const CONC = '#9a9996';

function slats(room, s0, s1, t0, t1, y) {
  room.box((s0 + s1) / 2, (t0 + t1) / 2, y - 0.04, s1 - s0, 0.04, t1 - t0, '#a77a4a');
  for (let s = s0 + 0.3; s < s1; s += 0.5) room.box(s, (t0 + t1) / 2, y - 0.2, 0.08, 0.14, t1 - t0, SLATS);
}

function glulams(room, s0, s1, t, y0, y1, every = 3.2) {
  for (let s = s0 + every / 2; s < s1; s += every) room.box(s, t, y0, 0.36, y1 - y0, 0.5, GLULAM, { solid: true });
  room.box((s0 + s1) / 2, t, y1 - 0.6, s1 - s0, 0.6, 0.5, GLULAM);
}

override({ id: 1060 }, function* (room, entry) {
  room.levels = [0, 4.4, 8.6];
  room.names = ['Level 1', 'Level 2', 'Level 3'];
  yield* room.shelling({ wall: '#ece9e2', floor: TILE, ceiling: SLATS, windows: true, band: [0.3, 3.7] });
  yield;
  floor(room, 1, VINYL);
  const y1 = room.levels[1];

  yield;
  const D = [-52.5, -16, 26.2, 42.2];
  room.label(0, D, 'Open Kitchen');
  room.void(1, [D[0] - 1, D[1], D[2] - 1, D[3] + 1]);
  room.slab(0, [D[0] - 1, D[1], D[2] - 1, D[3] + 1], { color: DARK, y: 0.03 });
  slats(room, D[0] + 0.5, D[1] - 0.5, D[2] + 0.5, D[3] - 0.5, 8.6 - 0.3);
  yield;
  glulams(room, D[0], D[1], D[2] + 0.6, 0, 8.3, 4.8);
  glulams(room, D[0], D[1], D[3] - 0.6, 0, 8.3, 4.8);
  for (let s = D[0] + 3; s < D[1] - 6; s += 4.2) {
    const tall = Math.round(s) % 2 === 0;
    for (const t of [D[2] + 4.5, D[2] + 8.5, D[2] + 12.5]) {
      if (tall && t !== D[2] + 8.5) {
        bake(room, 'barTable', s, t, 0, { rot: Math.PI / 2 });
        for (const d of [-1, 1]) for (const k of [-1, 0, 1]) bake(room, 'stoolWhite', s + d * 0.75, t + k, 0, { rot: d > 0 ? -Math.PI / 2 : Math.PI / 2, solid: false });
      } else {
        bake(room, 'diningTable', s, t, 0, { rot: Math.PI / 2, color: '#f4f4f2' });
        for (const d of [-1, 1]) for (const k of [-0.5, 0.5]) bake(room, 'cafeChair', s + d * 0.7, t + k, 0, { rot: d > 0 ? -Math.PI / 2 : Math.PI / 2, color: k > 0 ? YELLOW : '#f2efe8', solid: false });
      }
      room.spot('table', s, t, 0);
    }
    yield;
  }
  const ks = D[1] - 2;
  room.box(ks, (D[2] + D[3]) / 2, 0, 1.0, 1.05, 10, '#c8955c', { solid: true });
  room.box(ks, (D[2] + D[3]) / 2, 1.05, 1.1, 0.05, 10.2, '#e8e4da');
  room.box(D[1] - 0.35, (D[2] + D[3]) / 2, 0, 0.1, 6, 12, '#c8955c');
  room.box(D[1] - 0.45, (D[2] + D[3]) / 2, 3.6, 0.04, 0.5, 3.6, '#fff4d8', { mat: 'glow' });
  for (let k = -1; k <= 1; k++) room.spot('queue', ks - 1.2, (D[2] + D[3]) / 2 + k * 3, 0, { heading: -Math.PI / 2 });
  for (let i = 0; i < 4; i++) room.light(D[0] + 5 + i * 9, (D[2] + D[3]) / 2, 1, { color: '#fff1da', power: 0.7, range: 14 });

  yield;
  const E = [16, 52, 23, 42.2];
  room.label(0, E, 'Commons lounge');
  glulams(room, E[0], E[1], E[3] - 0.7, 0, 4.1);
  for (let s = E[0] + 2; s < E[1] - 2; s += 3.2) {
    bake(room, Math.round(s) % 3 ? 'cubeBench' : 'cubeSeat', s, E[3] - 1.7, 0, { rot: Math.PI });
    room.spot('seat', s, E[3] - 1.7, 0, { heading: Math.PI });
  }
  for (let s = E[0] + 3; s < E[1] - 8; s += 4.5) bake(room, 'benchSlat', s, E[3] - 3.6, 0, { color: '#e8d6b0' });
  bake(room, 'deskCurve', E[0] + 5, E[2] + 3.5, 0, { rot: Math.PI });
  room.spot('counter', E[0] + 5, E[2] + 1.6, 0);
  bake(room, 'noticeBoard', E[0] + 9, E[2] + 0.3, 0);
  bake(room, 'bins', E[0] + 12, E[2] + 0.5, 0);
  yield;
  const sx = E[1] - 8;
  room.label(0, [sx - 3, E[1], E[2], E[3] - 4], 'Social stair');
  room.stairs(0, [sx - 2, sx + 2, E[2] + 1, E[2] + 1 + 8.4], '+t');
  for (let k = 0; k < 3; k++) {
    room.box(sx + 3.6, E[2] + 2 + k * 2.8, 0, 2.6, k * 1.45 + 0.1, 2.6, '#d8ae72', { solid: true });
    bake(room, 'benchSlat', sx + 3.6, E[2] + 2 + k * 2.8, 0, { y: k * 1.45 + 0.1, color: '#55565a' });
  }
  room.lift(E[0] + 1.5, E[2] + 1.5);
  yield;
  slats(room, E[0] + 0.5, E[1] - 0.5, E[2] + 0.5, E[3] - 0.5, y1 - 0.3);
  for (let i = 0; i < 3; i++) room.light(E[0] + 6 + i * 11, (E[2] + E[3]) / 2, 0, { color: '#fff1da', power: 0.6, range: 12 });

  const bars = [[-14.4, -5.8, -42.6, 24.5], [9, 14.9, -26, 21.4]];
  const kinds = [['Music room', 'Study room', 'Fitness room'], ['Study room', 'Study room', 'Lounge']];
  yield;
  for (const [bi, [s0, s1, t0, t1]] of bars.entries()) {
    for (let f = 0; f < 3; f++) {
      const n = Math.floor((t1 - t0) / 6);
      for (let k = 0; k < n; k++) {
        const ta = t0 + k * 6, tb = ta + 6, tm = (ta + tb) / 2, sm = (s0 + s1) / 2;
        if (k > 0) partition(room, f, s0, ta, s1, ta, { color: '#e4e0d8' });
        const kind = kinds[bi][(k + f) % 3];
        room.label(f, [s0, s1, ta, tb], kind);
        if (kind === 'Music room') { bake(room, 'piano', sm, ta + 1, f); room.box(s0 + 0.15, tm, room.ly(f) + 0.3, 0.05, 2, 4, '#3a3f46'); }
        else if (kind === 'Fitness room') { bake(room, 'treadmill', sm - 1.2, tm, f); bake(room, 'spinBike', sm + 1.2, tm, f); bake(room, 'mirror', s1 - 0.1, tm, f, { rot: -Math.PI / 2 }); }
        else if (kind === 'Lounge') { bake(room, 'sofaPink', sm, tb - 1, f, { rot: Math.PI }); bake(room, 'coffeeTable', sm, tm, f); room.box(sm, tm, room.ly(f) + 0.01, 3.4, 0.01, 2.6, '#b01c3c'); room.spot('seat', sm, tb - 1, f); }
        else { bake(room, 'diningTable', sm, tm, f, { rot: Math.PI / 2, color: '#e4e4e2' }); for (const d of [-1, 1]) bake(room, 'chair', sm + d * 0.7, tm, f, { rot: d > 0 ? -Math.PI / 2 : Math.PI / 2 }); room.spot('table', sm, tm, f); }
      }
      partition(room, f, s1 - (bi ? 0 : 0.01), t0, s1, t1, { color: '#e4e0d8', doors: Array.from({ length: Math.floor((t1 - t0) / 6) }, (_, k) => [s1, t0 + k * 6 + 3, 1.0]) });
      yield;
    }
  }
  room.stairs(0, [-14.2, -10.2, -40, -32], '+t');
  room.stairs(1, [-14.2, -10.2, -30, -22], '-t');
  for (const f of [1, 2]) {
    const s0 = E[0], s1 = E[1], t0 = E[2], t1 = E[3];
    room.label(f, [s0, s1, t0, t1], f === 1 ? 'Study lounge' : 'Games lounge');
    for (let s = s0 + 4; s < s1 - 4; s += 6) {
      if (f === 1) { bake(room, 'tableSet', s, t0 + 5, f); bake(room, 'loveseat', s, t1 - 2, f, { rot: Math.PI, color: '#f2d21b' }); room.spot('table', s, t0 + 5, f); }
      else { bake(room, 'sofaPink', s, t1 - 2, f, { rot: Math.PI }); bake(room, 'coffeeTable', s, t1 - 3.2, f); room.spot('seat', s, t1 - 2, f); }
    }
    if (f === 2) { bake(room, 'pingPong', s0 + 8, t0 + 6, f); bake(room, 'foosball', s0 + 15, t0 + 5, f); bake(room, 'poolTable', s0 + 22, t0 + 6, f); bake(room, 'tvWall', s1 - 3, t0 + 1, f); }
    room.light((s0 + s1) / 2, (t0 + t1) / 2, f, { color: '#fff1da', power: 0.6, range: 12 });
    yield;
  }
});
