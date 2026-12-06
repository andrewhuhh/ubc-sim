// The GPU time of each frame's main draw (EXT_disjoint_timer_query_webgl2), read back once the driver has it and never
// waited on, so a long-frame report can tell a GPU that fell behind from a stall elsewhere (core/longframes.js).

/** Frames kept: a minute at 10 fps, longframes' flush delay. */
const KEEP = 600;
/** Queries in flight before a frame goes untimed (a driver that never answers). */
const IN_FLIGHT = 8;

export class GpuTime {
  constructor(renderer) {
    this.gl = renderer.getContext();
    this.ext = this.gl.getExtension('EXT_disjoint_timer_query_webgl2');
    this.pending = [];
    this.at = new Float64Array(KEEP);
    this.ms = new Float32Array(KEEP);
    this.head = 0;
  }

  /** Draws fn, timed as the frame that started at at (performance.now ms). */
  draw(fn, at) {
    this.poll();
    if (!this.ext || this.pending.length >= IN_FLIGHT) return fn();
    const gl = this.gl, q = gl.createQuery();
    gl.beginQuery(this.ext.TIME_ELAPSED_EXT, q);
    fn();
    gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    this.pending.push({ q, at });
  }

  poll() {
    const gl = this.gl;
    while (this.pending.length && gl.getQueryParameter(this.pending[0].q, gl.QUERY_RESULT_AVAILABLE)) {
      const { q, at } = this.pending.shift();
      if (!gl.getParameter(this.ext.GPU_DISJOINT_EXT)) {
        this.at[this.head] = at;
        this.ms[this.head] = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6;
        this.head = (this.head + 1) % KEEP;
      }
      gl.deleteQuery(q);
    }
  }

  /** The longest GPU time of the frames that started in [t0, t1], or -1 when none of them was timed. */
  max(t0, t1) {
    let m = -1;
    for (let i = 0; i < KEEP; i++) if (this.at[i] >= t0 && this.at[i] <= t1) m = Math.max(m, this.ms[i]);
    return m;
  }
}
