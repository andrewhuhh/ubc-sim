import { CASINO } from '../src/net/protocol.js';
import { deck, shuffle, bjTotal, bjValue, isBlackjack, dealerHits, bjSettle, rankOf } from '../src/activities/casino/rules.js';
import { BJ } from '../src/activities/casino/house.js';
import { tableMove } from './econ.js';

const RETRY_MS = 5000, MOVES = new Set(['hit', 'stand', 'double', 'split']);
const fresh = () => ({ cards: shuffle(deck(BJ.decks)), pos: 0 });
const left = (t) => t.shoe.cards.length - t.shoe.pos;

/**
 * The blackjack tables of one room's Casino DO (server/casino.js), all at the festival booth 'bj': the first table
 * is 'bj', overflow tables are 'bj1', 'bj2', … and go away when empty. Each table deals from its own 4-deck shoe in
 * order and reshuffles when a round starts past the cut card. Seats belong to connections, money to accounts
 * (tableMove). Every message and alarm runs one at a time through run(), and each table is kept in storage
 * ('bj:<id>'), shoe included, so a restart carries on. The hole card only leaves the server once the dealer plays.
 */
export class BlackjackTables {
  constructor(casino) {
    this.casino = casino;
    const k = casino.timing.round / CASINO.round;
    this.ms = Object.fromEntries(['bet', 'rush', 'turn', 'rest', 'card'].map((x) => [x, Math.round(BJ[x] * k)]));
    this.tables = new Map();
    this.chain = Promise.resolve();
  }

  async load() {
    for (const t of (await this.casino.ctx.storage.list({ prefix: 'bj:' })).values()) this.tables.set(t.id, t);
  }

  run(fn) {
    const p = this.chain.then(fn);
    this.chain = p.catch(() => {});
    return p;
  }

  message(c, m) {
    return this.run(() => this.handle(c, m, Date.now()));
  }

  /** A connection closed: its seat stands through the hand and frees. */
  gone(c) {
    return this.run(async () => {
      const s = this.seatOf(c);
      if (s) await this.change(s.t, () => this.leaveSeat(s.t, s.i, Date.now()));
    });
  }

  alarm() {
    return this.run(async () => {
      const now = Date.now();
      for (const t of [...this.tables.values()]) await this.change(t, () => this.step(t, now));
    });
  }

  /** When the next alarm is due for these tables, or null. */
  next(now) {
    let at = Infinity;
    for (const t of this.tables.values()) {
      if (t.phase !== 'idle') at = Math.min(at, t.until);
      if (t.owe.length) at = Math.min(at, now + RETRY_MS);
    }
    return at === Infinity ? null : at;
  }

  async handle(c, m, now) {
    const [kind] = m;
    if (kind === 'sub') {
      if (typeof m[2] === 'string') c.pid = m[2].slice(0, 24);
      c.bj ||= { id: crypto.randomUUID(), w: 'bj' };
      this.casino.remember(c);
      const s = this.seatOf(c);
      if (s && s.seat.pid !== c.pid) {
        s.seat.pid = c.pid;
        return this.change(s.t, () => {});
      }
      return this.casino.text(c, ['t', 'bj', this.view(this.table(c.bj.w), c)]);
    }
    if (kind === 'unsub') {
      const s = this.seatOf(c);
      if (s) await this.change(s.t, () => this.leaveSeat(s.t, s.i, now));
      c.bj = null;
      return this.casino.remember(c);
    }
    const seq = m.at(-1);
    if (!Number.isSafeInteger(seq) || seq <= c.seq) return this.casino.flag(c, 'replay', { seq });
    c.seq = seq;
    const no = (err) => this.casino.text(c, ['no', 'bj', seq, err]);
    const ok = () => this.casino.text(c, ['ok', 'bj', seq]);
    if (!c.bj) return no('watch');
    const s = this.seatOf(c);
    if (kind === 'sit') {
      if (!c.account) return no('offline');
      if (s) return no('seated');
      let t = null;
      for (let n = 0; !t?.seats.includes(null); n++) t = this.table(n ? 'bj' + n : 'bj');
      if (c.bj.w !== t.id) {
        c.bj.w = t.id;
        this.casino.remember(c);
      }
      ok();
      return this.change(t, () => {
        t.seats[t.seats.indexOf(null)] = { cid: c.bj.id, account: c.account, name: c.name, pid: c.pid, bet: 0, hands: [], pay: null };
        if (t.phase === 'idle') this.open(t, now);
      });
    }
    if (!s) return no('seat');
    const { t, i, seat } = s;
    if (kind === 'quit') {
      ok();
      return this.change(t, () => this.leaveSeat(t, i, now));
    }
    if (kind === 'bet') {
      const c0 = m[2];
      if (t.phase !== 'bet') return no('closed');
      if (seat.bet) return no('placed');
      if (!Number.isSafeInteger(c0) || c0 < BJ.min) return no('min');
      const key = this.key(t, seat, 'bet');
      const r = await this.casino.stake('bj', seat.account, key, c0, 'blackjack');
      if (!r.ok) return no(r.err);
      ok();
      return this.change(t, () => {
        this.casino.drop(key);
        seat.bet = c0;
        if (t.seats.every((x) => !x || x.bet)) t.until = Math.min(t.until, now + this.ms.rush);
      });
    }
    if (kind === 'clear') {
      if (t.phase !== 'bet') return no('closed');
      ok();
      return this.change(t, () => this.refund(t, seat));
    }
    if (!MOVES.has(kind)) return no('bad_action');
    if (t.phase !== 'play' || t.turn?.[0] !== i) return no('turn');
    const h = seat.hands[t.turn[1]];
    const key = this.key(t, seat, kind);
    if (kind === 'double' || kind === 'split') {
      if (h.cards.length !== 2 || (kind === 'split' && (seat.hands.length !== 1 || bjValue(h.cards[0]) !== bjValue(h.cards[1])))) return no('not_allowed');
      const r = await this.casino.stake('bj', seat.account, key, h.bet, 'blackjack');
      if (!r.ok) return no(r.err);
    }
    ok();
    return this.change(t, () => {
      this.casino.drop(key);
      if (kind === 'hit') h.cards.push(this.draw(t));
      else if (kind === 'stand') h.done = true;
      else if (kind === 'double') {
        h.bet *= 2;
        h.cards.push(this.draw(t));
        h.done = true;
      } else {
        const aces = rankOf(h.cards[0]) === 12;
        seat.hands = h.cards.map((x) => ({ cards: [x, this.draw(t)], bet: h.bet, split: true, done: aces }));
      }
      return this.turn(t, now);
    });
  }

  /** Runs fn on table t, then saves it, shows it to its watchers and pays what it owes, when anything changed. */
  async change(t, fn) {
    const before = JSON.stringify(t);
    await fn();
    if (!this.tables.has(t.id)) return;
    if (JSON.stringify(t) !== before) {
      await this.casino.store('bj:' + t.id, t);
      this.show(t);
    }
    if (t.owe.length) await this.pay(t);
    this.tidy(t);
  }

  table(id) {
    let t = this.tables.get(id);
    if (!t) this.tables.set(id, (t = { id, uid: crypto.randomUUID(), n: 0, phase: 'idle', until: 0, span: 0, shoe: fresh(), seats: Array(BJ.seats).fill(null), dealer: [], turn: null, owe: [] }));
    return t;
  }

  seatOf(c) {
    if (!c.bj) return null;
    for (const t of this.tables.values()) {
      const i = t.seats.findIndex((s) => s?.cid === c.bj.id && !s.gone);
      if (i >= 0) return { t, i, seat: t.seats[i] };
    }
    return null;
  }

  live(seat) {
    return this.casino.conns().some((c) => c.bj?.id === seat.cid);
  }

  key(t, seat, what) {
    return 'bj:' + t.uid + ':' + t.n + ':' + seat.cid + ':' + what + ':' + crypto.randomUUID();
  }

  draw(t) {
    if (!left(t)) t.shoe = fresh();
    return t.shoe.cards[t.shoe.pos++];
  }

  open(t, now) {
    if (!t.seats.some(Boolean)) {
      t.phase = 'idle';
      return;
    }
    Object.assign(t, { phase: 'bet', until: now + this.ms.bet, span: this.ms.bet });
  }

  refund(t, seat) {
    if (!seat.bet) return;
    t.owe.push({ account: seat.account, c: seat.bet, key: this.key(t, seat, 'back'), net: 0 });
    seat.bet = 0;
  }

  /** A seat leaves: before the deal it frees at once (its bet comes back); in a hand it stands through and frees after. */
  async leaveSeat(t, i, now) {
    const seat = t.seats[i];
    if (seat.hands.length && t.phase !== 'bet') {
      seat.gone = true;
      if (t.phase === 'play' && t.turn?.[0] === i) await this.turn(t, now);
      return;
    }
    this.refund(t, seat);
    t.seats[i] = null;
    if (t.phase === 'bet' && !t.seats.some(Boolean)) t.phase = 'idle';
  }

  async step(t, now) {
    for (const [i, s] of t.seats.entries()) if (s && !s.gone && !this.live(s)) await this.leaveSeat(t, i, now);
    if (t.phase === 'idle') this.open(t, now);
    if (t.phase === 'idle' || now < t.until) return;
    if (t.phase === 'bet') return this.deal(t, now);
    if (t.phase === 'play') {
      t.seats[t.turn[0]].hands[t.turn[1]].done = true;
      return this.turn(t, now);
    }
    for (const [i, s] of t.seats.entries()) {
      if (s && (s.gone || !this.live(s))) t.seats[i] = null;
      else if (s) Object.assign(s, { bet: 0, hands: [], pay: null });
    }
    Object.assign(t, { dealer: [], turn: null, n: t.n + 1 });
    this.open(t, now);
  }

  async deal(t, now) {
    const players = t.seats.filter((s) => s?.bet);
    if (!players.length) return this.open(t, now);
    if (left(t) < BJ.cut) {
      t.shoe = fresh();
      for (const c of this.casino.conns()) if (c.bj?.w === t.id) this.casino.text(c, ['shuffle', 'bj', t.id]);
    }
    for (const s of players) s.hands = [{ cards: [], bet: s.bet }];
    t.dealer = [];
    for (let k = 0; k < 2; k++) {
      for (const s of players) s.hands[0].cards.push(this.draw(t));
      t.dealer.push(this.draw(t));
    }
    t.phase = 'play';
    t.turn = null;
    const pause = this.ms.card * 2 * (players.length + 1);
    if (bjValue(t.dealer[0]) >= 10 && isBlackjack(t.dealer)) return this.settle(t, now, pause);
    return this.turn(t, now, pause);
  }

  /** Moves the turn to the next unfinished hand in seat order (a left seat stands), or plays the dealer out. */
  async turn(t, now, pause = 0) {
    for (const [i, seat] of t.seats.entries()) {
      for (const [j, h] of (seat?.hands || []).entries()) {
        if (!h.done && (bjTotal(h.cards).total >= 21 || seat.gone)) h.done = true;
        if (h.done) continue;
        Object.assign(t, { turn: [i, j], until: now + pause + this.ms.turn, span: this.ms.turn });
        return;
      }
    }
    t.turn = null;
    const hands = t.seats.flatMap((s) => s?.hands || []);
    const drawn = t.dealer.length;
    if (hands.some((h) => bjTotal(h.cards).total <= 21 && (h.split || !isBlackjack(h.cards)))) while (dealerHits(t.dealer)) t.dealer.push(this.draw(t));
    return this.settle(t, now, pause + this.ms.card * (t.dealer.length - drawn + 1));
  }

  settle(t, now, pause) {
    for (const seat of t.seats) {
      if (!seat?.hands.length) continue;
      let pay = 0, staked = 0;
      for (const h of seat.hands) {
        const r = bjSettle(h, t.dealer);
        h.res = r.result;
        h.done = true;
        pay += Math.floor(r.pay);
        staked += h.bet;
      }
      seat.pay = pay;
      if (pay) t.owe.push({ account: seat.account, c: pay, key: 'bj:' + t.uid + ':' + t.n + ':' + seat.cid + ':pay' });
      this.casino.settled(seat.account, 'Blackjack', pay - staked, pause + this.ms.card);
    }
    Object.assign(t, { phase: 'done', turn: null, until: now + pause + this.ms.rest, span: this.ms.rest });
  }

  async pay(t) {
    for (const o of [...t.owe]) {
      const m = await tableMove(this.casino.env, o.account, o.key, o.c, 'blackjack');
      if (!m.ok && m.err === 'busy') continue;
      t.owe = t.owe.filter((x) => x !== o);
      await this.casino.store('bj:' + t.id, t);
      if (!m.ok || m.dup) continue;
      for (const c of this.casino.conns()) if (c.account === o.account) this.casino.text(c, ['paid', 'bj', m.c]);
    }
  }

  /** An overflow table with nobody seated and nothing owed goes away; its watchers move to the first table. */
  tidy(t) {
    if (t.id === 'bj' || t.phase !== 'idle' || t.seats.some(Boolean) || t.owe.length) return;
    this.tables.delete(t.id);
    this.casino.ctx.storage.delete('bj:' + t.id);
    const main = this.table('bj');
    for (const c of this.casino.conns()) {
      if (c.bj?.w !== t.id) continue;
      c.bj.w = 'bj';
      this.casino.remember(c);
      this.casino.text(c, ['t', 'bj', this.view(main, c)]);
    }
  }

  show(t) {
    for (const c of this.casino.conns()) if (c.bj?.w === t.id) this.casino.text(c, ['t', 'bj', this.view(t, c)]);
  }

  /** What connection c sees of table t: every hand, and the dealer's up card alone until the dealer plays. */
  view(t, c) {
    const hide = t.phase === 'play';
    return {
      id: t.id, n: t.n, phase: t.phase, until: t.until, span: t.span, turn: t.turn, hole: hide, peek: hide && bjValue(t.dealer[0]) >= 10,
      dealer: hide ? t.dealer.slice(0, 1) : t.dealer, shoe: left(t),
      seats: t.seats.map((s) => s && { name: s.name, bet: s.bet, pay: s.pay, gone: !!s.gone, me: s.cid === c.bj?.id, hands: s.hands.map((h) => ({ cards: h.cards, bet: h.bet, done: !!h.done, ...(h.res ? { res: h.res } : {}) })) }),
      who: t.seats.filter((s) => s?.pid && !s.gone).map((s) => s.pid),
    };
  }
}
