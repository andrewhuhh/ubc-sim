import * as THREE from 'three';
import { pixelRatio } from './quality.js';

const STEPS = [1, 0.85, 0.75, 0.625, 0.5];
const FIXED = { 100: 0, 75: 2, 50: 4 };
const RATES = [48, 50, 60, 72, 75, 90, 100, 120, 144, 165, 180, 240];
const N = 90;
const BACKGROUND_MS = 50;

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
    this.capMs = 0;
    this.paceMs = 0;
    this.drawn = 0;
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

  /** Holds the frame loop to `fps` frames a second (0: every display refresh); the adaptive scale budgets for that rate. */
  setCap(fps) {
    this.capMs = fps > 0 ? 1000 / fps : 0;
  }

  /**
   * Whether the display refresh at `now` gets a frame under the cap, or at 20 a second while `background` (the
   * window is unfocused or the world is covered). Skipped refreshes cost nothing.
   */
  due(now, background = false) {
    const ms = background ? Math.max(this.capMs, BACKGROUND_MS) : this.capMs;
    if (ms !== this.paceMs) {
      this.paceMs = ms;
      this.since = 0;
    }
    if (!ms) return true;
    if (now - this.drawn < ms - 1) return false;
    this.drawn = now - this.drawn > ms * 2 ? now : this.drawn + ms;
    return true;
  }

  setLevel(level) {
    this.level = level;
    this.changedAt = performance.now();
    this.since = 0;
    if (this.apply()) this.onResize(this.scale);
  }

  /**
   * Keeps the canvas at the display's pixel ratio and reports whether it or the scale changed. The scale sizes only the
   * scene target (onResize), which the screen pass stretches over the canvas: resizing the canvas itself stalls a frame
   * for 50-70 ms, and the adaptive scale steps every few seconds.
   */
  apply() {
    const ratio = pixelRatio();
    if (Math.abs(this.renderer.getPixelRatio() - ratio) >= 1e-3) this.renderer.setPixelRatio(ratio);
    else if (this.applied === this.scale) return false;
    this.applied = this.scale;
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
    const avg = sum / keep, budget = Math.max(this.interval, this.paceMs), now = performance.now();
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

const COST = { low: 0.4, medium: 0.55, high: 1, ultra: 1.4 };
const BUDGET = 10;
const ABORT_MIN = 12;

/**
 * Times `draw` once per animation frame for about `seconds` (at most 90 frames), each frame waited out with a
 * one-pixel read so the GPU's share counts and the display's refresh rate doesn't cap it. The first two frames warm up.
 * Resolves to the median milliseconds per frame. When `abort()` turns true it stops early: the median of the frames so far
 * if there are at least ABORT_MIN, else null.
 */
export function benchmark(renderer, draw, seconds = 3, abort = () => false) {
  const gl = renderer.getContext(), px = new Uint8Array(4), times = [], end = performance.now() + seconds * 1000;
  const median = () => {
    const s = times.slice(2).sort((a, b) => a - b);
    return s[s.length >> 1];
  };
  return new Promise((done) => {
    const tick = () => {
      if (abort()) return done(times.length >= ABORT_MIN ? median() : null);
      const t = performance.now();
      draw();
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      times.push(performance.now() - t);
      if (times.length < 90 && (performance.now() < end || times.length < 3)) return requestAnimationFrame(tick);
      done(median());
    };
    requestAnimationFrame(tick);
  });
}

/** The richest tier whose estimated frame cost, scaled from `ms` measured at tier `from`, fits the budget. */
export function benchTier(ms, from) {
  const tiers = Object.keys(COST);
  return tiers.findLast((t) => (ms * COST[t]) / COST[from] <= BUDGET) || tiers[0];
}

const STAND = () => {
  const g = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'color']) g.setAttribute(name, new THREE.Float32BufferAttribute(9, 3));
  return g;
};

/**
 * renderer.compileAsync, but polls the programs in order and stops at the first one still compiling, within 4 ms a
 * poll. Asking about a program blocks until the GPU process has caught up, so on drivers that compile on one thread
 * three's poll, which asks about every pending program, stalls the page for the whole compile in one task.
 */
export function compileGently(renderer, scene, camera, targetScene = null) {
  const pending = [...renderer.compile(scene, camera, targetScene)];
  return new Promise((resolve) => {
    const poll = () => {
      const end = performance.now() + 4;
      while (pending.length) {
        const program = renderer.properties.get(pending[0]).currentProgram;
        if (program && !program.isReady()) return void setTimeout(poll, 16);
        pending.shift();
        if (performance.now() > end) return void setTimeout(poll, 0);
      }
      resolve(scene);
    };
    poll();
  });
}

/**
 * Start compiling every program the scene needs in one lighting state without drawing: lights cast shadows when
 * `shadows` is set, and `tint` gives every uncolored InstancedMesh an instance color, the variant it switches to on
 * its first setColorAt. With KHR_parallel_shader_compile the driver compiles on its own threads and the returned
 * promise settles when they are linked; without it the compile blocks here instead of at the first draw. `target` is
 * the render target the scene is drawn into, which picks the output color space and tone mapping.
 */
export function precompile(renderer, scene, camera, { shadows, target, tint = false, materials = [] }) {
  const stand = STAND(), extra = new THREE.Group(), lights = [], swapped = [], uncolored = [];
  const colors = new THREE.InstancedBufferAttribute(new Float32Array(3), 3);
  for (const m of materials) {
    const one = new THREE.InstancedMesh(stand, m, 1);
    if (tint) one.instanceColor = colors;
    extra.add(one);
    if (!tint) extra.add(new THREE.Mesh(stand, m));
  }
  scene.add(extra);
  scene.traverse((o) => {
    if (o.isDirectionalLight) lights.push([o, o.castShadow]);
    if (o.isMesh && !o.geometry.attributes.position) {
      swapped.push([o, o.geometry]);
      o.geometry = stand;
    }
    if (tint && o.isInstancedMesh && !o.instanceColor) uncolored.push(o);
  });
  const enabled = renderer.shadowMap.enabled, was = renderer.getRenderTarget();
  renderer.setRenderTarget(target);
  renderer.shadowMap.enabled = shadows;
  for (const [light] of lights) light.castShadow = shadows;
  for (const o of uncolored) o.instanceColor = colors;
  const job = compileGently(renderer, scene, camera);
  for (const o of uncolored) o.instanceColor = null;
  for (const [light, cast] of lights) light.castShadow = cast;
  for (const [o, g] of swapped) o.geometry = g;
  renderer.shadowMap.enabled = enabled;
  renderer.setRenderTarget(was);
  scene.remove(extra);
  return job.then(() => stand.dispose());
}

/**
 * The blocking warm-up before Play: the programs the scene draws with right now (the preset's shadow state, no
 * instance tints), the screen pass for every look's tone mapping, then one forced draw of everything so buffers and
 * textures are uploaded. The activity `materials` that are added later wait for `warmRest` when the driver compiles in
 * the background (KHR_parallel_shader_compile), else they are compiled here. `warmRest` compiles the other variants.
 */
export function warmUp(renderer, scene, camera, { shadows, materials = [], screen = null, sceneTarget = null }) {
  const later = renderer.extensions.has('KHR_parallel_shader_compile');
  const jobs = [precompile(renderer, scene, camera, { shadows, target: sceneTarget, materials: later ? [] : materials })];
  if (screen) {
    const target = renderer.getRenderTarget(), tone = renderer.toneMapping;
    renderer.setRenderTarget(null);
    for (const t of screen.toneMappings) {
      renderer.toneMapping = t;
      jobs.push(compileGently(renderer, screen.scene, screen.camera));
    }
    renderer.toneMapping = tone;
    renderer.setRenderTarget(target);
  }
  return Promise.all(jobs).then(() => {
    const stand = STAND(), hidden = [], culled = [], empty = [], lights = [];
    scene.traverse((o) => {
      if (o.isDirectionalLight) lights.push([o, o.castShadow]);
      if (!o.visible) hidden.push(o);
      if (o.frustumCulled) culled.push(o);
      if (o.isMesh && !o.geometry.attributes.position) {
        empty.push([o, o.geometry]);
        o.geometry = stand;
      }
      o.visible = true;
      o.frustumCulled = false;
    });
    for (const [light] of lights) light.castShadow = shadows;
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
    renderer.shadowMap.enabled = shadows;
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

/**
 * After loading, compile what the warm-up skipped (the activity materials, instance tints, and the other shadow state
 * for the Shadows setting) one at a time in the background. Only with KHR_parallel_shader_compile, where it costs the
 * main thread little; without it the warm-up compiled the materials and the variants compile when first drawn.
 */
export async function warmRest(renderer, scene, camera, { shadows, target, materials = [] }) {
  if (!renderer.extensions.has('KHR_parallel_shader_compile')) return;
  await precompile(renderer, scene, camera, { shadows, target, materials });
  await precompile(renderer, scene, camera, { shadows, target, tint: true, materials });
  await precompile(renderer, scene, camera, { shadows: !shadows, target, materials });
  await precompile(renderer, scene, camera, { shadows: !shadows, target, tint: true, materials });
}
