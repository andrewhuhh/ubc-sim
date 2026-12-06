// Interiors audit: every building with a walk-in interior (a place, a shop unit or a parkade) or a landmark module drawn
// over its footprint is built the way the game builds it (landmarks, storefronts, then each interior opened in turn),
// and checked for faces from two owners (the generic shell, a landmark, an interior) lying in the same plane within
// 2 cm and overlapping (z-fighting), interior faces and colliders poking out through the footprint or the roof, interior
// colliders doubling a landmark's, and a walk test (below). The shell is the footprint prism the generic builder extrudes.
// node tools/interiors-audit.mjs [--json out.json] [--fail]
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './browserish.mjs';

const THREE = await import('three');
const { loadTerrain, baseOf, heightAt, GROUND } = await import('../src/world/terrain.js');
const { addLandmarks } = await import('../src/landmarks/landmarks.js');
const { prepareNorthShore } = await import('../src/landmarks/northshore.js');
const { prepareMacInnes } = await import('../src/landmarks/macinnes.js');
const { addStorefronts } = await import('../src/buildings/storefronts.js');
const { initClearance } = await import('../src/world/clear.js');
const { planSupports } = await import('../src/buildings/supports.js');
const { indexLots } = await import('../src/world/lotdata.js');
const { addBuildings } = await import('../src/buildings/buildings.js');
const { Physics, STEP } = await import('../src/world/physics.js');
const { colliders } = await import('../src/world/colliders.js');
const { Interiors } = await import('../src/interiors/interiors.js');
const { useStorefronts } = await import('../src/interiors/types/shops.js');
const { Room } = await import('../src/interiors/room.js');
const { drawnColliders } = await import('../src/world/drawn.js');

// Name each interior part by the template line that made it, so a flag points at the code to fix.
const SRC = new WeakMap();
const caller = () => {
  const line = new Error().stack.split('\n').find((l) => /src\/interiors\//.test(l) && !/room\.js/.test(l));
  return line ? line.replace(/^.*src\/interiors\//, '').replace(/:\d+\)?$/, '') : 'room.js';
};
// Each part is recoloured with its source's id (blue channel marks it), so a tag survives merging and clipping.
const TAGS = ['slab'];
const tag = (src) => (TAGS.includes(src) ? TAGS.indexOf(src) : TAGS.push(src) - 1);
for (const fn of ['add', 'geometry']) {
  const orig = Room.prototype[fn];
  Room.prototype[fn] = function (...a) {
    const n = Object.values(this.parts).map((l) => l.length);
    const r = orig.apply(this, a), id = tag(caller());
    const paint = (g) => {
      const c = g?.attributes.color;
      if (c) for (let v = 0; v < c.array.length; v += 3) c.array.set([(id & 255) / 255, (id >> 8) / 255, 0.123], v);
      return g;
    };
    Object.values(this.parts).forEach((l, i) => {
      for (let k = n[i]; k < l.length; k++) {
        const part = l[k];
        if (typeof part === 'function') l[k] = () => paint(part());
        else paint(part);
      }
    });
    return r;
  };
}
const srcOf = (o, k) => {
  if (o.isInstancedMesh) return 'prop';
  const c = o.geometry.attributes.color;
  if (!c || Math.abs(c.getZ(k * 3) - 0.123) > 1e-3) return 'slab';
  return TAGS[Math.round(c.getX(k * 3) * 255) + Math.round(c.getY(k * 3) * 255) * 256] || '?';
};

const args = process.argv.slice(2);
const jsonOut = args.includes('--json') ? args[args.indexOf('--json') + 1] : null;
const PLANE = 0.02, MIN_AREA = 0.05, OUT = 0.05;

await loadTerrain('data/terrain.bin');
const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/campus.json'), 'utf8'));
data.lots = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/lots.json'), 'utf8'));
const special = addLandmarks.prepare(data);
prepareNorthShore(data);
prepareMacInnes(data);
initClearance(data);
planSupports(data);
const shells = new THREE.Group();
const buildings = addBuildings({ data, group: shells, renderer: { capabilities: { getMaxAnisotropy: () => 1 } }, special, lots: indexLots(data.lots, data.buildings) });
const world = { group: new THREE.Group() };
const before = colliders.count;
const marks = new THREE.Group();
addLandmarks({ data, group: marks, paint: (m) => m });
const landmarkColliders = new Set();
for (const cell of colliders.cells.values()) for (const s of cell) landmarkColliders.add(s);
const fronts = new THREE.Group();
world.storefronts = addStorefronts({ data, group: fronts });
useStorefronts(world.storefronts);
const physics = new Physics(data);
for (const run = drawnColliders([marks, fronts], physics); !run.next().done; );
const interiors = new Interiors(data, world, physics, new THREE.Scene());
console.error('built landmarks (' + (colliders.count - before) + ' colliders)');

// Triangles of every mesh under a root, in world space, bucketed by 8 m cell for lookup.
function triangles(root, owner, srcOf = null) {
  root.updateMatrixWorld(true);
  const out = [], v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], m = new THREE.Matrix4(), im = new THREE.Matrix4();
  root.traverse((o) => {
    if (!o.isMesh || !o.geometry?.attributes?.position) return;
    const mats = [].concat(o.material);
    if (mats.every((x) => x.visible === false)) return;
    const pos = o.geometry.attributes.position, idx = o.geometry.index, n = idx ? idx.count : pos.count;
    const count = o.isInstancedMesh ? o.count : 1;
    for (let k = 0; k < count; k++) {
      m.copy(o.matrixWorld);
      if (o.isInstancedMesh) { o.getMatrixAt(k, im); m.multiply(im); }
      for (let i = 0; i + 2 < n; i += 3) {
        for (let j = 0; j < 3; j++) v[j].fromBufferAttribute(pos, idx ? idx.getX(i + j) : i + j).applyMatrix4(m);
        out.push({ owner, mat: srcOf ? srcOf(o, i / 3) : mats[0]?.name || '', a: v[0].toArray(), b: v[1].toArray(), c: v[2].toArray() });
      }
    }
  });
  return out;
}

function grid(list) {
  const g = new Map();
  for (const t of list) {
    const x0 = Math.floor(Math.min(t.a[0], t.b[0], t.c[0]) / 8), x1 = Math.floor(Math.max(t.a[0], t.b[0], t.c[0]) / 8);
    const z0 = Math.floor(Math.min(t.a[2], t.b[2], t.c[2]) / 8), z1 = Math.floor(Math.max(t.a[2], t.b[2], t.c[2]) / 8);
    for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) (g.get(i + ',' + j) || g.set(i + ',' + j, []).get(i + ',' + j)).push(t);
  }
  return g;
}
function near(g, b) {
  const seen = new Set(), out = [];
  for (let i = Math.floor((b.minx - 1) / 8); i <= Math.floor((b.maxx + 1) / 8); i++) {
    for (let j = Math.floor((b.minz - 1) / 8); j <= Math.floor((b.maxz + 1) / 8); j++) {
      for (const t of g.get(i + ',' + j) || []) if (!seen.has(t)) { seen.add(t); out.push(t); }
    }
  }
  return out;
}

// The generic shell as the game draws it near the player (facades, trims, parkade decks), streamed in around the
// building; the far prism below is its outline.
function nearShell(rec) {
  const at = new THREE.Vector3((rec.minx + rec.maxx) / 2, 0, (rec.minz + rec.maxz) / 2);
  for (let k = 0; k < 400; k++) buildings.update(at);
  const list = [];
  for (const m of shells.children) if (m.isMesh && !buildings.far.includes(m) && m.visible !== false) list.push(m);
  const g = new THREE.Group();
  const out = [];
  for (const m of list) {
    const pos = m.geometry.attributes.position;
    if (!pos) continue;
    for (let i = 0; i + 2 < pos.count; i += 3) {
      const a = [pos.getX(i), pos.getY(i), pos.getZ(i)], b = [pos.getX(i + 1), pos.getY(i + 1), pos.getZ(i + 1)], c = [pos.getX(i + 2), pos.getY(i + 2), pos.getZ(i + 2)];
      if (Math.max(a[0], b[0], c[0]) < rec.minx - 1 || Math.min(a[0], b[0], c[0]) > rec.maxx + 1 || Math.max(a[2], b[2], c[2]) < rec.minz - 1 || Math.min(a[2], b[2], c[2]) > rec.maxz + 1) continue;
      if (![a, b, c].some((p) => outside(rec, p[0], p[2]) < 1.2)) continue;
      out.push({ owner: 'shell', mat: m.material.name || 'facade', a, b, c });
    }
  }
  return out;
}

// The far shell: one quad per footprint edge, outward facing, from the plinth to the roof, and the flat roof.
function shellOf(b) {
  const y0 = baseOf(b) + (b.m || 0), y1 = baseOf(b) + b.H, out = [];
  for (const r of [b.p, ...(b.h || [])]) {
    for (let i = 0; i < r.length; i += 2) {
      const j = (i + 2) % r.length, A = [r[i], y0, r[i + 1]], B = [r[j], y0, r[j + 1]], C = [r[j], y1, r[j + 1]], D = [r[i], y1, r[i + 1]];
      out.push({ owner: 'shell', mat: 'wall', a: A, b: B, c: C }, { owner: 'shell', mat: 'wall', a: A, b: C, c: D });
    }
  }
  if (!b.roof) {
    const pts = [];
    for (let i = 0; i < b.p.length; i += 2) pts.push(new THREE.Vector2(b.p[i], b.p[i + 1]));
    for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(pts, [])) out.push({ owner: 'shell', mat: 'roof', a: [pts[i].x, y1, pts[i].y], b: [pts[k].x, y1, pts[k].y], c: [pts[j].x, y1, pts[j].y] });
  }
  return out;
}

const sub = (p, q) => [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
const cross = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
const dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
function plane(t) {
  if (t.n) return t;
  const n = cross(sub(t.b, t.a), sub(t.c, t.a)), l = Math.hypot(...n);
  t.area = l / 2;
  t.n = l ? n.map((x) => x / l) : [0, 0, 0];
  t.d = dot(t.n, t.a);
  return t;
}
// Overlap area of two coplanar triangles (Sutherland-Hodgman in the plane of the first).
function overlap(t, u) {
  const n = t.n, ax = Math.abs(n[0]) > 0.9 ? [0, 1, 0] : [1, 0, 0], e1 = cross(n, ax), l1 = Math.hypot(...e1), U = e1.map((x) => x / l1), V = cross(n, U);
  const p2 = (p) => [dot(p, U), dot(p, V)];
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

function coplanar(A, B) {
  const hits = new Map();
  const key = (t) => Math.round(t.d / PLANE);
  const byD = new Map();
  for (const u of B) { plane(u); if (u.area < 1e-4) continue; const k = key(u); (byD.get(k) || byD.set(k, []).get(k)).push(u); }
  for (const t of A) {
    plane(t);
    if (t.area < 1e-4) continue;
    for (const k of [key(t) - 1, key(t), key(t) + 1]) {
      for (const u of byD.get(k) || []) {
        const c = dot(t.n, u.n);
        if (c < 0.999 || Math.abs(dot(t.n, u.a) - t.d) > PLANE) continue;
        const a = overlap(t, u);
        if (a < 1e-3) continue;
        const h = t.owner + '/' + (t.mat || '-') + ' vs ' + u.owner + '/' + (u.mat || '-');
        const r = hits.get(h) || hits.set(h, { area: 0, at: null, y0: Infinity, y1: -Infinity }).get(h);
        r.area += a;
        r.at ||= [+t.a[0].toFixed(1), +t.a[1].toFixed(1), +t.a[2].toFixed(1)];
        r.y0 = Math.min(r.y0, t.a[1], t.b[1], t.c[1]);
        r.y1 = Math.max(r.y1, t.a[1], t.b[1], t.c[1]);
      }
    }
  }
  return [...hits].filter(([, r]) => r.area >= MIN_AREA).map(([k, r]) => ({ pair: k, area: +r.area.toFixed(2), at: r.at, y: [+r.y0.toFixed(1), +r.y1.toFixed(1)] }));
}

// How far a world point lies outside the footprint and the wings the interior joins (b.wings; 0 inside).
function outside(rec, x, z) {
  let d = Infinity;
  for (const r of [rec, ...(rec.src.wings || []).map((w) => physics.list.find((q) => q.src === w)).filter(Boolean)]) {
    if (physics.contains(r, x, z)) return 0;
    d = Math.min(d, physics.closest(r, x, z)[2]);
  }
  return Math.sqrt(d);
}
function corners(s) {
  if (s.k === 1) return [[s.x + s.r, s.z], [s.x - s.r, s.z], [s.x, s.z + s.r], [s.x, s.z - s.r]];
  const vx = -s.uz, vz = s.ux, out = [];
  for (const a of [-1, 1]) for (const c of [-1, 1]) out.push([s.x + s.ux * s.hx * a + vx * s.hz * c, s.z + s.uz * s.hx * a + vz * s.hz * c]);
  return out;
}
function intersects(s, q) {
  if (s.maxx <= q.minx || q.maxx <= s.minx || s.maxz <= q.minz || q.maxz <= s.minz) return false;
  return Math.min(s.y1, q.y1) - Math.max(s.y0, q.y0) > 0.1;
}

const landmarkTris = grid(triangles(marks, 'landmark'));
const frontTris = grid(triangles(fronts, 'storefront'));
const targets = [];
for (const rec of physics.list) {
  const e = interiors.entry(rec);
  const b = rec.src, landmark = special.skip(b) || near(landmarkTris, rec).some((t) => [t.a, t.b, t.c].some((p) => physics.contains(rec, p[0], p[2])));
  if (e || (landmark && b.n)) targets.push({ rec, e, landmark });
}
console.error(targets.length + ' buildings to audit');

// The walk test: a walker (radius 0.36, 1.7 m tall) pushes into every wall of the open building from outside, walks in
// through every door, and stands on the roof. Getting in other than by a door, failing to get in by one, or dropping
// through the roof is a flag.
const R = 0.36, TALL = 1.7;
function stepTo(pos, x, z) {
  const dx = x - pos.x, dz = z - pos.z, n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.08));
  for (let k = 0; k < n; k++) {
    pos.x += dx / n;
    pos.z += dz / n;
    pos.y = physics.groundAt(pos.x, pos.z, pos.y, heightAt(pos.x, pos.z) + GROUND);
    physics.resolve(pos, R, TALL);
  }
}
// The slide test: a runner hugs every wall of 4 m or more from outside, both ways, at sprint (6.5 m/s) and fun-mode sprint
// (14 m/s) speed, angled 15 degrees into the wall, stepped like main.js (60 fps, sub-steps of at most 0.3 m), for up to
// 1.5 s: to 1.5 m past a convex corner, or 1 m short of a concave one. It is stuck when it covers under 60% of that, and
// must never end up inside. Each stuck run is blamed on the collider that stops a step forward, else the last wall that
// pushed it. The same test runs before the interior opens (`closed`), so the two show what opening adds.
function slide(rec, st) {
  const doors = st?.doors || [], out = { runs: 0, stuck: 0, stuckAt: null, inside: 0 };
  const r = rec.src.p, n = r.length / 2;
  let area = 0;
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; area += r[i * 2] * r[j * 2 + 1] - r[j * 2] * r[i * 2 + 1]; }
  const nearDoor = (x, z) => doors.some((d) => Math.abs((x - d.x) * d.ex + (z - d.z) * d.ez) < d.w / 2 + 1 && Math.abs((x - d.x) * d.nx + (z - d.z) * d.nz) < 1.5);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, ax = r[i * 2], az = r[i * 2 + 1], len = Math.hypot(r[j * 2] - ax, r[j * 2 + 1] - az);
    if (len < 4) continue;
    const ux = (r[j * 2] - ax) / len, uz = (r[j * 2 + 1] - az) / len, nx = area > 0 ? uz : -uz, nz = area > 0 ? -ux : ux;
    for (const [v, sx] of [[6.5, 1], [14, 1], [6.5, -1], [14, -1]]) {
      const [x0, z0] = sx > 0 ? [ax + ux * 0.5, az + uz * 0.5] : [r[j * 2] - ux * 0.5, r[j * 2 + 1] - uz * 0.5];
      const pos = new THREE.Vector3(x0 + nx * 0.4, 0, z0 + nz * 0.4);
      if (physics.buildingAt(pos.x, pos.z) || physics.buildingAt(pos.x + nx * 0.6, pos.z + nz * 0.6)) continue;
      pos.y = physics.groundAt(pos.x, pos.z, heightAt(pos.x, pos.z) + GROUND + STEP, heightAt(pos.x, pos.z) + GROUND);
      if (pos.y > rec.top - STEP || pos.y + TALL <= rec.m) continue;
      const c = Math.cos(0.26), sn = Math.sin(0.26), vx = (ux * c - nx * sn) * v * sx, vz = (uz * c - nz * sn) * v * sx, dt = 1 / 60;
      // Past a convex corner the runner carries on for 2 m beyond it; a concave corner is a wall ahead, so it stops there.
      const k = sx > 0 ? (i + 2) % n : (i - 1 + n) % n, ov = sx > 0 ? j : i, ex = r[k * 2] - r[ov * 2], ez = r[k * 2 + 1] - r[ov * 2 + 1];
      const turn = (ux * ez - uz * ex) * sx * (area > 0 ? 1 : -1), convex = turn > 0;
      const sub = Math.min(8, Math.ceil((v * dt) / 0.3)), want = Math.min(convex ? len + 1.5 : len - 1, v * c * 1.5), along0 = (pos.x - ax) * ux + (pos.z - az) * uz;
      let t = 0, bad = false, door = false, last = null;
      out.runs++;
      while (t < 1.5) {
        for (let k = 0; k < sub; k++) {
          pos.x += (vx * dt) / sub;
          pos.z += (vz * dt) / sub;
          pos.y = physics.groundAt(pos.x, pos.z, pos.y, heightAt(pos.x, pos.z) + GROUND);
          const h = physics.resolve(pos, R, TALL);
          if (h) last = { ...h };
          if (nearDoor(pos.x, pos.z)) door = true;
          if (!door && physics.contains(rec, pos.x, pos.z)) bad = true;
        }
        t += dt;
        if (Math.abs((pos.x - ax) * ux + (pos.z - az) * uz - along0) >= want) break;
      }
      if (bad) out.inside++;
      const key = i + ':' + v + ':' + sx;
      const got = Math.abs((pos.x - ax) * ux + (pos.z - az) * uz - along0);
      if (got < want * 0.6) {
        out.stuck++;
        out.stuckAt ||= [+pos.x.toFixed(1), +pos.z.toFixed(1), v];
        const probe = pos.clone().add(new THREE.Vector3(vx * dt, 0, vz * dt)), hc = colliders.resolve(probe, R, TALL);
        const blocked = hc && ((probe.x - pos.x) * vx + (probe.z - pos.z) * vz) / v < v * dt * 0.5;
        const by = blocked ? 'collider ' + ([...colliders.groups].find(([, l]) => l.includes(hc.shape))?.[0] ?? 'f' + hc.shape?.f) : !last ? 'nothing' : last.b ? (last.b === rec ? 'this shell' : 'building ' + last.b.src.id) : 'collider ' + ([...colliders.groups].find(([, l]) => l.includes(last.shape))?.[0] ?? 'f' + last.shape?.f);
        (out.why ||= []).push({ key, at: [+pos.x.toFixed(1), +pos.z.toFixed(1)], v, got: +got.toFixed(1), want: +want.toFixed(1), corner: convex ? 'convex' : 'concave', by, ...(blocked ? { box: [hc.shape.k, +hc.shape.hx?.toFixed(2), +hc.shape.hz?.toFixed(2), +(hc.shape.y0 - pos.y).toFixed(2), +(hc.shape.y1 - pos.y).toFixed(2), +Math.sqrt(physics.closest(rec, hc.shape.x, hc.shape.z)[2]).toFixed(2), physics.contains(rec, hc.shape.x, hc.shape.z)] } : {}) });
      }
    }
  }
  return out;
}

function walk(rec, st) {
  const doors = st?.doors || [], out = { walls: 0, wallAt: null, doors: 0, doorsIn: 0, roof: 0, tried: 0 };
  const nearDoor = (x, z) => doors.some((d) => Math.abs((x - d.x) * d.ex + (z - d.z) * d.ez) < d.w / 2 + R + 0.3 && Math.abs((x - d.x) * d.nx + (z - d.z) * d.nz) < 1.5);
  const r = rec.src.p, n = r.length / 2;
  let area = 0;
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; area += r[i * 2] * r[j * 2 + 1] - r[j * 2] * r[i * 2 + 1]; }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, ax = r[i * 2], az = r[i * 2 + 1], len = Math.hypot(r[j * 2] - ax, r[j * 2 + 1] - az);
    if (len < 1.2) continue;
    const ux = (r[j * 2] - ax) / len, uz = (r[j * 2 + 1] - az) / len, nx = area > 0 ? uz : -uz, nz = area > 0 ? -ux : ux;
    for (let u = 0.6; u < len - 0.6; u += 1) {
      const x = ax + ux * u, z = az + uz * u;
      if (nearDoor(x, z) || physics.buildingAt(x + nx * 0.9, z + nz * 0.9)) continue;
      const pos = new THREE.Vector3(x + nx * 0.9, 0, z + nz * 0.9);
      pos.y = physics.groundAt(pos.x, pos.z, heightAt(pos.x, pos.z) + GROUND + STEP, heightAt(pos.x, pos.z) + GROUND);
      if (pos.y > rec.top - STEP || pos.y + TALL <= rec.m) continue;
      out.tried++;
      stepTo(pos, x - nx * 1.5, z - nz * 1.5);
      if (physics.contains(rec, pos.x, pos.z) && !nearDoor(pos.x, pos.z)) { out.walls++; out.wallAt ||= [+pos.x.toFixed(1), +pos.z.toFixed(1)]; }
    }
  }
  for (const d of doors) {
    const pos = new THREE.Vector3(d.x + d.nx * 1.6, 0, d.z + d.nz * 1.6);
    if (physics.buildingAt(pos.x, pos.z) || physics.buildingAt(d.x + d.nx * 0.6, d.z + d.nz * 0.6)) continue;
    out.doors++;
    pos.y = physics.groundAt(pos.x, pos.z, d.y + STEP, heightAt(pos.x, pos.z) + GROUND);
    stepTo(pos, d.x - d.nx * 2.5, d.z - d.nz * 2.5);
    if (physics.contains(rec, pos.x, pos.z)) out.doorsIn++;
    else (out.stuck ||= []).push({ door: [+d.x.toFixed(1), +d.y.toFixed(1), +d.z.toFixed(1)], at: [+pos.x.toFixed(1), +pos.y.toFixed(1), +pos.z.toFixed(1)] });
  }
  if (!rec.src.roof) {
    for (let k = 0; k < r.length; k += 2) {
      const x = r[k] * 0.8 + (rec.minx + rec.maxx) * 0.1, z = r[k + 1] * 0.8 + (rec.minz + rec.maxz) * 0.1;
      if (!physics.contains(rec, x, z) || physics.buildingAt(x, z) !== rec) continue;
      if (physics.groundAt(x, z, rec.top + 0.01, heightAt(x, z)) < rec.top - 0.05) out.roof++;
    }
  }
  return out;
}

const report = [], totals = {};
for (const { rec, e, landmark } of targets) {
  const b = rec.src, row = { id: b.id, name: b.n || (e ? e.name : 'Building'), at: [Math.round((rec.minx + rec.maxx) / 2), Math.round((rec.minz + rec.maxz) / 2)], layout: e ? e.type : null, landmark: !!landmark, shell: !special.skip(b), faces: [], poke: [], colliders: [] };
  const shell = row.shell ? shellOf(b).concat(nearShell(rec)) : [];
  const lm = near(landmarkTris, rec).filter((t) => [t.a, t.b, t.c].some((p) => outside(rec, p[0], p[2]) < 1));
  const sf = near(frontTris, rec);
  let inner = [];
  if (e) {
    const shut = slide(rec, null);
    for (const k of ['runs', 'stuck']) totals['closed ' + k] = (totals['closed ' + k] || 0) + shut[k];
    row.closedWhy = shut.why;
    interiors.openEntry(e, true);
    const st = interiors.open.get(rec);
    inner = triangles(st.group, 'interior', srcOf);
    const panes = new Set(['glass']);
    const pokes = new Map();
    for (const t of inner) {
      plane(t);
      const o = Math.max(...[t.a, t.b, t.c, [(t.a[0] + t.b[0] + t.c[0]) / 3, 0, (t.a[2] + t.b[2] + t.c[2]) / 3]].map((p) => outside(rec, p[0], p[2])));
      const over = Math.max(t.a[1], t.b[1], t.c[1]) - (rec.H - 0.02);
      if (over > 0 && !t.mat.startsWith('interiors.js')) {
        const p = pokes.get('roof') || pokes.set('roof', { src: 'through the roof', area: 0, out: 0, at: t.a.map((x) => +x.toFixed(1)) }).get('roof');
        p.area += t.area;
        p.out = Math.max(p.out, over);
      }
      if (o <= OUT || t.mat.startsWith('interiors.js')) continue;
      const p = pokes.get(t.mat) || pokes.set(t.mat, { src: t.mat, area: 0, out: 0, at: t.a.map((x) => +x.toFixed(1)) }).get(t.mat);
      p.area += t.area;
      p.out = Math.max(p.out, o);
    }
    for (const p of pokes.values()) if (p.area > MIN_AREA) row.poke.push({ ...p, area: +p.area.toFixed(2), out: +p.out.toFixed(2) });
    const own = colliders.groups.get(st.key) || [];
    for (const s of own) {
      if (st.room.free?.has(s)) continue;
      const o = Math.max(...corners(s).map(([x, z]) => outside(rec, x, z)));
      if (o > OUT) row.colliders.push({ kind: 'outside', out: +o.toFixed(2), at: [+s.x.toFixed(1), +s.y0.toFixed(1), +s.z.toFixed(1)], h: +(s.y1 - s.y0).toFixed(1) });
    }
    const others = [];
    colliders.query(rec.minx, rec.minz, rec.maxx, rec.maxz, (s) => { if (landmarkColliders.has(s) && physics.contains(rec, s.x, s.z)) others.push(s); });
    for (const s of others) if (own.some((q) => intersects(s, q))) row.colliders.push({ kind: 'doubles landmark', at: [+s.x.toFixed(1), +s.y0.toFixed(1), +s.z.toFixed(1)], h: +(s.y1 - s.y0).toFixed(1) });
    const w = walk(rec, st);
    if (w.walls) row.colliders.push({ kind: 'walked in', n: w.walls, of: w.tried, at: w.wallAt });
    if (w.doorsIn < w.doors) row.colliders.push({ kind: 'door blocked', n: w.doors - w.doorsIn, of: w.doors, at: w.stuck[0].door });
    if (w.roof) row.colliders.push({ kind: 'fell through roof', n: w.roof });
    row.walk = w;
    const sl = slide(rec, st);
    if (sl.stuck) row.colliders.push({ kind: 'stuck sliding along a wall', n: sl.stuck, of: sl.runs, at: sl.stuckAt });
    if (sl.inside) row.colliders.push({ kind: 'slid inside', n: sl.inside, of: sl.runs });
    row.slide = sl;
    for (const k of ['runs', 'stuck', 'inside']) totals['slide ' + k] = (totals['slide ' + k] || 0) + sl[k];
    for (const k of ['tried', 'walls', 'doors', 'doorsIn', 'roof']) totals['walk ' + k] = (totals['walk ' + k] || 0) + w[k];
    interiors.close(st);
  }
  const owners = [['shell', shell], ['landmark', lm], ['storefront', sf], ['interior', inner]];
  for (let i = 0; i < owners.length; i++) for (let j = i + 1; j < owners.length; j++) if (owners[i][1].length && owners[j][1].length) row.faces.push(...coplanar(owners[i][1], owners[j][1]));
  if (row.faces.length || row.poke.length || row.colliders.length) report.push(row);
}

const score = (r) => r.faces.reduce((s, f) => s + f.area, 0) + r.poke.reduce((s, p) => s + p.area, 0) + r.colliders.length;
report.sort((a, b) => score(b) - score(a));
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify(report, null, 1));
for (const r of report) {
  console.log('\n' + r.id + ' ' + r.name + ' @' + r.at.join(',') + (r.layout ? ' [' + r.layout + ']' : '') + (r.landmark ? ' landmark' : '') + (r.shell ? '' : ' (no shell)'));
  for (const f of r.faces) console.log('  coplanar ' + f.pair + ' ' + f.area + ' m2 at ' + f.at.join(',') + ' y ' + f.y.join('..'));
  for (const p of r.poke) console.log('  interior pokes out (' + p.src + ') ' + p.area + ' m2, up to ' + p.out + ' m, at ' + p.at.join(','));
  const out = r.colliders.filter((c) => c.kind === 'outside'), dup = r.colliders.filter((c) => c.kind === 'doubles landmark');
  for (const c of r.colliders.filter((c) => c.n)) console.log('  walk: ' + c.kind + ' ' + c.n + (c.of ? ' of ' + c.of : '') + (c.at ? ' at ' + c.at.join(',') : ''));
  if (out.length) console.log('  ' + out.length + ' colliders outside the footprint, worst ' + Math.max(...out.map((c) => c.out)) + ' m at ' + out.sort((a, b) => b.out - a.out)[0].at.join(','));
  if (dup.length) console.log('  ' + dup.length + ' landmark colliders doubled by the interior, e.g. at ' + dup[0].at.join(','));
}
console.log('\n' + report.length + ' of ' + targets.length + ' buildings flagged');
console.log('walk and slide totals: ' + JSON.stringify(totals));
if (args.includes('--fail') && report.length) process.exit(1);
