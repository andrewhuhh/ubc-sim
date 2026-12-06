import * as THREE from 'three';
import { TriBVH } from './raymesh.js';

/** A body mark holds PAINT_HOLD s, fades out by PAINT_LIFE s and looks wet for PAINT_DRY s; a mark given its own life scales all three. */
export const PAINT_HOLD = 7, PAINT_LIFE = 16, PAINT_DRY = 9;
export const PAINT_SHOW = { value: 1 };
export const BODY_PAINT_FRAG = [
  'uniform float uPaintShow;',
  'float bpHash( float n ) { return fract( sin( n ) * 43758.5453 ); }',
  'float bodySplat( vec3 rest, float group, vec4 s0, vec4 s1, vec4 s2, vec4 s3 ) {',
  '  if ( s2.w <= 0.0 || abs( floor( s3.w ) - group ) > 0.5 ) return 0.0;',
  '  vec3 d = rest - s0.xyz;',
  '  float st = max( length( s2.xyz ), 1e-3 );',
  '  vec3 ax = s2.xyz / st, ay = cross( s1.xyz, ax );',
  '  vec2 p = vec2( dot( d, ax ) / st, dot( d, ay ) ) / s0.w;',
  '  float depth = smoothstep( 1.15, 0.45, abs( dot( d, s1.xyz ) ) / s0.w );',
  '  float r = length( p ), a = atan( p.y, p.x ), s = s1.w * 61.7;',
  '  float edge = 0.72 + 0.1 * sin( a * 3.0 + s ) + 0.07 * sin( a * 5.0 + s * 1.7 ) + 0.05 * sin( a * 9.0 + s * 2.3 ) + pow( 0.5 + 0.5 * sin( a * 5.0 + s * 0.7 ), 10.0 ) * 0.22;',
  '  float m = smoothstep( edge, edge - 0.08, r );',
  '  for ( int i = 0; i < 4; i++ ) {',
  '    float fi = float( i );',
  '    float ang = ( bpHash( s + fi * 3.1 ) - 0.5 ) * ( 2.2 - st );',
  '    float len = 0.95 + bpHash( s + fi * 5.3 ) * 0.5 + ( st - 1.0 ) * 1.1;',
  '    vec2 q = vec2( cos( ang ), sin( ang ) );',
  '    float u = dot( p, q ), w = 0.11 * clamp( 1.0 - u / len, 0.0, 1.0 );',
  '    m = max( m, step( 0.0, u ) * smoothstep( w, w * 0.45, abs( dot( p, vec2( -q.y, q.x ) ) ) ) );',
  '  }',
  '  for ( int i = 0; i < 5; i++ ) {',
  '    float fi = float( i );',
  '    float da = ( bpHash( s + fi * 7.7 ) - 0.5 ) * 3.4, dd = 1.0 + bpHash( s + fi * 2.9 ) * 0.55 + ( st - 1.0 ) * 0.8, dr = 0.05 + bpHash( s + fi * 4.1 ) * 0.08;',
  '    m = max( m, smoothstep( dr, dr * 0.5, length( p - vec2( cos( da ), sin( da ) ) * dd ) ) );',
  '  }',
  '  return m * depth * s2.w;',
  '}',
].join('\n');

export const BODY_PAINT_APPLY = (fetch, count) => [
  'for ( int k = 0; k < ' + count + '; k++ ) {',
  '  vec4 s0, s1, s2, s3;',
  fetch,
  '  float m = bodySplat( vBodyRest, vBodyGroup, s0, s1, s2, s3 ) * uPaintShow;',
  '  diffuseColor.rgb = mix( diffuseColor.rgb, s3.rgb, m );',
  '  bpWet = max( bpWet, m * fract( s3.w ) / 0.9 );',
  '}',
].join('\n');

export const BODY_WET = '#include <roughnessmap_fragment>\nroughnessFactor = mix( roughnessFactor, 0.18, bpWet );';

const now = () => performance.now() / 1000;
const col = new THREE.Color();

export class PaintMarks {
  constructor(cap = 4) {
    this.cap = cap;
    this.list = [];
  }

  add(rest, color, size = 1, life = PAINT_LIFE) {
    if (this.list.length >= this.cap) this.list.shift();
    const n = new THREE.Vector3(rest.nx, rest.ny, rest.nz).normalize();
    const d = new THREE.Vector3(rest.ax, rest.ay, rest.az).normalize();
    const cos = Math.min(1, Math.abs(d.dot(n)));
    const al = d.addScaledVector(n, -d.dot(n));
    if (al.lengthSq() < 1e-4) al.set(1, 0, 0).addScaledVector(n, -n.x);
    if (al.lengthSq() < 1e-4) al.set(0, 1, 0).addScaledVector(n, -n.y);
    al.normalize().multiplyScalar(1 + (1 - cos) * 0.9);
    col.set(color);
    this.list.push({ c: [rest.x, rest.y, rest.z], n: n.toArray(), al: al.toArray(), r: 0.12 * Math.sqrt(size), seed: Math.random(), rgb: [col.r, col.g, col.b], g: rest.group, t0: now(), life });
  }

  clear() {
    this.list.length = 0;
  }

  get live() {
    const t = now();
    this.list = this.list.filter((s) => t - s.t0 <= s.life);
    return this.list.length;
  }

  pack(out, offset = 0, slots = this.cap) {
    const t = now(), live = this.live;
    let o = offset;
    for (let i = 0; i < slots; i++) {
      const s = this.list[i];
      if (!s || t - s.t0 > s.life) {
        out.fill(0, o, o + 16);
        o += 16;
        continue;
      }
      const k = s.life / PAINT_LIFE, age = t - s.t0, x = Math.min(1, Math.max(0, (age - PAINT_HOLD * k) / ((PAINT_LIFE - PAINT_HOLD) * k)));
      const alpha = 1 - x * x * (3 - 2 * x), wet = Math.max(0, 1 - age / (PAINT_DRY * k));
      out.set(s.c, o); out[o + 3] = s.r;
      out.set(s.n, o + 4); out[o + 7] = s.seed;
      out.set(s.al, o + 8); out[o + 11] = alpha;
      out.set(s.rgb, o + 12); out[o + 15] = s.g + 0.9 * wet;
      o += 16;
    }
    return live;
  }
}

export function splitParts(geo, keyOf) {
  const pos = geo.attributes.position, index = geo.index, map = new Map();
  const n = index ? index.count : pos.count;
  for (let i = 0; i < n; i += 3) {
    const v = index ? index.getX(i) : i, key = keyOf(v);
    if (key == null) continue;
    let p = map.get(key);
    if (!p) map.set(key, (p = []));
    for (let k = 0; k < 3; k++) {
      const j = index ? index.getX(i + k) : i + k;
      p.push(pos.getX(j), pos.getY(j), pos.getZ(j));
    }
  }
  return [...map].map(([key, p]) => ({ key, bvh: new TriBVH(new Float32Array(p)) }));
}

const inv = new THREE.Matrix4(), A = new THREE.Vector3(), B = new THREE.Vector3();

export function rayParts(parts, matOf, groupOf, a, b, best = 1) {
  let hit = null;
  for (const part of parts) {
    const M = matOf(part);
    if (!M) continue;
    inv.copy(M).invert();
    A.copy(a).applyMatrix4(inv);
    B.copy(b).applyMatrix4(inv).sub(A);
    const t = part.bvh.ray(A.x, A.y, A.z, B.x, B.y, B.z, best);
    const h = part.bvh.hit;
    if (h.tri < 0) continue;
    best = t;
    const l = B.length() || 1;
    hit = {
      t,
      normal: new THREE.Vector3(h.nx, h.ny, h.nz).transformDirection(M),
      rest: { group: groupOf(part), x: A.x + B.x * t, y: A.y + B.y * t, z: A.z + B.z * t, nx: h.nx, ny: h.ny, nz: h.nz, ax: B.x / l, ay: B.y / l, az: B.z / l },
    };
  }
  if (hit) hit.point = new THREE.Vector3().lerpVectors(a, b, hit.t);
  return hit;
}

/**
 * Skips an avatar's head and neck (uBodyHide bit 1) or arms (bit 2) in the colour pass, for the first-person body, and
 * dithers out all but uBodyShow of the rest.
 * The shadow pass uses its own depth material, so the shadow stays whole. Bone indices follow Avatar.rig.
 */
export function hidePartsMaterial(mat, uniforms) {
  const base = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    base?.(shader, renderer);
    shader.uniforms.uBodyHide = uniforms.uBodyHide ??= { value: 0 };
    shader.uniforms.uBodyShow = uniforms.uBodyShow ??= { value: 1 };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform int uBodyHide;\nflat varying int vBodyHidden;')
      .replace('#include <skinning_vertex>', 'vBodyHidden = 0;\n#ifdef USE_SKINNING\nint hb = int( skinIndex.x + 0.5 );\nvBodyHidden = ( ( uBodyHide & 1 ) != 0 && ( hb == 3 || hb == 4 ) ) || ( ( uBodyHide & 2 ) != 0 && ( ( hb >= 8 && hb <= 11 ) || hb >= 15 ) ) ? 1 : 0;\n#endif\n#include <skinning_vertex>');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uBodyShow;\nflat varying int vBodyHidden;')
      .replace('#include <clipping_planes_fragment>', 'if ( vBodyHidden == 1 || fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) >= uBodyShow ) discard;\n#include <clipping_planes_fragment>');
  };
  const key = mat.customProgramCacheKey.call(mat);
  mat.customProgramCacheKey = () => key + '-hide';
  return mat;
}

export function bodyPaintMaterial(mat, uniforms) {
  const base = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    base?.(shader, renderer);
    Object.assign(shader.uniforms, uniforms, { uPaintShow: PAINT_SHOW });
    const decl = 'varying vec3 vBodyRest;\nvarying float vBodyGroup;';
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aPart;\n' + decl)
      .replace('#include <skinning_vertex>', 'vBodyRest = transformed;\nvBodyGroup = aPart;\n#include <skinning_vertex>');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec4 uBodyPaint[ 24 ];\nuniform int uBodyPaintN;\n' + decl + '\n' + BODY_PAINT_FRAG)
      .replace('#include <color_fragment>', '#include <color_fragment>\nfloat bpWet = 0.0;\n' + BODY_PAINT_APPLY('  if ( k >= uBodyPaintN ) break;\n  s0 = uBodyPaint[ k * 4 ]; s1 = uBodyPaint[ k * 4 + 1 ]; s2 = uBodyPaint[ k * 4 + 2 ]; s3 = uBodyPaint[ k * 4 + 3 ];', 6))
      .replace('#include <roughnessmap_fragment>', BODY_WET);
    if (uniforms.uFightRim) {
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec4 uFightRim;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nif ( uFightRim.a > 0.0 ) totalEmissiveRadiance += uFightRim.rgb * uFightRim.a * pow( 1.0 - abs( dot( normal, normalize( vViewPosition ) ) ), 2.5 );');
    }
  };
  const key = mat.customProgramCacheKey.call(mat);
  mat.customProgramCacheKey = () => key + (uniforms.uFightRim ? '-body-rim' : '-body');
  return mat;
}

export const packRest = (r) => [r.group, r.x, r.y, r.z, r.nx, r.ny, r.nz, r.ax, r.ay, r.az].map((v, i) => (i ? +v.toFixed(3) : v));
export function unpackRest(b) {
  if (!Array.isArray(b) || b.length !== 10 || !b.every(Number.isFinite) || b[0] < 0 || b[0] > 5) return null;
  const [group, x, y, z, nx, ny, nz, ax, ay, az] = b;
  if (Math.abs(x) > 3 || Math.abs(y) > 3 || Math.abs(z) > 3) return null;
  return { group: Math.round(group), x, y, z, nx, ny, nz, ax, ay, az };
}
