// The closet's rules: rolling a box and keeping every roll as its own piece. Each piece is an instance with its own
// id, pattern seed and chromatic variant, so copies of one catalog item sit side by side. Clothes don't wear: a `w`
// saved before wear was retired is dropped on read, and a fit entry's wear slot is always 0. Only the server
// rolls and mints ids (actions.js passes its crypto random source); the browser never predicts these. Pure: it
// imports only the cosmetics and headwear registries.
import { BANDS, CAST, CHROMA_WEIGHTS, INTRO, PIECE, POOLS, SLOTS, TIERS } from '../player/cosmeticdata.js';
import { HEADWEAR } from '../player/hairdata.js';

export const PIECES_MAX = 1200;
/** Quest-granted pieces (q set, server/econ.js grantPiece) a closet holds beyond PIECES_MAX, so a reward never meets a full closet. */
export const QUEST_MAX = 64;
/** A quest grant key: '<quest id>:<reward id>'. */
export const QUEST_KEY_RE = /^[a-z0-9:._-]{1,64}$/;
/** Instance ids: ID_LEN random base-36 characters. A piece from before ids (a number) keeps a 7-character id derived from it. */
const ID_LEN = 8, ID_RE = /^[0-9a-z]{7,8}$/, ITEM_RE = /^[a-z0-9][a-z0-9.-]{0,79}$/;

export const freshCloset = () => ({ v: 2, pieces: [] });

const pick = (list, weights, rand) => {
  let r = rand() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < list.length; i++) if ((r -= weights[i]) < 0) return list[i];
  return list[list.length - 1];
};
/**
 * The roll weights of a chromatic piece's colourways, one per entry, so a roll covers exactly its colourways: a
 * colourway named 'Prismatic' takes CHROMA_WEIGHTS' last (prismatic) weight, and the others take its plain weights in
 * order, the last plain weight repeating for any past them. Five colourways ending in Prismatic weigh CHROMA_WEIGHTS.
 */
export const variantWeights = (p) => {
  const plain = CHROMA_WEIGHTS.slice(0, -1), prism = CHROMA_WEIGHTS.at(-1);
  let k = 0;
  return p.chroma.map(([name]) => (name === 'Prismatic' ? prism : plain[Math.min(k++, plain.length - 1)]));
};
/** A rolled piece's chromatic variant: an index into its colourways, or undefined for a piece without any. */
export const rollVariant = (p, rand) => (p.chroma?.length ? pick(p.chroma.map((_, i) => i), variantWeights(p), rand) : undefined);
const same = (a, id, c) => a.id === id && (a.c ?? null) === (c ?? null);

/** The id a piece saved with a numeric uid gets: a bijection of the 32-bit number, so two never meet and 8-character minted ids never match one. */
export const legacyId = (n) => ((Math.imul(n, 0x9e3779b1) ^ 0x5bd1e995) >>> 0).toString(36).padStart(7, '0');

/** A fresh instance id the closet doesn't hold yet. */
export function mintId(cl, rand) {
  for (let tries = 0; tries < 64; tries++) {
    let id = '';
    for (let i = 0; i < ID_LEN; i++) id += Math.min(35, Math.floor(rand() * 36)).toString(36);
    if (!cl.pieces.some((x) => x.u === id)) return id;
  }
  throw new Error('no free piece id');
}

/**
 * The band weights a tier's next open rolls with, given its pity rule (boxdata.js TIERS) and counter n ({ e, l }: opens
 * since an Epic or better, and since a Legendary). Legendary keeps its share up to rule.soft opens, then climbs in even
 * steps to certain on the rule.hard-th; the rule.epic-th open without an Epic or better rolls only Epic and up.
 */
export function pityRates(rates, rule, n) {
  if (!rule) return rates;
  const r = [...rates], k = (n?.l || 0) + 1;
  if (k >= rule.hard) return r.map((_, i) => (i === 5 ? 1 : 0));
  if (k > rule.soft) {
    const rest = r.reduce((a, b) => a + b, 0) - r[5], base = r[5] / (rest + r[5]), p = base + ((1 - base) * (k - rule.soft)) / (rule.hard - rule.soft);
    r[5] = (rest * p) / (1 - p);
  }
  if ((n?.e || 0) + 1 >= rule.epic) r[0] = r[1] = r[2] = 0;
  return r;
}

/** Counts an open of the box's tier into the closet's pity: a band resets its own counter and every one below it. */
function count(cl, box, band) {
  if (!box.pity) return;
  const n = ((cl.pity ||= {})[box.tier] ||= { e: 0, l: 0 });
  n.e = band >= 3 ? 0 : n.e + 1;
  n.l = band === 5 ? 0 : n.l + 1;
}

/**
 * Rolls one piece from a box: band (by the box's tier rates, after the closet's pity for that tier when cl is given,
 * which the open then counts into), piece from its theme, chromatic variant and pattern seed.
 */
export function rollBox(box, rand, cl = null) {
  const band = pick(BANDS.map((_, i) => i), cl ? pityRates(box.rates, box.pity, cl.pity?.[box.tier]) : box.rates, rand);
  if (cl) count(cl, box, band);
  const pool = POOLS[box.theme][band], p = pool[Math.floor(rand() * pool.length)];
  const c = rollVariant(p, rand);
  return { id: p.id, ...(c !== undefined ? { c } : {}), s: Math.floor(rand() * 1000) };
}

/** Puts a rolled piece in the closet as a new instance. Returns { piece, copies } with how many of that item and variant it now holds. */
export function receive(cl, got, now, rand) {
  const piece = { u: mintId(cl, rand), ...got, at: now };
  cl.pieces.push(piece);
  return { piece, copies: cl.pieces.filter((x) => same(x, got.id, got.c)).length };
}

/** Whether the closet can take another roll. */
export const roomFor = (cl) => cl.pieces.filter((x) => !x.q).length < PIECES_MAX;

/** Owned pieces grouped by catalog item and chromatic variant, each group's copies oldest first. */
export function grouped(pieces) {
  const out = new Map();
  for (const x of pieces) {
    if (!PIECE[x.id]) continue;
    const key = x.id + '|' + (x.c ?? '');
    (out.get(key) || out.set(key, []).get(key)).push(x);
  }
  for (const list of out.values()) list.sort((a, b) => a.at - b.at || (a.u < b.u ? -1 : 1));
  return out;
}

/**
 * Sorts a saved closet into one the rules can run on: bad or repeated ids are dropped and numeric ids become legacyId.
 * A piece whose item the catalog no longer has is kept as it was saved (id, seed, time, lock), inert, so a catalog
 * change never deletes what a player owns (tools/catalog-check.mjs keeps shipped ids from disappearing).
 */
export function cleanCloset(src) {
  const cl = freshCloset();
  const num = (v) => (Number.isFinite(v) ? v : 0);
  const seen = new Set();
  let rolled = 0, quest = 0;
  for (const x of Array.isArray(src?.pieces) ? src.pieces.slice(0, PIECES_MAX + QUEST_MAX) : []) {
    const p = PIECE[x?.id];
    const u = typeof x?.u === 'string' && ID_RE.test(x.u) ? x.u : Number.isInteger(x?.u) && x.u > 0 ? legacyId(x.u) : null;
    if (!u || seen.has(u) || !(p || (typeof x.id === 'string' && ITEM_RE.test(x.id)))) continue;
    const n = p?.chroma?.length || p?.ways?.length;
    const c = p ? (n && Number.isInteger(x.c) && x.c >= 0 && x.c < n ? x.c : p.chroma ? 0 : undefined) : Number.isInteger(x.c) && x.c >= 0 && x.c < 16 ? x.c : undefined;
    const q = typeof x.q === 'string' && QUEST_KEY_RE.test(x.q) ? x.q : null;
    if (q ? ++quest > QUEST_MAX : ++rolled > PIECES_MAX) continue;
    seen.add(u);
    cl.pieces.push({ u, id: x.id, ...(c !== undefined ? { c } : {}), s: Math.max(0, Math.min(999, Math.round(num(x.s)))), at: num(x.at), ...(x.lk ? { lk: 1 } : {}), ...(q ? { q } : {}) });
  }
  const whole = (v, max) => Math.max(0, Math.min(max, Math.floor(num(v))));
  for (const t of TIERS) {
    const n = src?.pity?.[t.key], bought = whole(src?.intro?.[t.key], INTRO);
    if (t.pity && n && (n.e || n.l)) (cl.pity ||= {})[t.key] = { e: whole(n.e, t.pity.epic), l: whole(n.l, t.pity.hard) };
    if (bought) (cl.intro ||= {})[t.key] = bought;
  }
  return cl;
}

/**
 * Where a piece is worn, its fit key: its slot, except that accessories sit at their attachment point, a watch on
 * the wrist ('wrist'), gloves on the hands ('hands') and the rest at the neck ('acc'), so one of each can be worn.
 */
const POINT = { watch: 'wrist', gloves: 'hands' };
export const fitKey = (p) => (!p ? null : p.slot === 'acc' ? POINT[p.base] || 'acc' : p.slot);

/** The look's fit: one resolved [id, c, w, s, u] per fit key (w always 0), and a worn legendary in 'outfit'. */
export const FIT_SLOTS = [...SLOTS, 'wrist', 'hands', 'outfit'];

/** The fit keys a full outfit always takes: everything worn on the body. */
const BODY = ['top', 'bottom', 'shoes', 'bag', 'acc', 'wrist', 'hands'];

/**
 * Whether a hat or glasses can go with a full outfit: a hat only when the outfit has no head part, nothing over the
 * head (a hood, helmet or hat among its extras, player/hairdata.js HEADWEAR) and no fills: ['head']; glasses only when
 * it has no eyes part and no sealed helmet.
 */
export function outfitAllows(o) {
  const extra = (o?.parts?.extra || []).map((e) => HEADWEAR['extra:' + e]).filter(Boolean);
  return {
    head: !!o?.parts && !o.parts.head && !(o.fills || []).includes('head') && !extra.length,
    eyes: !!o?.parts && !o.parts.eyes && !extra.some((h) => h.hide),
  };
}

/**
 * The fit keys a piece takes: a full outfit every body key, and the head and eyes unless it allows a hat or
 * glasses (outfitAllows); any other piece its own key and any slot it fills (a dress, fills: ['bottom']).
 */
export function coversOf(p) {
  if (!p) return [];
  if (p.slot !== 'outfit') return [fitKey(p), ...(p.fills || [])];
  const ok = outfitAllows(p);
  return [...BODY, ...(ok.head ? [] : ['head']), ...(ok.eyes ? [] : ['eyes'])];
}

/**
 * A fit with nothing in conflict, outfit first: a full outfit keeps only the hat and glasses it allows, then each
 * other key in FIT_SLOTS order keeps its piece unless an earlier one takes its key. Entries stay as they are; one
 * under the wrong key moves to its piece's key (a watch saved under 'acc' before the wrist had its own).
 */
const worn = (k, e) => (Array.isArray(e) ? PIECE[e[0]] || (k === 'outfit' ? CAST[e[0]] : null) : null);

export function normalizeFit(fit) {
  const at = {};
  for (const [k, e] of Object.entries(fit || {})) {
    const p = worn(k, e), key = fitKey(p);
    if (!p || !FIT_SLOTS.includes(k) || (k !== key && !(k === 'acc' && p.slot === 'acc'))) continue;
    if (!at[key] || k === key) at[key] = e;
  }
  const out = {}, taken = new Set();
  for (const key of ['outfit', ...FIT_SLOTS.filter((k) => k !== 'outfit')]) {
    const e = at[key], covers = e ? coversOf(worn(key, e)) : [];
    if (!e || covers.some((k) => taken.has(k))) continue;
    out[key] = e;
    for (const k of covers) taken.add(k);
  }
  return out;
}

/**
 * Rewrites a fit from the closet's own copies: an entry naming an instance (u) keeps it only while the closet holds
 * it; an entry from before ids takes the oldest copy of its item and variant. Each takes that copy's seed and id,
 * with wear 0. Then normalizeFit drops what conflicts, outfit first, so a full outfit takes off everything on the
 * body but the hat and glasses it allows, and a piece in a slot another worn piece fills (a bottom under a dress)
 * comes off. The server runs it on every profile write and region hello; the browser runs it when its closet changes.
 */
export function fitFromCloset(fit, cl) {
  const out = {};
  for (const [slot, e] of Object.entries(normalizeFit(fit))) {
    const p = PIECE[e[0]];
    if (!p) continue;
    const mine = cl?.pieces || [];
    const own = typeof e[4] === 'string'
      ? mine.find((x) => x.u === e[4] && x.id === p.id)
      : grouped(mine).get(p.id + '|' + (p.chroma ? (Number.isInteger(e[1]) ? e[1] : 0) : p.ways?.length && Number.isInteger(e[1]) ? e[1] : ''))?.[0];
    if (own) out[slot] = [own.id, own.c ?? null, 0, own.s, own.u];
  }
  return out;
}

/**
 * The fit with one more piece on: every worn piece that takes a key the new one takes comes off (coversOf). A full
 * outfit takes off everything on the body and any hat or glasses it doesn't allow; a piece on the body takes off a
 * full outfit; a dress takes off the bottom and a bottom the dress; a watch, gloves and a necklace sit side by side.
 * Taking the new piece off later leaves its keys empty, so the base look shows there again.
 */
export function wearPiece(fit, entry) {
  const p = PIECE[entry?.[0]], out = { ...normalizeFit(fit) };
  if (!p) return out;
  const mine = coversOf(p);
  for (const [slot, e] of Object.entries(out)) if (coversOf(worn(slot, e)).some((s) => mine.includes(s))) delete out[slot];
  out[fitKey(p)] = entry;
  return out;
}

/** The fit without the piece in one slot. */
export const takeOff = (fit, slot) => Object.fromEntries(Object.entries(fit || {}).filter(([k]) => k !== slot));
