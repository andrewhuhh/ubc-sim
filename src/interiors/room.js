import * as THREE from 'three';
import { colliders, ARCH, RIM, SOLID, STEP_UP } from '../world/colliders.js';
import { addEmitter } from '../render/emitters.js';
import { propGeometry, propBuilding, FOOT, SITS } from './interior-props.js';
import { rng } from '../buildings/buildkit.js';
import { Clip, insetRing, crosses, joinRings, cutOut } from './clip.js';
import { settling } from './faces.js';
import { liftShaft, liftMeshes } from './lifts.js';

export const COLORS = {
  tile: '#d9d4c8', terrazzo: '#c9c2b4', concrete: '#a7a59f', asphalt: '#5d5f63', drywall: '#ece8df', wood: '#b48a60',
  carpet: '#6f7e8c', ceiling: '#f1efe9', trim: '#4a4f57', glass: '#9fc3d6', glow: '#fff4dc', steel: '#8d949b',
};
export const SLAB = 0.3;
export const DOOR = { w: 2.2, h: 2.6 };
const WALL_T = 0.2;
// A door frame's jamb and head trim width, and a door leaf's thickness.
const DOOR_J = 0.05, LEAF_T = 0.045;
/** How far (m) from a seat the table it faces may stand (Room.tableSeats). */
const TABLE_R = 1.1;
const CLIP_IN = 0.04;
// Floats of position bounding reads between yields: 2048 vertices.
const BOUND_STEP = 3 << 11;
// Floats of position (and as many of normal and colour) in one interior mesh: 2304 triangles, 243 KB to upload.
const CHUNK = 2304 * 9;
// Cells or loop steps rectRegion works through between yields.
const REGION_STEP = 1 << 14;
// What one point of an outline walk counts for against REGION_STEP: a lookup and an allocation, not a cell.
const WALK = 8;
// Floats of a slab extrusion given normals and turned per step: 512 triangles.
const SLAB_STEP = 512 * 9;
const UP = new THREE.Vector3(0, 1, 0);

const TINTS = new Map();
const tint = (color) => {
  if (color instanceof THREE.Color) return color;
  let c = TINTS.get(color);
  if (!c) TINTS.set(color, (c = new THREE.Color(color)));
  return c;
};

function colored(geo, color) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g.attributes.uv) g.deleteAttribute('uv');
  if (g.attributes.uv1) g.deleteAttribute('uv1');
  const n = g.attributes.position.count, a = new Float32Array(n * 3);
  const c = tint(color);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}

const UNIT = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
const UNIT_P = UNIT.attributes.position.array, UNIT_N = UNIT.attributes.normal.array;

/**
 * Boxes ([w, h, d, color, s, y, t, rot] each: w x h x d centred at (s, y, t), turned rot about y) as one bare part, the
 * triangles new BoxGeometry().toNonIndexed() would give each after colored(), rotateY and translate, written in order
 * straight into one set of arrays: three allocations however many boxes, since each typed array allocated while the GC
 * is marking pays a share of the marking (a window's mullions made box by box took a frame, AGA-515). A bare part:
 * merge() only reads its arrays. A box may carry two more numbers, k0 and k1: its -x and +x ends slant, each end's x
 * moving k times z (a wall's mitred ends, Room.wall join).
 */
function boxesPart(list) {
  const n = UNIT_P.length, P = new Float32Array(n * list.length), N = new Float32Array(P.length), C = new Float32Array(P.length);
  for (let k = 0; k < list.length; k++) {
    const [w, h, d, color, s, y, t, rot, k0 = 0, k1 = 0] = list[k], cs = Math.cos(rot), sn = Math.sin(rot), c = tint(color), o = k * n;
    const f0 = 1 / Math.hypot(1, k0), f1 = 1 / Math.hypot(1, k1);
    for (let i = 0; i < n; i += 3) {
      const z = UNIT_P[i + 2] * d, x = UNIT_P[i] * w + (UNIT_P[i] < 0 ? k0 : k1) * z;
      let nx = UNIT_N[i], nz = UNIT_N[i + 2];
      if (nx < 0 && k0) { nz = k0 * f0; nx = -f0; } else if (nx > 0 && k1) { nz = -k1 * f1; nx = f1; }
      P[o + i] = x * cs + z * sn + s;
      P[o + i + 1] = UNIT_P[i + 1] * h + y;
      P[o + i + 2] = z * cs - x * sn + t;
      N[o + i] = nx * cs + nz * sn;
      N[o + i + 1] = UNIT_N[i + 1];
      N[o + i + 2] = nz * cs - nx * sn;
      C[o + i] = c.r;
      C[o + i + 1] = c.g;
      C[o + i + 2] = c.b;
    }
  }
  return { attributes: { position: { array: P }, normal: { array: N }, color: { array: C } }, dispose() {} };
}

/**
 * A copy of a position/normal/colour geometry (non-indexed), its colours multiplied by color (when given), turned rot
 * about y and moved to (s, y, t), as clone().rotateY().translate() would leave it. A bare part like boxesPart's.
 */
export function placedPart(geo, s, y, t, rot = 0, color = null) {
  const SP = geo.attributes.position.array, SN = geo.attributes.normal.array, SC = geo.attributes.color.array;
  const P = new Float32Array(SP.length), N = new Float32Array(SP.length), C = new Float32Array(SC);
  const cs = Math.cos(rot), sn = Math.sin(rot);
  for (let i = 0; i < P.length; i += 3) {
    const x = SP[i], z = SP[i + 2], nx = SN[i], nz = SN[i + 2];
    P[i] = x * cs + z * sn + s;
    P[i + 1] = SP[i + 1] + y;
    P[i + 2] = z * cs - x * sn + t;
    N[i] = nx * cs + nz * sn;
    N[i + 1] = SN[i + 1];
    N[i + 2] = nz * cs - nx * sn;
  }
  if (color) {
    const c = tint(color);
    for (let i = 0; i < C.length; i += 3) {
      C[i] *= c.r;
      C[i + 1] *= c.g;
      C[i + 2] *= c.b;
    }
  }
  return { attributes: { position: { array: P }, normal: { array: N }, color: { array: C } }, dispose() {} };
}

/**
 * Where building() writes a material's triangles: arrays of up to CHUNK floats each (out.room/out.o as Clip.into
 * expects), so each mesh made from them uploads in one frame's budget.
 */
class Chunks {
  constructor() {
    this.done = [];
    this.pos = this.nor = this.col = null;
    this.o = 0;
  }

  room(n) {
    if (this.pos && this.o + n <= CHUNK) return;
    this.flush();
    this.pos = new Float32Array(CHUNK);
    this.nor = new Float32Array(CHUNK);
    this.col = new Float32Array(CHUNK);
  }

  flush() {
    if (this.o) {
      const cut = (a) => (this.o < CHUNK ? a.slice(0, this.o) : a);
      this.done.push([cut(this.pos), cut(this.nor), cut(this.col)]);
    }
    this.pos = this.nor = this.col = null;
    this.o = 0;
  }

  /** A part's triangles as they are. */
  copy(geo) {
    const P = geo.attributes.position.array, N = geo.attributes.normal.array, C = geo.attributes.color.array;
    for (let i = 0; i < P.length;) {
      this.room(9);
      const n = Math.min(P.length - i, CHUNK - this.o);
      this.pos.set(P.subarray(i, i + n), this.o);
      this.nor.set(N.subarray(i, i + n), this.o);
      this.col.set(C.subarray(i, i + n), this.o);
      this.o += n;
      i += n;
    }
  }
}

/** geo.computeBoundingSphere() in steps (the same sphere: the box centre and the farthest vertex), yielding every BOUND_STEP floats. */
function* bounding(geo) {
  const P = geo.attributes.position.array, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < P.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      if (P[i + k] < lo[k]) lo[k] = P[i + k];
      if (P[i + k] > hi[k]) hi[k] = P[i + k];
    }
    if (i % BOUND_STEP === BOUND_STEP - 3) yield;
  }
  const c = new THREE.Vector3((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2);
  let r2 = 0;
  for (let i = 0; i < P.length; i += 3) {
    const dx = P[i] - c.x, dy = P[i + 1] - c.y, dz = P[i + 2] - c.z;
    r2 = Math.max(r2, dx * dx + dy * dy + dz * dz);
    if (i % BOUND_STEP === BOUND_STEP - 3) yield;
  }
  geo.boundingSphere = new THREE.Sphere(c, P.length ? Math.sqrt(r2) : -1);
}

/**
 * new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false }).rotateX(Math.PI / 2) for the polygon outer with holes
 * (each [[s, t], ...]) in steps: the same positions in the same order and the same normals, without its uvs.
 */
function* extrudedSlab(outer, holes, depth) {
  const shape = new THREE.Shape(outer.map(([a, c]) => new THREE.Vector2(a, c)));
  for (const loop of holes) shape.holes.push(new THREE.Path(loop.map(([a, c]) => new THREE.Vector2(a, c))));
  const pts = shape.extractPoints(12), L = pts.holes;
  let R = pts.shape;
  if (!THREE.ShapeUtils.isClockWise(R)) {
    R = R.reverse();
    for (let j = 0; j < L.length; j++) if (THREE.ShapeUtils.isClockWise(L[j])) L[j] = L[j].reverse();
  }
  const prune = (ring) => {
    let prev = ring[0];
    for (let i = 1; i <= ring.length; i++) {
      const k = i % ring.length, p = ring[k], dx = p.x - prev.x, dy = p.y - prev.y, m = Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(prev.x), Math.abs(prev.y));
      if (dx * dx + dy * dy <= 10000000000000001e-36 * m * m) {
        ring.splice(k, 1);
        i--;
        continue;
      }
      prev = p;
    }
  };
  prune(R);
  L.forEach(prune);
  const contour = R;
  for (const hole of L) R = R.concat(hole);
  const G = R.length;
  yield;
  const faces = THREE.ShapeUtils.triangulateShape(contour, L);
  yield;
  const index = [];
  for (const f of faces) index.push(f[2], f[1], f[0]);
  for (const f of faces) index.push(f[0] + G, f[1] + G, f[2] + G);
  let at = 0;
  for (const ring of [contour, ...L]) {
    for (let i = ring.length - 1; i >= 0; i--) {
      const j = i ? i - 1 : ring.length - 1, a = at + i, b = at + j;
      index.push(a, b, a + G, b, b + G, a + G);
    }
    at += ring.length;
  }
  yield;
  const P = new Float32Array(index.length * 3), N = new Float32Array(index.length * 3);
  for (let n = 0; n < index.length; n++) {
    const v = index[n], p = R[v % G];
    P[n * 3] = p.x;
    P[n * 3 + 1] = p.y;
    P[n * 3 + 2] = v < G ? 0 : depth;
    if (n % 4096 === 4095) yield;
  }
  // Normals and the turn a few hundred triangles at a time, on views of the arrays (each triangle's own, so the same).
  for (let a = 0; a < P.length; a += SLAB_STEP) {
    const part = new THREE.BufferGeometry();
    part.setAttribute('position', new THREE.BufferAttribute(P.subarray(a, a + SLAB_STEP), 3));
    part.setAttribute('normal', new THREE.BufferAttribute(N.subarray(a, a + SLAB_STEP), 3));
    part.computeVertexNormals();
    part.rotateX(Math.PI / 2);
    yield;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  return geo;
}

/**
 * The outlines of a region made of axis-aligned rects [s0, s1, t0, t1]: inside one of keep and outside every rect of cut.
 * Overlapping or touching rects merge into one outline, a cut that crosses the edge of keep notches it, and islands left
 * inside a cut become regions of their own, so a triangulated shape never sees overlapping or out-of-bounds holes.
 * Returns [{ outer, holes }], each outline a counter-clockwise [[s, t], ...] (holes clockwise). Yields every few thousand cells.
 */
function* rectRegion(keep, cut = []) {
  let work = 0;
  const all = [...keep, ...cut];
  if (!keep.length) return [];
  const xs = [...new Set(all.flatMap((r) => [r[0], r[1]]))].sort((a, b) => a - b);
  const ys = [...new Set(all.flatMap((r) => [r[2], r[3]]))].sort((a, b) => a - b);
  const nx = xs.length - 1, ny = ys.length - 1, full = (i, j) => i >= 0 && j >= 0 && i < nx && j < ny && cell[i * ny + j];
  const cell = new Uint8Array(Math.max(0, nx * ny));
  // Every rect edge is a grid line, so a cell lies inside a rect exactly when its index range does.
  const xi = new Map(xs.map((x, i) => [x, i])), yi = new Map(ys.map((y, j) => [y, j]));
  const fill = (r, v) => {
    const i1 = xi.get(r[1]), j0 = yi.get(r[2]), j1 = yi.get(r[3]);
    for (let i = xi.get(r[0]); i < i1; i++) for (let j = j0; j < j1; j++) cell[i * ny + j] = v;
    return Math.max(0, i1 - xi.get(r[0])) * Math.max(0, j1 - j0);
  };
  for (const r of keep) if ((work += fill(r, 1)) > REGION_STEP) { work = 0; yield; }
  for (const r of cut) if ((work += fill(r, 0)) > REGION_STEP) { work = 0; yield; }
  const next = new Map(), key = (i, j) => i * (ny + 1) + j;
  const edge = (a, b) => (next.get(key(...a)) || next.set(key(...a), []).get(key(...a))).push(b);
  for (let i = 0; i < nx; i++) {
    if ((work += ny) > REGION_STEP) { work = 0; yield; }
    for (let j = 0; j < ny; j++) {
      if (!full(i, j)) continue;
      if (!full(i, j - 1)) edge([i, j], [i + 1, j]);
      if (!full(i + 1, j)) edge([i + 1, j], [i + 1, j + 1]);
      if (!full(i, j + 1)) edge([i + 1, j + 1], [i, j + 1]);
      if (!full(i - 1, j)) edge([i, j + 1], [i, j]);
    }
  }
  const outers = [], inners = [];
  for (const [k0, list] of next) {
    while (list.length) {
      if (++work > REGION_STEP) { work = 0; yield; }
      const loop = [];
      let k = k0;
      do {
        if ((work += WALK) > REGION_STEP) { work = 0; yield; }
        const at = next.get(k), [i, j] = at.pop();
        loop.push([Math.floor(k / (ny + 1)), k % (ny + 1)]);
        k = key(i, j);
      } while (k !== k0 && next.get(k)?.length);
      const pts = loop.filter((q, n) => {
        const p0 = loop[(n + loop.length - 1) % loop.length], p1 = loop[(n + 1) % loop.length];
        return (q[0] - p0[0]) * (p1[1] - q[1]) - (q[1] - p0[1]) * (p1[0] - q[0]) !== 0;
      }).map(([i, j]) => [xs[i], ys[j]]);
      let a = 0;
      for (let n = 0; n < pts.length; n++) a += pts[n][0] * pts[(n + 1) % pts.length][1] - pts[(n + 1) % pts.length][0] * pts[n][1];
      if (pts.length > 2) (a > 0 ? outers : inners).push({ pts, a });
    }
  }
  const out = outers.sort((p, q) => p.a - q.a).map((o) => ({ outer: o.pts, holes: [] }));
  for (const { pts } of inners) {
    if ((work += out.length) > REGION_STEP) { work = 0; yield; }
    // A point just beside the hole's first edge, on the filled side (left of travel), names the outline around it.
    const [a, b] = pts, len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, e = 1e-4;
    const ps = (a[0] + b[0]) / 2 - ((b[1] - a[1]) / len) * e, pt = (a[1] + b[1]) / 2 + ((b[0] - a[0]) / len) * e;
    const host = out.find((o) => inLoop(o.outer, ps, pt));
    if (host) host.holes.push(pts);
  }
  return out;
}

function inLoop(loop, s, t) {
  let c = false;
  for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
    const [si, ti] = loop[i], [sj, tj] = loop[j];
    if ((ti > t) !== (tj > t) && s < ((sj - si) * (t - ti)) / (tj - ti) + si) c = !c;
  }
  return c;
}

/** The rects [s0, s1, t0, t1] that cover rect minus every rect of cut (row by row, merged along s). */
function rectMinus(rect, cut) {
  const hit = cut.filter((r) => r[0] < rect[1] && r[1] > rect[0] && r[2] < rect[3] && r[3] > rect[2]);
  if (!hit.length) return [rect];
  const xs = [...new Set([rect[0], rect[1], ...hit.flatMap((r) => [r[0], r[1]])])].filter((x) => x >= rect[0] && x <= rect[1]).sort((a, b) => a - b);
  const ys = [...new Set([rect[2], rect[3], ...hit.flatMap((r) => [r[2], r[3]])])].filter((y) => y >= rect[2] && y <= rect[3]).sort((a, b) => a - b);
  const out = [];
  for (let j = 0; j + 1 < ys.length; j++) {
    let run = null;
    for (let i = 0; i + 1 < xs.length; i++) {
      const x = (xs[i] + xs[i + 1]) / 2, y = (ys[j] + ys[j + 1]) / 2, open = !hit.some((r) => x > r[0] && x < r[1] && y > r[2] && y < r[3]);
      if (open && run) run[1] = xs[i + 1];
      else if (open) out.push((run = [xs[i], xs[i + 1], ys[j], ys[j + 1]]));
      else run = null;
    }
  }
  return out;
}

function ringArea(r) {
  let a = 0;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) a += r[j] * r[i + 1] - r[i] * r[j + 1];
  return a / 2;
}

function inRing(r, s, t) {
  let c = false;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
    const si = r[i], ti = r[i + 1], sj = r[j], tj = r[j + 1];
    if ((ti > t) !== (tj > t) && s < ((sj - si) * (t - ti)) / (tj - ti) + si) c = !c;
  }
  return c;
}

/**
 * What a template builds an interior with. Local coordinates (s, t) follow the footprint's oriented box (entry.frame),
 * heights are relative to the ground floor (entry.y). Geometry is merged per material at finish(); colliders go in the
 * interior's own group and emitters into its ownership scope, so closing the interior releases everything. With
 * draws: false it lays out colliders, spots and levels only, for an interior whose meshes were kept from before.
 */
/**
 * The walls round a closed counter-clockwise ring r ([s, t, ...]) set in by off to their centrelines: one per edge at
 * least min long, as { k, len, s0, t0, s1, t1, shift, join }, each running between the points where its centreline
 * meets its neighbours' (the edges between them that are too short dropped, so their neighbours meet instead), with
 * join mitring its ends there (Room.wall). k and len are the ring edge's; shift is how far along the edge the wall
 * starts past the edge's own set-in corner (u along the edge, less shift, is u along the wall). Near-straight turns and
 * hairpins keep square ends.
 */
export function ringWalls(r, off, min = 0.3) {
  const n = r.length / 2;
  let edges = [];
  for (let k = 0; k < n; k++) {
    const a = k * 2, b = ((k + 1) % n) * 2, len = Math.hypot(r[b] - r[a], r[b + 1] - r[a + 1]);
    if (len < min) continue;
    const es = (r[b] - r[a]) / len, et = (r[b + 1] - r[a + 1]) / len;
    edges.push({ k, len, es, et, ps: r[a] - et * off, pt: r[a + 1] + es * off });
  }
  for (let pass = 0; pass < n; pass++) {
    for (const e of edges) Object.assign(e, { from: 0, to: e.len, join: [null, null] });
    for (let i = 0; edges.length > 1 && i < edges.length; i++) {
      const e = edges[i], f = edges[(i + 1) % edges.length], cross = e.es * f.et - e.et * f.es;
      if (Math.abs(cross) < 0.02 || e.es * f.es + e.et * f.et < -0.8) continue;
      const ds = f.ps - e.ps, dt = f.pt - e.pt, to = (ds * f.et - dt * f.es) / cross, from = (ds * e.et - dt * e.es) / cross;
      if (Math.abs(to - e.len) > 3 || Math.abs(from) > 3) continue;
      e.to = to;
      f.from = from;
      e.join[1] = [f.es, f.et];
      f.join[0] = [e.es, e.et];
    }
    const keep = edges.filter((e) => e.to - e.from > 0.1);
    if (keep.length === edges.length) break;
    edges = keep;
  }
  return edges.map(({ k, len, es, et, ps, pt, from, to, join }) => ({ k, len, s0: ps + es * from, t0: pt + et * from, s1: ps + es * to, t1: pt + et * to, shift: from, join: join[0] || join[1] ? join : null }));
}

export class Room {
  constructor(entry, { materials, group: colliderGroup, draws = true }) {
    this.entry = entry;
    this.draws = draws;
    this.o = entry.frame;
    this.c = Math.cos(this.o.a);
    this.n = Math.sin(this.o.a);
    this.y = entry.y;
    this.H = entry.H;
    this.levels = entry.levels.slice();
    this.materials = materials;
    this.cg = colliderGroup;
    this.colors = COLORS;
    this.rand = rng(entry.seed);
    this.ring = [];
    const p = entry.p ?? entry.b.p;
    for (let i = 0; i < p.length; i += 2) this.ring.push(...this.local(p[i], p[i + 1]));
    if (ringArea(this.ring) < 0) {
      const r = [];
      for (let i = this.ring.length - 2; i >= 0; i -= 2) r.push(this.ring[i], this.ring[i + 1]);
      this.ring = r;
    }
    // A building joined from parts (entry.blocks: the main footprint and its wings, each standing from lo to hi above the
    // door level) keeps a footprint per floor: an overhang's part only from its floor up, a lower wing's below its roof.
    const localRing = (p) => {
      const ring = [];
      for (let i = 0; i < p.length; i += 2) ring.push(...this.local(p[i], p[i + 1]));
      return ring;
    };
    this.blocks = (entry.blocks || []).map(({ p, lo, hi, shaft = false }) => ({ ring: localRing(p), lo, hi, shaft }));
    // An underground interior (entry.under) digs each part only up to its own roof, so the ground above it stays (the
    // Rose Garden on the parkade's lid), plus aprons outside the footprint dug down to a forecourt at its doors. Parts
    // with one roof dig as one ring; each shaft on its own.
    if (entry.under) {
      const roofs = new Map();
      for (const k of this.blocks) {
        const key = k.shaft ? k : k.hi;
        (roofs.get(key) || roofs.set(key, []).get(key)).push(k.ring);
      }
      this.digs = [...roofs].map(([key, rings]) => ({ ring: rings.length > 1 ? joinRings(...rings) : rings[0], lo: this.levels[0] - SLAB, hi: key.hi ?? key }));
      for (const { p, lo, hi } of entry.aprons || []) this.digs.push({ ring: localRing(p), lo, hi });
    } else this.digs = null;
    this.prints = new Map();
    this.roof = entry.rec.H;
    this.fit = new Clip(this.ring);
    this.clipRing = insetRing(this.ring, CLIP_IN);
    this.free = new WeakSet();
    this.held = new WeakSet();
    this.doors = [];
    this.doorways = [];
    this.courts = [];
    this.parts = { paint: [], glow: [], glass: [] };
    this.props = new Map();
    this.posts = [];
    this.bases = [];
    this.warms = new Map();
    this.slabs = [];
    this.holes = [];
    this.ramps = [];
    this.labels = [];
    this.spots = [];
    this.seats = [];
    this.tables = [];
    this.lifts = [];
    this.emitters = [];
    this.cuts = [];
    this.m4 = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
  }

  at(s, t) {
    return [this.o.x + this.c * s - this.n * t, this.o.z + this.n * s + this.c * t];
  }

  local(x, z) {
    const dx = x - this.o.x, dz = z - this.o.z;
    return [dx * this.c + dz * this.n, -dx * this.n + dz * this.c];
  }

  inside(s, t) {
    return inRing(this.ring, s, t);
  }

  /** The footprint of a floor at height y: the parts that stand there with at least clear above it (the whole ring
   *  when every part does, or the building has no parts). A shaft counts only where no other part stands. */
  printAt(y, clear = 2.2) {
    const all = this.blocks.filter((k) => k.lo <= y + 0.5 && k.hi >= y + clear), main = all.filter((k) => !k.shaft);
    const use = main.length ? main : all;
    if (use.length === this.blocks.length) return this.ring;
    const key = use.map((k) => this.blocks.indexOf(k)).join();
    if (!this.prints.has(key)) {
      const r = joinRings(...use.map((k) => k.ring)), out = [];
      if (ringArea(r) < 0) for (let i = r.length - 2; i >= 0; i -= 2) out.push(r[i], r[i + 1]);
      this.prints.set(key, out.length ? out : r);
    }
    return this.prints.get(key);
  }

  /** Whether (s, t) at height y (above the door level) is inside: in a part that stands at that height. */
  within(s, t, y) {
    if (!this.blocks.length) return inRing(this.ring, s, t);
    return this.blocks.some((k) => y >= k.lo - 0.5 && y < k.hi && inRing(k.ring, s, t));
  }

  /** The footprint a basement digs: the lowest floor's. */
  get dig() {
    return this.printAt(this.levels[0]);
  }

  /** The underside of an overhanging part over (s, t), relative to the door level, or null (a shaft rises from inside its parent). */
  soffitAt(s, t) {
    const k = this.blocks.find((b) => b.lo > 0.5 && !b.shaft && inRing(b.ring, s, t));
    return k ? k.lo : null;
  }

  /** Height of level i relative to the door level (0), and the ceiling height above it. A level below 0 is a basement:
   * while the interior is open the terrain under the footprint is dug out (Interiors.dug). */
  ly(i) {
    return this.levels[Math.max(0, Math.min(this.levels.length - 1, i))];
  }

  top(i) {
    return (i + 1 < this.levels.length ? this.levels[i + 1] : this.H) - SLAB;
  }

  /** World axis of a local box turned by rot (radians, counter-clockwise seen from above in local space). */
  axis(rot) {
    const cs = Math.cos(rot), sn = Math.sin(rot);
    return [this.c * cs + this.n * sn, this.n * cs - this.c * sn];
  }

  /** A part from geo (or a function that makes it, when the meshes are built), coloured, turned rot and moved to (s, y, t). */
  add(geo, color, s, y, t, rot = 0, mat = 'paint') {
    if (!this.draws) return null;
    const make = () => {
      const g = colored(typeof geo === 'function' ? geo() : geo, color);
      if (rot) g.rotateY(rot);
      return g.translate(s, y, t);
    };
    this.parts[mat].push(make);
    return make;
  }

  /**
   * A box part (see boxesPart), made when the meshes are built: a part list holds the function that makes it. One that
   * lies wholly inside the clip is marked so building skips cutting it.
   */
  boxGeo(w, h, d, color, s, y, t, rot = 0, mat = 'paint') {
    if (!this.draws) return null;
    const make = () => {
      const geo = this.plate(w, h, d, color, s, y, t, rot) || boxesPart([[w, h, d, color, s, y, t, rot]]);
      if (y + h / 2 <= this.roof - this.y - 0.03 && this.holdsRect(s, t, w / 2, d / 2, rot)) this.held.add(geo);
      return geo;
    };
    this.parts[mat].push(make);
    return make;
  }

  /**
   * A thin square-on plate lying on a level's floor (a finish, an inlay, a painted aisle) or hung flush under it (a
   * ceiling finish of the storey below) that crosses one of that level's openings, as the pieces of it outside them:
   * finishes never close an atrium or a stairwell. Null otherwise.
   */
  plate(w, h, d, color, s, y, t, rot) {
    if (h > 0.12 || Math.abs(Math.sin(2 * rot)) > 1e-6) return null;
    const y0 = y - h / 2, y1 = y + h / 2, level = this.levels.findIndex((ly) => Math.abs(y0 - ly) <= 0.06 || Math.abs(y1 - (ly - SLAB)) <= 0.06);
    if (level < 0) return null;
    const turned = Math.abs(Math.sin(rot)) > 0.5, a = (turned ? d : w) / 2, b = (turned ? w : d) / 2;
    const pieces = rectMinus([s - a, s + a, t - b, t + b], this.openings(level));
    if (pieces.length === 1 && pieces[0][1] - pieces[0][0] === 2 * a && pieces[0][3] - pieces[0][2] === 2 * b) return null;
    return boxesPart(pieces.map(([s0, s1, t0, t1]) => [s1 - s0, h, t1 - t0, color, (s0 + s1) / 2, y, (t0 + t1) / 2, 0]));
  }

  /**
   * Boxes ([w, h, d, color, s, y, t, rot] as boxGeo takes them) made as one part when the meshes are built: a run of
   * window mullions, a slatted screen. One part is one build step, where a box each would be one each.
   */
  boxesGeo(list, mat = 'paint') {
    if (!this.draws || !list.length) return null;
    const make = () => {
      const geo = boxesPart(list);
      if (list.every(([w, h, d, , s, y, t, rot, k0 = 0, k1 = 0]) => y + h / 2 <= this.roof - this.y - 0.03 && this.holdsRect(s, t, w / 2 + (Math.max(Math.abs(k0), Math.abs(k1)) * d) / 2, d / 2, rot))) this.held.add(geo);
      return geo;
    };
    this.parts[mat].push(make);
    return make;
  }

  /** The openings cut out of level i's floor: holes, voids and stairwells, as rects (their union is what is open). */
  openings(level) {
    return this.holes.filter((h) => h.level === level).map((h) => h.rect);
  }

  /** Whether level i's floor is open at (s, t): the one test drawing, walking and the audits share. */
  holed(level, s, t) {
    if (this.holes.some((h) => h.level === level && s >= h.rect[0] && s <= h.rect[1] && t >= h.rect[2] && t <= h.rect[3])) return true;
    const y = this.levels[level];
    return this.lifts.some((l) => l.quad && y > l.span[0] && y <= l.span[1] && inRing(l.quad, s, t));
  }

  /** Whether the rect centred at (s, t), half sizes a by b turned rot, lies inside the clip ring: corners in, no ring corner inside it, no edge across. */
  holdsRect(s, t, a, b, rot) {
    const r = this.clipRing, cs = Math.cos(rot), sn = Math.sin(rot), q = [];
    for (const [u, v] of [[-a, -b], [a, -b], [a, b], [-a, b]]) {
      const qs = s + u * cs + v * sn, qt = t + v * cs - u * sn;
      if (!inRing(r, qs, qt)) return false;
      q.push(qs, qt);
    }
    for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
      const ds = r[i] - s, dt = r[i + 1] - t, u = ds * cs - dt * sn, v = ds * sn + dt * cs;
      if (Math.abs(u) <= a && Math.abs(v) <= b) return false;
      for (let k = 0; k < 8; k += 2) {
        const m = (k + 2) % 8;
        if (crosses(r[j], r[j + 1], r[i], r[i + 1], q[k], q[k + 1], q[m], q[m + 1])) return false;
      }
    }
    return true;
  }

  /**
   * Merge a prebuilt geometry (position, normal and colour attributes, like world/furniture.js bake) at (s, y, t), placed
   * when the meshes are built: geo, or a function that returns it (or null for none). geo must not change afterwards.
   */
  geometry(geo, s, y, t, rot = 0, mat = 'paint') {
    if (!this.draws) return;
    this.parts[mat].push(() => {
      const g = typeof geo === 'function' ? geo() : geo;
      return g && placedPart(g.index ? g.toNonIndexed() : g, s, y, t, rot);
    });
  }

  /** Makes something parts share (a cached prop or car geometry) in steps before the parts are made: fn, a generator function, once per key. */
  warm(key, fn) {
    if (this.draws && !this.warms.has(key)) this.warms.set(key, fn);
  }

  /** A box collider, trimmed to the footprint along its long axis unless it belongs outside (stoops). */
  solid(s, t, y0, y1, w, d, rot = 0, f = ARCH, outside = false) {
    y1 = Math.min(y1, this.roof - this.y);
    if (y1 - y0 < 0.02) return null;
    const long = w >= d, half = (long ? w : d) / 2, side = (long ? d : w) / 2;
    const us = long ? Math.cos(rot) : Math.sin(rot), ut = long ? -Math.sin(rot) : Math.cos(rot);
    const spans = outside ? [[-half, half]] : this.fit.spans(s, t, us, ut, half, side);
    let last = null;
    for (const [u0, u1] of spans) {
      const m = (u0 + u1) / 2, [x, z] = this.at(s + us * m, t + ut * m), [ux, uz] = this.axis(rot);
      last = colliders.obb(x, z, ux, uz, long ? (u1 - u0) / 2 : w / 2, long ? d / 2 : (u1 - u0) / 2, this.y + y0, this.y + y1, f, this.cg);
    }
    if (outside && last) this.free.add(last);
    return last;
  }

  /** A box; outside: a part outside the footprint (stoops), above: one that rises past the roof inside the footprint, into a landmark's taller block. Neither is clipped. */
  box(s, t, y, w, h, d, color, o = {}) {
    const { rot = 0, solid = false, mat = 'paint', outside = false, above = false } = o;
    const geo = this.boxGeo(w, h, d, color, s, y + h / 2, t, rot, mat);
    if ((outside || above) && geo) this.free.add(geo);
    if (solid) this.solid(s, t, y, y + h, w, d, rot, ARCH, outside);
    else if (!('solid' in o) && this.floorLike(y, w, h, d, mat)) this.solid(s, t, y, y + h, w, d, rot, RIM, outside);
  }

  /**
   * Whether a box is a floor a walker steps onto: a low opaque platform (a stage, a mat, a raised floor) standing on a
   * level's floor or on a slab. Unless the layout says solid either way, it gets a walkable top (no walls: it is stepped
   * onto, never walked into), so nothing drawn underfoot is left without a floor.
   */
  floorLike(y, w, h, d, mat) {
    if (mat !== 'paint' || h < 0.05 || h > STEP_UP || w < 0.5 || d < 0.5 || w * d < 0.75) return false;
    return this.levels.some((ly) => Math.abs(y - ly) <= 0.03) || this.slabs.some((sl) => Math.abs(y - sl.y) <= 0.03);
  }

  /** A vertical cylinder (columns, posts) with its base at y; solid adds a round collider. */
  cyl(s, t, y, r, h, color, { solid = false, seg = 12, mat = 'paint' } = {}) {
    this.add(() => new THREE.CylinderGeometry(r, r, h, seg), color, s, y + h / 2, t, 0, mat);
    if (mat === 'paint' && h > 1.5) this.posts.push({ s, t, y, r, h });
    if (solid && this.inside(s, t)) {
      const [x, z] = this.at(s, t);
      colliders.cyl(x, z, r, this.y + y, this.y + y + h, ARCH, this.cg);
    }
  }

  prop(kind, s, t, level = 0, { rot = 0, y = 0, color = null, solid = true } = {}) {
    if (!this.props.has(kind)) this.props.set(kind, []);
    this.props.get(kind).push({ s, t, y: this.ly(level) + y, rot, color });
    const f = FOOT[kind];
    if (solid && f && f[2] > 0) this.solid(s, t, this.ly(level) + y, this.ly(level) + y + f[2], f[0], f[1], rot);
    const sit = SITS[kind], c = Math.cos(rot), n = Math.sin(rot);
    for (const [dx, dz] of sit?.at || []) this.seat(s + dx * c + dz * n, t - dx * n + dz * c, level, { heading: rot, y: y + sit.y });
    if (sit?.top) this.tables.push({ x: this.at(s, t)[0], z: this.at(s, t)[1], y: this.y + this.ly(level) + y + sit.top, level });
  }

  /** A walkable floor plate on level i covering rect [s0, s1, t0, t1], or the whole footprint (poly: a ring) when rect is null; draw: false walks on a floor the shell already draws. */
  slab(level, rect = null, { color = COLORS.tile, under = COLORS.ceiling, y = null, draw = true, poly = null } = {}) {
    this.slabs.push({ level, rect, poly, color, under, y: y ?? this.ly(level), draw });
  }

  /** Cut a rect out of level i's slabs (stairwells, ramps, atriums). */
  hole(level, rect) {
    this.holes.push({ level, rect });
  }

  /** Leave level i's floor out over rect: atriums and double-height halls (same as hole). */
  void(level, rect) {
    this.hole(level, rect);
  }

  /**
   * A straight wall from (s0, t0) to (s1, t1) on level i; gaps are [u, width, head?] along it (door openings, up to head,
   * at least a door's height). Each end runs thick / 2 past its point, unless join ([before, after], each the direction
   * [ds, dt] of the wall meeting it there, or null; ringWalls makes them) mitres it to meet that wall on the corner, which
   * closes the outer corner at any angle, and ends a glazed band at a corner post. A door-sized gap under the wall's top
   * gets a frame and a leaf standing open against the wall (Room.leaves); doors: false leaves the building's own entrances
   * and shop fronts bare.
   */
  wall(level, s0, t0, s1, t1, { h = null, color = COLORS.drywall, gaps = [], t: thick = WALL_T, y = 0, windows = null, glass = true, join = null, doors = true } = {}) {
    const len = Math.hypot(s1 - s0, t1 - t0);
    if (len < 0.05) return;
    const es = (s1 - s0) / len, et = (t1 - t0) / len, rot = Math.atan2(-et, es);
    const y0 = this.ly(level) + y, hh = h ?? this.top(level) - this.ly(level);
    // A mitred end's slant: metres it moves along the wall per metre across it (toward the left side, +n).
    const slant = (ms, mt) => {
      const mn = mt * es - ms * et;
      return Math.abs(mn) < 1e-6 ? 0 : (ms * es + mt * et) / mn;
    };
    const k0 = join?.[0] ? slant(es - join[0][0], et - join[0][1]) : null, k1 = join?.[1] ? slant(join[1][0] - es, join[1][1] - et) : null;
    const lo = k0 == null ? -thick / 2 : 0, hi = k1 == null ? len + thick / 2 : len;
    // The corner posts' lengths along the wall, where a glazed band turns a corner.
    const post = (k) => (k != null && windows && glass && Math.abs(k) > 0.09 ? (Math.abs(k) * thick) / 2 + 0.06 : 0), p0 = post(k0), p1 = post(k1);
    const slanted = [], mullions = [];
    const piece = (u0, u1, a, b) => {
      if (u1 - u0 < 0.02 || b - a < 0.02) return;
      const um = (u0 + u1) / 2, ka = u0 <= lo + 1e-6 ? k0 ?? 0 : 0, kb = u1 >= hi - 1e-6 ? k1 ?? 0 : 0;
      if ((ka || kb) && u1 - u0 > (Math.abs(kb - ka) * thick) / 2 + 0.01) slanted.push([u1 - u0, b - a, thick, color, s0 + es * um, y0 + (a + b) / 2, t0 + et * um, rot, ka, kb]);
      else this.boxGeo(u1 - u0, b - a, thick, color, s0 + es * um, y0 + (a + b) / 2, t0 + et * um, rot);
      if (a < 0.05 && b - a > 0.3) this.bases.push({ s: s0 + es * um, t: t0 + et * um, y: y0 + a, len: u1 - u0, thick, rot });
    };
    const cuts = gaps.map(([u, w, head = DOOR.h]) => [u - w / 2, u + w / 2, Math.max(DOOR.h, head)]).sort((a, b) => a[0] - b[0]);
    let u = lo;
    for (const [g0, g1, head] of [...cuts, [hi, hi, DOOR.h]]) {
      const a = Math.max(u, lo), b = Math.min(g0, hi);
      if (b > a) {
        if (windows) {
          const [w0, w1] = windows;
          piece(a, b, 0, w0);
          piece(a, b, w1, hh);
          if (glass) {
            const c = a <= lo + 1e-6 ? a + p0 : a, d = b >= hi - 1e-6 ? b - p1 : b;
            if (c > a) piece(a, Math.min(c, b), w0, w1);
            if (d < b) piece(Math.max(d, a), b, w0, w1);
            if (d > c) this.boxGeo(d - c, w1 - w0, 0.04, COLORS.glass, s0 + es * (c + d) / 2, y0 + (w0 + w1) / 2, t0 + et * (c + d) / 2, rot, 'glass');
            for (let m = a + 1.6; m < b - 0.4; m += 1.6) mullions.push([0.08, w1 - w0, thick, color, s0 + es * m, y0 + (w0 + w1) / 2, t0 + et * m, rot]);
          }
        } else piece(a, b, 0, hh);
        const ea = a <= lo + 1e-6 && k0 ? Math.min(0.5, (Math.abs(k0) * thick) / 2) : 0, eb = b >= hi - 1e-6 && k1 ? Math.min(0.5, (Math.abs(k1) * thick) / 2) : 0;
        const um = (a - ea + b + eb) / 2;
        this.solid(s0 + es * um, t0 + et * um, y0, y0 + hh, b - a + ea + eb, thick, rot);
      }
      if (g1 > g0 && g0 < len) piece(g0, Math.min(g1, len), Math.min(head, hh), hh);
      if (doors && g1 - g0 >= 0.7 && g1 - g0 <= 2.05 && head <= 2.8 && hh > head + 0.1 && g0 >= 0 && g1 <= len) {
        const glazed = !!(windows && glass && windows[0] <= 0.3 && windows[1] >= head - 0.05);
        this.doorway({ s0, t0, es, et, rot, y0, g0, g1, head, thick, lo, hi, glazed, others: cuts.filter((c) => c[0] !== g0 || c[1] !== g1) });
      }
      u = g1;
    }
    this.boxesGeo(mullions);
    this.boxesGeo(slanted);
  }

  /** A doorway kept for Room.leaves, which frames it and stands its leaves open once the layout is in place; none at one of the building's own entrances, which have their own doors. */
  doorway(d) {
    if (!this.draws) return;
    const [x, z] = this.at(d.s0 + (d.es * (d.g0 + d.g1)) / 2, d.t0 + (d.et * (d.g0 + d.g1)) / 2);
    if (this.doors.some((e) => Math.abs(e.y - this.y - d.y0) < 1 && Math.hypot(e.x - x, e.z - z) < e.w / 2 + 1)) return;
    this.doorways.push({ ...d, x, z });
  }

  /**
   * Each doorway's frame (two jambs through the wall, a little proud of both faces, and a head trim) and its leaf (a
   * pair past 1.25 m clear) stood open where nothing solid stands, once the layout is in place: swung flat against the
   * wall on either face from either jamb, else square to the wall at the jamb, else left out. Wood in a solid wall; glass
   * in a slim frame in a glazed one. Drawn only: the doorway stays as walkable as its gap. An opening onto a lift's
   * landing is the lift's way in, and stays bare.
   */
  *leaves() {
    if (!this.draws || !this.doorways.length) return;
    const paint = [], glazing = [], placed = [];
    // Whether two rects (centre x, z, axis ux, uz, half sizes hx along it and hz across) overlap: separating axes.
    const apart = (a, b, px, pz) => {
      const ra = a.hx * Math.abs(px * a.ux + pz * a.uz) + a.hz * Math.abs(pz * a.ux - px * a.uz);
      const rb = b.hx * Math.abs(px * b.ux + pz * b.uz) + b.hz * Math.abs(pz * b.ux - px * b.uz);
      return Math.abs((b.x - a.x) * px + (b.z - a.z) * pz) >= ra + rb;
    };
    const overlaps = (a, b) => !(apart(a, b, a.ux, a.uz) || apart(a, b, -a.uz, a.ux) || apart(a, b, b.ux, b.uz) || apart(a, b, -b.uz, b.ux));
    // Where no leaf stands though nothing solid is there: round a seat, and a lift's doors and landing on its levels.
    const landings = this.lifts.flatMap((l) => {
      const [x, z] = this.at(l.s, l.t);
      return l.levels.map((i) => ({ x, z, ux: 1, uz: 0, hx: 1.6, hz: 1.6, y: this.y + this.ly(i) }));
    });
    const keep = [...this.seats.map((st) => ({ x: st.x, z: st.z, ux: 1, uz: 0, hx: 0.4, hz: 0.4, y: st.ground })), ...landings];
    for (const d of this.doorways) {
      yield;
      const { s0, t0, es, et, rot, y0, g0, g1, head, thick, lo, hi, glazed, others } = d;
      if (landings.some((k) => Math.abs(k.y - this.y - y0) < 0.5 && Math.abs(k.x - d.x) < k.hx && Math.abs(k.z - d.z) < k.hz)) continue;
      for (const [w, h, u, y] of [[DOOR_J, head, g0 + DOOR_J / 2, head / 2], [DOOR_J, head, g1 - DOOR_J / 2, head / 2], [g1 - g0, DOOR_J, (g0 + g1) / 2, head - DOOR_J / 2]]) {
        paint.push([w, h, thick + 0.04, COLORS.trim, s0 + es * u, y0 + y, t0 + et * u, rot]);
      }
      const clear = g1 - g0 - 2 * DOOR_J, two = clear > 1.25, L = two ? clear / 2 : clear, H = head - DOOR_J - 0.01;
      const [ux, uz] = this.axis(rot), Y0 = this.y + y0 + 0.05, Y1 = this.y + y0 + H - 0.05;
      const free = (u, v, hu, hv, flat) => {
        if (flat && (u - hu < lo || u + hu > hi || others.some(([c0, c1]) => u + hu > c0 - 0.05 && u - hu < c1 + 0.05))) return null;
        const [x, z] = this.at(s0 + es * u - et * v, t0 + et * u + es * v), r = { x, z, ux, uz, hx: hu, hz: hv };
        if (placed.some((p) => p.y0 < Y1 && p.y1 > Y0 && Math.abs(p.x - x) < 3 && Math.abs(p.z - z) < 3 && overlaps(r, p))) return null;
        if (keep.some((k) => k.y > Y0 - 0.6 && k.y < Y1 && Math.abs(k.x - x) < 4 && Math.abs(k.z - z) < 4 && overlaps(r, k))) return null;
        const ex = Math.abs(ux) * hu + Math.abs(uz) * hv, ez = Math.abs(uz) * hu + Math.abs(ux) * hv, n = colliders.gather(x - ex, z - ez, x + ex, z + ez, SOLID);
        for (let i = 0; i < n; i++) {
          const c = colliders.buf[i];
          if (c.y0 < Y1 && c.y1 > Y0 && overlaps(r, c.k === 1 ? { x: c.x, z: c.z, ux: 1, uz: 0, hx: c.r, hz: c.r } : c)) return null;
        }
        return { ...r, y0: Y0, y1: Y1 };
      };
      for (const hinges of two ? [[[g0 + DOOR_J, -1]], [[g1 - DOOR_J, 1]]] : [[[g0 + DOOR_J, -1], [g1 - DOOR_J, 1]]]) {
        let got = null;
        for (const flat of [true, false]) {
          for (const sd of [1, -1]) {
            for (const [uh, dir] of hinges) {
              // The leaf's hinge edge (u, v), the way it runs from there and the way its face looks.
              const h = flat ? { u: uh, v: sd * (thick / 2 + 0.07 + LEAF_T / 2), au: dir, av: 0, cu: 0, cv: sd } : { u: uh - (dir * LEAF_T) / 2, v: sd * (thick / 2 + 0.02), au: 0, av: sd, cu: -dir, cv: 0 };
              const r = got ? null : free(h.u + (h.au * L) / 2, h.v + (h.av * L) / 2, flat ? L / 2 : LEAF_T / 2 + 0.03, flat ? LEAF_T / 2 + 0.03 : L / 2, flat);
              if (r) got = { r, h, flat };
            }
          }
        }
        if (!got) continue;
        placed.push(got.r);
        const { h, flat } = got;
        const put = (x, xl, y, yh, c, cl, color, list) => {
          const u = h.u + h.au * x + h.cu * c, v = h.v + h.av * x + h.cv * c;
          list.push([flat ? xl : cl, yh, flat ? cl : xl, color, s0 + es * u - et * v, y0 + y, t0 + et * u + es * v, rot]);
        };
        const ym = 0.01 + H / 2;
        if (glazed) {
          for (const x of [0.03, L - 0.03]) put(x, 0.06, ym, H, 0, LEAF_T, COLORS.trim, paint);
          put(L / 2, L - 0.12, 0.07, 0.12, 0, LEAF_T, COLORS.trim, paint);
          put(L / 2, L - 0.12, H - 0.03, 0.08, 0, LEAF_T, COLORS.trim, paint);
          put(L / 2, L - 0.12, 0.13 + (H - 0.2) / 2, H - 0.2, 0, 0.02, COLORS.glass, glazing);
        } else put(L / 2, L, ym, H, 0, LEAF_T, COLORS.wood, paint);
        put(L - 0.1, 0.13, 1.0, 0.025, LEAF_T / 2 + 0.025, 0.05, COLORS.steel, paint);
      }
    }
    this.boxesGeo(paint);
    this.boxesGeo(glazing, 'glass');
  }

  /**
   * Perimeter walls on every level (door gaps on the door level, the one at height 0; window bands above sills, none
   * below grade), and every floor slab.
   * walls: false and floors: false leave them to a shell that already draws them (the parkade's open decks).
   * gaps: more ground-floor openings, { edge, u, w } like a door's (open shop fronts).
   * grade: the lowest level height that gets window bands (a basement at street level on a slope sets it lower).
   */
  shell(o) {
    for (const it = this.shelling(o); !it.next().done; );
  }

  /** shell() in steps: yields after every wall. */
  *shelling({ wall = COLORS.drywall, floor = COLORS.tile, ceiling = COLORS.ceiling, windows = true, band = [0.95, 2.7], glass = true, inset = 0.25, levels = null, walls = true, floors = true, gaps: open = [], grade = 0 } = {}) {
    const list = levels ?? this.levels.map((_, i) => i), door = Math.max(0, this.levels.findIndex((y) => Math.abs(y) < 0.01));
    for (const i of list) {
      const r = this.printAt(this.ly(i)), n = r.length / 2;
      if (floors) this.slab(i, null, { color: floor, under: ceiling, poly: r === this.ring ? null : r });
      for (const { k, len, s0, t0, s1, t1, shift, join } of walls ? ringWalls(r, inset + WALL_T / 2) : []) {
        const a = k * 2, b = ((k + 1) % n) * 2;
        const gaps = [...this.doors.filter((d) => (d.level ?? door) === i), ...(i === door ? open : [])].filter((d) => d.edge === k).map((d) => [d.u - shift, d.w + 0.1, d.h]);
        const hh = this.top(i) - this.ly(i), w = typeof band === 'function' ? band(i, hh, (r[a] + r[b]) / 2, (r[a + 1] + r[b + 1]) / 2) : band;
        this.wall(i, s0, t0, s1, t1, { color: wall, gaps, glass, join, doors: false, windows: windows && w && len > 2.5 && hh > w[1] + 0.2 && this.ly(i) >= grade ? w : null });
        yield;
      }
      yield;
    }
    const top = this.printAt(this.H - SLAB, 0);
    if (floors) this.slab(this.levels.length, null, { color: COLORS.concrete, under: ceiling, y: this.H - SLAB + 0.02, poly: top === this.ring ? null : top });
  }

  /** Straight stairs from level i up to level i + 1 inside rect, rising toward dir (+s, -s, +t, -t). */
  stairs(level, rect, dir = '+s', { color = COLORS.terrazzo, rail = COLORS.trim } = {}) {
    const y0 = this.ly(level), y1 = this.ly(level + 1);
    const [s0, s1, t0, t1] = rect, along = dir[1] === 's', sign = dir[0] === '+' ? 1 : -1;
    const L = along ? s1 - s0 : t1 - t0, W = along ? t1 - t0 : s1 - s0, steps = Math.max(2, Math.round((y1 - y0) / 0.18));
    for (let k = 0; k < steps; k++) {
      const f = (k + 0.5) / steps, h = ((k + 1) / steps) * (y1 - y0);
      const u = sign > 0 ? (along ? s0 : t0) + f * L : (along ? s1 : t1) - f * L;
      if (along) this.boxGeo(L / steps + 0.01, h, W, color, u, y0 + h / 2, (t0 + t1) / 2);
      else this.boxGeo(W, h, L / steps + 0.01, color, (s0 + s1) / 2, y0 + h / 2, u);
    }
    const tilt = Math.atan2((y1 - y0) * sign, L);
    for (const side of [0, 1]) {
      const g = new THREE.BoxGeometry(Math.hypot(L, y1 - y0), 0.06, 0.06).rotateZ(tilt);
      const e = side ? (along ? t1 : s1) - 0.05 : (along ? t0 : s0) + 0.05;
      if (along) this.add(g, rail, (s0 + s1) / 2, (y0 + y1) / 2 + 1.0, e);
      else this.add(g.rotateY(-Math.PI / 2), rail, e, (y0 + y1) / 2 + 1.0, (t0 + t1) / 2);
      const posts = Math.max(2, Math.ceil(L / 1.2) + 1);
      for (let k = 0; k < posts; k++) {
        const f = k / (posts - 1), u = (sign > 0 ? (along ? s0 : t0) : (along ? s1 : t1)) + sign * f * L, y = y0 + f * (y1 - y0) + 0.5;
        if (along) this.boxGeo(0.04, 1, 0.04, rail, u, y, e);
        else this.boxGeo(0.04, 1, 0.04, rail, e, y, u);
      }
    }
    this.ramps.push({ rect, y0, y1, dir });
    this.hole(level + 1, rect);
  }

  /** A walkable ramp over rect from height y0 to y1 (relative to the ground floor), rising toward dir. */
  ramp(rect, y0, y1, dir = '+s', { color = COLORS.concrete, thick = 0.3 } = {}) {
    const [s0, s1, t0, t1] = rect, along = dir[1] === 's', sign = dir[0] === '+' ? 1 : -1;
    this.ramps.push({ rect, y0, y1, dir, thick });
    if (!this.draws) return;
    const geo = colored(new THREE.BoxGeometry(s1 - s0, thick, t1 - t0), color);
    const pos = geo.attributes.position;
    for (let v = 0; v < pos.count; v++) {
      const x = pos.getX(v) + (s0 + s1) / 2, z = pos.getZ(v) + (t0 + t1) / 2;
      let f = along ? (x - s0) / (s1 - s0) : (z - t0) / (t1 - t0);
      if (sign < 0) f = 1 - f;
      pos.setXYZ(v, x, pos.getY(v) - thick / 2 + y0 + (y1 - y0) * f, z);
    }
    geo.computeVertexNormals();
    this.parts.paint.push(geo);
  }

  /**
   * A lift (lifts.js) serving levels (every level by default): its landing fronts' middle at (s, t), the landing toward
   * local +z turned rot (as a box's d runs) and its shaft, LIFT.w wide and LIFT.depth deep, behind them; clad colours
   * the shaft and the fronts' walls; head: how high the shaft rises over its top floor (to that floor's ceiling by default).
   */
  lift(s, t, { rot = 0, levels = null, clad, head } = {}) {
    this.lifts.push(liftShaft(this, s, t, rot, levels ?? this.levels.map((_, i) => i), { clad, head }));
  }

  /** A ceiling light: a glowing panel plus one emitter (no real light). power 0 is glow-only. */
  light(s, t, level = 0, { color = COLORS.glow, power = 0.6, range = 9, w = 1.2, d = 0.3, drop = 0 } = {}) {
    const y = this.top(level) - 0.04 - drop;
    this.box(s, t, y, w, 0.04, d, color, { mat: 'glow' });
    const [x, z] = this.at(s, t);
    this.emitters.push(addEmitter({ x, y: this.y + y, z, color, power, range, floor: this.y + this.ly(level), pool: range * 0.45, halo: 0, rank: 1 }));
  }

  /** Hole the building shell (and any neighbouring shell) over rect from y0 to y1, e.g. behind a glass wall. */
  cut(rect, y0, y1) {
    const [s0, s1, t0, t1] = rect, [x, z] = this.at((s0 + s1) / 2, (t0 + t1) / 2);
    this.cuts.push({ x, y: this.y + (y0 + y1) / 2, z, ux: this.c, uz: this.n, hs: (s1 - s0) / 2, hy: (y1 - y0) / 2, ht: (t1 - t0) / 2 });
  }

  label(level, rect, name) {
    this.labels.push({ level, rect, name });
  }

  /** A spot where someone stands on level (y: metres above its floor, a stage or a riser), facing local heading. */
  spot(kind, s, t, level = 0, { heading = 0, tag = null, y = 0 } = {}) {
    const [x, z] = this.at(s, t);
    this.spots.push({ kind, x, z, y: this.y + this.ly(level) + y, s, t, level, heading: heading - this.o.a, tag });
  }

  /**
   * A place to sit on level: (s, t) its middle, facing local heading (as a spot), y the seat's top and table the top of
   * the table it faces (if any) over the floor. Kept in world terms: x, z, y, h (the sitter's heading), ground (the
   * floor's height) and table (the tabletop's height, null without one; tableSeats finds it for a prop's seat).
   */
  seat(s, t, level = 0, { heading = 0, y = 0.45, table = null } = {}) {
    const [x, z] = this.at(s, t), ground = this.y + this.ly(level);
    this.seats.push({ x, z, y: ground + y, ground, h: heading - this.o.a, level, table: table == null ? null : ground + table });
  }

  /** Gives each seat with no table yet the top of the table prop it faces within TABLE_R m, if any. */
  tableSeats() {
    for (const st of this.seats) {
      if (st.table != null) continue;
      const fx = Math.sin(st.h), fz = Math.cos(st.h);
      let bd = TABLE_R;
      for (const tb of this.tables) {
        const dx = tb.x - st.x, dz = tb.z - st.z, d = Math.hypot(dx, dz);
        if (tb.level === st.level && d < bd && dx * fx + dz * fz > d * 0.6) [st.table, bd] = [tb.y, d];
      }
    }
  }

  /**
   * Add a door at the wall nearest (s, t). level puts it on another floor than the door level (an entrance on a lower
   * street, a basement at grade on a slope); steps: false leaves the stoop to whatever stands outside it (a landmark's);
   * canopy: a flat canopy that many metres deep over it.
   */
  door(s, t, { w = DOOR.w, h = DOOR.h, panels = true, frame = true, level = null, steps = true, canopy = 0 } = {}) {
    const [x, z] = this.at(s, t), d = this.snap({ x, z, w, h, panels, frame, level, steps, canopy });
    if (d) this.doors.push(d);
    return d;
  }

  /**
   * One forecourt for doors on one wall in place of their own stoops (interiors.js forecourt): a landing land m deep,
   * stairs across the doors down to the ground and, ramp -1 or 1, a 1:12 ramp beside the stairs off the first door's
   * start or end, width m wide between its rails. margin: metres the landing and stairs run past the outer doors.
   */
  forecourt(doors, { land = 2.4, ramp = 0, margin = 0.6, width = 1.7 } = {}) {
    const c = { land, ramp, margin, width };
    for (const d of doors) if (d) d.court = c;
    this.courts.push(c);
    return c;
  }

  /** The entry's doors on the footprint, less the ones something outside blocks (or the clear spot nearest the first). In steps, before the layout. */
  *placing() {
    const { doors: list, walled } = this.entry, doors = [], open = [];
    for (const d of list) {
      const s = this.snap(d);
      if (s) doors.push(s);
    }
    for (const d of doors) {
      if (!walled?.(d)) open.push(d);
      yield;
    }
    if (!open.length && doors.length) open.push((yield* this.freeDoor(doors[0], walled)) || doors[0]);
    this.doors = open;
  }

  /** The clear spot on the footprint nearest a door that something outside blocks. */
  *freeDoor(d0, walled) {
    const r = this.printAt(0), n = r.length / 2;
    const spots = [];
    for (let k = 0; k < n; k++) {
      const a = k * 2, b = ((k + 1) % n) * 2, ds = r[b] - r[a], dt = r[b + 1] - r[a + 1], len = Math.hypot(ds, dt);
      for (let u = d0.w / 2 + 0.4; u <= len - d0.w / 2 - 0.4; u += 2) {
        const d = this.snap({ s: r[a] + (ds / len) * u, t: r[a + 1] + (dt / len) * u, w: d0.w, h: d0.h, panels: d0.panels, frame: d0.frame });
        if (d) spots.push({ d, d2: (d.x - d0.x) ** 2 + (d.z - d0.z) ** 2 });
      }
    }
    spots.sort((p, q) => p.d2 - q.d2);
    for (const p of spots) {
      yield;
      if (!walled(p.d)) return p.d;
    }
    return undefined;
  }

  snap(d) {
    const r = this.printAt(d.level == null ? 0 : this.ly(d.level)), n = r.length / 2, [ps, pt] = d.s != null ? [d.s, d.t] : this.local(d.x, d.z), w = d.w ?? DOOR.w;
    let best = null;
    for (let k = 0; k < n; k++) {
      const a = k * 2, b = ((k + 1) % n) * 2, ds = r[b] - r[a], dt = r[b + 1] - r[a + 1], len = Math.hypot(ds, dt);
      if (len < w + 0.8) continue;
      const u = Math.max(w / 2 + 0.4, Math.min(len - w / 2 - 0.4, ((ps - r[a]) * ds + (pt - r[a + 1]) * dt) / len));
      const qs = r[a] + (ds / len) * u, qt = r[a + 1] + (dt / len) * u, d2 = (qs - ps) ** 2 + (qt - pt) ** 2;
      if (!best || d2 < best.d2) best = { d2, edge: k, u, len, es: ds / len, et: dt / len, qs, qt };
    }
    if (!best || best.d2 > 16) return null;
    const [x, z] = this.at(best.qs, best.qt), [ex, ez] = this.axis(Math.atan2(-best.et, best.es)), nx = ez, nz = -ex;
    const level = d.level ?? null, y = this.y + (level == null ? 0 : this.ly(level));
    return { x, z, ex, ez, nx, nz, y, level, w, h: d.h ?? DOOR.h, panels: d.panels ?? true, frame: d.frame ?? true, steps: d.steps ?? true, leaves: d.leaves ?? 0, acc: d.acc, court: null, canopy: d.canopy ?? 0, edge: best.edge, u: best.u, s: best.qs, t: best.qt, es: best.es, et: best.et };
  }

  /** Places the doors, then lays the room out with build(room, entry): a layout function, or a generator function that yields where it may pause. In steps. */
  *laying(build, entry) {
    yield* this.placing();
    const it = build(this, entry);
    if (it && typeof it.next === 'function') yield* it;
    this.tableSeats();
  }

  /** laying() at once. */
  layout(build, entry) {
    for (const it = this.laying(build, entry); !it.next().done; );
  }

  /** Build every collected part into meshes under a group placed at the footprint frame. */
  finish() {
    const it = this.building();
    for (;;) {
      const r = it.next();
      if (r.done) return r.value;
    }
  }

  /** Drops the levels, lifts and slabs above the roof. Once, before building (or instead of it, without draws). */
  settle() {
    const roof = this.roof - this.y, had = this.levels.length, keep = this.levels.filter((y, i) => i === 0 || y < roof - 2.2).length;
    const dropped = (level) => typeof level === 'number' && level >= keep && level < had;
    this.levels.length = keep;
    this.lifts = this.lifts.map((l) => ({ ...l, levels: l.levels.filter((i) => i < keep) })).filter((l) => l.levels.length > 1);
    this.slabs = this.slabs.filter((sl) => sl.y <= roof - 0.05 && !dropped(sl.level));
    this.holes = this.holes.filter((h) => !dropped(h.level));
  }

  /** finish() in steps: yields between pieces of work, so a caller can spread the build over frames. Returns the group. */
  *building() {
    this.settle();
    yield* this.leaves();
    for (const kind of this.props.keys()) this.warm('prop:' + kind, () => propBuilding(kind));
    for (const fn of this.warms.values()) yield* fn();
    for (const list of Object.values(this.parts)) {
      for (let i = 0; i < list.length; i++) {
        const make = list[i];
        if (typeof make !== 'function') continue;
        list[i] = make();
        if (this.free.has(make)) this.free.add(list[i]);
        yield;
      }
    }
    for (const [mat, list] of Object.entries(this.parts)) this.parts[mat] = list.filter(Boolean);
    const roof = this.roof - this.y, clip = new Clip(insetRing(this.ring, CLIP_IN), roof - 0.03);
    const group = new THREE.Group();
    group.position.set(this.o.x, this.y, this.o.z);
    group.rotation.y = -this.o.a;
    // A slab is its rect, or the footprint's bounding rect (the clip trims it to the footprint), minus the union of its
    // level's openings, so the drawn floor is open exactly where groundAt lets a walker fall.
    const bounds = [Infinity, -Infinity, Infinity, -Infinity];
    for (let i = 0; i < this.ring.length; i += 2) {
      bounds[0] = Math.min(bounds[0], this.ring[i] - 1);
      bounds[1] = Math.max(bounds[1], this.ring[i] + 1);
      bounds[2] = Math.min(bounds[2], this.ring[i + 1] - 1);
      bounds[3] = Math.max(bounds[3], this.ring[i + 1] + 1);
    }
    // Slabs on one level over one rect share their outlines (the Chan Centre lays seven over the same 500 openings).
    const shared = new Map();
    for (const sl of this.slabs) {
      if (!sl.draw) continue;
      const clipPoly = sl.poly && !sl.rect ? new Clip(sl.poly) : null;
      if (clipPoly) yield* clipPoly.gridding();
      const key = sl.level + ':' + (sl.rect || bounds).join();
      if (!shared.has(key)) {
        const plates = [];
        for (const { outer, holes } of yield* rectRegion([sl.rect || bounds], this.openings(sl.level))) plates.push(yield* extrudedSlab(outer, holes, SLAB));
        shared.set(key, plates);
      }
      for (const plate of shared.get(key)) {
        const g = colored(plate.clone(), sl.color), col = g.attributes.color, nor = g.attributes.normal, under = new THREE.Color(sl.under);
        for (let v = 0; v < col.count; v++) if (nor.getY(v) < 0.5) col.setXYZ(v, under.r, under.g, under.b);
        g.translate(0, sl.y, 0);
        yield;
        let cut = clipPoly ? yield* clipPoly.cutting(g) : g;
        for (const l of this.lifts) if (l.quad && sl.y > l.span[0] && sl.y <= l.span[1]) cut = yield* cutOut(cut, l.quad);
        this.parts.paint.push(cut);
        yield;
      }
    }
    yield* settling(Object.values(this.parts).flat());
    yield* clip.gridding();
    for (const [mat, list] of Object.entries(this.parts)) {
      const out = new Chunks();
      for (const g of list) {
        if (this.free.has(g) || this.held.has(g)) continue;
        yield* clip.into(g, out);
        yield;
      }
      for (const g of list) {
        if (!this.free.has(g) && !this.held.has(g)) continue;
        out.copy(g);
        yield;
      }
      out.flush();
      for (const [P, N, C] of out.done) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
        geo.setAttribute('normal', new THREE.BufferAttribute(N, 3));
        geo.setAttribute('color', new THREE.BufferAttribute(C, 3));
        yield* bounding(geo);
        const m = new THREE.Mesh(geo, this.materials[mat]);
        m.receiveShadow = mat === 'paint';
        m.castShadow = false;
        group.add(m);
        yield;
      }
      for (const g of list) g.dispose();
    }
    const p = new THREE.Vector3(), sc = new THREE.Vector3(1, 1, 1), col = new THREE.Color();
    for (const [kind, list] of this.props) {
      const geo = propGeometry(kind), im = new THREE.InstancedMesh(geo, (geo.attributes.uv && this.materials.propTex) || this.materials.prop, list.length);
      im.userData.shared = true;
      const colors = list.some((x) => x.color);
      for (let i = 0; i < list.length; i++) {
        const it = list[i];
        p.set(it.s, it.y, it.t);
        this.q.setFromAxisAngle(UP, it.rot);
        im.setMatrixAt(i, this.m4.compose(p, this.q, sc));
        if (colors) im.setColorAt(i, col.set(it.color || '#ffffff'));
        if (i % 256 === 255) yield;
      }
      im.receiveShadow = true;
      im.computeBoundingSphere();
      group.add(im);
      yield;
    }
    if (this.lifts.length) group.add(...liftMeshes(this));
    return group;
  }
}
