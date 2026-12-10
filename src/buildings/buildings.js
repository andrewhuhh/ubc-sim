import * as THREE from 'three';
import { paintMaterial } from '../render/paint.js';
import { GLASS, GLASS_GLSL, glassEmission } from '../render/glass.js';
import { obb, at } from '../landmarks/landmarks.js';
import { pointInRing } from '../world/physics.js';
import { isClear } from '../world/clear.js';
import { Acc, rng, toRing, signedArea, offsetRing, insetRing, fillRing, band, innerWall, box, geometryFrom, normalOf, UP, DOWN, WALL_ATTRS, TRIM_ATTRS, SHINGLE_ATTRS, SOLIDS, solidRing, roofParts, DECK, isDeck, decks, byEdges } from './buildkit.js';
import { colliders, ARCH, MESH, BRUSH } from '../world/colliders.js';
import { tag } from '../world/props.js';
import { TriBVH } from '../render/raymesh.js';
import { NearPool } from './nearpool.js';
import { NEAR_CAP } from './nearcap.js';
import { facadeMaterial, shingleMaterial, withCut, GLOW, FACADE_STYLES, FLAG } from './facade.js';
import { materialFor, skinFlag, skinnedMaterial } from './materials.js';
import { buildHouse, flatHouse, houseRoof, gableRoof, hipRoof, gableFaces, hipFaces, facadeWalls } from './houses.js';
import { heightAt, baseOf, GROUND, PLINTH as FOOTING } from '../world/terrain.js';
import { planStorefronts } from './storefronts.js';
import { paintedDoors } from './doors.js';
import { addEmitter } from '../render/emitters.js';
import { tiled } from '../render/far.js';
import { randomCard, leafMaterial, LEAF_UV, SOLID_UV } from '../world/trees.js';
import { uploadOnce } from '../render/canvasart.js';
import { BOOT } from '../core/quality.js';
import { until, takeTurn } from '../core/framebudget.js';

const TILE_U = 3.4 * 8;
const TILE_V = 3.5 * 8;
const CELL = 100;
const NEAR = 2;
/** Near-cell streaming budget per frame after the first window: main-thread time (within core/framebudget.js) and bytes written to the pools. */
const BUDGET_MS = 1;
const UPLOAD_BYTES = 256 * 1024;
const SLICE = 3 * 4096;
const STYLE_COLORS = {
  standard: ['#d9d5cc', '#cbc6bb', '#e4e1d9', '#cdbfa6', '#b9b2a6', '#c4bdb0', '#9c624f'],
  house: ['#e9dfcc', '#c9d3d6', '#d9c2a3', '#b9c4b0', '#e2d0c0', '#a7b3bd', '#f0ece3', '#7d8f9e', '#58665c', '#94503f', '#4a4e54', '#d8c9a8', '#9fae9a', '#c7b08a'],
  modern: ['#eeece6', '#e2dfd8', '#d6d3cb', '#e8e4da'],
  glass: ['#ffffff', '#f1f4f4', '#e6ecec'],
  gothic: ['#ffffff', '#f3f1ec', '#e9e6e0'],
  timber: ['#ffffff', '#f4efe6'],
};
const NEAR_COLORS = { gothic: '#b9b5ad', timber: '#b88a57', glass: '#dfe3e4' };
const ROOF_COLORS = ['#a3a39e', '#959898', '#aca79c', '#888d8c', '#97a185', '#b2aea4'];
const UNIT_COLORS = ['#c4c4be', '#a9adae', '#d0cdc4', '#8f9496'].map((c) => new THREE.Color(c));
const SHINGLES = ['#7d6b5e', '#6f7478', '#8b6552', '#62707a', '#867f74', '#6a7466', '#93806c'].map((c) => new THREE.Color(c));
const STYLES = ['standard', 'modern', 'glass', 'gothic', 'timber'];
const VANIER = /^(Robson|Kootenay|Tweedsmuir|Sherwood Lett|Okanagan|Hamber|Margaret MacKenzie|Dorothy Mawdsley|Phyllis Ross|Cariboo|Mackenzie|Korea|Tec De Monterrey) House|Place Vanier|Shrum Commons/i;
const NAME_COLORS = [[VANIER, '#9c624f'], [/Buchanan/i, '#d7d6d0']];
const SHRUBS = ['#4f7a3c', '#5a8442', '#46703a', '#628a46', '#557c40'].map((c) => new THREE.Color(c));
const HEDGE = new THREE.Color('#5d8845');
const LEAF_ATTRS = { position: 3, normal: 3, color: 3, uv: 2, aWind: 3 };
const RAIL_ATTRS = { position: 3, normal: 3, color: 3, uv: 2 };
const SKINNED_TRIM = { ...TRIM_ATTRS, aSkin: 1 };
const STYLE_RULES = [
  [/^Chemistry Building$|Vancouver School of Economics|^Iona|St\.? Andrew|Anglican|Theolog/i, 'gothic'],
  [/Brock Commons/i, 'timber'],
  [VANIER, 'standard'],
  [/Koerner Library|Irving K\. Barber|Henry Angus|AMS Nest|Beaty Biodiversity|Earth Sciences|Alumni Centre|Pharmaceutical|Interactive Research|Life Sciences|Michael Smith Lab|Chan Centre|Orchard Commons|Ponderosa|Biomedical|Engineering Student|Life Building/i, 'glass'],
  [/Buchanan|War Memorial|Brock Hall|Museum of Anthropology|Student Recreation|Hebb|Hennings|Geography|Mathematics|Scarfe|Frederic Wood|Lasserre|Sedgewick|Forest Sciences|MacMillan|Woodward|Wesbrook Building/i, 'modern'],
];
const MATERIAL_STYLES = { glass: 'glass', concrete: 'modern', wood: 'timber', timber_framing: 'timber', stone: 'gothic', brick: 'standard', plaster: 'standard' };
const PITCHED = new Set(['gabled', 'hipped', 'pyramidal', 'half-hipped', 'gambrel', 'mansard', 'saltbox']);
const SHEDS = new Set(['garage', 'garages', 'shed', 'carport', 'hut']);
const RESIDENTIAL = new Set(['apartments', 'dormitory', 'residential', 'hotel', 'house', 'detached', 'terrace', 'semidetached_house']);
const PLINTH = {
  standard: ['#8d8a83', 0.6, 0.1],
  modern: ['#b8b4ab', 0.35, 0.06],
  glass: ['#3d4448', 0.3, 0.05],
  gothic: ['#8a867f', 1.1, 0.16],
  timber: ['#5a5650', 0.5, 0.08],
};
const FRAME = { standard: '#ebe7dd', modern: '#cfcbc2', glass: '#3a3f44', gothic: '#d8d3c8', timber: '#3a3633' };
const DOOR_GLASS = new THREE.Color('#26313a');
const STEP = new THREE.Color('#bdb9b0');
const STEEL = new THREE.Color('#7d8084');
/** A shopfront's sign band and awnings hang this far above the base; they are left off an edge where the ground rises into them. */
const HEADROOM = 3.5;
const WHITE = new THREE.Color('#ffffff');
const AWNINGS = ['#8c2f2a', '#2f5d4a', '#23405f', '#b5822a', '#4a4a4a', '#7a3b5c', '#2d6f73'].map((c) => new THREE.Color(c));
const BANDS = ['#2b2f33', '#e8e4da', '#3b2f2a', '#1f3a52', '#5b1f1f', '#d9d2c3'].map((c) => new THREE.Color(c));


function styleFor(b, r, home) {
  if (isDeck(b)) return 'standard';
  if (b.n) for (const [re, s] of STYLE_RULES) if (re.test(b.n)) return s;
  if (home) return 'house';
  if (b.mt && MATERIAL_STYLES[b.mt]) return MATERIAL_STYLES[b.mt];
  const kind = b.k || 'yes';
  if (['house', 'detached', 'terrace', 'semidetached_house'].includes(kind) || (kind === 'residential' && b.H < 12)) return 'house';
  if (b.H < 5 || ['shed', 'garage', 'hut', 'greenhouse', 'roof', 'service'].includes(kind)) return 'standard';
  const x = r();
  if (['apartments', 'dormitory', 'residential'].includes(kind)) return x < 0.3 ? 'modern' : 'standard';
  return x < 0.28 ? 'glass' : x < 0.55 ? 'modern' : 'standard';
}

function zoneTest(zones) {
  const boxes = (zones || []).map((p) => {
    let minx = Infinity, minz = Infinity, maxx = -Infinity, maxz = -Infinity;
    for (let i = 0; i < p.length; i += 2) {
      minx = Math.min(minx, p[i]); maxx = Math.max(maxx, p[i]);
      minz = Math.min(minz, p[i + 1]); maxz = Math.max(maxz, p[i + 1]);
    }
    return { p, minx, minz, maxx, maxz };
  });
  return (x, z) => boxes.some((e) => x >= e.minx && x <= e.maxx && z >= e.minz && z <= e.maxz && pointInRing(e.p, x, z));
}

function osmColor(v) {
  if (!v) return null;
  const c = new THREE.Color();
  try { c.setStyle(v.replace(/_/g, '')); } catch { return null; }
  return c;
}

function facadeTextures(style) {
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
  return { map: baseCv, lit: litCv };
}


const FAR_FACADE_VERT = 'attribute float aStyle;\nflat varying float vFarStyle;\nvarying vec2 vFarUv;';
const FAR_FACADE_FRAG = 'uniform sampler2DArray uFacade;\nuniform sampler2DArray uFacadeLit;\nflat varying float vFarStyle;\nvarying vec2 vFarUv;';

/**
 * One material for the whole far shell: every facade style is a layer of a texture array picked by the vertex's
 * `aStyle` (its index in STYLES; the last layer is plain white for roofs), so a tile of the shell is a single draw.
 */
function farFacadeMaterial(maps, lits, aniso) {
  const S = BOOT.lite ? maps[0].width / 2 : maps[0].width, n = maps.length + 1, row = S * 4, glass = STYLES.indexOf('glass') + '.0', roof = maps.length + '.0';
  const pack = (canvases, blank) => {
    const data = new Uint8Array(S * S * 4 * n).fill(blank);
    canvases.forEach((cv, i) => {
      let from = cv;
      if (cv.width !== S) {
        from = Object.assign(document.createElement('canvas'), { width: S, height: S });
        from.getContext('2d').drawImage(cv, 0, 0, S, S);
      }
      const px = from.getContext('2d').getImageData(0, 0, S, S).data;
      if (from !== cv) from.width = from.height = 0;
      for (let y = 0; y < S; y++) data.set(px.subarray((S - 1 - y) * row, (S - y) * row), (i * S + y) * row);
    });
    const t = uploadOnce(new THREE.DataArrayTexture(data, S, S, n));
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = aniso;
    t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  };
  const uFacade = { value: pack(maps, 255) }, uFacadeLit = { value: pack(lits, 0) };
  const mat = paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0, roughness: 0.82 }), { far: true });
  const paint = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    paint(shader, renderer);
    Object.assign(shader.uniforms, { uFacade, uFacadeLit }, GLASS);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + FAR_FACADE_VERT)
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvFarStyle = aStyle;\nvFarUv = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FAR_FACADE_FRAG)
      .replace('void main() {', GLASS_GLSL + '\nvoid main() {')
      .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor *= texture( uFacade, vec3( vFarUv, vFarStyle ) );')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nif ( vFarStyle == ' + glass + ' ) roughnessFactor = 0.35;\nif ( vFarStyle == ' + roof + ' ) roughnessFactor = 0.9;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nif ( vFarStyle == ' + glass + ' ) metalnessFactor = 0.1;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= texture( uFacadeLit, vec3( vFarUv, vFarStyle ) ).rgb;\n' + glassEmission(0.4, 'vFarStyle == ' + glass));
  };
  return mat;
}
function farPrism(W, R, { outer, holes, m, H, style, wall, roof, plain, crenel, seed }) {
  const r = rng(seed);
  const B = W[style === 'house' ? 'standard' : style];
  const rings = [toRing(outer, true), ...holes.map((h) => toRing(h, false))];
  const vOff = Math.floor(r() * 8) * 3.5;
  const m0 = m > 0 ? m : -FOOTING;
  const quad = (p, q, y0, y1, n, u0, u1, v0, v1) => {
    B.quad([p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]], n, wall, [u0, v0, ...B.ex], [u1, v0, ...B.ex], [u1, v1, ...B.ex], [u0, v1, ...B.ex]);
  };
  rings.forEach((pts, ri) => {
    let dist = r() * TILE_U;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], q = pts[(i + 1) % pts.length];
      const dx = q[0] - p[0], dz = q[1] - p[1], len = Math.hypot(dx, dz);
      if (len < 0.01) continue;
      const n = [dz / len, 0, -dx / len];
      if (plain) quad(p, q, m0, H, n, 0.002, 0.002, 0.002, 0.002);
      else quad(p, q, m0, H, n, dist / TILE_U, (dist + len) / TILE_U, (m0 + vOff) / TILE_V, (H + vOff) / TILE_V);
      dist += len;
      if (!crenel || ri > 0) continue;
      quad(p, q, H, H + 0.9, n, 0.002, 0.002, 0.002, 0.002);
      const count = Math.max(1, Math.floor(len / 1.6));
      const step = len / count;
      for (let k = 0; k < count; k++) {
        const t0 = (k * step + step * 0.25) / len, t1 = (k * step + step * 0.75) / len;
        quad([p[0] + dx * t0, p[1] + dz * t0], [p[0] + dx * t1, p[1] + dz * t1], H + 0.9, H + 1.7, n, 0.002, 0.002, 0.002, 0.002);
      }
    }
  });
  fillRing(R, rings[0], rings.slice(1), H, roof);
  if (m > 0.3) fillRing(R, rings[0], rings.slice(1), m, roof, DOWN);
}

function farPitched(R, b, r) {
  const o = obb(b.p);
  const area = Math.abs(signedArea(toRing(b.p)));
  if ((b.h && b.h.length) || area < 25 || area / (o.L * o.W) < 0.8) return null;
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
    R.tri(a, b2, c, n, col);
  };
  face(A, Bc, R2); face(A, R2, R1);
  face(C, D, R1); face(C, R1, R2);
  face(D, A, R1);
  face(Bc, C, R2);
  return { col, hip: inset > 0.1 };
}

function roofUnits(acc, ring, holes, H, r, count, colors, skipInside) {
  let minx = Infinity, minz = Infinity, maxx = -Infinity, maxz = -Infinity;
  for (const [x, z] of ring) {
    minx = Math.min(minx, x); maxx = Math.max(maxx, x);
    minz = Math.min(minz, z); maxz = Math.max(maxz, z);
  }
  const flat = ring.flat();
  const hs = holes.map((h) => h.flat());
  const placed = [];
  for (let n = 0, tries = 0; n < count && tries < 30; tries++) {
    const w = 2 + r() * 4, d = 1.6 + r() * 3, h = 1 + r() * 1.8, a = r() * Math.PI;
    const cx = minx + r() * (maxx - minx), cz = minz + r() * (maxz - minz);
    const c = Math.cos(a), s = Math.sin(a);
    const pts = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([x, z]) => [cx + x * c - z * s, cz + x * s + z * c]);
    if (!pts.every(([x, z]) => pointInRing(flat, x, z)) || hs.some((hole) => pts.some(([x, z]) => pointInRing(hole, x, z)))) continue;
    if (skipInside && pts.some(([x, z]) => skipInside(x, z))) continue;
    const col = UNIT_COLORS[Math.floor(r() * UNIT_COLORS.length)];
    placed.push({ cx, cz, w, d, h, a, col });
    if (colors) {
      box(acc, cx, cz, c, s, H, H + h, w / 2, d / 2, col, colors(col));
      box(acc, cx, cz, c, s, H + h, H + h + 0.08, w / 2 - 0.3, d / 2 - 0.3, colors(col).clone().multiplyScalar(0.6));
    } else {
      const y0 = H, y1 = H + h;
      for (let i = 0; i < 4; i++) {
        const p = pts[i], q = pts[(i + 1) % 4], dx = q[0] - p[0], dz = q[1] - p[1], len = Math.hypot(dx, dz);
        acc.quad([p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]], [dz / len, 0, -dx / len], col);
      }
      acc.quad([pts[0][0], y1, pts[0][1]], [pts[1][0], y1, pts[1][1]], [pts[2][0], y1, pts[2][1]], [pts[3][0], y1, pts[3][1]], UP, col);
    }
    n++;
  }
  return placed;
}

function makeContext(data) {
  const G = 50;
  const roads = new Map();
  const put = (map, ix, iz, v) => {
    const k = ix + ',' + iz;
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(v);
  };
  for (const rd of data.roads) {
    for (let i = 0; i + 3 < rd.p.length; i += 2) {
      const seg = [rd.p[i], rd.p[i + 1], rd.p[i + 2], rd.p[i + 3], rd.w / 2];
      put(roads, Math.floor((seg[0] + seg[2]) / 2 / G), Math.floor((seg[1] + seg[3]) / 2 / G), seg);
    }
  }
  const blds = new Map();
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
  const near = (x, z, edge) => {
    let best = 80;
    const ix = Math.floor(x / G), iz = Math.floor(z / G);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      for (const [ax, az, bx, bz, hw] of roads.get(ix + i + ',' + (iz + j)) || []) {
        const dx = bx - ax, dz = bz - az;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
        best = Math.min(best, Math.hypot(x - ax - t * dx, z - az - t * dz) - (edge ? hw : 0));
      }
    }
    return best;
  };
  return {
    roadDist: (x, z) => near(x, z, false),
    roadEdge: (x, z) => near(x, z, true),
    inside(x, z) {
      for (const e of blds.get(Math.floor(x / G) + ',' + Math.floor(z / G)) || []) {
        if (x < e.minx || x > e.maxx || z < e.minz || z > e.maxz) continue;
        if (pointInRing(e.b.p, x, z)) return true;
      }
      return false;
    },
  };
}

function* parapet(out, W, ring, y0, ph, F, inside, capCol, capOut) {
  solidRing(ring, 0, 0.28, y0, y0 + ph + 0.1);
  const plain = { ...F, plain: true };
  yield* byEdges(ring.length, (a, z) => facadeWalls(W, ring, y0, y0 + ph, plain, a, z));
  const inner = offsetRing(ring, -0.28);
  yield;
  yield* byEdges(inner.length, (a, z) => innerWall(out.trim, inner, y0, y0 + ph, inside, a, z));
  yield;
  const cap = offsetRing(ring, capOut);
  yield* byEdges(inner.length, (a, z) => band(out.trim, inner, cap, y0 + ph, y0 + ph + 0.1, capCol, capCol, true, a, z));
}

function edgeFrame(p, q) {
  const dx = q[0] - p[0], dz = q[1] - p[1], len = Math.hypot(dx, dz);
  return { len, ux: dx / len, uz: dz / len, nx: dz / len, nz: -dx / len };
}

/** A painted door on edge e at u; size { w, h, leaves } is the door the interior opens there (a mullion between leaves). */
function entrance(T, p, e, u, style, plinthOut, wall, gy = 0, size = null) {
  const B = (x, z, ux, uz, y0, y1, ...rest) => box(T, x, z, ux, uz, y0 + gy, y1 + gy, ...rest);
  const gothic = style === 'gothic';
  const dw = size?.w ?? (gothic ? 2.0 : 2.4), dh = size?.h ?? (gothic ? 3.0 : 2.7), leaves = size ? size.leaves || Math.max(1, Math.round(dw / 1.1)) : 2;
  const frame = style === 'modern' ? wall.clone().multiplyScalar(0.92) : gothic ? wall.clone().multiplyScalar(1.12) : new THREE.Color(FRAME[style]);
  const X = (s, d) => [p[0] + e.ux * (u + s) + e.nx * d, p[1] + e.uz * (u + s) + e.nz * d];
  const fd = plinthOut + 0.26;
  for (const sg of [-1, 1]) {
    const [x, z] = X(sg * (dw / 2 + 0.15), fd / 2);
    B(x, z, e.ux, e.uz, 0, dh + 0.32, 0.15, fd / 2, frame);
  }
  let [x, z] = X(0, fd / 2);
  B(x, z, e.ux, e.uz, dh, dh + 0.32, dw / 2 + 0.3, fd / 2, frame);
  [x, z] = X(0, plinthOut + 0.05);
  B(x, z, e.ux, e.uz, 0, dh, dw / 2, 0.04, DOOR_GLASS);
  for (let k = 1; k < leaves; k++) {
    [x, z] = X(-dw / 2 + (k * dw) / leaves, plinthOut + 0.09);
    B(x, z, e.ux, e.uz, 0, dh, 0.035, 0.03, frame);
  }
  [x, z] = X(0, plinthOut + 0.09);
  B(x, z, e.ux, e.uz, dh - 0.55, dh - 0.48, dw / 2, 0.03, frame);
  [x, z] = X(0, fd + 0.45);
  B(x, z, e.ux, e.uz, -FOOTING, 0.22, dw / 2 + 0.5, 0.45, STEP);
  if (gothic) {
    const y0 = dh + 0.32 + gy, w = dw / 2 + 0.3, rise = w * 0.9;
    const A = X(-w, fd), B = X(w, fd), C = X(0, fd), A0 = X(-w, 0), B0 = X(w, 0), C0 = X(0, 0);
    T.tri([A[0], y0, A[1]], [B[0], y0, B[1]], [C[0], y0 + rise, C[1]], [e.nx, 0, e.nz], frame);
    const left = [[A[0], y0, A[1]], [C[0], y0 + rise, C[1]], [C0[0], y0 + rise, C0[1]], [A0[0], y0, A0[1]]];
    const right = [[C[0], y0 + rise, C[1]], [B[0], y0, B[1]], [B0[0], y0, B0[1]], [C0[0], y0 + rise, C0[1]]];
    for (const q of [left, right]) {
      const ax = q[1][0] - q[0][0], ay = q[1][1] - q[0][1], az = q[1][2] - q[0][2];
      const bx = q[3][0] - q[0][0], by = q[3][1] - q[0][1], bz = q[3][2] - q[0][2];
      let n = [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
      const l = Math.hypot(...n) || 1;
      n = n.map((v) => v / l);
      if (n[1] < 0) n = n.map((v) => -v);
      T.quad(q[0], q[1], q[2], q[3], n, frame.clone().multiplyScalar(0.9));
    }
  } else {
    [x, z] = X(0, 0.85);
    B(x, z, e.ux, e.uz, dh + 0.5, dh + 0.7, dw / 2 + 0.9, 0.85, frame, new THREE.Color('#8e8f8c'));
  }
}

/** Where door d ({ x, z, nx, nz, w }) stands on the ring: the nearest edge facing its way, { i, u, size }, or null. */
function onEdge(ring, d) {
  let best = null;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i], e = edgeFrame(p, ring[(i + 1) % ring.length]);
    if (e.len < d.w + 0.4 || e.nx * d.nx + e.nz * d.nz < 0.7) continue;
    const u = Math.max(d.w / 2 + 0.2, Math.min(e.len - d.w / 2 - 0.2, (d.x - p[0]) * e.ux + (d.z - p[1]) * e.uz));
    const dist = Math.hypot(p[0] + e.ux * u - d.x, p[1] + e.uz * u - d.z);
    if (dist < 3 && (!best || dist < best.dist)) best = { i, u, dist, size: d };
  }
  return best;
}

function pickEntrances(ring, ctx, perimeter, base) {
  const want = 1 + (perimeter > 150 ? 1 : 0) + (perimeter > 320 ? 1 : 0);
  const cands = [];
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i], q = ring[(i + 1) % ring.length];
    const e = edgeFrame(p, q);
    if (e.len < 4.5) continue;
    const mx = (p[0] + q[0]) / 2, mz = (p[1] + q[1]) / 2;
    const px = mx + e.nx * 3, pz = mz + e.nz * 3;
    if (ctx.inside(px, pz)) continue;
    cands.push({ i, mx, mz, score: Math.min(e.len, 25) / 25 * 0.6 - ctx.roadDist(px, pz) / 35 - Math.abs(heightAt(px, pz) - base) * 0.4 });
  }
  cands.sort((a, b) => b.score - a.score);
  const out = [];
  for (const c of cands) {
    if (out.length >= want) break;
    if (out.some((o) => Math.hypot(o.mx - c.mx, o.mz - c.mz) < 30)) continue;
    out.push(c);
  }
  return out;
}

function railMaterial() {
  let w = 32, h = 128, a = new Float32Array(w * h);
  const shade = new Float32Array(h).fill(1);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) a[(h - 1 - y) * w + x] = y < 8 || (y >= 112 && y < 120) || (x >= 12 && x < 18 && y < 112) ? 1 : 0;
  shade[h - 7] = shade[h - 8] = 0.75;
  const coverage = (al, s) => al.reduce((n, v) => n + (v * s >= 0.5), 0) / al.length;
  const want = coverage(a, 1), levels = [];
  for (let rows = shade; ; ) {
    let lo = 0.5, hi = 16;
    for (let k = 0; k < 16; k++) {
      const mid = (lo + hi) / 2;
      if (coverage(a, mid) < want) lo = mid;
      else hi = mid;
    }
    const s = Math.abs(coverage(a, lo) - want) <= Math.abs(coverage(a, hi) - want) ? lo : hi;
    const px = new Uint8Array(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      px.fill(255 * rows[Math.floor(i / w)], i * 4, i * 4 + 3);
      px[i * 4 + 3] = 255 * Math.min(1, a[i] * s);
    }
    levels.push({ data: px, width: w, height: h });
    if (w === 1 && h === 1) break;
    const nw = Math.max(1, w >> 1), nh = Math.max(1, h >> 1), sx = w / nw, sy = h / nh, na = new Float32Array(nw * nh), nr = new Float32Array(nh);
    for (let y = 0; y < nh; y++) {
      nr[y] = (rows[y * sy] + rows[y * sy + sy - 1]) / 2;
      for (let x = 0; x < nw; x++) {
        let s = 0;
        for (let j = 0; j < sy; j++) for (let i = 0; i < sx; i++) s += a[(y * sy + j) * w + x * sx + i];
        na[y * nw + x] = s / (sx * sy);
      }
    }
    [w, h, a, rows] = [nw, nh, na, nr];
  }
  const map = new THREE.DataTexture(levels[0].data, 32, 128);
  map.mipmaps = levels;
  map.generateMipmaps = false;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.wrapS = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.needsUpdate = true;
  return paintMaterial(new THREE.MeshStandardMaterial({ map, vertexColors: true, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.6 }));
}

function awning(T, X, u, hw, y, d0, col) {
  const d1 = d0 + 1.3, y1 = y - 0.55, dark = col.clone().multiplyScalar(0.8);
  const P = (s, d, h) => { const [x, z] = X(u + s, d); return [x, h, z]; };
  const n = [0, 0.92, 0.39];
  const a = P(-hw, d0, y), b = P(hw, d0, y), c = P(hw, d1, y1), dd = P(-hw, d1, y1);
  const nx = (c[0] - b[0]) / 1.3, nz = (c[2] - b[2]) / 1.3;
  T.quad(a, b, c, dd, [nx * n[2], n[1], nz * n[2]], col);
  T.quad(dd, c, P(hw, d1, y1 - 0.24), P(-hw, d1, y1 - 0.24), [nx, 0, nz], dark);
  for (const s of [-hw, hw]) T.tri(P(s, d0, y), P(s, d1, y1), P(s, d1, y1 - 0.24), [Math.sign(s) * (c[0] - dd[0]) / (2 * hw), 0, Math.sign(s) * (c[2] - dd[2]) / (2 * hw)], dark);
  const [mx, mz] = X(u, (d0 + d1) / 2), [ex, ez] = X(u + 1, (d0 + d1) / 2);
  if (SOLIDS.list) SOLIDS.list.push([mx, mz, ex - mx, ez - mz, hw, 0.65, y1 - 0.24, (y + y1) / 2]);
}

function buttress(T, p, e, u, H, col) {
  const X = (d) => [p[0] + e.ux * u + e.nx * d, p[1] + e.uz * u + e.nz * d];
  const y1 = H * 0.55, y2 = Math.max(y1 + 1, H - 0.4);
  let [x, z] = X(0.3);
  box(T, x, z, e.ux, e.uz, 0, y1, 0.36, 0.3, col);
  [x, z] = X(0.18);
  box(T, x, z, e.ux, e.uz, y1, y2, 0.3, 0.18, col);
  const cap = col.clone().multiplyScalar(1.1);
  for (const [d0, d1, y, hl] of [[0.6, 0.36, y1, 0.36], [0.36, 0, y2, 0.3]]) {
    const a = X(d0), b = X(d1);
    const L = [a[0] - e.ux * hl, a[1] - e.uz * hl], R = [a[0] + e.ux * hl, a[1] + e.uz * hl];
    const Lb = [b[0] - e.ux * hl, b[1] - e.uz * hl], Rb = [b[0] + e.ux * hl, b[1] + e.uz * hl];
    const rise = (d0 - d1) * 1.2;
    const n = [e.nx * 0.77, 0.64, e.nz * 0.77];
    T.quad([L[0], y, L[1]], [R[0], y, R[1]], [Rb[0], y + rise, Rb[1]], [Lb[0], y + rise, Lb[1]], n, cap);
    T.tri([L[0], y, L[1]], [Lb[0], y, Lb[1]], [Lb[0], y + rise, Lb[1]], [-e.ux, 0, -e.uz], col);
    T.tri([R[0], y, R[1]], [Rb[0], y, Rb[1]], [Rb[0], y + rise, Rb[1]], [e.ux, 0, e.uz], col);
  }
}

let ICO = null;
function shrub(acc, r, x, y, z, rad, h, col) {
  ICO ||= new THREE.IcosahedronGeometry(1, 0).toNonIndexed().attributes.position.array;
  const L = { vert: (p, n, c, uv) => acc.vert(p, n, c, [uv[0], uv[1], p[1] - y, x, z]) };
  const dark = col.clone().multiplyScalar(0.55), mid = col.clone().multiplyScalar(0.8), c = new THREE.Color();
  for (let i = 0; i < ICO.length; i += 3) {
    const vx = ICO[i], vy = ICO[i + 1], vz = ICO[i + 2], l = Math.hypot(vx, vy * 0.8 + 0.25, vz);
    c.copy(dark).lerp(mid, vy * 0.5 + 0.5);
    L.vert([x + vx * rad * 0.78, y + (vy * 0.5 + 0.5) * h * 0.85, z + vz * rad * 0.78], [vx / l, (vy * 0.8 + 0.25) / l, vz / l], c, SOLID_UV);
  }
  if (SOLIDS.list) SOLIDS.list.push([x, z, 1, 0, rad * 0.75, rad * 0.75, y, y + h, 'bush']);
  const cy = y + h * 0.5;
  for (let k = 0; k < 7; k++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * rad * 0.55;
    randomCard(L, r, [x + Math.cos(a) * d, cy + (r() - 0.3) * h * 0.45, z + Math.sin(a) * d], rad * 1.25, LEAF_UV, [x, cy, z], [rad, h * 0.55], col);
  }
}

function* hedge(L, r, x, z, ux, uz, y0, y1, hl, hw, col) {
  const h = y1 - y0, nx = uz, nz = -ux;
  for (let u = -hl + 0.45; u <= hl - 0.45; u += 0.9) {
    const cx = x + ux * u, cz = z + uz * u;
    shrub(L, r, cx + nx * (r() - 0.5) * 0.2, y0, cz + nz * (r() - 0.5) * 0.2, hw * 1.15, h * (0.92 + r() * 0.16), col.clone().multiplyScalar(0.9 + r() * 0.2));
    yield;
  }
}

function* plantings(L, ring, ctx, d, formal, r, blocked, base) {
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i], e = edgeFrame(p, ring[(i + 1) % ring.length]);
    if (e.len < 6 || r() > 0.55) continue;
    const at = (u) => {
      const x = p[0] + e.ux * u + e.nx * d, z = p[1] + e.uz * u + e.nz * d;
      return !blocked(i, u) && isClear(x, z, 1) ? [x, z] : null;
    };
    for (const [a0, a1] of [[0.05, 0.27], [0.73, 0.95]]) {
      if (r() < 0.25) continue;
      const u0 = Math.max(e.len * a0, 0.6), u1 = Math.min(e.len * a1, e.len - 0.6);
      if (u1 - u0 < 1.2) continue;
      if (formal && r() < 0.6) {
        const mid = at((u0 + u1) / 2);
        let open = !!mid;
        for (let u = u0; open && u <= u1; u += 0.9) open = !!at(u);
        if (!open || !at(u1)) continue;
        const gy = heightAt(mid[0], mid[1]) - base;
        yield* hedge(L, r, mid[0], mid[1], e.ux, e.uz, gy - 0.3, gy + 0.85, (u1 - u0) / 2, 0.5, HEDGE);
        yield;
        continue;
      }
      for (let u = u0; u <= u1; u += 1.3 + r() * 0.6) {
        const q = at(u);
        if (!q) continue;
        const rad = 0.55 + r() * 0.4;
        shrub(L, r, q[0], heightAt(q[0], q[1]) - base - 0.15, q[1], rad, rad * (1.3 + r() * 0.5), SHRUBS[Math.floor(r() * SHRUBS.length)]);
        yield;
      }
      yield;
    }
  }
}

function supports(acc, b, col) {
  const base = baseOf(b);
  for (const c of b.sup) {
    box(acc, c.x, c.z, c.ux, c.uz, c.g - base - 0.4, c.top - base, c.hl, c.hw, col);
    if (c.hl > 0.3 || c.hw > 0.3) box(acc, c.x, c.z, c.ux, c.uz, c.top - base - 0.35, c.top - base, c.hl + 0.12, c.hw + 0.12, col.clone().multiplyScalar(1.06));
  }
}

function* canopy(rec, out) {
  const { b, wall, roof } = rec;
  const ring = toRing(b.p, true);
  const th = Math.min(0.5, b.H - (b.m || 0));
  const y0 = b.H - th;
  yield* byEdges(ring.length, (a, z) => band(out.trim, ring, ring, y0, b.H, wall, roof, false, a, z));
  yield;
  fillRing(out.trim, ring, [], b.H, roof);
  yield;
  fillRing(out.trim, ring, [], y0, wall.clone().multiplyScalar(0.8), DOWN);
  if (y0 > 2 && !b.sup) {
    yield;
    const step = Math.max(1, Math.ceil(ring.length / 12)), feet = offsetRing(ring, -0.35);
    for (let i = 0; i < ring.length; i += step) {
      const [x, z] = feet[i];
      box(out.trim, x, z, 1, 0, -FOOTING, y0, 0.14, 0.14, new THREE.Color('#7d8084'));
    }
  }
}

function facadeSpec(rec, r) {
  const { b, style, kind, wall } = rec;
  const m = b.m || 0, H = b.H;
  const res = RESIDENTIAL.has(kind);
  const typ = res ? 3.0 : 3.9;
  const floors = Math.max(1, Math.round(b.l || (H - m) / typ));
  let gh, fh;
  if (m < 0.5 && floors > 1) {
    const avg = H / floors;
    gh = res ? avg : Math.min(5.2, Math.max(avg, Math.min(avg * 1.25, H - (floors - 1) * 2.8)));
    fh = (H - gh) / (floors - 1);
  } else if (m < 0.5) {
    gh = fh = H;
  } else {
    gh = m;
    fh = (H - m) / floors;
  }
  const plain = H - m < 2.4 || H < 3 || isDeck(b);
  const brick = style === 'standard' && (/9c624f|cdbfa6/.test(wall.getHexString()) || b.mt === 'brick');
  const store = !res && m < 0.5 && floors > 1 && gh >= 3.4 && style !== 'gothic' && r() < 0.75;
  const alt = style === 'standard' ? brick : style === 'modern' ? r() < 0.35 : false;
  const bay = { standard: 2.7, modern: 3.0, glass: 3.0, gothic: 3.4, timber: 2.6 }[style] + r() * 0.6;
  const F = { bay, fh, gh, top: H - 0.15, seed: (rec.seed % 1000) * 0.137, flag: (store ? FLAG.storefront : 0) + (alt ? FLAG.alt : 0) + skinFlag(rec.skin), color: rec.near, plain };
  return { res, floors, gh, fh, plain, brick, store, alt, bay, F };
}

function campusRoof(rec) {
  const { b } = rec, o = obb(b.p), hy = o.W / 2, k = Math.min(o.W * 0.38, 4) / hy;
  const hip = rec.pitched.hip || b.rs === 'hipped' || b.rs === 'pyramidal';
  const { faces } = hip ? hipFaces(-o.L / 2, o.L / 2, 0, hy, b.H, k, 0.4, true) : gableFaces(-o.L / 2, o.L / 2, 0, hy, b.H, k, 0.4, 0.3, true);
  return { o, hy, k, hip, faces };
}

// A parkade's open decks: a spandrel band at every deck edge with open gaps between, the deck soffits and a column every few metres.
// The parkade interior (interiors/types/parkade.js) lays the deck floors on buildkit.decks' tops.
function* openDecks(out, W, T, b, outer, holes, F, inside) {
  const m = b.m || 0, H = b.H, base = baseOf(b), { g, n } = decks(b, (x, z) => heightAt(x, z) + GROUND - base);
  yield;
  const cap = inside.clone().multiplyScalar(1.15), under = inside.clone().multiplyScalar(0.6);
  for (const ring of [outer, ...holes]) {
    yield* parapet(out, W, ring, m, g - m + 1.05, F, inside, cap, 0.05);
    for (let i = 1; i < n; i++) yield* parapet(out, W, ring, g + i * DECK - 0.55, 1.6, F, inside, cap, 0.05);
    yield;
    const lid = g + n * DECK - 0.55;
    if (H - lid > 0.6) yield* parapet(out, W, ring, lid, H - lid, F, inside, cap, 0.05);
    for (let i = 0; i < ring.length; i++) {
      const p = ring[i], q = ring[(i + 1) % ring.length], e = edgeFrame(p, q);
      const k = Math.max(1, Math.round(e.len / 8));
      for (let j = 0; j < k; j++) {
        const u = j * (e.len / k), d = 0.45;
        box(T, p[0] + e.ux * u - e.nx * d, p[1] + e.uz * u - e.nz * d, e.ux, e.uz, g, H - 0.5, 0.22, 0.22, inside);
      }
    }
    yield;
  }
  for (let i = 1; i <= n; i++) {
    fillRing(T, outer, holes, (i < n ? g + i * DECK : H) - 0.4, under, DOWN);
    yield;
  }
}

// A campus building's near geometry, in steps: it yields between parts so buildings.js can spread one building over frames.
function* campus(rec, out, ctx) {
  const { b, style, kind, wall } = rec;
  const r = rng(rec.seed * 13 + 5);
  const m = b.m || 0, H = b.H;
  if (kind === 'roof' || H - m < 1.2) return yield* canopy(rec, out);
  const outer = toRing(b.p, true), holes = (b.h || []).map((h) => toRing(h, false));
  if (outer.length < 3) return;
  const W = out.wall(style);
  const T = out.trim;
  const area = signedArea(outer) + holes.reduce((s, h) => s + signedArea(h), 0);
  const perimeter = outer.reduce((s, p, i) => s + Math.hypot(outer[(i + 1) % outer.length][0] - p[0], outer[(i + 1) % outer.length][1] - p[1]), 0);
  const { res, floors, gh, fh, plain, store, alt, bay, F } = facadeSpec(rec, r);
  const [pcol, ph, pout] = PLINTH[style];
  const plinth = new THREE.Color(pcol);
  const inside = rec.near.clone().multiplyScalar(0.78);
  const roofCol = rec.roof;

  let top = outer, podTop = 0;
  if (H >= 30 && floors >= 8 && !holes.length && m < 0.5 && area > 300) {
    const ins = insetRing(outer, 1.6);
    if (ins) { top = ins; podTop = gh + fh; }
  }
  if (podTop) {
    yield* byEdges(outer.length, (a, z) => facadeWalls(W, outer, m, podTop, F, a, z));
    yield* byEdges(top.length, (a, z) => facadeWalls(W, top, podTop, H, F, a, z));
    yield;
    T.ex = [rec.roofSkin];
    fillRing(T, outer, [top.slice().reverse()], podTop, roofCol);
    T.ex = undefined;
    yield* parapet(out, W, outer, podTop, 1.0, F, inside, new THREE.Color(FRAME[style]), 0.05);
  } else {
    if (isDeck(b)) yield* openDecks(out, W, T, b, outer, holes, F, inside);
    else for (const ring of [outer, ...holes]) yield* byEdges(ring.length, (a, z) => facadeWalls(W, ring, m, H, F, a, z));
  }
  yield;
  if (m < 0.5) {
    for (const ring of [outer, ...holes]) {
      const foot = offsetRing(ring, pout), side = plinth.clone().multiplyScalar(1.08);
      yield* byEdges(ring.length, (a, z) => band(T, ring, foot, -FOOTING, ph, plinth, side, false, a, z));
      yield;
    }
  } else if (!b.sits) fillRing(T, outer, holes, m, inside, DOWN);

  const doors = [];
  if (m < 0.5 && !plain && H >= 3.2) {
    // The doors the building's interior opens, or its real entrances (buildings/doors.js); else the shell picks its own.
    const real = paintedDoors(b);
    const picks = real ? real.map((d) => onEdge(outer, d)).filter(Boolean) : pickEntrances(outer, ctx, perimeter, baseOf(b)).map((c) => {
      const len = edgeFrame(outer[c.i], outer[(c.i + 1) % outer.length]).len, n = Math.floor(len / bay);
      return { i: c.i, u: n > 0 ? (Math.floor(n / 2) + 0.5) * (len / n) : len / 2 };
    });
    yield;
    for (const c of picks) {
      const p = outer[c.i], e = edgeFrame(p, outer[(c.i + 1) % outer.length]), u = c.u;
      const gy = Math.max(0, heightAt(p[0] + e.ux * u + e.nx * 1.2, p[1] + e.uz * u + e.nz * 1.2) - baseOf(b));
      entrance(T, p, e, u, style, pout, rec.near, gy, c.size);
      doors.push({ i: c.i, u });
      const d = pout + 0.75, y = baseOf(b) + gy;
      out.lights.push({ x: p[0] + e.ux * u + e.nx * d, y: y + 2.75, z: p[1] + e.uz * u + e.nz * d, color: '#ffd6a6', power: 0.6, range: 7, floor: y + 0.22, pool: 2.2, halo: 0.45, rank: 0.8 });
      yield;
    }
  }
  const nearDoor = (i, u, gap) => doors.some((d) => d.i === i && Math.abs(d.u - u) < gap);
  if (doors.length) yield* plantings(out.leaf, outer, ctx, pout + 1.15, style === 'gothic' || style === 'modern', rng(rec.seed * 17 + 9), (i, u) => nearDoor(i, u, 3.2), baseOf(b));

  if (style === 'gothic' && !plain && !podTop) {
    const col = rec.near.clone().multiplyScalar(0.97);
    for (let i = 0; i < outer.length; i++) {
      const p = outer[i], e = edgeFrame(p, outer[(i + 1) % outer.length]);
      if (e.len < 6) continue;
      const n = Math.max(1, Math.floor(e.len / bay)), step = e.len / n;
      for (let k = 1; k < n; k++) if (k % 2 === 0 || n <= 3) if (!nearDoor(i, k * step, 2.2)) buttress(T, p, e, k * step, H, col);
      yield;
    }
  }
  if (style === 'glass' && !plain && r() < 0.65 && !b.finned) {
    const fin = new THREE.Color(r() < 0.5 ? '#c9ced1' : '#4a5258');
    const y0 = store ? gh : Math.max(m, ph);
    for (let i = 0; i < outer.length; i++) {
      const p = outer[i], e = edgeFrame(p, outer[(i + 1) % outer.length]);
      const n = Math.floor(e.len / bay);
      if (n < 2) continue;
      for (let k = 1; k < n; k++) {
        if (nearDoor(i, k * (e.len / n), 2)) continue;
        const u = k * (e.len / n);
        box(T, p[0] + e.ux * u + e.nx * 0.22, p[1] + e.uz * u + e.nz * 0.22, e.ux, e.uz, y0, H, 0.05, 0.22, fin);
      }
      yield;
    }
  }
  if (style === 'modern' && !alt && !plain && floors > 1 && floors <= 10) {
    const slabCol = rec.near.clone().multiplyScalar(1.03);
    for (let f = 1; f < floors; f++) {
      const y = gh + (f - 1) * fh;
      if (y < podTop + 0.5 && podTop) continue;
      const ring = podTop && y > podTop ? top : outer;
      const edge = offsetRing(ring, 0.22);
      yield* byEdges(ring.length, (a, z) => band(T, ring, edge, y - 0.16, y + 0.06, slabCol, slabCol, true, a, z));
      yield;
    }
  }

  if (res && !plain && !podTop && m < 0.5 && floors >= 3 && floors <= 14 && (style === 'standard' || style === 'modern') && r() < 0.75) {
    const every = r() < 0.5 ? 1 : 2, deep = 1.2 + r() * 0.4, dark = r() < 0.6;
    const slabCol = rec.near.clone().multiplyScalar(0.92), railCol = new THREE.Color(dark ? '#2f3236' : '#e8e6e0');
    const flat = b.p;
    for (let i = 0; i < outer.length; i++) {
      const p = outer[i], e = edgeFrame(p, outer[(i + 1) % outer.length]), n = Math.floor(e.len / bay);
      if (n < 2) continue;
      const step = e.len / n, hw = Math.min(step / 2 - 0.25, 1.6);
      if (hw < 0.9) continue;
      for (let k = (every - 1) * (n % 2 ? 1 : 0); k < n; k += every) {
        yield;
        const u = (k + 0.5) * step;
        if (nearDoor(i, u, 2.6)) continue;
        const X = (s, d) => [p[0] + e.ux * (u + s) + e.nx * d, p[1] + e.uz * (u + s) + e.nz * d];
        const corners = [X(-hw, deep), X(hw, deep), X(0, deep / 2)];
        if (corners.some(([x, z]) => pointInRing(flat, x, z) || ctx.inside(x, z) || ctx.roadEdge(x, z) < 2)) continue;
        if (!pointInRing(flat, ...X(0, -0.3))) continue;
        const ground = Math.max(...corners.map(([x, z]) => heightAt(x, z))) - baseOf(b);
        for (let fl = 1; fl < floors; fl++) {
          const y = gh + (fl - 1) * fh;
          if (y + 1.2 > H) break;
          if (y - 0.18 < ground + 2.2) continue;
          if (fl % 2 === 0) yield;
          box(T, ...X(0, deep / 2), e.ux, e.uz, y - 0.18, y, hw, deep / 2, slabCol);
          for (const [s0, s1, d0, d1] of [[-hw, hw, deep - 0.04, deep - 0.04], [-hw + 0.04, -hw + 0.04, 0, deep], [hw - 0.04, hw - 0.04, 0, deep]]) {
            const len = Math.hypot(s1 - s0, d1 - d0), along = s0 !== s1;
            const [mx, mz] = X((s0 + s1) / 2, (d0 + d1) / 2), ax = along ? e.ux : e.nx, az = along ? e.uz : e.nz;
            const nx = along ? e.nx : s0 < 0 ? -e.ux : e.ux, nz = along ? e.nz : s0 < 0 ? -e.uz : e.uz, u1 = len / 0.2;
            const a = [mx - ax * len / 2, mz - az * len / 2], c = [mx + ax * len / 2, mz + az * len / 2];
            out.rail.quad([a[0], y, a[1]], [c[0], y, c[1]], [c[0], y + 1.05, c[1]], [a[0], y + 1.05, a[1]], [nx, 0, nz], railCol, [0, 0], [u1, 0], [u1, 1], [0, 1]);
          }
        }
        yield;
      }
    }
  }
  if ((store || kind === 'retail' || kind === 'commercial' || kind === 'supermarket') && m < 0.5 && !plain && H >= 3.5 && style !== 'gothic') {
    const sg = store ? gh : Math.min(H - 0.4, 4.4);
    const band = BANDS[Math.floor(r() * BANDS.length)], cloth = AWNINGS[Math.floor(r() * AWNINGS.length)], stripe = r() < 0.4;
    for (let i = 0; i < outer.length; i++) {
      const p = outer[i], e = edgeFrame(p, outer[(i + 1) % outer.length]);
      const mx = p[0] + e.ux * e.len / 2 + e.nx * 4, mz = p[1] + e.uz * e.len / 2 + e.nz * 4;
      if (e.len < 5 || ctx.inside(mx, mz) || ctx.roadDist(mx, mz) > 30) continue;
      if (rec.fronts?.some(([x, z]) => Math.abs((x - p[0]) * e.nx + (z - p[1]) * e.nz) < 1.5 && (x - p[0]) * e.ux + (z - p[1]) * e.uz > -1 && (x - p[0]) * e.ux + (z - p[1]) * e.uz < e.len + 1)) continue;
      const X = (s, d) => [p[0] + e.ux * s + e.nx * d, p[1] + e.uz * s + e.nz * d];
      let hi = 0;
      for (let s = 0; s <= e.len; s += 2) hi = Math.max(hi, heightAt(...X(s, 1.5)) - baseOf(b));
      if (hi > sg - HEADROOM) continue;
      box(T, ...X(e.len / 2, pout + 0.12), e.ux, e.uz, sg - 0.42, sg + 0.28, e.len / 2 - 0.15, 0.12, band);
      const n = Math.max(1, Math.floor(e.len / bay)), step = e.len / n;
      for (let k = 0; k < n; k++) {
        const u = (k + 0.5) * step;
        if (nearDoor(i, u, 1.8)) continue;
        awning(T, X, u, step / 2 - 0.12, sg - 0.5, pout + 0.1, stripe && k % 2 ? cloth.clone().lerp(WHITE, 0.75) : cloth);
        if (k % 4 === 3) yield;
      }
      yield;
    }
  }

  yield;
  if (rec.pitched) {
    const { o, hy, k, hip } = campusRoof(rec);
    const P = (s, t, y) => { const [x, z] = at(o, s, t); return [x, y, z]; };
    if (hip) hipRoof(out, P, -o.L / 2, o.L / 2, 0, hy, H, k, 0.4, true, rec.shingle, rec.near.clone().multiplyScalar(0.9));
    else gableRoof(out, P, -o.L / 2, o.L / 2, 0, hy, H, k, 0.4, 0.3, true, rec.shingle, rec.near.clone().multiplyScalar(0.9), (a, b2, c) => {
      const n = normalOf(a, b2, c);
      T.tri(a, b2, c, n, rec.near);
      T.tri(a, b2, c, n.map((v) => -v), rec.near);
    });
    return;
  }

  const topHoles = podTop ? [] : holes;
  T.ex = [rec.roofSkin];
  fillRing(T, top, topHoles, H, roofCol);
  T.ex = undefined;
  yield;
  if ((plain && H < 3) || b.bare) return;
  const light = new THREE.Color(FRAME[style]);
  if (style === 'gothic') {
    const stone = rec.near.clone().multiplyScalar(1.1);
    for (const ring of [top, ...topHoles]) {
      const lip = offsetRing(ring, 0.14);
      yield* byEdges(ring.length, (a, z) => band(T, ring, lip, H - 0.95, H - 0.72, stone, stone, true, a, z));
      yield;
      yield* parapet(out, W, ring, H, 0.9, F, inside, stone, 0.08);
      yield;
    }
    for (let i = 0; i < top.length; i++) {
      const p = top[i], e = edgeFrame(p, top[(i + 1) % top.length]);
      if (e.len < 1) continue;
      const count = Math.max(1, Math.floor(e.len / 1.6)), step = e.len / count;
      for (let k = 0; k < count; k++) {
        const u = k * step + step / 2;
        box(T, p[0] + e.ux * u - e.nx * 0.1, p[1] + e.uz * u - e.nz * 0.1, e.ux, e.uz, H + 1.0, H + 1.7, step * 0.25, 0.18, rec.near, stone);
      }
      if (i % 2 === 1) yield;
    }
  } else if (style === 'standard') {
    for (const ring of [top, ...topHoles]) {
      const lip = offsetRing(ring, 0.28);
      yield* byEdges(ring.length, (a, z) => band(T, ring, lip, H - 0.5, H, light, light, true, a, z));
      yield;
      yield* parapet(out, W, ring, H, 0.7, F, inside, light, 0.1);
      yield;
    }
  } else {
    const cap = style === 'modern' ? rec.near.clone().multiplyScalar(1.04) : new THREE.Color(style === 'glass' ? '#5d666c' : '#3f3b37');
    for (const ring of [top, ...topHoles]) {
      yield* parapet(out, W, ring, H, style === 'modern' ? 0.55 : 0.6, F, inside, cap, 0.05);
      yield;
    }
  }
  yield;
  if (H > 6 && area > 120 && !isDeck(b)) {
    const o = obb(b.p);
    if (floors >= 4 && area > 400) {
      const [x, z] = at(o, (r() - 0.5) * o.L * 0.3, (r() - 0.5) * o.W * 0.3);
      if (pointInRing(top.flat(), x, z)) box(T, x, z, Math.cos(o.a), Math.sin(o.a), H, H + 3.2, 2.4, 1.7, rec.near.clone().multiplyScalar(0.9), roofCol.clone().multiplyScalar(0.85));
    }
    yield;
    roofUnits(T, offsetRing(top, -1.2), topHoles, H, r, Math.min(8, Math.floor(area / 350)), (c) => c.clone().multiplyScalar(0.8));
    yield;
    for (let i = 0, n = Math.min(6, Math.floor(area / 250)); i < n; i++) {
      const [x, z] = at(o, (r() - 0.5) * o.L * 0.8, (r() - 0.5) * o.W * 0.8);
      if (pointInRing(top.flat(), x, z)) box(T, x, z, 1, 0, H, H + 0.6 + r() * 0.8, 0.14, 0.14, new THREE.Color('#6d7174'));
    }
  }
}

function bounds(pos, box, from, to) {
  for (let i = from; i < to; i += 3) {
    for (let k = 0; k < 3; k++) {
      if (pos[i + k] < box[k]) box[k] = pos[i + k];
      if (pos[i + k] > box[k + 3]) box[k + 3] = pos[i + k];
    }
  }
}

function* house(rec, out, ctx, r) {
  if (!(yield* buildHouse(rec, out, ctx, r))) yield* flatHouse(rec, out, ctx, r);
}

export function addBuildings({ data, group, renderer, special, lots }) {
  const aniso = renderer.capabilities.getMaxAnisotropy();
  const FW = { position: 3, normal: 3, color: 3, uv: 2, aCell: 2 };
  const FR = { position: 3, normal: 3, color: 3, aCell: 2 };
  const Wf = Object.fromEntries(STYLES.map((s) => [s, new Acc(FW)]));
  const Rf = new Acc(FR);
  const cells = new Map();
  const inZone = zoneTest(data.lots?.zones);
  const fronts = new Map();
  for (const sf of planStorefronts(data)) (fronts.get(sf.b) || fronts.set(sf.b, []).get(sf.b)).push([sf.x, sf.z]);
  for (const b of data.buildings) {
    const r = rng(b.id * 7919 + 13);
    const kind = b.k || 'yes';
    const m = b.m || 0;
    const area = Math.abs(signedArea(toRing(b.p)));
    let cx = 0, cz = 0;
    for (let i = 0; i < b.p.length; i += 2) { cx += b.p[i]; cz += b.p[i + 1]; }
    cx /= b.p.length / 2;
    cz /= b.p.length / 2;
    const lot = lots?.byBuilding.get(b);
    const shed = !lot && m < 0.5 && !b.n && (SHEDS.has(kind) || (kind === 'yes' && area < 45)) && inZone(cx, cz);
    const home = shed || (lot?.zone === 'detached' && !fronts.has(b));
    const base = special.style(b) || styleFor(b, r, home);
    const palette = STYLE_COLORS[base];
    const wall = new THREE.Color(kind === 'greenhouse' ? '#d4e6e2' : palette[Math.floor(r() * palette.length)]);
    const mat = kind === 'greenhouse' ? null : materialFor(b, base, wall);
    const style = special.style(b) || mat?.style || base;
    const roof = new THREE.Color(style === 'gothic' ? '#6f6a63' : ROOF_COLORS[Math.floor(r() * ROOF_COLORS.length)]);
    if (special.skip(b)) continue;
    const named = b.n && NAME_COLORS.find(([re]) => re.test(b.n));
    if (named) wall.set(named[1]);
    const ownWall = osmColor(b.c), ownRoof = osmColor(b.rc);
    if (mat?.color) wall.set(mat.color);
    if (mat?.roof && style !== 'gothic') roof.set(mat.roof.color);
    if (ownWall) wall.copy(ownWall);
    if (ownRoof) roof.copy(ownRoof);
    const ix = Math.floor(cx / CELL), iz = Math.floor(cz / CELL);
    for (const s of STYLES) Wf[s].ex = [ix, iz];
    Rf.ex = [ix, iz];
    const Wb = Wf[style === 'house' ? 'standard' : style], w0 = Wb.a.position.length, r0 = Rf.a.position.length;
    farPrism(Wf, Rf, {
      outer: b.p, holes: b.h || [], m, H: b.H, style, wall, roof, seed: b.id * 31 + 7,
      plain: m > 0.5 || kind === 'roof' || kind === 'bridge' || b.H < 3 || isDeck(b),
      crenel: style === 'gothic',
    });
    const small = b.H <= 8 && area < 450 && !b.st && m < 0.5;
    const pitched = (style === 'house' || (small && style === 'standard') || (PITCHED.has(b.rs) && m < 0.5 && !b.st)) ? farPitched(Rf, b, r) : null;
    if (!pitched && b.H > 6 && !b.st && !isDeck(b) && (style === 'standard' || style === 'modern' || style === 'glass')) roofUnits(Rf, toRing(b.p), (b.h || []).map((h) => toRing(h, false)), b.H, r, Math.min(6, Math.floor(area / 500)));
    if (b.sup?.length) supports(Rf, b, b.k === 'roof' ? STEEL : wall.clone().multiplyScalar(0.92));
    Wb.lift(w0, baseOf(b));
    Rf.lift(r0, baseOf(b));
    const near = ownWall || mat?.color ? wall : NEAR_COLORS[style] ? new THREE.Color(NEAR_COLORS[style]).multiply(wall) : wall;
    const rec = { b, style, kind, wall, near, skin: mat?.skin || 0, roofSkin: mat?.roof.skin || 0, roof, pitched, shingle: ownRoof || pitched?.col || SHINGLES[b.id % SHINGLES.length], seed: b.id * 31 + 7, shed: style === 'house' && shed, lot, fronts: fronts.get(b) };
    if (!(style === 'house' && m < 0.5) && kind !== 'roof' && b.H - m >= 1.2) {
      const { F, floors, gh, fh } = facadeSpec(rec, rng(rec.seed * 13 + 5));
      const tower = b.H >= 30 && floors >= 8 && !b.h?.length && m < 0.5 && area > 300 ? insetRing(toRing(b.p, true), 1.6) : null, pod = tower ? gh + fh : 0;
      b.fac = { style, bay: F.bay, fh: F.fh, gh: F.gh, top: F.top, seed: F.seed, flag: F.flag, plain: F.plain, pod };
      // The tower campus() draws back from the footprint above its podium; world/physics.js shapes the collider to it.
      if (tower) b.tower = { y: pod, p: tower.flat() };
    }
    const key = ix + ',' + iz;
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(rec);
  }

  const cut = { value: new THREE.Vector4(1e9, 1e9, -1e9, -1e9) };
  const depth = withCut(new THREE.MeshDepthMaterial(), cut, 'far-building-depth');
  const far = [];
  const faces = STYLES.map((s) => facadeTextures(s));
  const farMat = withCut(farFacadeMaterial(faces.map((f) => f.map), faces.map((f) => f.lit), aniso), cut, 'paint-far-building');
  const roofs = Rf.arrays(), count = (a) => a.position.length / 3;
  const parts = [...STYLES.map((s) => Wf[s].arrays()), { ...roofs, uv: new Float32Array(count(roofs) * 2) }];
  parts.forEach((p, i) => { p.aStyle = new Float32Array(count(p)).fill(i); });
  for (const acc of [Rf, ...Object.values(Wf)]) acc.a = null;
  far.push(...tiled(group, geometryFrom({ ...FW, aStyle: 1 }, parts), farMat));
  for (const m of far) {
    m.castShadow = true;
    m.customDepthMaterial = depth;
  }

  const ctx = makeContext(data);
  for (const recs of cells.values()) {
    for (const rec of recs) {
      const { b } = rec;
      if (rec.style === 'house' && (b.m || 0) < 0.5) b.roof = houseRoof(rec, ctx);
      else if (rec.pitched && rec.kind !== 'roof' && b.H - (b.m || 0) >= 1.2) {
        const { o, hy, faces } = campusRoof(rec);
        b.roof = { top: b.H, parts: [roofParts(o, [-o.L / 2, o.L / 2, -hy, hy], faces, b.H)] };
      }
    }
  }
  const kinds = [...Object.keys(FACADE_STYLES).map((s) => ['wall:' + s, WALL_ATTRS, facadeMaterial(s)]), ['trim', SKINNED_TRIM, skinnedMaterial()], ['shingle', SHINGLE_ATTRS, shingleMaterial()], ['leaf', LEAF_ATTRS, leafMaterial()], ['rail', RAIL_ATTRS, railMaterial()]];
  const near = kinds.map(([key, spec, mat]) => {
    const mesh = new THREE.Mesh(undefined, [mat]);
    mesh.castShadow = key !== 'leaf' && key !== 'rail';
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.name = 'near:' + key;
    group.add(mesh);
    return new NearPool(key, mesh, spec, NEAR_CAP[key] ?? 0, renderer.getContext?.() || null);
  });

  const startCell = (recs) => {
    const walls = {};
    return {
      recs, i: 0, walls, solids: [], parts: [], run: null, tail: false, marks: null, s0: 0, finish: null,
      out: {
        trim: new Acc(SKINNED_TRIM),
        shingle: new Acc(SHINGLE_ATTRS),
        leaf: new Acc(LEAF_ATTRS),
        rail: new Acc(RAIL_ATTRS),
        lights: [],
        wall: (s) => (walls[s] ||= new Acc(WALL_ATTRS)),
      },
    };
  };
  const accs = ({ out, walls }) => [out.trim, out.shingle, out.leaf, out.rail, ...Object.values(walls)];
  // One slice of a cell's build: part of a building (campus and buildHouse yield between parts), then its tail.
  // Returns true once every building of the cell is built.
  const buildStep = (job) => {
    if (job.i >= job.recs.length) return true;
    const rec = job.recs[job.i], out = job.out;
    if (!job.run) {
      job.marks = new Map(accs(job).map((acc) => [acc, acc.a.position.length]));
      job.s0 = job.solids.length;
      job.run = rec.style === 'house' && (rec.b.m || 0) < 0.5 ? house(rec, out, ctx, rng(rec.seed * 7 + 3)) : campus(rec, out, ctx);
    }
    if (!job.tail) {
      SOLIDS.list = job.solids;
      try {
        if (!job.run.next().done) return false;
      } finally {
        SOLIDS.list = null;
      }
      job.tail = true;
      return false;
    }
    const { marks, walls } = job;
    if (rec.b.sup?.length) supports(out.trim, rec.b, rec.b.k === 'roof' ? STEEL : rec.near.clone().multiplyScalar(0.92));
    for (const acc of accs(job)) acc.lift(marks.get(acc) || 0, baseOf(rec.b));
    for (const [key, acc] of [['trim', out.trim], ['shingle', out.shingle], ...Object.entries(walls).map(([st, acc]) => ['wall:' + st, acc])]) {
      const s0 = marks.get(acc) || 0;
      if (acc.a.position.length > s0) job.parts.push([key, s0, acc.a.position.length, job.i]);
    }
    for (let i = job.s0, y = baseOf(rec.b); i < job.solids.length; i++) { job.solids[i][6] += y; job.solids[i][7] += y; }
    job.i++;
    job.run = null;
    job.tail = false;
    return job.i >= job.recs.length;
  };
  // The cell's typed arrays, its hit-test triangles and their BVH, in slices.
  function* finishCell({ out, walls, solids, parts, recs }) {
    const res = { solids, lights: out.lights };
    for (const [key, acc] of [['trim', out.trim], ['shingle', out.shingle], ['leaf', out.leaf], ['rail', out.rail], ...Object.entries(walls).map(([s, acc]) => ['wall:' + s, acc])]) {
      res[key] = {};
      for (const name of acc.names) {
        const src = acc.a[name], arr = (res[key][name] = new Float32Array(src.length));
        for (let i = 0; i < src.length; i += 32768) {
          src.copy(arr, i, Math.min(src.length, i + 32768));
          yield;
        }
        acc.a[name] = null;
      }
    }
    const pos = new Float32Array(parts.reduce((n, [, s0, s1]) => n + s1 - s0, 0)), tags = new Uint32Array(pos.length / 9);
    const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    yield;
    for (let j = 0, o = 0, next = SLICE; j < parts.length; j++) {
      const [key, s0, s1, ri] = parts[j];
      pos.set(res[key].position.subarray(s0, s1), o);
      tags.fill(ri * 2 + (key[0] === 'w' ? 1 : 0), o / 9, (o + s1 - s0) / 9);
      o += s1 - s0;
      if (o >= next) {
        next = o + SLICE;
        yield;
      }
    }
    yield;
    for (let i = 0; i < pos.length; i += SLICE) {
      bounds(pos, box, i, Math.min(pos.length, i + SLICE));
      yield;
    }
    res.shot = { pos, tags, box, owners: recs.map((r) => r.b), bvh: null };
    yield;
    res.shot.bvh = yield* TriBVH.build(pos, tags);
    return res;
  }

  // A window is the cells within NEAR of the focus cell. `shown` is drawn (its parts live in the pools, its rectangle
  // cut out of the far shell, its door lights on); `target` is the window being readied: built, written to the pools
  // hidden and given colliders, all under the frame budget, then swapped in at once (commit). Everything the swap
  // retires (pool space, colliders) is cleaned up after it, also under the budget.
  const cache = new Map(), jobs = new Map(), solid = new Map(), lit = new Map(), meshed = new Set();
  const shot = { t: 1, nx: 0, ny: 0, nz: 0, owner: null };
  let shown = null, target = null;
  const windowAt = (ix, iz) => {
    const keys = [];
    for (let i = -NEAR; i <= NEAR; i++) for (let j = -NEAR; j <= NEAR; j++) if (cells.has(ix + i + ',' + (iz + j))) keys.push([i * i + j * j, ix + i + ',' + (iz + j)]);
    keys.sort((a, b) => a[0] - b[0]);
    return { want: ix + ',' + iz, ix, iz, keys: keys.map(([, k]) => k), rect: [ix - NEAR, iz - NEAR, ix + NEAR, iz + NEAR] };
  };
  const inRect = (k, r) => {
    const [x, z] = k.split(',').map(Number);
    return x >= r[0] && x <= r[2] && z >= r[1] && z <= r[3];
  };
  const kept = (k) => shown?.keys.includes(k) || target?.keys.includes(k);
  const showWindow = (w) => {
    for (const [k, handles] of lit) if (!w.keys.includes(k)) { for (const e of handles) e.remove(); lit.delete(k); }
    for (const k of w.keys) if (!lit.has(k)) lit.set(k, cache.get(k).lights.map(addEmitter));
    meshed.clear();
    for (const k of w.keys) for (const rec of cells.get(k)) meshed.add(rec.b);
    const [x0, z0, x1, z1] = w.rect;
    if (x0 <= x1 && z0 <= z1) cut.value.set(x0, z0, x1, z1);
    else cut.value.set(1e9, 1e9, -1e9, -1e9);
    shown = w;
  };
  // Frees pool space for the target: first parts of abandoned targets, then the shown cells outside the target,
  // which go back to the far shell until the target is swapped in.
  const makeRoom = (n, count) => {
    for (const k of [...n.slots.keys()]) if (!kept(k)) n.release(k);
    if (n.room() >= count || !shown) return;
    const [a0, b0, a1, b1] = shown.rect, [c0, d0, c1, d1] = target.rect;
    const rect = [Math.max(a0, c0), Math.max(b0, d0), Math.min(a1, c1), Math.min(b1, d1)];
    const keys = shown.keys.filter((k) => inRect(k, rect));
    for (const k of shown.keys) if (!keys.includes(k)) for (const p of near) p.release(k);
    showWindow({ want: null, keys, rect });
  };
  const place = (n, k, part, B) => {
    if (!part?.position.length) return true;
    if (!n.slots.has(k) && !n.alloc(k, part)) {
      makeRoom(n, part.position.length / 3);
      if (!n.alloc(k, part)) {
        n.grow(part.position.length / 3 - n.room());
        n.alloc(k, part);
      }
    }
    while (n.pending(k)) {
      const v = Math.floor(B.bytes / n.bpv / 3) * 3;
      if (v < 3 || performance.now() > B.end) return false;
      B.bytes -= n.write(k, v) * n.bpv;
    }
    return true;
  };
  const collide = (k, c, B) => {
    let i = solid.get(k) ?? 0;
    const list = c.solids;
    while (i < list.length) {
      if (performance.now() > B.end) break;
      for (const e = Math.min(list.length, i + 64); i < e; i++) {
        const [x, z, ux, uz, hl, hw, y0, y1, soft] = list[i];
        if (soft) tag([colliders.cyl(x, z, hl, y0, y1, BRUSH, 'bld:' + k)], soft);
        else colliders.obb(x, z, ux, uz, hl, hw, y0, y1, ARCH | MESH, 'bld:' + k);
      }
    }
    solid.set(k, i);
    return i === list.length;
  };
  const advance = (B) => {
    let ready = true;
    for (const k of target.keys) {
      const c = cache.get(k);
      if (!c) {
        ready = false;
        continue;
      }
      if (!collide(k, c, B)) ready = false;
      for (const n of near) if (!place(n, k, c[n.key], B)) ready = false;
    }
    for (const k of target.keys) {
      if (cache.has(k)) continue;
      if (!jobs.has(k)) jobs.set(k, startCell(cells.get(k)));
      const job = jobs.get(k);
      while (!job.finish) {
        if (performance.now() > B.end) return;
        if (buildStep(job)) job.finish = finishCell(job);
      }
      for (let step; ;) {
        if (performance.now() > B.end) return;
        if ((step = job.finish.next()).done) {
          cache.set(k, step.value);
          jobs.delete(k);
          break;
        }
      }
    }
    if (ready) commit();
  };
  const commit = () => {
    const w = target;
    target = null;
    for (const n of near) {
      for (const k of [...n.slots.keys()]) if (!w.keys.includes(k)) n.release(k);
      for (const k of w.keys) n.show(k);
    }
    showWindow(w);
    for (const map of [cache, jobs]) {
      for (const k of map.keys()) {
        const [x, z] = k.split(',').map(Number);
        if (Math.abs(x - w.ix) > NEAR + 2 || Math.abs(z - w.iz) > NEAR + 2) map.delete(k);
      }
    }
  };
  const tidy = (B) => {
    for (const k of [...solid.keys()]) {
      if (kept(k)) continue;
      if (performance.now() > B.end) break;
      colliders.remove('bld:' + k);
      solid.delete(k);
    }
    for (const n of near) {
      while (n.hasDirty()) {
        const v = Math.floor(B.bytes / 12 / 3) * 3;
        if (v < 3 || performance.now() > B.end) break;
        B.bytes -= n.zero(v) * 12;
      }
      n.refresh();
    }
  };
  // Every cell's vertex count per pool, built synchronously (tools/near-cells-check.mjs sizes NEAR_CAP from it).
  const measure = () => {
    const sizes = new Map();
    for (const [k, recs] of cells) {
      const job = startCell(recs);
      while (!buildStep(job));
      const res = {}, counts = {};
      for (const [key, acc] of [['trim', job.out.trim], ['shingle', job.out.shingle], ['leaf', job.out.leaf], ['rail', job.out.rail], ...Object.entries(job.walls).map(([s, acc]) => ['wall:' + s, acc])]) res[key] = acc.a.position.length / 3;
      for (const n of near) counts[n.key] = res[n.key] || 0;
      sizes.set(k, counts);
    }
    return sizes;
  };

  return {
    update(focus) {
      if (!focus) return;
      const ix = Math.floor(focus.x / CELL), iz = Math.floor(focus.z / CELL);
      const want = ix + ',' + iz;
      const boot = shown === null;
      if (want !== (target ? target.want : shown?.want)) {
        if (want === shown?.want) target = null;
        else if (boot || takeTurn()) target = windowAt(ix, iz);
      }
      const B = { end: boot ? Infinity : until(BUDGET_MS), bytes: boot ? Infinity : UPLOAD_BYTES };
      if (target) advance(B);
      tidy(B);
    },
    meshed,
    far,
    measure,
    pools: near,
    ray(a, b, skipWall) {
      const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
      const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y), z0 = Math.min(a.z, b.z), z1 = Math.max(a.z, b.z);
      shot.t = 1;
      shot.owner = null;
      for (const k of solid.keys()) {
        const c = cache.get(k)?.shot;
        if (!c || !c.tags.length) continue;
        const B = c.box;
        if (x1 < B[0] || x0 > B[3] || y1 < B[1] || y0 > B[4] || z1 < B[2] || z0 > B[5]) continue;
        const t = c.bvh.ray(a.x, a.y, a.z, dx, dy, dz, shot.t, skipWall && ((tag) => (tag & 1) === 1 && skipWall(c.owners[tag >> 1])));
        const h = c.bvh.hit;
        if (h.tri < 0) continue;
        shot.t = t;
        shot.nx = h.nx;
        shot.ny = h.ny;
        shot.nz = h.nz;
        shot.owner = c.owners[h.tag >> 1];
      }
      return shot;
    },
    setGlow(v) {
      farMat.emissiveIntensity = v;
      GLOW.value = v;
    },
  };
}
