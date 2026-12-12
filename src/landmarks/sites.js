import * as THREE from 'three';
import { heightAt } from '../world/terrain.js';
import { pointInRing } from '../world/physics.js';
import { colliders, ARCH, POST } from '../world/colliders.js';
import { reserve, LANDMARK } from '../world/clear.js';
import { addEmitter } from '../render/emitters.js';
import { Merge, T } from './landmarks.js';
import { KINDS, addAnchor } from '../world/anchors.js';
import { DRESSERS } from './lowermall.js';

// Named OSM sites and the small POIs nobody else models (see docs/OSM-COVERAGE.md): the generated layout of
// construction sites and research fields OSM leaves empty (data.sites[].gen, rebuilt by the data pipeline and
// kept clear of OSM buildings), research plot signs, and the blue light on every emergency phone.

const CONTAINERS = ['#2f5d8a', '#a33b2b', '#3e7a46', '#8a6a2f'];

export function addSites({ data, group, paint }) {
  const M = (color, o = {}) => paint(new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o }));
  const mats = {
    ply: M('#e6e1d6', { roughness: 0.95 }),
    band: M('#2b4f86', { roughness: 0.7 }),
    yellow: M('#e3b021', { roughness: 0.6, metalness: 0.2 }),
    concrete: M('#b9b5ab', { roughness: 0.95 }),
    white: M('#f1efe9', { roughness: 0.6 }),
    dark: M('#2a3038', { roughness: 0.4, metalness: 0.2 }),
    steel: M('#9aa2a8', { roughness: 0.45, metalness: 0.55 }),
    wood: M('#7a5a3c'),
    roof: M('#5a5f63', { roughness: 0.7 }),
    gravel: M('#8d8579', { roughness: 1, flatShading: true }),
    flag: M('#ff7a1a', { roughness: 0.8 }),
    ...Object.fromEntries(CONTAINERS.map((c) => [c, M(c, { roughness: 0.7, metalness: 0.25 })])),
  };
  const merges = new Map();
  const put = (mat, geo, m) => {
    if (!merges.has(mat)) merges.set(mat, new Merge());
    merges.get(mat).add(geo, m);
  };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const cyl = (r0, r1, h, n = 8) => new THREE.CylinderGeometry(r0, r1, h, n);
  const footing = (x, z, r) => Math.min(...[[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].map(([dx, dz]) => heightAt(x + dx, z + dz)));

  const hoarding = (flat) => {
    for (let i = 0; i + 3 < flat.length; i += 2) {
      const ax = flat[i], az = flat[i + 1], bx = flat[i + 2], bz = flat[i + 3];
      const len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(len / 6));
      const yaw = Math.atan2(-(bz - az), bx - ax);
      for (let k = 0; k < n; k++) {
        const x = ax + ((bx - ax) * (k + 0.5)) / n, z = az + ((bz - az) * (k + 0.5)) / n, l = len / n, y = footing(x, z, l / 2) - 0.2;
        put(mats.ply, box(l, 2.45, 0.08), T(x, y + 1.22, z, yaw));
        put(mats.band, box(l, 0.35, 0.1), T(x, y + 2.25, z, yaw));
        colliders.obb(x, z, Math.cos(yaw), -Math.sin(yaw), l / 2, 0.06, y, y + 2.45, POST);
      }
    }
  };

  const ITEMS = {
    crane(x, y, z, a) {
      const H = KINDS.crane.h, tip = new THREE.Vector3(38.5, 0, 0).applyMatrix4(T(x, y, z, a));
      put(mats.concrete, box(6, 1.2, 6), T(x, y + 0.4, z, a));
      put(mats.yellow, box(1.7, H, 1.7), T(x, y + H / 2, z, a));
      put(mats.yellow, box(46, 1.3, 1.3), T(x, y + H + 1.4, z, a).multiply(T(16, 0, 0)));
      put(mats.yellow, box(3, 5, 1.6), T(x, y + H + 3, z, a));
      put(mats.concrete, box(4, 2.4, 2.2), T(x, y + H + 0.6, z, a).multiply(T(-10, 0, 0)));
      put(mats.dark, box(2, 2, 2), T(x, y + H - 0.8, z, a).multiply(T(1.9, 0, 0)));
      put(mats.steel, cyl(0.03, 0.03, 16, 4), T(x, y + H - 7, z, a).multiply(T(24, 0, 0)));
      colliders.obb(x, z, Math.cos(a), -Math.sin(a), 0.85, 0.85, y, y + H, POST);
      colliders.obb(x, z, Math.cos(a), -Math.sin(a), 3, 3, y - 0.2, y + 1, ARCH);
      addEmitter({ x, y: y + H + 5.6, z, color: '#ff3b2f', power: 0, halo: 1.4, rank: 2 });
      addAnchor('crane', x, y, z);
      addAnchor('jib', tip.x, y, tip.z);
      return 7;
    },
    trailer(x, y, z, a) {
      put(mats.white, box(9.6, 2.7, 3), T(x, y + 1.65, z, a));
      put(mats.dark, box(7.6, 0.8, 3.04), T(x, y + 2.1, z, a));
      put(mats.steel, box(9.8, 0.3, 3.1), T(x, y + 0.15, z, a));
      put(mats.wood, box(1.2, 0.3, 1), T(x, y + 0.2, z, a).multiply(T(2.5, 0, 2)));
      colliders.obb(x, z, Math.cos(a), -Math.sin(a), 4.8, 1.5, y, y + 3, ARCH);
      return 5.2;
    },
    container(x, y, z, a) {
      put(mats[CONTAINERS[Math.floor(Math.abs(x * 7 + z * 3)) % CONTAINERS.length]], box(6.1, 2.6, 2.44), T(x, y + 1.3, z, a));
      colliders.obb(x, z, Math.cos(a), -Math.sin(a), 3.05, 1.22, y, y + 2.6, ARCH);
      return 3.4;
    },
    pile(x, y, z) {
      put(mats.gravel, cyl(0.3, 3.2, 1.8, 9), T(x, y + 0.7, z));
      colliders.cyl(x, z, 2, y - 0.2, y + 1.3, ARCH);
      return 3.3;
    },
    station(x, y, z, a) {
      const H = KINDS.station.h;
      put(mats.steel, cyl(0.06, 0.08, H, 6), T(x, y + H / 2, z));
      put(mats.steel, box(1.6, 0.06, 0.06), T(x, y + H - 0.4, z, a));
      put(mats.dark, cyl(0.12, 0.12, 0.15, 8), T(x, y + H - 0.2, z, a).multiply(T(0.75, 0, 0)));
      put(mats.white, box(0.75, 0.6, 0.55), T(x, y + 1.5, z, a).multiply(T(2, 0, 0)));
      for (const [dx, dz] of [[-0.3, -0.2], [0.3, -0.2], [-0.3, 0.2], [0.3, 0.2]]) put(mats.white, box(0.05, 1.2, 0.05), T(x, y + 0.6, z, a).multiply(T(2 + dx, 0, dz)));
      put(mats.steel, cyl(0.12, 0.12, 0.6, 10), T(x, y + 0.3, z, a).multiply(T(-1.6, 0, 1)));
      for (let i = 0; i < 4; i++) {
        const q = a + (i * Math.PI) / 2;
        put(mats.steel, box(7, 0.04, 0.04), T(x, y + 1.2, z, q).multiply(T(0, 0, 3.5)));
        put(mats.steel, box(0.06, 1.25, 0.06), T(x, y + 0.62, z, q).multiply(T(3.5, 0, 3.5)));
      }
      colliders.cyl(x, z, 0.1, y, y + H, POST);
      addAnchor('station', x, y, z);
      return 4;
    },
    shed(x, y, z, a) {
      put(mats.wood, box(3.2, 2.4, 2.6), T(x, y + 1.2, z, a));
      for (const sz of [-1, 1]) put(mats.roof, box(3.5, 0.08, 1.6), T(x, y + 2.75, z, a).multiply(T(0, 0, sz * 0.68, 0, sz * 0.5)));
      put(mats.dark, box(0.9, 1.9, 0.04), T(x, y + 0.95, z, a).multiply(T(0.6, 0, 1.31)));
      colliders.obb(x, z, Math.cos(a), -Math.sin(a), 1.6, 1.3, y, y + 2.4, ARCH);
      return 2.4;
    },
    stake(x, y, z) {
      put(mats.wood, box(0.06, 1.2, 0.06), T(x, y + 0.55, z));
      put(mats.flag, box(0.28, 0.18, 0.02), T(x, y + 1.05, z).multiply(T(0.16, 0, 0)));
      return 0;
    },
  };

  // A topped-out structure on a construction site whose tags give its storeys (fl) and height (fh): floor slabs, a
  // column grid along the footprint's longest edge, a stair core and a tower crane rising through the slabs.
  const frame = (s) => {
    const ring = s.p, pts = [];
    let y = Infinity, cx = 0, cz = 0, best = 0, a = 0;
    for (let i = 0; i < ring.length; i += 2) {
      const x = ring[i], z = ring[i + 1], dx = ring[(i + 2) % ring.length] - x, dz = ring[(i + 3) % ring.length] - z;
      pts.push(new THREE.Vector2(x, -z));
      y = Math.min(y, heightAt(x, z));
      cx += x; cz += z;
      if (Math.hypot(dx, dz) > best) { best = Math.hypot(dx, dz); a = Math.atan2(dz, dx); }
    }
    cx /= pts.length; cz /= pts.length;
    const step = (s.fh || s.fl * 3.6) / s.fl, top = s.fl * step, ux = Math.cos(a), uz = Math.sin(a);
    const slab = new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: 0.35, bevelEnabled: false }).rotateX(-Math.PI / 2);
    for (let k = 1; k <= s.fl; k++) put(mats.concrete, slab, T(0, y + k * step - 0.35, 0));
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (let i = 0; i < ring.length; i += 2) {
      const dx = ring[i] - cx, dz = ring[i + 1] - cz, u = dx * ux + dz * uz, v = -dx * uz + dz * ux;
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
    for (let u = u0 + 1.2; u < u1 - 0.8; u += 8.4) {
      for (let v = v0 + 1.2; v < v1 - 0.8; v += 8.4) {
        const x = cx + u * ux - v * uz, z = cz + u * uz + v * ux;
        if (!pointInRing(ring, x, z)) continue;
        put(mats.concrete, box(0.7, top, 0.7), T(x, y + top / 2, z, -a));
        colliders.obb(x, z, ux, uz, 0.35, 0.35, y, y + top, POST);
      }
    }
    put(mats.concrete, box(8, top + 3, 6), T(cx, y + (top + 3) / 2, cz, -a));
    colliders.obb(cx, cz, ux, uz, 4, 3, y, y + top + 3, ARCH);
    const ku = (u0 + u1) / 2 + (u1 - u0) * 0.3;
    ITEMS.crane(cx + ku * ux, y, cz + ku * uz, -a);
    reserve(cx, cz, s.r, LANDMARK);
  };

  for (const s of data.sites || []) {
    if (s.fl) frame(s);
    if (!s.gen) continue;
    for (const line of s.gen.hoard || []) hoarding(line);
    const item = (kind, x, z, a) => {
      const r = ITEMS[kind]?.(x, footing(x, z, 1.5), z, a);
      if (r) reserve(x, z, r, LANDMARK);
    };
    if (DRESSERS[s.n]) DRESSERS[s.n]({ data, put, mats, M, box, item });
    else for (const [kind, x, z, a] of s.gen.items || []) item(kind, x, z, a);
  }

  for (const p of data.pois) {
    if (p.t !== 'research') continue;
    const y = heightAt(p.x, p.z), a = Math.atan2(p.x, p.z);
    put(mats.wood, box(0.08, 1.3, 0.08), T(p.x, y + 0.6, p.z, a));
    put(mats.white, box(0.7, 0.45, 0.03), T(p.x, y + 1.15, p.z, a).multiply(T(0, 0, 0.06)));
    colliders.cyl(p.x, p.z, 0.08, y, y + 1.4, POST);
    reserve(p.x, p.z, 0.8, LANDMARK);
  }

  const sos = data.furniture?.sos || [];
  for (let i = 0; i < sos.length; i += 4) {
    const x = sos[i], z = sos[i + 1], g = heightAt(x, z);
    addEmitter({ x, y: g + 2.55, z, color: '#4f86ff', power: 0.4, range: 6, floor: g, pool: 2.2, halo: 1.2 });
  }

  for (const [mat, m] of merges) {
    const mesh = new THREE.Mesh(m.geometry(), mat);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
}
