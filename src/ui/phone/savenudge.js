// The save-progress nudge: a guest's progress lives only in this browser's session cookie, so after real progress a
// "UBC IT" phone notification asks them to add an email (Settings, Online, Account). It shows once at the first step
// and once more at the second, never to an account with an email, and only after the player has been free (ctx.free)
// for CALM_S seconds in a row. Play time is counted here while ctx.playing() holds.
import { store } from '../../core/store.js';
import { stats } from '../../core/stats.js';
import { economy } from '../../net/ledger.js';
import { account } from '../../net/account.js';

export const NOTE = { icon: 'cloud', from: 'UBC IT', text: 'Your progress only lives in this browser. Add an email to keep it.', open: ['settings', 'account'] };
const CALM_S = 4;
const SAVE_S = 15;

// A step is met when any of its facts reaches its value: played (seconds), cents (wallet), sold (items sold to shops),
// caught (fish landed), foraged (mushrooms picked), picked (crops harvested). `after` (play seconds since the last
// nudge) must also hold.
export const STEPS = [
  { played: 15 * 60, cents: 2500, sold: 1, caught: 1, foraged: 1, picked: 1 },
  { played: 2 * 3600, cents: 50000, sold: 50, caught: 25, after: 30 * 60 },
];
const FACTS = ['played', 'cents', 'sold', 'caught', 'foraged', 'picked'];

export const met = (step, p) => p.since >= (step.after ?? 0) && FACTS.some((k) => step[k] != null && p[k] >= step[k]);

const progress = () => {
  const s = stats(), e = economy();
  return { cents: e?.wallet?.cents || 0, sold: s['shop.sold'] || 0, caught: e?.fishbook?.total || 0, foraged: e?.fungi?.count || 0, picked: s['farm.picked'] || 0 };
};

/** ctx: { playing(), free(), send(note) }. */
export class SaveNudge {
  constructor(ctx) {
    this.ctx = ctx;
    this.s = { n: 0, played: 0, at: 0, ...store.get('savenudge', null) };
    this.calm = 0;
    this.unsaved = 0;
    addEventListener('pagehide', () => this.save());
  }

  tick(dt) {
    const s = this.s;
    if (s.n >= STEPS.length || !this.ctx.playing()) return;
    s.played += dt;
    if ((this.unsaved += dt) >= SAVE_S) this.save();
    this.calm = this.ctx.free() ? this.calm + dt : 0;
    if (this.calm < CALM_S || !account.online || account.email) return;
    if (!met(STEPS[s.n], { ...progress(), played: s.played, since: s.played - s.at })) return;
    s.n++;
    s.at = s.played;
    this.save();
    this.ctx.send(NOTE);
  }

  save() {
    this.unsaved = 0;
    store.set('savenudge', { n: this.s.n, played: Math.round(this.s.played), at: Math.round(this.s.at) });
  }
}
