import * as THREE from 'three';
import { override } from '../templates.js';
import { BEATY, plan } from '../../landmarks/beatydata.js';
import { WHALE } from './beaty/props.js';

// Beaty Biodiversity Museum, the glass pavilion on Main Mall (Patkau Architects, 2010), laid out from Patkau's
// published ground plan and section BB registered on the OSM footprint, the museum's visitor guide, accessibility and
// directions pages, and public photos (sources per element in the Mapper drive, reports/UBCS-394.md and
// handoffs/UBCS-394). The plan frame is landmarks/beatydata.js. One level at Main Mall grade and the whale hall's lower
// floor 4.2 m below: the main door in the north end wall under the breezeway canopy, a landing and the walkway along
// the east glass past the whale, the admission and gift shop platform at the south end with its door to the cafe side,
// and the switchback ramp along the west glass down to the floor under the whale. The galleries beyond the lower floor
// (collections, theatre) are walls.

const C = {
  frame: '#55595d', concrete: '#bdbab3', board: '#aeaba4', polished: '#c9c7c1', lower: '#8f908c', black: '#1c1d1f',
  rail: '#8d949b', mesh: '#8a8e91', beam: '#6f7377', niche: '#f2e4c4', accent: '#c8402e', panel: '#e0553a', white: '#f4f1ea',
  glass: '#9fc3d6', cable: '#c9cdd1', dark: '#2a2b2e',
};
const LOW = 0, MAIN = 1, RAIL = 1.0, CEIL = 0.3;
const [U0, U1] = BEATY.hall.u, VE = BEATY.hall.v[1];
// The switchback ramp: lane A along the west glass from the platform down to the north landing, lane B back south to
// the lower floor (about 1:13 each; the accessibility page's "ramp with a fitted handrail").
const A = { v: [0.35, 1.95], u: [5, U1], y: [BEATY.lower / 2, 0] };
const B = { v: [2.15, 3.85], u: [5, 31], y: [BEATY.lower / 2, BEATY.lower] };
const laneY = (k, u) => k.y[0] + ((k.y[1] - k.y[0]) * Math.max(0, Math.min(1, (u - k.u[0]) / (k.u[1] - k.u[0]))));

override({ id: BEATY.id }, function* (room) {
  room.levels = [BEATY.lower, 0];
  room.names = ['Lower level', 'Main level'];
  const P = (u, v) => room.local(...plan(u, v));
  const R = (u0, u1, v0, v1) => {
    const [a, b] = P(u0, v0), [c, d] = P(u1, v1);
    return [Math.min(a, c), Math.max(a, c), Math.min(b, d), Math.max(b, d)];
  };
  const [o0, o1] = P(0, 0), [x1, y1] = P(1, 0), [w1, w2] = P(0, 1), du = [x1 - o0, y1 - o1], dv = [w1 - o0, w2 - o1];
  const dir = (d) => (Math.abs(d[0]) > Math.abs(d[1]) ? (d[0] > 0 ? '+s' : '-s') : d[1] > 0 ? '+t' : '-t');
  const rotU = Math.atan2(-du[1], du[0]), mirrored = du[0] * dv[1] - du[1] * dv[0] < 0;
  /** A box w along u, d along v, from y up h, centred on plan (u, v). */
  const box = (u, v, y, w, h, d, color, o = {}) => room.box(...P(u, v), y, w, h, d, color, { rot: rotU, ...o });
  /** A block over plan rect u0..u1 x v0..v1 from yb up to a top that runs from ta at u0 to tb at u1 (ramp parapets). */
  const wedge = (u0, u1, v0, v1, yb, ta, tb, color, solid = true) => {
    room.add(() => {
      const g = new THREE.BoxGeometry(1, 1, 1).toNonIndexed(), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const f = p.getX(i) + 0.5, u = u0 + (u1 - u0) * f, v = v0 + (v1 - v0) * (p.getZ(i) + 0.5), [s, t] = P(u, v);
        p.setXYZ(i, s, p.getY(i) < 0 ? yb : ta + (tb - ta) * f, t);
      }
      if (mirrored) for (let i = 0; i < p.count; i += 3) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        p.setXYZ(i, p.getX(i + 1), p.getY(i + 1), p.getZ(i + 1));
        p.setXYZ(i + 1, x, y, z);
      }
      g.computeVertexNormals();
      return g;
    }, color, 0, 0, 0);
    if (!solid) return;
    // Colliders in runs of up to 3 m, each as high as the run's low end, so a parapet stays well over a walker's step.
    const n = Math.ceil((u1 - u0) / 3), run = (u1 - u0) / n;
    for (let u = u0; u < u1 - 0.01; u += run) {
      const e = Math.min(u1, u + run), top = Math.min(ta + ((tb - ta) * (u - u0)) / (u1 - u0), ta + ((tb - ta) * (e - u0)) / (u1 - u0));
      room.solid(...P((u + e) / 2, (v0 + v1) / 2), yb, top, e - u, v1 - v0, rotU);
    }
  };
  const hc = room.H - CEIL - 0.3;

  // Doors: the main door in the north end wall at the east walkway, the south door to the cafe side.
  room.doors = [];
  for (const [u, v] of [BEATY.doors.north, BEATY.doors.south]) room.door(...P(u, v), { level: MAIN, w: 2.4 });
  yield;

  // The outline: board-formed concrete below grade, full-height glass in slim aluminium frames above, with a transom.
  const r = room.ring, n = r.length / 2;
  for (let k = 0; k < n; k++) {
    const a = k * 2, b = ((k + 1) % n) * 2, len = Math.hypot(r[b] - r[a], r[b + 1] - r[a + 1]);
    if (len < 0.3) continue;
    const es = (r[b] - r[a]) / len, et = (r[b + 1] - r[a + 1]) / len, ns = -et * 0.25, nt = es * 0.25;
    const line = [r[a] + ns, r[a + 1] + nt, r[b] + ns, r[b + 1] + nt], gaps = room.doors.filter((d) => d.edge === k).map((d) => [d.u, d.w + 0.1]);
    room.wall(LOW, ...line, { h: -BEATY.lower - 0.3, color: C.board });
    room.wall(MAIN, ...line, { h: hc, color: C.frame, windows: [0.05, hc - 0.12], gaps });
    const ms = (line[0] + line[2]) / 2, mt = (line[1] + line[3]) / 2;
    room.box(ms, mt, 2.8, len - 0.4, 0.06, 0.1, C.frame, { rot: Math.atan2(-et, es), solid: false });
    yield;
  }
  // From outside the glass shows the hall: the shell is cut along every face, the doors' heads and the roof edge kept.
  const [s0, s1, t0, t1] = R(0, BEATY.L, 0, BEATY.W);
  for (const rect of [[s0 - 0.6, s0 + 0.6, t0 + 0.4, t1 - 0.4], [s1 - 0.6, s1 + 0.6, t0 + 0.4, t1 - 0.4], [s0 + 0.4, s1 - 0.4, t0 - 0.6, t0 + 0.6], [s0 + 0.4, s1 - 0.4, t1 - 0.6, t1 + 0.6]]) room.cut(rect, 0.05, hc - 0.1);

  // Floors: the lower floor, the main level open over the whale hall, the mesh ceiling under the roof slab.
  room.slab(LOW, null, { color: C.lower, under: C.lower });
  room.slab(MAIN, null, { color: C.polished, under: C.concrete });
  room.hole(MAIN, R(U0, U1, -1, VE));
  room.slab(2, null, { y: room.H - CEIL, color: C.concrete, under: C.mesh });
  for (let u = 1.2; u < BEATY.L; u += 2.4) box(u, BEATY.W / 2, hc - 0.28, 0.12, 0.28, BEATY.W - 0.6, C.beam, { solid: false });
  yield;

  // The ramp: lane A down from the platform, the landing at the north end, lane B back to the lower floor; concrete
  // parapets with steel handrails, the west glass's sill at the top of lane A.
  room.ramp(R(A.u[0], A.u[1], ...A.v), A.y[0], A.y[1], dir(du), { color: C.lower });
  room.ramp(R(U0 + 0.1, A.u[0], A.v[0], B.v[1]), A.y[0], A.y[0], dir(du), { color: C.lower });
  room.ramp(R(B.u[0], B.u[1], ...B.v), B.y[0], B.y[1], dir(du), { color: C.lower });
  wedge(A.u[0], U1, A.v[1], B.v[0], BEATY.lower, laneY(A, A.u[0]) + RAIL, RAIL, C.concrete);
  wedge(U0, A.u[0], B.v[1], B.v[1] + 0.2, BEATY.lower, laneY(B, 0) + RAIL, laneY(B, 0) + RAIL, C.concrete);
  wedge(A.u[0], B.u[1], B.v[1], B.v[1] + 0.2, BEATY.lower, laneY(B, A.u[0]) + RAIL, laneY(B, B.u[1]) + RAIL, C.concrete);
  wedge(A.u[0], U1, A.v[0], A.v[0] + 0.05, laneY(A, A.u[0]) + 0.86, laneY(A, A.u[0]) + 0.9, 0.9, C.rail, false);
  wedge(A.u[0], B.u[1], B.v[1] - 0.05, B.v[1], laneY(B, A.u[0]) + 0.86, laneY(B, A.u[0]) + 0.9, laneY(B, B.u[1]) + 0.9, C.rail, false);
  yield;

  // The hall's lower walls: the north end with the door to the galleries beyond, the black casework of collection
  // vitrines under the east walkway (lit niches, the red line), and the south wall under the platform.
  room.wall(LOW, ...P(U0, 0.2), ...P(U0, VE), { h: -BEATY.lower - 0.3, color: C.board });
  box(U0 + 0.13, 7.0, BEATY.lower, 0.06, 2.4, 1.8, C.dark, { solid: false });
  room.wall(LOW, ...P(U0, VE + 0.1), ...P(U1, VE + 0.1), { h: -BEATY.lower - 0.3, color: C.black });
  box((U0 + U1) / 2, VE - 0.03, BEATY.lower + 1.0, U1 - U0 - 0.4, 0.04, 0.04, C.accent, { solid: false });
  for (let u = U0 + 2; u < U1 - 1; u += 3) box(u, VE - 0.01, BEATY.lower + 1.35, 1.3, 0.8, 0.02, C.niche, { mat: 'glow', solid: false });
  room.wall(LOW, ...P(U1, 0.2), ...P(U1, VE + 0.2), { h: -BEATY.lower - 0.3, color: C.board });
  yield;

  // Edges of the main level over the hall: the black interpretive rail along the east walkway, glass balustrades on
  // the north landing and the platform's edge.
  box((U0 + U1) / 2, VE + 0.25, 0, U1 - U0, 1.1, 0.5, C.black, { solid: true });
  box((U0 + U1) / 2, VE + 0.25, 1.1, U1 - U0, 0.03, 0.56, C.dark, { solid: false });
  for (const [u, v0, v1] of [[U0, 0.25, VE], [U1, B.v[0], VE]]) {
    box(u, (v0 + v1) / 2, 0, 0.05, RAIL + 0.05, v1 - v0, C.glass, { mat: 'glass', solid: true });
    box(u, (v0 + v1) / 2, RAIL + 0.05, 0.08, 0.05, v1 - v0, C.rail, { solid: false });
  }
  yield;

  // The whale, hung over the hall's middle on cables, head toward the platform.
  const [ws, wt] = P(19.0, 7.0);
  for (const kind of WHALE) room.prop(kind, ws, wt, MAIN, { rot: Math.atan2(du[0], du[1]), solid: false });
  for (const [u, v, y] of [[8, 7, 2.7], [13, 7, 3.4], [19, 7, 3.9], [22.5, 5.8, 3.6], [22.5, 8.2, 3.6], [26, 7, 3.2], [29, 7, 3.4]]) box(u, v, y, 0.02, hc - y, 0.02, C.cable, { solid: false });
  yield;

  // The platform: the concrete box over the admission and gift shop counters with its Admission banner, backlit
  // shelving under it, the shop's open shelving, the water fountain near the desk and cafe tables by the south glass.
  box(42.2, 5.2, 2.6, 7.4, hc - 2.6, 7.4, C.concrete, { solid: false });
  box(45.7, 5.2, 0, 0.5, 2.6, 7.2, C.dark, { solid: true });
  for (let v = 2.2; v < 8.5; v += 1.5) box(45.42, v, 1.2, 0.02, 0.05, 1.2, C.niche, { mat: 'glow', solid: false });
  box(38.48, 7.2, 3.4, 0.04, 2.6, 2.4, C.panel, { solid: false });
  for (const [dv, dy, w, h] of [[0, 0.85, 1.0, 0.06], [0, 0.25, 1.0, 0.06], [-0.48, 0.55, 0.06, 0.66], [0.48, 0.55, 0.06, 0.66]]) box(38.45, 7.6 + dv, 4.2 + dy, 0.02, h, w, C.white, { solid: false });
  room.prop('beatyCounter', ...P(40.6, 7.0), MAIN, { rot: rotU + Math.PI / 2 });
  room.prop('beatyCounter', ...P(40.6, 3.2), MAIN, { rot: rotU + Math.PI / 2 });
  for (const [u, v] of [[35.6, 3.2], [35.6, 6.0], [35.6, 8.8], [47.8, 12.9], [47.8, 10.8]]) room.prop('beatyShelf', ...P(u, v), MAIN, { rot: rotU + Math.PI / 2 });
  box(45.7, 9.6, 0, 0.4, 0.95, 0.5, C.rail, { solid: true });
  for (const [u, v] of [[50.2, 4.0], [50.2, 8.0], [50.2, 11.5]]) {
    room.prop('roundTable', ...P(u, v), MAIN);
    for (const a of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) room.prop('chair', ...P(u + Math.cos(a) * 0.85, v + Math.sin(a) * 0.85), MAIN, { rot: rotU + a - Math.PI / 2, solid: false });
  }
  yield;

  // Daylight dominates; warm spots on stems pick out the bones.
  for (let u = 6; u < BEATY.L; u += 8) for (const v of [3.5, 10.5]) room.light(...P(u, v), MAIN, { power: 0.45, range: 10, w: 0.3, d: 0.3, drop: CEIL + 0.3 });

  room.label(LOW, R(U0, U1, 0, VE), 'Djavad Mowafaghian Atrium');
  room.label(MAIN, R(0, U1, 0, BEATY.W), 'Djavad Mowafaghian Atrium');
  room.label(MAIN, R(U1, BEATY.L, 0, BEATY.W), 'Admission and gift shop');
});
