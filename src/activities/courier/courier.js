// Courier jobs on the client (courierdata.js, server/courier.js): holds the board and the open job, points the tracker at
// the next stop, and asks the server to pick up or drop off once the player is there. Never occupies the player.
import { STOPS, RULES } from './courierdata.js';
import { fetchCourier, courierAct } from '../../net/courier.js';
import { serverNow } from '../../net/account.js';
import { money } from '../../economy/format.js';

const CHECK_S = 0.4, RETRY_S = 2;
/** Refusals at a stop worth telling the player, once per job leg. */
const STOP_ERRORS = { ambiguous: 'Close your other game tabs to deliver', room: 'Deliver in the room you picked up in', too_soon: 'Too fast for that delivery', early: 'Delivering…' };
const ERRORS = { busy: 'Finish your current job first', gone: 'That job is gone', cooldown: 'Try again in a few minutes', cap: 'No more jobs today', offline: 'Offline', none: 'That job ran out of time' };

export class Courier {
  /** ctx: { player, marks, toast, tips, sync: () => void (refetch the wallet), mark: (key) => void (funnel) } */
  constructor(ctx) {
    this.ctx = ctx;
    this.data = null;
    this.job = null;
    this.busy = false;
    this.wait = 0;
    this.subs = new Set();
  }

  onChange(fn) {
    this.subs.add(fn);
    return () => this.subs.delete(fn);
  }

  emit() {
    for (const fn of this.subs) fn();
  }

  async refresh() {
    const d = await fetchCourier();
    if (!d) return;
    this.data = d;
    this.job = d.job;
    this.emit();
  }

  /** The stop the open job heads to next, or null. */
  get next() {
    return this.job ? STOPS[this.job.state === 'taken' ? this.job.from : this.job.to] : null;
  }

  /** Ms left on the open job's clock: to pick up, then the par from pickup. Negative once it is late. */
  left(now = serverNow()) {
    const j = this.job;
    if (!j) return 0;
    return j.state === 'taken' ? j.took + RULES.pickMs - now : j.picked + j.par - now;
  }

  /** Removes the waypoint this job set at stop `s`, if the player kept it. */
  clear(s) {
    const { marks } = this.ctx, w = s && marks.list.find((o) => Math.hypot(o.x - s.at[0], o.z - s.at[1]) < 3);
    if (w) marks.remove(w);
  }

  track() {
    const s = this.next;
    if (s) this.ctx.marks.track({ name: s.name, x: s.at[0], z: s.at[1] });
  }

  async take(id) {
    if (this.busy) return;
    this.busy = true;
    const r = await courierAct('take', id);
    this.busy = false;
    if (!r.ok) {
      this.ctx.toast(r.data?.error === 'locked' ? 'Opens in ' + ordinal(r.data.year) + ' year' : ERRORS[r.data?.error] || 'Try again', 1800);
      return this.refresh();
    }
    this.job = r.data.job;
    this.ctx.mark('act:courier');
    this.track();
    this.ctx.tips.show('courier');
    this.emit();
  }

  async cancel() {
    if (this.busy || !this.job) return;
    this.busy = true;
    await courierAct('cancel');
    this.busy = false;
    this.clear(this.next);
    this.job = null;
    this.refresh();
  }

  /** Each frame: every CHECK_S, when the player is at the next stop, asks the server to take it. */
  update(dt) {
    if (!this.job || this.busy) return;
    this.wait -= dt;
    if (this.wait > 0) return;
    this.wait = CHECK_S;
    const late = this.job.state === 'taken' ? this.left() < 0 : this.left() < -this.job.par * (RULES.late - 1);
    if (late) {
      this.clear(this.next);
      this.job = null;
      this.ctx.toast(ERRORS.none, 2000);
      return this.refresh();
    }
    const s = this.next, p = this.ctx.player.pos;
    if (Math.hypot(p.x - s.at[0], p.z - s.at[1]) > (s.r ?? RULES.reach) - 2) return;
    this.arrive();
  }

  async arrive() {
    const j = this.job, pick = j.state === 'taken';
    this.busy = true;
    const r = await courierAct(pick ? 'pick' : 'drop');
    this.busy = false;
    if (!r.ok) {
      this.wait = RETRY_S;
      const say = STOP_ERRORS[r.data?.error];
      if (say && this.said !== j.id + j.state + r.data.error) {
        this.said = j.id + j.state + r.data.error;
        this.ctx.toast(say, 2400);
      }
      if (r.data?.error === 'none') {
        this.clear(this.next);
        this.job = null;
        this.ctx.toast(ERRORS.none, 2000);
        this.refresh();
      }
      return;
    }
    if (pick) {
      this.clear(STOPS[j.from]);
      this.job = r.data.job;
      this.track();
      this.ctx.toast('Picked up · ' + STOPS[j.to].name, 1800);
    } else {
      this.job = null;
      this.clear(STOPS[j.to]);
      this.ctx.toast(deliveredLine(r.data), 2600);
      this.ctx.sync();
      this.refresh();
    }
    this.emit();
  }
}

/** The drop toast: what was credited, and the owed pay beside it when the meter or gear changed it, or pending. */
export function deliveredLine({ late, pay, paid, tip }) {
  const head = (late ? 'Late · ' : 'Delivered · ');
  if (paid == null) return head + money(pay) + ' pending';
  return head + money(paid) + (paid !== pay ? ' of ' + money(pay) : tip ? ' with tip' : '');
}

export const ordinal = (n) => n + (n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th');
