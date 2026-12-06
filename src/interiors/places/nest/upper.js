import { L2, L3, L4, C, X, Y, enclose, sign } from './plan.js';

// Levels 2-4 from the permit plans A202-A204, checked against the AMS building directory (2022), the AMS room-booking
// pages and the 2025 Clubs Fair map. The upper floors overhang the Level 1 footprint to the east by up to 8 m (the
// separate OSM overhang part), so the east-façade strips (the East Lounge, the Level 2 study rooms, the Ubyssey's
// outer half) fall outside this interior and the east rooms end at the footprint's wall.

/** Level 2's north end: the UBC Dance Club's floor (venuedata DANCE) in the Movement Studio (2301). */
export const STUDIO = [-44.6, -13.8, -23.6, -6];

/** A row of rooms [s0, s1, label] between t0 and t1, each with a door on the front line at t (facing the atrium). */
function row(room, level, list, t0, t1, front, o = {}) {
  for (const [s0, s1, name] of list) {
    enclose(room, level, [s0, s1, t0, t1], [[(s0 + s1) / 2, front, 1.1]], o);
    if (name) room.label(level, [s0, s1, t0, t1], name);
  }
}

function tables(room, level, list, color = C.orange) {
  for (const [s, t] of list) {
    room.prop('nestTable', s, t, level);
    room.prop('nestChair', s, t + 0.65, level, { rot: Math.PI, color, solid: false });
    room.prop('nestChair', s, t - 0.65, level, { color, solid: false });
    room.spot('seat', s, t + 0.65, level, { heading: Math.PI });
  }
}

function level2(room) {
  room.label(L2, STUDIO, 'Movement Studio');
  room.wall(L2, STUDIO[1], -23.6, STUDIO[1], -9, { color: C.wall });
  row(room, L2, [[STUDIO[1], X(47), '2306'], [X(47), X(53), '2309'], [X(53), X(60), '2311'], [X(60), X(68), '2314']], -23.6, -9, -9);
  row(room, L2, [[X(68), X(72.5), 'Washrooms']], -23.6, -9, -9);
  row(room, L2, [[X(78), X(85), 'Boardrooms']], -23.6, -11.1, -11.1);

  // The Great Hall (2404): a double-height ballroom at the south-east, its foyer (2410) by the south core.
  const hall = [X(85), 44.6, -23.6, Y(24)];
  room.hole(L3, hall);
  room.slab('hallFloor', hall, { color: '#b07a45', under: C.soffit, y: room.ly(L2) + 0.01 });
  room.wall(L2, hall[0], hall[2], hall[0], hall[3], { color: C.woodLight, h: room.top(L3) - room.ly(L2), gaps: [[(hall[3] - hall[2]) / 2, 2.4]] });
  room.wall(L2, hall[0], hall[3], hall[1], hall[3], { color: C.woodLight, h: room.top(L3) - room.ly(L2), gaps: [[8, 2.4]] });
  room.box(hall[1] - 0.6, (hall[2] + hall[3]) / 2, room.ly(L2), 0.8, 1.1, 6, C.woodDark, { solid: true });
  for (let s = hall[0] + 2.5; s < hall[1]; s += 4) room.light(s, (hall[2] + hall[3]) / 2, L3, { power: s < hall[0] + 3 ? 0.4 : 0, range: 12, w: 1.4, d: 1.4, color: '#ffe2b0' });
  room.label(L2, hall, 'Great Hall');
  room.label(L2, [X(91.5), 44.6, Y(24), -0.8], 'Great Hall foyer');

  // North-west: bookable rooms 2131-2132, the Hatch Art Gallery (2126) and the Resource Groups' offices.
  row(room, L2, [[-44.6, X(15) - 4.4, '2132'], [X(15) - 4.4, X(15), '2131']], Y(31), Y(42), Y(31));
  enclose(room, L2, [X(15), X(26), Y(31), Y(42)], [[X(26), Y(36), 2.4]], { color: C.white });
  room.label(L2, [X(15), X(26), Y(31), Y(42)], 'Hatch Art Gallery');
  for (let t = Y(32.5); t < Y(41); t += 2.6) room.box(X(15) + 0.12, t, room.ly(L2) + 1.1, 0.04, 1.2, 1.6, ['#c84a3a', '#2f62b0', '#e0b13a', '#3d8b5a'][Math.round(t) & 3]);
  room.wall(L2, X(26), Y(42), X(26), 23.6, { color: C.wall, gaps: [[3, 1.4]] });
  room.wall(L2, -44.6, Y(42), X(26), Y(42), { color: C.wall });
  room.label(L2, [-44.6, X(26), Y(42), 23.6], 'Resource Groups');

  // South-west, in the wing: medium rooms 2514-2528 and meeting rooms 2504-2508 above Blue Chip.
  row(room, L2, [[X(68.5), X(76), '2514'], [X(76), X(84), '2515']], Y(32), Y(41), Y(32));
  row(room, L2, [[X(68.5), X(76), '2521'], [X(76), X(84), '2528']], Y(43), Y(52), Y(43));
  row(room, L2, [[X(88), 44.6, '2504']], Y(38), Y(46), Y(38));
  row(room, L2, [[X(88), 44.6, '2506']], Y(46), Y(52), Y(46));
  row(room, L2, [[X(88), 44.6, '2508']], Y(52), Y(58), Y(52));
  room.label(L2, [-22, 13.1, 21, 23.6], 'Bridge Lounge');
  tables(room, L2, [[-18, 22.3], [-12, 22.3], [-6, 22.3], [0, 22.3], [6, 22.3]], C.charcoal);
}

function level3(room) {
  // North: the club lounge (3206) by the north core, then rows of club rooms (3301-3312) along the east side, IT (34xx).
  room.label(L3, [-44.6, X(16), -23.6, -8], 'Club Lounge');
  for (const [s, t] of [[-42, -20], [-39, -20], [-42, -12], [-39, -12]]) room.prop('nestBooth', s, t, L3, { color: C.orange });
  const clubs = [];
  for (let s = X(30); s < X(66) - 0.5; s += 3.6) clubs.push([s, Math.min(s + 3.6, X(66)), null]);
  row(room, L3, clubs, -23.6, -8, -8, { color: C.white });
  room.label(L3, [X(30), X(66), -23.6, -8], 'Club rooms');
  row(room, L3, [[X(78), X(85), 'AMS IT']], -23.6, -8, -8);

  // North-west: SASC (3130), Health & Dental (3127), the archive (3126), Peer Support (3125), AMS Services (3107).
  row(room, L3, [[-44.6, X(18), 'SASC'], [X(18), X(22), 'Health & Dental']], Y(31), Y(37), Y(31));
  row(room, L3, [[X(9), X(22), 'AMS archive']], Y(37), Y(41), Y(41));
  row(room, L3, [[X(14), X(23), 'Peer Support']], Y(43), Y(47), Y(47));
  room.wall(L3, X(26), Y(48), X(26), 23.6, { color: C.wall, windows: [0.9, 2.6], gaps: [[2.5, 1.6]] });
  room.label(L3, [-44.6, X(26), Y(48), 23.6], 'AMS Services');

  // South-west: the AMS main office (3500), its reception beside the south-east core, filling the wing.
  room.wall(L3, 13.4, -0.4, 13.4, 26.8, { color: C.wall, windows: [0.9, 2.6], gaps: [[6, 1.6]] });
  room.wall(L3, 13.4, -0.4, 44.6, -0.4, { color: C.wall, windows: [0.9, 2.6], gaps: [[X(75) - 13.4, 2]] });
  room.box(X(75), 1.4, room.ly(L3), 3.2, 1.05, 0.7, C.woodLight, { solid: true });
  room.spot('counter', X(75), 2.2, L3, { heading: 0 });
  sign(room, L3, X(75), -0.3, 0, -1, 2.4, C.blue);
  room.label(L3, [13.4, 44.6, -0.4, 26.8], 'AMS Office');
  room.label(L3, [-22, 13.1, 21, 23.6], 'Bridge Lounge');
}

function level4(room) {
  // North-east: the GSS Loft (4202); the Michael Kingsmill Forum (4301) and club rooms (4302-4308) along the east.
  enclose(room, L4, [-44.6, X(16), -23.6, -8], [[X(12), -8, 1.6]], { glass: true, color: C.woodLight });
  room.label(L4, [-44.6, X(16), -23.6, -8], 'GSS Loft');
  enclose(room, L4, [X(28), X(40), -23.6, -8], [[X(34), -8, 2]], { color: C.woodDark });
  room.box((X(28) + X(40)) / 2, -22.6, room.ly(L4), 7, 0.3, 1.6, C.woodDark, { solid: true });
  for (let k = 0; k < 6; k++) for (let s = X(28) + 1.2; s < X(40) - 1; s += 0.7) room.prop('nestChair', s, -19.6 + k * 1.6, L4, { rot: Math.PI, color: C.red, solid: false });
  room.label(L4, [X(28), X(40), -23.6, -8], 'Michael Kingsmill Forum');
  const clubs = [];
  for (let s = X(43); s < X(66) - 0.5; s += 4.1) clubs.push([s, Math.min(s + 4.1, X(66)), null]);
  row(room, L4, clubs, -21.4, -8, -8, { color: C.white });
  room.label(L4, [X(43), X(66), -21.4, -8], 'Club rooms');

  // South-east: the former Osprey childminding space (4406), an AMS bookable room since 2025.
  enclose(room, L4, [X(80), X(92), -21.4, -7.5], [[X(80), -14, 1.6]], { color: C.white });
  room.label(L4, [X(80), X(92), -21.4, -7.5], 'Bookable room 4406');

  // North-west: the Gallery Patio & Lounge (4101, the former Perch) with its bar, then the patio along the west glass.
  enclose(room, L4, [-44.6, X(25), Y(28), Y(52)], [[X(25), Y(36), 2.4], [X(18), Y(52), 2.4]], { glass: true, color: C.woodDark });
  room.box(X(15), Y(31), room.ly(L4), 7, 1.1, 0.8, C.woodDark, { solid: true });
  room.spot('counter', X(15), Y(30.2), L4, { heading: Math.PI });
  tables(room, L4, [[-40, 2], [-35, 2], [-30, 2], [-40, 7], [-35, 7], [-30, 7], [-35, 11]]);
  room.label(L4, [-44.6, X(25), Y(28), Y(52)], 'The Gallery');
  room.label(L4, [-44.6, X(25), Y(52), 24], 'Gallery Patio');
}

export function upperLevels(room) {
  level2(room);
  level3(room);
  level4(room);
}
