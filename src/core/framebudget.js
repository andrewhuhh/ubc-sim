/**
 * One frame's allowance for the world's streaming work after unlock, shared so that systems which each keep to their
 * own budget don't add up past the frame. The world starts each frame with `startFrame` before its systems update.
 */
const FRAME_MS = 1.5, MIN_MS = 0.15;
let end = Infinity;

/** Starts a frame's allowance. */
export function startFrame() {
  end = performance.now() + FRAME_MS;
}

/**
 * When a step that may take `ms` this frame must stop (a performance.now time): its own budget, cut to what is left of
 * the frame's but never below MIN_MS, so a system late in the update order still moves.
 */
export function until(ms) {
  const now = performance.now();
  return Math.min(now + ms, Math.max(end, now + MIN_MS));
}
