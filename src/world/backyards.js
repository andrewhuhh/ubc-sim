import * as THREE from 'three';
import { paintMaterial } from '../render/paint.js';
import { Acc, geometryFrom, TRIM_ATTRS } from '../buildings/buildkit.js';
import { QUALITY } from '../core/quality.js';
import { heightAt } from './terrain.js';
import { pointInRing } from './physics.js';
import { colliders, ARCH, POST } from './colliders.js';
import { isClear } from './clear.js';
import { addShrub } from './vegetation.js';

const CELL = 128;
const C = (h) => new THREE.Color(h);
const SHEDS = [['#8a6a4c', '#5b4636'], ['#9aa39a', '#4a4f4c'], ['#c9c2b1', '#6a5a4a'], ['#7c8f86', '#3f4a46']].map(([w, r]) => [C(w), C(r)]);
const WOOD = C('#8b6a48'), DARK = C('#232527'), SOIL = C('#3d2e22'), ROPE = C('#cbb88f');
const BLOOMS = ['#8a6a9a', '#b5574a', '#c9a23f', '#7a8f4a'];
const RIMS = [C('#2f6db0'), C('#3a8a4a'), C('#c8492f')], CHAIRS = [C('#e8e4da'), C('#2d2f31'), C('#7a5a3c')], SHADES = [C('#d9cfb8'), C('#2f5d7a'), C('#a5432f')];

const hash = (a, b, s = 0) => {
  const v = Math.sin(a * 127.1 + b * 311.7 + s * 74.7) * 43758.5453;
  return v - Math.floor(v);
};

function segDist(p, x, z) {
  let best = Infinity;
  for (let i = 0; i + 3 < p.length; i += 2) {
    const ax = p[i], az = p[i + 1], dx = p[i + 2] - ax, dz = p[i + 3] - az, l2 = dx * dx + dz * dz || 1e-9;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return best;
}

/** Local frame at (x, z): s runs along u, t along v (into the back yard), heights from the ground there. */
function frame(x, z, ux, uz, vx, vz) {
  const y = heightAt(x, z);
  return { x, z, y, at: (s, t, h) => [x + ux * s + vx * t, y + h, z + uz * s + vz * t], u: [ux, 0, uz], v: [vx, 0, vz] };
}

function box(A, F, s0, s1, t0, t1, h0, h1, c) {
  const P = F.at, u = F.u, v = F.v, neg = (n) => n.map((k) => -k);
  A.quad(P(s0, t0, h1), P(s1, t0, h1), P(s1, t1, h1), P(s0, t1, h1), [0, 1, 0], c);
  A.quad(P(s0, t0, h0), P(s1, t0, h0), P(s1, t0, h1), P(s0, t0, h1), neg(v), c);
  A.quad(P(s0, t1, h0), P(s1, t1, h0), P(s1, t1, h1), P(s0, t1, h1), v, c);
  A.quad(P(s0, t0, h0), P(s0, t1, h0), P(s0, t1, h1), P(s0, t0, h1), neg(u), c);
  A.quad(P(s1, t0, h0), P(s1, t1, h0), P(s1, t1, h1), P(s1, t0, h1), u, c);
}

function prism(A, F, cs, ct, r, h0, h1, c, n = 8, top = c) {
  const pt = (k, h) => F.at(cs + Math.cos((k / n) * Math.PI * 2) * r, ct + Math.sin((k / n) * Math.PI * 2) * r, h);
  for (let k = 0; k < n; k++) {
    const a = (k + 0.5) / n * Math.PI * 2, nx = F.u[0] * Math.cos(a) + F.v[0] * Math.sin(a), nz = F.u[2] * Math.cos(a) + F.v[2] * Math.sin(a);
    A.quad(pt(k, h0), pt(k + 1, h0), pt(k + 1, h1), pt(k, h1), [nx, 0, nz], c);
    if (top) A.tri(F.at(cs, ct, h1), pt(k, h1), pt(k + 1, h1), [0, 1, 0], top);
  }
}

function cone(A, F, cs, ct, r, h0, h1, c, n = 8) {
  const pt = (k) => F.at(cs + Math.cos((k / n) * Math.PI * 2) * r, ct + Math.sin((k / n) * Math.PI * 2) * r, h0);
  for (let k = 0; k < n; k++) A.tri(F.at(cs, ct, h1), pt(k), pt(k + 1), [0, 1, 0], c);
  for (let k = 0; k < n; k++) A.tri(F.at(cs, ct, h0 + 0.02), pt(k + 1), pt(k), [0, -1, 0], c.clone().multiplyScalar(0.7));
}

const ITEMS = {
  shed: {
    r: 1.7,
    draw(A, F, k) {
      const [wall, roof] = SHEDS[Math.floor(k * SHEDS.length)];
      box(A, F, -1.2, 1.2, -1, 1, 0, 2, wall);
      box(A, F, -0.45, 0.45, -1.02, -0.99, 0, 1.8, wall.clone().multiplyScalar(0.7));
      const P = F.at;
      for (const s of [-1.2, 1.2]) A.tri(P(s, -1, 2), P(s, 1, 2), P(s, 0, 2.7), s < 0 ? F.u.map((v) => -v) : F.u, wall);
      for (const t of [-1, 1]) {
        const n = [F.v[0] * t * 0.6, 0.8, F.v[2] * t * 0.6];
        A.quad(P(-1.35, t * 1.15, 1.92), P(1.35, t * 1.15, 1.92), P(1.35, 0, 2.75), P(-1.35, 0, 2.75), n, roof);
      }
    },
    solid: (F, grp) => [colliders.obb(F.x, F.z, F.u[0], F.u[2], 1.2, 1, F.y - 0.2, F.y + 2.7, ARCH, grp)],
  },
  trampoline: {
    r: 1.9,
    draw(A, F, k) {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        box(A, F, Math.cos(a) * 1.6 - 0.04, Math.cos(a) * 1.6 + 0.04, Math.sin(a) * 1.6 - 0.04, Math.sin(a) * 1.6 + 0.04, 0, 0.8, DARK);
      }
      prism(A, F, 0, 0, 1.75, 0.72, 0.85, RIMS[Math.floor(k * RIMS.length)], 12, null);
      prism(A, F, 0, 0, 1.5, 0.78, 0.8, DARK, 12);
    },
    solid: (F, grp) => [colliders.cyl(F.x, F.z, 1.75, F.y - 0.2, F.y + 0.85, ARCH, grp)],
  },
  swings: {
    r: 2.1,
    draw(A, F) {
      for (const s of [-1.7, 1.7]) for (const t of [-1, 1]) {
        const P = F.at, a = P(s - 0.05, t * 0.8, 0), b = P(s + 0.05, t * 0.8, 0), c = P(s + 0.05, 0, 2.2), d = P(s - 0.05, 0, 2.2);
        A.quad(a, b, c, d, F.v.map((v) => -v * t), WOOD);
        A.quad(P(s, t * 0.8 - 0.05, 0), P(s, t * 0.8 + 0.05, 0), P(s, 0.05, 2.2), P(s, -0.05, 2.2), F.u, WOOD);
      }
      box(A, F, -1.85, 1.85, -0.07, 0.07, 2.15, 2.3, WOOD);
      for (const s of [-0.75, 0.75]) {
        box(A, F, s - 0.25, s - 0.22, -0.02, 0.02, 0.45, 2.15, ROPE);
        box(A, F, s + 0.22, s + 0.25, -0.02, 0.02, 0.45, 2.15, ROPE);
        box(A, F, s - 0.27, s + 0.27, -0.12, 0.12, 0.42, 0.47, DARK);
      }
    },
    solid: (F, grp) => [-1.7, 1.7].flatMap((s) => [-0.8, 0.8].map((t) => {
      const [x, , z] = F.at(s, t, 0);
      return colliders.cyl(x, z, 0.08, F.y - 0.2, F.y + 1.5, POST, grp);
    })),
  },
  bed: {
    r: 1.3,
    draw(A, F, k) {
      box(A, F, -1.2, 1.2, -0.5, 0.5, -0.1, 0.35, WOOD);
      box(A, F, -1.12, 1.12, -0.42, 0.42, 0.35, 0.37, SOIL);
    },
    solid: (F, grp) => [colliders.obb(F.x, F.z, F.u[0], F.u[2], 1.2, 0.5, F.y - 0.2, F.y + 0.35, ARCH, grp)],
  },
  patio: {
    r: 1.5,
    draw(A, F, k) {
      prism(A, F, 0, 0, 0.55, 0.7, 0.74, CHAIRS[0].clone().multiplyScalar(0.95), 8);
      box(A, F, -0.04, 0.04, -0.04, 0.04, 0, 0.7, DARK);
      const chair = CHAIRS[Math.floor(k * CHAIRS.length)];
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + 0.4, cs = Math.cos(a) * 0.95, ct = Math.sin(a) * 0.95;
        box(A, F, cs - 0.22, cs + 0.22, ct - 0.22, ct + 0.22, 0.42, 0.46, chair);
        for (const [ds, dt] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) box(A, F, cs + ds - 0.02, cs + ds + 0.02, ct + dt - 0.02, ct + dt + 0.02, 0, 0.42, chair);
        const bs = Math.cos(a) * 1.16, bt = Math.sin(a) * 1.16;
        box(A, F, bs - 0.06, bs + 0.06, bt - 0.06, bt + 0.06, 0.42, 0.9, chair);
      }
      if (k > 0.4) {
        box(A, F, -0.025, 0.025, -0.025, 0.025, 0.74, 2.3, DARK);
        cone(A, F, 0, 0, 1.3, 1.95, 2.35, SHADES[Math.floor(((k - 0.4) / 0.6) * SHADES.length) % SHADES.length]);
      }
    },
    solid: (F, grp) => [colliders.cyl(F.x, F.z, 0.55, F.y - 0.2, F.y + 0.74, POST, grp)],
  },
  bbq: {
    r: 0.6,
    draw(A, F) {
      for (const [s, t] of [[-0.3, -0.2], [0.3, -0.2], [-0.3, 0.2], [0.3, 0.2]]) box(A, F, s - 0.025, s + 0.025, t - 0.025, t + 0.025, 0, 0.6, DARK);
      box(A, F, -0.55, 0.55, -0.3, 0.3, 0.55, 0.58, DARK);
      box(A, F, -0.32, 0.32, -0.25, 0.25, 0.58, 0.85, DARK);
      box(A, F, -0.3, 0.3, -0.22, 0.24, 0.85, 1.0, C('#3a3c3e'));
      box(A, F, -0.12, 0.12, -0.3, -0.25, 0.78, 0.82, C('#9a9c9e'));
    },
    solid: (F, grp) => [colliders.obb(F.x, F.z, F.u[0], F.u[2], 0.55, 0.3, F.y - 0.2, F.y + 1, POST, grp)],
  },
};

/**
 * Back-yard dressing for detached lots (data/lots.json via world/lotdata.js): sheds, trampolines, swing sets, raised
 * garden beds planted through world/vegetation.js's addShrub (so they turn with the seasons), patio sets with umbrellas and barbecues, behind the lot's yard split and clear of its fence lines,
 * gates, the path from each gate to the house, the driveway, trees and buildings. Seeded per lot, thinned by
 * QUALITY.decor. Meshes and collider groups are bucketed by 128 m cell; a cell's mesh is built the first time it comes
 * within the tree range and hidden beyond it.
 */
export function addBackyards({ data, lots, group }) {
  const T = 8, trees = new Map();
  for (const t of data.trees) {
    const k = Math.floor(t[0] / T) + ',' + Math.floor(t[1] / T);
    (trees.get(k) || trees.set(k, []).get(k)).push(t);
  }
  const nearTree = (x, z, r) => {
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const t of trees.get(Math.floor(x / T) + i + ',' + (Math.floor(z / T) + j)) || []) if (Math.hypot(t[0] - x, t[1] - z) < r + 0.8) return true;
    return false;
  };
  const cells = new Map(), cellOf = (x, z) => Math.floor(x / CELL) + ',' + Math.floor(z / CELL);
  const items = [];
  for (const lot of lots.list) {
    if (lot.zone !== 'detached' || !lot.split || !lot.b) continue;
    const id = lot.house, seed = (k) => hash(id, lot.ring[0], k);
    const [qx, qz, rx, rz] = lot.split, sl = Math.hypot(rx - qx, rz - qz) || 1, ux = (rx - qx) / sl, uz = (rz - qz) / sl;
    const side = (x, z) => ux * (z - qz) - uz * (x - qx);
    const kerb = lot.drive?.kerb || (lot.front ? [(lot.front[0] + lot.front[2]) / 2, (lot.front[1] + lot.front[3]) / 2] : null);
    if (!kerb) continue;
    const back = -Math.sign(side(kerb[0], kerb[1])) || 1, vx = -uz * back, vz = ux * back;
    const house = lot.b.p, paths = lot.gates.map((g) => {
      let best = Infinity, hx = g[0], hz = g[1];
      for (let i = 0; i < house.length; i += 2) {
        const d = Math.hypot(house[i] - g[0], house[i + 1] - g[1]);
        if (d < best) { best = d; hx = house[i]; hz = house[i + 1]; }
      }
      return [g[0], g[1], hx, hz];
    });
    const spots = [];
    const { minx, minz, maxx, maxz } = lot.box;
    const step = Math.max(1.5, Math.sqrt(((maxx - minx) * (maxz - minz)) / 160));
    for (let x = minx + step / 2; x <= maxx; x += step) for (let z = minz + step / 2; z <= maxz; z += step) {
      if (side(x, z) * back > 1.5 && pointInRing(lot.ring, x, z)) spots.push([x, z, segDist(house, x, z), Math.min(99, ...lot.fence.map((f) => segDist(f, x, z)))]);
    }
    if (!spots.length) continue;
    const placed = [];
    const edge = lot.ring.concat(lot.ring.slice(0, 2));
    const ok = (x, z, r) =>
      !placed.some((p) => Math.hypot(p.x - x, p.z - z) < p.r + r + 0.6) && !lot.gates.some((g) => Math.hypot(g[0] - x, g[1] - z) < r + 2.2) &&
      !paths.some((p) => segDist(p, x, z) < r + 1) && !lot.fence.some((f) => segDist(f, x, z) < r + 0.4) && segDist(edge, x, z) > r + 0.3 &&
      !(lot.drive && segDist(lot.drive.p, x, z) < lot.drive.w / 2 + r + 0.5) && !nearTree(x, z, r) && isClear(x, z, r);
    const pick = (kind, score) => {
      const r = ITEMS[kind].r, best = spots.filter((p) => p[3] > r + 0.4).map((p) => [score(...p), p[0], p[1]]).sort((a, b) => a[0] - b[0]).find((p) => ok(p[1], p[2], r));
      if (!best) return null;
      placed.push({ kind, x: best[1], z: best[2], r, k: seed(placed.length + 11) });
      return [best[1], best[2]];
    };
    const d = QUALITY.decor;
    let patio = null;
    if (seed(1) < 0.45 * d) pick('shed', (x, z, dh) => -dh);
    if (seed(2) < 0.6 * d) patio = pick('patio', (x, z, dh) => Math.abs(dh - 3));
    if (patio && seed(3) < 0.6) pick('bbq', (x, z, dh) => Math.abs(Math.hypot(x - patio[0], z - patio[1]) - 2.4) + dh * 0.2);
    if (seed(4) < 0.22 * d) pick('trampoline', (x, z, dh) => Math.abs(dh - 7) + seed(x * 3 + z));
    if (seed(5) < 0.15 * d) pick('swings', (x, z, dh) => Math.abs(dh - 8) + seed(x + z * 3));
    for (let i = 0; i < (seed(6) < 0.5 * d ? 1 + (seed(7) < 0.4 ? 1 : 0) : 0); i++) pick('bed', (x, z, dh, df) => df);
    for (const p of placed) items.push({ ...p, ux, uz, vx, vz, lot: id });
  }

  const mat = paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }));
  for (const it of items) {
    const key = cellOf(it.x, it.z);
    let c = cells.get(key);
    if (!c) {
      const [ix, iz] = key.split(',').map(Number);
      cells.set(key, (c = { grp: 'backyard:' + key, cx: (ix + 0.5) * CELL, cz: (iz + 0.5) * CELL, items: [], mesh: null }));
    }
    it.F = frame(it.x, it.z, it.ux, it.uz, it.vx, it.vz);
    c.items.push(it);
    ITEMS[it.kind].solid(it.F, c.grp);
    if (it.kind === 'bed') {
      for (let i = 0; i < 4; i++) {
        const [x, , z] = it.F.at(-0.8 + i * 0.53, (hash(it.k * 9, i) - 0.5) * 0.3, 0), pick = hash(it.k * 5, i);
        addShrub(x, z, { r: 0.24 + pick * 0.08, h: 0.62 + hash(i, it.k * 7) * 0.25, color: pick < 0.6 ? null : BLOOMS[Math.floor(hash(it.k, i * 3) * BLOOMS.length)] });
      }
    }
  }
  const range = QUALITY.treeFar + CELL * 0.7;
  let fx = Infinity, fz = Infinity;
  return {
    items,
    groups: [...cells.values()].map((c) => c.grp),
    materials: [mat],
    update(focus) {
      if (!focus || Math.abs(focus.x - fx) + Math.abs(focus.z - fz) < 8) return;
      fx = focus.x;
      fz = focus.z;
      for (const c of cells.values()) {
        const near = Math.abs(c.cx - fx) < range && Math.abs(c.cz - fz) < range;
        if (near && !c.mesh) {
          const acc = new Acc(TRIM_ATTRS);
          for (const it of c.items) ITEMS[it.kind].draw(acc, it.F, it.k);
          c.mesh = new THREE.Mesh(geometryFrom(TRIM_ATTRS, [acc.arrays()]), mat);
          c.mesh.castShadow = c.mesh.receiveShadow = true;
          c.mesh.name = 'backyards';
          group.add(c.mesh);
        }
        if (c.mesh) c.mesh.visible = near;
      }
    },
  };
}
