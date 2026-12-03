// The wear shader: cloth patterns, fading, scuffs, frayed hems and exotic effects on cosmetic pieces, chained
// onto the avatar material after render/bodypaint.js (it reuses its rest position, vBodyRest). Garment parts carry
// aCol2 (secondary colour), aPat (pattern id from PATTERNS in player/cosmeticdata.js, scale) and aWear (wear, pattern
// seed, hem flag, fx); everything else has zeros and skips the whole block, so free looks cost nothing extra.
import * as THREE from 'three';
import { paintMaterial } from './paint.js';
import { bodyPaintMaterial, hidePartsMaterial } from './bodypaint.js';
/** Effect ids in aWear.w: exotic effects plus the Prismatic chromatic variant. */
export const WEAR_FX = { reflect: 1, glow: 2, iris: 3, prism: 4 };

export const WEAR_UNIFORMS = { uWearTime: { value: 0 } };

const FRAG = [
  'uniform float uWearTime;',
  'varying vec3 vCol2;',
  'varying vec2 vPat;',
  'varying vec4 vWear;',
  'float wrHash( vec3 p ) { p = fract( p * 0.3183099 + 0.1 ); p *= 17.0; return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) ); }',
  'float wrNoise( vec3 x ) {',
  '  vec3 i = floor( x ), f = fract( x );',
  '  f = f * f * ( 3.0 - 2.0 * f );',
  '  return mix( mix( mix( wrHash( i ), wrHash( i + vec3( 1, 0, 0 ) ), f.x ), mix( wrHash( i + vec3( 0, 1, 0 ) ), wrHash( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),',
  '    mix( mix( wrHash( i + vec3( 0, 0, 1 ) ), wrHash( i + vec3( 1, 0, 1 ) ), f.x ), mix( wrHash( i + vec3( 0, 1, 1 ) ), wrHash( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z );',
  '}',
  'float wrFbm( vec3 p ) { return wrNoise( p ) * 0.5 + wrNoise( p * 2.03 ) * 0.3 + wrNoise( p * 4.01 ) * 0.2; }',
  'vec3 wrHsv( float h, float s, float v ) { vec3 k = clamp( abs( fract( h + vec3( 0.0, 2.0, 1.0 ) / 3.0 ) * 6.0 - 3.0 ) - 1.0, 0.0, 1.0 ); return v * mix( vec3( 1.0 ), k, s ); }',
  'vec3 wrPattern( vec3 c1, vec3 c2, float id, float sc, vec3 P, float hem ) {',
  '  vec3 q = P * 10.0 * sc;',
  '  float u = q.x + q.z, v = q.y, m = 0.0;',
  '  if ( id < 1.5 ) m = step( 0.5, fract( v * 0.5 ) );',
  '  else if ( id < 2.5 ) m = step( 0.86, fract( u * 0.9 ) );',
  '  else if ( id < 3.5 ) m = ( step( 0.5, fract( u * 0.45 ) ) + step( 0.5, fract( v * 0.45 ) ) ) * 0.5;',
  '  else if ( id < 4.5 ) {',
  '    m = ( step( 0.62, fract( u * 0.25 ) ) + step( 0.62, fract( v * 0.25 ) ) ) * 0.4;',
  '    m = max( m, step( 0.94, fract( u * 0.25 + 0.31 ) ) + step( 0.94, fract( v * 0.25 + 0.31 ) ) );',
  '  } else if ( id < 5.5 ) m = step( 0.5, fract( P.y * 2.2 * sc ) );',
  '  else if ( id < 6.5 ) {',
  '    float n = wrFbm( q * 0.32 );',
  '    return n < 0.42 ? c2 : n < 0.55 ? c1 * 0.62 : c1;',
  '  } else if ( id < 7.5 ) m = step( length( fract( vec2( u, v ) * 0.6 ) - 0.5 ), 0.22 );',
  '  else if ( id < 8.5 ) m = smoothstep( -0.3, 0.3, sin( length( vec2( u, v ) * 0.35 ) * 4.0 + atan( q.x, q.y ) * 2.0 + wrNoise( q * 0.3 ) * 5.0 ) );',
  '  else m = hem;',
  '  return mix( c1, c2, clamp( m, 0.0, 1.0 ) );',
  '}',
].join('\n');

const APPLY = [
  'if ( vPat.x > 0.5 || vWear.x > 0.0 || vWear.z > 0.5 ) {',
  '  vec3 wrP = vBodyRest + vWear.y * vec3( 0.0371, 0.0193, 0.0297 );',
  '  if ( vPat.x > 0.5 ) diffuseColor.rgb = wrPattern( diffuseColor.rgb, vCol2, vPat.x, vPat.y, wrP, vWear.z );',
  '  float wr = vWear.x;',
  '  if ( wr > 0.0 ) {',
  '    if ( vWear.z > 0.5 && wrNoise( wrP * 55.0 ) > 1.05 - 0.65 * wr ) discard;',
  '    float wl = dot( diffuseColor.rgb, vec3( 0.299, 0.587, 0.114 ) );',
  '    diffuseColor.rgb = mix( diffuseColor.rgb, mix( vec3( wl ), vec3( 0.72 ), 0.45 ), 0.55 * wr );',
  '    float wn = wrFbm( wrP * 9.0 );',
  '    diffuseColor.rgb *= 1.0 - 0.28 * ( 1.0 - smoothstep( 0.55 * wr - 0.05, 0.55 * wr, wn ) );',
  '  }',
  '}',
].join('\n');

const FX = [
  '#include <emissivemap_fragment>',
  'if ( vWear.w > 0.5 ) {',
  '  float ndv = abs( dot( normal, normalize( vViewPosition ) ) ), fr = 1.0 - ndv;',
  '  float wl = max( dot( diffuseColor.rgb, vec3( 0.333 ) ), 0.3 );',
  '  if ( vWear.w < 1.5 ) totalEmissiveRadiance += vec3( 0.9, 0.95, 1.0 ) * ( pow( ndv, 10.0 ) * 0.9 + fr * fr * 0.7 );',
  '  else if ( vWear.w < 2.5 ) totalEmissiveRadiance += diffuseColor.rgb * ( 1.5 + 0.35 * sin( uWearTime * 2.6 + vBodyRest.y * 6.0 ) );',
  '  else if ( vWear.w < 3.5 ) diffuseColor.rgb = mix( diffuseColor.rgb, wrHsv( fract( fr * 1.6 + vBodyRest.y * 0.8 + vWear.y * 0.01 ), 0.55, wl * 1.15 ), 0.65 );',
  '  else {',
  '    diffuseColor.rgb = wrHsv( fract( uWearTime * 0.12 + vBodyRest.y * 0.7 + fr * 0.3 ), 0.68, wl );',
  '    totalEmissiveRadiance += diffuseColor.rgb * 0.22;',
  '  }',
  '}',
].join('\n');

/** Chains the wear patch onto an avatar material that already has the body paint patch (bodyPaintMaterial). */
export function wearMaterial(mat) {
  const base = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    base?.(shader, renderer);
    Object.assign(shader.uniforms, WEAR_UNIFORMS);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aCol2;\nattribute vec2 aPat;\nattribute vec4 aWear;\nvarying vec3 vCol2;\nvarying vec2 vPat;\nvarying vec4 vWear;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCol2 = aCol2;\nvPat = aPat;\nvWear = aWear;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FRAG)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + APPLY)
      .replace('#include <emissivemap_fragment>', FX);
  };
  const key = mat.customProgramCacheKey.call(mat);
  mat.customProgramCacheKey = () => key + '-wear';
  return mat;
}

/** Advances the animated effects (glow pulse, Prismatic hue cycle); the avatar calls it before it renders. */
export const tickWear = () => {
  WEAR_UNIFORMS.uWearTime.value = (performance.now() / 1000) % 1000;
};

/** The avatar's material: the paint look, body paint splats and the wear patch, over vertex colours. */
export const avatarMaterial = (paintUniforms) => hidePartsMaterial(wearMaterial(bodyPaintMaterial(paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }), { snow: false }), paintUniforms)), paintUniforms);
