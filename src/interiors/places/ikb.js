import * as THREE from 'three';
import { override } from '../templates.js';
import { bake, partition, floor } from '../kits/place.js';

const CREAM = '#d9cba6';
const TIMBER = '#4a3426';
const TILE = '#7a4a40';
const CARPET = '#4f5650';
const CONCOURSE = '#8a6f52';
const PIER = '#efede6';
const GLASS = ['#4a6fb0', '#7a4a9a', '#c85a8a', '#4a9a6a', '#d8b04a'];

function arches(room, f, s0, s1, t, n, y, h) {
  for (let i = 0; i < n; i++) {
    const s = s0 + (i + 0.5) * ((s1 - s0) / n);
    room.box(s, t, y, 1.4, h, 0.08, '#fff2c8', { mat: 'glow' });
    room.box(s, t, y + h, 1.0, 0.5, 0.08, '#fff2c8', { mat: 'glow' });
    room.box(s, t, y + h + 0.5, 0.5, 0.4, 0.08, '#fff2c8', { mat: 'glow' });
    room.box(s, t + 0.06, y - 0.15, 1.8, 0.15, 0.2, '#b9ab8a');
  }
}

override({ name: 'Irving K. Barber Learning Centre' }, (room, entry) => {
  const L = entry.frame.L / 2 - 1, W = entry.frame.W / 2 - 1;
  room.levels = [0, 4.2, 8.4, 12];
  room.shell({ wall: '#e6e4de', floor: CARPET, windows: true, band: [0.9, 3.3] });
  floor(room, 0, TILE);

  const hs = 8;
  room.label(0, [-hs, hs, -W, W], 'Heritage entrance hall');
  for (const s of [-hs + 1.2, hs - 1.2]) for (let t = -W + 6; t < W - 4; t += 8) room.box(s, t, 0, 0.9, 4.2, 0.9, PIER, { solid: true });
  bake(room, 'reception', 0, -W * 0.35, 0, { rot: Math.PI });
  room.spot('counter', 0, -W * 0.35 - 1.2, 0, { heading: 0 });
  bake(room, 'displayCase', -3, W * 0.2, 0);
  bake(room, 'displayCase', 3, W * 0.2, 0);
  room.light(0, 0, 0, { color: '#ffe6b0', power: 0.6, range: 9 });
  room.box(0, W - 0.3, 0, 3, 3.6, 0.1, '#7a5233');

  room.label(1, [-hs, hs, -W, W], 'Chapman Learning Commons');
  room.label(2, [-hs, hs, -W, W], 'Chapman Learning Commons');
  room.void(2, [-hs, hs, -W, W]);
  room.void(3, [-hs, hs, -W, W]);
  const y0 = room.levels[1], top = entry.H - 0.4;
  for (const s of [-hs, hs]) {
    room.wall(1, s, -W, s, W, { h: top - y0, color: CREAM });
    const d = s < 0 ? 1 : -1;
    for (let t = -W + 5; t < W - 4; t += 6) {
      room.box(s + d * 0.1, t, y0 + 4.2, 0.06, 4.0, 1.6, '#fff2c8', { mat: 'glow' });
      room.box(s + d * 0.1, t, y0 + 8.2, 0.06, 0.6, 1.0, '#fff2c8', { mat: 'glow' });
      room.box(s + d * 0.1, t, y0 + 8.8, 0.06, 0.4, 0.4, '#fff2c8', { mat: 'glow' });
      room.box(s + d * 0.12, t, y0, 0.08, 3.2, 2.2, '#b9ab8a');
      room.box(s + d * 0.3, t + 3, y0, 0.6, top - y0, 0.6, '#cdbf9a', { solid: true });
    }
  }
  room.box(0, -W + 0.2, y0, 2 * hs, top - y0, 0.1, CREAM);
  room.box(0, -W + 0.3, y0 + 3.5, 4, 6.5, 0.06, '#b9ab8a');
  room.box(0, -W + 0.34, y0 + 4.2, 2.6, 5.2, 0.04, '#e8d48a', { mat: 'glow' });
  for (let k = 0; k < 4; k++) room.box(-1 + k * 0.66, -W + 0.38, y0 + 4.6, 0.3, 3.2 + (k % 2) * 0.8, 0.02, ['#4a6fb0', '#c8453a', '#3f7a4a', '#d8b04a'][k]);
  for (let t = -W + 2; t < W; t += 4) room.box(0, t, top - 0.5, 2 * hs, 0.45, 0.35, TIMBER);
  room.box(0, 0, top - 0.05, 2 * hs, 0.1, 2 * W, '#5a4030');
  for (let r = 0; r < Math.floor((2 * W - 6) / 4); r++) {
    const t = -W + 4 + r * 4;
    for (const s of [-hs * 0.5, hs * 0.5]) {
      bake(room, 'pcDesk', s, t, 1);
      bake(room, 'leatherChair', s - 0.4, t + 1.0, 1, { rot: Math.PI });
      bake(room, 'leatherChair', s + 0.4, t + 1.0, 1, { rot: Math.PI });
      room.spot('seat', s - 0.4, t + 1.0, 1, { heading: Math.PI });
    }
  }
  for (let t = -W + 6; t < W - 4; t += 8) for (const s of [-hs + 1.4, hs - 1.4]) room.box(s, t, y0 + 5.5, 0.5, 0.5, 0.5, '#ffd27a', { mat: 'glow' });
  for (let i = 0; i < 3; i++) room.light(0, -W * 0.6 + i * W * 0.6, 1, { color: '#ffd9a0', power: 0.7, range: 14 });

  const col = (s, t, f, h) => room.add(new THREE.CylinderGeometry(0.42, 0.42, h, 10), '#e8e4da', s, room.ly(f) + h / 2, t);
  const wing = (side) => {
    const a = side * (hs + 0.5), b = side * L;
    const s0 = Math.min(a, b), s1 = Math.max(a, b), sm = (s0 + s1) / 2, span = s1 - s0;
    const atr = side > 0 ? [s0 + 3, s0 + 17, -W * 0.35, W * 0.12] : null;
    const clear = (s, t, m = 1.5) => (!atr || s < atr[0] - m || s > atr[1] + m || t < atr[2] - m || t > atr[3] + m) && room.inside(s - 1.6, t - 1.2) && room.inside(s + 1.6, t + 1.2) && room.inside(s - 1.6, t + 1.2) && room.inside(s + 1.6, t - 1.2);
    if (atr) for (let f = 1; f < 4; f++) room.void(f, atr);
    room.label(0, [s0, s1, -W, W], side > 0 ? 'Learning Commons atrium' : 'Library concourse');
    room.slab(0, [s0, s1, -W + 0.5, W - 0.5], { color: CONCOURSE, y: 0.04 });
    for (let s = s0 + 4; s < s1 - 2; s += 8) for (let t = -W + 6; t < W - 4; t += 8) if (room.inside(s, t) && (!atr || s < atr[0] - 0.5 || s > atr[1] + 0.5 || t < atr[2] - 0.5 || t > atr[3] + 0.5)) col(s, t, 0, entry.H - 0.4);
    for (let i = 0; i < Math.floor(span / 6); i++) {
      const s = s0 + 3 + i * 6, t = W * 0.25;
      if (!clear(s, t)) continue;
      room.box(s, t, 0, 3.2, 0.42, 1.1, i % 2 ? '#b8501c' : '#4a3a33', { solid: true });
      room.box(s, t, 0.42, 3.0, 0.08, 0.9, i % 2 ? '#c8622c' : '#5a4a42');
      room.spot('seat', s, t, 0);
    }
    if (side < 0) {
      room.label(0, [s0, s0 + 16, -W, -W * 0.2], "Ike's Cafe");
      bake(room, 'counter', s1 - 6, -W + 1.2, 0);
      bake(room, 'counter', s1 - 9.2, -W + 1.2, 0);
      room.spot('counter', s1 - 7.6, -W + 2.6, 0);
      for (let s = s1 - 14; s > s1 - 26; s -= 2.4) for (const t of [-W + 4, -W + 6.4]) if (clear(s, t, 0)) { bake(room, 'cafeTable', s, t, 0); bake(room, 'cafeChair', s, t + 0.65, 0, { rot: Math.PI }); room.spot('table', s, t, 0); }
    }
    room.stairs(0, [sm - 2, sm + 2, W * 0.15, W * 0.15 + 8], '+t');
    room.stairs(1, [sm - 6, sm - 2, W * 0.15, W * 0.15 + 8], '+t');
    room.stairs(2, [sm - 2, sm + 2, W * 0.15, W * 0.15 + 8], '+t');
    if (atr) {
      for (let k = 0; k < 10; k++) room.box(atr[0] + 1 + (k % 5) * ((atr[1] - atr[0] - 2) / 4), atr[2] + 2 + Math.floor(k / 5) * ((atr[3] - atr[2]) * 0.6), 12.6 + (k % 3) * 0.6, 1.8, 0.05, 1.1, GLASS[k % GLASS.length], { mat: 'glass' });
      room.box((atr[0] + atr[1]) / 2, (atr[2] + atr[3]) / 2, entry.H - 0.3, atr[1] - atr[0], 0.05, atr[3] - atr[2], '#e6f0f4', { mat: 'glass' });
      for (let f = 1; f < 4; f++) for (const [a, b, c, d] of [[atr[0], atr[2], atr[1], atr[2]], [atr[0], atr[3], atr[1], atr[3]], [atr[0], atr[2], atr[0], atr[3]], [atr[1], atr[2], atr[1], atr[3]]]) {
        room.wall(f, a, b, c, d, { h: 1.05, color: '#cfe0e6', t: 0.05 });
        room.box((a + c) / 2, (b + d) / 2, room.ly(f) + 1.05, Math.abs(c - a) + 0.1, 0.06, Math.abs(d - b) + 0.1, '#b08a4a');
      }
    }
    for (let f = 1; f < 4; f++) {
      room.label(f, [s0, s1, -W, W], f === 3 ? 'Silent study' : 'Study floor');
      for (let s = s0 + 4; s < s1 - 3; s += 6) {
        for (let t = -W + 3; t < -W * 0.2; t += 3.0) {
          if (!clear(s, t, 2.5)) continue;
          if (f === 3) {
            bake(room, 'carrelPair', s - 0.6, t, f);
            bake(room, 'carrelPair', s + 0.6, t, f);
            continue;
          }
          bake(room, 'tableSet', s, t, f);
          room.spot('table', s, t, f);
        }
      }
      for (let s = s0 + 2; s < s1 - 2; s += 2.2) if (room.inside(s, W - 1.5)) bake(room, 'armchair', s, W - 1.1, f, { rot: Math.PI, color: '#9a9a9a' });
      if (f === 2) for (let c = 0; c < 6; c++) for (let r = 0; r < 3; r++) {
        const s = s1 - 3 - c * 1.6, t = W * 0.25 + r * 1.05;
        if (room.inside(s, t + 1) && clear(s, t, 0)) bake(room, 'stackRange', s, t, f, { rot: Math.PI / 2 });
      }
      room.light(sm, 0, f, { color: '#fff4e0', power: 0.6, range: 12 });
    }
  };
  wing(-1);
  wing(1);
  bake(room, 'bookCart', hs + 2, -W * 0.6, 0);
  bake(room, 'bins', hs + 1.2, W * 0.6, 0);
  room.lift(hs + 1, -W + 1.5);
});
