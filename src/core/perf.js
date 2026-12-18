import * as THREE from 'three';
import { QUALITY, IOS_BOOT, CANVAS_ARM, pixelRatio } from './quality.js';
import { bootMark } from './bootperf.js';
import { setPart } from './bootclock.js';
import { crumbNote } from './bootcrumb.js';
import { releaseCanvases } from '../render/canvasart.js';

/** Render scales; the last is Auto's floor, only on the low tier. */
const STEPS = [1, 0.85, 0.75, 0.625, 0.5, 0.4];
/** Adapt checks at the floor that stay over budget before onFloor cuts the draw distances. */
const FLOOR_CHECKS = 3;
/** The fewest scene pixels per CSS pixel, each way, Auto may step down to on an iOS phone. */
const IOS_FLOOR = 0.9;
const FIXED = { 100: 0, 75: 2, 50: 4 };
const RATES = [48, 50, 60, 72, 75, 90, 100, 120, 144, 165, 180, 240];
const N = 90;
const BACKGROUND_MS = 50;
/** The frame time adapt() budgets for before it has learned the display's refresh rate: frames slower than any refresh rate never snap to one. */
const UNLEARNED_MS = 1000 / 30;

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

  /** Whether Auto has the floor's 0.4 below 0.5: only on the low tier. */
  get low() {
    return this.mode === 'auto' && QUALITY.tier === 'low';
  }

  /**
   * The lowest step Auto may take: the floor's 0.4 on the low tier, else 0.5. On the iOS boot profile, where the pixel
   * budget gave the canvas more than one pixel per CSS pixel (a phone, not an iPad), no step under 0.75 that draws the
   * scene below IOS_FLOOR of one: a phone screen much coarser reads as blocks, and one held above it ran at 27 fps.
   */
  get top() {
    let top = this.low ? STEPS.length - 1 : STEPS.length - 2;
    const ratio = IOS_BOOT ? pixelRatio() : 1;
    while (ratio > 1 && top > 2 && STEPS[top] * ratio < IOS_FLOOR) top--;
    return top;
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
    if (!(d > 0.5 && d < 1000)) return;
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
    const floor = this.mode !== 'auto' || this.level >= this.top;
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
    if (this.since < (this.probe ? 20 : 45)) return;
    const s = this.window(Math.min(this.since, N));
    const keep = Math.ceil(s.length * 0.9);
    let sum = 0;
    for (let i = 0; i < keep; i++) sum += s[i];
    const avg = sum / keep, budget = Math.max(this.interval || UNLEARNED_MS, this.paceMs), now = performance.now();
    const over = avg > budget * 1.12 && this.cpu < Math.max(budget * 0.75, avg * 0.5);
    this.overFloor = over && this.level === this.top && this.low ? (this.overFloor || 0) + 1 : 0;
    if (this.overFloor >= FLOOR_CHECKS && !this.floored) {
      this.floored = true;
      this.onFloor?.();
    }
    if (over && this.level < this.top) {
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
/**
 * The draw cost (render CPU plus GPU, ms) a tier may take: a 60 Hz frame (16.7 ms) less the rest of the frame. On an
 * M4 Max at High in play the simulation and HUD took 0.5 ms (p90 0.7) of CPU; allowing about 4x that on a mid laptop
 * CPU (2 ms) plus 2 ms for denser scenes than the measured one (crowds, night lights) and the browser's own work leaves
 * 12.5. The measured draw cost adds CPU and GPU time that overlap in a real frame, so it errs high. An M4 Max measured
 * 10.5 to 11.8 ms at High (holding 60 fps at 1080p), so it and GPUs of its class land on High; Ultra needs under 8.9 ms
 * at High; an integrated GPU at 25 to 35 ms at High lands on Medium (up to 22.7) or Low.
 */
const BUDGET = 12.5;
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

const BOOT_SLICE_MS = 40;
const DRAWN = (o) => o.isMesh || o.isPoints || o.isLine || o.isSprite;
const nextTask = () => new Promise((r) => setTimeout(r, 0));

/** Resolves once the driver reports every program of `materials` linked (three's compileAsync poll). */
function linked(renderer, materials) {
  return new Promise((done) => {
    const poll = () => {
      for (const m of materials) {
        const program = renderer.properties.get(m).currentProgram;
        if (!program || program.isReady()) materials.delete(m);
      }
      if (!materials.size) return done();
      setTimeout(poll, 10);
    };
    if (renderer.extensions.has('KHR_parallel_shader_compile')) poll();
    else setTimeout(poll, 10);
  });
}

/**
 * The stand-ins a warm-up material is compiled and drawn on: a Sprite, Points or LineSegments for those kinds, else a
 * one-instance InstancedMesh and a plain Mesh. `material.userData.instanced` drops the plain Mesh (shaders that read
 * instanceColor or instanceMatrix outside three's #ifdefs fail to link on one) and `material.userData.plain` drops the
 * InstancedMesh; set either only where every mesh that can carry the material is of that one kind.
 */
const standIns = (m, stand) => {
  if (m.isSpriteMaterial) return [new THREE.Sprite(m)];
  if (m.isPointsMaterial) return [new THREE.Points(stand, m)];
  if (m.isLineBasicMaterial) return [new THREE.LineSegments(stand, m)];
  return [...(m.userData.plain ? [] : [new THREE.InstancedMesh(stand, m, 1)]), ...(m.userData.instanced ? [] : [new THREE.Mesh(stand, m)])];
};

/**
 * Start compiling every program the scene needs in one lighting state without drawing: lights cast shadows when
 * `shadows` is set. Every InstancedMesh has an instance color (render/instancecolor.js), so it has one variant. With KHR_parallel_shader_compile the driver compiles on its own threads and the returned
 * promise settles when they are linked; without it the compile blocks here instead of at the first draw. `target` is
 * the render target the scene is drawn into, which picks the output color space and tone mapping. The objects are
 * compiled a slice at a time, about `sliceMs` of work per task, each task setting and restoring the lighting state
 * itself so the game never draws with it. `materials` (for meshes not in the scene yet) are compiled on the stand-ins
 * `standIns` gives them. Each
 * [object, material] of `pairs` is compiled on that object, for a variant only play swaps in (a peer's fade).
 * `serial` (the iOS boot profile) hands the driver SERIAL_OBJECTS objects at a time and stops while LINK_WINDOW
 * programs are still linking, across every precompile running, so the driver never holds the whole scene's compiles at
 * once but still links several side by side. `count` reports how far it is to the loader (core/bootclock.js setPart).
 */
const SERIAL_OBJECTS = 8, LINK_WINDOW = 8, LINK_POLL_MS = 4;
const linking = new Set();
const windowOpen = () => new Promise((done) => {
  const poll = () => {
    for (const p of linking) if (p.isReady()) linking.delete(p);
    if (linking.size < LINK_WINDOW) done();
    else setTimeout(poll, LINK_POLL_MS);
  };
  poll();
});
export async function precompile(renderer, scene, camera, { shadows, target, materials = [], pairs = [], sliceMs = BOOT_SLICE_MS, serial = IOS_BOOT, count = false, near = null, rest = null }) {
  const stand = STAND(), objects = [...pairs], lights = [];
  for (const m of materials) objects.push(...standIns(m, stand));
  const own = new Set(objects);
  scene.traverse((o) => {
    if (o.isDirectionalLight) lights.push(o);
    else if (DRAWN(o) && (!near || near(o))) objects.push(o);
  });
  if (rest) objects.sort((a, b) => rest.order(a) - rest.order(b));
  const all = new Set();
  for (let i = 0; i < objects.length;) {
    if (rest) WARM.task = true;
    const end = performance.now() + sliceMs, enabled = renderer.shadowMap.enabled, was = renderer.getRenderTarget();
    const cast = lights.map((l) => l.castShadow);
    renderer.setRenderTarget(target);
    renderer.shadowMap.enabled = shadows;
    for (const l of lights) l.castShadow = shadows;
    do {
      const slice = objects.slice(i, (i += serial ? SERIAL_OBJECTS : 64)).filter((o) => !rest || own.has(o) || inScene(o, scene)), swapped = [];
      for (const o of slice) {
        if (o.isMesh && !o.geometry.attributes.position) {
          swapped.push([o, o.geometry]);
          o.geometry = stand;
        }
      }
      const each = (fn) => (o) => {
        if (!Array.isArray(o)) return fn(o);
        const [object, material] = o, was = object.material;
        object.material = material;
        fn(object);
        object.material = was;
      };
      for (const m of renderer.compile({ traverse: (fn) => slice.forEach(each(fn)), traverseVisible() {} }, camera, scene)) {
        all.add(m);
        const p = serial && renderer.properties.get(m).currentProgram;
        if (p && !p.isReady()) linking.add(p);
      }
      for (const [o, g] of swapped) o.geometry = g;
    } while (i < objects.length && performance.now() < end && !(serial && linking.size >= LINK_WINDOW));
    lights.forEach((l, k) => { l.castShadow = cast[k]; });
    renderer.shadowMap.enabled = enabled;
    renderer.setRenderTarget(was);
    if (rest) rest.built((WARM.task = false));
    if (count) setPart(0.95 * i / objects.length);
    if (serial && !rest) crumbNote((count ? 'c' : 'e') + i + '/' + objects.length + ' w' + linking.size);
    if (serial) await windowOpen();
    if (i < objects.length) await nextTask();
  }
  await linked(renderer, all);
  stand.dispose();
}

/**
 * Draw everything once, every object visible and unculled, into `sceneTarget` with the preset's shadow state, so the
 * buffers and textures are uploaded and the driver has built each program's draw-time variant before Play (ANGLE on
 * D3D11 builds those at the first draw, in the GPU process, after the link: an undrawn program stalls play there).
 * Draws: every scene object not drawn by an earlier call, each of `materials` on stand-ins as precompile places them, and each [object, material] of `pairs` on that object.
 * A pool that starts empty (an InstancedMesh with count 0, a draw range of 0) draws one instance or its whole buffer:
 * a draw of nothing builds nothing, and its first shot, splash or mark would pay for it in play.
 * Slices of up to SLICE_BYTES of geometry or SLICE_OBJECTS are drawn one at a time (layer 31 picks them) through a
 * 1x1 scissor of the scene target, so every draw has the formats play draws with. BOOT_SLICE_MS of them a task, each
 * task setting and restoring the whole warm-up state itself.
 */
const SLICE_BYTES = IOS_BOOT ? 4 << 20 : 8 << 20, SLICE_OBJECTS = IOS_BOOT ? 50 : 400, WARM_LAYER = 31;
/** warmRest's draws in play: a task of at most REST_SLICE_MS, slices of at most REST_OBJECTS objects or REST_BYTES of geometry, so no frame waits on a big upload. */
const REST_SLICE_MS = 4, REST_OBJECTS = 40, REST_BYTES = 1 << 20;
/** The iOS boot profile's warm-up draws per task: a short burst, then gl.finish(), so uploads never queue far ahead of the GPU. */
const IOS_SLICE_MS = 12;
let DREW = new WeakSet();

/**
 * The iOS boot profile holds a big static mesh only on the GPU: once the warm-up draw uploads an attribute its array is
 * swapped for an empty one, so the geometry isn't kept twice (about 100 MB on Low). Only plain meshes of GPU_ONLY_BYTES
 * or more whose attributes are static and were never marked for an update: the builders' merged meshes, not the small
 * shared parts later code clones or merges. Its float normals and colours are packed first (packedAttribute). The
 * mesh stops answering raycasts (posters on it go by the colliders); drawAll settles every mesh's bounds before the first drop, since two geometries can share an
 * attribute. `geometry.userData.cpu` keeps a geometry's arrays. A lost context can't be redrawn from
 * them, so on this profile it reloads (core/loading.js guardContext).
 */
const GPU_ONLY_BYTES = 256 << 10, STATIC_DRAW = 35044, EMPTY = new Map(), GPU_ONLY = new WeakSet();
function dropArray() {
  const C = this.array.constructor;
  if (!EMPTY.has(C)) EMPTY.set(C, new C(0));
  this.array = EMPTY.get(C);
}
function noRaycast() {}
/**
 * The iOS boot profile also frees the 2D canvas behind every texture the warm-up draw uploads, unless the texture is
 * marked live (render/canvasart.js releaseCanvases, liveCanvas): about 70 MB of canvases on Lean. On trial: half of
 * iOS browsers free them and half keep them (core/quality.js CANVAS_ARM). `?freecanvas=1` turns it on anywhere, which
 * is how the unlock check walks with it, and `?freecanvas=0` off.
 */
const FREE_CANVASES = CANVAS_ARM === 'fc1';
/**
 * A float normal or colour attribute as normalized int8 or uint16 (3 and 6 bytes a vertex for 12, as paint tiles pack
 * theirs), or null when it isn't three floats in range. Kept per attribute, so geometries that share one still do.
 */
const PACK = [['normal', Int8Array, 127, -1], ['color', Uint16Array, 65535, 0]], PACKED = new WeakMap();
function packedAttribute(a, Type, scale, lo) {
  if (PACKED.has(a)) return PACKED.get(a);
  const src = a.array;
  let out = null;
  if (a.isBufferAttribute && !a.isInstancedBufferAttribute && a.itemSize === 3 && !a.normalized && src instanceof Float32Array && a.usage === STATIC_DRAW && a.version === 0) {
    out = new Type(src.length);
    for (let i = 0; i < src.length; i++) {
      const v = src[i];
      if (!(v >= lo && v <= 1)) {
        out = null;
        break;
      }
      out[i] = Math.round(v * scale);
    }
  }
  const p = out && new THREE.BufferAttribute(out, 3, true);
  PACKED.set(a, p);
  return p;
}
function gpuOnly(o) {
  const g = o.geometry;
  if (!o.isMesh || o.isSkinnedMesh || !g?.isBufferGeometry || GPU_ONLY.has(g)) return;
  GPU_ONLY.add(g);
  const list = [...Object.values(g.attributes), g.index].filter(Boolean);
  if (g.userData.cpu || !g.attributes.position || Object.keys(g.morphAttributes).length) return;
  let bytes = 0;
  for (const a of list) {
    if (!a.isBufferAttribute || a.isInstancedBufferAttribute || a.usage !== STATIC_DRAW || a.version > 0 || a.updateRanges.length || !a.array) return;
    bytes += a.array.byteLength;
  }
  if (bytes < GPU_ONLY_BYTES) return;
  for (const [name, Type, scale, lo] of PACK) {
    const a = g.attributes[name], p = a && packedAttribute(a, Type, scale, lo);
    if (!p) continue;
    g.setAttribute(name, p);
    list[list.indexOf(a)] = p;
  }
  for (const a of list) a.onUpload(dropArray);
  o.raycast = noRaycast;
}
async function drawAll(renderer, scene, camera, { shadows, sceneTarget, materials = [], pairs = [], count = false, near = null, rest = null }) {
  const stand = STAND(), slices = [], bit = 1 << WARM_LAYER, extra = new THREE.Group();
  const drawable = (m) => {
    const u = renderer.properties.get(m).uniforms;
    return !!u && Object.values(u).every((x) => x?.value !== undefined);
  };
  for (const m of materials) {
    if (drawable(m)) extra.add(...standIns(m, stand));
  }
  extra.visible = false;
  scene.add(extra);
  const fill = (list, kind) => {
    let bytes = 0, cur = null;
    for (const o of list) {
      let b = 0;
      for (const a of Object.values(o.geometry?.attributes ?? {})) b += a.array?.byteLength ?? 0;
      b += o.geometry?.index?.array.byteLength ?? 0;
      if (!cur || cur.objects.length >= (rest ? REST_OBJECTS : SLICE_OBJECTS) || (bytes + b > (rest ? REST_BYTES : SLICE_BYTES) && cur.objects.length)) {
        slices.push((cur = { kind, objects: [] }));
        bytes = 0;
      }
      cur.objects.push(o);
      bytes += b;
    }
  };
  const plain = [];
  scene.traverse((o) => {
    if (!DRAWN(o) || !o.layers.test(camera.layers) || DREW.has(o) || (near && !near(o))) return;
    if (o.parent !== extra) DREW.add(o);
    plain.push(o);
  });
  if (IOS_BOOT) for (const o of plain) {
    const g = o.geometry;
    if (!o.isMesh || !g?.attributes?.position?.array?.length) continue;
    if (!g.boundingSphere) g.computeBoundingSphere();
    if (!g.boundingBox) g.computeBoundingBox();
  }
  if (FREE_CANVASES && !rest) {
    const maps = new Set(), take = (m) => {
      for (const v of Object.values(m)) if (v?.isTexture) maps.add(v);
      for (const u of Object.values(m.uniforms || {})) if (u?.value?.isTexture) maps.add(u.value);
    };
    scene.traverse((o) => [o.material, o.customDepthMaterial, o.customDistanceMaterial].flat().forEach((m) => m && take(m)));
    for (const m of materials) take(m);
    for (const pair of pairs) take(pair[1]);
    releaseCanvases(renderer, maps);
  }
  if (rest) plain.sort((a, b) => rest.order(a) - rest.order(b));
  fill(plain, 'plain');
  for (const pair of pairs) if (drawable(pair[1])) slices.push({ kind: 'pair', objects: [pair[0]], material: pair[1] });
  const setClip = (v, on) => {
    if (sceneTarget) {
      sceneTarget.scissor.copy(v);
      sceneTarget.scissorTest = on;
    } else {
      renderer.setScissor(v);
      renderer.setScissorTest(on);
    }
  };
  const draw = (slice) => {
    const kept = slice.objects.map((o) => [o, o.material, o.count, o.geometry?.drawRange.count]);
    for (const o of slice.objects) {
      if (IOS_BOOT && slice.kind === 'plain' && o.parent !== extra) gpuOnly(o);
      o.layers.mask = bit;
      if (o.isInstancedMesh) o.count = Math.max(o.count, 1);
      if (o.geometry?.drawRange.count === 0) o.geometry.drawRange.count = Infinity;
      if (slice.kind === 'pair') o.material = slice.material;
    }
    try {
      renderer.render(scene, camera);
    } catch (e) {
      console.warn('[warm] a warm-up draw failed (' + slice.kind + '): ' + e.message);
    }
    for (const [o, material, count, range] of kept) {
      o.layers.mask = 0;
      o.material = material;
      if (o.isInstancedMesh) o.count = count;
      if (range !== undefined) o.geometry.drawRange.count = range;
    }
  };
  const began = performance.now();
  for (let k = 0; k < slices.length;) {
    if (count && IOS_BOOT) crumbNote('d' + k + '/' + slices.length + ' t' + renderer.info.memory.textures + ' g' + renderer.info.memory.geometries + ' ' + Math.round((performance.now() - began) / 1000) + 's');
    if (rest) WARM.task = true;
    const end = performance.now() + (rest ? REST_SLICE_MS : IOS_BOOT ? IOS_SLICE_MS : BOOT_SLICE_MS), state = [], lights = [], empty = [];
    scene.traverse((o) => {
      state.push([o, o.visible, o.frustumCulled, o.layers.mask]);
      if (o.isDirectionalLight) lights.push([o, o.castShadow]);
      if (o.isMesh && !o.geometry.attributes.position) {
        empty.push([o, o.geometry]);
        o.geometry = stand;
      }
      o.visible = true;
      o.frustumCulled = false;
      o.layers.mask = DRAWN(o) ? 0 : o.layers.mask | bit;
    });
    for (const [light] of lights) light.castShadow = shadows;
    const mask = camera.layers.mask, prev = renderer.getRenderTarget(), shadowsWere = renderer.shadowMap.enabled;
    const scissor = sceneTarget ? sceneTarget.scissor.clone() : renderer.getScissor(new THREE.Vector4()), test = sceneTarget ? sceneTarget.scissorTest : renderer.getScissorTest();
    camera.layers.mask = bit;
    renderer.shadowMap.enabled = shadows;
    setClip(new THREE.Vector4(0, 0, 1, 1), true);
    renderer.setRenderTarget(sceneTarget);
    do draw(rest ? { ...slices[k], objects: slices[k].objects.filter((o) => o.parent === extra || inScene(o, scene)) } : slices[k]);
    while (++k < slices.length && performance.now() < end);
    setClip(scissor, test);
    renderer.setRenderTarget(prev);
    renderer.shadowMap.enabled = shadowsWere;
    camera.layers.mask = mask;
    for (const [light, cast] of lights) light.castShadow = cast;
    for (const [o, visible, culled, layers] of state) {
      o.visible = visible;
      o.frustumCulled = culled;
      o.layers.mask = layers;
    }
    for (const [o, g] of empty) o.geometry = g;
    if (IOS_BOOT) renderer.getContext().finish();
    if (rest) rest.built((WARM.task = false));
    if (count) setPart(k / slices.length);
    if (k < slices.length) await nextTask();
  }
  scene.remove(extra);
  stand.dispose();
  pin(renderer);
}

/**
 * Keep every program built so far for the rest of the session: three.js deletes a program when the last material
 * using it is disposed, and the next object to need it (a fungi batch regrown, a peer fading in again) compiles it
 * again in play.
 */
const PINNED = new WeakSet();
function pin(renderer) {
  for (const p of renderer.info.programs) {
    if (PINNED.has(p)) continue;
    PINNED.add(p);
    p.usedTimes++;
  }
}

/**
 * The blocking warm-up before Play: the programs the scene and the activity `materials` draw with in the preset's
 * shadow state, the screen pass for every look's tone mapping, then one forced draw of
 * everything so buffers and textures are uploaded. All of it happens behind the loading screen, with or without
 * KHR_parallel_shader_compile: a browser that compiles in the background can still stall every frame while its
 * compile queue drains (Safari), so play doesn't compile. The other shadow state's variants (about 260 programs at
 * low) are left for when the Shadows setting changes. With `near` (an object filter, lazyWarm), only the scene objects
 * it passes are compiled and drawn and `materials` are left out: warmRest builds the rest after unlock.
 */
export function warmUp(renderer, scene, camera, { shadows, materials = [], pairs = [], screen = null, sceneTarget = null, near = null }) {
  const pairList = typeof pairs === 'function' ? pairs() : pairs;
  if (near) materials = [];
  const jobs = [
    precompile(renderer, scene, camera, { shadows, target: sceneTarget, materials, pairs: pairList, count: true, near }),
  ];
  if (screen) {
    const target = renderer.getRenderTarget(), tone = renderer.toneMapping;
    renderer.setRenderTarget(null);
    for (const t of screen.toneMappings) {
      renderer.toneMapping = t;
      jobs.push(renderer.compileAsync(screen.scene, screen.camera));
    }
    renderer.toneMapping = tone;
    renderer.setRenderTarget(screen.glowTarget ?? null);
    for (const pass of screen.glow ?? []) jobs.push(renderer.compileAsync(pass, screen.camera, screen.scene));
    renderer.setRenderTarget(target);
  }
  return Promise.all(jobs).then(() => {
    bootMark('link');
    return drawAll(renderer, scene, camera, { shadows, sceneTarget, materials, pairs: pairList, count: true, near });
  });
}

/**
 * A restored context (a phone back from the background) has lost every program and buffer, and the next frame would
 * build and upload them all at once: seconds of a frozen screen. Instead `warm` (the boot warm-up again) builds them in
 * slices and draws everything once more; `restoring()` is true until it settles, and the frame loop skips frames meanwhile.
 */
export function rewarmOnRestore(canvas, warm) {
  let busy = false;
  canvas.addEventListener('webglcontextrestored', () => {
    busy = true;
    DREW = new WeakSet();
    Promise.resolve().then(warm).catch((e) => console.warn('[warm] the warm-up after a context restore failed: ' + e.message)).finally(() => { busy = false; });
  });
  return () => busy;
}

/**
 * The warm-up for what joined the scene after warmUp's draw and before Play (paint tiles that landed late, the shore
 * dressing): draws, and so compiles, only the objects warmUp hasn't drawn. Await it before unlocking play.
 */
export const warmLate = (renderer, scene, camera, { shadows, sceneTarget = null, near = null }) => drawAll(renderer, scene, camera, { shadows, sceneTarget, near });

/**
 * Whether this load warms lazily: only what is near the title shot and the spawn before unlock (warmUp's `near`), the
 * rest after it (warmRest). Only where the driver links in the background (KHR_parallel_shader_compile) and never on
 * the iOS boot profile, whose browser stalls frames while its compile queue drains; LAZY_WARM in core/flags.js is the
 * switch and `?warm=all` or `?warm=lazy` override it for one load (`lazy` even without the extension, for tests).
 */
export function lazyWarm(renderer, on) {
  const q = new URLSearchParams(location.search).get('warm');
  if (q === 'all' || FREE_CANVASES) return false;
  if (q === 'lazy') return true;
  return on && !IOS_BOOT && renderer.extensions.has('KHR_parallel_shader_compile');
}

/** How far from the spawn and the title shot the lazy warm builds before unlock, in metres: past every preset's near detail ranges. */
export const WARM_NEAR = 250;

/** An object filter for warmUp's `near`: objects whose bounds come within `r` m of any of `points` (Vector3s, read when called). */
export function nearTo(points, r) {
  const sphere = new THREE.Sphere();
  return (o) => {
    const s = boundsOf(o, sphere);
    return !s || points.some((p) => s.center.distanceTo(p) - s.radius <= r);
  };
}

/** Distance from `point` to o's bounds (0 inside, Infinity when it has none), warmRest's order. */
export function distanceFrom(point) {
  const sphere = new THREE.Sphere();
  return (o) => {
    const s = Array.isArray(o) ? null : boundsOf(o, sphere);
    return s ? Math.max(0, s.center.distanceTo(point) - s.radius) : Array.isArray(o) ? 0 : Infinity;
  };
}

function boundsOf(o, sphere) {
  if (o.isInstancedMesh) {
    if (!o.boundingSphere) o.computeBoundingSphere();
    sphere.copy(o.boundingSphere);
  } else {
    const g = o.geometry;
    if (!g?.attributes?.position?.count) return null;
    if (!g.boundingSphere) g.computeBoundingSphere();
    sphere.copy(g.boundingSphere);
  }
  o.updateWorldMatrix(true, false);
  return sphere.applyMatrix4(o.matrixWorld);
}

const inScene = (o, scene) => {
  for (let p = o; p; p = p.parent) if (p === scene) return true;
  return false;
};

/** Whether warmRest has started, a task of it is running and it has finished; tools/boot-test.mjs reads it as window.ubcWarm, so links inside a task aren't counted as compiled in play. */
export const WARM = { started: false, task: false, done: false };
if (typeof window !== 'undefined') window.ubcWarm = WARM;

/**
 * The lazy warm's second half, after unlock: everything warmUp's `near` left out (the rest of the scene, nearest
 * `from` first, and the stand-ins of `materials`), compiled a few objects at a time with at most LINK_WINDOW programs
 * linking in the background, then drawn once each in small slices so their buffers and textures upload a little at a
 * time. Each task ends with `built()`, so the frame loop's shader report (core/diag.js prof.absorb) takes what it built
 * as planned rather than compiled in play. Objects that left the scene meanwhile are skipped.
 */
export async function warmRest(renderer, scene, camera, { shadows, materials = [], sceneTarget = null, from, built = () => {} }) {
  WARM.started = true;
  const rest = { order: distanceFrom(from), built };
  await precompile(renderer, scene, camera, { shadows, target: sceneTarget, materials, sliceMs: REST_SLICE_MS, serial: true, rest });
  await drawAll(renderer, scene, camera, { shadows, sceneTarget, materials, rest });
  WARM.done = true;
}
