import * as THREE from 'three';
import { QUALITY } from '../core/quality.js';
import { LOOK } from './looks.js';

const LAT = 49.2605;
const LON = -123.2445;
const DEG = Math.PI / 180;

export function sunDirection(date, hourOverride) {
  let decl;
  let solar;
  if (hourOverride == null) {
    const doy = (date - Date.UTC(date.getUTCFullYear(), 0, 0)) / 86400000;
    decl = -23.44 * Math.cos(((2 * Math.PI) / 365) * (doy + 10));
    solar = date.getUTCHours() + date.getUTCMinutes() / 60 + date.getUTCSeconds() / 3600 + LON / 15;
    solar = ((solar % 24) + 24) % 24;
  } else {
    decl = 12;
    solar = hourOverride;
  }
  const H = (solar - 12) * 15 * DEG, phi = LAT * DEG, d = decl * DEG;
  const sinE = Math.sin(phi) * Math.sin(d) + Math.cos(phi) * Math.cos(d) * Math.cos(H);
  const e = Math.asin(sinE);
  const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(d) * Math.cos(phi));
  return new THREE.Vector3(-Math.sin(az) * Math.cos(e), sinE, Math.cos(az) * Math.cos(e));
}

const WMO = {
  0: ['Clear', 'clear'], 1: ['Mainly clear', 'clear'], 2: ['Partly cloudy', 'clear'], 3: ['Overcast', 'cloudy'],
  45: ['Fog', 'fog'], 48: ['Freezing fog', 'fog'],
  51: ['Light drizzle', 'rain'], 53: ['Drizzle', 'rain'], 55: ['Heavy drizzle', 'rain'], 56: ['Freezing drizzle', 'rain'], 57: ['Freezing drizzle', 'rain'],
  61: ['Light rain', 'rain'], 63: ['Rain', 'rain'], 65: ['Heavy rain', 'rain'], 66: ['Freezing rain', 'rain'], 67: ['Freezing rain', 'rain'],
  71: ['Light snow', 'snow'], 73: ['Snow', 'snow'], 75: ['Heavy snow', 'snow'], 77: ['Snow grains', 'snow'],
  80: ['Rain showers', 'rain'], 81: ['Rain showers', 'rain'], 82: ['Downpour', 'rain'], 85: ['Snow showers', 'snow'], 86: ['Snow showers', 'snow'],
  95: ['Thunderstorm', 'rain'], 96: ['Thunderstorm', 'rain'], 99: ['Thunderstorm', 'rain'],
};

export const WEATHER_LABELS = { clear: 'Clear', cloudy: 'Overcast', fog: 'Fog', rain: 'Rain', snow: 'Snow' };

export async function fetchWeather() {
  const url = 'https://api.open-meteo.com/v1/forecast?latitude=' + LAT + '&longitude=' + LON + '&current=temperature_2m,weather_code&timezone=America%2FVancouver';
  const res = await fetch(url);
  if (!res.ok) throw new Error('weather ' + res.status);
  const j = await res.json();
  const [label, kind] = WMO[j.current.weather_code] || ['Cloudy', 'cloudy'];
  return { label, kind, temp: j.current.temperature_2m };
}

const smooth = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const C = (h) => new THREE.Color(h);
const PAL = {
  dayTop: C('#3a6a9c'), dayHor: C('#b4c3cd'), nightTop: C('#050916'), nightHor: C('#141d33'),
  sunset: C('#e8875a'), greyDay: C('#7f8992'), greyNight: C('#11151c'),
  sunLow: C('#ff9d5c'), sunHigh: C('#fff0dc'), moon: C('#a9bfff'),
  hemiDay: C('#c3d3e2'), hemiNight: C('#2c3d66'), groundDay: C('#59654a'), groundNight: C('#161c14'),
  cloudDay: C('#eef0ef'), cloudDayDark: C('#77818c'), cloudDusk: C('#f5b48a'), cloudNight: C('#2b3449'), cloudNightDark: C('#0b0f18'),
};
const FOG = { clear: [220, 1900], cloudy: [160, 1300], fog: [15, 240], rain: [70, 700], snow: [50, 520] };
const OVERCAST = { clear: 0, cloudy: 0.75, fog: 0.85, rain: 0.9, snow: 0.85 };
const COVER = { clear: 0.46, cloudy: 0.85, fog: 0.8, rain: 0.95, snow: 0.9 };
const MOON_DIR = new THREE.Vector3(-0.35, 0.78, 0.5).normalize();
const saturate = (c, k) => {
  const l = c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722;
  return c.setRGB(Math.max(0, l + (c.r - l) * k), Math.max(0, l + (c.g - l) * k), Math.max(0, l + (c.b - l) * k));
};

const SKY_FRAG = [
  'uniform vec3 top; uniform vec3 horizon; uniform vec3 bottom; uniform vec3 sunDir; uniform vec3 sunCol; uniform vec3 cloudLit; uniform vec3 cloudDark;',
  'uniform float time; uniform float cover; uniform float sunVis; uniform float starVis;',
  'varying vec3 vDir;',
  'float hash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }',
  'float hash3( vec3 p ) { return fract( sin( dot( p, vec3( 127.1, 311.7, 74.7 ) ) ) * 43758.5453 ); }',
  'float noise( vec2 p ) {',
  '  vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );',
  '  return mix( mix( hash( i ), hash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( hash( i + vec2( 0.0, 1.0 ) ), hash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );',
  '}',
  'float fbm( vec2 p ) { float v = 0.0, a = 0.5; for ( int i = 0; i < 5; i++ ) { v += a * noise( p ); p = p * 2.03 + vec2( 1.7, 9.2 ); a *= 0.5; } return v; }',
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
  '  if ( h > 0.0 ) {',
  '    vec2 uv = d.xz / ( h + 0.14 ) * 1.25 + vec2( time * 0.0045, time * 0.0015 );',
  '    float n = fbm( uv );',
  '    float n2 = fbm( uv + sunDir.xz * 0.09 );',
  '    float dens = smoothstep( 1.0 - cover, 1.25 - cover, n + 0.08 );',
  '    float lit = clamp( 0.55 + ( n - n2 ) * 4.5, 0.0, 1.0 );',
  '    vec3 cc = mix( cloudDark, cloudLit, lit * ( 1.0 - 0.35 * dens ) );',
  '    cc += sunCol * pow( sd, 5.0 ) * 0.45 * ( 1.0 - dens * 0.6 ) * sunVis;',
  '    c = mix( c, cc, dens * smoothstep( 0.0, 0.16, h ) * 0.96 );',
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

const SCRATCH = [new THREE.Color(), new THREE.Color(), new THREE.Color(), new THREE.Color()];

export class Sky {
  constructor(scene) {
    this.scene = scene;
    this.uniforms = {
      top: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, bottom: { value: new THREE.Color('#3a464e') },
      sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunCol: { value: new THREE.Color() }, sunVis: { value: 1 },
      cloudLit: { value: new THREE.Color() }, cloudDark: { value: new THREE.Color() }, time: { value: 0 }, cover: { value: 0.4 }, starVis: { value: 0 },
    };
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
    this.rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: '#b9c9d8', transparent: true, opacity: 0.2, depthWrite: false }));
    this.rain.frustumCulled = false;
    const sp = new Float32Array(this.drops * 3);
    const sgeo = new THREE.BufferGeometry();
    sgeo.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    this.snow = new THREE.Points(sgeo, new THREE.PointsMaterial({ color: '#ffffff', size: 0.12, transparent: true, opacity: 0.9, depthWrite: false }));
    this.snow.frustumCulled = false;
    scene.add(this.rain, this.snow);
    this.time = 0;
  }

  update(dt, camera, focus, renderer, opts) {
    this.time += dt;
    const dir = sunDirection(new Date(), opts.hour);
    const e = dir.y;
    const kind = opts.weather;
    const over = OVERCAST[kind] ?? 0;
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
    const cover = Math.min(1, (COVER[kind] ?? 0.46) + 0.08 * Math.sin(this.time * 0.01));
    U.cover.value = cover;
    U.time.value = this.time;
    U.sunDir.value.copy(dir);
    U.sunVis.value = smooth(-0.08, 0.05, e) * (1 - over * 0.85);
    U.sunCol.value.copy(PAL.sunLow).lerp(PAL.sunHigh, smooth(0.02, 0.4, e));
    U.cloudLit.value.copy(PAL.cloudNight).lerp(tmp.copy(grey).multiplyScalar(0.9), over).lerp(tmp2.copy(PAL.cloudDay).lerp(tmp.copy(grey).multiplyScalar(1.25), over), day).lerp(PAL.cloudDusk, dusk * 0.8);
    U.cloudDark.value.copy(PAL.cloudNightDark).lerp(tmp2.copy(PAL.cloudDayDark).lerp(tmp.copy(grey).multiplyScalar(0.7), over), day).lerp(tmp.copy(PAL.sunset).multiplyScalar(0.45), dusk * 0.5);
    this.scene.fog.color.copy(U.horizon.value);
    const [near, far] = FOG[kind] || FOG.clear;
    this.scene.fog.near = near * look.fog;
    this.scene.fog.far = far * look.fog;

    const sunUp = smooth(-0.03, 0.1, e);
    let lightDir, intensity, color;
    if (e >= 0) {
      lightDir = dir;
      intensity = 2.4 * sunUp * (1 - over * 0.78);
      color = SCRATCH[3].copy(PAL.sunLow).lerp(PAL.sunHigh, smooth(0.02, 0.4, e));
    } else {
      lightDir = MOON_DIR;
      intensity = 0.55 * smooth(0, -0.15, e) * (1 - over * 0.6);
      color = PAL.moon;
    }
    this.light.color.copy(color).lerp(PAL.sunLow, look.warm * (e >= 0 ? 1 : 0));
    this.light.intensity = intensity * look.sun;
    this.light.castShadow = opts.shadows;
    this.light.shadow.intensity = Math.min(1, intensity / 0.05);
    renderer.shadowMap.autoUpdate = intensity > 0.005;
    this.light.position.copy(focus).addScaledVector(lightDir, 300);
    this.light.target.position.copy(focus);
    this.hemi.color.copy(PAL.hemiNight).lerp(PAL.hemiDay, day);
    this.hemi.groundColor.copy(PAL.groundNight).lerp(PAL.groundDay, day);
    this.hemi.intensity = (0.6 + 0.45 * day + over * 0.25 * day) * look.hemi;
    renderer.toneMappingExposure = (0.9 + (1 - day) * 0.4) * look.exposure;

    this.dome.position.copy(camera.position);
    this.ridges.position.set(camera.position.x, 0, camera.position.z);
    this.ridgeUniforms.uHorizon.value.copy(U.horizon.value);
    this.ridgeUniforms.uDay.value = day;
    this.ridgeUniforms.uHaze.value = kind === 'fog' ? 1 : over * 0.9;
    U.starVis.value = (1 - day) * (1 - over);

    this.updatePrecip(dt, camera, kind);
    return { glow: Math.min(1, smooth(0.18, -0.04, e) + over * 0.3 * (1 - day) + 0.15 * over), day, cover: cover * smooth(-0.05, 0.1, e) };
  }

  updatePrecip(dt, camera, kind) {
    const raining = kind === 'rain', snowing = kind === 'snow';
    this.rain.visible = raining;
    this.snow.visible = snowing;
    if (!raining && !snowing) return;
    const { w, h } = this.box;
    const s = this.dropState;
    const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z;
    const fall = raining ? 26 : 2.2;
    const wrap = (v, c) => c + ((((v - c + w / 2) % w) + w) % w) - w / 2;
    const target = raining ? this.rain.geometry.attributes.position : this.snow.geometry.attributes.position;
    const arr = target.array;
    for (let i = 0; i < this.drops; i++) {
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
      if (raining) {
        arr.set([x, y, z, x - 0.06, y + 0.75, z], i * 6);
      } else {
        arr.set([x, y, z], i * 3);
      }
    }
    target.needsUpdate = true;
  }
}
