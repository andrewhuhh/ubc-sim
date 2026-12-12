// Interiors geometry audit: opens every walk-in interior the way the game does and checks its own geometry, the
// faults a playtest finds as flicker, holes and falls. Every part a layout draws is traced to the layout line that made
// it, so each finding names the code to fix. Per interior, in its local frame (s, y, t):
//   coplanar   same-facing faces of different colours or materials in one plane that overlap (z-fighting)
//   covered    a declared opening (Room.hole/void, stairwells) with a drawn or walkable floor across it
//   unbacked   a visible floor a walker can stand on with no floor or collider under it (sinks, or falls through)
//   invisible  a walkable floor or collider top, or a collider wall, with nothing drawn there
//   gap        a narrow strip of missing floor between floors (or a floor and a wall) that nothing declares open
//   crack      two faces facing each other a few millimetres to centimetres apart (a seam that shows the void)
//   stray      a landmark's face, or the terrain, inside the open interior over one of its floors
//   volume     boxes of different parts that pass through each other deeper than a few centimetres (report only)
// node tools/interiors-geometry.mjs [--json out.json] [--only name|id ...] [--layout] [-v]
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './browserish.mjs';

const THREE = await import('three');
const { loadTerrain, heightAt } = await import('../src/world/terrain.js');
const { addLandmarks } = await import('../src/landmarks/landmarks.js');
const { prepareNorthShore } = await import('../src/landmarks/northshore.js');
const { prepareMacInnes } = await import('../src/landmarks/macinnes.js');
const { addStorefronts } = await import('../src/buildings/storefronts.js');
const { initClearance } = await import('../src/world/clear.js');
const { planSupports } = await import('../src/buildings/supports.js');
const { indexLots } = await import('../src/world/lotdata.js');
const { addBuildings } = await import('../src/buildings/buildings.js');
const { Physics, STEP } = await import('../src/world/physics.js');
const { colliders, TOP, SOLID } = await import('../src/world/colliders.js');
const { Interiors } = await import('../src/interiors/interiors.js');
const { useStorefronts } = await import('../src/interiors/types/shops.js');
const { Room, SLAB } = await import('../src/interiors/room.js');
const { drawnColliders } = await import('../src/world/drawn.js');

const args = process.argv.slice(2);
const jsonOut = args.includes('--json') ? args[args.indexOf('--json') + 1] : null;
const only = [];
for (let i = 0; i < args.length; i++) if (args[i] === '--only') only.push(args[++i]);
const verbose = args.includes('-v');

// Thresholds. PLANE: faces closer than this are one plane (Room nudges coplanar faces further apart than this). CELL:
// the raster pitch for floors. HEAD: the clear height that makes a surface standable.
const PLANE = 0.002, CELL = 0.25, HEAD = 1.2, SINK = 0.2, CRACK = [0.003, 0.06], DEEP = 0.05;

// ---------------------------------------------------------------- provenance
Error.stackTraceLimit = 60;
const isProp = (src) => src.startsWith('kits/place.js');
const caller = () => {
  const lines = new Error().stack.split('\n');
  const line = lines.find((l) => /src\/interiors\//.test(l) && !/src\/interiors\/(room|interiors|clip)\.js/.test(l));
  return line ? line.replace(/^.*src\/interiors\//, '').replace(/:\d+\)?$/, '') : 'room.js';
};
// A tag is a (source line, colour) pair, written into the colour channels with a marker in blue, so it survives merging,
// clipping and Room's own face settling. Only this tool's build is tagged.
const TAGS = [{ src: '?', color: '?' }], TAG_ID = new Map(), MARK = 0.123;
const tagOf = (src, color) => {
  const k = src + '|' + color;
  if (!TAG_ID.has(k)) TAG_ID.set(k, TAGS.push({ src, color }) - 1);
  return TAG_ID.get(k);
};
const hex = (r, g, b) => '#' + [r, g, b].map((x) => Math.round(Math.min(1, Math.max(0, x)) * 255).toString(16).padStart(2, '0')).join('');
function paint(g, src) {
  const c = g?.attributes?.color?.array;
  if (!c) return g;
  for (let v = 0; v < c.length; v += 3) {
    const id = tagOf(src, hex(c[v], c[v + 1], c[v + 2]));
    c[v] = (id & 255) / 255;
    c[v + 1] = (id >> 8) / 255;
    c[v + 2] = MARK;
  }
  return g;
}
const MADE = new WeakMap();
function tracked() {
  return new Proxy([], {
    set(arr, k, v) {
      if (typeof k === 'string' && /^\d+$/.test(k)) {
        const old = arr[k];
        if (old === undefined) {
          const src = caller();
          if (typeof v === 'function') MADE.set(v, src);
          else if (v) paint(v, src);
        } else if (typeof old === 'function' && v && typeof v !== 'function') paint(v, MADE.get(old) || '?');
      }
      arr[k] = v;
      return true;
    },
  });
}
Object.defineProperty(Room.prototype, 'parts', {
  configurable: true,
  get() { return this._parts; },
  set(v) {
    if (v && !v._tracked) for (const k of Object.keys(v)) { const t = tracked(); t.push(...v[k]); v[k] = t; }
    this._parts = v;
  },
});
const slab = Room.prototype.slab;
Room.prototype.slab = function (...a) {
  const r = slab.apply(this, a), sl = this.slabs[this.slabs.length - 1], src = caller();
  const col = (c, part) => {
    const id = tagOf(src + ' ' + part, new THREE.Color(c).getHexString().replace(/^/, '#'));
    return new THREE.Color().setRGB((id & 255) / 255, (id >> 8) / 255, MARK);
  };
  sl.src = src;
  sl.color = col(sl.color, 'slab');
  sl.under = col(sl.under, 'slab underside');
  return r;
};
// Colliders a layout makes: which line made each, and which belong to props (furniture, judged by their own check).
const SHAPE_SRC = new WeakMap(), PROP_SHAPES = new WeakSet();
let inProp = 0;
for (const fn of ['obb', 'cyl', 'box']) {
  const orig = colliders[fn].bind(colliders);
  colliders[fn] = (...a) => {
    const s = orig(...a);
    if (s) { const src = caller(); SHAPE_SRC.set(s, src); if (inProp || isProp(src)) PROP_SHAPES.add(s); }
    return s;
  };
}
const prop = Room.prototype.prop;
Room.prototype.prop = function (...a) { inProp++; try { return prop.apply(this, a); } finally { inProp--; } };
const { bake } = await import('../src/interiors/kits/place.js');
// Boxes as laid out, for the volume check.
const BOXES = [];
const boxGeo = Room.prototype.boxGeo;
Room.prototype.boxGeo = function (w, h, d, color, s, y, t, rot = 0, mat = 'paint') {
  if (this.draws) BOXES.push({ room: this, w, h, d, color, s, y, t, rot, mat, src: caller() });
  return boxGeo.call(this, w, h, d, color, s, y, t, rot, mat);
};

// ---------------------------------------------------------------- the world
await loadTerrain('data/terrain.bin');
const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/campus.json'), 'utf8'));
data.lots = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/lots.json'), 'utf8'));
const special = addLandmarks.prepare(data);
prepareNorthShore(data);
prepareMacInnes(data);
initClearance(data);
planSupports(data);
addBuildings({ data, group: new THREE.Group(), renderer: { capabilities: { getMaxAnisotropy: () => 1 } }, special, lots: indexLots(data.lots, data.buildings) });
const marks = new THREE.Group(), fronts = new THREE.Group();
addLandmarks({ data, group: marks, paint: (m) => m });
const world = { group: new THREE.Group() };
world.storefronts = addStorefronts({ data, group: fronts });
useStorefronts(world.storefronts);
const physics = new Physics(data);
for (const run = drawnColliders([marks, fronts], physics); !run.next().done; );
const interiors = new Interiors(data, world, physics, new THREE.Scene());

// Landmark faces, world space, for the stray check.
const landmarkTris = [];
{
  marks.updateMatrixWorld(true);
  const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  marks.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || !o.geometry?.attributes?.position) return;
    if ([].concat(o.material).every((m) => m.visible === false || (m.transparent && m.opacity < 0.3))) return;
    let name = '', p = o;
    while (p && !name) { name = p.name; p = p.parent; }
    const pos = o.geometry.attributes.position, idx = o.geometry.index, n = idx ? idx.count : pos.count;
    for (let i = 0; i + 2 < n; i += 3) {
      for (let j = 0; j < 3; j++) v[j].fromBufferAttribute(pos, idx ? idx.getX(i + j) : i + j).applyMatrix4(o.matrixWorld);
      landmarkTris.push({ name: name || 'landmark', a: v[0].toArray(), b: v[1].toArray(), c: v[2].toArray() });
    }
  });
}

// ---------------------------------------------------------------- geometry helpers
const sub = (p, q) => [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
const cross = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
const dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
function plane(t) {
  const n = cross(sub(t.b, t.a), sub(t.c, t.a)), l = Math.hypot(...n);
  t.area = l / 2;
  t.n = l ? n.map((x) => x / l) : [0, 1, 0];
  t.d = dot(t.n, t.a);
  t.lo = [0, 1, 2].map((k) => Math.min(t.a[k], t.b[k], t.c[k]));
  t.hi = [0, 1, 2].map((k) => Math.max(t.a[k], t.b[k], t.c[k]));
  return t;
}
function basis(n) {
  const ax = Math.abs(n[0]) > 0.9 ? [0, 1, 0] : [1, 0, 0], e1 = cross(n, ax), l1 = Math.hypot(...e1), U = e1.map((x) => x / l1);
  return [U, cross(n, U)];
}
// Area of the overlap of two triangles projected on t's plane.
function overlap(t, u) {
  const [U, V] = basis(t.n), p2 = (p) => [dot(p, U), dot(p, V)];
  let poly = [t.a, t.b, t.c].map(p2);
  const clip = [u.a, u.b, u.c].map(p2);
  const ccw = (q) => (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[1][1] - q[0][1]) * (q[2][0] - q[0][0]) > 0;
  if (!ccw(poly)) poly.reverse();
  if (!ccw(clip)) clip.reverse();
  for (let i = 0; i < 3 && poly.length; i++) {
    const A = clip[i], B = clip[(i + 1) % 3], side = (p) => (B[0] - A[0]) * (p[1] - A[1]) - (B[1] - A[1]) * (p[0] - A[0]);
    const next = [];
    for (let k = 0; k < poly.length; k++) {
      const P = poly[k], Q = poly[(k + 1) % poly.length], sp = side(P), sq = side(Q);
      if (sp >= 0) next.push(P);
      if ((sp >= 0) !== (sq >= 0)) { const f = sp / (sp - sq); next.push([P[0] + (Q[0] - P[0]) * f, P[1] + (Q[1] - P[1]) * f]); }
    }
    poly = next;
  }
  let a = 0;
  for (let k = 0; k < poly.length; k++) { const P = poly[k], Q = poly[(k + 1) % poly.length]; a += P[0] * Q[1] - Q[0] * P[1]; }
  return Math.abs(a) / 2;
}
// Height of triangle t over (s, z) in the horizontal plane, or null when (s, z) is outside it.
function heightOver(t, s, z) {
  const [ax, , az] = t.a, [bx, , bz] = t.b, [cx, , cz] = t.c;
  const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
  if (Math.abs(det) < 1e-12) return null;
  const l1 = ((bz - cz) * (s - cx) + (cx - bx) * (z - cz)) / det, l2 = ((cz - az) * (s - cx) + (ax - cx) * (z - cz)) / det, l3 = 1 - l1 - l2;
  if (l1 < -1e-6 || l2 < -1e-6 || l3 < -1e-6) return null;
  return l1 * t.a[1] + l2 * t.b[1] + l3 * t.c[1];
}
// Where the segment p + dir * [-r, r] crosses triangle t (dir horizontal unit), or null.
function crossesSeg(t, p, dir, r) {
  const den = dot(t.n, dir);
  if (Math.abs(den) < 1e-6) return null;
  const k = (t.d - dot(t.n, p)) / den;
  if (k < -r || k > r) return null;
  const q = [p[0] + dir[0] * k, p[1] + dir[1] * k, p[2] + dir[2] * k];
  const e = (a, b) => dot(cross(sub(b, a), sub(q, a)), t.n);
  return e(t.a, t.b) >= -1e-6 && e(t.b, t.c) >= -1e-6 && e(t.c, t.a) >= -1e-6 ? k : null;
}
function bucket(list, size, test = () => true) {
  const g = new Map();
  for (const t of list) {
    if (!test(t)) continue;
    for (let i = Math.floor(t.lo[0] / size); i <= Math.floor(t.hi[0] / size); i++) {
      for (let j = Math.floor(t.lo[2] / size); j <= Math.floor(t.hi[2] / size); j++) {
        const k = i * 100003 + j;
        (g.get(k) || g.set(k, []).get(k)).push(t);
      }
    }
  }
  return (s, z) => g.get(Math.floor(s / size) * 100003 + Math.floor(z / size)) || [];
}
const inRect = (r, s, t) => s >= r[0] && s <= r[1] && t >= r[2] && t <= r[3];
function inPoly(r, s, t) {
  let c = false;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if ((r[i + 1] > t) !== (r[j + 1] > t) && s < ((r[j] - r[i]) * (t - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) c = !c;
  return c;
}
/** Whether slab sl covers (s, t) before openings: its rect, its floor's footprint, or the whole ring. */
const slabAt = (sl, s, t) => (sl.rect ? inRect(sl.rect, s, t) : !sl.poly || inPoly(sl.poly, s, t));
const fix = (p, k = 1) => p.map((x) => +x.toFixed(k));

// The interior's own triangles in its local frame (the group is placed at the frame, so geometry is local already),
// each with its tag, material and plane.
function trianglesOf(st) {
  const out = [], mats = st.room.materials;
  for (const m of st.group.children) {
    if (!m.isMesh || m.isInstancedMesh) continue;
    const mat = Object.keys(mats).find((k) => mats[k] === m.material) || 'paint';
    const P = m.geometry.attributes.position.array, C = m.geometry.attributes.color?.array;
    for (let i = 0; i + 8 < P.length; i += 9) {
      let tag = 0;
      if (C && Math.abs(C[i + 2] - MARK) < 2e-3) tag = Math.round(C[i] * 255) + Math.round(C[i + 1] * 255) * 256;
      const t = plane({ a: [P[i], P[i + 1], P[i + 2]], b: [P[i + 3], P[i + 4], P[i + 5]], c: [P[i + 6], P[i + 7], P[i + 8]], tag, mat });
      if (t.area > 1e-6) out.push(t);
    }
  }
  return out;
}
const srcOf = (t) => TAGS[t.tag]?.src || '?';
const colorOf = (t) => t.mat + ':' + (TAGS[t.tag]?.color || '?');

// ---------------------------------------------------------------- checks
function coplanarFaces(tris) {
  const groups = new Map();
  for (const t of tris) {
    if (t.area < 1e-4) continue;
    const k = t.n.map((x) => Math.round(x * 200)).join(',');
    (groups.get(k) || groups.set(k, []).get(k)).push(t);
  }
  const hits = new Map();
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    list.sort((p, q) => p.d - q.d);
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      for (let j = i + 1; j < list.length && list[j].d - t.d <= PLANE; j++) {
        const u = list[j];
        if (t.tag === u.tag || colorOf(t) === colorOf(u) || dot(t.n, u.n) < 0.9999) continue;
        if (t.hi[0] < u.lo[0] || u.hi[0] < t.lo[0] || t.hi[1] < u.lo[1] || u.hi[1] < t.lo[1] || t.hi[2] < u.lo[2] || u.hi[2] < t.lo[2]) continue;
        const a = overlap(t, u);
        if (a < 1e-3) continue;
        const [x, y] = [srcOf(t) + ' ' + colorOf(t), srcOf(u) + ' ' + colorOf(u)].sort();
        const h = hits.get(x + ' vs ' + y) || hits.set(x + ' vs ' + y, { a: x, b: y, area: 0, at: fix(t.a) }).get(x + ' vs ' + y);
        h.area += a;
      }
    }
  }
  return [...hits.values()].filter((h) => h.area >= 0.02).map((h) => ({ ...h, area: +h.area.toFixed(2) }));
}

// Two faces facing each other across a thin air gap: a crack that shows whatever is behind.
function cracks(tris) {
  const groups = new Map();
  for (const t of tris) {
    if (t.area < 0.005) continue;
    const k = t.n.map((x) => Math.round(Math.abs(x) * 200) * Math.sign(Math.round(x * 200) || 1)).join(',');
    (groups.get(k) || groups.set(k, []).get(k)).push(t);
  }
  const hits = new Map();
  for (const [k, list] of groups) {
    const opp = groups.get(k.split(',').map((x) => -x).join(','));
    if (!opp || k < k.split(',').map((x) => -x).join(',')) continue;
    // t faces +n at d; u faces -n: its plane is n.p = -u.d. A gap is -u.d - t.d in (CRACK).
    const us = opp.map((u) => ({ u, e: -u.d })).sort((p, q) => p.e - q.e);
    for (const t of list) {
      let lo = 0, hi = us.length;
      while (lo < hi) { const m = (lo + hi) >> 1; if (us[m].e < t.d + CRACK[0]) lo = m + 1; else hi = m; }
      for (let i = lo; i < us.length && us[i].e <= t.d + CRACK[1]; i++) {
        const u = us[i].u;
        if (dot(t.n, u.n) > -0.9999) continue;
        if (t.hi[0] + 0.07 < u.lo[0] || u.hi[0] + 0.07 < t.lo[0] || t.hi[1] + 0.07 < u.lo[1] || u.hi[1] + 0.07 < t.lo[1] || t.hi[2] + 0.07 < u.lo[2] || u.hi[2] + 0.07 < t.lo[2]) continue;
        const a = overlap(t, u);
        if (a < 1e-3) continue;
        const gap = us[i].e - t.d, [x, y] = [srcOf(t), srcOf(u)].sort();
        const h = hits.get(x + ' / ' + y) || hits.set(x + ' / ' + y, { a: x, b: y, area: 0, gap: Infinity, at: fix(t.a, 2) }).get(x + ' / ' + y);
        h.area += a;
        h.gap = Math.min(h.gap, gap);
      }
    }
  }
  return [...hits.values()].filter((h) => h.area >= 0.05).map((h) => ({ ...h, area: +h.area.toFixed(2), gap: +h.gap.toFixed(3) }));
}

function volumes(room) {
  const list = BOXES.filter((b) => b.room === room && b.mat !== 'glass');
  const out = new Map();
  const ax = (b) => { const c = Math.cos(b.rot), s = Math.sin(b.rot); return [[c, -s], [s, c]]; };
  const prep = list.map((b) => {
    const [u, v] = ax(b), hs = (Math.abs(u[0]) * b.w + Math.abs(v[0]) * b.d) / 2, ht = (Math.abs(u[1]) * b.w + Math.abs(v[1]) * b.d) / 2;
    return { ...b, u, v, lo: [b.s - hs, b.y - b.h / 2, b.t - ht], hi: [b.s + hs, b.y + b.h / 2, b.t + ht] };
  }).sort((p, q) => p.lo[0] - q.lo[0]);
  // Penetration of two oriented boxes: the least overlap along the separating axes (both boxes' s/t axes and y).
  const pen = (p, q) => {
    let m = Math.min(p.hi[1], q.hi[1]) - Math.max(p.lo[1], q.lo[1]);
    for (const a of [p.u, p.v, q.u, q.v]) {
      const r = (b) => (Math.abs(dot2(b.u, a)) * b.w + Math.abs(dot2(b.v, a)) * b.d) / 2;
      const c = Math.abs((q.s - p.s) * a[0] + (q.t - p.t) * a[1]);
      m = Math.min(m, r(p) + r(q) - c);
    }
    return m;
  };
  const dot2 = (a, b) => a[0] * b[0] + a[1] * b[1];
  for (let i = 0; i < prep.length; i++) {
    const p = prep[i];
    for (let j = i + 1; j < prep.length && prep[j].lo[0] < p.hi[0]; j++) {
      const q = prep[j];
      if (p.src === q.src || p.color === q.color) continue;
      if (q.lo[2] >= p.hi[2] || p.lo[2] >= q.hi[2] || q.lo[1] >= p.hi[1] || p.lo[1] >= q.hi[1]) continue;
      const d = pen(p, q);
      if (d < DEEP) continue;
      // One box wholly inside the other is hidden, not a clash.
      const within = (a, b) => a.lo.every((x, k) => x >= b.lo[k] - 1e-3) && a.hi.every((x, k) => x <= b.hi[k] + 1e-3);
      if (within(p, q) || within(q, p)) continue;
      const [x, y] = [p.src, q.src].sort(), k = x + ' x ' + y;
      const h = out.get(k) || out.set(k, { a: x, b: y, n: 0, depth: 0, at: fix([p.s, p.y, p.t]) }).get(k);
      h.n++;
      h.depth = Math.max(h.depth, +d.toFixed(2));
    }
  }
  return [...out.values()];
}

function audit(st) {
  const R = st.room, e = st.e, tris = trianglesOf(st), Y0 = st.y;
  const W = (s, t) => R.at(s, t);
  const roof = R.roof - R.y, lowest = Math.min(...R.levels);
  const flat = bucket(tris, 1, (t) => Math.abs(t.n[1]) > 0.3);
  const upright = bucket(tris, 1, (t) => Math.abs(t.n[1]) < 0.7);
  const ownShapes = (colliders.groups.get(st.key) || []).filter((s) => !PROP_SHAPES.has(s));
  const own = new Set(ownShapes);
  const out = { coplanar: coplanarFaces(tris), cracks: cracks(tris), volumes: volumes(R), covered: [], unbacked: new Map(), invisible: new Map(), gaps: [], stray: new Map() };
  const hitsAt = (s, t) => {
    const hs = [];
    for (const tri of flat(s, t)) {
      const y = heightOver(tri, s, t);
      if (y != null) hs.push({ y, up: tri.n[1] > 0, tri });
    }
    return hs.sort((p, q) => p.y - q.y);
  };
  const levelsOf = R.levels.map((y, i) => [i, y]);
  const lyOf = (lv) => (typeof lv !== 'number' ? null : lv < R.levels.length ? R.ly(lv) : R.slabs.find((sl) => sl.level === lv)?.y ?? null);
  // Raster: every CELL over the footprint, inside the ring by a margin.
  let s0 = Infinity, s1 = -Infinity, t0 = Infinity, t1 = -Infinity;
  for (let i = 0; i < R.ring.length; i += 2) { s0 = Math.min(s0, R.ring[i]); s1 = Math.max(s1, R.ring[i]); t0 = Math.min(t0, R.ring[i + 1]); t1 = Math.max(t1, R.ring[i + 1]); }
  const inset = (s, t, m = 0.3) => R.inside(s, t) && R.inside(s + m, t) && R.inside(s - m, t) && R.inside(s, t + m) && R.inside(s, t - m);
  const ns = Math.ceil((s1 - s0) / CELL), nt = Math.ceil((t1 - t0) / CELL), A = CELL * CELL;
  const declared = (lv, s, t) => R.holes.some((h) => h.level === lv && inRect(h.rect, s, t)) || R.ramps.some((r) => inRect(r.rect, s, t));
  const unbacked = [];
  // A floor (slab or ramp) at (X, Z) from which a walker can step or jump to height y.
  const reachable = (X, Z, y) => {
    const g = interiors.groundAt(X, Z, Y0 + y + 0.6, -Infinity) - Y0;
    return g >= y - STEP && Math.abs(g - y) > 0.05;
  };
  const near = (s, t, y) => {
    for (let a = 0; a < 8; a++) for (const r of [0.75, 1.5]) if (reachable(...W(s + Math.cos((a * Math.PI) / 4) * r, t + Math.sin((a * Math.PI) / 4) * r), y)) return true;
    return reachable(...W(s, t), y);
  };
  const floorMask = levelsOf.map(() => new Uint8Array(ns * nt)); // 0 outside, 1 floor, 2 open (declared), 3 missing, 4 wall
  const add = (map, k, v) => { const r = map.get(k) || map.set(k, { area: 0, at: v.at, ...v.extra }).get(k); r.area += A; if (v.max != null) r.max = Math.max(r.max || 0, v.max); };
  for (let i = 0; i < ns; i++) {
    for (let j = 0; j < nt; j++) {
      const s = s0 + (i + 0.5) * CELL, t = t0 + (j + 0.5) * CELL;
      if (!inset(s, t)) continue;
      const [X, Z] = W(s, t), base = physics.terrainAt(X, Z), hs = hitsAt(s, t);
      // unbacked: a standable drawn top with no floor under it (furniture is judged by its own footprint, not here).
      for (let k = 0; k < hs.length; k++) {
        const h = hs[k];
        if (!h.up || h.tri.n[1] < 0.7 || h.tri.mat === 'glass' || isProp(srcOf(h.tri)) || h.y < lowest - 0.5 || h.y > roof - HEAD) continue;
        // Headroom: nothing drawn over it within HEAD (a ceiling laid flush on top hides it too).
        if (hs.some((q, x) => x !== k && q.y < h.y + HEAD && (q.y > h.y + 0.01 || (!q.up && q.y >= h.y - 0.01)))) continue;
        const g = physics.groundAt(X, Z, Y0 + h.y + 0.02, base) - Y0;
        // Too narrow to stand on (sills, rails, beams): a walker needs the surface 0.2 m to each side.
        const wide = [[0.2, 0], [-0.2, 0], [0, 0.2], [0, -0.2]].every(([ds, dt]) => hitsAt(s + ds, t + dt).some((q) => q.up && Math.abs(q.y - h.y) < 0.03));
        if (wide && g < h.y - SINK) unbacked.push({ i, j, s, t, X, Z, y: h.y, g, src: srcOf(h.tri) });
      }
      // invisible: a walkable top (slab, ramp, own collider) with headroom and nothing drawn there.
      const tops = [];
      for (const sl of R.slabs) {
        if (!slabAt(sl, s, t)) continue;
        if (R.holes.some((o) => o.level === sl.level && inRect(o.rect, s, t))) continue;
        tops.push({ y: sl.y, what: 'slab ' + (sl.src || '?') + ' (level ' + sl.level + ')', tol: 0.06 });
      }
      for (const r of R.ramps) {
        if (!inRect(r.rect, s, t)) continue;
        const [a0, a1, b0, b1] = r.rect, along = r.dir[1] === 's';
        let f = along ? (s - a0) / (a1 - a0) : (t - b0) / (b1 - b0);
        if (r.dir[0] === '-') f = 1 - f;
        tops.push({ y: r.y0 + (r.y1 - r.y0) * f, what: 'ramp', tol: 0.3 });
      }
      colliders.query(X, Z, X, Z, (c) => {
        if (!own.has(c) || !(c.f & TOP) || !colliders.inside(c, X, Z)) return;
        tops.push({ y: (c.k === 2 ? colliders.topAt(c, X, Z) : c.y1) - Y0, what: 'collider ' + (SHAPE_SRC.get(c) || '?'), tol: 0.06 });
      }, TOP);
      for (const p of tops) {
        if (p.y < lowest - 0.5 || p.y > roof - HEAD) continue;
        if (physics.ceilingAt(X, Z, Y0 + p.y + 0.05) - (Y0 + p.y) < HEAD) continue;
        if (hs.some((h) => h.up && Math.abs(h.y - p.y) <= p.tol)) continue;
        if (hs.some((h) => h.y > p.y - 0.01 && h.y < p.y + HEAD)) continue;
        if (p.what.startsWith('collider') && !near(s, t, p.y)) continue;
        if (p.what === 'ramp' && hs.some((h) => h.up && h.y > p.y - 0.3 && h.y < p.y + 0.3)) continue;
        add(out.invisible, p.what, { at: fix([s, p.y, t]), extra: { kind: 'top' } });
      }
      // floors per level: present, declared open, missing; walls bound the gap search.
      for (const [li, ly] of levelsOf) {
        const m = floorMask[li], c = i * nt + j, Y = Y0 + ly;
        // A building of parts at different heights (Room.blocks): only the parts standing at this level are its floor.
        if (!R.within(s, t, ly + 0.5)) continue;
        const g = physics.groundAt(X, Z, Y + 0.1, -Infinity);
        if (g >= Y - 0.12) m[c] = 1;
        else if (declared(li, s, t)) m[c] = 2;
        else {
          let wall = false;
          colliders.query(X, Z, X, Z, (q) => { if (!wall && (q.f & SOLID) && q.y0 <= Y + 0.6 && q.y1 >= Y + 1 && colliders.inside(q, X, Z)) wall = true; }, SOLID);
          m[c] = wall ? 4 : 3;
        }
      }
      // stray: terrain drawn above the door-level floor inside the footprint, where the open interior doesn't dig it out
      // (Interiors.dug: the ground material discards it there).
      const ht = heightAt(X, Z);
      if (ht > Y0 + 0.03 && ht < Y0 + roof && interiors.dug(X, Z, Y0 + 0.5) == null) add(out.stray, 'terrain', { at: fix([s, ht - Y0, t], 2), max: ht - Y0 });
    }
  }
  // A sunk surface counts only where a walker can get onto it: from walkable ground within 1.5 m that is at most a
  // jump below it or a step above it, or from another such cell of the same surface.
  {
    const reach = new Set(), key = (u) => u.src + '|' + u.y.toFixed(2);
    for (const u of unbacked) {
      if (reach.has(key(u))) continue;
      for (let a = 0; a < 8 && !reach.has(key(u)); a++) {
        for (const r of [0.75, 1.5]) {
          const [X, Z] = W(u.s + Math.cos((a * Math.PI) / 4) * r, u.t + Math.sin((a * Math.PI) / 4) * r);
          if (reachable(X, Z, u.y)) { reach.add(key(u)); break; }
        }
      }
    }
    for (const u of unbacked) if (reach.has(key(u))) add(out.unbacked, u.src, { at: fix([u.s, u.y, u.t]), max: u.y - u.g, extra: { y: +u.y.toFixed(2) } });
  }
  // gaps: missing floor cells within three cells of floor (or wall) on both sides along s or t.
  for (const [li] of levelsOf) {
    const m = floorMask[li], solid = (i, j) => i >= 0 && j >= 0 && i < ns && j < nt && (m[i * nt + j] === 1 || m[i * nt + j] === 4);
    const floorish = (i, j) => i >= 0 && j >= 0 && i < ns && j < nt && m[i * nt + j] === 1;
    let area = 0, at = null;
    for (let i = 0; i < ns; i++) {
      for (let j = 0; j < nt; j++) {
        if (m[i * nt + j] !== 3) continue;
        const span = (di, dj) => {
          let a = 0, b = 0;
          for (let k = 1; k <= 3 && !a; k++) if (solid(i - di * k, j - dj * k)) a = k;
          for (let k = 1; k <= 3 && !b; k++) if (solid(i + di * k, j + dj * k)) b = k;
          return a && b && (floorish(i - di * a, j - dj * a) || floorish(i + di * b, j + dj * b));
        };
        if (span(1, 0) || span(0, 1)) { area += A; at ||= fix([s0 + (i + 0.5) * CELL, R.levels[li], t0 + (j + 0.5) * CELL]); }
      }
    }
    if (area >= 2 * A) out.gaps.push({ level: li, area: +area.toFixed(2), at });
  }
  // covered: drawn or walkable floor across a declared hole.
  for (const h of R.holes) {
    const ly = lyOf(h.level);
    if (ly == null) continue;
    const [a0, a1, b0, b1] = h.rect;
    // Bridges are slabs of their own (a rect on another level key) laid across an opening on purpose, so they count
    // neither as drawn nor as walkable cover; the building's own roof over a hole in the top slab is not cover either.
    const bridge = (sl) => sl.level !== h.level && (sl.rect || (sl.poly && typeof sl.level !== 'number'));
    const bridges = new Set(R.slabs.filter(bridge).flatMap((sl) => [sl.src + ' slab', sl.src + ' slab underside']));
    const ringSlabs = R.slabs.filter((sl) => !bridge(sl) && sl.level !== h.level);
    let drawn = 0, walk = 0, by = new Map(), at = null;
    for (let s = a0 + 0.1; s < a1 - 0.05; s += 0.2) {
      for (let t = b0 + 0.1; t < b1 - 0.05; t += 0.2) {
        if (!inset(s, t, 0.6) || R.ramps.some((r) => inRect(r.rect, s, t))) continue;
        const covers = (ds, dt, y = null) => hitsAt(s + ds, t + dt).find((q) => q.up && q.y > ly - SLAB - 0.02 && q.y < ly + 0.08 && !bridges.has(srcOf(q.tri)) && (y == null || Math.abs(q.y - y) < 0.03));
        let cover = covers(0, 0);
        // A floor is at least a walker wide: wall and column tops, rails and light panels are not cover.
        if (cover && ![[0.2, 0], [-0.2, 0], [0, 0.2], [0, -0.2]].every(([ds, dt]) => covers(ds, dt, cover.y))) cover = null;
        if (cover) { drawn += 0.04; by.set(srcOf(cover.tri), (by.get(srcOf(cover.tri)) || 0) + 0.04); at ||= fix([s, ly, t]); }
        const [X, Z] = W(s, t);
        let g = -Infinity;
        for (const sl of ringSlabs) if (slabAt(sl, s, t) && !R.holed(sl.level, s, t) && sl.y <= ly + 0.12) g = Math.max(g, sl.y);
        colliders.query(X, Z, X, Z, (c) => { if (own.has(c) && Math.min(c.hx ?? c.r, c.hz ?? c.r) >= 0.2 && colliders.inside(c, X, Z) && c.y1 - Y0 <= ly + 0.12) g = Math.max(g, c.y1 - Y0); }, TOP);
        if (g > ly - 0.12) { walk += 0.04; at ||= fix([s, ly, t]); }
      }
    }
    if (drawn >= 0.2 || walk >= 0.2) out.covered.push({ level: h.level, rect: h.rect.map((x) => +x.toFixed(2)), drawn: +drawn.toFixed(2), walkable: +walk.toFixed(2), by: [...by.keys()].join(', '), at });
  }
  // invisible walls: collider sides with nothing drawn within a few centimetres. A lift's gates stand for its landing
  // leaves, drawn by the lift's own instanced meshes (lifts.js liftMeshes), which this audit doesn't raster.
  const gates = new Set(R.lifts.flatMap((l) => Object.values(l.gates)));
  for (const c of ownShapes) {
    if (!(c.f & SOLID) || R.free?.has(c) || gates.has(c)) continue;
    const [cs, ct] = R.local(c.x, c.z), y0 = c.y0 - Y0, y1 = Math.min(c.y1 - Y0, c.y0 - Y0 + 2.6);
    const faces = [];
    if (c.k === 1) {
      for (let a = 0; a < 8; a++) { const q = (a / 8) * Math.PI * 2; faces.push({ p: [cs + Math.cos(q) * c.r, ct + Math.sin(q) * c.r], n: [Math.cos(q), Math.sin(q)], len: 0 }); }
    } else {
      const u = [c.ux * R.c + c.uz * R.n, -c.ux * R.n + c.uz * R.c], v = [-u[1], u[0]];
      for (const [ax, h, bx, w] of [[u, c.hx, v, c.hz], [v, c.hz, u, c.hx]]) {
        for (const sg of [1, -1]) faces.push({ p: [cs + ax[0] * h * sg, ct + ax[1] * h * sg], n: [ax[0] * sg, ax[1] * sg], along: bx, len: w });
      }
    }
    let miss = 0, tot = 0;
    for (const f of faces) {
      const steps = f.len ? Math.max(1, Math.floor((2 * f.len - 0.2) / 0.5)) : 1;
      for (let k = 0; k < steps; k++) {
        const off = f.len ? -f.len + 0.1 + ((k + 0.5) * (2 * f.len - 0.2)) / steps : 0;
        const s = f.p[0] + (f.along ? f.along[0] * off : 0), t = f.p[1] + (f.along ? f.along[1] * off : 0);
        if (!inset(s, t) || !R.inside(s + 0.5, t) || !R.inside(s - 0.5, t) || !R.inside(s, t + 0.5) || !R.inside(s, t - 0.5)) continue;
        for (let y = y0 + 0.3; y < y1 - 0.05; y += 0.6) {
          tot++;
          const p = [s, y, t], dir = [f.n[0], 0, f.n[1]];
          let seen = false;
          for (const tri of new Set([s - 0.15, s + 0.15].flatMap((a) => [t - 0.15, t + 0.15].flatMap((b) => upright(a, b))))) if (crossesSeg(tri, p, dir, 0.15) != null) { seen = true; break; }
          if (!seen) miss++;
        }
      }
    }
    if (miss >= 2 && miss >= tot * 0.25) add(out.invisible, 'collider ' + (SHAPE_SRC.get(c) || '?'), { at: fix([cs, y0, ct]), extra: { kind: 'wall' } });
  }
  // stray landmark faces: inside the footprint (0.5 m in), between the lowest floor and the interior's ceiling.
  const ceiling = Math.min(roof, R.H - SLAB);
  for (const tri of landmarkTris) {
    const cx = (tri.a[0] + tri.b[0] + tri.c[0]) / 3, cy = (tri.a[1] + tri.b[1] + tri.c[1]) / 3 - Y0, cz = (tri.a[2] + tri.b[2] + tri.c[2]) / 3;
    if (cx < e.rec.minx || cx > e.rec.maxx || cz < e.rec.minz || cz > e.rec.maxz) continue;
    if (cy < lowest + 0.05 || cy > ceiling - 0.05) continue;
    const [s, t] = R.local(cx, cz);
    if (!inset(s, t)) continue;
    const t3 = plane({ a: tri.a, b: tri.b, c: tri.c });
    if (t3.area < 1e-3) continue;
    // Seen only from its front: skip a face whose front lies inside one of the interior's floors.
    const fy = cy + t3.n[1] * 0.15;
    if (R.slabs.some((sl) => slabAt(sl, s, t) && !R.holed(sl.level, s, t) && fy <= sl.y + 0.01 && fy >= sl.y - SLAB - 0.01)) continue;
    const kind = t3.n[1] > 0.7 ? 'floor' : t3.n[1] < -0.7 ? 'ceiling' : 'wall', nm = tri.name + ' ' + kind;
    // A face enclosed by a solid (its front inside one) is hidden; a wall standing on a solid's side (its back inside one)
    // is a real object the interior keeps, like Koerner's stair drums.
    const solidAt = (k) => {
      const X = cx + t3.n[0] * k, Y = cy + Y0 + t3.n[1] * k, Z = cz + t3.n[2] * k;
      let hit = false;
      colliders.query(X, Z, X, Z, (c) => { if (!hit && c.y0 <= Y && c.y1 >= Y && colliders.inside(c, X, Z)) hit = true; }, SOLID);
      physics.query(X, Z, X, Z, (b) => { if (!hit && !b.open && Y > b.m && Y < b.top && physics.contains(b, X, Z)) hit = true; });
      return hit;
    };
    if (solidAt(0.15) || (kind === 'wall' && solidAt(-0.15))) continue;
    // In a building of parts (Room.blocks) the space in front of the face must be one of them at that height: an
    // overhang's soffit, a lower part's roof or the wall under an overhang faces out of the interior.
    const [fs, ft] = R.local(cx + t3.n[0] * 0.6, cz + t3.n[2] * 0.6), m = 0.3;
    if (![[0, 0], [m, 0], [-m, 0], [0, m], [0, -m]].every(([ds, dt]) => R.within(s + ds, t + dt, cy)) || !R.within(fs, ft, cy + t3.n[1] * 0.6)) continue;
    // A ceiling face with a drawn floor less than a walker's height under it is hidden by that floor.
    if (kind === 'ceiling' && R.slabs.some((sl) => sl.draw && slabAt(sl, s, t) && !R.holed(sl.level, s, t) && sl.y < cy && sl.y > cy - 1.2)) continue;
    // Only what a walker on some level can see: a floor face from above (up to eye height over that level), a ceiling
    // face from below, a wall face within the storey.
    const seen = R.levels.some((ly, i) => (kind === 'floor' ? cy >= ly - 0.05 && cy <= ly + 1.55 : cy >= ly - 0.05 && cy <= R.top(i) + 0.05));
    if (!seen) continue;
    const r = out.stray.get(nm) || out.stray.set(nm, { area: 0, at: fix([s, cy, t]) }).get(nm);
    r.area += t3.area;
    if (verbose) (r.ys ||= new Set()).add(+cy.toFixed(1));
  }
  return out;
}

// ---------------------------------------------------------------- run
const report = [];
const seen = new Set();
for (const rec of physics.list) {
  const e = interiors.entry(rec);
  if (!e || seen.has(e.id)) continue;
  seen.add(e.id);
  if (only.length && !only.some((w) => String(e.id) === w || e.name.toLowerCase().includes(w.toLowerCase()))) continue;
  const t0 = Date.now();
  interiors.openEntry(e, true);
  const st = interiors.open.get(rec), built = Date.now() - t0;
  if (args.includes('--layout')) {
    const R = st.room;
    console.log(e.id + ' ' + e.name + ': door level ' + st.y.toFixed(2) + ', roof ' + (R.roof - R.y).toFixed(2) + ', H ' + R.H.toFixed(2) + ', levels ' + R.levels.join(' '));
    for (const sl of R.slabs) console.log('  slab ' + sl.level + ' y ' + sl.y.toFixed(2) + (sl.rect ? ' ' + JSON.stringify(sl.rect.map((x) => +x.toFixed(2))) : ' footprint') + (sl.draw ? '' : ' (not drawn)') + ' ' + sl.src);
    for (const h of R.holes) console.log('  hole ' + h.level + ' ' + JSON.stringify(h.rect.map((x) => +x.toFixed(2))));
  }
  const r = audit(st);
  interiors.close(st);
  BOXES.length = 0;
  const flat = (m) => [...m].map(([k, v]) => ({ what: k, ...v, area: +v.area.toFixed(2), ...(v.max != null ? { max: +v.max.toFixed(2) } : {}) })).filter((x) => x.area >= 0.25);
  const row = { id: e.id, name: e.name, layout: e.build.name || e.type, at: [Math.round((rec.minx + rec.maxx) / 2), Math.round((rec.minz + rec.maxz) / 2)], ms: Date.now() - t0,
    coplanar: r.coplanar, covered: r.covered, unbacked: flat(r.unbacked), invisible: flat(r.invisible), gaps: r.gaps, cracks: r.cracks, stray: flat(r.stray), volumes: r.volumes };
  report.push(row);
  if (verbose) console.error(e.id + ' ' + e.name + ': built in ' + built + ' ms, audited in ' + row.ms + ' ms');
}

const CLASSES = ['coplanar', 'covered', 'unbacked', 'invisible', 'gaps', 'cracks', 'stray', 'volumes'];
const size = (row, k) => row[k].reduce((s, x) => s + (k === 'volumes' ? x.n : x.area ?? x.drawn + x.walkable), 0);
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify({ classes: CLASSES, interiors: report }, null, 1));
for (const r of report) {
  const any = CLASSES.filter((k) => k !== 'volumes' || verbose).some((k) => r[k].length);
  if (!any) continue;
  console.log('\n' + r.id + ' ' + r.name + ' @' + r.at.join(','));
  for (const f of r.coplanar) console.log('  coplanar ' + f.area + ' m2: ' + f.a + '  vs  ' + f.b + '  at ' + f.at.join(','));
  for (const f of r.covered) console.log('  covered opening level ' + f.level + ' ' + JSON.stringify(f.rect) + ': drawn ' + f.drawn + ' m2' + (f.by ? ' (' + f.by + ')' : '') + ', walkable ' + f.walkable + ' m2 at ' + f.at.join(','));
  for (const f of r.unbacked) console.log('  unbacked floor ' + f.area + ' m2 (drops ' + f.max + ' m): ' + f.what + ' at ' + f.at.join(','));
  for (const f of r.invisible) console.log('  invisible ' + f.kind + ' ' + f.area + ' m2: ' + f.what + ' at ' + f.at.join(','));
  for (const f of r.gaps) console.log('  floor gap level ' + f.level + ' ' + f.area + ' m2 at ' + f.at.join(','));
  for (const f of r.cracks) console.log('  crack ' + f.gap + ' m, ' + f.area + ' m2: ' + f.a + ' / ' + f.b + ' at ' + f.at.join(','));
  for (const f of r.stray) console.log('  stray ' + f.what + ' ' + f.area + ' m2' + (f.max ? ' (up to ' + f.max + ' m over the floor)' : '') + ' at ' + f.at.join(','));
  if (verbose) for (const f of r.volumes) console.log('  volume x' + f.n + ' depth ' + f.depth + ': ' + f.a + ' x ' + f.b + ' at ' + f.at.join(','));
}
console.log('\n' + report.length + ' interiors audited');
const totals = Object.fromEntries(CLASSES.map((k) => [k, +report.reduce((s, r) => s + size(r, k), 0).toFixed(1)]));
console.log('totals: ' + JSON.stringify(totals));
