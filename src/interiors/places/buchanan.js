import { override } from '../templates.js';
import { bake } from '../kits/place.js';
import { ID, uv, U, V, HALL, CEIL, C } from './buchanan/plan.js';
import { SLAB } from '../room.js';

// Buchanan Building Block A, a first slice of its Level 2: the Main Mall entrance (UBC wayfinding's main entrance of the
// Buchanan Building, the glass pavilion under the "BUCHANAN A" fascia between Block A's brick end wall and Block B), the
// entrance lobby A200 in the A-B link, corridor A220 along the block and lecture theatre A201 (181 fixed swivel tablet
// seats). Level 2 is the floor at Main Mall grade; Level 1 below opens on the West Courtyard and is not built, nor are
// A202, A203, the offices or the stair down. Plans: UBC Learning Spaces' published floor plans (2025) and BPW's 2009
// tender plan in the UBC Buchanan Courtyards report; sources per space in the Mapper drive, handoffs/UBCS-393.

override({ id: ID }, function* (room) {
  room.levels = [0];
  room.names = ['Level 2'];
  const P = (u, v) => room.local(...uv(u, v));
  const rect = (u0, u1, v0, v1) => {
    const [a, b] = P(u0, v0), [c, d] = P(u1, v1);
    return [Math.min(a, c), Math.max(a, c), Math.min(b, d), Math.max(b, d)];
  };
  const lamp = (s, t, ceil, o = {}) => room.light(s, t, 0, { drop: room.top(0) - ceil, ...o });
  const ceiling = (r, h, under = C.ceiling) => room.slab(1, r, { color: C.plenum, under, y: h + SLAB });

  // The Main Mall doors: two banks of four glass leaves in the link's glazed wall (Commons photos, 2011-2017), at the
  // OSM outline, which follows the canopy's edge rather than the glass line 2.3 m behind it. Outside, one forecourt:
  // the entrance platform, the full-width stairs (two flights of three risers in the photos) and the ramp beside them
  // along Block A's flank (P3, P4).
  room.doors = [];
  const [north, south] = [40.6, 46.9].map((u) => room.door(...P(u, 9.5), { w: 3.6 }));
  if (north && south) room.forecourt([north, south], { ramp: (south.s - north.s) * north.es + (south.t - north.t) * north.et > 0 ? -1 : 1, margin: 0.1, width: 1.4 });
  const link = rect(U.a201, U.b, 9.5, 9.5);
  const onFront = (s, t) => Math.abs(t - link[2]) < 0.6 && s > link[0] + 0.3 && s < link[1] - 0.3;

  yield* room.shelling({ wall: C.white, floors: false, inset: 0.1, band: (i, hh, s, t) => (onFront(s, t) ? [0.06, CEIL.lobby] : null) });
  room.cut([link[0] + 0.4, link[1] - 0.4, link[2] - 0.6, link[2] + 0.6], 0.05, CEIL.lobby);
  room.box((link[0] + link[1]) / 2, link[2] + 0.16, CEIL.lobby, link[1] - link[0], 0.6, 0.2, C.fascia, { outside: true });
  yield;

  // Floors: terrazzo in the lobby and corridor (a dark band down the corridor), the theatre's orange front carpet.
  const corridor = rect(U.end, U.a201, V.front, V.far), lobby = rect(U.a201, U.b, 9.5, V.far), hall = rect(U.end, U.a201, V.main, V.front);
  [lobby[0], hall[0], hall[1], hall[2]] = [corridor[1], corridor[0], corridor[1], corridor[3]];
  room.slab(0, lobby, { color: C.terrazzo, under: C.plenum });
  room.slab(0, corridor, { color: C.terrazzo, under: C.plenum });
  room.slab(0, hall, { color: C.carpet, under: C.plenum });
  const cm = (corridor[2] + corridor[3]) / 2;
  const [bandEnd] = P(49.6, V.far);
  room.box((corridor[0] + 0.3 + bandEnd) / 2, cm, 0, bandEnd - corridor[0] - 0.3, 0.012, 0.5, C.band);
  room.label(0, lobby, 'Entrance lobby');
  room.label(0, corridor, 'Corridor');
  room.label(0, hall, 'Lecture theatre A201');
  yield;

  // Ceilings: the pavilion's low white soffit with linear lights, the corridor's bulkheads either side of its glazed
  // ridge skylight, the theatre's beige ceiling with light slots, lower over the rear vestibules.
  ceiling(lobby, CEIL.lobby);
  ceiling(corridor, CEIL.corridor);
  ceiling(hall, CEIL.hall, C.hallCeiling);
  room.box((corridor[0] + corridor[1]) / 2, cm, CEIL.corridor - 0.02, corridor[1] - corridor[0] - 0.4, 0.02, 1.4, C.glowSky, { mat: 'glow' });
  for (let s = corridor[0] + 2; s < corridor[1] - 1; s += 4) for (const dt of [-1.9, 1.9]) lamp(s, cm + dt, CEIL.corridor, { w: 0.3, d: 0.3, power: 0.35, range: 6 });
  for (let s = lobby[0] + 2.5; s < lobby[1] - 1; s += 4.2) for (const f of [0.3, 0.7]) lamp(s, lobby[2] + (lobby[3] - lobby[2]) * f, CEIL.lobby, { w: 1.8, d: 0.12, power: 0.4, range: 7 });
  yield;

  yield* walls(room, P, rect);
  yield* theatre(room, P, lamp);
  yield* lobbyAndCorridor(room, P, rect, lamp);
});

/** Partitions: A201's front wall with its two vestibule doors, the corridor's far wall (A202, A203, the stair and the
 *  link's rooms behind closed doors), the slice's ends at A240 and Block B, and A201's end wall beside the lobby. */
function* walls(room, P, rect) {
  const line = (u0, v0, u1, v1, o = {}) => {
    const [s0, t0] = P(u0, v0), [s1, t1] = P(u1, v1);
    room.wall(0, s0, t0, s1, t1, { color: C.white, ...o });
  };
  line(U.end, V.front, U.a201, V.front, { gaps: [[HALL.doorB, 1.6], [HALL.doorA, 1.6]] });
  line(U.end, V.main, U.end, V.front);
  line(U.end, V.front, U.end, V.far);
  line(U.end, V.far, U.b, V.far);
  line(U.a201 - 0.2, 9.4, U.a201 - 0.2, V.front);
  yield;
  // Closed doors on the far wall (Learning Spaces plan: A202's and A203's front doors, the stair, A204, the A210 passage)
  // and at both ends of the slice.
  const shut = (u, v, w, n, rot) => {
    const [s, t] = P(u, v);
    room.box(s, t, 0, w, 2.15, 0.08, C.door, { rot, solid: false });
    for (let k = 0; k < n; k++) room.box(s + (k - (n - 1) / 2) * 0.12 * Math.cos(rot), t - (k - (n - 1) / 2) * 0.12 * Math.sin(rot), 1.0, 0.03, 0.3, 0.1, C.alu, { rot, solid: false });
  };
  for (const u of [13.8, 23.6, 25.4, 34.8, 40.2, 45.8, 54.2]) shut(u, V.far - 0.14, 1.0, 1, 0);
  shut(U.end + 0.14, (V.front + V.far) / 2, 1.8, 2, Math.PI / 2);
  shut(U.b - 0.49, (9.5 + V.far) / 2 + 1.2, 1.8, 2, Math.PI / 2);
  // Deep red full-height panels between the far wall's doors, as the 2010 corridor has them.
  for (const [u0, u1] of [[15, 22.6], [26.6, 33.8], [41.4, 44.8]]) {
    const [s0, t] = P(u0, V.far - 0.115), [s1] = P(u1, V.far - 0.115);
    room.box((s0 + s1) / 2, t, 0, s1 - s0, CEIL.corridor, 0.03, C.red, { solid: false });
  }
  yield;
}

/** A201: a wide, shallow room with its front (chalkboards, lectern) on the corridor wall and three low tiers rising toward
 *  Main Mall in faceted rows, the rear vestibules A201B and A201A at the front corners, maple slat cladding on the side
 *  walls (2011 360), no windows. */
function* theatre(room, P, lamp) {
  const [s0, t0] = P(U.end, V.front), at = (x, d) => [s0 + x, t0 + d], W = HALL.w - 0.3, D = HALL.d - 0.35;
  const wall = (a, b, o = {}) => room.wall(0, ...at(...a), ...at(...b), { color: C.white, ...o });
  const [vb, va] = [HALL.vestB, HALL.vestA];
  wall([vb[0], vb[3]], [vb[1], vb[3]]);
  wall([vb[1], 0], [vb[1], vb[3]], { gaps: [[1.3, 1.8]] });
  wall([va[0], va[3]], [va[1], va[3]]);
  wall([va[0], 0], [va[0], va[3]], { gaps: [[1.3, 1.8]] });
  wall(...HALL.chamferC);
  wall(...HALL.chamferSH);
  for (const v of [vb, va]) room.slab(1, [s0 + v[0], s0 + v[1], t0 + v[2], t0 + v[3]], { color: C.plenum, under: C.ceiling, y: CEIL.vest + SLAB });
  const [fs, ft] = at((vb[1] + va[0]) / 2, HALL.risers[0][1][1] / 2);
  room.box(fs, ft, 0, va[0] - vb[1], 0.012, HALL.risers[0][1][1], C.orange);
  for (const v of [vb, va]) {
    const [s, t] = at((v[0] + v[1]) / 2, (v[2] + v[3]) / 2);
    lamp(s, t, CEIL.vest, { w: 0.6, d: 0.6, power: 0.25, range: 4 });
  }
  yield;

  // Tiers: each riser line's far side stands to its tier top, as columns to the back wall plus a box along each sloping
  // run so the edge follows the line. The vestibules and chamfered corners bound them at the front.
  const depth = (line, x) => {
    let k = 0;
    while (k < line.length - 2 && x > line[k + 1][0]) k++;
    const [[xa, da], [xb, db]] = [line[k], line[k + 1]];
    return da + ((x - xa) * (db - da)) / (xb - xa);
  };
  const floorAt = (x) => (x < HALL.vestB[1] || x > HALL.vestA[0] ? HALL.vestA[3] : 0);
  for (let k = 0; k < HALL.risers.length; k++) {
    const line = HALL.risers[k], y = HALL.tiers[k], step = 0.8;
    for (let x = 0.1; x < W - 0.01; x += step) {
      const x1 = Math.min(W, x + step), xs = [x, x1, ...line.map((p) => p[0]).filter((q) => q > x && q < x1)];
      const front = Math.max(...xs.map((q) => Math.max(depth(line, q), floorAt(q))));
      if (front >= D) continue;
      const [s, t] = at((x + x1) / 2, (front + D) / 2);
      room.box(s, t, 0, x1 - x, y, D - front, C.carpet, { solid: true });
    }
    for (let i = 0; i + 1 < line.length; i++) {
      const [[xa, da], [xb, db]] = [line[i], line[i + 1]], len = Math.hypot(xb - xa, db - da), ex = (xb - xa) / len, ed = (db - da) / len;
      const nx = -ed * Math.sign(ex), nd = Math.abs(ex), [s, t] = at((xa + xb) / 2 + nx * 0.3, (da + db) / 2 + nd * 0.3), rot = Math.atan2(-ed, ex);
      if (da !== db) room.box(s, t, 0, len, y, 0.6, C.carpet, { rot, solid: true });
      const [ns, nt] = at((xa + xb) / 2 + nx * 0.03, (da + db) / 2 + nd * 0.03);
      room.box(ns, nt, y - 0.02, len, 0.025, 0.06, C.maple, { rot, solid: false });
    }
    yield;
  }

  // Seats: faceted rows behind each riser line (two to a tier, one at the back) and two on the front floor, facing the
  // front wall.
  const row = (line, off, y) => {
    for (let i = 0; i + 1 < line.length; i++) {
      const [[xa, da], [xb, db]] = [line[i], line[i + 1]], len = Math.hypot(xb - xa, db - da), ex = (xb - xa) / len, ed = (db - da) / len;
      const nx = -ed * Math.sign(ex), nd = Math.abs(ex), face = Math.atan2(-nx, -nd);
      for (let u = 0.45; u < len - 0.3; u += 0.64) {
        const x = xa + ex * u + nx * off, d = da + ed * u + nd * off;
        if (x < 0.5 || x > W - 0.5 || d > D - 0.45 || d < floorAt(x) + 0.5) continue;
        if (y === 0 && (d < 2.2 || x < HALL.vestB[1] + 0.6 || x > HALL.vestA[0] - 0.6)) continue;
        const [s, t] = at(x, d);
        bake(room, 'tabletChair', s, t, 0, { rot: face, y, solid: false });
      }
    }
  };
  row(HALL.risers[0], -2.1, 0);
  row(HALL.risers[0], -1.1, 0);
  yield;
  for (let k = 0; k < 3; k++) {
    const offs = k < 2 ? [0.55, 1.5] : [0.55];
    for (const o of offs) row(HALL.risers[k], o, HALL.tiers[k]);
    yield;
  }

  // The front: four grey-green chalkboards in aluminium frames, the maple lectern and two side tables, exit signs over
  // the vestibule openings; maple slats on both side walls; projectors and light slots overhead.
  const mid = W / 2;
  for (let k = 0; k < 4; k++) {
    const [s, t] = at(mid - 3.75 + k * 2.5, 0.12);
    room.box(s, t, 0.85, 2.4, 1.3, 0.04, C.alu, { solid: false });
    room.box(s, t + 0.025, 0.9, 2.3, 1.2, 0.02, C.chalk, { solid: false });
  }
  const [cs, ct] = at(mid, 0.2);
  room.box(cs, ct, 0.85, 10.2, 0.04, 0.12, C.alu, { solid: false });
  bake(room, 'lectern', ...at(mid - 1.8, 1.6), 0, { color: '#cfa569' });
  for (const dx of [-4.6, 4.6]) bake(room, 'desk', ...at(mid + dx, 1.4), 0, { color: '#cfa569' });
  for (const x of [HALL.vestB[1], HALL.vestA[0]]) {
    const [s, t] = at(x + (x < mid ? 0.06 : -0.06), 1.3);
    room.box(s, t, 2.25, 0.04, 0.16, 0.36, C.exit, { mat: 'glow', solid: false });
  }
  yield;
  for (const x of [0.13, W - 0.13]) {
    const d0 = x < mid ? 6.6 : 4.9, [s, t] = at(x, (d0 + D) / 2);
    room.box(s, t, 0.9, 0.04, 2.6, D - d0, C.mapleSlat, { solid: false });
    for (let d = d0 + 0.15; d < D - 0.1; d += 0.3) {
      const [ss, ts] = at(x + (x < mid ? 0.03 : -0.03), d);
      room.box(ss, ts, 0.9, 0.02, 2.6, 0.035, '#a8743c', { solid: false });
    }
  }
  yield;
  for (const dx of [-4, 4]) {
    const [s, t] = at(mid + dx, 6.5);
    room.box(s, t, CEIL.hall - 0.45, 0.5, 0.25, 0.45, '#e5e4e0', { solid: false });
    room.box(s, t, CEIL.hall - 0.2, 0.06, 0.2, 0.06, '#2a2a2d', { solid: false });
  }
  for (let d = 2.5; d < D; d += 3) {
    for (const dx of [-7, 0, 7]) {
      const [s, t] = at(mid + dx, d);
      lamp(s, t, CEIL.hall, { w: 3.2, d: 0.1, power: dx ? 0 : 0.45, range: 10 });
    }
  }
  for (const [x, d] of [[mid, 3.4], [mid - 6, 8.4], [mid + 6, 8.4], [mid, 11.1]]) room.spot('seat', ...at(x, d), 0, { heading: Math.PI });
  yield;
}

/** The lobby's lounge pocket at its Block B end (black and pale-blue sofas on a charcoal rug, a lilac back-lit panel), the
 *  Arts screen on its far wall, and the corridor's maple benches and notice boards along A201's wall. */
function* lobbyAndCorridor(room, P, rect, lamp) {
  const lb = rect(U.a201, U.b, 9.5, V.far), tm = (lb[2] + lb[3]) / 2;
  const [rs, rt] = P(52.6, 14.4);
  bake(room, 'rug', rs, rt, 0, { rot: Math.PI / 2, color: C.rug });
  bake(room, 'sofaGrey', rs + 1.2, rt, 0, { rot: -Math.PI / 2, color: C.sofaBlack });
  bake(room, 'sofaGrey', rs - 1.3, rt, 0, { rot: Math.PI / 2, color: C.sofaBlue });
  bake(room, 'coffeeTable', rs, rt, 0);
  const [ps, pt] = P(U.b - 0.4, 14.4);
  room.box(ps - 0.08, pt, 0.8, 0.06, 1.6, 2.6, C.maple, { solid: false });
  room.box(ps - 0.12, pt, 0.9, 0.04, 1.4, 2.4, C.lilac, { mat: 'glow', solid: false });
  const [ts, tt] = P(48.6, V.far - 0.3);
  bake(room, 'tvWall', ts, tt, 0, { rot: Math.PI });
  for (const [u, v] of [[42, 13], [45, 15.5], [50, 12]]) room.spot('stand', ...P(u, v), 0);
  yield;
  const [, fb] = P(0, V.front + 0.35);
  for (const [u, kind] of [[17, 'benchSlat'], [22, 'noticeBoard'], [27, 'benchSlat'], [31, 'benchSlat']]) {
    const [s] = P(u, V.front);
    bake(room, kind, s, kind === 'noticeBoard' ? fb - 0.3 : fb, 0, { rot: Math.PI });
  }
  for (const [u, v] of [[20, 15], [30, 16]]) room.spot('stand', ...P(u, v), 0);
  yield;
}
