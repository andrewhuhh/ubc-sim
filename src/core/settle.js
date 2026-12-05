// The stability detector the loader waits on before the game takes input: a run of animation frames that each came
// quickly after the last, so nothing (shader links, uploads, warm-up) is still holding the main thread or the GPU.

/**
 * Resolves once `frames` animation frames in a row each landed under `under` ms after the one before, or after `cap` ms
 * however the frames ran. 50 ms is the long-task line: a frame under it can answer a key or a click without a noticeable
 * lag. 60 in a row is a second at 60 Hz (two at 30 Hz), longer than the gap between the warm-up's compile hitches. The
 * cap keeps a device that never draws that fast from waiting forever: its steady frame rate is its normal play.
 */
export function steady({ frames = 60, under = 50, cap = 12000 } = {}) {
  return new Promise((done) => {
    const began = performance.now();
    let last = 0, run = 0;
    const tick = (t) => {
      if (last) run = t - last < under ? run + 1 : 0;
      last = t;
      if (run >= frames || t - began > cap) return done({ steady: run >= frames, ms: Math.round(t - began) });
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}
