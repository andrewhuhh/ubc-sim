import * as THREE from 'three';
import { paintMaterial } from '../render/paint.js';
import { withGlass } from '../render/glass.js';
import { addEmitter } from '../render/emitters.js';
import { pointInRing } from '../world/physics.js';
import { heightAt, baseOf } from '../world/terrain.js';
import { Acc, box, geometryFrom, TRIM_ATTRS } from './buildkit.js';

export const SHOP_COLORS = {
  cafe: '#7a4a2a', food: '#b83a2e', grocery: '#2f7a36', bar: '#55307a', bank: '#1f4e8c',
  pharmacy: '#16856a', books: '#1d3c6e', service: '#56636d', shop: '#a87a12',
};
export const SHOP_LABELS = {
  cafe: 'Café', food: 'Restaurant', grocery: 'Grocery', bar: 'Pub', bank: 'Bank',
  pharmacy: 'Pharmacy', books: 'Bookstore', service: 'Services', shop: 'Shop',
};
const AWNING = new Set(['cafe', 'food', 'grocery', 'bar', 'books']);
const REACH = 25;
const CELL_W = 512, CELL_H = 96, COLS = 4;
const SIGN_ATTRS = { position: 3, normal: 3, color: 3, uv: 2 };

function nearestEdges(b, x, z) {
  const p = b.p, n = p.length / 2, out = [];
  for (let i = 0; i < n; i++) {
    const ax = p[i * 2], az = p[i * 2 + 1], j = (i + 1) % n, dx = p[j * 2] - ax, dz = p[j * 2 + 1] - az, len = Math.hypot(dx, dz);
    if (len < 5) continue;
    const ux = dx / len, uz = dz / len;
    let nx = uz, nz = -ux;
    if (pointInRing(p, ax + dx / 2 + nx * 0.3, az + dz / 2 + nz * 0.3)) { nx = -nx; nz = -nz; }
    const u = Math.max(0, Math.min(len, (x - ax) * ux + (z - az) * uz));
    out.push({ i, ax, az, ux, uz, nx, nz, len, u, d: Math.hypot(ax + ux * u - x, az + uz * u - z) });
  }
  return out.sort((a, b2) => a.d - b2.d);
}

export function planStorefronts(data) {
  const blds = data.buildings.filter((b) => !(b.m > 0.5) && b.H >= 4 && !b.skip && !b.shell && b.k !== 'roof' && b.k !== 'house');
  const box2 = blds.map((b) => {
    let minx = Infinity, minz = Infinity, maxx = -Infinity, maxz = -Infinity;
    for (let i = 0; i < b.p.length; i += 2) { minx = Math.min(minx, b.p[i]); maxx = Math.max(maxx, b.p[i]); minz = Math.min(minz, b.p[i + 1]); maxz = Math.max(maxz, b.p[i + 1]); }
    return { b, minx, minz, maxx, maxz, base: baseOf(b) };
  });
  const insideAny = (x, z, skip) => data.buildings.some((o) => o !== skip && !(o.m > 2) && pointInRing(o.p, x, z));
  const used = new Map(), fronts = [];
  const dist = (e, x, z) => {
    if (x >= e.minx && x <= e.maxx && z >= e.minz && z <= e.maxz && pointInRing(e.b.p, x, z)) return 0;
    if (x < e.minx - REACH || x > e.maxx + REACH || z < e.minz - REACH || z > e.maxz + REACH) return Infinity;
    return nearestEdges(e.b, x, z)[0]?.d ?? Infinity;
  };
  for (const s of data.shops || []) {
    let best = null, bd = REACH;
    for (const e of box2) {
      const d = dist(e, s.x, s.z);
      if (d < bd || (d === 0 && best && bd === 0 && Math.abs(e.maxx - e.minx) * Math.abs(e.maxz - e.minz) < Math.abs(best.maxx - best.minx) * Math.abs(best.maxz - best.minz))) { bd = d; best = e; }
    }
    if (!best) continue;
    const w = Math.min(5.2, Math.max(3.6, s.n.length * 0.34 + 1.4));
    let placed = null;
    for (const ed of nearestEdges(best.b, s.x, s.z)) {
      if (ed.len < w + 1.2 || ed.d > 45) continue;
      const key = best.b.id + ':' + ed.i, taken = used.get(key) || [];
      const lo = w / 2 + 0.5, hi = ed.len - w / 2 - 0.5;
      const want = Math.max(lo, Math.min(hi, ed.u));
      const tries = [want];
      for (let k = 1; k < 20; k++) tries.push(want + k * 0.9, want - k * 0.9);
      for (const u of tries) {
        if (u < lo || u > hi || taken.some(([a, b2]) => u + w / 2 + 0.4 > a && u - w / 2 - 0.4 < b2)) continue;
        const x = ed.ax + ed.ux * u, z = ed.az + ed.uz * u;
        const ends = [-w / 2, 0, w / 2].map((o) => [x + ed.ux * o + ed.nx * 1.2, z + ed.uz * o + ed.nz * 1.2]);
        if (ends.some(([px, pz]) => insideAny(px, pz, best.b))) continue;
        const gs = ends.map(([px, pz]) => heightAt(px, pz));
        const g = Math.max(...gs);
        if (best.b.H - (g - best.base) < 4.5 || Math.max(...gs) - Math.min(...gs) > 0.9) continue;
        placed = { u, x, z, g };
        break;
      }
      if (!placed) continue;
      taken.push([placed.u - w / 2, placed.u + w / 2]);
      used.set(key, taken);
      fronts.push({ shop: s, b: best.b, x: placed.x, z: placed.z, ux: ed.ux, uz: ed.uz, nx: ed.nx, nz: ed.nz, w, g: placed.g, cell: fronts.length });
      break;
    }
  }
  return fronts;
}

const INSIDE = { cafe: 1, food: 1, bar: 1, bank: 2, service: 2 };

function interiorTexture() {
  const W = 256, H = 128, cv = [0, 1].map(() => Object.assign(document.createElement('canvas'), { width: W, height: H * 3 }));
  const [day, lit] = cv.map((c) => c.getContext('2d'));
  for (const [g, back, ink, glow] of [[day, ['#3d5262', '#25343f'], 'rgba(20,28,34,0.55)', null], [lit, ['#ffdca0', '#e89a4c'], 'rgba(70,40,20,0.75)', '#fff4d8']]) {
    for (let v = 0; v < 3; v++) {
      const y = v * H, grad = g.createLinearGradient(0, y, 0, y + H);
      grad.addColorStop(0, back[0]);
      grad.addColorStop(1, back[1]);
      g.fillStyle = grad;
      g.fillRect(0, y, W, H);
      g.fillStyle = ink;
      if (v === 0) {
        for (let x = 10; x < W - 30; x += 62) {
          g.fillRect(x, y + 30, 44, 90);
          for (let k = 0; k < 4; k++) g.fillRect(x - 4, y + 44 + k * 20, 52, 3);
        }
      } else if (v === 1) {
        g.fillRect(0, y + 78, W * 0.45, 50);
        for (let x = W * 0.55; x < W; x += 52) {
          g.fillRect(x, y + 92, 34, 5);
          g.fillRect(x + 15, y + 97, 4, 31);
          g.fillRect(x - 8, y + 100, 6, 28);
          g.fillRect(x + 36, y + 100, 6, 28);
        }
      } else {
        g.fillRect(0, y + 84, W, 44);
        for (let x = 30; x < W; x += 70) g.fillRect(x, y + 36, 40, 26);
      }
      if (glow) {
        g.fillStyle = glow;
        for (let x = 30; x < W; x += 64) g.fillRect(x, y + 4, 22, 5);
      }
      g.fillStyle = 'rgba(255,255,255,0.10)';
      for (let k = 0; k < 2; k++) {
        const x0 = 40 + k * 120;
        g.beginPath();
        g.moveTo(x0, y);
        g.lineTo(x0 + 26, y);
        g.lineTo(x0 - 30, y + H);
        g.lineTo(x0 - 56, y + H);
        g.fill();
      }
    }
  }
  return cv.map((c) => {
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  });
}

function signAtlas(fronts) {
  const rows = Math.max(1, Math.ceil(fronts.length / COLS));
  const cv = document.createElement('canvas');
  cv.width = CELL_W * COLS;
  cv.height = CELL_H * rows;
  const g = cv.getContext('2d');
  for (const f of fronts) {
    const x = (f.cell % COLS) * CELL_W, y = Math.floor(f.cell / COLS) * CELL_H;
    g.fillStyle = SHOP_COLORS[f.shop.t] || SHOP_COLORS.shop;
    g.fillRect(x, y, CELL_W, CELL_H);
    g.strokeStyle = 'rgba(255,255,255,0.55)';
    g.lineWidth = 4;
    g.strokeRect(x + 6, y + 6, CELL_W - 12, CELL_H - 12);
    let size = 58;
    g.font = '700 ' + size + 'px system-ui, sans-serif';
    while (size > 20 && g.measureText(f.shop.n).width > CELL_W - 44) { size -= 2; g.font = '700 ' + size + 'px system-ui, sans-serif'; }
    g.fillStyle = '#fff8ea';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(f.shop.n, x + CELL_W / 2, y + CELL_H / 2 + 2);
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return { tex: t, rows };
}

export function addStorefronts({ data, group }) {
  const fronts = planStorefronts(data);
  if (!fronts.length) return { fronts, setGlow() {}, near() { return null; } };
  const frame = new Acc(TRIM_ATTRS), glass = new Acc(SIGN_ATTRS), signs = new Acc(SIGN_ATTRS);
  const { tex, rows } = signAtlas(fronts);
  const white = new THREE.Color('#ffffff'), dark = new THREE.Color('#2f3438'), glassCol = new THREE.Color('#ffffff'), stripe = new THREE.Color('#f4efe4');
  const textured = (f, p0, p1, p2, p3, n) => {
    const u0 = (f.cell % COLS) / COLS, u1 = u0 + 1 / COLS, v1 = 1 - Math.floor(f.cell / COLS) / rows, v0 = v1 - 1 / rows;
    signs.quad(p0, p1, p2, p3, n, white, [u0, v0], [u1, v0], [u1, v1], [u0, v1]);
  };
  for (const f of fronts) {
    const { ux, uz, nx, nz, w, g } = f, col = new THREE.Color(SHOP_COLORS[f.shop.t] || SHOP_COLORS.shop);
    const P = (u, d, y) => [f.x + ux * u + nx * d, g + y, f.z + uz * u + nz * d];
    const N = [nx, 0, nz];
    const at = (u, d) => [f.x + ux * u + nx * d, f.z + uz * u + nz * d];
    addEmitter({ x: f.x + nx * 1.1, y: g + 2.4, z: f.z + nz * 1.1, color: '#ffd9a8', power: 0.7, range: 7, floor: g, pool: Math.min(3, w * 0.35), rank: 0.9 });
    const iv = INSIDE[f.shop.t] || 0, gv0 = 1 - (iv + 1) / 3, gv1 = 1 - iv / 3, gu = w / 4.4;
    glass.quad(P(-w / 2, 0.1, 0.35), P(w / 2, 0.1, 0.35), P(w / 2, 0.1, 2.85), P(-w / 2, 0.1, 2.85), N, glassCol, [0, gv0], [gu, gv0], [gu, gv1], [0, gv1]);
    let [x, z] = at(0, 0.12);
    box(frame, x, z, ux, uz, -0.4, 0.35, w / 2 + 0.1, 0.12, dark);
    box(frame, x, z, ux, uz, 2.85, 3.0, w / 2 + 0.1, 0.12, dark);
    for (const u of [-w / 2, -w / 6, w / 6, w / 2]) {
      [x, z] = at(u, 0.14);
      box(frame, x, z, ux, uz, 0.35, 2.85, 0.04, 0.06, dark);
    }
    [x, z] = at(0, 0.1);
    box(frame, x, z, ux, uz, 0.35, 2.85, 0.5, 0.02, new THREE.Color('#1f2a30'));
    const sw = w * 0.86, sy0 = 3.05, sy1 = 3.62;
    [x, z] = at(0, 0.14);
    box(frame, x, z, ux, uz, sy0 - 0.04, sy1 + 0.04, sw / 2 + 0.05, 0.12, dark);
    textured(f, P(-sw / 2, 0.265, sy0), P(sw / 2, 0.265, sy0), P(sw / 2, 0.265, sy1), P(-sw / 2, 0.265, sy1), N);
    if (AWNING.has(f.shop.t)) {
      const n = Math.max(3, Math.round(w / 0.55)), d0 = 0.15, d1 = 1.25, y0 = 2.98, y1 = 2.5;
      const slope = [nx * 0.4, 0.92, nz * 0.4];
      for (let k = 0; k < n; k++) {
        const a = -w / 2 + (k * w) / n, b2 = a + w / n, c = k % 2 ? stripe : col;
        frame.quad(P(a, d0, y0), P(b2, d0, y0), P(b2, d1, y1), P(a, d1, y1), slope, c);
        frame.quad(P(a, d1, y1), P(b2, d1, y1), P(b2, d0, y0), P(a, d0, y0), [-slope[0], -slope[1], -slope[2]], c.clone().multiplyScalar(0.7));
        frame.quad(P(a, d1, y1 - 0.22), P(b2, d1, y1 - 0.22), P(b2, d1, y1), P(a, d1, y1), N, c);
      }
    } else {
      const bu = w / 2 + 0.35, bd0 = 0.2, bd1 = 1.55, by0 = 2.35, by1 = 2.62;
      [x, z] = at(bu, (bd0 + bd1) / 2);
      box(frame, x, z, nx, nz, by0 - 0.03, by1 + 0.03, (bd1 - bd0) / 2 + 0.03, 0.05, dark);
      [x, z] = at(bu, 0.12);
      box(frame, x, z, ux, uz, by1 + 0.03, by1 + 0.12, 0.05, 0.12, dark);
      textured(f, P(bu - 0.06, bd1, by0), P(bu - 0.06, bd0, by0), P(bu - 0.06, bd0, by1), P(bu - 0.06, bd1, by1), [-ux, 0, -uz]);
      textured(f, P(bu + 0.06, bd0, by0), P(bu + 0.06, bd1, by0), P(bu + 0.06, bd1, by1), P(bu + 0.06, bd0, by1), [ux, 0, uz]);
    }
  }
  const frameMat = paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }));
  const [inDay, inLit] = interiorTexture();
  inDay.wrapS = inLit.wrapS = THREE.RepeatWrapping;
  const glassMat = withGlass(paintMaterial(new THREE.MeshStandardMaterial({ map: inDay, emissiveMap: inLit, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0, roughness: 0.3 })));
  const signMat = paintMaterial(new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0, roughness: 0.6 }));
  const meshes = [[frame, TRIM_ATTRS, frameMat], [glass, SIGN_ATTRS, glassMat], [signs, SIGN_ATTRS, signMat]].map(([acc, spec, mat]) => {
    const m = new THREE.Mesh(geometryFrom(spec, [acc.arrays()]), mat);
    m.castShadow = acc === frame;
    m.receiveShadow = true;
    group.add(m);
    return m;
  });
  const grid = new Map(), C = 30;
  for (const f of fronts) {
    const k = Math.floor(f.x / C) + ',' + Math.floor(f.z / C);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(f);
  }
  return {
    fronts,
    meshes,
    setGlow(v) {
      glassMat.emissiveIntensity = v * 0.9;
      signMat.emissiveIntensity = 0.12 + v * 0.75;
    },
    near(x, z, r, b) {
      let best = null, bd = r;
      const ix = Math.floor(x / C), iz = Math.floor(z / C);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
        for (const f of grid.get(ix + i + ',' + (iz + j)) || []) {
          if (b && f.b !== b) continue;
          const d = Math.hypot(f.x + f.nx * 1.5 - x, f.z + f.nz * 1.5 - z);
          if (d < bd) { bd = d; best = f; }
        }
      }
      return best;
    },
  };
}
