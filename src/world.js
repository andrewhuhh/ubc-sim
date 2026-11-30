import * as THREE from 'three';
import { paintMaterial } from './paint.js';
import { addLandmarks, LANDMARK_POIS, obb, at } from './landmarks.js';
import { addGrass } from './grass.js';
import { addLamps } from './lamps.js';
import { addCrowd } from './crowd.js';
import { pointInRing } from './physics.js';

export const GROUND = 0.12;
export const WATER_LEVEL = -1.1;

export const AREA_STYLE = {
  farm: { color: '#b2bd85', y: 0.01 },
  grass: { color: '#86ab62', y: 0.016 },
  park: { color: '#7fa55c', y: 0.022 },
  garden: { color: '#78a258', y: 0.028 },
  scrub: { color: '#718e56', y: 0.034 },
  wood: { color: '#61814b', y: 0.04 },
  dirt: { color: '#ab987e', y: 0.046 },
  sand: { color: '#e4d4aa', y: 0.052 },
  pitch: { color: '#6aaa50', y: 0.058 },
  track: { color: '#b6654e', y: 0.064 },
  parking: { color: '#a2a2a0', y: 0.07 },
  plaza: { color: '#d4cec3', y: 0.076 },
  pool: { color: '#5cbfdd', y: 0.082 },
  water: { color: '#4e8caf', y: 0.088 },
};

export const ROAD_STYLE = {
  road: { color: '#5c6065', y: 0.1 },
  path: { color: '#dbd3c5', y: 0.108 },
  steps: { color: '#c2b9a8', y: 0.11 },
};

const LAND_COLOR = '#9cae80';
const TILE_U = 3.4 * 8;
const TILE_V = 3.5 * 8;
const UP = [0, 1, 0];
const DOWN = [0, -1, 0];
const STYLE_COLORS = {
  standard: ['#d9d5cc', '#cbc6bb', '#e4e1d9', '#cdbfa6', '#b9b2a6', '#c4bdb0', '#9c624f'],
  house: ['#e9dfcc', '#c9d3d6', '#d9c2a3', '#b9c4b0', '#e2d0c0', '#a7b3bd', '#f0ece3'],
  modern: ['#eeece6', '#e2dfd8', '#d6d3cb', '#e8e4da'],
  glass: ['#ffffff', '#f1f4f4', '#e6ecec'],
  gothic: ['#ffffff', '#f3f1ec', '#e9e6e0'],
  timber: ['#ffffff', '#f4efe6'],
};
const ROOF_COLORS = ['#a3a39e', '#959898', '#aca79c', '#888d8c', '#97a185', '#b2aea4'];
const UNIT_COLORS = ['#c4c4be', '#a9adae', '#d0cdc4', '#8f9496'].map((c) => new THREE.Color(c));
const STYLES = ['standard', 'modern', 'glass', 'gothic', 'timber'];
const STYLE_RULES = [
  [/^Chemistry Building$|Vancouver School of Economics|^Iona|St\.? Andrew|Anglican|Theolog/i, 'gothic'],
  [/Brock Commons/i, 'timber'],
  [/Koerner Library|Irving K\. Barber|Henry Angus|AMS Nest|Beaty Biodiversity|Earth Sciences|Alumni Centre|Pharmaceutical|Interactive Research|Life Sciences|Michael Smith Lab|Chan Centre|Orchard Commons|Ponderosa|Biomedical|Engineering Student|Life Building/i, 'glass'],
  [/Buchanan|War Memorial|Brock Hall|Museum of Anthropology|Student Recreation|Hebb|Hennings|Geography|Mathematics|Scarfe|Frederic Wood|Lasserre|Sedgewick|Forest Sciences|MacMillan|Woodward|Wesbrook Building/i, 'modern'],
];

function styleFor(b, r) {
  if (b.n) for (const [re, s] of STYLE_RULES) if (re.test(b.n)) return s;
  const kind = b.k || 'yes';
  if (['house', 'detached', 'terrace', 'semidetached_house'].includes(kind) || (kind === 'residential' && b.H < 12)) return 'house';
  if (b.H < 5 || ['shed', 'garage', 'hut', 'greenhouse', 'roof', 'service'].includes(kind)) return 'standard';
  const x = r();
  if (['apartments', 'dormitory', 'residential'].includes(kind)) return x < 0.3 ? 'modern' : 'standard';
  return x < 0.28 ? 'glass' : x < 0.55 ? 'modern' : 'standard';
}

export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class Builder {
  constructor(withUv = false) {
    this.p = [];
    this.n = [];
    this.c = [];
    this.u = withUv ? [] : null;
  }

  tri(a, b, c, n, col, ua, ub, uc) {
    const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2];
    const acx = c[0] - a[0], acy = c[1] - a[1], acz = c[2] - a[2];
    const cx = aby * acz - abz * acy, cy = abz * acx - abx * acz, cz = abx * acy - aby * acx;
    if (cx * n[0] + cy * n[1] + cz * n[2] < 0) {
      [b, c] = [c, b];
      [ub, uc] = [uc, ub];
    }
    this.p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    for (let i = 0; i < 3; i++) {
      this.n.push(n[0], n[1], n[2]);
      this.c.push(col.r, col.g, col.b);
    }
    if (this.u) this.u.push(ua[0], ua[1], ub[0], ub[1], uc[0], uc[1]);
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    if (this.u) g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.computeBoundingSphere();
    return g;
  }
}

function ringPoints(flat) {
  const pts = [];
  for (let i = 0; i < flat.length; i += 2) pts.push(new THREE.Vector2(flat[i], flat[i + 1]));
  return pts;
}

function signedArea(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    a += p.x * q.y - q.x * p.y;
  }
  return a / 2;
}

export function centroid(flat) {
  let x = 0, z = 0;
  const n = flat.length / 2;
  for (let i = 0; i < flat.length; i += 2) { x += flat[i]; z += flat[i + 1]; }
  return [x / n, z / n];
}

function fillPolygon(B, outer, holes, y, color, normal = UP) {
  const contour = ringPoints(outer);
  const hs = (holes || []).map(ringPoints);
  const faces = THREE.ShapeUtils.triangulateShape(contour, hs);
  const all = contour.concat(...hs);
  for (const [i, j, k] of faces) {
    B.tri([all[i].x, y, all[i].y], [all[j].x, y, all[j].y], [all[k].x, y, all[k].y], normal, color);
  }
}

function disc(B, x, z, r, y, color) {
  const s = 8;
  for (let k = 0; k < s; k++) {
    const a0 = (k / s) * Math.PI * 2, a1 = ((k + 1) / s) * Math.PI * 2;
    B.tri([x, y, z], [x + Math.cos(a0) * r, y, z + Math.sin(a0) * r], [x + Math.cos(a1) * r, y, z + Math.sin(a1) * r], UP, color);
  }
}

function ribbon(B, f, width, y, color) {
  const n = f.length / 2;
  if (n < 2) return;
  const hw = width / 2;
  const L = [], R = [];
  for (let i = 0; i < n; i++) {
    const x = f[i * 2], z = f[i * 2 + 1];
    let tx = 0, tz = 0;
    if (i > 0) {
      const dx = x - f[i * 2 - 2], dz = z - f[i * 2 - 1], l = Math.hypot(dx, dz) || 1;
      tx += dx / l; tz += dz / l;
    }
    let ox = 0, oz = 0;
    if (i < n - 1) {
      const dx = f[i * 2 + 2] - x, dz = f[i * 2 + 3] - z, l = Math.hypot(dx, dz) || 1;
      ox = dx / l; oz = dz / l;
      tx += ox; tz += oz;
    }
    const tl = Math.hypot(tx, tz) || 1;
    tx /= tl; tz /= tl;
    const nx = -tz, nz = tx;
    let scale = 1;
    if (i > 0 && i < n - 1) scale = 1 / Math.max(0.35, Math.abs(nx * -oz + nz * ox));
    L.push([x + nx * hw * scale, z + nz * hw * scale]);
    R.push([x - nx * hw * scale, z - nz * hw * scale]);
  }
  for (let i = 0; i < n - 1; i++) {
    B.tri([L[i][0], y, L[i][1]], [R[i][0], y, R[i][1]], [R[i + 1][0], y, R[i + 1][1]], UP, color);
    B.tri([L[i][0], y, L[i][1]], [R[i + 1][0], y, R[i + 1][1]], [L[i + 1][0], y, L[i + 1][1]], UP, color);
  }
  disc(B, f[0], f[1], hw, y, color);
  disc(B, f[f.length - 2], f[f.length - 1], hw, y, color);
}

function facadeTextures(style, aniso) {
  const S = 512, N = 8, c = S / N;
  const make = () => {
    const cv = document.createElement('canvas');
    cv.width = cv.height = S;
    return [cv, cv.getContext('2d')];
  };
  const [baseCv, base] = make();
  const [litCv, lit] = make();
  const r = rng(style.length * 977 + 3);
  const warm = () => ['#ffd58c', '#ffe2a8', '#fff1d0', '#ffc878', '#d6e6ff'][Math.floor(r() * 5)];
  const light = (x, y, w, h, p = 0.4) => {
    if (r() >= p) return;
    lit.fillStyle = warm();
    lit.globalAlpha = 0.6 + r() * 0.4;
    lit.fillRect(x, y, w, h);
    lit.globalAlpha = 1;
  };
  const glassFill = (x, y, w, h, top, bottom) => {
    const g = base.createLinearGradient(x, y, x + w * 0.4, y + h);
    g.addColorStop(0, top);
    g.addColorStop(1, bottom);
    base.fillStyle = g;
    base.fillRect(x, y, w, h);
  };
  base.fillStyle = '#ffffff';
  base.fillRect(0, 0, S, S);
  lit.fillStyle = '#000000';
  lit.fillRect(0, 0, S, S);

  if (style === 'standard' || style === 'house') {
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const x = i * c + 8, y = j * c + 12, w = c - 16, h = c - 26;
      base.fillStyle = '#eeeeee';
      base.fillRect(x - 2, y - 2, w + 4, h + 4);
      glassFill(x, y, w, h, '#6d8294', '#43535f');
      base.fillStyle = 'rgba(255,255,255,0.18)';
      base.fillRect(x + w / 2 - 1, y, 2, h);
      light(x, y, w, h, 0.42);
    }
  } else if (style === 'modern') {
    for (let j = 0; j < N; j++) {
      const y = j * c + 18, h = 26;
      glassFill(0, y, S, h, '#687e91', '#3d4c59');
      for (let k = 0; k < N * 2; k++) {
        base.fillStyle = '#e4e4e2';
        base.fillRect(k * (c / 2), y, 3, h);
        light(k * (c / 2) + 3, y, c / 2 - 3, h, 0.38);
      }
      base.fillStyle = 'rgba(0,0,0,0.08)';
      base.fillRect(0, y + h, S, 3);
    }
  } else if (style === 'glass') {
    for (let i = 0; i < N * 2; i++) for (let j = 0; j < N; j++) {
      const x = i * (c / 2), y = j * c, w = c / 2, h = c;
      const t = r() * 0.08;
      glassFill(x, y, w, h, 'rgb(' + Math.round(104 + t * 200) + ',146,156)', '#34566a');
      light(x + 2, y + 8, w - 4, h - 10, 0.36);
    }
    base.fillStyle = 'rgba(255,255,255,0.12)';
    for (let k = 0; k < 9; k++) {
      const x0 = r() * S;
      base.beginPath();
      base.moveTo(x0, 0);
      base.lineTo(x0 + 26, 0);
      base.lineTo(x0 - 90, S);
      base.lineTo(x0 - 116, S);
      base.fill();
    }
    base.fillStyle = '#d7dcdf';
    for (let i = 0; i <= N * 2; i++) base.fillRect(i * (c / 2) - 1.5, 0, 3, S);
    for (let j = 0; j < N; j++) {
      base.fillStyle = '#2d3a44';
      base.fillRect(0, j * c, S, 7);
      base.fillStyle = '#d7dcdf';
      base.fillRect(0, j * c + 7, S, 2);
    }
  } else if (style === 'gothic') {
    base.fillStyle = '#a9a69f';
    base.fillRect(0, 0, S, S);
    for (let y = 0, row = 0; y < S; y += 8, row++) {
      for (let x = (row % 2) * 9 - 9; x < S; x += 18) {
        const v = 166 + Math.floor(r() * 40);
        base.fillStyle = 'rgb(' + v + ',' + (v - 1) + ',' + (v - 5) + ')';
        base.fillRect(x + 1, y + 1, 16, 6);
      }
    }
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const cx = i * c + c / 2, top = j * c + 10, bottom = j * c + 52, w = 16;
      base.fillStyle = '#b9b2a4';
      base.fillRect(cx - w / 2 - 3, bottom, w + 6, 3);
      base.beginPath();
      base.moveTo(cx - w / 2, bottom);
      base.lineTo(cx - w / 2, top + 10);
      base.quadraticCurveTo(cx - w / 2, top, cx, top - 3);
      base.quadraticCurveTo(cx + w / 2, top, cx + w / 2, top + 10);
      base.lineTo(cx + w / 2, bottom);
      base.closePath();
      base.fillStyle = '#2f363e';
      base.fill();
      base.fillStyle = '#cfc8ba';
      base.fillRect(cx - 1, top + 4, 2, bottom - top - 4);
      base.fillRect(cx - w / 2, top + 22, w, 2);
      if (r() < 0.38) {
        lit.fillStyle = warm();
        lit.globalAlpha = 0.6 + r() * 0.4;
        lit.fillRect(cx - w / 2, top + 4, w, bottom - top - 4);
        lit.globalAlpha = 1;
      }
    }
  } else if (style === 'timber') {
    base.fillStyle = '#c99c64';
    base.fillRect(0, 0, S, S);
    for (let k = 0; k < 260; k++) {
      base.fillStyle = r() < 0.5 ? 'rgba(120,80,40,0.18)' : 'rgba(255,230,190,0.16)';
      base.fillRect(r() * S, 0, 1 + r() * 2, S);
    }
    for (let j = 0; j <= N; j++) {
      base.fillStyle = 'rgba(80,55,30,0.35)';
      base.fillRect(0, j * c, S, 2);
    }
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const x = i * c + c / 2 - 10, y = j * c + 5;
      base.fillStyle = '#1f2429';
      base.fillRect(x, y, 20, c - 9);
      base.fillStyle = '#3a4048';
      base.fillRect(x + 9, y, 2, c - 9);
      light(x, y, 20, c - 9, 0.4);
    }
  }
  const tex = (cv) => {
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = aniso;
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return { map: tex(baseCv), lit: tex(litCv) };
}

function colored(geo, hex) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const c = new THREE.Color(hex);
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) arr.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  g.deleteAttribute('uv');
  return g;
}

function merge(list) {
  const out = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'color']) {
    const total = list.reduce((s, g) => s + g.attributes[name].array.length, 0);
    const arr = new Float32Array(total);
    let o = 0;
    for (const g of list) { arr.set(g.attributes[name].array, o); o += g.attributes[name].array.length; }
    out.setAttribute(name, new THREE.BufferAttribute(arr, 3));
  }
  out.computeBoundingSphere();
  return out;
}

function jitter(geo, amount, seed, squash = 1) {
  const p = geo.attributes.position.array;
  const h = (x, y, z, k) => {
    const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719 + seed * 4.13 + k * 19.19) * 43758.5453;
    return (s - Math.floor(s)) * 2 - 1;
  };
  for (let i = 0; i < p.length; i += 3) {
    const x = Math.round(p[i] * 100) / 100, y = Math.round(p[i + 1] * 100) / 100, z = Math.round(p[i + 2] * 100) / 100;
    p[i] += h(x, y, z, 1) * amount;
    p[i + 1] += h(x, y, z, 2) * amount * squash;
    p[i + 2] += h(x, y, z, 3) * amount;
  }
  return geo;
}

function shade(geo, top, bottom) {
  const p = geo.attributes.position.array, c = geo.attributes.color.array;
  let lo = Infinity, hi = -Infinity;
  for (let i = 1; i < p.length; i += 3) { lo = Math.min(lo, p[i]); hi = Math.max(hi, p[i]); }
  const a = new THREE.Color(bottom), b = new THREE.Color(top), t = new THREE.Color();
  for (let i = 0; i < p.length; i += 3) {
    t.copy(a).lerp(b, (p[i + 1] - lo) / (hi - lo || 1));
    c[i] = t.r; c[i + 1] = t.g; c[i + 2] = t.b;
  }
  return geo;
}

function radialNormals(geo, cx, cy, cz, up = 0.35) {
  const p = geo.attributes.position.array, n = geo.attributes.normal.array;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.length; i += 3) {
    v.set(p[i] - cx, (p[i + 1] - cy) * 0.8 + up, p[i + 2] - cz).normalize();
    n[i] = v.x; n[i + 1] = v.y; n[i + 2] = v.z;
  }
  return geo;
}

function conifer(seed, narrow) {
  const r = rng(seed);
  const H = (narrow ? 13 : 10.5) + r() * 3;
  const tiers = narrow ? 6 : 4 + Math.floor(r() * 2);
  const parts = [colored(new THREE.CylinderGeometry(0.14, 0.3, H * 0.4, 5).translate(0, H * 0.2, 0), '#5a4434')];
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1);
    const rad = (narrow ? 1.9 - t * 1.4 : 2.9 - t * 2.2) * (0.85 + r() * 0.3);
    const h = (narrow ? 3.4 - t * 1.2 : 4.2 - t * 1.8);
    const y = 1.8 + t * (H - 1.8 - h / 2) + h / 2;
    const cone = new THREE.ConeGeometry(rad, h, 7, 1).rotateY(r() * Math.PI).translate((r() - 0.5) * 0.3, y, (r() - 0.5) * 0.3);
    parts.push(radialNormals(jitter(shade(colored(cone, '#ffffff'), '#e4eedb', '#9fb398'), 0.22, seed + i), 0, y - h * 0.15, 0, 0.5));
  }
  return merge(parts);
}

function broadleaf(seed, tall) {
  const r = rng(seed);
  const trunkH = tall ? 4.4 : 3.2;
  const parts = [colored(new THREE.CylinderGeometry(0.17, 0.34, trunkH, 6).translate(0, trunkH / 2, 0), '#634a37')];
  for (const s of [-1, 1]) {
    const lean = 0.5 + r() * 0.3;
    parts.push(colored(new THREE.CylinderGeometry(0.07, 0.13, 1.8, 5).translate(0, 0.9, 0).rotateZ(s * lean).rotateY(r() * Math.PI).translate(0, trunkH * 0.75, 0), '#634a37'));
  }
  const blobs = 5 + Math.floor(r() * 3);
  const cy = trunkH + (tall ? 1.7 : 1.1);
  for (let i = 0; i < blobs; i++) {
    const a = (i / blobs) * Math.PI * 2 + r();
    const rad = (tall ? 1.5 : 1.7) + r() * 0.8;
    const spread = i === 0 ? 0 : (tall ? 1.1 : 1.7) * (0.7 + r() * 0.4);
    const bx = Math.cos(a) * spread, by = cy + (r() - 0.3) * (tall ? 2.6 : 1.3) + (i === 0 ? 0.6 : 0), bz = Math.sin(a) * spread;
    const ico = new THREE.IcosahedronGeometry(rad, 0).scale(1, tall ? 1.25 : 0.85, 1).translate(bx, by, bz);
    parts.push(radialNormals(jitter(shade(colored(ico, '#ffffff'), '#eef3e4', '#a9b79c'), 0.3, seed * 7 + i), bx * 0.5, by - 0.3, bz * 0.5));
  }
  return merge(parts);
}

const LEAF_TINTS = ['#5d8a3e', '#6b9a44', '#4f7d3a', '#7aa04a', '#86a64e', '#557f43', '#6e9450'];
const AUTUMN_TINTS = ['#c9872e', '#b8562f', '#d6a943', '#a5432c', '#c26b2c'];
const NEEDLE_TINTS = ['#3d6b45', '#2f5a3a', '#466f3f', '#355e4a', '#4b6e3c', '#2c5240'];

function farTree(type) {
  if (type === 1) {
    return merge([
      colored(new THREE.CylinderGeometry(0.15, 0.3, 4, 4).translate(0, 2, 0), '#5a4434'),
      shade(colored(new THREE.ConeGeometry(2.6, 7.5, 6).translate(0, 5.6, 0), '#ffffff'), '#e4eedb', '#9fb398'),
      shade(colored(new THREE.ConeGeometry(1.6, 4.4, 6).translate(0, 9.4, 0), '#ffffff'), '#e4eedb', '#9fb398'),
    ]);
  }
  return merge([
    colored(new THREE.CylinderGeometry(0.17, 0.34, 3.4, 4).translate(0, 1.7, 0), '#634a37'),
    shade(colored(new THREE.IcosahedronGeometry(2.9, 0).scale(1.05, 0.85, 1.05).translate(0, 5.2, 0), '#ffffff'), '#eef3e4', '#a9b79c'),
  ]);
}

const NEAR_TREES = 320;

function addTrees(group, trees) {
  const variants = [
    [broadleaf(11, false), broadleaf(23, false), broadleaf(37, true)],
    [conifer(5, false), conifer(17, false), conifer(29, true)],
  ];
  const tint = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <color_vertex>', THREE.ShaderChunk.color_vertex.replace('vColor.rgb *= instanceColor.rgb;', 'vColor.rgb *= mix( vec3( 1.0 ), instanceColor.rgb, step( 0.3, color.g ) );'));
  };
  const mat = paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), { fade: true, sway: true });
  const nearCompile = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    nearCompile(shader, renderer);
    tint(shader);
  };
  const nearCut = { value: new THREE.Vector3(0, 0, -1) };
  const farMat = paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }));
  const farCompile = farMat.onBeforeCompile;
  farMat.onBeforeCompile = (shader, renderer) => {
    farCompile(shader, renderer);
    tint(shader);
    shader.uniforms.uNearCut = nearCut;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uNearCut;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nif ( distance( instanceMatrix[ 3 ].xz, uNearCut.xy ) < uNearCut.z ) transformed = vec3( 0.0 );');
  };
  farMat.customProgramCacheKey = () => 'paint-far-trees';

  const r = rng(77);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const col = new THREE.Color();
  const items = trees.map((t) => {
    const v = Math.floor(r() * 3), k = r();
    q.setFromAxisAngle(up, k * Math.PI * 2);
    const size = t[2] * (0.85 + ((k * 7.31) % 1) * 0.35);
    s.set(size * (0.9 + ((k * 3.7) % 1) * 0.2), size * (0.85 + ((k * 5.3) % 1) * 0.35), size * (0.9 + ((k * 9.1) % 1) * 0.2));
    p.set(t[0], GROUND - 0.05, t[1]);
    const palette = t[3] === 1 ? NEEDLE_TINTS : (k * 13.7) % 1 < 0.2 ? AUTUMN_TINTS : LEAF_TINTS;
    col.set(palette[Math.floor(((k * 101.3) % 1) * palette.length)]).multiplyScalar(0.88 + ((k * 17.9) % 1) * 0.24);
    return { x: t[0], z: t[1], type: t[3], v, matrix: m4.compose(p, q, s).clone(), color: col.clone() };
  });

  for (const type of [0, 1]) {
    const list = items.filter((it) => it.type === type);
    const far = new THREE.InstancedMesh(farTree(type), farMat, list.length);
    list.forEach((it, i) => { far.setMatrixAt(i, it.matrix); far.setColorAt(i, it.color); });
    far.computeBoundingSphere();
    far.receiveShadow = true;
    group.add(far);
  }
  const near = variants.map((row, type) => row.map((geo, v) => {
    const cap = items.filter((it) => it.type === type && it.v === v).length;
    const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, cap));
    mesh.count = 0;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    group.add(mesh);
    return mesh;
  }));
  const CELL = 100;
  const grid = new Map();
  for (const it of items) {
    const key = Math.floor(it.x / CELL) + ',' + Math.floor(it.z / CELL);
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key).push(it);
  }
  let cx = Infinity, cz = Infinity;
  return {
    update(focus) {
      if (!focus || Math.hypot(focus.x - cx, focus.z - cz) < 40) return;
      cx = focus.x;
      cz = focus.z;
      for (const row of near) for (const m of row) m.count = 0;
      const c = Math.ceil(NEAR_TREES / CELL);
      const ix = Math.floor(cx / CELL), iz = Math.floor(cz / CELL);
      for (let i = -c; i <= c; i++) {
        for (let j = -c; j <= c; j++) {
          for (const it of grid.get(ix + i + ',' + (iz + j)) || []) {
            if (Math.hypot(it.x - cx, it.z - cz) >= NEAR_TREES) continue;
            const m = near[it.type][it.v];
            m.setMatrixAt(m.count, it.matrix);
            m.setColorAt(m.count, it.color);
            m.count++;
          }
        }
      }
      for (const row of near) {
        for (const m of row) {
          m.instanceMatrix.needsUpdate = true;
          if (m.instanceColor) m.instanceColor.needsUpdate = true;
        }
      }
      nearCut.value.set(cx, cz, NEAR_TREES);
    },
  };
}

function poiMeshes(group, pois) {
  const stone = paintMaterial(new THREE.MeshStandardMaterial({ color: '#cfc8bb', roughness: 0.8 }));
  const water = new THREE.MeshStandardMaterial({ color: '#6cc4e8', roughness: 0.1, metalness: 0.1, emissive: '#1d5f80', emissiveIntensity: 0.4 });
  const spray = new THREE.MeshStandardMaterial({ color: '#d8f1ff', transparent: true, opacity: 0.55, roughness: 0.1, depthWrite: false });
  const bronze = paintMaterial(new THREE.MeshStandardMaterial({ color: '#8c6a3f', roughness: 0.35, metalness: 0.7 }));
  const wood = paintMaterial(new THREE.MeshStandardMaterial({ color: '#7b5a3c', roughness: 0.9 }));
  const totemColors = ['#7a2e22', '#1f2a2e', '#2f6f6a', '#d8c49a'].map((c) => paintMaterial(new THREE.MeshStandardMaterial({ color: c, roughness: 0.85 })));
  const add = (mesh, x, y, z) => {
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  const r = rng(5);
  for (const p of pois) {
    const named = p.n || '';
    if (p.t === 'fountain') {
      const rad = named === 'Martha Piper Fountain' ? 7.5 : named ? 4 : 2.6;
      add(new THREE.Mesh(new THREE.CylinderGeometry(rad, rad * 1.04, 0.6, 32), stone), p.x, GROUND + 0.3, p.z);
      add(new THREE.Mesh(new THREE.CylinderGeometry(rad * 0.9, rad * 0.9, 0.06, 32), water), p.x, GROUND + 0.58, p.z);
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.45, 1.1, 12), stone), p.x, GROUND + 0.9, p.z);
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.22, 1.2 + rad * 0.25, 10, 1, true), spray), p.x, GROUND + 2 + rad * 0.125, p.z);
    } else if (p.t === 'totem_pole') {
      const g = new THREE.Group();
      for (let i = 0; i < 6; i++) {
        const seg = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.35, 0.85), totemColors[i % 4]);
        seg.position.y = 0.68 + i * 1.38;
        seg.castShadow = true;
        g.add(seg);
      }
      const wings = new THREE.Mesh(new THREE.BoxGeometry(3, 0.25, 0.5), totemColors[0]);
      wings.position.y = 7.4;
      wings.castShadow = true;
      g.add(wings);
      g.rotation.y = r() * Math.PI;
      add(g, p.x, GROUND, p.z);
    } else if (p.t === 'attraction' && /upside/i.test(named)) {
      const g = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.35, 7, 8), wood);
      trunk.position.y = 3.5;
      g.add(trunk);
      for (let i = 0; i < 6; i++) {
        const root = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.22, 3, 6), wood);
        const a = (i / 6) * Math.PI * 2;
        root.position.set(Math.cos(a) * 1.1, 8, Math.sin(a) * 1.1);
        root.rotation.set(Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9);
        g.add(root);
      }
      g.traverse((o) => { o.castShadow = true; });
      add(g, p.x, GROUND, p.z);
    } else if (['sculpture', 'statue', 'installation', 'artwork'].includes(p.t)) {
      add(new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.8, 1.3), stone), p.x, GROUND + 0.4, p.z);
      const shape = p.t === 'statue'
        ? new THREE.CapsuleGeometry(0.35, 1.1, 4, 10)
        : new THREE.TorusKnotGeometry(0.55, 0.16, 64, 8, 2 + Math.floor(r() * 3), 3);
      add(new THREE.Mesh(shape, bronze), p.x, GROUND + 1.75, p.z).rotation.y = r() * Math.PI;
    }
  }
}

function waveNormals() {
  const S = 256;
  const data = new Uint8Array(S * S * 4);
  const waves = [[3, 1, 0.5, 0.3], [1, 4, 0.35, 1.7], [5, -2, 0.25, 2.9], [-2, 7, 0.15, 4.1], [9, 3, 0.1, 5.3], [4, 11, 0.07, 0.9], [-7, 5, 0.08, 3.3]];
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      let dx = 0, dy = 0;
      for (const [kx, ky, a, ph] of waves) {
        const c = Math.cos(Math.PI * 2 * ((kx * x + ky * y) / S) + ph) * a;
        dx += c * kx;
        dy += c * ky;
      }
      const n = new THREE.Vector3(-dx * 0.09, -dy * 0.09, 1).normalize();
      const i = (y * S + x) * 4;
      data[i] = (n.x * 0.5 + 0.5) * 255;
      data[i + 1] = (n.y * 0.5 + 0.5) * 255;
      data[i + 2] = (n.z * 0.5 + 0.5) * 255;
      data[i + 3] = 255;
    }
  }
  const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1400, 1400);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

const SHINGLES = ['#5b4a44', '#4f5459', '#6b5a4c', '#3f4a52', '#7a4f3e', '#56504a'].map((c) => new THREE.Color(c));

function pitchedRoof(B, b, r) {
  const o = obb(b.p);
  const area = Math.abs(signedArea(ringPoints(b.p)));
  if ((b.h && b.h.length) || area < 25 || area / (o.L * o.W) < 0.8) return false;
  const L = o.L + 0.8, Wd = o.W + 0.8, h = Math.min(o.W * 0.38, 4), y0 = b.H - 0.15, y1 = b.H + h;
  const inset = Math.min(L / 2 - 0.3, r() < 0.5 ? Wd * 0.45 : 0.01);
  const P = (s, t, y) => { const [x, z] = at(o, s, t); return [x, y, z]; };
  const A = P(-L / 2, -Wd / 2, y0), Bc = P(L / 2, -Wd / 2, y0), C = P(L / 2, Wd / 2, y0), D = P(-L / 2, Wd / 2, y0);
  const R1 = P(-L / 2 + inset, 0, y1), R2 = P(L / 2 - inset, 0, y1);
  const col = SHINGLES[Math.floor(r() * SHINGLES.length)];
  const face = (a, b2, c) => {
    const ux = b2[0] - a[0], uy = b2[1] - a[1], uz = b2[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const len = Math.hypot(...n) || 1;
    n = n.map((v) => v / len);
    if (n[1] < 0) n = n.map((v) => -v);
    B.tri(a, b2, c, n, col);
  };
  face(A, Bc, R2); face(A, R2, R1);
  face(C, D, R1); face(C, R1, R2);
  face(D, A, R1);
  face(Bc, C, R2);
  return true;
}

function addRoofUnits(B, b, r) {
  const ring = b.p;
  let minx = Infinity, minz = Infinity, maxx = -Infinity, maxz = -Infinity;
  for (let i = 0; i < ring.length; i += 2) {
    minx = Math.min(minx, ring[i]); maxx = Math.max(maxx, ring[i]);
    minz = Math.min(minz, ring[i + 1]); maxz = Math.max(maxz, ring[i + 1]);
  }
  const area = Math.abs(signedArea(ringPoints(ring)));
  const count = Math.min(6, Math.floor(area / 500));
  for (let n = 0, tries = 0; n < count && tries < 30; tries++) {
    const w = 2 + r() * 4, d = 1.6 + r() * 3, h = 1 + r() * 1.8, a = r() * Math.PI;
    const cx = minx + r() * (maxx - minx), cz = minz + r() * (maxz - minz);
    const c = Math.cos(a), s = Math.sin(a);
    const pts = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([x, z]) => [cx + x * c - z * s, cz + x * s + z * c]);
    if (!pts.every(([x, z]) => pointInRing(ring, x, z)) || (b.h || []).some((hole) => pts.some(([x, z]) => pointInRing(hole, x, z)))) continue;
    const col = UNIT_COLORS[Math.floor(r() * UNIT_COLORS.length)];
    const y0 = b.H, y1 = b.H + h;
    for (let i = 0; i < 4; i++) {
      const p = pts[i], q = pts[(i + 1) % 4], dx = q[0] - p[0], dz = q[1] - p[1], len = Math.hypot(dx, dz);
      const nrm = [dz / len, 0, -dx / len];
      B.tri([p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], nrm, col);
      B.tri([p[0], y0, p[1]], [q[0], y1, q[1]], [p[0], y1, p[1]], nrm, col);
    }
    B.tri([pts[0][0], y1, pts[0][1]], [pts[1][0], y1, pts[1][1]], [pts[2][0], y1, pts[2][1]], UP, col);
    B.tri([pts[0][0], y1, pts[0][1]], [pts[2][0], y1, pts[2][1]], [pts[3][0], y1, pts[3][1]], UP, col);
    n++;
  }
}

function addShore(group, land) {
  const pts = ringPoints(land.p);
  if (signedArea(pts) < 0) pts.reverse();
  const OUT = 24;
  const n = pts.length;
  const xs = pts.map((p) => p.x), zs = pts.map((p) => p.y);
  const edge = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  const onEdge = (a, b) => (a.x === b.x && (a.x === edge[0] || a.x === edge[1])) || (a.y === b.y && (a.y === edge[2] || a.y === edge[3]));
  const segN = pts.map((a, i) => {
    const b = pts[(i + 1) % n], len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return new THREE.Vector2((b.y - a.y) / len, -(b.x - a.x) / len);
  });
  const pos = [], uv = [], index = [];
  let dist = 0;
  for (let i = 0; i < n; i++) {
    const p = pts[i], m = segN[(i + n - 1) % n].clone().add(segN[i]).normalize();
    const s = OUT / Math.max(0.5, m.dot(segN[i]));
    pos.push(p.x, 0, p.y, p.x + m.x * s, 0, p.y + m.y * s);
    uv.push(dist, 0, dist, 1);
    dist += pts[(i + 1) % n].distanceTo(p);
  }
  for (let i = 0; i < n; i++) {
    if (onEdge(pts[i], pts[(i + 1) % n])) continue;
    const a = i * 2, b = ((i + 1) % n) * 2;
    index.push(a, b, b + 1, a, b + 1, a + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(index);
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
    uTime: { value: 0 },
    uShallow: { value: new THREE.Color('#79b9bb') },
    uFoam: { value: new THREE.Color('#f2f6f4') },
    uLight: { value: 1 },
  }]);
  const mat = new THREE.ShaderMaterial({
    uniforms,
    fog: true,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: [
      '#include <common>',
      '#include <fog_pars_vertex>',
      '#include <logdepthbuf_pars_vertex>',
      'varying vec2 vUv;',
      'void main() {',
      '  vUv = uv;',
      '  vec4 mvPosition = modelViewMatrix * vec4( position, 1.0 );',
      '  gl_Position = projectionMatrix * mvPosition;',
      '  #include <logdepthbuf_vertex>',
      '  #include <fog_vertex>',
      '}',
    ].join('\n'),
    fragmentShader: [
      '#include <common>',
      '#include <fog_pars_fragment>',
      '#include <logdepthbuf_pars_fragment>',
      'uniform float uTime; uniform vec3 uShallow; uniform vec3 uFoam; uniform float uLight;',
      'varying vec2 vUv;',
      'void main() {',
      '  #include <logdepthbuf_fragment>',
      '  float v = vUv.y;',
      '  float wob = sin( vUv.x * 0.35 + uTime * 0.9 ) * 0.5 + sin( vUv.x * 1.3 - uTime * 1.7 ) * 0.25;',
      '  float surge = 0.5 + 0.5 * sin( uTime * 0.8 + vUv.x * 0.05 );',
      '  float foam = smoothstep( 0.1 + 0.05 * surge + wob * 0.03, 0.0, v );',
      '  float lace = smoothstep( 0.03, 0.0, abs( v - ( 0.14 + 0.06 * surge + wob * 0.04 ) ) ) * 0.6;',
      '  float shallow = pow( 1.0 - v, 1.6 ) * 0.42;',
      '  vec3 c = mix( uShallow, uFoam, saturate( ( foam + lace ) * 1.5 ) ) * uLight;',
      '  gl_FragColor = vec4( c, saturate( shallow + foam * 0.85 + lace ) );',
      '  #include <tonemapping_fragment>',
      '  #include <colorspace_fragment>',
      '  #include <fog_fragment>',
      '}',
    ].join('\n'),
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = WATER_LEVEL + 0.04;
  mesh.renderOrder = 1;
  group.add(mesh);
  return uniforms;
}

export function buildWorld(data, renderer) {
  const group = new THREE.Group();
  const aniso = renderer.capabilities.getMaxAnisotropy();

  const ocean = new THREE.Mesh(
    new THREE.PlaneGeometry(40000, 40000),
    new THREE.MeshStandardMaterial({ color: '#4a7f98', roughness: 0.28, metalness: 0, normalMap: waveNormals(), normalScale: new THREE.Vector2(0.6, 0.6) }),
  );
  const waves = ocean.material.normalMap;
  ocean.material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize( mix( normal, nonPerturbedNormal, smoothstep( 25.0, 220.0, length( vViewPosition ) ) ) );');
  };
  const foam = addShore(group, data.land);
  ocean.rotation.x = -Math.PI / 2;
  ocean.position.y = WATER_LEVEL;
  ocean.receiveShadow = true;
  group.add(ocean);

  const G = new Builder();
  fillPolygon(G, data.land.p, data.land.h, 0, new THREE.Color(LAND_COLOR));
  const cliff = new THREE.Color('#b8a47d');
  const shore = ringPoints(data.land.p);
  if (signedArea(shore) < 0) shore.reverse();
  for (let i = 0; i < shore.length; i++) {
    const a = shore[i], b = shore[(i + 1) % shore.length];
    const dx = b.x - a.x, dz = b.y - a.y, len = Math.hypot(dx, dz) || 1;
    const n = [dz / len, 0, -dx / len];
    G.tri([a.x, 0, a.y], [b.x, 0, b.y], [b.x, -6, b.y], n, cliff);
    G.tri([a.x, 0, a.y], [b.x, -6, b.y], [a.x, -6, a.y], n, cliff);
  }
  const areaColors = Object.fromEntries(Object.entries(AREA_STYLE).map(([k, v]) => [k, new THREE.Color(v.color)]));
  for (const a of data.areas) fillPolygon(G, a.p, a.h, AREA_STYLE[a.t].y, areaColors[a.t]);
  const roadColors = Object.fromEntries(Object.entries(ROAD_STYLE).map(([k, v]) => [k, new THREE.Color(v.color)]));
  for (const road of data.roads) ribbon(G, road.p, road.w, ROAD_STYLE[road.t].y, roadColors[road.t]);
  const ground = new THREE.Mesh(G.geometry(), paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), { ground: true }));
  ground.receiveShadow = true;
  group.add(ground);

  const W = Object.fromEntries(STYLES.map((s) => [s, new Builder(true)]));
  const R = new Builder();
  const labels = [];
  const prism = ({ outer, holes = [], m = 0, H, style = 'standard', wall, roof, plain = false, crenel = false, seed = 1 }) => {
    const r = rng(seed);
    const B = W[style === 'house' ? 'standard' : style];
    const rings = [ringPoints(outer), ...holes.map(ringPoints)];
    rings.forEach((pts, i) => {
      if ((i === 0) === (signedArea(pts) < 0)) pts.reverse();
    });
    const vOff = Math.floor(r() * 8) * 3.5;
    const quad = (p, q, y0, y1, n, u0, u1, v0, v1) => {
      B.tri([p.x, y0, p.y], [q.x, y0, q.y], [q.x, y1, q.y], n, wall, [u0, v0], [u1, v0], [u1, v1]);
      B.tri([p.x, y0, p.y], [q.x, y1, q.y], [p.x, y1, p.y], n, wall, [u0, v0], [u1, v1], [u0, v1]);
    };
    rings.forEach((pts, ri) => {
      let dist = r() * TILE_U;
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i], q = pts[(i + 1) % pts.length];
        const dx = q.x - p.x, dz = q.y - p.y, len = Math.hypot(dx, dz);
        if (len < 0.01) continue;
        const n = [dz / len, 0, -dx / len];
        if (plain) quad(p, q, m, H, n, 0.002, 0.002, 0.002, 0.002);
        else quad(p, q, m, H, n, dist / TILE_U, (dist + len) / TILE_U, (m + vOff) / TILE_V, (H + vOff) / TILE_V);
        dist += len;
        if (!crenel || ri > 0) continue;
        quad(p, q, H, H + 0.9, n, 0.002, 0.002, 0.002, 0.002);
        const count = Math.max(1, Math.floor(len / 1.6));
        const step = len / count;
        for (let k = 0; k < count; k++) {
          const t0 = (k * step + step * 0.25) / len, t1 = (k * step + step * 0.75) / len;
          const a = new THREE.Vector2(p.x + dx * t0, p.y + dz * t0), b = new THREE.Vector2(p.x + dx * t1, p.y + dz * t1);
          quad(a, b, H + 0.9, H + 1.7, n, 0.002, 0.002, 0.002, 0.002);
        }
      }
    });
    fillPolygon(R, outer, holes, H, roof);
    if (m > 0.3) fillPolygon(R, outer, holes, m, roof, DOWN);
  };
  const special = addLandmarks.prepare(data);
  for (const b of data.buildings) {
    const r = rng(b.id * 7919 + 13);
    const kind = b.k || 'yes';
    const style = special.style(b) || styleFor(b, r);
    const palette = STYLE_COLORS[style];
    const wall = new THREE.Color(kind === 'greenhouse' ? '#d4e6e2' : palette[Math.floor(r() * palette.length)]);
    const roof = new THREE.Color(style === 'gothic' ? '#6f6a63' : ROOF_COLORS[Math.floor(r() * ROOF_COLORS.length)]);
    const m = b.m || 0;
    if (!special.skip(b)) {
      prism({
        outer: b.p, holes: b.h || [], m, H: b.H, style, wall, roof, seed: b.id * 31 + 7,
        plain: m > 0.5 || kind === 'roof' || kind === 'bridge' || b.H < 3,
        crenel: style === 'gothic',
      });
      const small = b.H <= 8 && Math.abs(signedArea(ringPoints(b.p))) < 450 && !b.st && m < 0.5;
      const pitched = (style === 'house' || (small && style === 'standard')) && pitchedRoof(R, b, r);
      if (!pitched && b.H > 6 && !b.st && (style === 'standard' || style === 'modern' || style === 'glass')) addRoofUnits(R, b, r);
    }
    if (b.n) {
      const [x, z] = centroid(b.p);
      labels.push({ name: b.n, x, y: special.labelHeight(b) + 2.5, z, size: Math.abs(signedArea(ringPoints(b.p))), H: b.H });
    }
  }
  const landmarks = addLandmarks({ data, group, paint: paintMaterial });
  const wallMats = STYLES.map((s) => {
    const { map, lit } = facadeTextures(s, aniso);
    const mat = paintMaterial(new THREE.MeshStandardMaterial({
      vertexColors: true, map, emissiveMap: lit, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0,
      roughness: s === 'glass' ? 0.35 : 0.82, metalness: s === 'glass' ? 0.25 : 0,
    }));
    const mesh = new THREE.Mesh(W[s].geometry(), mat);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    return mat;
  });
  const roofs = new THREE.Mesh(R.geometry(), paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 })));
  roofs.castShadow = roofs.receiveShadow = true;
  group.add(roofs);

  labels.sort((a, b) => b.size - a.size);
  const kept = [];
  for (const l of labels) {
    if (kept.some((k) => k.name === l.name && Math.hypot(k.x - l.x, k.z - l.z) < 120)) continue;
    kept.push(l);
  }

  const forest = addTrees(group, data.trees);
  const grass = addGrass(data, group);
  const lamps = addLamps(data, group, paintMaterial);
  const crowd = addCrowd(data, group, paintMaterial, GROUND - 0.08);
  poiMeshes(group, data.pois.filter((p) => !LANDMARK_POIS.has(p.t) && !LANDMARK_POIS.has(p.n)));

  const namedAreas = data.areas
    .filter((a) => a.n)
    .map((a) => {
      let minx = Infinity, minz = Infinity, maxx = -Infinity, maxz = -Infinity;
      for (let i = 0; i < a.p.length; i += 2) {
        minx = Math.min(minx, a.p[i]); maxx = Math.max(maxx, a.p[i]);
        minz = Math.min(minz, a.p[i + 1]); maxz = Math.max(maxz, a.p[i + 1]);
      }
      return { name: a.n, kind: a.t, rings: [a.p, ...(a.h || [])], minx, minz, maxx, maxz, size: (maxx - minx) * (maxz - minz) };
    })
    .sort((a, b) => a.size - b.size);

  return {
    group,
    labels: kept,
    namedAreas,
    namedRoads: data.roads.filter((r) => r.n),
    update(dt, time, hour, focus, weather) {
      landmarks.update(dt, time, hour);
      crowd.update(dt, focus, weather);
      grass.update(focus);
      forest.update(focus);
      waves.offset.set(time * 0.012, time * 0.007);
      foam.uTime.value = time;
    },
    setWindowGlow(v) {
      for (const m of wallMats) m.emissiveIntensity = v;
      landmarks.setGlow(v);
      lamps.setGlow(v);
      foam.uLight.value = 1 - v * 0.75;
    },
  };
}
