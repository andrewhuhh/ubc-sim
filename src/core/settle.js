// The stability detector the loader waits on before the game takes input: a run of animation frames that each came
// quickly after the last, so nothing (shader links, uploads, warm-up) is still holding the main thread or the GPU.

const RECENT = 30, SLOWEST = 250;

/**
 * Resolves once frames have run steady for `span` ms, or after `cap` ms however they ran. A frame is steady when it
 * landed under `under` ms after the one before, or within `ratio` times the median of the last frames on a device whose
 * normal frame is slower than that: its steady frame rate is its normal play, so it shouldn't wait out the cap (down to SLOWEST ms frames). 50 ms is
 * the long-task line: a frame under it can answer a key or a click without a noticeable lag. A second is longer than the
 * gap between the warm-up's compile hitches. At least `frames` frames make a run.
 */
export function steady({ span = 1000, frames = 12, under = 50, ratio = 1.75, cap = 12000 } = {}) {
  return new Promise((done) => {
    const began = performance.now(), recent = [];
    let last = 0, from = 0, run = 0;
    const tick = (t) => {
      if (last) {
        const dt = t - last;
        recent.push(dt);
        if (recent.length > RECENT) recent.shift();
        const median = [...recent].sort((a, b) => a - b)[recent.length >> 1];
        if (dt < Math.max(under, Math.min(SLOWEST, median * ratio))) run++;
        else run = 0, from = t;
      } else from = t;
      last = t;
      const ok = run >= frames && t - from >= span;
      if (ok || t - began > cap) return done({ steady: ok, ms: Math.round(t - began) });
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}
