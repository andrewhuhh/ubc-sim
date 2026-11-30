import * as THREE from 'three';
import { heightAt } from './terrain.js';
import { colliders, ARCH } from './colliders.js';
import { bake } from './furniture.js';

const RANGE = 220;
const PAINTS = ['#e9ecee', '#a9b0b6', '#24272b', '#2c3f66', '#8e2a2a', '#5d6b74', '#c9c2b0'].map((c) => new THREE.Color(c));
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

function car({ L, W, y0, body, cab, cabLen, cabZ, front, back, r, wz }) {
  return (paint) => {
    const parts = [[box(W, body, L), at(0, y0 + body / 2, 0), paint], [cabin(W - 0.12, cab, cabLen, front, back), at(0, y0 + body + cab / 2, cabZ), C.glass]];
    const roofLen = cabLen - front - back;
    parts.push([box((W - 0.12) * 0.86 - 0.04, 0.05, roofLen - 0.06), at(0, y0 + body + cab + 0.02, cabZ + (back - front) / 2), paint]);
    for (const s of [-1, 1]) {
      parts.push([box(0.36, 0.12, 0.04), at(s * (W / 2 - 0.3), y0 + body - 0.16, L / 2 + 0.01), C.lamp]);
      parts.push([box(0.34, 0.12, 0.04), at(s * (W / 2 - 0.28), y0 + body - 0.14, -L / 2 - 0.01), C.tail]);
    }
    parts.push([box(W + 0.02, 0.14, L + 0.04), at(0, y0 + 0.07, 0), C.trim]);
    wheels(parts, W / 2 - 0.12, r, [wz, -wz]);
    return parts;
  };
}

const CARS = [
  { L: 4.6, W: 1.84, y0: 0.24, body: 0.62, cab: 0.5, cabLen: 2.5, cabZ: -0.25, front: 0.7, back: 0.45, r: 0.32, wz: 1.42 },
  { L: 4.0, W: 1.78, y0: 0.24, body: 0.62, cab: 0.54, cabLen: 2.4, cabZ: -0.5, front: 0.75, back: 0.18, r: 0.31, wz: 1.26 },
  { L: 4.75, W: 1.92, y0: 0.32, body: 0.74, cab: 0.6, cabLen: 3.0, cabZ: -0.45, front: 0.6, back: 0.16, r: 0.38, wz: 1.48 },
].map((d, i) => {
  const top = d.y0 + d.body + d.cab;
  return {
    kind: ['sedan', 'hatch', 'suv'][i], make: car(d), L: d.L, W: d.W, H: top, z0: -d.L / 2, z1: d.L / 2, axles: [d.wz, -d.wz], track: d.W - 0.24, seat: [0.4, d.cabZ + 0.05, d.y0 - 0.34],
    solids: [[0, 0, d.W / 2, d.L / 2, d.y0 + d.body], [0, d.cabZ, d.W / 2 - 0.1, d.cabLen / 2 - 0.2, top]],
  };
});
export const KINDS = ['sedan', 'hatch', 'suv', 'bus'];

function busSection(parts, len, z, frontCap, rearCap) {
  parts.push([box(2.55, 2.7, len), at(0, 0.32 + 1.35, z), C.white]);
  parts.push([box(2.57, 0.5, len + 0.02), at(0, 0.6, z), C.navy]);
  parts.push([box(2.58, 1.0, len - 0.9), at(0, 2.05, z - 0.1), C.glass]);
  parts.push([box(1.5, 0.28, len * 0.4), at(0, 3.16, z), C.roof]);
  if (frontCap) {
    parts.push([box(2.3, 1.5, 0.04), at(0, 1.95, z + len / 2 + 0.01), C.glass]);
    parts.push([box(1.7, 0.28, 0.05), at(0, 2.86, z + len / 2 + 0.01), C.sign]);
    for (const s of [-1, 1]) parts.push([box(0.3, 0.14, 0.04), at(s * 0.95, 0.78, z + len / 2 + 0.02), C.lamp]);
  }
  if (rearCap) for (const s of [-1, 1]) parts.push([box(0.24, 0.3, 0.04), at(s * 1.05, 1.0, z - len / 2 - 0.01), C.tail]);
}

const BUS = {
  kind: 'bus', L: 18.3, W: 2.56, H: 3.3, z0: -9.15, z1: 9.15, axles: [7.1, 0.9], wheels: [7.1, -7.3], track: 2.24, seat: [0.7, 7.9, 0.55],
  make() {
    const parts = [];
    busSection(parts, 11.4, 3.45, true, false);
    busSection(parts, 6.3, -6.0, false, true);
    parts.push([box(2.35, 2.55, 0.66), at(0, 1.62, -2.48), C.bellows]);
    wheels(parts, 1.12, 0.5, [7.1, 0.9, -7.3]);
    return parts;
  },
  solids: [[0, 3.45, 1.28, 5.7, 3.05], [0, -5.35, 1.28, 6.95, 3.05]],
};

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
  for (let i = 0; i + 2 < V.car.length; i += 3) {
    const h = (Math.imul(i + 7, 2654435761) >>> 0) / 4294967296, T = CARS[Math.floor(h * 3) % 3], paintIx = Math.floor(((h * 3) % 1) * PAINTS.length);
    place(geo(T.kind + paintIx, () => T.make(PAINTS[paintIx])), T, paintIx, V.car[i], V.car[i + 1], (V.car[i + 2] * Math.PI) / 180);
  }
  for (let i = 0; i + 2 < V.bus.length; i += 3) place(geo('bus', BUS.make), BUS, 0, V.bus[i], V.bus[i + 1], (V.bus[i + 2] * Math.PI) / 180);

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
    kinds: [...CARS, BUS],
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
