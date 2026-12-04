import { economy, act } from '../net/ledger.js';
import { now } from '../core/realtime.js';
import { keyLive } from './actions.js';

/** The residence the account holds (economy/actions.js freshHome): its unit, lease end or ownership, and locker. */
export const home = () => economy().home;

/** Whether the key to the home opens its door now. */
export const keyOpens = () => keyLive(home(), now());

/** Rents a unit or extends its lease by whole real weeks. Returns { ok, c, until } or { ok: false, err }. */
export const lease = (unit, weeks) => act({ t: 'lease', unit, weeks });

/** Buys a unit outright. Returns { ok, c } or { ok: false, err }. */
export const buyHome = (unit) => act({ t: 'homebuy', unit });

/** Sells the bought unit back to the leasing office. Returns { ok, c } or { ok: false, err }. */
export const sellHome = () => act({ t: 'homesell' });

/** Repaints the home's walls in PAINTS[c] (homedata.js). Returns { ok, c } or { ok: false, err }. */
export const repaint = (c) => act({ t: 'homepaint', c });

/** Moves backpack items into the home's locker. Returns { ok, n } or { ok: false, err }. */
export const stow = (us) => act({ t: 'stow', us });

/** Moves locker items back into the backpack. Returns { ok, n } or { ok: false, err }. */
export const unstow = (us) => act({ t: 'unstow', us });
