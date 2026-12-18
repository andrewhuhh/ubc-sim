// Courier (server/courier.js, ui/phone/courier.js): delivery jobs from a real food or shop place to a real residence or
// landmark. The server rolls each account's board every RULES.window, holds the job, and checks the region's fix at the
// pickup and the dropoff. Pay is prices.js COURIER. Coordinates are world metres [x, z]: `at` is the place (its distance
// sets the tier and pay), `hand` [x, z, heading in degrees] where its sender or recipient stands on open ground
// (tools/courier-check.mjs). A pickup or drop counts within RULES.reach of the `hand`.

/** Where orders are picked up: storefronts and stands. */
export const PICKUPS = [
  { id: 'bluechip', name: 'Blue Chip Cafe', at: [-391.7, -644.9], hand: [-404.2, -639.4, -68] },
  { id: 'bookstore', name: 'UBC Bookstore', at: [-448.7, -502.2], hand: [-455.2, -520.2, -157] },
  { id: 'gagemart', name: 'Gage Mini Mart', at: [-420.7, -992.5], hand: [-420.7, -992.5, -68] },
  { id: 'noodle', name: 'Grand Noodle Emporium', at: [-397.2, -712], hand: [-405.7, -721, -157] },
  { id: 'mercante', name: 'Mercante', at: [-761.3, -356.9], hand: [-759.3, -357.9, 113] },
  { id: 'loafe', name: 'Loafe', at: [-409.3, -584.3], hand: [-408.8, -581.8, 23] },
  { id: 'greatdane', name: 'Great Dane Coffee', at: [-455.6, -1058.8], hand: [-453.1, -1053.8, 22] },
  { id: 'agora', name: 'Agora', at: [-476.5, -50.1], hand: [-480, -44.1, -68] },
  { id: 'beanaround', name: 'Bean Around The World', at: [-260.8, 183.5], hand: [-256.8, 181.5, 113] },
  { id: 'koernerspub', name: "Koerner's Pub", at: [-987.2, -883.4], hand: [-989.2, -886.9, -158] },
  { id: 'saveon', name: 'Save-On-Foods', at: [551.6, 638], hand: [548.6, 631.5, -158] },
  { id: 'farmgate', name: 'Farm Gate Produce', at: [536, 1090], hand: [536, 1090, 158] },
];

/** Where orders go: residence doors and landmarks. */
export const DROPOFFS = [
  { id: 'totem', name: 'Totem Park', at: [-640, 208.2], hand: [-640, 208.2, 0] },
  { id: 'vanier', name: 'Place Vanier', at: [-990, -386.8], hand: [-990, -386.8, 0] },
  { id: 'orchard', name: 'Orchard Commons', at: [-468.2, 48.7], hand: [-468.2, 48.7, -157] },
  { id: 'gage', name: 'Walter Gage', at: [-395.3, -1018.1], hand: [-395.3, -1018.1, 0] },
  { id: 'brock', name: 'Brock Commons', at: [-503.6, -1005.6], hand: [-503.6, -1005.6, 0] },
  { id: 'ponderosa', name: 'Ponderosa Commons', at: [-819.6, -380.5], hand: [-819.6, -380.5, 0] },
  { id: 'fairview', name: 'Fairview Crescent', at: [300.7, -263.2], hand: [300.7, -263.2, 0] },
  { id: 'wesbrook', name: 'Wesbrook Village', at: [713.3, 585.5], hand: [713.3, 585.5, 0] },
  { id: 'fountain', name: 'Martha Piper Fountain', at: [-602.8, -474.5], hand: [-620.8, -483, -113] },
  { id: 'koerner', name: 'Koerner Library', at: [-773.3, -678.2], hand: [-781.3, -672.2, -68] },
  { id: 'moa', name: 'Museum of Anthropology', at: [-1107.7, -990.9], hand: [-1124.7, -1007.9, -135] },
  { id: 'rosegarden', name: 'Rose Garden', at: [-867.9, -976], hand: [-869.9, -979, -158] },
  { id: 'wargym', name: 'War Memorial Gym', at: [-247.5, -681.7], hand: [-263, -691.2, -157] },
  { id: 'market', name: 'Wreck Beach Night Market', at: [-1258, -112], hand: [-1258, -112, 0] },
];

/**
 * Job tiers by straight-line distance [min, max) in m: `level` is the gameplay level that opens it, `slots` how many
 * the board offers, `pace` the m/s the par time allows on the leg from pickup to dropoff, plus `grace` ms.
 */
export const TIERS = {
  near: { name: 'Nearby', min: 250, max: 700, level: 1, slots: 3, pace: 4 },
  mid: { name: 'Across campus', min: 700, max: 1600, level: 3, slots: 2, pace: 7 },
  far: { name: 'Far', min: 1600, max: 3200, level: 5, slots: 1, pace: 9 },
};

/**
 * window: how long a board lasts (ms); reach: metres from a stop's sender or recipient that count; fixMs: the oldest
 * region fix accepted; pickMs: from taking a job to picking it up; grace: added to every par; late: a drop up to this
 * many pars pays the late share, later expires; coolMs: a dropped job's tier rests this long.
 */
export const RULES = { window: 15 * 60e3, reach: 12, fixMs: 5000, pickMs: 10 * 60e3, grace: 20e3, late: 2, coolMs: 3 * 60e3 };

export const STOPS = Object.fromEntries([...PICKUPS, ...DROPOFFS].map((s) => [s.id, s]));
export const distOf = (a, b) => Math.round(Math.hypot(STOPS[a].at[0] - STOPS[b].at[0], STOPS[a].at[1] - STOPS[b].at[1]));
/** The par time of a leg in ms. */
export const parOf = (tier, dist) => Math.round((dist / TIERS[tier].pace) * 1000 + RULES.grace);
/**
 * Speed medals for a leg (ms from pickup): Gold and Silver at `share` of the par above a `floor`, rounded to `step`.
 * Bronze is on time (within par). Placeholder cutoffs from straight-line pars until real paths are calibrated.
 */
export const MEDALS = { floor: 10e3, step: 5e3, gold: 0.48, silver: 0.72 };
export const medalsOf = (par) => {
  const at = (k) => MEDALS.step * Math.round((MEDALS.floor + k * Math.max(0, par - MEDALS.floor)) / MEDALS.step);
  return { goldMs: at(MEDALS.gold), silverMs: at(MEDALS.silver) };
};
/** The medal a quoted job earns `ms` after pickup (`quote` from server/courier.js): gold, silver, on (in par) or late. */
export const medalAt = (quote, ms, par) => (ms <= quote.goldMs ? 'gold' : ms <= quote.silverMs ? 'silver' : ms <= par ? 'on' : 'late');
export const tierOf = (dist) => Object.keys(TIERS).find((t) => dist >= TIERS[t].min && dist < TIERS[t].max) || null;
/** Every pickup → dropoff pair by tier, in a fixed order. */
export const PAIRS = Object.fromEntries(Object.keys(TIERS).map((t) => [t, PICKUPS.flatMap((p) => DROPOFFS.filter((d) => tierOf(distOf(p.id, d.id)) === t).map((d) => [p.id, d.id]))]));
/** Where a stop's sender or recipient stands and faces: its `hand` [x, z, heading in degrees], else the stop itself. */
export const handOf = (id) => {
  const s = STOPS[id], [x, z, deg = 0] = s.hand || s.at;
  return { x, z, heading: (deg * Math.PI) / 180 };
};
/** First names a recipient goes by, picked by the job. */
export const NAMES = ['Maya', 'Arjun', 'Chloe', 'Daniel', 'Priya', 'Ethan', 'Sofia', 'Kenji', 'Amara', 'Lucas', 'Hana', 'Owen', 'Leila', 'Mateo', 'Grace', 'Ravi'];
