// Scheduled traffic as plain data: the buses and cars that drive the campus roads on a timetable every client
// derives from the server's clock (world/trafficplan.js plans the routes, world/traffic.js draws them).
// Points are campus metres [x, z]. An `edge` sits on the map's edge, where a vehicle drives off and comes back out
// of sight: the first point is where it arrives, the second (on a divided road) where it sets off again.

/**
 * How many vehicles run, their pace and their waits. Times are seconds, speeds m/s, `range` metres from the player.
 * `window` is how often each car rolls again whether it is out on the roads (world/trafficdensity.js), about a game hour.
 */
export const FLEET = {
  buses: 4,
  cars: 20,
  range: 320,
  window: 50,
  bus: { kind: 'bus', speed: 11, acc: 1.1, lat: 1.5, dwell: 12, hub: 30 },
  car: { speed: 13, acc: 2.2, lat: 2.2 },
  layover: 20,
  giveWay: [1.2, 3.5],
  stopSign: 2,
  calm: [4.2, 5.5],
  signal: 3,
};

const P = {
  uBlvdE: { edge: [[1925.2, -363.2], [1925.2, -378.1]] },
  w4thE: { edge: [[1925.2, -951.6]] },
  sixteenE: { edge: [[1925.2, 237.7], [1925.2, 219.7]] },
  swMarineSE: { edge: [[1483.5, 2211.5], [1534.5, 2211.5]] },
  nwMarineE: { edge: [[1925.2, -1751.2]] },
  wbThunderbird: { at: [181.6, -196.4] },
  wb16th: { at: [622.1, 577.5] },
  wbTriumf: { at: [922.6, 1432.6] },
  wbIona: { at: [-262.7, -1224] },
  chanHamber: { at: [519.1, -1373] },
  rossBirney: { at: [482.7, 972.4] },
  wbBirney: { at: [711.4, 740.1] },
  nwMarineW: { at: [-1150, -560] },
  westMall: { at: [-592, -16.4] },
  eastMall: { at: [-131.9, -2.4], r: 10 },
  agronomy: { at: [0.3, -190.7], r: 10 },
  thunderbird: { at: [87.4, -50.4], r: 10 },
  stadium: { at: [-167.1, 580.3], r: 10 },
  hampton: { at: [772, 252.7], r: 10 },
  osoyoos: { at: [605.9, 108.9], r: 10 },
  crookedBranch: { at: [799.9, -299.9], r: 10 },
  binning: { at: [981.1, 528.4], r: 10 },
  gray: { at: [741.1, 894.5], r: 10 },
  berton: { at: [594.4, 632.9], r: 10 },
  ross: { at: [387.9, 919], r: 10 },
  toronto: { at: [435.4, -579.3], r: 10 },
  westernPkwy: { at: [27, -681.4], r: 10 },
  allison: { at: [88.8, -821.3], r: 10 },
  acadia: { at: [227.5, -1185.6], r: 10 },
  wycliffe: { at: [198.8, -1310.6], r: 10 },
};

/**
 * Driveways where a car ends a trip and parks for `dwell` s before it leaves again (houses on University Hill and in
 * Wesbrook, from data/lots.json, facing the road): the driveway from the kerb to where its front-yard car would park (world/kerbside.js stops short
 * of the back-yard fence). It pulls in nose first and backs out.
 */
const D = {
  acadia: { park: [232.4, -1187, 234.8, -1187.6, 240.4, -1189.7, 247.1, -1192.8], dwell: 200 },
  wycliffe: { park: [91.5, -1305.9, 91.3, -1294.9], dwell: 260 },
  allison: { park: [-50.1, -1304.9, -64.7, -1301.2], dwell: 150 },
  berton: { park: [864.9, 491.9, 871.7, 506.8], dwell: 180 },
};

/** The 99 B-Line stand at the west end of University Boulevard: buses turn at the end of the road and load on the way out, and the route board's UBC Exchange stop (world/busstops.js) stands beside it at `stand`. */
export const HUB = {
  stop: 'UBC Exchange',
  hold: [-305, -598],
  stand: [-300, -585],
  route: [{ at: [-342.5, -596.3], r: 0, back: true }],
};

const WESBROOK = ['Wesbrook Mall at 2100 Block', 'Wesbrook Mall at Agronomy Rd', 'Wesbrook Mall at Thunderbird Blvd', 'Wesbrook Mall at 2900 Block', 'Wesbrook Mall at Hampton Place', 'Wesbrook Mall at West 16th Ave'];
const UBLVD = ['University Blvd at Allison Rd', 'University Blvd at Acadia Rd', 'University Blvd at 5300 Block', 'University Blvd at 5100 Block'];

/**
 * The real routes that serve campus, run from the UBC Exchange loop and back. `to` is the sign on the way out (the
 * way back reads UBC), `route` the points it passes after the loop, `stops` the campus stops it serves (data.stops
 * names), and `turn` the point of a campus-only loop where the sign turns back to UBC.
 */
export const LINES = {
  99: { to: 'B-Line Commercial-Broadway', route: [P.uBlvdE], stops: [] },
  49: { to: 'Metrotown Stn', route: [P.wbThunderbird, P.wb16th, P.wbTriumf, P.swMarineSE, P.wbTriumf, P.wb16th, P.wbThunderbird], stops: [...WESBROOK, 'Wesbrook Mall at Birney Ave', 'Wesbrook Mall at Triumf Centre', 'Southwest Marine Dr at Wesbrook Mall'] },
  84: { to: 'VCC-Clark Stn', route: [P.wbIona, P.chanHamber, P.w4thE, P.chanHamber, P.wbIona], stops: ['Wesbrook Mall at Iona Dr', 'Chancellor Blvd at Western Pkwy', 'Chancellor Blvd at Allison Rd', 'Chancellor Blvd at Hamber Rd'] },
  33: { to: '29th Ave Stn', route: [P.wbThunderbird, P.wb16th, P.sixteenE, P.wb16th, P.wbThunderbird], stops: [...WESBROOK, 'West 16th Ave at Pacific Spirit Park'] },
  4: { to: 'Powell', route: [P.uBlvdE], stops: UBLVD },
  25: { to: 'Brentwood Stn', route: [P.wbThunderbird, P.wb16th, P.sixteenE, P.wb16th, P.wbThunderbird], stops: [...WESBROOK, 'West 16th Ave at Pacific Spirit Park'] },
  14: { to: 'Hastings', route: [P.uBlvdE], stops: UBLVD },
  68: { to: 'Wesbrook Village', route: [P.wbThunderbird, P.wb16th, P.wbBirney, P.rossBirney, P.wb16th, P.wbThunderbird], stops: [...WESBROOK, 'Wesbrook Mall at Birney Ave', 'Ross Dr at Birney Ave'], turn: P.rossBirney },
};

/** Which lines run, in order: the first FLEET.buses of them get a bus. */
export const RUN = ['99', '49', '84', '33', '4', '25', '14', '68'];

/** Car trips, in order: the first FLEET.cars of them get a car, which drives its points round and round. */
export const CARS = [
  { kind: 'sedan', route: [P.uBlvdE, P.wbThunderbird, P.wb16th, P.sixteenE] },
  { kind: 'suv', route: [P.w4thE, P.wbIona, P.wbThunderbird, P.wbTriumf, P.swMarineSE] },
  { kind: 'compact', route: [P.nwMarineE, P.nwMarineW, P.swMarineSE] },
  { kind: 'minivan', route: [P.sixteenE, P.wb16th, P.wbThunderbird, P.uBlvdE] },
  { kind: 'pickup', route: [P.w4thE, P.chanHamber, P.wbIona, P.westMall, P.wbThunderbird, P.uBlvdE] },
  { kind: 'sedan', route: [P.swMarineSE, P.wbTriumf, P.wb16th, P.wbThunderbird, P.w4thE] },
  { kind: 'compact', route: [P.uBlvdE, P.wbIona, P.nwMarineE] },
  { kind: 'suv', route: [P.sixteenE, P.wbBirney, P.rossBirney, P.wb16th] },
  { kind: 'ev', route: [P.uBlvdE, P.wbThunderbird, P.thunderbird, P.eastMall, P.agronomy] },
  { kind: 'rideshare', route: [P.w4thE, P.toronto, P.westernPkwy, P.uBlvdE] },
  { kind: 'compact', route: [P.sixteenE, P.hampton, P.osoyoos, P.crookedBranch, P.uBlvdE] },
  { kind: 'sedan', route: [P.swMarineSE, P.binning, D.berton, P.gray, P.ross, P.wbTriumf] },
  { kind: 'ev', route: [P.nwMarineE, P.acadia, P.wbIona, P.uBlvdE] },
  { kind: 'rideshare', route: [P.uBlvdE, P.westMall, P.stadium, P.wb16th, P.sixteenE] },
  { kind: 'suv', route: [P.w4thE, P.acadia, P.wycliffe, D.wycliffe, P.chanHamber] },
  { kind: 'minivan', route: [P.sixteenE, P.berton, P.ross, P.wb16th] },
  { kind: 'rideshare', route: [P.uBlvdE, P.agronomy, P.thunderbird, P.wb16th, P.sixteenE] },
  { kind: 'ev', route: [P.w4thE, P.allison, D.allison, P.wbIona, P.chanHamber] },
  { kind: 'pickup', route: [P.nwMarineE, P.acadia, D.acadia, P.chanHamber, P.w4thE] },
  { kind: 'sedan', route: [P.sixteenE, P.hampton, P.wbThunderbird, P.uBlvdE] },
];

/**
 * How busy the roads are through the game day (core/gametime.js), as a share of the cars that run: one value per
 * hour, weekdays and weekends (world/trafficdensity.js).
 */
export const DENSITY = {
  weekday: [0.12, 0.08, 0.06, 0.06, 0.1, 0.25, 0.55, 0.9, 1, 0.8, 0.6, 0.6, 0.7, 0.65, 0.6, 0.75, 0.95, 1, 0.85, 0.6, 0.45, 0.35, 0.25, 0.18],
  weekend: [0.18, 0.12, 0.08, 0.06, 0.06, 0.1, 0.18, 0.3, 0.45, 0.55, 0.65, 0.7, 0.75, 0.75, 0.7, 0.7, 0.65, 0.6, 0.55, 0.45, 0.4, 0.35, 0.3, 0.22],
};

/** Who rides in a car: 1, 2 or 4 people, by weight. A rideshare's riders sit in the back. Buses carry 2 to 6 riders. */
export const RIDERS = { cars: [[1, 0.55], [2, 0.3], [4, 0.15]], bus: [2, 6] };

/** Length and width of each kind that drives (world/vehicles.js), so the plan can space them without three.js. */
export const SIZE = { bus: [12.2, 2.56], sedan: [4.6, 1.84], compact: [4.0, 1.78], suv: [4.75, 1.92], minivan: [5.1, 1.98], pickup: [5.35, 2.0], ev: [4.7, 1.86], rideshare: [4.6, 1.84] };
