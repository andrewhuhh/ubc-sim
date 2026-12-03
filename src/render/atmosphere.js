import * as THREE from 'three';
import { QUALITY } from '../core/quality.js';
import { STYLE } from './style.js';
import { FOLIAGE } from './foliage.js';

const A = STYLE.atmosphere;
const f = (v) => v.toFixed(4);

/** Uniforms every paint material's fog reads: aerial amount, mist amount, mist top, aerial distance; sun direction and night keep; sun-side air tint. */
export const ATMOS = {
  uAtmos: { value: new THREE.Vector4() },
  uAtmosSun: { value: new THREE.Vector4(0, 1, 0, 0) },
  uAtmosTint: { value: new THREE.Color(0, 0, 0) },
};

/** What the paint post-process reads each frame: shaft strength and colour, the sun direction, the grade gain and saturation, and the bloom boost. */
export const POST_ATMOS = { shaft: 0, sunDir: new THREE.Vector3(0, 1, 0), sunCol: new THREE.Color(), grade: new THREE.Vector3(1, 1, 1), sat: 1, bloom: 1 };

/**
 * Replaces three's fog in `paintMaterial`: distance pulls colour toward the air (horizon colour, warmer toward the
 * sun) and takes some saturation, low mist pools below the mist top, then the usual linear fog. At night the result is
 * never darker than the lit surface, so lamps and windows keep their punch.
 */
export const ATMOS_FOG = [
  '#ifdef USE_FOG',
  '{',
  '  vec3 c0 = gl_FragColor.rgb, c = c0;',
  '  if ( uAtmos.x + uAtmos.y > 0.0 ) {',
  '    vec3 vd = vPaintPos - cameraPosition;',
  '    float d = length( vd );',
  '    float aer = uAtmos.x * ( 1.0 - exp( -d / uAtmos.w ) );',
  '    float mist = uAtmos.y * ( 1.0 - exp( -d / ' + f(A.mistDist) + ' ) ) * exp( -max( vPaintPos.y - uAtmos.z, 0.0 ) / ' + f(A.mistFall) + ' );',
  '    float sunward = pow( max( dot( vd / max( d, 1e-3 ), uAtmosSun.xyz ), 0.0 ), 8.0 );',
  '    vec3 air = fogColor + uAtmosTint * sunward;',
  '    c = mix( c, vec3( dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ) ), aer * ' + f(A.desat) + ' );',
  '    c = mix( c, air, clamp( aer * ' + f(A.aerialMix) + ' + mist, 0.0, 0.9 ) );',
  '    c = mix( c, max( c, c0 ), uAtmosSun.w );',
  '  }',
  '  gl_FragColor.rgb = mix( c, fogColor, smoothstep( fogNear, fogFar, vFogDepth ) );',
  '}',
  '#endif',
].join('\n');

const smooth = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const SEASONS = ['spring', 'summer', 'fall', 'winter'];
const gain = new THREE.Vector3(), season = new THREE.Vector3(), tmp = new THREE.Vector3();
const luma = (v) => v.x * 0.2126 + v.y * 0.7152 + v.z * 0.0722;

/**
 * Once a frame from the sky: sets the air, mist, shafts, bloom boost and grade from the sun's elevation `e`, the
 * day and dusk levels, overcast, the eased fog and rain amounts, the game hour and the season, scaled by
 * `QUALITY.atmosphere` (0 turns all of it off).
 */
export function updateAtmosphere({ hour, e, day, over, fog, rain, sunDir, sunCol }) {
  const q = QUALITY.atmosphere || 0, on = q > 0 ? 1 : 0, night = 1 - day;
  const golden = smooth(-0.02, 0.05, e) * (1 - smooth(0.12, 0.3, e)) * (1 - over);
  const dawn = Math.exp(-(((hour - 6.5) / 1.8) ** 2));
  const mist = Math.min(0.6, A.mist.dawn * dawn + A.mist.night * night + A.mist.fog * fog + A.mist.rain * rain);
  ATMOS.uAtmos.value.set(on, on * mist, A.mistTop + A.mistFogTop * fog, A.aerial * (1 - 0.4 * over));
  ATMOS.uAtmosSun.value.set(sunDir.x, sunDir.y, sunDir.z, night);
  ATMOS.uAtmosTint.value.copy(sunCol).multiplyScalar(on * A.sunGlow * (golden + 0.25 * day) * (1 - over));
  POST_ATMOS.shaft = q >= 2 && e > 0 ? A.shafts * golden : 0;
  POST_ATMOS.sunDir.copy(sunDir);
  POST_ATMOS.sunCol.copy(sunCol);
  POST_ATMOS.bloom = 1 + on * A.nightBloom * night;
  const G = STYLE.grade, wGold = golden * day, wDay = day - wGold;
  gain.set(0, 0, 0);
  let sat = 0;
  for (const [w, [g, s]] of [[wDay, G.day], [wGold, G.golden], [night, G.night]]) {
    gain.addScaledVector(tmp.fromArray(g), w);
    sat += s * w;
  }
  const y = ((FOLIAGE.uFoliageYear.value % 4) + 4) % 4 - 0.5, i = Math.floor(y), t = y - i;
  const a = G[SEASONS[(i + 4) % 4]], b = G[SEASONS[(i + 5) % 4]];
  season.fromArray(a[0]).lerp(tmp.fromArray(b[0]), t);
  gain.multiply(season);
  sat *= a[1] + (b[1] - a[1]) * t;
  gain.divideScalar(luma(gain));
  POST_ATMOS.grade.set(1, 1, 1).lerp(gain, on);
  POST_ATMOS.sat = 1 + (sat - 1) * on;
}
