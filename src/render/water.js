import * as THREE from 'three';
import { PAINT } from './paint.js';
import { windOf } from './wind.js';
import { blend } from './weathermix.js';
import { detailExtent, heightAt, WATER_LEVEL } from '../world/terrain.js';

const fract = (x) => x - Math.floor(x);
const mod = (a, n) => ((a % n) + n) % n;
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (e0, e1, x) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

// Hash adapted from David Hoskins, Hash without Sine (MIT). See THIRD_PARTY_NOTICES.md.
function hash12(x, y) {
  let a = fract(x * 0.1031), b = fract(y * 0.1031), c = fract(x * 0.1031);
  const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33);
  a += d; b += d; c += d;
  return fract((a + b) * c);
}

function hash22(x, y, out) {
  let a = fract(x * 0.1031), b = fract(y * 0.103), c = fract(x * 0.0973);
  const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33);
  a += d; b += d; c += d;
  out[0] = fract((a + b) * c);
  out[1] = fract((a + c) * b);
  return out;
}

function noiseP(x, y, nx, ny, seed) {
  const ix = Math.floor(x), iy = Math.floor(y);
  let fx = x - ix, fy = y - iy;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  const x0 = mod(ix, nx) + seed, x1 = mod(ix + 1, nx) + seed, y0 = mod(iy, ny) + seed * 1.7, y1 = mod(iy + 1, ny) + seed * 1.7;
  return lerp(lerp(hash12(x0, y0), hash12(x1, y0), fx), lerp(hash12(x0, y1), hash12(x1, y1), fx), fy);
}

function fbmP(u, v, nx, ny, seed) {
  let sum = 0, amp = 0.5, norm = 0;
  for (let o = 0; o < 4; o++) {
    sum += amp * noiseP(u * nx, v * ny, nx, ny, seed + o * 13);
    norm += amp;
    nx *= 2; ny *= 2; amp *= 0.5;
  }
  return sum / norm;
}

// Voronoi border distance after Inigo Quilez's two-pass nearest-cell and bisector search (MIT), as used by
// glsl-studies foams/lib/02_breaking_sea_foam_lace_web.glsl; wrapped so the bake tiles.
const h2 = [0, 0];
function voronoiEdgeP(x, y, nx, ny, jitter, seed) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const off = (i, j) => {
    hash22(mod(ix + i, nx) + seed, mod(iy + j, ny) + seed * 1.3, h2);
    return [i + h2[0] * jitter + (1 - jitter) * 0.5 - fx, j + h2[1] * jitter + (1 - jitter) * 0.5 - fy];
  };
  let md = 8, mr = [0, 0], mg = [0, 0];
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const r = off(i, j), d = r[0] * r[0] + r[1] * r[1];
      if (d < md) { md = d; mr = r; mg = [i, j]; }
    }
  }
  let edge = 8;
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const r = off(mg[0] + i, mg[1] + j);
      const dx = r[0] - mr[0], dy = r[1] - mr[1], l = Math.hypot(dx, dy);
      if (l * l > 1e-5) edge = Math.min(edge, (0.5 * (mr[0] + r[0]) * dx + 0.5 * (mr[1] + r[1]) * dy) / l);
    }
  }
  return [edge, Math.sqrt(md)];
}

function dataTexture(data, size) {
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

// Breaking-foam lace baked once to a tiling texture. Adapted from glsl-studies foams/lib/02_breaking_sea_foam_lace_web.glsl
// (MIT, https://github.com/gokayfem/glsl-studies/blob/main/foams/lib/02_breaking_sea_foam_lace_web.glsl).
// R: lace web strength (a higher threshold thins the web), G: where windows tear open first, B: plain tiling fbm.
function laceTexture() {
  const S = 256, open = 0.35;
  const data = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u0 = (x + 0.5) / S, v0 = (y + 0.5) / S;
      const u = u0 + 0.16 * (fbmP(u0, v0, 3, 3, 3) - 0.5), v = v0 + 0.16 * (fbmP(u0, v0, 3, 3, 41) - 0.5);
      const v1 = voronoiEdgeP(u * 6, v * 9, 6, 9, 0.92, 7);
      const v2 = voronoiEdgeP(u * 13, v * 19, 13, 19, 0.9, 19);
      const vb = voronoiEdgeP(u * 3, v * 5, 3, 5, 0.85, 31);
      const clump = fbmP(u, v, 11, 11, 53), burstNoise = fbmP(u, v, 7, 7, 67);
      const jit = (clump - 0.5) * 0.032;
      const node = smooth(0.3, 0, v1[0]) * smooth(0.36, 0.8, v1[1]) * lerp(0.065, 0.032, open);
      const d1 = v1[0] - (lerp(0.115, 0.052, open) + jit + node);
      const burst = smooth(lerp(0.18, 0.44, open), lerp(0.55, 0.82, open), vb[1] * 0.65 + burstNoise * 0.55);
      const tearField = vb[1] * 0.72 + (1 - clump) * 0.42;
      const tear = smooth(lerp(0.96, 0.52, open), lerp(1.18, 0.86, open), tearField);
      const rib1 = smooth(0.075, -0.045, d1) * (1 - 0.85 * tear);
      const rib2 = smooth(0.065, -0.035, v2[0] - (lerp(0.072, 0.032, open) + jit * 0.4)) * (1 - 0.92 * burst);
      const web = Math.max(rib1, rib2 * 0.78) + (clump - 0.5) * 0.14;
      const i = (y * S + x) * 4;
      data[i] = Math.min(1, Math.max(0, web)) * 255;
      data[i + 1] = (1 - smooth(0.45, 1.05, tearField)) * 255;
      data[i + 2] = fbmP(u0, v0, 8, 8, 89) * 255;
      data[i + 3] = 255;
    }
  }
  return dataTexture(data, S);
}

// Capillary chop riding on the swell, after smallWaves() in glsl-studies liquids/lib/12_deep_water_swell.glsl
// (MIT, https://github.com/gokayfem/glsl-studies/blob/main/credit.md#shader-liquids-lib-12-deep-water-swell), baked as tiling slopes.
function rippleTexture() {
  const S = 256;
  const h = new Float32Array(S * S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) h[y * S + x] = 0.045 * fbmP(x / S, y / S, 5, 10, 5) + 0.009 * noiseP((x / S) * 24, (y / S) * 34, 24, 34, 71);
  }
  const sx = new Float32Array(S * S), sy = new Float32Array(S * S);
  let max = 1e-6;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const i = y * S + x;
      sx[i] = h[y * S + ((x + 1) % S)] - h[y * S + ((x + S - 1) % S)];
      sy[i] = h[((y + 1) % S) * S + x] - h[((y + S - 1) % S) * S + x];
      max = Math.max(max, Math.abs(sx[i]), Math.abs(sy[i]));
    }
  }
  const data = new Uint8Array(S * S * 4);
  for (let i = 0; i < S * S; i++) {
    data[i * 4] = (0.5 + 0.5 * sx[i] / max) * 255;
    data[i * 4 + 1] = (0.5 + 0.5 * sy[i] / max) * 255;
    data[i * 4 + 2] = 128;
    data[i * 4 + 3] = 255;
  }
  return dataTexture(data, S);
}

// Metres the swash line rises at high tide and drops at low tide (the water plane itself stays at WATER_LEVEL).
export const TIDE_RISE = 0.3;

export const WATER = {
  uWTime: { value: 0 },
  uRain: { value: 0 },
  uTide: { value: 0 },
  uSwell: { value: 1 },
  uFoamTex: { value: laceTexture() },
  uRippleTex: { value: rippleTexture() },
};

// tide: -1 low to 1 high (core/gametime.js). The surf grows with the wind (windOf): calm in fog, rough in rain.
export function updateWater(dt, time, weather, tide = 0) {
  WATER.uWTime.value = time;
  const target = blend(weather, { rain: 1 }), r = WATER.uRain.value;
  WATER.uRain.value = r + Math.sign(target - r) * Math.min(Math.abs(target - r), dt / 4);
  const k = 1 - Math.exp(-dt / 3);
  WATER.uTide.value += (tide * TIDE_RISE - WATER.uTide.value) * k;
  WATER.uSwell.value += (Math.min(1.6, 0.4 + windOf(weather).speed / 15) - WATER.uSwell.value) * k;
}

/** Where the surf cycle is at (x, z), 0 to 1: the JS twin of fract( surfRaw ) in W_DECL, so a breaker's sound lands with its bore at 0.55. */
export function surfPhase(x, z) {
  const n = 0.5 * Math.sin(x * 0.011 + z * 0.017) + 0.3 * Math.sin(z * 0.031 - x * 0.023 + 1.7) + 0.2 * Math.sin(x * 0.061 + z * 0.009 + 0.4);
  const v = WATER.uWTime.value / 9 + n * 0.6;
  return v - Math.floor(v);
}

// Height up to which the sand is wet right now: the tide plus the highest swash.
export function wetLine() {
  return WATER_LEVEL + WATER.uTide.value + 0.5 * WATER.uSwell.value + 0.1;
}

export const W_DECL = [
  'uniform float uWTime;',
  'uniform float uRain;',
  'uniform float uTide;',
  'uniform float uSwell;',
  'uniform sampler2D uFoamTex;',
  'uniform sampler2D uRippleTex;',
  'float wSq( float x ) { return x * x; }',
  'float wHash( vec2 p ) {',
  '  vec3 q = fract( p.xyx * vec3( 0.1031, 0.11369, 0.13787 ) );',
  '  q += dot( q, q.yzx + 19.19 );',
  '  return fract( ( q.x + q.y ) * q.z );',
  '}',
  '// Rain rings adapted from glsl-studies liquids/lib/14_rain_rings_on_a_pond.glsl (MIT), hash by David Hoskins:',
  '// https://github.com/gokayfem/glsl-studies/blob/main/credit.md#shader-liquids-lib-14-rain-rings-on-a-pond',
  '// One drop per 1 m cell; rings stop at half a cell so a 2x2 cell search covers them.',
  'vec2 rainRings( vec2 p ) {',
  '  vec2 slope = vec2( 0.0 );',
  '  float vis = uRain * ( 1.0 - smoothstep( 0.05, 0.16, length( fwidth( p ) ) ) );',
  '  if ( vis < 0.002 ) return slope;',
  '  vec2 base = floor( p - 0.5 );',
  '  for ( int j = 0; j < 2; j++ ) for ( int i = 0; i < 2; i++ ) {',
  '    vec2 id = base + vec2( float( i ), float( j ) );',
  '    float tick = 1.3 * uWTime + wHash( id + 9.7 );',
  '    vec2 ev = id + floor( tick ) * 13.37;',
  '    float t = fract( tick );',
  '    vec2 delta = p - id - 0.25 - 0.5 * vec2( wHash( ev + 1.1 ), wHash( ev + 7.8 ) );',
  '    float r = length( delta );',
  '    float wave = r - 0.5 * t;',
  '    float packet = exp( -wSq( ( wave + 0.043 ) / ( 0.04 + 0.035 * t ) ) );',
  '    float phase = ( 59.0 + 12.0 * wHash( ev ) ) * wave + 24.0 * wave * wave;',
  '    float life = smoothstep( 0.0, 0.09, t ) * ( 1.0 - smoothstep( 0.51, 0.97, t ) );',
  '    slope += delta / max( r, 0.001 ) * ( 0.45 * life * packet * cos( phase ) + 0.6 * exp( -wSq( ( r - 0.24 * t ) / 0.02 ) ) * exp( -21.0 * t ) );',
  '  }',
  '  return slope * vis;',
  '}',
  'vec2 wRipple( vec2 uv ) { return texture2D( uRippleTex, uv ).rg * 2.0 - 1.0; }',
  '// Surf cycle shared by the ocean and the beach: at phase 0 a bore forms near 1.8 m depth, at 0.55 it reaches the waterline,',
  '// then the swash runs up the sand and drains back by phase 1.',
  'float surfRaw( vec2 xz ) {',
  '  float n = 0.5 * sin( xz.x * 0.011 + xz.y * 0.017 ) + 0.3 * sin( xz.y * 0.031 - xz.x * 0.023 + 1.7 ) + 0.2 * sin( xz.x * 0.061 + xz.y * 0.009 + 0.4 );',
  '  return uWTime / 9.0 + n * 0.6;',
  '}',
  'float surfRunup( vec2 xz ) {',
  '  return ( 0.42 + 0.1 * sin( xz.y * 0.043 + xz.x * 0.029 ) + 0.06 * sin( xz.x * 0.11 - xz.y * 0.07 ) ) * uSwell;',
  '}',
].join('\n');

const VIEW_TANGENTS = [
  'vec3 wTx = normalize( ( viewMatrix * vec4( 1.0, 0.0, 0.0, 0.0 ) ).xyz );',
  'vec3 wTz = normalize( ( viewMatrix * vec4( 0.0, 0.0, 1.0, 0.0 ) ).xyz );',
].join('\n');

function worldPosVertex(shader) {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
    .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
}

// Ponds, pools and fountain basins: calm water that picks up rain rings when it rains.
export function stillWater(params) {
  const mat = new THREE.MeshStandardMaterial(params);
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, WATER, { uSkyTint: PAINT.uSkyTint });
    worldPosVertex(shader);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nuniform vec3 uSkyTint;\nfloat wRing = 0.0;\n' + W_DECL)
      .replace('#include <normal_fragment_maps>', [
        '#include <normal_fragment_maps>',
        '{',
        VIEW_TANGENTS,
        '  vec2 rings = rainRings( vWPos.xz );',
        '  wRing = length( rings );',
        '  vec2 s = rings + wRipple( vWPos.xz * 0.21 + uWTime * vec2( 0.004, 0.003 ) ) * ( 0.025 + 0.06 * uRain );',
        '  normal = normalize( normal - s.x * wTx - s.y * wTz );',
        '  roughnessFactor = mix( roughnessFactor, max( roughnessFactor, 0.22 ), uRain );',
        '}',
      ].join('\n'))
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += uSkyTint * ( pow( 1.0 - saturate( dot( normal, normalize( vViewPosition ) ) ), 3.0 ) * 0.5 + saturate( wRing ) * 0.35 );');
  };
  mat.customProgramCacheKey = () => 'still-water';
  return mat;
}

// Residential pools: the water surface ray-traces the basin below it (the terrain is a heightmap and can't be holed), so
// the tiled walls and floor, the waterline band, caustics and the depth tint all come from one flat polygon per pool.
// uPoolTex holds one row per pool: texel 0 (vertex count, floor depth term, floor slope x, z), texels 1..n the rim,
// texel 30 the underwater light (x, y, z, on) and texel 31 the floor tile colour.
export const POOL_TEX_W = 32;

const POOL_DECL = [
  'varying vec3 vWPos;',
  'varying float vPool;',
  'uniform vec3 uSkyTint;',
  'uniform sampler2D uPoolTex;',
  'uniform float uPoolNight;',
  'vec2 pSlope = vec2( 0.0 );',
  'float pRing = 0.0;',
  'vec3 pGlow = vec3( 0.0 );',
].join('\n');

const POOL_COLOR = [
  '#include <color_fragment>',
  '{',
  '  vec2 rings = rainRings( vWPos.xz );',
  '  pRing = length( rings );',
  '  pSlope = rings + ( wRipple( vWPos.xz * 0.43 + uWTime * vec2( 0.006, 0.004 ) ) + 0.6 * wRipple( vWPos.xz * 0.91 - uWTime * vec2( 0.005, 0.009 ) ) ) * ( 0.03 + 0.05 * uRain );',
  '  int row = int( vPool + 0.5 );',
  '  vec4 head = texelFetch( uPoolTex, ivec2( 0, row ), 0 );',
  '  int n = int( head.x + 0.5 );',
  '  vec3 V = normalize( vWPos - cameraPosition );',
  '  vec3 R = refract( V, normalize( vec3( -pSlope.x, 1.0, -pSlope.y ) ), 0.75 );',
  '  R.y = min( R.y, -0.04 );',
  '  R = normalize( R );',
  '  float tF = ( head.y + dot( head.zw, vWPos.xz ) ) / max( -R.y - dot( head.zw, R.xz ), 1e-3 );',
  '  float tW = 1e5;',
  '  vec2 eDir = vec2( 1.0, 0.0 );',
  '  for ( int i = 0; i < 29; i ++ ) {',
  '    if ( i >= n ) break;',
  '    vec2 a = texelFetch( uPoolTex, ivec2( i + 1, row ), 0 ).xy;',
  '    vec2 e = texelFetch( uPoolTex, ivec2( i + 1 == n ? 1 : i + 2, row ), 0 ).xy - a;',
  '    float den = R.x * e.y - R.z * e.x;',
  '    if ( abs( den ) < 1e-7 ) continue;',
  '    vec2 ao = a - vWPos.xz;',
  '    float t = ( ao.x * e.y - ao.y * e.x ) / den;',
  '    float s = ( ao.x * R.z - ao.y * R.x ) / den;',
  '    if ( t > 1e-4 && t < tW && s >= -1e-3 && s <= 1.001 ) { tW = t; eDir = normalize( e ); }',
  '  }',
  '  float t = min( tF, tW );',
  '  vec3 H = vWPos + R * t;',
  '  float wall = step( tW, tF );',
  '  float hy = vWPos.y - H.y;',
  '  float band = wall * ( 1.0 - step( 0.17, hy ) );',
  '  vec2 tuv = mix( H.xz, vec2( dot( H.xz, eDir ), hy ), wall ) / mix( mix( 0.3, 0.2, wall ), 0.05, band );',
  '  vec2 f = abs( fract( tuv ) - 0.5 );',
  '  float aa = length( fwidth( tuv ) );',
  '  float grout = smoothstep( 0.43 - aa, 0.47, max( f.x, f.y ) ) * ( 1.0 - smoothstep( 0.2, 0.6, aa ) );',
  '  float jit = wHash( floor( tuv ) + vPool * 7.3 ) - 0.5;',
  '  vec3 floorCol = texelFetch( uPoolTex, ivec2( 31, row ), 0 ).rgb;',
  '  vec3 tile = mix( floorCol, vec3( 0.8, 0.9, 0.93 ), wall * 0.6 );',
  '  tile = mix( tile, vec3( 0.13, 0.36, 0.56 ) * ( 1.0 + 0.9 * jit ), band );',
  '  tile *= 1.0 + 0.08 * jit * ( 1.0 - band );',
  '  tile = mix( tile, tile * 0.72, grout );',
  '  vec2 cp = H.xz + eDir * hy * wall;',
  '  float c1 = texture2D( uFoamTex, cp * 0.085 + uWTime * vec2( 0.006, 0.004 ) ).r;',
  '  float c2 = texture2D( uFoamTex, cp.yx * 0.11 - uWTime * vec2( 0.004, 0.006 ) + 0.37 ).r;',
  '  float day = smoothstep( 0.05, 0.35, dot( uSkyTint, vec3( 0.3, 0.5, 0.2 ) ) );',
  '  float caus = smoothstep( 0.75, 1.35, c1 + c2 ) * day * ( 1.0 - 0.6 * wall ) * ( 1.0 - smoothstep( 25.0, 90.0, length( vViewPosition ) ) );',
  '  tile *= 0.85 + 0.55 * caus;',
  '  vec3 trans = exp( -t * vec3( 0.5, 0.14, 0.1 ) );',
  '  diffuseColor.rgb = tile * trans + vec3( 0.08, 0.42, 0.52 ) * ( 1.0 - trans.g );',
  '  vec4 lamp = texelFetch( uPoolTex, ivec2( 30, row ), 0 );',
  '  pGlow = uPoolNight * lamp.w * vec3( 0.25, 0.75, 0.95 ) * ( 0.12 + 0.9 * exp( -0.45 * distance( H, lamp.xyz ) ) ) * ( tile + 0.15 ) * trans;',
  '}',
].join('\n');

export function poolWater(tex) {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.05, metalness: 0 });
  const uniforms = { uPoolTex: { value: tex }, uPoolNight: { value: 0 } };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, WATER, uniforms, { uSkyTint: PAINT.uSkyTint });
    worldPosVertex(shader);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aPool;\nvarying float vPool;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPool = aPool;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + W_DECL + '\n' + POOL_DECL)
      .replace('#include <color_fragment>', POOL_COLOR)
      .replace('#include <normal_fragment_maps>', [
        '#include <normal_fragment_maps>',
        '{',
        VIEW_TANGENTS,
        '  normal = normalize( normal - pSlope.x * wTx - pSlope.y * wTz );',
        '  roughnessFactor = mix( roughnessFactor, 0.2, uRain );',
        '}',
      ].join('\n'))
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += pGlow + uSkyTint * ( pow( 1.0 - saturate( dot( normal, normalize( vViewPosition ) ) ), 4.0 ) * 0.6 + saturate( pRing ) * 0.3 );');
  };
  mat.customProgramCacheKey = () => 'pool-water';
  return { mat, night: uniforms.uPoolNight };
}

// Signed depth below WATER_LEVEL on a 3.8 m grid over the detailed terrain (-2 m .. 8 m in one byte).
function shoreTexture() {
  const STEP = 3.8;
  const [x0, z0, x1, z1] = detailExtent();
  const W = Math.ceil((x1 - x0) / STEP / 4) * 4, H = Math.ceil((z1 - z0) / STEP);
  const data = new Uint8Array(W * H);
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      const d = WATER_LEVEL - heightAt(x0 + i * STEP, z0 + j * STEP);
      data[j * W + i] = Math.round(Math.min(1, Math.max(0, (d + 2) / 10)) * 255);
    }
  }
  const tex = new THREE.DataTexture(data, W, H, THREE.RedFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.unpackAlignment = 1;
  tex.needsUpdate = true;
  return { tex, box: new THREE.Vector4(x0 - STEP / 2, z0 - STEP / 2, 1 / (W * STEP), 1 / (H * STEP)) };
}

const OCEAN_DECL = [
  'varying vec3 vWPos;',
  'uniform vec3 uSkyTint;',
  'uniform sampler2D uShoreTex;',
  'uniform vec4 uShoreBox;',
  'uniform vec3 uDeep, uShallow, uSandWet, uFoamCol;',
  'float oDepth = 9.0, oFoam = 0.0;',
  'vec2 oRip = vec2( 0.0 );',
  '// Long-period swell after elevation() in glsl-studies liquids/lib/12_deep_water_swell.glsl (MIT), differentiated analytically:',
  '// https://github.com/gokayfem/glsl-studies/blob/main/credit.md#shader-liquids-lib-12-deep-water-swell',
  'vec2 swellSlope( vec2 xz ) {',
  '  vec2 p = vec2( -xz.y, xz.x ) / 7.0;',
  '  float t = uWTime;',
  '  float sa = 0.19 * p.y - 0.23 * p.x;',
  '  float a = 0.72 * p.y + 0.28 * p.x - 0.91 * t + 0.32 * sin( sa );',
  '  vec2 da = vec2( 0.28, 0.72 ) + 0.32 * cos( sa ) * vec2( -0.23, 0.19 );',
  '  float ga = 0.12 * p.y + 0.11 * p.x - 0.2 * t;',
  '  float g = 0.84 + 0.17 * cos( ga );',
  '  vec2 dg = -0.17 * sin( ga ) * vec2( 0.11, 0.12 );',
  '  float b = 0.46 * p.y - 0.34 * p.x - 0.72 * t;',
  '  float c = 1.23 * p.y + 0.39 * p.x - 1.16 * t + 1.1 * sin( b );',
  '  vec2 dc = vec2( 0.39, 1.23 ) + 1.1 * cos( b ) * vec2( -0.34, 0.46 );',
  '  float d = 1.67 * p.x - 0.54 * p.y - 1.39 * t;',
  '  vec2 de = dg * ( 0.58 * sin( a ) - 0.091 * cos( 2.0 * a ) ) + g * ( 0.58 * cos( a ) + 0.182 * sin( 2.0 * a ) ) * da',
  '    + 0.24 * cos( b ) * vec2( -0.34, 0.46 ) + 0.11 * cos( c ) * dc + 0.047 * cos( d ) * vec2( 1.67, -0.54 );',
  '  return vec2( de.y, -de.x ) * ( 1.3 / 7.0 );',
  '}',
].join('\n');

const OCEAN_COLOR = [
  '#include <color_fragment>',
  '{',
  '  vec2 suv = ( vWPos.xz - uShoreBox.xy ) * uShoreBox.zw;',
  '  float inBox = step( 0.0, suv.x ) * step( suv.x, 1.0 ) * step( 0.0, suv.y ) * step( suv.y, 1.0 );',
  '  oDepth = mix( 9.0, texture2D( uShoreTex, suv ).r * 10.0 - 2.0, inBox );',
  '  oRip = wRipple( vWPos.xz * 0.045 + uWTime * vec2( 0.011, 0.006 ) ) + wRipple( vWPos.xz * 0.11 - uWTime * vec2( 0.004, 0.013 ) );',
  '  float zone = 1.0 - smoothstep( 1.0, 1.0 + 0.6 * uSwell, oDepth );',
  '  if ( zone > 0.0 ) {',
  '    float raw = surfRaw( vWPos.xz ), ph = fract( raw );',
  '    float pd = 0.55 * ( 1.0 - saturate( oDepth / 1.15 ) );',
  '    float age = fract( ph - pd ), idx = floor( raw - pd );',
  '    vec2 drift = 0.03 * vec2( sin( uWTime * 0.21 + vWPos.z * 0.05 ), cos( uWTime * 0.17 + vWPos.x * 0.05 ) );',
  '    float spread = saturate( age / 0.5 );',
  '    vec4 lt = texture2D( uFoamTex, vWPos.xz * 0.11 + vec2( wHash( vec2( idx, 3.1 ) ), wHash( vec2( idx, 7.7 ) ) ) + drift + oRip * 0.04 );',
  '    float patches = 0.5 + 0.3 * sin( vWPos.x * 0.21 + vWPos.z * 0.17 + idx * 2.3 ) + 0.2 * sin( vWPos.z * 0.37 - vWPos.x * 0.29 - idx * 1.7 );',
  '    float thr = mix( 0.26, 1.0, spread ) + 0.25 * ( 1.0 - patches ) + 0.3 * ( 1.0 - uSwell );',
  '    float lace = smoothstep( thr, thr + 0.3, lt.r * mix( 1.0, lt.g, spread ) * ( 0.75 + 0.5 * lt.b ) ) * ( 0.6 - 0.35 * spread );',
  '    float roller = exp( -age * 40.0 ) * smoothstep( 0.15, 0.55, lt.r + 0.5 * lt.b - 0.15 ) * smoothstep( 1.6, 0.9, oDepth );',
  '    float swash = smoothstep( 0.45, 0.0, oDepth ) * smoothstep( 0.5, 0.6, ph ) * ( 1.0 - smoothstep( 0.72, 0.95, ph ) );',
  '    oFoam = zone * saturate( max( max( roller, lace ), swash * smoothstep( 0.2, 0.55, lt.r + 0.3 * lt.b ) ) );',
  '  }',
  '  vec3 col = mix( uShallow, uDeep, smoothstep( 0.4, 6.0, oDepth ) );',
  '  col = mix( uSandWet, col, smoothstep( -0.05, 0.7, oDepth ) );',
  '  diffuseColor.rgb = mix( col, uFoamCol, oFoam );',
  '}',
].join('\n');

const OCEAN_NORMAL = [
  '#include <normal_fragment_maps>',
  '{',
  VIEW_TANGENTS,
  '  float dist = length( vViewPosition );',
  '  vec2 s = swellSlope( vWPos.xz ) * smoothstep( 0.2, 3.0, oDepth ) * ( 1.0 - smoothstep( 700.0, 2600.0, dist ) );',
  '  s *= 0.45 + 0.55 * uSwell;',
  '  s += oRip * 0.09 * ( 0.6 + 0.4 * uSwell ) * ( 1.0 - smoothstep( 30.0, 280.0, dist ) );',
  '  s *= 1.0 - 0.8 * oFoam;',
  '  normal = normalize( normal - s.x * wTx - s.y * wTz );',
  '}',
].join('\n');

export function oceanMaterial() {
  const shore = shoreTexture();
  const uniforms = {
    uShoreTex: { value: shore.tex },
    uShoreBox: { value: shore.box },
    uDeep: { value: new THREE.Color('#3f748e') },
    uShallow: { value: new THREE.Color('#5da7a6') },
    uSandWet: { value: new THREE.Color('#a39270') },
    uFoamCol: { value: new THREE.Color('#eef3f1') },
  };
  const mat = new THREE.MeshStandardMaterial({ color: '#4a7f98', roughness: 0.26, metalness: 0 });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, WATER, uniforms, { uSkyTint: PAINT.uSkyTint });
    worldPosVertex(shader);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + W_DECL + '\n' + OCEAN_DECL)
      .replace('#include <color_fragment>', OCEAN_COLOR)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix( roughnessFactor, 0.9, oFoam );')
      .replace('#include <normal_fragment_maps>', OCEAN_NORMAL)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += uSkyTint * pow( 1.0 - saturate( dot( normal, normalize( vViewPosition ) ) ), 4.0 ) * 0.55 * ( 1.0 - oFoam );');
  };
  mat.customProgramCacheKey = () => 'ocean';
  return mat;
}

// Wet-to-dry fringe and swash on paint ground near the waterline, after glsl-studies granular/lib/02_wet_to_dry_sand_capillary_fringe.glsl
// (MIT, https://github.com/gokayfem/glsl-studies/blob/main/granular/lib/02_wet_to_dry_sand_capillary_fringe.glsl):
// a glossy saturated film under the swash, a darker matte capillary fringe above it with a noisy front, then dry sand.
const SHORE_WET = [
  '#include <roughnessmap_fragment>',
  'float shoreSheen = 0.0;',
  '{',
  '  float wh = vPaintPos.y - ( ' + WATER_LEVEL.toFixed(3) + ' + uTide );',
  '  if ( wh > -0.4 && wh < 1.6 ) {',
  '    vec2 xz = vPaintPos.xz;',
  '    vec4 nz = texture2D( uFoamTex, xz * 0.085 );',
  '    float rip = sin( dot( xz, vec2( 0.83, 0.56 ) ) * 6.5 + nz.b * 7.0 + sin( xz.y * 0.7 - xz.x * 0.4 ) * 1.2 );',
  '    diffuseColor.rgb *= 1.0 + 0.045 * rip * smoothstep( -0.3, 0.05, wh ) * ( 1.0 - smoothstep( 0.5, 1.4, wh ) );',
  '    float mark = vPaintPos.y - ( ' + (WATER_LEVEL + TIDE_RISE + 0.5).toFixed(3) + ' ) + ( nz.b - 0.5 ) * 0.12;',
  '    diffuseColor.rgb *= 1.0 - 0.16 * exp( -wSq( mark / 0.05 ) ) * smoothstep( 0.35, 0.75, nz.g + 0.3 * nz.r );',
  '    float ph = fract( surfRaw( xz ) ), rmax = surfRunup( xz );',
  '    float run = rmax * sin( PI * sqrt( saturate( ( ph - 0.55 ) / 0.45 ) ) );',
  '    float back = 0.55 + 0.45 * wSq( 1.0 - asin( saturate( wh / rmax ) ) / PI );',
  '    float since = fract( ph - back );',
  '    float cap = ( nz.b - 0.5 ) * 0.2;',
  '    float top = rmax + 0.03 + cap * 0.25;',
  '    float sat = 1.0 - smoothstep( top - 0.05, top + 0.02, wh );',
  '    float fringe = 1.0 - smoothstep( top, top + 0.5, wh + cap );',
  '    float film = sat * exp( -since * 5.0 ) * step( wh, rmax );',
  '    vec3 dry = diffuseColor.rgb;',
  '    vec3 wet = pow( max( dry, vec3( 0.001 ) ), vec3( 1.5 ) ) * 0.58;',
  '    diffuseColor.rgb = mix( dry, wet, saturate( fringe * 0.55 + sat * 0.45 ) );',
  '    roughnessFactor = mix( roughnessFactor, 0.55, sat );',
  '    roughnessFactor = mix( roughnessFactor, 0.12, film );',
  '    float sheet = smoothstep( run + 0.006, run - 0.012, wh ) * step( 0.002, run );',
  '    float edge = sheet * smoothstep( 0.06, 0.0, run - wh ) * smoothstep( 0.3, 0.6, nz.r + 0.25 );',
  '    vec3 sheetCol = mix( wet * 0.8, vec3( 0.22, 0.42, 0.44 ), 0.45 );',
  '    diffuseColor.rgb = mix( diffuseColor.rgb, sheetCol, sheet * 0.55 );',
  '    diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.93, 0.95, 0.94 ), edge * 0.85 );',
  '    roughnessFactor = mix( roughnessFactor, 0.08, sheet * ( 1.0 - edge ) );',
  '    shoreSheen = max( film * 0.5, sheet * 0.6 * ( 1.0 - edge ) );',
  '  }',
  '}',
].join('\n');

export function shoreGround(mat, key) {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    prev(shader, renderer);
    Object.assign(shader.uniforms, WATER);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + W_DECL)
      .replace('#include <roughnessmap_fragment>', SHORE_WET)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += uSkyTint * shoreSheen * ( 0.05 + 0.35 * pow( 1.0 - saturate( dot( normal, normalize( vViewPosition ) ) ), 3.0 ) );');
  };
  mat.customProgramCacheKey = () => key;
  return mat;
}
