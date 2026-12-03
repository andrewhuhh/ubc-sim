import * as THREE from 'three';
import { QUALITY } from '../core/quality.js';

/** On (QUALITY.level above Low) and the sky's cloud cover, set from the sky each frame. */
export const GLASS = { uGlass: { value: new THREE.Vector2() } };

/**
 * What a glass pane reflects, from the world-space reflection vector and a per-pane hash: a hazy horizon under the
 * sky tint, drifting clouds, a dark ground band with a ragged skyline, and a small per-pane tilt so a curtain wall reads
 * as many panes. Needs paint's uSkyTint, uWind and NOISE_GLSL.
 */
export const GLASS_GLSL = [
  'uniform vec2 uGlass;',
  'vec3 glassEnv( vec3 r, float h ) {',
  '  r = normalize( r + vec3( h - 0.5, ( fract( h * 7.31 ) - 0.5 ) * 0.5, fract( h * 3.17 ) - 0.5 ) * 0.08 );',
  '  float lum = dot( uSkyTint, vec3( 0.2126, 0.7152, 0.0722 ) );',
  '  vec3 haze = mix( uSkyTint, vec3( lum * 1.2 ), 0.5 );',
  '  vec3 sky = mix( haze, uSkyTint * 0.8, smoothstep( 0.02, 0.5, r.y ) );',
  '  vec2 cp = r.xz / ( max( r.y, 0.0 ) + 0.2 ) * 1.4 + uWind * 0.0008;',
  '  float cl = smoothstep( 0.62 - 0.3 * uGlass.y, 0.9, lookNoise( cp ) * 0.65 + lookNoise( cp * 2.3 + 7.0 ) * 0.35 + 0.1 );',
  '  sky = mix( sky, vec3( lum * 1.35 + 0.03 ), cl * smoothstep( 0.02, 0.15, r.y ) * 0.7 );',
  '  float az = atan( r.z, r.x );',
  '  float line = 0.012 + 0.09 * step( 0.5, lookNoise( vec2( az * 7.0, 3.1 ) ) ) * lookNoise( vec2( az * 31.0, 1.7 ) );',
  '  vec3 ground = mix( vec3( 0.045, 0.05, 0.055 ), haze * 0.3, smoothstep( -0.5, 0.0, r.y ) );',
  '  return mix( ground, sky, smoothstep( line - 0.004, line + 0.004, r.y ) );',
  '}',
].join('\n');

/**
 * GLSL that adds the glass reflection to `totalEmissiveRadiance` where `cond` holds, with a Fresnel rise toward
 * grazing views and a per-pane hash from 1.5 m world cells. `amount` is the strength at grazing angles.
 */
export function glassEmission(amount, cond = 'true') {
  return [
    'if ( uGlass.x > 0.5 && ' + cond + ' ) {',
    '  vec3 nw = normalize( inverseTransformDirection( normal, viewMatrix ) );',
    '  vec3 vw = normalize( vPaintPos - cameraPosition );',
    '  float fres = 0.2 + 0.8 * pow( 1.0 - saturate( dot( -vw, nw ) ), 3.0 );',
    '  totalEmissiveRadiance += glassEnv( reflect( vw, nw ), lookHash( floor( vPaintPos.xz / 1.5 ) + floor( vPaintPos.y / 1.5 ) ) ) * fres * ' + amount.toFixed(3) + ';',
    '}',
  ].join('\n');
}

/** Wraps a paint material so its whole surface reflects like glass (storefront panes, landmark glazing). */
export function withGlass(mat, amount = 0.45) {
  const base = mat.onBeforeCompile, key = mat.customProgramCacheKey() + '-glass';
  mat.onBeforeCompile = (shader, renderer) => {
    base(shader, renderer);
    Object.assign(shader.uniforms, GLASS);
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', GLASS_GLSL + '\nvoid main() {')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + glassEmission(amount));
  };
  mat.customProgramCacheKey = () => key;
  return mat;
}

/** Once a frame from the sky: off on Low, and how overcast it is (0 clear, 1 overcast). */
export function updateGlass(over) {
  GLASS.uGlass.value.set(QUALITY.level > 0 ? 1 : 0, over);
}
