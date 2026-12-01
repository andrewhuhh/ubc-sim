import * as THREE from 'three';

export const SPLAT_COLORS = ['#ff2d6f', '#ffd400', '#00c8ff', '#6dff2e', '#ff7a00', '#b44dff', '#00f0a0', '#ff4fd8'];

const VERT = [
  'attribute vec3 aColor;',
  'attribute vec3 aInfo;',
  'uniform float uHead;',
  'uniform float uCap;',
  'uniform float uFade;',
  'varying vec2 vUv;',
  'varying vec3 vColor;',
  'varying float vSeed;',
  'varying float vAlpha;',
  '#include <common>',
  '#include <logdepthbuf_pars_vertex>',
  'void main() {',
  '  vUv = uv;',
  '  vColor = aColor;',
  '  vSeed = aInfo.x;',
  '  vAlpha = clamp( ( uCap - ( uHead - aInfo.y ) ) / uFade, 0.0, 1.0 );',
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
  '#include <common>',
  '#include <logdepthbuf_pars_fragment>',
  'float h1( float n ) { return fract( sin( n ) * 43758.5453 ); }',
  'void main() {',
  '  #include <logdepthbuf_fragment>',
  '  vec2 p = ( vUv - 0.5 ) * 2.0;',
  '  float r = length( p );',
  '  float a = atan( p.y, p.x );',
  '  float s = vSeed * 61.7;',
  '  float edge = 0.46 + 0.07 * sin( a * 3.0 + s ) + 0.05 * sin( a * 5.0 + s * 1.7 ) + 0.03 * sin( a * 9.0 + s * 2.3 );',
  '  edge += pow( 0.5 + 0.5 * sin( a * 5.0 + s * 0.7 ), 10.0 ) * ( 0.1 + 0.12 * h1( s ) ) + pow( 0.5 + 0.5 * sin( a * 8.0 + s * 1.3 ), 18.0 ) * 0.12;',
  '  float body = smoothstep( edge, edge - 0.03, r );',
  '  float drops = 0.0;',
  '  for ( int i = 0; i < 6; i++ ) {',
  '    float fi = float( i );',
  '    float da = h1( s + fi * 3.1 ) * 6.2832;',
  '    float dd = 0.6 + h1( s + fi * 5.3 ) * 0.32;',
  '    float dr = 0.025 + h1( s + fi * 7.7 ) * 0.055;',
  '    drops = max( drops, smoothstep( dr, dr * 0.55, length( p - vec2( cos( da ), sin( da ) ) * dd ) ) );',
  '  }',
  '  float alpha = max( body, drops ) * vAlpha;',
  '  if ( alpha < 0.02 ) discard;',
  '  vec3 c = vColor * mix( 0.72, 1.0, smoothstep( edge, edge - 0.14, r ) );',
  '  c += smoothstep( 0.16, 0.02, length( p - vec2( -0.14, 0.16 ) ) ) * 0.28;',
  '  gl_FragColor = vec4( c * uLight, alpha );',
  '  #include <tonemapping_fragment>',
  '  #include <colorspace_fragment>',
  '}',
].join('\n');

const Z = new THREE.Vector3(0, 0, 1);
const UP = new THREE.Vector3(0, 1, 0);

export class Splats {
  constructor(scene, cap = 520) {
    this.cap = cap;
    this.head = 0;
    this.followers = new Map();
    const geo = new THREE.PlaneGeometry(1, 1);
    this.color = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    this.info = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    geo.setAttribute('aColor', this.color);
    geo.setAttribute('aInfo', this.info);
    this.uniforms = { uHead: { value: 0 }, uCap: { value: cap }, uFade: { value: Math.round(cap * 0.15) }, uLight: { value: 1 } };
    const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: this.uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    this.mesh = new THREE.InstancedMesh(geo, mat, cap);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    scene.add(this.mesh);
    this.m4 = new THREE.Matrix4();
    this.c = new THREE.Color();
    this.v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  }

  write(slot, pos, n, x, y, sx, sy) {
    const [, , , , ax, ay] = this.v;
    this.m4.makeBasis(ax.copy(x).multiplyScalar(sx), ay.copy(y).multiplyScalar(sy), n);
    this.m4.setPosition(pos);
    this.mesh.setMatrixAt(slot, this.m4);
  }

  add(point, normal, color, size, { along = Z, bias = 0.03, follow = null } = {}) {
    const slot = this.head % this.cap;
    this.followers.delete(slot);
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
    this.c.set(color);
    this.color.setXYZ(slot, this.c.r, this.c.g, this.c.b);
    this.info.setXYZ(slot, Math.random(), this.head, bias);
    this.color.needsUpdate = this.info.needsUpdate = true;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (follow) {
      const h = follow.heading || 0;
      this.followers.set(slot, {
        target: follow,
        off: p.clone().sub(follow.position).applyAxisAngle(UP, -h),
        n: n.clone().applyAxisAngle(UP, -h),
        x: x.clone().applyAxisAngle(UP, -h),
        sx, sy,
      });
    }
    this.head++;
    this.mesh.count = Math.min(this.head, this.cap);
    this.uniforms.uHead.value = this.head;
  }

  clear() {
    this.head = 0;
    this.followers.clear();
    this.mesh.count = 0;
    this.uniforms.uHead.value = 0;
  }

  update(light) {
    this.uniforms.uLight.value = light;
    if (!this.followers.size) return;
    const [x, y, p, n] = this.v;
    for (const [slot, f] of this.followers) {
      const h = f.target.heading || 0;
      n.copy(f.n).applyAxisAngle(UP, h);
      x.copy(f.x).applyAxisAngle(UP, h);
      y.crossVectors(n, x);
      p.copy(f.off).applyAxisAngle(UP, h).add(f.target.position);
      this.write(slot, p, n, x, y, f.sx, f.sy);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
