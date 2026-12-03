// Gear: the stats a worn piece rolls and what the whole fit adds up to. Every roll is a pure function of the piece
// instance (its id, instance id, pattern seed and wear), so pieces owned before stats existed get theirs with no
// migration. The server applies the result (economy/actions.js, ctx.gear); the browser only predicts and shows it.
// Pure: it imports registries, the price table and the real-time units.
import { PIECE } from '../player/cosmeticdata.js';
import { STATS, SLOT_POOL, BAND_STATS, BAND_SCALE, QUALITY_SHARE, SET_WEIGHT, SETS, SET_FROM, INCOME_CAP, STAT_FREE } from '../player/statdata.js';
import { category, itemOf } from './prices.js';
import { MINUTE } from '../core/realtime.js';

function hash(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

function rng(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const round = (k, v) => (STATS[k].unit === 'ms' ? Math.round(v) : Math.round(v * 10) / 10);

/**
 * The stats one piece instance rolls, [[stat, value], ...]: BAND_STATS[band] distinct stats from its slot's pool (an
 * outfit's from every slot it fills), its set's own stats weighted SET_WEIGHT, each inside the stat's range stretched
 * by BAND_SCALE. QUALITY_SHARE of each roll follows the wear (Pristine rolls high), the rest the piece's own seed.
 */
export function pieceStats(x) {
  const p = PIECE[x?.id];
  if (!p) return [];
  const r = rng(hash(p.id + '|' + (x.u ?? '') + '|' + (x.s ?? 0)));
  const own = SETS[p.box]?.stats || [];
  const slots = p.slot === 'outfit' ? Object.keys(p.parts).filter((s) => SLOT_POOL[s]) : [p.slot];
  const pool = [...new Set([...slots.flatMap((s) => SLOT_POOL[s] || []), ...own])];
  const weight = (k) => (own.includes(k) ? SET_WEIGHT : 1);
  const q = 1 - Math.min(1, Math.max(0, Number(x.w) || 0)), out = [];
  for (let n = Math.min(BAND_STATS[p.band], pool.length); n > 0; n--) {
    let t = r() * pool.reduce((a, k) => a + weight(k), 0), i = 0;
    for (; i < pool.length - 1; i++) if ((t -= weight(pool[i])) < 0) break;
    const k = pool.splice(i, 1)[0], [lo, hi] = STATS[k].range;
    out.push([k, round(k, (lo + (hi - lo) * (QUALITY_SHARE * q + (1 - QUALITY_SHARE) * r())) * BAND_SCALE[p.band])]);
  }
  return out;
}

function merge(mods, m) {
  for (const key of ['snaps', 'seed', 'rain', 'big', 'fare']) if (m[key]) mods[key] = Math.max(mods[key] || 0, m[key]);
  if (m.glut) mods.glut = Math.min(mods.glut ?? 1, m.glut);
  if (m.fresh && (!mods.fresh || m.fresh[1] > mods.fresh[1])) mods.fresh = m.fresh;
  if (m.reel) mods.reel = true;
}

/**
 * What a fit adds up to: { stats, sets, mods, pieces, off }. `fit` is the look's fit (economy/closet.js, one
 * [id, c, w, s, u] per slot, already resolved against the closet). A legendary outfit counts only while nothing
 * else is worn; with any other piece on it and its bonuses switch off (`off`) and the other pieces count. Sets:
 * 2 pieces of a theme at Uncommon or better add its stat, 4 at Rare or better its modifier; an outfit worn alone
 * has both plus its signature. Timing stats are held to their `max`.
 */
export function gearOf(fit) {
  const worn = Object.entries(fit || {}).filter(([slot, e]) => Array.isArray(e) && PIECE[e[0]]?.slot === slot);
  const outfit = worn.find(([slot]) => slot === 'outfit'), rest = worn.filter(([slot]) => slot !== 'outfit');
  const off = !!outfit && rest.length > 0, live = outfit && !off ? [outfit] : rest;
  const stats = {}, mods = {}, sets = [];
  const add = (k, v) => { stats[k] = round(k, (stats[k] || 0) + v); };
  const pieces = live.map(([slot, e]) => {
    const st = pieceStats({ id: e[0], w: e[2], s: e[3], u: e[4] });
    for (const [k, v] of st) add(k, v);
    return { slot, id: e[0], u: e[4], stats: st };
  });
  const bonus = (theme, two, four, sig, n) => {
    const S = SETS[theme];
    if (!S) return;
    if (two) add(...S.two);
    if (four) merge(mods, S.four);
    if (sig) {
      merge(mods, S.sig);
      if (S.sig.bite) add('biteWait', S.sig.bite);
    }
    sets.push({ theme, n, two, four, sig });
  };
  if (outfit && !off) bonus(PIECE[outfit[1][0]].box, true, true, true, 4);
  else {
    const themes = [...new Set(rest.map(([, e]) => PIECE[e[0]].box))];
    for (const t of themes) {
      const bands = rest.map(([, e]) => PIECE[e[0]]).filter((p) => p.box === t).map((p) => p.band);
      const n = bands.filter((b) => b >= SET_FROM.two).length;
      if (n) bonus(t, n >= 2, bands.filter((b) => b >= SET_FROM.four).length >= 4, false, n);
    }
  }
  for (const [k, def] of Object.entries(STATS)) if (def.max && stats[k] > def.max) stats[k] = def.max;
  return { stats, sets, mods, pieces, off };
}

/** An income stat's bonus on one payment in percent, with `extra` from a modifier, held to INCOME_CAP. */
export const incomePct = (gear, k, extra = 0) => Math.min(INCOME_CAP, (gear?.stats?.[k] || 0) + extra);

/** The bonus on a minigame payout, in percent: none for STAT_FREE sources. */
export const earnPct = (gear, src) => (STAT_FREE.includes(src) ? 0 : incomePct(gear, 'gamePay'));

const STAT_OF = Object.fromEntries(Object.entries(STATS).flatMap(([k, d]) => (d.cats || []).map((c) => [c, k])));

/** The bonus on selling one backpack item `e` to shop `shop` at `now`, in percent (income stat plus the beach and chef modifiers, capped). */
export function sellPct(gear, shop, e, now) {
  if (!gear) return 0;
  const cat = category(e), k = STAT_OF[cat], m = gear.mods || {};
  let extra = 0;
  const def = itemOf(e);
  if (m.big && shop === 'beach' && def?.kg && Number.isFinite(e.kg) && (e.kg - def.kg[0]) / (def.kg[1] - def.kg[0]) >= 0.8) extra += m.big;
  if (m.fresh && shop === 'chef' && ['fish', 'shellfish', 'produce', 'flowers'].includes(cat) && Number.isFinite(e.at) && now - e.at <= m.fresh[1] * MINUTE) extra += m.fresh[0];
  return k || extra ? incomePct(gear, k, extra) : 0;
}

/**
 * A fare in cents after the fit's fare discount (Thunderbird), held to INCOME_CAP like any gear saving. Every fare the
 * economy charges goes through it: the ride act today, and a bus fare or Compass card top-up that charges a fare.
 */
export const fareOf = (gear, c) => Math.round(c * (1 - Math.min(INCOME_CAP, gear?.mods?.fare || 0) / 100));

/** A bite plan with the fit's bite wait and hook window applied: earlier bite and nibbles, longer window. */
export function tuneBite(b, gear) {
  const p = gear?.stats?.biteWait || 0, hw = gear?.stats?.hookWindow || 0;
  if (!p && !hw) return b;
  const k = 1 - p / 100;
  return { ...b, at: Math.round(b.at * k), nib: b.nib.map((t) => Math.round(t * k)), win: b.win + hw };
}

/** A stat as a short line: +1.2% Fish sale, -2% Bite wait, +25 ms Hook window. */
export function statText(k, v) {
  const d = STATS[k];
  return (d.neg ? '\u2212' : '+') + v + (d.unit === 'ms' ? ' ms ' : '% ') + d.name;
}
