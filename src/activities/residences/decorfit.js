// Where a decor piece (decordata.js) may go in a unit (unitplan.js), as pure data and arithmetic that the economy rules
// (economy/actions.js), the edit mode (decor.js) and tools/unitplan-check.mjs share: a piece stays inside the room, clear of
// the plan's furniture, the hooks, the door's swing and every other piece, and never cuts the walk from the door to the
// bed or the locker (a flood fill over the floor for a walker of the player's radius).
// A placement is { s, t, r } in unit-local metres (unitplan.js) with r quarter turns: r 0 faces the door, and a wall
// piece hangs on the far wall at r 0, the left at 1, the door wall at 2 and the right at 3.
import { UNIT } from './homedata.js';
import { UNIT_PLANS } from './unitplan.js';
import { GRID, DECOR_AREA, DECOR_MIN, DECOR_MAX } from './decordata.js';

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

const snap = (v) => Math.round(v / GRID) * GRID;
const mm = (v) => Math.round(v * 1000) / 1000;

/**
 * Where a piece asked for at (s, t) with r quarter turns goes: its centre on the grid, a wall piece flat against wall r,
 * bedding on the bed. Null when it can't go anywhere there.
 */
export function seat(piece, P, s, t, r) {
  if (!piece || !P || !Number.isFinite(s) || !Number.isFinite(t) || !Number.isInteger(r) || r < 0 || r > 3) return null;
  const [W, D] = P.size;
  if (piece.kind === 'bed') {
    const b = bedOf(P);
    return b ? { s: b.s, t: b.t, r: 0 } : null;
  }
  if (s < -1 || s > W + 1 || t < -1 || t > D + 1) return null;
  s = snap(s);
  t = snap(t);
  if (piece.kind === 'wall') {
    const d = piece.size[1] / 2;
    if (r === 0) t = D - d;
    else if (r === 2) t = d;
    else if (r === 1) s = d;
    else s = W - d;
  }
  return { s: mm(s), t: mm(t), r };
}

/** The height a placed piece stands on: a wall piece's own, a 'top' piece's the plan surface under its centre, else the floor. */
function base(piece, P, at) {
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
  const [w, d, h] = piece.size, odd = at.r % 2, hw = (odd ? d : w) / 2, hd = (odd ? w : d) / 2, y = base(piece, P, at);
  return [at.s - hw, at.s + hw, at.t - hd, at.t + hd, y, y + h];
}

const flat = (x) => x[5] <= 0.03;
/** Whether two extents overlap: a rug only meets rugs, and anything else only what isn't one. */
const meet = (a, b) => flat(a) === flat(b) && a[0] < b[1] - E && b[0] < a[1] - E && a[2] < b[3] - E && b[2] < a[3] - E && a[4] < b[5] - E && b[4] < a[5] - E;

const kept = new Map();
/** What the plan keeps clear: its boxes, the hooks and what they hang, and the door with its swing. */
function obstacles(P) {
  if (kept.has(P)) return kept.get(P);
  const out = P.boxes.map(([s, t, y, w, h, d]) => [s - w / 2, s + w / 2, t - d / 2, t + d / 2, y, y + h]);
  for (const [s, t, y, f] of P.hooks) {
    const cs = s + f * 0.2, ct = f ? t : t - 0.2;
    out.push([cs - 0.2, cs + 0.2, ct - 0.2, ct + 0.2, y - 0.05, y + 0.5]);
  }
  const [ds, dw] = P.door;
  out.push([ds - dw / 2 - 0.1, ds + dw / 2 + 0.1, 0, dw + 0.15, 0, 2.25]);
  kept.set(P, out);
  return out;
}

/** Whether the walker goes around a piece: a floor piece blocks the way; rugs, wall and top pieces don't. */
const blocks = (piece) => piece.kind === 'floor';

/**
 * Why a piece can't stand `at` (a seat() result) among `placed` ([{ piece, at }], the others already out), or null
 * when it can: 'out' (through a wall), 'blocked' (into furniture, a hook, the door's swing or another piece), 'path'
 * (it would cut the way to the bed or locker) or 'bed' (no bed for bedding).
 */
export function fits(P, placed, piece, at) {
  if (piece.kind === 'bed') return bedOf(P) ? null : 'bed';
  const [W, D] = P.size, x = extent(piece, P, at);
  if (x[0] < -E || x[1] > W + E || x[2] < -E || x[3] > D + E) return 'out';
  if (obstacles(P).some((o) => meet(x, o))) return 'blocked';
  const rects = [];
  for (const o of placed) {
    if (o.piece.kind === 'bed') continue;
    const y = extent(o.piece, P, o.at);
    if (meet(x, y)) return 'blocked';
    if (blocks(o.piece)) rects.push(y);
  }
  if (blocks(piece) && unreachable(P, [...rects, x]).length) return 'path';
  return null;
}

/** A placed piece as unit-plan boxes, [s, t, y, w, h, d, colour, solid]: the model turned by r, or a duvet over the bed. */
export function pieceBoxes(piece, P, at) {
  if (piece.kind === 'bed') return duvet(piece, P);
  const y0 = base(piece, P, at), c = [1, 0, -1, 0][at.r], n = [0, 1, 0, -1][at.r], odd = at.r % 2;
  return piece.boxes.map(([x, z, y, w, h, d, col]) => [at.s + x * c - z * n, at.t + x * n + z * c, y0 + y, odd ? d : w, h, odd ? w : d, col, false]);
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

/** Whether a piece fits anywhere in plan P among `placed` ([{ piece, at }]): the first free spot on a 0.5 m grid in any turn. */
export function fitsSomewhere(P, placed, piece) {
  if (piece.kind === 'bed') return !!bedOf(P);
  const [W, D] = P.size;
  for (let r = 0; r < 4; r++) {
    for (let s = 0.25; s < W; s += 0.5) {
      for (let t = 0.25; t < D; t += 0.5) {
        const at = seat(piece, P, s, t, r);
        if (at && !fits(P, placed, piece, at)) return true;
      }
    }
  }
  return false;
}
