import { shopBay, face } from '../../kits/shopbay.js';
import { K, H, P, C, LOW, MAIN, MEZZ, toward, flight, pickets, enclose, slots, deptSign } from './plan.js';

// The Main Level (EL 86.80), OMB's 2014 addition: the double-height lobby of UBC apparel at the East Mall entry with the
// cash desk (A302's "upper level POS"), the fitting rooms and stair A up to the mezzanine on its south side, the wide
// stair down to the 1983 sales floor on its west, the Starbucks along the University Boulevard glass, stair B's hall and
// the Corner Store half a flight up at the west end (A101; OMB's as-built ground plan).

/** The cash desk on the lobby floor: [s0, s1, t0, t1] of its top, the cashier on the +t side, and the top's height. */
export const DESK = { rect: [13.6, 16.2, -8.4, -7.7], top: 1.02 };

const key = (n) => n.toLowerCase().replace(/[^a-z0-9]/g, '');

export function* mainLevel(room, shops, seed) {
  const find = (k) => shops.find((it) => key(it.shop.n).startsWith(k));
  const deck = room.H - 0.58, up = (level) => room.top(level) - room.ly(level);

  // The wide stair (A101 "Seating"): down to the old store in three lanes split by two handrails, the middle one of
  // wood-topped concrete bleachers.
  const [w0, w1, wt0, wt1] = P.wide, third = (wt1 - wt0) / 3, steps = 9;
  flight(room, P.wide, H.lower, 0, '+s', { guards: [false, true] });
  room.slab(LOW, P.wide, { draw: false });
  for (let i = 0; i < steps; i++) {
    const run = (w1 - w0) / steps, top = H.lower * (1 - (i + 1) / steps);
    room.box(w0 + run * (i + 0.5), wt0 + 1.5 * third, top, run, 0.025, third - 0.3, C.oak, { solid: false });
  }
  yield;
  for (let k = 1; k < 3; k++) {
    const t = wt0 + k * third, run = (w1 - w0) / steps;
    for (let i = 0; i < steps; i++) {
      const s = w0 + run * (i + 0.5), y = H.lower * (1 - (i + 1) / steps);
      room.box(s, t, y, 0.04, 0.9, 0.04, C.white, { solid: false });
      room.box(s, t, y + 0.9, run + 0.01, 0.05, 0.05, C.white, { solid: false });
    }
  }
  room.label(MAIN, [w0, w1, wt0, wt1], 'Wide stair');
  yield;

  yield;
  // The lobby's walls: its south wall on the old store's edge (the lift shaft behind its east end), the bulkhead over
  // the wide stair where the old north bay's ceiling meets the glass box's, and the old store's north wall behind the
  // cafe and stair B's hall, from the sales floor up to the roof deck.
  const full = deck - H.lower;
  room.wall(LOW, P.lobby[0], P.shaft[2], P.shaft[0], P.shaft[2], { h: full, color: C.white });
  room.wall(LOW, P.shaft[0], P.shaft[2], P.shaft[1], P.shaft[2], { h: -H.lower, color: C.white });
  room.wall(LOW, P.shaft[0], P.shaft[2], P.shaft[0], P.shaft[3], { h: -H.lower, color: C.white });
  room.wall(LOW, P.shaft[0], P.shaft[3], P.shaft[1], P.shaft[3], { h: -H.lower, color: C.board });
  room.wall(LOW, P.core[0], K.arcade.core, P.core[0], P.core[3], { h: full, color: C.white });
  room.wall(MAIN, P.lobby[0], P.wall, P.lobby[0], P.wide[3], { y: 4.2, h: deck - 4.2, color: C.white });
  room.wall(LOW, -27, P.wall, P.wide[0], P.wall, { h: full, color: C.board });
  room.wall(LOW, -27, P.block, P.wide[1], P.block, { y: 2.0 - H.lower, h: 2.2, color: C.white });
  room.wall(MAIN, P.west, P.north, P.west, P.wall, { h: deck, color: C.white, gaps: [[2.0, 1.6]] });
  room.wall(MAIN, P.vest[0], P.ring + 0.3, P.vest[0], P.wall, { h: deck, color: C.white });
  room.lift((P.shaft[0] + P.shaft[1]) / 2 - 0.05, P.shaft[2] - 0.1, { rot: Math.PI, levels: [MAIN, MEZZ], clad: C.white });

  yield;
  // Stair A along the lobby's south wall, rising east to the mezzanine's landing by the lift; the fitting rooms north of
  // its top.
  flight(room, P.stairA, 0, H.mezz, '+s', { guards: [true, false] });
  const [f0, f1, ft0] = P.fitting, ft1 = P.stairA[2] - 0.2;
  enclose(room, MAIN, [f0, f1, ft0, ft1], [[f0 + 0.7, ft0, 0.8], [f1 - 0.7, ft0, 0.8]], { h: 2.4 });
  room.wall(MAIN, (f0 + f1) / 2, ft0, (f0 + f1) / 2, ft1, { h: 2.4, color: C.white, t: 0.1 });
  room.label(MAIN, [f0, f1, ft0, ft1], 'Fitting rooms');

  yield;
  // The cash desk: a light-wood counter with a white top, the till and card reader on it, a back counter of cubbies
  // behind the cashier.
  const [d0, d1, dt0, dt1] = DESK.rect, dm = (d0 + d1) / 2, tm = (dt0 + dt1) / 2;
  room.box(dm, tm, 0, d1 - d0, DESK.top - 0.04, dt1 - dt0, C.oak, { solid: true });
  room.box(dm, tm, DESK.top - 0.04, d1 - d0 + 0.06, 0.04, dt1 - dt0 + 0.06, '#f4f3ef', { solid: false });
  room.box(dm + 0.5, tm + 0.1, DESK.top, 0.36, 0.22, 0.3, '#2b2e33', { solid: false });
  room.box(dm + 0.5, tm + 0.05, DESK.top + 0.22, 0.34, 0.24, 0.03, '#1d2024', { solid: false, rot: 0 });
  room.box(dm - 0.4, tm, DESK.top, 0.1, 0.03, 0.16, '#1d2024', { solid: false });
  room.box(dm, P.stairA[2] - 0.55, 0, d1 - d0, 0.9, 0.45, C.oak, { solid: true });
  room.box(dm, P.stairA[2] - 0.55, 0.9, d1 - d0 + 0.04, 0.03, 0.49, '#f4f3ef', { solid: false });
  room.label(MAIN, [d0, d1, dt0 - 1.5, P.stairA[2]], 'Cash');

  yield;
  // The apparel floor at the main entry (OMB as-built "expansion retail"): UBC apparel on light-wood cubbies and white
  // tables, and by the doors the Thunderbirds cap wall on a feature partition, the toque table, the hoodie rack and the
  // blue-and-gold scarf stand.
  const PART = [17.6, 21.0, -15.45];
  room.wall(MAIN, PART[0], PART[2], PART[1], PART[2], { h: 2.7, color: C.white, t: 0.15 });
  room.box((PART[0] + PART[1]) / 2, PART[2], 2.7, PART[1] - PART[0] + 0.02, 0.12, 0.17, C.navy, { solid: false });
  const cap = [19.3, PART[2] + 0.25], toque = [15.6, -12.2], hoodie = [18.9, -12.2], scarf = [21.9, -12.6];
  room.prop('bsCapWall', cap[0], cap[1], MAIN, { rot: toward(0, 1) });
  room.prop('bsCubbies', cap[0], PART[2] - 0.3, MAIN, { rot: toward(0, -1) });
  room.prop('bsToqueTable', toque[0], toque[1], MAIN, { rot: 0 });
  room.prop('bsHoodieRack', hoodie[0], hoodie[1], MAIN, { rot: 0 });
  room.prop('bsScarfStand', scarf[0], scarf[1], MAIN, { rot: toward(-1, 0) });
  for (const [s, t] of [[14.8, -18.3], [21.0, -18.3]]) room.prop('bsFoldTable', s, t, MAIN, { rot: 0 });
  room.prop('bsFoldTable', 15.6, -15.2, MAIN, { rot: 0 });
  deptSign(room, MAIN, 18.6, -12.2, 3.6, 2.2, C.navy, 0, 2.4);
  room.label(MAIN, [12.2, P.east, P.north, DESK.rect[2] - 1.5], 'UBC Apparel');

  yield;
  // The venue: where the cashier stands, the desk's customer edge, a shopper at each display, browsers at the shelves.
  const tag = (role, item) => ({ venue: 'bookstore', role, ...(item ? { item } : {}) });
  room.spot('venue', dm, dt1 + 0.6, MAIN, { heading: face(room, 0, -1), tag: tag('till') });
  room.spot('venue', dm, dt0, MAIN, { heading: face(room, 0, -1), tag: { ...tag('desk'), top: DESK.top } });
  room.spot('venue', cap[0], cap[1] + 1.1, MAIN, { heading: face(room, 0, -1), tag: tag('merch', 'cap') });
  room.spot('venue', toque[0], toque[1] + 0.95, MAIN, { heading: face(room, 0, -1), tag: tag('merch', 'toque') });
  room.spot('venue', scarf[0] - 0.95, scarf[1], MAIN, { heading: face(room, 1, 0), tag: tag('merch', 'scarf') });
  room.spot('venue', hoodie[0], hoodie[1] + 0.85, MAIN, { heading: face(room, 0, -1), tag: tag('merch', 'hoodie') });
  room.spot('venue', cap[0], PART[2] - 1.2, MAIN, { heading: face(room, 0, 1), tag: tag('browse', 'apparel') });
  room.spot('venue', dm, dt0, MAIN, { tag: { ...tag('area'), rect: P.lobby.slice() } });

  yield;
  // The lobby's light: the fir deck's linear LED slots, a few downlights.
  slots(room, [12.6, P.east, P.north + 0.2, P.wide[3]], deck);
  for (const [s, t] of [[15, -17], [20, -17], [15, -10], [20, -9]]) room.light(s, t, MAIN, { power: 0.5, range: 11, w: 0.3, d: 0.3, drop: up(MAIN) - deck });

  yield;
  // The cafe (A101, 223 m2): the Starbucks counter along the old store's wall, its window bar of stools on the
  // University Boulevard glass and tables between.
  const sb = find('starbucks');
  if (sb) shopBay(room, MAIN, [4.6, -17.4], '-t', 8.4, P.wall - 0.1 + 17.4, sb, { seed, height: up(MAIN), walls: false });
  yield;
  room.box(4.3, P.north + 0.75, 1.02, 8.6, 0.05, 0.5, C.oak, { solid: false });
  room.box(4.3, P.north + 0.8, 0, 8.6, 1.02, 0.08, C.oakDark, { solid: true });
  for (let s = 0.5; s < 8.4; s += 0.9) room.prop('bsStool', s, P.north + 1.35, MAIN, { solid: false });
  for (const s of [1.4, 4.2, 7.0]) room.prop('bsTable', s, -18.9, MAIN, { rot: Math.PI / 2 });
  slots(room, [P.west + 0.2, 12.2, P.north + 0.2, P.wall - 0.2], deck);

  yield;
  // Stair B's hall: stair B up to the mezzanine, its door to University Boulevard and the WC.
  flight(room, P.stairB, 0, H.mezz, '-t', { guards: [false, true] });
  const [c0, c1, ct0, ct1] = P.wc;
  enclose(room, MAIN, [c0, c1, ct0, ct1], [[c0 + 0.7, ct0, 0.8]], { h: 2.6, sides: [1, 1, 0, 1] });
  room.label(MAIN, P.vest, 'Stair B');

  yield;
  // The Corner Store (A101, 116 m2) half a flight up, its own doors on University Boulevard; the back room west of it.
  room.wall(MAIN, P.corner[0], P.ring + 0.3, P.corner[0], P.wall, { h: H.conv + 3.2 - 0.3, color: C.white });
  const cs = find('cornerstore');
  if (cs) shopBay(room, MAIN, [(P.corner[0] + P.corner[1]) / 2, -20.6], '-t', P.corner[1] - P.corner[0] - 0.5, 20.6 + P.wall + 0.01, cs, { seed: seed + 1, height: 2.6, walls: false, y: H.conv });
  yield;
  room.label(MAIN, P.back, 'Storage');
}
