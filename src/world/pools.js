import * as THREE from 'three';
import { paintMaterial } from '../render/paint.js';
import { poolWater, POOL_TEX_W } from '../render/water.js';
import { Acc, rng, toRing, offsetRing, geometryFrom, TRIM_ATTRS } from '../buildings/buildkit.js';
import { heightAt } from './terrain.js';
import { pointInRing, STEP } from './physics.js';

const COPING = 0.32;
const LIP = 0.1;
const CELL = 1024;
const GRID = 48;
const DECKS = {
  wood: { tones: ['#a0805e', '#94744f', '#ab8b69'], plank: 0.16, skirt: '#6e5640' },
  concrete: { tones: ['#cfc9bd', '#c8c2b5'], plank: 1.2, skirt: '#aaa497' },
  pavers: { tones: ['#c9b297', '#bba387', '#d3bea4'], plank: 0.4, skirt: '#9d8a74' },
};
const FLOORS = ['#e4f1f2', '#d4ecf3', '#c7e2ee', '#dfe7ea', '#9fb3bf'];
const CUSHIONS = ['#f3efe6', '#1f3d5c', '#2f8c8c', '#e07a3f', '#c7d6dd'];
const CANOPIES = [['#f4f1ea', '#f4f1ea'], ['#1f3d5c', '#f4f1ea'], ['#c8452f', '#f4f1ea'], ['#2f7a6a', '#2f7a6a'], ['#e9c46a', '#f4f1ea']];
const C = (hex) => new THREE.Color(hex);

// A quad lit from the side its winding faces.
function quad(acc, a, b, c, d, col) {
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
  const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1;
  acc.quad(a, b, c, d, [n[0] / l, n[1] / l, n[2] / l], col);
}

// A box from its centre, three unit axes and the half sizes along them (no bottom face).
function obox(acc, c, ax, ay, az, hx, hy, hz, col) {
  const P = ([sx, sy, sz]) => [0, 1, 2].map((k) => c[k] + ax[k] * sx * hx + ay[k] * sy * hy + az[k] * sz * hz);
  const neg = (v) => v.map((x) => -x);
  const faces = [
    [ay, [[-1, 1, -1], [1, 1, -1], [1, 1, 1], [-1, 1, 1]]],
    [ax, [[1, -1, -1], [1, 1, -1], [1, 1, 1], [1, -1, 1]]],
    [neg(ax), [[-1, -1, -1], [-1, 1, -1], [-1, 1, 1], [-1, -1, 1]]],
    [az, [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]]],
    [neg(az), [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1]]],
  ];
  for (const [n, q] of faces) acc.quad(...q.map(P), n, col);
}

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };

function bar(acc, p, q, r, col) {
  const ay = unit([q[0] - p[0], q[1] - p[1], q[2] - p[2]]), az = unit(cross(Math.abs(ay[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], ay)), ax = cross(ay, az);
  obox(acc, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2], ax, ay, az, r, Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) / 2, r, col);
}

// A sun lounger with its head toward +(ux, uz).
function lounger(acc, x, z, ux, uz, y, frame, cushion) {
  const ax = [ux, 0, uz], ay = [0, 1, 0], az = [-uz, 0, ux], at = (s, t, h) => [x + ux * s - uz * t, y + h, z + uz * s + ux * t];
  obox(acc, at(-0.2, 0, 0.3), ax, ay, az, 0.72, 0.035, 0.3, frame);
  obox(acc, at(-0.2, 0, 0.365), ax, ay, az, 0.68, 0.03, 0.27, cushion);
  for (const s of [-0.85, 0.45]) for (const t of [-0.26, 0.26]) obox(acc, at(s, t, 0.14), ax, ay, az, 0.03, 0.14, 0.03, frame);
  const tilt = 0.75, bx = [ux * Math.cos(tilt), Math.sin(tilt), uz * Math.cos(tilt)], by = [-ux * Math.sin(tilt), Math.cos(tilt), -uz * Math.sin(tilt)];
  obox(acc, at(0.52 + 0.3 * Math.cos(tilt), 0, 0.33 + 0.3 * Math.sin(tilt)), bx, by, az, 0.33, 0.05, 0.28, cushion);
}

function umbrella(acc, x, z, y, [ca, cb], pole) {
  bar(acc, [x, y, z], [x, y + 2.45, z], 0.025, pole);
  obox(acc, [x, y + 0.04, z], [1, 0, 0], [0, 1, 0], [0, 0, 1], 0.22, 0.04, 0.22, pole);
  const R = 1.3, rim = y + 2.05, apex = [x, y + 2.42, z];
  for (let k = 0; k < 8; k++) {
    const a0 = (k / 8) * Math.PI * 2, a1 = ((k + 1) / 8) * Math.PI * 2, col = C(k % 2 ? cb : ca);
    const p = [x + Math.cos(a0) * R, rim, z + Math.sin(a0) * R], q = [x + Math.cos(a1) * R, rim, z + Math.sin(a1) * R];
    let n = unit(cross([p[0] - apex[0], p[1] - apex[1], p[2] - apex[2]], [q[0] - apex[0], q[1] - apex[1], q[2] - apex[2]]));
    if (n[1] < 0) n = n.map((v) => -v);
    acc.tri(apex, p, q, n, col);
    acc.tri([apex[0], apex[1] - 0.03, apex[2]], [p[0], p[1] - 0.03, p[2]], [q[0], q[1] - 0.03, q[2]], n.map((v) => -v), col.clone().multiplyScalar(0.7));
  }
}

/**
 * Outdoor `pool` areas become in-ground pools: a flat water surface whose shader draws the tiled basin (render/water.js
 * `poolWater`), a raised coping, a wood, concrete or paver deck with a skirt down to the terrain, a ladder, and often
 * loungers and an umbrella. Each deck joins data.areas as paved ground, so grass, trees, footsteps and the map treat it
 * as a patio. Returns the handled areas (world.js skips their flat fill), a physics extra that stands the
 * walker on the deck, and `setGlow` for the underwater lights at night.
 */
export function addPools(data, group) {
  const buildings = data.buildings.map((b) => {
    const xs = b.p.filter((_, i) => i % 2 === 0), zs = b.p.filter((_, i) => i % 2 === 1);
    return { p: b.p, minx: Math.min(...xs), minz: Math.min(...zs), maxx: Math.max(...xs), maxz: Math.max(...zs) };
  });
  const indoors = (x, z) => buildings.some((b) => x >= b.minx && x <= b.maxx && z >= b.minz && z <= b.maxz && pointInRing(b.p, x, z));
  const handled = new Set(), grid = new Map(), cells = new Map(), rows = [];
  const cellOf = (x, z) => {
    const key = Math.floor(x / CELL) + ',' + Math.floor(z / CELL);
    if (!cells.has(key)) cells.set(key, { deck: new Acc(TRIM_ATTRS), water: { p: [], n: [], pool: [] } });
    return cells.get(key);
  };

  const decks = [];
  for (const a of data.areas) {
    if (a.t !== 'pool' || a.h?.length) continue;
    const ring = toRing(a.p), n = ring.length;
    if (n < 3 || n > 29) continue;
    const cx = ring.reduce((s, p) => s + p[0], 0) / n, cz = ring.reduce((s, p) => s + p[1], 0) / n;
    if (indoors(cx, cz)) continue;
    const r = rng(Math.floor(cx * 7.31 + cz * 13.7) ^ 0x5f3759df);
    const style = r() < 0.4 ? 'concrete' : r() < 0.55 ? 'wood' : 'pavers', D = DECKS[style];
    const deckW = 1.2 + r() * 1.1;
    const cope = offsetRing(ring, COPING), deck = offsetRing(ring, COPING + deckW);
    let hmax = heightAt(cx, cz);
    for (const p of [...ring, ...cope, ...deck]) hmax = Math.max(hmax, heightAt(p[0], p[1]));
    const top = hmax + 0.18, water = top - LIP, deckY = top - 0.03;
    handled.add(a);
    const cell = cellOf(cx, cz), acc = cell.deck;

    const lip = C('#3f7fa6'), stone = C(style === 'wood' ? '#e2ddd2' : '#ebe6db'), skirt = C(D.skirt);
    const strips = Math.max(1, Math.round(deckW / D.plank));
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, p = ring[i], q = ring[j], ci = cope[i], cj = cope[j], di = deck[i], dj = deck[j];
      quad(acc, [p[0], water - 0.05, p[1]], [q[0], water - 0.05, q[1]], [q[0], top, q[1]], [p[0], top, p[1]], lip);
      quad(acc, [p[0], top, p[1]], [q[0], top, q[1]], [cj[0], top, cj[1]], [ci[0], top, ci[1]], stone);
      quad(acc, [cj[0], deckY, cj[1]], [ci[0], deckY, ci[1]], [ci[0], top, ci[1]], [cj[0], top, cj[1]], stone);
      const L = (A, B, t) => [A[0] + (B[0] - A[0]) * t, deckY, A[1] + (B[1] - A[1]) * t];
      for (let k = 0; k < strips; k++) {
        const col = C(D.tones[(k + i) % D.tones.length]).multiplyScalar(0.96 + 0.08 * r());
        quad(acc, L(ci, di, k / strips), L(cj, dj, k / strips), L(cj, dj, (k + 1) / strips), L(ci, di, (k + 1) / strips), col);
      }
      quad(acc, [dj[0], heightAt(dj[0], dj[1]) - 0.15, dj[1]], [di[0], heightAt(di[0], di[1]) - 0.15, di[1]], [di[0], deckY, di[1]], [dj[0], deckY, dj[1]], skirt);
    }

    const edges = ring.map((p, i) => {
      const q = ring[(i + 1) % n], len = Math.hypot(q[0] - p[0], q[1] - p[1]);
      return { i, p, len, ux: (q[0] - p[0]) / len, uz: (q[1] - p[1]) / len };
    });
    const longest = edges.reduce((b, e) => (e.len > b.len ? e : b));
    const options = edges.filter((e) => e.len >= 2.4 && e !== longest);
    const le = options.length ? options[Math.floor(r() * options.length)] : longest;
    const steel = C('#c9cfd4'), along = le.len * (0.2 + 0.1 * r());
    for (const off of [-0.27, 0.27]) {
      const at = (d, y) => [le.p[0] + le.ux * (along + off) + le.uz * d, y, le.p[1] + le.uz * (along + off) - le.ux * d];
      bar(acc, at(COPING + 0.28, deckY), at(COPING + 0.28, top + 0.62), 0.022, steel);
      bar(acc, at(COPING + 0.28, top + 0.62), at(0.05, top + 0.78), 0.022, steel);
      bar(acc, at(0.05, top + 0.78), at(-0.22, top + 0.5), 0.022, steel);
      bar(acc, at(-0.22, top + 0.5), at(-0.22, water - 0.1), 0.022, steel);
    }

    if (deckW >= 1.5 && longest.len >= 3 && r() < 0.8) {
      const across = deckW >= 2.05, count = Math.min(Math.floor(longest.len / (across ? 1.0 : 2.1)), 1 + Math.floor(r() * 3));
      const frame = C(r() < 0.5 ? '#f1efe9' : '#8a6142'), cushion = C(CUSHIONS[Math.floor(r() * CUSHIONS.length)]);
      const ox = longest.uz, oz = -longest.ux, mid = COPING + deckW / 2, gap = across ? 0.95 : 2.05;
      const s0 = longest.len / 2 - ((count - 1) * gap) / 2, spot = (s, d) => [longest.p[0] + longest.ux * s + ox * d, longest.p[1] + longest.uz * s + oz * d];
      for (let k = 0; k < count; k++) {
        const [x, z] = spot(s0 + k * gap, mid);
        if (across) lounger(acc, x, z, ox, oz, deckY, frame, cushion);
        else lounger(acc, x, z, longest.ux, longest.uz, deckY, frame, cushion);
      }
      if (count && r() < 0.65) {
        const [x, z] = spot(s0 + count * gap - (across ? 0.2 : 0.6), mid + 0.2);
        umbrella(acc, x, z, deckY, CANOPIES[Math.floor(r() * CANOPIES.length)], steel);
      }
    }

    const tex = new Float32Array(POOL_TEX_W * 4);
    let floor = [1.35, 0, 0];
    if (longest.len >= 7) {
      const proj = ring.map((p) => p[0] * longest.ux + p[1] * longest.uz), s0 = Math.min(...proj), s1 = Math.max(...proj), deep = 1.6 + r() * 0.7;
      const g = ((deep - 1.05) / (s1 - s0)) * (r() < 0.5 ? 1 : -1), base = (g > 0 ? 1.05 : deep) - g * s0;
      floor = [base, g * longest.ux, g * longest.uz];
    }
    tex.set([n, ...floor], 0);
    ring.forEach((p, i) => tex.set([p[0], p[1], 0, 0], (i + 1) * 4));
    const lamp = edges[(le.i + Math.floor(n / 2)) % n];
    tex.set([lamp.p[0] + lamp.ux * lamp.len / 2 - lamp.uz * 0.05, water - 0.6, lamp.p[1] + lamp.uz * lamp.len / 2 + lamp.ux * 0.05, r() < 0.6 ? 1 : 0], 30 * 4);
    tex.set([...C(FLOORS[r() < 0.08 ? 4 : Math.floor(r() * 4)]).toArray(), 0], 31 * 4);
    const row = rows.push(tex) - 1;
    const W = cell.water, base = W.p.length / 3;
    for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(ring.map((p) => new THREE.Vector2(p[0], p[1])), [])) {
      const up = (ring[j][1] - ring[i][1]) * (ring[k][0] - ring[i][0]) - (ring[j][0] - ring[i][0]) * (ring[k][1] - ring[i][1]) > 0;
      W.n.push(base + i, base + (up ? j : k), base + (up ? k : j));
    }
    for (const p of ring) { W.p.push(p[0], water, p[1]); W.pool.push(row); }

    decks.push({ t: 'plaza', p: deck.flat(), h: [ring.flat()] });
    const rec = { flat: deck.flat(), wet: ring.flat(), top: deckY, minx: Infinity, minz: Infinity, maxx: -Infinity, maxz: -Infinity };
    for (const p of deck) { rec.minx = Math.min(rec.minx, p[0]); rec.maxx = Math.max(rec.maxx, p[0]); rec.minz = Math.min(rec.minz, p[1]); rec.maxz = Math.max(rec.maxz, p[1]); }
    for (let gx = Math.floor(rec.minx / GRID); gx <= Math.floor(rec.maxx / GRID); gx++) {
      for (let gz = Math.floor(rec.minz / GRID); gz <= Math.floor(rec.maxz / GRID); gz++) {
        const key = gx + ',' + gz;
        if (!grid.has(key)) grid.set(key, []);
        grid.get(key).push(rec);
      }
    }
  }

  data.areas.push(...decks);
  const texData = new Float32Array(POOL_TEX_W * 4 * Math.max(1, rows.length));
  rows.forEach((t, i) => texData.set(t, i * POOL_TEX_W * 4));
  const tex = new THREE.DataTexture(texData, POOL_TEX_W, Math.max(1, rows.length), THREE.RGBAFormat, THREE.FloatType);
  tex.magFilter = tex.minFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  const { mat: waterMat, night } = poolWater(tex);
  const deckMat = paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }));
  deckMat.userData.plain = true;
  for (const { deck, water } of cells.values()) {
    const dm = new THREE.Mesh(geometryFrom(TRIM_ATTRS, [deck.arrays()]), deckMat);
    dm.castShadow = dm.receiveShadow = true;
    group.add(dm);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(water.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(water.p.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    g.setAttribute('aPool', new THREE.Float32BufferAttribute(water.pool, 1));
    g.setIndex(water.n);
    g.computeBoundingSphere();
    const wm = new THREE.Mesh(g, waterMat);
    wm.receiveShadow = true;
    group.add(wm);
  }

  return {
    handled,
    materials: [deckMat, waterMat],
    setGlow(v) { night.value = v; },
    physics: {
      groundAt(x, z, y, h) {
        const list = grid.get(Math.floor(x / GRID) + ',' + Math.floor(z / GRID));
        if (!list) return h;
        for (const p of list) {
          if (x < p.minx || x > p.maxx || z < p.minz || z > p.maxz || p.top > y + STEP || p.top <= h) continue;
          if (pointInRing(p.flat, x, z) && !pointInRing(p.wet, x, z)) h = p.top;
        }
        return h;
      },
      resolve() { return null; },
      blocked() { return false; },
    },
  };
}
