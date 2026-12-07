// Profile header extras (M-097): a bio line, a header tint and one showcase tile. Pure data and checks shared by the
// profile (ui/phone/profile.js) and the server (server/card.js), which stores them and checks every pick.
import { safeText } from '../net/protocol.js';
import { SWATCHES } from './swatches.js';
import { THEMES, PIECE } from './cosmeticdata.js';
import { BY_ID as LOOT } from '../activities/fishing/fishloot.js';

/** bioMax characters; bioEdits bio changes per bioWindow ms. */
export const CARD = { bioMax: 60, bioEdits: 3, bioWindow: 10 * 60 * 1000 };

/** Header tints: the Look top colours (free), then each box theme's paper and string, open once the closet holds a piece of that theme. */
export const TINTS = [
  ...SWATCHES.topColor.map((c) => ({ id: c.slice(1), name: 'Colour', a: c, b: c, theme: null })),
  ...THEMES.map((t) => ({ id: t.id, name: t.name, a: t.paper, b: t.string, theme: t.id })),
];
export const TINT = Object.fromEntries(TINTS.map((t) => [t.id, t]));

/** True when the closet ({ pieces }) unlocks the tint. */
export const tintOpen = (t, closet) => !!t && (!t.theme || (closet?.pieces || []).some((x) => PIECE[x.id]?.box === t.theme));

/** The bio as stored and shown: safeText on one line without angle brackets, or null when it is too long. '' clears it. */
export function cleanBio(v) {
  if (typeof v !== 'string') return null;
  const s = safeText(v).replace(/[<>]/g, '').replace(/\s+/g, ' ').trim();
  return [...s].length <= CARD.bioMax ? s : null;
}

/** A backpack catch worth showing: Rare or better, or shiny. */
export const rareCatch = (e) => e?.k === 'catch' && !!LOOT[e.id] && (!!e.shiny || LOOT[e.id].tier >= 2);

const SPOT_KINDS = new Set(['big', 'small', 'rare']);
const word = (v) => typeof v === 'string' && /^[\w.-]{1,40}$/.test(v);

/**
 * A showcase pick as stored: { k: 'race', id } (a race best), { k: 'spot', zone, kind } (a spot record held),
 * { k: 'piece', u } (a closet piece), { k: 'catch', u } (a rare backpack catch) or { k: 'award', u } (an event trophy or
 * badge, eventdata.js AWARDS). null clears; undefined is malformed.
 */
export function cleanShowcase(v) {
  if (v === null) return null;
  if (!v || typeof v !== 'object') return undefined;
  if (v.k === 'race' && word(v.id)) return { k: 'race', id: v.id };
  if (v.k === 'spot' && word(v.zone) && SPOT_KINDS.has(v.kind)) return { k: 'spot', zone: v.zone, kind: v.kind };
  if (v.k === 'piece' && typeof v.u === 'string' && /^[0-9a-z]{7,8}$/.test(v.u)) return { k: 'piece', u: v.u };
  if ((v.k === 'catch' || v.k === 'award') && Number.isInteger(v.u) && v.u > 0) return { k: v.k, u: v.u };
  return undefined;
}

/**
 * What a pick shows, from what the player holds now, or null when they no longer hold it: races [[route, ms]] and fish
 * [[zone, kind, item, kg, shiny]] as GET /api/player lists them, closet { pieces } and backpack items.
 */
export function showcaseFrom(sc, { races = [], fish = [], closet = null, items = [] } = {}) {
  if (!sc) return null;
  if (sc.k === 'race') {
    const r = races.find(([route]) => route === sc.id);
    return r ? { k: 'race', id: sc.id, ms: r[1] } : null;
  }
  if (sc.k === 'spot') {
    const f = fish.find(([zone, kind]) => zone === sc.zone && kind === sc.kind);
    return f ? { k: 'spot', zone: sc.zone, kind: sc.kind, item: f[2], kg: f[3], shiny: !!f[4] } : null;
  }
  if (sc.k === 'piece') {
    const p = (closet?.pieces || []).find((x) => x.u === sc.u && PIECE[x.id]);
    return p ? { k: 'piece', u: p.u, id: p.id, ...(p.c !== undefined ? { c: p.c } : {}), w: p.w } : null;
  }
  if (sc.k === 'catch') {
    const e = items.find((x) => x.u === sc.u);
    return rareCatch(e) ? { k: 'catch', u: e.u, id: e.id, ...(e.kg ? { kg: e.kg } : {}), shiny: !!e.shiny } : null;
  }
  if (sc.k === 'award') {
    const e = items.find((x) => x.u === sc.u && x.k === 'award');
    return e ? { k: 'award', u: e.u, id: e.id, ev: e.ev, t: e.t || '', ...(e.d ? { d: e.d } : {}), ...(e.sp ? { sp: e.sp } : {}), ...(e.kg ? { kg: e.kg } : {}) } : null;
  }
  return null;
}

/** The stored pick behind a shown one. */
export const pickOf = (s) => (!s ? null : s.k === 'race' ? { k: 'race', id: s.id } : s.k === 'spot' ? { k: 'spot', zone: s.zone, kind: s.kind } : { k: s.k, u: s.u });
