import * as THREE from 'three';
import { heightAt } from './terrain.js';
import { isClear, nearestPath, reserve } from './clear.js';
import { colliders, ARCH, POST } from './colliders.js';
import { pointInRing } from './physics.js';
import { bake } from './furniture.js';
import { addShrub } from './vegetation.js';

const CORE = [-1150, -1300, 250, 200];
const MIN_AREA = 700;
const TILE = 512;
const GROUP = 'plazas';
const CONCRETE = new THREE.Color('#c9c4b9'), CAP = new THREE.Color('#d9d4ca'), SOIL = new THREE.Color('#4f3d2f'), WOOD = new THREE.Color('#9a6a44');
const IRON = new THREE.Color('#2f3437'), TABLE = new THREE.Color('#3b4a55');

const inCore = (x, z) => x > CORE[0] && x < CORE[2] && z > CORE[1] && z < CORE[3];
const segDist = (x, z, ax, az, bx, bz) => {
  const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - ax - dx * t, z - az - dz * t);
};
const edgeDist = (p, x, z) => {
  let d = Infinity;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) d = Math.min(d, segDist(x, z, p[j], p[j + 1], p[i], p[i + 1]));
  return d;
};
const hash = (x, z, k) => {
  const s = Math.sin(x * 12.9898 + z * 78.233 + k * 37.719) * 43758.5453;
  return s - Math.floor(s);
};

function shape(a) {
  const p = a.p;
  let area = 0, best = 0, ux = 1, uz = 0, cx = 0, cz = 0;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    area += p[j] * p[i + 1] - p[i] * p[j + 1];
    const dx = p[i] - p[j], dz = p[i + 1] - p[j + 1], l = Math.hypot(dx, dz);
    if (l > best) { best = l; ux = dx / l; uz = dz / l; }
  }
  for (let i = 0; i < p.length; i += 2) { cx += p[i]; cz += p[i + 1]; }
  cx /= p.length / 2;
  cz /= p.length / 2;
  let s0 = Infinity, s1 = -Infinity, t0 = Infinity, t1 = -Infinity;
  for (let i = 0; i < p.length; i += 2) {
    const dx = p[i] - cx, dz = p[i + 1] - cz, s = dx * ux + dz * uz, t = -dx * uz + dz * ux;
    s0 = Math.min(s0, s); s1 = Math.max(s1, s); t0 = Math.min(t0, t); t1 = Math.max(t1, t);
  }
  return { a, area: Math.abs(area) / 2, ux, uz, cx, cz, s0, s1, t0, t1, at: (s, t) => [cx + ux * s - uz * t, cz + uz * s + ux * t] };
}

/**
 * Plaza dressing for the big paved squares of the campus core: concrete planters with shrubs and a timber seat
 * ledge, and café tables along the Nest's west front.
 */
export function addPlazas({ data, group, paint }) {
  const plazas = data.areas.filter((a) => a.t === 'plaza' && !a.h).map(shape).filter((s) => s.area >= MIN_AREA && inCore(s.cx, s.cz));
  if (!plazas.length) return { objects: [], reserves: [], colliders: GROUP };
  const trees = data.trees;
  const treeFree = (x, z, r) => !trees.some((t) => Math.abs(t[0] - x) < r && Math.abs(t[1] - z) < r && Math.hypot(t[0] - x, t[1] - z) < r);
  const fountains = data.pois.filter((p) => p.t === 'fountain');
  const own = { objects: [], reserves: [], colliders: GROUP };
  const tiles = new Map();
  const partsAt = (x, z) => {
    const k = Math.floor(x / TILE) + '_' + Math.floor(z / TILE);
    if (!tiles.has(k)) tiles.set(k, []);
    return tiles.get(k);
  };
  const m4 = (x, y, z, a) => new THREE.Matrix4().makeRotationY(a).setPosition(x, y, z);

  for (const P of plazas) {
    const { a, ux, uz, s0, s1, t0, t1, at } = P;
    const want = Math.max(1, Math.min(8, Math.round(P.area / 600)));
    const yaw = Math.atan2(ux, uz);
    const placed = [];
    for (let s = s0 + 4; s < s1 - 4 && placed.length < want * 3; s += 7) {
      for (let t = t0 + 4; t < t1 - 4; t += 7) {
        const [x, z] = at(s, t);
        const e = edgeDist(a.p, x, z);
        if (!pointInRing(a.p, x, z) || e < 3 || e > 11) continue;
        if (!isClear(x, z, 2.6, a) || !treeFree(x, z, 3) || fountains.some((f) => Math.hypot(f.x - x, f.z - z) < 12)) continue;
        placed.push({ x, z, e });
      }
    }
    const keep = [];
    placed.sort((p, q) => hash(p.x, p.z, 1) - hash(q.x, q.z, 1));
    for (const p of placed) {
      if (keep.length >= want || keep.some((k) => Math.hypot(k.x - p.x, k.z - p.z) < 14)) continue;
      keep.push(p);
    }
    for (const { x, z } of keep) {
      const parts = partsAt(x, z);
      const y = heightAt(x, z), c = Math.cos(yaw), s = Math.sin(yaw);
      const W = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
      parts.push([new THREE.BoxGeometry(1.7, 0.62, 4.4), m4(x, y + 0.26, z, yaw), CONCRETE]);
      parts.push([new THREE.BoxGeometry(1.8, 0.05, 4.5), m4(x, y + 0.59, z, yaw), CAP]);
      parts.push([new THREE.BoxGeometry(1.45, 0.04, 4.15), m4(x, y + 0.6, z, yaw), SOIL]);
      const [lx, lz] = W(1.07, 0);
      parts.push([new THREE.BoxGeometry(0.42, 0.06, 4.0), m4(lx, y + 0.46, lz, yaw), WOOD]);
      const [bx, bz] = W(0.98, 0);
      parts.push([new THREE.BoxGeometry(0.3, 0.38, 3.8), m4(bx, y + 0.22, bz, yaw), CONCRETE]);
      colliders.obb(x, z, c, -s, 0.9, 2.25, y - 0.2, y + 0.62, ARCH, GROUP);
      const ledge = colliders.obb(lx, lz, c, -s, 0.21, 2.0, y - 0.2, y + 0.49, ARCH, GROUP);
      ledge.d = { seat: { x: lx, z: lz, ux: s, uz: c, half: 1.7, h: yaw + Math.PI / 2, y: y + 0.49, ground: y } };
      const n = 3 + Math.floor(hash(x, z, 7) * 3);
      for (let k = 0; k < n; k++) {
        const [sx, sz] = W((hash(x, z, k) - 0.5) * 0.6, -1.7 + ((k + 0.5) * 3.4) / n);
        addShrub(sx, sz, { r: 0.35 + hash(x, z, k + 9) * 0.4, h: 0.95 + hash(x, z, k + 3) * 0.75 });
      }
      reserve(x, z, 3);
      own.reserves.push([x, z, 3]);
    }
  }

  const nest = data.buildings.find((b) => b.n === 'AMS Student Nest');
  if (nest) {
    const P = plazas.filter((p) => p.a.p.length && Math.min(...Array.from({ length: nest.p.length / 2 }, (_, i) => Math.hypot(nest.p[i * 2] - p.cx, nest.p[i * 2 + 1] - p.cz))) < 70).sort((p, q) => q.area - p.area)[0];
    const tables = [];
    const walks = P && new Set([P.a, ...data.roads.filter((r) => r.t === 'path' && r.w >= 7)]);
    if (P) {
      for (let s = P.s0 + 2; s < P.s1 - 2; s += 2.5) {
        for (let t = P.t0 + 2; t < P.t1 - 2; t += 2.5) {
          const [x, z] = P.at(s, t), d = edgeDist(nest.p, x, z);
          if (d < 3.5 || d > 7 || pointInRing(nest.p, x, z) || !pointInRing(P.a.p, x, z) || !isClear(x, z, 1.3, walks) || nearestPath(x, z, 2.2) || !treeFree(x, z, 2)) continue;
          if (tables.some((q) => Math.hypot(q[0] - x, q[1] - z) < 4.2)) continue;
          tables.push([x, z]);
          if (tables.length >= 6) break;
        }
        if (tables.length >= 6) break;
      }
    }
    for (const [x, z] of tables) {
      const parts = partsAt(x, z);
      const y = heightAt(x, z), r = hash(x, z, 2) * Math.PI;
      parts.push([new THREE.CylinderGeometry(0.42, 0.42, 0.04, 14), m4(x, y + 0.74, z, 0), TABLE]);
      parts.push([new THREE.CylinderGeometry(0.035, 0.035, 0.72, 6), m4(x, y + 0.37, z, 0), IRON]);
      parts.push([new THREE.CylinderGeometry(0.22, 0.25, 0.03, 10), m4(x, y + 0.02, z, 0), IRON]);
      for (let k = 0; k < 3; k++) {
        const a = r + (k / 3) * Math.PI * 2, cx = x + Math.sin(a) * 0.75, cz = z + Math.cos(a) * 0.75;
        parts.push([new THREE.BoxGeometry(0.42, 0.04, 0.42), m4(cx, y + 0.45, cz, a), TABLE]);
        parts.push([new THREE.BoxGeometry(0.42, 0.42, 0.04), m4(cx + Math.sin(a) * 0.2, y + 0.66, cz + Math.cos(a) * 0.2, a), TABLE]);
        for (const [ox, oz] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) {
          const px = cx + ox * Math.cos(a) + oz * Math.sin(a), pz = cz - ox * Math.sin(a) + oz * Math.cos(a);
          parts.push([new THREE.CylinderGeometry(0.015, 0.015, 0.45, 4), m4(px, y + 0.22, pz, 0), IRON]);
        }
      }
      colliders.cyl(x, z, 0.42, y - 0.2, y + 0.76, POST, GROUP);
      reserve(x, z, 1.5);
      own.reserves.push([x, z, 1.5]);
    }
  }

  const mat = paint(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }));
  for (const parts of tiles.values()) {
    const m = new THREE.Mesh(bake(parts), mat);
    m.castShadow = true;
    m.receiveShadow = true;
    m.name = 'plazas';
    group.add(m);
    own.objects.push(m);
  }
  return own;
}
