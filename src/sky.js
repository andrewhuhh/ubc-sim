import * as THREE from 'three';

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
  dayTop: C('#4f8fd8'), dayHor: C('#cfe2f2'), nightTop: C('#060b1c'), nightHor: C('#18233d'),
  sunset: C('#f2a06c'), greyDay: C('#9aa3aa'), greyNight: C('#151a21'),
  sunLow: C('#ffae70'), sunHigh: C('#fff2e2'), moon: C('#a9bfff'),
  hemiDay: C('#d9e8f7'), hemiNight: C('#34497a'), groundDay: C('#6d7a56'), groundNight: C('#1d2419'),
};
const FOG = { clear: [250, 2200], cloudy: [180, 1500], fog: [15, 240], rain: [70, 700], snow: [50, 520] };
const OVERCAST = { clear: 0, cloudy: 0.75, fog: 0.85, rain: 0.9, snow: 0.85 };
const MOON_DIR = new THREE.Vector3(-0.35, 0.78, 0.5).normalize();

export class Sky {
  constructor(scene) {
    this.scene = scene;
    this.uniforms = { top: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, bottom: { value: new THREE.Color('#3a464e') } };
    this.dome = new THREE.Mesh(
      new THREE.SphereGeometry(3000, 32, 16),
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'uniform vec3 top; uniform vec3 horizon; uniform vec3 bottom; varying vec3 vDir; void main(){ float h = vDir.y; vec3 c = h > 0.0 ? mix(horizon, top, pow(min(h * 1.7, 1.0), 0.65)) : mix(horizon, bottom, min(-h * 5.0, 1.0)); gl_FragColor = vec4(c, 1.0);\n#include <colorspace_fragment>\n}',
        side: THREE.BackSide,
        depthWrite: false,
        depthTest: false,
        fog: false,
      }),
    );
    this.dome.renderOrder = -10;
    this.dome.frustumCulled = false;
    scene.add(this.dome);

    this.sunDisc = new THREE.Mesh(new THREE.SphereGeometry(45, 16, 8), new THREE.MeshBasicMaterial({ color: '#fff4dc', fog: false, depthWrite: false, transparent: true }));
    this.sunDisc.renderOrder = -9;
    scene.add(this.sunDisc);

    const starPos = [];
    for (let i = 0; i < 1400; i++) {
      const v = new THREE.Vector3(Math.random() * 2 - 1, Math.random() * 0.9 + 0.08, Math.random() * 2 - 1).normalize().multiplyScalar(2700);
      starPos.push(v.x, v.y, v.z);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
    this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: '#ffffff', size: 1.6, sizeAttenuation: false, transparent: true, depthWrite: false, fog: false }));
    this.stars.renderOrder = -9;
    this.stars.frustumCulled = false;
    scene.add(this.stars);

    this.light = new THREE.DirectionalLight('#ffffff', 2);
    this.light.castShadow = true;
    this.light.shadow.mapSize.set(2048, 2048);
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
    this.rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: '#b9c9d8', transparent: true, opacity: 0.45, depthWrite: false }));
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
    const grey = PAL.greyNight.clone().lerp(PAL.greyDay, day);
    U.top.value.lerp(grey.clone().multiplyScalar(0.85), over);
    U.horizon.value.lerp(grey, over);
    U.bottom.value.copy(U.horizon.value).multiplyScalar(0.55);
    this.scene.fog.color.copy(U.horizon.value);
    const [near, far] = FOG[kind] || FOG.clear;
    this.scene.fog.near = near;
    this.scene.fog.far = far;

    const sunUp = smooth(-0.03, 0.1, e);
    let lightDir, intensity, color;
    if (e >= 0) {
      lightDir = dir;
      intensity = 2.9 * sunUp * (1 - over * 0.78);
      color = PAL.sunLow.clone().lerp(PAL.sunHigh, smooth(0.02, 0.4, e));
    } else {
      lightDir = MOON_DIR;
      intensity = 0.55 * smooth(0, -0.15, e) * (1 - over * 0.6);
      color = PAL.moon;
    }
    this.light.color.copy(color);
    this.light.intensity = intensity;
    this.light.castShadow = opts.shadows && intensity > 0.05;
    this.light.position.copy(focus).addScaledVector(lightDir, 300);
    this.light.target.position.copy(focus);
    this.hemi.color.copy(PAL.hemiNight).lerp(PAL.hemiDay, day);
    this.hemi.groundColor.copy(PAL.groundNight).lerp(PAL.groundDay, day);
    this.hemi.intensity = 0.7 + 0.6 * day + over * 0.25 * day;
    renderer.toneMappingExposure = 1 + (1 - day) * 0.35;

    this.dome.position.copy(camera.position);
    this.stars.position.copy(camera.position);
    this.stars.material.opacity = (1 - day) * (1 - over);
    this.stars.visible = this.stars.material.opacity > 0.02;
    this.sunDisc.position.copy(camera.position).addScaledVector(dir, 2500);
    this.sunDisc.visible = e > -0.05 && over < 0.7;
    this.sunDisc.material.color.copy(PAL.sunLow).lerp(PAL.sunHigh, smooth(0, 0.3, e));

    this.updatePrecip(dt, camera, kind);
    return { glow: Math.min(1, smooth(0.18, -0.04, e) + over * 0.3 * (1 - day) + 0.15 * over), day };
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
