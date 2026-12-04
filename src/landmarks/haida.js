// The Haida House complex on the Museum of Anthropology grounds (Bill Reid and Doug Cranmer, 1958 to 1962): a low cedar
// plank family house with its frontal pole and oval doorway, the smaller mortuary house, and the free-standing memorial
// and mortuary poles on the shell apron facing north over the reflecting pool, all weathered grey cedar with faded paint. It
// replaces the two OSM blocks the generic builder would draw in brick and glass (prepareHaida) and the generic poles
// artworks.js would carve at the village's pole points (haidaPole).

import * as THREE from 'three';
import { heightAt } from '../world/terrain.js';
import { colliders, POST } from '../world/colliders.js';

const VILLAGE = [-1178, -952], REACH = 40, GROUP = 'haida';
const GREY = '#a7a195', DARK = '#6c665d', PLANK = ['#9a9488', '#a39d90', '#938d84', '#aca699', '#8d877d'], BLACK = '#242322', RED = '#86463a', TEAL = '#506f69', SHELL = '#dcd8cc';
const POLES = [[-1195.3, -945.6, 'tall'], [-1187.5, -963.6, 'double'], [-1171.5, -955.9, 'box'], [-1163.2, -954.5, 'memorial']];

const [X0, X1, Z0, Z1] = [-1199, -1156, -969, -947];
const onApron = (x, z) => ((2 * (x - X0)) / (X1 - X0) - 1) ** 2 + ((2 * (z - Z0)) / (Z1 - Z0) - 1) ** 2 < 1.1;
const near = (x, z) => Math.hypot(x - VILLAGE[0], z - VILLAGE[1]) < REACH;
const isHouse = (b) => (b.n === 'Haida House' || b.n === 'Mortuary House') && near(b.p[0], b.p[1]);

/** True for a totem pole point this module carves, so artworks.js leaves it alone. */
export const haidaPole = (p) => p.t === 'totem_pole' && near(p.x, p.z);

/** Clears trees off the shell apron, squares the two village blocks to their bounds and keeps the generic builder off them; physics still stands on the prism. */
export function prepareHaida(data) {
  data.trees = data.trees.filter((t) => !onApron(t[0], t[1]));
  for (const b of data.buildings) {
    if (!isHouse(b)) continue;
    const xs = b.p.filter((_, i) => i % 2 === 0), zs = b.p.filter((_, i) => i % 2 === 1);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
    b.p = [x0, z0, x1, z0, x1, z1, x0, z1];
    Object.assign(b, { skip: true, H: b.n === 'Mortuary House' ? 3.2 : 4.6, lh: 5 });
  }
}

const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpE = new THREE.Euler(), tmpS = new THREE.Vector3(), tmpP = new THREE.Vector3();
const place = (g, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => g.applyMatrix4(tmpM.compose(tmpP.set(x, y, z), tmpQ.setFromEuler(tmpE.set(rx, ry, rz)), tmpS.set(sx, sy, sz)));
const box = (w, h, d, x, y, z, rx, ry, rz) => place(new THREE.BoxGeometry(w, h, d), x, y, z, rx, ry, rz);
const cyl = (r0, r1, h, x, y, z, n = 8, rx, ry, rz) => place(new THREE.CylinderGeometry(r0, r1, h, n), x, y, z, rx, ry, rz);
const ball = (r, x, y, z, sx = 1, sy = 1, sz = 1) => place(new THREE.IcosahedronGeometry(r, 0), x, y, z, 0, 0, 0, sx, sy, sz);

export function addHaida({ data, group, paint }) {
  const houses = data.buildings.filter(isHouse);
  if (!houses.length) return null;
  const list = [], col = new THREE.Color();
  const frame = (x, z, y = heightAt(x, z)) => {
    const M = new THREE.Matrix4().makeRotationY(Math.PI).setPosition(x, y, z);
    const F = (g, hex) => { list.push([g.applyMatrix4(M), hex]); return F; };
    F.cyl = (lx, lz, r, y0, y1) => colliders.cyl(x - lx, z - lz, r, y + y0, y + y1, POST, GROUP);
    return F;
  };
  let seed = 7;
  const shade = () => PLANK[(seed = (seed * 16807) % 2147483647) % PLANK.length];

  const face = (F, y, r, s, { mouth = RED, ears = false, beak = false, z = r * 0.92 } = {}) => {
    F(box(1.5 * r, 0.12 * s, 0.14, 0, y + 0.42 * s, z), DARK);
    for (const sx of [-1, 1]) {
      F(ball(0.2 * s, sx * 0.24 * s, y + 0.12 * s, z, 1.5, 0.75, 0.45), DARK);
      F(ball(0.1 * s, sx * 0.24 * s, y + 0.12 * s, z + 0.06, 1.3, 0.9, 0.5), BLACK);
      F(box(0.4 * s, 0.07 * s, 0.08, sx * 0.24 * s, y + 0.32 * s, z + 0.03, 0, 0, sx * 0.18), BLACK);
      if (ears) F(box(0.22 * s, 0.3 * s, 0.18, sx * 0.36 * s, y + 0.66 * s, z - 0.1), GREY);
    }
    if (beak) F(cyl(0.03, 0.18 * s, 0.85 * s, 0, y - 0.12 * s, z + 0.36 * s, 6, Math.PI / 2), GREY);
    else F(box(0.16 * s, 0.32 * s, 0.24 * s, 0, y - 0.08 * s, z + 0.04), GREY);
    F(box(0.6 * s, 0.12 * s, 0.12, 0, y - 0.38 * s, z + 0.02), mouth);
    F(box(1.6 * r, 0.06, 0.1, 0, y - 0.58 * s, z - 0.04), DARK);
  };
  const shaft = (F, h, r, figs) => {
    F(place(new THREE.CylinderGeometry(r * 0.86, r, h, 10), 0, h / 2, 0, 0, 0, 0, 1, 1, 0.8), GREY);
    F(box(r * 1.6, h, r * 0.2, 0, h / 2, -r * 0.7), DARK);
    for (const f of figs) face(F, f.y, r * 0.8, f.s, f);
    F.cyl(0, 0, r, -0.3, h);
  };
  const watchmen = (F, h, r) => {
    for (const sx of [-1, 0, 1]) {
      const x = sx * r * 0.62;
      F(cyl(0.13, 0.15, 0.55, x, h + 0.27, 0.05, 6), GREY);
      F(ball(0.13, x, h + 0.66, 0.08), GREY);
      F(cyl(0.02, 0.16, 0.3, x, h + 0.88, 0.05, 6), DARK);
      F(cyl(0.08, 0.08, 0.36, x, h + 1.14, 0.05, 6), DARK);
    }
  };

  for (const b of houses) {
    const x0 = b.p[0], z0 = b.p[1], x1 = b.p[4], z1 = b.p[5];
    const W = x1 - x0, D = z1 - z0, big = b.n === 'Haida House';
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const y = Math.min(heightAt(x0, z0), heightAt(x1, z0), heightAt(x0, z1), heightAt(x1, z1), heightAt(cx, cz));
    const F = frame(cx, cz, y);
    const eave = big ? 2.7 : 1.9, ridge = b.H, plank = 0.48;
    const top = (x) => eave + (ridge - eave) * (1 - Math.abs(x) / (W / 2));
    const slope = Math.atan2(ridge - eave, W / 2), run = (W / 2 + 0.6) / Math.cos(slope);
    for (const side of [-1, 1]) {
      for (let x = -W / 2 + plank / 2; x < W / 2; x += plank) {
        const h = top(x) + 0.4;
        F(box(plank - 0.03, h, 0.14, x, h / 2 - 0.4, side * (D / 2)), shade());
      }
      for (let z = -D / 2 + plank / 2; z < D / 2; z += plank) F(box(0.14, eave + 0.4, plank - 0.03, side * (W / 2), (eave - 0.4) / 2, z), shade());
      for (const sz of [-1, 1]) F(box(0.42, eave + 0.5, 0.42, side * (W / 2), (eave + 0.5) / 2 - 0.4, sz * (D / 2)), DARK);
      const mx = side * (W / 2 - 0.6) / 2 + side * 0.3, my = (ridge + eave) / 2 + 0.14 - 0.3 * Math.tan(slope);
      F(box(run, 0.12, D + 1.4, mx, my, 0, 0, 0, -side * slope), '#6e695f');
      for (let z = -D / 2 - 0.5; z <= D / 2 + 0.5; z += 0.62) F(box(run, 0.07, 0.07, mx, my + 0.09, z, 0, 0, -side * slope), DARK);
      F(cyl(0.2, 0.2, D + 2.2, side * (W / 2 - 0.15), eave + 0.12, 0, 7, Math.PI / 2), GREY);
      for (const sz of [-1, 1]) F(box(run, 0.42, 0.1, mx, my - 0.1, sz * (D / 2 + 0.72), 0, 0, -side * slope), GREY);
    }
    F(cyl(0.22, 0.22, D + 1.6, 0, ridge + 0.2, 0, 7, Math.PI / 2), GREY);
    const P = frame(cx, cz - D / 2 - 0.5, y);
    if (big) {
      const h = 11.5, r = 0.62;
      shaft(P, h, r, [
        { y: 2.6, s: 1.25, ears: true },
        { y: 4.4, s: 1.05, beak: true, mouth: BLACK },
        { y: 6.0, s: 1.0, ears: true },
        { y: 7.6, s: 0.95, mouth: TEAL },
        { y: 9.2, s: 0.9, beak: true },
        { y: 10.6, s: 0.8, ears: true, mouth: BLACK },
      ]);
      watchmen(P, h, r);
      P(place(new THREE.CylinderGeometry(0.5, 0.5, 0.3, 16), 0, 0.95, r * 0.72, Math.PI / 2, 0, 0, 0.85, 1, 1.45), BLACK);
      P(box(1.0, 0.1, 0.4, 0, 0.18, r * 0.78), DARK);
    } else {
      shaft(P, 4.4, 0.42, [{ y: 1.3, s: 0.85, ears: true }, { y: 2.9, s: 0.8, beak: true }, { y: 4.0, s: 0.6, mouth: BLACK }]);
    }
  }

  for (const p of data.pois) {
    if (!haidaPole(p)) continue;
    const kind = POLES.find(([x, z]) => Math.hypot(p.x - x, p.z - z) < 2)?.[2] || 'memorial';
    const F = frame(p.x, p.z);
    if (kind === 'tall') {
      shaft(F, 12.5, 0.34, [{ y: 1.4, s: 0.9, ears: true }, { y: 11.6, s: 0.6, beak: true }]);
      for (let y = 3; y < 11; y += 1.1) F(box(0.5, 0.05, 0.08, 0, y, 0.27), DARK);
    } else if (kind === 'double') {
      for (const sx of [-1, 1]) {
        F(box(0.55, 4.2, 0.5, sx * 1.25, 2.1, 0), GREY);
        F(box(0.3, 3.6, 0.06, sx * 1.25, 1.9, 0.27), DARK);
        F.cyl(sx * 1.25, 0, 0.35, -0.3, 4.2);
      }
      F(box(3.5, 1.5, 0.55, 0, 4.85, 0), GREY);
      F(box(3.6, 0.14, 0.6, 0, 5.62, 0), DARK);
      face(F, 4.9, 1.7, 1.3, { z: 0.24 });
    } else if (kind === 'box') {
      shaft(F, 5.0, 0.42, [{ y: 1.3, s: 0.9, ears: true }, { y: 3.0, s: 0.85, mouth: BLACK }]);
      F(box(1.8, 1.6, 0.9, 0, 5.75, 0), GREY);
      F(box(1.9, 0.14, 1.0, 0, 6.6, 0), DARK);
      face(F, 5.7, 0.95, 1.05, { z: 0.42 });
    } else {
      shaft(F, 9.0, 0.45, [{ y: 1.4, s: 1.0, ears: true }, { y: 3.2, s: 0.95, beak: true }, { y: 4.9, s: 0.9, mouth: BLACK }, { y: 6.5, s: 0.85, ears: true }, { y: 8.2, s: 0.75, mouth: TEAL }]);
      watchmen(F, 9.0, 0.45);
    }
  }

  const NX = 22, NZ = 10, apron = [], idx = [];
  for (let i = 0; i <= NX; i++) for (let j = 0; j <= NZ; j++) {
    const x = X0 + ((X1 - X0) * i) / NX, z = Z0 + ((Z1 - Z0) * j) / NZ;
    apron.push(x, heightAt(x, z) + 0.06, z);
  }
  for (let i = 0; i < NX; i++) for (let j = 0; j < NZ; j++) {
    const ex = ((i + 0.5) / NX) * 2 - 1, ez = ((j + 0.5) / NZ) * 2 - 1, a = i * (NZ + 1) + j, b = a + NZ + 1;
    if (ex * ex + ez * ez <= 1.05) idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const ag = new THREE.BufferGeometry();
  ag.setAttribute('position', new THREE.Float32BufferAttribute(apron, 3));
  ag.setIndex(idx);
  ag.computeVertexNormals();
  const shell = new THREE.Mesh(ag, paint(new THREE.MeshStandardMaterial({ color: SHELL, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })));
  shell.receiveShadow = true;
  group.add(shell);

  const pos = [], nor = [], cc = [];
  for (const [geo, hex] of list) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    col.set(hex);
    pos.push(...g.attributes.position.array);
    nor.push(...g.attributes.normal.array);
    for (let i = 0; i < g.attributes.position.count; i++) cc.push(col.r, col.g, col.b);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(cc, 3));
  out.computeBoundingSphere();
  const mesh = new THREE.Mesh(out, paint(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, flatShading: true })));
  mesh.castShadow = mesh.receiveShadow = true;
  group.add(mesh);
  return { objects: [mesh, shell], triangles: pos.length / 9 };
}
