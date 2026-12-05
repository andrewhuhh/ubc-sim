import * as THREE from 'three';
import { paintMaterial } from '../render/paint.js';
import { withGlass } from '../render/glass.js';
import { addEmitter } from '../render/emitters.js';
import { pointInRing } from '../world/physics.js';
import { colliders } from '../world/colliders.js';
import { heightAt, baseOf } from '../world/terrain.js';
import { Acc, box, geometryFrom, TRIM_ATTRS } from './buildkit.js';
import { classify, TEMPLATES } from './storetypes.js';
import { INDOOR_SHOPS, DEEP, BUILDINGS, SHOPS } from './indoordata.js';
import { typeOf } from '../interiors/templates.js';

export const SHOP_COLORS = {
  cafe: '#7a4a2a', food: '#b83a2e', grocery: '#2f7a36', bar: '#55307a', bank: '#1f4e8c',
  pharmacy: '#16856a', books: '#1d3c6e', service: '#56636d', shop: '#a87a12',
};
const WIDE = { aisles: 9, pharmacy: 8, bank: 6.5, dining: 6, pub: 6, hotpot: 7.5, showroom: 5.5 };
const REACH = 25;
const CELL_W = 512, CELL_H = 96, COLS = 4;
const SIGN_ATTRS = { position: 3, normal: 3, color: 3, uv: 2 };
const PLATES = 6;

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

const HALL_TYPES = new Set(['academic']);
const sorted = new WeakMap();

// A kiosk hall needs a plain footprint whose walls are the generic shell's: no courtyard holes, no landmark dressing.
// It also needs a kiosk's height (3.6 m) under the roof above the highest ground in the footprint, where its floor goes.
const hallable = (b) => !(b.m > 0.5) && !b.h && !b.shell && !b.finned && !b.bare && !b.sits && HALL_TYPES.has(typeOf(b)) && ringArea(b.p) >= 200 && headroom(b) >= 4.2;

function headroom(b) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, top = -Infinity;
  for (let i = 0; i < b.p.length; i += 2) { x0 = Math.min(x0, b.p[i]); x1 = Math.max(x1, b.p[i]); z0 = Math.min(z0, b.p[i + 1]); z1 = Math.max(z1, b.p[i + 1]); }
  for (let x = x0 + 1; x < x1; x += 3) for (let z = z0 + 1; z < z1; z += 3) if (pointInRing(b.p, x, z)) top = Math.max(top, heightAt(x, z));
  return b.H - (top - baseOf(b));
}

function edgeDist(p, x, z) {
  let d = Infinity;
  for (let i = 0, n = p.length / 2; i < n; i++) {
    const j = (i + 1) % n, ax = p[i * 2], az = p[i * 2 + 1], dx = p[j * 2] - ax, dz = p[j * 2 + 1] - az, L = dx * dx + dz * dz || 1;
    const u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L));
    d = Math.min(d, Math.hypot(ax + dx * u - x, az + dz * u - z));
  }
  return d;
}

function ringArea(p) {
  let a = 0;
  for (let i = 0; i < p.length; i += 2) {
    const j = (i + 2) % p.length;
    a += p[i] * p[j + 1] - p[j] * p[i + 1];
  }
  return Math.abs(a / 2);
}

/** Split data.shops into the ones with a street storefront and the indoor ones ({ shop, b }), per indoordata.js. */
export function sortShops(data) {
  if (sorted.has(data)) return sorted.get(data);
  const byId = new Map(data.buildings.map((b) => [b.id, b])), street = [], indoor = [];
  for (const s of data.shops || []) {
    const o = SHOPS[s.n] || {};
    let b = o.b != null ? byId.get(o.b) : null;
    if (!b) {
      let ba = Infinity;
      for (const c of data.buildings) {
        if (c.skip || !pointInRing(c.p, s.x, s.z)) continue;
        const a = ringArea(c.p);
        if (a < ba) { ba = a; b = c; }
      }
    }
    let mode = o.mode || (b && BUILDINGS[b.id]);
    if (!mode && b && hallable(b) && edgeDist(b.p, s.x, s.z) >= DEEP) mode = 'inside';
    if (INDOOR_SHOPS && mode === 'inside' && b) indoor.push({ shop: s, b, kind: classify(s) });
    else street.push(s);
  }
  const out = { street, indoor };
  sorted.set(data, out);
  return out;
}

export function planStorefronts(data) {
  const blds = data.buildings.filter((b) => !(b.m > 0.5) && b.H >= 4 && !b.skip && !b.shell && b.k !== 'roof' && b.k !== 'house');
  const box2 = blds.map((b) => {
    let minx = Infinity, minz = Infinity, maxx = -Infinity, maxz = -Infinity;
    for (let i = 0; i < b.p.length; i += 2) { minx = Math.min(minx, b.p[i]); maxx = Math.max(maxx, b.p[i]); minz = Math.min(minz, b.p[i + 1]); maxz = Math.max(maxz, b.p[i + 1]); }
    return { b, minx, minz, maxx, maxz, base: baseOf(b) };
  });
  const solid = data.buildings.filter((o) => !(o.m > 2)).map((o) => {
    let minx = Infinity, minz = Infinity, maxx = -Infinity, maxz = -Infinity;
    for (let i = 0; i < o.p.length; i += 2) { minx = Math.min(minx, o.p[i]); maxx = Math.max(maxx, o.p[i]); minz = Math.min(minz, o.p[i + 1]); maxz = Math.max(maxz, o.p[i + 1]); }
    return { o, minx, minz, maxx, maxz };
  });
  const insideAny = (x, z, skip) => solid.some((e) => e.o !== skip && x >= e.minx && x <= e.maxx && z >= e.minz && z <= e.maxz && pointInRing(e.o.p, x, z));
  const used = new Map(), fronts = [];
  const dist = (e, x, z) => {
    if (x >= e.minx && x <= e.maxx && z >= e.minz && z <= e.maxz && pointInRing(e.b.p, x, z)) return 0;
    if (x < e.minx - REACH || x > e.maxx + REACH || z < e.minz - REACH || z > e.maxz + REACH) return Infinity;
    return nearestEdges(e.b, x, z)[0]?.d ?? Infinity;
  };
  for (const s of sortShops(data).street) {
    let best = null, bd = REACH;
    for (const e of box2) {
      const d = dist(e, s.x, s.z);
      if (d < bd || (d === 0 && best && bd === 0 && Math.abs(e.maxx - e.minx) * Math.abs(e.maxz - e.minz) < Math.abs(best.maxx - best.minx) * Math.abs(best.maxz - best.minz))) { bd = d; best = e; }
    }
    if (!best) continue;
    const kind = classify(s), want0 = Math.max(Math.min(5.2, Math.max(3.6, s.n.length * 0.34 + 1.4)), WIDE[TEMPLATES[kind.template].room] || 0);
    let placed = null, w = want0;
    for (const ed of nearestEdges(best.b, s.x, s.z).flatMap((e) => [want0, (want0 + 3.6) / 2, 3.6].filter((v, k, a) => a.indexOf(v) === k).map((v) => ({ ...e, w: v })))) {
      w = ed.w;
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
        if ([0.4, 1.2].some((out) => [-w / 2, 0, w / 2].some((o) => insideAny(x + ed.ux * o + ed.nx * out, z + ed.uz * o + ed.nz * out, best.b)))) continue;
        const gs = ends.map(([px, pz]) => heightAt(px, pz));
        const g = Math.max(...gs);
        if (best.b.H - (g - best.base) < 4.5 || Math.max(...gs) - Math.min(...gs) > 0.9) continue;
        placed = { u, x, z, g };
        break;
      }
      if (!placed) continue;
      taken.push([placed.u - w / 2, placed.u + w / 2]);
      used.set(key, taken);
      const bays = Math.max(2, Math.round(w / 1.4));
      fronts.push({ shop: s, kind, bays, door: hash(s.n + placed.x) < 0.5 ? 0 : bays - 1, b: best.b, x: placed.x, z: placed.z, ux: ed.ux, uz: ed.uz, nx: ed.nx, nz: ed.nz, w, g: placed.g, cell: fronts.length });
      break;
    }
  }
  return fronts;
}

/** Indoor shops ({ shop, b, kind, x, z }), each counter opened by the interior of its building b. */
export function planIndoor(data) {
  return sortShops(data).indoor.map((it) => ({ ...it, x: it.shop.x, z: it.shop.z }));
}

const ENTRANCE_W = { main: 2, yes: 1, secondary: 1, shop: 1, parking: 1, exit: 1 };

/** The door a building's indoor shops are signed at: its best mapped entrance near the shops that the interior can open (nothing
 * built just outside it lower than 2 m overhead, the test Interiors.blockedOutside makes), else the middle of its longest clear wall (deriveDoors). */
function entranceOf(data, b, list) {
  const inb = list.filter((it) => pointInRing(b.p, it.x, it.z)), from = inb.length ? inb : [{ x: 0, z: 0 }];
  let cx = 0, cz = 0;
  if (inb.length) for (const it of from) { cx += it.x / from.length; cz += it.z / from.length; }
  else { for (let i = 0; i < b.p.length; i += 2) { cx += b.p[i] / (b.p.length / 2); cz += b.p[i + 1] / (b.p.length / 2); } }
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < b.p.length; i += 2) { x0 = Math.min(x0, b.p[i]); x1 = Math.max(x1, b.p[i]); z0 = Math.min(z0, b.p[i + 1]); z1 = Math.max(z1, b.p[i + 1]); }
  const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
  const clear = (x, z) => {
    const d = Math.hypot(x - mx, z - mz) || 1, px = x + ((x - mx) / d) * 1.5, pz = z + ((z - mz) / d) * 1.5;
    return !data.buildings.some((o) => o !== b && pointInRing(o.p, px, pz) && baseOf(o) + (o.m || 0) - heightAt(px, pz) < 2);
  };
  let best = null, bw = -1, bd = Infinity;
  for (const [kind, flat] of Object.entries(data.entrances || {})) {
    const w = ENTRANCE_W[kind];
    if (!w) continue;
    for (let i = 0; i + 1 < flat.length; i += 2) {
      const x = flat[i], z = flat[i + 1];
      if (Math.abs(x - cx) > 200 || Math.abs(z - cz) > 200 || edgeDist(b.p, x, z) > 3) continue;
      const e = nearestEdges(b, x, z)[0];
      if (!e || e.len < 5.5 || !clear(e.ax + e.ux * e.u, e.az + e.uz * e.u)) continue;
      const d = Math.hypot(x - cx, z - cz);
      if (w > bw || (w === bw && d < bd)) { best = e; bw = w; bd = d; }
    }
  }
  if (!best) {
    best = nearestEdges(b, cx, cz).filter((e) => e.len >= 6 && !data.buildings.some((o) => o !== b && pointInRing(o.p, e.ax + e.ux * e.len / 2 + e.nx * 2, e.az + e.uz * e.len / 2 + e.nz * 2))).sort((p, q) => q.len - p.len)[0];
    if (best) best.u = best.len / 2;
  }
  if (!best) return null;
  const u = Math.max(2.75, Math.min(best.len - 2.75, best.u)), x = best.ax + best.ux * u, z = best.az + best.uz * u;
  return { x, z, ux: best.ux, uz: best.uz, nx: best.nx, nz: best.nz, g: heightAt(x + best.nx * 1.2, z + best.nz * 1.2) };
}

const VIEWS = ['shelves', 'tables', 'counter', 'case', 'bar', 'desk', 'racks'];

function interiorTexture() {
  const W = 256, H = 128, N = VIEWS.length, cv = [0, 1].map(() => Object.assign(document.createElement('canvas'), { width: W, height: H * N }));
  const [day, lit] = cv.map((c) => c.getContext('2d'));
  for (const [g, back, ink, glow] of [[day, ['#9a948a', '#5e574e'], 'rgba(28,30,34,0.7)', null], [lit, ['#ffdca0', '#e89a4c'], 'rgba(70,40,20,0.75)', '#fff4d8']]) {
    for (let v = 0; v < N; v++) {
      const y = v * H, grad = g.createLinearGradient(0, y, 0, y + H), view = VIEWS[v];
      grad.addColorStop(0, back[0]);
      grad.addColorStop(1, back[1]);
      g.fillStyle = grad;
      g.fillRect(0, y, W, H);
      g.fillStyle = ink;
      if (view === 'shelves') {
        for (let x = 10; x < W - 30; x += 62) {
          g.fillRect(x, y + 30, 44, 90);
          for (let k = 0; k < 4; k++) g.fillRect(x - 4, y + 44 + k * 20, 52, 3);
        }
      } else if (view === 'tables') {
        g.fillRect(0, y + 78, W * 0.4, 50);
        g.fillRect(8, y + 22, W * 0.32, 20);
        for (let x = W * 0.5; x < W; x += 52) {
          g.fillRect(x, y + 92, 34, 5);
          g.fillRect(x + 15, y + 97, 4, 31);
          g.fillRect(x - 8, y + 100, 6, 28);
          g.fillRect(x + 36, y + 100, 6, 28);
        }
      } else if (view === 'counter') {
        g.fillRect(0, y + 84, W, 44);
        for (let x = 20; x < W; x += 58) g.fillRect(x, y + 20, 48, 26);
        for (let x = 40; x < W; x += 90) g.fillRect(x, y + 60, 10, 24);
      } else if (view === 'case') {
        g.fillRect(0, y + 96, W, 32);
        g.fillStyle = glow || 'rgba(230,236,240,0.28)';
        g.fillRect(6, y + 70, W - 12, 26);
        g.fillStyle = ink;
        for (let x = 14; x < W - 14; x += 22) g.fillRect(x, y + 84, 14, 8);
        for (let x = 30; x < W; x += 70) g.fillRect(x, y + 22, 40, 22);
      } else if (view === 'bar') {
        g.fillRect(0, y + 82, W * 0.7, 46);
        for (let x = 6; x < W * 0.68; x += 9) g.fillRect(x, y + 30 + (x % 3) * 2, 5, 18);
        g.fillRect(0, y + 50, W * 0.7, 3);
        for (let x = W * 0.75; x < W; x += 30) { g.fillRect(x, y + 96, 20, 4); g.fillRect(x + 8, y + 100, 4, 28); }
      } else if (view === 'desk') {
        for (let x = 16; x < W; x += 84) { g.fillRect(x, y + 86, 60, 42); g.fillRect(x + 18, y + 62, 24, 18); }
        g.fillRect(0, y + 14, W, 6);
      } else {
        g.fillRect(0, y + 34, W, 4);
        for (let x = 6; x < W; x += 12) g.fillRect(x, y + 38, 8, 38 + (x * 7) % 20);
        g.fillRect(W * 0.4, y + 100, 60, 28);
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

const FONTS = {
  sans: '600 SIZEpx "Helvetica Neue", Arial, sans-serif',
  heavy: '900 SIZEpx "Arial Black", Impact, "Helvetica Neue", sans-serif',
  round: '700 SIZEpx "Trebuchet MS", Verdana, sans-serif',
  serif: '700 SIZEpx Georgia, "Times New Roman", serif',
  slab: '700 SIZEpx Rockwell, "Courier New", serif',
  script: 'italic 700 SIZEpx "Brush Script MT", "Segoe Script", cursive',
};

const hash = (s) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967296;
};

/** Sign colours for a front: the brand's own, a tinted category colour (tier 2) or plain dark (tier 3). */
export function frontLook(f) {
  const { brand, tier, template } = f.kind, t = TEMPLATES[template];
  if (brand) return { fascia: brand.fascia, ink: brand.ink, accent: brand.accent, awning: brand.awning === undefined ? brand.fascia : brand.awning, font: brand.font, caps: !!brand.caps, t };
  const base = new THREE.Color(SHOP_COLORS[f.shop.t] || SHOP_COLORS.shop);
  if (tier === 3) return { fascia: '#3a4046', ink: '#f4efe4', accent: '#' + base.getHexString(), awning: '#' + base.getHexString(), font: 'sans', caps: false, t };
  const hsl = base.getHSL({}), r = hash(f.shop.n);
  base.setHSL((hsl.h + (r - 0.5) * 0.08 + 1) % 1, hsl.s * (0.8 + r * 0.3), hsl.l * (0.85 + ((r * 7) % 1) * 0.3));
  return { fascia: '#' + base.getHexString(), ink: '#fff8ea', accent: '#f4efe4', awning: '#' + base.getHexString(), font: ['serif', 'round', 'sans', 'slab'][Math.floor(r * 4)], caps: false, t };
}

function signAtlas(fronts) {
  const cells = new Map();
  for (const f of fronts) {
    const L = f.look, key = [f.shop.n, L.fascia, L.ink, L.font, L.caps].join('|');
    if (!cells.has(key)) cells.set(key, cells.size);
    f.cell = cells.get(key);
  }
  const rows = Math.max(1, Math.ceil(cells.size / COLS));
  const cv = document.createElement('canvas');
  cv.width = CELL_W * COLS;
  cv.height = CELL_H * rows;
  const g = cv.getContext('2d'), drawn = new Set();
  for (const f of fronts) {
    if (drawn.has(f.cell)) continue;
    drawn.add(f.cell);
    const L = f.look, x = (f.cell % COLS) * CELL_W, y = Math.floor(f.cell / COLS) * CELL_H, text = L.caps ? f.shop.n.toUpperCase() : f.shop.n;
    g.fillStyle = L.fascia;
    g.fillRect(x, y, CELL_W, CELL_H);
    const font = FONTS[L.font] || FONTS.sans;
    let size = L.font === 'script' ? 72 : 60;
    g.font = font.replace('SIZE', size);
    while (size > 20 && g.measureText(text).width > CELL_W - 48) { size -= 2; g.font = font.replace('SIZE', size); }
    g.fillStyle = L.ink;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, x + CELL_W / 2, y + CELL_H / 2 + 3);
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return { tex: t, rows };
}

const POSTER = ['#f4efe4', '#ffd24a', '#e8ecef'];

export function addStorefronts({ data, group }) {
  const fronts = planStorefronts(data), indoor = planIndoor(data);
  if (!fronts.length && !indoor.length) return { fronts, indoor, setGlow() {}, near() { return null; } };
  for (const f of [...fronts, ...indoor]) f.look = frontLook(f);
  const frame = new Acc(TRIM_ATTRS), glass = new Acc(SIGN_ATTRS), signs = new Acc(SIGN_ATTRS);
  const { tex, rows } = signAtlas([...fronts, ...indoor]);
  const white = new THREE.Color('#ffffff'), dark = new THREE.Color('#2f3438'), glassCol = new THREE.Color('#ffffff'), cream = new THREE.Color('#f4efe4');
  const stone = new THREE.Color('#cfc8ba'), steel = new THREE.Color('#5d646b'), frost = new THREE.Color('#e9eef0');
  const textured = (f, p0, p1, p2, p3, n) => {
    const u0 = (f.cell % COLS) / COLS, u1 = u0 + 1 / COLS, v1 = 1 - Math.floor(f.cell / COLS) / rows, v0 = v1 - 1 / rows;
    signs.quad(p0, p1, p2, p3, n, white, [u0, v0], [u1, v0], [u1, v1], [u0, v1]);
  };
  for (const f of fronts) {
    const { ux, uz, nx, nz, w, g, look: L } = f, t = L.t;
    const fascia = new THREE.Color(L.fascia), accent = new THREE.Color(L.accent), awn = L.awning ? new THREE.Color(L.awning) : null;
    const P = (u, d, y) => [f.x + ux * u + nx * d, g + y, f.z + uz * u + nz * d];
    const N = [nx, 0, nz];
    const at = (u, d) => [f.x + ux * u + nx * d, f.z + uz * u + nz * d];
    addEmitter({ x: f.x + nx * 1.1, y: g + 2.4, z: f.z + nz * 1.1, color: '#ffd9a8', power: 0.7, range: 7, floor: g, pool: Math.min(3, w * 0.35), rank: 0.9 });
    const top = 2.9, kick = t.glaze === 'tall' ? 0.15 : 0.4;
    const iv = VIEWS.indexOf(t.view), gv0 = 1 - (iv + 1) / VIEWS.length, gv1 = 1 - iv / VIEWS.length, gu = w / 4.4;
    glass.quad(P(-w / 2, 0.1, kick), P(w / 2, 0.1, kick), P(w / 2, 0.1, top), P(-w / 2, 0.1, top), N, glassCol, [0, gv0], [gu, gv0], [gu, gv1], [0, gv1]);
    let [x, z] = at(0, 0.12);
    box(frame, x, z, ux, uz, -0.4, kick, w / 2 + 0.1, 0.12, dark);
    const { bays, door } = f;
    for (let k = 0; k <= bays; k++) {
      [x, z] = at(-w / 2 + (k * w) / bays, 0.14);
      box(frame, x, z, ux, uz, kick, top, 0.04, 0.06, dark);
    }
    const du0 = -w / 2 + (door * w) / bays, du1 = du0 + w / bays, dm = (du0 + du1) / 2;
    [x, z] = at(dm, 0.14);
    box(frame, x, z, ux, uz, 2.2, 2.28, (du1 - du0) / 2, 0.06, dark);
    [x, z] = at(dm, 0.2);
    box(frame, x, z, ux, uz, 1.0, 1.06, (du1 - du0) * 0.32, 0.03, accent);
    if (t.glaze === 'posters') {
      for (let k = 0; k < bays; k++) {
        if (k === door || (k + Math.floor(hash(f.shop.n) * 5)) % 3 === 2) continue;
        const a = -w / 2 + (k * w) / bays + 0.16, b2 = a + w / bays - 0.32, c = k % 2 ? accent : new THREE.Color(POSTER[k % POSTER.length]);
        frame.quad(P(a, 0.115, 0.9), P(b2, 0.115, 0.9), P(b2, 0.115, 1.95), P(a, 0.115, 1.95), N, c);
        frame.quad(P(a + 0.08, 0.118, 1.2), P(b2 - 0.08, 0.118, 1.2), P(b2 - 0.08, 0.118, 1.5), P(a + 0.08, 0.118, 1.5), N, fascia);
      }
    } else if (t.glaze === 'frosted') {
      for (let k = 0; k < bays; k++) {
        if (k === door) continue;
        const a = -w / 2 + (k * w) / bays, b2 = a + w / bays;
        frame.quad(P(a, 0.115, 1.0), P(b2, 0.115, 1.0), P(b2, 0.115, 1.85), P(a, 0.115, 1.85), N, frost);
      }
    }
    if (t.glaze === 'tall') {
      for (const s of [-1, 1]) {
        [x, z] = at(s * (w / 2 + 0.3), 0.15);
        box(frame, x, z, ux, uz, -0.4, 3.85, 0.3, 0.17, stone);
      }
    }
    const fy0 = top + 0.05, fy1 = fy0 + (w >= 8 ? 1.2 : w >= 5 ? 0.95 : 0.8), fw = w / 2 + (t.glaze === 'tall' ? 0.6 : 0.15);
    [x, z] = at(0, 0.16);
    box(frame, x, z, ux, uz, top, fy1 + 0.04, fw, 0.16, fascia);
    box(frame, x, z, ux, uz, top - 0.02, top + 0.06, fw + 0.01, 0.17, accent);
    const sw = Math.min(w * 0.9, (fy1 - fy0 - 0.08) * 5.3 * 1.25), sy0 = fy0 + 0.06, sy1 = fy1 - 0.02;
    textured(f, P(-sw / 2, 0.325, sy0), P(sw / 2, 0.325, sy0), P(sw / 2, 0.325, sy1), P(-sw / 2, 0.325, sy1), N);
    const style = !f.kind.brand || (t.awning !== 'stripe' && t.awning !== 'solid') ? t.awning : L.awning ? 'solid' : 'none';
    const blade = (style === 'none' || style === 'canopy') && f.kind.tier < 3;
    if (style === 'stripe' || style === 'solid') {
      const n = style === 'stripe' ? Math.max(3, Math.round(w / 0.55)) : 1, d0 = 0.15, d1 = 1.3, y0 = top + 0.02, y1 = 2.42;
      const slope = [nx * 0.45, 0.9, nz * 0.45], base = awn || fascia;
      for (let k = 0; k < n; k++) {
        const a = -w / 2 + (k * w) / n, b2 = a + w / n, c = k % 2 ? cream : base;
        frame.quad(P(a, d0, y0), P(b2, d0, y0), P(b2, d1, y1), P(a, d1, y1), slope, c);
        frame.quad(P(a, d1, y1), P(b2, d1, y1), P(b2, d0, y0), P(a, d0, y0), [-slope[0], -slope[1], -slope[2]], c.clone().multiplyScalar(0.7));
        frame.quad(P(a, d1, y1 - 0.24), P(b2, d1, y1 - 0.24), P(b2, d1, y1), P(a, d1, y1), N, c);
      }
      for (const s of [-1, 1]) frame.quad(P(s * w / 2, d0, y0), P(s * w / 2, d1, y1), P(s * w / 2, d1, y1 - 0.24), P(s * w / 2, d0, y1 - 0.24), [s * ux, 0, s * uz], base.clone().multiplyScalar(0.85));
    } else if (style === 'canopy') {
      [x, z] = at(0, 0.8);
      box(frame, x, z, ux, uz, top - 0.05, top + 0.05, w / 2 + 0.1, 0.68, steel);
      [x, z] = at(0, 1.48);
      box(frame, x, z, ux, uz, top - 0.08, top + 0.07, w / 2 + 0.1, 0.03, accent);
    }
    if (blade) {
      const bu = (door === 0 ? 1 : -1) * (w / 2 + 0.35), bd0 = 0.2, bd1 = 1.25, by0 = 2.35, by1 = 2.6;
      [x, z] = at(bu, (bd0 + bd1) / 2);
      box(frame, x, z, nx, nz, by0 - 0.03, by1 + 0.03, (bd1 - bd0) / 2 + 0.03, 0.05, fascia);
      [x, z] = at(bu, 0.12);
      box(frame, x, z, ux, uz, by1 + 0.03, by1 + 0.12, 0.05, 0.12, dark);
      textured(f, P(bu - 0.06, bd1, by0), P(bu - 0.06, bd0, by0), P(bu - 0.06, bd0, by1), P(bu - 0.06, bd1, by1), [-ux, 0, -uz]);
      textured(f, P(bu + 0.06, bd0, by0), P(bu + 0.06, bd1, by0), P(bu + 0.06, bd1, by1), P(bu + 0.06, bd0, by1), [ux, 0, uz]);
    }
  }
  const halls = new Map();
  for (const it of indoor) (halls.get(it.b) || halls.set(it.b, []).get(it.b)).push(it);
  for (const [b, list] of halls) {
    const d = entranceOf(data, b, list);
    if (!d) continue;
    for (let col = 0; col * PLATES < list.length; col++) {
      const side = col % 2 ? -1 : 1, um = side * (3.4 + Math.floor(col / 2) * 1.9), out = 1.4, rows = list.slice(col * PLATES, (col + 1) * PLATES);
      const tx = d.x + d.ux * um + d.nx * out, tz = d.z + d.uz * um + d.nz * out, g0 = heightAt(tx, tz), top = g0 + 0.45 + rows.length * 0.3;
      box(frame, tx, tz, d.ux, d.uz, g0 - 0.3, top + 0.1, 0.78, 0.06, dark);
      colliders.obb(tx, tz, d.ux, d.uz, 0.78, 0.08, g0 - 0.3, top + 0.1, undefined, 'storefronts');
      rows.forEach((it, k) => {
        const y = top - 0.15 - k * 0.3;
        for (const f of [1, -1]) {
          const P = (u, yy) => [tx + d.ux * u * f + d.nx * 0.065 * f, yy, tz + d.uz * u * f + d.nz * 0.065 * f];
          textured(it, P(-0.65, y - 0.12), P(0.65, y - 0.12), P(0.65, y + 0.12), P(-0.65, y + 0.12), [d.nx * f, 0, d.nz * f]);
        }
        it.sign = { x: tx, z: tz };
      });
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
    indoor,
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
