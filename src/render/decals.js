import * as THREE from 'three';
import { PAINT_SHOW } from './bodypaint.js';

export const SPLAT_COLORS = ['#ff2d6f', '#ffd400', '#00c8ff', '#6dff2e', '#ff7a00', '#b44dff', '#00f0a0', '#ff4fd8'];

const VERT = [
  'attribute vec3 aColor;',
  'attribute vec3 aInfo;',
  'attribute vec2 aLife;',
  'uniform float uTime;',
  'uniform float uHead;',
  'uniform float uCap;',
  'uniform float uFade;',
  'uniform float uPaintShow;',
  'varying vec2 vUv;',
  'varying vec3 vColor;',
  'varying float vSeed;',
  'varying float vAlpha;',
  'varying float vStretch;',
  '#include <common>',
  '#include <logdepthbuf_pars_vertex>',
  'void main() {',
  '  vUv = uv;',
  '  vColor = aColor;',
  '  vSeed = aInfo.x;',
  '  vStretch = clamp( length( instanceMatrix[ 0 ].xyz ) / max( length( instanceMatrix[ 1 ].xyz ), 1e-4 ), 1.0, 2.0 );',
  '  vAlpha = clamp( ( uCap - ( uHead - aInfo.y ) ) / uFade, 0.0, 1.0 ) * uPaintShow;',
  '  if ( aLife.y > 0.0 ) vAlpha *= clamp( ( aLife.x + aLife.y - uTime ) / ( aLife.y * 0.3 ), 0.0, 1.0 );',
  '  vec4 mv = modelViewMatrix * instanceMatrix * vec4( position, 1.0 );',
  '  mv.xyz -= normalize( mv.xyz ) * min( aInfo.z, length( mv.xyz ) * 0.5 );',
  '  gl_Position = projectionMatrix * mv;',
  '  #include <logdepthbuf_vertex>',
  '}',
].join('\n');

const FRAG = [
  'uniform float uLight;',
  'varying vec2 vUv;',
  'varying vec3 vColor;',
  'varying float vSeed;',
  'varying float vAlpha;',
  'varying float vStretch;',
  '#include <common>',
  '#include <logdepthbuf_pars_fragment>',
  'float h1( float n ) { return fract( sin( n ) * 43758.5453 ); }',
  'void main() {',
  '  #include <logdepthbuf_fragment>',
  '  vec2 p = ( vUv - 0.5 ) * 2.0;',
  '  float k = vStretch - 1.0;',
  '  vec2 c = p + vec2( 0.16 * k, 0.0 );',
  '  float r = length( c );',
  '  float a = atan( c.y, c.x );',
  '  float s = vSeed * 61.7;',
  '  float edge = 0.4 + 0.06 * sin( a * 3.0 + s ) + 0.045 * sin( a * 5.0 + s * 1.7 ) + 0.03 * sin( a * 9.0 + s * 2.3 );',
  '  edge += pow( 0.5 + 0.5 * sin( a * 5.0 + s * 0.7 ), 10.0 ) * ( 0.08 + 0.1 * h1( s ) ) + pow( 0.5 + 0.5 * sin( a * 8.0 + s * 1.3 ), 18.0 ) * 0.1;',
  '  edge += max( 0.0, cos( a ) ) * 0.12 * k;',
  '  float body = smoothstep( edge, edge - 0.03, r );',
  '  float streak = 0.0;',
  '  for ( int i = 0; i < 5; i++ ) {',
  '    float fi = float( i );',
  '    float ang = ( h1( s + fi * 3.1 ) - 0.5 ) * mix( 5.6, 1.3, min( k * 1.4, 1.0 ) );',
  '    float len = 0.52 + h1( s + fi * 5.3 ) * 0.22 + 0.3 * k * max( 0.0, cos( ang ) );',
  '    vec2 q = vec2( cos( ang ), sin( ang ) );',
  '    float u = dot( c, q ), w = 0.05 * clamp( 1.0 - u / len, 0.0, 1.0 ) + 0.004;',
  '    streak = max( streak, step( 0.2, u ) * step( u, len ) * smoothstep( w, w * 0.4, abs( dot( c, vec2( -q.y, q.x ) ) ) ) );',
  '  }',
  '  float drops = 0.0;',
  '  for ( int i = 0; i < 8; i++ ) {',
  '    float fi = float( i );',
  '    float da = ( h1( s + fi * 3.7 ) - 0.5 ) * mix( 6.2832, 2.2, min( k * 1.4, 1.0 ) * step( 2.5, fi ) );',
  '    float dd = 0.56 + h1( s + fi * 5.9 ) * ( 0.3 + 0.12 * k );',
  '    float dr = 0.018 + h1( s + fi * 7.7 ) * 0.045;',
  '    drops = max( drops, smoothstep( dr, dr * 0.55, length( c - vec2( cos( da ), sin( da ) ) * dd ) ) );',
  '  }',
  '  float alpha = max( max( body, streak ), drops ) * vAlpha;',
  '  if ( alpha < 0.02 ) discard;',
  '  vec3 col = vColor * mix( 0.7, 1.0, smoothstep( edge, edge - 0.14, r ) );',
  '  col += smoothstep( 0.16, 0.02, length( c - vec2( -0.12, 0.14 ) ) ) * 0.3 * body;',
  '  col += smoothstep( 0.05, 0.0, abs( r - edge + 0.07 ) ) * 0.08 * body;',
  '  gl_FragColor = vec4( col * uLight, alpha );',
  '  #include <tonemapping_fragment>',
  '  #include <colorspace_fragment>',
  '}',
].join('\n');

const Z = new THREE.Vector3(0, 0, 1);
const now = () => (performance.now() / 1000) % 100000;
const VEIL_TIME = 0.4;
const ALL = new Set();

export function veilPaint(dt, on) {
  const v = (PAINT_SHOW.value = Math.max(0, Math.min(1, PAINT_SHOW.value + (on ? -dt : dt) / VEIL_TIME)));
  for (const s of ALL) s.mesh.visible = v > 0;
}

export class Splats {
  constructor(scene, cap = 520) {
    this.cap = cap;
    this.head = 0;
    const geo = new THREE.PlaneGeometry(1, 1);
    this.color = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    this.info = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    this.life = new THREE.InstancedBufferAttribute(new Float32Array(cap * 2), 2);
    geo.setAttribute('aColor', this.color);
    geo.setAttribute('aInfo', this.info);
    geo.setAttribute('aLife', this.life);
    this.uniforms = { uHead: { value: 0 }, uCap: { value: cap }, uFade: { value: Math.round(cap * 0.15) }, uLight: { value: 1 }, uTime: { value: 0 }, uPaintShow: PAINT_SHOW };
    const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: this.uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    mat.userData.instanced = true;
    this.mesh = new THREE.InstancedMesh(geo, mat, cap);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    scene.add(this.mesh);
    ALL.add(this);
    this.m4 = new THREE.Matrix4();
    this.c = new THREE.Color();
    this.v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    this.stuck = new Map();
  }

  write(slot, pos, n, x, y, sx, sy) {
    const [, , , , ax, ay] = this.v;
    this.m4.makeBasis(ax.copy(x).multiplyScalar(sx), ay.copy(y).multiplyScalar(sy), n);
    this.m4.setPosition(pos);
    this.mesh.setMatrixAt(slot, this.m4);
  }

  /**
   * `frame`, when given, returns the current world matrix of the thing that was hit, and the splat moves with it. `life`
   * (seconds), when given, fades the mark out over its last 30%; without it a mark lasts until newer ones push it out.
   */
  add(point, normal, color, size, { along = Z, bias = 0.03, frame = null, life = 0 } = {}) {
    const slot = this.head % this.cap;
    const [x, y, p, n] = this.v;
    n.copy(normal).normalize();
    const dir = along.clone().normalize();
    const stretch = 1 + (1 - Math.min(1, Math.abs(dir.dot(n)))) * 0.9;
    x.copy(dir).addScaledVector(n, -dir.dot(n));
    if (x.lengthSq() < 1e-3) x.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).addScaledVector(n, -x.dot(n));
    x.normalize();
    y.crossVectors(n, x);
    const sx = size * stretch, sy = size;
    p.copy(point).addScaledVector(n, 0.015);
    this.write(slot, p, n, x, y, sx, sy);
    this.stuck.delete(slot);
    if (frame) this.stuck.set(slot, { frame, local: frame().clone().invert().multiply(this.m4) });
    this.c.set(color);
    this.color.setXYZ(slot, this.c.r, this.c.g, this.c.b);
    this.info.setXYZ(slot, Math.random(), this.head, bias);
    this.life.setXY(slot, now(), life);
    this.color.needsUpdate = this.info.needsUpdate = this.life.needsUpdate = true;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.head++;
    this.mesh.count = Math.min(this.head, this.cap);
    this.uniforms.uHead.value = this.head;
  }

  clear() {
    this.stuck.clear();
    this.head = 0;
    this.mesh.count = 0;
    this.uniforms.uHead.value = 0;
  }

  update(light) {
    this.uniforms.uLight.value = light;
    this.uniforms.uTime.value = now();
    for (const [slot, s] of this.stuck) this.mesh.setMatrixAt(slot, this.m4.multiplyMatrices(s.frame(), s.local));
    if (this.stuck.size) this.mesh.instanceMatrix.needsUpdate = true;
  }
}
