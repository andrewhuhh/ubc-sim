// The wear shader: cloth patterns and exotic effects on cosmetic pieces, chained onto the avatar material after
// render/bodypaint.js (it reuses its rest position, vBodyRest). Garment parts carry aCol2 (secondary colour), aPat
// (pattern id from PATTERNS in player/cosmeticdata.js, scale; ids 10 to 12 are materials drawn in the first colour: knit, fleece, satin sheen; 13 and up are the fashion prints and materials, in PATTERNS order) and aWear (x: a graphic's atlas cell plus one on a decal quad, whose aPat is then its uv in the cell, else 0;
// pattern seed, hem flag, fx); everything else has zeros and skips the whole block, so free looks cost nothing extra.
import * as THREE from 'three';
import { paintMaterial } from './paint.js';
import { bodyPaintMaterial, hidePartsMaterial } from './bodypaint.js';
import { GFX_ATLAS, gfxPixels } from './gfxdata.js';
/** Effect ids in aWear.w: exotic effects plus the Prismatic chromatic variant. */
export const WEAR_FX = { reflect: 1, glow: 2, iris: 3, prism: 4, lens: 5 };

export const WEAR_UNIFORMS = { uWearTime: { value: 0 }, uWearGfx: { value: null } };

/** The graphics atlas (render/gfxdata.js) as a texture, painted the first time a wear material is made (at boot). */
function gfxTexture() {
  const t = new THREE.DataTexture(gfxPixels(), GFX_ATLAS.size, GFX_ATLAS.size, THREE.RedFormat);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

const FRAG = [
  'uniform float uWearTime;',
  'uniform sampler2D uWearGfx;',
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
  '  else if ( id < 9.5 ) m = hem;',
  '  else if ( id < 10.5 ) return c1 * ( 0.8 + 0.2 * abs( fract( u * 1.7 ) - 0.5 ) * 2.0 ) * ( 0.94 + 0.06 * step( 0.5, fract( v * 1.7 ) ) );',
  '  else if ( id < 11.5 ) return c1 * ( 0.9 + 0.2 * wrNoise( q * 2.4 ) );',
  '  else if ( id < 12.5 ) return c1 * ( 0.9 + 0.38 * pow( abs( sin( u * 0.3 + v * 0.16 ) ), 8.0 ) );',
  '  if ( id < 12.5 ) return mix( c1, c2, clamp( m, 0.0, 1.0 ) );',
  '  vec2 g = vec2( u, v ), ci, cf;',
  '  float h, d;',
  '  if ( id < 13.5 ) {',
  '    ci = floor( g * 0.9 ); cf = fract( g * 0.9 ) - 0.5; h = wrHash( vec3( ci, 1.0 ) );',
  '    cf -= ( vec2( h, fract( h * 7.3 ) ) - 0.5 ) * 0.4; d = length( cf );',
  '    if ( d < 0.15 ) return mix( c1, c2, 0.35 );',
  '    m = step( d, 0.3 ) * step( 0.3, fract( h * 3.1 + atan( cf.y, cf.x ) * 0.45 ) );',
  '  } else if ( id < 14.5 ) m = mod( floor( u * 1.5 ) + floor( v * 1.5 ), 2.0 );',
  '  else if ( id < 15.5 ) {',
  '    ci = floor( fract( g * 0.55 ) * 8.0 );',
  '    m = mix( step( ci.y, 3.5 ), step( ci.x, 3.5 ), step( mod( ci.x + ci.y, 4.0 ), 1.5 ) );',
  '  } else if ( id < 16.5 ) {',
  '    cf = abs( fract( vec2( u * 1.0, v * 0.6 ) ) - 0.5 );',
  '    m = step( cf.x + cf.y, 0.3 );',
  '    m = max( m, 0.6 * step( abs( cf.x - cf.y ), 0.02 ) );',
  '  } else if ( id < 17.5 ) {',
  '    d = fract( u * 0.8 );',
  '    return c1 * ( 0.58 + 0.42 * abs( sin( d * 6.283 + sin( v * 3.2 ) * 2.0 ) ) ) * ( 1.0 - 0.4 * smoothstep( 0.1, 0.0, min( d, 1.0 - d ) ) );',
  '  }',
  '  else if ( id < 18.5 ) {',
  '    ci = floor( g * 0.85 ); cf = fract( g * 0.85 ) - 0.5; h = wrHash( vec3( ci, 2.0 ) );',
  '    cf -= ( vec2( h, fract( h * 5.7 ) ) - 0.5 ) * 0.3; d = length( cf );',
  '    if ( h > 0.45 && d < 0.085 ) return c1 * 0.5;',
  '    m = step( 0.45, h ) * step( d, 0.2 + 0.1 * cos( atan( cf.y, cf.x ) * 5.0 + h * 9.0 ) );',
  '  } else if ( id < 19.5 ) {',
  '    ci = floor( g * 0.55 ); cf = fract( g * 0.55 + vec2( 0.0, 0.5 * mod( ci.x, 2.0 ) ) ) - 0.5; d = length( cf );',
  '    if ( d < 0.09 ) return c1 * 0.62;',
  '    m = step( d, 0.24 + 0.1 * cos( atan( cf.y, cf.x ) * 6.0 ) );',
  '  } else if ( id < 20.5 ) {',
  '    m = ( step( 0.55, fract( u * 0.7 ) ) + step( 0.55, fract( v * 0.7 ) ) ) * 0.45;',
  '    d = min( step( 0.9, fract( u * 0.7 + 0.25 ) ) + step( 0.9, fract( v * 0.7 + 0.25 ) ), 1.0 );',
  '    return mix( c1, c2, m ) * ( 1.0 - 0.4 * d );',
  '  } else if ( id < 21.5 ) return mix( c1, c2, 0.3 * wrNoise( q * 0.3 ) ) * ( 0.92 + 0.12 * wrNoise( q * vec3( 6.0, 0.6, 6.0 ) ) );',
  '  else if ( id < 22.5 ) {',
  '    cf = fract( vec2( u + v, u - v ) * 0.55 );',
  '    d = max( step( cf.x, 0.1 ), step( cf.y, 0.1 ) );',
  '    return mix( c1, mix( c1 * 0.78, c1 + vec3( 0.03 ), 1.0 - smoothstep( 0.03, 0.12, dot( c1, vec3( 0.3333 ) ) ) ), d ) * ( 0.9 + 0.1 * sin( cf.x * 3.1416 ) * sin( cf.y * 3.1416 ) );',
  '  }',
  '  else if ( id < 23.5 ) return c1 * 0.85 + vec3( 0.55 ) * pow( abs( sin( u * 0.45 + v * 0.3 ) ), 16.0 );',
  '  else if ( id < 24.5 ) {',
  '    cf = abs( fract( g * 1.1 + vec2( 0.5 * mod( floor( v * 1.1 ), 2.0 ), 0.0 ) ) - 0.5 );',
  '    return c1 * ( 0.68 + 0.32 * smoothstep( 0.5, 0.36, max( cf.x, cf.y ) ) );',
  '  } else if ( id < 25.5 ) return c1 * ( 0.72 + 0.55 * pow( abs( sin( u * 0.8 + v * 0.5 ) ), 4.0 ) );',
  '  else return c1 * ( 1.0 - 0.16 * max( step( 0.9, fract( u * 1.6 ) ), step( 0.9, fract( v * 1.6 ) ) ) );',
  '  return mix( c1, c2, clamp( m, 0.0, 1.0 ) );',
  '}',
].join('\n');

const APPLY = [
  'if ( vWear.x > 0.5 ) {',
  '  float cell = floor( vWear.x - 0.5 );',
  '  vec2 guv = ( vec2( mod( cell, 4.0 ), floor( cell / 4.0 ) ) + clamp( vPat, 0.004, 0.996 ) ) / 4.0;',
  '  float ink = texture2D( uWearGfx, guv ).r;',
  '  if ( ink < 0.15 ) discard;',
  '  diffuseColor.rgb = mix( diffuseColor.rgb, vCol2, smoothstep( 0.15, 0.5, ink ) );',
  '} else if ( vPat.x > 0.5 ) diffuseColor.rgb = wrPattern( diffuseColor.rgb, vCol2, vPat.x, vPat.y, vBodyRest + vWear.y * vec3( 0.0371, 0.0193, 0.0297 ), vWear.z );',
].join('\n');

const FX = [
  '#include <emissivemap_fragment>',
  'if ( vWear.w > 0.5 ) {',
  '  float ndv = abs( dot( normal, normalize( vViewPosition ) ) ), fr = 1.0 - ndv;',
  '  float wl = max( dot( diffuseColor.rgb, vec3( 0.333 ) ), 0.3 );',
  '  if ( vWear.w < 1.5 ) totalEmissiveRadiance += vec3( 0.9, 0.95, 1.0 ) * ( pow( ndv, 10.0 ) * 0.9 + fr * fr * 0.7 );',
  '  else if ( vWear.w < 2.5 ) totalEmissiveRadiance += diffuseColor.rgb * ( 1.5 + 0.35 * sin( uWearTime * 2.6 + vBodyRest.y * 6.0 ) );',
  '  else if ( vWear.w < 3.5 ) diffuseColor.rgb = mix( diffuseColor.rgb, wrHsv( fract( fr * 1.6 + vBodyRest.y * 0.8 + vWear.y * 0.01 ), 0.55, wl * 1.15 ), 0.65 );',
  '  else if ( vWear.w < 4.5 ) {',
  '    diffuseColor.rgb = wrHsv( fract( uWearTime * 0.12 + vBodyRest.y * 0.7 + fr * 0.3 ), 0.68, wl );',
  '    totalEmissiveRadiance += diffuseColor.rgb * 0.22;',
  '  } else totalEmissiveRadiance += vec3( 0.9, 0.95, 1.0 ) * fr * fr * 0.8;',
  '}',
].join('\n');

/** Chains the wear patch onto an avatar material that already has the body paint patch (bodyPaintMaterial). */
export function wearMaterial(mat) {
  const base = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    base?.(shader, renderer);
    WEAR_UNIFORMS.uWearGfx.value ??= gfxTexture();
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
