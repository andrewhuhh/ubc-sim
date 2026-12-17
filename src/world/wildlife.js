import * as THREE from 'three';
import { paintMaterial } from '../render/paint.js';
import { heightAt, WATER_LEVEL, GROUND } from './terrain.js';
import { pointInRing } from './physics.js';
import { treeShape, treeSpec, SPECIES } from './trees.js';
import { hitTargets } from '../core/targets.js';

const RANGE = 105, DROP = 130, GULL_RANGE = 150;
/** Gulls over a fish frenzy: up to `gulls` per frenzy within `see` m of the player, circling `r` m around it and diving to the water. */
const FEED = { gulls: 6, see: 220, r: [3, 9], height: [2.5, 7], join: 120 };
const LAWN = new Set(['grass', 'park', 'garden']);
const WET = new Set(['water', 'pool']);
const TRUNKS = [[0.62, 0.4, 4.8, 3.4], [0.34, 0.22, 4, 2.8], [0.2, 0.14, 1.9, 1.5], [0.62, 0.12, 28], [0.78, 0.12, 20]];
const SHORES = [[-1296, -240, -1322, 0], [-1331, -1012, -1336, -955], [-555, -1743, -411, -1905]];
const TAU = Math.PI * 2;
const rand = Math.random;
const range = (a, b) => a + rand() * (b - a);
const pick = (list) => list[Math.floor(rand() * list.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const floorAt = (x, z) => heightAt(x, z) + GROUND;

const KINDS = {
  gull: { mesh: 'bird', max: 20, sc: [0.75, 0.85], hz: 2.4, flee: 6, code: 1 + 4 * 2, looks: [['#f4f2ec', '#a7b0b9', '#f7f5f0'], ['#efece4', '#9aa4ae', '#f3f0e8']] },
  pigeon: { mesh: 'bird', max: 24, sc: [0.35, 0.4], hz: 7, flee: 4.5, code: 4 * 2, gait: 2.2, walk: 0.55, looks: [['#8d95a3', '#a3abb7', '#6c7c80'], ['#6f7583', '#878e9a', '#5a6a6c'], ['#c2bcb5', '#d4cfc8', '#8d8a8c'], ['#7c6b61', '#a2958b', '#66706f'], ['#8d95a3', '#545a66', '#6c7c80']] },
  crow: { mesh: 'bird', max: 6, sc: [0.42, 0.48], hz: 4.5, flee: 6, code: 0, gait: 1.7, walk: 0.8, hops: true, looks: [['#202229', '#292d38', '#202229']] },
  song: { mesh: 'bird', max: 16, sc: [0.14, 0.17], hz: 11, flee: 3.5, looks: [['#6a5f58', '#5c534d', '#cf6f35', 1], ['#4b4e58', '#55585f', '#dcd6cc', 2], ['#7d6450', '#8a6b4c', '#c9b89c', 0], ['#2a2a2e', '#34312f', '#b4643a', 0]] },
  duck: { mesh: 'duck', max: 10, sc: [0.95, 1.1], flee: 4, code: 1, looks: [['#a29d93', '#6e5a46', '#1f5a3a'], ['#9c9890', '#6a5848', '#245f42'], ['#8a6a4c', '#6b5240', '#7d5e44'], ['#937357', '#6f5643', '#86664a']] },
  squirrel: { mesh: 'squirrel', max: 6, sc: [0.36, 0.4], flee: 5, looks: [['#8c8780', '#a29d94', '#ddd6c8'], ['#2c2b2d', '#3b3937', '#3b3937'], ['#87593a', '#7a5136', '#d8b48a']] },
};

class Grid {
  constructor(cell) {
    this.cell = cell;
    this.map = new Map();
  }
  add(minx, minz, maxx, maxz, v) {
    const c = this.cell;
    for (let ix = Math.floor(minx / c); ix <= Math.floor(maxx / c); ix++) {
      for (let iz = Math.floor(minz / c); iz <= Math.floor(maxz / c); iz++) {
        const k = ix * 65536 + iz;
        if (!this.map.has(k)) this.map.set(k, []);
        this.map.get(k).push(v);
      }
    }
  }
  near(x, z, r, fn) {
    const c = this.cell;
    for (let ix = Math.floor((x - r) / c); ix <= Math.floor((x + r) / c); ix++) {
      for (let iz = Math.floor((z - r) / c); iz <= Math.floor((z + r) / c); iz++) {
        for (const v of this.map.get(ix * 65536 + iz) || []) fn(v);
      }
    }
  }
}

function boundsOf(p) {
  let minx = Infinity, minz = Infinity, maxx = -Infinity, maxz = -Infinity, area = 0;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    minx = Math.min(minx, p[i]); maxx = Math.max(maxx, p[i]);
    minz = Math.min(minz, p[i + 1]); maxz = Math.max(maxz, p[i + 1]);
    area += p[j] * p[i + 1] - p[i] * p[j + 1];
  }
  return { minx, minz, maxx, maxz, area: Math.abs(area) / 2 };
}

function inArea(a, x, z) {
  if (x < a.minx || x > a.maxx || z < a.minz || z > a.maxz) return false;
  let ins = pointInRing(a.p, x, z);
  for (const h of a.h || []) if (pointInRing(h, x, z)) ins = !ins;
  return ins;
}

function samplesIn(a, n) {
  const out = [];
  for (let k = 0; k < n * 10 && out.length < n; k++) {
    const x = range(a.minx, a.maxx), z = range(a.minz, a.maxz);
    if (inArea(a, x, z)) out.push([x, z]);
  }
  return out;
}

function part(geo, matrix, seg, slot) {
  const g = (geo.index ? geo.toNonIndexed() : geo).applyMatrix4(matrix);
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  const n = g.attributes.position.count;
  g.setAttribute('aSeg', new THREE.Float32BufferAttribute(new Float32Array(n * 2).map((_, i) => (i % 2 ? slot : seg)), 2));
  return g;
}

function merge(parts) {
  let n = 0;
  for (const g of parts) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), seg = new Float32Array(n * 2);
  let o = 0;
  for (const g of parts) {
    pos.set(g.attributes.position.array, o * 3);
    seg.set(g.attributes.aSeg.array, o * 2);
    o += g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('aSeg', new THREE.BufferAttribute(seg, 2));
  out.computeVertexNormals();
  out.computeBoundingSphere();
  return out;
}

const M = (x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
const ico = () => new THREE.IcosahedronGeometry(1, 0);
const cube = () => new THREE.BoxGeometry(1, 1, 1);

function wing(side) {
  const g = new THREE.BoxGeometry(0.85, 0.03, 0.32, 3, 1, 1).translate(0.425, 0, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) / 0.85;
    p.setZ(i, p.getZ(i) * (1 - 0.7 * u) - 0.2 * u * u);
    p.setY(i, p.getY(i) * (1 - 0.5 * u));
    p.setX(i, p.getX(i) * side);
  }
  return part(g, M(0.15 * side, 0.44, 0.06), side > 0 ? 1 : 2, 1);
}

function birdGeometry() {
  return merge([
    part(ico(), M(0, 0.32, -0.04, 0.19, 0.17, 0.36), 0, 0),
    part(ico(), M(0, 0.35, 0.15, 0.16, 0.16, 0.19), 0, 2),
    part(ico(), M(0, 0.53, 0.3, 0.12, 0.12, 0.13), 0, 0),
    part(new THREE.ConeGeometry(0.045, 0.16, 4), M(0, 0.51, 0.46, 1, 1, 1, Math.PI / 2), 0, 3),
    part(cube(), M(0.09, 0.56, 0.35, 0.04, 0.045, 0.045), 0, 5),
    part(cube(), M(-0.09, 0.56, 0.35, 0.04, 0.045, 0.045), 0, 5),
    part(cube(), M(0, 0.38, -0.5, 0.2, 0.025, 0.3, -0.15), 3, 1),
    part(cube(), M(0.06, 0.08, 0.04, 0.035, 0.16, 0.035), 4, 4),
    part(cube(), M(-0.06, 0.08, 0.04, 0.035, 0.16, 0.035), 4, 4),
    wing(1),
    wing(-1),
  ]);
}

function duckGeometry() {
  return merge([
    part(ico(), M(0, 0.1, 0, 0.16, 0.11, 0.27), 0, 0),
    part(ico(), M(0, 0.11, 0.15, 0.13, 0.1, 0.12), 0, 0),
    part(ico(), M(0.1, 0.15, -0.03, 0.07, 0.06, 0.2), 0, 1),
    part(ico(), M(-0.1, 0.15, -0.03, 0.07, 0.06, 0.2), 0, 1),
    part(ico(), M(0, 0.15, -0.27, 0.07, 0.04, 0.09, -0.4), 0, 1),
    part(ico(), M(0, 0.2, 0.17, 0.06, 0.08, 0.06), 0, 2),
    part(ico(), M(0, 0.27, 0.2, 0.075, 0.08, 0.09), 0, 2),
    part(cube(), M(0, 0.26, 0.31, 0.05, 0.022, 0.09), 0, 3),
    part(cube(), M(0.06, 0.29, 0.23, 0.015, 0.015, 0.015), 0, 5),
    part(cube(), M(-0.06, 0.29, 0.23, 0.015, 0.015, 0.015), 0, 5),
  ]);
}

function squirrelGeometry() {
  return merge([
    part(ico(), M(0, 0.3, -0.04, 0.17, 0.17, 0.33), 0, 0),
    part(ico(), M(0, 0.25, 0.12, 0.12, 0.12, 0.16), 0, 2),
    part(ico(), M(0, 0.44, 0.3, 0.13, 0.12, 0.17), 0, 0),
    part(cube(), M(0, 0.42, 0.47, 0.05, 0.04, 0.04), 0, 5),
    part(cube(), M(0.085, 0.48, 0.36, 0.035, 0.04, 0.04), 0, 5),
    part(cube(), M(-0.085, 0.48, 0.36, 0.035, 0.04, 0.04), 0, 5),
    part(new THREE.ConeGeometry(0.045, 0.12, 4), M(0.07, 0.58, 0.27), 0, 0),
    part(new THREE.ConeGeometry(0.045, 0.12, 4), M(-0.07, 0.58, 0.27), 0, 0),
    part(ico(), M(0, 0.36, -0.42, 0.13, 0.15, 0.2, -0.7), 5, 1),
    part(ico(), M(0, 0.58, -0.56, 0.18, 0.22, 0.17, 0.2), 5, 1),
    part(ico(), M(0, 0.82, -0.5, 0.17, 0.18, 0.16, 0.6), 5, 1),
    part(ico(), M(0, 0.93, -0.36, 0.11, 0.1, 0.12, 0.9), 5, 1),
    part(cube(), M(0.07, 0.09, 0.17, 0.05, 0.18, 0.05), 6, 0),
    part(cube(), M(-0.07, 0.09, 0.17, 0.05, 0.18, 0.05), 6, 0),
    part(ico(), M(0.12, 0.2, -0.2, 0.07, 0.12, 0.14, 0.3), 7, 0),
    part(ico(), M(-0.12, 0.2, -0.2, 0.07, 0.12, 0.14, 0.3), 7, 0),
    part(cube(), M(0.11, 0.03, -0.14, 0.05, 0.06, 0.16), 7, 0),
    part(cube(), M(-0.11, 0.03, -0.14, 0.05, 0.06, 0.16), 7, 0),
  ]);
}

const VERT_DECL = [
  'attribute vec2 aSeg;',
  'attribute vec3 aPrim;',
  'attribute vec3 aAcc;',
  'attribute vec3 aChest;',
  'attribute vec4 aAnim;',
  'uniform vec3 uTones[ 4 ];',
  'varying vec3 vWlCol;',
  'vec2 wlRot( vec2 v, float a ) { float c = cos( a ), s = sin( a ); return vec2( v.x * c - v.y * s, v.x * s + v.y * c ); }',
  'void wlPose( inout vec3 p, inout vec3 n ) {',
  '  float seg = aSeg.x;',
  '  if ( seg > 0.5 && seg < 2.5 ) {',
  '    float side = seg < 1.5 ? 1.0 : -1.0, s = aAnim.y;',
  '    vec3 piv = vec3( 0.15 * side, 0.44, 0.06 ), q = p - piv;',
  '    float u = clamp( abs( q.x ) / 0.85, 0.0, 1.0 );',
  '    q.x *= mix( 0.5, 1.0, s );',
  '    q.z *= mix( 0.4, 1.0, s );',
  '    float sw = -( 1.0 - s ) * 1.5 * side;',
  '    q.xz = wlRot( q.xz, sw ); n.xz = wlRot( n.xz, sw );',
  '    float fl = side * ( aAnim.z * sin( aAnim.x ) * ( 0.85 + 0.5 * u ) + s * ( 0.2 - 0.32 * u ) - ( 1.0 - s ) * 0.12 );',
  '    q.xy = wlRot( q.xy, fl ); n.xy = wlRot( n.xy, fl );',
  '    p = q + piv;',
  '  } else if ( seg > 2.5 && seg < 3.5 ) {',
  '    p.x *= 1.0 + 0.5 * aAnim.y;',
  '  } else if ( seg > 3.5 && seg < 4.5 ) {',
  '    p.y = mix( p.y, 0.24, aAnim.y * 0.9 );',
  '  } else if ( seg > 4.5 ) {',
  '    vec3 piv = seg < 5.5 ? vec3( 0.0, 0.32, -0.3 ) : vec3( 0.0, 0.17, seg < 6.5 ? 0.17 : -0.2 );',
  '    float a = seg < 5.5 ? -0.75 * aAnim.y + 0.3 * aAnim.z * sin( aAnim.x * 0.6 ) : 0.9 * aAnim.y * sin( aAnim.x + ( seg < 6.5 ? 0.0 : 2.4 ) );',
  '    vec3 q = p - piv;',
  '    q.yz = wlRot( q.yz, a ); n.yz = wlRot( n.yz, a );',
  '    p = q + piv;',
  '  }',
  '}',
].join('\n');

const NORMAL_POSE = [
  'vec3 objectNormal = vec3( normal );',
  'vec3 wlPos = vec3( position );',
  'wlPose( wlPos, objectNormal );',
  '#ifdef USE_TANGENT',
  'vec3 objectTangent = vec3( tangent.xyz );',
  '#endif',
].join('\n');

const BEGIN_POSE = [
  'vec3 transformed = wlPos;',
  '{',
  '  float slot = aSeg.y;',
  '  vec3 col = aPrim;',
  '  if ( slot > 0.5 ) col = aAcc;',
  '  if ( slot > 1.5 ) col = aChest;',
  '  if ( slot > 2.5 ) col = uTones[ int( mod( aAnim.w, 4.0 ) + 0.5 ) ];',
  '  if ( slot > 3.5 ) col = uTones[ int( floor( aAnim.w / 4.0 + 0.01 ) ) ];',
  '  if ( slot > 4.5 ) col = uTones[ 0 ];',
  '  if ( aSeg.x > 0.5 && aSeg.x < 2.5 ) col = mix( aAcc, aAcc * 0.2, smoothstep( 0.62, 0.95, ( abs( position.x ) - 0.15 ) / 0.85 ) );',
  '  vWlCol = col;',
  '}',
].join('\n');

function wildlifeMaterial() {
  const mat = paintMaterial(new THREE.MeshStandardMaterial({ roughness: 0.85, flatShading: true }));
  const base = mat.onBeforeCompile;
  const tones = { value: ['#2b2a2d', '#e6b43c', '#d08a86', '#d9773a'].map((c) => new THREE.Color(c)) };
  mat.onBeforeCompile = (shader, renderer) => {
    base(shader, renderer);
    shader.uniforms.uTones = tones;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERT_DECL)
      .replace('#include <beginnormal_vertex>', NORMAL_POSE)
      .replace('#include <begin_vertex>', BEGIN_POSE);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWlCol;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vWlCol;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * 0.3 * dot( uSkyTint, vec3( 0.3, 0.5, 0.2 ) );');
  };
  mat.customProgramCacheKey = () => 'paint-wildlife';
  return mat;
}

function herd(geometry, material, cap, name) {
  const mesh = new THREE.InstancedMesh(geometry, material, cap);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  for (const [key, size] of [['aPrim', 3], ['aAcc', 3], ['aChest', 3], ['aAnim', 4]]) {
    const attr = new THREE.InstancedBufferAttribute(new Float32Array(cap * size), size);
    attr.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute(key, attr);
  }
  mesh.count = 0;
  mesh.visible = false;
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.name = name;
  return mesh;
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();

export class Wildlife {
  constructor({ scene, data, physics, sound, frenzies = () => [] }) {
    this.sound = sound;
    this.frenzies = frenzies;
    this.live = [];
    this.quackClock = 8;
    this.quackAt = 0;
    this.physics = physics;
    this.time = 0;
    this.spawnClock = 0;
    this.gullClock = 4;
    this.cooClock = 6;
    this.flutterAt = 0;
    this.last = null;
    this.speed = 0;

    this.areas = new Grid(60);
    const sand = [], plazas = [];
    this.ponds = new Grid(100);
    for (const a of data.areas) {
      const b = { t: a.t, p: a.p, h: a.h, ...boundsOf(a.p) };
      this.areas.add(b.minx, b.minz, b.maxx, b.maxz, b);
      if (a.t === 'water' && b.area > 150) this.ponds.add(b.minx, b.minz, b.maxx, b.maxz, b);
      if (a.t === 'sand') sand.push(b);
      if (a.t === 'plaza') plazas.push(b);
    }
    this.trees = new Grid(40);
    for (const t of data.trees) this.trees.add(t[0], t[1], t[0], t[1], t);

    this.ground = new Grid(50);
    for (const a of plazas) {
      for (const [x, z] of samplesIn(a, clamp(Math.round(a.area / 300), 1, 14))) if (this.open(x, z)) this.ground.add(x, z, x, z, { x, z, r: 2.8 });
    }
    for (const r of data.roads) {
      if (!/^Main Mall/.test(r.n || '') || r.w < 5) continue;
      for (let i = 0; i + 3 < r.p.length; i += 2) {
        const ax = r.p[i], az = r.p[i + 1], bx = r.p[i + 2], bz = r.p[i + 3], len = Math.hypot(bx - ax, bz - az);
        for (let s = rand() * 14; s < len; s += 14) {
          const o = (rand() - 0.5) * r.w * 0.6, x = ax + ((bx - ax) * s) / len - ((bz - az) / len) * o, z = az + ((bz - az) * s) / len + ((bx - ax) / len) * o;
          if (this.open(x, z)) this.ground.add(x, z, x, z, { x, z, r: Math.min(2.8, r.w * 0.4) });
        }
      }
    }

    this.shore = new Grid(100);
    const anchor = (x, z, area) => {
      let best = null;
      for (let k = 0; k < 16; k++) {
        const dx = Math.cos((k / 16) * TAU), dz = Math.sin((k / 16) * TAU);
        for (let d = 10; d <= 70 && (!best || d < best.d); d += 10) {
          if (heightAt(x + dx * d, z + dz * d) < WATER_LEVEL - 0.5) { best = { d, dx, dz }; break; }
        }
      }
      if (!best) return;
      let lx = x, lz = z;
      for (let k = 0; k < 15 && heightAt(lx, lz) < WATER_LEVEL + 0.3; k++) { lx -= best.dx * 2; lz -= best.dz * 2; }
      if (heightAt(lx, lz) < WATER_LEVEL + 0.3) return;
      this.shore.add(x, z, x, z, { x, z, sx: best.dx, sz: best.dz, lx, lz, area });
    };
    for (const a of sand) for (const [x, z] of samplesIn(a, clamp(Math.round(a.area / 1500), 1, 8))) anchor(x, z, a);
    for (const [ax, az, bx, bz] of SHORES) {
      const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 30));
      for (let i = 0; i <= n; i++) anchor(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n, null);
    }

    this.rails = new Grid(100);
    for (const r of data.roads) {
      if (r.t !== 'steps' || !/Trail|Admiralty/i.test(r.n || '')) continue;
      const w = Math.min(Math.max(r.w, 1.4), 4);
      let run = 0;
      for (let i = 0; i + 3 < r.p.length; i += 2) {
        const ax = r.p[i], az = r.p[i + 1], bx = r.p[i + 2], bz = r.p[i + 3], len = Math.hypot(bx - ax, bz - az);
        if (len < 0.2) continue;
        const ux = (bx - ax) / len, uz = (bz - az) / len, n = Math.max(1, Math.round(len / 0.5));
        for (let k = 0; k < n; k++) {
          if ((run += len / n) < 2.4) continue;
          run = 0;
          const t = (k + 0.5) / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t;
          for (const side of [-1, 1]) {
            const o = side * (w / 2 + 0.06), px = x - uz * o, pz = z + ux * o;
            this.rails.add(px, pz, px, pz, { x: px, y: heightAt(px, pz) + 1.05, z: pz });
          }
        }
      }
    }

    const material = wildlifeMaterial();
    material.userData.instanced = true;
    this.materials = [material];
    this.agents = [];
    const caps = { bird: 0, duck: 0, squirrel: 0 };
    for (const [name, K] of Object.entries(KINDS)) {
      K.name = name;
      for (let i = 0; i < K.max; i++) {
        const a = { K, on: false, st: '', x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, roll: 0, ph: rand() * TAU, spread: 0, amp: 0, hop: 0, seed: rand() * 100 };
        a.target = { id: name + '-' + i, name: 'the ' + name, position: new THREE.Vector3(), radius: 0.1, height: 0.2, heading: 0, hit: (info) => this.shot(a, info) };
        this.agents.push(a);
      }
      caps[K.mesh] += K.max;
    }
    this.birds = herd(birdGeometry(), material, caps.bird, 'wildlife-birds');
    this.squirrels = herd(squirrelGeometry(), material, caps.squirrel, 'wildlife-squirrels');
    this.ducks = herd(duckGeometry(), material, caps.duck, 'wildlife-ducks');
    scene.add(this.birds, this.squirrels, this.ducks);
    hitTargets.add(this);
  }

  targets() {
    const out = [];
    for (const a of this.agents) if (a.on) out.push(a.target);
    return out;
  }

  near(p) {
    for (const a of this.agents) if (a.on && Math.hypot(a.x - p.x, a.y - p.y, a.z - p.z) < a.K.flee) this.startle(a, p.x, p.z);
  }

  shot(a, info) {
    _c.set(info.color);
    for (const [rgb, k] of [[a.prim, 0.45], [a.chest, 0.6]]) {
      rgb[0] += (_c.r - rgb[0]) * k;
      rgb[1] += (_c.g - rgb[1]) * k;
      rgb[2] += (_c.b - rgb[2]) * k;
    }
    this.startle(a, info.point.x - info.dir.x * 10, info.point.z - info.dir.z * 10);
    if (a.K.name === 'gull' && this.sound.live()) this.gullCry(a.x, a.z, 0.9);
    return 'hit';
  }

  startle(a, x, z) {
    const st = a.st;
    if (a.K.name === 'gull') {
      if (st === 'stand' || st === 'land') this.takeOff(a);
      else Object.assign(a, { flap: true, ft: range(1.2, 2), vy: 3 });
    } else if (a.K.name === 'duck') {
      if (st !== 'flee') this.paddleOff(a, x, z);
    } else if (a.K.name === 'song') {
      if (st === 'perch' || st === 'hop') this.flit(a, x, z);
    } else if (a.K.name === 'squirrel') {
      if (st === 'sit' || st === 'dart') this.bolt(a);
      else if (st !== 'cling' || a.y < floorAt(a.tree[0], a.tree[1]) + a.top - 0.3) Object.assign(a, { st: 'climb', ch: a.top, fleeing: true });
    } else if (st === 'peck' || st === 'walk') this.scatter(a, x, z);
  }

  takeOff(a) {
    a.st = 'soar';
    a.t = range(25, 60);
    a.vy = 3;
    a.flap = true;
    a.ft = range(1.2, 2);
    a.gx = null;
    this.circleOver(a, a.anchor);
    a.cy = Math.max(a.cy, a.y + 6);
  }

  bolt(a) {
    if (a.fleeing) return;
    a.fleeing = true;
    const ang = Math.atan2(a.x - a.tree[0], a.z - a.tree[1]);
    Object.assign(a, { st: 'dart', gx: a.tree[0] + Math.sin(ang) * (a.trunk + 0.1), gz: a.tree[1] + Math.cos(ang) * (a.trunk + 0.1), climb: true, pause: 0, burst: 5, rate: 5 });
  }

  areaIs(x, z, set) {
    let hit = false;
    this.areas.near(x, z, 0, (a) => { if (!hit && set.has(a.t) && inArea(a, x, z)) hit = true; });
    return hit;
  }

  open(x, z) {
    return heightAt(x, z) > WATER_LEVEL + 0.3 && !this.physics.buildingAt(x, z) && !this.areaIs(x, z, WET);
  }

  spotNear(x, z, r) {
    for (let k = 0; k < 6; k++) {
      const a = rand() * TAU, d = Math.sqrt(rand()) * r, sx = x + Math.cos(a) * d, sz = z + Math.sin(a) * d;
      if (this.open(sx, sz)) return [sx, sz];
    }
    return null;
  }

  dress(a, K) {
    const look = pick(K.looks);
    a.prim = _c.set(look[0]).toArray([]);
    a.acc = _c.set(look[1]).toArray([]);
    a.chest = _c.set(look[2]).toArray([]);
    a.code = look[3] ?? K.code ?? 0;
    a.sc = range(K.sc[0], K.sc[1]);
    a.on = true;
    a.vx = a.vy = a.vz = 0;
    a.pitch = a.roll = a.hop = a.amp = a.spread = 0;
    a.yaw = rand() * TAU;
    a.air = 0;
    a.st = '';
    a.frenzy = null;
  }

  free(K, n) {
    const out = [];
    for (const a of this.agents) if (a.K === K && !a.on && out.length < n) out.push(a);
    return out;
  }

  populate(px, pz, day, settle) {
    for (const K of Object.values(KINDS)) {
      const night = day < 0.3;
      const feeding = this.live.filter((f) => Math.hypot(f.x - px, f.z - pz) < FEED.see).length;
      const want = K.name === 'gull' ? Math.min(K.max, (night ? 4 : 12) + feeding * FEED.gulls) : night ? (K.name === 'pigeon' || K.name === 'crow' || K.name === 'duck' ? Math.round(K.max / 2) : 0) : K.max;
      let have = 0;
      for (const a of this.agents) if (a.K === K && a.on) have++;
      for (const a of this.agents) {
        if (have <= want) break;
        if (a.K === K && a.on && Math.hypot(a.x - px, a.z - pz) > 70) { a.on = false; have--; }
      }
      for (let tries = settle ? 12 : 1; tries > 0 && have < want; tries--) have += this.spawn(K, px, pz, settle, want - have);
    }
  }

  spawn(K, px, pz, settle, room) {
    if (K.name === 'gull') {
      const f = this.live.find((f) => Math.hypot(f.x - px, f.z - pz) < FEED.see && this.feeding(f) < FEED.gulls);
      if (f) {
        const a = this.free(K, 1)[0], ang = rand() * TAU, out = range(50, 80);
        this.dress(a, K);
        a.anchor = this.anchorNear(f.x, f.z);
        Object.assign(a, { x: f.x + Math.cos(ang) * out, y: Math.max(heightAt(f.x, f.z), WATER_LEVEL) + range(14, 22), z: f.z + Math.sin(ang) * out, spread: 1, amp: 1 });
        this.feed(a, f);
        return 1;
      }
      const list = [];
      this.shore.near(px, pz, GULL_RANGE, (s) => { if (Math.hypot(s.x - px, s.z - pz) < GULL_RANGE) list.push(s); });
      if (!list.length) return 0;
      const a = this.free(K, 1)[0];
      this.dress(a, K);
      const s1 = pick(list), s2 = pick(list);
      a.anchor = Math.hypot(s1.x - px, s1.z - pz) < Math.hypot(s2.x - px, s2.z - pz) ? s1 : s2;
      this.circleOver(a, a.anchor);
      a.st = 'soar';
      a.t = range(10, 45);
      a.ft = 0;
      return 1;
    }
    if (K.name === 'pigeon' || K.name === 'crow') {
      const list = [];
      this.ground.near(px, pz, RANGE, (s) => { const d = Math.hypot(s.x - px, s.z - pz); if (d < RANGE && (settle || d > 12)) list.push(s); });
      if (!list.length) return 0;
      const home = { ...pick(list), dir: rand() < 0.5 ? 1 : -1 };
      const flock = this.free(K, Math.min(room, K.name === 'pigeon' ? 3 + Math.floor(rand() * 5) : 1 + Math.floor(rand() * 2)));
      const far = Math.hypot(home.x - px, home.z - pz) > 55;
      for (const a of flock) {
        const spot = this.spotNear(home.x, home.z, home.r) || [home.x, home.z];
        this.dress(a, K);
        a.home = home;
        if (settle || far) {
          [a.x, a.z] = spot;
          a.y = floorAt(a.x, a.z);
          a.st = 'peck';
          a.t = range(0.5, 4);
        } else {
          this.arriveFrom(a, spot[0], floorAt(spot[0], spot[1]), spot[1], range(16, 24), range(9, 14));
        }
      }
      return flock.length;
    }
    if (K.name === 'duck') return this.spawnDucks(K, px, pz, room);
    if (K.name === 'song') {
      const list = [];
      this.trees.near(px, pz, RANGE, (t) => { const d = Math.hypot(t[0] - px, t[1] - pz); if (d < RANGE && (settle || d > 15)) list.push(t); });
      if (!list.length) return 0;
      const tree = pick(list), birds = this.free(K, Math.min(room, rand() < 0.35 ? 2 : 1));
      const far = Math.hypot(tree[0] - px, tree[1] - pz) > 50;
      for (const a of birds) {
        this.dress(a, K);
        const p = this.perchOn(tree);
        if (settle || far) {
          Object.assign(a, { x: p.x, y: p.y, z: p.z, st: 'perch', t: range(0.5, 4), tree });
        } else {
          this.arriveFrom(a, p.x, p.y, p.z, range(8, 14), range(3, 6));
          a.st = 'flit';
          a.tree = tree;
        }
      }
      return birds.length;
    }
    const list = [];
    this.trees.near(px, pz, RANGE, (t) => { const d = Math.hypot(t[0] - px, t[1] - pz); if (d < RANGE && (settle || d > 35) && d > 8) list.push(t); });
    for (let k = 0; k < 8 && list.length; k++) {
      const tree = pick(list);
      const lawn = [0, 1, 2, 3].some((i) => this.areaIs(tree[0] + Math.cos(i * 1.57) * 4, tree[1] + Math.sin(i * 1.57) * 4, LAWN));
      if (!lawn) continue;
      const spot = this.spotNear(tree[0], tree[1], 7);
      if (!spot) continue;
      const a = this.free(K, 1)[0];
      this.dress(a, K);
      this.adopt(a, tree);
      [a.x, a.z] = spot;
      a.y = floorAt(a.x, a.z);
      a.st = 'sit';
      a.t = range(0.5, 3);
      return 1;
    }
    return 0;
  }

  feeding(f) {
    let n = 0;
    for (const a of this.agents) if (a.on && a.frenzy === f.id) n++;
    return n;
  }

  anchorNear(x, z) {
    let best = null, bd = GULL_RANGE;
    this.shore.near(x, z, GULL_RANGE, (s) => { const d = Math.hypot(s.x - x, s.z - z); if (d < bd) { bd = d; best = s; } });
    return best;
  }

  feed(a, f) {
    Object.assign(a, { st: 'swarm', frenzy: f.id, fx: f.x, fz: f.z, cr: range(...FEED.r), cy: Math.max(heightAt(f.x, f.z), WATER_LEVEL) + range(...FEED.height), dir: rand() < 0.5 ? 1 : -1, dive: range(1, 5), diving: 0, gx: null });
    a.w = range(6, 8.5) / a.cr;
    a.ang = Math.atan2(a.z - f.z, a.x - f.x);
  }

  /** A flock of 2 to 4 ducks on a pond near (px, pz), or now and then a pair off the beach. */
  spawnDucks(K, px, pz, room) {
    const ponds = [];
    this.ponds.near(px, pz, RANGE, (p) => { if (!ponds.includes(p) && Math.hypot((p.minx + p.maxx) / 2 - px, (p.minz + p.maxz) / 2 - pz) < RANGE + 40) ponds.push(p); });
    let home = null;
    if (ponds.length && rand() < 0.85) {
      const pond = pick(ponds), spot = this.pondSpot(pond, pond.minx, pond.minz, pond.maxx, pond.maxz);
      if (spot) home = { pond, x: spot[0], z: spot[1] };
    } else {
      const list = [];
      this.shore.near(px, pz, RANGE, (s) => list.push(s));
      if (list.length) {
        const s = pick(list), x = s.x + s.sx * range(8, 22), z = s.z + s.sz * range(8, 22);
        if (heightAt(x, z) < WATER_LEVEL - 0.4) home = { x, z };
      }
    }
    if (!home || Math.hypot(home.x - px, home.z - pz) < 15) return 0;
    const flock = this.free(K, Math.min(room, home.pond ? 2 + Math.floor(rand() * 3) : 2));
    for (const a of flock) {
      this.dress(a, K);
      a.home = home;
      a.x = home.x + range(-1.5, 1.5);
      a.z = home.z + range(-1.5, 1.5);
      if (!this.duckWater(a, a.x, a.z)) [a.x, a.z] = [home.x, home.z];
      Object.assign(a, { st: 'rest', t: range(1, 6), dab: 0, y: this.duckLevel(a) });
    }
    return flock.length;
  }

  pondSpot(pond, minx, minz, maxx, maxz) {
    for (let k = 0; k < 10; k++) {
      const x = range(minx, maxx), z = range(minz, maxz);
      if ([[0, 0], [1.6, 0], [-1.6, 0], [0, 1.6], [0, -1.6]].every(([ox, oz]) => inArea(pond, x + ox, z + oz))) return [x, z];
    }
    return null;
  }

  duckWater(a, x, z) {
    return a.home.pond ? inArea(a.home.pond, x, z) && inArea(a.home.pond, x + 1, z) && inArea(a.home.pond, x - 1, z) && inArea(a.home.pond, x, z + 1) && inArea(a.home.pond, x, z - 1) : heightAt(x, z) < WATER_LEVEL - 0.3;
  }

  duckLevel(a) {
    return (a.home.pond ? heightAt(a.x, a.z) + 0.06 : WATER_LEVEL) - 0.04 + Math.sin(this.time * 2 + a.seed) * 0.008;
  }

  paddleOff(a, px, pz) {
    const away = Math.atan2(a.x - px, a.z - pz), d = Math.hypot(a.x - px, a.z - pz);
    for (let k = 0; k < 5; k++) {
      const ang = away + range(-0.6, 0.6), x = a.x + Math.sin(ang) * range(5, 9), z = a.z + Math.cos(ang) * range(5, 9);
      if (!this.duckWater(a, x, z)) continue;
      Object.assign(a, { st: 'flee', gx: x, gz: z, dab: 0 });
      if (this.time > this.quackAt) this.quack(a.x, a.z, Math.max(0.2, 1 - d / 30));
      return;
    }
  }

  duck(a, dt, px, pz) {
    if (a.st !== 'flee' && Math.hypot(a.x - px, a.z - pz) < a.K.flee + Math.min(3, this.speed * 0.3)) this.paddleOff(a, px, pz);
    if (a.st === 'rest') {
      a.t -= dt;
      a.dab -= dt;
      if (a.dab <= 0 && rand() < dt * 0.15) a.dab = range(1.2, 2.4);
      if (a.t <= 0) {
        const h = a.home, spot = h.pond ? this.pondSpot(h.pond, h.x - 10, h.z - 10, h.x + 10, h.z + 10) : [h.x + range(-12, 12), h.z + range(-12, 12)];
        if (spot && this.duckWater(a, spot[0], spot[1])) Object.assign(a, { st: 'swim', gx: spot[0], gz: spot[1] });
        else a.t = range(1, 3);
      }
    } else if (this.walk(a, a.gx, a.gz, a.st === 'flee' ? 1.1 : 0.28, dt) === 0) {
      Object.assign(a, { st: 'rest', t: range(3, 10) });
    }
    a.pitch += ((a.dab > 0 ? 1.25 : 0) - a.pitch) * Math.min(1, dt * 5);
    a.roll = Math.sin(this.time * 1.7 + a.seed) * 0.05;
    a.y = this.duckLevel(a) + (a.dab > 0 ? 0.08 * a.sc : 0);
  }

  circleOver(a, s) {
    a.cx = s.x + s.sx * range(6, 35);
    a.cz = s.z + s.sz * range(6, 35);
    a.cr = range(10, 28);
    a.cy = Math.max(heightAt(a.cx, a.cz), WATER_LEVEL) + range(5, 16);
    a.dir = rand() < 0.5 ? 1 : -1;
    a.w = range(6.5, 9) / a.cr;
    if (a.st !== 'soar' && a.st !== 'stand') {
      a.ang = rand() * TAU;
      a.x = a.cx + Math.cos(a.ang) * a.cr;
      a.z = a.cz + Math.sin(a.ang) * a.cr;
      a.y = a.cy;
      a.vx = -Math.sin(a.ang) * a.dir * a.cr * a.w;
      a.vz = Math.cos(a.ang) * a.dir * a.cr * a.w;
      a.yaw = Math.atan2(a.vx, a.vz);
      a.spread = 1;
    } else {
      a.ang = Math.atan2(a.z - a.cz, a.x - a.cx);
    }
  }

  arriveFrom(a, x, y, z, out, up) {
    let ang = rand() * TAU;
    for (let k = 0; k < 6 && this.physics.buildingAt(x + Math.cos(ang) * out, z + Math.sin(ang) * out); k++) ang += 1.1;
    a.x = x + Math.cos(ang) * out;
    a.z = z + Math.sin(ang) * out;
    a.y = y + up;
    a.vx = -Math.cos(ang) * 5;
    a.vz = -Math.sin(ang) * 5;
    a.yaw = Math.atan2(a.vx, a.vz);
    a.spread = 1;
    a.amp = 1;
    a.lx = x; a.ly = y; a.lz = z;
    a.st = 'land';
  }

  perchOn(t) {
    const s = treeShape(t, heightAt(t[0], t[1]) - 0.15), th = rand() * TAU;
    let y, r;
    if (s.cone) {
      const f = range(0.3, 0.7);
      y = s.y0 + (s.y1 - s.y0) * f;
      r = s.r * (1 - f) * 0.95;
    } else {
      const phi = range(0.2, 0.85);
      y = s.cy + s.ry * Math.sin(phi);
      r = s.rx * Math.cos(phi);
    }
    return { x: s.x + Math.cos(th) * r, y, z: s.z + Math.sin(th) * r };
  }

  adopt(a, tree) {
    const { sp, s, sy } = treeSpec(tree), T = TRUNKS[sp];
    a.tree = tree;
    a.girth = [T[0] * s, T[1] * s, T[2] * sy];
    a.trunk = a.girth[0];
    a.top = clamp((T[3] ?? SPECIES[sp].base) * sy * 0.85, 1.2, 5);
  }

  girth(a, h) {
    const [r0, r1, th] = a.girth;
    return r0 + (r1 - r0) * clamp(h / th, 0, 1) + 0.03;
  }

  steer(a, tx, ty, tz, speed, k, dt) {
    const dx = tx - a.x, dy = ty - a.y, dz = tz - a.z, d = Math.hypot(dx, dy, dz) || 1e-6, f = 1 - Math.exp(-k * dt);
    a.vx += ((dx / d) * speed - a.vx) * f;
    a.vy += ((dy / d) * speed - a.vy) * f;
    a.vz += ((dz / d) * speed - a.vz) * f;
    const step = Math.hypot(a.vx, a.vy, a.vz) * dt;
    if (step >= d) {
      a.x = tx; a.y = ty; a.z = tz;
    } else {
      a.x += a.vx * dt; a.y += a.vy * dt; a.z += a.vz * dt;
    }
    const h = Math.hypot(a.vx, a.vz);
    if (h > 0.3) {
      const turn = wrap(Math.atan2(a.vx, a.vz) - a.yaw);
      a.yaw += turn * Math.min(1, dt * 6);
      a.roll += (clamp(-turn * 1.6, -0.7, 0.7) - a.roll) * Math.min(1, dt * 4);
    }
    a.pitch += (clamp(-Math.atan2(a.vy, h) * 0.6, -0.5, 0.5) - a.pitch) * Math.min(1, dt * 5);
    return d;
  }

  walk(a, tx, tz, speed, dt) {
    const dx = tx - a.x, dz = tz - a.z, d = Math.hypot(dx, dz);
    if (d < 0.05) return 0;
    const s = Math.min(d, speed * dt);
    a.x += (dx / d) * s;
    a.z += (dz / d) * s;
    a.yaw += wrap(Math.atan2(dx, dz) - a.yaw) * Math.min(1, dt * 8);
    return d - s;
  }

  settle(a, dt, spread = 0) {
    a.spread += (spread - a.spread) * Math.min(1, dt * 7);
    a.amp += (0 - a.amp) * Math.min(1, dt * 8);
    a.roll += (0 - a.roll) * Math.min(1, dt * 8);
  }

  scatter(a, px, pz) {
    let n = 0;
    for (const b of this.agents) {
      if (!b.on || b.home !== a.home || (b.st !== 'peck' && b.st !== 'walk')) continue;
      let dx = b.x - px, dz = b.z - pz;
      const d = Math.hypot(dx, dz) || 1, j = range(-0.6, 0.6);
      [dx, dz] = [(dx / d) * Math.cos(j) - (dz / d) * Math.sin(j), (dx / d) * Math.sin(j) + (dz / d) * Math.cos(j)];
      b.st = 'up';
      b.delay = b === a ? 0 : range(0.05, 0.4);
      b.t = range(1.3, 2.2);
      b.tx = b.x + dx * range(10, 16);
      b.tz = b.z + dz * range(10, 16);
      b.ty = floorAt(b.x, b.z) + range(8, 13);
      b.vx = dx * 1.5; b.vz = dz * 1.5; b.vy = 2;
      n++;
    }
    if (n && this.time > this.flutterAt) {
      this.flutterAt = this.time + 1.5;
      this.flutter(a.x, a.z, n);
    }
  }

  gull(a, dt, px, py, pz) {
    a.ph += dt * TAU * a.K.hz;
    if (a.frenzy != null && !this.live.some((f) => f.id === a.frenzy)) {
      a.frenzy = null;
      if (a.anchor) this.takeOff(a);
      else {
        const out = rand() * TAU;
        Object.assign(a, { st: 'leave', lx: a.x + Math.cos(out) * 300, ly: a.y + range(25, 40), lz: a.z + Math.sin(out) * 300, t: 25, flap: true });
      }
    }
    if (a.st === 'swarm') {
      a.ang += a.w * a.dir * dt;
      a.dive -= dt;
      if (a.dive <= 0 && !a.diving) a.diving = 1.4;
      let ty = a.cy + Math.sin(this.time * 0.8 + a.seed) * 0.8;
      if (a.diving > 0) {
        a.diving -= dt;
        ty = a.diving > 0.6 ? Math.max(heightAt(a.fx, a.fz), WATER_LEVEL) + 0.3 : a.cy;
        if (a.diving <= 0) {
          a.diving = 0;
          a.dive = range(2, 7);
        }
      }
      const lead = a.ang + 0.5 * a.dir, cr = a.diving > 0.6 ? a.cr * 0.5 : a.cr;
      this.steer(a, a.fx + Math.cos(lead) * cr, ty, a.fz + Math.sin(lead) * cr, cr * a.w + 1, 2.4, dt);
      a.spread += (1 - a.spread) * Math.min(1, dt * 4);
      a.amp += ((a.diving > 0 ? 0.3 : 0.75) - a.amp) * Math.min(1, dt * 3);
      return;
    }
    if (a.st === 'leave') {
      this.steer(a, a.lx, a.ly, a.lz, 9, 1.2, dt);
      a.amp += (0.8 - a.amp) * Math.min(1, dt * 3);
      a.spread += (1 - a.spread) * Math.min(1, dt * 4);
      if ((a.t -= dt) <= 0) a.on = false;
      return;
    }
    if (a.st === 'soar' && rand() < dt * 0.2) {
      const f = this.live.find((f) => Math.hypot(f.x - a.x, f.z - a.z) < FEED.join && this.feeding(f) < FEED.gulls + 2);
      if (f) this.feed(a, f);
    }
    if (a.st === 'soar') {
      a.ang += a.w * a.dir * dt;
      const lead = a.ang + 0.5 * a.dir;
      this.steer(a, a.cx + Math.cos(lead) * a.cr, a.cy + Math.sin(this.time * 0.3 + a.seed) * 2, a.cz + Math.sin(lead) * a.cr, a.cr * a.w, 1.6, dt);
      a.ft -= dt;
      if (a.ft <= 0) {
        a.flap = !a.flap;
        a.ft = a.flap ? range(0.8, 1.8) : range(2.5, 7);
      }
      a.spread += (1 - a.spread) * Math.min(1, dt * 4);
      a.amp += ((a.flap ? 1 : 0.05) - a.amp) * Math.min(1, dt * 3);
      a.t -= dt;
      if (a.t <= 0) {
        a.t = range(25, 60);
        if (rand() < 0.5) this.gullLanding(a);
      }
    } else if (a.st === 'land') {
      const d = this.steer(a, a.lx, a.ly, a.lz, clamp(d0(a) * 0.8, 1.4, 9), 2.2, dt);
      a.amp += ((d < 5 ? 1 : 0.15) - a.amp) * Math.min(1, dt * 4);
      if (d < 0.08) Object.assign(a, { st: 'stand', t: range(8, 30), vx: 0, vy: 0, vz: 0, pitch: 0, wt: range(1, 4) });
    } else if (a.st === 'stand') {
      this.settle(a, dt);
      a.pitch += (0 - a.pitch) * Math.min(1, dt * 6);
      a.t -= dt;
      if (!a.rail) {
        a.wt -= dt;
        if (a.wt <= 0) {
          a.wt = range(2, 6);
          const s = this.spotNear(a.x, a.z, 1.5);
          if (s && heightAt(s[0], s[1]) > WATER_LEVEL + 0.25) [a.gx, a.gz] = s;
        }
        if (a.gx != null && this.walk(a, a.gx, a.gz, 0.45, dt) === 0) a.gx = null;
        a.y = floorAt(a.x, a.z);
      }
      if (a.t <= 0 || Math.hypot(a.x - px, a.y - py, a.z - pz) < a.K.flee + Math.min(3, this.speed * 0.2)) this.takeOff(a);
    }
  }

  gullLanding(a) {
    const s = a.anchor;
    if (rand() < 0.35) {
      const posts = [];
      this.rails.near(s.x, s.z, 90, (r) => { if (Math.hypot(r.x - s.x, r.z - s.z) < 90) posts.push(r); });
      if (posts.length) {
        const r = pick(posts);
        let taken = false;
        for (const b of this.agents) if (b.on && b !== a && b.st !== 'soar' && b.lx === r.x && b.lz === r.z) taken = true;
        if (!taken) {
          Object.assign(a, { st: 'land', lx: r.x, ly: r.y, lz: r.z, rail: true });
          return;
        }
      }
    }
    let spot = null;
    if (s.area) {
      for (const [x, z] of samplesIn(s.area, 6)) {
        if (Math.hypot(x - s.x, z - s.z) < 60 && heightAt(x, z) > WATER_LEVEL + 0.25 && !this.physics.buildingAt(x, z)) { spot = [x, z]; break; }
      }
    }
    if (!spot) spot = [s.lx + range(-3, 3), s.lz + range(-3, 3)];
    if (heightAt(spot[0], spot[1]) < WATER_LEVEL + 0.25) return;
    Object.assign(a, { st: 'land', lx: spot[0], ly: floorAt(spot[0], spot[1]), lz: spot[1], rail: false });
  }

  grounded(a, dt, px, py, pz) {
    const K = a.K;
    if (a.st === 'peck' || a.st === 'walk') {
      this.settle(a, dt);
      a.y = floorAt(a.x, a.z);
      a.hop = 0;
      if (Math.hypot(a.x - px, a.y - py, a.z - pz) < K.flee + Math.min(3, this.speed * 0.25)) return this.scatter(a, px, pz);
      if (a.st === 'peck') {
        a.t -= dt;
        const peck = Math.max(0, Math.sin(this.time * 9 + a.seed)) ** 3;
        a.pitch += (peck * 0.6 - a.pitch) * Math.min(1, dt * 14);
        if (a.t <= 0) {
          const s = this.spotNear(a.home.x, a.home.z, a.home.r);
          if (s) { [a.gx, a.gz] = s; a.st = 'walk'; } else a.t = range(1, 3);
        }
        return;
      }
      a.ph += dt * TAU * K.gait;
      let speed = K.walk;
      if (K.hops) {
        const s = Math.sin(a.ph);
        speed = s > 0 ? K.walk * 2.4 : 0;
        a.hop = Math.max(0, s) * 0.07;
        a.pitch = 0;
      } else {
        a.pitch = Math.sin(a.ph * 2) * 0.1;
      }
      if (this.walk(a, a.gx, a.gz, speed, dt) === 0) {
        a.st = 'peck';
        a.t = range(1, 4.5);
      }
      return;
    }
    a.ph += dt * TAU * K.hz;
    a.air += dt;
    if (a.st === 'up') {
      if (a.delay > 0) {
        a.delay -= dt;
        a.spread += (1 - a.spread) * Math.min(1, dt * 10);
        return;
      }
      a.spread += (1 - a.spread) * Math.min(1, dt * 8);
      a.amp += (1 - a.amp) * Math.min(1, dt * 8);
      this.steer(a, a.tx, a.ty, a.tz, 7, 3, dt);
      a.y = Math.max(a.y, floorAt(a.x, a.z) + 0.1);
      a.t -= dt;
      if (a.t <= 0) {
        a.st = 'circle';
        a.cr = range(8, 14);
        a.cy = floorAt(a.home.x, a.home.z) + range(8, 13);
        a.ang = Math.atan2(a.z - a.home.z, a.x - a.home.x);
        a.w = range(6, 8) / a.cr;
        a.t = range(5, 10);
      }
    } else if (a.st === 'circle') {
      a.ang += a.w * a.home.dir * dt;
      const lead = a.ang + 0.5 * a.home.dir, tx = a.home.x + Math.cos(lead) * a.cr, tz = a.home.z + Math.sin(lead) * a.cr;
      this.steer(a, tx, Math.max(a.cy, floorAt(tx, tz) + 6), tz, a.cr * a.w, 2, dt);
      a.amp += ((Math.sin(this.time * 0.9 + a.seed) > -0.3 ? 1 : 0.1) - a.amp) * Math.min(1, dt * 4);
      a.t -= dt;
      if (a.t <= 0) {
        if (a.air > 35) this.rehome(a, px, pz);
        const away = Math.hypot(a.home.x - px, a.home.z - pz);
        const spot = away > 10 ? this.spotNear(a.home.x, a.home.z, a.home.r) : null;
        if (spot) Object.assign(a, { st: 'land', lx: spot[0], ly: floorAt(spot[0], spot[1]), lz: spot[1] });
        else a.t = range(3, 6);
      }
    } else if (a.st === 'land') {
      const d = this.steer(a, a.lx, a.ly, a.lz, clamp(d0(a) * 1.1, 1.2, 8), 2.6, dt);
      a.y = Math.max(a.y, floorAt(a.x, a.z));
      a.spread += (1 - a.spread) * Math.min(1, dt * 6);
      a.amp += ((d < 2.5 ? 1 : 0.3) - a.amp) * Math.min(1, dt * 5);
      if (d < 0.08) Object.assign(a, { st: 'peck', t: range(1, 3), vx: 0, vy: 0, vz: 0, air: 0 });
    }
  }

  rehome(a, px, pz) {
    const list = [];
    this.ground.near(a.home.x, a.home.z, 70, (s) => { if (Math.hypot(s.x - px, s.z - pz) > 15 && Math.hypot(s.x - a.home.x, s.z - a.home.z) > 20) list.push(s); });
    if (!list.length) return;
    const home = { ...pick(list), dir: a.home.dir }, old = a.home;
    for (const b of this.agents) if (b.on && b.home === old && b.st === 'circle') { b.home = home; b.air = 0; }
  }

  song(a, dt, px, py, pz) {
    const near = Math.hypot(a.x - px, a.y - py, a.z - pz) < a.K.flee;
    if (a.st === 'perch') {
      this.settle(a, dt);
      a.pitch += (0 - a.pitch) * Math.min(1, dt * 8);
      a.t -= dt;
      if (near || a.t <= 0) {
        if (near || rand() < 0.2) return this.flit(a, px, pz);
        let best = null;
        for (let k = 0; k < 4; k++) {
          const p = this.perchOn(a.tree), d = Math.hypot(p.x - a.x, p.y - a.y, p.z - a.z);
          if (d < 2 && (!best || d < best.d)) best = { ...p, d };
        }
        if (best) Object.assign(a, { st: 'hop', fx: a.x, fy: a.y, fz: a.z, lx: best.x, ly: best.y, lz: best.z, k: 0 });
        else { a.yaw += range(-1.5, 1.5); a.t = range(0.6, 2.5); }
      }
    } else if (a.st === 'hop') {
      a.k = Math.min(1, a.k + dt / 0.3);
      a.x = a.fx + (a.lx - a.fx) * a.k;
      a.z = a.fz + (a.lz - a.fz) * a.k;
      a.y = a.fy + (a.ly - a.fy) * a.k + Math.sin(a.k * Math.PI) * 0.25;
      a.yaw += wrap(Math.atan2(a.lx - a.fx, a.lz - a.fz) - a.yaw) * Math.min(1, dt * 15);
      a.ph += dt * TAU * a.K.hz;
      a.spread = 0.5;
      a.amp = 1;
      if (a.k >= 1) Object.assign(a, { st: 'perch', t: range(0.8, 4) });
    } else {
      a.ph += dt * TAU * a.K.hz;
      const d = this.steer(a, a.lx, a.ly, a.lz, clamp(d0(a) * 2, 1, 6.5), 4, dt);
      const beat = Math.sin(this.time * 6 + a.seed) > -0.2 || d < 1.5;
      a.spread += ((beat ? 1 : 0.15) - a.spread) * Math.min(1, dt * 12);
      a.amp += ((beat ? 1 : 0) - a.amp) * Math.min(1, dt * 12);
      if (d < 0.05) Object.assign(a, { st: 'perch', t: range(1, 4), vx: 0, vy: 0, vz: 0 });
    }
  }

  flit(a, px, pz) {
    const list = [];
    this.trees.near(a.x, a.z, 25, (t) => { if (t !== a.tree && Math.hypot(t[0] - a.x, t[1] - a.z) < 25 && Math.hypot(t[0] - px, t[1] - pz) > 6) list.push(t); });
    a.tree = list.length ? pick(list) : a.tree;
    const p = this.perchOn(a.tree);
    Object.assign(a, { st: 'flit', lx: p.x, ly: p.y, lz: p.z, vy: 2 });
  }

  squirrel(a, dt, px, py, pz) {
    const near = Math.hypot(a.x - px, a.y - py, a.z - pz);
    const ground = floorAt(a.x, a.z);
    a.amp += (0.6 - a.amp) * Math.min(1, dt * 2);
    a.ph += dt * TAU * (a.st === 'dart' && !(a.pause > 0) ? 3.2 : a.st === 'climb' || a.st === 'down' ? 2.4 : 0.8);
    if (a.st === 'sit' || a.st === 'dart') {
      if (near < a.K.flee) this.bolt(a);
    }
    if (a.st === 'sit') {
      a.spread += (0 - a.spread) * Math.min(1, dt * 6);
      a.pitch += (-0.35 - a.pitch) * Math.min(1, dt * 5);
      a.y = ground;
      a.hop = 0;
      a.t -= dt;
      if (a.t <= 0) {
        const r = rand();
        if (r < 0.6) {
          const s = this.spotNear(a.tree[0], a.tree[1], 7);
          if (s) Object.assign(a, { st: 'dart', gx: s[0], gz: s[1], climb: false, pause: 0, burst: range(0.4, 1.1), rate: range(3, 4.5) });
          else a.t = range(1, 3);
        } else if (r < 0.85) {
          const ang = Math.atan2(a.x - a.tree[0], a.z - a.tree[1]);
          Object.assign(a, { st: 'dart', gx: a.tree[0] + Math.sin(ang) * (a.trunk + 0.1), gz: a.tree[1] + Math.cos(ang) * (a.trunk + 0.1), climb: true, pause: 0, burst: range(0.5, 1.2), rate: range(3, 4.5) });
        } else {
          const list = [];
          this.trees.near(a.x, a.z, 16, (t) => { if (t !== a.tree && Math.hypot(t[0] - a.x, t[1] - a.z) < 16) list.push(t); });
          const t = list.length ? pick(list) : null, s = t && this.spotNear(t[0], t[1], 4);
          if (s) Object.assign(a, { st: 'dart', gx: s[0], gz: s[1], climb: false, pause: 0, burst: range(0.6, 1.4), rate: range(3.5, 4.5), retree: true });
          else a.t = range(1, 3);
        }
      }
    } else if (a.st === 'dart') {
      a.y = ground;
      if (a.pause > 0) {
        a.pause -= dt;
        a.spread += (0 - a.spread) * Math.min(1, dt * 10);
        a.pitch += (-0.3 - a.pitch) * Math.min(1, dt * 8);
        a.hop = 0;
        if (a.pause <= 0) a.burst = range(0.5, 1.3);
        return;
      }
      a.burst -= dt;
      if (a.burst <= 0 && !a.fleeing) a.pause = range(0.2, 0.7);
      a.spread += (1 - a.spread) * Math.min(1, dt * 10);
      a.hop = Math.abs(Math.sin(a.ph * 0.5)) * 0.06;
      a.pitch = Math.sin(a.ph) * 0.12;
      if (this.walk(a, a.gx, a.gz, a.rate, dt) === 0) {
        if (a.retree) {
          let best = null, bd = 6;
          this.trees.near(a.x, a.z, 6, (t) => { const d = Math.hypot(t[0] - a.x, t[1] - a.z); if (d < bd) { bd = d; best = t; } });
          if (best) this.adopt(a, best);
          a.retree = false;
        }
        if (a.climb) {
          a.ta = Math.atan2(a.z - a.tree[1], a.x - a.tree[0]);
          a.ch = a.fleeing ? a.top : range(Math.min(1.6, a.top), a.top);
          a.st = 'climb';
        } else {
          a.st = 'sit';
          a.t = range(1.5, 5);
        }
      }
    } else if (a.st === 'climb' || a.st === 'cling' || a.st === 'down') {
      const base = floorAt(a.tree[0], a.tree[1]);
      if (a.st === 'climb') {
        a.y = Math.min(Math.max(a.y, base), base + a.ch);
        a.y += dt * (a.fleeing ? 2.4 : 1.4);
        a.ta += dt * 0.25;
        a.spread = 1;
        if (a.y >= base + a.ch) {
          a.y = base + a.ch;
          a.st = 'cling';
          a.t = range(2, 7);
        }
      } else if (a.st === 'cling') {
        a.spread += (0 - a.spread) * Math.min(1, dt * 6);
        a.t -= dt;
        if (near < 2.5 && a.y < base + a.top - 0.3) { a.ch = a.top; a.st = 'climb'; }
        else if (a.t <= 0 && near > 6) { a.st = 'down'; a.fleeing = false; }
      } else {
        a.y -= dt * 1.1;
        a.spread = 1;
        if (a.y <= base) {
          a.x = a.tree[0] + Math.cos(a.ta) * (a.trunk + 0.45);
          a.z = a.tree[1] + Math.sin(a.ta) * (a.trunk + 0.45);
          a.y = floorAt(a.x, a.z);
          a.pitch = 0;
          a.yaw = Math.atan2(Math.cos(a.ta), Math.sin(a.ta));
          a.st = 'sit';
          a.t = range(0.6, 2);
          return;
        }
      }
      const r = this.girth(a, a.y - base);
      a.x = a.tree[0] + Math.cos(a.ta) * r;
      a.z = a.tree[1] + Math.sin(a.ta) * r;
      const down = a.st === 'down';
      a.yaw = down ? Math.atan2(Math.cos(a.ta), Math.sin(a.ta)) : Math.atan2(-Math.cos(a.ta), -Math.sin(a.ta));
      a.pitch = down ? Math.PI / 2 : -Math.PI / 2;
      a.hop = 0;
    }
  }

  update(dt, pos, day = 1, inside = false) {
    this.time += dt;
    this.live = this.frenzies() || [];
    const px = pos.x, py = pos.y, pz = pos.z;
    const moved = this.last ? Math.hypot(px - this.last.x, pz - this.last.z) : Infinity;
    const jump = moved > 40;
    if (dt > 0 && !jump) this.speed += (moved / dt - this.speed) * Math.min(1, dt * 4);
    this.last = { x: px, z: pz };
    if (jump) for (const a of this.agents) a.on = false;
    this.spawnClock -= dt;
    if (jump || this.spawnClock <= 0) {
      this.spawnClock = 0.4;
      this.populate(px, pz, day, jump);
    }
    if (dt > 0) {
      for (const a of this.agents) {
        if (!a.on) continue;
        const d = Math.hypot(a.x - px, a.z - pz);
        if (d > (a.frenzy != null ? FEED.see + 40 : a.K.name === 'gull' ? GULL_RANGE + 30 : DROP)) { a.on = false; continue; }
        if (a.K.name === 'gull') this.gull(a, dt, px, py, pz);
        else if (a.K.name === 'duck') this.duck(a, dt, px, pz);
        else if (a.K.name === 'song') this.song(a, dt, px, py, pz);
        else if (a.K.name === 'squirrel') this.squirrel(a, dt, px, py, pz);
        else this.grounded(a, dt, px, py, pz);
      }
    }
    this.voices(dt, px, pz, day, inside);
    this.draw(this.birds, 'bird');
    this.draw(this.squirrels, 'squirrel');
    this.draw(this.ducks, 'duck');
  }

  draw(mesh, kind) {
    const g = mesh.geometry, prim = g.attributes.aPrim, acc = g.attributes.aAcc, chest = g.attributes.aChest, anim = g.attributes.aAnim;
    let n = 0;
    for (const a of this.agents) {
      if (!a.on || a.K.mesh !== kind) continue;
      _q.setFromEuler(_e.set(a.pitch, a.yaw, a.roll, 'YXZ'));
      _m.compose(_p.set(a.x, a.y + a.hop, a.z), _q, _s.setScalar(a.sc));
      a.target.position.copy(_p);
      a.target.radius = Math.max(0.1, 0.35 * a.sc);
      a.target.height = 0.6 * a.sc;
      mesh.setMatrixAt(n, _m);
      prim.array.set(a.prim, n * 3);
      acc.array.set(a.acc, n * 3);
      chest.array.set(a.chest, n * 3);
      anim.setXYZW(n, a.ph % (TAU * 64), a.spread, a.amp, a.code);
      n++;
    }
    mesh.count = n;
    mesh.visible = n > 0;
    if (!n) return;
    mesh.instanceMatrix.needsUpdate = true;
    for (const attr of [prim, acc, chest, anim]) attr.needsUpdate = true;
  }

  voices(dt, px, pz, day, inside) {
    this.gullClock -= dt;
    this.cooClock -= dt;
    if (!this.sound.live() || inside || day < 0.3) return;
    const nearest = (test, max) => {
      let best = null, bd = max;
      for (const a of this.agents) {
        if (!a.on || !test(a)) continue;
        const d = Math.hypot(a.x - px, a.z - pz);
        if (d < bd) { bd = d; best = a; }
      }
      return best && { a: best, d: bd };
    };
    if (this.gullClock <= 0) {
      this.gullClock = nearest((a) => a.st === 'swarm', 150) ? range(0.8, 3) : range(4, 12);
      const g = nearest((a) => a.K.name === 'gull', 130);
      if (g) this.gullCry(g.a.x, g.a.z, 1 - g.d / 150);
    }
    this.quackClock -= dt;
    if (this.quackClock <= 0) {
      this.quackClock = range(6, 16);
      const q = nearest((a) => a.K.name === 'duck', 35);
      if (q && this.time > this.quackAt) this.quack(q.a.x, q.a.z, 1 - q.d / 40);
    }
    if (this.cooClock <= 0) {
      this.cooClock = range(5, 13);
      const p = nearest((a) => a.K.name === 'pigeon' && (a.st === 'peck' || a.st === 'walk'), 30);
      if (p) this.coo(p.a.x, p.a.z, 1 - p.d / 36);
    }
  }

  gullCry(x, z, vol) {
    const ctx = this.sound.ctx, out = this.sound.out(this.sound.panTo(x, z), true), t0 = ctx.currentTime + 0.03;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2600;
    lp.connect(out);
    const calls = 1 + Math.floor(rand() * 3), base = range(1050, 1300);
    for (let i = 0; i < calls; i++) {
      const s = t0 + i * range(0.3, 0.4), dur = i === 0 ? 0.42 : range(0.2, 0.26), f0 = base * (i === 0 ? 1 : 1.08);
      const o = ctx.createOscillator(), bp = ctx.createBiquadFilter(), g = ctx.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f0 * 0.72, s);
      o.frequency.exponentialRampToValueAtTime(f0 * 1.12, s + dur * 0.3);
      o.frequency.exponentialRampToValueAtTime(f0 * 0.68, s + dur);
      bp.type = 'bandpass';
      bp.frequency.value = 1700;
      bp.Q.value = 2.2;
      g.gain.setValueAtTime(0, s);
      g.gain.linearRampToValueAtTime(0.05 * vol, s + 0.04);
      g.gain.setValueAtTime(0.05 * vol, s + dur * 0.5);
      g.gain.exponentialRampToValueAtTime(0.0001, s + dur);
      o.connect(bp).connect(g).connect(lp);
      o.start(s);
      o.stop(s + dur + 0.05);
    }
  }

  quack(x, z, vol) {
    if (!this.sound.live()) return;
    this.quackAt = this.time + 1.5;
    const ctx = this.sound.ctx, out = this.sound.out(this.sound.panTo(x, z), true), t0 = ctx.currentTime + 0.03, n = 2 + Math.floor(rand() * 3), f = range(380, 460);
    for (let i = 0; i < n; i++) {
      const s = t0 + i * range(0.2, 0.26), o = ctx.createOscillator(), bp = ctx.createBiquadFilter(), g = ctx.createGain(), v = 0.045 * vol * (1 - i / (n + 1));
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f * 1.1, s);
      o.frequency.exponentialRampToValueAtTime(f * 0.82, s + 0.14);
      bp.type = 'bandpass';
      bp.frequency.value = 1150;
      bp.Q.value = 3;
      g.gain.setValueAtTime(0, s);
      g.gain.linearRampToValueAtTime(v, s + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, s + 0.16);
      o.connect(bp).connect(g).connect(out);
      o.start(s);
      o.stop(s + 0.2);
    }
  }

  coo(x, z, vol) {
    const ctx = this.sound.ctx, out = this.sound.out(this.sound.panTo(x, z), true), t0 = ctx.currentTime + 0.03;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 800;
    lp.connect(out);
    const f = range(290, 340);
    for (const [at, dur, a, b, c, trem] of [[0, 0.22, 0.95, 1.2, 1.1, 0], [0.32, 0.5, 0.9, 1.3, 1.0, 1], [0.92, 0.3, 1.1, 1.05, 0.85, 0]]) {
      const s = t0 + at, o = ctx.createOscillator(), g = ctx.createGain(), amp = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(f * a, s);
      o.frequency.linearRampToValueAtTime(f * b, s + dur * 0.4);
      o.frequency.linearRampToValueAtTime(f * c, s + dur);
      g.gain.setValueAtTime(0, s);
      g.gain.linearRampToValueAtTime(0.03 * vol, s + 0.06);
      g.gain.setValueAtTime(0.03 * vol, s + dur * 0.6);
      g.gain.exponentialRampToValueAtTime(0.0001, s + dur);
      o.connect(amp).connect(g).connect(lp);
      if (trem) {
        const lfo = ctx.createOscillator(), depth = ctx.createGain();
        lfo.frequency.value = 26;
        depth.gain.value = 0.45;
        amp.gain.value = 0.6;
        lfo.connect(depth).connect(amp.gain);
        lfo.start(s);
        lfo.stop(s + dur + 0.05);
      }
      o.start(s);
      o.stop(s + dur + 0.05);
    }
  }

  flutter(x, z, n) {
    if (!this.sound.live() || !this.last) return;
    const d = Math.hypot(x - this.last.x, z - this.last.z);
    if (d > 35) return;
    const ctx = this.sound.ctx, out = this.sound.out(this.sound.panTo(x, z), true), t = ctx.currentTime + 0.02, vol = (1 - d / 40) * Math.min(1, 0.4 + n * 0.12);
    for (let i = 0; i < 9; i++) this.sound.grain(t + i * range(0.05, 0.08), { buffer: this.sound.pink, f: range(700, 1100), q: 0.8, gain: 0.035 * vol * (1 - i / 11), attack: 0.004, decay: 0.045 }, out);
  }
}

function d0(a) {
  return Math.hypot(a.lx - a.x, a.ly - a.y, a.lz - a.z);
}
