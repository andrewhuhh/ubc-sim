import * as THREE from 'three';
import { heightAt } from './terrain.js';
import { pointInRing } from './physics.js';
import { isClear, clearNear, nearestPath, offRoad } from './clear.js';
import { treeSpec, SPECIES, TRUNK } from './trees.js';
import { colliders, ARCH, POST, WALL } from './colliders.js';
import { bindings as K } from '../core/bindings.js';
import { tag } from './props.js';
import { classOf, BREAKABLE } from './propdata.js';
import { bake } from './bake.js';

export { bake };

const RANGE = 150;
const COLORS = {
  wood: '#9a6a44', woodDark: '#7a5236', iron: '#33383c', steel: '#a3abb0', green: '#2f4b3c', greenLid: '#22362b',
  blue: '#2c5d9e', red: '#c22a2a', concrete: '#bdb8ae', yellow: '#e2b23a', black: '#24282b', navy: '#1f3f7a', light: '#d9e4ea', sign: '#2f3e4a',
};
const C = Object.fromEntries(Object.entries(COLORS).map(([k, v]) => [k, new THREE.Color(v)]));

const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(1, 1, 1);
const at = (x, y, z, ry = 0, rx = 0, rz = 0) => new THREE.Matrix4().compose(_v.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s);
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (r0, r1, h, n = 10) => new THREE.CylinderGeometry(r0, r1, h, n);

function benchFrame(parts, x, back) {
  parts.push([box(0.06, 0.58, 0.06), at(x, 0.14, 0.17), C.iron]);
  parts.push([box(0.06, back ? 1.0 : 0.58, 0.06), at(x, back ? 0.34 : 0.14, back ? -0.2 : -0.17, 0, back ? -0.12 : 0), C.iron]);
  parts.push([box(0.065, 0.05, 0.46), at(x, 0.39, 0), C.iron]);
  if (back) parts.push([box(0.065, 0.04, 0.44), at(x, 0.64, -0.01), C.iron]);
}

/** Each model's parts and its colliders, `solids`: [ox, oz, half x or radius, half z, y0, y1, flags], with 'cyl' last for a cylinder. */
const MODELS = {
  bench() {
    const parts = [];
    for (const z of [0.15, 0.01, -0.13]) parts.push([box(1.8, 0.04, 0.12), at(0, 0.43, z), C.wood]);
    for (const y of [0.6, 0.76]) parts.push([box(1.8, 0.1, 0.035), at(0, y, -0.235 - (y - 0.6) * 0.12, 0, -0.12), C.wood]);
    for (const x of [-0.75, 0.75]) benchFrame(parts, x, true);
    return { parts, solids: [[0, 0.01, 0.9, 0.23, 0, 0.45, ARCH], [0, -0.25, 0.9, 0.05, 0, 0.86, POST | WALL]], seat: { z: 0.04, half: 0.62, y: 0.45 } };
  },
  seat() {
    const parts = [];
    for (const z of [0.18, 0.06, -0.06, -0.18]) parts.push([box(1.8, 0.04, 0.1), at(0, 0.43, z), C.wood]);
    for (const x of [-0.75, 0.75]) benchFrame(parts, x, false);
    return { parts, solids: [[0, 0, 0.9, 0.24, 0, 0.45, ARCH]], seat: { z: 0, half: 0.62, y: 0.45 } };
  },
  picnic() {
    const parts = [];
    parts.push([box(1.8, 0.05, 0.76), at(0, 0.74, 0), C.wood]);
    for (const z of [-0.62, 0.62]) parts.push([box(1.8, 0.04, 0.26), at(0, 0.45, z), C.wood]);
    for (const x of [-0.68, 0.68]) {
      for (const s of [-1, 1]) parts.push([box(0.07, 0.86, 0.07), at(x, 0.36, s * 0.26, 0, s * 0.62), C.woodDark]);
      parts.push([box(0.07, 0.06, 1.5), at(x, 0.41, 0), C.woodDark]);
    }
    return {
      parts,
      solids: [[0, 0, 0.9, 0.38, 0, 0.77, ARCH], [0, -0.62, 0.9, 0.13, 0, 0.47, ARCH], [0, 0.62, 0.9, 0.13, 0, 0.47, ARCH]],
      seats: [{ z: 0.62, half: 0.62, y: 0.47, flip: true }, { z: -0.62, half: 0.62, y: 0.47 }],
    };
  },
  rack() {
    const parts = [];
    for (const z of [-0.32, 0.32]) {
      parts.push([cyl(0.03, 0.03, 0.85, 6), at(0, 0.425, z), C.steel]);
      parts.push([box(0.14, 0.012, 0.14), at(0, 0.006, z), C.steel]);
    }
    parts.push([cyl(0.03, 0.03, 0.52, 6), at(0, 0.91, 0, 0, Math.PI / 2), C.steel]);
    for (const s of [-1, 1]) parts.push([new THREE.TorusGeometry(0.06, 0.03, 4, 6, Math.PI / 2), at(0, 0.85, s * 0.26, Math.PI / 2, 0, s > 0 ? 0 : Math.PI / 2), C.steel]);
    parts.push([box(0.012, 0.05, 0.64), at(0, 0.3, 0), C.steel]);
    return { parts, solids: [[0, 0, 0.04, 0.35, 0, 0.94, POST]] };
  },
  bin() {
    const parts = [[cyl(0.27, 0.25, 0.86, 12), at(0, 0.38, 0), C.green], [cyl(0.29, 0.29, 0.07, 12), at(0, 0.84, 0), C.greenLid], [cyl(0.275, 0.275, 0.05, 12), at(0, 0.6, 0), C.greenLid]];
    return { parts, solids: [[0, 0, 0.29, 0, 0, 0.88, POST, 'cyl']] };
  },
  recycle() {
    const parts = [[box(1.3, 1.0, 0.5), at(0, 0.45, 0), C.concrete]];
    [C.blue, C.green, C.black].forEach((c, i) => {
      parts.push([box(0.4, 0.06, 0.52), at((i - 1) * 0.43, 0.98, 0), c]);
      parts.push([box(0.26, 0.1, 0.02), at((i - 1) * 0.43, 0.8, 0.26), c]);
    });
    return { parts, solids: [[0, 0, 0.65, 0.26, 0, 1.01, ARCH]] };
  },
  dumpster() {
    const parts = [[box(1.9, 1.1, 1.1), at(0, 0.5, 0), C.green]];
    for (const x of [-0.47, 0.47]) parts.push([box(0.92, 0.05, 1.16), at(x, 1.1, 0.02, 0, 0.08), C.black]);
    return { parts, solids: [[0, 0, 0.95, 0.56, 0, 1.15, ARCH]] };
  },
  bollard() {
    const parts = [[cyl(0.1, 0.11, 1.05, 10), at(0, 0.38, 0), C.iron], [cyl(0.104, 0.104, 0.08, 10), at(0, 0.74, 0), C.yellow], [new THREE.SphereGeometry(0.1, 10, 4, 0, Math.PI * 2, 0, Math.PI / 2), at(0, 0.9, 0), C.iron]];
    return { parts, solids: [[0, 0, 0.11, 0, 0, 0.98, POST, 'cyl']] };
  },
  water() {
    const parts = [[box(0.3, 1.0, 0.3), at(0, 0.36, 0), C.steel], [cyl(0.23, 0.17, 0.1, 12), at(0, 0.9, 0.06), C.light]];
    return { parts, solids: [[0, 0, 0.24, 0, 0, 0.95, POST, 'cyl']] };
  },
  post() {
    const parts = [[box(0.5, 1.2, 0.44), at(0, 0.45, 0), C.red], [new THREE.CylinderGeometry(0.25, 0.25, 0.44, 12, 1, false, 0, Math.PI), at(0, 1.05, 0, 0, Math.PI / 2, Math.PI / 2), C.red], [box(0.3, 0.03, 0.02), at(0, 0.95, 0.225), C.black]];
    return { parts, solids: [[0, 0, 0.25, 0.22, 0, 1.3, POST]] };
  },
  sos() {
    const parts = [[box(0.3, 2.55, 0.3), at(0, 1.13, 0), C.navy], [box(0.22, 0.55, 0.02), at(0, 1.35, 0.155), C.yellow], [cyl(0.13, 0.13, 0.24, 10), at(0, 2.52, 0), C.light], [cyl(0.16, 0.16, 0.05, 10), at(0, 2.66, 0), C.navy]];
    return { parts, solids: [[0, 0, 0.16, 0.16, 0, 2.7, POST]] };
  },
  phone() {
    const parts = [[box(0.12, 1.3, 0.12), at(0, 0.5, 0), C.steel], [box(0.5, 0.65, 0.35), at(0, 1.4, 0.05), C.steel], [box(0.4, 0.45, 0.02), at(0, 1.4, 0.23), C.black]];
    return { parts, solids: [[0, 0.05, 0.25, 0.2, 0, 1.75, POST]] };
  },
  vending() {
    const parts = [[box(0.9, 1.85, 0.75), at(0, 0.85, 0), C.blue], [box(0.6, 1.2, 0.02), at(-0.08, 1.1, 0.38), C.light], [box(0.16, 0.5, 0.02), at(0.33, 1.1, 0.38), C.black]];
    return { parts, solids: [[0, 0, 0.45, 0.38, 0, 1.78, ARCH]] };
  },
  board() {
    const parts = [];
    for (const x of [-0.68, 0.68]) parts.push([box(0.08, 2.15, 0.08), at(x, 0.93, 0), C.woodDark]);
    parts.push([box(1.4, 0.95, 0.06), at(0, 1.45, 0), C.sign], [box(1.44, 0.99, 0.03), at(0, 1.45, -0.03), C.woodDark], [box(1.6, 0.05, 0.3), at(0, 2.02, 0), C.woodDark]);
    return { parts, solids: [[-0.68, 0, 0.05, 0.05, 0, 2.0, POST], [0.68, 0, 0.05, 0.05, 0, 2.0, POST], [0, 0, 0.72, 0.05, 0.97, 1.95, POST]] };
  },
  fixit() {
    const parts = [[cyl(0.05, 0.06, 1.55, 8), at(0, 0.62, 0), C.blue], [box(0.55, 0.06, 0.06), at(0.24, 1.33, 0), C.blue], [cyl(0.04, 0.04, 0.7, 6), at(0.3, 0.35, 0.25), C.steel]];
    return { parts, solids: [[0, 0, 0.08, 0, 0, 1.4, POST, 'cyl']] };
  },
};

/** The prop kind (world/propdata.js) of each piece of furniture that answers a hit; the rest is hard. */
const KIND = { bollard: 'bollard', bin: 'bin', board: 'sign', sos: 'sign', fixit: 'sign', phone: 'sign' };

const CLEAR = { bench: 0.9, seat: 0.9, bollard: 0.15, picnic: 1.3, rack: 0.9, bin: 0.45, recycle: 0.6, dumpster: 1.0, water: 0.4, post: 0.4, sos: 0.35, phone: 0.35, vending: 0.6, board: 0.75, fixit: 0.5 };

function context(data) {
  const G = 30, blds = new Map(), trees = new Map();
  const put = (map, ix, iz, v) => {
    const k = ix * 65536 + iz;
    let a = map.get(k);
    if (!a) map.set(k, (a = []));
    a.push(v);
  };
  for (const b of data.buildings) {
    if ((b.m || 0) > 2) continue;
    let minx = Infinity, minz = Infinity, maxx = -Infinity, maxz = -Infinity;
    for (let i = 0; i < b.p.length; i += 2) {
      minx = Math.min(minx, b.p[i]); maxx = Math.max(maxx, b.p[i]);
      minz = Math.min(minz, b.p[i + 1]); maxz = Math.max(maxz, b.p[i + 1]);
    }
    const e = { b, minx, minz, maxx, maxz };
    for (let ix = Math.floor(minx / G); ix <= Math.floor(maxx / G); ix++) for (let iz = Math.floor(minz / G); iz <= Math.floor(maxz / G); iz++) put(blds, ix, iz, e);
  }
  for (const t of data.trees) put(trees, Math.floor(t[0] / G), Math.floor(t[1] / G), t);
  const near = (map, x, z, fn) => {
    const ix = Math.floor(x / G), iz = Math.floor(z / G);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const v of map.get((ix + i) * 65536 + iz + j) || []) fn(v);
  };
  return {
    inside(x, z, pad = 0) {
      let hit = false;
      near(blds, x, z, (e) => {
        if (hit || x < e.minx - pad || x > e.maxx + pad || z < e.minz - pad || z > e.maxz + pad) return;
        if (pointInRing(e.b.p, x, z)) hit = true;
        else if (pad > 0) for (const [dx, dz] of [[pad, 0], [-pad, 0], [0, pad], [0, -pad]]) if (pointInRing(e.b.p, x + dx, z + dz)) hit = true;
      });
      return hit;
    },
    trunk(x, z, r) {
      let hit = false;
      near(trees, x, z, (t) => { if (!hit && Math.hypot(t[0] - x, t[1] - z) < r) hit = true; });
      return hit;
    },
  };
}

function handPlaced(data, ctx, list) {
  const taken = (x, z, d, kinds) => list.some((it) => kinds.includes(it.k) && Math.hypot(it.x - x, it.z - z) < d);
  const free = (x, z) => !ctx.inside(x, z, 1.2) && !ctx.trunk(x, z, 2.2) && !taken(x, z, 3, Object.keys(MODELS));
  for (const r of data.roads) {
    if (!/^Main Mall/.test(r.n || '') || r.w < 5) continue;
    let carry = 14, side = 1;
    for (let i = 0; i + 3 < r.p.length; i += 2) {
      const ax = r.p[i], az = r.p[i + 1], dx = r.p[i + 2] - ax, dz = r.p[i + 3] - az, len = Math.hypot(dx, dz);
      if (len < 0.5) continue;
      const ux = dx / len, uz = dz / len;
      for (let u = carry; u < len; u += 34) {
        for (const s of [side, -side]) {
          const off = r.w / 2 + CLEAR.bench + 0.1, x = ax + ux * u - uz * off * s, z = az + uz * u + ux * off * s;
          if (!free(x, z) || taken(x, z, 14, ['bench', 'seat']) || !isClear(x, z, CLEAR.bench)) continue;
          const h = Math.atan2(uz * s, -ux * s);
          list.push({ k: 'bench', x, z, h, n: 0, hand: 'mall' });
          const bx = x + ux * 1.5, bz = z + uz * 1.5;
          if (s === side && !ctx.inside(bx, bz, 1) && !ctx.trunk(bx, bz, 1.4) && isClear(bx, bz, CLEAR.bin)) list.push({ k: 'bin', x: bx, z: bz, h, n: 0, hand: 'mall' });
        }
        side = -side;
      }
      carry = (carry - len) % 34;
      if (carry < 0) carry += 34;
    }
  }
  const nest = data.buildings.find((b) => b.n === 'AMS Student Nest');
  if (!nest) return;
  let nx = 0, nz = 0;
  for (let i = 0; i < nest.p.length; i += 2) { nx += nest.p[i]; nz += nest.p[i + 1]; }
  nx /= nest.p.length / 2;
  nz /= nest.p.length / 2;
  const plaza = data.areas
    .filter((a) => a.t === 'plaza')
    .map((a) => {
      let x = 0, z = 0;
      for (let i = 0; i < a.p.length; i += 2) { x += a.p[i]; z += a.p[i + 1]; }
      return { a, d: Math.hypot(x / (a.p.length / 2) - nx, z / (a.p.length / 2) - nz) };
    })
    .filter((e) => e.d < 90)
    .sort((p, q) => p.d - q.d)[0]?.a;
  if (!plaza) return;
  let minx = Infinity, minz = Infinity, maxx = -Infinity, maxz = -Infinity;
  for (let i = 0; i < plaza.p.length; i += 2) {
    minx = Math.min(minx, plaza.p[i]); maxx = Math.max(maxx, plaza.p[i]);
    minz = Math.min(minz, plaza.p[i + 1]); maxz = Math.max(maxz, plaza.p[i + 1]);
  }
  const want = [['picnic', 5], ['bench', 3], ['rack', 2], ['recycle', 1]];
  const cands = [];
  for (let x = minx + 3; x < maxx - 3; x += 6.5) for (let z = minz + 3; z < maxz - 3; z += 6.5) {
    if (!pointInRing(plaza.p, x, z) || ctx.inside(x, z, 2.5) || ctx.trunk(x, z, 2.5) || taken(x, z, 4, Object.keys(MODELS)) || !isClear(x, z, CLEAR.picnic, plaza)) continue;
    cands.push({ x, z, d: Math.hypot(x - nx, z - nz) });
  }
  cands.sort((a, b) => a.d - b.d);
  let i = 0;
  for (const [k, n] of want) for (let j = 0; j < n && i < cands.length; j++, i++) list.push({ k, x: cands[i].x, z: cands[i].z, h: Math.atan2(nx - cands[i].x, nz - cands[i].z), n: k === 'rack' ? 10 : 0, hand: 'nest' });
}

export function addFurniture(data, group, paint, extra = []) {
  const ctx = context(data);
  const list = [];
  for (const [k, arr] of Object.entries(data.furniture || {})) {
    if (!MODELS[k]) continue;
    for (let i = 0; i + 3 < arr.length; i += 4) {
      let x = arr[i], z = arr[i + 1];
      const r = CLEAR[k] ?? 0.5, c = nearestPath(x, z);
      if (c && c.d < c.hw + r && c.d > 1e-3) {
        x = c.px + ((x - c.px) / c.d) * (c.hw + r);
        z = c.pz + ((z - c.pz) / c.d) * (c.hw + r);
      }
      const spot = clearNear(x, z, r);
      if (!spot) continue;
      [x, z] = spot;
      const f = nearestPath(x, z);
      const h = arr[i + 2] >= 0 ? Math.PI - (arr[i + 2] * Math.PI) / 180 : f ? Math.atan2(f.px - x, f.pz - z) : 0;
      list.push({ k, x, z, h, n: arr[i + 3] });
    }
  }
  handPlaced(data, ctx, list);
  for (const it of extra) if (!ctx.inside(it.x, it.z, 0.3)) list.push(it);

  const mat = paint(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.12 }));
  const types = {};
  for (const [k, make] of Object.entries(MODELS)) types[k] = { ...make(), items: [] };
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  const place = (T, x, z, h, y) => {
    q.setFromAxisAngle(up, h);
    const it = { x, z, m: m4.compose(p.set(x, y, z), q, one).clone() };
    T.items.push(it);
    return it;
  };
  let total = 0;
  for (const it of list) {
    const staples = it.k === 'rack' ? Math.max(2, Math.min(8, Math.round((it.n || 6) / 2))) : 1;
    const at = offRoad(it.x, it.z, Math.max(CLEAR[it.k] ?? 0.5, staples * 0.445 + 0.1), 4);
    if (!at) continue;
    [it.x, it.z] = at;
    const T = types[it.k], y = heightAt(it.x, it.z), c = Math.cos(it.h), s = Math.sin(it.h);
    const W = (ox, oz) => [it.x + ox * c + oz * s, it.z - ox * s + oz * c];
    for (let k = 0; k < staples; k++) {
      const [x, z] = W((k - (staples - 1) / 2) * 0.89, 0);
      const item = place(T, x, z, it.h, y), shapes = [];
      for (const sd of T.solids) {
        const [cx, cz] = W(sd[0] + (k - (staples - 1) / 2) * 0.89, sd[1]);
        if (sd[7] === 'cyl') shapes.push(colliders.cyl(cx, cz, sd[2], y + sd[4], y + sd[5], sd[6]));
        else {
          const shape = colliders.obb(cx, cz, c, -s, sd[2], sd[3], y + sd[4], y + sd[5], sd[6]);
          shapes.push(shape);
          const seats = T.seat ? [T.seat] : T.seats;
          const seat = seats?.find((st) => Math.abs(st.z - sd[1]) < 0.1);
          if (seat) {
            const [sx, sz] = W(0, seat.z);
            const hh = seat.flip ? it.h + Math.PI : it.h;
            shape.d = { seat: { x: sx, z: sz, ux: c, uz: -s, half: seat.half, h: hh, y: y + seat.y, ground: y } };
          }
        }
      }
      if (KIND[it.k] && classOf(KIND[it.k]) !== BREAKABLE) tag(shapes, KIND[it.k]);
      else if (KIND[it.k]) {
        const h = Math.max(...T.solids.map((sd) => sd[5]));
        tag(shapes, KIND[it.k], {
          x, y, z, h, m: item.m, model: 'furniture:' + it.k, rest: Math.PI / 2 - Math.atan2(T.solids[0][2], h),
          make: () => new THREE.Mesh(T.geo, mat),
          hide: () => { item.down = true; mesh.setVisibleAt(item.id, (item.on = false)); },
          show: () => { item.down = false; fx = Infinity; },
        });
      }
      total++;
    }
  }

  const used = Object.values(types).filter((T) => T.items.length);
  for (const T of used) T.geo = bake(T.parts);
  const verts = used.reduce((s, T) => s + T.geo.attributes.position.count, 0);
  const mesh = new THREE.BatchedMesh(total, verts, 0, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.perObjectFrustumCulled = mesh.sortObjects = false;
  mesh.name = 'furniture';
  const items = [];
  for (const T of used) {
    const gid = mesh.addGeometry(T.geo);
    for (const it of T.items) {
      it.id = mesh.addInstance(gid);
      mesh.setMatrixAt(it.id, it.m);
      mesh.setVisibleAt(it.id, false);
      it.on = false;
      items.push(it);
    }
  }
  group.add(mesh);

  let fx = Infinity, fz = Infinity;
  return {
    count: total,
    items: list,
    materials: [mat],
    update(focus) {
      if (!focus || Math.abs(focus.x - fx) + Math.abs(focus.z - fz) < 8) return;
      fx = focus.x;
      fz = focus.z;
      for (const it of items) {
        const on = !it.down && Math.abs(it.x - fx) < RANGE && Math.abs(it.z - fz) < RANGE;
        if (on !== it.on) mesh.setVisibleAt(it.id, (it.on = on));
      }
    },
  };
}

/** Trunks: deciduous ones thinner than SAPLING m snap under a vehicle, the rest rebound it (world/propdata.js). */
const SAPLING = 0.28;
export function addTreeColliders(trees, forest) {
  trees.forEach((t, i) => {
    const { sp, s, sy } = treeSpec(t);
    const g = heightAt(t[0], t[1]), r = TRUNK[sp] * s, h = SPECIES[sp].H * sy;
    const shape = colliders.cyl(t[0], t[1], r, g - 0.3, g + Math.max(2.4, h * 0.6), POST);
    if (SPECIES[sp].conifer || r >= SAPLING) return tag([shape], 'tree');
    tag([shape], 'sapling', { x: t[0], y: g, z: t[1], h, m: forest.matrix(i), model: 'tree:' + i, make: () => forest.make(i), hide: () => forest.hide(i), show: () => forest.show(i) });
  });
}

/** How far (m) above a bed's top a lying body's root sits, so its back rests on it. */
const LIE_BACK = 0.13;

export class Seats {
  constructor(ctx) {
    this.ctx = ctx;
    this.seat = null;
    this.spot = { x: 0, z: 0, h: 0, y: 0, ground: 0, shape: null };
    this.cand = null;
    this.checkedAt = 0;
    addEventListener('keydown', (e) => {
      if (!K.is(e, 'interact') || e.repeat || this.ctx.state() !== 'play' || this.ctx.clubs?.table || ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target?.tagName)) return;
      if (this.seat) this.press();
      else if (this.find()) this.sit();
      else return;
      e.stopImmediatePropagation();
    });
  }

  get sitting() {
    return !!this.seat;
  }

  get prompt() {
    if (this.seat) return K.hint('interact') + ' ' + (this.seat.use?.prompt() || 'Stand up');
    const now = performance.now();
    if (now - this.checkedAt > 150) {
      this.checkedAt = now;
      this.cand = this.find();
    }
    return this.cand ? K.hint('interact') + ' Sit' : '';
  }

  find() {
    const { player: P, interiors, clubs, fishing, bikeNear } = this.ctx;
    if (P.riding || P.driving || P.swimming || !P.grounded || interiors.inside || interiors.prompt || clubs.prompt || fishing.equipped || fishing.prompt || bikeNear()) return null;
    let best = null, bd = 1.25;
    colliders.query(P.pos.x - 1.6, P.pos.z - 1.6, P.pos.x + 1.6, P.pos.z + 1.6, (sh) => {
      const st = sh.d?.seat;
      if (!st || Math.abs(st.ground - P.pos.y) > 0.7) return;
      const u = Math.max(-st.half, Math.min(st.half, (P.pos.x - st.x) * st.ux + (P.pos.z - st.z) * st.uz));
      const x = st.x + st.ux * u, z = st.z + st.uz * u, d = Math.hypot(P.pos.x - x, P.pos.z - z);
      if (d < bd) {
        bd = d;
        best = this.spot;
        Object.assign(best, { x, z, h: st.h, y: st.y, ground: st.ground, shape: sh });
      }
    });
    return best && (this.ctx.vehicleDist?.() ?? Infinity) >= bd ? best : null;
  }

  /**
   * Sits on the nearest seat, or on a given spot: a festival table's stool, which carries `table` and the `rise` point to
   * stand up to, or a residence room's chair or bed (activities/residences/units.js); a `lie` spot lays the player along
   * `h` with the feet at `feet`, their middle at (x, y, z). A spot's `use` ({ prompt(), press() }) takes E while its
   * press answers true (a meal on the table, activities/venues/hotpot.js); moving off always stands.
   */
  sit(spot = this.spot) {
    const { player: P, sound } = this.ctx;
    this.seat = { ...spot };
    P.seat = this.seat;
    P.vel.set(0, 0, 0);
    P.heading = this.seat.h;
    this.place();
    sound?.land?.(0.25, 'indoor');
  }

  /** Puts the player on the seat: hips on it, or (a `lie` spot: a bed) lying along it at its middle. */
  place() {
    const P = this.ctx.player, st = this.seat;
    if (st.lie) P.pos.set(st.x, st.y, st.z);
    else P.pos.set(st.x + Math.sin(st.h) * 0.06, st.y - 0.45, st.z + Math.cos(st.h) * 0.06);
  }

  /** E while seated: the seat's own use, else standing up. */
  press() {
    if (!this.seat.use?.press()) this.stand();
  }

  stand() {
    const { player: P, physics, avatar } = this.ctx;
    const st = this.seat;
    this.seat = P.seat = null;
    if (st.lie) avatar.root.rotation.set(0, st.h, 0, 'XYZ');
    if (st.rise) P.pos.set(st.rise.x, st.ground, st.rise.z);
    else P.pos.set(st.x + Math.sin(st.h) * 0.62, st.ground, st.z + Math.cos(st.h) * 0.62);
    physics.resolve(P.pos, 0.36, 1.7);
    P.grounded = true;
    this.cand = null;
  }

  hold(leave) {
    if (!this.seat) return false;
    if (leave) {
      this.stand();
      return false;
    }
    const { player: P, avatar } = this.ctx;
    const st = this.seat;
    if (P.seat !== st || Math.abs(P.pos.x - st.x) + Math.abs(P.pos.z - st.z) > 1) {
      this.seat = P.seat = null;
      if (st.lie) avatar.root.rotation.set(0, st.h, 0, 'XYZ');
      return false;
    }
    this.place();
    P.vel.set(0, 0, 0);
    P.grounded = true;
    P.air = 0;
    P.heading = st.h;
    if (st.lie) {
      avatar.queue('lie');
      avatar.root.position.set(st.feet.x, st.y + LIE_BACK, st.feet.z);
      avatar.root.rotation.set(-Math.PI / 2, st.h, 0, 'YXZ');
      return true;
    }
    avatar.queue('sit', 0, { bench: true });
    avatar.root.position.copy(P.pos);
    avatar.root.rotation.set(0, st.h, 0);
    return true;
  }
}
