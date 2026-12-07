// Bus stop positions [name, x, z] from data/campus.json stops (world/busstops.js builds the stops from the same list),
// for code that cannot load the campus data, such as the server checking a Courier bus ride (server/courier.js).
// UBC Exchange stands at HUB.stand instead. server/test/courier.test.js checks this list against campus.json.
import { HUB } from './trafficdata.js';

/** How far from a listed stop a bus boarding or arrival may be (busstops.js moves a stop up to 16 m to clear ground). */
export const STOP_REACH = 30;

export const BUS_STOPS = [
  ['Agronomy Rd at West Mall', -611.2, 0.3],
  ['Chancellor Blvd at Allison Rd', -123, -1444.6],
  ['Chancellor Blvd at Hamber Rd', 493.6, -1370.5],
  ['Chancellor Blvd at Western Pkwy', -168.1, -1413.9],
  ['East Mall at Eagles Dr', 6, 271.5],
  ['Lower Mall at University Blvd', -841.5, -294.7],
  ['Northwest Marine Dr at Agronomy Rd', -762.4, 102],
  ['Northwest Marine Dr at Cecil Green Park Rd', -794.6, -1106.8],
  ['Northwest Marine Dr at East Mall', -731.7, -1133],
  ['Northwest Marine Dr at West Mall', -1016.9, -938.8],
  ['Ross Dr at Birney Ave', 499.2, 974.8],
  ['Southwest Marine Dr at Wesbrook Mall', 804.4, 1761.5],
  ['Stadium Rd at West Mall', -321.6, 609.4],
  ['Thunderbird Blvd at Eagles Dr', -232.4, 121.1],
  ['Thunderbird Blvd at Larkin Dr', -339.8, 157.1],
  ['UBC Exchange', -248.1, -722.3],
  ['University Blvd at 5100 Block', 1117.4, -330.4],
  ['University Blvd at 5300 Block', 653.1, -589.2],
  ['University Blvd at Acadia Rd', 378.6, -720.2],
  ['University Blvd at Allison Rd', 116, -708.8],
  ['Wesbrook Mall at 2100 Block', 35, -473.1],
  ['Wesbrook Mall at 2900 Block', 415.7, 191.7],
  ['Wesbrook Mall at Agronomy Rd', 73, -358.6],
  ['Wesbrook Mall at Birney Ave', 691, 718.2],
  ['Wesbrook Mall at Hampton Place', 475.4, 351.6],
  ['Wesbrook Mall at Iona Dr', -275.8, -1237.4],
  ['Wesbrook Mall at Thunderbird Blvd', 190.6, -192.2],
  ['Wesbrook Mall at Triumf Centre', 928.6, 1411.4],
  ['Wesbrook Mall at West 16th Ave', 629.5, 571.4],
  ['West 16th Ave at Pacific Spirit Park', 1593.6, 203.2],
  ['West Mall at Hawthorn Lane', -400.9, 311.7],
  ['West Mall at NW Marine Dr', -1025, -842.8],
].map(([n, x, z]) => (n === HUB.stop ? [n, HUB.stand[0], HUB.stand[1]] : [n, x, z]));

/** Whether (x, z) is within STOP_REACH of a bus stop. */
export const atStop = (x, z) => BUS_STOPS.some(([, sx, sz]) => Math.hypot(x - sx, z - sz) <= STOP_REACH);
