// Long-frame telemetry: every session (SAMPLE) reports frames of 200 ms or more to /api/perf (server/perf.js),
// with the script and function the browser blames (long-animation-frame where supported, else only the frame time;
// an anonymous function as `@` and its character offset), what the player was doing, the build and the quality tier.
// Batched, at most a few posts a session, and never from localhost. laps also carries the frame's script time (js),
// style and layout (sl) and the JS heap, to tell a frame that ran long from one that waited outside script (GC, the GPU).
import { build } from './version.js';

const SAMPLE = 1, MIN_MS = 200, BATCH = 20, FLUSH_MS = 60000, MAX_POSTS = 6, JANK_FPS = 20, RETURN_MS = 3000;
/** A long frame's gpu is the longest GPU time of the game frames drawn from GPU_BEFORE ms before it to its end: a stall
 * waiting on the GPU follows the frames that queued the work. */
const GPU_BEFORE = 1000;

/**
 * state(): the player's state tags (walk, still, drive, ride, interior, ui, menu, load while the loader is up; 'return' is added here); tier(): the quality tier; dev: 'desktop'
 * or 'touch'; hitch(t0, t1): the game frame's own breakdown of a long frame in that span ({ work, outside, top: [[lap, ms]],
 * shaders, made: [program names], upload: { tex, buf } bytes }, core/diag.js prof.hitchIn), or null; gpu: the GPU family
 * (core/diag.js gpuFamily); gpuMs(t0, t1): the longest GPU time of the game frames started in that span, or -1
 * (core/gputime.js); par: whether the driver compiles shaders in parallel (KHR_parallel_shader_compile).
 * span(): the game frames since the last call (core/diag.js prof.takeSpan), or null while the loop is held to a
 * background pace. A run of seconds in play under JANK_FPS game frames each is reported as one entry (script 'jank',
 * fn its frame rate, block its worst frame, laps and gl summed over the run), so sustained low frame rates made of
 * frames under MIN_MS show up too. A lost WebGL context on canvas is reported at once as script 'gl-lost', its ms the
 * time since the last game frame started (lastFrame()), so a GPU hang that ends in a reset shows up.
 */
export function watchLongFrames({ state, tier, dev, hitch = () => null, span = () => null, gpuMs = () => -1, canvas = null, lastFrame = () => 0, gpu = '', par = false, sample = SAMPLE }) {
  if (/^(localhost|127\.|\[?::1)/.test(location.hostname) || Math.random() >= sample) return;
  const queue = [], t0 = performance.now();
  let posts = 0, hiddenAt = -Infinity, shownAt = -Infinity, away = 0;
  document.addEventListener('visibilitychange', () => {
    const now = performance.now();
    if (document.hidden) hiddenAt = now;
    else {
      shownAt = now;
      away = now - hiddenAt;
    }
  });
  /** Frames that began while hidden are dropped; the first RETURN_MS after coming back are tagged 'return' with the time away. */
  const back = (start) => start - shownAt < RETURN_MS;
  const tags = (start) => (back(start) ? [...state(), 'return'] : state());
  const add = (ms, block, s, start, own = '') => {
    if (document.hidden || start < shownAt || posts >= MAX_POSTS) return;
    const heap = performance.memory?.usedJSHeapSize;
    queue.push({ start, own: own + (heap ? ' heap ' + Math.round(heap / 1048576) + 'MB' : '') + (back(start) ? ' away ' + Math.round(away / 1000) + 's' : ''), ms: Math.round(ms), block: Math.round(block), script: (s?.sourceURL || '').split('/').pop().split('?')[0].slice(0, 80), fn: (s?.sourceFunctionName || (s?.sourceCharPosition >= 0 ? '@' + s.sourceCharPosition : '')).slice(0, 80), inv: (s?.invoker || s?.invokerType || '').slice(0, 80), state: tags(start), t: Math.round((start - t0) / 1000) });
    if (queue.length === BATCH) setTimeout(flush, 1000);
  };
  const laps = (f) => {
    if (f.script === 'jank' || f.script === 'gl-lost') return delete f.start;
    const h = hitch(f.start, f.start + f.ms), top = h?.top?.slice(0, 3) || [], g = gpuMs(f.start - GPU_BEFORE, f.start + f.ms);
    const own = ((g >= 0 ? 'gpu ' + Math.round(g) + ' ' : '') + f.own).trim();
    delete f.start;
    delete f.own;
    if (!h) {
      if (own) f.laps = own.slice(0, 80);
      return;
    }
    f.lap = top[0]?.[0] || '';
    f.gl = ((h.made?.length ? h.made.join(' ') + ' ' : '') + (h.upload ? 'tex ' + mb(h.upload.tex) + ' buf ' + mb(h.upload.buf) : '')).trim().slice(0, 160);
    f.laps = ('work ' + h.work + ' out ' + h.outside + (own ? ' ' + own : '') + (top.length ? ': ' + top.map(([n, v]) => n + ' ' + Math.round(v)).join(', ') : '') + (h.shaders ? ' +' + h.shaders + ' programs' : '')).slice(0, 80);
  };
  const flush = () => {
    if (!queue.length || posts >= MAX_POSTS) return;
    posts++;
    for (const f of queue) laps(f);
    const body = JSON.stringify({ sha: build.sha || 'dev', tier: tier(), dev, gpu, par, frames: queue.splice(0, BATCH) });
    if (!navigator.sendBeacon?.('/api/perf', new Blob([body], { type: 'application/json' }))) fetch('/api/perf', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {});
  };
  if (PerformanceObserver.supportedEntryTypes?.includes('long-animation-frame')) {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        if (e.duration < MIN_MS) continue;
        const [top, next] = [...e.scripts].sort((a, b) => b.duration - a.duration);
        const js = e.scripts.reduce((t, s) => t + s.duration, 0), sl = e.styleAndLayoutStart ? e.startTime + e.duration - e.styleAndLayoutStart : 0;
        const also = next?.duration >= 100 ? ' and ' + (next.sourceFunctionName || next.invoker || '?').replace(/[^\w.:$@]/g, '').slice(0, 16) + ' ' + Math.round(next.duration) : '';
        add(e.duration, e.blockingDuration, top, e.startTime, 'js ' + Math.round(js) + also + ' sl ' + Math.round(sl));
      }
    }).observe({ type: 'long-animation-frame' });
  } else {
    let last = 0;
    const tick = (now) => {
      if (last && now - last >= MIN_MS) add(now - last, 0, null, last);
      last = now;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
  let run = null;
  const mb = (b) => (b / 1048576).toFixed(1) + 'MB';
  const close = () => {
    const r = run;
    run = null;
    if (document.hidden || r.start < shownAt || posts >= MAX_POSTS) return;
    const ms = r.end - r.start, top = [...r.laps].sort((a, b) => b[1] - a[1]).slice(0, 3);
    queue.push({
      start: r.start, ms: Math.round(ms), block: Math.round(r.worst), script: 'jank', fn: 'fps ' + ((r.frames * 1000) / ms).toFixed(1), inv: 'window', state: r.state, t: Math.round((r.start - t0) / 1000),
      lap: top[0]?.[0] || '',
      laps: ('frames ' + r.frames + ' work ' + Math.round(r.work) + (top.length ? ': ' + top.map(([n, v]) => n + ' ' + Math.round(v)).join(', ') : '') + (r.shaders ? ' +' + r.shaders + ' programs' : '')).slice(0, 80),
      gl: ((r.made.length ? r.made.join(' ') + ' ' : '') + (r.tex || r.buf ? 'tex ' + mb(r.tex) + ' buf ' + mb(r.buf) : '')).trim().slice(0, 160),
    });
    if (queue.length === BATCH) setTimeout(flush, 1000);
  };
  setInterval(() => {
    const w = span(), now = performance.now(), st = state();
    const slow = w && !document.hidden && !st.includes('menu') && now - w.at < 3000 && (w.frames * 1000) / (now - w.at) < JANK_FPS;
    if (!slow) return run && close();
    if (!run) run = { start: w.at, end: now, frames: 0, worst: 0, work: 0, laps: new Map(), shaders: 0, made: [], tex: 0, buf: 0, state: tags(w.at) };
    run.end = now;
    run.frames += w.frames;
    run.worst = Math.max(run.worst, w.worst);
    run.work += w.work;
    for (const [n, v] of w.laps) run.laps.set(n, (run.laps.get(n) || 0) + v);
    run.shaders += w.shaders;
    if (run.made.length < 4) run.made.push(...w.made.slice(0, 4 - run.made.length));
    run.tex += w.tex;
    run.buf += w.buf;
  }, 1000);
  canvas?.addEventListener('webglcontextlost', () => {
    const now = performance.now(), since = now - (lastFrame() || now);
    queue.push({ start: now, own: '', ms: Math.round(Math.min(60000, Math.max(MIN_MS, since))), block: 0, script: 'gl-lost', fn: '', inv: '', state: tags(now), t: Math.round((now - t0) / 1000), laps: 'last frame ' + Math.round(since) + ' ms before' + (document.hidden ? ', hidden' : '') });
    flush();
  });
  setInterval(flush, FLUSH_MS);
  addEventListener('pagehide', () => { if (run) close(); flush(); });
}
