// The weekly check-in's client (server/checkin.js). Once the player is in play it asks for today's visit, and again when
// the Vancouver date turns during play, when the shown level reaches 1 (level()), and after a refusal that can clear
// (not yet seen in play, a full backpack, a busy save). The server decides everything; this only keeps the week's view
// for the phone widget and says what a new visit paid.
import { CHECKIN } from './protocol.js';
import { call, serverNow, account } from './account.js';
import { sync } from './ledger.js';
import { dayOf } from '../economy/checkin.js';

const TICK = 5000;
/** Waits before asking again, in ms: not yet seen in play (the Region's hello lands after Play), a full backpack, a busy save or no answer. */
const WAIT = { play: 30e3, full: 120e3, busy: [15e3, 60e3, 300e3] };
/** Asks spread over this long after midnight, so a full room doesn't ask at once. */
const SPREAD = 60e3;

export class Checkin {
  /**
   * ctx: { playing: () => bool (in play now), changed(view, why) (the week or a refusal changed: why is null, 'level',
   * 'device' or 'full'), got(got, view) (a visit was just paid: { visit, reward: { c?, boxes? } }) }.
   */
  constructor(ctx) {
    this.ctx = ctx;
    this.view = null;
    this.day = null;
    this.why = null;
    this.after = 0;
    this.fails = 0;
    this.busy = false;
    this.closed = false;
    this.timer = 0;
  }

  /** Reads the week for the widget and starts asking once in play. */
  async start() {
    if (this.timer || !account.online) return;
    this.timer = setInterval(() => this.tick(), TICK);
    const r = await call('GET', CHECKIN.path).catch(() => null);
    if (r?.ok) this.take(r.data, null);
    else if (r?.status === 404) this.stop();
  }

  stop() {
    this.closed = true;
    clearInterval(this.timer);
  }

  /** The shown level may have changed (ui/phone/transcript.js loaded): a level refusal is worth asking again once it reads 1 or more. */
  level(t) {
    if (this.why === 'level' && t?.revealed && t.xp > 0) this.why = null;
  }

  take(view, why) {
    this.view = view;
    this.day = dayOf(serverNow());
    this.why = why;
    this.ctx.changed(view, why);
  }

  tick() {
    if (this.closed || this.busy || !account.online || !this.ctx.playing()) return;
    const day = dayOf(serverNow());
    if (day !== this.day && this.day) {
      this.day = day;
      this.why = null;
      this.after = Date.now() + Math.random() * SPREAD;
    }
    if (Date.now() < this.after || (this.view?.today && day === this.day) || this.why === 'level' || this.why === 'device') return;
    this.claim();
  }

  async claim() {
    this.busy = true;
    const r = await call('POST', CHECKIN.path).catch(() => null);
    this.busy = false;
    const err = r?.data?.error;
    if (r?.ok) {
      this.fails = 0;
      this.take(r.data, null);
      if (!r.data.got.again) {
        sync();
        this.ctx.got(r.data.got, r.data);
      }
    } else if (err === 'closed' || r?.status === 404) this.stop();
    else if (r?.data?.visits) {
      const was = this.why;
      if (err === 'play' || err === 'full') this.after = Date.now() + WAIT[err];
      else if (err !== 'level' && err !== 'device') this.after = Date.now() + WAIT.busy[Math.min(this.fails++, WAIT.busy.length - 1)];
      this.view = r.data;
      this.day = dayOf(serverNow());
      this.why = err === 'play' || err === 'busy' ? null : err;
      if (this.why !== was || err === 'level' || err === 'device') this.ctx.changed(r.data, this.why);
    } else this.after = Date.now() + WAIT.busy[Math.min(this.fails++, WAIT.busy.length - 1)];
  }
}
