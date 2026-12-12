import * as THREE from 'three';
import { paintMaterial, readable, PAINT } from '../render/paint.js';
import { soft } from '../world/drawn.js';
import { Acc, rock, swayMaterial, hash } from '../world/beach.js';
import { heightAt } from '../world/terrain.js';
import { colliders, POST } from '../world/colliders.js';
import { reserve, LANDMARK } from '../world/clear.js';
import { pointInRing } from '../world/physics.js';
import { rng } from '../buildings/buildkit.js';
import { addEmitter } from '../render/emitters.js';
import { BOOT } from '../core/quality.js';

// Shared pieces for the hand-dressed garden ponds (Nitobe and the Asian Garden): stone lanterns, rocks, bridges,
// clipped shrubs, maples and pines, pond plants and koi. Everything lands in a few merged meshes per garden (still,
// swaying, floating, glowing, koi) with no lights of their own: fireboxes and shoji glow through readable() and register
// with render/emitters.js so the shared light pool lights the ground around them at night.

export const tint = (...cs) => cs.map((c) => new THREE.Color(c));
export const STONE = tint('#9c978c', '#8f8b81', '#a8a398', '#85807a', '#7b776f');
export const MOSS = tint('#5b7a38', '#6a8a42', '#4e6c31', '#7a9448');
export const WOOD = tint('#5a3f2a', '#4c3423', '#654730');
const WHITE = new THREE.Color(1, 1, 1);
const BARK = tint('#4e3b2e', '#5a4636', '#3f3128');

const flat = (g) => (g.index ? g.toNonIndexed() : g);
export const P = {
  box: flat(new THREE.BoxGeometry(1, 1, 1)),
  cyl: flat(new THREE.CylinderGeometry(1, 1, 1, 8)),
  hex: flat(new THREE.CylinderGeometry(1, 1, 1, 6)),
  hexRoof: flat(new THREE.CylinderGeometry(0.12, 1, 1, 6)),
  sqRoof: flat(new THREE.CylinderGeometry(0.06, Math.SQRT2, 1, 4).rotateY(Math.PI / 4)),
  ball: flat(new THREE.IcosahedronGeometry(1, BOOT.lean ? 0 : 1)),
  rocks: [rock(3), rock(17), rock(29), rock(41)],
  pad: flat(new THREE.CircleGeometry(1, 9, 0.4, Math.PI * 2 - 0.8).rotateX(-Math.PI / 2)),
};

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
/** A world matrix: position, yaw, scale, then pitch and roll. Shared, so use it at once. */
export const at = (x, y, z, yaw = 0, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0) => _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, yaw, rz, 'YXZ')), _s.set(sx, sy, sz));

/** A local frame on the ground: local +z points along yaw, x to its right. */
export class Frame {
  constructor(x, z, yaw, y = heightAt(x, z)) {
    Object.assign(this, { x, y, z, yaw, c: Math.cos(yaw), s: Math.sin(yaw) });
    this.m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)), new THREE.Vector3(1, 1, 1));
    this.t = new THREE.Matrix4();
  }

  T(lx, ly, lz, ry = 0, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0) {
    return this.t.multiplyMatrices(this.m, at(lx, ly, lz, ry, sx, sy, sz, rx, rz));
  }

  w(lx, lz) {
    return [this.x + lx * this.c + lz * this.s, this.z - lx * this.s + lz * this.c];
  }

  /** An oriented collider box in local coordinates, heights relative to the frame. */
  solid(lx, lz, hx, hz, y0, y1, f) {
    const [x, z] = this.w(lx, lz);
    return colliders.obb(x, z, this.c, -this.s, hx, hz, this.y + y0, this.y + y1, f);
  }
}

/** Concatenates non-indexed geometries (position and normal only) into one, for a tree-local canopy. */
export function join(parts) {
  const pos = [], nor = [];
  for (const [g, m] of parts) {
    const c = g.clone().applyMatrix4(m);
    pos.push(...c.attributes.position.array);
    nor.push(...c.attributes.normal.array);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}

let mats = null;
function materials() {
  if (mats) return mats;
  mats = {
    still: paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, flatShading: true })),
    sway: swayMaterial(),
    float: paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })),
    glow: readable(paintMaterial(new THREE.MeshStandardMaterial({ color: '#ffd38a', roughness: 0.85 })), 3),
    paper: readable(paintMaterial(new THREE.MeshStandardMaterial({ color: '#ece3cc', roughness: 0.9 })), 0.9),
    falls: soft(paintMaterial(new THREE.MeshStandardMaterial({ color: '#dcebee', roughness: 0.2, transparent: true, opacity: 0.78, depthWrite: false }))),
    koi: koiMaterial(),
  };
  return mats;
}

const KOI_VERTEX = [
  '#include <begin_vertex>',
  '{',
  '  float kr = abs( aKoi.z ), kd = sign( aKoi.z );',
  '  float ka = aKoi.w + kd * uKoiTime * 0.28 / kr;',
  '  vec2 kc = aKoi.xy + kr * vec2( cos( ka ), sin( ka ) );',
  '  vec2 kt = kd * vec2( -sin( ka ), cos( ka ) ), kn = vec2( kt.y, -kt.x );',
  '  float wag = sin( uKoiTime * 5.0 + aKoi.w * 7.0 - transformed.z * 9.0 ) * 0.22 * ( 1.0 - smoothstep( -0.45, 0.05, transformed.z / aKoiS ) );',
  '  vec2 kl = vec2( transformed.x + wag * aKoiS * 0.25, transformed.z );',
  '  transformed = vec3( kc.x + kn.x * kl.x + kt.x * kl.y, transformed.y, kc.y + kn.y * kl.x + kt.y * kl.y );',
  '}',
].join('\n');

function koiMaterial() {
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.94, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uKoiTime = PAINT.uTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aKoi;\nattribute float aKoiS;\nuniform float uKoiTime;')
      .replace('#include <begin_vertex>', KOI_VERTEX);
    shader.uniforms.uSkyTint = PAINT.uSkyTint;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uSkyTint;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= clamp( dot( uSkyTint, vec3( 0.55 ) ), 0.22, 0.95 );');
  };
  mat.customProgramCacheKey = () => 'koi';
  return mat;
}

// Koi patterns as body colours from nose to tail, plus the fins: kohaku, sanke, showa, ogon, chagoi, tancho, orange.
const KOI = [
  ['#f4efe6', '#d8411f', '#d8411f', '#f4efe6', '#d8411f', '#f4efe6', '#f4efe6'],
  ['#f4efe6', '#d8411f', '#1e1f22', '#d8411f', '#f4efe6', '#1e1f22', '#f4efe6'],
  ['#1e1f22', '#d8411f', '#f4efe6', '#1e1f22', '#d8411f', '#1e1f22', '#e9e3d8'],
  ['#e6b333', '#ebbd3e', '#e6b333', '#e2ad2e', '#e6b333', '#ebbd3e', '#f0cf6a'],
  ['#8a6845', '#94704b', '#8a6845', '#7d5e3e', '#8a6845', '#94704b', '#a7845c'],
  ['#d8411f', '#f6f2ea', '#f6f2ea', '#f6f2ea', '#f6f2ea', '#f6f2ea', '#f6f2ea'],
  ['#e0702a', '#e97c2f', '#e0702a', '#de6a24', '#e97c2f', '#e0702a', '#f09a55'],
].map((p) => tint(...p));
const KZ = [0.3, 0.24, 0.14, 0.02, -0.1, -0.21, -0.3], KW = [0, 0.045, 0.068, 0.072, 0.06, 0.036, 0.016];

export class Garden {
  constructor(seed) {
    this.r = rng(seed);
    this.still = new Acc();
    this.sway = new Acc();
    this.float = new Acc();
    this.low = new Acc();
    this.glow = new Acc();
    this.paper = new Acc();
    this.falls = new Acc();
    this.koi = { pos: [], col: [], k: [], s: [] };
    this.taken = [];
  }

  free(x, z, r) {
    return !this.taken.some(([tx, tz, tr]) => Math.hypot(x - tx, z - tz) < tr + r);
  }

  /** Marks a circle as used by this garden; with clear, the rest of the world (trees, stalls) avoids it too. */
  take(x, z, r, clear = true) {
    this.taken.push([x, z, r]);
    if (clear) reserve(x, z, r, LANDMARK);
  }

  stone(geo, m, k = 0.12) {
    this.still.add(geo, m, STONE[Math.floor(this.r() * STONE.length)], k);
  }

  boulder(x, z, s, { sink = 0.25, squash = 0.7, collide = s > 0.6, moss = 0.3, y = heightAt(x, z) } = {}) {
    const r = this.r, sx = s * (0.9 + r() * 0.5), sz = s * (0.8 + r() * 0.4), yaw = r() * 6.28;
    this.still.add(P.rocks[Math.floor(r() * P.rocks.length)], at(x, y - s * sink, z, yaw, sx, s * squash, sz), STONE[Math.floor(r() * STONE.length)], 0.16);
    if (r() < moss) this.still.add(P.ball, at(x, y - s * sink + s * squash * 0.72, z, yaw, sx * 0.55, s * 0.12, sz * 0.5), MOSS[Math.floor(r() * MOSS.length)], 0.2);
    if (collide) colliders.cyl(x, z, Math.min(sx, sz) * 0.8, y - 0.3, y + s * squash * (1 - sink) + 0.05, POST);
  }

  /** Registers a lantern's firebox with the night light pool. */
  lamp(x, y, z, floor, power = 0.55) {
    addEmitter({ x, y, z, color: '#ffd38a', power, range: 7, floor, pool: 2, halo: 0.35, rank: 0.9 });
  }

  /** A tachi-gata pedestal lantern on a hexagonal plan (Kasuga style); s scales the 2 m original. */
  kasuga(x, z, yaw, s = 1) {
    const f = new Frame(x, z, yaw), A = (g, y, r, h, ry = 0) => this.stone(g, f.T(0, y * s, 0, ry, r * s, h * s, r * s), 0.06);
    A(P.hex, 0.09, 0.42, 0.18); A(P.hex, 0.23, 0.32, 0.1); A(P.cyl, 0.72, 0.12, 0.9); A(P.hex, 1.23, 0.34, 0.14);
    A(P.hex, 1.32, 0.28, 0.05);
    this.glow.add(P.hex, f.T(0, 1.5 * s, 0, 0, 0.2 * s, 0.3 * s, 0.2 * s), WHITE);
    this.lamp(x, f.y + 1.5 * s, z, f.y);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
      this.stone(P.box, f.T(Math.cos(a) * 0.235 * s, 1.5 * s, Math.sin(a) * 0.235 * s, -a, 0.07 * s, 0.32 * s, 0.07 * s), 0.05);
    }
    A(P.hex, 1.68, 0.3, 0.05); A(P.hexRoof, 1.8, 0.5, 0.2); A(P.hex, 1.69, 0.5, 0.04);
    A(P.cyl, 1.94, 0.06, 0.08); A(P.ball, 2.03, 0.08, 0.1);
    colliders.cyl(x, z, 0.38 * s, f.y - 0.2, f.y + 2.05 * s, POST);
    this.take(x, z, 0.6 * s);
  }

  /** A yukimi-gata snow-viewing lantern: three splayed legs, a small firebox and a broad umbrella roof. */
  yukimi(x, z, yaw, s = 1, y = heightAt(x, z)) {
    const f = new Frame(x, z, yaw, y);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      this.stone(P.box, f.T(Math.cos(a) * 0.26 * s, 0.28 * s, Math.sin(a) * 0.26 * s, -a, 0.1 * s, 0.6 * s, 0.12 * s, 0, 0.42), 0.08);
    }
    this.stone(P.hex, f.T(0, 0.58 * s, 0, 0, 0.36 * s, 0.08 * s, 0.36 * s), 0.05);
    this.glow.add(P.hex, f.T(0, 0.72 * s, 0, 0, 0.17 * s, 0.2 * s, 0.17 * s), WHITE);
    this.lamp(x, y + 0.72 * s, z, y);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
      this.stone(P.box, f.T(Math.cos(a) * 0.2 * s, 0.72 * s, Math.sin(a) * 0.2 * s, -a, 0.06 * s, 0.2 * s, 0.06 * s), 0.05);
    }
    this.stone(P.hexRoof, f.T(0, 0.95 * s, 0, 0, 0.82 * s, 0.24 * s, 0.82 * s), 0.06);
    this.stone(P.hex, f.T(0, 0.84 * s, 0, 0, 0.84 * s, 0.04 * s, 0.84 * s), 0.05);
    this.stone(P.ball, f.T(0, 1.12 * s, 0, 0, 0.08 * s, 0.1 * s, 0.08 * s), 0.05);
    colliders.cyl(x, z, 0.5 * s, y - 0.2, y + 1.1 * s, POST);
    this.take(x, z, 0.8 * s);
  }

  /** A small square oki-gata lantern on a short post, the kind set at path junctions. */
  oki(x, z, yaw, s = 1) {
    const f = new Frame(x, z, yaw);
    this.stone(P.box, f.T(0, 0.3 * s, 0, 0, 0.18 * s, 0.6 * s, 0.18 * s), 0.06);
    this.stone(P.box, f.T(0, 0.64 * s, 0, 0, 0.42 * s, 0.08 * s, 0.42 * s), 0.05);
    this.glow.add(P.box, f.T(0, 0.8 * s, 0, 0, 0.26 * s, 0.24 * s, 0.26 * s), WHITE);
    this.lamp(x, f.y + 0.8 * s, z, f.y);
    for (const [px, pz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) this.stone(P.box, f.T(px * 0.15 * s, 0.8 * s, pz * 0.15 * s, 0, 0.07 * s, 0.24 * s, 0.07 * s), 0.05);
    this.stone(P.sqRoof, f.T(0, 1.0 * s, 0, 0, 0.36 * s, 0.17 * s, 0.36 * s), 0.06);
    this.stone(P.ball, f.T(0, 1.12 * s, 0, 0, 0.06 * s, 0.07 * s, 0.06 * s), 0.05);
    colliders.cyl(x, z, 0.22 * s, f.y - 0.2, f.y + 1.1 * s, POST);
    this.take(x, z, 0.45 * s);
  }

  /** A shizen-doro: a lantern of rough stacked stones with a light hollow. */
  shizen(x, z, s = 1) {
    const y = heightAt(x, z), r = this.r;
    this.boulder(x, z, 0.42 * s, { sink: 0.1, squash: 1.1, collide: false, moss: 0.6, y });
    this.glow.add(P.box, at(x, y + 0.5 * s, z, r() * 3, 0.24 * s, 0.2 * s, 0.24 * s), WHITE);
    this.lamp(x, y + 0.5 * s, z, y);
    this.boulder(x, z, 0.36 * s, { sink: -2.36, squash: 0.6, collide: false, moss: 0.8, y });
    this.boulder(x, z, 0.16 * s, { sink: -6.9, squash: 0.9, collide: false, moss: 0, y });
    colliders.cyl(x, z, 0.4 * s, y - 0.2, y + 1.2 * s, POST);
    this.take(x, z, 0.6 * s);
  }

  /** A seven-storey stone pagoda (tahoto), about 3 m tall. */
  pagoda(x, z, yaw) {
    const f = new Frame(x, z, yaw);
    this.stone(P.box, f.T(0, 0.15, 0, 0, 0.7, 0.3, 0.7), 0.05);
    let y = 0.3;
    for (let i = 0; i < 7; i++) {
      const k = 1 - i * 0.07, h = i ? 0.15 : 0.4;
      this.stone(P.box, f.T(0, y + h / 2, 0, 0, 0.36 * k, h, 0.36 * k), 0.05);
      y += h;
      this.stone(P.sqRoof, f.T(0, y + 0.05, 0, 0, 0.42 * k, 0.1, 0.42 * k), 0.05);
      y += 0.11;
    }
    this.stone(P.cyl, f.T(0, y + 0.25, 0, 0, 0.04, 0.5, 0.04), 0.05);
    for (let i = 0; i < 4; i++) this.stone(P.ball, f.T(0, y + 0.08 + i * 0.12, 0, 0, 0.07 - i * 0.01, 0.04, 0.07 - i * 0.01), 0.05);
    colliders.cyl(x, z, 0.45, f.y - 0.2, f.y + y + 0.5, POST);
    this.take(x, z, 0.8);
  }

  /** A clipped azalea or boxwood mound (o-karikomi). */
  mound(x, z, s, color) {
    const r = this.r, y = heightAt(x, z), yaw = r() * 6.28;
    this.low.add(P.ball, at(x, y + s * 0.12, z, yaw, s * (1 + r() * 0.3), s * (0.55 + r() * 0.2), s), color, 0.12);
    if (r() < 0.5) this.low.add(P.ball, at(x + (r() - 0.5) * s, y + s * 0.1, z + (r() - 0.5) * s, yaw, s * 0.7, s * 0.45, s * 0.65), color, 0.14);
  }

  /** A flat carpet of moss hugging the ground. */
  moss(x, z, s) {
    const r = this.r;
    this.low.add(P.ball, at(x, heightAt(x, z) - 0.02, z, r() * 6.28, s * (1 + r() * 0.5), 0.06, s), MOSS[Math.floor(r() * MOSS.length)], 0.15);
  }

  /** A Japanese maple: a short leaning trunk with forked limbs and flat layered leaf clouds. */
  maple(x, z, h, leaf) {
    const r = this.r, y = heightAt(x, z), yaw = r() * 6.28, lean = (r() - 0.5) * 0.3;
    const bark = BARK[Math.floor(r() * BARK.length)], parts = [];
    this.still.add(P.cyl, at(x, y + h * 0.2, z, yaw, 0.15 * h / 4, h * 0.4, 0.15 * h / 4, lean, 0), bark, 0.1);
    for (let i = 0; i < 3; i++) {
      const a = yaw + i * 2.1 + r() * 0.6, d = h * 0.22;
      this.still.add(P.cyl, at(x + Math.cos(a) * d * 0.5, y + h * 0.45, z + Math.sin(a) * d * 0.5, -a, 0.08 * h / 4, h * 0.35, 0.08 * h / 4, 0, -0.7), bark, 0.1);
    }
    const n = 9 + Math.floor(r() * 4);
    for (let i = 0; i < n; i++) {
      const a = r() * 6.28, d = h * (0.08 + r() * 0.34), hy = h * (0.52 + r() * 0.4), w = h * (0.2 + r() * 0.14);
      parts.push([P.ball, at(Math.cos(a) * d, hy, Math.sin(a) * d, r() * 6.28, w, w * 0.55, w * (0.8 + r() * 0.3)).clone()]);
    }
    this.sway.add(join(parts), at(x, y, z), leaf, 0.22, { x, z, amp: 0.16, tip: false });
    colliders.cyl(x, z, 0.16, y - 0.2, y + h * 0.5, POST);
    this.take(x, z, 1.2);
  }

  /** A cloud-pruned pine (niwaki): a bent trunk carrying flat pads of needles. */
  pine(x, z, h, toward = null) {
    const r = this.r, y = heightAt(x, z), parts = [], bark = BARK[2];
    const lean = toward ?? r() * 6.28, tilt = 0.25 + r() * 0.2;
    let px = 0, py = 0, pz = 0;
    for (let i = 0; i < 3; i++) {
      const seg = h * 0.3, a = lean + (r() - 0.5) * 0.8, t = tilt * (i === 1 ? 1.4 : 0.8);
      const dx = Math.cos(a) * Math.sin(t) * seg, dz = Math.sin(a) * Math.sin(t) * seg, dy = Math.cos(t) * seg;
      const yaw = Math.atan2(dx, dz);
      this.still.add(P.cyl, at(x + px + dx / 2, y + py + dy / 2, z + pz + dz / 2, yaw, 0.11 - i * 0.025, seg * 1.05, 0.11 - i * 0.025, t, 0), bark, 0.1);
      px += dx; py += dy; pz += dz;
      const pads = i === 0 ? 1 : 2;
      for (let k = 0; k < pads; k++) {
        const pa = r() * 6.28, pd = 0.4 + r() * 0.6, w = h * (0.16 + r() * 0.08) * (i === 2 ? 1.2 : 1);
        parts.push([P.ball, at(px + Math.cos(pa) * pd, py + 0.15, pz + Math.sin(pa) * pd, pa, w, w * 0.3, w * 0.85).clone()]);
      }
    }
    parts.push([P.ball, at(px, py + 0.25, pz, 0, h * 0.2, h * 0.08, h * 0.18).clone()]);
    this.sway.add(join(parts), at(x, y, z), tint('#2f4d2c', '#36552f', '#2a4527')[Math.floor(r() * 3)], 0.18, { x, z, amp: 0.08, tip: false });
    colliders.cyl(x, z, 0.16, y - 0.2, y + h * 0.4, POST);
    this.take(x, z, 1);
  }

  /** A clump of sword leaves (iris, sweet flag, cattail) with optional flowers that sway together. */
  reeds(x, z, y, { n = 9, h = 0.8, w = 0.035, color, flower = null, cattail = false }) {
    const r = this.r, pos = [];
    for (let k = 0; k < n; k++) {
      const a = r() * 6.28, hh = h * (0.6 + r() * 0.5), lean = 0.05 + r() * 0.18;
      const bx = Math.cos(a) * 0.1 * r(), bz = Math.sin(a) * 0.1 * r(), cx = -Math.sin(a) * w, cz = Math.cos(a) * w;
      const tx = bx + Math.cos(a) * lean * hh, tz = bz + Math.sin(a) * lean * hh;
      pos.push(bx - cx, 0, bz - cz, bx + cx, 0, bz + cz, tx, hh, tz);
      if (flower && k % 3 === 0) {
        const fh = hh * 0.85, fx = bx + Math.cos(a) * lean * fh, fz = bz + Math.sin(a) * lean * fh;
        for (let p = 0; p < 3; p++) {
          const pa = (p / 3) * 6.28;
          pos.push(fx, fh, fz, fx + Math.cos(pa) * 0.07, fh + 0.05, fz + Math.sin(pa) * 0.07, fx + Math.cos(pa + 0.6) * 0.07, fh - 0.03, fz + Math.sin(pa + 0.6) * 0.07);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    this.sway.add(g, at(x, y, z, r() * 6.28), color, 0.2, { x, z, amp: 0.14, tip: false });
    if (flower) {
      for (let i = 0; i < 2; i++) {
        const a = r() * 6.28, d = 0.12 * r();
        this.sway.add(P.ball, at(x + Math.cos(a) * d, y + h * (0.75 + r() * 0.3), z + Math.sin(a) * d, a, 0.07, 0.05, 0.07), flower, 0.15, { x, z, amp: 0.14, tip: false });
      }
    }
    if (cattail) {
      for (let i = 0; i < 3; i++) {
        const a = r() * 6.28, d = 0.1 * r();
        this.sway.add(P.cyl, at(x + Math.cos(a) * d, y + h * (1 + r() * 0.15), z + Math.sin(a) * d, 0, 0.035, 0.22, 0.035), tint('#5c3b22')[0], 0.15, { x, z, amp: 0.14, tip: false });
      }
    }
  }

  /** Lily pads, with a white or pink flower on some, floating on the surface at y. */
  lilies(x, z, y, n = 5) {
    const r = this.r;
    for (let i = 0; i < n; i++) {
      const a = r() * 6.28, d = r() * 1.1, s = 0.16 + r() * 0.16, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
      this.float.add(P.pad, at(px, y, pz, r() * 6.28, s, 1, s), tint('#3f6b2e', '#4d7a35', '#36612a')[Math.floor(r() * 3)], 0.15);
      if (r() < 0.25) this.float.add(P.ball, at(px, y + 0.03, pz, 0, 0.07, 0.04, 0.07), tint('#f4f1ea', '#e7a6bd')[Math.floor(r() * 2)], 0.1);
    }
  }

  /** A koi swimming a circle of radius r (negative for clockwise) around cx, cz just under the surface at y. */
  addKoi(cx, cz, r, y, s, pattern) {
    const cols = KOI[pattern % KOI.length], K = this.koi, phase = this.r() * 6.28;
    const tri = (a, b, c, color) => {
      for (const [px, pz] of [a, b, c]) {
        K.pos.push(px * s, y, pz * s);
        K.col.push(color.r, color.g, color.b);
        K.k.push(cx, cz, r, phase);
        K.s.push(s);
      }
    };
    for (let i = 0; i + 1 < KZ.length; i++) {
      const c = cols[i];
      tri([-KW[i], KZ[i]], [KW[i + 1], KZ[i + 1]], [KW[i], KZ[i]], c);
      tri([-KW[i], KZ[i]], [-KW[i + 1], KZ[i + 1]], [KW[i + 1], KZ[i + 1]], c);
    }
    const fin = cols[6];
    tri([0, -0.28], [-0.11, -0.46], [0.02, -0.38], fin);
    tri([0, -0.28], [-0.02, -0.38], [0.11, -0.46], fin);
    tri([-0.06, 0.14], [-0.14, 0.06], [-0.05, 0.08], fin);
    tri([0.05, 0.08], [0.14, 0.06], [0.06, 0.14], fin);
  }

  /** Builds this garden's meshes into group; returns the list for distance culling. */
  build(group) {
    const m = materials(), out = [];
    const add = (acc, mat, sway, opts = {}) => {
      const mesh = acc.mesh(mat, sway);
      if (!mesh) return;
      mesh.castShadow = !!opts.cast;
      mesh.receiveShadow = true;
      group.add(mesh);
      out.push(mesh);
    };
    add(this.still, m.still, false, { cast: true });
    add(this.sway, m.sway, true);
    add(this.float, m.float, false);
    add(this.low, m.still, false);
    add(this.glow, m.glow, false);
    add(this.paper, m.paper, false);
    add(this.falls, m.falls, false);
    if (this.koi.pos.length) {
      const g = new THREE.BufferGeometry(), K = this.koi;
      g.setAttribute('position', new THREE.Float32BufferAttribute(K.pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(K.pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(K.col, 3));
      g.setAttribute('aKoi', new THREE.Float32BufferAttribute(K.k, 4));
      g.setAttribute('aKoiS', new THREE.Float32BufferAttribute(K.s, 1));
      const koi = new THREE.Mesh(g, m.koi);
      koi.frustumCulled = false;
      koi.renderOrder = 2;
      group.add(koi);
      out.push(koi);
    }
    return out;
  }
}

/** Points along a ring's edges every step metres, each with the inward normal toward the water. */
export function shoreline(rings, step, r) {
  const out = [], isWater = (x, z) => rings.some((ring) => pointInRing(ring, x, z));
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      const ax = ring[j], az = ring[j + 1], bx = ring[i], bz = ring[i + 1], len = Math.hypot(bx - ax, bz - az);
      if (len < 0.01) continue;
      const ux = (bx - ax) / len, uz = (bz - az) / len;
      for (let u = r() * step; u < len; u += step * (0.7 + r() * 0.6)) {
        const x = ax + ux * u, z = az + uz * u;
        let nx = -uz, nz = ux;
        if (!isWater(x + nx * 0.6, z + nz * 0.6)) { nx = -nx; nz = -nz; }
        if (!isWater(x + nx * 0.6, z + nz * 0.6) || isWater(x - nx * 0.6, z - nz * 0.6)) continue;
        out.push({ x, z, nx, nz });
      }
    }
  }
  return out;
}

/** Distance from x, z to the nearest path or road edge in roads (a list of [ax, az, bx, bz, halfWidth]). */
export function pathGap(segs, x, z) {
  let best = Infinity;
  for (const [ax, az, bx, bz, hw] of segs) {
    const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t) - hw);
  }
  return best;
}

/** Path segments of data.roads within reach of x, z. */
export function pathsNear(data, x, z, reach) {
  const out = [];
  for (const rd of data.roads) {
    for (let i = 0; i + 3 < rd.p.length; i += 2) {
      const ax = rd.p[i], az = rd.p[i + 1], bx = rd.p[i + 2], bz = rd.p[i + 3];
      if (Math.min(ax, bx) > x + reach || Math.max(ax, bx) < x - reach || Math.min(az, bz) > z + reach || Math.max(az, bz) < z - reach) continue;
      out.push([ax, az, bx, bz, rd.w / 2]);
    }
  }
  return out;
}

export { hash };
