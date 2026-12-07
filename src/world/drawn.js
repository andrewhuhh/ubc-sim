import * as THREE from 'three';
import { colliders, POST, MESH, STEP_UP } from './colliders.js';
import { heightAt, GROUND } from './terrain.js';

// Colliders for hand-modelled geometry (landmarks, storefronts) wherever physics doesn't already hold it: a face a walker
// can land on (facing up, up to 60 degrees) becomes a sloped roof shape, solid from just under its lowest corner up to
// the face, and an upright rectangle a walker can lean on becomes a thin wall behind it. Faces of soft materials
// (foliage, flags, water: marked with `soft`), unlit and shader materials (glows, signs, effects) and faces physics
// already answers (a footprint, a landmark's own colliders) are left alone; glass is solid. Shapes go in one collider
// group per 512 m tile. They are MESH shapes, like the building shells': an open interior's door knocks them out, and
// paintball rays and contact shadows leave them to the meshes.

const MIN_AREA = 0.25, LAND = 0.35, LEAN = 0.15, R = 0.36, TALL = 1.7, SLAB = 0.5, WALL = 0.12, CLIFF = 60, TILE = 512;
const UP = 0.5, SIDE = 0.3, F = 15, SLICE = 2000, STRIP = 2;

/** Marks a material as soft (foliage, flags, water): no collider is drawn from it. Returns it. */
export function soft(m) {
  m.userData.soft = true;
  return m;
}
/** Whether a material draws nothing solid: soft, unlit or shader-drawn, or invisible. */
export const unsolid = (m) => m.visible === false || m.userData?.soft || m.isMeshBasicMaterial || m.isShaderMaterial || (m.transparent && m.opacity < 0.05);
const grow = (a) => {
  const b = new Float64Array(a.length * 2);
  b.set(a);
  return b;
};

/**
 * The colliders for every mesh under roots (world space) that physics doesn't already hold, built a slice at a time: a
 * generator that yields every few thousand triangles and returns how many shapes it added. pumpDrawn runs it under a
 * time budget per frame; run it to the end where nothing draws (the checks). Triangles stay in a typed array and two
 * halves of a rectangle (sharing their long edge in one plane) are matched by a hash of that edge.
 */
export function* drawnColliders(roots, physics) {
  const m = new THREE.Matrix4(), im = new THREE.Matrix4(), meshes = [];
  for (const root of roots) {
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      if (o.isMesh && !o.userData.soft && o.geometry?.attributes?.position && ![].concat(o.material).some(unsolid)) meshes.push(o);
    });
  }
  let buf = new Float64Array(F * 8192), n = 0, work = 0;
  for (const o of meshes) {
    const attr = o.geometry.attributes.position, pos = attr.isInterleavedBufferAttribute ? attr.data.array : attr.array, stride = attr.isInterleavedBufferAttribute ? attr.data.stride : attr.itemSize, off = attr.offset ?? 0;
    const idx = o.geometry.index?.array, count = idx ? idx.length : attr.count;
    for (let k = 0; k < (o.isInstancedMesh ? o.count : 1); k++) {
      m.copy(o.matrixWorld);
      if (o.isInstancedMesh) { o.getMatrixAt(k, im); m.multiply(im); }
      const e = m.elements;
      for (let i = 0; i + 2 < count; i += 3) {
        if ((work += 3) > SLICE * 3) { work = 0; yield; }
        if (n + F > buf.length) buf = grow(buf);
        for (let j = 0; j < 3; j++) {
          const a = (idx ? idx[i + j] : i + j) * stride + off, x = pos[a], y = pos[a + 1], z = pos[a + 2], b = n + j * 3;
          buf[b] = e[0] * x + e[4] * y + e[8] * z + e[12];
          buf[b + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
          buf[b + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
        }
        const ax = buf[n + 3] - buf[n], ay = buf[n + 4] - buf[n + 1], az = buf[n + 5] - buf[n + 2];
        const bx = buf[n + 6] - buf[n], by = buf[n + 7] - buf[n + 1], bz = buf[n + 8] - buf[n + 2];
        let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
        const l = Math.hypot(nx, ny, nz);
        if (l < MIN_AREA) continue;
        nx /= l;
        ny /= l;
        nz /= l;
        const kind = ny > UP ? 1 : Math.abs(ny) < SIDE ? 2 : 0;
        if (!kind) continue;
        const cx = (buf[n] + buf[n + 3] + buf[n + 6]) / 3, cy = (buf[n + 1] + buf[n + 4] + buf[n + 7]) / 3, cz = (buf[n + 2] + buf[n + 5] + buf[n + 8]) / 3;
        if (kind === 1 && cy - terrain(cx, cz) < STEP_UP) continue;
        buf[n + 9] = nx;
        buf[n + 10] = ny;
        buf[n + 11] = nz;
        buf[n + 12] = l / 2;
        buf[n + 13] = kind;
        let best = 0;
        for (let j = 0; j < 3; j++) {
          const p = n + j * 3, q = n + ((j + 1) % 3) * 3, d = (buf[q] - buf[p]) ** 2 + (buf[q + 1] - buf[p + 1]) ** 2 + (buf[q + 2] - buf[p + 2]) ** 2;
          if (d > best) { best = d; buf[n + 14] = j; }
        }
        n += F;
      }
    }
  }
  const count = n / F, mate = new Int32Array(count).fill(-1), edges = new Map();
  const q = (x) => Math.round(x * 100);
  const corner = (t, j) => t * F + ((buf[t * F + 14] + j) % 3) * 3;
  const hash = (p) => (q(buf[p]) * 73856093) ^ (q(buf[p + 1]) * 19349663) ^ (q(buf[p + 2]) * 83492791);
  const same = (p, r) => q(buf[p]) === q(buf[r]) && q(buf[p + 1]) === q(buf[r + 1]) && q(buf[p + 2]) === q(buf[r + 2]);
  const dist = (p, r) => Math.hypot(buf[p] - buf[r], buf[p + 1] - buf[r + 1], buf[p + 2] - buf[r + 2]);
  for (let t = 0; t < count; t++) {
    if (++work > SLICE) { work = 0; yield; }
    const a = corner(t, 0), b = corner(t, 1), key = hash(a) + hash(b);
    const o = edges.get(key);
    if (o != null && mate[o] < 0) {
      const oa = corner(o, 0), ob = corner(o, 1), T = t * F, O = o * F;
      const flat = buf[T + 13] === buf[O + 13] && buf[T + 9] * buf[O + 9] + buf[T + 10] * buf[O + 10] + buf[T + 11] * buf[O + 11] > 0.999;
      if (flat && ((same(a, oa) && same(b, ob)) || (same(a, ob) && same(b, oa))) && Math.abs(dist(corner(t, 2), corner(o, 2)) - dist(a, b)) < 0.02) {
        mate[t] = o;
        mate[o] = t;
        edges.delete(key);
        continue;
      }
    }
    edges.set(key, t);
  }
  edges.clear();
  const vec = (p) => new THREE.Vector3(buf[p], buf[p + 1], buf[p + 2]);
  let added = 0;
  for (let t = 0; t < count; t++) {
    if (mate[t] >= 0 && mate[t] < t) continue;
    if ((work += 20) > SLICE) { work = 0; yield; }
    const T = t * F, o = mate[t], area = buf[T + 12] + (o >= 0 ? buf[o * F + 12] : 0);
    if (area < MIN_AREA) continue;
    const f = { kind: buf[T + 13], area, n: new THREE.Vector3(buf[T + 9], buf[T + 10], buf[T + 11]) };
    if (o >= 0) f.quad = [vec(corner(t, 2)), vec(corner(t, 0)), vec(corner(o, 2)), vec(corner(t, 1))];
    else f.tri = [vec(T), vec(T + 3), vec(T + 6)];
    const pts = f.quad || f.tri;
    f.c = pts.reduce((s, p) => s.add(p), new THREE.Vector3()).divideScalar(pts.length);
    if (held(f, physics)) continue;
    if (f.kind === 1 ? top(f) : wall(f)) added++;
  }
  buf = null;
  return added;
}

/** Steps a drawnColliders run for up to ms; returns false once it's done. */
export function pumpDrawn(run, ms) {
  const t0 = performance.now();
  while (performance.now() - t0 < ms) if (run.next().done) return false;
  return true;
}

const terrain = (x, z) => heightAt(x, z) + GROUND;
const group = (x, z) => 'drawn:' + Math.floor(x / TILE) + ',' + Math.floor(z / TILE);

// Whether physics already holds the face at its triangles' centres and at points near their corners (the points the
// collider audit samples): a top lands within LAND of it, a wall pushes a walker leaning LEAN into it back out. Wall points
// out of a walker's reach (under step height or overhead) don't count.
const probe = new THREE.Vector3(), at = new THREE.Vector3();
const BARY = [[1 / 3, 1 / 3], [0.15, 0.15], [0.7, 0.15], [0.15, 0.7]];
function held(f, physics) {
  const q = f.quad, tris = q ? [[q[0], q[1], q[3]], [q[1], q[2], q[3]]] : [f.tri];
  for (const [a, b, c] of tris) {
    for (const [u, w] of BARY) {
      at.copy(a).multiplyScalar(1 - u - w).addScaledVector(b, u).addScaledVector(c, w);
      if (holds(f, at, physics) === false) return false;
    }
  }
  return true;
}

function holds(f, c, physics) {
  const { n } = f;
  if (f.kind === 1) return physics.groundAt(c.x, c.z, c.y + 0.3, terrain(c.x, c.z)) >= c.y - LAND;
  const foot = physics.groundAt(c.x + n.x * 0.5, c.z + n.z * 0.5, c.y, terrain(c.x, c.z));
  if (c.y - foot < STEP_UP || c.y - foot > TALL) return null;
  probe.set(c.x + n.x * (R - LEAN), Math.max(foot, c.y - TALL + 0.2), c.z + n.z * (R - LEAN));
  const x = probe.x, z = probe.z;
  physics.resolve(probe, R, TALL);
  return (probe.x - x) ** 2 + (probe.z - z) ** 2 > 1e-6;
}

// A sloped roof shape over the face: an OBB along its first edge with the face's plane, cut by steep planes along the
// edges a triangle doesn't share with the box.
function top(f) {
  const pts = f.quad || f.tri, a = pts[0], b = pts[1];
  let ux = b.x - a.x, uz = b.z - a.z;
  const l = Math.hypot(ux, uz);
  if (l < 0.05) return false;
  ux /= l;
  uz /= l;
  const loc = pts.map((p) => [(p.x - a.x) * ux + (p.z - a.z) * uz, (p.z - a.z) * ux - (p.x - a.x) * uz, p.y]);
  const xs = loc.map((p) => p[0]), zs = loc.map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
  if (x1 - x0 < 0.05 || z1 - z0 < 0.05) return false;
  const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, cx = a.x + mx * ux - mz * uz, cz = a.z + mx * uz + mz * ux;
  const { n } = f, ay = -(n.x * ux + n.z * uz) / n.y, bz = -(n.z * ux - n.x * uz) / n.y;
  const planes = [ay, bz, a.y + ay * mx + bz * mz];
  const ymax = Math.max(...pts.map((p) => p.y)), ymin = Math.min(...pts.map((p) => p.y));
  const rect = f.quad && Math.abs((loc[1][0] - loc[0][0]) * (loc[2][0] - loc[1][0]) + (loc[1][1] - loc[0][1]) * (loc[2][1] - loc[1][1])) < 0.01;
  if (!rect) {
    const m = loc.length, sx = xs.reduce((s, q) => s + q, 0) / m, sz = zs.reduce((s, q) => s + q, 0) / m;
    for (let i = 0; i < m; i++) {
      const [px, pz] = loc[i], [qx, qz] = loc[(i + 1) % m], ex = qx - px, ez = qz - pz, el = Math.hypot(ex, ez);
      if (el < 1e-3) continue;
      let nx = -ez / el, nz = ex / el;
      if ((sx - px) * nx + (sz - pz) * nz < 0) { nx = -nx; nz = -nz; }
      if (Math.abs(nz) > 0.999 && (Math.abs(pz - z0) < 1e-3 || Math.abs(pz - z1) < 1e-3)) continue;
      if (Math.abs(nx) > 0.999 && (Math.abs(px - x0) < 1e-3 || Math.abs(px - x1) < 1e-3)) continue;
      planes.push(CLIFF * nx, CLIFF * nz, ymax + 1 - CLIFF * ((px - mx) * nx + (pz - mz) * nz));
    }
  }
  colliders.roof(cx, cz, ux, uz, (x1 - x0) / 2, (z1 - z0) / 2, ymin - SLAB, planes, group(cx, cz)).f |= MESH;
  return true;
}

// A thin wall behind an upright face, in strips at most STRIP wide, each as tall as the face is over its strip (a gable,
// a wall on a slope, a tapered column), so a door that opens through it knocks out only its own strip.
function wall(f) {
  const pts = f.quad || f.tri, { n } = f;
  let ux = -n.z, uz = n.x;
  const l = Math.hypot(ux, uz);
  if (l < 1e-3) return false;
  ux /= l;
  uz /= l;
  const ox = f.c.x - (n.x / l) * (WALL / 2), oz = f.c.z - (n.z / l) * (WALL / 2);
  const loc = pts.map((p) => [(p.x - f.c.x) * ux + (p.z - f.c.z) * uz, p.y]);
  const a0 = Math.min(...loc.map((p) => p[0])), a1 = Math.max(...loc.map((p) => p[0]));
  if (a1 - a0 < 0.2) return false;
  const span = (a) => {
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < loc.length; i++) {
      const [pa, py] = loc[i], [qa, qy] = loc[(i + 1) % loc.length];
      if ((a < Math.min(pa, qa) - 1e-6) || (a > Math.max(pa, qa) + 1e-6)) continue;
      const t = Math.abs(qa - pa) < 1e-6 ? null : (a - pa) / (qa - pa);
      for (const y of t == null ? [py, qy] : [py + (qy - py) * t]) { lo = Math.min(lo, y); hi = Math.max(hi, y); }
    }
    return [lo, hi];
  };
  const k = Math.max(1, Math.ceil((a1 - a0) / STRIP)), w = (a1 - a0) / k;
  const strips = [];
  for (let i = 0; i < k; i++) {
    const s0 = a0 + i * w, s1 = s0 + w, ys = [s0 + 1e-4, (s0 + s1) / 2, s1 - 1e-4].map(span);
    const lo = Math.min(...ys.map((y) => y[0])), hi = Math.max(...ys.map((y) => y[1]));
    if (hi - lo > 0.05) strips.push([s0, s1, lo, hi]);
  }
  for (const [s0, s1, lo, hi] of strips) {
    const m = (s0 + s1) / 2, cx = ox + ux * m, cz = oz + uz * m;
    colliders.obb(cx, cz, ux, uz, (s1 - s0) / 2, WALL / 2, lo, hi, POST | MESH, group(cx, cz));
  }
  return strips.length > 0;
}
