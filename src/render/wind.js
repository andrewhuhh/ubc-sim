import * as THREE from 'three';
import { blend } from './weathermix.js';

export const WIND_PERIOD = 6;
const PERIOD = WIND_PERIOD;
const WAVELENGTH = 42;
const WRAP = 3 * PERIOD * 200;
const KMH = { clear: [9, 16], cloudy: [15, 26], fog: [4, 7], rain: [27, 52], snow: [20, 34] };
const SPEED = Object.fromEntries(Object.entries(KMH).map(([k, v]) => [k, v[0]]));
const GUST = Object.fromEntries(Object.entries(KMH).map(([k, v]) => [k, v[1]]));

/** The wind for a weather kind or a weathermix.js blend as { speed, gust } in km/h. The one place wind is read, so a weather schedule can supply it. */
export function windOf(weather) {
  return { speed: blend(weather, SPEED, KMH.cloudy[0]), gust: blend(weather, GUST, KMH.cloudy[1]) };
}

export const WIND = {
  uWindTime: { value: 0 },
  uWindStrength: { value: 0.3 },
  uWindGust: { value: 0 },
  uWindDir: { value: new THREE.Vector3(0.924, 0, -0.383).normalize() },
};

export function updateWind(dt, weather) {
  const { speed, gust } = windOf(weather);
  const k = 1 - Math.exp(-dt / 2.5);
  WIND.uWindStrength.value += (Math.min(1, 0.06 + speed / 34) - WIND.uWindStrength.value) * k;
  WIND.uWindGust.value += (Math.min(1, Math.max(0, gust - speed) / 28) - WIND.uWindGust.value) * k;
  WIND.uWindTime.value = (WIND.uWindTime.value + dt) % WRAP;
}

const HARMONICS = [-56, 28, -8, 1].map((w, i) => {
  const ratio = (i + 1) / 3.35, re = 1 - ratio * ratio, loss = 0.48 * ratio, d = re * re + loss * loss;
  return [(w * re) / d / 128, (w * loss) / d / 128].map((v) => v.toFixed(6));
});
const [[A1, B1], [A2, B2], [A3, B3], [A4, B4]] = HARMONICS;
const f = (v) => v.toFixed(4);

export const WIND_GLSL = `
#ifndef UBC_WIND
#define UBC_WIND
uniform float uWindTime;
uniform float uWindStrength;
uniform float uWindGust;
uniform vec3 uWindDir;
#ifdef WIND_BRANCH
attribute vec3 aBranch;
#endif
// Adapted from glsl-studies common/wind.glsl (windResponse, windTrait, windInstanceSample, windSection/windDeform for an upright axis). Credits: https://github.com/gokayfem/glsl-studies/blob/main/credit.md#shader-common-wind
vec3 windResponse( float phase, float strength, float flutterPhase ) {
  float c = cos( phase ), s = sin( phase );
  float c2 = 2.0 * c * c - 1.0, s2 = 2.0 * s * c;
  float c3 = c * c2 - s * s2, s3 = s * c2 + c * s2;
  float c4 = 2.0 * c2 * c2 - 1.0, s4 = 2.0 * s2 * c2;
  float bend = 0.2734375 + ${A1} * c + ${B1} * s + ${A2} * c2 + ${B2} * s2 + ${A3} * c3 + ${B3} * s3 + ${A4} * c4 + ${B4} * s4;
  float gust = 0.5 - 0.5 * c;
  gust *= gust;
  gust *= gust;
  float load = strength * gust;
  float flutter = smoothstep( 0.18, 0.76, load );
  return vec3( strength * bend, 0.16 * load + 0.43 * flutter * sin( 8.0 * phase + flutterPhase - 0.55 ), flutter * sin( 8.0 * phase + flutterPhase - 1.18 ) );
}
float windTrait( highp uint id, highp uint stream ) {
  highp uint x = id * 747796405u + stream * 2891336453u + 1u;
  x ^= x >> 16u;
  x *= 2246822519u;
  x ^= x >> 13u;
  x *= 3266489917u;
  x ^= x >> 16u;
  return float( x >> 8u ) / 16777216.0;
}
highp uint windId( vec2 xz ) {
  ivec2 q = ivec2( floor( xz * 10.0 + 0.5 ) );
  return uint( q.x ) * 73856093u ^ uint( q.y ) * 19349663u;
}
vec3 windInstanceSample( vec3 anchorWorld, highp uint id ) {
  float cycles = mod( uWindTime, ${f(3 * PERIOD)} ) / ${f(PERIOD)} - dot( anchorWorld, uWindDir ) / ${f(WAVELENGTH)};
  float envelope = 0.84 + 0.16 * cos( 2.09439510239 * cycles );
  float gust = 0.5 + 0.5 * sin( ${f(2 * Math.PI / PERIOD)} * uWindTime - dot( anchorWorld, uWindDir ) / 19.0 + 1.6 * sin( ${f(2 * Math.PI / (3 * PERIOD))} * uWindTime ) );
  envelope *= 1.0 + 0.75 * uWindGust * gust * gust * gust;
  float lag = 0.035 * ( windTrait( id, 0u ) - 0.5 );
  vec3 r = windResponse( 6.28318530718 * fract( cycles - lag ), clamp( uWindStrength * envelope, 0.0, 1.0 ), 6.28318530718 * windTrait( id, 1u ) );
  r.x *= mix( 0.82, 1.18, windTrait( id, 2u ) );
  r.yz *= mix( 0.75, 1.25, windTrait( id, 3u ) );
  return r;
}
vec3 windBend( vec3 rel, float span, vec2 pose ) {
  if ( rel.y <= 0.0 ) return vec3( 0.0 );
  vec2 section = pose * smoothstep( 0.0, span, rel.y );
  vec3 side = vec3( -uWindDir.z, 0.0, uWindDir.x );
  vec2 p = vec2( dot( rel, side ), dot( rel, uWindDir ) );
  float c = cos( section.y ), s = sin( section.y );
  vec2 q = mat2( c, s, -s, c ) * p + vec2( 0.0, section.x );
  return side * ( q.x - p.x ) + uWindDir * ( q.y - p.y );
}
vec3 windToLocal( mat3 m, vec3 d ) {
  return vec3( dot( m[ 0 ], d ) / dot( m[ 0 ], m[ 0 ] ), dot( m[ 1 ], d ) / dot( m[ 1 ], m[ 1 ] ), dot( m[ 2 ], d ) / dot( m[ 2 ], m[ 2 ] ) );
}
vec3 windFlutter( vec3 rel, float amount ) {
  float w = sin( dot( rel, vec3( 1.3, 1.9, 1.1 ) ) );
  return ( vec3( -uWindDir.z, 0.0, uWindDir.x ) * w + vec3( 0.0, 0.6, 0.0 ) * ( 1.0 - abs( w ) ) ) * amount;
}
#endif
`;

export const WIND_TREE = `
{
  mat3 windM = mat3( modelMatrix ) * mat3( instanceMatrix );
  vec3 windAnchor = ( modelMatrix * vec4( instanceMatrix[ 3 ].xyz, 1.0 ) ).xyz;
  vec3 windRel = windM * transformed;
  vec3 windG = windInstanceSample( windAnchor, windId( windAnchor.xz ) );
  vec3 windD = windBend( windRel, 26.0, vec2( 0.85 * windG.x, 0.02 * windG.y ) );
  #ifdef WIND_FLUTTER
  windD += windFlutter( windRel, 0.07 * windG.z * smoothstep( 1.5, 4.0, windRel.y ) * step( uv.x, 0.9 ) );
  #endif
  #ifdef WIND_BRANCH
  {
    float windS = clamp( uWindStrength, 0.0, 1.0 ) * ( 0.7 + 0.3 * windG.x / max( uWindStrength, 0.05 ) );
    float windP = 6.28318530718 * ( aBranch.y + windTrait( windId( windAnchor.xz ), 4u ) );
    vec3 windSide = vec3( -uWindDir.z, 0.0, uWindDir.x );
    float windB = aBranch.x * aBranch.x * windS;
    windD += ( uWindDir * ( 0.5 + 0.5 * sin( ${f(8 * Math.PI / PERIOD)} * uWindTime + windP ) ) * 0.5 + windSide * sin( ${f(6 * Math.PI / PERIOD)} * uWindTime + windP * 1.3 ) * 0.32 + vec3( 0.0, 0.14, 0.0 ) * sin( ${f(10 * Math.PI / PERIOD)} * uWindTime + windP ) ) * windB * 0.45;
    float windL = ( 1.0 - step( 0.9, uv.x ) * step( 0.5, uv.y ) ) * aBranch.x * windS;
    windD += vec3( sin( ${f(40 * Math.PI / PERIOD)} * uWindTime + windP * 3.0 + dot( windRel, vec3( 2.1, 1.7, 2.9 ) ) ), 0.6 * sin( ${f(46 * Math.PI / PERIOD)} * uWindTime + windP * 5.0 + windRel.y * 2.3 ), cos( ${f(34 * Math.PI / PERIOD)} * uWindTime + windP * 2.0 + windRel.x * 1.9 ) ) * 0.05 * windL;
  }
  #endif
  transformed += windToLocal( windM, windD );
}
`;

export const WIND_SHRUB = `
{
  vec3 windAnchor = vec3( aWind.y, 0.0, aWind.z );
  vec3 windRel = vec3( transformed.x - aWind.y, aWind.x, transformed.z - aWind.z );
  vec3 windG = windInstanceSample( windAnchor, windId( windAnchor.xz ) );
  vec3 windD = windBend( windRel, 2.2, vec2( 0.1 * windG.x, 0.06 * windG.y ) );
  windD += windFlutter( windRel, 0.03 * windG.z * smoothstep( 0.2, 0.8, aWind.x ) );
  transformed += windD;
}
`;
