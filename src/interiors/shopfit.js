/**
 * Shop fit-outs: the walk-in layout behind a storefront, one per template room
 * (`TEMPLATES[t].room` in buildings/storetypes.js), dressed in the brand's colours when it has one.
 *
 * Coordinates are the unit's own: `a` runs along the shop front (-W/2 to W/2, same direction as
 * the storefront's ux/uz), `d` runs into the building (0 at the glass, D at the back wall), `y`
 * is height above the shop floor. `put` draws: box(a, d, y, wa, h, dd, color, { mat, solid }),
 * light(a, d, y, { color }), spot(kind, a, d, { heading, role, y, sit }) (heading 0 faces the front, -d; π/2 faces +a) (sit: a seat's top over the floor, where someone can sit). mat: paint (default), glow, glass. A unit with a
 * `venue` (a counter shift runs there) also marks its role spots: the till the worker stands at, the customer's order
 * point, the way in and the menu board (y: its centre's height); its seating leaves an aisle from the door to the line.
 * Pure: no imports, no three.js, so a preview page or a check can run it.
 */

const WOOD = '#8a6440', DARK_WOOD = '#664834', STEEL = '#b9c0c6', CHARCOAL = '#50565c', WHITE = '#f3f1ec', TILE = '#e9e4da';
const SCREEN = '#fdf6e3', FRIDGE = '#e8f4ff', CREAM = '#efe6d2';

const ROOM_FLOOR = {
  cafe: '#a07a55', counter: '#d8d2c6', line: '#cfc8bb', pizza: '#b3542f', bakery: '#c9b28f', hotpot: '#5a4038',
  dining: '#8c6a4c', pub: '#5b3d2a', aisles: '#e6e2da', pharmacy: '#eceae4', boutique: '#9a7b5c', showroom: '#d9d9d6',
  bank: '#c8c3b8', salon: '#e8e4dc', office: '#cfd2d4',
};

function rng(seed) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function tableSet(put, a, d, { round = false, seats = 2, top = WOOD, legs = CHARCOAL, chair = DARK_WOOD, high = false } = {}) {
  const h = high ? 1.05 : 0.74, s = round ? 0.7 : 0.75;
  put.box(a, d, 0, 0.08, h - 0.04, 0.08, legs);
  put.box(a, d, h - 0.04, s, 0.04, s, top);
  const offs = seats >= 4 ? [[0, -0.62], [0, 0.62], [-0.62, 0], [0.62, 0]] : [[0, -0.62], [0, 0.62]];
  for (const [oa, od] of offs) {
    const sh = high ? 0.75 : 0.45;
    put.box(a + oa, d + od, 0, 0.42, sh, 0.42, chair);
    if (!high) put.box(a + oa + (oa ? Math.sign(oa) * 0.19 : 0), d + od + (od ? Math.sign(od) * 0.19 : 0), sh, oa ? 0.04 : 0.42, 0.42, od ? 0.04 : 0.42, chair);
    put.spot('seat', a + oa, d + od, { heading: Math.atan2(-oa, od), sit: sh, table: h });
  }
}

function menuBoards(put, a0, a1, d, y, n, color, ink) {
  const w = (a1 - a0) / n;
  for (let k = 0; k < n; k++) {
    const a = a0 + w * (k + 0.5);
    put.box(a, d, y, w - 0.12, 0.7, 0.05, '#24282c', { mat: 'glow' });
    put.box(a, d - 0.03, y + 0.6, w - 0.12, 0.06, 0.02, color, { mat: 'glow' });
    put.box(a, d - 0.03, y + 0.42, w - 0.5, 0.08, 0.02, ink, { mat: 'glow' });
    for (let k = 0; k < 3; k++) put.box(a - 0.1, d - 0.03, y + 0.1 + k * 0.1, w - 0.7, 0.03, 0.02, '#d8dcdf', { mat: 'glow' });
  }
}

function counterRun(put, a0, a1, d, depth, front, top = WHITE) {
  put.box((a0 + a1) / 2, d, 0, a1 - a0, 1.0, depth, front, { solid: true });
  put.box((a0 + a1) / 2, d, 1.0, a1 - a0 + 0.06, 0.05, depth + 0.06, top);
}

function till(put, a, d) {
  put.box(a, d, 1.05, 0.34, 0.08, 0.3, CHARCOAL);
  put.box(a, d + 0.06, 1.13, 0.3, 0.22, 0.03, '#1c2024');
}

function staff(put, a, d) {
  put.spot('counter', a, d, { heading: 0 });
}

/** A counter shift's role spots: the till at (a, d), the way in at the door and the menu board on the wall at d = wall. */
function venueSpots(put, c, a, d, wall) {
  put.spot('till', a, d, { role: 'till' });
  put.spot('door', c.door, -1.0, { heading: Math.PI, role: 'door' });
  put.spot('sign', a, wall, { role: 'sign', y: Math.min(3.25, c.H - 0.5) });
}

function shelfRow(put, a, d0, d1, w, colors, r, fill = true) {
  const len = d1 - d0, h = 1.6;
  put.box(a, (d0 + d1) / 2, 0, w, 0.12, len, CHARCOAL, { solid: true });
  put.box(a, (d0 + d1) / 2, 0.12, 0.06, h - 0.12, len, '#d9dcdf');
  for (let k = 0; k < 4; k++) {
    const y = 0.15 + k * 0.38;
    put.box(a, (d0 + d1) / 2, y, w, 0.03, len, '#d0d3d6');
    if (!fill) continue;
    for (const side of [-1, 1]) {
      let d = d0 + 0.05;
      while (d < d1 - 0.2) {
        const l = 0.3 + r() * 0.5, c = colors[Math.floor(r() * colors.length)];
        put.box(a + side * (w / 4 + 0.02), d + l / 2, y + 0.03, w / 2 - 0.12, 0.2 + r() * 0.1, l - 0.04, c);
        d += l;
      }
    }
  }
}

function wallShelves(put, a0, a1, d, colors, r, face = 1, h = 2.1) {
  put.box((a0 + a1) / 2, d, 0, a1 - a0, h, 0.4, DARK_WOOD, { solid: true });
  for (let k = 0; k < 4; k++) {
    let a = a0 + 0.05;
    const y = 0.25 + k * (h - 0.3) / 4;
    while (a < a1 - 0.15) {
      const l = 0.15 + r() * 0.35;
      put.box(a + l / 2, d - face * 0.22, y, l - 0.03, 0.22 + r() * 0.12, 0.08, colors[Math.floor(r() * colors.length)]);
      a += l;
    }
  }
}

function sideShelves(put, a, d0, d1, colors, r, h = 2.1) {
  const s = Math.sign(a) || 1;
  put.box(a, (d0 + d1) / 2, 0, 0.4, h, d1 - d0, DARK_WOOD, { solid: true });
  for (let k = 0; k < 4; k++) {
    let d = d0 + 0.05;
    const y = 0.25 + k * (h - 0.3) / 4;
    while (d < d1 - 0.15) {
      const l = 0.15 + r() * 0.35;
      put.box(a - s * 0.22, d + l / 2, y, 0.08, 0.22 + r() * 0.12, l - 0.03, colors[Math.floor(r() * colors.length)]);
      d += l;
    }
  }
}

function fridges(put, a0, a1, d, n, glowColor = FRIDGE) {
  const w = (a1 - a0) / n;
  for (let k = 0; k < n; k++) {
    const a = a0 + w * (k + 0.5);
    put.box(a, d, 0, w - 0.06, 2.1, 0.7, STEEL, { solid: true });
    put.box(a, d - 0.36, 0.2, w - 0.2, 1.7, 0.02, glowColor, { mat: 'glow' });
  }
}

function seatingZone(put, W, D, door, a0, a1, d0, d1, opts) {
  const cols = Math.max(1, Math.floor((a1 - a0) / 1.9)), rows = Math.max(1, Math.floor((d1 - d0) / 2.0));
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    const a = a0 + (a1 - a0) * (i + 0.5) / cols, d = d0 + (d1 - d0) * (j + 0.5) / rows;
    if (Math.abs(a - door) < 1.1 && (opts.aisle || d < 2.8)) continue;
    tableSet(put, a, d, opts);
  }
}

const PRODUCE = ['#c8102e', '#f2a900', '#3f8f3a', '#6a2c70', '#e86a1c', '#f4efe4', '#2a6fb0', '#ffd24a'];
const BOOKS = ['#7a2e2a', '#24334f', '#3f6b3a', '#c8a24a', '#f1ece2', '#5b2a4a', '#2b2f36', '#b35a2a'];
const BOXES = ['#f4efe4', '#d9cbb0', '#c8102e', '#2a6fb0', '#e8ecef', '#ffd24a'];

/** The layouts. Each gets (put, ctx) with ctx = { W, D, H, door, look, r, brand }. */
const ROOMS = {
  cafe(put, c) {
    const { W, D, look, r } = c, back = D - 0.5;
    counterRun(put, -W / 2 + 0.6, W / 2 - 1.4, back - 1.2, 0.7, look.counter);
    put.box(-W / 2 + 0.6 + 0.8, back - 1.2 - 0.36, 0.1, 1.2, 0.8, 0.04, CREAM, { mat: 'glass' });
    put.box(-W / 2 + 1.4, back - 1.25, 1.05, 1.1, 0.45, 0.55, '#fff4e0', { mat: 'glass' });
    for (let k = 0; k < 3; k++) put.box(-W / 2 + 1.1 + k * 0.32, back - 1.25, 1.12, 0.24, 0.06, 0.24, ['#c08a4a', '#7a4a2a', '#e8c890'][k]);
    till(put, W / 2 - 2.0, back - 1.2);
    put.box(0.2, back - 0.1, 0.9, 1.4, 0.55, 0.5, STEEL);
    put.box(0.2, back - 0.1, 1.45, 0.5, 0.25, 0.4, '#202428');
    put.box(-W / 2 + 1.6, back - 0.15, 0, 2.2, 0.9, 0.5, look.counter, { solid: true });
    menuBoards(put, -W / 2 + 0.8, W / 2 - 1.6, back + 0.25, 2.1, Math.max(2, Math.round(W / 2)), look.board, look.ink);
    staff(put, 0, back - 0.6);
    put.spot('queue', W / 2 - 2.0, back - 2.2, { heading: Math.PI, role: 'queue' });
    if (c.venue) venueSpots(put, c, W / 2 - 2.0, back - 0.6, back + 0.2);
    seatingZone(put, c.W, D, c.door, -W / 2 + 0.6, W / 2 - 0.4, 0.9, back - (c.venue ? 3.0 : 2.6), { round: true, top: look.table, chair: look.chair, aisle: !!c.venue });
    put.box(c.door > 0 ? -W / 2 + 0.3 : W / 2 - 0.3, 0.6, 0, 0.5, 0.95, 0.5, '#4d7a3a');
    for (let k = 0; k < Math.max(2, Math.round(W / 2.5)); k++) put.light(-W / 2 + (k + 0.5) * W / Math.max(2, Math.round(W / 2.5)), D * 0.45, 2.7, { color: '#ffd59a' });
  },
  counter(put, c) {
    const { W, D, look, r } = c, cd = Math.min(D - 2.2, Math.max(3, D * 0.55));
    counterRun(put, -W / 2 + 0.4, W / 2 - 0.4, cd, 0.8, look.counter);
    for (let k = 0; k < Math.max(1, Math.floor(W / 2.2)); k++) till(put, -W / 2 + 1.2 + k * 2.2, cd);
    for (let a = -W / 2 + 0.8; a < W / 2 - 0.6; a += 1.3) put.box(a, D - 0.55, 0, 1.1, 0.95, 0.75, STEEL, { solid: true });
    put.box(0, D - 0.55, 0.95, W - 1.2, 0.04, 0.8, '#d6dade');
    for (let a = -W / 2 + 1.2; a < W / 2 - 1; a += 1.6) put.box(a, D - 0.5, 1.6, 0.9, 0.6, 0.6, STEEL);
    menuBoards(put, -W / 2 + 0.5, W / 2 - 0.5, D - 0.12, 2.0, Math.max(3, Math.round(W / 1.6)), look.board, look.ink);
    staff(put, 0, cd + 0.9);
    put.spot('queue', 0, cd - 1.3, { heading: Math.PI });
    put.box(0, 0.35, 0, W - 0.8, 0.05, 0.35, look.table);
    put.box(0, 0.35, 1.0, W - 0.8, 0.04, 0.45, look.table);
    for (let a = -W / 2 + 0.7; a < W / 2 - 0.5; a += 0.9) if (Math.abs(a - c.door) > 0.9) { put.box(a, 0.85, 0, 0.36, 0.72, 0.36, look.chair); put.spot('seat', a, 0.85, { heading: 0, sit: 0.72 }); }
    if (cd > 3.4) seatingZone(put, W, D, c.door, -W / 2 + 0.8, W / 2 - 0.8, 1.6, cd - 1.4, { top: look.table, chair: look.chair });
    put.light(-W / 4, cd, 2.7, { color: '#fff1d6' });
    put.light(W / 4, cd, 2.7, { color: '#fff1d6' });
  },
  line(put, c) {
    const { W, D, look } = c, side = c.door > 0 ? -1 : 1, ca = side * (W / 2 - 1.0);
    put.box(ca, D / 2 + 0.6, 0, 0.8, 1.0, D - 2.2, look.counter, { solid: true });
    put.box(ca, D / 2 + 0.6, 1.0, 0.86, 0.05, D - 2.1, STEEL);
    put.box(ca - side * 0.05, D / 2 + 0.6, 1.05, 0.5, 0.08, D - 2.6, '#7fae4a');
    for (let d = 1.9; d < D - 0.6; d += 0.45) put.box(ca, d, 1.06, 0.4, 0.07, 0.36, PRODUCE[Math.floor(d * 7) % PRODUCE.length]);
    put.box(ca - side * 0.42, D / 2 + 0.6, 1.05, 0.03, 0.42, D - 2.4, CREAM, { mat: 'glass' });
    put.box(side * (W / 2 - 0.3), D / 2 + 0.6, 0, 0.5, 0.95, D - 2.0, STEEL, { solid: true });
    put.box(side * (W / 2 - 0.35), D - 1.3, 0.95, 0.5, 0.5, 0.6, '#5d646b');
    menuBoards(put, -W / 2 + 0.6, W / 2 - 0.6, D - 0.12, 2.0, Math.max(2, Math.round(W / 1.8)), look.board, look.ink);
    till(put, ca, 1.9);
    staff(put, side * (W / 2 - 0.45), D / 2);
    put.spot('queue', ca - side * 1.0, D - 1.5, { heading: 0 });
    const free0 = side > 0 ? -W / 2 + 0.6 : ca + 1.2, free1 = side > 0 ? ca - 1.4 : W / 2 - 0.6;
    if (free1 - free0 > 1.4) seatingZone(put, W, D, c.door, free0, free1, 1.0, D - 1.2, { top: look.table, chair: look.chair });
    put.light(0, D * 0.3, 2.7, { color: '#fff4e0' });
    put.light(0, D * 0.75, 2.7, { color: '#fff4e0' });
  },
  pizza(put, c) {
    ROOMS.counter(put, c);
    const { W, D } = c;
    put.box(0, D - 0.9, 0, 2.0, 1.4, 1.3, '#6b3a2a', { solid: true });
    put.box(0, D - 1.56, 0.85, 0.8, 0.35, 0.02, '#ff8a3a', { mat: 'glow' });
    put.box(-W / 4, Math.min(D - 2.2, Math.max(3, D * 0.55)), 1.05, 1.4, 0.4, 0.6, '#fff0d0', { mat: 'glass' });
    for (let k = 0; k < 3; k++) put.box(-W / 4 - 0.45 + k * 0.45, Math.min(D - 2.2, Math.max(3, D * 0.55)), 1.1, 0.38, 0.03, 0.38, '#e8a23a');
  },
  bakery(put, c) {
    const { W, D, look, r } = c, cd = Math.min(D - 1.8, 2.6);
    let end = 0;
    for (let a = -W / 2 + 0.9; a < W / 2 - 0.8; a += 1.5) {
      end = a;
      put.box(a, cd, 0, 1.4, 0.9, 0.8, look.counter, { solid: true });
      put.box(a, cd, 0.9, 1.4, 0.45, 0.8, '#fff6e6', { mat: 'glass' });
      for (let k = 0; k < 4; k++) put.box(a - 0.5 + k * 0.33, cd, 0.95, 0.24, 0.08, 0.5, PRODUCE[(k + Math.floor(a * 3)) % PRODUCE.length]);
    }
    till(put, end, cd);
    wallShelves(put, -W / 2 + 0.3, W / 2 - 0.3, D - 0.25, ['#c08a4a', '#a8743a', '#e0b070', '#8a5a2a'], r);
    staff(put, 0, cd + 1.0);
    put.spot('queue', c.venue ? end : 0, cd - 1.2, { heading: Math.PI, role: 'queue' });
    if (c.venue) venueSpots(put, c, end, cd + 0.6, D - 0.35);
    put.light(0, cd, 2.7, { color: '#ffe2b0' });
  },
  hotpot(put, c) {
    const { W, D, look } = c;
    put.box(0, D - 0.5, 0, W - 1.2, 1.0, 0.7, look.counter, { solid: true });
    for (let a = -W / 2 + 1; a < W / 2 - 0.8; a += 0.5) put.box(a, D - 0.5, 1.0, 0.4, 0.06, 0.5, PRODUCE[Math.floor((a + 9) * 3) % PRODUCE.length]);
    fridges(put, -W / 2 + 0.4, -W / 2 + 2.4, D - 0.4, 2);
    const cols = Math.max(1, Math.floor((W - 1.2) / 2.2)), rows = Math.max(1, Math.floor((D - 2.6) / 2.2));
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const a = -W / 2 + 0.6 + (W - 1.2) * (i + 0.5) / cols, d = 1.2 + (D - 2.8) * (j + 0.5) / rows;
      if (Math.abs(a - c.door) < 1.1 && d < 2.8) continue;
      tableSet(put, a, d, { seats: 4, top: '#2b2b2b', chair: look.chair });
      put.box(a, d, 0.74, 0.34, 0.04, 0.34, '#555b60');
      put.box(a, d, 0.78, 0.3, 0.12, 0.3, '#9a2a1a');
    }
    staff(put, 0, D - 1.1);
    for (let k = 0; k < cols; k++) put.light(-W / 2 + 0.6 + (W - 1.2) * (k + 0.5) / cols, D / 2, 2.6, { color: '#ffcf8a' });
  },
  dining(put, c) {
    const { W, D, look } = c;
    put.box(0, D - 0.4, 0, W - 0.8, 1.1, 0.4, look.counter, { solid: true });
    put.box(0, D - 0.4, 1.1, W - 0.8, 0.04, 0.5, STEEL);
    put.box(c.door + (c.door > 0 ? -0.9 : 0.9), 1.3, 0, 0.6, 1.1, 0.45, DARK_WOOD, { solid: true });
    put.spot('stand', c.door + (c.door > 0 ? -0.9 : 0.9), 1.7, { heading: Math.PI });
    const side = c.door > 0 ? -1 : 1;
    for (let d = 1.6; d < D - 1.6; d += 1.8) {
      put.box(side * (W / 2 - 0.35), d - 0.55, 0, 0.6, 1.1, 0.25, look.chair, { solid: true });
      put.box(side * (W / 2 - 0.35), d + 0.55, 0, 0.6, 1.1, 0.25, look.chair, { solid: true });
      put.box(side * (W / 2 - 0.4), d, 0.7, 0.75, 0.05, 0.8, look.table);
      put.spot('seat', side * (W / 2 - 0.35), d - 0.4, { heading: 0 });
    }
    seatingZone(put, W, D, c.door, side > 0 ? -W / 2 + 0.6 : -W / 2 + 1.4, side > 0 ? W / 2 - 1.4 : W / 2 - 0.6, 2.2, D - 1.4, { seats: 4, top: look.table, chair: look.chair });
    staff(put, 0, D - 1.0);
    for (let k = 0; k < Math.max(2, Math.round(W / 2.5)); k++) put.light(-W / 2 + (k + 0.5) * W / Math.max(2, Math.round(W / 2.5)), D / 2, 2.5, { color: '#ffcf8a' });
  },
  pub(put, c) {
    const { W, D, look, r } = c, side = c.door > 0 ? -1 : 1, ba = side * (W / 2 - 1.3);
    put.box(ba, D / 2 + 0.4, 0, 0.7, 1.1, D - 2.4, look.counter, { solid: true });
    put.box(ba, D / 2 + 0.4, 1.1, 0.8, 0.06, D - 2.3, DARK_WOOD);
    put.box(side * (W / 2 - 0.2), D / 2 + 0.4, 0.9, 0.3, 1.6, D - 2.0, '#2a1d14');
    for (let d = 1.6; d < D - 0.6; d += 0.12) put.box(side * (W / 2 - 0.3), d, 1.3 + (Math.floor(d * 10) % 2) * 0.55, 0.08, 0.3, 0.07, ['#3f6b3a', '#7a4a2a', '#c8a24a', '#24334f'][Math.floor(d * 8.3) % 4]);
    put.box(side * (W / 2 - 0.32), D / 2 + 0.4, 1.25, 0.04, 0.04, D - 2.2, '#ffcf8a', { mat: 'glow' });
    for (let d = 1.8; d < D - 0.8; d += 0.7) { put.box(ba - side * 0.7, d, 0, 0.36, 0.78, 0.36, DARK_WOOD); put.spot('seat', ba - side * 0.7, d, { heading: side > 0 ? Math.PI / 2 : -Math.PI / 2, sit: 0.78 }); }
    for (let k = 0; k < 3; k++) put.box(ba, 2.2 + k * 0.4, 1.16, 0.06, 0.32, 0.06, '#c9ccd0');
    staff(put, side * (W / 2 - 0.75), D / 2);
    const o0 = side > 0 ? -W / 2 + 0.6 : ba + 1.4, o1 = side > 0 ? ba - 1.4 : W / 2 - 0.6;
    if (o1 - o0 > 1.4) seatingZone(put, W, D, c.door, o0, o1, 1.2, D - 1.0, { seats: 4, top: DARK_WOOD, chair: '#2a1d14' });
    put.box(-side * (W / 2 - 0.08), D / 2, 1.6, 0.05, 0.8, 1.4, '#1c2024', { mat: 'glow' });
    for (let k = 0; k < 3; k++) put.light(0, D * (k + 0.5) / 3, 2.5, { color: '#ffb866' });
  },
  aisles(put, c) {
    const { W, D, look, r } = c, ca = c.door > 0 ? c.door - 1.6 : c.door + 1.6;
    put.box(ca, 1.5, 0, 1.6, 0.95, 0.7, look.counter, { solid: true });
    till(put, ca, 1.5);
    staff(put, ca, 2.1);
    put.spot('queue', ca, 0.7, { heading: 0 });
    const n = Math.max(1, Math.floor((W - 2.2) / 2.0));
    for (let i = 0; i < n; i++) {
      const a = -W / 2 + 1.1 + (W - 2.2) * (i + 0.5) / n;
      shelfRow(put, a, 3.0, D - 1.6, 0.6, c.goods, r);
      put.box(a, 2.9, 2.45, 1.0, 0.35, 0.04, look.board, { mat: 'glow' });
    }
    fridges(put, -W / 2 + 0.3, W / 2 - 0.3, D - 0.4, Math.max(2, Math.round((W - 0.6) / 1.0)));
    for (let k = 0; k < n + 1; k++) put.light(-W / 2 + (W) * (k + 0.5) / (n + 1), D / 2, 2.8, { color: '#f4fbff' });
  },
  pharmacy(put, c) {
    ROOMS.aisles(put, { ...c, D: Math.max(5, c.D - 2.0) });
    const { W, D, look } = c;
    put.box(0, D - 1.2, 0, Math.min(4, W - 1), 1.05, 0.7, WHITE, { solid: true });
    put.box(0, D - 0.3, 0, W - 1, 2.2, 0.4, '#d9dcdf', { solid: true });
    put.box(0, D - 1.6, 2.2, Math.min(3, W - 1.5), 0.4, 0.05, look.board, { mat: 'glow' });
    staff(put, 0, D - 0.8);
  },
  boutique(put, c) {
    const { W, D, look, r } = c;
    sideShelves(put, -W / 2 + 0.25, 0.8, D - 0.6, c.goods, r);
    sideShelves(put, W / 2 - 0.25, 0.8, D - 0.6, c.goods, r);
    wallShelves(put, -W / 2 + 0.5, W / 2 - 0.5, D - 0.25, c.goods, r);
    for (let d = 2.2; d < D - 1.8; d += 2.2) {
      put.box(0, d, 0, 1.4, 0.8, 0.9, look.table, { solid: true });
      for (let k = 0; k < 4; k++) put.box(-0.5 + k * 0.33, d, 0.8, 0.26, 0.05 + r() * 0.1, 0.6, c.goods[Math.floor(r() * c.goods.length)]);
    }
    const ca = c.door > 0 ? -W / 2 + 1.4 : W / 2 - 1.4;
    put.box(ca, D - 1.4, 0, 1.4, 0.95, 0.6, look.counter, { solid: true });
    till(put, ca, D - 1.4);
    staff(put, ca, D - 0.9);
    put.light(0, D / 3, 2.7, { color: '#ffe0b0' });
    put.light(0, (2 * D) / 3, 2.7, { color: '#ffe0b0' });
  },
  showroom(put, c) {
    const { W, D, look, r } = c;
    for (const s of [-1, 1]) {
      put.box(s * (W / 2 - 0.15), D / 2, 0.4, 0.06, 1.8, D - 1.6, look.board, { mat: c.glowWalls ? 'glow' : 'paint' });
      for (let d = 1.2; d < D - 0.9; d += 0.5) put.box(s * (W / 2 - 0.3), d, 1.0 + (Math.floor(d * 4) % 3) * 0.35, 0.12, 0.25, 0.3, c.goods[Math.floor(r() * c.goods.length)]);
    }
    for (let d = 2.0; d < D - 1.2; d += 2.0) {
      put.box(0, d, 0, Math.min(2.2, W - 2.4), 0.9, 0.9, WHITE, { solid: true });
      for (let k = 0; k < 4; k++) put.box(-0.75 + k * 0.5, d, 0.9, 0.3, 0.03, 0.18, '#1c2024');
    }
    put.box(0, D - 0.6, 0, Math.min(2.4, W - 1.5), 1.0, 0.6, look.counter, { solid: true });
    till(put, 0.4, D - 0.6);
    staff(put, 0, D - 0.15);
    put.light(0, D / 2, 2.8, { color: '#f4fbff' });
  },
  bank(put, c) {
    const { W, D, look } = c, va = c.door > 0 ? c.door - 1.3 : c.door + 1.3;
    for (let k = 0; k < 2; k++) {
      put.box(va + k * 0.75 * (c.door > 0 ? -1 : 1), 0.3, 0, 0.6, 1.6, 0.45, '#5d646b', { solid: true });
      put.box(va + k * 0.75 * (c.door > 0 ? -1 : 1), 0.06, 1.05, 0.34, 0.26, 0.02, '#9ad0ff', { mat: 'glow' });
      put.box(va + k * 0.75 * (c.door > 0 ? -1 : 1), 0.08, 1.42, 0.5, 0.12, 0.02, look.board, { mat: 'glow' });
    }
    const td = D - 1.4, n = Math.max(2, Math.floor((W - 1.6) / 1.5));
    put.box(0, td, 0, W - 1.4, 1.1, 0.75, look.counter, { solid: true });
    put.box(0, td, 1.1, W - 1.35, 0.05, 0.85, WHITE);
    for (let k = 0; k <= n; k++) put.box(-W / 2 + 0.7 + (W - 1.4) * k / n, td, 1.15, 0.04, 0.6, 0.6, '#dfe7ec', { mat: 'glass' });
    for (let k = 0; k < n; k++) { const a = -W / 2 + 0.7 + (W - 1.4) * (k + 0.5) / n; till(put, a, td + 0.1); staff(put, a, td + 0.7); }
    put.box(0, D - 0.15, 1.2, Math.min(4, W - 2), 0.6, 0.05, look.board, { mat: 'glow' });
    for (let a = -1.4; a <= 1.4; a += 0.7) put.box(a, td - 1.6, 0, 0.08, 0.95, 0.08, '#c9a24a');
    put.box(0, td - 1.6, 0.85, 2.8, 0.04, 0.04, look.accent);
    put.spot('queue', 0, td - 2.2, { heading: 0 });
    const da = c.door > 0 ? -W / 2 + 1.1 : W / 2 - 1.1;
    put.box(da, 2.4, 0, 1.3, 0.76, 0.7, WHITE, { solid: true });
    put.box(da, 3.0, 0, 0.5, 0.9, 0.5, CHARCOAL);
    put.box(da, 1.8, 0, 0.5, 0.48, 0.5, look.chair);
    put.spot('seat', da, 1.8, { heading: 0, sit: 0.48 });
    put.box(c.door > 0 ? W / 2 - 0.5 : -W / 2 + 0.5, 0.6, 0, 0.5, 0.95, 0.5, '#4d7a3a');
    for (let k = 0; k < 3; k++) put.light(-W / 3 + k * W / 3, D / 2, 2.9, { color: '#f6fbff' });
  },
  salon(put, c) {
    const { W, D, look } = c, side = c.door > 0 ? -1 : 1;
    for (let d = 1.6; d < D - 1.8; d += 1.4) {
      put.box(side * (W / 2 - 0.12), d, 0.9, 0.04, 1.1, 0.9, '#cfe0ea', { mat: 'glass' });
      put.box(side * (W / 2 - 0.3), d, 0, 0.3, 0.8, 1.1, WHITE, { solid: true });
      put.box(side * (W / 2 - 1.1), d, 0, 0.6, 0.55, 0.6, look.chair);
      put.box(side * (W / 2 - 1.35), d, 0.55, 0.1, 0.6, 0.6, look.chair);
      put.spot('seat', side * (W / 2 - 1.1), d, { heading: side > 0 ? Math.PI / 2 : -Math.PI / 2, sit: 0.55 });
    }
    for (let a = -W / 2 + 0.8; a < W / 2 - 0.6; a += 1.1) { put.box(a, D - 0.45, 0, 0.7, 0.85, 0.6, WHITE, { solid: true }); put.box(a, D - 1.1, 0, 0.6, 0.55, 0.7, CHARCOAL); }
    put.box(-side * (W / 2 - 1.2), 1.6, 0, 1.4, 1.05, 0.6, look.counter, { solid: true });
    staff(put, -side * (W / 2 - 1.2), 2.1);
    for (let d = 2.6; d < D - 2; d += 0.6) put.box(-side * (W / 2 - 0.35), d, 0, 0.5, 0.45, 0.5, look.table);
    put.light(0, D / 3, 2.7, { color: '#fff8ee' });
    put.light(0, (2 * D) / 3, 2.7, { color: '#fff8ee' });
  },
  office(put, c) {
    const { W, D, look } = c;
    put.box(0, D * 0.55, 0, Math.min(3, W - 1.2), 1.05, 0.7, look.counter, { solid: true });
    put.box(0, D * 0.55, 1.05, Math.min(3, W - 1.2) + 0.05, 0.04, 0.8, WHITE);
    till(put, 0.5, D * 0.55);
    staff(put, 0, D * 0.55 + 0.6);
    for (let a = -W / 2 + 0.6; a < W / 2 - 0.5; a += 0.6) if (Math.abs(a - c.door) > 1) { put.box(a, 0.9, 0, 0.5, 0.45, 0.5, look.chair); put.box(a, 1.12, 0.45, 0.5, 0.4, 0.06, look.chair); put.spot('seat', a, 0.9, { heading: 0, sit: 0.45 }); }
    put.box(0, D - 0.3, 0, W - 1, 2.0, 0.4, '#d9dcdf', { solid: true });
    put.box(-W / 2 + 0.3, D * 0.3, 0.9, 0.04, 0.8, 1.2, look.board, { mat: 'glow' });
    put.box(W / 2 - 0.45, 0.6, 0, 0.6, 0.9, 0.6, '#4d7a3a');
    put.light(0, D / 2, 2.8, { color: '#f6fbff' });
  },
};

const GOODS = {
  convenience: PRODUCE, supermarket: PRODUCE, variety: ['#ff5aa0', '#ffd24a', '#3ac0ff', '#7ad04a', '#ff8a3a', '#a06aff'],
  liquor: ['#3f6b3a', '#7a2e2a', '#c8a24a', '#2b2f36', '#f1ece2', '#5b2a4a'], stationery: BOXES, pharmacy: ['#f4efe4', '#e8ecef', '#2a6fb0', '#c8102e', '#7ad04a'],
  books: BOOKS, teashop: ['#2b4a3a', '#7a1f2b', '#c8a24a', '#e8d8b0', '#24334f'], sweets: ['#3a1d12', '#7d2d24', '#e8c77b', '#f4efe4'],
  garden: ['#3f8f3a', '#6a9e2f', '#a8743a', '#e8c890', '#c8102e'], supplements: ['#111111', '#8cc63f', '#f4efe4', '#ff8a3a'],
  phone: ['#1c2024', '#2b2f36', '#e8ecef', '#9aa4ad'], apparel: ['#24334f', '#7a2e2a', '#e8ecef', '#2b2f36', '#c8a24a', '#3f6b3a'],
  bike: ['#c8102e', '#1c2024', '#2a6fb0', '#f2b705'], optician: ['#1c2024', '#8a6440', '#c9ccd0'],
};

const WALLS = { cafe: '#e6d9c3', pub: '#8a6446', dining: '#e2d3bd', hotpot: '#3a2a26', bakery: '#efe4cf', boutique: '#e9dfcf', bank: '#e4e6e8', pharmacy: '#f1f2f0', aisles: '#eef0ef', salon: '#f2ece6', office: '#e8eaeb' };
const FEATURE = new Set(['cafe', 'counter', 'line', 'pizza', 'bakery', 'hotpot', 'dining', 'bank', 'showroom']);

/** Floor, side wall and back wall colours for a unit: the brand's own (`inside`), else by room, with a feature wall in the sign colour. */
export function wallsOf(unit) {
  const own = unit.brand?.inside || {}, side = own.side || WALLS[unit.room] || '#ece7dd';
  return { floor: own.floor || ROOM_FLOOR[unit.room] || '#cfc8bb', side, back: own.back || (FEATURE.has(unit.room) && !unit.look.tier3 ? unit.look.fascia : side) };
}

/** The look inside: counter front, table, chairs and signs take the brand's colours when there is one. */
function insideLook(look, room, brand) {
  return {
    counter: brand?.inside?.counter || (look.tier3 ? '#5a6168' : look.fascia), board: look.tier3 ? '#5a6168' : look.fascia, ink: look.ink, accent: look.accent,
    table: room === 'pub' || room === 'dining' ? DARK_WOOD : room === 'counter' || room === 'line' ? '#d8d2c6' : WOOD,
    chair: room === 'cafe' || room === 'pub' ? DARK_WOOD : CHARCOAL,
  };
}

/** Signature pieces for the brands with an interior of their own, on top of their template's layout. */
const CUSTOM = {
  timhortons(put, { W, D }) {
    const back = D - 0.5;
    for (let k = 0; k < 4; k++) for (let a = -W / 2 + 0.8; a < -W / 2 + 2.6; a += 0.22) put.box(a, back - 0.15, 1.15 + k * 0.28, 0.16, 0.06, 0.16, ['#c08a4a', '#7a4a2a', '#e8a0b8', '#f0d9a8'][(k + Math.round(a * 5)) & 3]);
    put.box(-W / 2 + 1.7, back - 0.05, 1.05, 2.0, 1.2, 0.1, '#3a2418');
  },
  starbucks(put, { W, D }) {
    for (let a = -W / 2 + 1.2; a < W / 2 - 1.4; a += 1.1) { put.box(a, D - 1.7, 2.6, 0.02, 0.9, 0.02, '#1c1c1c'); put.box(a, D - 1.7, 2.45, 0.28, 0.18, 0.28, '#f6d9a0', { mat: 'glow' }); }
    put.box(W / 2 - 0.6, 2.2, 0, 0.9, 1.0, 2.4, '#3a2e26', { solid: true });
    put.box(W / 2 - 0.6, 2.2, 1.0, 0.95, 0.05, 2.45, '#d9d2c6');
  },
  subway(put, { W, D, door }) {
    const side = door > 0 ? -1 : 1;
    put.box(side * (W / 2 - 0.4), D - 0.5, 0.95, 0.7, 0.9, 0.7, '#5d646b');
    put.box(side * (W / 2 - 0.4), D - 0.86, 1.15, 0.5, 0.5, 0.02, '#ffb24a', { mat: 'glow' });
  },
  mcdonalds(put, { W, door }) {
    const s = door > 0 ? -1 : 1;
    for (let k = 0; k < 3; k++) {
      const a = s * (W / 2 - 0.5 - k * 0.8);
      put.box(a, 1.9, 0, 0.5, 1.75, 0.18, '#27251f', { solid: true });
      put.box(a, 1.8, 0.9, 0.42, 0.7, 0.02, '#ffefc0', { mat: 'glow' });
    }
  },
  bmo(put, { W, D }) {
    put.box(0, D - 0.12, 2.4, Math.min(3, W - 2), 0.5, 0.05, '#ffffff', { mat: 'glow' });
    put.box(-Math.min(3, W - 2) / 2 + 0.3, D - 0.15, 2.45, 0.4, 0.4, 0.04, '#ed1c24', { mat: 'glow' });
  },
  unclefatihs(put, { W, D }) {
    const cd = Math.min(D - 2.2, Math.max(3, D * 0.55));
    put.box(W / 4, cd, 1.05, 1.6, 0.5, 0.6, '#fff0d0', { mat: 'glass' });
    for (let k = 0; k < 4; k++) put.box(W / 4 - 0.6 + k * 0.4, cd, 1.1, 0.34, 0.03, 0.4, k & 1 ? '#c8402a' : '#e8a23a');
    put.box(W / 4, cd, 1.55, 1.6, 0.04, 0.6, '#ff9a4a', { mat: 'glow' });
  },
  saveon(put, { W, door }) {
    const s = door > 0 ? -1 : 1, a = s * (W / 2 - 1.3);
    put.box(a, 1.8, 0, 1.6, 0.75, 1.0, '#6b4a2e', { solid: true });
    for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) put.box(a - 0.6 + i * 0.4, 1.55 + j * 0.5, 0.75, 0.34, 0.12, 0.42, ['#3f8f2a', '#d8402a', '#f29a1a', '#e6d23a'][(i + j * 2) & 3]);
    put.box(a, 1.8, 2.3, 1.4, 0.3, 0.04, '#e4002b', { mat: 'glow' });
  },
  shoppers(put, { W, door }) {
    const s = door > 0 ? -1 : 1, a = s * (W / 2 - 0.2);
    put.box(a, 2.0, 0, 0.3, 2.0, 2.4, '#f4f2f0', { solid: true });
    for (let k = 0; k < 4; k++) for (let d = 1.0; d < 3.0; d += 0.25) put.box(a - s * 0.16, d, 0.6 + k * 0.35, 0.04, 0.12, 0.16, ['#b3123a', '#e7a3b5', '#2b2b2b', '#c98a6b'][(k + Math.round(d * 4)) & 3]);
    put.box(a - s * 0.16, 2.0, 2.05, 0.03, 0.18, 2.2, '#ffffff', { mat: 'glow' });
  },
  staples(put, { W, door }) {
    const s = door > 0 ? -1 : 1, a = s * (W / 2 - 0.6);
    for (let k = 0; k < 2; k++) {
      const d = 1.2 + k * 1.1;
      put.box(a, d, 0, 0.8, 1.0, 0.7, '#d9dcdf', { solid: true });
      put.box(a, d, 1.0, 0.7, 0.12, 0.6, '#3a3d42');
      put.box(a - s * 0.3, d, 1.12, 0.14, 0.1, 0.24, '#7fd0ff', { mat: 'glow' });
    }
    put.box(a, 1.75, 2.3, 1.0, 0.3, 0.04, '#cc0000', { mat: 'glow' });
  },
  bluechip(put, { W, D }) {
    const back = D - 0.5;
    for (let k = 0; k < 3; k++) for (let a = W / 2 - 2.6; a < W / 2 - 0.8; a += 0.3) put.box(a, back - 0.15, 1.2 + k * 0.32, 0.22, 0.04, 0.22, ['#c7894a', '#6b3f22', '#e0b070'][(k + Math.round(a * 3)) % 3]);
    put.box(W / 2 - 1.7, back - 0.05, 1.1, 2.0, 1.15, 0.1, '#123b7a');
  },
};

/** Fits a shop unit. unit = { W, D, door, room, template, look, brand, seed }. */
export function fitShop(put, unit) {
  const fit = ROOMS[unit.room] || ROOMS.showroom;
  const look = insideLook(unit.look, unit.room, unit.brand);
  const ctx = { ...unit, look, r: rng(unit.seed), goods: GOODS[unit.template] || BOXES, glowWalls: unit.template === 'phone' };
  fit(put, ctx);
  if (unit.brand?.custom && CUSTOM[unit.brand.id]) CUSTOM[unit.brand.id](put, ctx);
}

