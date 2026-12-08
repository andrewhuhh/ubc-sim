// Coplanar faces: same-facing faces of two parts of an interior that share a plane and overlap z-fight, since the depth
// test cannot order them and they flicker as the camera moves (a floor finish laid on a slab, two walls drawn along one
// line, a panel flush with a wall). Room settles them before merging: in each such plane the parts are ranked by the
// area they have in it, the largest stays, and every part that overlaps one ranked above it moves its face out along
// the normal by NUDGE per rank, edges and all, so it stays closed. A pure module: parts are position/normal/colour
// geometries (non-indexed), changed in place.

/** How far a settled face moves per rank: far beyond the depth buffer's resolution indoors, too little to see. */
export const NUDGE = 0.003;
/** Faces closer than this are one plane. */
const PLANE_TOL = 0.001;
const BIN = 0.004, Q = 256, QN = 2 * Q + 1, DB = 1 << 17, CELL = 2;
/** Units of work between yields (a candidate pair, a triangle pair compared; an overlap clipped counts 16). */
const WORK = 256;
const SHARDS = 256;

/** Overlap area of triangles a and b (9 floats each from P at offsets i and j), both in the plane with normal n. */
function overlap(P, i, j, nx, ny, nz) {
  const ax = Math.abs(nx) > 0.9 ? 0 : 1, ay = ax ? 0 : 1, ux0 = ny * 0 - nz * ay, uy0 = nz * ax - nx * 0, uz0 = nx * ay - ny * ax;
  const ul = Math.hypot(ux0, uy0, uz0), ux = ux0 / ul, uy = uy0 / ul, uz = uz0 / ul;
  const vx = ny * uz - nz * uy, vy = nz * ux - nx * uz, vz = nx * uy - ny * ux;
  const flat = (o) => [0, 3, 6].map((k) => [P[o + k] * ux + P[o + k + 1] * uy + P[o + k + 2] * uz, P[o + k] * vx + P[o + k + 1] * vy + P[o + k + 2] * vz]);
  let poly = flat(i);
  const clip = flat(j);
  const ccw = (q) => (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[1][1] - q[0][1]) * (q[2][0] - q[0][0]) > 0;
  if (!ccw(poly)) poly.reverse();
  if (!ccw(clip)) clip.reverse();
  for (let e = 0; e < 3 && poly.length; e++) {
    const A = clip[e], B = clip[(e + 1) % 3], side = (p) => (B[0] - A[0]) * (p[1] - A[1]) - (B[1] - A[1]) * (p[0] - A[0]);
    const next = [];
    for (let k = 0; k < poly.length; k++) {
      const p = poly[k], q = poly[(k + 1) % poly.length], sp = side(p), sq = side(q);
      if (sp >= 0) next.push(p);
      if ((sp >= 0) !== (sq >= 0)) { const f = sp / (sp - sq); next.push([p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f]); }
    }
    poly = next;
  }
  let a = 0;
  for (let k = 0; k < poly.length; k++) { const p = poly[k], q = poly[(k + 1) % poly.length]; a += p[0] * q[1] - q[0] * p[1]; }
  return Math.abs(a) / 2;
}

/** settle() in steps: yields every few thousand triangles. Returns how many faces moved. */
export function* settling(parts) {
  let n = 0;
  for (let p = 0; p < parts.length; p++) {
    n += parts[p].attributes.position.array.length / 9;
    if (p % 2048 === 2047) yield;
  }
  // Allocated one array a step: on the largest interiors they are megabytes each.
  const part = new Int32Array(n), off = new Int32Array(n);
  yield;
  const N = new Float32Array(n * 3);
  yield;
  const D = new Float64Array(n), A = new Float32Array(n);
  yield;
  const box = new Float32Array(n * 6);
  yield;
  // Plane groups by key, in first-seen order: the map is split so no one Map grows (and rehashes) past a few thousand.
  const next = new Int32Array(n).fill(-1), shards = Array.from({ length: SHARDS }, () => new Map()), order = [];
  const heads = (key) => shards[((key % SHARDS) + SHARDS) % SHARDS];
  yield;
  let k = 0;
  for (let p = 0; p < parts.length; p++) {
    const P = parts[p].attributes.position.array;
    for (let i = 0; i < P.length; i += 9, k++) {
      const e1x = P[i + 3] - P[i], e1y = P[i + 4] - P[i + 1], e1z = P[i + 5] - P[i + 2], e2x = P[i + 6] - P[i], e2y = P[i + 7] - P[i + 1], e2z = P[i + 8] - P[i + 2];
      const cx = e1y * e2z - e1z * e2y, cy = e1z * e2x - e1x * e2z, cz = e1x * e2y - e1y * e2x, l = Math.hypot(cx, cy, cz);
      part[k] = p;
      off[k] = i;
      if (l < 2e-5) { A[k] = 0; continue; }
      const nx = cx / l, ny = cy / l, nz = cz / l, d = nx * P[i] + ny * P[i + 1] + nz * P[i + 2];
      N[k * 3] = nx; N[k * 3 + 1] = ny; N[k * 3 + 2] = nz;
      D[k] = d;
      A[k] = l / 2;
      for (let c = 0; c < 3; c++) {
        box[k * 6 + c] = Math.min(P[i + c], P[i + 3 + c], P[i + 6 + c]);
        box[k * 6 + 3 + c] = Math.max(P[i + c], P[i + 3 + c], P[i + 6 + c]);
      }
      const key = (((Math.round(nx * Q) + Q) * QN + Math.round(ny * Q) + Q) * QN + Math.round(nz * Q) + Q) * 2 * DB + Math.floor(d / BIN) + DB;
      const map = heads(key), h = map.get(key);
      if (h === undefined) order.push(key);
      next[k] = h ?? -1;
      map.set(key, k);
      if ((k & 255) === 0) yield;
    }
  }
  // Conflicts: pairs of parts with overlapping same-facing faces within PLANE_TOL, per plane group.
  const moves = new Map();
  let work = 0;
  for (const key of order) {
    if (++work > WORK) { work = 0; yield; }
    const all = [];
    for (const head of [heads(key).get(key), heads(key + 1).get(key + 1)]) {
      for (let i = head ?? -1; i >= 0; i = next[i]) {
        all.push(i);
        if (++work > WORK) { work = 0; yield; }
      }
    }
    if (all.every((i) => part[i] === part[all[0]])) continue;
    // Each part's faces in this plane, as one box; parts whose boxes overlap in the plane are tested triangle by triangle.
    const byPart = new Map();
    for (const i of all) {
      if (++work > WORK) { work = 0; yield; }
      if (!A[i]) continue;
      let f = byPart.get(part[i]);
      if (!f) byPart.set(part[i], (f = { p: part[i], tris: [], lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity], d: D[i] }));
      f.tris.push(i);
      for (let c = 0; c < 3; c++) {
        f.lo[c] = Math.min(f.lo[c], box[i * 6 + c]);
        f.hi[c] = Math.max(f.hi[c], box[i * 6 + 3 + c]);
      }
    }
    if (byPart.size < 2) continue;
    const h0 = all[0], ax = Math.abs(N[h0 * 3]) <= Math.abs(N[h0 * 3 + 2]) ? 0 : 2;
    const flat = Math.abs(N[h0 * 3]) > 0.9 ? 0 : Math.abs(N[h0 * 3 + 1]) > 0.9 ? 1 : Math.abs(N[h0 * 3 + 2]) > 0.9 ? 2 : -1;
    // Candidates share a cell of a CELL grid laid on the plane's two in-plane axes.
    const [u, v] = flat === 0 ? [2, 1] : flat === 2 ? [0, 1] : flat === 1 ? [0, 2] : [ax, 1];
    const cells = new Map(), seen = new Set(), cand = [];
    for (const f of byPart.values()) {
      if (++work > WORK) { work = 0; yield; }
      const u0 = Math.floor(f.lo[u] / CELL), u1 = Math.floor(f.hi[u] / CELL), v0 = Math.floor(f.lo[v] / CELL), v1 = Math.floor(f.hi[v] / CELL);
      for (let a = u0; a <= u1; a++) {
        for (let b = v0; b <= v1; b++) {
          if (++work > WORK) { work = 0; yield; }
          const c = a * 65536 + b, list = cells.get(c);
          if (!list) { cells.set(c, [f]); continue; }
          for (const g of list) {
            if (++work > WORK) { work = 0; yield; }
            const pk = Math.min(f.p, g.p) * parts.length + Math.max(f.p, g.p);
            if (!seen.has(pk)) { seen.add(pk); cand.push([f, g]); }
          }
          list.push(f);
        }
      }
    }
    if (!cand.length) continue;
    const pairs = new Map();
    for (const [f, g] of cand) {
      if (++work > WORK) { work = 0; yield; }
      let apart = Math.abs(f.d - g.d) > PLANE_TOL;
      for (let c = 0; c < 3 && !apart; c++) apart = c !== flat && Math.min(f.hi[c], g.hi[c]) - Math.max(f.lo[c], g.lo[c]) < 1e-4;
      if (apart) continue;
      let hit = false;
      for (const i of f.tris) {
        for (const j of g.tris) {
          if (++work > WORK) { work = 0; yield; }
          if (Math.abs(D[i] - D[j]) > PLANE_TOL || N[i * 3] * N[j * 3] + N[i * 3 + 1] * N[j * 3 + 1] + N[i * 3 + 2] * N[j * 3 + 2] < 0.9999) continue;
          let away = false;
          for (let c = 0; c < 3 && !away; c++) away = c !== flat && Math.min(box[i * 6 + 3 + c], box[j * 6 + 3 + c]) - Math.max(box[i * 6 + c], box[j * 6 + c]) < 1e-4;
          if (away) continue;
          work += 15;
          if (overlapOf(parts, part, off, i, j, N) >= 1e-4) { hit = true; break; }
        }
        if (hit) break;
      }
      if (hit) pairs.set(Math.min(f.p, g.p) * parts.length + Math.max(f.p, g.p), [f.p, g.p]);
    }
    if (!pairs.size) continue;
    // Rank the parts that clash here by their area in this plane; each moves one step above the highest it overlaps.
    const near = new Map();
    for (const [p, q] of pairs.values()) {
      (near.get(p) || near.set(p, []).get(p)).push(q);
      (near.get(q) || near.set(q, []).get(q)).push(p);
    }
    const sizes = new Map(), rank = new Map();
    for (const p of near.keys()) {
      let sum = 0;
      for (const i of byPart.get(p).tris) {
        if (++work > WORK) { work = 0; yield; }
        sum += A[i];
      }
      sizes.set(p, sum);
    }
    for (const p of [...near.keys()].sort((p, q) => sizes.get(q) - sizes.get(p) || p - q)) {
      let r = 0;
      for (const q of near.get(p)) if (rank.has(q)) r = Math.max(r, rank.get(q) + 1);
      rank.set(p, r);
      if (!r) continue;
      if (++work > WORK) { work = 0; yield; }
      const i = byPart.get(p).tris[0], list = moves.get(p) || moves.set(p, []).get(p);
      const same = list.find((m) => Math.abs(m[3] - D[i]) <= PLANE_TOL && m[0] * N[i * 3] + m[1] * N[i * 3 + 1] + m[2] * N[i * 3 + 2] > 0.9999);
      if (same) same[4] = Math.max(same[4], r * NUDGE);
      else list.push([N[i * 3], N[i * 3 + 1], N[i * 3 + 2], D[i], r * NUDGE]);
    }
  }
  // Move every vertex of a part that lies in a plane it settles out of, so the face's edges stretch with it.
  let moved = 0;
  for (const [p, list] of moves) {
    const P = parts[p].attributes.position.array;
    for (let v = 0; v < P.length; v += 3) {
      if ((work += list.length) > WORK) { work = 0; yield; }
      let dx = 0, dy = 0, dz = 0;
      for (const [nx, ny, nz, d, o] of list) {
        if (Math.abs(nx * P[v] + ny * P[v + 1] + nz * P[v + 2] - d) > PLANE_TOL * 2) continue;
        dx += nx * o; dy += ny * o; dz += nz * o;
      }
      P[v] += dx; P[v + 1] += dy; P[v + 2] += dz;
    }
    moved += list.length;
    yield;
  }
  return moved;
}

function overlapOf(parts, part, off, i, j, N) {
  const Pi = parts[part[i]].attributes.position.array, Pj = parts[part[j]].attributes.position.array, T = new Float64Array(18);
  for (let c = 0; c < 9; c++) { T[c] = Pi[off[i] + c]; T[9 + c] = Pj[off[j] + c]; }
  return overlap(T, 0, 9, N[i * 3], N[i * 3 + 1], N[i * 3 + 2]);
}

/** settling() at once. */
export function settle(parts) {
  const it = settling(parts);
  for (;;) {
    const r = it.next();
    if (r.done) return r.value;
  }
}
