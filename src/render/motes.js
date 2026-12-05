import * as THREE from 'three';
import { QUALITY } from '../core/quality.js';
import { WIND } from './wind.js';
import { FOLIAGE } from './foliage.js';

// Ambient motes: dust and pollen drifting around the camera that catch the low sun, and falling leaves in autumn. One
// GPU-only Points draw; every mote is a seed, wrapped into a box that follows the camera, so nothing moves on the CPU.
const MAX = 800, COUNT = [0, 220, 500, 800];
const BOX = new THREE.Vector3(18, 8, 18);

const VERT = `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec4 aSeed;
uniform float uMoteTime;
uniform vec3 uMoteBox;
uniform vec3 uMoteWind;
uniform vec4 uMoteAmt;
uniform vec3 uMoteSun;
uniform vec3 uMoteSunCol;
uniform float uMotePx;
varying vec3 vCol;
varying float vAlpha;
varying float vLeaf;
varying float vRot;
void main() {
  float t = uMoteTime, leaf = step( aSeed.w, uMoteAmt.y );
  vec3 s = aSeed.xyz * 6.2831;
  vec3 wob = vec3( sin( t * 0.37 + s.x * 5.0 ) + 0.5 * sin( t * 0.83 + s.y * 3.0 ), 0.6 * sin( t * 0.29 + s.z * 4.0 ), cos( t * 0.41 + s.y * 5.0 ) + 0.5 * cos( t * 0.71 + s.x * 2.0 ) );
  vec3 p = aSeed.xyz * uMoteBox + uMoteWind * t * mix( 0.35, 0.8, leaf ) + wob * mix( 0.5, 1.2, leaf ) - vec3( 0.0, leaf * 0.7 * t, 0.0 );
  p = mod( p - cameraPosition + uMoteBox * 0.5, uMoteBox ) - uMoteBox * 0.5 + cameraPosition;
  vec4 mv = viewMatrix * vec4( p, 1.0 );
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
  float d = max( -mv.z, 0.1 );
  vec3 q = abs( p - cameraPosition ) / ( uMoteBox * 0.5 );
  float fade = ( 1.0 - smoothstep( 0.6, 1.0, max( q.x, max( q.y, q.z ) ) ) ) * smoothstep( 0.6, 2.0, d );
  float g = pow( max( dot( normalize( p - cameraPosition ), uMoteSun ), 0.0 ), 5.0 );
  vec3 leafCol = mix( vec3( 0.5, 0.2, 0.05 ), vec3( 0.78, 0.5, 0.12 ), fract( aSeed.w * 37.0 ) ) * uMoteAmt.w;
  vCol = mix( uMoteSunCol * ( 0.5 + 2.5 * g ), leafCol, leaf );
  vAlpha = fade * mix( uMoteAmt.x * ( 0.35 + 0.65 * g ), 0.9, leaf );
  vLeaf = leaf;
  vRot = t * ( 1.5 + 2.0 * fract( aSeed.w * 91.0 ) ) + s.z;
  gl_PointSize = uMotePx * mix( 0.045 * ( 0.6 + 0.8 * fract( aSeed.w * 53.0 ) ), 0.15, leaf ) / d;
  if ( vAlpha < 0.003 ) gl_Position = vec4( 0.0, 0.0, 2.0, 1.0 );
}
`;

const FRAG = `
#include <logdepthbuf_pars_fragment>
varying vec3 vCol;
varying float vAlpha;
varying float vLeaf;
varying float vRot;
void main() {
  #include <logdepthbuf_fragment>
  vec2 c = gl_PointCoord - 0.5;
  float a;
  if ( vLeaf > 0.5 ) {
    float cr = cos( vRot ), sr = sin( vRot );
    c = vec2( c.x * cr - c.y * sr, c.x * sr + c.y * cr );
    c.y *= 0.45 + 0.55 * abs( sin( vRot * 0.7 ) );
    a = 1.0 - smoothstep( 0.18, 0.24, length( c * vec2( 1.0, 2.2 ) ) );
  } else a = 1.0 - smoothstep( 0.1, 0.5, length( c ) );
  gl_FragColor = vec4( vCol, a * vAlpha );
  if ( gl_FragColor.a < 0.004 ) discard;
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const smooth = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The motes' Points mesh; add it to the scene and call `update` once a frame from the sky. */
export function createMotes() {
  const seeds = new Float32Array(MAX * 4);
  for (let i = 0; i < MAX; i++) {
    const h = (k) => { const x = Math.sin((i + 1) * (12.9898 + k * 78.233)) * 43758.5453; return x - Math.floor(x); };
    seeds.set([h(1), h(2), h(3), h(4)], i * 4);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX * 3), 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
  const uniforms = {
    uMoteTime: { value: 0 }, uMoteBox: { value: BOX }, uMoteWind: { value: new THREE.Vector3() },
    uMoteAmt: { value: new THREE.Vector4() }, uMoteSun: { value: new THREE.Vector3(0, 1, 0) },
    uMoteSunCol: { value: new THREE.Color() }, uMotePx: { value: 500 },
  };
  const mesh = new THREE.Points(geo, new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  const size = new THREE.Vector2();
  mesh.onBeforeRender = (renderer, scene, camera) => {
    const h = renderer.getRenderTarget()?.viewport.w ?? renderer.getDrawingBufferSize(size).y;
    uniforms.uMotePx.value = (h / 2) * camera.projectionMatrix.elements[5];
  };
  return {
    mesh,
    /** Day and golden-hour light, the sun, and rain or snow (which take over the air). */
    update(dt, { day, golden, sunDir, sunCol, precip }) {
      const n = COUNT[QUALITY.ambient || 0] || 0;
      const y = ((FOLIAGE.uFoliageYear.value % 4) + 4) % 4;
      const fall = Math.max(0, 1 - Math.abs(y - 2.5)), clear = 1 - smooth(0.02, 0.2, precip);
      const motes = day * clear * (0.35 + 0.65 * golden), leaves = 0.4 * fall * clear;
      mesh.visible = n > 0 && motes + leaves > 0.01;
      if (!mesh.visible) return;
      geo.setDrawRange(0, n);
      uniforms.uMoteTime.value = (uniforms.uMoteTime.value + dt) % 3600;
      uniforms.uMoteWind.value.copy(WIND.uWindDir.value).multiplyScalar(0.3 + 1.6 * WIND.uWindStrength.value);
      uniforms.uMoteAmt.value.set(motes, leaves, 0, 0.35 + 0.65 * day);
      uniforms.uMoteSun.value.copy(sunDir);
      uniforms.uMoteSunCol.value.copy(sunCol);
    },
  };
}
