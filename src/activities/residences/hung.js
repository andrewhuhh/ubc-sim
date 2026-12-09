// What a unit's display hooks hang (units.js): pure, so the Worker builds the copy of a home a visitor is sent (server/sharedroom.js) from the same rule.
import { UNIT_PLANS } from './unitplan.js';
import { price, category } from '../../economy/prices.js';

const rank = (e) => (e.k === 'trophy' ? 2 : category(e) === 'treasure' ? 1 : 0);

/** The n locker items the hooks show: trophy mounts first, then treasure, then the most valuable. */
export const shown = (items, n) => [...(items || [])].sort((a, b) => rank(b) - rank(a) || price(b) - price(a)).slice(0, n);

/** What the home's hooks show, as a visitor gets it: each stored item without its uid (`u`), when it arrived (`at`) and its lock (`lk`). */
export const hungOf = (home) => shown(home?.items, UNIT_PLANS[home?.unit]?.hooks.length ?? 0).map(({ u, at, lk, ...e }) => e);
