import { L1, C, X, Y, enclose, wall } from './plan.js';
import { shopBay, listed } from '../../kits/shopbay.js';
import { VENUES_OPEN } from '../../../activities/venues/venuedata.js';

// Level 1 (rooms 1xxx): the permit plan A201 with the AMS directory (2022), the 2025 Clubs Fair map and AMS and Ubyssey
// pages for today's tenants. Four glazed pods round the Upper Agora: the north-east pod along the east façade (1201
// WirelessWave, the north core, 1301 washroom, 1302 Kyros Kitchen in Blue Chip's old space, 1303 TeaDot, 1304
// Thirstyyy), the south-east pod (1312 Seoul Hotdog, Safewalk and Building Operations, washrooms, 1401 RBC, 1402
// Grocery Checkout, 1403 Number 5 Hair Salon), the oval north-west pod (1101 Honour Roll) and the south-west pod in
// the lower wing (Blue Chip Cafe since June 2024, the former Pie R Squared).

/** Pod fronts on the concourse: the north-east pod's glass, the south-east pod's. */
const NE = Y(27), SE = Y(26);
const LISTED = {
  thirstyyy: ['Thirstyyy', 'convenience', 'shop'],
  number5hairsalon: ['Number 5 Hair Salon', 'hairdresser', 'service'],
};
const key = (n) => n.toLowerCase().replace(/[^a-z0-9]/g, '');

/** The south-west pod's bay that Blue Chip Cookies' counter shift (venuedata BLUECHIP, its origin) fits out itself. */
export const BLUE_CHIP = [26.5, 42.1, 2, 20];

export function level1(room, shops, seed) {
  const find = (k) => shops.find((it) => key(it.shop.n).startsWith(k)) || (LISTED[k] ? listed(...LISTED[k]) : null);
  const bay = (k, s0, s1, front, back, i, o = {}) => {
    const it = find(k);
    if (it) shopBay(room, L1, [(s0 + s1) / 2, front], '+t', s1 - s0, front - back, it, { seed: seed + i, height: 3.8, ...o });
  };

  // North-east pod, north to south.
  bay('wirelesswave', X(8.5), X(15.5), NE, Y(17.5), 0);
  enclose(room, L1, [X(27), X(31), Y(19), NE], [[X(29), NE, 1.2]]);
  room.label(L1, [X(27), X(31), Y(19), NE], 'Washroom');
  enclose(room, L1, [X(27), X(31), Y(11.5), Y(19)], [[X(27), Y(15.5), 1.2]], { glass: true, color: C.charcoal });
  room.label(L1, [X(27), X(31), Y(11.5), Y(19)], 'Computer Clinic');
  bay('kyroskitchen', X(31), X(43), NE, Y(12.5), 1);
  bay('teadot', X(43), X(47.5), NE, Y(14), 2);
  bay('thirstyyy', X(47.5), X(51.5), NE, Y(14), 3);

  // South-east pod, north to south: Seoul Hotdog's counter, AMS Safewalk and Building Operations, the washrooms, Exit
  // Stair 2 (cores.js), RBC, Grocery Checkout and Number 5 Hair Salon.
  bay('seoulhotdog', X(57.5), X(61), SE, Y(13), 4);
  for (const [s0, s1, name] of [[X(61), X(63.5), 'AMS Safewalk'], [X(63.5), X(68), 'Building Operations'], [X(68), X(72.5), 'Washrooms']]) {
    enclose(room, L1, [s0, s1, Y(13), SE], [[(s0 + s1) / 2, SE, 1.2]]);
    room.label(L1, [s0, s1, Y(13), SE], name);
  }
  bay('rbc', X(78), X(86), SE, Y(14), 5);
  bay('grocerycheckout', X(86), X(95.5), SE, Y(13), 6);
  bay('number5hairsalon', X(95.5), 44.6, SE, Y(18), 7);

  // North-west pod: Honour Roll (1101), its kitchen behind the counter and Exit Stair 4.
  const roll = find('honourroll');
  if (roll) shopBay(room, L1, [X(18.5), Y(38.5)], '+s', Y(44) - Y(33), X(18.5) + 44.6, roll, { seed: seed + 8, height: 3.8 });

  // South-west pod (the wing): Blue Chip Cafe at the former Pie R Squared, open to the Upper Agora. While the venues are
  // open the counter shift fits it out; otherwise the shop system seats its counter.
  const [b0, b1, c0, c1] = BLUE_CHIP;
  wall(room, L1, b0, c0, b1, c0, { color: C.wall });
  wall(room, L1, b1, c0, b1, c1, { color: C.wall });
  wall(room, L1, b1, c1, b0, c1, { color: C.wall });
  const chip = !VENUES_OPEN && find('bluechipcafe');
  if (chip) shopBay(room, L1, [b0, (c0 + c1) / 2], '-s', c1 - c0, 8, chip, { seed: seed + 9, height: 3.8, walls: false });
  else room.label(L1, BLUE_CHIP, 'Blue Chip Cafe');
  room.label(L1, [-31, 13, -8, -4.5], 'Upper Agora');

  // Upper Agora seating: tables between the south-east stair and Blue Chip, and along the north concourse.
  const r = room.rand;
  for (const [s, t] of [[23, 13], [23, 16.5], [23, 20], [-32, -5.5], [-28.5, -5.5]]) {
    const rot = r() < 0.5 ? 0 : Math.PI / 2;
    room.prop('nestTable', s, t, L1, { rot });
    for (const [ds, a] of [[0.65, Math.PI], [-0.65, 0]]) {
      const [cs, ct] = rot ? [s + ds, t] : [s, t + ds];
      room.prop('nestChair', cs, ct, L1, { rot: a + rot, color: [C.red, C.orange, C.charcoal][Math.min(2, Math.floor(r() * 2.6))], solid: false });
      if (r() < 0.4) room.spot('seat', cs, ct, L1, { heading: a + rot });
    }
  }
  for (const [s, t] of [[-36, 20.5], [-33.5, 20.5], [-31, 20.5]]) room.prop('nestBooth', s, t, L1, { color: C.red, rot: Math.PI });
  for (let s = -36; s <= 40; s += 9) room.light(s, -6, L1, { power: (s + 36) % 18 ? 0 : 0.35, range: 10, w: 0.6, d: 0.6, color: '#fff1d6' });
}
