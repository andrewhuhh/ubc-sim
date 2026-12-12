import * as THREE from 'three';
import { paintMaterial } from '../render/paint.js';
import { Acc, geometryFrom, TRIM_ATTRS } from '../buildings/buildkit.js';
import { heightAt } from './terrain.js';
import { pointInRing } from './physics.js';
import { surveyed } from './survey.js';

const SAMPLE = 2;
const KERB = 0.15;
const WALK = 2.1;
const MIN_RUN = 8;
const TREE_GAP = 9;
const TILE = 512;
const SMALL = 450;

const hash = (x, z, s) => {
  const v = Math.sin(x * 12.9898 + z * 78.233 + s * 37.719) * 43758.5453;
  return v - Math.floor(v);
};

function grid(cell) {
  const m = new Map();
  return {
    add(x0, z0, x1, z1, v) {
      for (let i = Math.floor(x0 / cell); i <= Math.floor(x1 / cell); i++) for (let j = Math.floor(z0 / cell); j <= Math.floor(z1 / cell); j++) {
        const k = i * 65536 + j;
        if (!m.has(k)) m.set(k, []);
        m.get(k).push(v);
      }
    },
    at(x, z) { return m.get(Math.floor(x / cell) * 65536 + Math.floor(z / cell)) || []; },
  };
}

function segDist(x, z, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1e-9;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
  return Math.hypot(x - ax - t * dx, z - az - t * dz);
}

function area(p) {
  let a = 0;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) a += p[j] * p[i + 1] - p[i] * p[j + 1];
  return Math.abs(a / 2);
}

/**
 * Residential streets: a road counts as suburban when small buildings line it and no big ones do. Each side gets a kerb,
 * a grass boulevard with street trees and a sidewalk, unless an OSM footway already runs there; the sidewalk breaks at
 * crossing roads, buildings, water and parking, and paves over driveways. Sidewalks join data.roads as paths (marked
 * `side`, with `ends`: the street's centreline beside each end, which the navgraph links so walkers can cross), street trees join data.trees for plantCampus to give species, and the kerbs come back as one mesh per tile.
 * Call before the ground is drawn and before initClearance.
 */
export function planStreets(data) {
  const blds = grid(40), roads = grid(30), blocks = grid(60);
  for (const b of data.buildings) {
    const xs = b.p.filter((_, i) => i % 2 === 0), zs = b.p.filter((_, i) => i % 2 === 1);
    const rec = { p: b.p, x: xs.reduce((s, v) => s + v, 0) / xs.length, z: zs.reduce((s, v) => s + v, 0) / zs.length, small: area(b.p) < SMALL && b.H < 12, big: area(b.p) > 1500, minx: Math.min(...xs), minz: Math.min(...zs), maxx: Math.max(...xs), maxz: Math.max(...zs) };
    blds.add(rec.minx, rec.minz, rec.maxx, rec.maxz, rec);
  }
  for (const r of data.roads) {
    for (let i = 0; i + 3 < r.p.length; i += 2) {
      const s = { ax: r.p[i], az: r.p[i + 1], bx: r.p[i + 2], bz: r.p[i + 3], hw: r.w / 2, r };
      roads.add(Math.min(s.ax, s.bx) - 6, Math.min(s.az, s.bz) - 6, Math.max(s.ax, s.bx) + 6, Math.max(s.az, s.bz) + 6, s);
    }
  }
  for (const a of data.areas) {
    if (!['water', 'pool', 'parking', 'plaza', 'pitch', 'track'].includes(a.t)) continue;
    const xs = a.p.filter((_, i) => i % 2 === 0), zs = a.p.filter((_, i) => i % 2 === 1);
    blocks.add(Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs), a);
  }
  const inBuilding = (x, z, m) => blds.at(x, z).some((b) => x > b.minx - m && x < b.maxx + m && z > b.minz - m && z < b.maxz + m && (pointInRing(b.p, x, z) || m > 0));
  const blocked = (x, z) => blocks.at(x, z).some((a) => pointInRing(a.p, x, z));

  const suburban = (r) => {
    if (r.t !== 'road' || (r.cw || r.w) < 6 || (r.cw || r.w) > 8) return false;
    let len = 0, small = 0, big = 0;
    const seen = new Set();
    for (let i = 0; i + 3 < r.p.length; i += 2) {
      len += Math.hypot(r.p[i + 2] - r.p[i], r.p[i + 3] - r.p[i + 1]);
      for (let t = 0; t <= 1; t += 0.25) {
        const x = r.p[i] + (r.p[i + 2] - r.p[i]) * t, z = r.p[i + 1] + (r.p[i + 3] - r.p[i + 1]) * t;
        for (const b of [...blds.at(x - 30, z - 30), ...blds.at(x + 30, z + 30), ...blds.at(x, z)]) {
          if (seen.has(b) || Math.hypot(b.x - x, b.z - z) > 35) continue;
          seen.add(b);
          if (b.small) small++;
          if (b.big) big++;
        }
      }
    }
    return len > 20 && small >= Math.max(3, len / 120) && big <= small / 6;
  };

  const kerbs = new Map(), walks = [], trees = [];
  const kerbAcc = (x, z) => {
    const k = Math.floor(x / TILE) + ',' + Math.floor(z / TILE);
    if (!kerbs.has(k)) kerbs.set(k, new Acc(TRIM_ATTRS));
    return kerbs.get(k);
  };
  const concrete = new THREE.Color('#c9c5bb');
  for (const r of data.roads) {
    if (!suburban(r)) continue;
    const pts = [];
    for (let i = 0; i + 3 < r.p.length; i += 2) {
      const ax = r.p[i], az = r.p[i + 1], dx = r.p[i + 2] - ax, dz = r.p[i + 3] - az, len = Math.hypot(dx, dz);
      if (len < 0.1) continue;
      for (let u = 0; u < len; u += SAMPLE) pts.push([ax + (dx * u) / len, az + (dz * u) / len, dx / len, dz / len]);
    }
    const end = r.p.length - 2;
    if (pts.length) pts.push([r.p[end], r.p[end + 1], pts[pts.length - 1][2], pts[pts.length - 1][3]]);
    const verge = 1.4 + hash(r.p[0], r.p[1], 3) * 1.2;
    for (const side of [-1, 1]) {
      const at = (p, d) => [p[0] - p[3] * d * side, p[1] + p[2] * d * side];
      const off = r.w / 2 + KERB + verge + WALK / 2;
      const cross = (p) => {
        const [x, z] = at(p, off), [kx, kz] = at(p, r.w / 2 + KERB / 2);
        for (const s of roads.at(x, z)) {
          if (s.r === r) continue;
          const d = segDist(x, z, s.ax, s.az, s.bx, s.bz);
          if (s.r.t === 'road' && (s.r.cw || s.r.w) >= 5 && (d < s.hw + 2 || segDist(kx, kz, s.ax, s.az, s.bx, s.bz) < s.hw + 1)) return 'road';
          if (s.r.t !== 'road' && d < s.hw + 1.2 && s.r.side == null) return 'path';
        }
        return null;
      };
      const ok = pts.map((p) => {
        const [x, z] = at(p, off), c = cross(p);
        return c ? c : inBuilding(x, z, 0) || blocked(x, z) ? 'stop' : null;
      });
      const plant = (run) => {
        for (let u = (hash(run[0][0], run[0][1], side) * TREE_GAP) / SAMPLE; u < run.length; u += (TREE_GAP + hash(u, side, 7) * 2) / SAMPLE) {
          const p = run[Math.floor(u)], [x, z] = at(p, r.w / 2 + KERB + verge / 2);
          if (surveyed(data, x, z) || inBuilding(x, z, 1.5) || blocked(x, z) || cross(p)) continue;
          if (roads.at(x, z).some((s) => s.r !== r && segDist(x, z, s.ax, s.az, s.bx, s.bz) < s.hw + (s.r.t === 'road' ? 2.5 : 1))) continue;
          trees.push([Math.round(x * 10) / 10, Math.round(z * 10) / 10, 0.75 + hash(x, z, 5) * 0.35, 0]);
        }
      };
      if (ok.filter((v) => v === 'path').length > ok.length * 0.4) {
        plant(pts);
        continue;
      }
      let run = [];
      const flush = () => {
        if (run.length * SAMPLE >= MIN_RUN) {
          const line = run.filter((p, i) => i === 0 || i === run.length - 1 || i % 5 === 0 || p[2] * run[i - 1][2] + p[3] * run[i - 1][3] < 0.9995);
          walks.push({ t: 'path', w: WALK, p: line.flatMap((p) => at(p, off).map((v) => Math.round(v * 10) / 10)), side: 1, ends: [run[0], run[run.length - 1]].map((p) => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10]) });
          const acc = kerbAcc(run[0][0], run[0][1]);
          for (let i = 0; i + 1 < line.length; i++) {
            const a = line[i], b = line[i + 1], [ax0, az0] = at(a, r.w / 2), [ax1, az1] = at(a, r.w / 2 + KERB), [bx0, bz0] = at(b, r.w / 2), [bx1, bz1] = at(b, r.w / 2 + KERB);
            const ya = heightAt(a[0], a[1]), yb = heightAt(b[0], b[1]);
            acc.quad([ax0, ya + 0.2, az0], [bx0, yb + 0.2, bz0], [bx1, yb + 0.2, bz1], [ax1, ya + 0.2, az1], [0, 1, 0], concrete);
            acc.quad([ax0, ya + 0.02, az0], [bx0, yb + 0.02, bz0], [bx0, yb + 0.2, bz0], [ax0, ya + 0.2, az0], [b[3] * side, 0, -b[2] * side], concrete);
          }
          plant(run);
        }
        run = [];
      };
      pts.forEach((p, i) => (ok[i] === 'road' || ok[i] === 'stop' || ok[i] === 'path' ? flush() : run.push(p)));
      flush();
    }
  }
  data.roads.push(...walks);
  data.trees.push(...trees);
  const mat = paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }));
  const meshes = [...kerbs.values()].map((acc) => {
    const m = new THREE.Mesh(geometryFrom(TRIM_ATTRS, [acc.arrays()]), mat);
    m.receiveShadow = true;
    return m;
  });
  return { meshes, walks: walks.length, trees: trees.length };
}
