import * as THREE from 'three';
import { PAINT } from './paint.js';
import { WATER, shoreOf } from './water.js';
import { heightAt, WATER_LEVEL } from '../world/terrain.js';

// The sea floor and the water around a swimmer under the ocean (built by render/underwater.js only with core/flags.js DIVE_OPEN). One
// prebuilt mesh, one program, one draw: a grid of SEABED.cells cells SEABED.step m apart that snaps to the camera on that
// step, its outer ring pushed out to SEABED.far, a flat ceiling at the waterline (Snell's window from below) and a skirt
// closing the box. The vertex shader reads the floor from the ocean's own depth texture (render/water.js shoreTexture,
// the terrain's heights on a 3.8 m grid, uploaded once at boot), so nothing is written to the GPU after the warm-up and
// the floor stays put as the grid follows the swimmer. The terrain mesh leaves out triangles deeper than 0.6 m
// (world/terrain.js DRY); the floor draws from SEABED.join down, so the two overlap instead of leaving a hole.
// Within `lift` m under the waterline the ceiling lifts to stay past the camera's near plane, so the view never clips through
// it; render/underwater.js sets lift to 0 instead, since it splits the view at the waterline across the near plane, and
// shares its lens (`uLens`, the waterline across the near plane in screen space, and the ray basis) so the ceiling only
// draws on the lens's wet side, shaded from the pixel's own ray (a ceiling a few cm over the lens is too thin a sliver of
// its 640 m quad to interpolate): a lens just under the surface still shows the sky above its meniscus. Without it (`uLensOn` 0) the
// ceiling draws whenever the camera is under the waterline.
export const SEABED = { cells: 48, step: 2, far: 320, join: 0.4, sink: 0.03, show: 0.3, clear: 18, lift: 0.2 };

const N = SEABED.cells + 1;

function geometry() {
  const pos = [], idx = [], H = SEABED.cells * SEABED.step / 2;
  const at = (i) => (i === 0 ? -SEABED.far : i === SEABED.cells ? SEABED.far : i * SEABED.step - H);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) pos.push(at(i), 0, at(j));
  for (let j = 0; j < SEABED.cells; j++) {
    for (let i = 0; i < SEABED.cells; i++) {
      const a = j * N + i;
      idx.push(a, a + N, a + 1, a + 1, a + N, a + N + 1);
    }
  }
  const F = SEABED.far, base = pos.length / 3;
  for (const [x, z] of [[-F, -F], [F, -F], [F, F], [-F, F]]) pos.push(x, 1, z);
  idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  const low = pos.length / 3;
  for (const [x, z] of [[-F, -F], [F, -F], [F, F], [-F, F]]) pos.push(x, 2, z);
  for (let k = 0; k < 4; k++) {
    const a = low + k, b = low + ((k + 1) % 4), c = base + ((k + 1) % 4), d = base + k;
    idx.push(a, b, c, a, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
  return g;
}

const VERT = `
#include <common>
uniform sampler2D uShoreTex;
uniform vec4 uShoreBox;
uniform vec2 uOrigin;
uniform float uWater, uSink, uLift;
varying vec3 vW;
varying float vKind;
#include <logdepthbuf_pars_vertex>
float bedDepth( vec2 xz ) {
  vec2 suv = ( xz - uShoreBox.xy ) * uShoreBox.zw;
  float inBox = step( 0.0, suv.x ) * step( suv.x, 1.0 ) * step( 0.0, suv.y ) * step( suv.y, 1.0 );
  return mix( 9.0, texture( uShoreTex, suv ).r * 10.0 - 2.0, inBox );
}
void main() {
  vec3 w = vec3( position.x + uOrigin.x, 0.0, position.z + uOrigin.y );
  vKind = position.y;
  if ( position.y < 0.5 ) {
    float d = bedDepth( w.xz );
    w.y = uWater - d - uSink + ( 0.07 * sin( w.x * 0.83 + w.z * 0.31 ) + 0.05 * sin( w.z * 1.27 - w.x * 0.49 ) ) * smoothstep( 0.6, 2.0, d );
  } else w.y = position.y < 1.5 ? max( uWater, cameraPosition.y + uLift ) : uWater - 24.0;
  vW = w;
  gl_Position = projectionMatrix * viewMatrix * vec4( w, 1.0 );
  #include <logdepthbuf_vertex>
}`;

const FRAG = `
uniform sampler2D uShoreTex, uRippleTex;
uniform vec4 uShoreBox;
uniform vec3 uSkyTint, uDeep, uShallow, uSand;
uniform float uWater, uWTime, uJoin, uClear, uNight;
uniform vec4 uLens;
uniform vec3 uLensFwd, uLensRx, uLensRy;
uniform vec2 uLensPx;
uniform float uLensOn;
varying vec3 vW;
varying float vKind;
#include <logdepthbuf_pars_fragment>
float bedDepth( vec2 xz ) {
  vec2 suv = ( xz - uShoreBox.xy ) * uShoreBox.zw;
  float inBox = step( 0.0, suv.x ) * step( suv.x, 1.0 ) * step( 0.0, suv.y ) * step( suv.y, 1.0 );
  return mix( 9.0, texture( uShoreTex, suv ).r * 10.0 - 2.0, inBox );
}
vec2 rip( vec2 uv ) { return texture( uRippleTex, uv ).rg * 2.0 - 1.0; }
void main() {
  #include <logdepthbuf_fragment>
  vec3 view = vW - cameraPosition;
  float dist = length( view );
  vec3 dir = view / dist;
  float under = step( cameraPosition.y, uWater );
  float day = clamp( dot( uSkyTint, vec3( 0.3, 0.55, 0.15 ) ) * 1.5, uNight, 1.0 );
  float camDepth = max( 0.0, uWater - cameraPosition.y );
  vec3 haze = mix( uDeep, uShallow, smoothstep( -0.4, 0.6, dir.y ) ) * day * exp( -camDepth * 0.05 );
  vec3 col;
  if ( vKind < 0.5 ) {
    float d = uWater - vW.y;
    if ( d < uJoin ) discard;
    vec2 a = rip( vW.xz * 0.061 + uWTime * vec2( 0.013, 0.007 ) ), b = rip( vW.xz * 0.097 - uWTime * vec2( 0.006, 0.015 ) );
    float caustic = pow( clamp( 1.0 - length( a + b ) * 1.15, 0.0, 1.0 ), 5.0 ) * exp( -d * 0.18 );
    vec2 grain = rip( vW.xz * 0.37 );
    vec3 sand = uSand * ( 0.86 + 0.14 * grain.x ) * mix( 1.0, 0.72, smoothstep( 2.0, 9.0, d ) );
    float lightDown = exp( -d * 0.11 );
    col = sand * day * ( 0.35 + 0.65 * lightDown ) + vec3( 0.9, 1.0, 0.85 ) * caustic * day * 0.55;
    col = mix( col, haze, 1.0 - exp( -( dist + 0.5 * d ) / uClear ) );
  } else if ( vKind < 1.5 ) {
    vec3 rd = dir;
    float rl = dist;
    if ( uLensOn > 0.5 ) {
      vec2 n = gl_FragCoord.xy * uLensPx * 2.0 - 1.0;
      if ( uLens.w < 0.5 || uLens.x + uLens.y * n.x + uLens.z * n.y > 0.0 ) discard;
      rd = normalize( uLensFwd + n.x * uLensRx + n.y * uLensRy );
      rl = camDepth / max( rd.y, 1e-3 );
      haze = mix( uDeep, uShallow, smoothstep( -0.4, 0.6, rd.y ) ) * day * exp( -camDepth * 0.05 );
    } else if ( under < 0.5 ) discard;
    vec2 s = rip( vW.xz * 0.05 + uWTime * vec2( 0.011, 0.006 ) ) + rip( vW.xz * 0.12 - uWTime * vec2( 0.004, 0.013 ) );
    float up = clamp( rd.y + 0.08 * s.x, 0.0, 1.0 );
    float window = smoothstep( 0.62, 0.7, up );
    vec3 sky = mix( uSkyTint * 1.25, vec3( 1.0, 0.98, 0.9 ) * day * 1.6, pow( up, 18.0 ) * 0.6 );
    col = mix( uDeep * day * 0.85, sky, window );
    col = mix( col, haze, 1.0 - exp( -rl / ( uClear * 2.0 ) ) );
  } else col = haze;
  gl_FragColor = vec4( col, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Seabed {
  /** shore: { tex, box } from the ocean material (render/water.js shoreOf(ocean material)). */
  constructor(shore) {
    this.uniforms = {
      uShoreTex: { value: shore.tex },
      uShoreBox: { value: shore.box },
      uOrigin: { value: new THREE.Vector2() },
      uWater: { value: WATER_LEVEL },
      uSink: { value: SEABED.sink },
      uLift: { value: SEABED.lift },
      uLens: { value: new THREE.Vector4() },
      uLensFwd: { value: new THREE.Vector3() },
      uLensRx: { value: new THREE.Vector3() },
      uLensRy: { value: new THREE.Vector3() },
      uLensPx: { value: new THREE.Vector2(1, 1) },
      uLensOn: { value: 0 },
      uNight: { value: 0.04 },
      uJoin: { value: SEABED.join },
      uClear: { value: SEABED.clear },
      uDeep: { value: new THREE.Color('#0f4a5c') },
      uShallow: { value: new THREE.Color('#3f9aa0') },
      uSand: { value: new THREE.Color('#b9a57a') },
      uSkyTint: PAINT.uSkyTint,
      uWTime: WATER.uWTime,
      uRippleTex: WATER.uRippleTex,
    };
    this.material = new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, fog: false });
    this.mesh = new THREE.Mesh(geometry(), this.material);
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.visible = false;
    this.mesh.name = 'seabed';
    this.under = false;
  }

  /** Per frame, from the camera alone: shown only while the eye is within SEABED.show of the waterline or under it. */
  update(camera) {
    const p = camera.position, s = SEABED.step;
    this.under = lensUnderSea(p);
    this.mesh.visible = p.y < WATER_LEVEL + SEABED.show;
    if (this.mesh.visible) this.uniforms.uOrigin.value.set(Math.round(p.x / s) * s, Math.round(p.z / s) * s);
    return this.mesh.visible;
  }
}

/** Whether a camera at p looks out from under the sea (its lens below the waterline over sea floor): underwater looks hook in here. */
export const lensUnderSea = (p) => p.y < WATER_LEVEL && heightAt(p.x, p.z) < WATER_LEVEL;

/** A sea floor beside an ocean mesh, added to group and hidden until the camera nears the water (tools/capture-diveplay.js; the game's is built by render/underwater.js). */
export function addSeabed(group, ocean) {
  const seabed = new Seabed(shoreOf(ocean.material));
  group.add(seabed.mesh);
  return seabed;
}
