/**
 * One frame's allowance for the world's streaming work after unlock, shared so that systems which each keep to their
 * own budget don't add up past the frame: main-thread time, and bytes sent to the GPU by rebuilds that can wait a frame
 * (near-set geometry swaps, pool growth). The world starts each frame with `startFrame` before its systems update.
 */
const FRAME_MS = 1.5, MIN_MS = 0.15, FRAME_BYTES = 512 * 1024, JUMP = 60, RAMP = 90;
let end = Infinity, spent = 0, turned = false, landing = false, fx = NaN, fz = NaN, ramp = 0, min = MIN_MS;

/**
 * Play unlocked (main.js, after loaded): the time allowance and each step's floor start at none and grow to FRAME_MS
 * and MIN_MS over RAMP frames, so a walk that starts at unlock spreads its drive-off backlog thinner (AGA-550). The
 * world settled before unlock and the title screen holds the player longer than that, so nothing shows later.
 */
export function rampUp() {
  ramp = RAMP;
}

/**
 * Starts a frame's allowance. The frame the focus lands in after a jump of more than JUMP m (a teleport) has no time
 * for steps that can wait: what starts over there (the crowd's turn, pool refills, tiles dropped) fills it, and the
 * stepped work begins next frame.
 */
export function startFrame(focus) {
  landing = !!focus && Math.abs(focus.x - fx) + Math.abs(focus.z - fz) > JUMP;
  if (focus) [fx, fz] = [focus.x, focus.z];
  const share = ramp ? (RAMP - ramp--) / RAMP : 1;
  min = MIN_MS * share;
  end = landing ? performance.now() : performance.now() + FRAME_MS * share;
  spent = 0;
  turned = false;
}

/**
 * When a step that may take `ms` this frame must stop (a performance.now time): its own budget, cut to what is left of
 * the frame's but never below MIN_MS (less while it ramps up after unlock), so a system late in the update order still
 * moves; none (now) on a landing frame.
 */
export function until(ms) {
  const now = performance.now();
  if (landing) return now;
  return Math.min(now + ms, Math.max(end, now + min));
}

/** Milliseconds left of this frame's time allowance (Infinity before the first frame). */
export function timeLeft() {
  return end - performance.now();
}

/** Counts bytes this frame uploads that can't wait (drawn-instance refills). */
export function spendUpload(bytes) {
  spent += bytes;
}

/**
 * Takes `bytes` from this frame's upload allowance and says whether the rebuild may go ahead: it may when they fit
 * or nothing has been uploaded yet this frame. When false the caller keeps what it shows and asks again next frame.
 */
export function claimUpload(bytes) {
  if (spent && spent + bytes > FRAME_BYTES) return false;
  spent += bytes;
  return true;
}

/**
 * Whether a step that can't be split but can wait a frame (the crowd starting over after a teleport, a new near-cell
 * window) may run this frame: one such step a frame, so those a teleport sets off land on successive frames, not one.
 */
export function takeTurn() {
  if (end === Infinity) return true;
  if (turned) return false;
  turned = true;
  return true;
}
