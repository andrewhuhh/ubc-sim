import * as THREE from 'three';
import { baseOf, heightAt, GROUND } from '../world/terrain.js';
import { colliders, ARCH } from '../world/colliders.js';
import { reserve, LANDMARK } from '../world/clear.js';
import { libraryMaterial } from '../buildings/materials.js';
import { roofParts } from '../buildings/buildkit.js';
import { gisDoors } from '../buildings/doors.js';
import { inside, edges, T } from './shapes.js';

// The Asian Centre (Donald Matsuba, 1975-81): a low glass-and-concrete hall under a broad square pyramid roof, the
// steel roof frame of the Sanyo Pavilion at Expo '70, clad in narrow enamelled metal shingles (photos: Wikimedia
// Commons "UBC Asian Centre (August 2010)", "Asian Center UBC"; UBC Archives). The roof is the building: a deep eave
// with a dark fascia and soffit over storey-high bronze-framed glazing between board-formed concrete piers, and at
// the apex the "pagoda chimney", a gold-painted lattice skylight under a glazed gable with a heavy ridge beam. The
// site falls about 4.5 m from Memorial Road to the south side, so the hall stands on a concrete podium at the level
// of its uphill ground, with lower-level windows where the podium is a storey tall. The OSM block is drawn here
// (shell), on the footprint's own axes; physics gets the pyramid as the building's roof.

const A = { wall: 4.2, fascia: 0.6, over: 2.2, pitch: 0.5, course: 0.9, lip: 0.05, curb: 2.8, pier: 2.4, bay: 1.6, transom: 2.6 };
const GROUP = 'landmark:asian';

/** The footprint's axes from its longest wall: centre, angle, the half size of the square roof over it. */
function frame(p) {
  let best = 0, a = 0;
  for (const e of edges(p)) if (e.len > best) { best = e.len; a = Math.atan2(e.uz, e.ux); }
  const c = Math.cos(a), s = Math.sin(a);
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (let i = 0; i < p.length; i += 2) {
    const u = p[i] * c + p[i + 1] * s, v = -p[i] * s + p[i + 1] * c;
    u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
  }
  const um = (u0 + u1) / 2, vm = (v0 + v1) / 2;
  return { x: um * c - vm * s, z: um * s + vm * c, a, R: Math.max(u1 - u0, v1 - v0) / 2 + A.over };
}

/** Levels and frame for record b standing at y on ground(x, z): the hall floor clears all ground inside it. */
export function planAsianCentre(b, y, ground = heightAt) {
  const o = frame(b.p);
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, top = -Infinity;
  for (let i = 0; i < b.p.length; i += 2) {
    x0 = Math.min(x0, b.p[i]); x1 = Math.max(x1, b.p[i]);
    z0 = Math.min(z0, b.p[i + 1]); z1 = Math.max(z1, b.p[i + 1]);
  }
  for (let x = x0; x <= x1; x += 1.5) for (let z = z0; z <= z1; z += 1.5) if (inside(b.p, x, z)) top = Math.max(top, ground(x, z));
  const floor = top + 0.1 + GROUND, eave = floor + A.wall, edge = eave + A.fascia, apex = edge + o.R * A.pitch;
  return { p: b.p, o, y, ground, floor, eave, edge, apex, door: gisDoors(b)?.[0] || null };
}

export function prepareAsianCentre(data) {
  const b = data.buildings.find((r) => r.n === 'Asian Centre');
  if (!b) return null;
  const plan = planAsianCentre(b, baseOf(b)), { o, y, eave, edge, apex } = plan, R = o.R;
  const C = [[-R, -R], [R, -R], [R, R], [-R, R]], h = edge - y;
  const faces = C.map((c, i) => [[...c, h], [...C[(i + 1) % 4], h], [0, 0, apex - y]]);
  Object.assign(b, { shell: true, H: eave - y, lh: apex - y + 4, roof: { top: apex - y, parts: [roofParts(o, [-R, R, -R, R], faces, eave - y)] } });
  return plan;
}

/** Triangles with outward faces: each polygon (points [x, y, z]) is turned to face along out. */
class Faces {
  constructor() { this.pos = []; }

  add(pts, out) {
    const [a, b, c] = pts, n = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).cross(new THREE.Vector3(c[0] - a[0], c[1] - a[1], c[2] - a[2]));
    const q = n.x * out[0] + n.y * out[1] + n.z * out[2] < 0 ? [...pts].reverse() : pts;
    for (let i = 1; i + 1 < q.length; i++) this.pos.push(...q[0], ...q[i], ...q[i + 1]);
    return this;
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.computeVertexNormals();
    return g;
  }
}

/** A box on footprint edge e: s along it from its middle, off out from it, from y0 to y1, w along and d deep. */
const onEdge = (e, s, off, y0, y1, w, d) => [new THREE.BoxGeometry(w, y1 - y0, d), T(e.mx + e.ux * s + e.nx * off, (y0 + y1) / 2, e.mz + e.uz * s + e.nz * off, e.ry)];

/** A slab under the top corners [x, y, z] (four, round), down to y depth below each. */
function slab(F, top, depth) {
  const bot = top.map(([x, y, z]) => [x, y - depth, z]), cx = top.reduce((s, p) => s + p[0], 0) / 4, cz = top.reduce((s, p) => s + p[2], 0) / 4;
  F.add(top, [0, 1, 0]);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4, mx = (top[i][0] + top[j][0]) / 2 - cx, mz = (top[i][2] + top[j][2]) / 2 - cz;
    F.add([top[i], top[j], bot[j], bot[i]], [mx, 0, mz]);
  }
}

export function addAsianCentre(plan, { merge, M, mats }) {
  const { p, o, ground, floor, eave, edge, door } = plan, R = o.R, c = Math.cos(o.a), s = Math.sin(o.a);
  const W = (u, v) => [o.x + c * u - s * v, o.z + s * u + c * v];
  const Fr = T(o.x, 0, o.z, -o.a), at3 = (u, h, v, ry = 0, rx = 0) => Fr.clone().multiply(T(u, h, v, ry, rx));
  const Rf = new Faces(), Pd = new Faces(), Rp = new Faces(), Cb = new Faces();
  const Fa = merge(M('#3a2e25', { roughness: 0.8 })), Gd = merge(M('#c49a45', { roughness: 0.5, metalness: 0.2 }));
  const Mu = merge(M('#3b3128', { roughness: 0.45, metalness: 0.35 })), Gl = merge(mats.darkGlass), Sky = merge(mats.glass);
  const Co = merge(libraryMaterial('concrete-board', { color: '#aba796', far: true }));
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);

  // The roof: shingle courses from the eave up to the skylight curb, each lapping the one above by lip.
  const k = A.pitch, nrm = Math.hypot(1, k), step = A.course / nrm, r0 = A.curb, hAt = (d) => edge + (R - d) * k;
  for (const [nu, nv] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
    const P = (d, w, h) => [o.x + c * (nu * d - nv * w) - s * (nv * d + nu * w), h, o.z + s * (nu * d - nv * w) + c * (nv * d + nu * w)];
    const out = [c * nu - s * nv, 0, s * nu + c * nv], up = [out[0] * k, 1, out[2] * k];
    for (let d = R; d > r0 + 0.01; d -= step) {
      const d1 = Math.max(r0, d - step), dl = d + (A.lip * k) / nrm, hl = hAt(d) + A.lip / nrm;
      Rf.add([P(dl, -dl, hl), P(dl, dl, hl), P(d1, d1, hAt(d1)), P(d1, -d1, hAt(d1))], up);
      Rf.add([P(d, -d, hAt(d)), P(d, d, hAt(d)), P(dl, dl, hl), P(dl, -dl, hl)], [out[0], -k, out[2]]);
    }
    Fa.add(...onEdge({ mx: o.x + out[0] * (R - 0.15), mz: o.z + out[2] * (R - 0.15), ux: -out[2], uz: out[0], nx: out[0], nz: out[2], ry: Math.atan2(-out[0], -out[2]) }, 0, 0, eave, edge, 2 * R, 0.3));
  }
  merge(M('#8d887e', { roughness: 0.55, metalness: 0.2 })).add(Rf.geometry());
  merge(libraryMaterial('wood', { color: '#4e3a2a', far: true })).add(new THREE.PlaneGeometry(2 * R, 2 * R).rotateX(Math.PI / 2), at3(0, eave, 0));

  // The hall: podium from the ground to the floor, then glass between concrete piers up to the soffit.
  const run = (e) => [e.mx - e.ux * e.len / 2, e.mz - e.uz * e.len / 2, e.mx + e.ux * e.len / 2, e.mz + e.uz * e.len / 2];
  let front = null, best = Infinity;
  for (const e of edges(p)) {
    const [ax, az, bx, bz] = run(e);
    Pd.add([[ax, ground(ax, az) - 0.6, az], [bx, ground(bx, bz) - 0.6, bz], [bx, floor, bz], [ax, floor, az]], [e.nx, 0, e.nz]);
    if (door) {
      const t = Math.max(-e.len / 2, Math.min(e.len / 2, (door.x - e.mx) * e.ux + (door.z - e.mz) * e.uz)), d = Math.hypot(e.mx + e.ux * t - door.x, e.mz + e.uz * t - door.z);
      if (d < best) { best = d; front = { e, t }; }
    }
  }
  for (const e of edges(p)) {
    if (e.len < 5) { Co.add(...onEdge(e, 0, -0.1, floor - 0.05, eave, e.len + 0.1, 0.4)); continue; }
    const isFront = front?.e === e, pier = isFront ? 1.2 : A.pier, span = e.len - 2 * pier;
    for (const sg of [-1, 1]) Co.add(...onEdge(e, sg * (e.len - pier) / 2, -0.1, floor - 0.05, eave, pier, 0.4));
    Gl.add(...onEdge(e, 0, -0.05, floor, eave, span, 0.06));
    for (const [h, t] of [[floor + 0.06, 0.12], [floor + A.transom, 0.1], [eave - 0.08, 0.16]]) Mu.add(...onEdge(e, 0, 0.02, h - t / 2, h + t / 2, span, 0.12));
    const n = Math.max(1, Math.round(span / A.bay));
    for (let i = 1; i < n; i++) {
      const t = -span / 2 + (i * span) / n;
      if (isFront && Math.abs(t - front.t) < 1.3) continue;
      Mu.add(...onEdge(e, t, 0.02, floor, eave, 0.1, 0.14));
    }
    // Lower-level windows where the podium stands a storey out of the ground.
    for (let i = 0; i < n; i++) {
      const t = -span / 2 + ((i + 0.5) * span) / n, g = ground(e.mx + e.ux * t + e.nx, e.mz + e.uz * t + e.nz);
      if (floor - g < 3.4) continue;
      Gl.add(...onEdge(e, t, 0.03, floor - 3.1, floor - 0.8, span / n - 0.12, 0.06));
      Mu.add(...onEdge(e, t + span / n / 2, 0.05, floor - 3.1, floor - 0.8, 0.12, 0.12));
    }
  }
  Co.add(Pd.geometry());

  // The entrance: a bronze double door, the dark beam under the eave before it and a ramp between low concrete walls.
  if (front) {
    const { e, t } = front, g = ground(e.mx + e.ux * t + e.nx * 3, e.mz + e.uz * t + e.nz * 3);
    for (const sg of [-1, 0, 1]) Mu.add(...onEdge(e, t + sg * 1.05, 0.06, floor, floor + 2.5, sg ? 0.14 : 0.08, 0.16));
    Mu.add(...onEdge(e, t, 0.06, floor + 2.4, floor + 2.6, 2.24, 0.18));
    for (const sg of [-1, 1]) Mu.add(...onEdge(e, t + sg * 0.25, 0.14, floor + 0.95, floor + 1.05, 0.5, 0.05));
    const reach = (() => { const dx = e.nx, dz = e.nz, ou = dx * c + dz * s, ov = -dx * s + dz * c, mu = (e.mx - o.x) * c + (e.mz - o.z) * s, mv = -(e.mx - o.x) * s + (e.mz - o.z) * c; return Math.abs(ou) > Math.abs(ov) ? R - Math.sign(ou) * mu : R - Math.sign(ov) * mv; })();
    const [bx, bz] = [e.mx + e.ux * t + e.nx * (reach - 0.4), e.mz + e.uz * t + e.nz * (reach - 0.4)];
    Fa.add(box(9, 0.6, 0.3), T(bx, eave - 0.3, bz, e.ry));
    colliders.obb(bx, bz, e.ux, e.uz, 4.5, 0.15, eave - 0.6, eave, ARCH, GROUP);
    const rise = floor - g;
    if (rise > 0.12) {
      const L = Math.min(7, Math.max(2, rise / 0.07)), Q = (sl, off, h) => [e.mx + e.ux * (t + sl) + e.nx * off, h, e.mz + e.uz * (t + sl) + e.nz * off];
      const hy = (off) => floor - (rise * off) / L;
      slab(Rp, [Q(-1.5, 0, floor), Q(1.5, 0, floor), Q(1.5, L, hy(L)), Q(-1.5, L, hy(L))], 0.8);
      for (const sg of [-1, 1]) slab(Cb, [Q(sg * 1.5, 0, floor + 0.45), Q(sg * 1.85, 0, floor + 0.45), Q(sg * 1.85, L, hy(L) + 0.45), Q(sg * 1.5, L, hy(L) + 0.45)], 1.4);
    }
  }
  if (Rp.pos.length) {
    merge(mats.paving).add(Rp.geometry());
    Co.add(Cb.geometry());
  }

  // The skylight: a gold lattice on a curb at the apex, under a glazed gable with a ridge beam and upturned ends.
  const yc = hAt(r0) + 0.3, yb = yc + 1.3, tan = 0.65, yr = yb + r0 * tan + 0.1, Lr = r0 + 1.5, Wr = r0 + 1.1, ye = yr - Wr * tan;
  for (const sg of [-1, 1]) {
    Gd.add(box(2 * r0 + 0.3, 0.45, 0.3), at3(0, yc - 0.22, sg * r0));
    Gd.add(box(0.3, 0.45, 2 * r0 + 0.3), at3(sg * r0, yc - 0.22, 0));
    for (const h of [yc + 0.65, yb]) {
      Gd.add(box(2 * r0 + 0.2, 0.14, 0.14), at3(0, h, sg * r0));
      Gd.add(box(0.14, 0.14, 2 * r0 + 0.2), at3(sg * r0, h, 0));
    }
    Sky.add(box(2 * r0, yb - yc, 0.04), at3(0, (yc + yb) / 2, sg * r0));
    Sky.add(box(0.04, yb - yc, 2 * r0), at3(sg * r0, (yc + yb) / 2, 0));
    for (let i = -2; i <= 2; i++) {
      const q = (i * r0) / 2.5, post = Math.abs(i) === 2 || i === 0 ? 0.22 : 0.08;
      Gd.add(box(post, yb - yc, post), at3(q, (yc + yb) / 2, sg * r0));
      Gd.add(box(post, yb - yc, post), at3(sg * r0, (yc + yb) / 2, q));
    }
    const len = Wr * Math.hypot(1, tan), th = Math.atan(tan);
    Sky.add(box(2 * Lr, 0.04, len), at3(0, (yr + ye) / 2, (sg * Wr) / 2, 0, sg * th));
    for (let u = -Lr; u <= Lr + 0.01; u += (2 * Lr) / 10) Gd.add(box(0.12, 0.16, len + 0.2), at3(u, (yr + ye) / 2 + 0.1, (sg * Wr) / 2, 0, sg * th));
    for (const f of [0.35, 0.7]) Gd.add(box(2 * Lr, 0.12, 0.12), at3(0, yr - f * Wr * tan + 0.2, sg * f * Wr));
    Gd.add(box(2 * Lr + 0.2, 0.2, 0.2), at3(0, ye + 0.1, sg * Wr));
    Gd.add(box(0.5, 0.35, 0.6), at3(sg * (Lr + 0.6), yr + 0.55, 0));
    Gd.add(box(0.16, yr - yb, 0.16), at3(sg * r0, (yr + yb) / 2, 0));
  }
  Gd.add(box(2 * Lr + 1.2, 0.55, 0.45), at3(0, yr + 0.15, 0));
  const [lx, lz] = W(0, 0);
  colliders.obb(lx, lz, c, s, r0 + 0.15, r0 + 0.15, yc - 0.6, yb, ARCH, GROUP);
  colliders.roof(lx, lz, c, s, Lr, Wr, ye, [0, -tan, yr, 0, tan, yr], GROUP);

  // Nothing grows through the eaves.
  for (const [nu, nv] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) for (let w = -R; w <= R; w += 3) reserve(...W(nu * (R - 1.2) - nv * w, nv * (R - 1.2) + nu * w), 2, LANDMARK);
}
