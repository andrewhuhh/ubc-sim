// Where a decor piece (decordata.js) may go in a unit (unitplan.js), as pure data and arithmetic that the economy rules
// (economy/actions.js), the edit mode (decor.js) and tools/unitplan-check.mjs share: a piece stays inside the room, clear of
// the plan's furniture, the hooks, the door's swing and every other piece, and never cuts the walk from the door to the
// bed or the locker (a flood fill over the floor for a walker of the player's radius).
// A placement is { s, t, r, y, k } in unit-local metres (unitplan.js) with r quarter turns: r 0 faces the door, and a wall
// piece hangs on the far wall at r 0, the left at 1, the door wall at 2 and the right at 3. `y` is the height its bottom
// stands at (the floor, a plan surface or a `shelf` piece under its centre) or a wall piece hangs at, and `k` its scale
// (SCALE). A piece stands on another (a stack) at most STACK high and under the ceiling, and one with a piece on it stays
// put until that comes off (bearing). The plan's stock chairs (stockOf) can be put away (`gone`, home.gone), which takes
// them out of the room's obstacles and seats.
import { UNIT } from './homedata.js';
import { UNIT_PLANS } from './unitplan.js';
import { GRID, FINE, SCALE, STACK, WALL_LOW, DECOR_AREA, DECOR_MIN, DECOR_MAX } from './decordata.js';

/** The walker's radius, the most it steps up (m), the head height it must clear and the flood fill's grid step. */
export const WALK = { R: 0.36, STEP: 0.6, HEAD: 1.7, CELL: 0.05 };
/** How far one extent may touch another before they overlap (m). */
const E = 0.005;
/** The highest surface (m) a 'top' piece rests on. */
const TOP_MAX = 1.2;
/** The length of bed the pillow keeps clear of a duvet (m). */
const PILLOW = 0.55;

/** How many pieces a unit holds out at once: its floor area per resident over DECOR_AREA, between DECOR_MIN and DECOR_MAX. */
export function decorCap(unit) {
  const P = UNIT_PLANS[unit];
  if (!P || !UNIT[unit]) return 0;
  return Math.min(DECOR_MAX, Math.max(DECOR_MIN, Math.round((P.size[0] * P.size[1]) / (UNIT[unit].share || 1) / DECOR_AREA)));
}

const grids = new Map();
/** The plan's walkable cells: clear of every solid box the walker can neither step onto nor duck under. */
function grid(P) {
  if (grids.has(P)) return grids.get(P);
  const [W, D] = P.size, { R, STEP, HEAD, CELL } = WALK;
  const block = P.boxes.filter(([, , y, , h, , , solid]) => solid && y < HEAD && y + h > STEP);
  const nx = Math.ceil(W / CELL), nz = Math.ceil(D / CELL), free = new Uint8Array(nx * nz);
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < nz; j++) {
      const s = (i + 0.5) * CELL, t = (j + 0.5) * CELL;
      if (s < R || s > W - R || t < R || t > D - R) continue;
      free[i * nz + j] = block.every(([bs, bt, , w, , d]) => {
        const dx = Math.max(Math.abs(s - bs) - w / 2, 0), dz = Math.max(Math.abs(t - bt) - d / 2, 0);
        return dx * dx + dz * dz >= R * R;
      }) ? 1 : 0;
    }
  }
  const g = { nx, nz, free };
  grids.set(P, g);
  return g;
}

/**
 * Which of 'door', 'bed' and 'locker' a walker can't reach from just inside the door: [] when all are. `rects`
 * ([s0, s1, t0, t1, ...]) block the floor too, as the placed pieces do.
 */
export function unreachable(P, rects = []) {
  const { R, CELL } = WALK, { nx, nz } = grid(P), free = grid(P).free.slice(), seen = new Uint8Array(nx * nz);
  for (const [s0, s1, t0, t1] of rects) {
    for (let i = Math.max(0, Math.floor((s0 - R) / CELL)); i <= Math.min(nx - 1, Math.floor((s1 + R) / CELL)); i++) {
      for (let j = Math.max(0, Math.floor((t0 - R) / CELL)); j <= Math.min(nz - 1, Math.floor((t1 + R) / CELL)); j++) {
        const s = (i + 0.5) * CELL, t = (j + 0.5) * CELL, dx = Math.max(s0 - s, s - s1, 0), dz = Math.max(t0 - t, t - t1, 0);
        if (dx * dx + dz * dz < R * R) free[i * nz + j] = 0;
      }
    }
  }
  const near = ([s, t]) => {
    const ci = Math.min(nx - 1, Math.max(0, Math.floor(s / CELL))), cj = Math.min(nz - 1, Math.max(0, Math.floor(t / CELL)));
    let best = null, bd = Infinity;
    for (let i = Math.max(0, ci - 3); i <= Math.min(nx - 1, ci + 3); i++) for (let j = Math.max(0, cj - 3); j <= Math.min(nz - 1, cj + 3); j++) {
      const d = (i - ci) ** 2 + (j - cj) ** 2;
      if (free[i * nz + j] && d < bd) { bd = d; best = i * nz + j; }
    }
    return best;
  };
  const start = near([P.door[0], 0.45]);
  if (start == null) return ['door'];
  const queue = [start];
  seen[start] = 1;
  while (queue.length) {
    const k = queue.pop(), i = Math.floor(k / nz), j = k % nz;
    for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) {
      if (a < 0 || b < 0 || a >= nx || b >= nz) continue;
      const m = a * nz + b;
      if (free[m] && !seen[m]) { seen[m] = 1; queue.push(m); }
    }
  }
  return [['bed', P.bed], ['locker', P.locker]].filter(([, at]) => {
    const k = near(at);
    return k == null || !seen[k];
  }).map(([name]) => name);
}

/** The bed the player wakes in: its frame's centre and size (w across, d deep) and which way its head lies ([±1, 0] or [0, ±1]). */
export function bedOf(P) {
  const [bs, bt] = P.bed, at = (s, t, w, d, m = 0) => Math.abs(bs - s) <= w / 2 + m && Math.abs(bt - t) <= d / 2 + m;
  const frame = P.boxes.find(([s, t, y, w, h, d, , solid]) => solid && y === 0 && Math.abs(h - 0.32) < 1e-6 && at(s, t, w, d));
  if (!frame) return null;
  const [s, t, , w, , d] = frame;
  const head = P.boxes.find(([hs, ht, y, hw, h, hd, , solid]) => solid && y === 0 && Math.abs(h - 0.95) < 1e-6 && Math.abs(hs - s) <= w / 2 + 0.05 && Math.abs(ht - t) <= d / 2 + 0.05);
  const ds = head ? head[0] - s : 0, dt = head ? head[1] - t : -1;
  return { s, t, w, d, head: Math.abs(ds) > Math.abs(dt) ? [Math.sign(ds), 0] : [0, Math.sign(dt) || -1] };
}

/** Which outer wall is nearest (s, t), as the r a wall piece hangs at there. */
export function wallAt(P, s, t) {
  const [W, D] = P.size, d = [D - t, s, t, W - s];
  return d.indexOf(Math.min(...d));
}

const snap = (v, g = GRID) => Math.round(v / g) * g;
const mm = (v) => Math.round(v * 1000) / 1000;
/** A requested scale on the SCALE steps, 1 when missing or not a number. */
export const scaleOf = (k) => (Number.isFinite(Number(k)) && k != null ? mm(Math.min(SCALE.max, Math.max(SCALE.min, snap(Number(k), SCALE.step)))) : 1);

const stocks = new Map();
/**
 * The plan's stock furniture you can put away: each chair (its 'seat' box with the 'chair' and 'chairback' parts around
 * it, unitplan.js), as { n, s, t, boxes (plan box indices), y1 (its top) }, n its index in home.gone.
 */
export function stockOf(P) {
  if (!P) return [];
  if (stocks.has(P)) return stocks.get(P);
  const out = [], used = new Set();
  P.boxes.forEach((b, i) => {
    if (b[8] !== 'seat') return;
    const boxes = [i];
    P.boxes.forEach((x, j) => {
      if (j !== i && !used.has(j) && (x[8] === 'chair' || x[8] === 'chairback') && Math.hypot(x[0] - b[0], x[1] - b[1]) < 0.3) boxes.push(j);
    });
    boxes.forEach((j) => used.add(j));
    out.push({ n: out.length, s: b[0], t: b[1], boxes, y1: Math.max(...boxes.map((j) => P.boxes[j][2] + P.boxes[j][4])) });
  });
  stocks.set(P, out);
  return out;
}
/** home.gone as a set of plan box indices: the boxes of every stock piece put away. */
export function goneBoxes(P, gone) {
  const st = stockOf(P), out = new Set();
  for (const n of gone || []) for (const j of st[n]?.boxes || []) out.add(j);
  return out;
}
const bares = new Map();
/** The plan without its stock pieces, which units.js draws with the decor (so putting one away rebuilds no room). */
export function bare(P) {
  if (!bares.has(P)) {
    const skip = new Set(stockOf(P).flatMap((st) => st.boxes));
    bares.set(P, { ...P, boxes: P.boxes.filter((b, i) => !skip.has(i)) });
  }
  return bares.get(P);
}
/** The stock pieces still out (not in `gone`) as plan boxes. */
export const stockBoxes = (P, gone = []) => stockOf(P).flatMap((st) => (gone.includes(st.n) ? [] : st.boxes.map((j) => P.boxes[j])));

/** The stock piece's footprint, [s0, s1, t0, t1, y0, y1]. */
export function stockExtent(P, st) {
  const x = [Infinity, -Infinity, Infinity, -Infinity, 0, st.y1];
  for (const j of st.boxes) {
    const [s, t, , w, , d] = P.boxes[j];
    x[0] = Math.min(x[0], s - w / 2); x[1] = Math.max(x[1], s + w / 2); x[2] = Math.min(x[2], t - d / 2); x[3] = Math.max(x[3], t + d / 2);
  }
  return x;
}

/** The top of each surface a piece may stand on: the plan's (but stock put away) for a 'top' piece, and the `shelf` pieces out. */
function surfaces(piece, P, placed, gone) {
  const out = [];
  if (piece.kind === 'top') {
    const skip = goneBoxes(P, gone);
    P.boxes.forEach(([s, t, y, w, h, d], i) => {
      if (!skip.has(i) && h > 0.02 && y + h <= TOP_MAX) out.push({ x: [s - w / 2, s + w / 2, t - d / 2, t + d / 2], top: y + h, level: 0 });
    });
  }
  if (piece.kind === 'top' || piece.kind === 'floor') {
    for (const o of placed) {
      if (!o.piece.shelf) continue;
      const x = extent(o.piece, P, o.at);
      out.push({ x, top: x[5], level: levelOf(P, placed, o.piece, o.at) + 1 });
    }
  }
  return out;
}
const over = (s, t, x) => s >= x[0] - E && s <= x[1] + E && t >= x[2] - E && t <= x[3] + E;

/** How many pieces stand under a placed one, through `shelf` pieces (0 on the floor or a plan surface). */
export function levelOf(P, placed, piece, at, depth = 0) {
  if (!at.y || piece.kind === 'wall' || piece.kind === 'bed' || depth > STACK) return 0;
  for (const o of placed) {
    if (!o.piece.shelf || o.at === at) continue;
    const x = extent(o.piece, P, o.at);
    if (Math.abs(x[5] - at.y) < E && over(at.s, at.t, x)) return levelOf(P, placed, o.piece, o.at, depth + 1) + 1;
  }
  return 0;
}

/** Whether any of `placed` rests on the piece out `at` (a stack it holds up), so it can't move, resize or pack away. */
export function bearing(P, placed, piece, at) {
  if (!piece.shelf) return false;
  const x = extent(piece, P, at);
  return placed.some((o) => o.at !== at && o.piece.kind !== 'wall' && o.piece.kind !== 'bed' && Math.abs((o.at.y || 0) - x[5]) < E && over(o.at.s, o.at.t, x));
}

/**
 * Where a piece asked for at (s, t) with r quarter turns goes: its centre on the FINE step, a wall piece flat against
 * wall r at height `o.y` (its own `y` by default, from WALL_LOW to under the ceiling), bedding on the bed, any other piece
 * on the highest surface under its centre (surfaces) among `o.placed` ([{ piece, at }]) with `o.gone` stock put away;
 * scaled `o.k` (scaleOf). Null when it can't go anywhere there.
 */
export function seat(piece, P, s, t, r, o = {}) {
  if (!piece || !P || !Number.isFinite(s) || !Number.isFinite(t) || !Number.isInteger(r) || r < 0 || r > 3) return null;
  const [W, D, H] = P.size;
  if (piece.kind === 'bed') {
    const b = bedOf(P);
    return b ? { s: b.s, t: b.t, r: 0 } : null;
  }
  if (s < -1 || s > W + 1 || t < -1 || t > D + 1) return null;
  const k = scaleOf(o.k);
  s = snap(s, FINE);
  t = snap(t, FINE);
  let y = 0;
  if (piece.kind === 'wall') {
    const d = (piece.size[1] * k) / 2, want = Number.isFinite(Number(o.y)) && o.y != null ? Number(o.y) : piece.y;
    if (r === 0) t = D - d;
    else if (r === 2) t = d;
    else if (r === 1) s = d;
    else s = W - d;
    y = Math.min(Math.floor((H - piece.size[2] * k - 0.05) / FINE + 1e-6) * FINE, Math.max(WALL_LOW, snap(want, FINE)));
  } else if (piece.kind !== 'flat') {
    for (const f of surfaces(piece, P, o.placed || [], o.gone)) if (f.top > y && over(s, t, f.x)) y = f.top;
  }
  return { s: mm(s), t: mm(t), r, ...(y ? { y: mm(y) } : {}), ...(k !== 1 ? { k } : {}) };
}

/** The height a placed piece stands on: its `y`, else (a placement saved before `y`) a wall piece's own, a 'top' piece's plan surface under its centre, or the floor. */
function base(piece, P, at) {
  if (at.y != null) return at.y;
  if (piece.kind === 'wall') return piece.y;
  if (piece.kind !== 'top') return 0;
  let y = 0;
  for (const [s, t, by, w, h, d] of P.boxes) {
    const top = by + h;
    if (h > 0.02 && top <= TOP_MAX && top > y && Math.abs(at.s - s) <= w / 2 && Math.abs(at.t - t) <= d / 2) y = top;
  }
  return y;
}

/** A placed piece's extent, [s0, s1, t0, t1, y0, y1]. */
export function extent(piece, P, at) {
  const k = at.k || 1, [w, d, h] = piece.size, odd = at.r % 2, hw = ((odd ? d : w) * k) / 2, hd = ((odd ? w : d) * k) / 2, y = base(piece, P, at);
  return [at.s - hw, at.s + hw, at.t - hd, at.t + hd, y, y + h * k];
}

const flat = (x) => x[5] <= 0.03;
/** Whether two extents overlap: a rug only meets rugs, and anything else only what isn't one. */
const meet = (a, b) => flat(a) === flat(b) && a[0] < b[1] - E && b[0] < a[1] - E && a[2] < b[3] - E && b[2] < a[3] - E && a[4] < b[5] - E && b[4] < a[5] - E;

const kept = new Map();
/** What the plan keeps clear: its boxes (but the stock put away, `gone`), the hooks and what they hang, and the door with its swing. */
function obstacles(P, gone) {
  const key = (gone || []).join();
  if (kept.get(P)?.key === key) return kept.get(P).out;
  const skip = goneBoxes(P, gone);
  const out = P.boxes.flatMap(([s, t, y, w, h, d], i) => (skip.has(i) ? [] : [[s - w / 2, s + w / 2, t - d / 2, t + d / 2, y, y + h]]));
  for (const [s, t, y, f] of P.hooks) {
    const cs = s + f * 0.2, ct = f ? t : t - 0.2;
    out.push([cs - 0.2, cs + 0.2, ct - 0.2, ct + 0.2, y - 0.05, y + 0.5]);
  }
  const [ds, dw] = P.door;
  out.push([ds - dw / 2 - 0.1, ds + dw / 2 + 0.1, 0, dw + 0.15, 0, 2.25]);
  kept.set(P, { key, out });
  return out;
}

/** Whether the walker goes around a piece: a floor piece on the floor blocks the way; rugs, wall and top pieces and stacked ones don't. */
const blocks = (piece, at) => piece.kind === 'floor' && !at.y;

/**
 * Why a piece can't stand `at` (a seat() result) among `placed` ([{ piece, at }], the others already out) with the stock
 * `gone` put away, or null when it can: 'out' (through a wall or the ceiling), 'blocked' (into furniture, a hook, the
 * door's swing or another piece), 'stack' (on a stack already STACK high), 'path' (it would cut the way to the bed or
 * locker) or 'bed' (no bed for bedding).
 */
export function fits(P, placed, piece, at, gone = []) {
  if (piece.kind === 'bed') return bedOf(P) ? null : 'bed';
  const [W, D, H] = P.size, x = extent(piece, P, at);
  if (x[0] < -E || x[1] > W + E || x[2] < -E || x[3] > D + E || x[5] > H - 0.02) return 'out';
  if (obstacles(P, gone).some((o) => meet(x, o))) return 'blocked';
  if (levelOf(P, placed, piece, at) >= STACK) return 'stack';
  const rects = [];
  for (const o of placed) {
    if (o.piece.kind === 'bed') continue;
    const y = extent(o.piece, P, o.at);
    if (meet(x, y)) return 'blocked';
    if (blocks(o.piece, o.at)) rects.push(y);
  }
  if (blocks(piece, at) && unreachable(P, [...rects, x]).length) return 'path';
  return null;
}

/** Why stock piece n can't come back out among `placed` ('blocked' when a piece stands in its place), or null. */
export function stockFits(P, placed, n) {
  const st = stockOf(P)[n];
  if (!st) return 'bad_item';
  const x = stockExtent(P, st);
  return placed.some((o) => o.piece.kind !== 'bed' && o.piece.kind !== 'wall' && meet(x, extent(o.piece, P, o.at))) ? 'blocked' : null;
}

/** A placed piece as unit-plan boxes, [s, t, y, w, h, d, colour, solid]: the model turned by r, or a duvet over the bed. */
export function pieceBoxes(piece, P, at) {
  if (piece.kind === 'bed') return duvet(piece, P);
  const y0 = base(piece, P, at), k = at.k || 1, c = [1, 0, -1, 0][at.r] * k, n = [0, 1, 0, -1][at.r] * k, odd = at.r % 2;
  return piece.boxes.map(([x, z, y, w, h, d, col]) => [at.s + x * c - z * n, at.t + x * n + z * c, y0 + y * k, (odd ? d : w) * k, h * k, (odd ? w : d) * k, col, false]);
}

/** Bedding: a duvet over the bed but its pillow end, and a folded band across its top edge. */
function duvet(piece, P) {
  const b = bedOf(P);
  if (!b) return [];
  const [hs, ht] = b.head, [main, band] = piece.colors;
  if (hs) {
    const len = b.w - PILLOW, s = b.s - (hs * PILLOW) / 2;
    return [[s, b.t, 0.49, len, 0.08, b.d + 0.04, main, false], [s + hs * (len / 2 - 0.1), b.t, 0.495, 0.16, 0.08, b.d + 0.05, band, false]];
  }
  const len = b.d - PILLOW, t = b.t - (ht * PILLOW) / 2;
  return [[b.s, t, 0.49, b.w + 0.04, 0.08, len, main, false], [b.s, t + ht * (len / 2 - 0.1), 0.495, b.w + 0.05, 0.08, 0.16, band, false]];
}

/** Whether a piece fits anywhere in plan P among `placed` ([{ piece, at }]) with the stock `gone` put away: the first free spot on a 0.5 m grid in any turn. */
export function fitsSomewhere(P, placed, piece, gone = []) {
  if (piece.kind === 'bed') return !!bedOf(P);
  const [W, D] = P.size;
  for (let r = 0; r < 4; r++) {
    for (let s = 0.25; s < W; s += 0.5) {
      for (let t = 0.25; t < D; t += 0.5) {
        const at = seat(piece, P, s, t, r, { placed, gone });
        if (at && !fits(P, placed, piece, at, gone)) return true;
      }
    }
  }
  return false;
}
