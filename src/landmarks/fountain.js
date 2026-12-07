import * as THREE from 'three';
import { GROUND, heightAt } from '../world/terrain.js';
import { STEP } from '../world/physics.js';
import { colliders, ARCH, POST, RIM } from '../world/colliders.js';
import { PAINT, readable } from '../render/paint.js';
import { WATER as WATER_U, W_DECL } from '../render/water.js';
import { gameNow } from '../net/clock.js';
import { artCanvas, uploadOnce } from '../render/canvasart.js';

const R = 8.9, POOL = 7.98, SEAT = 0.46, WATER = 0.5, FLOOR = 0.22;
const DISC = { r: 5.9, phi: (150 * Math.PI) / 180, size: 1.35 };
const DEG = Math.PI / 180;

const NOISE = [
  'float fHash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }',
  'float fNoise( vec2 p, float period ) {',
  '  vec2 i = floor( p ), f = fract( p );',
  '  f = f * f * ( 3.0 - 2.0 * f );',
  '  float x0 = mod( i.x, period ), x1 = mod( i.x + 1.0, period );',
  '  return mix( mix( fHash( vec2( x0, i.y ) ), fHash( vec2( x1, i.y ) ), f.x ), mix( fHash( vec2( x0, i.y + 1.0 ) ), fHash( vec2( x1, i.y + 1.0 ) ), f.x ), f.y );',
  '}',
].join('\n');

const JET_VERT = [
  '#include <common>',
  '#include <fog_pars_vertex>',
  '#include <logdepthbuf_pars_vertex>',
  'attribute vec4 aJet;',
  'attribute float aPhase;',
  'uniform float uTime, uLevel, uWater;',
  'varying float vS, vY, vU, vRim, vW;',
  'void main() {',
  '  vW = aJet.w;',
  '  float lv = uLevel * ( 1.0 + 0.035 * sin( uTime * 5.1 + aPhase * 6.3 ) + 0.02 * sin( uTime * 12.7 + aPhase * 3.1 ) );',
  '  float h = max( aJet.z * lv, 0.01 ), w = aJet.w * mix( 0.75, 1.0, min( lv, 1.0 ) );',
  '  vec3 p = vec3( position.x * w, position.y * h, position.z * w );',
  '  p.x += sin( uTime * 2.3 + aPhase * 5.0 + position.y * 2.0 ) * 0.05 * aJet.w * position.y;',
  '  p.z += cos( uTime * 1.9 + aPhase * 4.0 + position.y * 1.7 ) * 0.04 * aJet.w * position.y;',
  '  p += vec3( aJet.x, uWater, aJet.y );',
  '  vec4 mvPosition = modelViewMatrix * vec4( p, 1.0 );',
  '  gl_Position = projectionMatrix * mvPosition;',
  '  vec3 n = normalize( normalMatrix * normalize( vec3( normal.x / w, normal.y / h, normal.z / w ) ) );',
  '  vRim = 1.0 - abs( dot( n, normalize( -mvPosition.xyz ) ) );',
  '  vS = uv.y;',
  '  vU = uv.x;',
  '  vY = position.y;',
  '  #include <logdepthbuf_vertex>',
  '  #include <fog_vertex>',
  '}',
].join('\n');

const JET_FRAG = [
  '#include <common>',
  '#include <fog_pars_fragment>',
  '#include <logdepthbuf_pars_fragment>',
  NOISE,
  'uniform float uTime, uDay, uNight, uLevel;',
  'varying float vS, vY, vU, vRim, vW;',
  'void main() {',
  '  #include <logdepthbuf_fragment>',
  '  float core = 1.0 - smoothstep( 0.4, 0.56, vS );',
  '  float n = fNoise( vec2( vU * 14.0, vS * 9.0 - uTime * 5.5 ), 14.0 ) * 0.6 + fNoise( vec2( vU * 30.0, vS * 22.0 - uTime * 8.0 ), 30.0 ) * 0.4;',
  '  float aCore = ( 0.3 + 0.35 * n ) * mix( 0.6, 1.0, vRim );',
  '  float aSheath = smoothstep( 0.4, 0.85, n + vRim * 0.25 ) * 0.32 * ( 1.0 - smoothstep( 0.8, 1.0, vS ) );',
  '  float alpha = mix( aSheath, aCore, core ) * mix( 1.4, 1.0, smoothstep( 0.4, 0.85, vW ) ) * smoothstep( 0.02, 0.1, uLevel );',
  '  vec3 col = vec3( 0.84, 0.92, 0.98 ) * ( 0.42 + 0.5 * uDay ) * ( 0.85 + 0.25 * n );',
  '  col += uNight * vec3( 1.0, 0.96, 0.88 ) * ( 0.7 + 1.1 * ( 1.0 - vY ) ) * ( 0.6 + 0.5 * n );',
  '  gl_FragColor = vec4( col, alpha );',
  '  #include <tonemapping_fragment>',
  '  #include <colorspace_fragment>',
  '  #include <fog_fragment>',
  '}',
].join('\n');

const DROP_VERT = [
  '#include <common>',
  '#include <fog_pars_vertex>',
  '#include <logdepthbuf_pars_vertex>',
  'attribute vec4 aJet;',
  'attribute vec3 aSeed;',
  'uniform float uTime, uLevel, uWater, uScreen, uMist;',
  'varying float vA, vKind;',
  'void main() {',
  '  vKind = step( 1.0, aSeed.z );',
  '  float r = fract( aSeed.z ), ang = aSeed.y * 6.2832, h = max( aJet.z * uLevel, 0.05 );',
  '  vec3 p;',
  '  float size;',
  '  if ( vKind < 0.5 ) {',
  '    float tf = sqrt( 2.0 * h / 9.8 ), life = tf * 1.3;',
  '    float t = fract( uTime / life + aSeed.x ) * life;',
  '    float rr = aJet.w * ( 0.16 + ( 0.25 + 0.6 * r ) * t / tf );',
  '    float y = h * 0.96 + ( r - 0.4 ) * 1.4 * sqrt( h ) * t - 4.9 * t * t;',
  '    p = vec3( aJet.x + cos( ang ) * rr, uWater + y, aJet.y + sin( ang ) * rr );',
  '    size = ( 0.03 + 0.045 * r ) * ( 0.7 + 0.3 * aJet.w );',
  '    vA = step( 0.0, y ) * 0.75;',
  '  } else {',
  '    float t = fract( uTime / 7.0 + aSeed.x );',
  '    float rr = aJet.w * ( 0.3 + 0.8 * r ) + t * 0.9;',
  '    p = vec3( aJet.x + cos( ang ) * rr + t * 0.8, uWater + 0.25 + t * ( 0.6 + h * 0.35 ), aJet.y + sin( ang ) * rr + t * 0.3 );',
  '    size = ( 1.0 + 2.2 * t ) * ( 0.6 + 0.4 * aJet.w );',
  '    vA = sin( t * 3.1416 ) * 0.12 * uMist;',
  '  }',
  '  vA *= smoothstep( 0.02, 0.1, uLevel );',
  '  vec4 mvPosition = modelViewMatrix * vec4( p, 1.0 );',
  '  gl_Position = projectionMatrix * mvPosition;',
  '  float px = size * projectionMatrix[ 1 ][ 1 ] * uScreen * 0.5 / max( -mvPosition.z, 0.1 );',
  '  vA *= min( 1.0, px / 1.5 );',
  '  gl_PointSize = clamp( px, 1.5, 512.0 );',
  '  #include <logdepthbuf_vertex>',
  '  #include <fog_vertex>',
  '}',
].join('\n');

const DROP_FRAG = [
  '#include <common>',
  '#include <fog_pars_fragment>',
  '#include <logdepthbuf_pars_fragment>',
  'uniform float uDay, uNight;',
  'varying float vA, vKind;',
  'void main() {',
  '  #include <logdepthbuf_fragment>',
  '  float d = length( gl_PointCoord - 0.5 );',
  '  float a = vKind < 0.5 ? smoothstep( 0.5, 0.18, d ) : pow( 1.0 - smoothstep( 0.0, 0.5, d ), 1.6 );',
  '  vec3 col = vec3( 0.86, 0.93, 1.0 ) * ( 0.45 + 0.5 * uDay ) + uNight * vec3( 1.0, 0.95, 0.85 ) * mix( 1.2, 0.35, vKind );',
  '  gl_FragColor = vec4( col, a * vA );',
  '  #include <tonemapping_fragment>',
  '  #include <colorspace_fragment>',
  '  #include <fog_fragment>',
  '}',
].join('\n');

function waterChunks(count) {
  return [
    'varying vec3 vFLocal, vFTx, vFTz;',
    'uniform float uFTime, uFLevel, uFNight;',
    'uniform vec4 uFJets[ ' + count + ' ];',
    'uniform vec3 uFDisc;',
    'uniform vec3 uSkyTint;',
    'vec4 fRip = vec4( 0.0 );',
    NOISE,
    W_DECL,
    'vec4 fountainRipple( vec2 p ) {',
    '  vec2 g = vec2( 0.0 );',
    '  float foam = 0.0, lit = 0.0;',
    '  for ( int i = 0; i < ' + count + '; i++ ) {',
    '    vec4 j = uFJets[ i ];',
    '    vec2 dv = p - j.xy;',
    '    float d = length( dv ) + 1e-4, e = d - j.z, ae = abs( e );',
    '    if ( ae > 4.0 ) continue;',
    '    float k = 6.2832 / ( 0.28 + 0.3 * j.w ), L = 0.45 + 1.1 * j.w;',
    '    float env = j.w * uFLevel * exp( -ae / L );',
    '    float ph = k * ae - uFTime * ( 5.0 + 2.0 * j.w ) + float( i ) * 1.7;',
    '    g += sign( e ) * env * ( k * cos( ph ) - sin( ph ) / L ) * 0.012 * dv / d;',
    '    foam += j.w * uFLevel * exp( -e * e / ( 0.05 + 0.12 * j.w ) );',
    '    lit += j.w * exp( -d * d / ( 0.3 + 1.2 * j.w ) );',
    '  }',
    '  float t = uFTime;',
    '  foam += uFLevel * smoothstep( 3.0, 1.0, length( p ) ) * 0.22;',
    '  foam *= 0.55 + 0.9 * fNoise( p * 5.0 + vec2( t * 1.3, -t ), 1e4 );',
    '  g += 0.03 * vec2( sin( p.x * 2.7 + p.y * 1.1 + t * 1.6 ) + 0.6 * sin( p.x * 5.3 - p.y * 3.1 + t * 2.3 ), sin( p.y * 2.3 - p.x * 1.4 + t * 1.3 ) + 0.6 * sin( p.y * 4.9 + p.x * 2.2 - t * 2.1 ) );',
    '  g += rainRings( p );',
    '  float still = smoothstep( uFDisc.z - 0.05, uFDisc.z - 0.25, distance( p, uFDisc.xy ) );',
    '  return vec4( g * ( 1.0 - 0.95 * still ), saturate( foam ) * ( 1.0 - still ), lit * ( 1.0 - still ) );',
    '}',
  ].join('\n');
}

function bake(parts) {
  const geos = parts.map(([g, m]) => {
    const x = g.index ? g.toNonIndexed() : g.clone();
    if (m) x.applyMatrix4(m);
    return x;
  });
  const out = new THREE.BufferGeometry();
  for (const name of Object.keys(geos[0].attributes)) {
    const arr = new Float32Array(geos.reduce((s, g) => s + g.attributes[name].array.length, 0));
    let o = 0;
    for (const g of geos) { arr.set(g.attributes[name].array, o); o += g.attributes[name].array.length; }
    out.setAttribute(name, new THREE.BufferAttribute(arr, geos[0].attributes[name].itemSize));
  }
  out.computeBoundingSphere();
  return out;
}

const tq = new THREE.Quaternion(), te = new THREE.Euler(), tv = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
function T(x, y, z, ry = 0, rx = 0) {
  return new THREE.Matrix4().compose(tv.set(x, y, z), tq.setFromEuler(te.set(rx, ry, 0)), one);
}
const polar = (r, phi, y = 0) => T(Math.cos(phi) * r, y, Math.sin(phi) * r, -phi);

function canvas(w, h, draw) {
  const { cv, g } = artCanvas(w, h);
  draw(g, w, h);
  const t = uploadOnce(new THREE.CanvasTexture(cv));
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function pavingTexture() {
  let s = 11;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const tones = ['#c8c5be', '#c1beb7', '#bbb8b1', '#b5b2ab', '#c4bfb4', '#aeaba4'];
  const t = canvas(1024, 1024, (g, w, h) => {
    g.fillStyle = '#9a968f';
    g.fillRect(0, 0, w, h);
    const cw = 64, ph = 128;
    for (let c = 0; c < w / cw; c++) {
      for (let k = -1; k < h / ph; k++) {
        const y = k * ph + (c % 2 ? ph / 2 : 0);
        g.fillStyle = rnd() < 0.035 ? '#8f8c86' : tones[Math.floor(rnd() * tones.length)];
        g.fillRect(c * cw + 2, y + 2, cw - 4, ph - 4);
        g.fillStyle = 'rgba(255,255,255,' + (rnd() * 0.06).toFixed(3) + ')';
        g.fillRect(c * cw + 2, y + 2, cw - 4, (ph - 4) / 2);
      }
    }
    for (let i = 0; i < 9000; i++) {
      g.fillStyle = rnd() < 0.5 ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.07)';
      g.fillRect(rnd() * w, rnd() * h, 2, 2);
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

const LETTERS = 'THE UNIVERSITY OF BRITISH COLUMBIA';
const PLAQUE = 'MARTHA PIPER PLAZA';
function atlasTexture() {
  const widths = {};
  const t = canvas(2048, 1024, (g) => {
    g.textBaseline = 'middle';
    g.textAlign = 'left';
    g.fillStyle = '#2d3135';
    g.font = 'bold 170px Georgia, "Times New Roman", serif';
    widths.letters = g.measureText(LETTERS).width + 8;
    g.fillText(LETTERS, 4, 108, 2040);
    g.fillStyle = '#86837c';
    g.font = '120px Georgia, "Times New Roman", serif';
    widths.plaque = g.measureText(PLAQUE).width + 8;
    g.fillText(PLAQUE, 4, 304, 2040);
    g.fillStyle = '#002145';
    g.fillRect(0, 400, 300, 600);
    g.fillStyle = '#f2a900';
    g.fillRect(0, 930, 300, 26);
    g.fillStyle = '#ffffff';
    g.textAlign = 'center';
    g.font = 'bold 120px Georgia, serif';
    ['U', 'B', 'C'].forEach((ch, i) => g.fillText(ch, 150, 530 + i * 135));
  });
  return { t, widths };
}

function strip(r, y0, y1, phiMid, len, u1, v0, v1) {
  const theta = len / r;
  const geo = new THREE.CylinderGeometry(r, r, y1 - y0, Math.max(4, Math.ceil(theta * 24)), 1, true, Math.PI / 2 - phiMid - theta / 2, theta);
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * u1, v0 + uv.getY(i) * (v1 - v0));
  return [geo, T(0, (y0 + y1) / 2, 0)];
}

function glowDisc(r0, r1, segs, falloff, rings) {
  const geo = new THREE.RingGeometry(Math.max(r0, 0.001), r1, segs, rings).rotateX(-Math.PI / 2);
  const pos = geo.attributes.position, col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const k = falloff(Math.hypot(pos.getX(i), pos.getZ(i)));
    col[i * 3] = k;
    col[i * 3 + 1] = k * 0.86;
    col[i * 3 + 2] = k * 0.66;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

export function addFountain({ p, base = 0, axis = 0, plaza = null, group, paint }) {
  const y0 = base + GROUND;
  const py = 0.114 - GROUND;
  const c = Math.cos(axis), n = Math.sin(axis);
  const toLocal = (x, z) => [c * (x - p.x) + n * (z - p.z), -n * (x - p.x) + c * (z - p.z)];
  const front = Math.atan2(c, n);
  const root = new THREE.Group();
  root.position.set(p.x, y0, p.z);
  root.rotation.y = -axis;
  group.add(root);

  const M = (color, o = {}) => paint(new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o }));
  const add = (geo, mat, { cast = true, receive = true, order = 0 } = {}) => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = cast;
    m.receiveShadow = receive;
    m.renderOrder = order;
    root.add(m);
    return m;
  };

  const stone = [], dark = [], wood = [];
  const wall = [[R - 0.05, -0.02], [R - 0.05, 0.08], [R - 0.05, 0.08], [R, 0.08], [R, 0.08], [R, 0.42], [R, 0.42], [R - 0.03, SEAT], [R - 0.03, SEAT], [POOL, SEAT], [POOL, SEAT], [POOL, 0.3]];
  stone.push([new THREE.LatheGeometry(wall.map(([r, y]) => new THREE.Vector2(r, y)), 96), null]);
  const disc = [Math.cos(DISC.phi) * DISC.r, Math.sin(DISC.phi) * DISC.r];
  const rim = [[DISC.size, 0.3], [DISC.size, 0.6], [DISC.size, 0.6], [DISC.size - 0.15, 0.6], [DISC.size - 0.15, 0.6], [DISC.size - 0.15, 0.52]];
  stone.push([new THREE.LatheGeometry(rim.map(([r, y]) => new THREE.Vector2(r, y)), 40), T(disc[0], 0, disc[1])]);

  const slats = (r0, r1, phi0, phi1, y) => {
    const count = Math.floor(((phi1 - phi0) * (r0 + r1)) / 2 / 0.13);
    for (let i = 0; i <= count; i++) wood.push([new THREE.BoxGeometry(r1 - r0, 0.04, 0.09), polar((r0 + r1) / 2, phi0 + ((phi1 - phi0) * i) / count, y + 0.02)]);
  };
  for (const mid of [135, 315]) {
    const rb = 12.4, segs = 9, span = 36 * DEG, phi0 = mid * DEG - span / 2;
    for (let i = 0; i < segs; i++) dark.push([new THREE.BoxGeometry(0.62, 0.42, (span / segs) * rb + 0.02), polar(rb, phi0 + ((i + 0.5) * span) / segs, 0.21)]);
    slats(rb - 0.26, rb + 0.26, phi0 + 0.01, phi0 + span - 0.01, 0.42);
  }
  dark.push([new THREE.RingGeometry(R, R + 0.35, 96).rotateX(-Math.PI / 2), T(0, py + 0.004, 0)]);

  const poles = [45, 135, 225, 315].map((d) => d * DEG);
  const POLE = 17.5, PH = 7.6;
  for (const phi of poles) {
    const m = polar(POLE, phi);
    dark.push([new THREE.CylinderGeometry(0.06, 0.1, PH, 8).translate(0, PH / 2, 0), m]);
    dark.push([new THREE.BoxGeometry(1.1, 0.07, 0.07).translate(-0.5, PH - 0.05, 0), m]);
    dark.push([new THREE.CylinderGeometry(0.34, 0.3, 0.1, 14).translate(-1.0, PH - 0.12, 0), m]);
    dark.push([new THREE.BoxGeometry(0.04, 0.04, 0.7).translate(0, 5.95, 0.35), m]);
  }

  const W = (lx, lz) => [p.x + c * lx - n * lz, p.z + n * lx + c * lz];
  const radial = (phi) => [Math.cos(phi + axis), Math.sin(phi + axis)];
  const seatOn = (shape, phi, rad, half, top, out) => {
    const [x, z] = W(Math.cos(phi) * rad, Math.sin(phi) * rad), [rx, rz] = radial(phi), s = out ? 1 : -1;
    shape.d = { seat: { x, z, ux: -rz, uz: rx, half, h: Math.atan2(rx * s, rz * s), y: y0 + top, ground: y0 } };
  };
  const rimSegs = 36, rimR = (POOL + R) / 2, rimHalf = R * Math.tan(Math.PI / rimSegs);
  for (let i = 0; i < rimSegs; i++) {
    const phi = ((i + 0.5) / rimSegs) * Math.PI * 2, [x, z] = W(Math.cos(phi) * rimR, Math.sin(phi) * rimR), [rx, rz] = radial(phi);
    const shape = colliders.obb(x, z, rx, rz, (R - POOL) / 2, rimHalf, y0 - 0.1, y0 + SEAT, RIM);
    const deg = ((phi / DEG) % 90 + 90) % 90;
    if (Math.abs(deg - 45) < 26) seatOn(shape, phi, rimR, rimHalf - 0.05, SEAT, true);
  }
  colliders.cyl(...W(disc[0], disc[1]), DISC.size, y0 + FLOOR, y0 + 0.6, RIM);
  for (const mid of [135, 315]) {
    const rb = 12.4, segs = 9, span = 36 * DEG, phi0 = mid * DEG - span / 2, half = ((span / segs) * rb) / 2 + 0.01;
    for (let i = 0; i < segs; i++) {
      const phi = phi0 + ((i + 0.5) * span) / segs, [x, z] = W(Math.cos(phi) * rb, Math.sin(phi) * rb), [rx, rz] = radial(phi);
      seatOn(colliders.obb(x, z, rx, rz, 0.31, half, y0 - 0.1, y0 + 0.46), phi, rb, half - 0.05, 0.46, false);
    }
  }
  for (const phi of [45, 135, 225, 315].map((d) => d * DEG)) colliders.cyl(...W(Math.cos(phi) * 17.5, Math.sin(phi) * 17.5), 0.11, y0 - 0.1, y0 + 7.6, POST);

  add(bake(stone), M('#d9d5cc', { roughness: 0.9 }));
  add(bake(dark), M('#4a4d50', { roughness: 0.6, metalness: 0.3 }));
  add(bake(wood), M('#8a5a3a', { roughness: 0.75 }));

  const { t: atlas, widths } = atlasTexture();
  const signs = [
    strip(POOL + 0.23, SEAT, SEAT + 0.3, front, (widths.letters / 200) * 0.3, Math.min(widths.letters, 2048) / 2048, 1 - 200 / 1024, 1),
    strip(R + 0.006, 0.14, 0.34, front, (widths.plaque / 200) * 0.2, Math.min(widths.plaque, 2048) / 2048, 1 - 400 / 1024, 1 - 200 / 1024),
  ];
  for (const phi of poles) {
    const geo = new THREE.PlaneGeometry(0.62, 1.24);
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (300 / 2048), 1 - 1000 / 1024 + uv.getY(i) * (600 / 1024));
    signs.push([geo, polar(POLE, phi).multiply(T(0, 5.3, 0.38, Math.PI / 2))]);
  }
  add(bake(signs), readable(paint(new THREE.MeshStandardMaterial({ map: atlas, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.55, metalness: 0.25 })), 0.35), { cast: false });

  const ring = plaza
    ? Array.from({ length: plaza.length / 2 }, (_, i) => new THREE.Vector2(...toLocal(plaza[i * 2], plaza[i * 2 + 1])))
    : [[-18, -18], [18, -18], [18, 18], [-18, 18]].map(([x, z]) => new THREE.Vector2(x, z));
  const pv = [], uvs = [], nv = [];
  const lay = (a, b, d) => {
    const ab = a.distanceTo(b), bd = b.distanceTo(d), da = d.distanceTo(a), m = Math.max(ab, bd, da);
    if (m > 2) {
      if (m === ab) { const k = a.clone().lerp(b, 0.5); lay(a, k, d); lay(k, b, d); }
      else if (m === bd) { const k = b.clone().lerp(d, 0.5); lay(a, b, k); lay(a, k, d); }
      else { const k = d.clone().lerp(a, 0.5); lay(a, b, k); lay(k, b, d); }
      return;
    }
    for (const v of (b.x - a.x) * (d.y - a.y) - (b.y - a.y) * (d.x - a.x) < 0 ? [a, b, d] : [a, d, b]) {
      const r = Math.hypot(v.x, v.y);
      pv.push(v.x, r < R + 0.5 ? py : Math.max(py, heightAt(...W(v.x, v.y)) - y0 + 0.13), v.y);
      uvs.push(v.x / 4.8, v.y / 4.8);
      nv.push(0, 1, 0);
    }
  };
  for (const tri of THREE.ShapeUtils.triangulateShape(ring, [])) lay(...tri.map((i) => ring[i]));
  const pave = new THREE.BufferGeometry();
  pave.setAttribute('position', new THREE.Float32BufferAttribute(pv, 3));
  pave.setAttribute('normal', new THREE.Float32BufferAttribute(nv, 3));
  pave.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  pave.computeBoundingSphere();
  add(pave, paint(new THREE.MeshStandardMaterial({ map: pavingTexture(), roughness: 0.92 }), { ground: true }), { cast: false });

  const jets = [];
  jets.push([0, 0, 5.4, 1.05, 1]);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + front;
    jets.push([Math.cos(a) * 1.5, Math.sin(a) * 1.5, 3.9 + 0.9 * Math.abs(Math.sin(i * 2.7)), 0.95, 1]);
  }
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2 + front;
    jets.push([Math.cos(a) * 4.1, Math.sin(a) * 4.1, 1.15 + 0.12 * Math.sin(i * 1.9), 0.32, 0.4]);
  }
  const U = {
    uTime: { value: 0 }, uLevel: { value: 0.9 }, uWater: { value: WATER }, uScreen: { value: 720 },
    uDay: { value: 1 }, uNight: { value: 0 }, uMist: { value: 0.35 },
  };
  const shaderMat = (vertexShader, fragmentShader) => new THREE.ShaderMaterial({
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...U },
    vertexShader, fragmentShader, fog: true, transparent: true, depthWrite: false,
  });

  const profile = [[0.03, 0], [0.04, 0.3], [0.05, 0.6], [0.065, 0.8], [0.085, 0.93], [0.11, 1], [0.17, 0.98], [0.26, 0.9], [0.37, 0.76], [0.47, 0.56], [0.55, 0.34], [0.61, 0.12], [0.63, 0]];
  const lathe = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 8);
  const jetGeo = new THREE.InstancedBufferGeometry();
  jetGeo.index = lathe.index;
  for (const k of ['position', 'normal', 'uv']) jetGeo.setAttribute(k, lathe.attributes[k]);
  jetGeo.setAttribute('aJet', new THREE.InstancedBufferAttribute(new Float32Array(jets.flatMap(([x, z, h, w]) => [x, z, h, w])), 4));
  jetGeo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(new Float32Array(jets.map((_, i) => (i * 0.618) % 1)), 1));
  jetGeo.instanceCount = jets.length;
  jetGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 3.5, 0), 9);
  const jetMat = shaderMat(JET_VERT, JET_FRAG);
  jetMat.side = THREE.DoubleSide;
  add(jetGeo, jetMat, { cast: false, receive: false, order: 1 });

  const seeds = [], jetAttr = [];
  let s = 3;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (const [x, z, h, w, big] of jets) {
    const drops = big === 1 ? 70 : 14, mist = big === 1 ? 4 : 1;
    for (let i = 0; i < drops + mist; i++) {
      seeds.push(rnd(), rnd(), (i < drops ? 0 : 1) + rnd() * 0.999);
      jetAttr.push(x, z, h, w);
    }
  }
  const dropGeo = new THREE.BufferGeometry();
  dropGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(seeds.length), 3));
  dropGeo.setAttribute('aSeed', new THREE.Float32BufferAttribute(seeds, 3));
  dropGeo.setAttribute('aJet', new THREE.Float32BufferAttribute(jetAttr, 4));
  dropGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 3.5, 0), 10);
  const drops = new THREE.Points(dropGeo, shaderMat(DROP_VERT, DROP_FRAG));
  drops.renderOrder = 2;
  const screen = new THREE.Vector2();
  drops.onBeforeRender = (renderer) => { U.uScreen.value = renderer.getRenderTarget()?.viewport.w ?? renderer.getDrawingBufferSize(screen).y; };
  root.add(drops);

  const WU = {
    ...WATER_U, uFTime: U.uTime, uFLevel: U.uLevel, uFNight: U.uNight, uSkyTint: PAINT.uSkyTint,
    uFJets: { value: jets.map(([x, z, , w, big]) => new THREE.Vector4(x, z, 0.6 * w, big)) },
    uFDisc: { value: new THREE.Vector3(disc[0], disc[1], DISC.size - 0.15) },
  };
  const waterMat = new THREE.MeshStandardMaterial({ color: '#3a6670', roughness: 0.08, metalness: 0.15 });
  waterMat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, WU);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFLocal, vFTx, vFTz;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFLocal = position;\nvFTx = normalize( normalMatrix * vec3( 1.0, 0.0, 0.0 ) );\nvFTz = normalize( normalMatrix * vec3( 0.0, 0.0, 1.0 ) );');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + waterChunks(jets.length))
      .replace('#include <color_fragment>', '#include <color_fragment>\nfRip = fountainRipple( vFLocal.xz );\ndiffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.9, 0.95, 1.0 ), fRip.z * 0.85 );')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix( roughnessFactor, 0.6, fRip.z );')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize( normal - fRip.x * vFTx - fRip.y * vFTz );')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nfloat fFres = pow( 1.0 - saturate( dot( normal, normalize( vViewPosition ) ) ), 3.0 );\ntotalEmissiveRadiance += uSkyTint * fFres * 0.4 + uFNight * vec3( 1.0, 0.95, 0.85 ) * ( fRip.w * 0.55 + fRip.z * 0.6 );');
  };
  waterMat.customProgramCacheKey = () => 'fountain-water';
  add(bake([
    [new THREE.CircleGeometry(POOL, 96).rotateX(-Math.PI / 2), T(0, WATER, 0)],
    [new THREE.CircleGeometry(DISC.size - 0.15, 40).rotateX(-Math.PI / 2), T(disc[0], 0.57, disc[1])],
  ]), waterMat, { cast: false });

  const glow = [[glowDisc(R, R + 1.1, 96, (r) => 0.8 * Math.pow(Math.max(0, 1 - (r - R) / 1.1), 2.5), 4), T(0, py + 0.012, 0)]];
  for (const phi of poles) {
    const m = polar(POLE, phi);
    glow.push([glowDisc(0, 6, 24, (r) => 0.32 * Math.pow(Math.max(0, 1 - r / 6), 1.6), 4), m.clone().multiply(T(-2.2, py + 0.014, 0))]);
    glow.push([glowDisc(0, 0.27, 12, () => 1.8, 1), m.clone().multiply(T(-1.0, PH - 0.18, 0, 0, Math.PI))]);
  }
  const glowMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, fog: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 });
  const glowMesh = add(bake(glow), glowMat, { cast: false, receive: false, order: 1 });
  glowMesh.visible = false;

  let level = 0.9;
  return {
    physics: {
      groundAt(x, z, y, h) {
        const [lx, lz] = toLocal(x, z);
        const d = Math.hypot(lx, lz);
        if (d > R) return h;
        const top = y0 + (Math.hypot(lx - disc[0], lz - disc[1]) < DISC.size + 0.1 ? 0.6 : d > POOL ? SEAT : FLOOR);
        return top <= y + STEP && top > h ? top : h;
      },
      resolve() { return null; },
      waterAt(x, z) {
        const [lx, lz] = toLocal(x, z);
        return Math.hypot(lx, lz) < POOL && Math.hypot(lx - disc[0], lz - disc[1]) > DISC.size + 0.1 ? y0 + WATER : null;
      },
      blocked(x, y, z) {
        const d = Math.hypot(x - p.x, z - p.z);
        return d > POOL && d < R && y < y0 + SEAT;
      },
    },
    update(dt, time, hour) {
      const h = hour ?? gameNow().hour;
      const min = (h % 1) * 60;
      const target = (min >= 50 ? 0.85 + 0.035 * (min - 50) : 0.85) * (h < 6 || h >= 23 ? 0.75 : 1);
      level += (target - level) * (1 - Math.exp(-Math.min(dt, 0.5) * 0.6));
      U.uTime.value = time;
      U.uLevel.value = level;
    },
    setGlow(v) {
      U.uDay.value = 1 - v * 0.85;
      U.uNight.value = v;
      U.uMist.value = 0.35 + 0.65 * v;
      glowMat.opacity = v;
      glowMesh.visible = v > 0.03;
    },
  };
}
