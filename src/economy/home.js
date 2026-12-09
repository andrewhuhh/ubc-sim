import { economy, act } from '../net/ledger.js';
import { now } from '../core/realtime.js';
import { keyLive } from './actions.js';

/** The residence the account holds (economy/actions.js freshHome): its unit, lease end or ownership, and locker. */
export const home = () => economy().home;

/** Whether the key to the home opens its door now. */
export const keyOpens = () => keyLive(home(), now());

/** Rents a unit in building `b` (its default when left out) or extends its lease by whole real weeks. Returns { ok, c, until } or { ok: false, err }. */
export const lease = (unit, weeks, b) => act({ t: 'lease', unit, weeks, ...(b ? { b } : {}) });

/** Moves the home to building `b` of its residence, keeping everything else. Returns { ok, b } or { ok: false, err }. */
export const moveHome = (b) => act({ t: 'homemove', b });

/** Buys a unit outright. Returns { ok, c } or { ok: false, err }. */
export const buyHome = (unit, b) => act({ t: 'homebuy', unit, ...(b ? { b } : {}) });

/** Sells the bought unit back to the leasing office. Returns { ok, c } or { ok: false, err }. */
export const sellHome = () => act({ t: 'homesell' });

/** Repaints the home's walls in PAINTS[c] (homedata.js). Returns { ok, c } or { ok: false, err }. */
export const repaint = (c) => act({ t: 'homepaint', c });

/** Moves backpack items into the home's locker. Returns { ok, n } or { ok: false, err }. */
export const stow = (us) => act({ t: 'stow', us });

/** Moves locker items back into the backpack. Returns { ok, n } or { ok: false, err }. */
export const unstow = (us) => act({ t: 'unstow', us });

/** Buys a decor piece (activities/residences/decordata.js) into the home, packed away. Returns { ok, c, i } or { ok: false, err }. */
export const buyDecor = (id) => act({ t: 'decorbuy', id });

/** Puts decor piece i out at unit-local (s, t), r quarter turns, or moves it there. Returns { ok, at } or { ok: false, err }. */
export const placeDecor = (i, s, t, r) => act({ t: 'decorplace', i, at: [s, t, r] });

/** Buys a Marketplace-only decor piece (decordata.js `store`) into the home, packed away. Returns { ok, c, i } or { ok: false, err }. */
export const buyStoreDecor = (id) => act({ t: 'mktbuy', id });

/** Buys a decor piece and puts it out at (s, t), r quarter turns, in one step: charged only if it goes down. Returns { ok, c, i, at } or { ok: false, err }. */
export const buyPlaceDecor = (id, s, t, r) => act({ t: 'decorbuyplace', id, at: [s, t, r] });

/** Packs decor piece i away. Returns { ok } or { ok: false, err }. */
export const clearDecor = (i) => act({ t: 'decorclear', i });

/** Switches the room's ceiling light on or off (home.dark). Returns { ok } or { ok: false, err }. */
export const setLights = (on) => act({ t: 'homelights', on: !!on });

/** Switches lamp piece i's light on or off (decor[i].o). Returns { ok } or { ok: false, err }. */
export const setLamp = (i, on) => act({ t: 'decorlight', i, on: !!on });
