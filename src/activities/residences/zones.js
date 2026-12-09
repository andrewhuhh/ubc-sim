import { UNIT_PLANS } from './unitplan.js';
import { bedOf } from './decorfit.js';

// Where each of a residence room's prompts is live (units.js target), as pure data and arithmetic over the plan
// (unitplan.js): one zone per object, shaped by it, the doorway for Leave, a band in front of the closet's face, the
// bed's open sides (its head half to rest, its foot half to wake there), and a patch around the paint tin and the decor box. A spot on the floor counts for a zone only when
// it is clear of solid furniture and the object is in plain view from it (no wall or tall piece between them), and a
// spot two zones reach goes to the nearer object, so a place in the room offers one prompt. Built once per plan on a
// CELL grid, so the per-frame test is one lookup. Plan metres throughout (the realm draws them ROOM_SCALE times).

/** Grid step (m); the doorway's margin each side and depth; the closet zone's margin each side and depth; the bed band; the radius round the tin and box. */
export const ZONE = { cell: 0.05, door: [0.1, 0.85], closet: [0.1, 1.0], bed: 0.7, item: 0.85, switch: 0.6 };
/** The light switch beside the door: how far past the door's edge (m) and its plate's height (centre, m). */
const SWITCH = { off: 0.2, y: 1.12 };
/** Boxes this tall (top, m) block the view to an object. */
const SIGHT = 1.0;

const rectOf = ([s, t, , w, , d]) => [s - w / 2, s + w / 2, t - d / 2, t + d / 2];
const inRect = (s, t, [s0, s1, t0, t1]) => s >= s0 && s <= s1 && t >= t0 && t <= t1;

/** Which way a piece's front faces: along its shallow axis, towards the room's middle. */
export function frontOf(P, s, t, w, d) {
  const [W, D] = P.size;
  return w <= d ? { axis: 's', sign: s < W / 2 ? 1 : -1 } : { axis: 't', sign: t < D / 2 ? 1 : -1 };
}

const near = (a) => (b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
/** The solid body a doors face (part 'doors') hangs on: the nearest tall solid box. */
const bodyOf = (P, face) => P.boxes.filter((b) => b[7] && b[4] > 1.5).sort((a, b) => near(face)(a) - near(face)(b))[0] ?? null;

/** Which way a doors face looks: along its thin axis, away from the body it hangs on. */
export function faceDir(P, face) {
  const [s, t, , w, , d] = face, body = bodyOf(P, face), axis = w <= d ? 's' : 't';
  if (!body) return frontOf(P, s, t, w, d);
  return { axis, sign: (axis === 's' ? s - body[0] : t - body[1]) >= 0 ? 1 : -1 };
}

/** The closet: its doors' face box (part 'doors') nearest the plan's locker point, the solid body behind it and the way it faces; null without one. */
export function closetOf(P) {
  const face = P.boxes.filter((b) => b[8] === 'doors').sort((a, b) => near(P.locker)(a) - near(P.locker)(b))[0];
  return face ? { face, body: bodyOf(P, face), f: faceDir(P, face) } : null;
}

/**
 * The light switch on the door wall, beside the door on the side that is clear (no box within reach of the plate
 * between 0.95 and 1.3 m and less than 0.3 m into the room) and inside the room: { s, t, y }, plan metres; t is the
 * wall's inner face. Pure, so zones, the look and the tools share it.
 */
export function switchOf(P) {
  const [W] = P.size, [ds, dw] = P.door;
  const clear = (s) => s > 0.12 && s < W - 0.12 && !P.boxes.some((b) => b[6] && Math.abs(b[0] - s) < b[3] / 2 + 0.08 && b[1] - b[5] / 2 < 0.3 && b[2] < 1.3 && b[2] + b[4] > 0.95);
  const right = ds + dw / 2 + SWITCH.off, left = ds - dw / 2 - SWITCH.off;
  return { s: clear(right) || !clear(left) ? right : left, t: 0, y: SWITCH.y };
}

/** Whether segment a to b crosses rect r (slab test). */
function crosses(as, at, bs, bt, [s0, s1, t0, t1]) {
  let lo = 0, hi = 1;
  for (const [p, d, a, b] of [[as, bs - as, s0, s1], [at, bt - at, t0, t1]]) {
    if (Math.abs(d) < 1e-9) {
      if (p < a || p > b) return false;
      continue;
    }
    let u = (a - p) / d, v = (b - p) / d;
    if (u > v) [u, v] = [v, u];
    lo = Math.max(lo, u);
    hi = Math.min(hi, v);
    if (lo > hi) return false;
  }
  return true;
}

/** The plan's zones: [{ k, at: [s, t] the object's point, has(s, t) }], k one of leave, switch, closet, bed, paint, decor. */
export function zonesOf(P) {
  const [ds, dw] = P.door, out = [], [dm, dd] = ZONE.door, sw = switchOf(P);
  out.push({ k: 'leave', at: [ds, 0], has: (s, t) => inRect(s, t, [ds - dw / 2 - dm, ds + dw / 2 + dm, 0, dd]) });
  out.push({ k: 'switch', at: [sw.s, 0], has: (s, t) => Math.hypot(s - sw.s, t) < ZONE.switch });
  const c = closetOf(P);
  if (c) {
    const [s, t, , w, , d] = c.face, f = c.f, depth = f.axis === 's' ? w : d, long = (f.axis === 's' ? d : w) / 2 + ZONE.closet[0], deep = ZONE.closet[1];
    const at = f.axis === 's' ? [s + (f.sign * depth) / 2, t] : [s, t + (f.sign * depth) / 2];
    const r = f.axis === 's' ? [Math.min(at[0], at[0] + f.sign * deep), Math.max(at[0], at[0] + f.sign * deep), t - long, t + long] : [s - long, s + long, Math.min(at[1], at[1] + f.sign * deep), Math.max(at[1], at[1] + f.sign * deep)];
    out.push({ k: 'closet', at, has: (ps, pt) => inRect(ps, pt, r) });
  }
  const b = bedOf(P);
  if (b) {
    const m = ZONE.bed, frame = [b.s - b.w / 2, b.s + b.w / 2, b.t - b.d / 2, b.t + b.d / 2], [hs, ht] = b.head;
    const band = (s, t) => inRect(s, t, [frame[0] - m, frame[1] + m, frame[2] - m, frame[3] + m]) && !inRect(s, t, frame)
      && !(hs && Math.sign(s - b.s) === hs && Math.abs(s - b.s) > b.w / 2) && !(ht && Math.sign(t - b.t) === ht && Math.abs(t - b.t) > b.d / 2);
    const head = (s, t) => (s - b.s) * hs + (t - b.t) * ht > 0, q = (hs ? b.w : b.d) / 4;
    out.push({ k: 'rest', o: 'bed', at: [b.s + hs * q, b.t + ht * q], has: (s, t) => band(s, t) && head(s, t) });
    out.push({ k: 'bed', at: [b.s - hs * q, b.t - ht * q], has: (s, t) => band(s, t) && !head(s, t) });
  }
  for (const k of ['paint', 'decor']) {
    const at = P[k];
    if (at) out.push({ k, at, has: (s, t) => Math.hypot(s - at[0], t - at[1]) < ZONE.item });
  }
  return out;
}

const built = new Map();
/** The plan's zone grid: { list (zonesOf), nx, nz, owner (a zone index per cell, -1 for none), shared (cells two or more zones reached before the nearer took them) }. */
export function zoneGrid(P) {
  if (built.has(P)) return built.get(P);
  const [W, D] = P.size, C = ZONE.cell, nx = Math.ceil(W / C), nz = Math.ceil(D / C), list = zonesOf(P);
  const solid = P.boxes.filter((b) => b[7] && b[4] > 0.3).map(rectOf);
  const tall = P.boxes.filter((b) => b[7] && b[2] + b[4] > SIGHT);
  const sees = (s, t, [as, at]) => tall.every((b) => {
    const r = rectOf(b);
    return inRect(as, at, [r[0] - 0.05, r[1] + 0.05, r[2] - 0.05, r[3] + 0.05]) || !crosses(s, t, as, at, r);
  });
  const owner = new Int8Array(nx * nz).fill(-1);
  let shared = 0;
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < nz; j++) {
      const s = (i + 0.5) * C, t = (j + 0.5) * C;
      if (solid.some((r) => inRect(s, t, r))) continue;
      let best = -1, bd = Infinity, n = 0;
      list.forEach((z, zi) => {
        if (!z.has(s, t) || !sees(s, t, z.at)) return;
        n++;
        const d = Math.hypot(s - z.at[0], t - z.at[1]);
        if (d < bd) [best, bd] = [zi, d];
      });
      owner[i * nz + j] = best;
      if (n > 1) shared++;
    }
  }
  const g = { list, nx, nz, owner, shared };
  built.set(P, g);
  return g;
}

/** The zone live at plan point (s, t), or null. */
export function zoneAt(P, s, t) {
  const g = zoneGrid(P), C = ZONE.cell, i = Math.floor(s / C), j = Math.floor(t / C);
  if (i < 0 || j < 0 || i >= g.nx || j >= g.nz) return null;
  const k = g.owner[i * g.nz + j];
  return k < 0 ? null : g.list[k];
}
