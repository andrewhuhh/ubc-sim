// Play samples: a quarter of sessions (SAMPLE, never localhost) summarise each minute of play, the page visible and
// the loop at full pace, and post the minutes to /api/play (server/play.js) at most every 5 minutes and when the page is
// hidden. A sample holds the frame-gap distribution, the game frame's CPU work, the GPU time, the triangles and draw calls,
// the renderer's live programs, textures and geometries, what the player mostly did, where (outdoors or the interior's
// building id) and how many people were around, and the render scale the frames drew at (mean and lowest, % of the display's pixels each way). Per frame it only adds to fixed arrays: no allocation, no DOM reads.
import { build } from './version.js';
import { prof } from './diag.js';
import { LEAN, CANVAS_ARM } from './quality.js';
import { EDGES, bucket, histPct, resPct, crowdBucket } from './playhist.js';

const SAMPLE = 0.25, SPAN_MS = 60000, MIN_MS = 10000, POST_MS = 300000, MAX_SAMPLES = 60, BATCH = 20, RETURN_MS = 3000;
/** Pace (core/perf.js Quality.paceMs) at or above which the loop is held to a background rate. */
const BACKGROUND_MS = 50;
/** Frames kept for the triangle, draw call and GPU percentiles (reservoir sampled over the minute). */
const KEEP = 256;
export const MODES = ['walk', 'still', 'drive', 'ride', 'ui'];

const r1 = (v) => Math.round(v * 10) / 10;

/**
 * renderer: the three.js renderer (info read once a frame); gpuTime: core/gputime.js GpuTime, whose new entries feed the
 * GPU percentile; playing(): in play at full pace (state 'play' and Quality.paceMs under BACKGROUND_MS); mode(): one of
 * MODES; where(): the current interior's building id, or null outdoors; crowd(): people around (NPCs and peers);
 * tier(): the quality tier; dev: 'desktop' or 'touch'; gpu: the coarse GPU family. Returns { tick() }, called once per
 * game frame after prof.end(), or null when the session isn't sampled.
 */
export function playSampler({ renderer, gpuTime = null, playing, mode, where, crowd, scale = () => 1, tier, dev, gpu = '', sample = SAMPLE }) {
  if (/^(localhost|127\.|\[?::1)/.test(location.hostname) || Math.random() >= sample) return null;
  const hist = new Uint32Array(EDGES.length), modes = new Uint32Array(MODES.length), places = new Map();
  const tris = new Float32Array(KEEP), calls = new Float32Array(KEEP), gpus = new Float32Array(KEEP), scratch = new Float32Array(KEEP);
  const queue = [];
  let frames = 0, wall = 0, work = 0, max = 0, o33 = 0, o50 = 0, o100 = 0, people = 0, seen = 0, gpuSeen = 0, gpuN = 0, scaleSum = 0, scaleMin = 100;
  let gpuHead = gpuTime ? gpuTime.head : 0, hidden = document.hidden, shownAt = -Infinity, prev = false, taken = 0, postedAt = performance.now();
  const reset = () => {
    hist.fill(0);
    modes.fill(0);
    places.clear();
    frames = wall = work = max = o33 = o50 = o100 = people = seen = gpuSeen = gpuN = scaleSum = 0;
    scaleMin = 100;
  };
  const close = () => {
    if (wall < MIN_MS || taken >= MAX_SAMPLES) return reset();
    let m = 0, place = null, most = -1;
    for (let i = 1; i < MODES.length; i++) if (modes[i] > modes[m]) m = i;
    for (const [k, v] of places) if (v > most) (most = v), (place = k);
    const n = Math.min(seen, KEEP), info = renderer.info;
    queue.push({
      frames, wall: Math.round(wall), ft50: r1(histPct(hist, frames, 0.5, max)), ft95: r1(histPct(hist, frames, 0.95, max)), ftmax: r1(max),
      over33: o33, over50: o50, over100: o100, work: Math.round(work),
      gpu50: gpuN ? r1(resPct(gpus, Math.min(gpuN, KEEP), 0.5, scratch)) : null,
      tris50: resPct(tris, n, 0.5, scratch), tris95: resPct(tris, n, 0.95, scratch), calls50: resPct(calls, n, 0.5, scratch), calls95: resPct(calls, n, 0.95, scratch),
      programs: info.programs?.length ?? 0, textures: info.memory.textures, geometries: info.memory.geometries,
      scale: Math.round(scaleSum / frames), scaleMin, state: MODES[m], loc: place == null ? 'outdoors' : 'interior:' + place, crowd: crowdBucket(Math.round(people / frames)),
    });
    taken++;
    reset();
  };
  const flush = () => {
    postedAt = performance.now();
    if (!queue.length) return;
    const body = JSON.stringify({ sha: build.sha || 'dev', tier: tier(), lean: LEAN ? 1 : 0, dev, gpu: (gpu + ' ' + CANVAS_ARM).trim(), samples: queue.splice(0, BATCH) });
    if (!navigator.sendBeacon?.('/api/play', new Blob([body], { type: 'application/json' }))) fetch('/api/play', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {});
  };
  const away = () => {
    if (frames) close();
    flush();
  };
  document.addEventListener('visibilitychange', () => {
    hidden = document.hidden;
    prev = false;
    if (hidden) away();
    else shownAt = performance.now();
  });
  addEventListener('pagehide', away);
  return {
    tick() {
      if (gpuTime) {
        const head = gpuTime.head, ring = gpuTime.ms.length;
        if (prev) {
          for (let i = gpuHead; i !== head; i = (i + 1) % ring) {
            gpuSeen++;
            const j = gpuN < KEEP ? gpuN++ : Math.floor(Math.random() * gpuSeen);
            if (j < KEEP) gpus[j] = gpuTime.ms[i];
          }
        }
        gpuHead = head;
      }
      if (hidden || taken >= MAX_SAMPLES || prof.start - shownAt < RETURN_MS || !playing()) return void (prev = false);
      if (!prev) return void (prev = true);
      const gap = prof.gap;
      frames++;
      wall += gap;
      work += prof.work;
      hist[bucket(gap)]++;
      if (gap > max) max = gap;
      if (gap > 33) o33++;
      if (gap > 50) o50++;
      if (gap > 100) o100++;
      seen++;
      const j = seen <= KEEP ? seen - 1 : Math.floor(Math.random() * seen);
      if (j < KEEP) {
        tris[j] = renderer.info.render.triangles;
        calls[j] = renderer.info.render.calls;
      }
      const mi = MODES.indexOf(mode());
      if (mi >= 0) modes[mi]++;
      const w = where() ?? null;
      places.set(w, (places.get(w) || 0) + 1);
      people += crowd();
      const sc = Math.round(scale() * 100);
      scaleSum += sc;
      if (sc < scaleMin) scaleMin = sc;
      if (wall >= SPAN_MS) {
        close();
        if (prof.start - postedAt >= POST_MS || taken >= MAX_SAMPLES) flush();
      }
    },
  };
}
