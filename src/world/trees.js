import * as THREE from 'three';
import { paintMaterial, windDepthMaterial } from '../render/paint.js';
import { WIND, WIND_GLSL, WIND_TREE } from '../render/wind.js';
import { rng } from '../buildings/buildkit.js';
import { pointInRing } from './physics.js';
import { heightAt, WATER_LEVEL } from './terrain.js';
import { QUALITY } from '../core/quality.js';
import { isClear, clearNear } from './clear.js';

export const OAK = 0, MAPLE = 1, ORNAMENTAL = 2, FIR = 3, CEDAR = 4;
export const SPECIES = [
  { name: 'red oak', H: 17, R: 7.6, base: 3.4, bark: '#5b4a3c' },
  { name: 'maple', H: 11.5, R: 4.8, base: 2.6, bark: '#66574a' },
  { name: 'ornamental', H: 6.6, R: 3.8, base: 1.6, bark: '#5a4038' },
  { name: 'Douglas fir', H: 30, R: 4.8, base: 8.5, bark: '#5a4434', conifer: true },
  { name: 'western redcedar', H: 21, R: 4.9, base: 1.2, bark: '#6e4a35', conifer: true },
];
const NEAR = QUALITY.treeNear;
const FAR = QUALITY.treeFar;
const CELL = 60;

function hash(x, z, k) {
  const s = Math.sin(x * 12.9898 + z * 78.233 + k * 37.719) * 43758.5453;
  return s - Math.floor(s);
}

export function treeSpec(t) {
  const sp = t[4] ?? (t[3] === 1 ? FIR : MAPLE);
  const conifer = SPECIES[sp].conifer;
  const base = conifer ? 0.72 + (t[2] - 0.7) * 0.55 : t[2];
  const s = base * (0.88 + hash(t[0], t[1], 1) * 0.24);
  return { sp, s, sy: s * (0.9 + hash(t[0], t[1], 2) * 0.2), rot: hash(t[0], t[1], 3) * Math.PI * 2 };
}

export function treeShape(t, g) {
  const { sp, s, sy } = treeSpec(t);
  const S = SPECIES[sp];
  if (S.conifer) return { x: t[0], z: t[1], cone: true, y0: g + S.base * sy, y1: g + S.H * sy, r: S.R * s, trunk: 0.4 * s };
  const ry = (S.H - S.base) * 0.5 * sy;
  return { x: t[0], z: t[1], cone: false, cy: g + S.base * sy + ry, rx: S.R * 0.92 * s, ry, trunk: 0.32 * s };
}

function grid(cell) {
  const map = new Map();
  return {
    add(minx, minz, maxx, maxz, v) {
      for (let ix = Math.floor(minx / cell); ix <= Math.floor(maxx / cell); ix++) {
        for (let iz = Math.floor(minz / cell); iz <= Math.floor(maxz / cell); iz++) {
          const k = ix * 65536 + iz;
          if (!map.has(k)) map.set(k, []);
          map.get(k).push(v);
        }
      }
    },
    at(x, z) { return map.get(Math.floor(x / cell) * 65536 + Math.floor(z / cell)) || []; },
  };
}

function bounds(p) {
  let minx = Infinity, minz = Infinity, maxx = -Infinity, maxz = -Infinity;
  for (let i = 0; i < p.length; i += 2) {
    minx = Math.min(minx, p[i]); maxx = Math.max(maxx, p[i]);
    minz = Math.min(minz, p[i + 1]); maxz = Math.max(maxz, p[i + 1]);
  }
  return [minx, minz, maxx, maxz];
}

function segDist(x, z, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - ax - t * dx, z - az - t * dz);
}

const AVENUES = [
  [/^Main Mall/, 10.5, 6.5, [OAK]],
  [/^University Boulevard/, 12, 4.5, [MAPLE, OAK, MAPLE]],
  [/^(East Mall|West Mall|Lower Mall|Health Sciences Mall|Student Union Boulevard|Agronomy Road|Wesbrook Mall|Thunderbird Boulevard|Agricultural Road|Memorial Road|Stores Road)/, 14, 3.6, [MAPLE, OAK, ORNAMENTAL, MAPLE]],
];
const BLOCKED = new Set(['water', 'pool', 'pitch', 'track', 'parking', 'plaza', 'sand', 'farm']);
const LAWN = new Set(['grass', 'park', 'garden']);

export function plantCampus(data) {
  const blds = grid(50), roads = grid(30), areas = grid(100), trees = grid(12);
  for (const b of data.buildings) {
    const [minx, minz, maxx, maxz] = bounds(b.p);
    blds.add(minx - 6, minz - 6, maxx + 6, maxz + 6, { rings: [b.p, ...(b.h || [])], minx, minz, maxx, maxz });
  }
  for (const r of data.roads) {
    for (let i = 0; i + 3 < r.p.length; i += 2) {
      const s = [r.p[i], r.p[i + 1], r.p[i + 2], r.p[i + 3], r.w / 2];
      roads.add(Math.min(s[0], s[2]) - 8, Math.min(s[1], s[3]) - 8, Math.max(s[0], s[2]) + 8, Math.max(s[1], s[3]) + 8, s);
    }
  }
  for (const a of data.areas) {
    const [minx, minz, maxx, maxz] = bounds(a.p);
    areas.add(minx, minz, maxx, maxz, { t: a.t, rings: [a.p, ...(a.h || [])], minx, minz, maxx, maxz });
  }
  const inRings = (rings, x, z) => rings.reduce((ins, ring) => (pointInRing(ring, x, z) ? !ins : ins), false);
  const areaAt = (x, z, test) => areas.at(x, z).some((a) => x >= a.minx && x <= a.maxx && z >= a.minz && z <= a.maxz && test(a.t) && inRings(a.rings, x, z));
  const nearBuilding = (x, z, margin) => blds.at(x, z).some((b) => {
    if (x < b.minx - margin || x > b.maxx + margin || z < b.minz - margin || z > b.maxz + margin) return false;
    if (inRings(b.rings, x, z)) return true;
    for (const r of b.rings) for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if (segDist(x, z, r[j], r[j + 1], r[i], r[i + 1]) < margin) return true;
    return false;
  });
  const roadGap = (x, z) => {
    let best = 50;
    for (const s of roads.at(x, z)) best = Math.min(best, segDist(x, z, s[0], s[1], s[2], s[3]) - s[4]);
    return best;
  };
  const crowded = (x, z, d) => {
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const t of trees.at(x + i * 12, z + j * 12)) if (Math.hypot(t[0] - x, t[1] - z) < d) return true;
    return false;
  };
  const put = (t) => { trees.add(t[0], t[1], t[0], t[1], t); return t; };
  const ok = (x, z, margin, gap, spacing) => heightAt(x, z) > WATER_LEVEL + 1.5 && isClear(x, z, gap) && !nearBuilding(x, z, margin) && !crowded(x, z, spacing) && !areaAt(x, z, (t) => BLOCKED.has(t));

  for (const t of data.trees) {
    const spot = clearNear(t[0], t[1], 0.4, 3);
    if (spot) [t[0], t[1]] = spot;
    const h = hash(t[0], t[1], 9);
    if (areaAt(t[0], t[1], (k) => k === 'wood')) t[4] = t[3] === 1 ? (h < 0.6 ? FIR : CEDAR) : MAPLE;
    else t[4] = t[3] === 1 ? (h < 0.62 ? CEDAR : FIR) : h < 0.45 ? MAPLE : h < 0.8 ? ORNAMENTAL : OAK;
    put(t);
  }
  const added = [];
  for (const [re, spacing, off, mix] of AVENUES) {
    for (const r of data.roads) {
      if (!r.n || !re.test(r.n)) continue;
      let carry = spacing / 2;
      for (let i = 0; i + 3 < r.p.length; i += 2) {
        const ax = r.p[i], az = r.p[i + 1], bx = r.p[i + 2], bz = r.p[i + 3];
        const len = Math.hypot(bx - ax, bz - az);
        if (len < 0.01) continue;
        const ux = (bx - ax) / len, uz = (bz - az) / len;
        for (let u = carry; u < len; u += spacing) {
          for (const side of [-1, 1]) {
            const d = r.w / 2 + off + hash(ax + u, az, side) * 1.2;
            const x = ax + ux * u - uz * d * side, z = az + uz * u + ux * d * side;
            if (!ok(x, z, 4, 1.6, spacing * 0.6)) continue;
            const k = hash(x, z, 4);
            added.push(put([Math.round(x * 10) / 10, Math.round(z * 10) / 10, mix[0] === OAK && mix.length === 1 ? 1.15 + k * 0.25 : 0.85 + k * 0.3, 0, mix[Math.floor(k * mix.length)]]));
          }
        }
        carry = (carry - len) % spacing;
        if (carry < 0) carry += spacing;
      }
    }
  }
  const STEP = 22;
  for (const a of data.areas) {
    if (!LAWN.has(a.t)) continue;
    const [minx, minz, maxx, maxz] = bounds(a.p);
    const rings = [a.p, ...(a.h || [])];
    for (let gx = Math.floor(minx / STEP) * STEP; gx < maxx; gx += STEP) {
      for (let gz = Math.floor(minz / STEP) * STEP; gz < maxz; gz += STEP) {
        const x = gx + hash(gx, gz, 5) * STEP, z = gz + hash(gx, gz, 6) * STEP;
        if (!inRings(rings, x, z) || areaAt(x, z, (k) => k === 'wood')) continue;
        const edge = roadGap(x, z) < 12 || nearBuilding(x, z, 14);
        if (hash(gx, gz, 7) > (edge ? 0.7 : 0.22) || !ok(x, z, 5, 2.2, 8)) continue;
        const k = hash(x, z, 8);
        const sp = k < 0.4 ? ORNAMENTAL : k < 0.65 ? MAPLE : k < 0.8 ? OAK : k < 0.93 ? CEDAR : FIR;
        added.push(put([Math.round(x * 10) / 10, Math.round(z * 10) / 10, 0.8 + hash(x, z, 10) * 0.4, SPECIES[sp].conifer ? 1 : 0, sp]));
      }
    }
  }
  for (const t of added) data.trees.push(t);
  return added.length;
}

const BARK_UV = [0.97, 0.88];
export const LEAF_UV = [0, 0, 0.5, 1];
export const SOLID_UV = [0.97, 0.12];
const BOUGH_UV = [0.5, 0, 0.875, 1];
let LEAF_TEX = null;

function leafTexture() {
  if (LEAF_TEX) return LEAF_TEX;
  const cv = document.createElement('canvas');
  cv.width = 512;
  cv.height = 256;
  const g = cv.getContext('2d');
  const r = rng(4242);
  const grey = (v) => 'rgb(' + v + ',' + v + ',' + Math.round(v * 0.97) + ')';
  for (let i = 0; i < 190; i++) {
    const a = r() * Math.PI * 2, d = Math.pow(r(), 0.7) * 104;
    const x = 128 + Math.cos(a) * d, y = 128 + Math.sin(a) * d * 0.92;
    const len = 13 + r() * 9, wid = 6 + r() * 4;
    g.save();
    g.translate(x, y);
    g.rotate(r() * Math.PI);
    g.fillStyle = grey(Math.round(196 + r() * 48 + (128 - y) * 0.1));
    g.beginPath();
    g.ellipse(0, 0, len / 2, wid / 2, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
  g.lineCap = 'round';
  g.fillStyle = grey(168);
  g.beginPath();
  g.moveTo(262, 120);
  g.quadraticCurveTo(360, 84, 440, 116);
  g.quadraticCurveTo(452, 128, 440, 140);
  g.quadraticCurveTo(360, 172, 262, 136);
  g.closePath();
  g.fill();
  const bough = (x0, y0, ang, len, w, depth) => {
    const x1 = x0 + Math.cos(ang) * len, y1 = y0 + Math.sin(ang) * len;
    g.strokeStyle = grey(190);
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x1, y1);
    g.stroke();
    const n = Math.round(len / 3);
    for (let k = 1; k <= n; k++) {
      const t = k / n, px = x0 + (x1 - x0) * t, py = y0 + (y1 - y0) * t, nl = (1 - t * 0.45) * [11, 15, 20][depth] * (0.7 + r() * 0.5);
      for (const sgn of [-1, 1]) {
        const na = ang + sgn * (0.85 + r() * 0.4);
        g.strokeStyle = grey(Math.round(198 + r() * 52));
        g.lineWidth = 2.4 + r() * 1.6;
        g.beginPath();
        g.moveTo(px, py);
        g.lineTo(px + Math.cos(na) * nl, py + Math.sin(na) * nl);
        g.stroke();
      }
      if (depth && k % 2 === 1 && t > 0.08 && t < 0.85) bough(px, py, ang + (k % 4 === 1 ? -1 : 1) * (0.45 + r() * 0.3), len * (0.5 - t * 0.3), w * 0.6, depth - 1);
    }
  };
  bough(262, 128, 0, 180, 5, 2);
  g.fillStyle = '#ffffff';
  g.fillRect(480, 4, 32, 56);
  g.fillRect(480, 196, 32, 56);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  LEAF_TEX = t;
  return t;
}

class Geo {
  constructor() { this.p = []; this.n = []; this.c = []; this.u = []; }

  vert(p, n, c, uv) {
    this.p.push(p[0], p[1], p[2]);
    this.n.push(n[0], n[1], n[2]);
    this.c.push(c.r, c.g, c.b);
    this.u.push(uv[0], uv[1]);
  }

  mesh(geo, hex) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const c = new THREE.Color(hex), p = g.attributes.position.array, n = g.attributes.normal.array;
    for (let i = 0; i < p.length; i += 3) this.vert([p[i], p[i + 1], p[i + 2]], [n[i], n[i + 1], n[i + 2]], c, BARK_UV);
  }

  geometry() {
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    out.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    out.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    out.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    out.computeBoundingSphere();
    return out;
  }
}

const LIGHT = new THREE.Color('#fbfcf4'), DARK = new THREE.Color('#aebd9f');
const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3(), tmpN = new THREE.Vector3(), tmpC = new THREE.Color();

function card(G, c, ux, uy, uz, vx, vy, vz, uvr, crownC, crownE, out = 0.45, tint = null) {
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  const pts = corners.map(([a, b]) => [c[0] + ux * a + vx * b, c[1] + uy * a + vy * b, c[2] + uz * a + vz * b]);
  const uvs = corners.map(([a, b]) => [uvr[0] + (uvr[2] - uvr[0]) * (a + 1) / 2, uvr[1] + (uvr[3] - uvr[1]) * (b + 1) / 2]);
  tmpA.set((c[0] - crownC[0]) / crownE[0], (c[1] - crownC[1]) / crownE[1] + 0.3, (c[2] - crownC[2]) / crownE[0]).normalize();
  for (const k of [0, 1, 2, 0, 2, 3]) {
    const p = pts[k];
    const dx = p[0] - crownC[0], dy = p[1] - crownC[1], dz = p[2] - crownC[2];
    tmpN.set(dx / crownE[0], dy / crownE[1] + 0.3, dz / crownE[0]).normalize().multiplyScalar(0.4).addScaledVector(tmpA, 0.6);
    tmpN.y += 0.8;
    tmpN.normalize();
    const t = THREE.MathUtils.clamp(0.5 + dy / (crownE[1] * 2.2), 0, 1) * (1 - out) + THREE.MathUtils.clamp(Math.hypot(dx, dz) / (crownE[0] * 1.2), 0, 1) * out;
    tmpC.copy(DARK).lerp(LIGHT, t);
    if (tint) tmpC.multiply(tint);
    G.vert(p, [tmpN.x, tmpN.y, tmpN.z], tmpC, uvs[k]);
  }
}

export function randomCard(G, r, c, size, uvr, crownC, crownE, tint = null) {
  tmpN.set(r() * 2 - 1, (r() * 2 - 1) * 0.7, r() * 2 - 1).normalize();
  tmpA.set(r() - 0.5, r() - 0.5, r() - 0.5).cross(tmpN).normalize().multiplyScalar(size / 2);
  tmpB.crossVectors(tmpN, tmpA).normalize().multiplyScalar(size / 2);
  card(G, c, tmpA.x, tmpA.y, tmpA.z, tmpB.x, tmpB.y, tmpB.z, uvr, crownC, crownE, 0.45, tint);
}

function limb(G, r0, r1, len, tilt, yaw, x, y, z, hex, seg = 5) {
  G.mesh(new THREE.CylinderGeometry(r1, r0, len, seg, 1, true).translate(0, len / 2, 0).rotateZ(tilt).rotateY(yaw).translate(x, y, z), hex);
}

const BROAD = {
  [OAK]: { trunk: [0.62, 0.4, 4.8, 7], limbs: [4, 0.3, 5.6, 0.78, 3.4], c: [0, 10.6, 0], e: [5.0, 3.6], n: 16, br: [2.3, 3.0], sy: 0.85, fill: 4.4 },
  [MAPLE]: { trunk: [0.34, 0.22, 4.0, 6], limbs: [3, 0.16, 3.2, 0.6, 2.8], c: [0, 7.4, 0], e: [2.9, 2.4], n: 11, br: [1.7, 2.2], sy: 0.9, fill: 2.9 },
  [ORNAMENTAL]: { trunk: [0.2, 0.14, 1.9, 5], limbs: [3, 0.12, 2.7, 0.72, 1.5], c: [0, 4.4, 0], e: [2.4, 1.2], n: 9, br: [1.35, 1.7], sy: 0.66, fill: 2.0 },
};

function broadModel(sp, seed, lod) {
  const S = SPECIES[sp], C = BROAD[sp], r = rng(seed), G = new Geo();
  const [t0, t1, th, ts] = C.trunk, [ln, l0, ll, lt, ly] = C.limbs;
  limb(G, t0, t1, th, 0, 0, 0, 0, 0, S.bark, lod ? 5 : ts);
  for (let i = 0; i < ln; i++) {
    const tilt = lt + r() * 0.3, yaw = (i / ln) * Math.PI * 2 + r();
    if (!lod) limb(G, l0, l0 * 0.35, ll, tilt, yaw, 0, ly, 0, S.bark, 4);
  }
  const ce = [C.e[0] + C.br[1] * 0.6, C.e[1] + C.br[1] * 0.5];
  const per = lod ? 1 : 4, grow = lod ? 1.55 : 1;
  for (let k = 0; k < (lod ? 2 : 6); k++) randomCard(G, r, [C.c[0] + (r() - 0.5) * C.fill, C.c[1] + (r() - 0.5) * C.fill * C.sy, C.c[2] + (r() - 0.5) * C.fill], C.fill * 1.9 * grow, LEAF_UV, C.c, ce);
  for (let i = 0; i < C.n; i++) {
    const y = 1 - ((i + 0.5) / C.n) * 1.75, rad = Math.sqrt(Math.max(0, 1 - y * y)), phi = i * 2.39996 + r() * 0.5;
    const br = C.br[0] + r() * (C.br[1] - C.br[0]);
    const bx = C.c[0] + Math.cos(phi) * rad * C.e[0], by = C.c[1] + y * C.e[1], bz = C.c[2] + Math.sin(phi) * rad * C.e[0];
    for (let k = 0; k < per; k++) {
      const j = lod ? 0 : br * 0.45;
      randomCard(G, r, [bx + (r() - 0.5) * j * 2, by + (r() - 0.5) * j * 2 * C.sy, bz + (r() - 0.5) * j * 2], br * 2.1 * grow, LEAF_UV, C.c, ce);
    }
  }
  return G.geometry();
}

function coniferModel(sp, seed, lod) {
  const S = SPECIES[sp], r = rng(seed), fir = sp === FIR, G = new Geo();
  limb(G, fir ? 0.62 : 0.78, 0.12, S.H * 0.94, 0, 0, 0, 0, 0, S.bark, lod ? 4 : 6);
  const c = [0, (S.base + S.H) / 2, 0], e = [S.R, (S.H - S.base) / 2];
  const coreR = S.R * (fir ? 0.32 : 0.55), coreH = S.H - S.base - 1;
  const core = new THREE.ConeGeometry(coreR, coreH, lod ? 5 : 7, 1, true).translate(0, S.base + coreH / 2 + 0.6, 0);
  const cg = core.toNonIndexed(), cp = cg.attributes.position.array;
  for (let i = 0; i < cp.length; i += 9) for (const k of [0, 3, 6]) {
    const p = [cp[i + k], cp[i + k + 1], cp[i + k + 2]];
    tmpN.set(p[0], 0.45, p[2]).normalize();
    tmpC.copy(DARK).multiplyScalar(0.85).lerp(LIGHT, THREE.MathUtils.clamp((p[1] - S.base) / (S.H - S.base), 0, 1) * 0.4);
    G.vert(p, [tmpN.x, tmpN.y, tmpN.z], tmpC, SOLID_UV);
  }
  const gap = (fir ? 1.7 : 1.35) * (lod ? 1.5 : 1), per = lod ? 4 : fir ? 5 : 6;
  let k = 0;
  for (let y = S.base + 0.4; y < S.H - 1.2; y += gap * (0.85 + r() * 0.3), k++) {
    const t = (y - S.base) / (S.H - S.base);
    const L = (S.R * Math.pow(1 - t, fir ? 0.85 : 1.05) + 0.7) * (fir ? 0.75 + r() * 0.45 : 0.95 + r() * 0.15) * (lod ? 1.1 : 1);
    const droop = fir ? 0.2 + r() * 0.15 : 0.4 + r() * 0.15;
    for (let i = 0; i < per; i++) {
      const a = (i / per) * Math.PI * 2 + k * 1.3 + r() * 0.5;
      const dx = Math.cos(a), dz = Math.sin(a);
      tmpA.set(dx, -droop, dz).normalize();
      tmpB.set(-dz, 0, dx);
      const roll = (r() - 0.5) * 1.6;
      tmpB.applyAxisAngle(tmpA, roll).multiplyScalar(L * (fir ? 0.36 : 0.42) * (lod ? 1.3 : 1));
      const half = L / 2;
      const cc = [tmpA.x * half * 0.95, y + tmpA.y * half, tmpA.z * half * 0.95];
      card(G, cc, tmpA.x * half, tmpA.y * half, tmpA.z * half, tmpB.x, tmpB.y, tmpB.z, BOUGH_UV, c, e, 0.5);
    }
  }
  for (let i = 0; i < 2; i++) {
    const a = i * Math.PI / 2 + r();
    card(G, [0, S.H - 1.3, 0], 0, 1.4, 0, Math.cos(a) * 0.55, 0, Math.sin(a) * 0.55, [BOUGH_UV[0], BOUGH_UV[1], BOUGH_UV[2], BOUGH_UV[3]], c, e, 0.5);
  }
  return G.geometry();
}

function treeModel(sp, lod = false) {
  return SPECIES[sp].conifer ? coniferModel(sp, 31 + sp * 17, lod) : broadModel(sp, 11 + sp * 13, lod);
}

const PALETTES = {
  [OAK]: [['#679846', '#72a04a', '#6a9a4c', '#7aa64e', '#629444'], ['#9e4a2c', '#b0602f', '#8a4a2c', '#a8723a']],
  [MAPLE]: [['#6b9a44', '#7aa04a', '#86a64e', '#6e9450', '#5f8f45'], ['#d6a943', '#c9872e', '#e0b43c', '#c26b2c', '#b8562f']],
  [ORNAMENTAL]: [['#7aa04a', '#8aa850', '#6f9a4c', '#7a3e48', '#6b3a45', '#a8322c'], ['#c84a2e', '#d27a36', '#a8322c', '#e0a43a'], ['#f0c2cf', '#e8a6b8', '#f6e2e6', '#e4b4c4']],
  [FIR]: [['#4a7d50', '#4f8455', '#45764b', '#588a55', '#4c7d4a']],
  [CEDAR]: [['#6d9a4a', '#77a04e', '#679447', '#7ca552', '#6f9c4c']],
};

function seasonOf() {
  try {
    const m = Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Vancouver', month: 'numeric' }).format(new Date())) - 1;
    return { autumn: m === 9 || m === 10 ? 0.5 : m === 8 || m === 11 ? 0.22 : 0.06, bloom: m === 2 || m === 3 ? 0.65 : 0 };
  } catch {
    return { autumn: 0.15, bloom: 0 };
  }
}

function tintOf(t, sp, season, out) {
  const P = PALETTES[sp], h = hash(t[0], t[1], 11), k = hash(t[0], t[1], 12);
  let pal = P[0];
  if (sp === ORNAMENTAL && h < season.bloom) pal = P[2];
  else if (P[1] && h < season.autumn * (sp === OAK ? 0.7 : 1)) pal = P[1];
  return out.set(pal[Math.floor(k * pal.length)]).multiplyScalar(0.88 + hash(t[0], t[1], 13) * 0.24);
}

function impostorAtlas(renderer, models) {
  const N = models.length, CW = 128, CH = 256;
  const rt = new THREE.WebGLRenderTarget(N * CW, CH, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  const scene = new THREE.Scene();
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, map: leafTexture(), alphaTest: 0.5, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(models[0], mat);
  scene.add(mesh);
  const prevTarget = renderer.getRenderTarget(), prevClear = renderer.getClearColor(new THREE.Color()), prevAlpha = renderer.getClearAlpha();
  const prevShadow = renderer.shadowMap.autoUpdate;
  renderer.shadowMap.autoUpdate = false;
  renderer.setRenderTarget(rt);
  renderer.setClearColor(0x000000, 0);
  rt.scissorTest = true;
  const dims = [];
  models.forEach((geo, i) => {
    const S = SPECIES[i], W = S.R * 2.3, H = S.H * 1.05;
    dims.push(new THREE.Vector2(W, H));
    const cam = new THREE.OrthographicCamera(-W / 2, W / 2, H, 0, 0.1, 200);
    cam.position.set(0, 0, 80);
    cam.lookAt(0, 0, 0);
    mesh.geometry = geo;
    rt.viewport.set(i * CW, 0, CW, CH);
    rt.scissor.set(i * CW, 0, CW, CH);
    renderer.setRenderTarget(rt);
    renderer.clear();
    renderer.render(scene, cam);
  });
  rt.scissorTest = false;
  renderer.setRenderTarget(prevTarget);
  renderer.setClearColor(prevClear, prevAlpha);
  renderer.shadowMap.autoUpdate = prevShadow;
  rt.viewport.set(0, 0, N * CW, CH);
  rt.scissor.set(0, 0, N * CW, CH);
  mat.dispose();
  return { texture: rt.texture, dims, N };
}

const SKY_LUM = 'dot( uSkyTint, vec3( 0.3, 0.5, 0.2 ) )';
const LEAF_MATS = {};

export function leafMaterial(sway = true) {
  if (LEAF_MATS[sway]) return LEAF_MATS[sway];
  const mat = paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, map: leafTexture(), alphaTest: 0.5, side: THREE.DoubleSide }), { fade: true, sway });
  if (sway) mat.defines = { ...mat.defines, WIND_FLUTTER: '' };
  const base = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, r) => {
    base(shader, r);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vLeaf;')
      .replace('#include <color_vertex>', THREE.ShaderChunk.color_vertex.replace('vColor.rgb *= instanceColor.rgb;', 'vLeaf = 1.0 - step( 0.9, uv.x ) * step( 0.5, uv.y );\nvColor.rgb *= mix( vec3( 1.0 ), instanceColor.rgb, vLeaf );').replace('#if defined( USE_COLOR_ALPHA )', 'vLeaf = 1.0 - step( 0.9, uv.x ) * step( 0.5, uv.y );\n#if defined( USE_COLOR_ALPHA )'));
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vLeaf;')
      .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'))
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vLeaf * 0.45 * ' + SKY_LUM + ';')
      .replace('#include <alphatest_fragment>', '{\n  vec2 ts = vMapUv * vec2( 512.0, 256.0 );\n  float lod = 0.5 * log2( max( dot( dFdx( ts ), dFdx( ts ) ), dot( dFdy( ts ), dFdy( ts ) ) ) );\n  diffuseColor.a *= 1.0 + max( lod, 0.0 ) * 0.22;\n}\n#include <alphatest_fragment>')
      .replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.a = 1.0 - vLeaf;');
  };
  mat.customProgramCacheKey = () => 'paint-fade' + (sway ? '-sway' : '') + '-leaf';
  LEAF_MATS[sway] = mat;
  return mat;
}

export function addTrees(group, trees, renderer) {
  const season = seasonOf();
  const near = SPECIES.map((_, sp) => treeModel(sp));
  const mid = SPECIES.map((_, sp) => treeModel(sp, true));
  const atlas = impostorAtlas(renderer, near);
  const mat = leafMaterial();
  const depth = windDepthMaterial(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: leafTexture(), alphaTest: 0.5, side: THREE.DoubleSide }));

  const nearCut = { value: new THREE.Vector3(0, 0, -1) };
  const farMat = paintMaterial(new THREE.MeshStandardMaterial({ map: atlas.texture, alphaTest: 0.42, roughness: 0.9 }));
  const farCompile = farMat.onBeforeCompile;
  farMat.onBeforeCompile = (shader, r) => {
    farCompile(shader, r);
    shader.uniforms.uNearCut = nearCut;
    shader.uniforms.uDims = { value: atlas.dims };
    Object.assign(shader.uniforms, WIND);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uNearCut;\nuniform vec2 uDims[ ' + atlas.N + ' ];\nattribute float aSp;\nvec3 bbSide;\n' + WIND_GLSL)
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv.x = ( aSp + vMapUv.x ) / ' + atlas.N.toFixed(1) + ';')
      .replace('#include <beginnormal_vertex>', [
        'vec2 bbDir = instanceMatrix[ 3 ].xz - cameraPosition.xz;',
        'bbDir = length( bbDir ) > 0.001 ? normalize( bbDir ) : vec2( 0.0, 1.0 );',
        'bbSide = vec3( -bbDir.y, 0.0, bbDir.x );',
        'vec3 objectNormal = normalize( bbSide * position.x * 1.5 + vec3( 0.0, position.y - 0.4, 0.0 ) - vec3( bbDir.x, 0.0, bbDir.y ) * 0.75 );',
        '#ifdef USE_TANGENT',
        'vec3 objectTangent = vec3( tangent.xyz );',
        '#endif',
      ].join('\n'))
      .replace('#include <begin_vertex>', [
        'vec2 bbDim = uDims[ int( aSp + 0.5 ) ];',
        'vec3 transformed = bbSide * position.x * bbDim.x + vec3( 0.0, position.y * bbDim.y, 0.0 );',
        WIND_TREE,
        'if ( distance( instanceMatrix[ 3 ].xz, uNearCut.xy ) < uNearCut.z ) transformed = vec3( 0.0 );',
      ].join('\n'));
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <color_fragment>', 'float leaf = step( 0.14, diffuseColor.g );\n#if defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR )\ndiffuseColor.rgb *= mix( vec3( 1.0 ), vColor.rgb, leaf );\n#endif')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * leaf * 0.45 * ' + SKY_LUM + ';')
      .replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.a = 1.0 - leaf;');
  };
  farMat.customProgramCacheKey = () => 'paint-far-impostor';

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Quaternion();
  const col = new THREE.Color();
  const items = trees.map((t) => {
    const spec = treeSpec(t);
    p.set(t[0], heightAt(t[0], t[1]) - 0.15, t[1]);
    s.set(spec.s, spec.sy, spec.s);
    q.setFromAxisAngle(up, spec.rot);
    return { x: t[0], z: t[1], sp: spec.sp, matrix: m4.compose(p, q, s).clone(), flat: m4.compose(p, one, s).clone(), color: tintOf(t, spec.sp, season, col).clone() };
  });

  const quad = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
  quad.setAttribute('aSp', new THREE.InstancedBufferAttribute(new Float32Array(items.map((it) => it.sp)), 1));
  const far = new THREE.InstancedMesh(quad, farMat, items.length);
  items.forEach((it, i) => { far.setMatrixAt(i, it.flat); far.setColorAt(i, it.color); });
  far.computeBoundingSphere();
  far.receiveShadow = true;
  group.add(far);

  const lodMeshes = (geos, shadow) => geos.map((geo, sp) => {
    const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, items.filter((it) => it.sp === sp).length));
    mesh.count = 0;
    mesh.castShadow = shadow;
    mesh.customDepthMaterial = depth;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    group.add(mesh);
    return mesh;
  });
  const nearMeshes = lodMeshes(near, true), midMeshes = lodMeshes(mid, false);
  const cells = new Map();
  for (const it of items) {
    const key = Math.floor(it.x / CELL) + ',' + Math.floor(it.z / CELL);
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(it);
  }
  let cx = Infinity, cz = Infinity;
  return {
    update(focus) {
      if (!focus || Math.hypot(focus.x - cx, focus.z - cz) < 10) return;
      cx = focus.x;
      cz = focus.z;
      for (const m of nearMeshes) m.count = 0;
      for (const m of midMeshes) m.count = 0;
      const c = Math.ceil(FAR / CELL);
      const ix = Math.floor(cx / CELL), iz = Math.floor(cz / CELL);
      for (let i = -c; i <= c; i++) {
        for (let j = -c; j <= c; j++) {
          for (const it of cells.get(ix + i + ',' + (iz + j)) || []) {
            const d = Math.hypot(it.x - cx, it.z - cz);
            if (d >= FAR) continue;
            const m = (d < NEAR ? nearMeshes : midMeshes)[it.sp];
            m.setMatrixAt(m.count, it.matrix);
            m.setColorAt(m.count, it.color);
            m.count++;
          }
        }
      }
      for (const m of [...nearMeshes, ...midMeshes]) {
        m.instanceMatrix.needsUpdate = true;
        if (m.instanceColor) m.instanceColor.needsUpdate = true;
      }
      nearCut.value.set(cx, cz, FAR);
    },
  };
}
