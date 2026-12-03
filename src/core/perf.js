import * as THREE from 'three';
import { pixelRatio } from './quality.js';

const STEPS = [1, 0.85, 0.75, 0.625, 0.5];
const FIXED = { 100: 0, 75: 2, 50: 4 };
const RATES = [48, 50, 60, 72, 75, 90, 100, 120, 144, 165, 180, 240];
const N = 90;

const snapRate = (ms) => RATES.find((r) => Math.abs(1000 / ms - r) / r < 0.05);

export class Quality {
  constructor(renderer, onResize, mode = 'auto') {
    this.renderer = renderer;
    this.onResize = onResize;
    this.deltas = new Float32Array(N);
    this.sorted = new Float32Array(N);
    this.head = 0;
    this.count = 0;
    this.since = 0;
    this.prev = 0;
    this.interval = 0;
    this.stuck = 0;
    this.cpu = 0;
    this.running = false;
    this.trace = new URLSearchParams(location.search).has('perf') ? [] : null;
    if (this.trace) {
      renderer.info.autoReset = false;
      window.ubcPerf = this;
    }
    this.setMode(mode);
    const probe = (t) => {
      if (this.running) return;
      this.sample(t);
      requestAnimationFrame(probe);
    };
    requestAnimationFrame(probe);
    const relearn = () => {
      this.interval = 0;
      this.count = 0;
    };
    screen.addEventListener?.('change', relearn);
    const watchDpr = () => matchMedia('(resolution: ' + devicePixelRatio + 'dppx)').addEventListener('change', () => { relearn(); watchDpr(); }, { once: true });
    watchDpr();
  }

  get scale() {
    return STEPS[this.level];
  }

  get hz() {
    return this.interval ? Math.round(1000 / this.interval) : 0;
  }

  setMode(mode) {
    this.mode = mode in FIXED ? String(mode) : 'auto';
    const cap = pixelRatio() >= 2 ? 2 : 0;
    this.base = STEPS.map((_, i) => (i < cap ? 10000 : 4000));
    this.wait = this.base.slice();
    this.probe = null;
    this.setLevel(this.mode === 'auto' ? cap : FIXED[this.mode]);
  }

  setLevel(level) {
    this.level = level;
    this.changedAt = performance.now();
    this.since = 0;
    if (this.apply()) this.onResize();
  }

  apply() {
    const ratio = pixelRatio() * STEPS[this.level];
    if (Math.abs(this.renderer.getPixelRatio() - ratio) < 1e-3) return false;
    this.renderer.setPixelRatio(ratio);
    return true;
  }

  sample(t) {
    const d = t - this.prev;
    this.prev = t;
    if (!(d > 0.5 && d < 250)) return;
    this.deltas[this.head] = d;
    this.head = (this.head + 1) % N;
    if (this.count < N) this.count++;
    this.since++;
    if (this.count < 45 || this.since % 15) return;
    this.learn();
    if (this.mode === 'auto' && this.running) this.adapt();
  }

  window(n) {
    const s = this.sorted.subarray(0, n);
    for (let i = 0; i < n; i++) s[i] = this.deltas[(this.head - 1 - i + N) % N];
    return s.sort();
  }

  learn() {
    const s = this.window(this.count);
    const p10 = s[Math.floor(s.length * 0.1)], p50 = s[s.length >> 1];
    const fast = snapRate(p10), slow = snapRate(p50);
    const floor = this.mode !== 'auto' || this.level === STEPS.length - 1;
    if (fast && (!this.interval || 1000 / fast < this.interval * 0.97)) {
      this.interval = 1000 / fast;
      this.stuck = 0;
    } else if (floor && slow && p10 > this.interval * 1.1 && p50 < p10 * 1.06) {
      if (++this.stuck >= 6) {
        this.interval = 1000 / slow;
        this.stuck = 0;
      }
    } else this.stuck = 0;
  }

  adapt() {
    if (this.since < (this.probe ? 20 : 45) || !this.interval) return;
    const s = this.window(Math.min(this.since, N));
    const keep = Math.ceil(s.length * 0.9);
    let sum = 0;
    for (let i = 0; i < keep; i++) sum += s[i];
    const avg = sum / keep, budget = this.interval, now = performance.now();
    if (avg > budget * 1.12 && this.cpu < budget * 0.75 && this.level < STEPS.length - 1) {
      if (this.probe && now - this.probe.at < 5000) this.wait[this.probe.level] = Math.min(this.wait[this.probe.level] * 2, 120000);
      this.probe = null;
      this.setLevel(this.level + 1);
    } else if (this.probe && now - this.probe.at > 5000) {
      this.wait[this.probe.level] = this.base[this.probe.level];
      this.probe = null;
    } else if (avg < budget * 1.05 && this.level > 0 && now - this.changedAt > this.wait[this.level - 1]) {
      this.probe = { level: this.level - 1, at: now };
      this.setLevel(this.level - 1);
    }
  }

  begin(now) {
    this.running = true;
    this.sample(now);
    this.t0 = performance.now();
    if (this.trace) this.renderer.info.reset();
  }

  beforeRender() {
    this.t1 = performance.now();
  }

  end() {
    const t2 = performance.now(), info = this.renderer.info;
    this.cpu += (Math.min(t2 - this.t0, 100) - this.cpu) * 0.1;
    if (!this.trace) return;
    const prev = this.trace[this.trace.length - 1];
    const f = {
      t: Math.round(this.t0), dt: this.deltas[(this.head - 1 + N) % N], update: this.t1 - this.t0, render: t2 - this.t1,
      calls: info.render.calls, tris: info.render.triangles, programs: info.programs.length, geometries: info.memory.geometries, textures: info.memory.textures, scale: this.scale,
    };
    this.trace.push(f);
    if (this.trace.length > 1800) this.trace.shift();
    if (!prev) return;
    const budget = this.interval || 1000 / 60;
    const news = [['programs', f.programs - prev.programs], ['geometries', f.geometries - prev.geometries], ['textures', f.textures - prev.textures]].filter(([, n]) => n > 0);
    if (f.update + f.render < budget * 1.5 && !news.length) return;
    console.warn('[perf] ' + (f.update + f.render).toFixed(1) + ' ms cpu (update ' + f.update.toFixed(1) + ', render ' + f.render.toFixed(1) + '), ' + f.calls + ' calls, ' + (f.tris / 1e6).toFixed(2) + 'M tris' + news.map(([k, n]) => ', +' + n + ' ' + k).join('') + ' @ ' + Math.round(f.scale * 100) + '%');
  }
}

const COST = { low: 0.35, medium: 0.55, high: 1, ultra: 1.7 };
const BUDGET = 10;

/**
 * Times `draw` once per animation frame for about `seconds` (at most 90 frames), each frame waited out with a
 * one-pixel read so the GPU's share counts and the display's refresh rate doesn't cap it. The first two frames warm up.
 * Resolves to the median milliseconds per frame.
 */
export function benchmark(renderer, draw, seconds = 3) {
  const gl = renderer.getContext(), px = new Uint8Array(4), times = [], end = performance.now() + seconds * 1000;
  return new Promise((done) => {
    const tick = () => {
      const t = performance.now();
      draw();
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      times.push(performance.now() - t);
      if (times.length < 90 && (performance.now() < end || times.length < 3)) return requestAnimationFrame(tick);
      const s = times.slice(2).sort((a, b) => a - b);
      done(s[s.length >> 1]);
    };
    requestAnimationFrame(tick);
  });
}

/** The richest tier whose estimated frame cost, scaled from `ms` measured at tier `from`, fits the budget. */
export function benchTier(ms, from) {
  const tiers = Object.keys(COST);
  return tiers.findLast((t) => (ms * COST[t]) / COST[from] <= BUDGET) || tiers[0];
}

export function warmUp(renderer, scene, camera, materials = [], screen = null, sceneTarget = null) {
  const stand = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'color']) stand.setAttribute(name, new THREE.Float32BufferAttribute(9, 3));
  const extra = new THREE.Group();
  for (const m of materials) {
    const tinted = new THREE.InstancedMesh(stand, m, 1);
    tinted.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(3), 3);
    extra.add(new THREE.Mesh(stand, m), new THREE.InstancedMesh(stand, m, 1), tinted);
  }
  scene.add(extra);
  const lights = [], swapped = [], uncolored = [];
  scene.traverse((o) => {
    if (o.isDirectionalLight) lights.push([o, o.castShadow]);
    if (o.isMesh && !o.geometry.attributes.position) {
      swapped.push([o, o.geometry]);
      o.geometry = stand;
    }
    if (o.isInstancedMesh && !o.instanceColor) uncolored.push(o);
  });
  const shadows = renderer.shadowMap.enabled, colors = new THREE.InstancedBufferAttribute(new Float32Array(3), 3);
  const jobs = [];
  renderer.shadowMap.enabled = true;
  for (const tint of [false, true]) {
    for (const o of uncolored) o.instanceColor = tint ? colors : null;
    for (const cast of [true, false]) {
      for (const [light] of lights) light.castShadow = cast;
      jobs.push(renderer.compileAsync(scene, camera));
    }
  }
  if (screen) {
    const target = renderer.getRenderTarget(), tone = renderer.toneMapping;
    renderer.setRenderTarget(null);
    for (const t of screen.toneMappings) {
      renderer.toneMapping = t;
      jobs.push(renderer.compileAsync(screen.scene, screen.camera));
    }
    renderer.toneMapping = tone;
    renderer.setRenderTarget(target);
  }
  for (const o of uncolored) o.instanceColor = null;
  for (const [light, cast] of lights) light.castShadow = cast;
  for (const [o, g] of swapped) o.geometry = g;
  renderer.shadowMap.enabled = shadows;
  scene.remove(extra);
  return Promise.all(jobs).then(() => {
    const hidden = [], culled = [], empty = [];
    scene.traverse((o) => {
      if (!o.visible) hidden.push(o);
      if (o.frustumCulled) culled.push(o);
      if (o.isMesh && !o.geometry.attributes.position) {
        empty.push([o, o.geometry]);
        o.geometry = stand;
      }
      o.visible = true;
      o.frustumCulled = false;
    });
    for (const [light] of lights) light.castShadow = true;
    const prev = renderer.getRenderTarget(), shadowsWere = renderer.shadowMap.enabled;
    const scissor = sceneTarget ? sceneTarget.scissor.clone() : renderer.getScissor(new THREE.Vector4()), test = sceneTarget ? sceneTarget.scissorTest : renderer.getScissorTest();
    const setClip = (v, on) => {
      if (sceneTarget) {
        sceneTarget.scissor.copy(v);
        sceneTarget.scissorTest = on;
      } else {
        renderer.setScissor(v);
        renderer.setScissorTest(on);
      }
    };
    renderer.shadowMap.enabled = true;
    setClip(new THREE.Vector4(0, 0, 1, 1), true);
    renderer.setRenderTarget(sceneTarget);
    renderer.render(scene, camera);
    setClip(scissor, test);
    renderer.setRenderTarget(prev);
    renderer.shadowMap.enabled = shadowsWere;
    for (const [light, cast] of lights) light.castShadow = cast;
    for (const o of hidden) o.visible = false;
    for (const o of culled) o.frustumCulled = true;
    for (const [o, g] of empty) o.geometry = g;
    stand.dispose();
  });
}
