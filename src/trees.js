import * as THREE from 'three';
import { paintMaterial } from './paint.js';
import { rng } from './buildkit.js';
import { pointInRing } from './physics.js';
import { heightAt, WATER_LEVEL } from './terrain.js';
import { QUALITY } from './quality.js';

export const OAK = 0, MAPLE = 1, ORNAMENTAL = 2, FIR = 3, CEDAR = 4;
export const SPECIES = [
  { name: 'red oak', H: 17, R: 7.6, base: 3.4, bark: '#5b4a3c' },
  { name: 'maple', H: 11.5, R: 4.8, base: 2.6, bark: '#66574a' },
  { name: 'ornamental', H: 6.6, R: 3.8, base: 1.6, bark: '#5a4038' },
  { name: 'Douglas fir', H: 30, R: 4.8, base: 8.5, bark: '#5a4434', conifer: true },
  { name: 'western redcedar', H: 21, R: 4.9, base: 1.2, bark: '#6e4a35', conifer: true },
];
const NEAR = QUALITY.treeNear;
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
  const ok = (x, z, margin, gap, spacing) => heightAt(x, z) > WATER_LEVEL + 1.5 && roadGap(x, z) > gap && !nearBuilding(x, z, margin) && !crowded(x, z, spacing) && !areaAt(x, z, (t) => BLOCKED.has(t));

  for (const t of data.trees) {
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

function jitter(geo, amount, seed, droop = 0) {
  const p = geo.attributes.position.array;
  for (let i = 0; i < p.length; i += 3) {
    const x = Math.round(p[i] * 100) / 100, y = Math.round(p[i + 1] * 100) / 100, z = Math.round(p[i + 2] * 100) / 100;
    p[i] += (hash(x + seed, y, z) * 2 - 1) * amount;
    p[i + 1] += (hash(x, y + seed, z + 1) * 2 - 1) * amount - droop * Math.hypot(x, z);
    p[i + 2] += (hash(x, y, z + seed + 2) * 2 - 1) * amount;
  }
  return geo;
}

const LIGHT = new THREE.Color('#f8faf0'), DARK = new THREE.Color('#bcc8b0');

function shadeCrown(geo, c, e, blob, out = 0.45) {
  const p = geo.attributes.position.array, n = geo.attributes.normal.array, col = geo.attributes.color.array;
  const v = new THREE.Vector3(), w = new THREE.Vector3(), k = new THREE.Color();
  for (let i = 0; i < p.length; i += 3) {
    const dx = p[i] - c[0], dy = p[i + 1] - c[1], dz = p[i + 2] - c[2];
    v.set(dx / e[0], dy / e[1], dz / e[0]).normalize();
    w.set(p[i] - blob[0], p[i + 1] - blob[1], p[i + 2] - blob[2]).normalize();
    v.multiplyScalar(0.82).addScaledVector(w, 0.18);
    v.y += 0.15;
    v.normalize();
    n[i] = v.x; n[i + 1] = v.y; n[i + 2] = v.z;
    const t = THREE.MathUtils.clamp(0.5 + dy / (e[1] * 2.4), 0, 1) * (1 - out) + THREE.MathUtils.clamp(Math.hypot(dx, dz) / (e[0] * 1.3), 0, 1) * out;
    k.copy(DARK).lerp(LIGHT, t);
    col[i] = k.r; col[i + 1] = k.g; col[i + 2] = k.b;
  }
  return geo;
}

function limb(r0, r1, len, tilt, yaw, x, y, z, hex, seg = 5) {
  return colored(new THREE.CylinderGeometry(r1, r0, len, seg, 1, true).translate(0, len / 2, 0).rotateZ(tilt).rotateY(yaw).translate(x, y, z), hex);
}

const BROAD = {
  [OAK]: { trunk: [0.62, 0.4, 4.8, 7], limbs: [4, 0.3, 5.6, 0.78, 3.4], c: [0, 10.6, 0], e: [5.0, 3.6], n: 16, br: [2.3, 3.0], sy: 0.85, fill: 4.4 },
  [MAPLE]: { trunk: [0.34, 0.22, 4.0, 6], limbs: [3, 0.16, 3.2, 0.6, 2.8], c: [0, 7.4, 0], e: [2.9, 2.4], n: 11, br: [1.7, 2.2], sy: 0.9, fill: 2.9 },
  [ORNAMENTAL]: { trunk: [0.2, 0.14, 1.9, 5], limbs: [3, 0.12, 2.7, 0.72, 1.5], c: [0, 4.4, 0], e: [2.4, 1.2], n: 9, br: [1.35, 1.7], sy: 0.66, fill: 2.0 },
};

function broadModel(sp, seed) {
  const S = SPECIES[sp], C = BROAD[sp], r = rng(seed);
  const [t0, t1, th, ts] = C.trunk, [ln, l0, ll, lt, ly] = C.limbs;
  const parts = [limb(t0, t1, th, 0, 0, 0, 0, 0, S.bark, ts)];
  for (let i = 0; i < ln; i++) parts.push(limb(l0, l0 * 0.35, ll, lt + r() * 0.3, (i / ln) * Math.PI * 2 + r(), 0, ly, 0, S.bark, 4));
  const blob = (rad, x, y, z, sy, i) => {
    const g = jitter(colored(new THREE.IcosahedronGeometry(rad, 0).scale(1, sy, 1).rotateY(r() * 3).translate(x, y, z), '#ffffff'), rad * 0.12, seed + i);
    parts.push(shadeCrown(g, C.c, C.e, [x, y, z]));
  };
  blob(C.fill, C.c[0], C.c[1], C.c[2], C.sy, 99);
  for (let i = 0; i < C.n; i++) {
    const y = 1 - ((i + 0.5) / C.n) * 1.75, rad = Math.sqrt(Math.max(0, 1 - y * y)), phi = i * 2.39996 + r() * 0.5;
    blob(C.br[0] + r() * (C.br[1] - C.br[0]), C.c[0] + Math.cos(phi) * rad * C.e[0], C.c[1] + y * C.e[1], C.c[2] + Math.sin(phi) * rad * C.e[0], C.sy, i);
  }
  return merge(parts);
}

function coniferModel(sp, seed) {
  const S = SPECIES[sp], r = rng(seed), fir = sp === FIR;
  const parts = [limb(fir ? 0.62 : 0.78, 0.12, S.H * 0.94, 0, 0, 0, 0, 0, S.bark, 6)];
  const c = [0, (S.base + S.H) / 2, 0], e = [S.R, (S.H - S.base) / 2];
  const clump = (rad, h, x, y, z, seg, jit, droop, i) => {
    const g = new THREE.ConeGeometry(rad, h, seg, 1, true).rotateY(r() * Math.PI);
    jitter(g, jit, seed + i * 7, droop);
    g.translate(x, y, z);
    parts.push(shadeCrown(colored(g, '#ffffff'), c, e, [x, y - h * 0.2, z], 0.5));
  };
  if (fir) {
    let y = S.base, i = 0;
    while (y < S.H - 4.5) {
      const t = (y - S.base) / (S.H - S.base);
      const rad = (S.R * Math.pow(1 - t, 0.75) + 0.7) * (0.55 + r() * 0.6);
      const h = 3.4 + r() * 1.8;
      const off = rad * 0.3;
      clump(rad, h, (r() - 0.5) * off * 2, y + h / 2, (r() - 0.5) * off * 2, 6, 0.55, 0.3, i++);
      y += h * (0.38 + r() * 0.25);
    }
    clump(1.1, 5.2, 0, S.H - 2.6, 0, 6, 0.15, 0, i);
  } else {
    const tiers = 7;
    for (let i = 0; i < tiers; i++) {
      const t = i / (tiers - 1);
      const rad = (S.R * Math.pow(1 - t, 1.05) + 0.6) * (0.92 + r() * 0.16);
      const h = 5.6 - t * 2.4;
      const y = S.base + t * (S.H - S.base - h * 0.7) + h / 2;
      clump(rad, h, (r() - 0.5) * 0.3 + t * 0.4, y, (r() - 0.5) * 0.3, 8, 0.24, 0.26, i);
    }
  }
  return merge(parts);
}

function treeModel(sp) {
  return SPECIES[sp].conifer ? coniferModel(sp, 31 + sp * 17) : broadModel(sp, 11 + sp * 13);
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
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true });
  const mesh = new THREE.Mesh(models[0], mat);
  scene.add(mesh);
  const prevTarget = renderer.getRenderTarget(), prevClear = renderer.getClearColor(new THREE.Color()), prevAlpha = renderer.getClearAlpha();
  const prevScissor = renderer.getScissorTest(), prevShadow = renderer.shadowMap.autoUpdate;
  renderer.shadowMap.autoUpdate = false;
  renderer.setRenderTarget(rt);
  renderer.setClearColor(0x000000, 0);
  renderer.setScissorTest(true);
  const dims = [];
  models.forEach((geo, i) => {
    const S = SPECIES[i], W = S.R * 2.3, H = S.H * 1.05;
    dims.push(new THREE.Vector2(W, H));
    const cam = new THREE.OrthographicCamera(-W / 2, W / 2, H, 0, 0.1, 200);
    cam.position.set(0, 0, 80);
    cam.lookAt(0, 0, 0);
    cam.position.y = 0;
    mesh.geometry = geo;
    rt.viewport.set(i * CW, 0, CW, CH);
    rt.scissor.set(i * CW, 0, CW, CH);
    renderer.setRenderTarget(rt);
    renderer.clear();
    renderer.render(scene, cam);
  });
  renderer.setScissorTest(prevScissor);
  renderer.setRenderTarget(prevTarget);
  renderer.setClearColor(prevClear, prevAlpha);
  renderer.shadowMap.autoUpdate = prevShadow;
  rt.viewport.set(0, 0, N * CW, CH);
  rt.scissor.set(0, 0, N * CW, CH);
  mat.dispose();
  return { texture: rt.texture, dims, N };
}

export function addTrees(group, trees, renderer) {
  const season = seasonOf();
  const near = SPECIES.map((_, sp) => treeModel(sp));
  const atlas = impostorAtlas(renderer, near);

  const mat = paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), { fade: true, sway: true });
  const nearCompile = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, r) => {
    nearCompile(shader, r);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vLeaf;')
      .replace('#include <color_vertex>', THREE.ShaderChunk.color_vertex.replace('vColor.rgb *= instanceColor.rgb;', 'vLeaf = step( 0.3, color.g );\nvColor.rgb *= mix( vec3( 1.0 ), instanceColor.rgb, vLeaf );'));
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vLeaf;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vLeaf * LEAF_GLOW * dot( uSkyTint, vec3( 0.3, 0.5, 0.2 ) );');
  };
  mat.defines = { ...mat.defines, LEAF_GLOW: '0.45' };

  const nearCut = { value: new THREE.Vector3(0, 0, -1) };
  const farMat = paintMaterial(new THREE.MeshStandardMaterial({ map: atlas.texture, alphaTest: 0.42, roughness: 0.9 }));
  const farCompile = farMat.onBeforeCompile;
  farMat.onBeforeCompile = (shader, r) => {
    farCompile(shader, r);
    shader.uniforms.uNearCut = nearCut;
    shader.uniforms.uDims = { value: atlas.dims };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uNearCut;\nuniform vec2 uDims[ ' + atlas.N + ' ];\nattribute float aSp;\nvec3 bbSide;')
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
        'if ( distance( instanceMatrix[ 3 ].xz, uNearCut.xy ) < uNearCut.z ) transformed = vec3( 0.0 );',
      ].join('\n'));
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <color_fragment>', 'float leaf = step( 0.3, diffuseColor.g );\n#if defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR )\ndiffuseColor.rgb *= mix( vec3( 1.0 ), vColor.rgb, leaf );\n#endif')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * leaf * 0.45 * dot( uSkyTint, vec3( 0.3, 0.5, 0.2 ) );');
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

  const meshes = near.map((geo, sp) => {
    const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, items.filter((it) => it.sp === sp).length));
    mesh.count = 0;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    group.add(mesh);
    return mesh;
  });
  const cells = new Map();
  for (const it of items) {
    const key = Math.floor(it.x / CELL) + ',' + Math.floor(it.z / CELL);
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(it);
  }
  let cx = Infinity, cz = Infinity;
  return {
    update(focus) {
      if (!focus || Math.hypot(focus.x - cx, focus.z - cz) < 25) return;
      cx = focus.x;
      cz = focus.z;
      for (const m of meshes) m.count = 0;
      const c = Math.ceil(NEAR / CELL);
      const ix = Math.floor(cx / CELL), iz = Math.floor(cz / CELL);
      for (let i = -c; i <= c; i++) {
        for (let j = -c; j <= c; j++) {
          for (const it of cells.get(ix + i + ',' + (iz + j)) || []) {
            if (Math.hypot(it.x - cx, it.z - cz) >= NEAR) continue;
            const m = meshes[it.sp];
            m.setMatrixAt(m.count, it.matrix);
            m.setColorAt(m.count, it.color);
            m.count++;
          }
        }
      }
      for (const m of meshes) {
        m.instanceMatrix.needsUpdate = true;
        if (m.instanceColor) m.instanceColor.needsUpdate = true;
      }
      nearCut.value.set(cx, cz, NEAR);
    },
  };
}
