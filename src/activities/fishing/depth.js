/**
 * Depth control: the Deep-Sea Rod's drop in the deep sea (roddata.js deep). After the splash the sinker free-falls and
 * the metered braid's colour marks run off the spool, `gap` ms apart and quickening; a thumb on the spool within `tol`
 * ms of each mark lets it run one band deeper. The first mark missed, or a thumb off a mark, stops the drop there.
 * Pure data and rules: the client (fishing.js) and the server (economy/actions.js 'drop') both run depthOf on the same
 * taps, and the server counts only taps it could have seen by the time the drop reaches it.
 *
 * `splash` ms after the cast the first mark's gap starts; `m` the depth (m) each band shows. From band 0 to the deepest,
 * each step goes an equal share of the way to `deep`: `tiers` multiplies the tier weights (Common up to Legendary),
 * `grow` the size's log-tailed growth (growAt), `pace` the catch bar's fill (par stretches by 1 / pace) and `wait` the
 * bite wait. The wait runs from the cast, but
 * nothing nibbles or bites before the drop stops or within `settle` ms of it, so the taps that worked the drop can't strike.
 */
export const DEPTH = {
  splash: 700,
  gap: [900, 800, 720, 650],
  tol: 170,
  settle: 1200,
  m: [60, 120, 180, 240, 300],
  deep: { tiers: [0.9, 1, 1.05, 1.1, 1], grow: 0.5, pace: 0.8, wait: 1.15 },
};

/** The deepest band. */
export const BANDS = DEPTH.gap.length;

/** When mark `i` (0-based) runs off the spool, in ms after the cast. */
export const markAt = (i) => DEPTH.splash + DEPTH.gap.slice(0, i + 1).reduce((a, b) => a + b, 0);

/** The last moment (ms after the cast) the drop can still be running. */
export const DROP_END = markAt(BANDS - 1) + DEPTH.tol;

/** The band a drop's thumb taps `w` (cleaned, ms after the cast, tackle.js workOf) reach: marks hit in a row from the first. */
export function depthOf(w) {
  let band = 0;
  for (const t of w) {
    if (band >= BANDS || Math.abs(t - markAt(band)) > DEPTH.tol) break;
    band++;
  }
  return band;
}

/** When (ms after the cast) a drop that reached `band` with taps `w` stops: on the last mark, or once the next one has passed. */
export const stopAt = (band, w) => (band >= BANDS ? w[band - 1] : Math.min(markAt(band) + DEPTH.tol, w.find((t) => t > (band ? w[band - 1] : -1)) ?? Infinity));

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
