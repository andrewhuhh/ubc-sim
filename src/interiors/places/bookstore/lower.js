import { face } from '../../kits/shopbay.js';
import { K, H, P, C, LOW, deptSign } from './plan.js';

// The Lower Level (EL 85.30): the 1983 store (Zoltan Kiss) half a flight below the entrances, on its 9 m grid of
// board-formed concrete columns. The north bay under the old roof is open to the wide stair (OMB's "expansion retail");
// the rest sits under the offices. Sourced: the wide stair, the grid and ceilings (A002, A301, A302), stationery and art
// supplies on grey carpet (2026 photos), textbooks and the Access Desk "at the back" (bookstore.ubc.ca). Inferred:
// where each department sits (no store map is published), from the March 2026 wayfinding sign at the foot of the stair.

const S = [K.s.C, K.s.D, K.s.E, K.s.F, K.s.G], T = [K.t[4], K.t[5], K.t[6], K.t[6] + 9];

export function* lowerLevel(room) {
  const y = H.lower, low = 2.0, high = 4.2;
  const roofAt = (t) => (t < P.block ? high : low);
  const free = (s, t, r = 0.9) => !S.some((cs) => T.some((ct) => Math.abs(s - cs) < r && Math.abs(t - ct) < r));

  // The columns and the deep beams between them, the north bay's taller (under the old roof).
  for (const cs of S) {
    for (const ct of T) {
      if (ct < P.block && cs > P.wide[0]) continue;
      if (!room.inside(cs, ct) || (cs > P.wide[0] && ct < P.shaft[3])) continue;
      const h = roofAt(ct - 0.01) - y;
      room.box(cs, ct, y, 0.6, h, 0.6, C.board, { solid: true });
    }
  }
  yield;
  for (const ct of [K.t[6], K.t[6] + 9]) room.box(0, ct, low - 0.6, 52, 0.6, 0.45, C.board, { solid: false });
  for (const cs of [K.s.D, K.s.E, K.s.F, K.s.G]) room.box(cs, 11, low - 0.6, 0.45, 0.6, 27, C.board, { solid: false });

  // Ceilings' light: troffers between the beams, a few emitters.
  for (let s = -22; s < 22; s += 4.5) {
    for (let t = -0.5; t < 23; t += 4.5) if (room.inside(s, t) && free(s, t, 1.2)) room.box(s, t, low - 0.03, 1.2, 0.03, 0.6, '#fff8ea', { mat: 'glow' });
  }
  yield;
  for (let s = -21; s < 9; s += 4.5) room.box(s, (P.wall + P.block) / 2, high - 0.02, 0.08, 0.02, 11, '#fff6e0', { mat: 'glow' });
  const dropLow = room.top(LOW) - 0.04 - (low - 0.04), dropHigh = room.top(LOW) - 0.04 - (high - 0.04);
  for (const [s, t] of [[-15, -9], [2, -9]]) room.light(s, t, LOW, { power: 0.5, range: 12, w: 0.3, d: 0.3, drop: dropHigh });
  for (const [s, t] of [[-16, 4], [-2, 4], [12, 4], [-16, 18], [-2, 18], [14, 16]]) room.light(s, t, LOW, { power: 0.45, range: 11, w: 0.3, d: 0.3, drop: dropLow });

  yield;
  // The foot of the wide stair: UBC x lululemon (since 2022, grown 2024) on cubbies along the cafe's wall and tables.
  for (let s = -0.2; s < 8.4; s += 2.5) room.prop('bsCubbies', s, P.wall + 0.25, LOW, { rot: 0 });
  for (const [s, t] of [[1.5, -11.6], [5.4, -11.6], [1.5, -6.4], [5.4, -6.4]]) room.prop('bsFoldTable', s, t, LOW, { rot: 0 });
  room.label(LOW, [-1, P.wide[0], P.wall, P.block], 'lululemon');
  deptSign(room, LOW, 3.5, -9, high - 0.9 - y, 2.0, C.blue, 0, 0.5);

  yield;
  // West along the north bay: gifts and games on tables, then the seating at the west door (OMB as-built).
  for (const s of [-4.5, -8.5, -14.5]) for (const t of [-12, -6]) room.prop('bsFoldTable', s, t, LOW, { rot: Math.PI / 2 });
  for (const [s, t] of [[-21.6, -12.8], [-21.6, -9.6], [-21.6, -6.4], [-18.4, -12.8], [-18.4, -9.6], [-18.4, -6.4]]) room.prop('bsTable', s, t, LOW, { rot: 0 });
  room.label(LOW, [-17, -1, P.wall, P.block], 'Gifts & Games');
  room.label(LOW, [-26, -17, P.wall, P.block], 'Seating');

  // Books, straight on from the stair: double-sided runs of light-wood shelving between the columns.
  const run = (s0, s1, t) => {
    for (let s = s0 + 0.6; s < s1 - 0.5; s += 1.2) {
      if (!free(s, t, 0.95)) continue;
      room.prop('bsWallShelf', s, t - 0.21, LOW, { rot: Math.PI });
      room.prop('bsWallShelf', s, t + 0.21, LOW, { rot: 0 });
    }
  };
  yield;
  for (const t of [0.6, 3.6, 9.4, 12.4]) {
    run(-9.6, 8.4, t);
    yield;
  }
  room.label(LOW, [-10, 9, P.block, 14.5], 'Books');

  // The back: textbooks and course materials, shelved by course; the Access Desk and Order Pickup by the east wall.
  for (const t of [9.4, 12.4, 18.4, 21.2]) {
    run(9.6, 21.6, t);
    yield;
  }
  room.label(LOW, [9.06, 22.6, 7, 23.5], 'Textbooks');
  room.box(20.8, 2.6, y, 0.7, 1.05, 3.2, C.oak, { solid: true });
  room.box(20.8, 2.6, y + 1.05, 0.8, 0.04, 3.3, '#f4f3ef', { solid: false });
  room.label(LOW, [17, 22.6, P.block, 7], 'Access Desk');
  deptSign(room, LOW, 18.5, 2.6, low - 0.75 - y, 2.0, C.navy, Math.PI / 2, 0.3);

  yield;
  // The Tech Centre (A301), west.
  for (const t of [1.4, 5.2, 10.4]) room.prop('bsTechBar', -17.5, t, LOW, { rot: 0 });
  for (let t = 0; t < 13; t += 1.2) room.prop('bsWallShelf', -22.73, t, LOW, { rot: Math.PI / 2 });
  room.label(LOW, [-26, -11, P.block, 14.5], 'Tech Centre');

  yield;
  // Stationery and Opus art supplies (since September 2026) on grey carpet at the back.
  room.box(-10, 19.2, y, 31, 0.012, 9.4, C.carpet, { solid: false });
  for (const s of [-22.5, -19.5, -16.5, -13.5]) for (const t of [17.2, 21.2]) room.prop('bsSupplies', s, t, LOW, { rot: 0 });
  for (const s of [-8.5, -5.5, -2.5]) for (const t of [17.2, 21.2]) room.prop('bsArt', s, t, LOW, { rot: 0 });
  room.label(LOW, [-26, -11, 14.5, 24.17], 'Stationery');
  room.label(LOW, [-11, 0.5, 14.5, 24.17], 'Art Supplies');
  deptSign(room, LOW, -5.5, 19.2, low - 0.75 - y, 2.0, '#e04b3a', 0, 0.3);

  // Browsers at the books and the textbooks.
  const tag = (item) => ({ venue: 'bookstore', role: 'browse', item });
  room.spot('venue', -3.0, 2.1, LOW, { heading: face(room, 0, -1), tag: tag('books') });
  room.spot('venue', 15.0, 10.9, LOW, { heading: face(room, 0, -1), tag: tag('textbooks') });
}
