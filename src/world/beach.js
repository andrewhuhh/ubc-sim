import * as THREE from 'three';
import { paintMaterial } from '../render/paint.js';
import { WIND, WIND_GLSL } from '../render/wind.js';
import { heightAt, WATER_LEVEL, GROUND } from './terrain.js';
import { pointInRing } from './physics.js';
import { colliders, ARCH } from './colliders.js';
import { soft } from './drawn.js';
import { isClear } from './clear.js';
import { rng } from '../buildings/buildkit.js';
import { BOOT } from '../core/quality.js';

// Shaped after photographs of Wreck Beach: massive bleached driftwood lining the upper beach under the bluff, rocks and
// stumps along the foreshore, and wide wet flats at low tide.
// Generated dressing for every coast beach (the OSM sand areas that reach the water): driftwood logs you can sit on,
// rocks and boulders, kelp and shells along the high-tide line, and dune grass and shrubs where the sand climbs to the
// treeline. Everything is merged into two meshes per 128 m chunk (one still, one swaying in the wind), so a beach costs a
// handful of draw calls and no lights.
const CHUNK = 128, STEP = 1.6, SHOW = 320, SHOW_SWAY = 190, EDGE = [[9, 0], [-9, 0], [0, 9], [0, -9]];
export const DRIFT = ['#bcb1a1', '#a99c89', '#c9bfae', '#9b8d7b', '#b3a690'].map((c) => new THREE.Color(c));
export const STONE = ['#77726a', '#6a655e', '#837d73', '#5f5b55'].map((c) => new THREE.Color(c));
const SHELL = ['#efe6da', '#e8d3c4', '#d9c7b0', '#f3efe6', '#c9a991'].map((c) => new THREE.Color(c));
const CONCH = ['#e9c3a6', '#f0d9c4', '#d8a689'].map((c) => new THREE.Color(c));
const KELP = ['#5d4c22', '#6b5b2b', '#4f5426', '#75602c'].map((c) => new THREE.Color(c));
const DUNE = ['#9aa36e', '#a9ad78', '#8d9a66', '#b3b07e'].map((c) => new THREE.Color(c));
const STRAW = new THREE.Color('#d2c58e');
export const SHRUB = ['#4f6a3c', '#5a7444', '#46613a'].map((c) => new THREE.Color(c));

export const hash = (x, z) => {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
export const vnoise = (x, z) => {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz, u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = hash(ix, iz), b = hash(ix + 1, iz), c = hash(ix, iz + 1), d = hash(ix + 1, iz + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
};

export function rock(seed) {
  const g = new THREE.IcosahedronGeometry(1, BOOT.lean ? 0 : 1), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 0.78 + 0.4 * hash(x * 3.1 + seed, z * 2.7 + y * 5.3 + seed);
    p.setXYZ(i, x * k, Math.max(-0.35, y) * k, z * k);
  }
  g.computeVertexNormals();
  return g;
}

export function grassClump(seed, blades, h0) {
  const r = rng(seed), pos = [];
  for (let k = 0; k < blades; k++) {
    const a = r() * Math.PI * 2, w = 0.02 + r() * 0.015, h = h0 * (0.6 + r() * 0.5), lean = 0.15 + r() * 0.3;
    const bx = Math.cos(a) * 0.08 * r(), bz = Math.sin(a) * 0.08 * r(), cx = -Math.sin(a) * w, cz = Math.cos(a) * w;
    const tx = bx + Math.cos(a) * lean * h, tz = bz + Math.sin(a) * lean * h;
    pos.push(bx - cx, 0, bz - cz, bx + cx, 0, bz + cz, tx, h, tz);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  return g;
}

function kelpStrand(seed) {
  const r = rng(seed), pos = [], n = 7, len = 1.2 + r() * 1.4, bend = (r() - 0.5) * 1.6, w = 0.05;
  let x = 0, z = 0, a = 0;
  const pts = [[0, 0, 0]];
  for (let i = 1; i <= n; i++) {
    a += bend / n + (r() - 0.5) * 0.3;
    x += Math.cos(a) * len / n;
    z += Math.sin(a) * len / n;
    pts.push([x, z, a]);
  }
  for (let i = 0; i < n; i++) {
    const [x0, z0, a0] = pts[i], [x1, z1, a1] = pts[i + 1];
    const s0 = [-Math.sin(a0) * w, Math.cos(a0) * w], s1 = [-Math.sin(a1) * w, Math.cos(a1) * w], y0 = 0.015 + 0.01 * i, y1 = 0.015 + 0.01 * (i + 1);
    pos.push(x0 - s0[0], y0, z0 - s0[1], x1 - s1[0], y1, z1 - s1[1], x1 + s1[0], y1, z1 + s1[1]);
    pos.push(x0 - s0[0], y0, z0 - s0[1], x1 + s1[0], y1, z1 + s1[1], x0 + s0[0], y0, z0 + s0[1]);
  }
  const bulb = new THREE.SphereGeometry(0.07, 5, 3).toNonIndexed().translate(0, 0.05, 0).attributes.position.array;
  pos.push(...bulb);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  return g;
}

export const PROTO = {
  log: new THREE.CylinderGeometry(1, 1.08, 1, 7, 1).rotateZ(Math.PI / 2).toNonIndexed(),
  root: new THREE.DodecahedronGeometry(1, 0),
  rocks: [rock(1), rock(7), rock(13)],
  shell: new THREE.SphereGeometry(1, 6, 2, 0, Math.PI * 2, 0, Math.PI / 2).toNonIndexed(),
  conch: new THREE.LatheGeometry([[0, 0], [0.32, 0.12], [0.5, 0.36], [0.4, 0.62], [0.2, 0.84], [0.06, 1], [0, 1.06]].map(([x, y]) => new THREE.Vector2(x, y)), 6).rotateX(Math.PI / 2).toNonIndexed(),
  kelp: [kelpStrand(3), kelpStrand(9), kelpStrand(21)],
  grass: [grassClump(5, 11, 0.75), grassClump(11, 9, 0.6), grassClump(17, 13, 0.9)],
  shrub: new THREE.IcosahedronGeometry(1, 0).toNonIndexed(),
};

export class Acc {
  constructor() {
    this.n = 0;
    this.s = 0;
    this.pos = new Float32Array(0);
    this.nor = new Float32Array(0);
    this.col = new Float32Array(0);
    this.sway = new Float32Array(0);
  }

  // Grows the vertex arrays (Float32, doubling) to hold k more vertices; the sway array only once something sways.
  room(k, sway) {
    const grow = (a, need) => {
      if (need <= a.length) return a;
      const b = new Float32Array(Math.max(need, a.length * 2, 3072));
      b.set(a);
      return b;
    };
    this.pos = grow(this.pos, this.n + k * 3);
    this.nor = grow(this.nor, this.n + k * 3);
    this.col = grow(this.col, this.n + k * 3);
    if (sway) this.sway = grow(this.sway, this.s + k * 4);
  }

  // Adds geo moved by m; with sway, the vertices bend toward the wind by their height over the clump, up to amp metres.
  add(geo, m, color, jitter = 0, sway = null) {
    const p = geo.attributes.position, n = geo.attributes.normal, v = new THREE.Vector3(), nv = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(m);
    let top = 0;
    if (sway) for (let i = 0; i < p.count; i++) top = Math.max(top, p.getY(i));
    this.room(p.count, sway);
    const { pos, nor, col } = this;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const flex = sway ? Math.pow(Math.max(0, v.y) / (top || 1), 1.5) : 0;
      v.applyMatrix4(m);
      nv.fromBufferAttribute(n, i).applyMatrix3(nm).normalize();
      const o = this.n;
      pos[o] = v.x;
      pos[o + 1] = v.y;
      pos[o + 2] = v.z;
      nor[o] = nv.x;
      nor[o + 1] = nv.y;
      nor[o + 2] = nv.z;
      const k = 1 + jitter * (hash(v.x * 7.3, v.z * 5.1 + v.y * 3.7) - 0.5);
      const tip = sway?.tip && flex > 0.5 ? (flex - 0.5) * 1.2 : 0;
      col[o] = (color.r + (STRAW.r - color.r) * tip) * k;
      col[o + 1] = (color.g + (STRAW.g - color.g) * tip) * k;
      col[o + 2] = (color.b + (STRAW.b - color.b) * tip) * k;
      this.n += 3;
      if (sway) {
        this.sway.set([sway.x, sway.amp, sway.z, flex], this.s);
        this.s += 4;
      }
    }
  }

  // The merged mesh, or null when nothing was added; empties the accumulator.
  mesh(mat, sway) {
    if (!this.n) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos.slice(0, this.n), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nor.slice(0, this.n), 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.col.slice(0, this.n), 3));
    if (sway) g.setAttribute('aSway', new THREE.BufferAttribute(this.sway.slice(0, this.s), 4));
    g.computeBoundingSphere();
    Object.assign(this, new Acc());
    return new THREE.Mesh(g, mat);
  }
}

const SWAY_VERTEX = [
  '#include <begin_vertex>',
  'if ( aSway.w > 0.0 ) {',
  '  vec3 g = windInstanceSample( vec3( aSway.x, 0.0, aSway.z ), windId( aSway.xz ) );',
  '  vec2 lean = ( uWindDir.xz * ( 0.8 * g.x + 0.2 * g.z ) + vec2( -uWindDir.z, uWindDir.x ) * 0.45 * g.y ) * aSway.w * aSway.y;',
  '  transformed.xz += lean;',
  '  transformed.y -= 0.3 * dot( lean, lean );',
  '}',
].join('\n');

export function swayMaterial() {
  const mat = soft(paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide })));
  const paint = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    paint(shader, renderer);
    Object.assign(shader.uniforms, WIND);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aSway;\n' + WIND_GLSL)
      .replace('#include <begin_vertex>', SWAY_VERTEX);
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'));
  };
  mat.customProgramCacheKey = () => 'paint-beach-sway';
  return mat;
}

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), S = new THREE.Vector3();
export const place = (x, y, z, yaw, sx, sy, sz, rx = 0, rz = 0) => M.compose(V.set(x, y, z), Q.setFromEuler(E.set(rx, yaw, rz, 'YXZ')), S.set(sx, sy, sz));

// keep: [x, z, r] circles to leave bare (fishing spots, stalls, the festival, trailheads).
export function addBeaches(data, group, keep = []) {
  const chunks = new Map();
  const chunk = (x, z) => {
    const k = Math.floor(x / CHUNK) * 4096 + Math.floor(z / CHUNK);
    if (!chunks.has(k)) chunks.set(k, { still: new Acc(), sway: new Acc(), x: (Math.floor(x / CHUNK) + 0.5) * CHUNK, z: (Math.floor(z / CHUNK) + 0.5) * CHUNK });
    return chunks.get(k);
  };
  const taken = (x, z, r) => {
    let hit = false;
    colliders.query(x - r, z - r, x + r, z + r, () => { hit = true; });
    return hit;
  };
  const free = (x, z, r) => heightAt(x, z) > WATER_LEVEL + 0.15 && !keep.some(([kx, kz, kr]) => Math.hypot(x - kx, z - kz) < kr + r) && isClear(x, z, r) && !taken(x, z, r);
  const downhill = (x, z) => {
    const gx = heightAt(x - 1.5, z) - heightAt(x + 1.5, z), gz = heightAt(x, z - 1.5) - heightAt(x, z + 1.5), l = Math.hypot(gx, gz) || 1;
    return [gx / l, gz / l, l / 3];
  };
  const beaches = data.areas.filter((a) => a.t === 'sand' && Array.from({ length: a.p.length / 2 }, (_, i) => heightAt(a.p[i * 2], a.p[i * 2 + 1])).some((h) => h < WATER_LEVEL + 1.2));
  for (const a of beaches) {
    const rings = [a.p, ...(a.h || [])];
    const within = (x, z) => rings.reduce((ins, ring) => (pointInRing(ring, x, z) ? !ins : ins), false);
    let minx = Infinity, minz = Infinity, maxx = -Infinity, maxz = -Infinity;
    for (let i = 0; i < a.p.length; i += 2) {
      minx = Math.min(minx, a.p[i]); maxx = Math.max(maxx, a.p[i]);
      minz = Math.min(minz, a.p[i + 1]); maxz = Math.max(maxz, a.p[i + 1]);
    }
    const r = rng(Math.round(minx * 31 + minz * 17));
    for (let gz = minz; gz <= maxz; gz += STEP) {
      for (let gx = minx; gx <= maxx; gx += STEP) {
        const x = gx + (r() - 0.5) * STEP, z = gz + (r() - 0.5) * STEP;
        if (!within(x, z)) continue;
        const h = heightAt(x, z), e = h - WATER_LEVEL, roll = r(), cluster = vnoise(x / 22, z / 22), c = chunk(x, z);
        if (e < 0.2) continue;
        const [dx, dz, grade] = downhill(x, z), along = Math.atan2(-dx, -dz);
        if (e > 0.3 && e < 1.6 && roll < 0.3 * cluster * cluster) {
          if (!free(x, z, 0.6)) continue;
          if (r() < 0.55) {
            const k = r();
            c.sway.add(PROTO.kelp[Math.floor(k * 3)], place(x, h, z, along + (r() - 0.5) * 2, 1, 1, 1), KELP[Math.floor(r() * KELP.length)], 0.2, { x, z, amp: 0.12, tip: false });
          } else {
            for (let i = 0; i < 4; i++) {
              const sx = x + (r() - 0.5) * 1.6, sz = z + (r() - 0.5) * 1.6, s = 0.03 + r() * 0.03;
              c.still.add(PROTO.shell, place(sx, heightAt(sx, sz) - 0.005, sz, r() * 6.28, s, s * 0.45, s * 0.8, (r() - 0.5) * 0.4), SHELL[Math.floor(r() * SHELL.length)]);
            }
            const odd = (roll * 9973) % 1;
            if (odd < 0.3) c.still.add(PROTO.conch, place(x, heightAt(x, z) + 0.02, z, odd * 21, 0.05, 0.05, 0.09, 0, 1.2 + odd), CONCH[Math.floor(odd * 10) % CONCH.length]);
          }
          continue;
        }
        const edge = EDGE.some(([ox, oz]) => !within(x + ox, z + oz));
        if (e > 1.2 && e < 8 && roll < (edge ? 0.035 : 0.014) * (0.3 + 1.6 * cluster)) {
          const big = r() < 0.4, len = big ? 5 + r() * 5 : 2.2 + r() * 3, rad = big ? 0.32 + r() * 0.24 : 0.16 + r() * 0.18, yaw = along + (r() - 0.5) * 0.7;
          const ux = Math.cos(yaw), uz = -Math.sin(yaw);
          if (!free(x, z, len / 2 + 0.4)) continue;
          const y0 = Math.min(heightAt(x + ux * len / 2, z + uz * len / 2), heightAt(x - ux * len / 2, z - uz * len / 2), h);
          const tint = DRIFT[Math.floor(r() * DRIFT.length)];
          c.still.add(PROTO.log, place(x, y0 + rad * 0.6, z, yaw, len, rad, rad, 0, 0), tint, 0.18);
          if (r() < (big ? 0.7 : 0.3)) c.still.add(PROTO.root, place(x + ux * len / 2, y0 + rad * 0.8, z + uz * len / 2, r() * 6.28, rad * 1.6, rad * 1.4, rad * 1.6), tint, 0.25);
          const top = y0 + rad * 1.6, shape = colliders.obb(x, z, ux, uz, len / 2, rad, y0 - 0.3, top, ARCH);
          if (rad > 0.2 && rad < 0.42 && len > 2) {
            const side = -uz * dx + ux * dz > 0 ? 1 : -1;
            shape.d = { seat: { x, z, ux, uz, half: Math.min(len / 2 - 0.4, 1.6), h: Math.atan2(-uz * side, ux * side), y: top + 0.02, ground: h + GROUND } };
          }
          continue;
        }
        if (roll < 0.03 + (grade > 0.25 ? 0.015 : 0)) {
          const big = r() < 0.12, s = big ? 0.6 + r() * 0.9 : 0.08 + r() * 0.25;
          if (!free(x, z, s)) continue;
          c.still.add(PROTO.rocks[Math.floor(r() * 3)], place(x, h - s * 0.2, z, r() * 6.28, s * (1 + r() * 0.5), s * (0.55 + r() * 0.35), s), STONE[Math.floor(r() * STONE.length)], 0.15);
          if (big) colliders.cyl(x, z, s * 0.9, h - 0.3, h + s * 0.6, ARCH);
          continue;
        }
        if ((edge && e > 1.6) || (e > 2.4 && grade > 0.12) || (e > 3 && cluster > 0.55)) {
          const dense = (0.5 + cluster) * (edge ? 1.8 : 0.7);
          if (roll < 0.22 * dense) {
            if (!free(x, z, 0.3)) continue;
            const s = 0.8 + r() * 0.5;
            c.sway.add(PROTO.grass[Math.floor(r() * 3)], place(x, h - 0.02, z, r() * 6.28, s, s, s), DUNE[Math.floor(r() * DUNE.length)], 0.2, { x, z, amp: 0.35, tip: true });
          } else if (roll < 0.22 * dense + 0.02 && e > 3) {
            if (!free(x, z, 0.8)) continue;
            const s = 0.4 + r() * 0.5;
            c.sway.add(PROTO.shrub, place(x, h + s * 0.25, z, r() * 6.28, s * 1.3, s * 0.8, s * 1.2), SHRUB[Math.floor(r() * SHRUB.length)], 0.3, { x, z, amp: 0.06, tip: false });
          }
        }
      }
    }
  }
  const still = paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93, flatShading: true }));
  const sway = swayMaterial();
  const meshes = [];
  for (const c of chunks.values()) {
    const a = c.still.mesh(still, false), b = c.sway.mesh(sway, true);
    if (a) {
      a.castShadow = a.receiveShadow = true;
      group.add(a);
      meshes.push({ mesh: a, x: c.x, z: c.z, show: SHOW });
    }
    if (b) {
      b.receiveShadow = true;
      group.add(b);
      meshes.push({ mesh: b, x: c.x, z: c.z, show: SHOW_SWAY });
    }
  }
  return {
    update(focus) {
      if (!focus) return;
      for (const m of meshes) m.mesh.visible = Math.hypot(m.x - focus.x, m.z - focus.z) < m.show + CHUNK * 0.71;
    },
  };
}
