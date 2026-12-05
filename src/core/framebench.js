// Auto's first-visit benchmark. It adds no draws and no GPU sync: it times the draws the game already makes in play,
// once the page has settled, and only stores the result (main.js). core/perf.js benchmark() (the Settings button)
// still draws its fixed view.

const FRAMES = 90, WARM = 10;

/**
 * Wraps the frame loop's main draw. After start(), each draw in play is timed as its CPU time plus its GPU time from an
 * EXT_disjoint_timer_query_webgl2 query, read back frames later once the driver has it (never waited on), and
 * `result` resolves with the median ms of FRAMES draws. Without timer queries (Safari) it uses the median interval
 * between draws instead, and only when that shows dropped frames (over 1.25x the shortest interval, about the display's
 * refresh); otherwise it resolves null, keeping the tier, since a frame capped by the display says nothing about headroom.
 */
export class FrameBench {
  constructor(renderer) {
    this.gl = renderer.getContext();
    this.ext = this.gl.getExtension('EXT_disjoint_timer_query_webgl2');
    this.times = null;
    this.pending = [];
    this.last = 0;
    this.result = new Promise((r) => { this.done = r; });
  }

  start() {
    this.times = [];
  }

  /** live: the draw is a full-rate frame in play (the title's still idles the loop, which would skew intervals). */
  draw(fn, live) {
    if (!this.times || !live || document.hidden) {
      this.last = 0;
      return fn();
    }
    const gl = this.gl, ext = this.ext, t = performance.now();
    if (!ext) {
      if (this.last) this.add(t - this.last);
      this.last = t;
      return fn();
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
    if (!times) return;
    times.push(ms);
    if (times.length < WARM + FRAMES) return;
    this.times = null;
    for (const { q } of this.pending.splice(0)) this.gl.deleteQuery(q);
    const s = times.slice(WARM).sort((a, b) => a - b), median = s[s.length >> 1];
    this.done(this.ext || median > 1.25 * s[0] ? median : null);
  }
}
