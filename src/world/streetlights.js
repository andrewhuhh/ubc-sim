import * as THREE from 'three';
import { Acc, geometryFrom, TRIM_ATTRS } from '../buildings/buildkit.js';
import { QUALITY } from '../core/quality.js';
import { addEmitter } from '../render/emitters.js';
import { heightAt } from './terrain.js';
import { colliders, POST } from './colliders.js';
import { isClear } from './clear.js';
import { tag } from './props.js';
import { KINDS, addAnchor } from './anchors.js';
import { REAL_GAP } from './lamps.js';

const TILE = 512, GAP = 34, KERB = 0.75;
const HERITAGE = new Set(['Chancellor Boulevard', 'Acadia Road', 'Acadia Circle', 'Acadia Crescent']);

function segDist(p, x, z) {
  let best = Infinity;
  for (let i = 0; i + 3 < p.length; i += 2) {
    const ax = p[i], az = p[i + 1], dx = p[i + 2] - ax, dz = p[i + 3] - az, l2 = dx * dx + dz * dz || 1e-9;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return best;
}

export function box(A, x0, x1, y0, y1, z0, z1, c) {
  A.quad([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], [0, 1, 0], c);
  A.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], c);
  A.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], c);
  A.quad([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [0, 0, -1], c);
  A.quad([x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0], [1, 0, 0], c);
  A.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], c);
}

export function prism(A, cx, cz, r0, r1, y0, y1, c, n = 8, cap = true) {
  const pt = (k, r, y) => [cx + Math.cos((k / n) * Math.PI * 2) * r, y, cz + Math.sin((k / n) * Math.PI * 2) * r];
  for (let k = 0; k < n; k++) {
    const a = ((k + 0.5) / n) * Math.PI * 2;
    A.quad(pt(k, r0, y0), pt(k + 1, r0, y0), pt(k + 1, r1, y1), pt(k, r1, y1), [Math.cos(a), 0, Math.sin(a)], c);
    if (cap) A.tri([cx, y1, cz], pt(k, r1, y1), pt(k + 1, r1, y1), [0, 1, 0], c);
  }
}

// Each style: metal parts and lens in a local frame whose +x points at the road; head is where the light sits.
const STYLES = {
  cobra: {
    head: [1.65, 6.8],
    build(metal, lens) {
      const grey = new THREE.Color('#7b8186'), dark = new THREE.Color('#4d5357');
      prism(metal, 0, 0, 0.12, 0.13, -0.1, 0.5, dark, 8, false);
      prism(metal, 0, 0, 0.09, 0.06, 0.5, KINDS.streetlight.h, grey, 6);
      box(metal, 0, 1.4, 6.9, 6.98, -0.035, 0.035, grey);
      box(metal, 1.25, 2.05, 6.86, 7.04, -0.19, 0.19, grey);
      box(metal, 1.95, 2.08, 6.9, 7.0, -0.15, 0.15, dark);
      box(lens, 1.32, 1.98, 6.83, 6.86, -0.15, 0.15, new THREE.Color('#ffffff'));
    },
  },
  heritage: {
    head: [0, 4.55],
    build(metal, lens) {
      const green = new THREE.Color('#203329');
      prism(metal, 0, 0, 0.2, 0.15, -0.1, 0.9, green, 8, false);
      prism(metal, 0, 0, 0.07, 0.06, 0.9, 4.2, green, 8, false);
      prism(metal, 0, 0, 0.14, 0.18, 4.2, 4.3, green, 8);
      prism(metal, 0, 0, 0.22, 0.05, 4.85, 5.1, green, 8);
      prism(lens, 0, 0, 0.2, 0.24, 4.3, 4.6, new THREE.Color('#ffffff'), 10, false);
      prism(lens, 0, 0, 0.24, 0.2, 4.6, 4.85, new THREE.Color('#ffffff'), 10);
    },
  },
};

/** The streets residential lots face (up to 9 m wide): these get suburban street lights instead of world/lamps.js's. */
export function residentialRoads(data, lots) {
  const out = new Set();
  for (const [ri, facing] of lots.byRoad) {
    const road = data.roads[ri];
    if (road && road.t === 'road' && road.w <= 9 && facing.length) out.add(road);
  }
  return out;
}

/**
 * Street lights on the residential streets (residentialRoads; world/lamps.js skips them): cobra heads every ~34 m on alternating sides of the boulevard, and UEL heritage
 * acorn lamps on Chancellor and Acadia. They skip driveways, junctions and trees. The glow is an emitter each
 * (render/emitters.js: pool light and halo), the emissive lens, and `heads`, which world/lamps.js adds to its baked
 * lamp-light fill, the ground light that follows the terrain (a flat emitter pool would clip into sloping road); no
 * lights of their own. Instanced per 512 m tile, colliders grouped per tile, breakable as lamps.
 */
export function* streetLightSteps({ data, lots, group, paint }) {
  const busy = new Map(), cell = 16, keyOf = (x, z) => Math.floor(x / cell) + ',' + Math.floor(z / cell);
  const mark = (x, z, v) => (busy.get(keyOf(x, z)) || busy.set(keyOf(x, z), []).get(keyOf(x, z))).push(v);
  const around = (x, z, r, test) => {
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const v of busy.get(Math.floor(x / cell) + i + ',' + (Math.floor(z / cell) + j)) || []) if (test(v, r)) return true;
    return false;
  };
  for (const [n, t] of data.trees.entries()) {
    if (!(n & 1023)) yield;
    mark(t[0], t[1], { tree: true, x: t[0], z: t[1] });
  }
  const real = data.furniture?.lamp || [];
  for (let i = 0; i + 3 < real.length; i += 4) mark(real[i], real[i + 1], { real: true, x: real[i], z: real[i + 1] });
  for (const lot of lots.list) if (lot.drive) mark(lot.drive.kerb[0], lot.drive.kerb[1], { drive: lot.drive });
  const streets = data.roads.filter((r) => r.t === 'road' && r.w >= 5);
  const spots = [];
  for (const road of residentialRoads(data, lots)) {
    yield;
    const style = HERITAGE.has(road.n) ? 'heritage' : 'cobra', p = road.p;
    let carry = GAP / 2 + (Math.abs(p[0] * 7.3 + p[1] * 3.1) % GAP) / 2, side = (Math.floor(Math.abs(p[0] + p[1])) % 2) * 2 - 1;
    for (let i = 2; i < p.length; i += 2) {
      const ax = p[i - 2], az = p[i - 1], dx = p[i] - ax, dz = p[i + 1] - az, len = Math.hypot(dx, dz);
      if (len < 0.01) continue;
      const nx = -dz / len, nz = dx / len;
      let d = carry;
      for (; d < len; d += GAP) {
        let placed = false;
        for (const shift of [0, 3, -3, 6, -6]) {
          for (const s of [side, -side]) {
            const off = road.w / 2 + KERB, u = d + shift;
            if (u < 0 || u > len) continue;
            const x = ax + (dx * u) / len + nx * off * s, z = az + (dz * u) / len + nz * off * s;
            if (!isClear(x, z, 0.3)) continue;
            if (streets.some((r) => r !== road && segDist(r.p, x, z) < r.w / 2 + 4)) continue;
            if (around(x, z, 0, (v) => (v.lamp && Math.hypot(v.x - x, v.z - z) < 14) || (v.real && Math.hypot(v.x - x, v.z - z) < REAL_GAP) || (v.tree && Math.hypot(v.x - x, v.z - z) < 1.6) || (v.drive && segDist(v.drive.p, x, z) < v.drive.w / 2 + 1))) continue;
            spots.push({ x, z, dx: -nx * s, dz: -nz * s, style });
            mark(x, z, { lamp: true, x, z });
            placed = true;
            break;
          }
          if (placed) break;
        }
        side = -side;
      }
      carry = d - len;
    }
  }

  const metal = paint(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.5 }));
  const lensMat = new THREE.MeshStandardMaterial({ color: '#f6efe2', emissive: new THREE.Color('#ffd9a8'), emissiveIntensity: 0 });
  const geos = {};
  for (const [name, S] of Object.entries(STYLES)) {
    const m = new Acc(TRIM_ATTRS), l = new Acc(TRIM_ATTRS);
    S.build(m, l);
    geos[name] = [geometryFrom(TRIM_ATTRS, [m.arrays()]), geometryFrom(TRIM_ATTRS, [l.arrays()])];
  }
  const tiles = new Map();
  for (const s of spots) {
    const key = Math.floor(s.x / TILE) + ',' + Math.floor(s.z / TILE);
    if (!tiles.has(key)) {
      const [ix, iz] = key.split(',').map(Number);
      tiles.set(key, { grp: 'slamp:' + key, cx: (ix + 0.5) * TILE, cz: (iz + 0.5) * TILE, list: [], meshes: {} });
    }
    s.tile = tiles.get(key);
    s.tile.list.push(s);
  }
  const zero = new THREE.Matrix4().makeScale(0, 0, 0), emitters = [];
  for (const T of tiles.values()) {
    for (const name of Object.keys(STYLES)) {
      const mine = T.list.filter((s) => s.style === name);
      if (!mine.length) continue;
      T.meshes[name] = geos[name].map((g, k) => {
        const m = new THREE.InstancedMesh(g, k ? lensMat : metal, mine.length);
        m.name = 'street-lights';
        group.add(m);
        return m;
      });
      for (const [i, s] of mine.entries()) {
        yield;
        const y = heightAt(s.x, s.z), S = STYLES[name];
        s.m = new THREE.Matrix4().makeRotationY(Math.atan2(-s.dz, s.dx)).setPosition(s.x, y, s.z);
        for (const m of T.meshes[name]) m.setMatrixAt(i, s.m);
        const hx = s.x + s.dx * S.head[0], hz = s.z + s.dz * S.head[0];
        const e = addEmitter({ x: hx, y: y + S.head[1], z: hz, color: '#ffdcae', power: 1.1, range: 18, halo: 1.3, rank: 0.8 });
        emitters.push(e);
        const anchor = name === 'cobra' ? addAnchor('streetlight', s.x, y, s.z) : null;
        const set = (on) => {
          for (const m of T.meshes[name]) {
            m.setMatrixAt(i, on ? s.m : zero);
            m.instanceMatrix.needsUpdate = true;
          }
          e.on = on ? 1 : 0;
          if (anchor) anchor.on = on;
        };
        tag([colliders.cyl(s.x, s.z, 0.1, y - 0.2, y + S.head[1], POST, T.grp)], 'lamp', {
          x: s.x, y, z: s.z, h: S.head[1] + 0.3, m: s.m, model: 'street-light:' + name,
          make: () => new THREE.Group().add(...geos[name].map((g, k) => new THREE.Mesh(g, k ? lensMat : metal))),
          hide: () => set(false), show: () => set(true),
        });
      }
      for (const m of T.meshes[name]) m.computeBoundingSphere();
    }
  }
  let fx = Infinity, fz = Infinity;
  return {
    count: spots.length,
    heads: spots.map((s) => ({ x: s.x + s.dx * STYLES[s.style].head[0], z: s.z + s.dz * STYLES[s.style].head[0], y: heightAt(s.x, s.z) + STYLES[s.style].head[1] })),
    emitters,
    groups: [...tiles.values()].map((T) => T.grp),
    materials: [metal, lensMat],
    update(focus) {
      if (!focus || Math.abs(focus.x - fx) + Math.abs(focus.z - fz) < 16) return;
      fx = focus.x;
      fz = focus.z;
      const R = QUALITY.lampFar + TILE / 2;
      for (const T of tiles.values()) {
        const on = Math.abs(T.cx - fx) < R && Math.abs(T.cz - fz) < R;
        for (const list of Object.values(T.meshes)) for (const m of list) m.visible = on;
      }
    },
    setGlow(v) {
      lensMat.emissiveIntensity = v * 1.6;
    },
  };
}
