import * as THREE from 'three';
import { paintMaterial, windDepthMaterial } from '../render/paint.js';
import { WIND, WIND_GLSL, WIND_TREE } from '../render/wind.js';
import { rng } from '../buildings/buildkit.js';
import { pointInRing } from './physics.js';
import { heightAt, WATER_LEVEL } from './terrain.js';
import { QUALITY } from '../core/quality.js';
import { isClear, clearNear, inLandmark, roadDepth, offRoad, isStreet, clearHeight, ROAD_CLEAR } from './clear.js';
import { bakedTrees } from './chunks.js';
import { surveyed } from './survey.js';
import { FOLIAGE, FOLIAGE_GLSL, KIND, setLitter } from '../render/foliage.js';
import { uploadOnce } from '../render/canvasart.js';
import { uploadUsed } from '../render/instanceupload.js';
import { until } from '../core/framebudget.js';

export const OAK = 0, MAPLE = 1, ORNAMENTAL = 2, FIR = 3, CEDAR = 4;
export const SPECIES = [
  { name: 'red oak', H: 17, R: 7.6, base: 3.4, bark: '#5b4a3c' },
  { name: 'maple', H: 11.5, R: 4.8, base: 2.6, bark: '#66574a' },
  { name: 'ornamental', H: 6.6, R: 3.8, base: 1.6, bark: '#5a4038' },
  { name: 'Douglas fir', H: 30, R: 4.8, base: 8.5, bark: '#5a4434', conifer: true },
  { name: 'western redcedar', H: 21, R: 4.9, base: 1.2, bark: '#6e4a35', conifer: true },
];
/** Each species' trunk collider radius at scale 1 (world/furniture.js addTreeColliders); clearRoads keeps it off the carriageway. */
export const TRUNK = [0.56, 0.31, 0.18, 0.56, 0.7];
const CELL = 60;
/** A refill's main-thread time a frame (ms, within core/framebudget.js): it stages the trees in range cell by cell and carries on next frame when out of time; the meshes change at once when it is done. */
const TREES_MS = 1;
/** A refill restarts when the focus jumps farther than this (m) from where it began (a teleport). */
const JUMP = 60;

function hash(x, z, k) {
  const s = Math.sin(x * 12.9898 + z * 78.233 + k * 37.719) * 43758.5453;
  return s - Math.floor(s);
}

export function treeSpec(t) {
  const sp = t[4] ?? (t[3] === 1 ? FIR : MAPLE);
  // A surveyed tree (t[6], tools/survey_trees.py) is drawn at its measured size: no seeded size or stretch.
  if (t[6]) return { sp, s: t[2], sy: t[2], rot: hash(t[0], t[1], 3) * Math.PI * 2 };
  const conifer = SPECIES[sp].conifer;
  const base = conifer ? 0.72 + (t[2] - 0.7) * 0.55 : t[2];
  const s = base * (0.88 + hash(t[0], t[1], 1) * 0.24);
  return { sp, s, sy: s * (0.9 + hash(t[0], t[1], 2) * 0.2), rot: hash(t[0], t[1], 3) * Math.PI * 2 };
}

/**
 * A tree's crown and trunk at ground height g: a cone (conifers) or an ellipsoid, as wide as the model is drawn (its
 * stretch, and t[5], the crown width plantCampus gives a tree beside a street).
 */
export function treeShape(t, g) {
  const { sp, s, sy } = treeSpec(t);
  const S = SPECIES[sp], stretch = t[6] ? 1 : 0.92 + hash(t[0], t[1], 15) * 0.16, w = s * Math.max(stretch, 1 / stretch) * (t[5] ?? 1);
  if (S.conifer) return { x: t[0], z: t[1], cone: true, y0: g + S.base * sy, y1: g + S.H * sy, r: S.R * w, trunk: 0.4 * s };
  const ry = (S.H - S.base) * 0.5 * sy;
  return { x: t[0], z: t[1], cone: false, cy: g + S.base * sy + ry, rx: S.R * 0.92 * w, ry, trunk: 0.32 * s };
}

/** How far (m) the crown of treeShape `sh` reaches from its trunk anywhere below height `top`. */
export function crownReach(sh, top) {
  if (sh.cone) return top > sh.y0 ? sh.r : 0;
  return top >= sh.cy ? sh.rx : top <= sh.cy - sh.ry ? 0 : sh.rx * Math.sqrt(1 - ((sh.cy - top) / sh.ry) ** 2);
}

/**
 * Keeps trunks off every carriageway and crowns clear of street lanes below their clearance (world/clear.js clearHeight): a tree
 * whose crown reaches over a street takes a high-crowned species if its species was `picked` here (a fir for a
 * conifer; an oak, a maple, then a taller oak), else is moved back up to MOVE m, then given a narrower crown (t[5], down to NARROW of its width); a tree that
 * still reaches over, or whose trunk stands in a road with nowhere clear near, is dropped. A tree whose crown would
 * reach over once world/treefill.js widened it (up to WIDEST) keeps its t[5], which the filler leaves alone.
 */
const MOVE = 2, NARROW = 0.6, WIDEST = 1.45;
function clearRoads(trees, picked) {
  const out = [];
  for (const t of trees) {
    const g = heightAt(t[0], t[1]), sh = treeShape(t, g), trunk = Math.max(sh.trunk, TRUNK[treeSpec(t).sp] * treeSpec(t).s);
    if (roadDepth(t[0], t[1], (sh.cone ? sh.r : sh.rx) * WIDEST, isStreet).d <= 0 && roadDepth(t[0], t[1], trunk).d <= 0) {
      out.push(t);
      continue;
    }
    if (roadDepth(t[0], t[1], trunk).d > 0) {
      const at = offRoad(t[0], t[1], trunk, 3);
      if (!at) continue;
      [t[0], t[1]] = [Math.round(at[0] * 10) / 10, Math.round(at[1] * 10) / 10];
    }
    const over = () => {
      const g = heightAt(t[0], t[1]), sh = treeShape(t, g);
      let o = { d: -Infinity, reach: 1, seg: null };
      for (const h of [ROAD_CLEAR.street, ROAD_CLEAR.local]) {
        const reach = crownReach(sh, g + h), q = reach > 0 ? roadDepth(t[0], t[1], reach, (r) => isStreet(r) && clearHeight(r) === h) : null;
        if (q && q.d > o.d) o = { reach, ...q };
      }
      return o;
    };
    let o = over();
    for (const [sp, k] of picked.has(t) && o.d > 0 ? (t[3] === 1 ? [[FIR, t[2]]] : [[OAK, t[2]], [MAPLE, t[2]], [OAK, 1.15], [OAK, 1.3]]) : []) {
      const was = [t[4], t[2]];
      [t[4], t[2]] = [sp, Math.max(k, t[2])];
      if ((o = over()).d <= 0) break;
      [t[4], t[2]] = was;
      o = over();
    }
    if (o.d > 0 && o.seg) {
      const { ax, az, bx, bz } = o.seg, dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1, u = Math.max(0, Math.min(1, ((t[0] - ax) * dx + (t[1] - az) * dz) / l2));
      const nx = t[0] - ax - dx * u, nz = t[1] - az - dz * u, n = Math.hypot(nx, nz) || 1, k = Math.min(MOVE, o.d + 0.05);
      const x = Math.round((t[0] + (nx / n) * k) * 10) / 10, z = Math.round((t[1] + (nz / n) * k) * 10) / 10;
      if (isClear(x, z, 0.4) && roadDepth(x, z, trunk).d <= 0) {
        [t[0], t[1]] = [x, z];
        o = over();
      }
    }
    if (o.d > 0) {
      const f = Math.floor(((o.reach - o.d) / o.reach) * 100) / 100;
      if (f < NARROW) continue;
      t[5] = Math.round((t[5] ?? 1) * f * 100) / 100;
    } else if (t[5] == null) {
      t[5] = WIDEST;
      if (over().d > 0) t[5] = 1;
      else t.length = 5;
    }
    out.push(t);
  }
  return out;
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
  // A surveyed tree stays where UBC measured it, so one standing on ground a landmark reserved (its letters, walls,
  // steps) is left out rather than moved; the generated trees step off that ground below (clearNear).
  let left = 0;
  for (const t of data.trees) if (!(t[6] && inLandmark(t[0], t[1], 0.4))) data.trees[left++] = t;
  data.trees.length = left;
  const baked = bakedTrees(), n = data.trees.length;
  if (baked && baked.length >= n) {
    for (let i = 0; i < baked.length; i++) {
      if (i >= n) data.trees.push(baked[i]);
      else {
        data.trees[i].length = 0;
        data.trees[i].push(...baked[i]);
      }
    }
    return baked.length - n;
  }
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
  const ok = (x, z, margin, gap, spacing) => !surveyed(data, x, z) && heightAt(x, z) > WATER_LEVEL + 1.5 && isClear(x, z, gap) && !nearBuilding(x, z, margin) && !crowded(x, z, spacing) && !areaAt(x, z, (t) => BLOCKED.has(t));

  const picked = new Set();
  for (const t of data.trees) {
    const spot = !t[6] && clearNear(t[0], t[1], 0.4, 3);
    if (spot) [t[0], t[1]] = spot;
    const h = hash(t[0], t[1], 9);
    if (t[4] != null) {
      put(t);
      continue;
    }
    if (areaAt(t[0], t[1], (k) => k === 'wood')) t[4] = t[3] === 1 ? (h < 0.6 ? FIR : CEDAR) : MAPLE;
    else t[4] = t[3] === 1 ? (h < 0.62 ? CEDAR : FIR) : h < 0.45 ? MAPLE : h < 0.8 ? ORNAMENTAL : OAK;
    picked.add(t);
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
  const kept = clearRoads(data.trees, picked);
  data.trees.length = 0;
  data.trees.push(...kept);
  return added.length;
}

const BARK_UV = [0.97, 0.88];
export const LEAF_UV = [0, 0, 0.5, 1];
export const SOLID_UV = [0.97, 0.12];
const NEEDLE_UV = [0.504, 0.516, 0.883, 0.984], CEDAR_UV = [0.504, 0.016, 0.883, 0.484];
let LEAF_TEX = null;

export function leafTexture() {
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
  const stroke = (v, w, x0, y0, x1, y1) => {
    g.strokeStyle = grey(Math.round(v));
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x1, y1);
    g.stroke();
  };
  // Fir and hemlock spray (top right, NEEDLE_UV): a pinnate branchlet seen from above, dark at its heart and paler at
  // the new-growth tips, with a ragged outline. The axis runs left (base) to right (tip).
  const env = (t) => Math.sin(Math.PI * Math.min(1, t * 1.15)) * (0.55 + 0.45 * (1 - t));
  for (let k = 0; k < 14; k++) {
    const t = 0.08 + (k / 13) * 0.8;
    g.fillStyle = grey(150 + r() * 12);
    g.beginPath();
    g.ellipse(262 + t * 186, 64 + (r() - 0.5) * 8, 14, 50 * env(t) * (0.7 + r() * 0.25), 0, 0, Math.PI * 2);
    g.fill();
  }
  const needles = (x0, y0, ang, len, nl, lit) => {
    const n = Math.round(len / 2.4);
    for (let k = 0; k <= n; k++) {
      const t = k / n, px = x0 + Math.cos(ang) * len * t, py = y0 + Math.sin(ang) * len * t;
      for (const sgn of [-1, 1]) {
        const na = ang + sgn * (0.8 + r() * 0.5), l = nl * (0.7 + r() * 0.5) * (1 - t * 0.3);
        stroke(165 + lit * 55 * t + r() * 35, 2.4 + r() * 1.4, px, py, px + Math.cos(na) * l, py + Math.sin(na) * l);
      }
    }
  };
  stroke(150, 4, 262, 64, 450, 64);
  for (let k = 0, x = 270; x < 440; k++, x += 9 + r() * 5) {
    const t = (x - 262) / 186, side = k % 2 ? 1 : -1, len = 60 * env(t) * (0.8 + r() * 0.35);
    const ang = side * (0.7 + r() * 0.35);
    stroke(160, 2.6, x, 64, x + Math.cos(ang) * len, 64 + Math.sin(ang) * len);
    needles(x, 64, ang, len, 9, 1);
  }
  needles(262, 64, 0, 190, 7, 0.6);
  // Cedar spray (bottom right, CEDAR_UV): flat, lacy fronds of scale-leaf cords, branching twice, drooping toward the
  // edges. The axis runs left (base) to right (tip).
  const cord = (x0, y0, ang, len, w, v, depth) => {
    const x1 = x0 + Math.cos(ang) * len, y1 = y0 + Math.sin(ang) * len;
    stroke(v, w, x0, y0, x1, y1);
    if (!depth) return;
    for (let k = 1, d = 5 + r() * 3; d < len - 2; k++, d += 5 + r() * 3) {
      const t = d / len, side = k % 2 ? 1 : -1;
      cord(x0 + Math.cos(ang) * d, y0 + Math.sin(ang) * d, ang + side * (0.55 + r() * 0.3), len * (depth > 1 ? 0.42 : 0.5) * (1 - t * 0.55) * (0.8 + r() * 0.4), w * 0.72, v + 14 + r() * 18, depth - 1);
    }
  };
  for (let k = 0; k < 14; k++) {
    const t = 0.08 + (k / 13) * 0.8;
    g.fillStyle = grey(158 + r() * 10);
    g.beginPath();
    g.ellipse(262 + t * 186, 192 + (r() - 0.5) * 6, 14, 50 * env(t) * (0.7 + r() * 0.25), 0, 0, Math.PI * 2);
    g.fill();
  }
  for (let k = 0, x = 266; x < 432; k++, x += 13 + r() * 5) {
    const t = (x - 262) / 186, side = k % 2 ? 1 : -1;
    cord(x, 192, side * (0.62 + r() * 0.3), 62 * env(t) * (0.85 + r() * 0.3), 5.4, 168 + r() * 20, 2);
  }
  stroke(168, 5, 262, 192, 452, 192);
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
  constructor() { this.p = []; this.n = []; this.c = []; this.u = []; this.b = []; }

  vert(p, n, c, uv, b = NO_SWAY) {
    this.p.push(p[0], p[1], p[2]);
    this.n.push(n[0], n[1], n[2]);
    this.c.push(c.r, c.g, c.b);
    this.u.push(uv[0], uv[1]);
    this.b.push(b[0], b[1], b[2]);
  }

  geometry() {
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    out.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    out.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    out.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    out.setAttribute('aBranch', new THREE.Float32BufferAttribute(this.b, 3));
    out.computeBoundingSphere();
    return out;
  }
}

const NO_SWAY = [0, 0, 1];
const LIGHT = new THREE.Color('#fbfcf4'), DARK = new THREE.Color('#aebd9f');
const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3(), tmpN = new THREE.Vector3(), tmpC = new THREE.Color();

function card(G, c, ux, uy, uz, vx, vy, vz, uvr, crownC, crownE, out = 0.45, tint = null, sway = null) {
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
    G.vert(p, [tmpN.x, tmpN.y, tmpN.z], tmpC, uvs[k], sway ? [sway[0], sway[1], 1 - t] : NO_SWAY);
  }
}

export function randomCard(G, r, c, size, uvr, crownC, crownE, tint = null, sway = null) {
  tmpN.set(r() * 2 - 1, (r() * 2 - 1) * 0.7, r() * 2 - 1).normalize();
  tmpA.set(r() - 0.5, r() - 0.5, r() - 0.5).cross(tmpN).normalize().multiplyScalar(size / 2);
  tmpB.crossVectors(tmpN, tmpA).normalize().multiplyScalar(size / 2);
  card(G, c, tmpA.x, tmpA.y, tmpA.z, tmpB.x, tmpB.y, tmpB.z, uvr, crownC, crownE, 0.45, tint, sway);
}

// A tapered bark tube through pts (Vector3s) with radii per point, darker low down and inside the crown (vertex AO),
// and a sway weight running from w0 at its base to w1 at its tip.
function tube(G, pts, radii, sides, bark, w0, w1, phase, crown) {
  const t0 = pts[1].clone().sub(pts[0]).normalize();
  const ref = Math.abs(t0.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  const rings = pts.map((c, i) => {
    const t = pts[Math.min(i + 1, pts.length - 1)].clone().sub(pts[Math.max(i - 1, 0)]).normalize();
    const u = new THREE.Vector3().crossVectors(t, ref).normalize(), v = new THREE.Vector3().crossVectors(t, u);
    const inner = Math.hypot(c.x / crown[2], (c.y - crown[1]) / crown[3], c.z / crown[2]);
    const ao = THREE.MathUtils.clamp(0.7 + c.y * 0.12, 0.7, 1) * (inner < 1 ? 0.78 + inner * 0.2 : 1);
    const col = new THREE.Color(bark).multiplyScalar(ao);
    const w = w0 + (w1 - w0) * (i / (pts.length - 1));
    return Array.from({ length: sides }, (_, k) => {
      const a = (k / sides) * Math.PI * 2;
      const n = u.clone().multiplyScalar(Math.cos(a)).addScaledVector(v, Math.sin(a));
      return { p: c.clone().addScaledVector(n, radii[i]), n, col, b: [w, phase, ao] };
    });
  });
  for (let i = 0; i + 1 < rings.length; i++) {
    for (let k = 0; k < sides; k++) {
      const a = rings[i][k], b = rings[i][(k + 1) % sides], c = rings[i + 1][(k + 1) % sides], d = rings[i + 1][k];
      for (const q of [a, b, c, a, c, d]) G.vert([q.p.x, q.p.y, q.p.z], [q.n.x, q.n.y, q.n.z], q.col, BARK_UV, q.b);
    }
  }
}

// Broadleaf templates. trunk: base radius, fork radius, faces; fork: where the trunk ends, as a share of the crown's
// half height; limbs: scaffold limbs leaving the trunk at staggered heights, with faces sides; twigs: short branches
// out to the farthest clumps; clumps: leaf clumps on branch ends;
// card: clump size; lean and wind: trunk lean and wander; flat: squash of the crown's top.
const ARBUTUS = 5;
const BROAD = {
  [OAK]: { trunk: [0.56, 0.24, 6], fork: 0.55, limbs: 4, faces: 3, twigs: 2, leader: true, clumps: 13, card: 4.8, lean: 0.25, wind: 0.2, flat: 0.9 },
  [MAPLE]: { trunk: [0.31, 0.12, 4], fork: 0.4, limbs: 3, faces: 3, twigs: 0, leader: true, clumps: 10, card: 3.4, lean: 0.2, wind: 0.15, flat: 1 },
  [ORNAMENTAL]: { trunk: [0.18, 0.1, 4], fork: 0.15, limbs: 3, faces: 3, twigs: 0, leader: false, clumps: 9, card: 2.8, lean: 0.12, wind: 0.1, flat: 0.75 },
  [ARBUTUS]: { trunk: [0.3, 0.12, 5], fork: 0.5, limbs: 3, faces: 3, twigs: 1, leader: false, clumps: 10, card: 3.3, lean: 1.1, wind: 0.6, flat: 0.85, bark: '#8f3f24', young: '#b97a45' },
};

function broadModel(form, seed, lod) {
  const S = SPECIES[form === ARBUTUS ? MAPLE : form], C = BROAD[form], r = rng(seed), G = new Geo();
  const ex = S.R * 0.92, ey = (S.H - S.base) / 2, cy = S.base + ey;
  const crownC = [0, cy, 0], crownE = [ex + C.card * 0.3, ey + C.card * 0.3], crown = [0, cy, ex, ey];
  const bark = C.bark || S.bark, twigBark = C.young || bark;
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const leanA = r() * Math.PI * 2;
  const forkY = S.base + ey * C.fork;
  const lx = Math.cos(leanA) * C.lean, lz = Math.sin(leanA) * C.lean;
  const trunkAt = (t) => V(lx * t + Math.sin(t * 5 + seed) * C.wind * t, forkY * t, lz * t + Math.cos(t * 4 + seed) * C.wind * t);

  const n = lod ? Math.ceil(C.clumps * 0.45) : C.clumps;
  const targets = [];
  for (let i = 0; i < n; i++) {
    const y = 1 - ((i + 0.5) / n) * 1.55, rad = Math.sqrt(Math.max(0, 1 - y * y)), phi = i * 2.39996 + r() * 0.5, k = 0.62 + r() * 0.3;
    targets.push(V(Math.cos(phi) * rad * ex * k + lx * 0.6, cy + y * ey * k * (y > 0 ? C.flat : 1), Math.sin(phi) * rad * ex * k + lz * 0.6));
  }

  const [r0, r1, sides] = C.trunk;
  if (lod) tube(G, [0, 1].map(trunkAt), [r0, r1 + 0.03], 4, bark, 0, 0.1, 0, crown);
  else tube(G, [0, 0.5, 1].map(trunkAt), [r0, (r0 + r1) / 2 + 0.03, r1 + 0.03], sides, bark, 0, 0.1, 0, crown);

  const limbs = [];
  for (let j = 0; j < C.limbs; j++) {
    const t = 0.62 + 0.38 * (j / (C.limbs - 1)) + (r() - 0.5) * 0.08;
    limbs.push({ a: (j / C.limbs) * Math.PI * 2 + leanA + r() * 0.7, at: trunkAt(Math.min(1, t)), ends: [] });
  }
  const leader = C.leader ? { at: trunkAt(1), ends: [], top: true } : null;
  for (const p of targets) {
    if (leader && p.y > cy + ey * 0.45) { leader.ends.push(p); continue; }
    const a = Math.atan2(p.z, p.x);
    let best = limbs[0], bd = Infinity;
    for (const l of limbs) {
      const d = Math.abs(Math.atan2(Math.sin(a - l.a), Math.cos(a - l.a))) + l.ends.length * 0.35;
      if (d < bd) { bd = d; best = l; }
    }
    best.ends.push(p);
  }

  let twigs = lod ? 0 : C.twigs, cards = 0;
  for (const l of leader ? [...limbs, leader] : limbs) {
    if (!l.ends.length) continue;
    const mean = l.ends.reduce((m, p) => m.add(p), V(0, 0, 0)).multiplyScalar(1 / l.ends.length);
    const end = l.at.clone().lerp(mean, l.top ? 0.85 : 0.78);
    const mid = l.at.clone().lerp(end, 0.45);
    if (!l.top) mid.y += l.at.distanceTo(end) * 0.12;
    const lr = r1 * (l.top ? 0.9 : 0.85) + 0.02;
    const phase = r();
    if (!lod) tube(G, [l.at, mid, end], [lr, lr * 0.62, lr * 0.3], C.faces, twigBark, 0.1, 0.55, phase, crown);
    for (const p of l.ends) {
      const from = end.distanceTo(p) > mid.distanceTo(p) * 1.2 ? mid : end;
      if (twigs > 0 && from.distanceTo(p) > 1.4) {
        twigs--;
        tube(G, [from, from.clone().lerp(p, 0.85)], [lr * 0.4, 0.03], 3, twigBark, 0.5, 0.9, phase, crown);
      }
      const o = p.clone().sub(V(0, cy, 0)).normalize();
      for (let k = 0; k < (lod ? 2 : 3); k++) {
        tmpN.set(r() * 2 - 1, r() * 1.4 - 0.5, r() * 2 - 1).normalize().addScaledVector(o, k ? 0.3 : 1.1).normalize();
        const size = C.card * (0.95 + r() * 0.35) * (lod ? 1.35 : 1);
        tmpA.set(r() - 0.5, r() - 0.5, r() - 0.5).cross(tmpN).normalize().multiplyScalar(size / 2);
        tmpB.crossVectors(tmpN, tmpA).normalize().multiplyScalar(size / 2 * 0.85);
        const c = [p.x + (r() - 0.5) * size * 0.25, p.y + (r() - 0.5) * size * 0.2, p.z + (r() - 0.5) * size * 0.25];
        card(G, c, tmpA.x, tmpA.y, tmpA.z, tmpB.x, tmpB.y, tmpB.z, LEAF_UV, crownC, crownE, 0.5, null, [0.95, phase + k * 0.3 + (cards++ % 23) * 0.0029]);
      }
    }
  }
  for (let k = 0; k < (lod ? 2 : 4); k++) randomCard(G, r, [lx * 0.6 + (r() - 0.5) * ex * 0.5, cy + (r() - 0.3) * ey * 0.5, lz * 0.6 + (r() - 0.5) * ex * 0.5], C.card * 1.9 * (lod ? 1.2 : 1), LEAF_UV, crownC, crownE, null, [0.6, r()]);
  return G.geometry();
}

// Conifers: whorls of branches, each carrying a needle-spray card that runs out along it, rolled about the branch so
// a crown reads as layered from the side as well as from above. Western hemlock is drawn for a share of the firs.
// Per form: tier gap and branches per whorl; reach and power shape the outline (branch length is R * (1 - t) ^ power at
// crown height t); mid and tip set where a branch's middle and tip sit, in branch lengths above its base, low (t = 0)
// and high (t = 1) in the crown; width is the spray card's width in branch lengths; bare is how far up the crown the
// bark branches show; hang adds hanging sprays below each branch (cedar); trunk gives base and top radii and base flare;
// nod bends the leader over; stubs are dead branches on the bare trunk below the crown. Conifers have no mid LOD:
// past 0.9 of the near range they are drawn as impostors, which suits their round outline.
const HEMLOCK = 6;
const HEMLOCK_DIMS = { name: 'western hemlock', H: 30, R: 4.3, base: 3.4, conifer: true };
const CONIFER = {
  [FIR]: { gap: 2.1, per: 5, thin: [0.4, 0.7], curve: 0.5, reach: 1.25, power: 0.85, mid: [0.02, 0.14], tip: [-0.24, 0.1], width: 0.85, bare: 0.25, hang: 0, trunk: [0.6, 0.07, 1.2], nod: 0, stubs: 2, bark: '#4d3e35', uv: 'needle' },
  [HEMLOCK]: { gap: 2.2, per: 5, thin: [0.6, 0.85], curve: 1, reach: 1.2, power: 0.95, mid: [-0.1, -0.02], tip: [-0.46, -0.3], width: 0.9, bare: 0.22, hang: 0, trunk: [0.5, 0.06, 1.25], nod: 1.1, stubs: 0, bark: '#574a42', uv: 'needle' },
  [CEDAR]: { gap: 2.2, per: 5, thin: [0.6, 0.85], curve: 1, reach: 1.2, power: 0.85, mid: [-0.3, -0.18], tip: [-0.12, -0.02], width: 1.05, bare: 0.25, hang: 1, trunk: [0.62, 0.07, 1.8], nod: 0.6, stubs: 0, bark: '#6b4a3a', uv: 'cedar' },
};
const CONES = new Set([FIR, CEDAR, HEMLOCK]);
// aKind for conifers: still evergreen to render/foliage.js (below 0.5), but apart from the broadleaf evergreens, so
// branch gaps (CONE_GAPS) only thin conifers: Douglas fir most, hemlock and cedar a little. Branch phases stay below
// 0.8; the core sprays and the leader sit above it and are never dropped.
const CONE_KIND = { [FIR]: 0.1, [HEMLOCK]: 0.2, [CEDAR]: 0.3 };
const CONE_GAPS = '( fKind > 0.05 && fKind < 0.5 && aBranch.y < 0.8 && fract( aBranch.y * 57.31 + fTree * 7.73 ) < ( fKind < 0.15 ? 0.1 : 0.035 ) )';
const UP = new THREE.Vector3(0, 1, 0);

// A spray card along pts (Vector3s): its width runs across side, rolled by roll about the local axis; narrow at the
// base, full in the middle. Normals lean out from the trunk and up; colour darkens toward the trunk and low down.
function spray(G, pts, side, w, roll, uvr, shade, S, sway) {
  const n = pts.length, dir = new THREE.Vector3(), s = new THREE.Vector3(), q = new THREE.Vector3();
  const rows = pts.map((p, i) => {
    dir.copy(pts[Math.min(i + 1, n - 1)]).sub(pts[Math.max(i - 1, 0)]).normalize();
    s.copy(side).applyAxisAngle(dir, roll).multiplyScalar(w * (i === 0 ? 0.45 : i === n - 1 ? 0.75 : 1) / 2);
    const u = uvr[0] + (uvr[2] - uvr[0]) * (i / (n - 1));
    return [-1, 1].map((k) => {
      const v = p.clone().addScaledVector(s, k);
      const rad = Math.hypot(v.x, v.z);
      q.set(v.x / Math.max(rad, 0.4), 0.8, v.z / Math.max(rad, 0.4)).normalize();
      const t = THREE.MathUtils.clamp((v.y - S.base) / (S.H - S.base), 0, 1);
      const lit = THREE.MathUtils.clamp(0.18 + Math.min(1, rad / (S.R * 0.9)) * 0.42 + t * 0.25 + shade, 0, 1);
      tmpC.copy(DARK).multiplyScalar(0.9).lerp(LIGHT, lit);
      return { p: [v.x, v.y, v.z], n: [q.x, q.y, q.z], c: tmpC.clone(), uv: [u, k < 0 ? uvr[1] : uvr[3]], b: [sway[0] + (i / (n - 1)) * sway[1], sway[2], 1 - lit] };
    });
  });
  for (let i = 0; i + 1 < n; i++) {
    const quad = [rows[i][0], rows[i + 1][0], rows[i + 1][1], rows[i][1]];
    for (const m of [0, 1, 2, 0, 2, 3]) G.vert(quad[m].p, quad[m].n, quad[m].c, quad[m].uv, quad[m].b);
  }
}

function coniferModel(form, seed) {
  const S = dimsOf(form), C = CONIFER[form], r = rng(seed), G = new Geo();
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const uv = C.uv === 'cedar' ? CEDAR_UV : NEEDLE_UV;
  const crownP = [0, (S.base + S.H) / 2, S.R * 0.5, (S.H - S.base) / 2];
  const [r0, r1, flare] = C.trunk;
  tube(G, [V(0, 0, 0), V(0, 1.2, 0), V(0, S.H * 0.4, 0), V(0, S.H * 0.92, 0)], [r0 * flare, r0, r0 * 0.38, r1], 5, C.bark, 0, 0.15, 0, crownP);
  for (let i = 0; i < C.stubs; i++) {
    const y = S.base * (0.35 + r() * 0.6), a = r() * Math.PI * 2, l = 0.5 + r() * 0.9;
    tube(G, [V(0, y, 0), V(Math.cos(a) * l, y - l * 0.25, Math.sin(a) * l)], [0.06, 0.02], 3, C.bark, 0, 0.05, 0, crownP);
  }
  const lerp2 = ([a, b], t) => a + (b - a) * t;
  let k = 0;
  for (let y = S.base + r() * 0.4; y < S.H - 2.2; y += C.gap * (0.8 + r() * 0.4) * (1 - ((y - S.base) / (S.H - S.base)) * 0.35), k++) {
    const t = (y - S.base) / (S.H - S.base);
    const n = C.per - (t > C.thin[0] ? 1 : 0) - (t > C.thin[1] ? 1 : 0) - (r() < 0.25 ? 1 : 0);
    const off = k * 2.4 + r();
    for (let i = 0; i < n; i++) {
      const a = off + (i / n) * Math.PI * 2 + (r() - 0.5) * 0.9;
      const L = (S.R * C.reach * Math.pow(1 - t, C.power) + 0.6) * (0.72 + r() * 0.5);
      const dir = V(Math.cos(a), 0, Math.sin(a)), side = V(-dir.z, 0, dir.x);
      const p0 = dir.clone().multiplyScalar(0.1).setY(y);
      const p1 = dir.clone().multiplyScalar(L * 0.52).setY(y + L * lerp2(C.mid, t));
      const p2 = dir.clone().multiplyScalar(L).setY(y + L * lerp2(C.tip, t) - L * (r() - 0.5) * 0.12);
      const phase = r() * 0.8;
      if (t < C.bare && L > 1.4) tube(G, [p0, p1.clone().lerp(p2, 0.5)], [0.05 + 0.07 * (1 - t), 0.025], 3, C.bark, 0.05, 0.45, phase, crownP);
      const tip = p2.clone().addScaledVector(dir, L * 0.12), bend = p1.clone().lerp(p2, 0.3);
      spray(G, t < C.curve ? [p0.clone().lerp(p1, 0.12), bend, tip] : [p0.clone().lerp(p1, 0.12), tip], side, L * C.width, (r() - 0.5) * 1.1, uv, 0, S, [0.15, 0.6, phase]);
      if (t < 0.45 && L > 1.6) spray(G, [p0.clone().lerp(p1, 0.6), p1.clone().lerp(p2, 0.75)], side, L * C.width * 0.6, (r() < 0.5 ? -1 : 1) * (0.9 + r() * 0.4), uv, -0.1, S, [0.2, 0.5, phase]);
      if (C.hang && L > 1.3) {
        const at = bend.clone().lerp(tip, 0.2 + r() * 0.4), drop = L * (0.4 + r() * 0.2);
        spray(G, [at, at.clone().addScaledVector(dir, drop * 0.3).setY(at.y - drop)], side, L * 0.55, (r() - 0.5) * 0.6, uv, 0.05, S, [0.3, 0.6, phase]);
      }
    }
  }
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + r() * 0.6, y0 = S.base + (S.H - S.base) * (0.2 + i * 0.12), w = S.R * (0.9 - i * 0.12);
    spray(G, [V(0, y0, 0), V(0, S.H - 2, 0)], V(Math.cos(a), 0, Math.sin(a)), w, 0, uv, -0.2, S, [0.05, 0.1, 0.8 + r() * 0.2]);
  }
  const lead = [V(0, S.H - 3.8, 0)];
  for (const bend of [0.1, 0.45, 1, 1.6]) lead.push(lead[lead.length - 1].clone().add(V(Math.sin(bend * C.nod), Math.cos(bend * C.nod), 0).multiplyScalar(1.05 - bend * 0.2)));
  for (const [sx, sz] of [[0, 1], [0.7, 0.7]]) spray(G, lead, V(sx, 0, sz).normalize(), 1.5, 0, uv, 0.15, S, [0.3, 0.6, 0.8 + r() * 0.2]);
  return G.geometry();
}

function treeModel(form, lod = false) {
  if (CONES.has(form) && lod) return null;
  const geo = CONES.has(form) ? coniferModel(form, 31 + form * 17) : broadModel(form, 11 + form * 13, lod);
  geo.setAttribute('aKind', new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count).fill(KIND_OF[form] ?? CONE_KIND[form] ?? KIND.evergreen), 1));
  return geo;
}

// Summer leaf colours; render/foliage.js turns them with the season on the GPU.
const PALETTES = {
  [OAK]: ['#679846', '#72a04a', '#6a9a4c', '#7aa64e', '#629444'],
  [MAPLE]: ['#6b9a44', '#7aa04a', '#86a64e', '#6e9450', '#5f8f45'],
  [ORNAMENTAL]: ['#7aa04a', '#8aa850', '#6f9a4c', '#7a3e48', '#6b3a45', '#a8322c'],
  [FIR]: ['#33604a', '#386650', '#2f5945', '#3d6b4f', '#335c43'],
  [CEDAR]: ['#4f7440', '#567a44', '#4a6e3c', '#5c7f47', '#507542'],
  [HEMLOCK]: ['#3f6646', '#446c48', '#3b6042', '#48704a', '#3e6343'],
  [ARBUTUS]: ['#4f7f3c', '#5a8a40', '#4a7838', '#628f44'],
};
const KIND_OF = { [OAK]: KIND.oak, [MAPLE]: KIND.maple, [ORNAMENTAL]: KIND.ornamental };
const DECIDUOUS = new Set([OAK, MAPLE, ORNAMENTAL]);

// Per plant: a 0 to 1 hash of its anchor (fTree) and its foliage kind, with a share of maples drawn as birches.
const SEASON_PLANT = [
  'float fTree = fract( sin( dot( fAnchor, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );',
  'if ( fKind > 0.5 && fKind < 1.5 && fract( fTree * 5.71 ) < 0.35 ) fKind = 3.0;',
].join('\n');

function tintOf(t, sp, out) {
  const pal = PALETTES[sp], k = hash(t[0], t[1], 12);
  return out.set(pal[Math.floor(k * pal.length)]).multiplyScalar(0.88 + hash(t[0], t[1], 13) * 0.24);
}

const FORMS = [OAK, MAPLE, ORNAMENTAL, FIR, CEDAR, ARBUTUS, HEMLOCK];
const dimsOf = (form) => (form === HEMLOCK ? HEMLOCK_DIMS : SPECIES[form === ARBUTUS ? MAPLE : form]);

function impostorAtlas(renderer, models) {
  const N = models.length, CW = 256, CH = 512;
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
    const S = dimsOf(i), W = S.R * 2.3, H = S.H * 1.05;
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
// A wider crown (aCrown, per instance, world/treefill.js): the leaf cards spread out from the trunk's axis, the bark stays.
const CROWN = '#ifdef USE_INSTANCING\ntransformed.xz *= mix( 1.0, aCrown, 1.0 - step( 0.9, uv.x ) * step( 0.5, uv.y ) );\n#endif';
const LEAF_MATS = {};

// Translucent leaves without another light: where the camera looks toward the sun through the canopy, the leaves
// pass the sun's colour through, most on the thin outer cards (aBranch.z is 1 deep inside the crown, 0 on the rim).
const BACKLIGHT = [
  '#include <aomap_fragment>',
  '#if NUM_DIR_LIGHTS > 0',
  '{',
  '  float back = max( dot( normalize( vViewPosition ), - directionalLights[ 0 ].direction ), 0.0 );',
  '  back = back * back * back;',
  '  reflectedLight.indirectDiffuse += diffuseColor.rgb * directionalLights[ 0 ].color * vLeaf * ( 1.0 - vDepth ) * ( 0.08 + 0.55 * back );',
  '}',
  '#endif',
].join('\n');

// Bark fades as a whole tree, from the camera's distance to the trunk's axis, so a near trunk goes at once instead of
// holding a stippled band along its height.
const BARK_FADE = [
  '#define FADE_P ( vLeaf > 0.5 ? vPaintPos : vec3( vAnchor.x, uFocus.y, vAnchor.z ) )',
  '#define FADE_NEAR ( vLeaf > 0.5 ? smoothstep( 4.5, 7.0, distance( vPaintPos, cameraPosition ) ) : smoothstep( 1.8, 2.6, length( vAnchor.xz - cameraPosition.xz ) ) )',
  '#define FADE_R ( vLeaf > 0.5 ? 1.0 : 0.4 )',
  '#define FADE_SHARP ( vLeaf > 0.5 ? vec2( 0.3, 0.7 ) : vec2( 0.42, 0.58 ) )',
  '#define FADE_KEEP ( vLeaf > 0.5 ? vec2( 1.4, 0.6 ) : vec2( 0.25, 0.05 ) )',
].join('\n');

export function leafMaterial(sway = true, tree = false) {
  const key = sway + (tree ? '-tree' : '');
  if (LEAF_MATS[key]) return LEAF_MATS[key];
  const mat = paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, map: leafTexture(), alphaTest: 0.5, side: THREE.DoubleSide }), { fade: true, sway, snow: false });
  if (sway) mat.defines = { ...mat.defines, WIND_FLUTTER: '' };
  if (tree) mat.defines = { ...mat.defines, WIND_BRANCH: '' };
  const anchor = tree ? '( modelMatrix * instanceMatrix[ 3 ] ).xz' : sway ? 'aWind.yz' : 'floor( vPaintPos.xz / 2.5 )';
  const season = [
    'vPaintPos = ( modelMatrix * paintWorld ).xyz;',
    '{',
    '  vec2 fAnchor = ' + anchor + ';',
    '  float fKind = ' + (tree ? 'aKind' : 'fract( fAnchor.x * 0.37 + fAnchor.y * 0.61 ) < 0.5 ? 5.0 : 6.0') + ';',
    SEASON_PLANT,
    tree ? '  float fCard = fract( aBranch.y * 5.37 ) * 0.5 + ( 1.0 - aBranch.z ) * 0.5;' : '  float fCard = 0.5;',
    tree ? '  if ( ( vLeaf > 0.5 && fract( aBranch.y * 211.7 + fTree * 3.1 ) > foliageDensity( fKind, fTree, 0.5 ) ) || ' + CONE_GAPS + ' ) gl_Position = vec4( 0.0, 0.0, 2.0, 1.0 );' : '',
    '  float fUp = inverseTransformDirection( transformedNormal, viewMatrix ).y;',
    '  vColor.rgb = mix( mix( vColor.rgb, foliageSnow( vColor.rgb, fUp ), 0.55 ), foliageSnow( foliageLeaves( vColor.rgb, fKind, fTree, fCard ), fUp ), vLeaf );',
    '}',
  ].join('\n');
  const base = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, r) => {
    base(shader, r);
    Object.assign(shader.uniforms, FOLIAGE);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vLeaf;\n' + (tree ? 'attribute float aKind;\n' : '') + FOLIAGE_GLSL)
      .replace('vPaintPos = ( modelMatrix * paintWorld ).xyz;', season)
      .replace('#include <color_vertex>', THREE.ShaderChunk.color_vertex.replace('vColor.rgb *= instanceColor.rgb;', 'vLeaf = 1.0 - step( 0.9, uv.x ) * step( 0.5, uv.y );\nvColor.rgb *= mix( vec3( 1.0 ), instanceColor.rgb, vLeaf );').replace('#if defined( USE_COLOR_ALPHA )', 'vLeaf = 1.0 - step( 0.9, uv.x ) * step( 0.5, uv.y );\n#if defined( USE_COLOR_ALPHA )'));
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vLeaf;')
      .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'))
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vLeaf * 0.45 * ' + SKY_LUM + ';')
      .replace('#include <alphatest_fragment>', '{\n  vec2 ts = vMapUv * vec2( 512.0, 256.0 );\n  float lod = 0.5 * log2( max( dot( dFdx( ts ), dFdx( ts ) ), dot( dFdy( ts ), dFdy( ts ) ) ) );\n  diffuseColor.a *= 1.0 + max( lod, 0.0 ) * 0.22;\n}\n#include <alphatest_fragment>')
      .replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.a = 1.0 - vLeaf;');
  };
  if (tree) {
    const leaf = mat.onBeforeCompile;
    mat.onBeforeCompile = (shader, r) => {
      leaf(shader, r);
      shader.vertexShader = shader.vertexShader
        .replace('varying float vLeaf;', 'varying float vLeaf;\nvarying float vDepth;\nvarying vec3 vAnchor;\nattribute float aCrown;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + CROWN)
        .replace('#include <fog_vertex>', '#include <fog_vertex>\nvDepth = aBranch.z;\nvAnchor = ( modelMatrix * instanceMatrix[ 3 ] ).xyz;');
      shader.fragmentShader = shader.fragmentShader.replace('varying float vLeaf;', 'varying float vLeaf;\nvarying float vDepth;\nvarying vec3 vAnchor;\n' + BARK_FADE).replace('#include <aomap_fragment>', BACKLIGHT);
    };
  }
  mat.customProgramCacheKey = () => 'paint-fade' + (sway ? '-sway' : '') + '-leaf' + (tree ? '-tree' : '');
  LEAF_MATS[key] = mat;
  return mat;
}

/**
 * Draws `trees` (data.trees) and `fill` (world/treefill.js planFill: filler stands drawn after them, with no index the
 * colliders, anchors or swings know, and a crown width per tree), near and mid detail around the focus and an impostor
 * for every tree everywhere else.
 */
export function addTrees(group, trees, renderer, fill = null) {
  const near = FORMS.map((form) => treeModel(form));
  const mid = FORMS.map((form) => treeModel(form, true));
  const atlas = impostorAtlas(renderer, near);
  const mat = leafMaterial(true, true);
  const depth = windDepthMaterial(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: leafTexture(), alphaTest: 0.5, side: THREE.DoubleSide }));
  depth.defines = { ...depth.defines, WIND_BRANCH: '' };
  const depthCompile = depth.onBeforeCompile;
  depth.onBeforeCompile = (shader, r) => {
    depthCompile(shader, r);
    Object.assign(shader.uniforms, FOLIAGE);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aKind;\nattribute float aCrown;\n' + FOLIAGE_GLSL)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + CROWN)
      .replace('#include <project_vertex>', [
        '#include <project_vertex>',
        '{',
        '  vec2 fAnchor = ( modelMatrix * instanceMatrix[ 3 ] ).xz;',
        '  float fKind = aKind;',
        SEASON_PLANT,
        '  if ( ( 1.0 - step( 0.9, uv.x ) * step( 0.5, uv.y ) > 0.5 && fract( aBranch.y * 211.7 + fTree * 3.1 ) > foliageDensity( fKind, fTree, 0.5 ) ) || ' + CONE_GAPS + ' ) gl_Position = vec4( 0.0, 0.0, 2.0, 1.0 );',
        '}',
      ].join('\n'));
  };
  depth.customProgramCacheKey = () => 'wind-depth-branch';

  const nearCut = { value: new THREE.Vector4(0, 0, -1, -1) };
  const farMat = paintMaterial(new THREE.MeshStandardMaterial({ map: atlas.texture, alphaTest: 0.42, roughness: 0.9 }));
  const farCompile = farMat.onBeforeCompile;
  farMat.onBeforeCompile = (shader, r) => {
    farCompile(shader, r);
    shader.uniforms.uNearCut = nearCut;
    shader.uniforms.uDims = { value: atlas.dims };
    Object.assign(shader.uniforms, WIND, FOLIAGE);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec4 uNearCut;\nuniform vec2 uDims[ ' + atlas.N + ' ];\nattribute float aSp;\nvarying vec2 vFoliage;\nvec3 bbSide;\n' + WIND_GLSL + FOLIAGE_GLSL)
      .replace('#include <fog_vertex>', [
        '#include <fog_vertex>',
        '{',
        '  vec2 fAnchor = ( modelMatrix * instanceMatrix[ 3 ] ).xz;',
        '  float fKind = aSp < 0.5 ? ' + KIND.oak.toFixed(1) + ' : aSp < 1.5 ? ' + KIND.maple.toFixed(1) + ' : aSp < 2.5 ? ' + KIND.ornamental.toFixed(1) + ' : ' + KIND.evergreen.toFixed(1) + ';',
        SEASON_PLANT,
        '  vColor.rgb = foliageSnow( foliageLeaves( vColor.rgb, fKind, fTree, 0.5 ), 0.7 );',
        '  vFoliage = vec2( foliageDensity( fKind, fTree, 0.5 ), fTree );',
        '}',
      ].join('\n'))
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
        'if ( distance( instanceMatrix[ 3 ].xz, uNearCut.xy ) < ( aSp > 2.5 && abs( aSp - 5.0 ) > 0.5 ? uNearCut.w : uNearCut.z ) ) transformed = vec3( 0.0 );',
      ].join('\n'));
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vFoliage;')
      .replace('#include <color_fragment>', 'float leaf = step( 0.14, diffuseColor.g );\nif ( leaf > 0.5 && fract( sin( dot( floor( vMapUv * vec2( ' + (atlas.N * 40).toFixed(1) + ', 80.0 ) ), vec2( 12.9898, 78.233 ) ) + vFoliage.y * 91.0 ) * 43758.5453 ) > vFoliage.x ) discard;\n#if defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR )\ndiffuseColor.rgb *= mix( vec3( 1.0 ), vColor.rgb, leaf );\n#endif')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * leaf * 0.45 * ' + SKY_LUM + ';')
      .replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.a = 1.0 - leaf;');
  };
  farMat.customProgramCacheKey = () => 'paint-far-impostor';

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), tilt = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), axis = new THREE.Vector3(), one = new THREE.Quaternion();
  const col = new THREE.Color();
  const sea = (x, z) => heightAt(x, z) < WATER_LEVEL - 0.15;
  const coastal = (x, z) => Array.from({ length: 8 }, (_, i) => (i / 8) * Math.PI * 2).some((a) => sea(x + Math.cos(a) * 70, z + Math.sin(a) * 70));
  const all = fill?.trees.length ? trees.concat(fill.trees) : trees;
  const items = all.map((t, i) => {
    const spec = treeSpec(t), crown = i < trees.length ? (fill?.crown[i] ?? 1) * (t[5] ?? 1) : 1;
    const form = spec.sp === MAPLE && hash(t[0], t[1], 14) < 0.8 && coastal(t[0], t[1]) ? ARBUTUS : spec.sp === FIR && hash(t[0], t[1], 17) < 0.4 ? HEMLOCK : spec.sp;
    const stretch = 0.92 + hash(t[0], t[1], 15) * 0.16;
    p.set(t[0], heightAt(t[0], t[1]) - 0.15, t[1]);
    s.set(spec.s * stretch, spec.sy, spec.s / stretch);
    const lean = (SPECIES[spec.sp].conifer ? 0.025 : 0.06) * hash(t[0], t[1], 16);
    axis.set(Math.cos(spec.rot * 3.1), 0, Math.sin(spec.rot * 3.1));
    q.setFromAxisAngle(up, spec.rot).premultiply(tilt.setFromAxisAngle(axis, lean));
    return { x: t[0], z: t[1], s: spec.s, sp: form, crown, matrix: m4.compose(p, q, s).clone(), flat: m4.compose(p, one, s.set(spec.s * crown, spec.sy, spec.s * crown)).clone(), color: tintOf(t, form, col).clone() };
  });

  const leafy = items.filter((it) => DECIDUOUS.has(it.sp));
  if (leafy.length) {
    const LITTER = 1 / 4, x0 = Math.min(...leafy.map((it) => it.x)) - 20, z0 = Math.min(...leafy.map((it) => it.z)) - 20;
    const cv = document.createElement('canvas');
    cv.width = Math.ceil((Math.max(...leafy.map((it) => it.x)) + 20 - x0) * LITTER);
    cv.height = Math.ceil((Math.max(...leafy.map((it) => it.z)) + 20 - z0) * LITTER);
    const g = cv.getContext('2d');
    g.globalCompositeOperation = 'lighter';
    for (const it of leafy) {
      const x = (it.x - x0) * LITTER, z = (it.z - z0) * LITTER, r = SPECIES[it.sp].R * 1.3 * it.s * LITTER;
      const grad = g.createRadialGradient(x, z, 0, x, z, r);
      grad.addColorStop(0, 'rgba(255,0,0,1)');
      grad.addColorStop(0.6, 'rgba(200,0,0,1)');
      grad.addColorStop(1, 'rgba(0,0,0,1)');
      g.fillStyle = grad;
      g.beginPath();
      g.arc(x, z, r, 0, Math.PI * 2);
      g.fill();
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.flipY = false;
    tex.generateMipmaps = false;
    tex.minFilter = tex.magFilter = THREE.LinearFilter;
    setLitter(uploadOnce(tex), new THREE.Vector4(x0, z0, 1 / (cv.width / LITTER), 1 / (cv.height / LITTER)));
  }

  const quad = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
  quad.setAttribute('aSp', new THREE.InstancedBufferAttribute(new Float32Array(items.map((it) => it.sp)), 1));
  const far = new THREE.InstancedMesh(quad, farMat, items.length);
  items.forEach((it, i) => { far.setMatrixAt(i, it.flat); far.setColorAt(i, it.color); });
  far.computeBoundingSphere();
  far.receiveShadow = true;
  group.add(far);

  // Each mesh draws a geometry of its own that shares the model's buffers and adds the per-instance crown width.
  const instanced = (geo, cap) => {
    const g = new THREE.BufferGeometry();
    g.setIndex(geo.index);
    for (const [k, a] of Object.entries(geo.attributes)) g.setAttribute(k, a);
    g.setAttribute('aCrown', new THREE.InstancedBufferAttribute(new Float32Array(cap).fill(1), 1));
    g.boundingSphere = geo.boundingSphere;
    return g;
  };
  const lodMeshes = (geos, shadow) => geos.map((geo, sp) => {
    if (!geo) return null;
    const cap = Math.max(1, items.filter((it) => it.sp === sp).length), mesh = new THREE.InstancedMesh(instanced(geo, cap), mat, cap);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    mesh.count = 0;
    mesh.castShadow = shadow;
    mesh.customDepthMaterial = depth;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.userData.live = [];
    group.add(mesh);
    return mesh;
  });
  const nearMeshes = lodMeshes(near, true), midMeshes = lodMeshes(mid, false), meshes = [...nearMeshes, ...midMeshes].filter(Boolean);
  const cells = new Map();
  for (const it of items) {
    const key = Math.floor(it.x / CELL) + ',' + Math.floor(it.z / CELL);
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(it);
  }
  // A refill stages each mesh's instances here and copies them in when the whole range is gathered.
  const stages = new Map(meshes.map((m) => [m, { m: new Float32Array(0), c: new Float32Array(0), k: new Float32Array(0), items: [], n: 0 }]));
  const stageOf = (m) => {
    const st = stages.get(m);
    if (st.n === st.k.length) {
      const cap = Math.max(32, Math.ceil(st.k.length * 1.5)), grow = (a, w) => { const b = new Float32Array(cap * w); b.set(a); return b; };
      st.m = grow(st.m, 16);
      st.c = grow(st.c, 3);
      st.k = grow(st.k, 1);
    }
    return st;
  };
  function* refilling(fx, fz) {
    const NEAR = QUALITY.treeNear, FAR = QUALITY.treeFar, CONE = NEAR * 0.9;
    for (const st of stages.values()) st.n = 0;
    const c = Math.ceil(FAR / CELL), ix = Math.floor(fx / CELL), iz = Math.floor(fz / CELL);
    let end = until(TREES_MS);
    for (let i = -c; i <= c; i++) {
      for (let j = -c; j <= c; j++) {
        if (performance.now() >= end) {
          yield;
          end = until(TREES_MS);
        }
        for (const it of cells.get(ix + i + ',' + (iz + j)) || []) {
          const d = Math.hypot(it.x - fx, it.z - fz);
          if (d >= (CONES.has(it.sp) ? CONE : FAR) || it.down) continue;
          const st = stageOf((d < NEAR || CONES.has(it.sp) ? nearMeshes : midMeshes)[it.sp]);
          it.matrix.toArray(st.m, st.n * 16);
          it.color.toArray(st.c, st.n * 3);
          st.k[st.n] = it.crown;
          st.items[st.n++] = it;
        }
      }
    }
    for (const [m, st] of stages) {
      const crown = m.geometry.attributes.aCrown;
      m.instanceMatrix.array.set(st.m.subarray(0, st.n * 16));
      m.instanceColor.array.set(st.c.subarray(0, st.n * 3));
      crown.array.set(st.k.subarray(0, st.n));
      [m.userData.live, st.items] = [st.items, m.userData.live];
      st.items.length = 0;
      m.count = st.n;
      m.visible = st.n > 0;
      uploadUsed(m, crown);
    }
    nearCut.value.set(fx, fz, FAR, CONE);
  }
  let cx = Infinity, cz = Infinity, rev = -1, job = null, jx = 0, jz = 0, dirty = true;
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  const shown = (i, on) => {
    const it = items[i];
    it.down = !on;
    far.setMatrixAt(i, on ? it.flat : zero);
    far.instanceMatrix.addUpdateRange(i * 16, 16);
    far.instanceMatrix.needsUpdate = true;
    if (!on) {
      for (const m of meshes) {
        const k = m.userData.live.indexOf(it);
        if (k < 0 || k >= m.count) continue;
        m.setMatrixAt(k, zero);
        m.instanceMatrix.clearUpdateRanges();
        m.instanceMatrix.addUpdateRange(k * 16, 16);
        m.instanceMatrix.needsUpdate = true;
      }
    }
    dirty = true;
  };
  return {
    matrix: (i) => items[i].matrix,
    hide: (i) => shown(i, false),
    show: (i) => shown(i, true),
    /** A lone near-detail copy of tree `i` drawn from its base, for a knocked-over sapling. */
    make(i) {
      const it = items[i], m = new THREE.InstancedMesh(instanced(near[it.sp], 1), mat, 1);
      m.geometry.attributes.aCrown.array[0] = it.crown;
      m.setMatrixAt(0, new THREE.Matrix4());
      m.setColorAt(0, it.color);
      m.customDepthMaterial = depth;
      m.castShadow = true;
      m.frustumCulled = false;
      return m;
    },
    /** Refills the near and mid meshes around the focus, a slice a frame (TREES_MS). */
    update(focus) {
      if (!focus) return;
      if (job && Math.hypot(focus.x - jx, focus.z - jz) > JUMP) job = null;
      if (!job) {
        if (!dirty && Math.hypot(focus.x - cx, focus.z - cz) < 10 && rev === QUALITY.rev) return;
        cx = jx = focus.x;
        cz = jz = focus.z;
        rev = QUALITY.rev;
        dirty = false;
        job = refilling(cx, cz);
      }
      if (job.next().done) job = null;
    },
  };
}
