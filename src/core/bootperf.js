import { QUALITY } from './quality.js';
import { markStage } from './bootclock.js';
import { crumbStep } from './bootcrumb.js';

const MODE = new URLSearchParams(location.search).get('perf');
const BOOT_PERF = MODE === 'boot' || MODE === 'bench';
if (BOOT_PERF) performance.setResourceTimingBufferSize?.(2000);

const marks = [];
const ranges = new WeakMap();
const gpu = { buffers: new Map(), textures: new Map(), renderbuffers: new Map(), dims: new Map() };
let last = 0;
const MB = (b) => Math.round(b / 1048576 * 10) / 10;
const usedHeap = () => performance.memory?.usedJSHeapSize ?? null;

export function bootMark(name, group) {
  crumbStep(name);
  const at = performance.now();
  markStage(name, at);
  if (!BOOT_PERF) return;
  const m = { name, ms: at - last, at, heap: usedHeap() };
  if (group) {
    const from = ranges.get(group) ?? 0;
    m.group = group;
    m.kids = [from, group.children.length];
    ranges.set(group, group.children.length);
  }
  marks.push(m);
  last = at;
}

/** Lets the browser paint and handle input between boot steps: the step after this runs as a new task. */
export function breathe() {
  if (globalThis.scheduler?.yield) return globalThis.scheduler.yield();
  return new Promise((r) => {
    const c = new MessageChannel();
    c.port1.onmessage = () => { c.port1.close(); r(); };
    c.port2.postMessage(0);
  });
}

/** bootMark, then breathe. */
export function bootStep(name, group) {
  bootMark(name, group);
  return breathe();
}

export function bootFrame(name) {
  requestAnimationFrame(() => {
    const at = performance.now();
    markStage(name, at);
    if (BOOT_PERF) marks.push({ name, at, event: true });
  });
}

const BPP = { 0x8058: 4, 0x8c43: 4, 0x881a: 8, 0x8814: 16, 0x8229: 1, 0x822b: 2, 0x822d: 2, 0x822e: 4, 0x8230: 8, 0x88f0: 4, 0x81a6: 4, 0x8cac: 4, 0x8cad: 8, 0x8d48: 1, 0x81a5: 2, 0x1908: 4, 0x1907: 4, 0x1909: 1, 0x190a: 2 };

export function bootGL(renderer) {
  if (!BOOT_PERF) return;
  const gl = renderer.getContext();
  const bound = { 0x8892: 0x8894, 0x8893: 0x8895, 0x8a11: 0x8a28, 0x8f36: 0x8f36, 0x8f37: 0x8f37, 0x88eb: 0x88ed, 0x88ec: 0x88ef, 0x8c8e: 0x8c8f };
  const texBound = { 0x0de1: 0x8069, 0x8513: 0x8514, 0x806f: 0x806a, 0x8c1a: 0x8c1d };
  const wrap = (name, fn) => {
    const orig = gl[name];
    if (orig) gl[name] = function (...a) { fn(...a); return orig.apply(gl, a); };
  };
  wrap('bufferData', (target, data, _usage, offset = 0, length = 0) => {
    const buf = bound[target] && gl.getParameter(bound[target]);
    if (buf) gpu.buffers.set(buf, typeof data === 'number' ? data : length || (data?.byteLength ?? 0) - offset * (data?.BYTES_PER_ELEMENT ?? 1));
  });
  wrap('deleteBuffer', (buf) => gpu.buffers.delete(buf));
  const face = (target) => (target >= 0x8515 && target <= 0x851a ? 0x8513 : target);
  const texture = (target, level, bytes, dims) => {
    const t = texBound[face(target)] && gl.getParameter(texBound[face(target)]);
    if (!t) return;
    if (dims && (level === 0 || level === 's')) gpu.dims.set(t, dims);
    const levels = gpu.textures.get(t) || new Map();
    levels.set(target + ':' + level, bytes);
    gpu.textures.set(t, levels);
  };
  wrap('texImage2D', (target, level, internal, ...a) => {
    if (typeof a[0] === 'number' && a.length >= 5) texture(target, level, a[0] * a[1] * (BPP[internal] ?? 4), a[0] + 'x' + a[1]);
    else {
      const src = a[a.length - 1];
      const w = src?.videoWidth || src?.naturalWidth || src?.displayWidth || src?.width || 0, h = src?.videoHeight || src?.naturalHeight || src?.displayHeight || src?.height || 0;
      texture(target, level, w * h * (BPP[internal] ?? 4), w + 'x' + h);
    }
  });
  wrap('texImage3D', (target, level, internal, w, h, d) => texture(target, level, w * h * d * (BPP[internal] ?? 4), w + 'x' + h + 'x' + d));
  wrap('texStorage2D', (target, levels, internal, w, h) => {
    let bytes = 0;
    for (let i = 0; i < levels; i++) bytes += Math.max(1, w >> i) * Math.max(1, h >> i) * (BPP[internal] ?? 4);
    texture(target === 0x8513 ? 0x8513 : target, 's', bytes * (target === 0x8513 ? 6 : 1), w + 'x' + h + (levels > 1 ? ' mips' : ''));
  });
  wrap('texStorage3D', (target, levels, internal, w, h, d) => texture(target, 's', w * h * d * (BPP[internal] ?? 4) * (levels > 1 ? 1.33 : 1), w + 'x' + h + 'x' + d));
  wrap('generateMipmap', (target) => {
    const t = gl.getParameter(texBound[target]), levels = t && gpu.textures.get(t);
    if (levels?.has(target + ':0')) levels.set(target + ':mips', levels.get(target + ':0') / 3);
  });
  wrap('deleteTexture', (t) => { gpu.textures.delete(t); gpu.dims.delete(t); });
  const storage = (samples, internal, w, h) => {
    const rb = gl.getParameter(gl.RENDERBUFFER_BINDING);
    if (rb) gpu.renderbuffers.set(rb, w * h * (BPP[internal] ?? 4) * Math.max(1, samples));
  };
  wrap('renderbufferStorage', (_t, internal, w, h) => storage(1, internal, w, h));
  wrap('renderbufferStorageMultisample', (_t, samples, internal, w, h) => storage(samples, internal, w, h));
  wrap('deleteRenderbuffer', (rb) => gpu.renderbuffers.delete(rb));
}

function gpuBytes() {
  const sum = (m) => [...m.values()].reduce((a, v) => a + (v instanceof Map ? [...v.values()].reduce((x, y) => x + y, 0) : v), 0);
  const total = (v) => [...v.values()].reduce((x, y) => x + y, 0);
  const top = [...gpu.textures].map(([t, v]) => [gpu.dims.get(t) || '?', MB(total(v))]).sort((a, b) => b[1] - a[1]).slice(0, 12);
  return { buffers: MB(sum(gpu.buffers)), textures: MB(sum(gpu.textures)), renderTargets: MB(sum(gpu.renderbuffers)), count: { buffers: gpu.buffers.size, textures: gpu.textures.size }, topTextures: top };
}

function geometryStats(objects) {
  const arrays = new Set(), geos = new Set();
  let tris = 0, instances = 0, meshes = 0;
  for (const root of objects) root.traverse((o) => {
    if (!o.geometry) return;
    meshes++;
    const g = o.geometry, count = o.isInstancedMesh ? o.count : 1;
    for (const a of [...Object.values(g.attributes), g.index, o.instanceMatrix, o.instanceColor]) if (a) arrays.add(a.array ?? a.data?.array);
    if (o.isInstancedMesh) instances += o.count;
    if (!o.isMesh || geos.has(g.id + ':' + g.drawRange.start)) return;
    geos.add(g.id + ':' + g.drawRange.start);
    const n = g.index ? g.index.count : g.attributes.position?.count ?? 0;
    tris += Math.floor(Math.min(n, g.drawRange.count) / 3) * count;
  });
  let bytes = 0;
  for (const a of arrays) bytes += a?.byteLength ?? 0;
  return { meshes, instances, tris, mb: MB(bytes) };
}

function categorize(scene, worldGroup) {
  const cat = new Map();
  const builders = marks.filter((m) => m.group === worldGroup);
  worldGroup.children.forEach((c, i) => {
    const m = builders.find((b) => i >= b.kids[0] && i < b.kids[1]);
    c.traverse((o) => cat.set(o, m ? m.name : 'world (late)'));
  });
  for (const top of scene.children) if (top !== worldGroup) top.traverse((o) => cat.set(o, 'scene: ' + (top.name || top.type)));
  return cat;
}

function deviceInfo(renderer) {
  const gl = renderer.getContext();
  let name = 'unknown';
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    name = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  } catch {}
  return {
    gpu: name, ua: navigator.userAgent, cores: navigator.hardwareConcurrency, memory: navigator.deviceMemory ?? null,
    dpr: devicePixelRatio, viewport: innerWidth + 'x' + innerHeight, buffer: gl.drawingBufferWidth + 'x' + gl.drawingBufferHeight,
    timer: !!gl.getExtension('EXT_disjoint_timer_query_webgl2'), tier: QUALITY.tier,
  };
}

function bootReport({ renderer, scene, world }) {
  const paint = Object.fromEntries(performance.getEntriesByType('paint').map((e) => [e.name, Math.round(e.startTime)]));
  const nav = performance.getEntriesByType('navigation')[0];
  const res = performance.getEntriesByType('resource').filter((r) => /\/data\//.test(r.name)).map((r) => ({ file: r.name.split('/').pop().split('?')[0], kb: Math.round((r.encodedBodySize || r.transferSize) / 1024), ms: Math.round(r.duration) }));
  const heapAt = (i) => (marks[i].heap != null && i > 0 && marks[i - 1].heap != null ? MB(marks[i].heap - marks[i - 1].heap) : null);
  const steps = marks.filter((m) => !m.event).map((m) => {
    const i = marks.indexOf(m);
    const row = { name: m.name, ms: Math.round(m.ms), at: Math.round(m.at), heapMB: heapAt(i) };
    if (m.group) Object.assign(row, geometryStats(m.group.children.slice(m.kids[0], m.kids[1])));
    return row;
  });
  const events = Object.fromEntries(marks.filter((m) => m.event).map((m) => [m.name, Math.round(m.at)]));
  const info = renderer.info;
  return {
    device: deviceInfo(renderer),
    paint: { fcp: paint['first-contentful-paint'] ?? null, fp: paint['first-paint'] ?? null, domContentLoaded: nav ? Math.round(nav.domContentLoadedEventEnd) : null, ...events, interactive: Math.round(marks.at(-1)?.at ?? 0) },
    data: res,
    steps,
    heapMB: performance.memory ? { used: MB(performance.memory.usedJSHeapSize), total: MB(performance.memory.totalJSHeapSize) } : null,
    gpuMB: gpuBytes(),
    scene: { ...geometryStats([scene]), geometries: info.memory.geometries, textures: info.memory.textures, programs: info.programs?.length ?? 0 },
  };
}

const VANTAGES = [
  { name: 'Main Mall (street)', at: [-602, -470], eye: [-602, 1.7, -462], look: [-868, 1.7, -976] },
  { name: 'Aerial over campus', at: [-560, -300], eye: [-420, 320, 420], look: [-700, 0, -900] },
  { name: 'Pacific Spirit (forest)', at: [865, 7], eye: [865, 1.7, 7], look: [1400, 1.7, 7] },
  { name: 'Wesbrook (residential)', at: [846, 648], eye: [846, 1.7, 648], look: [500, 1.7, 648] },
];

const quantile = (list, q) => {
  if (!list.length) return null;
  const s = Float64Array.from(list).sort();
  return Math.round(s[Math.min(s.length - 1, Math.floor(q * s.length))] * 10) / 10;
};

function measure({ renderer, scene, camera, quality, heightAt }, v, settleMs, sampleMs) {
  const gl = renderer.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const eye = [v.eye[0], v.eye[1] + heightAt(v.eye[0], v.eye[2]), v.eye[2]], look = [v.look[0], v.look[1] + heightAt(v.look[0], v.look[2]), v.look[2]];
  const begin = quality.begin, beforeRender = quality.beforeRender, end = quality.end;
  const cpu = [], gpuMs = [], gaps = [], pending = [];
  let t0 = 0, sampling = false, prevStamp = 0, query = null;
  quality.beforeRender = function () {
    camera.position.set(...eye);
    camera.lookAt(...look);
    camera.updateMatrixWorld();
    return beforeRender.call(this);
  };
  quality.begin = function (now) {
    if (sampling && prevStamp) gaps.push(now - prevStamp);
    prevStamp = now;
    t0 = performance.now();
    if (ext && sampling && !query) {
      query = gl.createQuery();
      gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
    }
    return begin.call(this, now);
  };
  quality.end = function () {
    const r = end.call(this);
    if (sampling) cpu.push(performance.now() - t0);
    if (query) {
      gl.endQuery(ext.TIME_ELAPSED_EXT);
      pending.push(query);
      query = null;
    }
    while (pending.length && gl.getQueryParameter(pending[0], gl.QUERY_RESULT_AVAILABLE)) {
      const q = pending.shift();
      if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) gpuMs.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6);
      gl.deleteQuery(q);
    }
    return r;
  };
  const restore = () => Object.assign(quality, { begin, beforeRender, end });
  return new Promise((done) => {
    setTimeout(() => { sampling = true; }, settleMs);
    setTimeout(() => {
      sampling = false;
      const out = {
        name: v.name, frames: gaps.length,
        fps: gaps.length ? Math.round(1000 * gaps.length / gaps.reduce((a, b) => a + b, 0) * 10) / 10 : 0,
        frameMs: { p50: quantile(gaps, 0.5), p95: quantile(gaps, 0.95) },
        cpuMs: { p50: quantile(cpu, 0.5), p95: quantile(cpu, 0.95) },
        gpuMs: ext ? { p50: quantile(gpuMs, 0.5), p95: quantile(gpuMs, 0.95), n: gpuMs.length } : null,
        scale: quality.scale,
      };
      tally(scene, camera, quality, eye, look, beforeRender, renderer).then((counts) => {
        restore();
        done(Object.assign(out, counts));
      });
    }, settleMs + sampleMs);
  });
}

function tally(scene, camera, quality, eye, look, beforeRender, renderer) {
  const cat = categorize(scene, tally.world);
  const main = new Map(), shadow = new Map();
  let counting = false;
  const add = (map, o, g, part) => {
    if (!counting) return;
    const c = cat.get(o) || 'other', row = map.get(c) || { calls: 0, tris: 0 };
    const n = Math.min(g.index ? g.index.count : g.attributes.position?.count ?? 0, g.drawRange.count, part ? part.count : Infinity);
    row.calls++;
    if (o.isMesh) row.tris += Math.floor(n / 3) * (o.isInstancedMesh ? o.count : g.isInstancedBufferGeometry ? g.instanceCount : 1);
    map.set(c, row);
  };
  const saved = [];
  scene.traverse((o) => {
    if (!o.geometry) return;
    const r = o.onBeforeRender, s = o.onBeforeShadow;
    saved.push([o, r, s, Object.hasOwn(o, 'onBeforeRender'), Object.hasOwn(o, 'onBeforeShadow')]);
    o.onBeforeRender = function (rd, sc, cam, g, m, part) { add(main, o, g, part); return r.call(this, rd, sc, cam, g, m, part); };
    o.onBeforeShadow = function (rd, ob, cam, sh, g, m, part) { add(shadow, o, g, part); return s?.call(this, rd, ob, cam, sh, g, m, part); };
  });
  return new Promise((done) => {
    let frames = 0;
    quality.beforeRender = function () {
      camera.position.set(...eye);
      camera.lookAt(...look);
      camera.updateMatrixWorld();
      counting = ++frames === 2;
      return beforeRender.call(this);
    };
    const check = () => {
      if (frames < 3) return requestAnimationFrame(check);
      for (const [o, r, s, ownR, ownS] of saved) {
        if (ownR) o.onBeforeRender = r; else delete o.onBeforeRender;
        if (ownS) o.onBeforeShadow = s; else delete o.onBeforeShadow;
      }
      const rows = [...main].map(([c, v]) => ({ cat: c, calls: v.calls, tris: v.tris, shadowCalls: shadow.get(c)?.calls ?? 0 }));
      for (const [c, v] of shadow) if (!main.has(c)) rows.push({ cat: c, calls: 0, tris: 0, shadowCalls: v.calls });
      rows.sort((a, b) => b.tris - a.tris);
      done({ calls: renderer.info.render.calls, tris: renderer.info.render.triangles, byCategory: rows });
    };
    requestAnimationFrame(check);
  });
}

function show(text) {
  let el = document.getElementById('perf-boot');
  if (!el) {
    el = Object.assign(document.createElement('pre'), { id: 'perf-boot' });
    el.style.cssText = 'position:fixed;left:0;top:0;z-index:2147483647;margin:0;padding:6px 8px;max-width:100vw;max-height:100vh;overflow:auto;background:rgba(0,0,0,.78);color:#e8ffe0;font:10px/1.3 ui-monospace,monospace;white-space:pre;pointer-events:auto';
    document.body.append(el);
  }
  el.textContent = text;
}

function summarize(r) {
  const p = r.paint, lines = [
    r.device.tier + ' · ' + r.device.gpu + ' · ' + r.device.buffer + ' @' + r.device.dpr + ' · ' + r.device.cores + ' cores' + (r.device.memory ? ' · ' + r.device.memory + ' GB' : ''),
    'FCP ' + p.fcp + ' ms · first 3D frame ' + (p['first frame'] ?? '?') + ' ms · interactive ' + p.interactive + ' ms',
    'heap ' + (r.heapMB ? r.heapMB.used + ' MB' : 'n/a') + ' · GPU buffers ' + r.gpuMB.buffers + ' MB, textures ' + r.gpuMB.textures + ' MB, targets ' + r.gpuMB.renderTargets + ' MB',
    'step               ms    heap   meshes   tris     MB',
    ...r.steps.map((s) => s.name.padEnd(16) + String(s.ms).padStart(6) + String(s.heapMB ?? '').padStart(8) + (s.mb != null ? String(s.meshes).padStart(8) + String(s.tris).padStart(9) + String(s.mb).padStart(7) : '')),
  ];
  for (const v of r.vantages || []) {
    lines.push('', v.name + ': ' + v.fps + ' fps, frame ' + v.frameMs.p50 + '/' + v.frameMs.p95 + ', cpu ' + v.cpuMs.p50 + '/' + v.cpuMs.p95 + ', gpu ' + (v.gpuMs ? v.gpuMs.p50 + '/' + v.gpuMs.p95 : 'n/a') + ' ms · ' + v.calls + ' calls ' + Math.round(v.tris / 1000) + 'k tris');
    for (const c of v.byCategory.slice(0, 8)) lines.push('  ' + c.cat.padEnd(22) + String(c.calls).padStart(5) + String(Math.round(c.tris / 1000) + 'k').padStart(7) + String(c.shadowCalls).padStart(5));
  }
  return lines.join('\n');
}

export async function bootFinish(ctx) {
  if (!BOOT_PERF) return null;
  if (window.ubcPerf) Object.assign(window.ubcPerf, { gpuBytes, live: ctx });
  const report = bootReport(ctx);
  if (window.ubcPerf) window.ubcPerf.boot = report;
  show(summarize(report));
  console.info('[perf] boot', JSON.stringify(report));
  const list = MODE === 'bench' && VANTAGES;
  if (!list) {
    dispatchEvent(new CustomEvent('ubc-perf', { detail: report }));
    return report;
  }
  ctx.start();
  ctx.quality.setMode(100);
  tally.world = ctx.world.group;
  report.vantages = [];
  for (const v of list) {
    ctx.teleport(v.at[0], v.at[1]);
    report.vantages.push(await measure(ctx, v, 5000, 5000));
    show(summarize(report));
  }
  report.after = { heapMB: performance.memory ? MB(performance.memory.usedJSHeapSize) : null, gpuMB: gpuBytes() };
  console.info('[perf] bench', JSON.stringify(report));
  dispatchEvent(new CustomEvent('ubc-perf', { detail: report }));
  return report;
}
