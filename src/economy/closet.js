// The closet's rules: rolling a box, turning duplicates into cloth, and patchwork (20 cloth of one band for a
// chance at a piece one band up). Only the server rolls (actions.js passes its crypto random source); the
// browser never predicts these. Pure: it imports only the cosmetics registry.
import { BANDS, WEAR, CHROMA_WEIGHTS, PIECE, POOLS, BY_BAND, SLOTS, wearBand } from '../player/cosmeticdata.js';

export const PIECES_MAX = 1200, CLOTH_MAX = 400;
/** Patchwork: cloth per stitch, cloth given back on a failure, and the spread of the result's wear. */
export const PATCH = { n: 20, keep: 5, spread: 0.04 };
const UID_MAX = 2 ** 31 - 1;

export const freshCloset = () => ({ v: 1, next: 1, pieces: [], cloth: [] });

const round = (w) => Math.round(Math.min(1, Math.max(0, w)) * 1e6) / 1e6;
const pick = (list, weights, rand) => {
  let r = rand() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < list.length; i++) if ((r -= weights[i]) < 0) return list[i];
  return list[list.length - 1];
};
const variant = (p, rand) => (p.chroma ? pick([0, 1, 2, 3, 4], CHROMA_WEIGHTS, rand) : undefined);
const same = (a, id, c) => a.id === id && (a.c ?? null) === (c ?? null);

/** The chance a patchwork of these cloth succeeds: the mean of their wear bands' scores. */
export const patchOdds = (cloth) => cloth.reduce((s, x) => s + WEAR[wearBand(x.w)].score, 0) / cloth.length;

/** Rolls one piece from a box: band (by the box's tier rates), piece from its theme, chromatic variant, wear and pattern seed. */
export function rollBox(box, rand) {
  const band = pick(BANDS.map((_, i) => i), box.rates, rand);
  const pool = POOLS[box.theme][band], p = pool[Math.floor(rand() * pool.length)];
  const c = variant(p, rand);
  return { id: p.id, ...(c !== undefined ? { c } : {}), w: round(rand() * box.wearMax), s: Math.floor(rand() * 1000) };
}

/**
 * Puts a rolled piece in the closet. A piece already owned (same id and variant) becomes cloth of its band;
 * when the new copy is in better shape, it is kept and the old copy becomes the cloth instead.
 * Returns { piece } or { piece, cloth, swapped } (piece is the copy now owned).
 */
export function receive(cl, got, now) {
  const p = PIECE[got.id], old = cl.pieces.find((x) => same(x, got.id, got.c));
  const uid = () => {
    const u = cl.next;
    cl.next = Math.min(UID_MAX, cl.next + 1);
    return u;
  };
  if (!old) {
    const piece = { u: uid(), ...got, at: now };
    cl.pieces.push(piece);
    return { piece };
  }
  const swapped = got.w < old.w;
  const worn = swapped ? old.w : got.w;
  if (swapped) Object.assign(old, { w: got.w, s: got.s, at: now });
  const cloth = { u: uid(), b: p.band, w: worn, at: now };
  cl.cloth.push(cloth);
  if (cl.cloth.length > CLOTH_MAX) cl.cloth.splice(0, cl.cloth.length - CLOTH_MAX);
  return { piece: old, cloth, swapped };
}

/** Whether the closet can take another roll. */
export const roomFor = (cl) => cl.pieces.length < PIECES_MAX && cl.cloth.length < CLOTH_MAX;

/**
 * Patchwork: exactly PATCH.n distinct cloth the closet holds, all of one band below legendary. Rolls the odds;
 * a success uses them all for a random piece one band up (one not owned yet when there is one), with their mean
 * wear ± PATCH.spread; a failure uses all but the PATCH.keep cleanest. Returns { ok, ... } or { ok: false, err }.
 */
export function patch(cl, us, rand, now) {
  if (!Array.isArray(us) || us.length !== PATCH.n || new Set(us).size !== PATCH.n) return { ok: false, err: 'bad_count' };
  const list = us.map((u) => cl.cloth.find((x) => x.u === u));
  if (list.some((x) => !x)) return { ok: false, err: 'bad_item' };
  const b = list[0].b;
  if (list.some((x) => x.b !== b)) return { ok: false, err: 'mixed' };
  if (b >= BANDS.length - 1) return { ok: false, err: 'top_band' };
  const p = patchOdds(list), won = rand() < p;
  const kept = won ? [] : [...list].sort((x, y) => x.w - y.w || x.u - y.u).slice(0, PATCH.keep).map((x) => x.u);
  const used = new Set(us.filter((u) => !kept.includes(u)));
  cl.cloth = cl.cloth.filter((x) => !used.has(x.u));
  if (!won) return { ok: true, p, won, kept };
  const up = BY_BAND[b + 1], fresh = up.filter((x) => !cl.pieces.some((y) => y.id === x.id));
  const pool = fresh.length ? fresh : up, it = pool[Math.floor(rand() * pool.length)];
  const c = variant(it, rand);
  const mean = list.reduce((s, x) => s + x.w, 0) / list.length;
  const got = { id: it.id, ...(c !== undefined ? { c } : {}), w: round(mean + (rand() * 2 - 1) * PATCH.spread), s: Math.floor(rand() * 1000) };
  return { ok: true, p, won, ...receive(cl, got, now) };
}

/** Sorts a saved closet into one the rules can run on: unknown pieces and bad cloth are dropped. */
export function cleanCloset(src) {
  const cl = freshCloset();
  const num = (v) => (Number.isFinite(v) ? v : 0);
  const seen = new Set();
  let top = 0;
  for (const x of Array.isArray(src?.pieces) ? src.pieces.slice(0, PIECES_MAX) : []) {
    const p = PIECE[x?.id], u = Math.round(num(x?.u));
    if (!p || !(u > 0) || seen.has(u)) continue;
    const c = p.chroma && Number.isInteger(x.c) && x.c >= 0 && x.c < p.chroma.length ? x.c : p.chroma ? 0 : undefined;
    if (cl.pieces.some((y) => same(y, p.id, c))) continue;
    seen.add(u);
    top = Math.max(top, u);
    cl.pieces.push({ u, id: p.id, ...(c !== undefined ? { c } : {}), w: round(num(x.w)), s: Math.max(0, Math.min(999, Math.round(num(x.s)))), at: num(x.at) });
  }
  for (const x of Array.isArray(src?.cloth) ? src.cloth.slice(0, CLOTH_MAX) : []) {
    const u = Math.round(num(x?.u)), b = x?.b;
    if (!(u > 0) || seen.has(u) || !Number.isInteger(b) || b < 0 || b >= BANDS.length) continue;
    seen.add(u);
    top = Math.max(top, u);
    cl.cloth.push({ u, b, w: round(num(x.w)), at: num(x.at) });
  }
  cl.next = Math.min(UID_MAX, Math.max(top + 1, Math.round(num(src?.next)) || 1));
  return cl;
}


/** The look's fit: one resolved [id, c, w, s] per slot, and a worn legendary in 'outfit'. */
export const FIT_SLOTS = [...SLOTS, 'outfit'];

/**
 * Rewrites a fit from the closet's own copies: each entry keeps only a piece the closet holds in the right slot
 * (same id and chromatic variant) and takes that copy's wear and seed. The server runs it on every profile write
 * and region hello, so peers see the real wear; the browser runs it when its closet changes.
 */
export function fitFromCloset(fit, cl) {
  const out = {};
  for (const slot of FIT_SLOTS) {
    const e = fit?.[slot], p = Array.isArray(e) && PIECE[e[0]];
    if (!p || p.slot !== slot) continue;
    const own = cl?.pieces?.find((x) => same(x, p.id, p.chroma && Number.isInteger(e[1]) ? e[1] : null));
    if (own) out[slot] = [own.id, own.c ?? null, own.w, own.s];
  }
  return out;
}

/** The fit with one more piece on: a legendary takes off the pieces in the slots it fills, and a piece takes off a legendary that fills its slot. */
export function wearPiece(fit, entry) {
  const p = PIECE[entry?.[0]], out = { ...fit };
  if (!p) return out;
  if (p.slot === 'outfit') for (const s of Object.keys(p.parts)) delete out[s];
  else if (PIECE[out.outfit?.[0]]?.parts[p.slot]) delete out.outfit;
  out[p.slot] = entry;
  return out;
}

/** The fit without the piece in one slot. */
export const takeOff = (fit, slot) => Object.fromEntries(Object.entries(fit || {}).filter(([k]) => k !== slot));
