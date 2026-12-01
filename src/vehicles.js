import * as THREE from 'three';
import { heightAt } from './terrain.js';
import { colliders, ARCH } from './colliders.js';
import { bake } from './furniture.js';

const RANGE = 220;
const C = Object.fromEntries(Object.entries({ glass: '#26313b', tyre: '#1c1d1f', rim: '#8d9398', lamp: '#ece8d6', tail: '#a8221e', trim: '#2b2e31', white: '#eef1f3', navy: '#1f3d78', roof: '#c4c9cc', sign: '#f0b43a', bellows: '#3a3d40' }).map(([k, v]) => [k, new THREE.Color(v)]));

const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(1, 1, 1);
const at = (x, y, z, ry = 0, rx = 0, rz = 0) => new THREE.Matrix4().compose(_v.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s);
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);

function cabin(w, h, d, front, back, top = 0.86) {
  const g = box(w, h, d), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    if (p.getY(i) < 0) continue;
    p.setX(i, p.getX(i) * top);
    p.setZ(i, p.getZ(i) > 0 ? d / 2 - front : -d / 2 + back);
  }
  g.computeVertexNormals();
  return g;
}

function wheels(parts, x, r, zs) {
  for (const z of zs) for (const s of [-1, 1]) {
    parts.push([new THREE.CylinderGeometry(r, r, 0.24, 8), at(s * x, r, z, 0, 0, Math.PI / 2), C.tyre]);
    parts.push([new THREE.CylinderGeometry(r * 0.55, r * 0.55, 0.02, 6), at(s * (x + 0.12), r, z, 0, 0, Math.PI / 2), C.rim]);
  }
}

const PAL = Object.fromEntries(Object.entries({ white: '#e9ecee', silver: '#a9b0b6', black: '#24272b', navy: '#2c3f66', red: '#8e2a2a', slate: '#5d6b74', beige: '#c9c2b0', teal: '#2f7d7a', forest: '#3b4a3a', rosso: '#c0261f', yellow: '#e2ad1f', blue: '#1f5fbf', cream: '#f2f0e8' }).map(([k, v]) => [k, new THREE.Color(v)]));

function car({ L, W, y0, body, cab, cabLen, cabZ, front, back, r, wz, wr = wz }) {
  return (paint) => {
    const parts = [[box(W, body, L), at(0, y0 + body / 2, 0), paint], [cabin(W - 0.12, cab, cabLen, front, back), at(0, y0 + body + cab / 2, cabZ), C.glass]];
    const roofLen = cabLen - front - back;
    parts.push([box((W - 0.12) * 0.86 - 0.04, 0.05, roofLen - 0.06), at(0, y0 + body + cab + 0.02, cabZ + (back - front) / 2), paint]);
    for (const s of [-1, 1]) {
      parts.push([box(0.36, 0.12, 0.04), at(s * (W / 2 - 0.3), y0 + body - 0.16, L / 2 + 0.01), C.lamp]);
      parts.push([box(0.34, 0.12, 0.04), at(s * (W / 2 - 0.28), y0 + body - 0.14, -L / 2 - 0.01), C.tail]);
    }
    parts.push([box(W + 0.02, 0.14, L + 0.04), at(0, y0 + 0.07, 0), C.trim]);
    wheels(parts, W / 2 - 0.12, r, [wz, -wr]);
    return parts;
  };
}

const coupe = (d) => (paint) => {
  const parts = car(d)(paint);
  parts.push([box(d.W - 0.3, 0.05, 0.32), at(0, d.y0 + d.body + 0.2, -d.L / 2 + 0.2), C.trim]);
  for (const s of [-1, 1]) parts.push([box(0.06, 0.18, 0.06), at(s * (d.W / 2 - 0.4), d.y0 + d.body + 0.08, -d.L / 2 + 0.22), C.trim]);
  return parts;
};

const pickup = (d) => (paint) => {
  const parts = car(d)(paint), bedLen = d.L / 2 + d.cabZ - d.cabLen / 2 - 0.05, bz = -d.L / 2 + bedLen / 2, top = d.y0 + d.body;
  parts.push([box(d.W - 0.24, 0.03, bedLen - 0.12), at(0, top + 0.01, bz + 0.02), C.trim]);
  for (const s of [-1, 1]) parts.push([box(0.08, 0.3, bedLen), at(s * (d.W / 2 - 0.04), top + 0.15, bz), paint]);
  parts.push([box(d.W, 0.3, 0.08), at(0, top + 0.15, -d.L / 2 + 0.04), paint]);
  return parts;
};

const boxTruck = ({ L, W, y0, cabLen, cabH, boxLen, boxH, r, wz, wr }) => (paint) => {
  const cz = L / 2 - cabLen / 2, bz = -L / 2 + boxLen / 2, body = 0.75;
  const parts = [[box(W - 0.12, body, cabLen), at(0, y0 + body / 2, cz), paint], [cabin(W - 0.16, cabH, cabLen - 0.1, 0.55, 0.02, 0.92), at(0, y0 + body + cabH / 2, cz - 0.05), C.glass]];
  parts.push([box((W - 0.16) * 0.92 - 0.04, 0.05, cabLen - 0.7), at(0, y0 + body + cabH + 0.02, cz - 0.3), paint]);
  parts.push([box(W, boxH, boxLen), at(0, y0 + 0.2 + boxH / 2, bz), PAL.cream]);
  parts.push([box(W + 0.02, 0.22, boxLen + 0.02), at(0, y0 + 0.2 + boxH - 0.35, bz), paint]);
  parts.push([box(W - 0.2, 0.3, L - 0.2), at(0, y0 + 0.05, 0), C.trim]);
  for (const s of [-1, 1]) {
    parts.push([box(0.3, 0.12, 0.04), at(s * (W / 2 - 0.3), y0 + body - 0.2, L / 2 + 0.01), C.lamp]);
    parts.push([box(0.24, 0.3, 0.04), at(s * (W / 2 - 0.2), y0 + 0.7, -L / 2 - 0.01), C.tail]);
  }
  wheels(parts, W / 2 - 0.12, r, [wz, -wr]);
  return parts;
};

function busSection(parts, len, z, frontCap, rearCap, w = 2.55, h = 2.7, y = 0.32, stripe = C.navy) {
  parts.push([box(w, h, len), at(0, y + h / 2, z), C.white]);
  parts.push([box(w + 0.02, 0.5, len + 0.02), at(0, y + 0.28, z), stripe]);
  parts.push([box(w + 0.03, h * 0.37, len - 0.9), at(0, y + h * 0.64, z - 0.1), C.glass]);
  parts.push([box(w * 0.59, 0.28, len * 0.4), at(0, y + h + 0.14, z), C.roof]);
  if (frontCap) {
    parts.push([box(w - 0.25, h * 0.56, 0.04), at(0, y + h * 0.6, z + len / 2 + 0.01), C.glass]);
    parts.push([box(w * 0.67, 0.28, 0.05), at(0, y + h * 0.94, z + len / 2 + 0.01), C.sign]);
    for (const s of [-1, 1]) parts.push([box(0.3, 0.14, 0.04), at(s * (w / 2 - 0.33), y + 0.46, z + len / 2 + 0.02), C.lamp]);
  }
  if (rearCap) for (const s of [-1, 1]) parts.push([box(0.24, 0.3, 0.04), at(s * (w / 2 - 0.23), y + 0.68, z - len / 2 - 0.01), C.tail]);
}

const bus = ({ L, W, H, y, r, axles }) => () => {
  const parts = [];
  busSection(parts, L, 0, true, true, W, H - y - 0.28, y, L < 8 ? C.sign : C.navy);
  wheels(parts, W / 2 - 0.16, r, axles);
  return parts;
};

const articulated = () => () => {
  const parts = [];
  busSection(parts, 11.4, 3.45, true, false);
  busSection(parts, 6.3, -6.0, false, true);
  parts.push([box(2.35, 2.55, 0.66), at(0, 1.62, -2.48), C.bellows]);
  wheels(parts, 1.12, 0.5, [7.1, 0.9, -7.3]);
  return parts;
};

// One row per vehicle type: model, roll weight (per pool), paints, and handling. Mass in kg (curb weight), speeds in m/s, accelerations in m/s², steer in radians.
const TYPES = [
  { kind: 'compact', cls: 'car', weight: 20, paints: ['white', 'silver', 'red', 'blue', 'teal'], build: car, m: { L: 4.0, W: 1.78, y0: 0.24, body: 0.62, cab: 0.54, cabLen: 2.4, cabZ: -0.5, front: 0.75, back: 0.18, r: 0.31, wz: 1.26 },
    drive: { mass: 1250, top: 20, acc: 6.4, brake: 12.5, steer: 0.66, v0: 8.5, grip: 9.5, bounce: 0.25 } },
  { kind: 'sedan', cls: 'car', weight: 30, paints: ['white', 'silver', 'black', 'navy', 'red', 'slate', 'beige'], build: car, m: { L: 4.6, W: 1.84, y0: 0.24, body: 0.62, cab: 0.5, cabLen: 2.5, cabZ: -0.25, front: 0.7, back: 0.45, r: 0.32, wz: 1.42 },
    drive: { mass: 1500, top: 22, acc: 6, brake: 12, steer: 0.6, v0: 8, grip: 9, bounce: 0.2 } },
  { kind: 'suv', cls: 'car', weight: 17, paints: ['black', 'silver', 'navy', 'white', 'forest'], build: car, m: { L: 4.75, W: 1.92, y0: 0.32, body: 0.74, cab: 0.6, cabLen: 3.0, cabZ: -0.45, front: 0.6, back: 0.16, r: 0.38, wz: 1.48 },
    drive: { mass: 2050, top: 21, acc: 5.3, brake: 11, steer: 0.56, v0: 7.5, grip: 8.5, bounce: 0.15 } },
  { kind: 'pickup', cls: 'car', weight: 10, paints: ['white', 'red', 'black', 'beige', 'navy'], build: pickup, m: { L: 5.35, W: 2.0, y0: 0.38, body: 0.72, cab: 0.64, cabLen: 2.3, cabZ: 0.62, front: 0.55, back: 0.08, r: 0.4, wz: 1.75, wr: 1.65 },
    drive: { mass: 2300, top: 20, acc: 5, brake: 10.5, steer: 0.5, v0: 7, grip: 8, bounce: 0.12, engine: [36, 6.5] } },
  { kind: 'minivan', cls: 'car', weight: 11, paints: ['silver', 'white', 'navy', 'beige', 'slate'], build: car, m: { L: 5.1, W: 1.98, y0: 0.28, body: 0.72, cab: 0.82, cabLen: 3.95, cabZ: -0.42, front: 0.95, back: 0.1, r: 0.34, wz: 1.55 },
    drive: { mass: 2000, top: 18, acc: 4.2, brake: 10, steer: 0.55, v0: 7, grip: 8.5, bounce: 0.14 } },
  { kind: 'coupe', cls: 'car', weight: 4, paints: ['rosso', 'yellow', 'blue', 'black', 'white'], build: coupe, m: { L: 4.4, W: 1.88, y0: 0.18, body: 0.52, cab: 0.4, cabLen: 2.0, cabZ: -0.35, front: 0.75, back: 0.6, r: 0.33, wz: 1.36 },
    drive: { mass: 1450, top: 30, acc: 9.5, brake: 15, steer: 0.62, v0: 10.5, grip: 11, bounce: 0.3, engine: [55, 9], horn: [440, 554] } },
  { kind: 'boxtruck', cls: 'car', weight: 5, paints: ['white', 'yellow', 'navy'], build: boxTruck, m: { L: 6.4, W: 2.2, y0: 0.35, cabLen: 1.9, cabH: 1.05, boxLen: 4.3, boxH: 2.45, r: 0.42, wz: 2.15, wr: 1.75 },
    drive: { mass: 7500, top: 15, acc: 3.1, brake: 8, steer: 0.5, v0: 6, grip: 7.5, bounce: 0.06, engine: [32, 5.5], horn: [311, 392], label: 'Drive truck' } },
  { kind: 'minibus', cls: 'bus', weight: 17.5, paints: ['white'], build: bus, m: { L: 6.8, W: 2.2, H: 2.75, y: 0.4, r: 0.38, axles: [2.25, -1.75] },
    drive: { mass: 4500, top: 17, acc: 4.2, brake: 9, steer: 0.62, v0: 7, grip: 8, bounce: 0.08, engine: [34, 6], label: 'Drive shuttle' } },
  { kind: 'bus', cls: 'bus', weight: 65, paints: ['white'], build: bus, m: { L: 12.2, W: 2.56, H: 3.3, y: 0.32, r: 0.5, axles: [3.75, -2.75] },
    drive: { mass: 13000, top: 15, acc: 3, brake: 7, steer: 0.55, v0: 6, grip: 7, bounce: 0.05 } },
  { kind: 'articulated', cls: 'bus', weight: 17.5, paints: ['white'], build: articulated, m: { L: 18.3, W: 2.56, H: 3.3, axles: [7.1, 0.9], wheels: [7.1, -7.3] },
    drive: { mass: 19000, top: 13, acc: 2.3, brake: 6, steer: 0.45, v0: 5.5, grip: 6.5, bounce: 0.03 } },
].map((t) => {
  const d = t.m, bus = t.cls === 'bus', L = d.L, W = d.W;
  const H = d.H ?? (t.build === boxTruck ? d.y0 + 0.2 + d.boxH : d.y0 + d.body + d.cab);
  const axles = d.axles ?? [d.wz, -(d.wr ?? d.wz)];
  const solids = t.kind === 'articulated' ? [[0, 3.45, 1.28, 5.7, 3.05], [0, -5.35, 1.28, 6.95, 3.05]]
    : bus ? [[0, 0, W / 2, L / 2, H - 0.25]]
    : t.build === boxTruck ? [[0, L / 2 - d.cabLen / 2, W / 2 - 0.06, d.cabLen / 2, d.y0 + 0.75 + d.cabH], [0, -L / 2 + d.boxLen / 2, W / 2, d.boxLen / 2, H]]
    : [[0, 0, W / 2, L / 2, d.y0 + d.body + (t.build === pickup ? 0.3 : 0)], [0, d.cabZ, W / 2 - 0.1, d.cabLen / 2 - 0.2, H]];
  const seat = bus ? [W / 2 - 0.58, L / 2 - 1.25, L < 8 ? 0.45 : 0.55] : t.build === boxTruck ? [0.45, L / 2 - 1.05, 0.15] : [0.4, d.cabZ + 0.05, d.y0 - 0.34];
  return {
    kind: t.kind, cls: t.cls, weight: t.weight, mass: t.drive.mass, paints: t.paints.map((p) => PAL[p]), make: t.build(d), L, W, H, z0: -L / 2, z1: L / 2, axles, wheels: d.wheels, track: W - 0.32, seat, solids,
    spec: {
      rev: bus ? 4 : 6, revAcc: t.drive.acc * 0.7, camDist: 4 + L * 0.6, camH: 0.9 + H * 0.6 + L * 0.1,
      engine: bus ? [30, 5] : [42, 7.5], horn: bus ? [262, 330] : [392, 494], label: bus ? 'Drive bus' : 'Drive', geared: !bus, ...t.drive,
    },
  };
});
export const KINDS = TYPES.map((T) => T.kind);
const POOL = { car: TYPES.filter((T) => T.cls === 'car'), bus: TYPES.filter((T) => T.cls === 'bus') };
const BASE = { car: TYPES.find((T) => T.kind === 'sedan'), bus: TYPES.find((T) => T.kind === 'articulated') };

function hash(n) {
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function bag(pool, n) {
  const w = pool.reduce((s, T) => s + T.weight, 0), q = pool.map((T) => ({ T, c: Math.floor((n * T.weight) / w), r: ((n * T.weight) / w) % 1 }));
  let left = n - q.reduce((s, e) => s + e.c, 0);
  for (const e of [...q].sort((a, b) => b.r - a.r)) if (left-- > 0) e.c++;
  return q.flatMap((e) => Array(e.c).fill(e.T));
}

function footprints(buildings) {
  const cells = new Map(), S = 24, key = (i, j) => i * 65536 + j;
  for (const b of buildings) {
    if ((b.m || 0) >= 2 || b.k === 'roof') continue;
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < b.p.length; i += 2) {
      x0 = Math.min(x0, b.p[i]); x1 = Math.max(x1, b.p[i]);
      z0 = Math.min(z0, b.p[i + 1]); z1 = Math.max(z1, b.p[i + 1]);
    }
    for (let i = Math.floor(x0 / S); i <= Math.floor(x1 / S); i++) for (let j = Math.floor(z0 / S); j <= Math.floor(z1 / S); j++) {
      const k = key(i, j);
      if (!cells.has(k)) cells.set(k, []);
      cells.get(k).push(b.p);
    }
  }
  return (x, z) => {
    for (const p of cells.get(key(Math.floor(x / S), Math.floor(z / S))) || []) {
      let inside = false;
      for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
        if ((p[i + 1] > z) !== (p[j + 1] > z) && x < ((p[j] - p[i]) * (z - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) inside = !inside;
      }
      if (inside) return true;
    }
    return false;
  };
}

function overlap(a, b) {
  const dx = b.x - a.x, dz = b.z - a.z;
  for (const [ax, az] of [[Math.cos(a.a), -Math.sin(a.a)], [Math.sin(a.a), Math.cos(a.a)], [Math.cos(b.a), -Math.sin(b.a)], [Math.sin(b.a), Math.cos(b.a)]]) {
    const ra = a.hx * Math.abs(Math.cos(a.a) * ax - Math.sin(a.a) * az) + a.hz * Math.abs(Math.sin(a.a) * ax + Math.cos(a.a) * az);
    const rb = b.hx * Math.abs(Math.cos(b.a) * ax - Math.sin(b.a) * az) + b.hz * Math.abs(Math.sin(b.a) * ax + Math.cos(b.a) * az);
    if (Math.abs(dx * ax + dz * az) >= ra + rb) return false;
  }
  return true;
}

export function addVehicles(data, group, paint) {
  const V = data.vehicles || { car: [], bus: [] };
  const mat = paint(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.25 }));
  const geos = [], count = (V.car.length + V.bus.length) / 3;
  let verts = 0;
  const geo = (key, make) => {
    let g = geos.find((e) => e.key === key);
    if (!g) {
      g = { key, geo: bake(make()) };
      verts += g.geo.attributes.position.count;
      geos.push(g);
    }
    return g;
  };
  const list = [];
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  const place = (g, T, paint, x, z, a) => {
    const c = Math.cos(a), s = Math.sin(a), y = heightAt(x, z), L = T.L;
    const pitch = Math.atan2(heightAt(x - s * L * 0.45, z - c * L * 0.45) - heightAt(x + s * L * 0.45, z + c * L * 0.45), L * 0.9);
    const it = { slot: list.length, T, paint, g, x, z, y, a, pitch: Math.max(-0.12, Math.min(0.12, pitch)), roll: 0, shapes: [], id: 0, on: false, driver: null };
    for (const [ox, oz, hx, hz] of T.solids) {
      const shape = colliders.obb(x + ox * c + oz * s, z - ox * s + oz * c, c, -s, hx, hz, 0, 0, ARCH);
      shape.d = { veh: it };
      it.shapes.push(shape);
    }
    list.push(it);
    solidify(it);
  };
  const solidify = (it) => {
    const c = Math.cos(it.a), s = Math.sin(it.a);
    it.shapes.forEach((shape, i) => {
      const [ox, oz, , , top] = it.T.solids[i];
      colliders.move(shape, it.x + ox * c + oz * s, it.z - ox * s + oz * c, c, -s, it.y - 0.2, it.y + top);
    });
  };
  const matrix = (it) => m4.compose(p.set(it.x, it.y - 0.04, it.z), q.setFromEuler(_e.set(it.pitch, it.a, it.roll, 'YXZ')), one);
  const inBuilding = footprints(data.buildings || []);
  const slots = [];
  for (const cls of ['car', 'bus']) for (let i = 0; i + 2 < V[cls].length; i += 3) slots.push({ cls, n: slots.length, x: V[cls][i], z: V[cls][i + 1], a: (V[cls][i + 2] * Math.PI) / 180 });
  const S = 20, grid = new Map(), cell = (x, z) => Math.floor(x / S) * 65536 + Math.floor(z / S);
  const box2 = (sl, T) => {
    const shift = sl.cls === 'bus' ? BASE.bus.L / 2 - T.L / 2 : 0;
    return { x: sl.x + Math.sin(sl.a) * shift, z: sl.z + Math.cos(sl.a) * shift, a: sl.a, hx: T.W / 2 + 0.08, hz: T.L / 2 + 0.08 };
  };
  for (const sl of slots) {
    sl.box = box2(sl, BASE[sl.cls]);
    const k = cell(sl.x, sl.z);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(sl);
  }
  const fits = (sl, T) => {
    const b = box2(sl, T), c = Math.cos(b.a), s = Math.sin(b.a);
    for (const [lx, lz] of [[1, 1], [-1, 1], [1, -1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ox = lx * (b.hx - 0.1), oz = lz * (b.hz - 0.1);
      if (inBuilding(b.x + ox * c + oz * s, b.z - ox * s + oz * c)) return null;
    }
    const gx = Math.floor(sl.x / S), gz = Math.floor(sl.z / S);
    for (let i = gx - 1; i <= gx + 1; i++) for (let j = gz - 1; j <= gz + 1; j++) for (const o of grid.get(i * 65536 + j) || []) if (o !== sl && overlap(b, o.box)) return null;
    return b;
  };
  for (const cls of ['car', 'bus']) {
    const mine = slots.filter((sl) => sl.cls === cls).sort((a, b) => hash(a.n * 2 + 1) - hash(b.n * 2 + 1)), B = bag(POOL[cls], mine.length);
    mine.forEach((sl, i) => (sl.first = B[i]));
  }
  for (const sl of slots) {
    const pool = POOL[sl.cls], first = sl.first;
    const order = [first, ...pool.filter((T) => T !== first && T.L < first.L).sort((a, b) => b.L - a.L)];
    let T = order[order.length - 1], b = box2(sl, T);
    for (const t of order) {
      const f = fits(sl, t);
      if (f) { T = t; b = f; break; }
    }
    sl.box = b;
    const paintIx = Math.floor(hash(sl.n * 2 + 2) * T.paints.length);
    place(geo(T.kind + paintIx, () => T.make(T.paints[paintIx])), T, paintIx, b.x, b.z, sl.a);
  }
  const mesh = new THREE.BatchedMesh(Math.max(1, count), Math.max(1, verts), 0, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.name = 'vehicles';
  for (const g of geos) g.id = mesh.addGeometry(g.geo);
  for (const it of list) {
    it.id = mesh.addInstance(it.g.id);
    mesh.setMatrixAt(it.id, matrix(it));
    mesh.setVisibleAt(it.id, false);
    it.on = false;
  }
  group.add(mesh);

  let fx = Infinity, fz = Infinity;
  return {
    count: { car: V.car.length / 3, bus: V.bus.length / 3 },
    materials: [mat],
    items: list,
    kinds: TYPES,
    pose(it) {
      mesh.setMatrixAt(it.id, matrix(it));
      if (!it.on) mesh.setVisibleAt(it.id, (it.on = true));
      solidify(it);
    },
    near(x, z, fn) {
      colliders.query(x - 4, z - 4, x + 4, z + 4, (s) => { if (s.d?.veh) fn(s.d.veh); }, ARCH);
    },
    solid(it, on) {
      for (const shape of it.shapes) shape.f = on ? ARCH : 0;
    },
    update(focus) {
      if (!focus || Math.abs(focus.x - fx) + Math.abs(focus.z - fz) < 8) return;
      fx = focus.x;
      fz = focus.z;
      for (const it of list) {
        const on = Math.abs(it.x - fx) < RANGE && Math.abs(it.z - fz) < RANGE;
        if (on !== it.on) mesh.setVisibleAt(it.id, (it.on = on));
      }
    },
  };
}
