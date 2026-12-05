// Auto's first-visit benchmark. It adds no draws and no GPU sync: it times the draws the game already makes in play,
// once the page has settled, and only stores the result (main.js). core/perf.js benchmark() (the Settings button)
// still draws its fixed view.
import { TIERS } from './quality.js';
import { benchTier } from './perf.js';

const FRAMES = 90, WARM = 10;
/** A median gap between draws above this (under 50 fps) counts as dropping frames. */
const DROPPING_MS = 20;

/**
 * Wraps the frame loop's main draw. After start(tier), each draw in play is timed as its CPU time plus its GPU time from
 * an EXT_disjoint_timer_query_webgl2 query, read back frames later once the driver has it (never waited on), and the gap
 * since the previous draw is kept too. After FRAMES draws `result` resolves with { ms, tier }: ms is the median draw
 * cost and tier is benchTier's pick, except that it never goes below the running tier unless the median gap shows
 * dropped frames. Without timer queries (Safari) ms is the median gap, used only when frames drop; otherwise it
 * resolves null and the tier stays.
 */
export class FrameBench {
  constructor(renderer) {
    this.gl = renderer.getContext();
    this.ext = this.gl.getExtension('EXT_disjoint_timer_query_webgl2');
    this.times = null;
    this.gaps = [];
    this.pending = [];
    this.last = 0;
    this.result = new Promise((r) => { this.done = r; });
  }

  start(tier) {
    this.from = tier;
    this.times = [];
  }

  /** live: the draw is a full-rate frame in play (the title's still idles the loop, which would skew gaps). */
  draw(fn, live) {
    if (!this.times || !live || document.hidden) {
      this.last = 0;
      return fn();
    }
    const gl = this.gl, ext = this.ext, t = performance.now();
    if (this.last) this.gaps.push(t - this.last);
    this.last = t;
    if (!ext) {
      fn();
      return this.add(this.gaps.at(-1));
    }
    this.poll();
    const q = gl.createQuery();
    gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
    fn();
    gl.endQuery(ext.TIME_ELAPSED_EXT);
    this.pending.push({ q, cpu: performance.now() - t });
  }

  poll() {
    const gl = this.gl;
    while (this.pending.length && gl.getQueryParameter(this.pending[0].q, gl.QUERY_RESULT_AVAILABLE)) {
      const { q, cpu } = this.pending.shift();
      const ns = gl.getQueryParameter(q, gl.QUERY_RESULT);
      gl.deleteQuery(q);
      if (!gl.getParameter(this.ext.GPU_DISJOINT_EXT)) this.add(cpu + ns / 1e6);
    }
  }

  add(ms) {
    const times = this.times;
    if (!times || ms == null) return;
    times.push(ms);
    if (times.length < WARM + FRAMES) return;
    this.times = null;
    for (const { q } of this.pending.splice(0)) this.gl.deleteQuery(q);
    const median = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
    const cost = median(times.slice(WARM)), dropping = median(this.gaps.slice(WARM)) > DROPPING_MS;
    if (!this.ext && !dropping) return this.done(null);
    const pick = benchTier(cost, this.from);
    this.done({ ms: cost, tier: TIERS.indexOf(pick) < TIERS.indexOf(this.from) && !dropping ? this.from : pick });
  }
}
