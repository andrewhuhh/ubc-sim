import * as THREE from 'three';
import { PAINT } from './paint.js';
import { WATER } from './water.js';
import { WATER_LEVEL } from '../world/terrain.js';

// Kelp and schools of fish around an underwater camera (behind DIVE_OPEN, built by render/underwater.js). Two prebuilt
// instanced meshes, two programs, two draws, nothing written to the GPU after the warm-up: each instance is a fixed slot
// of a grid that snaps to the camera on its cell, and the vertex shader turns the slot into a world cell, seeds it from a
// hash of that cell (so a stalk or a school stays put as the grid follows the camera), reads the sea floor there from the
// ocean's resident depth texture (render/water.js shoreTexture, as render/seabed.js does) and sways or swims it on the
// water clock. A slot with nothing in its cell (too shallow, or outside a bed) collapses off screen. Schools are `live`
// in that share of the 14 m cells around the camera, so one is usually within a few metres of a diver, swimming in
// mid-water (a fish shrinks away within 2 m of the lens rather than fill it); each fish's silver flank brightens as it turns side-on to the camera and glints now and then (`uFlash`, 0
// under reduced motion). `night` keeps both readable in the dark. Scenery only: nothing in fishing reads them.
export const SEALIFE = {
  kelp: { cells: 24, cell: 4, segs: 7, minDepth: 1.8 },
  fish: { cells: 5, cell: 14, school: 28, minDepth: 2.2, live: 0.6, size: 1.3 },
  show: 0.3,
  night: 0.2,
};

const BED = `
#include <common>
uniform sampler2D uShoreTex;
uniform vec4 uShoreBox;
uniform float uWater, uWTime;
float bedDepth( vec2 xz ) {
  vec2 suv = ( xz - uShoreBox.xy ) * uShoreBox.zw;
  float inBox = step( 0.0, suv.x ) * step( suv.x, 1.0 ) * step( 0.0, suv.y ) * step( suv.y, 1.0 );
  return mix( 9.0, texture( uShoreTex, suv ).r * 10.0 - 2.0, inBox );
}
float slHash( vec2 p ) {
  vec3 q = fract( p.xyx * vec3( 0.1031, 0.11369, 0.13787 ) );
  q += dot( q, q.yzx + 19.19 );
  return fract( ( q.x + q.y ) * q.z );
}`;

const KELP_VERT = BED + `
attribute vec2 aSlot;
uniform vec2 uCell0;
uniform float uCell;
varying float vT, vLight;
#include <fog_pars_vertex>
#include <logdepthbuf_pars_vertex>
void main() {
  vec2 cell = uCell0 + aSlot;
  float h1 = slHash( cell ), h2 = slHash( cell + 17.3 ), h3 = slHash( cell + 41.9 ), h4 = slHash( cell + 73.1 );
  float bed = slHash( floor( cell / 6.0 ) + 5.7 );
  vec2 xz = ( cell + 0.2 + 0.6 * vec2( h1, h2 ) ) * uCell;
  float d = bedDepth( xz );
  float grow = step( ${SEALIFE.kelp.minDepth.toFixed(2)}, d ) * step( h3, 0.12 + 0.75 * bed * bed );
  if ( grow < 0.5 ) { gl_Position = vec4( 0.0, 0.0, 2.0, 1.0 ); vT = 0.0; vLight = 0.0; return; }
  float tall = clamp( d - 0.35, 0.8, 9.0 ) * mix( 0.55, 0.97, h4 );
  float t = position.y;
  float ang = h1 * 6.2831853 + position.z * 1.5707963;
  vec2 across = vec2( cos( ang ), sin( ang ) );
  float width = 0.34 * ( 0.45 + 0.9 * sin( 3.1415927 * min( 1.0, t * 1.15 ) ) ) * mix( 0.8, 1.3, h2 );
  float ph = h3 * 6.2831853 + dot( xz, vec2( 0.05, 0.07 ) );
  vec2 sway = vec2( sin( uWTime * 0.55 + ph ) + 0.4 * sin( uWTime * 1.3 + ph * 2.0 ), cos( uWTime * 0.43 + ph ) ) * pow( t, 1.6 ) * tall * 0.12;
  vec3 w = vec3( xz.x + across.x * position.x * width + sway.x, uWater - d + t * tall, xz.y + across.y * position.x * width + sway.y );
  vT = t;
  vLight = exp( -( uWater - w.y ) * 0.11 );
  vec4 mvPosition = viewMatrix * vec4( w, 1.0 );
  gl_Position = projectionMatrix * mvPosition;
  #include <logdepthbuf_vertex>
  #include <fog_vertex>
}`;

const KELP_FRAG = `
uniform vec3 uSkyTint, uStalk, uFrond;
varying float vT, vLight;
#include <fog_pars_fragment>
#include <logdepthbuf_pars_fragment>
void main() {
  #include <logdepthbuf_fragment>
  float day = clamp( dot( uSkyTint, vec3( 0.3, 0.55, 0.15 ) ) * 1.5, ${SEALIFE.night.toFixed(2)}, 1.0 );
  vec3 col = mix( uStalk, uFrond, smoothstep( 0.1, 0.7, vT ) ) * day * ( 0.3 + 0.7 * vLight );
  gl_FragColor = vec4( col, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

const FISH_VERT = BED + `
attribute vec3 aFish;
uniform vec2 uCell0;
uniform float uCell, uSchool, uFlash;
varying float vBack, vLight, vSide;
#include <fog_pars_vertex>
#include <logdepthbuf_pars_vertex>
void main() {
  vec2 cell = uCell0 + aFish.xy;
  float k = aFish.z;
  float h1 = slHash( cell + 3.1 ), h2 = slHash( cell + 29.7 ), h3 = slHash( cell + 61.3 ), h4 = slHash( cell + 97.9 );
  vec2 home = ( cell + 0.3 + 0.4 * vec2( h1, h2 ) ) * uCell;
  float dHome = bedDepth( home );
  float count = floor( mix( 0.45, 1.0, h4 ) * uSchool );
  float f1 = slHash( vec2( k, h1 * 91.0 ) ), f2 = slHash( vec2( k + 7.0, h2 * 53.0 ) ), f3 = slHash( vec2( k + 13.0, h3 * 37.0 ) );
  float live = step( h3, ${SEALIFE.fish.live.toFixed(2)} ) * step( ${SEALIFE.fish.minDepth.toFixed(2)}, dHome ) * step( k, count - 0.5 );
  if ( live < 0.5 ) { gl_Position = vec4( 0.0, 0.0, 2.0, 1.0 ); vBack = 0.0; vLight = 0.0; vSide = 0.0; return; }
  float dir = h4 < 0.5 ? 1.0 : -1.0, R = 2.5 + 3.5 * h2, speed = dir * ( 0.8 + 0.5 * h1 ) / R;
  float a = uWTime * speed + h3 * 6.2831853;
  vec3 off = ( vec3( f1, f2, f3 ) - 0.5 ) * vec3( 2.2, 1.0, 2.2 );
  off += 0.25 * vec3( sin( uWTime * 0.9 + k ), sin( uWTime * 1.3 + k * 2.1 ), cos( uWTime * 0.8 + k * 1.7 ) );
  vec2 c = home + R * vec2( cos( a ), sin( a ) ) + off.xz;
  float turn = 0.35 * sin( uWTime * 0.7 + k * 0.9 + h2 * 6.0 );
  vec2 fwd = dir * vec2( -sin( a + turn * dir ), cos( a + turn * dir ) );
  float d = bedDepth( c );
  float y = uWater - clamp( mix( 0.35, 0.6, h1 ) * dHome + off.y, 1.0, max( 1.0, d - 0.6 ) );
  float sc = ${SEALIFE.fish.size.toFixed(2)} * mix( 0.8, 1.25, f2 ) * mix( 0.85, 1.4, h2 ) * smoothstep( 0.9, 1.6, d ) * smoothstep( 0.6, 1.8, distance( vec3( c.x, y, c.y ), cameraPosition ) );
  vec3 p = position * sc;
  p.x += sin( uWTime * 11.0 + k * 1.9 ) * 0.25 * max( 0.0, -position.z ) * sc;
  vec2 side = vec2( fwd.y, -fwd.x );
  vec3 w = vec3( c.x + side.x * p.x + fwd.x * p.z, y + p.y, c.y + side.y * p.x + fwd.y * p.z );
  vBack = smoothstep( -0.01, 0.02, position.y );
  vLight = exp( -( uWater - w.y ) * 0.11 );
  float face = abs( dot( normalize( cameraPosition.xz - w.xz ), side ) );
  vSide = face * face * ( 0.3 + uFlash * 1.1 * pow( max( 0.0, sin( uWTime * 2.1 + k * 2.7 + h1 * 40.0 ) ), 16.0 ) );
  vec4 mvPosition = viewMatrix * vec4( w, 1.0 );
  gl_Position = projectionMatrix * mvPosition;
  #include <logdepthbuf_vertex>
  #include <fog_vertex>
}`;

const FISH_FRAG = `
uniform vec3 uSkyTint, uBelly, uBack;
varying float vBack, vLight, vSide;
#include <fog_pars_fragment>
#include <logdepthbuf_pars_fragment>
void main() {
  #include <logdepthbuf_fragment>
  float day = clamp( dot( uSkyTint, vec3( 0.3, 0.55, 0.15 ) ) * 1.5, ${SEALIFE.night.toFixed(2)}, 1.0 );
  vec3 col = ( mix( uBelly, uBack, vBack ) * ( 0.35 + 0.5 * vLight ) + vec3( 0.8, 0.92, 1.0 ) * vSide * ( 1.0 - vBack * 0.6 ) ) * day;
  gl_FragColor = vec4( col, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

function instanced(pos, idx, name, data, size) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.setAttribute(name, new THREE.InstancedBufferAttribute(data, size));
  g.instanceCount = data.length / size;
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
  return g;
}

// Two crossed ribbons of SEALIFE.kelp.segs rows (x across, y up the stalk 0..1, z which ribbon); one per grid slot.
function kelpGeometry() {
  const { cells, segs } = SEALIFE.kelp, pos = [], idx = [];
  for (let plane = 0; plane < 2; plane++) {
    const base = pos.length / 3;
    for (let s = 0; s <= segs; s++) pos.push(-0.5, s / segs, plane, 0.5, s / segs, plane);
    for (let s = 0; s < segs; s++) {
      const a = base + s * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const slot = new Float32Array(cells * cells * 2);
  for (let j = 0, n = 0; j < cells; j++) for (let i = 0; i < cells; i++, n++) slot.set([i - cells / 2, j - cells / 2], n * 2);
  return instanced(pos, idx, 'aSlot', slot, 2);
}

// A slim body (nose at +z, a diamond from the side and from above) and a forked tail; one per fish of every school slot.
function fishGeometry() {
  const { cells, school } = SEALIFE.fish;
  const pos = [0, 0, 0.16, 0, 0.045, 0, 0, -0.035, 0, 0.022, 0, 0, -0.022, 0, 0, 0, 0, -0.12, 0, 0.05, -0.2, 0, -0.05, -0.2];
  const idx = [0, 1, 3, 0, 3, 2, 0, 4, 1, 0, 2, 4, 1, 3, 5, 3, 2, 5, 4, 1, 5, 2, 4, 5, 5, 6, 7];
  const fish = new Float32Array(cells * cells * school * 3);
  for (let j = 0, n = 0; j < cells; j++) for (let i = 0; i < cells; i++) for (let k = 0; k < school; k++, n++) fish.set([i - cells / 2, j - cells / 2, k], n * 3);
  return instanced(pos, idx, 'aFish', fish, 3);
}

export class Sealife {
  /** shore: { tex, box } from the ocean material (render/water.js shoreOf). */
  constructor(shore) {
    const shared = { uShoreTex: { value: shore.tex }, uShoreBox: { value: shore.box }, uWater: { value: WATER_LEVEL }, uWTime: WATER.uWTime, uSkyTint: PAINT.uSkyTint };
    const mesh = (geometry, uniforms, vertexShader, fragmentShader, name) => {
      const material = new THREE.ShaderMaterial({ uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...shared, ...uniforms }, vertexShader, fragmentShader, side: THREE.DoubleSide, fog: true });
      return Object.assign(new THREE.Mesh(geometry, material), { frustumCulled: false, matrixAutoUpdate: false, visible: false, name });
    };
    const cell = (c) => ({ uCell0: { value: new THREE.Vector2() }, uCell: { value: c } });
    this.kelp = mesh(kelpGeometry(), { ...cell(SEALIFE.kelp.cell), uStalk: { value: new THREE.Color('#5c4a1c') }, uFrond: { value: new THREE.Color('#8a8530') } }, KELP_VERT, KELP_FRAG, 'kelp');
    this.fish = mesh(fishGeometry(), { ...cell(SEALIFE.fish.cell), uSchool: { value: SEALIFE.fish.school }, uFlash: { value: 1 }, uBelly: { value: new THREE.Color('#c4d3d6') }, uBack: { value: new THREE.Color('#2c4654') } }, FISH_VERT, FISH_FRAG, 'fish');
    this.meshes = [this.kelp, this.fish];
  }

  /** Per frame, from the camera's world position: shown only while it is within SEALIFE.show of the waterline or under it; still turns the glints off. */
  update(p, still = false) {
    this.fish.material.uniforms.uFlash.value = still ? 0 : 1;
    const on = p.y < WATER_LEVEL + SEALIFE.show;
    this.kelp.visible = this.fish.visible = on;
    if (on) {
      const k = SEALIFE.kelp.cell, f = SEALIFE.fish.cell;
      this.kelp.material.uniforms.uCell0.value.set(Math.round(p.x / k), Math.round(p.z / k));
      this.fish.material.uniforms.uCell0.value.set(Math.round(p.x / f), Math.round(p.z / f));
    }
    return on;
  }
}
