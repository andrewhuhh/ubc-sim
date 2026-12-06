import * as THREE from 'three';
import { POST } from '../../../world/colliders.js';

// Shared pieces for the Rose Garden Parkade's interior (places/rosegarden.js): its colours (photo dossier: Level 5 in
// 2025, the Level 4 mural in 2018), two-tone walls, stair flights and switchbacks, and a block letter font for signs.

export const C = {
  deck: '#8f9294', deck4: '#a7a8a3', ceiling: '#cfcdc6', wall: '#e4e2da', dado: '#3a3b3c', column: '#e9e7e0', base: '#3b3c3d',
  band: '#1d1d1f', line: '#eeeeea', blue: '#2f6db5', fascia: '#2f6aa0', hatch: '#d9b628', bollard: '#f2c200', louvre: '#4a4b4c',
  curb: '#c9c6bd', beam: '#cbc9c2', pipe: '#d9dad6', core: '#c9c7bf', stair: '#a9a9a4', rail: '#8e959a', steel: '#b8bcc0',
  black: '#1d1d1f', white: '#f4f4f0', glass: '#cfe0e6', frame: '#a8adb1', teal: '#2d8fbf', orange: '#f26a21', red: '#e2461f',
  yellow: '#f6c117', salmon: '#f3a07a', delineator: '#e0605a', galv: '#a9aeb1', concrete: '#b9b7b0', pay: '#26282b', ev: '#3a7d5a',
};

/**
 * A wall from (s0, t0) to (s1, t1) on level i, y0 to y1 above the level's floor, solid between its gaps ([u, w, h]: cut
 * to h, a lintel over them). finish: a painted band flush on the face to its left (sides 1), right (-1) or both, from
 * the floor to the finish's top (the charcoal dado to 1.2 m by default), trimmed at the ends by trim (where the next
 * wall's face meets it; one [start, end] per side, or one for all) and broken over breaks ([u0, u1]: where a wall meets this one end on).
 */
export function wallRun(room, i, s0, t0, s1, t1, { y0 = 0, y1, gaps = [], color = C.wall, thick = 0.2, finish = { color: C.dado, top: 1.2 }, sides = [1], trim = [0.1, 0.1], breaks = [] } = {}) {
  const len = Math.hypot(s1 - s0, t1 - t0);
  if (len < 0.05) return;
  const es = (s1 - s0) / len, et = (t1 - t0) / len, rot = Math.atan2(-et, es), base = room.ly(i);
  const piece = (u0, u1, a, b) => {
    if (u1 - u0 < 0.02 || b - a < 0.02) return;
    const um = (u0 + u1) / 2;
    room.boxGeo(u1 - u0, b - a, thick, color, s0 + es * um, base + (a + b) / 2, t0 + et * um, rot);
    room.solid(s0 + es * um, t0 + et * um, base + a, base + b, u1 - u0, thick, rot);
  };
  const band = (u0, u1, side) => {
    const tr = Array.isArray(trim[0]) ? trim[sides.indexOf(side)] : trim;
    u0 = Math.max(u0, tr[0]);
    u1 = Math.min(u1, len - tr[1]);
    const br = breaks.find(([a, b]) => a < u1 && b > u0);
    if (br) return (band(u0, br[0], side), band(br[1], u1, side));
    const top = Math.min(finish?.top ?? 0, y1);
    if (!finish || u1 - u0 < 0.05 || top - y0 < 0.02) return;
    const um = (u0 + u1) / 2, o = side * (thick / 2 + 0.005);
    room.boxGeo(u1 - u0, top - y0, 0.01, finish.color, s0 + es * um - et * o, base + (y0 + top) / 2, t0 + et * um + es * o, rot);
  };
  const cut = gaps.map(([u, w, h]) => [u - w / 2, u + w / 2, h]).sort((p, q) => p[0] - q[0]);
  let u = -thick / 2;
  for (const [g0, g1, h] of [...cut, [len + thick / 2, len + thick / 2, 0]]) {
    const b = Math.min(g0, len + thick / 2);
    if (b > u) {
      piece(u, b, y0, y1);
      for (const side of sides) band(u, b, side);
    }
    if (g1 > g0 && h < y1) piece(g0, g1, Math.max(h, y0), y1);
    u = Math.max(u, g1);
  }
}

/** A box that walls a walker in without being a floor to stand on (stair walls, guards, rails): a POST collider. */
export function guard(room, s, t, y, w, h, d, color, rot = 0) {
  room.box(s, t, y, w, h, d, color, { rot, solid: false });
  room.solid(s, t, y, y + h, w, d, rot, POST);
}

/** A stair flight over rect from y0 to y1 (heights over the door level), rising toward dir: 0.3 m treads, open under. */
export function flight(room, rect, y0, y1, dir, color = C.stair) {
  const [s0, s1, t0, t1] = rect, along = dir[1] === 's', sign = dir[0] === '+' ? 1 : -1;
  const L = along ? s1 - s0 : t1 - t0, W = along ? t1 - t0 : s1 - s0, n = Math.max(2, Math.round((y1 - y0) / 0.18));
  for (let k = 0; k < n; k++) {
    const f = (k + 0.5) / n, top = y0 + ((k + 1) / n) * (y1 - y0), bot = top - 0.35 < y0 + 0.07 ? y0 : top - 0.35;
    const u = sign > 0 ? (along ? s0 : t0) + f * L : (along ? s1 : t1) - f * L;
    if (along) room.boxGeo(L / n + 0.01, top - bot, W, color, u, (top + bot) / 2, (t0 + t1) / 2);
    else room.boxGeo(W, top - bot, L / n + 0.01, color, (s0 + s1) / 2, (top + bot) / 2, u);
  }
  room.ramps.push({ rect, y0, y1, dir, thick: 0.3 });
}

/**
 * A switchback in rect [s0, s1, t0, t1] from y0 to y1, its flights along s: the first rises toward dir in the t half
 * first ('lo' or 'hi') from a landing of land[0] at the start end, turns on a landing of land[1] at the far end, and
 * the second comes back in the other half to y1 over the start landing; a wall between the halves. Returns the rect
 * the floor above must leave open (the flights and the far landing).
 */
export function switchback(room, rect, y0, y1, dir, first, land, { key, color = C.stair, wall = C.core, cap = 0 }) {
  const [s0, s1, t0, t1] = rect, up = dir === '+s', mid = (t0 + t1) / 2, wt = 0.2, ym = (y0 + y1) / 2;
  const f0 = up ? s0 + land[0] : s0 + land[1], f1 = up ? s1 - land[1] : s1 - land[0];
  const lo = [t0, mid - wt / 2], hi = [mid + wt / 2, t1];
  const [h1, h2] = first === 'lo' ? [lo, hi] : [hi, lo];
  flight(room, [f0, f1, ...h1], y0, ym, dir, color);
  flight(room, [f0, f1, ...h2], ym, y1, up ? '-s' : '+s', color);
  room.slab(key, up ? [f1, s1, t0, t1] : [s0, f0, t0, t1], { color, under: C.ceiling, y: ym });
  guard(room, (f0 + f1) / 2, mid, y0, f1 - f0, y1 - y0 + cap, wt, wall);
  return up ? [f0, s1, t0, t1] : [s0, f1, t0, t1];
}

// Block capitals and digits, 5 rows tall.
const FONT = {
  A: ['010', '101', '111', '101', '101'], B: ['110', '101', '110', '101', '110'], C: ['011', '100', '100', '100', '011'],
  D: ['110', '101', '101', '101', '110'], E: ['111', '100', '110', '100', '111'], H: ['101', '101', '111', '101', '101'],
  I: ['111', '010', '010', '010', '111'], L: ['100', '100', '100', '100', '111'], M: ['10001', '11011', '10101', '10001', '10001'],
  N: ['1001', '1101', '1011', '1001', '1001'], O: ['111', '101', '101', '101', '111'], P: ['110', '101', '110', '100', '100'],
  R: ['110', '101', '110', '101', '101'], S: ['011', '100', '010', '001', '110'], T: ['111', '010', '010', '010', '010'],
  U: ['101', '101', '101', '101', '111'], V: ['101', '101', '101', '101', '010'], W: ['10001', '10001', '10101', '10101', '01010'],
  X: ['101', '101', '010', '101', '101'], Y: ['101', '101', '010', '010', '010'], ' ': ['00', '00', '00', '00', '00'],
  0: ['111', '101', '101', '101', '111'], 1: ['010', '110', '010', '010', '111'], 2: ['110', '001', '010', '100', '111'],
  3: ['110', '001', '010', '001', '110'], 4: ['101', '101', '111', '001', '001'], 5: ['111', '100', '110', '001', '110'],
  6: ['011', '100', '111', '101', '111'], 7: ['111', '001', '010', '010', '010'], 8: ['111', '101', '111', '101', '111'],
  9: ['111', '101', '111', '001', '110'],
};

/** The width of text set at pixel size px. */
export const textWidth = (text, px) => [...text].reduce((w, ch) => w + ((FONT[ch] || FONT[' '])[0].length + 1) * px, -px);

/**
 * Text centred at (s, t), its middle at height y, running along (us, ut) (a reader faces the side the text runs to the
 * right of): each run of lit pixels in a row is one box, d deep.
 */
export function words(room, text, s, t, y, us, ut, px, color = C.white, d = 0.015) {
  const rot = Math.atan2(-ut, us);
  let u = -textWidth(text, px) / 2;
  for (const ch of text) {
    const g = FONT[ch] || FONT[' '];
    g.forEach((row, r) => {
      for (let a = 0; a < row.length; a++) {
        if (row[a] !== '1') continue;
        let b = a;
        while (b + 1 < row.length && row[b + 1] === '1') b++;
        const um = u + ((a + b + 1) / 2) * px;
        room.boxGeo((b - a + 1) * px, px, d, color, s + us * um, y + (2 - r) * px, t + ut * um, rot);
        a = b;
      }
    });
    u += (g[0].length + 1) * px;
  }
}

/** A disc of radius r, 2 cm thick, centred at (s, y, t) with its faces along the normal of a wall turned rot (wallRun's): the Level 4 mural's circles. */
export function disc(room, s, y, t, r, color, rot) {
  room.add(() => new THREE.CylinderGeometry(r, r, 0.02, 28).rotateZ(Math.PI / 2), color, s, y, t, rot + Math.PI / 2);
}
