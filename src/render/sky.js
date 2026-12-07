import * as THREE from 'three';
import { QUALITY } from '../core/quality.js';
import { LOOK } from './looks.js';
import { YEAR_DAYS } from '../core/gametime.js';
import { blend } from './weathermix.js';
import { STYLE } from './style.js';
import { updateAtmosphere } from './atmosphere.js';
import { updateWeathering } from './weathering.js';
import { createMotes } from './motes.js';
import { updateGlass } from './glass.js';
import { PAINT } from './paint.js';
import { Clouds } from './clouds.js';

const DEG = Math.PI / 180;
const LAT = 49.2605;

/** The sun at game `hour` on game day-of-year `day` (fractional, 0 to YEAR_DAYS; spring starts in March). */
export function sunDirection(hour, day) {
  const decl = -23.44 * Math.cos(((2 * Math.PI) / 365) * (60 + (day / YEAR_DAYS) * 365 + 10));
  const H = (hour - 12) * 15 * DEG, phi = LAT * DEG, d = decl * DEG;
  const sinE = Math.sin(phi) * Math.sin(d) + Math.cos(phi) * Math.cos(d) * Math.cos(H);
  const e = Math.asin(sinE);
  const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(d) * Math.cos(phi));
  return new THREE.Vector3(-Math.sin(az) * Math.cos(e), sinE, Math.cos(az) * Math.cos(e));
}

const smooth = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const PAL = STYLE.palette;
const FOG = STYLE.fog;
const FOG_NEAR = Object.fromEntries(Object.entries(FOG).map(([k, v]) => [k, Math.log(v[0])]));
const FOG_FAR = Object.fromEntries(Object.entries(FOG).map(([k, v]) => [k, Math.log(v[1])]));
const HAZE = { fog: 1 };
const OVERCAST = { clear: 0, cloudy: 0.6, fog: 0.85, rain: 0.45, snow: 0.45 };
const DIM = { clear: 0, cloudy: 0.35, fog: 0.5, rain: 0.15, snow: 0.15 };
const RAIN = new THREE.Color('#b9c9d8');
const SPARSE = 0.45, CLEAR = 2;
const COVER = { clear: 0.46, cloudy: 0.85, fog: 0.8, rain: 0.85, snow: 0.82 };
const AMB = STYLE.ambient;
const lerp = (a, b, t) => a + (b - a) * t;
const retint = (c, hue, k) => {
  const l = c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722, h = hue.r * 0.2126 + hue.g * 0.7152 + hue.b * 0.0722;
  return h > 1e-4 ? c.lerp(hue.multiplyScalar(l / h), k) : c;
};
const saturate = (c, k) => {
  const l = c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722;
  return c.setRGB(Math.max(0, l + (c.r - l) * k), Math.max(0, l + (c.g - l) * k), Math.max(0, l + (c.b - l) * k));
};

const SKY_FRAG = [
  'uniform vec3 top; uniform vec3 horizon; uniform vec3 bottom; uniform vec3 sunDir; uniform vec3 sunCol; uniform vec3 cloudLit; uniform vec3 cloudDark;',
  'uniform float time; uniform float cover; uniform float sunVis; uniform float starVis; uniform vec3 moonDir; uniform vec3 moonCol; uniform float moonVis;',
  'uniform sampler2D cloudMap; uniform float cloudOn;',
  'uniform float auroraVis; uniform float auroraTime; uniform float auroraFine; uniform float meteorVis; uniform vec4 meteorA[ 4 ]; uniform vec4 meteorB[ 4 ]; uniform float flash; uniform vec3 flashDir;',
  'varying vec3 vDir;',
  'float hash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }',
  'float hash3( vec3 p ) { return fract( sin( dot( p, vec3( 127.1, 311.7, 74.7 ) ) ) * 43758.5453 ); }',
  'float noise( vec2 p ) {',
  '  vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );',
  '  return mix( mix( hash( i ), hash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( hash( i + vec2( 0.0, 1.0 ) ), hash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );',
  '}',
  'float fbm( vec2 p ) { float v = 0.0, a = 0.5; for ( int i = 0; i < 5; i++ ) { v += a * noise( p ); p = p * 2.03 + vec2( 1.7, 9.2 ); a *= 0.5; } return v; }',
  'float streak( vec3 d, vec4 a, vec4 b ) {',
  '  if ( b.w <= 0.0 || dot( d, b.xyz ) < 0.94 ) return 0.0;',
  '  vec3 ab = b.xyz - a.xyz;',
  '  float t = clamp( dot( d - a.xyz, ab ) / max( dot( ab, ab ), 1e-8 ), 0.0, 1.0 ), r = length( d - a.xyz - ab * t ), w = ( 0.0008 + 0.001 * t ) * a.w;',
  '  return exp( -r * r / ( w * w ) ) * t * t * b.w;',
  '}',
  'void main() {',
  '  vec3 d = normalize( vDir ); float h = d.y;',
  '  vec3 c = h > 0.0 ? mix( horizon, top, pow( min( h * 1.6, 1.0 ), 0.6 ) ) : mix( horizon, bottom, min( -h * 5.0, 1.0 ) );',
  '  float sd = max( dot( d, sunDir ), 0.0 );',
  '  c += sunCol * ( pow( sd, 6.0 ) * 0.3 + pow( sd, 48.0 ) * 0.5 + smoothstep( 0.99935, 0.9996, sd ) * 1.6 ) * sunVis;',
  '  if ( h > 0.0 && starVis > 0.01 ) {',
  '    vec3 sp = d * 260.0; vec3 cell = floor( sp ); float r = hash3( cell );',
  '    float star = step( 0.992, r ) * smoothstep( 0.42, 0.05, length( fract( sp ) - 0.5 ) ) * ( 0.5 + 0.5 * fract( r * 913.7 ) );',
  '    c += vec3( star ) * 1.6 * starVis * smoothstep( 0.02, 0.2, h );',
  '  }',
  '  float md = max( dot( d, moonDir ), 0.0 );',
  '  float disc = smoothstep( 0.99955, 0.99975, md ) * ( 0.82 + 0.18 * noise( ( d.xz - moonDir.xz ) * 900.0 ) );',
  '  c += moonCol * ( disc * 1.5 + pow( md, 600.0 ) * 0.35 + pow( md, 40.0 ) * 0.08 ) * moonVis * smoothstep( -0.02, 0.06, h );',
  // Rare sky events (render/skyevents.js): the aurora's curtains over the North Shore, rays rising from a wavering lower
  // edge, green fading to violet; and up to four shooting stars, each a streak from its tail (meteorA) to its head
  // (meteorB, w its brightness), skipped well away from its head.
  '  if ( h > 0.0 && auroraVis > 0.003 ) {',
  '    float az = atan( d.x, -d.z ), n0 = noise( vec2( az * 1.6 + auroraTime * 0.021, auroraTime * 0.013 ) );',
  '    float y = h - 0.04 - 0.1 * n0;',
  '    if ( y > -0.04 && abs( az ) < 2.1 ) {',
  '      float ray = noise( vec2( az * 34.0 + n0 * 6.0 + auroraTime * 0.16, y * 1.2 - auroraTime * 0.02 ) );',
  '      float fine = 0.5, along = 0.35 + 0.5 * n0;',
  '      if ( auroraFine > 0.5 ) { fine = noise( vec2( az * 120.0 - auroraTime * 0.5, 7.3 ) ); along = noise( vec2( az * 3.1 - auroraTime * 0.04, 2.9 ) ); }',
  '      float curtain = smoothstep( -0.04, 0.0, y ) * exp( -max( y, 0.0 ) * mix( 9.0, 3.2, ray ) );',
  '      vec3 ac = mix( vec3( 0.12, 1.0, 0.42 ), vec3( 0.62, 0.22, 0.85 ), smoothstep( 0.05, 0.32, y ) );',
  '      c += ac * curtain * ( 0.2 + 0.8 * ray * ray ) * ( 0.7 + 0.5 * fine ) * smoothstep( 0.12, 0.7, along ) * smoothstep( 2.1, 0.5, abs( az ) ) * auroraVis;',
  '    }',
  '  }',
  '  if ( h > 0.0 && meteorVis > 0.003 ) c += vec3( 0.86, 0.93, 1.0 ) * ( streak( d, meteorA[ 0 ], meteorB[ 0 ] ) + streak( d, meteorA[ 1 ], meteorB[ 1 ] ) + streak( d, meteorA[ 2 ], meteorB[ 2 ] ) + streak( d, meteorA[ 3 ], meteorB[ 3 ] ) ) * meteorVis;',
  '  if ( h > 0.0 ) {',
  '    vec2 uv = d.xz / ( h + 0.14 ) * 1.25 + vec2( time * 0.0045, time * 0.0015 );',
  '    float n = fbm( uv );',
  '    float n2 = fbm( uv + sunDir.xz * 0.09 );',
  '    float dens = smoothstep( 1.0 - cover, 1.25 - cover, n + 0.08 );',
  '    float lit = clamp( 0.55 + ( n - n2 ) * 4.5, 0.0, 1.0 );',
  '    vec3 cc = mix( cloudDark, cloudLit, lit * ( 1.0 - 0.35 * dens ) );',
  '    cc += sunCol * pow( sd, 5.0 ) * 0.45 * ( 1.0 - dens * 0.6 ) * sunVis;',
  '    c = mix( c, cc, dens * smoothstep( 0.0, 0.16, h ) * 0.96 * ( 1.0 - cloudOn * smoothstep( 0.03, 0.09, h ) ) );',
  '    float fl = dens;',
  '    if ( cloudOn > 0.5 ) { vec4 v = texture2D( cloudMap, d.xz / ( 1.0 + h ) * 0.5 + 0.5 ); c = c * v.a + v.rgb; fl = max( fl, 1.0 - v.a ); }',
  '    c += vec3( 0.72, 0.78, 1.0 ) * flash * ( 0.12 + 0.88 * fl ) * ( 0.08 + 0.6 * pow( max( dot( d, flashDir ), 0.0 ), 5.0 ) ) * smoothstep( -0.02, 0.12, h );',
  '  }',
  '  gl_FragColor = vec4( c, 1.0 );',
  '  #include <colorspace_fragment>',
  '}',
].join('\n');

const RIDGE_VERT = [
  'attribute float aT;',
  'attribute float aLayer;',
  'attribute float aElev;',
  'varying float vT;',
  'varying float vLayer;',
  'varying float vElev;',
  'void main() {',
  '  vT = aT; vLayer = aLayer; vElev = aElev;',
  '  gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );',
  '}',
].join('\n');

const RIDGE_FRAG = [
  'uniform vec3 uHorizon; uniform float uDay; uniform float uHaze;',
  'varying float vT; varying float vLayer; varying float vElev;',
  'void main() {',
  '  vec3 ridge = mix( vec3( 0.2, 0.25, 0.31 ), vec3( 0.11, 0.15, 0.19 ), vLayer ) * mix( 0.1, 1.0, uDay );',
  '  float snow = smoothstep( 3.6, 5.2, vElev ) * smoothstep( 0.55, 0.9, vT ) * ( 1.0 - vLayer * 0.4 );',
  '  ridge = mix( ridge, vec3( 0.62, 0.66, 0.72 ) * mix( 0.1, 1.0, uDay ), snow * 0.8 );',
  '  float k = mix( 0.55, 0.9, vLayer ) * mix( 0.5, 1.0, vT ) * ( 1.0 - uHaze );',
  '  gl_FragColor = vec4( mix( uHorizon, ridge, k ), 1.0 );',
  '  #include <colorspace_fragment>',
  '}',
].join('\n');

function ridgeNoise(x, seed) {
  const h = (i) => {
    const s = Math.sin(i * 127.1 + seed * 311.7) * 43758.5453;
    return s - Math.floor(s);
  };
  let v = 0, a = 1, f = 1, norm = 0;
  for (let o = 0; o < 5; o++) {
    const p = x * f, i = Math.floor(p), t = p - i, u = t * t * (3 - 2 * t);
    v += a * (h(i) * (1 - u) + h(i + 1) * u);
    norm += a;
    a *= 0.5;
    f *= 2.1;
  }
  return v / norm;
}

const bump = (x, a, b, edge) => Math.min(Math.max((x - a) / edge, 0), 1) * Math.min(Math.max((b - x) / edge, 0), 1);

function elevation(theta, layer) {
  if (layer === 0) {
    const island = bump(theta, -88, -38, 8) * (0.7 + ridgeNoise(theta * 0.08, 3) * 0.7);
    const howe = bump(theta, -42, 4, 6) * (2.6 + ridgeNoise(theta * 0.12, 5) * 2.6);
    const back = bump(theta, -4, 66, 8) * (4.2 + ridgeNoise(theta * 0.1, 7) * 2.4);
    const east = bump(theta, 60, 120, 14) * (0.9 + ridgeNoise(theta * 0.1, 9) * 1.1);
    return Math.max(island, howe, back, east);
  }
  const shore = bump(theta, -10, 58, 6) * (2.4 + ridgeNoise(theta * 0.16, 11) * 2.2 + Math.exp(-((theta - 22) ** 2) / 60) * 0.8);
  let city = 0;
  if (theta > 62 && theta < 79) {
    const i = Math.floor(theta * 2.6);
    const s = Math.sin(i * 91.7) * 43758.5453;
    city = (0.18 + (s - Math.floor(s)) * 0.75) * bump(theta, 62, 79, 3);
  }
  const hills = bump(theta, 55, 125, 10) * (0.25 + ridgeNoise(theta * 0.2, 13) * 0.35);
  return Math.max(shore, city, hills);
}

function ridgeGeometry() {
  const R = [5600, 5000];
  const N = 1440;
  const pos = [], t = [], layer = [], elev = [], index = [];
  for (let l = 0; l < 2; l++) {
    const base = pos.length / 3;
    for (let i = 0; i <= N; i++) {
      const theta = -180 + (i / N) * 360;
      const e = elevation(theta, l);
      const a = (theta * Math.PI) / 180;
      const x = Math.sin(a) * R[l], z = -Math.cos(a) * R[l];
      const top = Math.tan((Math.max(e, 0) * Math.PI) / 180) * R[l] - 2;
      pos.push(x, -80, z, x, top, z);
      t.push(0, 1);
      layer.push(l, l);
      elev.push(e, e);
      if (i < N) {
        const k = base + i * 2;
        index.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aT', new THREE.Float32BufferAttribute(t, 1));
  g.setAttribute('aLayer', new THREE.Float32BufferAttribute(layer, 1));
  g.setAttribute('aElev', new THREE.Float32BufferAttribute(elev, 1));
  g.setIndex(index);
  return g;
}

const SCRATCH_V = new THREE.Vector3();
const SCRATCH = [new THREE.Color(), new THREE.Color(), new THREE.Color(), new THREE.Color()];

export class Sky {
  constructor(scene) {
    this.scene = scene;
    this.uniforms = {
      top: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, bottom: { value: new THREE.Color('#3a464e') },
      sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunCol: { value: new THREE.Color() }, sunVis: { value: 1 },
      cloudLit: { value: new THREE.Color() }, cloudDark: { value: new THREE.Color() }, time: { value: 0 }, cover: { value: 0.4 }, starVis: { value: 0 },
      moonDir: { value: new THREE.Vector3(0, 1, 0) }, moonCol: { value: PAL.moonDisc.clone() }, moonVis: { value: 0 },
      cloudMap: { value: null }, cloudOn: { value: 0 },
      auroraVis: { value: 0 }, auroraTime: { value: 0 }, auroraFine: { value: 1 }, meteorVis: { value: 0 }, flash: { value: 0 }, flashDir: { value: new THREE.Vector3(0, 1, 0) },
      meteorA: { value: Array.from({ length: 4 }, () => new THREE.Vector4()) }, meteorB: { value: Array.from({ length: 4 }, () => new THREE.Vector4()) },
    };
    this.clouds = new Clouds();
    this.uniforms.cloudMap.value = this.clouds.texture;
    this.dome = new THREE.Mesh(
      new THREE.SphereGeometry(3000, 32, 16),
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: SKY_FRAG,
        side: THREE.BackSide,
        depthWrite: false,
        depthTest: false,
        fog: false,
      }),
    );
    this.dome.renderOrder = -10;
    this.dome.frustumCulled = false;
    scene.add(this.dome);

    this.ridgeUniforms = { uHorizon: { value: new THREE.Color() }, uDay: { value: 1 }, uHaze: { value: 0 } };
    this.ridges = new THREE.Mesh(ridgeGeometry(), new THREE.ShaderMaterial({
      uniforms: this.ridgeUniforms, vertexShader: RIDGE_VERT, fragmentShader: RIDGE_FRAG, side: THREE.DoubleSide, fog: false,
    }));
    this.ridges.frustumCulled = false;
    this.ridges.renderOrder = -8;
    scene.add(this.ridges);


    this.light = new THREE.DirectionalLight('#ffffff', 2);
    this.light.castShadow = true;
    this.light.shadow.mapSize.setScalar(QUALITY.shadowMap);
    const sc = this.light.shadow.camera;
    sc.left = sc.bottom = -75;
    sc.right = sc.top = 75;
    sc.near = 1;
    sc.far = 700;
    this.light.shadow.bias = -0.0004;
    this.light.shadow.normalBias = 0.04;
    scene.add(this.light, this.light.target);
    this.hemi = new THREE.HemisphereLight('#ffffff', '#555555', 1);
    scene.add(this.hemi);
    scene.fog = new THREE.Fog('#cfe2f2', 200, 2000);

    this.drops = 5000;
    this.box = { w: 70, h: 40 };
    const dp = new Float32Array(this.drops * 6);
    this.dropState = new Float32Array(this.drops * 3);
    for (let i = 0; i < this.drops; i++) {
      this.dropState[i * 3] = (Math.random() - 0.5) * this.box.w;
      this.dropState[i * 3 + 1] = Math.random() * this.box.h;
      this.dropState[i * 3 + 2] = (Math.random() - 0.5) * this.box.w;
    }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.BufferAttribute(dp, 3));
    this.rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: '#b9c9d8', transparent: true, opacity: 0.045, depthWrite: false }));
    this.rain.frustumCulled = false;
    const sp = new Float32Array(this.drops * 3);
    const sgeo = new THREE.BufferGeometry();
    sgeo.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    this.snow = new THREE.Points(sgeo, new THREE.PointsMaterial({ color: '#ffffff', size: 0.07, transparent: true, opacity: 0.3, depthWrite: false }));
    this.snow.frustumCulled = false;
    scene.add(this.rain, this.snow);
    this.motes = createMotes();
    scene.add(this.motes.mesh);
    this.time = 0;
  }

  update(dt, camera, focus, renderer, opts) {
    this.time += dt;
    const dir = sunDirection(opts.hour, opts.day), moon = sunDirection((opts.hour + 12) % 24, opts.day);
    const e = dir.y;
    const mix = opts.weather;
    const over = blend(mix, OVERCAST);
    const day = smooth(-0.14, 0.22, e);
    const dusk = (1 - Math.min(1, Math.abs(e) / 0.2)) * (1 - over);
    const U = this.uniforms;
    U.top.value.copy(PAL.nightTop).lerp(PAL.dayTop, day);
    U.horizon.value.copy(PAL.nightHor).lerp(PAL.dayHor, day).lerp(PAL.sunset, dusk * 0.65);
    const grey = SCRATCH[0].copy(PAL.greyNight).lerp(PAL.greyDay, day), tmp = SCRATCH[1], tmp2 = SCRATCH[2];
    U.top.value.lerp(tmp.copy(grey).multiplyScalar(0.85), over);
    U.horizon.value.lerp(grey, over);
    const look = LOOK.sky;
    saturate(U.top.value, look.sat);
    saturate(U.horizon.value, look.sat);
    U.bottom.value.copy(U.horizon.value).multiplyScalar(0.55);
    const cover = Math.min(1, blend(mix, COVER, 0.46) + 0.08 * Math.sin(this.time * 0.01));
    U.cover.value = cover;
    U.time.value = this.time;
    U.sunDir.value.copy(dir);
    U.sunVis.value = smooth(-0.08, 0.05, e) * (1 - over * 0.85);
    U.sunCol.value.copy(PAL.sunLow).lerp(PAL.sunHigh, smooth(0.02, 0.4, e));
    U.cloudLit.value.copy(PAL.cloudNight).lerp(tmp.copy(grey).multiplyScalar(0.9), over).lerp(tmp2.copy(PAL.cloudDay).lerp(tmp.copy(grey).multiplyScalar(1.25), over), day).lerp(PAL.cloudDusk, dusk * 0.8);
    U.cloudDark.value.copy(PAL.cloudNightDark).lerp(tmp2.copy(PAL.cloudDayDark).lerp(tmp.copy(grey).multiplyScalar(0.7), over), day).lerp(tmp.copy(PAL.sunset).multiplyScalar(0.45), dusk * 0.5);
    this.scene.fog.color.copy(U.horizon.value);
    this.rain.material.color.copy(RAIN).lerp(U.horizon.value, 0.4);
    const near = Math.exp(blend(mix, FOG_NEAR, FOG_NEAR.clear)), far = Math.exp(blend(mix, FOG_FAR, FOG_FAR.clear));
    this.scene.fog.near = near * look.fog;
    this.scene.fog.far = far * look.fog;

    const sunUp = smooth(-0.03, 0.1, e);
    let lightDir, intensity, color;
    if (e >= 0) {
      lightDir = dir;
      intensity = 2.4 * sunUp * (1 - blend(mix, DIM));
      color = SCRATCH[3].copy(PAL.sunLow).lerp(PAL.sunHigh, smooth(0.02, 0.4, e));
    } else {
      lightDir = SCRATCH_V.copy(moon).setY(Math.max(moon.y, 0.4)).normalize();
      intensity = 1.15 * smooth(0, -0.15, e) * smooth(-0.05, 0.15, moon.y) * (1 - over * 0.45);
      color = PAL.moon;
    }
    this.light.color.copy(color).lerp(PAL.sunLow, look.warm * (e >= 0 ? 1 : 0));
    this.light.intensity = intensity * look.sun;
    this.light.castShadow = opts.shadows;
    this.light.shadow.intensity = e >= 0 ? Math.min(1, intensity / 0.05) : 0.5;
    renderer.shadowMap.autoUpdate = intensity > 0.005;
    this.light.position.copy(focus).addScaledVector(lightDir, 300);
    this.light.target.position.copy(focus);
    const hemi = (0.95 + 0.1 * day + over * 0.25 * day) * look.hemi;
    const level = lerp(lerp(AMB.level.night, AMB.level.day, day), AMB.level.dusk, 1 - Math.min(1, Math.abs(e) / 0.2));
    const snow = blend(mix, { snow: 1 }), glow = (1 - day) * (1 + AMB.glowCloud * over);
    const skyCol = this.hemi.color.copy(PAL.hemiNight).lerp(PAL.hemiDay, day);
    retint(skyCol, tmp.copy(U.top.value).lerp(U.horizon.value, 0.5), AMB.follow).add(tmp.copy(AMB.glow).multiplyScalar(glow));
    this.hemi.groundColor.copy(PAL.groundNight).lerp(PAL.groundDay, day)
      .add(tmp.copy(this.light.color).multiplyScalar((this.light.intensity * Math.max(lightDir.y, 0) * AMB.bounce * (1 + AMB.snow * snow)) / hemi))
      .add(tmp.copy(AMB.glow).multiplyScalar(glow * AMB.glowGround * (1 + AMB.snow * snow)));
    this.hemi.intensity = hemi * level;
    PAINT.uLampBounce.value.set(AMB.lamp, AMB.lampReach);
    renderer.toneMappingExposure = (0.9 + (1 - day) * 0.4) * look.exposure;

    this.dome.position.copy(camera.position);
    this.ridges.position.set(camera.position.x, 0, camera.position.z);
    this.ridgeUniforms.uHorizon.value.copy(U.horizon.value);
    this.ridgeUniforms.uDay.value = day;
    this.ridgeUniforms.uHaze.value = blend(mix, HAZE) + (1 - blend(mix, HAZE)) * over * 0.9;
    U.starVis.value = (1 - day) * (1 - over);
    const amb = SCRATCH[3].copy(U.cloudLit.value).multiplyScalar(0.6).lerp(U.top.value, 0.25);
    U.cloudOn.value = this.clouds.update(dt, renderer, camera, {
      mix, wobble: cover - blend(mix, COVER, 0.46), sunDir: dir, sunCol: U.sunCol.value, sunVis: U.sunVis.value,
      ambTop: amb, ambLow: U.cloudDark.value, horizon: U.horizon.value, storm: opts.storm,
    });
    U.moonDir.value.copy(moon);
    U.moonVis.value = (1 - day) * (1 - over * 0.6);

    this.updatePrecip(dt, camera, blend(mix, { rain: 1 }), blend(mix, { snow: 1 }));
    updateAtmosphere({ hour: opts.hour, e, day, over, fog: blend(mix, { fog: 1 }), rain: blend(mix, { rain: 1 }), sunDir: dir, sunCol: U.sunCol.value });
    const golden = smooth(-0.02, 0.05, e) * (1 - smooth(0.12, 0.3, e));
    updateWeathering();
    this.motes.update(dt, { day: day * (1 - over), golden, sunDir: dir, sunCol: U.sunCol.value, precip: Math.max(blend(mix, { rain: 1 }), blend(mix, { snow: 1 })), renderer, camera });
    updateGlass(over);
    return { glow: Math.min(1, smooth(0.18, -0.04, e) + over * 0.3 * (1 - day) + 0.15 * over), day, cover: cover * smooth(-0.05, 0.1, e) };
  }

  /** Rain or snow, whichever is heavier, with drops in proportion to its amount (0 to 1), so a spell starts as drizzle. */
  updatePrecip(dt, camera, rain, snow) {
    const raining = rain >= snow && rain > 0.02, snowing = !raining && snow > 0.02, amount = raining ? rain : snow;
    this.rain.visible = raining;
    this.snow.visible = snowing;
    if (!raining && !snowing) return;
    const n = Math.ceil(this.drops * SPARSE * amount);
    (raining ? this.rain : this.snow).geometry.setDrawRange(0, raining ? n * 2 : n);
    if (raining) this.rain.material.opacity = 0.045 * (0.6 + 0.4 * amount);
    const { w, h } = this.box;
    const s = this.dropState;
    const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z;
    const fall = raining ? 26 : 2.2;
    const wrap = (v, c) => c + ((((v - c + w / 2) % w) + w) % w) - w / 2;
    const target = raining ? this.rain.geometry.attributes.position : this.snow.geometry.attributes.position;
    const arr = target.array;
    for (let i = 0; i < n; i++) {
      let x = s[i * 3], y = s[i * 3 + 1] - fall * dt, z = s[i * 3 + 2];
      if (snowing) {
        x += Math.sin(this.time * 0.8 + i) * 0.6 * dt;
        z += Math.cos(this.time * 0.6 + i * 1.3) * 0.6 * dt;
      } else {
        x += 2 * dt;
      }
      if (y < cy - h / 2) y += h;
      if (y > cy + h / 2) y -= h;
      x = wrap(x, cx);
      z = wrap(z, cz);
      s[i * 3] = x; s[i * 3 + 1] = y; s[i * 3 + 2] = z;
      const near = (x - cx) ** 2 + (z - cz) ** 2 < CLEAR * CLEAR && Math.abs(y - cy) < 3;
      if (raining) {
        arr.set(near ? [x, y, z, x, y, z] : [x, y, z, x - 0.03, y + 0.4, z], i * 6);
      } else {
        arr.set([x, near ? cy - h : y, z], i * 3);
      }
    }
    target.needsUpdate = true;
  }
}
