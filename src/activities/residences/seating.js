import { DECOR_PIECE } from './decordata.js';
import { bedOf, extent, goneBoxes, stockOf } from './decorfit.js';

// Where you sit or lie in a residence room (units.js), as pure data over the plan (unitplan.js) and the decor that is
// out (decordata.js `sit`): the plan's chairs (a 'seat' box, facing away from its 'chairback', or towards the counter
// beside a stool), its sofas (two places each, facing away from the back cushion), the decor seats, and the bed's
// pillow end to rest on. Plan metres; `f` is the way the sitter faces, [±1, 0] or [0, ±1]; `y` the seat's top.

/** The mattress top (m) a resting player lies on, and how far from the headboard the head rests. */
export const REST = { y: 0.57, head: 0.3 };

const axis = (ds, dt) => (Math.abs(ds) >= Math.abs(dt) ? [Math.sign(ds) || 1, 0] : [0, Math.sign(dt) || 1]);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

const plans = new Map();
/** The plan's own seats: { key, s, t, y, f, box (the seat's box index) }. */
export function planSeats(P) {
  if (plans.has(P)) return plans.get(P);
  const out = [], [W, D] = P.size;
  P.boxes.forEach((b, i) => {
    if (b[8] !== 'seat') return;
    const back = P.boxes.filter((x) => x[8] === 'chairback' && dist(x, b) < 0.6).sort((x, y) => dist(x, b) - dist(y, b))[0];
    const counter = !back && P.boxes.filter((x) => x[7] && x[2] + x[4] > 0.7 && x[2] + x[4] < 1.1 && dist(x, b) < 1).sort((x, y) => dist(x, b) - dist(y, b))[0];
    const f = back ? axis(b[0] - back[0], b[1] - back[1]) : counter ? axis(counter[0] - b[0], counter[1] - b[1]) : axis(W / 2 - b[0], D / 2 - b[1]);
    out.push({ key: 'chair:' + out.length, s: b[0], t: b[1], y: b[2] + b[4], f, box: i });
  });
  let n = 0;
  for (const b of P.boxes) {
    if (b[8] !== 'sofa') continue;
    const [s, t, y, w, h, d] = b, long = w >= d, len = long ? w : d;
    const back = P.boxes.find((x) => x[8] === 'cushion' && dist(x, b) < Math.max(w, d) / 2 && (long ? x[3] : x[5]) > len * 0.8);
    const f = back ? axis(s - back[0], t - back[1]) : axis(W / 2 - s, D / 2 - t);
    for (const [m, u] of [[0, -len / 4], [1, len / 4]]) out.push({ key: 'sofa:' + n + ':' + m, s: long ? s + u : s + f[0] * 0.1, t: long ? t + f[1] * 0.1 : t + u, y: y + h, f, sofa: P.boxes.indexOf(b) });
    n++;
  }
  plans.set(P, out);
  return out;
}

/** Every seat in the room: the plan's but the stock put away (`gone`, home.gone) and the decor pieces out that you sit on (`decor`, home.decor). */
export function seatsOf(P, decor = [], gone = []) {
  const skip = goneBoxes(P, gone), out = planSeats(P).filter((st) => st.box == null || !skip.has(st.box));
  decor.forEach((e, i) => {
    const piece = DECOR_PIECE[e?.id];
    if (!piece?.sit || e.s == null) return;
    const c = [1, 0, -1, 0][e.r], n = [0, 1, 0, -1][e.r];
    out.push({ key: 'decor:' + i, s: e.s, t: e.t, y: extent(piece, P, e)[4] + piece.sit, f: [n, -c] });
  });
  return out;
}

/** The plan boxes that make up plan seat `st` (planSeats): a chair's stock piece, or a sofa with its cushions. What the pick outlines. */
export function seatBoxes(P, st) {
  if (st.sofa == null) return (stockOf(P).find((x) => x.boxes.includes(st.box))?.boxes ?? [st.box]).map((j) => P.boxes[j]);
  const b = P.boxes[st.sofa], reach = Math.max(b[3], b[5]) / 2 + 0.1;
  return P.boxes.filter((x) => x === b || (x[8] === 'cushion' && Math.abs(x[0] - b[0]) < reach && Math.abs(x[1] - b[1]) < reach));
}

/** Where you rest on the bed: the head's spot by the pillow, the way to the feet `f`, the bed's length along it; null without a bed. */
export function restOf(P) {
  const b = bedOf(P);
  if (!b) return null;
  const [hs, ht] = b.head, len = hs ? b.w : b.d;
  return { key: 'bed', s: b.s + hs * (len / 2 - REST.head), t: b.t + ht * (len / 2 - REST.head), y: REST.y, f: [-hs, -ht], len };
}
