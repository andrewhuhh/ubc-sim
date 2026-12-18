// Courier jobs on the client (courierdata.js, server/courier.js): holds the board and the open job, points the tracker at
// the person at the next stop (courierfolk.js), and asks the server to pick up or drop off when the player talks to them
// (E on the handoff target). Hangs the bag on the avatar while an order is carried (courierbag.js). Never occupies the
// player.
import { STOPS, RULES, handOf, medalAt } from './courierdata.js';
import { CourierFolk } from './courierfolk.js';
import { CourierBag } from './courierbag.js';
import { bodyAxis } from '../../core/interact.js';
import { clock } from '../../core/realtime.js';
import { fetchCourier, courierAct } from '../../net/courier.js';
import { serverNow } from '../../net/account.js';
import { money } from '../../economy/format.js';

const CHECK_S = 0.4, RETRY_S = 2;
/** Refusals at a stop worth telling the player, once per job leg. */
const STOP_ERRORS = { ambiguous: 'Close your other game tabs to deliver', room: 'Deliver in the room you picked up in', too_soon: 'Too fast for that delivery', early: 'Delivering…' };
const ERRORS = { busy: 'Finish your current job first', gone: 'That job is gone', cooldown: 'Try again in a few minutes', cap: 'No more jobs today', offline: 'Offline', none: 'That job ran out of time' };

export class Courier {
  /**
   * ctx: { player, marks, toast, tips, sync: () => void (refetch the wallet), mark: (key) => void (funnel); in the world
   * also scene, camera, avatar, net, players, stowed: () => boolean (the player's hands are taken), play: () => boolean,
   * delivered: () => void (the server confirmed a drop) }
   */
  constructor(ctx) {
    this.ctx = ctx;
    this.bag = ctx.net ? new CourierBag(ctx) : null;
    this.folk = ctx.scene ? new CourierFolk({ scene: ctx.scene, camera: ctx.camera, player: ctx.player, material: this.bag?.material }) : null;
    this.materials = [...(this.folk?.materials || []), ...(this.bag?.materials || [])];
    this.pending = null;
    this.retry = 0;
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
    const previous = this.job;
    const d = await fetchCourier();
    if (!d || this.busy || this.job !== previous) return;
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

  pickupDistance(id) {
    const h = handOf(id), p = this.ctx.player.pos;
    return Math.hypot(p.x - h.x, p.z - h.z);
  }

  countdown(now = serverNow()) {
    const { tracker } = this.ctx, j = this.job;
    if (!tracker) return;
    if (!j) {
      if (this.timer) tracker.clear('courier');
      this.timer = null;
      return;
    }
    const left = this.left(now), pick = j.state === 'taken', late = !pick && left < 0;
    const seconds = Math.ceil((late ? left + j.par * (RULES.late - 1) : left) / 1000);
    const medal = this.medal(now);
    if (this.timer?.job === j && this.timer.seconds === seconds && this.timer.late === late && this.timer.medal === medal?.value) return;
    this.timer = { job: j, seconds, late, medal: medal?.value };
    tracker.show('courier', { name: this.next.name, text: pick ? 'Pick up in' : late ? 'Late · Expires in' : 'Due in', value: clock(seconds * 1000), ...(medal ? { medal } : {}) });
  }

  /** The next medal still open on a quoted job in hand: { text, value } counting down to its cutoff, or null. */
  medal(now = serverNow()) {
    const j = this.job, q = j?.quote;
    if (!q || j.state !== 'picked') return null;
    const ms = now - j.picked, m = medalAt(q, ms, j.par);
    if (m !== 'gold' && m !== 'silver') return null;
    return { text: m === 'gold' ? 'Gold in' : 'Silver in', value: clock(Math.ceil(((m === 'gold' ? q.goldMs : q.silverMs) - ms) / 1000) * 1000) };
  }

  /** Removes the waypoint this job set at stop `s`, if the player kept it. */
  clear(s) {
    if (!s) return;
    const { marks } = this.ctx, h = handOf(s.id), w = marks.list.find((o) => Math.hypot(o.x - h.x, o.z - h.z) < 3 || Math.hypot(o.x - s.at[0], o.z - s.at[1]) < 3);
    if (w) marks.remove(w);
  }

  /** Points the tracker at the person waiting at the next stop. */
  track() {
    const s = this.next;
    if (!s) return;
    const h = handOf(s.id);
    this.ctx.marks.track({ name: s.name, x: h.x, z: h.z });
  }

  /** The handoff for the E pick: the sender or recipient of the open job when the player stands beside them. */
  target(hint) {
    const n = this.job && this.folk?.active;
    if (!n) return null;
    const b = bodyAxis(n);
    return { key: n, x: b.x, z: b.z, prompt: hint + (this.job.state === 'taken' ? ' Collect order' : ' Hand over order'), act: () => (this.handoff(n), true), hl: { person: n } };
  }

  /** Talking to the person at the next stop: asks the server to take the handoff, retrying while the player stays. */
  handoff(n) {
    if (this.pending === n) return;
    this.pending = n;
    this.retry = 0;
  }

  /**
   * Takes a job on the terms the board showed: a quoted row sends its whole quote, and a refusal as `requote` puts the
   * server's new quote on the row for the player to read and take again, never taking it for them.
   */
  async take(id) {
    if (this.busy) return;
    this.busy = true;
    const row = this.data?.board?.find((b) => b.id === id);
    const r = await courierAct('take', id, row?.quote ? { quote: row.quote } : {});
    this.busy = false;
    if (r.data?.error === 'requote' && row && r.data.quote) {
      row.quote = r.data.quote;
      this.ctx.toast('Pay updated', 1800);
      return this.emit();
    }
    if (!r.ok) {
      this.ctx.toast(r.data?.error === 'locked' ? 'Opens at Level ' + r.data.level : ERRORS[r.data?.error] || 'Try again', 1800);
      return this.refresh();
    }
    this.job = r.data.job;
    this.ctx.mark('act:courier');
    this.track();
    this.ctx.tips.show('courierhand');
    this.emit();
  }

  async cancel() {
    if (this.busy || !this.job) return;
    this.busy = true;
    await courierAct('cancel');
    this.busy = false;
    this.clear(this.next);
    this.job = null;
    this.pending = null;
    this.refresh();
  }

  /** Each frame: the people and the bag follow the job; every CHECK_S, expires a late job and retries a pending handoff. */
  update(dt) {
    if (this.job || this.timer) this.countdown();
    this.folk?.set(this.job);
    this.folk?.update(dt, this.ctx.play?.() ?? true);
    this.bag?.carry(this.job?.state === 'picked');
    this.bag?.update();
    if (this.pending && this.folk?.active !== this.pending) this.pending = null;
    if (!this.job || this.busy) return;
    if (this.pending && (this.retry -= dt) <= 0) return this.arrive();
    this.wait -= dt;
    if (this.wait > 0) return;
    this.wait = CHECK_S;
    const late = this.job.state === 'taken' ? this.left() < 0 : this.left() < -this.job.par * (RULES.late - 1);
    if (late) {
      this.clear(this.next);
      this.job = null;
      this.pending = null;
      this.ctx.toast(ERRORS.none, 2000);
      return this.refresh();
    }
  }

  async arrive() {
    const j = this.job, pick = j.state === 'taken';
    this.busy = true;
    const r = await courierAct(pick ? 'pick' : 'drop');
    this.busy = false;
    if (!r.ok) {
      this.retry = RETRY_S;
      const say = STOP_ERRORS[r.data?.error];
      if (say && this.said !== j.id + j.state + r.data.error) {
        this.said = j.id + j.state + r.data.error;
        this.ctx.toast(say, 2400);
      }
      if (r.data?.error === 'none') {
        this.clear(this.next);
        this.job = null;
        this.pending = null;
        this.ctx.toast(ERRORS.none, 2000);
        this.refresh();
      }
      return;
    }
    const n = this.pending;
    this.pending = null;
    if (pick) {
      if (n) this.folk.say(n, 'It\u2019s for ' + STOPS[j.to].name + '. Thanks!');
      this.clear(STOPS[j.from]);
      this.job = r.data.job;
      this.track();
      this.ctx.toast('Picked up · ' + STOPS[j.to].name, 1800);
    } else {
      if (n) this.folk.say(n, 'Thank you!');
      this.job = null;
      this.clear(STOPS[j.to]);
      this.last = 'pending' in r.data ? r.data : null;
      this.ctx.toast(deliveredLine(r.data), 2600);
      this.ctx.sync();
      this.ctx.delivered?.();
      this.refresh();
    }
    this.emit();
  }
}

const MEDAL_NAMES = { gold: 'Gold · ', silver: 'Silver · ' };

/**
 * The drop toast: what was credited, and the owed pay beside it when the meter or gear changed it, or pending. A quoted
 * drop names its medal and keeps what the wallet ceiling held back apart as pending.
 */
export function deliveredLine({ late, pay, paid, tip, medal, pending }) {
  const head = late ? 'Late · ' : MEDAL_NAMES[medal] || 'Delivered · ';
  if (pending != null) return head + money(paid) + (pending > 0 ? ' · ' + money(pending) + ' pending' : tip ? ' with tip' : '');
  if (paid == null) return head + money(pay) + ' pending';
  return head + money(paid) + (paid !== pay ? ' of ' + money(pay) : tip ? ' with tip' : '');
}
