/**
 * Depth control: the Deep-Sea Rod's drop in the deep sea (roddata.js deep), a free spool. From the splash the player
 * holds to let the spool run and lets go to thumb it, as often as they like until the boat's drift sets the drop. A
 * hold spins the spool up, so the line it lets out grows with its square; a hold past the overrun limit, which comes
 * earlier the more line is out, tangles the line there and sets the drop one band shallower.
 * Pure data and rules: the client (fishing.js) and the server (economy/actions.js 'drop') both run spoolOf on the same
 * holds, and the server counts only holds it could have seen by the time the drop reaches it.
 *
 * `splash` ms after the cast the spool can run; `m` the depth (m) each band starts at (band 0 above `m[1]`). From band 0
 * to the deepest, each step goes an equal share of the way to `deep`: `tiers` multiplies the tier weights (Common up
 * to Legendary), `grow` the size's log-tailed growth (growAt), `pace` the catch bar's fill (par stretches by 1 / pace)
 * and `wait` the bite wait. The wait runs from the cast, but nothing nibbles or bites before the drop stops or within
 * `settle` ms of it, so the holds that worked the drop can't strike.
 */
export const DEPTH = {
  splash: 700,
  settle: 1200,
  m: [60, 120, 180, 240, 300],
  deep: { tiers: [0.9, 1, 1.05, 1.1, 1], grow: 0.5, pace: 0.8, wait: 1.15 },
};

/**
 * The free spool's feel, all of it: a hold of h ms lets out `gain` × h² m; a hold overruns (tangles) past `limit` −
 * `slope` × the depth already out (ms); after a release the thumb needs `regrip` ms before the next hold counts; the
 * boat's drift sets the drop `drift` ms after the splash. The meter spans 0 to `max` m. A drop that reaches band
 * `perfect` counts as a perfect cast (fishloot.js). At most `holds` holds count.
 */
export const SPOOL = { gain: 0.00022, limit: 900, slope: 1.27, regrip: 180, drift: 2800, max: 320, perfect: 4, holds: 16 };

/** The deepest band. */
export const BANDS = DEPTH.m.length - 1;

/** The last moment (ms after the cast) the drop can still be running: the drift sets it. */
export const DROP_END = DEPTH.splash + SPOOL.drift;

/**
 * A drop the server reads as still running ('early': the client's clock ran ahead of the server's, so the last hold
 * ends in the server's future) goes again every `ms`, for up to `tries` sends after the first, which covers the drift.
 */
export const DROP_RETRY = { ms: 400, tries: 8 };

/** ms until a drop refused with `err` after `tries` retries goes again, or null when it shouldn't. */
export const dropRetry = (err, tries) => (err === 'early' && tries < DROP_RETRY.tries ? DROP_RETRY.ms : null);

/** What the drop meter reads once the drop sets: the depth (m) of the band the line fishes. */
export const bandLabel = (band) => DEPTH.m[band] + ' m';

/**
 * What the server's answer `r` to a drop sent `tries` retries ago for line `sent` does, with `live` the line out now
 * and `band` the band shown: { stale } when the line it was for is gone, { band } (the server's `dd` once it confirms,
 * band 0 too), { retry } (ms, depth.js dropRetry), or { dead, cut } when the server holds no drop for it (`cut`: the
 * line is reeled in too, unless the server had no line).
 */
export function dropAnswer(r, tries, sent, live, band) {
  if (live !== sent) return { stale: true };
  if (r.ok) return { band: Number.isInteger(r.line?.dd) ? r.line.dd : band };
  const retry = dropRetry(r.err, tries);
  if (retry != null) return { retry };
  return { dead: true, cut: r.err !== 'no_line' };
}

/**
 * The chip over a Deep-Sea line with nothing live on it: '' while a line is out or still waiting on the server
 * (`live`), 'Line gone' (snapped or cut), 'Bait lost' (a fish took it, `gear` 'bare'), else 'Reel in' (the bait is
 * still on, but the server refused the cast or holds no drop for it).
 */
export const deepChip = (live, gear) => (live ? '' : gear === 'gone' ? 'Line gone' : gear === 'bare' ? 'Bait lost' : 'Reel in');

/** How long (ms) a hold can run with `depth` m of line out before it overruns. */
export const overrunAt = (depth) => Math.max(0, SPOOL.limit - SPOOL.slope * depth);

/** The band a depth (m) is in. */
export const bandAt = (depth) => DEPTH.m.slice(1).filter((m) => depth >= m).length;

/**
 * Plays a drop's holds `h` ([down, up] ms after the cast, in order; an `up` of null is still held) up to `upto` ms
 * after the cast: { depth (m), band, stop (ms after the cast the drop sets), tangle, on (when the hold still running
 * began counting, or null) }. A hold counts from the splash and from `regrip` after the last release, and stops at
 * the drift.
 */
export function spoolOf(h, upto = Infinity) {
  const end = Math.min(upto, DROP_END);
  let depth = 0, free = DEPTH.splash, on = null;
  for (const [down, up] of h.slice(0, SPOOL.holds)) {
    const t0 = Math.max(down, free);
    if (t0 >= end) break;
    if (up != null && up <= t0) {
      free = Math.max(free, up + SPOOL.regrip);
      continue;
    }
    const lim = overrunAt(depth), snap = t0 + lim;
    if ((up ?? Infinity) > snap && snap < DROP_END && snap <= upto) {
      depth += SPOOL.gain * lim * lim;
      return { depth, band: Math.max(0, bandAt(depth) - 1), stop: snap, tangle: true, on: null };
    }
    const t1 = Math.min(up ?? Infinity, end);
    depth += SPOOL.gain * (t1 - t0) ** 2;
    if (up == null || up > end) {
      on = t0;
      break;
    }
    free = up + SPOOL.regrip;
  }
  return { depth, band: bandAt(depth), stop: DROP_END, tangle: false, on };
}

/** A drop's holds as sent (`h`), cleaned: [down, up] pairs of whole ms, 0 ≤ down < up ≤ `upto`, in order and apart, at most SPOOL.holds. */
export function holdsOf(h, upto) {
  const out = [];
  if (!Array.isArray(h)) return out;
  for (const p of h) {
    if (out.length >= SPOOL.holds || !Array.isArray(p)) break;
    const [down, up] = p.map((v) => Math.round(Number(v)));
    if (!(down >= 0 && up > down && up <= upto) || (out.length && down < out.at(-1)[1])) break;
    out.push([down, up]);
  }
  return out;
}

const step = (k, band) => 1 + ((DEPTH.deep[k] - 1) * Math.min(BANDS, Math.max(0, band | 0))) / BANDS;

/** Band `band`'s tier weight multipliers, Common up to Legendary. */
export const tiersAt = (band) => DEPTH.deep.tiers.map((_, t) => 1 + ((DEPTH.deep.tiers[t] - 1) * Math.min(BANDS, Math.max(0, band | 0))) / BANDS);
/**
 * A deep fish's size (share of its species' range, roddata.js deep) at band `band`, from its rolled size `size` and a
 * fresh roll `v`: grown by an exponential tail, then eased past `over` toward `cap` so the heaviest are very rare.
 */
export function growAt(band, size, v, over, cap) {
  const x = size * (1 + DEPTH.deep.grow * (Math.min(BANDS, Math.max(0, band | 0)) / BANDS) * -Math.log(1 - v));
  return x <= over ? x : over + (cap - over) * (1 - Math.exp(-(x - over) / (cap - over)));
}

/** Band `band`'s catch bar fill multiplier. */
export const paceAt = (band) => step('pace', band);
/** How much longer than par a fight at band `band` runs. */
export const stretchAt = (band) => 1 / paceAt(band);
/** Band `band`'s bite wait multiplier. */
export const waitAt = (band) => step('wait', band);

/** Bite plan `b` (ms after the cast) for a drop that stops `stop` ms after the cast: no nibble or bite before it or within DEPTH.settle of it. */
export function afterDrop(b, stop) {
  const o = Math.max(0, stop + DEPTH.settle - b.at);
  return { ...b, at: b.at + o, nib: b.nib.map((t) => t + o).filter((t) => t > stop + DEPTH.settle) };
}

/**
 * Other rods in the deep sea (roddata.js `sea`; the starter rod plays STARTER_SEA, and a rod without one fishes there as
 * before, PLAIN_SEA). They can't drop, so they fish at their `band`, which weights and grows their catch as a drop to it
 * would, toward REACH_CAP times the record at most (the Deep-Sea Rod alone reaches past it). A rod's `snap` scales
 * SNAP, a hooked fish's chance a second, by tier, of parting the line; `sea: false` can't be cast out there at all.
 */
export const STARTER_SEA = { band: 0, snap: 1 }, PLAIN_SEA = { band: 0, snap: 0 };
export const REACH_CAP = 1.3;
export const SNAP = [0, 0.001, 0.003, 0.006, 0.012];

/** What `rod` (roddata.js, null for the starter) does in the deep sea: { band, snap }, or null where it can't be cast. */
export const seaOf = (rod) => (rod?.deep ? { band: BANDS, snap: 0 } : rod?.sea === false || rod?.scrap ? null : rod?.sea ?? (rod ? PLAIN_SEA : STARTER_SEA));

/** When (ms after the hook) a deep-sea fight of tier `tier` on `rod` parts the line, rolled with `rand`; null if it never does. */
export function snapMs(rod, tier, rand) {
  const h = (SNAP[tier] ?? 0) * (seaOf(rod)?.snap ?? 0);
  return h > 0 ? Math.round((-Math.log(1 - rand()) / h) * 1000) : null;
}
