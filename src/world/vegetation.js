import * as THREE from 'three';
import { paintMaterial } from '../render/paint.js';
import { WIND, WIND_GLSL } from '../render/wind.js';
import { FOLIAGE, FOLIAGE_GLSL, KIND } from '../render/foliage.js';
import { QUALITY } from '../core/quality.js';
import { rng } from '../buildings/buildkit.js';
import { heightAt, WATER_LEVEL } from './terrain.js';
import { colliders, BRUSH } from './colliders.js';
import { tag } from './props.js';
import { isClear } from './clear.js';
import { pointInRing } from './physics.js';
import { surveyed } from './survey.js';
import { leafTexture, randomCard, LEAF_UV, SPECIES, OAK, MAPLE, ORNAMENTAL, FIR, CEDAR } from './trees.js';
import { uploadUsed } from '../render/instanceupload.js';
import { decodePoints } from './treefill.js';
import { claimUpload, until } from '../core/framebudget.js';

// Bushes, hedges and forest-floor ferns as instanced card clusters: alpha-cut leaf cards around a solid core up close,
// the core alone further out, nothing past the far ring. Plants come from the data's veg key (shrubs and hedges seen
// on the canopy height map and in OSM) and from the placement API below, which other modules may call at any time.

const CELL = 32;
/** A refill's main-thread time a frame (ms, within core/framebudget.js): it gathers plants cell by cell, making near cells' forest floor, and carries on next frame when out of time; the pools change at once when it is done. */
const FOREST_MS = 1;
/** Instances each plant pool holds from boot (High peaks near 750 on the unlock-check route), so pools rarely grow in play. */
const POOL = 1024;
const FERNS = 0.12 * QUALITY.decor;
const SALAL = 0.02 * QUALITY.decor;
const SHRUB_COLORS = ['#4f7a3c', '#5a8442', '#46703a', '#628a46', '#557c40', '#6a8a3e'].map((c) => new THREE.Color(c));
const HEDGE_COLORS = ['#4d7a3a', '#557f3d', '#5d8845'].map((c) => new THREE.Color(c));
const FERN_COLORS = ['#3f6a33', '#46733a', '#3a5f30'].map((c) => new THREE.Color(c));
const SALAL_COLOR = new THREE.Color('#3d5e34');
const BUSH = 0, HEDGE = 1, FERN = 2;
const PIECE = 1.6;
/** How far a filler shrub keeps from path edges and reserved ground (m). */
const FILL_CLEAR = 2.5;

/** The pusher plants and grass bend away from: x, z, radius, strength. */
export const PUSH = { uPush: { value: new THREE.Vector4(0, 0, 1, 0) } };

const cells = new Map();
const REAL = new WeakSet();
const woods = { grid: new Map(), roads: new Map() };
let dirty = true;

function cellOf(x, z) {
  const ix = Math.floor(x / CELL), iz = Math.floor(z / CELL), k = ix * 65536 + iz;
  let c = cells.get(k);
  if (!c) cells.set(k, (c = { plants: [], forest: null, ix, iz }));
  return c;
}

function hash(x, z, k) {
  const s = Math.sin(x * 12.9898 + z * 78.233 + k * 37.719) * 43758.5453;
  return s - Math.floor(s);
}

function put(kind, x, z, y, sx, sy, sz, rot, color, plant, collide) {
  cellOf(x, z).plants.push({ kind, x, y, z, sx, sy, sz, rot, color, plant });
  if (collide) tag([collide()], 'bush');
  dirty = true;
}

const dry = (x, z) => heightAt(x, z) > WATER_LEVEL + 0.3;

/** One bush at x, z: radius r and height h in metres, with a soft (bush) collider unless `solid` is false. False on water. */
export function addShrub(x, z, { r = 0.7, h = 1.2, color = null, solid = true } = {}) {
  if (!dry(x, z)) return false;
  const y = heightAt(x, z) - 0.12, s = hash(x, z, 1);
  const col = (color ? new THREE.Color(color) : SHRUB_COLORS[Math.floor(s * SHRUB_COLORS.length)].clone()).multiplyScalar(0.9 + hash(x, z, 2) * 0.2);
  put(BUSH, x, z, y, r * (0.9 + hash(x, z, 3) * 0.2), h, r, s * Math.PI * 2, col, [KIND.shrub, hash(x, z, 4)], solid ? () => colliders.cyl(x, z, r * 0.75, y, y + h, BRUSH) : null);
  return true;
}

/** A clipped hedge along a polyline (flat [x, z, ...] or [[x, z], ...]), height and width in metres, with soft colliders. Returns the pieces placed. */
export function addHedge(line, { height = 1.4, width = 0.9, color = null } = {}) {
  const p = Array.isArray(line[0]) ? line.flat() : line;
  const base = color ? new THREE.Color(color) : HEDGE_COLORS[Math.floor(hash(p[0], p[1], 5) * HEDGE_COLORS.length)];
  let n = 0;
  for (let i = 0; i + 3 < p.length; i += 2) {
    const ax = p[i], az = p[i + 1], len = Math.hypot(p[i + 2] - ax, p[i + 3] - az);
    if (len < 0.2) continue;
    const ux = (p[i + 2] - ax) / len, uz = (p[i + 3] - az) / len, pieces = Math.ceil(len / PIECE), step = len / pieces;
    for (let k = 0; k < pieces; k++) {
      const x = ax + ux * step * (k + 0.5), z = az + uz * step * (k + 0.5);
      if (!dry(x, z)) continue;
      const y = heightAt(x, z) - 0.15, h = height * (0.95 + hash(x, z, 6) * 0.1) + 0.15;
      put(HEDGE, x, z, y, step + 0.3, h, width, Math.atan2(-uz, ux), base.clone().multiplyScalar(0.92 + hash(x, z, 7) * 0.16), [KIND.hedge, hash(p[0], p[1], 8)],
        () => colliders.obb(x, z, ux, uz, step / 2 + 0.1, width / 2, y, y + h, BRUSH));
      n++;
    }
  }
  return n;
}

/** Bushes scattered over a polygon (flat outer ring, optional flat holes) at density per square metre, off paths and reserved spots. Returns the count. */
export function scatterShrubs(ring, density, { holes = [], seed = 1, size = [0.45, 0.9], height = [0.7, 1.6], color = null } = {}) {
  let minx = Infinity, minz = Infinity, maxx = -Infinity, maxz = -Infinity;
  for (let i = 0; i < ring.length; i += 2) {
    minx = Math.min(minx, ring[i]); maxx = Math.max(maxx, ring[i]);
    minz = Math.min(minz, ring[i + 1]); maxz = Math.max(maxz, ring[i + 1]);
  }
  const r = rng(seed), want = Math.round((maxx - minx) * (maxz - minz) * density * QUALITY.decor);
  let n = 0;
  for (let t = 0; t < want; t++) {
    const x = minx + r() * (maxx - minx), z = minz + r() * (maxz - minz), rad = size[0] + r() * (size[1] - size[0]), h = height[0] + r() * (height[1] - height[0]);
    if (!pointInRing(ring, x, z) || holes.some((hole) => pointInRing(hole, x, z)) || !isClear(x, z, rad)) continue;
    if (addShrub(x, z, { r: rad, h, color })) n++;
  }
  return n;
}

function decode(b64, minx, minz, each) {
  const s = atob(b64);
  for (let i = 0; i + 4 < s.length; i += 5) {
    each(minx + (s.charCodeAt(i) | (s.charCodeAt(i + 1) << 8)) / 10, minz + (s.charCodeAt(i + 2) | (s.charCodeAt(i + 3) << 8)) / 10, s.charCodeAt(i + 4));
  }
}

/** A test for whether (x, z) lies on an area of one of the given kinds (holes excluded). */
function areaTest(data, kinds) {
  const cells = new Map();
  for (const a of data.areas) {
    if (!kinds.has(a.t)) continue;
    const xs = a.p.filter((_, i) => i % 2 === 0), zs = a.p.filter((_, i) => i % 2 === 1);
    bucket(cells, Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs), a);
  }
  return (x, z) => (cells.get(Math.floor(x / CELL) * 65536 + Math.floor(z / CELL)) || []).some((a) => pointInRing(a.p, x, z) && !(a.h || []).some((h) => pointInRing(h, x, z)));
}

/** Areas the canopy map is out of date or wrong for: construction and brownfield sites ('dirt') are cleared, and on pitches and tracks floodlights and goals read as crowns. */
const BARE = new Set(['pitch', 'track', 'dirt']);

/** Adds the canopy-map trees in data.veg to data.trees as [x, z, scale, conifer, species], the species by height, except on BARE areas. QUALITY.decor thins them, except where keep(x, z) holds (the parkour lines, whose swing anchors must match on every preset). Call before anything filters the trees. */
export function plantRealTrees(data, keep = null) {
  if (!data.veg?.trees) return 0;
  const before = data.trees.length;
  const onField = areaTest(data, BARE);
  decode(data.veg.trees, Math.floor(data.bounds[0]), Math.floor(data.bounds[1]), (x, z, v) => {
    if ((hash(x, z, 9) > QUALITY.decor && !keep?.(x, z)) || onField(x, z) || surveyed(data, x, z)) return;
    const h = v / 5, sp = h >= 27 ? FIR : h >= 22 ? CEDAR : h >= 15 ? OAK : h >= 9.5 || hash(x, z, 10) < 0.55 ? MAPLE : ORNAMENTAL;
    const t = [Math.round(x * 10) / 10, Math.round(z * 10) / 10, Math.round(Math.min(1.4, Math.max(0.7, h / SPECIES[sp].H)) * 100) / 100, SPECIES[sp].conifer ? 1 : 0, sp];
    REAL.add(t);
    data.trees.push(t);
  });
  return data.trees.length - before;
}

/** Drops canopy-map trees within 5 m of a tree planted another way (street trees), which stands for the same crown. */
export function pruneRealTrees(data) {
  const others = new Map();
  for (const t of data.trees) if (!REAL.has(t)) bucket(others, t[0] - 5, t[1] - 5, t[0] + 5, t[1] + 5, t);
  data.trees = data.trees.filter((t) => !REAL.has(t) || !(others.get(Math.floor(t[0] / CELL) * 65536 + Math.floor(t[1] / CELL)) || []).some((o) => Math.hypot(o[0] - t[0], o[1] - t[1]) < 5));
}

function bucket(map, minx, minz, maxx, maxz, v) {
  for (let ix = Math.floor(minx / CELL); ix <= Math.floor(maxx / CELL); ix++) for (let iz = Math.floor(minz / CELL); iz <= Math.floor(maxz / CELL); iz++) {
    const k = ix * 65536 + iz;
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(v);
  }
}

function forestIndex(data) {
  for (const a of data.areas) {
    if (a.t !== 'wood') continue;
    let minx = Infinity, minz = Infinity, maxx = -Infinity, maxz = -Infinity;
    for (let i = 0; i < a.p.length; i += 2) {
      minx = Math.min(minx, a.p[i]); maxx = Math.max(maxx, a.p[i]);
      minz = Math.min(minz, a.p[i + 1]); maxz = Math.max(maxz, a.p[i + 1]);
    }
    bucket(woods.grid, minx, minz, maxx, maxz, [a.p, ...(a.h || [])]);
  }
  for (const r of data.roads) {
    for (let i = 0; i + 3 < r.p.length; i += 2) {
      const s = [r.p[i], r.p[i + 1], r.p[i + 2], r.p[i + 3], r.w / 2 + 0.6];
      bucket(woods.roads, Math.min(s[0], s[2]) - s[4], Math.min(s[1], s[3]) - s[4], Math.max(s[0], s[2]) + s[4], Math.max(s[1], s[3]) + s[4], s);
    }
  }
}

function onRoad(c, x, z) {
  for (const [ax, az, bx, bz, w] of woods.roads.get(c.ix * 65536 + c.iz) || []) {
    const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    if (Math.hypot(x - ax - dx * t, z - az - dz * t) < w) return true;
  }
  return false;
}

// The forest floor of one cell, made the first time the cell comes into range: sword ferns and salal under the woods.
function forest(c) {
  c.forest = [];
  const rings = woods.grid.get(c.ix * 65536 + c.iz);
  if (!rings) return;
  const inside = (x, z) => rings.some((rs) => rs.reduce((ins, ring) => (pointInRing(ring, x, z) ? !ins : ins), false));
  const r = rng(c.ix * 7919 + c.iz * 104729 + 17), x0 = c.ix * CELL, z0 = c.iz * CELL;
  for (let t = 0, n = Math.round(CELL * CELL * (FERNS + SALAL)); t < n; t++) {
    const x = x0 + r() * CELL, z = z0 + r() * CELL, salal = r() < SALAL / (FERNS + SALAL), s = r(), rot = r() * Math.PI * 2, tint = 0.85 + r() * 0.3;
    if (!inside(x, z) || onRoad(c, x, z) || !dry(x, z)) continue;
    const y = heightAt(x, z) - 0.05;
    if (salal) c.forest.push({ kind: BUSH, x, y: y - 0.1, z, sx: 0.7 + s * 0.5, sy: 0.7 + s * 0.6, sz: 0.7 + s * 0.5, rot, color: SALAL_COLOR.clone().multiplyScalar(tint), plant: [KIND.evergreen, s] });
    else c.forest.push({ kind: FERN, x, y, z, sx: 1 + s * 0.6, sy: 0.8 + s * 0.6, sz: 1 + s * 0.6, rot, color: FERN_COLORS[Math.floor(s * FERN_COLORS.length)].clone().multiplyScalar(tint), plant: [KIND.evergreen, s] });
  }
}

class Geo {
  constructor() { this.p = []; this.n = []; this.c = []; this.u = []; }

  vert(p, n, c, uv) {
    this.p.push(p[0], p[1], p[2]);
    this.n.push(n[0], n[1], n[2]);
    this.c.push(c.r, c.g, c.b);
    this.u.push(uv[0], uv[1]);
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.computeBoundingSphere();
    return g;
  }
}

const CORE_UV = [0.97, 0.12];

function bushModel(far) {
  const G = new Geo(), r = rng(31), rad = far ? 0.9 : 0.62, h = far ? 0.95 : 0.8;
  const ico = new THREE.IcosahedronGeometry(1, 0).toNonIndexed().attributes.position.array;
  const dark = new THREE.Color(0.5, 0.5, 0.5), mid = new THREE.Color(0.78, 0.78, 0.78), c = new THREE.Color();
  for (let i = 0; i < ico.length; i += 3) {
    const vx = ico[i], vy = ico[i + 1], vz = ico[i + 2], l = Math.hypot(vx, vy * 0.8 + 0.25, vz);
    c.copy(dark).lerp(mid, vy * 0.5 + 0.5);
    G.vert([vx * rad, (vy * 0.5 + 0.5) * h, vz * rad], [vx / l, (vy * 0.8 + 0.25) / l, vz / l], c, CORE_UV);
  }
  if (!far) for (let k = 0; k < 14; k++) {
    const a = r() * Math.PI * 2, d = 0.25 + Math.sqrt(r()) * 0.45;
    randomCard(G, r, [Math.cos(a) * d, 0.45 + (r() - 0.3) * 0.5, Math.sin(a) * d], 1.0, LEAF_UV, [0, 0.5, 0], [1, 0.55]);
  }
  return G.geometry();
}

function hedgeModel(far) {
  const G = new Geo(), r = rng(57), side = new THREE.Color(0.62, 0.62, 0.62), top = new THREE.Color(0.8, 0.8, 0.8);
  const X = 0.5, Y = 0.92, Z = 0.42;
  const quad = (a, b, c, d, n, col) => { for (const p of [a, b, c, a, c, d]) G.vert(p, n, col, CORE_UV); };
  quad([-X, 0, Z], [X, 0, Z], [X, Y, Z], [-X, Y, Z], [0, 0.3, 0.95], side);
  quad([X, 0, -Z], [-X, 0, -Z], [-X, Y, -Z], [X, Y, -Z], [0, 0.3, -0.95], side);
  quad([-X, Y, Z], [X, Y, Z], [X, Y, -Z], [-X, Y, -Z], [0, 1, 0], top);
  if (!far) for (let k = 0; k < 14; k++) {
    const s = r() < 0.5 ? -1 : 1;
    const p = k % 3 === 0 ? [(r() - 0.5) * 0.9, Y - 0.05, (r() - 0.5) * 0.7] : [(r() - 0.5) * 0.9, 0.2 + r() * 0.65, s * (Z - 0.04)];
    randomCard(G, r, p, 0.62, LEAF_UV, [0, Y * 0.45, 0], [0.6, 0.55]);
  }
  return G.geometry();
}

function fernModel() {
  const G = new Geo(), r = rng(73), c = new THREE.Color();
  const us = [0.51, 0.685, 0.86], w = [0.06, 0.2, 0.08], ny = [0.75, 0.9, 0.7];
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * Math.PI * 2 + r() * 0.5, dx = Math.cos(a), dz = Math.sin(a), L = 0.8 + r() * 0.35, rise = 0.45 + r() * 0.2;
    const spine = [[0, 0.03, 0], [dx * L * 0.45, rise, dz * L * 0.45], [dx * L, rise * 0.55, dz * L]];
    const P = (i, s) => [spine[i][0] - dz * w[i] * s, spine[i][1], spine[i][2] + dx * w[i] * s];
    const N = (i) => { const l = Math.hypot(dx * 0.3, ny[i]); return [(dx * 0.3) / l, ny[i] / l, (dz * 0.3) / l]; };
    for (let s = 0; s < 2; s++) {
      for (const [i, side, v] of [[s, -1, 0], [s + 1, -1, 0], [s + 1, 1, 1], [s, -1, 0], [s + 1, 1, 1], [s, 1, 1]]) G.vert(P(i, side), N(i), c.setScalar(0.55 + 0.2 * i), [us[i], v]);
    }
  }
  return G.geometry();
}

function plantMaterial() {
  const mat = paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, map: leafTexture(), alphaTest: 0.5, side: THREE.DoubleSide }), { fade: true, snow: false });
  const base = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, r) => {
    base(shader, r);
    Object.assign(shader.uniforms, WIND, FOLIAGE, PUSH);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aPlant;\nuniform vec4 uPush;\n' + WIND_GLSL + FOLIAGE_GLSL)
      .replace('#include <color_vertex>', [
        '#include <color_vertex>',
        'vColor.rgb = foliageLeaves( vColor.rgb, aPlant.x, aPlant.y, fract( dot( position, vec3( 7.13, 3.71, 5.37 ) ) ) );',
        'vColor.rgb = foliageSnow( vColor.rgb, normalize( mat3( modelMatrix ) * mat3( instanceMatrix ) * normal ).y );',
      ].join('\n'))
      .replace('#include <begin_vertex>', [
        '#include <begin_vertex>',
        '{',
        '  mat3 plantM = mat3( modelMatrix ) * mat3( instanceMatrix );',
        '  vec3 plantAt = ( modelMatrix * vec4( instanceMatrix[ 3 ].xyz, 1.0 ) ).xyz;',
        '  vec3 plantRel = plantM * transformed;',
        '  float plantK = clamp( position.y, 0.0, 1.2 );',
        '  plantK *= plantK;',
        '  vec3 g = windInstanceSample( plantAt, windId( plantAt.xz ) );',
        '  vec3 d = ( uWindDir * ( 0.04 + 0.12 * g.x ) + vec3( -uWindDir.z, 0.0, uWindDir.x ) * 0.06 * g.y ) * plantK * min( plantRel.y + 0.3, 2.0 ) * aPlant.z;',
        '  d += windFlutter( plantRel * 2.0, 0.035 * ( 0.4 + g.z ) * plantK ) * step( uv.x, 0.9 );',
        '  vec2 off = plantAt.xz + plantRel.xz - uPush.xy;',
        '  float dist = length( off );',
        '  float push = uPush.w * ( 1.0 - smoothstep( uPush.z * 0.35, uPush.z, dist ) );',
        '  d.xz += off / max( dist, 0.05 ) * push * plantK * 0.5 * aPlant.z;',
        '  d.y -= push * plantK * 0.2 * aPlant.z;',
        '  transformed += windToLocal( plantM, d );',
        '}',
      ].join('\n'));
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'))
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * 0.45 * dot( uSkyTint, vec3( 0.3, 0.5, 0.2 ) );')
      .replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.a = 0.0;');
  };
  mat.customProgramCacheKey = () => 'paint-fade-plant';
  return mat;
}

/** Builds the plant meshes and the data's shrubs and hedges; returns the per-frame updater. */
export function addVegetation(data, group) {
  forestIndex(data);
  const veg = data.veg || {};
  const bare = areaTest(data, BARE);
  if (veg.shrubs) decode(veg.shrubs, Math.floor(data.bounds[0]), Math.floor(data.bounds[1]), (x, z, v) => {
    const h = v / 10;
    if (hash(x, z, 11) <= QUALITY.decor + 0.1 && isClear(x, z, 0.6) && !bare(x, z)) addShrub(x, z, { r: Math.min(1.25, Math.max(0.45, h * 0.42)), h: Math.max(0.7, h) });
  });
  for (const hd of veg.hedges || []) addHedge(hd.p, { height: hd.h });
  // The forest filler's understory (world/treefill.js): no colliders, and clear of paths and reserved ground.
  for (const zone of veg.fill?.zones || []) decodePoints(zone.shrubs, Math.floor(data.bounds[0]), Math.floor(data.bounds[1]), (x, z, v) => {
    const h = v / 10;
    if (isClear(x, z, FILL_CLEAR)) addShrub(x, z, { r: Math.min(1.5, Math.max(0.8, h * 0.65)), h, solid: false });
  });

  const mat = plantMaterial();
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: leafTexture(), alphaTest: 0.5, side: THREE.DoubleSide });
  const stiff = [1, 0.3, 1.3];
  const slots = [[bushModel(false), bushModel(true)], [hedgeModel(false), hedgeModel(true)], [fernModel()]].map((pair, kind) => pair.map((geo, lod) => ({ geo, kind, lod, mesh: null, cap: 0, n: 0 })));
  const make = (s, cap) => {
    if (s.mesh) { group.remove(s.mesh); s.mesh.geometry.dispose(); s.mesh.dispose(); }
    const geo = s.geo.clone();
    geo.setAttribute('aPlant', new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3));
    const m = new THREE.InstancedMesh(geo, mat, cap);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.setColorAt(0, new THREE.Color());
    m.frustumCulled = false;
    m.castShadow = s.lod === 0 && s.kind !== FERN;
    m.receiveShadow = true;
    m.customDepthMaterial = depth;
    m.count = 0;
    group.add(m);
    s.mesh = m;
    s.cap = cap;
  };
  for (const pair of slots) for (const s of pair) make(s, POOL);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), scl = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const picks = [];
  let cx = Infinity, cz = Infinity, rev = -1;

  const staged = (s) => {
    const st = (s.stage ||= { m: new Float32Array(0), c: new Float32Array(0), a: new Float32Array(0) });
    if (s.n === st.c.length / 3) {
      const cap = Math.max(64, Math.ceil(s.n * 1.5)), grow = (a, w) => { const b = new Float32Array(cap * w); b.set(a); return b; };
      st.m = grow(st.m, 16);
      st.c = grow(st.c, 3);
      st.a = grow(st.a, 3);
    }
    return st;
  };
  function* refilling(fx, fz) {
    picks.length = 0;
    const NEAR = QUALITY.treeNear * 0.7, FAR = QUALITY.treeFar * 0.85;
    const c = Math.ceil(FAR / CELL), fc = Math.ceil(QUALITY.fernFar / CELL), ix = Math.floor(fx / CELL), iz = Math.floor(fz / CELL);
    let end = until(FOREST_MS);
    const pick = (p) => {
      const d = Math.hypot(p.x - fx, p.z - fz);
      const lod = p.kind === FERN ? (d < QUALITY.fernFar ? 0 : -1) : d < NEAR ? 0 : d < FAR ? 1 : -1;
      if (lod < 0) return;
      picks.push(p, lod);
    };
    for (let i = -c; i <= c; i++) for (let j = -c; j <= c; j++) {
      if (performance.now() >= end) {
        yield;
        end = until(FOREST_MS);
      }
      const k = (ix + i) * 65536 + iz + j, close = Math.abs(i) <= fc && Math.abs(j) <= fc;
      const cell = cells.get(k) || (close && woods.grid.has(k) ? cellOf((ix + i + 0.5) * CELL, (iz + j + 0.5) * CELL) : null);
      if (!cell) continue;
      if (close && !cell.forest) forest(cell);
      for (const p of cell.plants) pick(p);
      if (close && cell.forest) for (const p of cell.forest) pick(p);
    }
    // The pools' instances are staged a slice a frame, then copied in (and pools grown) at once, so nothing shows half-filled.
    end = until(FOREST_MS);
    for (const pair of slots) for (const s of pair) s.n = 0;
    for (let i = 0; i < picks.length; i += 2) {
      if ((i & 63) === 0 && performance.now() >= end) {
        yield;
        end = until(FOREST_MS);
      }
      const p = picks[i], s = slots[p.kind][picks[i + 1]], st = staged(s);
      m4.compose(pos.set(p.x, p.y, p.z), q.setFromAxisAngle(up, p.rot), scl.set(p.sx, p.sy, p.sz)).toArray(st.m, s.n * 16);
      p.color.toArray(st.c, s.n * 3);
      st.a[s.n * 3] = p.plant[0];
      st.a[s.n * 3 + 1] = p.plant[1];
      st.a[s.n * 3 + 2] = stiff[p.kind];
      s.n++;
    }
    const grow = slots.flatMap((pair) => pair.flatMap((s) => (s.n > s.cap ? [[s, Math.ceil(s.n * 1.4)]] : [])));
    const geoBytes = (g) => [g.index, ...Object.values(g.attributes)].reduce((n, a) => n + (a ? a.array.byteLength : 0), 0);
    while (grow.length && !claimUpload(grow.reduce((n, [s, cap]) => n + cap * 88 + geoBytes(s.geo), 0))) yield;
    for (const [s, cap] of grow) make(s, cap);
    for (const pair of slots) for (const s of pair) {
      const m = s.mesh, st = s.stage, aPlant = m.geometry.attributes.aPlant;
      if (st) {
        m.instanceMatrix.array.set(st.m.subarray(0, s.n * 16));
        m.instanceColor.array.set(st.c.subarray(0, s.n * 3));
        aPlant.array.set(st.a.subarray(0, s.n * 3));
      }
      m.count = s.n;
      m.visible = s.n > 0;
      uploadUsed(m, aPlant);
    }
  }

  let job = null;
  return {
    update(focus) {
      if (!focus) return;
      PUSH.uPush.value.set(focus.x, focus.z, 1.1, 1);
      if (!job) {
        if (!dirty && rev === QUALITY.rev && Math.hypot(focus.x - cx, focus.z - cz) < 8) return;
        rev = QUALITY.rev;
        cx = focus.x;
        cz = focus.z;
        dirty = false;
        job = refilling(cx, cz);
      }
      if (job.next().done) job = null;
    },
  };
}
