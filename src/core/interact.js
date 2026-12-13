export const REACH = 3, TURN = 0.6, HOLD = 0.08;
/** Default interaction radius of a candidate, another player's body capsule, the aim cone's half-angle and the extra radius the current target keeps. */
export const R = 0.4, BODY = 0.35, CONE = 0.45, STICK = 0.15;
const TIER = 10;

/** Angle in radians between the view direction and the nearest edge of a candidate's volume (a disc of radius r), 0 when the view ray hits it. */
export function aimAngle(c, from, dir, r = c.r ?? R) {
  const dx = c.x - from.x, dz = c.z - from.z, d = Math.hypot(dx, dz);
  if (d <= r) return 0;
  const along = dx * dir.x + dz * dir.z, off = Math.abs(dx * dir.z - dz * dir.x);
  return Math.max(0, Math.atan2(off, along) - Math.asin(r / d));
}

/**
 * Lower is better. Tiers, best first: an object the view ray hits (nearest surface first), a `tight` one (another
 * player) the ray hits, an object inside the aim cone, then any other object by distance and facing. A tight candidate
 * the ray misses scores Infinity, so a player beside you never takes the target.
 */
export function score(c, from, dir, stick = 0) {
  const r = (c.r ?? R) + stick, dx = c.x - from.x, dz = c.z - from.z, d = Math.hypot(dx, dz);
  const ang = aimAngle(c, from, dir, r), gap = Math.max(0, d - r) / REACH;
  if (ang === 0) return (c.tight ? TIER : 0) + gap;
  if (c.tight) return Infinity;
  if (ang <= CONE) return 2 * TIER + ang / CONE + gap * 0.5;
  const facing = d > 1e-3 ? (dx * dir.x + dz * dir.z) / d : 1;
  return 3 * TIER + d / REACH + (1 - facing) * TURN;
}

/**
 * The body volume of a person spec as a capsule: { x, y, z } its centre, { ax, ay, az } its unit axis and `len` its
 * end-to-end length. Reads the cast's pose fields: `act` 'lie' lays the body flat along its heading (feet at x, z,
 * head behind), 'sit'/'type' puts a shorter one on the seat (`seat` metres up); anything else stands upright.
 */
export function bodyAxis(n, out = {}) {
  const s = n.scale || 1, h = (n.height || 1.8) * s, y = n.y ?? 0;
  if (n.act === 'lie') {
    const hd = n.heading || 0, ax = -Math.sin(hd), az = -Math.cos(hd);
    return Object.assign(out, { x: n.x + ax * h * 0.5, y: y + 0.27 * s, z: n.z + az * h * 0.5, ax, ay: 0, az, len: h });
  }
  if (n.act === 'sit' || n.act === 'type') {
    const hd = n.heading || 0, lo = y + (n.seat || 0) - 0.12 * s, len = h - 0.74 * s;
    return Object.assign(out, { x: n.x + Math.sin(hd) * 0.12 * s, y: lo + len / 2, z: n.z + Math.cos(hd) * 0.12 * s, ax: 0, ay: 1, az: 0, len });
  }
  return Object.assign(out, { x: n.x, y: y + h / 2, z: n.z, ax: 0, ay: 1, az: 0, len: h });
}

export function facing(camera, out = { x: 0, z: -1 }) {
  const e = camera.matrixWorld.elements, x = -e[8], z = -e[10], l = Math.hypot(x, z);
  if (l > 1e-4) { out.x = x / l; out.z = z / l; }
  return out;
}

export function pick(cands, from, dir, prev) {
  let best = null, bs = Infinity, kept = null, ks = Infinity;
  for (const c of cands) {
    const s = score(c, from, dir);
    if (s < bs) { bs = s; best = c; }
    if (prev != null && (c.key ?? c) === prev) { ks = score(c, from, dir, STICK); kept = c; }
  }
  return kept && ks < Infinity && ks <= bs + HOLD ? kept : best;
}

/** How long the interact key is held, in ms, before a target's hold action (`target.hold`) runs instead of its tap, unless the hold names its own `ms`. */
export const PRESS_HOLD = 800;
/** How long a press lasts, in ms, before it counts as a hold: a release before this is a tap, after it a cancel. Touch taps on the action pill run longer than key taps. */
export const PRESS_INTENT = 150, PRESS_INTENT_TOUCH = 200;

/**
 * Tap or hold on the interact key for a target with a `hold` ({ act, label }). down() starts the press; up() returns
 * the tap to run when the key comes up within PRESS_INTENT, or PRESS_INTENT_TOUCH from the touch pill (a later release before PRESS_HOLD cancels). step()
 * returns the hold's progress (0 to 1, 0 until the press is a hold, `intent`) and runs the hold once it fills. A press
 * ends without acting if the target changes, loses its hold, or cancel() is called. A hold may name `down` and `up`,
 * called when the key goes down on its target and when that press ends (released, cancelled or replaced).
 */
export class PressHold {
  constructor(ms = PRESS_HOLD, intentMs = PRESS_INTENT, touchMs = PRESS_INTENT_TOUCH) {
    this.ms = ms;
    this.keyMs = intentMs;
    this.touchMs = touchMs;
    this.intentMs = intentMs;
    this.cancel();
  }

  cancel() {
    this.held?.up?.();
    this.held = null;
    this.at = null;
    this.key = null;
    this.intent = false;
  }

  /** Starts a press; `touch` when it came from the touch action pill (ui/touch.js), which takes PRESS_INTENT_TOUCH. */
  down(target, now, touch = false) {
    this.intentMs = touch ? this.touchMs : this.keyMs;
    this.held?.up?.();
    this.held = target.hold;
    this.held?.down?.();
    this.at = now;
    this.key = target.key ?? target;
    this.fired = false;
    this.intent = false;
  }

  up(target, now, cancelled = false) {
    const live = !cancelled && this.live(target), fired = this.fired, at = this.at;
    this.cancel();
    return live && !fired && now - at < this.intentMs ? target.act : null;
  }

  step(target, now) {
    if (this.at == null) return 0;
    if (!this.live(target)) {
      this.cancel();
      return 0;
    }
    this.intent = now - this.at >= this.intentMs;
    if (this.fired) return 1;
    if (!this.intent) return 0;
    const k = Math.min(1, (now - this.at) / (target.hold.ms ?? this.ms));
    if (k >= 1) {
      this.fired = true;
      target.hold.act();
    }
    return k;
  }

  live(target) {
    return this.at != null && !!target?.hold && (target.key ?? target) === this.key;
  }
}

/** A prompt with a hold line: the key, then the tap label over the hold label, both left-aligned against the key. */
export function stackPrompt(html, hold) {
  const i = hold ? html.indexOf('</kbd>') : -1;
  if (i < 0) return html;
  return html.slice(0, i + 6) + '<span class="ui-prompt-stack"><span class="tap">' + html.slice(i + 6).trim() + '</span><span class="hold">' + hold + '</span></span>';
}
