import * as THREE from 'three';
import { INDOOR } from '../render/indoorlight.js';
import { BODY_PAINT_FRAG, BODY_PAINT_APPLY, BODY_WET, PAINT_SHOW, splitParts, rayParts } from '../render/bodypaint.js';

const VERT_DECL = [
  'attribute vec3 aRig;',
  'attribute vec3 aPants;',
  'attribute vec3 aSkin;',
  'attribute vec3 aHair;',
  'attribute vec4 aPose;',
  'attribute vec4 aPose2;',
  'attribute vec3 aBuild;',
  'uniform float uNpcTime;',
  'varying float vNpcFade;',
  'mat3 npcR;',
  'vec3 npcT;',
  'bool npcHide;',
  'mat3 npcRx( float a ) { float c = cos( a ), s = sin( a ); return mat3( 1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c ); }',
  'mat3 npcRy( float a ) { float c = cos( a ), s = sin( a ); return mat3( c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c ); }',
  'mat3 npcRz( float a ) { float c = cos( a ), s = sin( a ); return mat3( c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0 ); }',
  'void npcAbout( mat3 R, vec3 c ) { npcR = R * npcR; npcT = R * ( npcT - c ) + c; }',
  'void npcSetup() {',
  '  npcR = mat3( 1.0 );',
  '  npcT = vec3( 0.0 );',
  '  int st = int( aPose2.w + 0.5 );',
  '  int show = int( aRig.z + 0.5 );',
  '  npcHide = show > 0 && ( show < 20 ? show - 10 != ( st & 3 ) : show < 30 ? show - 20 != ( ( st >> 2 ) & 3 ) : ( st & 16 ) == 0 );',
  '  int limb = int( aRig.y + 0.5 );',
  '  if ( npcHide || limb == 0 ) return;',
  '  float ph = aPose.x, amp = aPose.y, arm = max( aPose.z, 0.0 ), sit = max( aPose.w, 0.0 ), wave = max( aPose2.x, 0.0 );',
  '  float kneel = clamp( -aPose.w, 0.0, 1.0 ), cover = clamp( -aPose.z, 0.0, 1.0 ), thr = clamp( -aPose2.x, 0.0, 2.0 );',
  '  bool umb = ( st & 32 ) != 0;',
  '  bool knee = ( st & 64 ) == 0;',
  '  float run = smoothstep( 0.6, 0.84, amp );',
  '  if ( limb >= 3 && limb <= 6 ) {',
  '    float s = limb == 3 || limb == 5 ? 1.0 : -1.0;',
  '    float th = s * sin( ph ) * amp - 0.1 * run;',
  '    float kn = amp * ( 0.12 + ( 1.0 + 1.2 * run ) * pow( max( 0.0, -s * cos( ph ) ), 1.5 ) );',
  '    bool up = knee && s < 0.0;',
  '    th = mix( th, up ? -2.1 : -1.45, sit );',
  '    kn = mix( kn, up ? 2.8 : 0.22, sit );',
  '    th = mix( th, s > 0.0 ? -0.12 : -1.45, kneel );',
  '    kn = mix( kn, s > 0.0 ? 1.72 : 1.5, kneel );',
  '    vec3 hip = vec3( 0.09 * s, 0.86, 0.0 );',
  '    if ( limb >= 5 ) npcAbout( npcRx( kn ), vec3( hip.x, 0.47, 0.0 ) );',
  '    npcAbout( npcRx( th ), hip );',
  '    return;',
  '  }',
  '  if ( limb == 2 ) {',
  '    npcAbout( mat3( 1.0 + aBuild.x ), vec3( 0.0, 1.5, 0.0 ) );',
  '    npcAbout( npcRy( aPose2.y ) * npcRx( -aBuild.y * 0.8 ), vec3( 0.0, 1.5, 0.0 ) );',
  '  }',
  '  if ( limb >= 7 ) {',
  '    float s = limb == 7 || limb == 9 ? 1.0 : -1.0;',
  '    float sh = -s * sin( ph ) * arm;',
  '    float az = s * ( 0.08 + 0.06 * run );',
  '    float eb = 0.2 + arm * 0.6 + run * 1.1;',
  '    float ez = 0.0;',
  '    bool rest = knee && s < 0.0;',
  '    sh = mix( sh, rest ? -0.95 : 0.45, sit );',
  '    az = mix( az, rest ? 0.0 : s * 0.3, sit );',
  '    eb = mix( eb, rest ? 0.9 : 0.05, sit );',
  '    if ( umb && s < 0.0 ) { sh = -0.3; az = 0.35; eb = 1.7; }',
  '    int hold = int( aBuild.z + 0.5 );',
  '    if ( hold == 3 ) { sh = -0.95; az = s * 0.04; eb = 0.55; }',
  '    else if ( ( hold == 1 || hold == 4 ) == ( s > 0.0 ) && hold > 0 ) { sh = hold < 3 ? -0.12 : -0.5; az = s * ( hold < 3 ? 0.3 : 0.1 ); eb = hold < 3 ? 0.12 : 0.4; }',
  '    if ( s == ( umb ? 1.0 : -1.0 ) ) {',
  '      sh = mix( sh, -0.35, wave );',
  '      az = mix( az, s * 1.7, wave );',
  '      eb = mix( eb, 0.0, wave );',
  '      ez = s * wave * ( 1.25 + 0.4 * sin( uNpcTime * 12.0 ) );',
  '    }',
  '    if ( cover > 0.0 ) { sh = mix( sh, -2.7, cover ); az = mix( az, s * 0.3, cover ); eb = mix( eb, 1.9, cover ); }',
  '    if ( thr > 0.0 ) {',
  '      float w = min( thr, 1.0 ), r = max( thr - 1.0, 0.0 );',
  '      if ( s < 0.0 ) { sh = mix( mix( sh, 2.5, w ), -1.3, r ); az = mix( mix( az, s * 0.25, w ), s * 0.1, r ); eb = mix( mix( eb, 1.6, w ), 0.15, r ); }',
  '      else sh = mix( sh, -0.8, w * 0.7 );',
  '    }',
  '    vec3 sho = vec3( 0.22 * s, 1.42, 0.0 );',
  '    if ( limb >= 9 ) npcAbout( npcRz( ez ) * npcRx( -eb ), vec3( sho.x, 1.15, 0.0 ) );',
  '    npcAbout( npcRz( az ) * npcRx( sh ), sho );',
  '  }',
  '  npcAbout( npcRx( aBuild.y + ( umb ? 0.0 : run * 0.2 - sit * 0.1 + kneel * ( 0.2 + 0.4 * cover ) - min( thr, 1.0 ) * 0.15 + max( thr - 1.0, 0.0 ) * 0.3 ) ), vec3( 0.0, 0.9, 0.0 ) );',
  '}',
].join('\n');

const FRAG_DECL = [
  'varying float vNpcFade;',
  'float npcHash( vec2 p ) { return fract( sin( dot( floor( p ), vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ); }',
].join('\n');

const PAINT_VERT = [
  'vBodyRest = transformed;',
  'int bpLimb = int( aRig.y + 0.5 );',
  'vBodyGroup = bpLimb <= 1 ? 0.0 : bpLimb == 2 ? 1.0 : bpLimb == 3 || bpLimb == 5 ? 4.0 : bpLimb == 4 || bpLimb == 6 ? 5.0 : bpLimb == 7 || bpLimb == 9 ? 2.0 : 3.0;',
  'vNpcRow = float( gl_InstanceID );',
  'vNpcPaint = ( int( aPose2.w + 0.5 ) & 128 ) != 0 ? 1.0 : 0.0;',
  'vNpcIndoor = ( int( aPose2.w + 0.5 ) & 512 ) != 0 ? 1.0 : 0.0;',
].join('\n');

const PAINT_DECL = 'varying vec3 vBodyRest;\nvarying float vBodyGroup;\nvarying float vNpcRow;\nvarying float vNpcPaint;\nvarying float vNpcIndoor;';

const PAINT_FRAG = [
  '#include <color_fragment>',
  'float bpWet = 0.0;',
  'if ( vNpcPaint > 0.5 ) {',
  '  int bpRow = int( vNpcRow + 0.5 );',
  BODY_PAINT_APPLY('  s0 = texelFetch( uNpcPaint, ivec2( k * 4, bpRow ), 0 ); s1 = texelFetch( uNpcPaint, ivec2( k * 4 + 1, bpRow ), 0 ); s2 = texelFetch( uNpcPaint, ivec2( k * 4 + 2, bpRow ), 0 ); s3 = texelFetch( uNpcPaint, ivec2( k * 4 + 3, bpRow ), 0 );', 4),
  '}',
].join('\n');

const FADE = '#include <clipping_planes_fragment>\nif ( vNpcFade < 0.999 && vNpcFade < npcHash( gl_FragCoord.xy ) ) discard;';

const POSE = 'transformed = npcHide ? vec3( 0.0, 1.0, 0.0 ) : npcR * transformed + npcT;\nvNpcFade = aPose2.z;';

const time = { value: 0 };

function patch(shader, colors, paintTex) {
  shader.uniforms.uNpcTime = time;
  let v = shader.vertexShader.replace('#include <common>', '#include <common>\n' + VERT_DECL);
  if (colors) {
    shader.uniforms.uNpcPaint = paintTex;
    shader.uniforms.uIndoor = INDOOR;
    shader.uniforms.uPaintShow = PAINT_SHOW;
    v = v
      .replace('#include <common>', '#include <common>\n' + PAINT_DECL)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nnpcSetup();\nobjectNormal = npcR * objectNormal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + PAINT_VERT + '\n' + POSE)
      .replace('#include <color_vertex>', '#include <color_vertex>\nint npcTop = ( int( aPose2.w + 0.5 ) >> 2 ) & 3;\nbool npcSwim = ( int( aPose2.w + 0.5 ) & 256 ) != 0;\nvColor.rgb = aRig.x < 0.5 ? instanceColor.rgb : aRig.x < 1.5 ? aPants : aRig.x < 2.5 ? aSkin : aRig.x < 3.5 ? aHair : aRig.x < 4.5 ? color.rgb : aRig.x < 5.5 ? instanceColor.rgb * 0.72 : aRig.x < 6.5 ? ( npcTop == 0 ? aSkin : instanceColor.rgb ) : npcSwim ? aSkin : aRig.x < 7.5 ? instanceColor.rgb : aRig.x < 8.5 ? aPants : color.rgb;');
  } else {
    v = v.replace('#include <begin_vertex>', '#include <begin_vertex>\nnpcSetup();\n' + POSE);
  }
  shader.vertexShader = v;
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\n' + FRAG_DECL)
    .replace('#include <clipping_planes_fragment>', FADE);
  if (colors) {
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uNpcPaint;\nuniform vec3 uIndoor;\n' + PAINT_DECL + '\n' + BODY_PAINT_FRAG)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uIndoor * vNpcIndoor;')
      .replace('#include <color_fragment>', PAINT_FRAG)
      .replace('#include <roughnessmap_fragment>', BODY_WET);
  }
}

/** Merge [geometry, colour slot, limb, hex, show] parts into one geometry with the aRig attribute the NPC shaders read. */
export function rigGeometry(parts) {
  const pos = [], nor = [], col = [], rig = [];
  const c = new THREE.Color();
  for (const [g0, p, l, hex = '#ffffff', s = 0] of parts) {
    const g = g0.index ? g0.toNonIndexed() : g0;
    c.set(hex);
    pos.push(...g.attributes.position.array);
    nor.push(...g.attributes.normal.array);
    for (let i = 0; i < g.attributes.position.count; i++) {
      col.push(c.r, c.g, c.b);
      rig.push(p, l, s);
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  out.setAttribute('aRig', new THREE.Float32BufferAttribute(rig, 3));
  return out;
}

const cyl = (rt, rb, h, seg, x, y, z, sz = 1, open = false) => new THREE.CylinderGeometry(rt, rb, h, seg, 1, open).scale(1, 1, sz).translate(x, y, z);
const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

function bodyGeometry() {
  const parts = [
    [cyl(0.16, 0.165, 0.16, 7, 0, 0.88, 0, 0.78), 1, 0],
    [cyl(0.183, 0.16, 0.3, 7, 0, 1.07, 0, 0.7), 7, 1],
    [cyl(0.194, 0.183, 0.18, 7, 0, 1.31, 0, 0.7), 0, 1],
    [cyl(0.2, 0.194, 0.08, 7, 0, 1.44, 0, 0.7), 7, 1],
    [cyl(0.048, 0.052, 0.1, 6, 0, 1.5, 0, 1, true), 2, 1],
    [new THREE.SphereGeometry(0.13, 8, 6).scale(1, 1.08, 1).translate(0, 1.64, 0), 2, 2],
    [new THREE.SphereGeometry(0.138, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 1.08, 1.05).rotateX(-0.55).translate(0, 1.64, 0), 3, 2],
    [box(0.26, 0.34, 0.07, 0, 1.53, -0.105), 3, 2, '#ffffff', 11],
    [new THREE.SphereGeometry(0.075, 6, 4).translate(0, 1.79, -0.085), 3, 2, '#ffffff', 12],
    [cyl(0.045, 0.022, 0.26, 5, 0, 0, 0).rotateX(0.35).translate(0, 1.52, -0.17), 3, 2, '#ffffff', 13],
    [new THREE.TorusGeometry(0.1, 0.042, 4, 7, Math.PI).rotateX(-Math.PI / 2).translate(0, 1.47, -0.04), 5, 1, '#ffffff', 21],
    [box(0.2, 0.09, 0.03, 0, 1.06, 0.118), 5, 1, '#ffffff', 21],
    [cyl(0.085, 0.07, 0.08, 7, 0, 1.49, 0, 0.95, true), 5, 1, '#ffffff', 22],
    [box(0.022, 0.5, 0.02, 0, 1.2, 0.126), 4, 1, '#dcd8cf', 22],
    [box(0.28, 0.34, 0.13, 0, 1.22, -0.2), 4, 1, '#4a4f58', 30],
  ];
  for (const s of [1, -1]) {
    parts.push(
      [box(0.03, 0.042, 0.025, 0.046 * s, 1.65, 0.122), 4, 2, '#1d1d22'],
      [box(0.035, 0.28, 0.02, 0.09 * s, 1.32, 0.135), 4, 1, '#2b2f36', 30],
      [new THREE.SphereGeometry(0.058, 6, 4).translate(0.22 * s, 1.42, 0), 7, s > 0 ? 7 : 8],
      [cyl(0.054, 0.048, 0.27, 6, 0.22 * s, 1.285, 0), 7, s > 0 ? 7 : 8],
      [cyl(0.046, 0.04, 0.24, 6, 0.22 * s, 1.03, 0), 6, s > 0 ? 9 : 10],
      [box(0.04, 0.085, 0.07, 0.22 * s, 0.865, 0), 2, s > 0 ? 9 : 10],
      [cyl(0.078, 0.064, 0.4, 6, 0.09 * s, 0.67, 0), 8, s > 0 ? 3 : 4],
      [cyl(0.062, 0.05, 0.4, 6, 0.09 * s, 0.27, 0), 8, s > 0 ? 5 : 6],
      [box(0.11, 0.08, 0.25, 0.09 * s, 0.04, 0.04), 9, s > 0 ? 5 : 6, '#2a2b30'],
    );
  }
  return rigGeometry(parts);
}

const LIMB_GROUP = [0, 0, 1, 4, 5, 4, 5, 2, 3, 2, 3];
const _T = new THREE.Matrix4(), _R = new THREE.Matrix4(), _R2 = new THREE.Matrix4();
const mix = (a, b, t) => a + (b - a) * t;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
function about(M, R, x, y, z) {
  M.premultiply(_T.makeTranslation(-x, -y, -z)).premultiply(R).premultiply(_T.makeTranslation(x, y, z));
}
const hidden = (show, st) => show > 0 && (show < 20 ? show - 10 !== (st & 3) : show < 30 ? show - 20 !== ((st >> 2) & 3) : (st & 16) === 0);

function npcLimbs(pose, st, out) {
  const ph = pose[0], amp = pose[1], arm = Math.max(pose[2], 0), sit = Math.max(pose[3], 0), wave = Math.max(pose[4], 0);
  const kneel = clamp(-pose[3], 0, 1), cover = clamp(-pose[2], 0, 1), thr = clamp(-pose[4], 0, 2);
  const umb = (st & 32) !== 0, knee = (st & 64) === 0, run = smooth(0.6, 0.84, amp);
  const lean = umb ? 0 : run * 0.2 - sit * 0.1 + kneel * (0.2 + 0.4 * cover) - Math.min(thr, 1) * 0.15 + Math.max(thr - 1, 0) * 0.3;
  for (let limb = 0; limb < 11; limb++) {
    const M = out[limb].identity();
    if (limb === 0) continue;
    if (limb >= 3 && limb <= 6) {
      const s = limb === 3 || limb === 5 ? 1 : -1, up = knee && s < 0;
      let th = s * Math.sin(ph) * amp - 0.1 * run;
      let kn = amp * (0.12 + (1 + 1.2 * run) * Math.pow(Math.max(0, -s * Math.cos(ph)), 1.5));
      th = mix(mix(th, up ? -2.1 : -1.45, sit), s > 0 ? -0.12 : -1.45, kneel);
      kn = mix(mix(kn, up ? 2.8 : 0.22, sit), s > 0 ? 1.72 : 1.5, kneel);
      if (limb >= 5) about(M, _R.makeRotationX(kn), 0.09 * s, 0.47, 0);
      about(M, _R.makeRotationX(th), 0.09 * s, 0.86, 0);
      continue;
    }
    if (limb === 2) about(M, _R.makeRotationY(pose[5]), 0, 1.5, 0);
    if (limb >= 7) {
      const s = limb === 7 || limb === 9 ? 1 : -1, rest = knee && s < 0;
      let sh = -s * Math.sin(ph) * arm, az = s * (0.08 + 0.06 * run), eb = 0.2 + arm * 0.6 + run * 1.1, ez = 0;
      sh = mix(sh, rest ? -0.95 : 0.45, sit);
      az = mix(az, rest ? 0 : s * 0.3, sit);
      eb = mix(eb, rest ? 0.9 : 0.05, sit);
      if (umb && s < 0) { sh = -0.3; az = 0.35; eb = 1.7; }
      if (s === (umb ? 1 : -1)) {
        sh = mix(sh, -0.35, wave);
        az = mix(az, s * 1.7, wave);
        eb = mix(eb, 0, wave);
        ez = s * wave * (1.25 + 0.4 * Math.sin(time.value * 12));
      }
      if (cover > 0) { sh = mix(sh, -2.7, cover); az = mix(az, s * 0.3, cover); eb = mix(eb, 1.9, cover); }
      if (thr > 0) {
        const w = Math.min(thr, 1), r = Math.max(thr - 1, 0);
        if (s < 0) { sh = mix(mix(sh, 2.5, w), -1.3, r); az = mix(mix(az, s * 0.25, w), s * 0.1, r); eb = mix(mix(eb, 1.6, w), 0.15, r); }
        else sh = mix(sh, -0.8, w * 0.7);
      }
      if (limb >= 9) about(M, _R.makeRotationZ(ez).multiply(_R2.makeRotationX(-eb)), 0.22 * s, 1.15, 0);
      about(M, _R.makeRotationZ(az).multiply(_R2.makeRotationX(sh)), 0.22 * s, 1.42, 0);
    }
    about(M, _R.makeRotationX(lean), 0, 0.9, 0);
  }
}

let hitParts = null;
const limbs = Array.from({ length: 11 }, () => new THREE.Matrix4()), W = new THREE.Matrix4();

export function npcRay(t, a, b) {
  if (!t.matrix) return null;
  if (!hitParts) {
    const geo = bodyGeometry(), rig = geo.attributes.aRig;
    hitParts = splitParts(geo, (v) => Math.round(rig.getY(v)) * 100 + Math.round(rig.getZ(v)));
  }
  const st = t.st | 0;
  npcLimbs(t.pose, st, limbs);
  return rayParts(hitParts, (p) => (hidden(p.key % 100, st) ? null : W.multiplyMatrices(t.matrix, limbs[Math.floor(p.key / 100)])), (p) => LIMB_GROUP[Math.floor(p.key / 100)], a, b);
}

function umbrellaGeometry() {
  const a = new THREE.Vector3(-0.172, 1.2, 0.34), b = new THREE.Vector3(-0.07, 2.08, 0.13);
  const d = new THREE.Vector3().subVectors(b, a);
  const pole = new THREE.CylinderGeometry(0.013, 0.013, d.length(), 4)
    .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()))
    .translate(a.x + d.x / 2, a.y + d.y / 2, a.z + d.z / 2);
  return rigGeometry([
    [new THREE.ConeGeometry(0.62, 0.3, 8, 1, true).translate(b.x, b.y + 0.05, b.z), 0, 0],
    [pole, 0, 0],
    [new THREE.TorusGeometry(0.035, 0.012, 3, 6, Math.PI).rotateY(Math.PI / 2).translate(a.x, a.y, a.z - 0.035), 0, 0],
  ]);
}

function styleOf(look) {
  const h = (k) => {
    const x = Math.sin(look.hair.r * 91.7 + look.skin.g * 47.3 + look.pants.b * 13.1 + (look.umbrella?.r ?? 0) * 7.7 + (look.flags | 0) * 1.3 + k * 3.1) * 43758.5453;
    return x - Math.floor(x);
  };
  const flags = look.flags | 0;
  const a = h(1), b = h(2);
  const hair = flags & 1 ? (a < 0.55 ? 1 : a < 0.8 ? 2 : 3) : 0;
  const top = look.swim || b < 0.4 ? 0 : b < 0.75 ? 1 : 2;
  return hair | (top << 2) | ((flags & 2) << 3) | (h(3) < 0.5 ? 64 : 0) | (look.swim ? 256 : 0);
}

export function makeBodies(paint, max) {
  const geo = bodyGeometry();
  const attrs = {};
  for (const [name, size] of [['aPants', 3], ['aSkin', 3], ['aHair', 3], ['aPose', 4], ['aPose2', 4], ['aBuild', 3]]) {
    const a = new THREE.InstancedBufferAttribute(new Float32Array(max * size), size);
    a.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute(name, a);
    attrs[name] = a;
  }
  const mat = paint(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }), { snow: false });
  const paintCompile = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    paintCompile(shader, renderer);
    patch(shader, true, paintTex);
  };
  mat.customProgramCacheKey = () => 'paint-npc';
  mat.userData.instanced = 'color';
  const people = new THREE.InstancedMesh(geo, mat, max);
  const depth = new THREE.MeshDepthMaterial();
  depth.onBeforeCompile = (shader) => patch(shader, false);
  depth.customProgramCacheKey = () => 'npc-depth';
  people.customDepthMaterial = depth;
  const rows = new Float32Array(max * 64);
  const paintTex = { value: new THREE.DataTexture(rows, 16, max, THREE.RGBAFormat, THREE.FloatType) };
  paintTex.value.needsUpdate = true;
  let painted = false;
  const col = new THREE.Color();
  for (let i = 0; i < max; i++) people.setColorAt(i, col.set('#ffffff'));
  people.instanceColor.setUsage(THREE.DynamicDrawUsage);
  const umbrellas = new THREE.InstancedMesh(umbrellaGeometry(), paint(new THREE.MeshStandardMaterial({ roughness: 0.6, side: THREE.DoubleSide }), { snow: false }), max);
  for (let i = 0; i < max; i++) umbrellas.setColorAt(i, col.set('#ffffff'));
  umbrellas.instanceColor.setUsage(THREE.DynamicDrawUsage);
  umbrellas.material.userData.instanced = true;
  for (const m of [people, umbrellas]) {
    m.castShadow = true;
    m.frustumCulled = false;
    m.count = 0;
  }
  const m4 = new THREE.Matrix4();
  let n = 0, u = 0;
  return {
    people,
    umbrellas,
    begin(t) {
      time.value = t;
      n = 0;
      u = 0;
    },
    /** indoor: the body stands inside a building, so it takes the indoor ambient its room is lit by (render/indoorlight.js). */
    /** build: [head scale - 1, stoop, arm hold] where hold is 1/2 a hand held out on the +x/-x side, 3 both hands on a stroller, 4/5 a leash on the +x/-x side. */
    add(matrix, look, pose, umbrella, paint = null, build = null, indoor = false) {
      if (n >= max) return;
      const wet = !!paint?.live;
      if (wet) {
        paint.pack(rows, n * 64, 4);
        painted = true;
      }
      look.style ??= styleOf(look);
      people.setMatrixAt(n, matrix);
      people.instanceColor.setXYZ(n, look.shirt.r, look.shirt.g, look.shirt.b);
      attrs.aPants.setXYZ(n, look.pants.r, look.pants.g, look.pants.b);
      attrs.aSkin.setXYZ(n, look.skin.r, look.skin.g, look.skin.b);
      attrs.aHair.setXYZ(n, look.hair.r, look.hair.g, look.hair.b);
      attrs.aPose.setXYZW(n, pose[0], pose[1], pose[2], pose[3]);
      attrs.aPose2.setXYZW(n, pose[4], pose[5], pose[6], look.style | (umbrella ? 32 : 0) | (wet ? 128 : 0) | (indoor ? 512 : 0));
      if (build) attrs.aBuild.setXYZ(n, build[0], build[1], build[2]);
      else attrs.aBuild.setXYZ(n, 0, 0, 0);
      n++;
      if (umbrella) {
        umbrellas.setMatrixAt(u, m4.copy(matrix));
        umbrellas.instanceColor.setXYZ(u, look.umbrella.r, look.umbrella.g, look.umbrella.b);
        u++;
      }
    },
    end() {
      people.count = n;
      umbrellas.count = u;
      people.instanceMatrix.needsUpdate = true;
      people.instanceColor.needsUpdate = true;
      umbrellas.instanceMatrix.needsUpdate = true;
      umbrellas.instanceColor.needsUpdate = true;
      for (const a of Object.values(attrs)) a.needsUpdate = true;
      if (painted) paintTex.value.needsUpdate = true;
      painted = false;
    },
  };
}
