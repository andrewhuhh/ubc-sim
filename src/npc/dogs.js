import * as THREE from 'three';
import { rigGeometry } from './npcbody.js';

const DECL = [
  'attribute vec3 aRig;',
  'attribute vec4 aDog;',
  'attribute vec3 aDog2;',
  'attribute vec3 aAccent;',
  'uniform float uDogTime;',
  'varying float vNpcFade;',
  'mat3 dogR;',
  'vec3 dogT;',
  'mat3 dogRx( float a ) { float c = cos( a ), s = sin( a ); return mat3( 1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c ); }',
  'mat3 dogRy( float a ) { float c = cos( a ), s = sin( a ); return mat3( c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c ); }',
  'void dogAbout( mat3 R, vec3 c ) { dogR = R * dogR; dogT = R * ( dogT - c ) + c; }',
  'void dogSetup() {',
  '  dogR = mat3( 1.0 );',
  '  dogT = vec3( 0.0 );',
  '  int part = int( aRig.y + 0.5 );',
  '  float ph = aDog.x, amp = aDog.y, sniff = aDog.z, sit = aDog.w, wag = aDog2.x;',
  '  if ( part >= 2 && part <= 5 ) {',
  '    bool front = part <= 3;',
  '    float s = part == 2 || part == 5 ? 1.0 : -1.0;',
  '    float th = mix( s * sin( ph ) * amp, front ? 0.6 : -1.3, sit );',
  '    dogAbout( dogRx( th ), vec3( 0.0, 0.36, front ? 0.2 : -0.2 ) );',
  '  }',
  '  if ( part == 1 ) dogAbout( dogRy( sin( uDogTime * 0.9 + ph * 0.05 ) * 0.35 * ( 1.0 - sniff ) ) * dogRx( 0.8 * sniff - 0.3 * sit + aDog2.z ), vec3( 0.0, 0.52, 0.27 ) );',
  '  if ( part == 6 ) dogAbout( dogRy( sin( uDogTime * ( 7.0 + 9.0 * wag ) + ph ) * ( 0.2 + 0.6 * wag ) ), vec3( 0.0, 0.5, -0.3 ) );',
  '  dogAbout( dogRx( -0.55 * sit ), vec3( 0.0, 0.36, -0.2 ) );',
  '  dogT.y -= 0.16 * sit;',
  '}',
].join('\n');

const FRAG_DECL = 'varying float vNpcFade;\nfloat dogHash( vec2 p ) { return fract( sin( dot( floor( p ), vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ); }';
const FADE = '#include <clipping_planes_fragment>\nif ( vNpcFade < 0.999 && vNpcFade < dogHash( gl_FragCoord.xy ) ) discard;';
const time = { value: 0 };

function patch(shader, colors) {
  shader.uniforms.uDogTime = time;
  let v = shader.vertexShader.replace('#include <common>', '#include <common>\n' + DECL);
  if (colors) {
    v = v
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\ndogSetup();\nobjectNormal = dogR * objectNormal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = dogR * transformed + dogT;\nvNpcFade = aDog2.y;')
      .replace('#include <color_vertex>', '#include <color_vertex>\nvColor.rgb = aRig.x < 0.5 ? instanceColor.rgb : aRig.x < 1.5 ? aAccent : color.rgb;');
  } else v = v.replace('#include <begin_vertex>', '#include <begin_vertex>\ndogSetup();\ntransformed = dogR * transformed + dogT;\nvNpcFade = aDog2.y;');
  shader.vertexShader = v;
  shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\n' + FRAG_DECL).replace('#include <clipping_planes_fragment>', FADE);
}

const cyl = (rt, rb, h, seg, x, y, z) => new THREE.CylinderGeometry(rt, rb, h, seg).translate(x, y, z);
const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

/** A dog facing +z, about 0.55 m at the shoulder before scaling. Parts: 0 body, 1 head, 2-5 legs (FL, FR, BL, BR), 6 tail. Slots: 0 coat, 1 accent, 2 fixed. */
function dogGeometry() {
  const parts = [
    [cyl(0.13, 0.12, 0.56, 7, 0, 0, 0).rotateX(Math.PI / 2).scale(1, 1.05, 1).translate(0, 0.42, 0), 0, 0],
    [new THREE.SphereGeometry(0.12, 7, 5).scale(0.95, 1, 1.05).translate(0, 0.42, 0.25), 1, 0],
    [cyl(0.075, 0.09, 0.2, 6, 0, 0.52, 0.3).rotateX(0.0), 0, 1],
    [new THREE.SphereGeometry(0.11, 8, 6).translate(0, 0.62, 0.38), 0, 1],
    [box(0.1, 0.08, 0.13, 0, 0.58, 0.5), 1, 1],
    [new THREE.SphereGeometry(0.025, 5, 4).translate(0, 0.6, 0.57), 2, 1, '#151313'],
    [box(0.05, 0.1, 0.03, 0.065, 0.66, 0.34).rotateZ(0), 1, 1],
    [box(0.05, 0.1, 0.03, -0.065, 0.66, 0.34), 1, 1],
    [new THREE.TorusGeometry(0.085, 0.018, 4, 8).rotateX(Math.PI / 2 - 0.5).translate(0, 0.52, 0.29), 2, 1, '#c0392b'],
    [cyl(0.022, 0.012, 0.26, 5, 0, 0, 0).rotateX(-0.9).translate(0, 0.56, -0.38), 0, 6],
  ];
  for (const [part, x, z] of [[2, 0.075, 0.2], [3, -0.075, 0.2], [4, 0.075, -0.2], [5, -0.075, -0.2]]) {
    parts.push([cyl(0.038, 0.032, 0.36, 5, x, 0.18, z), 0, part], [box(0.06, 0.035, 0.08, x, 0.017, z + 0.015), 1, part]);
  }
  return rigGeometry(parts);
}

export const DOG_COATS = [
  ['#d7a24a', '#f0d39a'], ['#1f1c1a', '#8a6a4a'], ['#efe9dc', '#d9cbb0'], ['#5b3a24', '#7a5236'],
  ['#8b8d90', '#e6e6e6'], ['#c49a6c', '#3a2a1e'], ['#a4532c', '#f2e8dc'], ['#2b2522', '#f3efe7'],
];

/** Instanced dogs: near bodies with a trot, sniff, sit and wagging tail in the vertex shader, and a box stand-in for far ones. */
export function makeDogs(paint, max) {
  const geo = dogGeometry();
  const attrs = {};
  for (const [name, size] of [['aDog', 4], ['aDog2', 3], ['aAccent', 3]]) {
    const a = new THREE.InstancedBufferAttribute(new Float32Array(max * size), size);
    a.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute(name, a);
    attrs[name] = a;
  }
  const mat = paint(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }));
  const paintCompile = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    paintCompile(shader, renderer);
    patch(shader, true);
  };
  mat.customProgramCacheKey = () => 'paint-dog';
  mat.userData.instanced = 'color';
  const near = new THREE.InstancedMesh(geo, mat, max);
  const depth = new THREE.MeshDepthMaterial();
  depth.onBeforeCompile = (shader) => patch(shader, false);
  depth.customProgramCacheKey = () => 'dog-depth';
  near.customDepthMaterial = depth;
  near.castShadow = true;
  const farGeo = rigGeometry([[box(0.24, 0.24, 0.6, 0, 0.42, 0), 0, 0], [box(0.2, 0.2, 0.24, 0, 0.6, 0.38), 0, 0], [box(0.2, 0.3, 0.5, 0, 0.15, 0), 0, 0]]);
  const far = new THREE.InstancedMesh(farGeo, paint(new THREE.MeshStandardMaterial({ roughness: 0.9 })), max);
  const col = new THREE.Color('#ffffff');
  for (const m of [near, far]) {
    for (let i = 0; i < max; i++) m.setColorAt(i, col);
    m.instanceColor.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false;
    m.count = 0;
  }
  let n = 0, f = 0;
  return {
    near,
    far,
    begin(t) {
      time.value = t;
      n = 0;
      f = 0;
    },
    /** pose: [phase, stride, sniff, sit, wag, fade, nod] */
    add(matrix, coat, accent, pose) {
      if (n >= max) return;
      near.setMatrixAt(n, matrix);
      near.instanceColor.setXYZ(n, coat.r, coat.g, coat.b);
      attrs.aAccent.setXYZ(n, accent.r, accent.g, accent.b);
      attrs.aDog.setXYZW(n, pose[0], pose[1], pose[2], pose[3]);
      attrs.aDog2.setXYZ(n, pose[4], pose[5], pose[6]);
      n++;
    },
    addFar(matrix, coat) {
      if (f >= max) return;
      far.setMatrixAt(f, matrix);
      far.instanceColor.setXYZ(f, coat.r, coat.g, coat.b);
      f++;
    },
    end() {
      near.count = n;
      far.count = f;
      for (const m of [near, far]) {
        m.instanceMatrix.needsUpdate = true;
        m.instanceColor.needsUpdate = true;
      }
      for (const a of Object.values(attrs)) a.needsUpdate = true;
    },
  };
}
