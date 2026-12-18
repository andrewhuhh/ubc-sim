// Courier jobs on the client (courierdata.js, server/courier.js): holds the board and the open job, points the tracker at
// the person at the next stop (courierfolk.js), and asks the server to pick up or drop off when the player talks to them
// (E on the handoff target). Hangs the bag on the avatar while an order is carried (courierbag.js). Never occupies the
// player.
// While the board carries quotes (COURIER_QUOTES on the server) and no job is open, the sender of the nearest open
// offer stands at its pickup (CourierFolk.offer); E on them opens the walk-up order in Courier's panel (couriertalk.js):
// the first time a line and View order, then the terms; once this device has seen a delivery through (DONE), the terms
// at once. Take & collect takes the shown quote and collects in one request; a requote shows the new terms for a fresh
// press, and a take whose collect is refused keeps the taken job for the normal Collect order. A confirmed quoted drop
// shows a receipt there instead of the toast: the medal, credited and pending pay apart, and the nearest open offer to
// take next.
import { STOPS, RULES, handOf, medalAt } from './courierdata.js';
import { CourierFolk } from './courierfolk.js';
import { CourierBag } from './courierbag.js';
import { CourierTalk } from './couriertalk.js';
import { COURIER } from '../../economy/prices.js';
import { store } from '../../core/store.js';
import { bodyAxis } from '../../core/interact.js';
import { clock } from '../../core/realtime.js';
import { fetchCourier, courierAct } from '../../net/courier.js';
import { serverNow } from '../../net/account.js';
import { money } from '../../economy/format.js';

const CHECK_S = 0.4, RETRY_S = 2;
/** The device flag for a delivery seen through: walk-up orders then open on their terms. */
export const DONE = 'courierdone';
/** A walk-up sender stays while the player is within LINGER m of them, even when another offer is nearer. */
const LINGER = 40;
/** The receipt closes itself after RECEIPT_S; moving LEAVE_M from where a panel opened closes it. */
const RECEIPT_S = 10, LEAVE_M = 1.5;
const MEDAL_HEAD = { gold: 'Gold', silver: 'Silver' };
const km = (m) => (m < 1000 ? Math.round(m / 10) * 10 + ' m' : (m / 1000).toFixed(1) + ' km');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
/** Refusals at a stop worth telling the player, once per job leg. */
const STOP_ERRORS = { ambiguous: 'Close your other game tabs to deliver', room: 'Deliver in the room you picked up in', too_soon: 'Too fast for that delivery', early: 'Delivering…' };
const ERRORS = { busy: 'Finish your current job first', gone: 'That job is gone', cooldown: 'Try again in a few minutes', cap: 'No more jobs today', offline: 'Offline', none: 'That job ran out of time' };

export class Courier {
  /**
   * ctx: { player, marks, toast, tips, sync: () => void (refetch the wallet), mark: (key) => void (funnel); in the world
   * also scene, camera, avatar, net, players, stowed: () => boolean (the player's hands are taken), play: () => boolean,
   * delivered: () => void (the server confirmed a drop), hud (the element Courier's panel goes in), touch: boolean,
   * lock: () => void (asks for the pointer back), busy: () => boolean (a view, chat or a held object has the player) }
   */
  constructor(ctx) {
    this.ctx = ctx;
    this.bag = ctx.net ? new CourierBag(ctx) : null;
    this.folk = ctx.scene ? new CourierFolk({ scene: ctx.scene, camera: ctx.camera, player: ctx.player, material: this.bag?.material }) : null;
    this.materials = [...(this.folk?.materials || []), ...(this.bag?.materials || [])];
    this.talk = ctx.hud && this.folk ? new CourierTalk({ host: ctx.hud, touch: !!ctx.touch, lock: () => ctx.lock?.() }) : null;
    this.offering = null;
    this.receipt = null;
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

  /** The handoff for the E pick: the sender or recipient of the open job when the player stands beside them, else the walk-up sender. */
  target(hint) {
    if (!this.job) return this.offerTarget(hint);
    const n = this.folk?.active;
    if (!n) return null;
    const b = bodyAxis(n);
    return { key: n, x: b.x, z: b.z, prompt: hint + (this.job.state === 'taken' ? ' Collect order' : ' Hand over order'), act: () => (this.handoff(n), true), hl: { person: n } };
  }

  /** The board's open quoted offers (unlocked, untaken, tier not resting, under the day's cap), nearest pickup first; none unless quotes are on. */
  openRows(now = serverNow()) {
    const d = this.data;
    if (!d?.board || d.today >= (d.max ?? COURIER.max)) return [];
    return d.board.filter((b) => b.quote && !b.lock && !b.taken && !(d.cool?.[b.tier] > now))
      .map((b) => [this.pickupDistance(b.from), b]).sort((a, b) => a[0] - b[0]).map(([, b]) => b);
  }

  /** The offer whose sender stands now: none with a job open; the one standing while it is open and near or talked to; else the nearest. */
  offerRow() {
    if (this.job || !this.talk) return null;
    const rows = this.openRows(), cur = rows.find((b) => b.id === this.folk.offerId);
    if (cur && (this.offering || this.pickupDistance(cur.from) < LINGER)) return cur;
    return rows[0] || null;
  }

  offerTarget(hint) {
    const n = this.folk?.offering, row = n && !this.talk.active && this.openRows().find((b) => b.id === this.folk.offerId);
    if (!row) return null;
    const b = bodyAxis(n);
    return { key: n, x: b.x, z: b.z, prompt: hint + ' Courier order', act: () => (this.walkup(row, n), true), hl: { person: n } };
  }

  /** E on the walk-up sender: the order in the panel, on its terms at once once this device has seen a delivery through. */
  walkup(row, n) {
    if (this.talk.active || this.busy || this.ctx.busy?.()) return;
    this.folk.cast.say(n, '', 0);
    const P = this.ctx.player.pos;
    this.offering = { row, n, step: store.get(DONE, 0) ? 'terms' : 'hello', note: null, x: P.x, z: P.z };
    this.talk.open(this.offerView(), (id) => this.offerPick(id), () => (this.offering = null));
  }

  offerView() {
    const { row, n, step, note } = this.offering, to = STOPS[row.to], q = row.quote;
    const who = { name: STOPS[row.from].name, look: this.folk.faceOf(n) };
    if (step === 'hello') return { who, line: 'Can you take this to ' + to.name + '?', buttons: [{ id: 'no', label: 'Decline', key: 'esc' }, { id: 'view', label: 'View order', key: 'interact' }] };
    return {
      who, line: note || 'Order for ' + to.name,
      body: '<p class="ct-route">' + km(row.dist) + ' · Due in ' + clock(row.par) + '</p>' + termsHtml(q),
      buttons: [{ id: 'no', label: 'Decline', key: 'esc' }, { id: 'take', label: 'Take & collect', key: 'interact' }],
    };
  }

  offerPick(id) {
    if (id === 'no') return this.talk.end('decline');
    if (id === 'view') {
      this.offering.step = 'terms';
      return this.talk.show(this.offerView());
    }
    if (id === 'take') this.takeCollect(this.offering.row);
  }

  /**
   * Take & collect: takes the job on the quote shown and picks it up in the same request. A requote shows the new terms
   * and waits for a fresh press; a refused collect keeps the taken job, to collect from the sender as usual.
   */
  async takeCollect(row) {
    if (this.busy || this.job) return;
    this.busy = true;
    this.talk.wait(true);
    const r = await courierAct('take', row.id, { quote: row.quote, collect: true });
    this.busy = false;
    this.talk.wait(false);
    if (r.data?.error === 'requote' && r.data.quote) {
      row.quote = r.data.quote;
      if (this.offering?.row === row) {
        Object.assign(this.offering, { step: 'terms', note: 'Pay updated' });
        this.talk.show(this.offerView());
      } else this.ctx.toast('Pay updated', 1800);
      return this.emit();
    }
    this.talk.end('taken');
    if (!r.ok) {
      this.ctx.toast(r.data?.error === 'locked' ? 'Opens at Level ' + r.data.level : ERRORS[r.data?.error] || 'Try again', 1800);
      return this.refresh();
    }
    this.job = r.data.job;
    this.ctx.mark('act:courier');
    this.folk.offer(null);
    this.folk.set(this.job);
    if (this.job.state === 'picked') this.picked(this.job, this.folk.sender);
    else {
      this.track();
      this.ctx.toast(STOP_ERRORS[r.data.collect] || 'Collect the order', 2400);
      this.ctx.tips.show('courierhand');
    }
    this.emit();
  }

  /** The order is in hand (job \`j\` now picked up, from person \`n\`): points on to the drop. */
  picked(j, n) {
    if (n) this.folk.say(n, 'It\u2019s for ' + STOPS[j.to].name + '. Thanks!');
    this.clear(STOPS[j.from]);
    this.track();
    this.ctx.toast('Picked up · ' + STOPS[j.to].name, 1800);
  }

  /** After a confirmed quoted drop (\`d\` the drop's answer for job \`j\` from person \`n\`, \`ms\` from pickup): the receipt, or the toast when the panel can't show. */
  showReceipt(d, j, n, ms) {
    const P = this.ctx.player.pos;
    if (!this.talk || this.talk.active || this.job || this.ctx.busy?.() || !(this.ctx.play?.() ?? true)) return void this.ctx.toast(deliveredLine(d), 2600);
    this.receipt = { d, j, n, ms, next: this.openRows()[0] || null, note: null, x: P.x, z: P.z };
    if (!this.talk.open(this.receiptView(), (id) => this.receiptPick(id), () => (this.receipt = null))) {
      this.receipt = null;
      this.ctx.toast(deliveredLine(d), 2600);
    }
  }

  receiptView() {
    const { d, j, n, ms, next, note } = this.receipt;
    const head = d.late ? 'Late' : (MEDAL_HEAD[d.medal] || 'On time') + ' · ' + clock(Math.max(0, ms));
    const body = '<ul class="ct-pay"><li' + (d.medal === 'gold' && !d.late ? ' class="ct-gold"' : '') + '><small>Credited</small><b>' + money(d.paid ?? 0) + '</b></li>'
      + (d.pending > 0 ? '<li class="ct-pending"><small>Pending</small><b>' + money(d.pending) + '</b></li>' : '') + '</ul>'
      + (next ? '<div class="ct-next"><small>' + (note || 'Next') + '</small>' + esc(STOPS[next.from].name) + ' → ' + esc(STOPS[next.to].name) + ' · ' + km(this.pickupDistance(next.from)) + ' away' + termsHtml(next.quote) + '</div>' : '');
    return {
      who: { name: n?.name || STOPS[j.to].name, look: this.folk.faceOf(n) }, line: head, body, s: RECEIPT_S, free: true,
      buttons: next ? [{ id: 'done', label: 'Done', key: 'esc' }, { id: 'take', label: 'Take', key: 'interact' }] : [{ id: 'done', label: 'Done', key: 'interact' }],
    };
  }

  async receiptPick(id) {
    const rc = this.receipt;
    if (id !== 'take' || !rc?.next) return this.talk.end('done');
    this.talk.wait(true);
    const got = await this.take(rc.next.id, true);
    this.talk.wait(false);
    if (this.receipt !== rc) return;
    if (got === 'requote') {
      rc.note = 'Pay updated';
      return this.talk.show(this.receiptView());
    }
    this.talk.end(got === 'ok' ? 'taken' : 'done');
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
  async take(id, quiet = false) {
    if (this.busy) return 'busy';
    this.busy = true;
    const row = this.data?.board?.find((b) => b.id === id);
    const r = await courierAct('take', id, row?.quote ? { quote: row.quote } : {});
    this.busy = false;
    if (r.data?.error === 'requote' && row && r.data.quote) {
      row.quote = r.data.quote;
      if (!quiet) this.ctx.toast('Pay updated', 1800);
      this.emit();
      return 'requote';
    }
    if (!r.ok) {
      this.ctx.toast(r.data?.error === 'locked' ? 'Opens at Level ' + r.data.level : ERRORS[r.data?.error] || 'Try again', 1800);
      this.refresh();
      return 'refused';
    }
    this.job = r.data.job;
    this.ctx.mark('act:courier');
    this.track();
    this.ctx.tips.show('courierhand');
    this.emit();
    return 'ok';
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
    if (this.talk) this.panel(dt);
    this.folk?.offer(this.offerRow());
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

  /** Each frame: ends the panel for whatever took the player (leaving play, a view, chat or a held object, a hidden tab, moving off, the offer gone). */
  panel(dt) {
    if (!this.talk.active) return;
    const at = this.offering || this.receipt, P = this.ctx.player;
    const why = !(this.ctx.play?.() ?? true) ? 'state' : this.ctx.busy?.() ? 'busy' : document.hidden ? 'hidden'
      : P.riding || P.driving || P.swimming || (at && Math.hypot(P.pos.x - at.x, P.pos.z - at.z) > LEAVE_M) ? 'move'
        : this.offering && !this.busy && (this.job || !this.openRows().some((b) => b.id === this.offering.row.id)) ? 'gone' : null;
    if (why) return void this.talk.end(why);
    this.talk.update(dt);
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
      this.job = r.data.job;
      this.picked(j, n);
    } else {
      const ms = Number.isFinite(r.data.leg) ? r.data.leg : serverNow() - j.picked;
      this.job = null;
      this.clear(STOPS[j.to]);
      this.last = 'pending' in r.data ? r.data : null;
      store.set(DONE, 1);
      if (this.last && this.talk) this.refresh().then(() => this.showReceipt(r.data, j, n, ms));
      else {
        if (n) this.folk.say(n, 'Thank you!');
        this.ctx.toast(deliveredLine(r.data), 2600);
        this.refresh();
      }
      this.ctx.sync();
      this.ctx.delivered?.();
    }
    this.emit();
  }
}

const MEDAL_NAMES = { gold: 'Gold · ', silver: 'Silver · ' };

/**
 * A quote's terms as pay cells: Gold with its cutoff when it pays more than on time, on time (marked when the pay limit
 * cut it), late when it pays less (or always on an uncut quote), and the pay limit's normal amount under them.
 */
export function termsHtml(q) {
  const cell = (cls, name, pay) => '<li' + (cls ? ' class="' + cls + '"' : '') + '><small>' + name + '</small><b>' + money(pay) + '</b></li>';
  return '<ul class="ct-pay">' + (q.gold > q.on ? cell('ct-gold', 'Gold · ' + clock(q.goldMs), q.gold) : '')
    + cell(q.full != null ? 'ct-cut' : '', 'On time', q.on) + (q.late < q.on || q.full == null ? cell('', 'Late', q.late) : '') + '</ul>'
    + (q.full != null ? '<p class="ct-route ct-limit">' + (q.on > 0 ? 'Pay limit' : 'Pay limit reached') + ' · normally ' + money(q.full) + '</p>' : '');
}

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
