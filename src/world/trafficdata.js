// Scheduled traffic as plain data: the buses and cars that drive the campus roads on a timetable every client
// derives from the server's clock (world/trafficplan.js plans the routes, world/traffic.js draws them).
// Points are campus metres [x, z]. An `edge` sits on the map's edge, where a vehicle drives off and comes back out
// of sight: the first point is where it arrives, the second (on a divided road) where it sets off again.

/** How many vehicles run, their pace and their waits. Times are seconds, speeds m/s, `range` metres from the player. */
export const FLEET = {
  buses: 4,
  cars: 6,
  range: 320,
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
};

/** The 99 B-Line stand at the west end of University Boulevard: buses turn at the end of the road and load on the way out. */
export const HUB = {
  stop: 'UBC Exchange',
  hold: [-305, -598],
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
];

/** Length and width of each kind that drives (world/vehicles.js), so the plan can space them without three.js. */
export const SIZE = { bus: [12.2, 2.56], sedan: [4.6, 1.84], compact: [4.0, 1.78], suv: [4.75, 1.92], minivan: [5.1, 1.98], pickup: [5.35, 2.0] };
