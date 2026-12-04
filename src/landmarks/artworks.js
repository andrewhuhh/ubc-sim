import * as THREE from 'three';
import { heightAt } from '../world/terrain.js';
import { stillWater } from '../render/water.js';
import { colliders, ARCH, POST, RIM } from '../world/colliders.js';
import { haidaPole } from './haida.js';
import { libraryMaterial } from '../buildings/materials.js';

export const ART_TYPES = new Set(['sculpture', 'statue', 'installation', 'artwork', 'totem_pole', 'attraction', 'monument', 'plaque', 'stone', 'bust']);
const BOAT = [-930, -950.5];
const LIFT = 0.12, INLAY = 0.125;
const CEDAR = '#8a5a3c', GREY_CEDAR = '#8d877c', BLACK = '#1d1e20', RED = '#a8322a', WHITE = '#ece6d8', TEAL = '#2f7a74', YELLOW = '#d9a62b';
const CORTEN = '#8a4b2a', BRONZE = '#6b5232', STEEL = '#c9ced2', CONCRETE = '#c9c4b8', GRANITE = '#8f8d89';

export const artPoi = (p) => ART_TYPES.has(p.t) || (p.t === 'fountain' && (p.n === 'Frank E. Buck' || Math.hypot(p.x - BOAT[0], p.z - BOAT[1]) < 8));

function rng(seed) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpE = new THREE.Euler(), tmpS = new THREE.Vector3(), tmpP = new THREE.Vector3();
const place = (g, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => g.applyMatrix4(tmpM.compose(tmpP.set(x, y, z), tmpQ.setFromEuler(tmpE.set(rx, ry, rz)), tmpS.set(sx, sy, sz)));
const box = (w, h, d, x, y, z, rx, ry, rz) => place(new THREE.BoxGeometry(w, h, d), x, y, z, rx, ry, rz);
const cyl = (r0, r1, h, x, y, z, n = 8, rx, ry, rz) => place(new THREE.CylinderGeometry(r0, r1, h, n), x, y, z, rx, ry, rz);
const ball = (r, x, y, z, sx = 1, sy = 1, sz = 1) => place(new THREE.IcosahedronGeometry(r, 0), x, y, z, 0, 0, 0, sx, sy, sz);
const UPV = new THREE.Vector3(0, 1, 0);
function limb(a, b, r0, r1 = r0, n = 5) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), len = d.length();
  const g = new THREE.CylinderGeometry(r1, r0, len, n);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UPV, d.normalize()));
  return g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
}
const lathe = (pts, n, x = 0, y = 0, z = 0) => new THREE.LatheGeometry(pts.map(([r, h]) => new THREE.Vector2(r, h)), n).translate(x, y, z);

function inside(f, x, z) {
  let s = false;
  for (let i = 0, j = f.length - 2; i < f.length; j = i, i += 2) {
    const xi = f[i], zi = f[i + 1], xj = f[j], zj = f[j + 1];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) s = !s;
  }
  return s;
}

function wallNear(buildings, x, z, maxD) {
  let best = null;
  for (const b of buildings) {
    const p = b.p;
    for (let i = 0; i < p.length; i += 2) {
      const j = (i + 2) % p.length, ax = p[i], az = p[i + 1], dx = p[j] - ax, dz = p[j + 1] - az, L2 = dx * dx + dz * dz;
      if (L2 < 1) continue;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)), px = ax + dx * t, pz = az + dz * t, d = Math.hypot(x - px, z - pz);
      if (d > maxD || (best && d >= best.d)) continue;
      const L = Math.sqrt(L2);
      let nx = dz / L, nz = -dx / L;
      if ((x - px) * nx + (z - pz) * nz < 0) { nx = -nx; nz = -nz; }
      best = { d, px, pz, nx, nz };
    }
  }
  return best;
}

export function addArtworks({ data, group, paint }) {
  const lists = { matte: [], metal: [], stone: [] };
  const mats = {
    matte: paint(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, flatShading: true })),
    metal: paint(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.35, flatShading: true })),
    stone: libraryMaterial('stone', { vertexColors: true }),
  };
  const water = stillWater({ color: '#4f93ad', roughness: 0.08, metalness: 0.1, emissive: '#1b5670', emissiveIntensity: 0.35 });
  const col = new THREE.Color();
  const frame = (x, z, yaw = 0, y = heightAt(x, z) + LIFT) => {
    const M = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z);
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const F = (g, hex, metal = false) => { lists[metal === 'stone' ? 'stone' : metal ? 'metal' : 'matte'].push([g.applyMatrix4(M), hex]); return F; };
    F.M = M;
    F.y = y;
    F.w = (lx, lz) => [x + c * lx + s * lz, z - s * lx + c * lz];
    F.obb = (lx, lz, hx, hz, y0, y1, f = ARCH, ry = 0) => { const [wx, wz] = F.w(lx, lz); colliders.obb(wx, wz, Math.cos(yaw + ry), -Math.sin(yaw + ry), hx, hz, y + y0, y + y1, f); };
    F.cyl = (lx, lz, r, y0, y1, f = POST) => { const [wx, wz] = F.w(lx, lz); colliders.cyl(wx, wz, r, y + y0, y + y1, f); };
    return F;
  };
  const mesh = (geo, mat, cast = true) => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = cast;
    m.receiveShadow = true;
    group.add(m);
    return m;
  };
  const pools = data.areas.filter((a) => a.t === 'pool' || a.t === 'water');
  const rim = (x, z, h = 0.35) => {
    const a = pools.find((a) => inside(a.p, x, z));
    if (!a) return false;
    for (let i = 0; i < a.p.length; i += 2) {
      const j = (i + 2) % a.p.length, ax = a.p[i], az = a.p[i + 1], bx = a.p[j], bz = a.p[j + 1], len = Math.hypot(bx - ax, bz - az);
      if (len < 0.05) continue;
      const F = frame((ax + bx) / 2, (az + bz) / 2, Math.atan2(-(bz - az), bx - ax));
      F(box(len + 0.3, h + 0.5, 0.3, 0, (h - 0.5) / 2, 0), CONCRETE);
      F.obb(0, 0, len / 2 + 0.15, 0.15, -0.5, h, ARCH);
    }
    return true;
  };
  const pool = (F, ring, y0, rim = 0.45, depth = 0.3) => {
    const n = ring.length, sh = new THREE.Shape(ring.map(([a, b]) => new THREE.Vector2(a, -b)));
    for (let i = 0; i < n; i++) {
      const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % n], len = Math.hypot(bx - ax, bz - az), ry = Math.atan2(-(bz - az), bx - ax);
      F(box(len + 0.4, rim + 0.6, 0.4, (ax + bx) / 2, y0 + (rim - 0.6) / 2, (az + bz) / 2, 0, ry), CONCRETE);
      F.obb((ax + bx) / 2, (az + bz) / 2, len / 2 + 0.2, 0.2, y0 - 0.6, y0 + rim, ARCH, ry);
    }
    F(new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2).translate(0, y0 + rim - depth - 0.25, 0), '#3d4a4c');
    mesh(new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2).translate(0, y0 + rim - 0.12, 0).applyMatrix4(F.M), water, false);
  };
  const face = (F, y, r, s, eye = BLACK, mouth = RED, z = 0) => {
    for (const sx of [-1, 1]) {
      F(ball(0.16 * s, sx * 0.22 * s, y + 0.12 * s, z + r * 0.96, 1.4, 0.8, 0.5), WHITE);
      F(ball(0.08 * s, sx * 0.22 * s, y + 0.12 * s, z + r * 0.96 + 0.06 * s, 1, 1, 0.6), eye);
      F(box(0.36 * s, 0.07 * s, 0.1, sx * 0.22 * s, y + 0.3 * s, z + r * 0.95, 0, 0, sx * 0.25), eye);
    }
    F(box(0.14 * s, 0.32 * s, 0.22 * s, 0, y - 0.08 * s, z + r * 0.98), CEDAR);
    F(box(0.5 * s, 0.1 * s, 0.12, 0, y - 0.36 * s, z + r * 0.95), mouth);
  };
  const person = (F, x, z, ry, h, hex, pose = 'stand', metal = false) => {
    const s = h / 1.75, c = Math.cos(ry), n = Math.sin(ry);
    const P = (a, b, cc) => [x + c * a + n * cc, b * s, z - n * a + c * cc];
    const add = (g) => F(g, hex, metal);
    const hip = 0.95, sh = 1.45, lean = pose === 'bend' ? 0.75 : 0;
    const chest = [0, hip + (sh - hip) * Math.cos(lean), (sh - hip) * Math.sin(lean)];
    for (const sx of [-1, 1]) add(limb(P(sx * 0.1, 0.05, pose === 'bend' ? -0.1 : 0), P(sx * 0.11, hip, 0), 0.07 * s, 0.09 * s));
    add(limb(P(0, hip, 0), P(chest[0], chest[1], chest[2]), 0.15 * s, 0.17 * s, 6));
    add(ball(0.12 * s, ...P(0, chest[1] + 0.22 * Math.cos(lean), chest[2] + 0.22 * Math.sin(lean))));
    for (const sx of [-1, 1]) {
      const sp = P(sx * 0.2, chest[1] - 0.05, chest[2]);
      const hand = pose === 'up' ? P(sx * 0.06, sh + 0.75, 0.1) : pose === 'carry' ? P(sx * 0.14, sh + 0.42, 0) : pose === 'bend' ? P(sx * 0.12, 0.35, 0.75) : P(sx * 0.24, 0.8, 0.04);
      add(limb(sp, hand, 0.05 * s, 0.06 * s));
    }
    return P(0, sh + 0.75, 0.1);
  };
  const pole = (F, h, r, bands, wood = CEDAR) => {
    F(cyl(r * 0.82, r, h, 0, h / 2, 0, 10), wood);
    for (const b of bands) {
      F(cyl(r * 1.04, r * 1.04, 0.12, 0, b.y - b.s * 0.55, 0, 10), b.ring || wood);
      face(F, b.y, r, b.s, b.eye, b.mouth);
      if (b.ears) for (const sx of [-1, 1]) F(box(0.18 * b.s, 0.3 * b.s, 0.14 * b.s, sx * 0.3 * b.s, b.y + 0.62 * b.s, r * 0.7), b.ears);
      if (b.beak) F(cyl(0.02, 0.16 * b.s, 0.9 * b.s, 0, b.y - 0.05 * b.s, r + 0.4 * b.s, 6, Math.PI / 2), b.beak);
    }
    F.cyl(0, 0, r, -0.3, h);
  };
  const plaque = (F) => {
    F(box(0.5, 0.9, 0.35, 0, 0.35, 0), CONCRETE);
    F(box(0.8, 0.6, 0.06, 0, 0.88, 0.08, -0.5), BRONZE, true);
    F.obb(0, 0, 0.3, 0.25, -0.2, 0.95, POST);
  };
  const decal = (cx, cz, yaw, W, L, tw, th, draw) => {
    const cv = document.createElement('canvas');
    cv.width = tw;
    cv.height = th;
    draw(cv.getContext('2d'), tw, th);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.NearestFilter;
    tex.anisotropy = 4;
    const g = new THREE.PlaneGeometry(W, L, Math.ceil(W / 2), Math.ceil(L / 2)).rotateX(-Math.PI / 2);
    const p = g.attributes.position, uv = g.attributes.uv, c = Math.cos(yaw), s = Math.sin(yaw);
    for (let i = 0; i < p.count; i++) {
      const lx = p.getX(i), lz = p.getZ(i), x = cx + c * lx + s * lz, z = cz - s * lx + c * lz;
      p.setXYZ(i, x, heightAt(x, z) + INLAY, z);
      uv.setXY(i, lx / W + 0.5, lz / L + 0.5);
    }
    g.computeVertexNormals();
    tex.flipY = false;
    const mat = paint(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95, alphaTest: 0.5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    mesh(g, mat, false);
  };
  const pavers = (g, w, h, cell, shade) => {
    const r = rng(11);
    for (let y = 0; y < h; y += cell) for (let x = 0; x < w; x += cell) {
      const c = shade(x + cell / 2, y + cell / 2);
      if (!c) continue;
      col.set(c).offsetHSL(0, 0, (r() - 0.5) * 0.04);
      g.fillStyle = '#' + col.getHexString();
      g.fillRect(x, y, cell, cell);
    }
  };

  const buildings = data.buildings.filter((b) => b.p && b.p.length >= 6);
  const near = (p, x, z, d = 2) => Math.hypot(p.x - x, p.z - z) < d;

  if (data.pois.some((p) => p.n === 'The Shadow')) {
    const B = [-446, -608], T = [-477, -703], L = Math.round(Math.hypot(T[0] - B[0], T[1] - B[1])), W = 26, k = 20;
    const cv = document.createElement('canvas');
    cv.width = W * k;
    cv.height = L * k;
    const g = cv.getContext('2d'), r = rng(23);
    g.fillStyle = '#000';
    g.strokeStyle = '#000';
    g.lineCap = 'round';
    const X = (m) => (m + W / 2) * k, Y = (t) => t * k;
    g.beginPath();
    g.moveTo(X(-1.1), Y(0));
    g.lineTo(X(1.1), Y(0));
    g.lineTo(X(0.08), Y(L));
    g.lineTo(X(-0.08), Y(L));
    g.fill();
    for (let t = 22; t < L - 1; t += 1.1 + r() * 0.9) {
      const env = 11.5 * Math.pow((L - t) / (L - 22), 0.8) * (t < 34 ? (t - 18) / 16 : 1);
      for (const sx of [-1, 1]) {
        if (r() < 0.18) continue;
        const len = env * (0.6 + r() * 0.45), a = 0.95 + r() * 0.35;
        const ex = sx * len * Math.sin(a), et = t + len * Math.cos(a) * 0.55 - len * 0.1;
        g.lineWidth = 0.35 * k;
        g.beginPath(); g.moveTo(X(0), Y(t)); g.lineTo(X(ex), Y(et)); g.stroke();
        for (let q = 0.3; q < 1; q += 0.14 + r() * 0.12) {
          const bx = ex * q, bt = t + (et - t) * q, tl = (1 - q * 0.6) * (1 + r() * 1.6);
          g.lineWidth = 0.14 * k;
          for (const d of [-1, 1]) {
            g.beginPath(); g.moveTo(X(bx), Y(bt));
            g.lineTo(X(bx + sx * tl * 0.45), Y(bt + d * tl * 0.8 - tl * 0.25));
            g.stroke();
          }
        }
      }
    }
    const img = g.getImageData(0, 0, cv.width, cv.height).data, cell = 0.2 * k;
    const cov = (x, y) => {
      let a = 0;
      for (let yy = y; yy < y + cell; yy++) for (let xx = x; xx < x + cell; xx++) a += img[(yy * cv.width + xx) * 4 + 3];
      return a / (cell * cell * 255);
    };
    decal((B[0] + T[0]) / 2, (B[1] + T[1]) / 2, Math.atan2(T[0] - B[0], T[1] - B[1]), W, L, W * 5, L * 5, (gg, w, h) => {
      pavers(gg, w, h, 1, (x, y) => {
        const c = cov(Math.floor(x - 0.5) * cell, Math.floor(y - 0.5) * cell);
        return c > 0.5 ? '#55585a' : c > 0.22 ? '#77797a' : c > 0.07 ? '#999995' : null;
      });
    });
  }

  for (const p of data.pois) {
    if (!artPoi(p) || p.n === 'The Shadow' || p.n === 'Classical Toy Boat' || haidaPole(p)) continue;
    const name = p.n || '';
    const yawTo = (tx, tz) => Math.atan2(tx - p.x, tz - p.z);
    const wall = (max) => wallNear(buildings, p.x, p.z, max);
    if (name === 'Goddess of Democracy') {
      const yaw = yawTo(-392, -677), F = frame(p.x, p.z, yaw);
      F(box(2.1, 0.55, 2.1, 0, 0.12, 0), '#d2cfc9', 'stone');
      F(box(1.15, 1.05, 1.15, 0, 0.92, 0), '#c8c5bf', 'stone');
      F(box(1.2, 0.08, 1.2, 0, 1.48, 0), '#d2cfc9', 'stone');
      F(box(0.62, 0.42, 0.04, 0, 0.95, 0.58, -0.08), '#bdb9ae', true);
      const G = frame(p.x, p.z, yaw, F.y + 1.52), S = '#f3efe6';
      G(lathe([[0.001, 0], [0.5, 0], [0.47, 0.18], [0.37, 0.75], [0.28, 1.25], [0.21, 1.5], [0.25, 1.78], [0.28, 1.98], [0.22, 2.1], [0.08, 2.16], [0.001, 2.18]], 11), S);
      G(place(new THREE.IcosahedronGeometry(0.3, 0), 0.08, 0.4, -0.18, 0, 0.6, 0, 1, 1.3, 0.7), S);
      G(cyl(0.065, 0.075, 0.14, 0, 2.22, 0.02, 6), S);
      G(ball(0.135, 0, 2.38, 0.05, 0.95, 1.15, 1), S);
      G(cyl(0.14, 0.16, 0.09, 0, 2.46, 0.02, 8), S);
      G(limb([0.24, 2.0, 0.02], [0.33, 2.46, 0.06], 0.085, 0.075), S);
      G(limb([0.33, 2.46, 0.06], [0.08, 2.88, 0.09], 0.075, 0.06), S);
      G(limb([-0.24, 2.0, 0.02], [-0.36, 2.36, 0.1], 0.085, 0.075), S);
      G(limb([-0.36, 2.36, 0.1], [0.02, 2.64, 0.1], 0.075, 0.06), S);
      G(cyl(0.035, 0.05, 0.55, 0.05, 2.78, 0.09, 6), S);
      G(cyl(0.11, 0.07, 0.12, 0.05, 3.08, 0.09, 8), S);
      G(place(new THREE.ConeGeometry(0.12, 0.34, 7), 0.05, 3.3, 0.09), S);
      F.obb(0, 0, 1.05, 1.05, -0.3, 0.4);
      F.cyl(0, 0, 0.6, 0.4, 5.0);
    } else if (name === 'UBC Echo Chamber') {
      const F = frame(p.x - 1.2, p.z - 1.6, 0.26);
      F(cyl(3.2, 3.3, 0.3, 0, -0.05, 0, 28), '#b9b4aa');
      F(cyl(2.2, 2.25, 0.3, 0, 0.1, 0, 24), '#cfcabe');
      F.cyl(0, 0, 3.3, -0.3, 0.1, RIM);
      for (let q = 0; q < 4; q++) {
        for (let i = 0; i < 6; i++) {
          const a = q * Math.PI / 2 + 0.36 + i * 0.17;
          F(box(0.46, 0.45, 0.8, Math.sin(a) * 4.4, 0.2, Math.cos(a) * 4.4, 0, a), '#2c2e30');
          F.obb(Math.sin(a) * 4.4, Math.cos(a) * 4.4, 0.23, 0.4, -0.2, 0.45, ARCH, a);
        }
      }
      F(box(0.9, 0.8, 0.9, 0, 0.6, 0), '#e8e4da');
      F(cyl(0.06, 0.11, 10, 0, 6, 0, 8), '#f2f0ea');
      F(ball(0.15, 0, 11.05, 0), '#f2f0ea');
      F.obb(0, 0, 0.45, 0.45, 0, 1.0);
      F.cyl(0, 0, 0.11, 1, 11);
    } else if (/upside/i.test(name)) {
      const F = frame(p.x, p.z, 0.6), r = rng(5);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + 0.4;
        F(limb([0, 0, 0], [Math.cos(a) * 0.3, 2.6, Math.sin(a) * 0.3], 0.42, 0.22, 6), '#5d4c3d');
        F(limb([Math.cos(a) * 0.3, 2.6, Math.sin(a) * 0.3], [Math.cos(a) * 2.4, 3.9, Math.sin(a) * 2.4], 0.2, 0.1, 5), '#5d4c3d');
      }
      F(place(new THREE.SphereGeometry(4.2, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), 0, 2.6, 0, 0, 0, 0, 1, 0.65, 1), '#4f7a3a');
      for (let i = 0; i < 26; i++) {
        const a = (i / 26) * Math.PI * 2 + r() * 0.2, d = 3.5 + r() * 0.6, h = 2.4 + r() * 1.2;
        F(place(new THREE.ConeGeometry(0.55 + r() * 0.2, h, 5), Math.cos(a) * d, 3.7 - h / 2, Math.sin(a) * d, Math.PI, a, 0), i % 3 ? '#4a7436' : '#5a8540');
      }
      for (let i = 0; i < 14; i++) {
        const a = r() * Math.PI * 2, d = 1.5 + r() * 2.2;
        F(ball(0.9 + r() * 0.5, Math.cos(a) * d, 4.2 + r() * 0.7, Math.sin(a) * d, 1, 0.6, 1), r() < 0.5 ? '#557f3d' : '#4a7436');
      }
      F.cyl(0, 0, 0.45, -0.2, 3.6);
    } else if (name === 'Frank E. Buck') {
      if (!rim(p.x, p.z)) pool(frame(p.x, p.z, 0), [[-8.3, -9.2], [-1.3, -9.2], [-1.3, -7.2], [2.7, -7.2], [3.2, 1.8], [6.2, 3.8], [6.2, 6.8], [-3.8, 7.3], [-7.8, 5.3]], 0, 0.45, 0.25);
    } else if (p.t === 'fountain') {
      const F = frame(BOAT[0], BOAT[1], 0.3);
      if (!rim(BOAT[0], BOAT[1])) pool(F, [[-6, -6.5], [5, -6.5], [6.5, -2], [5.5, 4], [-6, 5.5]], -0.1, 0.35, 0.3);
      F(box(0.4, 0.5, 0.3, 0, 0.0, 0), '#d9d6cf');
      const g = new THREE.BoxGeometry(1.52, 0.42, 0.95, 4, 1, 1), pp = g.attributes.position;
      for (let i = 0; i < pp.count; i++) {
        const x = pp.getX(i), w = x > 0.36 ? 1 - ((x - 0.36) / 0.4) * 0.85 : 1;
        pp.setZ(i, pp.getZ(i) * w * (pp.getY(i) < 0 ? 0.7 : 1));
      }
      g.computeVertexNormals();
      F(g.translate(0, 0.45, 0), '#eeebe4');
      F(box(0.6, 0.26, 0.6, -0.2, 0.79, 0), '#f3f1ec');
      F(cyl(0.1, 0.12, 0.34, -0.25, 1.05, 0, 8), '#f3f1ec');
      F.obb(0, 0, 0.78, 0.48, 0, 1.2, POST);
    } else if (name === 'Musqueam Post') {
      const F = frame(p.x, p.z, Math.PI / 2);
      pole(F, 6.4, 0.45, [{ y: 5.6, s: 0.9 }, { y: 1.6, s: 0.7, mouth: BLACK }]);
      for (const sx of [-1, 1]) F(limb([sx * 0.38, 4.6, 0.25], [sx * 0.2, 3.6, 0.48], 0.11, 0.1), CEDAR);
      F(new THREE.TorusGeometry(0.55, 0.13, 5, 14, Math.PI * 1.4).rotateX(Math.PI / 2).rotateY(Math.PI * 0.8).translate(0, 3.4, 0), '#6f4630');
      for (const sx of [-1, 1]) {
        F(box(0.5, 0.26, 0.3, sx * 0.85, 3.4, 0.25, 0, sx * 0.3), '#6f4630');
        F(ball(0.06, sx * 1.02, 3.48, 0.38), BLACK);
        F(box(0.2, 0.05, 0.05, sx * 1.07, 3.33, 0.3), RED);
      }
    } else if (name === 'Victory Through Honour Pole') {
      const F = frame(p.x, p.z, yawTo(-560, -870));
      pole(F, 5.2, 0.32, [
        { y: 0.8, s: 0.7, eye: BLACK, ears: BLACK },
        { y: 1.85, s: 0.62, eye: TEAL, mouth: RED },
        { y: 2.8, s: 0.55, eye: BLACK, mouth: TEAL },
        { y: 3.7, s: 0.55, eye: BLACK, ring: RED },
        { y: 4.6, s: 0.5, beak: YELLOW, eye: BLACK },
      ]);
      for (const sx of [-1, 1]) {
        F(box(1.25, 0.5, 0.1, sx * 0.78, 4.75, 0, 0, 0, sx * -0.35), WHITE);
        F(box(1.0, 0.18, 0.12, sx * 0.85, 4.95, 0.02, 0, 0, sx * -0.35), RED);
        F(box(0.7, 0.14, 0.12, sx * 1.0, 4.6, 0.02, 0, 0, sx * -0.35), BLACK);
        F(box(0.3, 0.12, 0.12, sx * 1.25, 4.4, 0.02, 0, 0, sx * -0.35), TEAL);
      }
    } else if (name === 'Reconciliation Pole') {
      const F = frame(p.x, p.z, yawTo(-319, 120)), W = '#8c8476', D = '#6b6457', G = '#4a453d';
      F(cyl(0.45, 0.55, 16.8, 0, 8.4, 0, 12), W);
      F.cyl(0, 0, 0.55, -0.3, 16.8);
      for (const [y0, y1] of [[0.4, 3.0], [3.4, 6.4], [9.0, 11.6], [12.0, 14.6], [15.0, 16.4]]) {
        const r = 0.55 - ((y0 + y1) / 2 / 16.8) * 0.1 + 0.04;
        F(cyl(r, r, y1 - y0, 0, (y0 + y1) / 2, 0.04, 12), W);
        F(cyl(r + 0.02, r + 0.02, 0.08, 0, y1, 0.04, 12), G);
        F(box(r * 1.1, 0.06, 0.06, 0, y0 + (y1 - y0) * 0.62, r + 0.02), G);
        for (const sx of [-1, 1]) F(box(0.06, (y1 - y0) * 0.55, 0.06, sx * r * 0.45, (y0 + y1) / 2, r * 0.92), G);
      }
      F(box(1.5, 1.1, 0.5, 0, 7.6, 0.55), D);
      F(place(new THREE.CylinderGeometry(0.01, 0.95, 0.5, 4, 1), 0, 8.4, 0.55, 0, Math.PI / 4, 0, 1, 1, 0.45), '#5f584c');
      for (let i = 0; i < 4; i++) F(box(0.18, 0.28, 0.06, -0.5 + i * 0.33, 7.5, 0.82), G);
      const rr = rng(9);
      for (let i = 0; i < 70; i++) {
        const a = (rr() - 0.5) * 2.2, y = 5.5 + rr() * 9;
        F(box(0.05, 0.05, 0.03, Math.sin(a) * 0.53, y, Math.cos(a) * 0.53, 0, a), '#c27a3e', true);
      }
      for (const sx of [-1, 1]) {
        F(box(1.25, 0.42, 0.1, sx * 0.85, 16.75, 0.15, 0, 0, sx * 0.38), W);
        F(box(0.95, 0.08, 0.12, sx * 0.9, 16.62, 0.17, 0, 0, sx * 0.38), G);
      }
      F(cyl(0.3, 0.42, 0.7, 0, 17.0, 0.05, 10), W);
      F(cyl(0.65, 0.65, 0.04, 0, -0.08, 1.4, 20), '#7a5a33', true);
      F(cyl(1.9, 2.0, 0.08, 0, 0.0, 0, 28), '#e6e2d8');
      for (let i = 0; i < 26; i++) {
        const a = (i / 26) * Math.PI * 2, r = 1.3 + rr() * 0.6;
        F(ball(0.09 + rr() * 0.06, Math.sin(a) * r, 0.07, Math.cos(a) * r, 1.2, 0.6, 1), '#f1eee6');
      }
    } else if (/qiyǝplenǝxʷ/.test(name)) {
      const F = frame(p.x, p.z, yawTo(-672, -1000));
      F(cyl(0.48, 0.55, 12.5, 0, 6.25, 0, 10), CEDAR);
      for (const sx of [-1, 1]) {
        F(box(0.34, 3.4, 0.34, sx * 0.22, 1.7, 0.42), '#7d5034');
        F(limb([sx * 0.55, 8.6, 0.25], [sx * 0.3, 6.4, 0.6], 0.16, 0.14), '#7d5034');
        F(box(0.4, 0.25, 0.3, sx * 0.3, 6.3, 0.62), '#7d5034');
      }
      F(box(1.0, 4.0, 0.3, 0, 5.8, 0.42), '#80533a');
      face(F, 10.4, 0.48, 1.3, BLACK, RED);
      F(cyl(0.35, 0.75, 0.6, 0, 11.95, 0, 10), '#5a3b27');
      F.cyl(0, 0, 0.55, -0.3, 12.5);
    } else if (/c̓səmlenəxʷ/.test(name)) {
      const w = wall(6);
      const F = w ? frame(w.px + w.nx * 0.16, w.pz + w.nz * 0.16, Math.atan2(w.nx, w.nz)) : frame(p.x, p.z, yawTo(-560, 300));
      F(box(1.1, 4.0, 0.3, 0, 2.0, 0), '#8f7559');
      face(F, 3.35, 0.15, 0.95, BLACK, '#5e2a22');
      F(box(0.6, 1.0, 0.12, 0, 2.4, 0.18), '#836a50');
      for (const sx of [-1, 1]) F(limb([sx * 0.3, 2.8, 0.2], [sx * 0.36, 2.0, 0.28], 0.07), '#836a50');
      F(box(0.08, 0.45, 0.05, -0.36, 1.85, 0.3), '#c9c6bf', true);
      F(ball(0.12, 0.36, 1.95, 0.3), '#5e3c28');
      F(box(0.8, 1.2, 0.16, 0, 0.9, 0.18), '#6b5038');
      F(ball(0.24, 0, 1.25, 0.32, 1.2, 0.9, 0.6), '#6b5038');
      for (const sx of [-1, 1]) {
        F(ball(0.06, sx * 0.1, 1.32, 0.45), BLACK);
        F(ball(0.08, sx * 0.24, 1.48, 0.27), '#6b5038');
      }
      F.obb(0, 0, 0.55, 0.15, 0, 4);
    } else if (name === 'Thunder') {
      const w = wall(30), F = frame(p.x, p.z, w ? Math.atan2(w.nx, w.nz) : 0);
      const BLUE = '#2456c4', MAROON = '#5e3540', GREYP = '#9ca1a8', petal = (a, r, len, wid, hex, y = 3.75) => F(place(new THREE.IcosahedronGeometry(1, 1), Math.sin(a) * r, y + Math.cos(a) * r, 0.05, 0, 0, -a, wid, len, 0.08), hex);
      for (const [x, z, r] of [[-0.6, 0.2, 0.5], [0.55, 0.3, 0.45], [0, 0.55, 0.4], [-0.3, -0.4, 0.45], [0.45, -0.35, 0.4]]) F(place(new THREE.IcosahedronGeometry(r, 0), x, r * 0.5, z, 0, x * 3, 0, 1, 0.7, 1), '#8f8c86');
      F(box(0.95, 2.3, 0.32, 0, 1.55, 0), '#5b3f34');
      for (const sx of [-0.27, 0, 0.27]) {
        F(place(new THREE.IcosahedronGeometry(1, 1), sx, 1.05, 0.17, 0, 0, 0, 0.1, 0.3, 0.04), BLUE);
        F(ball(0.06, sx, 0.62, 0.17), RED);
      }
      F(box(0.85, 0.06, 0.05, 0, 1.45, 0.17), WHITE);
      for (const sx of [-1, 1]) F(place(new THREE.IcosahedronGeometry(1, 1), sx * 0.2, 2.05, 0.18, 0, 0, sx * 0.15, 0.14, 0.42, 0.04), BLUE);
      for (const sx of [-1, 1]) {
        petal(sx * 2.3, 1.35, 0.8, 0.36, BLUE);
        petal(sx * 2.3, 1.35, 0.5, 0.1, WHITE);
      }
      F(box(0.7, 0.9, 0.3, 0, 2.95, 0), BLUE);
      [[0, 1.2, 0.72, 0.3, GREYP], [0.62, 1.2, 0.66, 0.3, WHITE], [-0.62, 1.2, 0.66, 0.3, WHITE], [1.25, 1.2, 0.62, 0.3, GREYP], [-1.25, 1.2, 0.62, 0.3, GREYP], [1.9, 1.2, 0.6, 0.3, BLUE], [-1.9, 1.2, 0.6, 0.3, BLUE]].forEach(([a, r, len, wid, hex]) => {
        petal(a, r, len, wid, hex);
        const tx = Math.sin(a) * (r + len * 0.55), ty = 3.75 + Math.cos(a) * (r + len * 0.55);
        F(cyl(0.17, 0.17, 0.06, tx, ty, 0.1, 10, Math.PI / 2), WHITE);
        F(cyl(0.08, 0.08, 0.08, tx, ty, 0.12, 8, Math.PI / 2), MAROON);
      });
      F(cyl(0.7, 0.7, 0.3, 0, 3.75, 0.05, 20, Math.PI / 2), MAROON);
      F(box(1.0, 0.32, 0.08, 0, 3.78, 0.2), BLACK);
      for (const sx of [-1, 1]) {
        F(ball(0.13, sx * 0.23, 3.78, 0.25, 1.2, 0.8, 0.4), '#8a4a55');
        F(ball(0.06, sx * 0.23, 3.78, 0.29), BLACK);
        F(box(0.05, 0.32, 0.04, sx * 0.3, 3.5, 0.22, 0, 0, sx * 0.2), '#4fa3e0');
      }
      F(box(0.12, 0.22, 0.12, 0, 3.6, 0.23), MAROON);
      F(ball(0.12, 0, 3.38, 0.22, 1.4, 0.6, 0.6), '#7a4a3c');
      F(box(0.06, 0.1, 0.05, 0.42, 3.42, 0.2), RED);
      F.cyl(0, 0, 0.5, -0.3, 4.9);
    } else if (name === 'Honouring Ancestors') {
      const F = frame(p.x, p.z, yawTo(-60, -654));
      for (let i = 0; i < 5; i++) F(cyl(1.0 - i * 0.03, 1.02 - i * 0.03, 0.3, 0, 0.15 + i * 0.3, 0, 14, 0, (i % 2) * 0.2), i % 2 ? '#7c4024' : CORTEN, true);
      F(cyl(0.9, 0.9, 0.05, 0, 1.5, 0, 14), '#5a3420');
      F(place(new THREE.CylinderGeometry(0.45, 0.45, 0.08, 12), 0, 2.25, 0.12, Math.PI / 2, 0, 0, 1, 1, 1.35), '#c8b078', true);
      for (const sx of [-1, 1]) F(box(0.16, 0.06, 0.04, sx * 0.16, 2.35, 0.18), '#3a2c1c', true);
      F(box(0.22, 0.05, 0.04, 0, 1.98, 0.18), '#3a2c1c', true);
      F(box(0.05, 0.7, 0.05, 0, 1.75, 0.08), '#5a3420', true);
      F.cyl(0, 0, 1.02, -0.2, 1.55, ARCH);
    } else if (name === 'Cycle of Life') {
      const F = frame(p.x, p.z, 0), hue = ['#c8392f', '#3b9a49', '#2d6cc0'][Math.abs(Math.round(p.x)) % 3];
      F(cyl(0.45, 0.5, 0.9, 0, 0.45, 0, 10), CONCRETE);
      F(place(new THREE.IcosahedronGeometry(0.55, 1), 0, 1.45, 0), STEEL);
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        F(box(0.16, 0.22, 0.05, Math.sin(a) * 0.53, 1.45, Math.cos(a) * 0.53, 0, a), hue);
      }
      F.cyl(0, 0, 0.55, -0.2, 2.0);
    } else if (p.t === 'totem_pole') {
      const r = rng(Math.abs(Math.round(p.x * 7 + p.z * 3)) + 1), h = 7 + r() * 5;
      const F = frame(p.x, p.z, yawTo(-1150, -900)), bands = [];
      for (let y = 1.2; y < h - 0.8; y += 1.4 + r() * 0.6) bands.push({ y, s: 0.85 + r() * 0.3, eye: BLACK, mouth: r() < 0.5 ? '#7a3a2c' : GREY_CEDAR, ears: r() < 0.4 ? GREY_CEDAR : null, beak: r() < 0.2 ? GREY_CEDAR : null });
      pole(F, h, 0.42 + r() * 0.12, bands, GREY_CEDAR);
      if (r() < 0.5) for (let i = 0; i < 3; i++) {
        F(cyl(0.12, 0.12, 0.5, -0.3 + i * 0.3, h + 0.25, 0.1, 6), GREY_CEDAR);
        F(cyl(0.02, 0.17, 0.25, -0.3 + i * 0.3, h + 0.62, 0.1, 6), GREY_CEDAR);
      }
    } else if (name === 'Tuning Fork') {
      const F = frame(p.x, p.z, 0.65);
      F(box(1.1, 0.1, 0.55, 0, 0.05, 0), '#5c3a24', true);
      for (const sx of [-1, 1]) {
        const pts = [[0.19, 0], [0.19, 2.4], [0.3, 2.85], [0.7, 3.3], [0.6, 3.75], [0, 4.05], [-0.2, 4.45], [-0.2, sx < 0 ? 6.75 : 7.0]];
        const curve = new THREE.CatmullRomCurve3(pts.map(([x, y], i) => new THREE.Vector3(sx * x, y, i === 5 ? sx * 0.13 : 0)));
        F(new THREE.TubeGeometry(curve, 44, 0.19, 4, false), CORTEN, true);
      }
      F.obb(0, 0, 0.85, 0.3, -0.2, 7, POST);
    } else if (name === 'Wood for the People') {
      const w = wall(12), r = rng(31);
      const F = w ? frame(w.px + w.nx * 0.5, w.pz + w.nz * 0.5, Math.atan2(w.nx, w.nz)) : frame(p.x, p.z, 0);
      F(box(5.3, 0.14, 0.75, 0, 0.07, 0), '#b9b5ad');
      for (let i = 0; i < 18; i++) {
        const t = (i + 0.5) / 18, rows = Math.max(2, Math.round(2 + 4.2 * Math.sin(Math.PI * Math.pow(t, 0.8)) + (r() - 0.5)));
        F(box(0.3, rows * 0.22, 0.5, -2.4 + i * 0.28, 0.14 + rows * 0.11, -0.03), '#a7a297');
        for (let row = 0; row < rows; row++) {
          const d = 0.36 + r() * 0.08, x = -2.4 + i * 0.28 + (row % 2) * 0.14;
          if (x > 2.45) continue;
          F(cyl(d / 2, d / 2, 0.55 + r() * 0.12, x, 0.28 + row * 0.22, 0.02, 3, Math.PI / 2, 0, r() * Math.PI * 2), r() < 0.5 ? '#c9c5bc' : '#b5b0a6');
        }
      }
      F.obb(0, 0, 2.6, 0.38, -0.2, 1.75);
    } else if (name === 'Man about to Plant Alfalfa') {
      const yaw = yawTo(-500, -64), F = frame(p.x, p.z, yaw);
      F(box(1.0, 0.2, 0.8, 0, 0.0, 0), '#7d7b77');
      person(frame(p.x, p.z, yaw, F.y + 0.1), 0, 0, 0, 1.05, GRANITE, 'bend');
      F.obb(0, 0, 0.5, 0.4, -0.2, 1.0);
    } else if (p.t === 'installation' && near(p, -601.3, -403.5)) {
      const w = wall(6);
      if (!w) continue;
      const F = frame(w.px + w.nx * 0.05, w.pz + w.nz * 0.05, Math.atan2(w.nx, w.nz));
      [['#8b5a3c', -1.53], ['#b08d3a', 0], ['#b5b8ba', 1.53]].forEach(([c, x], i) => {
        F(box(1.45, 2.7, 0.06, x, 2.05, 0.03), c, true);
        const r = rng(40 + i);
        for (let q = 0; q < 9; q++) F(box(0.15 + r() * 0.35, 0.1 + r() * 0.6, 0.05, x + (r() - 0.5) * 1.1, 1.0 + r() * 2.1, 0.08, 0, 0, r() * 1.5), c, true);
      });
    } else if (name === 'Transcendence') {
      const F = frame(p.x, p.z, 0);
      if (!rim(p.x, p.z)) pool(frame(p.x - 1, p.z + 0.5, 0.28), [[-5, -4.6], [5, -4.6], [5, 4.6], [-5, 4.6]], -0.1, 0.4, 0.3);
      F(cyl(0.5, 0.6, 0.5, 0, 0.3, 0, 8), '#3f4a38', true);
      for (const [x, z, h, rz] of [[-0.25, 0, 3.4, 0.08], [0.22, 0.1, 2.8, -0.12], [0, -0.22, 2.3, 0.04]]) F(cyl(0.05, 0.28, h, x + Math.sin(rz) * h / 2, 0.5 + h / 2, z, 5, 0, x * 3, -rz), '#4a5a3f', true);
      F.cyl(0, 0, 0.6, 0, 3.9);
    } else if (name === 'Three Forms') {
      const F = frame(p.x, p.z, 0.3);
      for (let i = 0; i < 3; i++) {
        const ry = i * Math.PI / 2, y = i * 0.73;
        F(box(0.86, 0.2, 1.16, 0, y + 0.1, 0, 0, ry), CONCRETE);
        F(box(0.86, 0.2, 1.16, 0, y + 0.63, 0, 0, ry), CONCRETE);
        F(box(0.86, 0.33, 0.2, -Math.sin(ry) * 0.48, y + 0.37, -Math.cos(ry) * 0.48, 0, ry), CONCRETE);
      }
      F.obb(0, 0, 0.58, 0.58, -0.2, 2.2);
    } else if (name === 'Mother and Child') {
      const F = frame(p.x, p.z, yawTo(-178, -340));
      F(box(1.0, 0.4, 1.0, 0, 0.1, 0), '#9b968c');
      F(box(0.6, 0.35, 0.55, 0, 0.47, -0.05), BRONZE, true);
      F(limb([0, 0.62, -0.1], [0, 1.05, -0.12], 0.2, 0.15, 6), BRONZE, true);
      F(ball(0.13, 0, 1.2, -0.08), BRONZE, true);
      F(limb([0, 0.62, 0.15], [0, 0.85, 0.15], 0.1, 0.09, 5), BRONZE, true);
      F(ball(0.08, 0, 0.94, 0.16), BRONZE, true);
      for (const sx of [-1, 1]) F(limb([sx * 0.2, 0.98, -0.1], [sx * 0.08, 0.75, 0.22], 0.05), BRONZE, true);
      F.obb(0, 0, 0.5, 0.5, -0.2, 1.3);
    } else if (p.t === 'installation' && near(p, -532, -145.7)) {
      const a = [-535.15, -151.5], b = [-528.85, -139.8], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const F = frame((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.atan2(b[0] - a[0], b[1] - a[1]));
      F(box(0.5, 4.4, len, 0, 2.1, 0), '#9b5b45');
      for (const sx of [-1, 1]) for (let i = 0; i < 6; i++) for (let j = 0; j < 2; j++) {
        const z = -len / 2 + 1.1 + i * (len - 2.2) / 5 + j * 0.6, y = 1.2 + j * 1.9;
        F(cyl(0.55, 0.55, 0.12, sx * 0.3, y, z, 6, 0, 0, Math.PI / 2), (i + j) % 3 ? '#a8a6a0' : '#8f4f3c');
        F(cyl(0.25, 0.25, 0.16, sx * 0.33, y, z, 6, 0, 0, Math.PI / 2), '#7f7c76');
      }
      F.obb(0, 0, 0.3, len / 2, -0.2, 4.2);
    } else if (name === 'Hypanthium') {
      const F = frame(p.x, p.z, 0);
      F(lathe([[0.01, 0], [0.35, 0], [0.22, 0.4], [0.16, 1.0], [0.28, 1.4], [0.5, 1.65], [0.62, 1.88], [0.5, 1.9], [0.01, 1.82]], 16), STEEL);
      F(cyl(0.48, 0.5, 0.02, 0, 1.885, 0, 16), '#b9dbe4');
      F.cyl(0, 0, 0.62, -0.2, 1.9);
    } else if (name === 'When Women Rise') {
      const F = frame(p.x, p.z, 0), G = frame(p.x, p.z, 0, F.y + 0.15);
      F(cyl(1.5, 1.6, 0.3, 0, 0, 0, 14), CONCRETE);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        person(G, Math.sin(a) * 0.75, Math.cos(a) * 0.75, a + Math.PI, 1.8, '#4f4a44', 'carry', true);
      }
      for (let i = 0; i < 3; i++) F(place(new THREE.TorusGeometry(1.0, 0.03, 4, 20), 0, 2.85, 0, 0, (i * Math.PI) / 3, 0), '#3f3b37', true);
      for (const y of [-0.5, 0, 0.5]) F(place(new THREE.TorusGeometry(Math.sqrt(1 - y * y), 0.03, 4, 20), 0, 2.85 + y, 0, Math.PI / 2), '#3f3b37', true);
      F(ball(0.14, 0, 2.95, 0, 1.4, 0.8, 0.8), WHITE);
      for (const sx of [-1, 1]) F(box(0.3, 0.03, 0.14, sx * 0.18, 3.0, 0, 0, 0, sx * 0.5), WHITE);
      F.cyl(0, 0, 1.4, -0.2, 3.9);
    } else if (p.t === 'bust') {
      const F = frame(p.x, p.z, yawTo(-955, -700));
      F(box(0.6, 1.3, 0.6, 0, 0.55, 0), '#b8b2a6');
      F(box(0.55, 0.32, 0.36, 0, 1.36, 0), BRONZE, true);
      F(ball(0.17, 0, 1.68, 0.02, 0.95, 1.15, 1.05), BRONZE, true);
      F(place(new THREE.ConeGeometry(0.14, 0.32, 6), 0, 1.47, 0.12, Math.PI, 0, 0), '#4f3d28', true);
      F.obb(0, 0, 0.32, 0.32, -0.2, 1.9);
    } else if (p.t === 'stone') {
      const F = frame(p.x, p.z, 0.4), PIER = '#e4e1da', RED = '#a8322a';
      F(box(4.2, 0.12, 3.0, 0, 0.0, 0), '#cfcac0', 'stone');
      for (const sx of [-1, 1]) {
        F(box(0.62, 0.3, 0.62, sx * 1.15, 0.2, 0), PIER);
        F(box(0.52, 2.95, 0.52, sx * 1.15, 1.8, 0), PIER);
        F(box(0.62, 0.14, 0.62, sx * 1.15, 3.33, 0), PIER);
        F(box(0.44, 0.22, 0.44, sx * 1.15, 3.5, 0), PIER);
        F(box(0.2, 0.32, 0.02, sx * 1.15, 2.2, 0.27), '#f6f4ee');
        F.obb(sx * 1.15, 0, 0.31, 0.31, -0.2, 3.6);
      }
      F(box(3.3, 0.2, 0.22, 0, 2.62, 0), RED, true);
      F(box(0.3, 0.32, 0.3, 0, 2.86, 0), RED, true);
      F(box(0.12, 0.3, 0.12, 0, 2.38, 0), RED, true);
      F(lathe([[0.01, 1.32], [0.36, 1.28], [0.43, 1.1], [0.42, 0.6], [0.47, 0.12], [0.5, 0], [0.44, 0.0], [0.01, 0.02]], 16, 0, 0.92, 0), '#5d8a7f', true);
      for (const y of [1.45, 1.9]) F(cyl(0.445, 0.445, 0.05, 0, y, 0, 16), '#4f786e', true);
      F(cyl(0.6, 0.45, 0.22, 0, 0.17, 0, 18), '#bdb8ae', 'stone');
      F(cyl(0.46, 0.46, 0.02, 0, 0.28, 0, 18), '#8f8b83');
      F.cyl(0, 0, 0.5, 0.9, 2.3, ARCH);
    } else if (/bell/i.test(name)) {
      const F = frame(p.x, p.z, yawTo(-985, -700)), CEDAR_Y = '#d6b27c', BEAM = '#c49a62', TILE = '#5d6166', RIDGE = '#44484c';
      F(box(5.6, 0.3, 5.6, 0, 0.0, 0), '#b9b3a6');
      F(box(5.2, 0.04, 5.2, 0, 0.17, 0), '#d8d2c4');
      for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        F(box(0.24, 3.1, 0.24, sx * 1.05, 1.7, sz * 1.05, -sz * 0.035, 0, sx * 0.035), CEDAR_Y);
        F(box(0.34, 0.22, 0.34, sx * 1.12, 3.28, sz * 1.12), BEAM);
        F.obb(sx * 1.05, sz * 1.05, 0.14, 0.14, -0.2, 3.3, POST);
      }
      for (const y of [1.0, 2.75]) for (const sx of [-1, 1]) {
        F(box(2.6, 0.18, 0.14, 0, y, sx * (1.1 - y * 0.02)), BEAM);
        F(box(0.14, 0.18, 2.6, sx * (1.1 - y * 0.02), y, 0), BEAM);
      }
      for (const sx of [-1, 1]) F(box(2.9, 0.22, 0.22, 0, 3.45, sx * 0.55), BEAM);
      F(place(new THREE.CylinderGeometry(1.75, 3.15, 1.1, 4, 1), 0, 4.1, 0, 0, Math.PI / 4, 0, 1, 1, 0.9), TILE);
      for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) F(box(0.5, 0.1, 0.5, sx * 2.1, 3.62, sz * 2.1, sz * 0.18, 0, -sx * 0.18), TILE);
      for (const s of [-1, 1]) F(box(2.9, 0.1, 1.75, 0, 5.2, s * 0.66, s * 0.7, 0, 0), TILE);
      const gable = new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(-1.2, 0), new THREE.Vector2(1.2, 0), new THREE.Vector2(0, 1.0)])).rotateY(Math.PI / 2);
      for (const sx of [-1, 1]) F(place(gable.clone(), sx * 1.25, 4.66, 0, 0, sx < 0 ? Math.PI : 0, 0), '#cfa875');
      F(box(3.0, 0.16, 0.2, 0, 5.78, 0), RIDGE);
      for (const sx of [-1, 1]) F(box(0.14, 0.3, 0.28, sx * 1.5, 5.9, 0), RIDGE);
      F(lathe([[0.01, 1.55], [0.3, 1.52], [0.4, 1.38], [0.42, 0.3], [0.47, 0.06], [0.48, 0], [0.42, 0], [0.01, 0.02]], 16, 0, 1.45, 0), '#4b4335', true);
      F(cyl(0.05, 0.05, 0.3, 0, 3.15, 0, 5), '#3b3a36');
      F(cyl(0.11, 0.11, 1.3, 1.05, 2.2, 0, 6, 0, 0, Math.PI / 2), BEAM);
      for (const sx of [0.6, 1.5]) F(cyl(0.012, 0.012, 1.1, sx, 2.8, 0, 3), '#e8e0c8');
      const fence = [[-2.5, 0, 0, 5.0], [2.5, 0, 0, 5.0], [0, -2.5, 5.0, 0]];
      for (const [fx, fz, lx, lz] of fence) {
        F(box(Math.max(lx, 0.08), 0.08, Math.max(lz, 0.08), fx, 1.0, fz), CEDAR_Y);
        F(box(Math.max(lx, 0.06), 0.06, Math.max(lz, 0.06), fx, 0.55, fz), CEDAR_Y);
        const n = 9;
        for (let i = 0; i <= n; i++) {
          const t = i / n - 0.5;
          F(box(0.06, 0.95, 0.06, fx + lx * t, 0.6, fz + lz * t), CEDAR_Y);
        }
        F.obb(fx, fz, Math.max(lx, 0.1) / 2, Math.max(lz, 0.1) / 2, -0.2, 1.05, POST);
      }
      for (const sx of [-1, 1]) {
        F(box(1.5, 0.08, 0.08, sx * 1.75, 1.0, 2.5), CEDAR_Y);
        F(box(0.08, 1.0, 0.08, sx * 1.0, 0.6, 2.5), CEDAR_Y);
        F.obb(sx * 1.75, 2.5, 0.75, 0.05, -0.2, 1.05, POST);
      }
      F.cyl(0, 0, 0.5, 1.4, 3.0, ARCH);
    } else if (p.t === 'sculpture' && near(p, -781.4, -380.8)) {
      const F = frame(p.x, p.z, Math.atan2(-0.8, 0.6));
      const sh = new THREE.Shape([new THREE.Vector2(-4.8, 0), new THREE.Vector2(4.8, 0), new THREE.Vector2(3.0, 4.37), new THREE.Vector2(-1.8, 4.37)]);
      for (const [z, rx] of [[-1.2, 0], [1.6, 0.45]]) F(place(new THREE.ExtrudeGeometry(sh, { depth: 0.12, bevelEnabled: false }), 0, 0, z, rx), '#f0bf1f');
      F.obb(0, -1.14, 4.8, 0.12, -0.2, 4.37, POST);
      F.obb(0, 0.7, 3.8, 1.0, -0.2, 2.5, POST);
    } else if (p.t === 'artwork' && near(p, 157.6, -67)) {
      const F = frame(p.x, p.z, yawTo(150, -100));
      const pts = Array.from({ length: 12 }, (_, i) => { const t = i / 11; return [Math.sin(t * 3) * 1.2, 0.2 + t * 6.5, -2 + t * 3.2]; });
      for (let i = 1; i < pts.length; i++) F(limb(pts[i - 1], pts[i], 0.12, 0.1, 5), '#2c2f33', true);
      const [hx, hy, hz] = pts[pts.length - 1];
      F(ball(0.42, hx, hy, hz, 1.4, 0.8, 0.9), '#8c5a32', true);
      F(ball(0.22, hx, hy + 0.3, hz + 0.55), '#1f6b3a', true);
      F(place(new THREE.ConeGeometry(0.08, 0.3, 5), hx, hy + 0.3, hz + 0.85, Math.PI / 2, 0, 0), YELLOW, true);
      for (const sx of [-1, 1]) F(box(1.6, 0.06, 0.6, hx + sx * 1.0, hy + 0.35, hz - 0.1, 0, 0, sx * 0.5), sx > 0 ? '#b87333' : '#c9a646', true);
      F.cyl(pts[0][0], pts[0][2], 0.3, -0.2, 1.5);
    } else if (p.t === 'statue' && near(p, -648.9, -449.5)) {
      const F = frame(p.x, p.z, 0.5);
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2, b = a + 0.9;
        F(limb([Math.cos(a) * 1.9, 0, Math.sin(a) * 1.9], [Math.cos(b) * 1.5, 3.0, Math.sin(b) * 1.5], 0.07, 0.09, 4), i % 2 ? '#c49a66' : '#b0855a');
        F.cyl(Math.cos(a) * 1.9, Math.sin(a) * 1.9, 0.09, -0.2, 1.2);
      }
      F(place(new THREE.TorusGeometry(1.5, 0.08, 4, 18), 0, 3.0, 0, Math.PI / 2), '#a87f55');
      F(place(new THREE.TorusGeometry(1.25, 0.12, 4, 18), 0, 0.45, 0, Math.PI / 2), '#a87f55');
    } else if (name === 'True North Tower') {
      const F = frame(2, -622, 0), tri = [[1.5, -6], [-3, 3], [3.5, 3.5]];
      const sh = new THREE.Shape(tri.map(([a, b]) => new THREE.Vector2(a, b)));
      F(new THREE.ExtrudeGeometry(sh, { depth: 12, bevelEnabled: false }).rotateX(Math.PI / 2).translate(0, 12, 0), '#a9c3c6');
      for (const [a, b] of tri) F(box(0.25, 12.2, 0.25, a, 6.1, b), '#e8e8e4', true);
      F(box(1.4, 9, 0.1, 0.25, 5.5, 3.3, 0, 0.08), '#e9ecef', true);
      F.obb(0.6, 0, 2.6, 3.4, -0.2, 12, ARCH, 0.08);
    } else if (/Maltese/.test(name)) {
      decal(-386.5, -1165.5, 0, 12.4, 12.4, 512, 512, (g, w) => {
        const c = w / 2;
        g.beginPath();
        for (let i = 0; i <= 8; i++) { const a = (i / 8) * Math.PI * 2 + Math.PI / 8; g[i ? 'lineTo' : 'moveTo'](c + Math.cos(a) * c, c + Math.sin(a) * c); }
        g.fillStyle = '#cfc6b4';
        g.fill();
        g.strokeStyle = '#6d665c';
        g.lineWidth = w * 0.012;
        for (let k = 1; k <= 11; k++) {
          const r = w * 0.06 + k * w * 0.036, gap = 0.12 + (k % 3) * 0.6;
          g.beginPath();
          for (let i = 0; i <= 40; i++) {
            const a = gap + 0.2 + (i / 40) * (Math.PI * 2 - 0.4), rr = r / Math.cos((a % (Math.PI / 4)) - Math.PI / 8);
            g[i ? 'lineTo' : 'moveTo'](c + Math.cos(a) * rr, c + Math.sin(a) * rr);
          }
          g.stroke();
        }
        for (const a of [Math.PI / 2, Math.PI * 1.25, Math.PI * 1.75]) {
          g.beginPath(); g.moveTo(c + Math.cos(a) * w * 0.1, c + Math.sin(a) * w * 0.1); g.lineTo(c + Math.cos(a) * w * 0.46, c + Math.sin(a) * w * 0.46); g.stroke();
        }
        g.fillStyle = '#8f877a';
        g.beginPath(); g.arc(c, c, w * 0.07, 0, Math.PI * 2); g.fill();
      });
    } else if (/Checkerboard/.test(name)) {
      decal(-212.5, 152.5, 0.15, 11.6, 11.6, 512, 512, (g, w) => {
        const c = w / 2, s = w * 0.42, q = s / 8;
        g.save();
        g.beginPath(); g.arc(c, c, c, 0, Math.PI * 2); g.clip();
        pavers(g, w, w, 8, () => '#a65a4a');
        g.restore();
        g.fillStyle = '#e6dcc6';
        g.fillRect(c - s / 2 - 6, c - s / 2 - 6, s + 12, s + 12);
        for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {
          g.fillStyle = (i + j) % 2 ? '#2e2e30' : '#e9e2cf';
          g.fillRect(c - s / 2 + i * q, c - s / 2 + j * q, q, q);
        }
      });
    } else if (p.t === 'monument' || p.t === 'plaque') {
      plaque(frame(p.x, p.z, 0));
    }
  }

  for (const [k, list] of Object.entries(lists)) {
    if (!list.length) continue;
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
    mesh(out, mats[k]);
  }
}
