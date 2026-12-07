// Courier (server/courier.js, ui/phone/courier.js): delivery jobs from a real food or shop place to a real residence or
// landmark. The server rolls each account's board every RULES.window, holds the job, and checks the region's fix at the
// pickup and the dropoff. Pay is prices.js COURIER. Coordinates are world metres [x, z]; `r` is how near counts.

/** Where orders are picked up: storefronts and stands. */
export const PICKUPS = [
  { id: 'bluechip', name: 'Blue Chip Cafe', at: [-391.7, -644.9] },
  { id: 'bookstore', name: 'UBC Bookstore', at: [-448.7, -502.2] },
  { id: 'gagemart', name: 'Gage Mini Mart', at: [-420.7, -992.5] },
  { id: 'noodle', name: 'Grand Noodle Emporium', at: [-397.2, -712] },
  { id: 'mercante', name: 'Mercante', at: [-761.3, -356.9] },
  { id: 'loafe', name: 'Loafe', at: [-409.3, -584.3] },
  { id: 'greatdane', name: 'Great Dane Coffee', at: [-455.6, -1058.8] },
  { id: 'agora', name: 'Agora', at: [-476.5, -50.1] },
  { id: 'beanaround', name: 'Bean Around The World', at: [-260.8, 183.5] },
  { id: 'koernerspub', name: "Koerner's Pub", at: [-987.2, -883.4] },
  { id: 'saveon', name: 'Save-On-Foods', at: [551.6, 638] },
  { id: 'farmgate', name: 'Farm Gate Produce', at: [536, 1090] },
];

/** Where orders go: residence doors and landmarks. */
export const DROPOFFS = [
  { id: 'totem', name: 'Totem Park', at: [-640, 206.2] },
  { id: 'vanier', name: 'Place Vanier', at: [-990, -386.8] },
  { id: 'orchard', name: 'Orchard Commons', at: [-468.2, 48.7] },
  { id: 'gage', name: 'Walter Gage', at: [-395.3, -1018.1] },
  { id: 'brock', name: 'Brock Commons', at: [-503.6, -1005.6] },
  { id: 'ponderosa', name: 'Ponderosa Commons', at: [-819.6, -380.5] },
  { id: 'fairview', name: 'Fairview Crescent', at: [300.7, -263.2] },
  { id: 'wesbrook', name: 'Wesbrook Village', at: [713.3, 585.5] },
  { id: 'fountain', name: 'Martha Piper Fountain', at: [-602.8, -474.5], r: 18 },
  { id: 'koerner', name: 'Koerner Library', at: [-773.3, -678.2], r: 40 },
  { id: 'moa', name: 'Museum of Anthropology', at: [-1107.7, -990.9], r: 45 },
  { id: 'rosegarden', name: 'Rose Garden', at: [-867.9, -976], r: 30 },
  { id: 'wargym', name: 'War Memorial Gym', at: [-247.5, -681.7], r: 40 },
  { id: 'market', name: 'Wreck Beach Night Market', at: [-1258, -112], r: 25 },
];

/**
 * Job tiers by straight-line distance [min, max) in m: `year` is the Transcript standing that opens it, `slots` how many
 * the board offers, `pace` the m/s the par time allows on the leg from pickup to dropoff, plus `grace` ms.
 */
export const TIERS = {
  near: { name: 'Nearby', min: 250, max: 700, year: 1, slots: 3, pace: 4 },
  mid: { name: 'Across campus', min: 700, max: 1600, year: 2, slots: 2, pace: 7 },
  far: { name: 'Far', min: 1600, max: 3200, year: 3, slots: 1, pace: 9 },
};

/**
 * window: how long a board lasts (ms); reach: metres from a stop that count, unless the stop sets `r`; fixMs: the oldest
 * region fix accepted; pickMs: from taking a job to picking it up; grace: added to every par; late: a drop up to this
 * many pars pays the late share, later expires; bus: the shortest leg (ms) that a bus ride may make faster than any
 * vehicle; coolMs: a dropped job's tier rests this long.
 */
export const RULES = { window: 15 * 60e3, reach: 12, fixMs: 5000, pickMs: 10 * 60e3, grace: 20e3, late: 2, bus: 15e3, coolMs: 3 * 60e3 };

export const STOPS = Object.fromEntries([...PICKUPS, ...DROPOFFS].map((s) => [s.id, s]));
export const distOf = (a, b) => Math.round(Math.hypot(STOPS[a].at[0] - STOPS[b].at[0], STOPS[a].at[1] - STOPS[b].at[1]));
/** The par time of a leg in ms. */
export const parOf = (tier, dist) => Math.round((dist / TIERS[tier].pace) * 1000 + RULES.grace);
export const tierOf = (dist) => Object.keys(TIERS).find((t) => dist >= TIERS[t].min && dist < TIERS[t].max) || null;
/** Every pickup → dropoff pair by tier, in a fixed order. */
export const PAIRS = Object.fromEntries(Object.keys(TIERS).map((t) => [t, PICKUPS.flatMap((p) => DROPOFFS.filter((d) => tierOf(distOf(p.id, d.id)) === t).map((d) => [p.id, d.id]))]));
