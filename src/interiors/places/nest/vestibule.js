import { L1, LL, L2, L3, L4, C, X, Y } from './plan.js';

// The main entrance off the bus loop (door 0, at s 0.8) opens into the passage between the north-east pod's Thirstyyy
// and the south-east pod's Seoul Hotdog, out to the Upper Agora: a first-timer's first view. It is dressed as the
// Nest's lobbies are: a light-wood slat wall with the building directory, the AMS notice board, linear pendants, a
// polished runner, planters, and a blade sign over the way in, all on the interiors' paint and glow.

/** The passage: the pods' side walls' faces (s), from the entrance strip to the concourse (t). */
const P = { s0: X(51.5) + 0.14, s1: X(57.5) - 0.14, t0: Y(13) + 0.2, t1: Y(27) - 1.2 };
const MID = (P.s0 + P.s1) / 2;
const INK = '#f4efe4';

/** Capitals, digits and an up arrow in a 5 by 7 pixel font, one string a row, top first. */
const GLYPHS = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01111'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  1: ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  2: ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
  3: ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  4: ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '^': ['00100', '01110', '10101', '00100', '00100', '00100', '00100'],
  ' ': ['000', '000', '000', '000', '000', '000', '000'],
};

/** The width (m) of text set h tall. */
const width = (text, h) => [...text].reduce((w, ch) => w + (GLYPHS[ch][0].length + 1) * (h / 7), -h / 7);

/**
 * Text as glow boxes on a face: starting at (s, t) and running toward right ([ds, dt], one of the axes), its bottom at
 * y, standing proud of the face along its normal (out) by d. Each pixel row's runs are one box.
 */
function text(list, str, h, s, t, y, right, out, color = INK, d = 0.012) {
  const px = h / 7, [rs, rt] = right;
  let u = 0;
  for (const ch of str) {
    const rows = GLYPHS[ch];
    rows.forEach((row, r) => {
      for (const m of row.matchAll(/1+/g)) {
        const a = u + (m.index + m[0].length / 2) * px, len = m[0].length * px;
        list.push([rs ? len : d, px, rt ? len : d, color, s + rs * a + out[0] * d, y + (6 - r + 0.5) * px, t + rt * a + out[1] * d, 0]);
      }
    });
    u += (rows[0].length + 1) * px;
  }
}

/** The blade over the way in: AGORA ahead for those coming in, BUS LOOP for those going out, hung on two rods. */
function blade(room, glow) {
  const y = room.ly(L1), t = -17.4, w = 3.2, h = 0.6, bottom = 3.1, top = room.top(L1);
  room.box(MID, t, y + bottom, w, h, 0.08, C.sign);
  room.box(MID, t, y + bottom - 0.03, w + 0.04, 0.03, 0.1, C.charcoal);
  for (const ds of [-w / 2 + 0.3, w / 2 - 0.3]) room.box(MID + ds, t, y + bottom + h, 0.025, top - y - bottom - h, 0.025, C.steel);
  const lh = 0.3, ly = y + bottom + (h - lh) / 2;
  for (const [str, side] of [['^ AGORA', -1], ['^ BUS LOOP', 1]]) {
    const dir = side < 0 ? -1 : 1, wd = width(str, lh);
    text(glow, str, lh, MID - (dir * wd) / 2, t + side * 0.04, ly, [dir, 0], [0, side]);
  }
}

/** The light-wood slat wall along the south-east pod, with the directory: each floor, Level 1 marked. */
function slatWall(room, paint, glow) {
  const y = room.ly(L1), s = P.s1, a = P.t0 + 0.6, b = -11.2, h = 3.6;
  room.box(s - 0.02, (a + b) / 2, y, 0.04, h, b - a, C.woodDark);
  for (let t = a + 0.06; t < b - 0.03; t += 0.12) paint.push([0.05, h - 0.1, 0.06, C.woodLight, s - 0.07, y + 0.05 + (h - 0.1) / 2, t, 0]);
  // The directory: a charcoal plate standing proud of the slats, a floor a row, a lit bar per row standing for its listing.
  const dt = -19.2, dw = 1.5, rows = [['4', L4], ['3', L3], ['2', L2], ['1', L1], ['LL', LL]], top = y + 2.55, row = 0.34;
  const face = s - 0.13;
  room.box(face + 0.02, dt + dw / 2, top - rows.length * row - 0.12, 0.04, rows.length * row + 0.24, dw + 0.12, C.charcoal);
  rows.forEach(([name, lv], i) => {
    const yy = top - (i + 1) * row + 0.06;
    text(glow, name, 0.18, face, dt + 0.12, yy, [0, 1], [-1, 0]);
    const here = lv === L1;
    glow.push([0.012, 0.05, here ? 0.62 : 0.5 + ((i * 37) % 4) * 0.12, here ? C.mustard : '#cfd8e6', face - 0.006, yy + 0.08, dt + 0.5 + (here ? 0.31 : (0.5 + ((i * 37) % 4) * 0.12) / 2), 0]);
    if (here) glow.push([0.012, 0.1, 0.1, C.red, face - 0.006, yy + 0.08, dt + 1.3, 0]);
  });
}

/** The AMS notice board along the north-east pod: a cork board framed in wood, club posters pinned up, and a screen. */
function noticeBoard(room, paint, glow) {
  const y = room.ly(L1), s = P.s0, a = -19.6, b = -15.4, lo = 1.0, hi = 2.3;
  room.box(s + 0.02, (a + b) / 2, y + lo - 0.05, 0.04, hi - lo + 0.1, b - a + 0.1, C.woodLight);
  room.box(s + 0.045, (a + b) / 2, y + lo, 0.012, hi - lo, b - a, '#b98d5f');
  const inks = [C.red, C.blue, C.mustard, C.white, C.orange, '#3d8b5a', C.charcoal, '#7a3d8b'];
  let k = 0;
  for (let t = a + 0.3; t < b - 0.3; t += 0.46) {
    for (const [yy, tall] of [[lo + 0.12, 0.42], [lo + 0.66, 0.36]]) {
      const c = inks[(k * 5 + 3) % inks.length], j = ((k * 7) % 5) * 0.02;
      paint.push([0.006, tall, 0.3, c, s + 0.055, y + yy + j + tall / 2, t + j, 0]);
      paint.push([0.007, 0.06, 0.22, c === C.white ? C.red : C.white, s + 0.056, y + yy + j + tall - 0.1, t + j, 0]);
      k++;
    }
  }
  // An events screen beside it, lit in the AMS blue.
  const st = -13.6;
  room.box(s + 0.04, st, y + 1.3, 0.06, 0.78, 1.32, C.body);
  glow.push([0.01, 0.66, 1.2, '#6f9de0', s + 0.075, y + 1.69, st, 0]);
  glow.push([0.012, 0.16, 0.9, INK, s + 0.08, y + 1.85, st - 0.1, 0]);
  glow.push([0.012, 0.06, 0.6, '#ffd36a', s + 0.08, y + 1.6, st - 0.25, 0]);
}

/** Linear pendants down the middle on cables, the polished runner under them and planters at the concourse end. */
function middle(room, paint) {
  const y = room.ly(L1), top = room.top(L1), drop = 1.9, ty = top - 0.04 - drop;
  const lights = [[-19.4, 0.4], [-15.4, 0], [-12, 0.4]];
  for (const [t, power] of lights) {
    room.light(MID, t, L1, { color: C.lamp, power, range: 9, w: 0.1, d: 2.6, drop });
    for (const dt of [-1.1, 1.1]) paint.push([0.01, drop, 0.01, C.steel, MID, ty + drop / 2, t + dt, 0]);
    paint.push([0.14, 0.06, 2.64, C.charcoal, MID, ty + 0.05, t, 0]);
  }
  const a = P.t0 + 0.8, b = P.t1 - 0.4, w = 2.2;
  room.box(MID, (a + b) / 2, y, w, 0.006, b - a, C.polished);
  for (const ds of [-w / 2 - 0.04, w / 2 + 0.04]) room.box(MID + ds, (a + b) / 2, y, 0.06, 0.008, b - a, C.grey);
  for (const s of [P.s0 + 0.36, P.s1 - 0.36]) {
    const t = P.t1 - 0.9;
    room.box(s, t, y, 0.6, 0.78, 1.3, C.charcoal, { solid: true });
    room.box(s, t, y + 0.78, 0.5, 0.02, 1.2, C.pitFloor);
    room.cyl(s, t - 0.3, y + 0.8, 0.26, 0.5, '#3f6b3a', { seg: 10 });
    room.cyl(s, t + 0.28, y + 0.8, 0.24, 0.62, '#4d7a3a', { seg: 10 });
  }
}

export function* vestibule(room) {
  const paint = [], glow = [];
  blade(room, glow);
  slatWall(room, paint, glow);
  yield;
  noticeBoard(room, paint, glow);
  middle(room, paint);
  room.boxesGeo(paint);
  room.boxesGeo(glow, 'glow');
  room.label(L1, [P.s0, P.s1, P.t0, P.t1], 'Main entrance');
}
