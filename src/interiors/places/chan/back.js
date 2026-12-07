import { L1, L2, H, C, CHAN, ROOF, SEAM, SEAM_E, TELUS, CINEMA, drumRun, telusAt, outline, line, voids, inPlan } from './plan.js';
import { guard } from './front.js';

// Back of house, the Telus Studio Theatre and the Royal Bank Cinema (keyplans Level 1 and 2, 1997; technical package
// 2020; Telus seating plans 2007; 2019 tour). The Telus Studio Theatre is a black box with a half-round apse: twelve
// three-tier towers in a horseshoe (A-C and I-K down the sides, D-H round the apse, L at the end-stage wall), rows of
// lavender chairs on the floor, a twelve-sided catwalk ring of bare bulbs overhead; its doors open from the lobby's
// north end beside tower C and, as a scene dock, into the loading bay. Behind the stage: the stage door's hall, the
// dressing rooms, the loading bay under the electrical room, and a stair up to Level 2, where the Great Performers
// Lounge looks out through the glass bay, and foyer 280 runs from the Royal Bank Plaza's door K to the cinema. The
// Royal Bank Cinema rakes down from its Level 2 cross aisle to the screen on Level 1: thirteen rows of crimson seats.

const FLOOR = H.l1, T = CHAN.telus, NC = (T.n[0] + T.n[1]) / 2, TR = (T.n[1] - T.n[0]) / 2;

/** Distance from plan point p to the polygon pts' edges. */
function edgeDist(pts, [u, v]) {
  let best = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const [a0, a1] = pts[i], [b0, b1] = pts[(i + 1) % pts.length], du = b0 - a0, dv = b1 - a1, l2 = du * du + dv * dv;
    const f = l2 ? Math.max(0, Math.min(1, ((u - a0) * du + (v - a1) * dv) / l2)) : 0;
    best = Math.min(best, Math.hypot(u - a0 - du * f, v - a1 - dv * f));
  }
  return best;
}

function* telus(P, ring, ceil) {
  const at = (d, n) => telusAt(d, n), ang = T.ang;
  // Walls where the block meets the building's inside (its outer sides are the outline's): black, with the lobby door
  // beside tower C and the scene dock to the loading bay.
  const lobby = at(-6, T.n[1]), dock = at(T.d[1], NC + 3.2);
  const pts = [...TELUS, TELUS[0]], open = [];
  for (const [u, v, w] of [[...lobby, 2.0], [...dock, 3.2]]) open.push([u - w, u + w, v - w, v + w]);
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if (edgeDist(ring, m) < 1.2) continue;
    const seg = line(a, b, 0.6);
    yield* P.wall(seg, FLOOR, ceil, { color: C.black, open: open.filter(([u0, u1, v0, v1]) => seg.some(([u, v]) => u > u0 && u < u1 && v > v0 && v < v1)).map(([u0, u1, v0, v1]) => [u0 + 0.9 * (u1 - u0) / 4, u1 - 0.9 * (u1 - u0) / 4, v0 + 0.9 * (v1 - v0) / 4, v1 - 0.9 * (v1 - v0) / 4]), head: 3.0 });
    yield;
  }

  // The towers: three tiers (floor, mezzanine EL 82.9, balcony EL 85.2), brushed-metal fronts with tube rails and a
  // sconce, slender steel posts; lavender chairs on each tier. Tower C's floor tier is the way in from the lobby door.
  const base = P.room.y + FLOOR, tiers = [0, 82.9 - base, 85.2 - base], inner = TR - 0.42, D = 1.9, W = 2.9;
  const towers = [];
  for (const [d, name] of [[-5.9, 'C'], [-2.85, 'B'], [0.2, 'A']]) towers.push([at(d, NC - (inner - D / 2)), ang + Math.PI / 2, name], [at(d, NC + (inner - D / 2)), ang - Math.PI / 2, ({ C: 'I', B: 'J', A: 'K' })[name]]);
  ['D', 'E', 'F', 'G', 'H'].forEach((name, i) => {
    const q = ((i - 2) * 29 * Math.PI) / 180, r = inner - D / 2;
    towers.push([at(T.d[0] - Math.cos(q) * r, NC + Math.sin(q) * r), ang + Math.PI + q, name]);
  });
  towers.push([at(T.d[1] - 0.35 - D / 2, NC), ang, 'L']);
  for (const [[u, v], face, name] of towers) {
    const fu = Math.cos(face), fv = Math.sin(face), side = face + Math.PI / 2;
    for (let k = 0; k < tiers.length; k++) {
      const y = tiers[k], fy = FLOOR + y;
      yield;
      if (k > 0) P.box(u, v, fy - 0.25, W, 0.25, D, C.blackFloor, { ang: side, solid: true });
      const fr = [u + fu * (D / 2 - 0.05), v + fv * (D / 2 - 0.05)];
      P.box(fr[0], fr[1], fy + (k ? 0 : 0.45), W, k ? 1.0 : 0.55, 0.06, C.telusFront, { ang: side, solid: k > 0 });
      P.box(fr[0], fr[1], fy + 1.0, W, 0.05, 0.08, C.rail, { ang: side, solid: false });
      P.box(fr[0] + fu * 0.05, fr[1] + fv * 0.05, fy + 0.7, 0.12, 0.12, 0.04, C.lamp, { ang: side, mat: 'glow', solid: false });
      if (name === 'C' && k === 0) continue;
      for (const s of [-0.9, 0, 0.9]) {
        const cu = u + Math.cos(side) * s - fu * 0.2, cv = v + Math.sin(side) * s - fv * 0.2;
        P.prop('telusChair', cu, cv, L1, { face, y, solid: k > 0 });
      }
    }
    for (const s of [-1, 1]) {
      const cu = u + Math.cos(side) * s * (W / 2 - 0.05) + fu * (D / 2 - 0.08), cv = v + Math.sin(side) * s * (W / 2 - 0.05) + fv * (D / 2 - 0.08);
      P.cyl(cu, cv, FLOOR, 0.05, tiers[2] + 1.05, C.rail, { solid: true, seg: 8 });
    }
    P.label(L1, u, v, 'Tower ' + name, 0.8);
    yield;
  }

  // Floor rows H-K of lavender chairs before the apse towers, facing the end stage.
  for (let k = 0; k < 4; k++) {
    const d = -4.3 + k * 0.95, half = 3.8 + k * 0.6;
    for (let n = -half; n <= half + 1e-6; n += 0.55) {
      if (Math.abs(n) < 0.5) continue;
      const [u, v] = at(d, NC + n);
      P.prop('telusChair', u, v, L1, { face: ang });
    }
    yield;
  }

  // Overhead: the twelve-sided catwalk ring with bare bulbs, a grid of pipes, black drapes on the end wall.
  const cy = ceil - 0.9, cc = [-0.5, NC], cr = 5.6;
  for (let i = 0; i < 12; i++) {
    const q0 = (i / 12) * Math.PI * 2, q1 = ((i + 1) / 12) * Math.PI * 2;
    const a = at(cc[0] + Math.cos(q0) * cr, cc[1] + Math.sin(q0) * cr), b = at(cc[0] + Math.cos(q1) * cr, cc[1] + Math.sin(q1) * cr);
    P.seg(a, b, cy, cy + 0.06, 0.8, '#2a2a2c', { solid: false, ext: 0.4 });
    P.seg(a, b, cy + 0.06, cy + 0.9, 0.04, '#2a2a2c', { off: 0.4, solid: false });
    for (const f of [0.25, 0.75]) P.box(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, cy - 0.16, 0.1, 0.12, 0.1, C.lamp, { mat: 'glow', solid: false });
    if (i % 3 === 2) yield;
  }
  for (const n of [-6, -3, 0, 3, 6]) P.seg(at(T.d[0], NC + n), at(T.d[1] - 0.3, NC + n), ceil - 0.35, ceil - 0.3, 0.05, '#2a2a2c', { solid: false });
  P.seg(at(T.d[1] - 0.19, T.n[0] + 0.5), at(T.d[1] - 0.19, T.n[1] - 0.5), FLOOR - 0.02, ceil - 0.3, 0.08, '#1d1a1a', { solid: false });
  for (const [d, n] of [[-3, -3], [-3, 3], [3, -3], [3, 3]]) P.light(...at(d, NC + n), L2, { power: 0.5, range: 11, w: 0.2, d: 0.2, drop: ROOF });
  P.label(L1, ...at(1.5, NC), 'Telus Studio Theatre', 4);
  yield;
  yield* voids(P, L2, (u, v) => [[0, 0], [0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3]].every(([du, dv]) => inPlan(TELUS, u + du, v + dv)));
}

function* cinema(P, ceil) {
  // Its frame: from the screen wall's middle toward the back (the cross aisle and the plaza), rows across it.
  const [b22, s23, s24, b25] = CINEMA, scr = [(s23[0] + s24[0]) / 2, (s23[1] + s24[1]) / 2];
  const back = [(b22[0] + b25[0]) / 2, (b22[1] + b25[1]) / 2], len = Math.hypot(back[0] - scr[0], back[1] - scr[1]);
  const ang = Math.atan2(back[1] - scr[1], back[0] - scr[0]), across = ang - Math.PI / 2;
  const L = (f) => [s23[0] + (b22[0] - s23[0]) * f, s23[1] + (b22[1] - s23[1]) * f];
  const R = (f) => [s24[0] + (b25[0] - s24[0]) * f, s24[1] + (b25[1] - s24[1]) * f];
  const rows = 13, front = 4.7, pitch = 0.95, rise = -FLOOR / rows;
  for (let k = 0; k < rows; k++) {
    const f = (front + (k + 0.5) * pitch) / len, l = L(f), r = R(f), m = [(l[0] + r[0]) / 2, (l[1] + r[1]) / 2], w = Math.hypot(r[0] - l[0], r[1] - l[1]);
    const top = FLOOR + (k + 1) * rise;
    yield;
    P.box(m[0], m[1], FLOOR, w + 0.6, top - FLOOR, pitch + 0.01, '#d8d2c8', { ang: Math.atan2(r[1] - l[1], r[0] - l[0]), solid: true });
    for (const side of [l, r]) {
      const g = [side[0] + (m[0] - side[0]) * (0.55 / (w / 2)), side[1] + (m[1] - side[1]) * (0.55 / (w / 2))];
      P.box(g[0], g[1], top, 1.1, 0.02, pitch, C.auberCarpet, { ang: Math.atan2(r[1] - l[1], r[0] - l[0]), solid: false });
    }
    const n = Math.floor((w - 2.4) / 0.56);
    for (let i = 0; i < n; i++) {
      const t = 0.5 + (i + 0.5 - n / 2) * (0.56 / w), c = [l[0] + (r[0] - l[0]) * t - Math.cos(ang) * 0.1, l[1] + (r[1] - l[1]) * t - Math.sin(ang) * 0.1];
      P.prop('rbcSeat', c[0], c[1], L1, { face: ang + Math.PI, y: top - FLOOR });
    }
  }

  // The cross aisle at Level 2 behind the last row, its doors through the light-locks to foyer 280.
  const fb = (front + rows * pitch) / len, lb = L(fb - pitch / 2 / len), rb = R(fb - pitch / 2 / len), rd = [rb[0] - lb[0], rb[1] - lb[1]];
  const rl = Math.hypot(...rd), mb = [(lb[0] + rb[0]) / 2, (lb[1] + rb[1]) / 2], nb = [-rd[1] / rl, rd[0] / rl], sg = nb[0] * (back[0] - scr[0]) + nb[1] * (back[1] - scr[1]) > 0 ? 1 : -1;
  const edge = (k) => [mb[0] + sg * nb[0] * pitch / 2 + (k * rd[0] * (rl + 0.6)) / (2 * rl), mb[1] + sg * nb[1] * pitch / 2 + (k * rd[1] * (rl + 0.6)) / (2 * rl)];
  yield;
  P.slab(L2, [edge(-1), edge(1), b25, b22], { color: C.auberCarpet, under: C.ceiling });
  yield;
  const wall = line(b22, b25, 0.6), mid = (f) => [b22[0] + (b25[0] - b22[0]) * f, b22[1] + (b25[1] - b22[1]) * f];
  const gaps = [0.22, 0.78].map((f) => { const [u, v] = mid(f); return [u - 0.9, u + 0.9, v - 0.9, v + 0.9]; });
  yield* P.wall(wall, -0.32, ceil, { color: C.cmu, open: gaps, head: 2.62 });
  yield* P.wall(wall, FLOOR, -0.3, { color: C.cmu });
  yield* guard(P, [L(fb), R(fb)], 0, { color: C.rail });
  yield;

  // The front: aubergine carpet, the screen in its black surround, red velour curtains each side, a timber lectern.
  const f0 = front / 2 / len, l0 = L(f0), r0 = R(f0), m0 = [(l0[0] + r0[0]) / 2, (l0[1] + r0[1]) / 2];
  P.box(m0[0], m0[1], FLOOR, Math.hypot(r0[0] - l0[0], r0[1] - l0[1]) - 0.3, 0.02, front - 0.4, C.auberCarpet, { ang: across + Math.PI, solid: false });
  const sc = [scr[0] + Math.cos(ang) * 0.32, scr[1] + Math.sin(ang) * 0.32];
  P.box(sc[0], sc[1], FLOOR + 0.9, 9.0, 4.4, 0.05, '#121212', { ang: across, solid: false });
  P.box(sc[0] + Math.cos(ang) * 0.035, sc[1] + Math.sin(ang) * 0.035, FLOOR + 1.1, 8.2, 3.9, 0.02, C.screen, { ang: across, solid: false, mat: 'glow' });
  for (const s of [-1, 1]) {
    const c = [sc[0] + Math.cos(across) * s * 4.75 + Math.cos(ang) * 0.1, sc[1] + Math.sin(across) * s * 4.75 + Math.sin(ang) * 0.1];
    P.box(c[0], c[1], FLOOR, 0.8, 5.6, 0.18, C.curtain, { ang: across, solid: true });
  }
  const lec = [scr[0] + Math.cos(ang) * 2.0 + Math.cos(across) * 3.0, scr[1] + Math.sin(ang) * 2.0 + Math.sin(across) * 3.0];
  P.box(lec[0], lec[1], FLOOR, 0.6, 1.15, 0.5, C.mapleDark, { ang: across, solid: true });
  yield;
  // A grey block wainscot round the front zone under the panels.
  for (const [a, b] of [[L(front / len), s23], [s24, R(front / len)]]) P.seg(a, b, FLOOR, FLOOR + 1.5, 0.08, C.cmu, { off: 0.33, solid: false });
  for (const f of [0.3, 0.6]) {
    const l = L(f), r = R(f);
    P.light((l[0] + r[0]) / 2, (l[1] + r[1]) / 2, L2, { power: 0.25, range: 9, w: 0.2, d: 0.2, drop: ROOF });
  }
  P.label(L1, ...L(0.35), 'Royal Bank Cinema', 3);
}

export function* back(P) {
  const R = P.room, ring = outline(P), ceil = R.top(L2) - ROOF;
  yield* telus(P, ring, ceil);
  yield* cinema(P, ceil);

  // Level 2 behind the drum: from the lobby's seam round the drum's end to the Royal Bank Plaza's door K, the foyer
  // 280 by the cinema's cross aisle, the Great Performers Lounge and the rooms over the loading bay; the stair from
  // the stage door's hall comes up through it along the loading bay's wall.
  const tc = SEAM[1], dir = [32.9 - tc[0], -29.6 - tc[1]], onWall = (v) => [tc[0] + (dir[0] * (v - tc[1])) / dir[1], v];
  const ST = { v0: -14.7, v1: tc[1], u1: 28.7 }, u0 = onWall(ST.v0)[0] + 0.6;
  const ne = [...drumRun(-1, SEAM[0][0], 30), ...drumRun(1, SEAM_E[0][0], 30).reverse().slice(1), SEAM_E[1], CINEMA[0], CINEMA[3]];
  ne.push([39.5, -6.0], [39.5, -24.5], [32.9, -29.6], onWall(ST.v0), [ST.u1, ST.v0], [ST.u1, ST.v1], tc);
  P.slab(L2, ne, { color: C.polished, under: C.ochre });
  yield;
  yield* P.flight([u0, (ST.v0 + ST.v1) / 2], [ST.u1, (ST.v0 + ST.v1) / 2], FLOOR, 0, ST.v1 - ST.v0 - 0.02, { color: C.darkConc });
  yield* guard(P, [[ST.u1, ST.v0], onWall(ST.v0)], 0);
  yield* guard(P, [[tc[0] + 0.1, ST.v1], [ST.u1, ST.v1]], 0);
  yield* voids(P, L2, (u, v) => v > ST.v0 + 0.05 && v < ST.v1 - 0.05 && u < ST.u1 - 0.05 && u > onWall(v)[0] + 0.05, 0.25);

  // Level 1: the loading bay walled off from the stage door's hall (wide doors to it), the dressing rooms in a row
  // off the hall with their mirror counters, and the hall's way to the stage through the drum.
  yield* P.wall(line(onWall(-15.0), [38.6, -15.0], 0.6), FLOOR, -0.3, { color: C.board, open: [[33, 36.6, -16, -14]], head: 3.0 });
  P.label(L1, 31.5, -19.5, 'Loading Bay', 3);
  yield* P.wall(line([28, 1.2], [38.6, 1.2], 0.5), FLOOR, -0.3, { color: C.white, open: [28.7, 31.2, 33.6, 36.1].map((u) => [u, u + 1.0, 0, 2.4]), head: 2.2 });
  yield* P.wall(line([28, 5.0], [38.6, 5.0], 0.5), FLOOR, -0.3, { color: C.white });
  for (const u of [28, 30.6, 33.2, 35.8]) yield* P.wall([[u, 1.2], [u, 5.0]], FLOOR, -0.3, { color: C.white });
  yield* P.wall(line([28, 5.0], CINEMA[0], 0.5), FLOOR, -0.3, { color: C.white });
  for (const u0 of [28, 30.6, 33.2, 35.8]) {
    const u1 = Math.min(u0 + 2.6, 37.7), m = (u0 + u1) / 2;
    P.box(m, 4.55, FLOOR, u1 - u0 - 0.3, 0.78, 0.6, C.maple, { solid: true });
    P.box(m, 4.835, FLOOR + 1.05, u1 - u0 - 0.6, 0.85, 0.03, '#cfd8dc', { solid: false, mat: 'glass' });
    for (let k = 0; k < 5; k++) P.box(u0 + 0.5 + k * ((u1 - u0 - 1.0) / 4), 4.8, FLOOR + 2.0, 0.09, 0.09, 0.06, C.lamp, { mat: 'glow', solid: false });
    P.light(m, 3.1, L1, { power: 0.25, range: 5, w: 0.5, d: 0.5 });
    yield;
  }
  P.label(L1, 33, 3.1, 'Dressing Rooms', 2.5);
  P.label(L1, 32, -5.5, 'Stage Door', 2);
  for (const [u, v] of [[29, -2], [34, -6], [30, -18], [35, -21], [24.5, -9]]) P.light(u, v, L1, { power: 0.35, range: 7, w: 1.0, d: 0.25 });
  yield;

  // Level 2: the Great Performers Lounge, terracotta carpet between slate-painted walls, the bar, a long table.
  const gpl = [[27.4, -11.4], [27.4, -2.2], [39, -2.2]];
  yield* P.wall(line(gpl[0], gpl[1], 0.5).concat(line(gpl[1], gpl[2], 0.5).slice(1)), 0, ceil, { color: C.slatePaint, open: [[26.5, 28.5, -6.6, -4.6], [30, 32, -3, -1.5]], head: 2.3 });
  yield* P.wall(line([27.4, -11.4], [39, -11.4], 0.5), 0, ceil, { color: C.cmu, open: [[28.5, 30.5, -12, -10.8]], head: 2.3 });
  yield;
  P.box(32.6, -6.8, 0, 9.6, 0.02, 7.8, C.terracotta, { solid: false });
  P.box(36.2, -3.2, 0, 3.6, 1.05, 0.7, C.maple, { solid: true });
  P.box(36.2, -3.2, 1.05, 3.8, 0.05, 0.8, C.white, { solid: false });
  P.box(31.8, -7.0, 0, 4.8, 0.74, 1.1, C.mapleDark, { solid: true });
  for (let k = 0; k < 6; k++) for (const s of [-1, 1]) P.prop('chanChair', 29.9 + k * 0.76, -7.0 + s * 0.85, L2, { face: s > 0 ? -Math.PI / 2 : Math.PI / 2 });
  P.label(L2, 32.6, -8.8, 'Great Performers Lounge', 3);
  for (const [u, v] of [[30, -5], [35, -5], [30, -9.5], [35, -9.5]]) P.light(u, v, L2, { power: 0.35, range: 7, w: 0.25, d: 0.25, drop: ROOF });
  yield;

  // Foyer 280 and the washrooms: the plaza doors K, an orange vault between black ribs, the light-locks to the cinema.
  yield* P.wall(line([32.8, -2.2], [32.8, 6.0], 0.5), 0, ceil, { color: C.cmu, open: [[32, 33.6, 0.6, 2.4]], head: 2.3 });
  for (let k = 0; k < 6; k++) P.box(26 + k * 1.3, 4.2, ceil - 0.1, 0.12, 0.1, 9.0, C.joist, { ang: 0.2, solid: false });
  for (const [u, v] of [[28.5, 2], [29.5, 6.5], [24.5, -5.5], [22.5, 9]]) P.light(u, v, L2, { power: 0.35, range: 8, w: 0.5, d: 0.5, drop: ROOF });
  P.label(L2, 28.3, 3, 'Foyer 280', 2);
  P.label(L2, 35.8, 1.8, 'Washrooms', 1.5);
}
