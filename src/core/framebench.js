// Auto's first-visit benchmark. It adds no draws and no GPU sync: it times the draws the game already makes in play,
// once the page has settled, and only stores the result (main.js). core/perf.js benchmark() (the Settings button)
// still draws its fixed view.
import { TIERS } from './quality.js';
import { benchTier } from './perf.js';
import { prof } from './diag.js';

/** A window is FRAMES draws, or SECONDS of them (at least MIN) on a slow device. */
const FRAMES = 90, SECONDS = 5000, MIN = 20;
/**
 * A frame is dirty when it linked a program, uploaded more than UPLOAD bytes, or spiked: its CPU time or gap over LONG ms
 * and over SPIKE times the median gap of the last RECENT draws. A device that is uniformly slow isn't spiking.
 */
const LONG = 50, UPLOAD = 1 << 20, SPIKE = 3, RECENT = 15;
/** After a dirty frame the window starts over RETRY ms later. */
const RETRY = 5000;
/** A median gap between draws above this (under 50 fps) counts as dropping frames. */
const DROPPING_MS = 20;
/** A lower tier needs SLOW clean windows that drop frames, the first CALM ms after start and each SPACING ms apart. */
const SLOW = 3, CALM = 180000, SPACING = 60000;
/** A clean window whose median gap is over this (under 20 fps) is enough on its own for a lower tier. */
const SEVERE_MS = 50;

const median = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];

/**
 * Wraps the frame loop's main draw. After start(tier) it collects windows of FRAMES consecutive clean draws in play:
 * each draw's CPU time plus its GPU time from an EXT_disjoint_timer_query_webgl2 query (read back once the driver has
 * it, never waited on) and the gap since the previous draw. A window with any dirty frame (end() reads diag.js's
 * per-frame compiles, upload bytes and CPU time) is thrown away, so load stalls never count. One clean window settles a
 * higher tier or the same one. A lower tier needs SLOW clean windows whose median gap shows dropped frames, spread over
 * minutes and none in the first CALM ms, or one clean window under 20 fps; a clean window that holds the frame rate keeps the tier. `result` resolves
 * { ms, tier }, or null without timer queries when frames never drop.
 */
export class FrameBench {
  constructor(renderer) {
    this.gl = renderer.getContext();
    this.ext = this.gl.getExtension('EXT_disjoint_timer_query_webgl2');
    this.on = false;
    this.pending = [];
    this.result = new Promise((r) => { this.done = r; });
  }

  start(tier) {
    Object.assign(this, { on: true, from: tier, began: performance.now(), next: 0, window: [], slow: [], recent: [], seen: 0, last: 0, cur: null });
  }

  /** live: the draw is a full-rate frame in play (the title's still idles the loop, which would skew gaps). */
  draw(fn, live) {
    const t = performance.now();
    this.cur = null;
    if (!this.on) return fn();
    const gap = this.seen && live && !document.hidden ? t - this.seen : 0, usual = this.recent.length >= 5 ? median(this.recent) : 1000 / 60;
    this.seen = live && !document.hidden ? t : 0;
    if (gap) {
      this.recent.push(gap);
      if (this.recent.length > RECENT) this.recent.shift();
    }
    if (this.full) return fn();
    if (!live || document.hidden || t < this.next) {
      this.window.length = 0;
      this.last = 0;
      return fn();
    }
    const rec = (this.cur = { gap: this.last ? t - this.last : 0, spike: Math.max(LONG, SPIKE * usual), cpu: 0, gpu: this.ext ? null : 0 });
    this.last = t;
    if (!this.ext) return fn();
    const gl = this.gl, q = gl.createQuery();
    gl.beginQuery(this.ext.TIME_ELAPSED_EXT, q);
    fn();
    gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    rec.cpu = performance.now() - t;
    this.pending.push({ q, rec });
  }

  /** Called once a frame after prof.end(): judges the frame just drawn, and the window once its GPU times are in. */
  end() {
    if (!this.on) return;
    this.poll();
    const rec = this.cur;
    this.cur = null;
    if (rec) {
      if (prof.shaders > 0 || prof.tex + prof.buf > UPLOAD || prof.work > rec.spike || rec.gap > rec.spike) return this.discard(RETRY);
      if (rec.gap) this.window.push(rec);
    }
    const w = this.window;
    if (!this.full || w.some((r) => r.gpu == null)) return;
    if (w.some((r) => Number.isNaN(r.gpu))) return this.discard(RETRY);
    this.judge(w.splice(0));
  }

  /** The window has its draws: FRAMES of them, or MIN once they span SECONDS. */
  get full() {
    const w = this.window, n = w.length;
    return n >= FRAMES || (n >= MIN && w.reduce((a, r) => a + r.gap, 0) >= SECONDS);
  }

  poll() {
    const gl = this.gl;
    while (this.pending.length && gl.getQueryParameter(this.pending[0].q, gl.QUERY_RESULT_AVAILABLE)) {
      const { q, rec } = this.pending.shift();
      rec.gpu = gl.getParameter(this.ext.GPU_DISJOINT_EXT) ? NaN : gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6;
      gl.deleteQuery(q);
    }
  }

  discard(wait) {
    this.window.length = 0;
    this.last = 0;
    this.next = performance.now() + wait;
  }

  judge(w) {
    const gap = median(w.map((r) => r.gap)), dropping = gap > DROPPING_MS;
    const cost = this.ext ? median(w.map((r) => r.cpu + r.gpu)) : gap;
    if (!this.ext && !dropping) return this.finish(null);
    const pick = benchTier(cost, this.from);
    if (TIERS.indexOf(pick) >= TIERS.indexOf(this.from)) return this.finish({ ms: cost, tier: pick });
    if (!dropping) return this.finish({ ms: cost, tier: this.from });
    if (gap > SEVERE_MS) return this.finish({ ms: cost, tier: pick });
    this.slowWindow(cost);
  }

  slowWindow(cost) {
    const now = performance.now();
    if (now - this.began < CALM) return this.discard(this.began + CALM - now);
    this.slow.push(cost);
    if (this.slow.length < SLOW) return this.discard(SPACING);
    const ms = median(this.slow);
    this.finish({ ms, tier: benchTier(ms, this.from) });
  }

  finish(r) {
    this.on = false;
    for (const { q } of this.pending.splice(0)) this.gl.deleteQuery(q);
    this.done(r);
  }
}
