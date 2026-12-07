import { P, C, MEZZ, pickets, slots } from './plan.js';

// The Mezzanine (EL 90.40, A102): the upper floor's band over the arcade along the University Boulevard glass and down
// the East Mall glass, a lounge behind fritted glass printed with the first lines of favourite books, overlooking the
// lobby and the cafe; stair B lands at its west end, stair A and the lift at its south-east end.

export function* mezzanine(room) {
  const y = room.ly(MEZZ), deck = room.H - 0.58, h = deck - y, r = room.ring;
  // The outline's north and east faces (the overhang's edges), from the ring.
  const n = r.length / 2, edge = (pick) => {
    let best = null;
    for (let k = 0; k < n; k++) {
      const a = [r[k * 2], r[k * 2 + 1]], b = [r[((k + 1) % n) * 2], r[((k + 1) % n) * 2 + 1]];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len > 10 && pick(a, b) && (!best || len > best.len)) best = { a, b, len };
    }
    return best;
  };
  const N = edge((a, b) => Math.abs(b[1] - a[1]) < 1 && a[1] + b[1] < -40);
  const E = edge((a, b) => Math.abs(b[0] - a[0]) < 1 && a[0] + b[0] > 40);
  const tN = (s) => N.a[1] + ((s - N.a[0]) / (N.b[0] - N.a[0])) * (N.b[1] - N.a[1]) + 0.35;
  const sE = (t) => E.a[0] + ((t - E.a[1]) / (E.b[1] - E.a[1])) * (E.b[0] - E.a[0]) - 0.35;
  const ne = [sE(tN(25)), tN(sE(-20))];
  room.wall(MEZZ, P.west, tN(P.west), ne[0], tN(ne[0]), { h, color: C.white, windows: [0.1, h - 0.15], t: 0.12 });
  room.wall(MEZZ, sE(ne[1]), ne[1], sE(-5.5), -5.5, { h, color: C.white, windows: [0.1, h - 0.15], t: 0.12 });
  room.wall(MEZZ, P.core[0], -5.5, sE(-5.5), -5.5, { h, color: C.brick });

  yield;
  // The rails: white pickets with a wood cap on the slab's edges over the lobby, the cafe and stair B's hall.
  pickets(room, MEZZ, P.west, P.north, P.east, P.north);
  pickets(room, MEZZ, P.east, P.north, P.east, -7.0);
  yield;
  pickets(room, MEZZ, P.east, -7.0, P.stairA[1], -7.0);
  pickets(room, MEZZ, P.stairA[1], -7.0, P.stairA[1], P.stairA[2]);
  yield;
  pickets(room, MEZZ, P.stairB[1], P.stairB[2], P.west, P.stairB[2]);
  pickets(room, MEZZ, P.west, P.stairB[2], P.west, P.north);

  yield;
  // Lounge chairs and small tables along the glass.
  for (let s = 0.8; s < 21; s += 2.6) {
    room.prop('bsLounge', s, P.north - 1.1, MEZZ, { rot: 0 });
    if (s + 1.3 < 21) room.box(s + 1.3, P.north - 1.1, y, 0.5, 0.45, 0.5, '#f4f3ef', { solid: true });
  }
  for (let t = -18.5; t < -8; t += 2.6) room.prop('bsLounge', P.east + 1.1, t, MEZZ, { rot: -Math.PI / 2 });
  yield;
  slots(room, [P.west, ne[0], tN(0) + 0.1, P.north], deck, 2.4);
  for (const [s, t] of [[4, -22.6], [16, -22.6], [24.2, -13]]) room.light(s, t, MEZZ, { power: 0.4, range: 9, w: 0.3, d: 0.3, drop: room.top(MEZZ) - deck });
  room.label(MEZZ, [P.west, P.east + 3, tN(0), P.north], 'Mezzanine');
  room.label(MEZZ, [P.east, P.east + 3.2, P.north, -5.5], 'Mezzanine');
}
