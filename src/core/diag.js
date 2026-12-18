const MAX = 800;
const HITCH = 50;
/** Hitches kept for core/longframes.js, which matches them at its flush up to a minute later: at the 5 fps of a slow menu that's 300 frames. */
const RECENT = 600;
const SPAN = 10000;
const RING = 2400;
const short = (v) => {
  if (v instanceof Error) return (v.stack || v.name + ': ' + v.message).slice(0, 800);
  if (typeof v === 'string') return v.slice(0, 800);
  try { return JSON.stringify(v).slice(0, 400); } catch { return String(v).slice(0, 400); }
};

export const entries = [];
export const counts = { error: 0, warn: 0, hitch: 0, longtask: 0, shader: 0 };

export function note(kind, msg, data) {
  const e = { t: Math.round(performance.now()), at: Date.now(), kind, msg };
  if (data) e.data = data;
  entries.push(e);
  if (entries.length > MAX) entries.splice(0, entries.length - MAX);
  if (kind in counts) counts[kind]++;
  return e;
}

for (const level of ['warn', 'error']) {
  const orig = console[level];
  console[level] = (...args) => {
    note(level, args.map(short).join(' '));
    orig.apply(console, args);
  };
}
addEventListener('error', (e) => note('error', 'Uncaught: ' + (e.error ? short(e.error) : e.message), e.filename ? { at: e.filename.replace(location.origin, '') + ':' + e.lineno + ':' + e.colno } : undefined));
addEventListener('unhandledrejection', (e) => note('error', 'Unhandled rejection: ' + short(e.reason)));
document.addEventListener('visibilitychange', () => {
  prof.hiddenAt = performance.now();
  note('page', document.hidden ? 'hidden' : 'visible');
});
const script = (s) => {
  const file = (s.sourceURL || '').replace(location.origin, '').replace(/^\/src\//, '');
  return (s.invoker || s.invokerType).replace(location.origin + '/src/', '') + (s.sourceFunctionName ? ' ' + s.sourceFunctionName : '') + (file ? ' (' + file + ')' : '') + ' ' + Math.round(s.duration);
};
const types = globalThis.PerformanceObserver?.supportedEntryTypes || [];
if (types.includes('long-animation-frame')) {
  new PerformanceObserver((list) => {
    for (const f of list.getEntries()) {
      const top = [...f.scripts].filter((s) => s.duration >= 5).sort((a, b) => b.duration - a.duration).slice(0, 4);
      note('longtask', Math.round(f.duration) + ' ms' + (top.length ? ': ' + top.map(script).join(', ') : ' (no script)'), { start: Math.round(f.startTime), blocking: Math.round(f.blockingDuration), render: f.renderStart ? Math.round(f.startTime + f.duration - f.renderStart) : 0 });
    }
  }).observe({ type: 'long-animation-frame', buffered: true });
} else if (types.includes('longtask')) {
  new PerformanceObserver((list) => {
    for (const t of list.getEntries()) {
      note('longtask', Math.round(t.duration) + ' ms ' + t.name, { start: Math.round(t.startTime) });
    }
  }).observe({ type: 'longtask', buffered: true });
}

export const prof = {
  names: [],
  times: new Float64Array(64),
  laps: 0,
  mark: 0,
  start: 0,
  work: 0,
  programs: -1,
  shaders: 0,
  seen: new WeakSet(),
  made: [],
  ownerOf: null,
  tex: 0,
  buf: 0,
  hiddenAt: -1e9,
  recent: [],
  detail: false,
  sums: new Map(),
  frames: 0,
  span: null,
  gap: 0,
  gaps: new Float32Array(RING),
  stamps: new Float64Array(RING),
  head: 0,
  frame(now, pace = 0) {
    const gap = this.start ? now - this.start : 0;
    if (gap && now - this.hiddenAt > 1000) {
      if (gap > HITCH + pace) this.hitch(gap);
      this.gaps[this.head] = gap;
      this.stamps[this.head] = now;
      this.head = (this.head + 1) % RING;
    }
    this.gap = gap;
    this.start = this.mark = now;
    this.laps = 0;
    this.shaders = 0;
    this.made.length = 0;
    this.tex = this.buf = 0;
    this.lap('before frame');
  },
  lap(name) {
    const t = performance.now();
    if (this.laps < 64) {
      this.names[this.laps] = name;
      this.times[this.laps++] = t - this.mark;
    }
    this.mark = t;
  },
  /** Takes list's programs as built outside play (the boot's last warm and draw before unlock, the warm-up after a context restore), so no frame reports them. */
  absorb(list) {
    for (const p of list) this.seen.add(p);
  },
  /** list: the renderer's programs (renderer.info.programs); the ones it hasn't seen are this frame's compiles. */
  end(list = []) {
    this.work = performance.now() - this.start;
    const programs = list.length;
    for (const p of list) {
      if (this.seen.has(p)) continue;
      this.seen.add(p);
      if (this.programs >= 0) this.made.push(programName(p) + (this.ownerOf ? '@' + this.ownerOf(p) + keyDiff(p, list) : ''));
    }
    if (this.programs >= 0 && this.made.length) {
      this.shaders = this.made.length;
      note('shader', '+' + this.shaders + ' program' + (this.shaders > 1 ? 's' : '') + ' compiled (' + programs + ' total): ' + this.made.join(', '), { frame: Math.round(this.work) });
      if (this.ownerOf) console.warn('[shader] compiled in play: ' + this.made.join(', '));
    }
    this.programs = programs;
    const w = this.span;
    if (w) {
      w.frames++;
      w.worst = Math.max(w.worst, this.gap);
      w.work += this.work;
      for (let i = 0; i < this.laps; i++) w.laps.set(this.names[i], (w.laps.get(this.names[i]) || 0) + this.times[i]);
      w.shaders += this.made.length;
      if (w.made.length < 4) w.made.push(...this.made.slice(0, 4 - w.made.length));
      w.tex += this.tex;
      w.buf += this.buf;
    }
    if (!this.detail) return;
    this.frames++;
    for (let i = 0; i < this.laps; i++) this.sums.set(this.names[i], (this.sums.get(this.names[i]) || 0) + this.times[i]);
  },
  hitch(gap) {
    const top = [];
    for (let i = 0; i < this.laps; i++) if (this.times[i] >= 2) top.push([this.names[i], Math.round(this.times[i] * 10) / 10]);
    top.sort((a, b) => b[1] - a[1]);
    const work = Math.round(this.work);
    const data = { gap: Math.round(gap), work, outside: Math.max(0, Math.round(gap - this.work)), top: top.slice(0, 6) };
    if (this.shaders) data.shaders = this.shaders;
    if (this.made.length) data.made = this.made.slice(0, 4);
    if (this.tex || this.buf) data.upload = { tex: this.tex, buf: this.buf };
    this.recent.push({ at: this.start, ...data });
    if (this.recent.length > RECENT) this.recent.shift();
    const why = top.length ? top.slice(0, 3).map(([n, ms]) => n + ' ' + ms).join(', ') : 'frame ' + work + ' ms';
    note('hitch', Math.round(gap) + ' ms frame: ' + why + (data.shaders ? ', +' + data.shaders + ' shaders' : '') + (data.outside > work ? ', ' + data.outside + ' ms outside the frame (GPU, GC or browser)' : ''), data);
  },
  /** The breakdown of the hitch whose frame started within [t0, t1] (performance.now ms), or null. */
  hitchIn(t0, t1) {
    for (let i = this.recent.length - 1; i >= 0; i--) if (this.recent[i].at >= t0 - 8 && this.recent[i].at <= t1 + 8) return this.recent[i];
    return null;
  },
  /** The frames since the last call (count, worst gap, summed work, laps, compiles and uploads), then starts a new span. */
  takeSpan() {
    const w = this.span;
    this.span = { at: performance.now(), frames: 0, worst: 0, work: 0, laps: new Map(), shaders: 0, made: [], tex: 0, buf: 0 };
    return w;
  },
  takeSums() {
    const n = Math.max(1, this.frames);
    const out = [...this.sums].map(([k, v]) => [k, v / n]).sort((a, b) => b[1] - a[1]);
    this.sums.clear();
    this.frames = 0;
    return out;
  },
  window(span = SPAN) {
    const now = performance.now();
    const out = [];
    for (let i = 1; i <= RING; i++) {
      const j = (this.head - i + RING) % RING;
      if (!this.stamps[j] || now - this.stamps[j] > span) break;
      out.push(this.gaps[j]);
    }
    return out.reverse();
  },
  stats(span = SPAN) {
    const w = this.window(span);
    if (!w.length) return { fps: 0, p50: 0, p95: 0, max: 0, hitches: 0, n: 0 };
    const s = Float32Array.from(w).sort();
    const at = (q) => s[Math.min(s.length - 1, Math.floor(q * s.length))];
    const total = w.reduce((a, b) => a + b, 0);
    return { fps: (w.length * 1000) / total, p50: at(0.5), p95: at(0.95), max: s[s.length - 1], hitches: w.filter((g) => g > HITCH).length, n: w.length };
  },
};
prof.HITCH = HITCH;

/** A program as its material type and name and a short hash of its cache key, so a report can be matched to a warm-up list. */
/**
 * (program) => where it's drawn: the first object in `scene` whose material (or custom depth material) uses it, as up to
 * three named ancestors and the material's name (an unnamed ShaderMaterial's first uniforms), else '?'. Walks the scene, so prof only asks it after play is ready,
 * when a compile is already a bug (main.js sets prof.ownerOf).
 */
export function programOwner(renderer, scene) {
  return (p) => {
    let hit = null;
    scene.traverse((o) => {
      if (hit || !o.material) return;
      for (const m of [o.material, o.customDepthMaterial, o.customDistanceMaterial].flat()) if (m && renderer.properties.get(m).currentProgram === p) hit = [o, m];
    });
    if (!hit) return '?';
    const names = [];
    for (let o = hit[0]; o && names.length < 3; o = o.parent) if (o.name) names.unshift(o.name);
    const m = hit[1], label = m.name || (m.isShaderMaterial ? Object.keys(m.uniforms).slice(0, 3).join('.') : '');
    return ((names.join('/') || hit[0].type) + (label ? ':' + label : '')).replace(/[^\w./:-]/g, '').slice(0, 48);
  };
}

/**
 * How program p's cache key differs from the closest key of a program of the same type in list, as {i:old>new,...}
 * (the indexes into three's comma-separated key), to name the variant a compile in play added.
 */
export function keyDiff(p, list) {
  const mine = (p.cacheKey || '').split(','), clean = (s) => (s || '').replace(/[^\w.-]/g, '').slice(0, 8);
  let best = null;
  for (const q of list) {
    if (q === p || q.name !== p.name || !q.cacheKey) continue;
    const theirs = q.cacheKey.split(','), diff = [];
    for (let i = 0; i < Math.max(mine.length, theirs.length); i++) if (mine[i] !== theirs[i]) diff.push(i + ':' + clean(theirs[i]) + '>' + clean(mine[i]));
    if (!best || diff.length < best.length) best = diff;
  }
  return best ? '{' + best.slice(0, 4).join(',') + (best.length > 4 ? ',+' + (best.length - 4) : '') + '}' : '';
}

export function programName(p) {
  let h = 0x811c9dc5;
  const key = p.cacheKey || '';
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 0x01000193);
  return ((p.type || '?') + (p.name ? ':' + p.name : '')).replace(/[^\w.:-]/g, '').slice(0, 40) + '#' + (h >>> 0).toString(36).slice(0, 5);
}

const BPP = 4;
const pixels = (src) => (src?.videoWidth || src?.naturalWidth || src?.displayWidth || src?.width || 0) * (src?.videoHeight || src?.naturalHeight || src?.displayHeight || src?.height || 0);
const view = (a) => a.find((x) => ArrayBuffer.isView(x))?.byteLength ?? 0;

/** Counts the bytes each frame uploads to the GPU (textures and buffers) into prof.tex and prof.buf. */
export function countUploads(gl) {
  const wrap = (name, bytes, key) => {
    const orig = gl[name];
    if (orig) gl[name] = function (...a) { prof[key] += bytes(a); return orig.apply(gl, a); };
  };
  wrap('texImage2D', (a) => (typeof a[3] === 'number' && a.length >= 8 ? a[3] * a[4] * BPP : pixels(a[a.length - 1]) * BPP), 'tex');
  wrap('texSubImage2D', (a) => (typeof a[4] === 'number' && a.length >= 9 ? a[4] * a[5] * BPP : pixels(a[a.length - 1]) * BPP), 'tex');
  wrap('texImage3D', (a) => a[3] * a[4] * a[5] * BPP, 'tex');
  wrap('texSubImage3D', (a) => a[5] * a[6] * a[7] * BPP, 'tex');
  for (const name of ['compressedTexImage2D', 'compressedTexSubImage2D', 'compressedTexImage3D', 'compressedTexSubImage3D']) wrap(name, view, 'tex');
  wrap('bufferData', (a) => (typeof a[1] === 'number' ? a[1] : a[1]?.byteLength || 0), 'buf');
  wrap('bufferSubData', (a) => a[2]?.byteLength || 0, 'buf');
}

let sampler = null;
export function sampleEvery(ms, fn) {
  sampler = fn;
  setInterval(() => { if (!document.hidden) note('perf', 'sample', fn()); }, ms);
}

export function gpuName(gl) {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  } catch {
    return 'unknown';
  }
}

/**
 * The GPU as a coarse family for telemetry, with no driver or device ids: the vendor and model words of the renderer
 * string and the ANGLE backend, e.g. 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x00002504) Direct3D11 vs_5_0 ps_5_0,
 * D3D11)' -> 'NVIDIA GeForce RTX 3060 D3D11'.
 */
export function gpuFamily(name) {
  const backend = (name.match(/\b(D3D11|D3D9|OpenGL|Vulkan|Metal)\b/i) || [])[1] || '';
  const body = name.replace(/^ANGLE \([^,]*,\s*/, '').replace(/ANGLE Metal Renderer:\s*/i, '').replace(/,.*$/, '')
    .replace(/\(0x[0-9a-f]+\)|\((TM|R)\)|\b(vs|ps)_\d_\d\b|\b(Direct3D\d+|D3D\d+|OpenGL( ES)?|Vulkan|Metal)\b|\b\d+(\.\d+)+\b/gi, ' ');
  return (body.replace(/[^\w .+-]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 48) + ' ' + backend).trim() || 'unknown';
}

export function heap() {
  const m = performance.memory;
  return m ? { used: Math.round(m.usedJSHeapSize / 1048576), limit: Math.round(m.jsHeapSizeLimit / 1048576) } : null;
}

export function report(system) {
  return { kind: 'ubcsim-log', time: new Date().toISOString(), uptime: Math.round(performance.now() / 1000), system, counts: { ...counts }, now: sampler?.(), entries };
}

export function summary(system) {
  const s = prof.stats(60000);
  const r = (v) => Math.round(v * 10) / 10;
  const lines = [
    'UBC Sim ' + (system.version || '?') + ' · ' + new Date().toISOString(),
    system.gpu + ' · ' + system.screen + ' · ' + system.browser,
    'Last minute: ' + r(s.fps) + ' fps, frame p50 ' + r(s.p50) + ' / p95 ' + r(s.p95) + ' / max ' + r(s.max) + ' ms, ' + s.hitches + ' hitches over ' + HITCH + ' ms',
    'Since load: ' + counts.hitch + ' hitches, ' + counts.longtask + ' long tasks, ' + counts.shader + ' shader compiles, ' + counts.error + ' errors, ' + counts.warn + ' warnings',
  ];
  const worst = entries.filter((e) => e.kind === 'hitch').sort((a, b) => b.data.gap - a.data.gap).slice(0, 3);
  if (worst.length) lines.push('Worst hitches:', ...worst.map((e) => '  ' + Math.round(e.t / 1000) + 's ' + e.msg));
  const errs = entries.filter((e) => e.kind === 'error').slice(-3);
  if (errs.length) lines.push('Last errors:', ...errs.map((e) => '  ' + e.msg.split('\n')[0]));
  return lines.join('\n');
}

export function download(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
