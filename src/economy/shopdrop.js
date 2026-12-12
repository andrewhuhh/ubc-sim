// What the Shop app sells (ui/phone/shop.js) and when, from the catalog alone, so the server prices a buy the same way:
// the Catalogue (every Common and Uncommon on sale, always) and Today's drop (8 Rares and Epics, plus the vault's
// Exotics and Legendaries, the same for everyone and new each day at DROP.hour UTC, 04:00 Pacific standard time).
// A piece is on sale only with src 'shop' (or 'vault' in a drop) and not retired. Pure.
import { CATALOG, PIECE } from '../player/cosmeticdata.js';

export const DROP = { n: 8, hour: 12, day: 24 * 3600e3 };

/** The pieces the Shop can ever sell. */
const forSale = (p) => !p.retired && (p.src === 'shop' || p.src === 'vault');

/** Every Common and Uncommon on sale, in catalog order. */
export const catalogue = () => CATALOG.filter((p) => forSale(p) && p.src === 'shop' && p.band <= 1);

/** The drop day `now` falls in: its number and when it ends (ms). */
export function dropDay(now) {
  const n = Math.floor((now - DROP.hour * 3600e3) / DROP.day);
  return { n, ends: (n + 1) * DROP.day + DROP.hour * 3600e3 };
}

const mix = (a) => {
  a = Math.imul(a ^ (a >>> 16), 0x45d9f3b);
  a = Math.imul(a ^ (a >>> 16), 0x45d9f3b);
  return (a ^ (a >>> 16)) >>> 0;
};

/** Today's drop: up to DROP.n Rares and Epics, plus at most one vault piece, picked by the day, with when it ends. */
export function todayDrop(now) {
  const { n, ends } = dropDay(now);
  const pick = (list, k) => list.map((p, i) => [mix(n * 7919 + i * 104729 + 1), p]).sort((a, b) => a[0] - b[0]).slice(0, k).map(([, p]) => p);
  const shelf = pick(CATALOG.filter((p) => forSale(p) && p.src === 'shop' && p.band >= 2 && p.band <= 3), DROP.n);
  const vault = pick(CATALOG.filter((p) => forSale(p) && p.src === 'vault'), 1);
  return { n, ends, ids: [...vault, ...shelf].map((p) => p.id) };
}

/** Whether piece `id` is on sale at `now`: in the Catalogue or in today's drop. */
export function onSale(id, now) {
  const p = PIECE[id];
  if (!p || !forSale(p)) return false;
  return (p.src === 'shop' && p.band <= 1) || todayDrop(now).ids.includes(id);
}
