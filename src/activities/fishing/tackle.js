// Terminal tackle and snags: how each specialty rod's lure (roddata.js `tackle`) is worked back and when it catches
// the bottom. Pure: economy/actions.js runs these rules on the server to check hooks and reel-ins, and fishing.js runs
// them to play the line. A line's work `w` is when the player tapped the reel to work the lure, in ms after the cast
// (the server's line.at); the cast's own splash counts as the first drop.
import { tideAt } from '../../core/gametime.js';

/**
 * Snags: how often each bottom catches a lure (a zone's `bottom`, else its `kind`); how long a cut line holds the
 * next cast back (ms); the least time from the snag to working it free by sweeping, or ripping it out on a rod with
 * `rip` (ms); and how many taps a line keeps, how close two can be (ms) and how far past the server's clock one may be.
 */
/** The least time (ms) from a press to its cast reaching the server: a flight's floor (fishing.js). */
export const CAST_LEAD = 450;

/** Whether a press at server time `now` must wait for a line given up until `held` (server ms): its cast lands CAST_LEAD later at the soonest. */
export const castHeld = (now, held) => now + CAST_LEAD < held;

export const SNAG = { bottom: { rock: 1, kelp: 0.65, pond: 0.45, sand: 0.3 }, cut: 6000, free: { sweep: 1500, rip: 700 }, taps: 400, gap: 60, lag: 250 };

export const bottomOf = (zone) => zone?.bottom ?? zone?.kind;
export const riskOf = (zone) => SNAG.bottom[bottomOf(zone)] ?? SNAG.bottom.sand;

/** A line's work taps, cleaned: ascending ms after the cast, none past `upto` ms (plus clock lag); [] when the list doesn't hold up. */
export function workOf(w, upto) {
  if (!Array.isArray(w) || w.length > SNAG.taps) return [];
  const out = [];
  let prev = -Infinity;
  for (const v of w) {
    if (!Number.isFinite(v) || v < prev || v > upto + SNAG.lag) return [];
    prev = v;
    const t = Math.max(0, Math.round(v));
    if (!out.length || t - out.at(-1) >= SNAG.gap) out.push(t);
  }
  return out;
}

/** How long (ms) a sinking or dragging lure can sit unworked before it snags, for a line cast at `at` (server ms); Infinity for others. */
export function sitOf(rod, zone, at) {
  const T = rod?.tackle;
  if (!T?.sit) return Infinity;
  return T.sit / (riskOf(zone) * (T.tide ? 0.6 + Math.abs(tideAt(at)) * 0.8 : 1));
}

/** A spoon's retrieve from its taps `w`: the hot hand (even beats, up to `full`) and the tap (ms) where jerky beats dug it into a snag, or Infinity. */
export function rhythmOf(rod, zone, w) {
  const T = rod?.tackle;
  let hot = 0, dip = 0, prev = 0, snag = Infinity;
  if (!T?.beat) return { hot, snag };
  for (let i = 1; i < w.length; i++) {
    const iv = w[i] - w[i - 1], even = iv >= T.beat[0] && iv <= T.beat[1] && (!prev || Math.abs(iv - prev) <= prev * T.even);
    prev = iv;
    if (even) {
      hot = Math.min(T.full, hot + 1);
      dip = Math.max(0, dip - 0.25);
      continue;
    }
    hot = 0;
    if ((dip += T.jerk * riskOf(zone)) >= 1) {
      snag = w[i];
      break;
    }
  }
  return { hot, snag };
}

/** When (ms after the cast) the line's lure snags: its rolled snag `sn`, sitting unworked too long, or a jerky retrieve; Infinity if it never does. */
export function snagAt(line, rod, zone, w) {
  if (!rod?.tackle) return Infinity;
  let at = Number.isFinite(line.sn) ? line.sn : Infinity;
  const sit = sitOf(rod, zone, line.at);
  if (sit < Infinity) {
    let last = 0;
    for (const t of w) {
      if (t - last > sit) break;
      last = t;
    }
    at = Math.min(at, last + sit);
  }
  return Math.min(at, rhythmOf(rod, zone, w).snag);
}

/** When (ms after the cast) the fish takes the lure: the rolled bite `b.at`, or on a jig the first drop from then on (a jig drops for `drop` ms after each tap). */
export function biteAt(line, rod, w) {
  const T = rod?.tackle, at = line.b.at;
  if (!T?.drop) return at;
  let last = 0;
  for (const t of w) {
    if (t > at) return last + T.drop > at ? at : t + Math.round(T.drop / 3);
    last = t;
  }
  return last + T.drop > at ? at : Infinity;
}

/** Whether a spoon's hot hand was full at the bite `bite` (ms after the cast): only the work taps up to the bite count. */
export const fullHand = (rod, zone, w, bite) => !!rod?.tackle?.beat && rhythmOf(rod, zone, w.filter((x) => x <= bite)).hot >= rod.tackle.full;

/** Rolls when (ms after the cast) a lure that can catch the bottom on its own snags, before its bite at `bite` ms, or null. */
export function rollSnag(rod, zone, bite, rand) {
  const p = rod?.tackle?.snag;
  return p && rand() < p * riskOf(zone) ? Math.round(bite * (0.25 + rand() * 0.6)) : null;
}

/** The least time (ms) from a snag to working it free on `rod`. */
export const freeMs = (rod) => (rod?.tackle?.rip ? SNAG.free.rip : SNAG.free.sweep);
