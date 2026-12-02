import { POKER } from '../src/activities/casino/house.js';
import { table, sit, deal, act, legal, fold, inHand } from '../src/activities/casino/holdem.js';
import { tableMove } from './econ.js';

export const POKER_TABLE = 'pk';
const RETRY_MS = 5000, MOVES = new Set(['fold', 'check', 'call', 'raise']);
const live = (t) => t.phase !== 'idle' && t.phase !== 'done';

/**
 * The room's Texas Hold'em table, dealt by the Casino DO (server/casino.js) with the engine in holdem.js. Seats
 * are keyed by account. A buy-in moves money from the wallet to the seat's stack with tableMove and leaving moves
 * the stack back, so the chips at the table are only ever what was bought in. Hole cards go to their owner alone
 * until a showdown shows them. A seat whose player disconnects folds when its turn comes and is cashed out when
 * the hand ends; reconnecting before then keeps the seat. The table and what is still owed live in storage.
 */
export class PokerTable {
  constructor(casino, k = 1) {
    this.casino = casino;
    this.ms = { turn: Math.round(POKER.turn * k), pause: Math.round(POKER.pause * k), start: Math.round(POKER.start * k), reveal: Math.round(POKER.reveal * k) };
    this.st = { t: table(POKER.sb, POKER.bb), dl: 0, owe: [], settled: 0 };
    this.buying = new Set();
  }

  async load() {
    this.st = (await this.casino.ctx.storage.get('poker')) || this.st;
  }

  save() {
    return this.casino.ctx.storage.put('poker', this.st);
  }

  seatOf(account) {
    return account ? this.st.t.seats.findIndex((s) => s?.id === account) : -1;
  }

  /** What one connection may see: its own hole cards, and the others' only once a showdown shows them. */
  view(c) {
    const t = this.st.t, me = this.seatOf(c.account);
    return {
      n: t.hand, ph: t.phase, b: t.board, bt: t.button, tu: t.turn, bet: t.bet, min: t.min, bl: t.blinds || null, r: t.result, l: t.last,
      dl: this.st.dl, tl: this.ms.turn, me,
      s: t.seats.map((s, i) => s && { nm: s.name, p: s.pid, st: s.stack, bt: s.bet, tt: s.total, sv: s.start, f: s.folded ? 1 : 0, a: s.allin ? 1 : 0, ac: s.acted ? 1 : 0, in: s.cards.length === 2 ? 1 : 0, c: s.cards.length && (s.show || i === me) ? s.cards : undefined, g: s.gone || s.away ? 1 : 0 }),
    };
  }

  /** A connection subscribed: a seated player who reconnects is back in their seat. Returns its snapshot. */
  async sub(c) {
    const s = this.st.t.seats[this.seatOf(c.account)];
    if (s && (s.away || s.pid !== c.pid)) {
      s.away = false;
      s.pid = c.pid;
      await this.save();
      this.tell(c);
    }
    return this.view(c);
  }

  tell(skip) {
    for (const c of this.casino.conns()) if (c !== skip && c.subs.has(POKER_TABLE)) this.casino.text(c, ['t', POKER_TABLE, this.view(c)]);
  }

  /**
   * ['sit', 'pk', buyIn, seq] answers ['ok', 'pk', seq, seat] or ['no', 'pk', seq, err]; ['act', 'pk', hand, move, raiseTo, seq]
   * answers 'no' when refused; ['leave', 'pk', seq]. Every change reaches the table as ['t', 'pk', view].
   */
  async on(c, m) {
    const [kind] = m, seq = m[m.length - 1];
    if (!Number.isSafeInteger(seq) || seq <= c.seq) return this.casino.flag(c, 'replay', { seq });
    c.seq = seq;
    const no = (err) => this.casino.text(c, ['no', POKER_TABLE, seq, err]);
    if (!c.account) return no('offline');
    if (kind === 'sit') return this.sit(c, m[2], seq, no);
    if (kind === 'act') return this.act(c, m[2], m[3], m[4], seq, no);
    if (kind === 'leave') return this.leave(c);
  }

  async sit(c, buy, seq, no) {
    const t = this.st.t;
    if (!Number.isSafeInteger(buy) || buy < POKER.buyMin) return no('bad_amount');
    if (this.seatOf(c.account) >= 0 || this.buying.has(c.account)) return no('seated');
    if (t.seats.every(Boolean)) return no('full');
    this.buying.add(c.account);
    const key = POKER_TABLE + ':in:' + c.account + ':' + crypto.randomUUID();
    const m = await tableMove(this.casino.env, c.account, key, -buy, 'poker');
    this.buying.delete(c.account);
    if (!m.ok) return no(m.err);
    const i = t.seats.findIndex((s) => !s);
    if (i < 0 || this.seatOf(c.account) >= 0) {
      await tableMove(this.casino.env, c.account, key + ':back', buy, 'poker');
      return no('full');
    }
    Object.assign(sit(t, i, { id: c.account, name: c.name, stack: buy }), { pid: c.pid, away: false });
    if (!live(t) && !this.st.dl && t.seats.filter((s) => s && !s.gone && s.stack > 0).length >= 2) this.st.dl = Date.now() + this.ms.start;
    await this.save();
    this.casino.text(c, ['ok', POKER_TABLE, seq, i]);
    this.tell();
  }

  async act(c, n, a, to, seq, no) {
    const t = this.st.t, i = this.seatOf(c.account);
    if (i < 0 || n !== t.hand || !live(t) || t.turn !== i) return no('turn');
    if (!MOVES.has(a)) return no('illegal');
    const L = legal(t, i);
    if (a === 'raise' && !(L.raise && Number.isSafeInteger(to) && to >= L.minTo && to <= L.maxTo)) return no('illegal');
    if (!act(t, i, a, to)) return no('illegal');
    await this.moved();
  }

  /** Leaving folds a hand in play and cashes out the rest of the stack at once. */
  async leave(c) {
    const i = this.seatOf(c.account);
    if (i >= 0) await this.out(i);
  }

  async out(i) {
    const t = this.st.t, s = t.seats[i];
    if (s.stack > 0) this.owe(s, s.stack, 'out');
    if (live(t) && s.cards.length === 2) {
      fold(t, i);
      Object.assign(s, { stack: 0, gone: true });
    } else if (t.phase === 'done') Object.assign(s, { stack: 0, gone: true });
    else t.seats[i] = null;
    await this.moved();
  }

  /** The socket closed: with no other socket for the account, the seat is away. */
  async gone(c) {
    const i = this.seatOf(c.account);
    if (i < 0 || this.casino.conns().some((x) => x !== c && x.account === c.account && x.subs.has(POKER_TABLE))) return;
    const t = this.st.t;
    if (!live(t)) return this.out(i);
    t.seats[i].away = true;
    await this.moved();
  }

  owe(s, c, why) {
    this.st.owe.push({ account: s.id, c, key: POKER_TABLE + ':' + why + ':' + this.st.t.hand + ':' + s.id + ':' + crypto.randomUUID() });
  }

  /** After any change: away seats fold on their turn, a finished hand settles, the clock restarts, everyone hears. */
  async moved(now = Date.now()) {
    const t = this.st.t;
    while (live(t) && t.seats[t.turn]?.away) act(t, t.turn, 'fold');
    if (t.phase === 'done' && this.st.settled !== t.hand) {
      this.st.settled = t.hand;
      for (const s of t.seats) {
        if (!s || s.gone) continue;
        this.casino.settled(s.id, 'Poker', s.stack - s.start, this.ms.reveal);
        if (s.away) {
          if (s.stack > 0) this.owe(s, s.stack, 'out');
          Object.assign(s, { stack: 0, gone: true });
        }
      }
      this.st.dl = now + this.ms.pause;
    } else if (live(t)) this.st.dl = now + this.ms.turn;
    else if (t.phase === 'idle' && t.seats.filter((s) => s && !s.gone && s.stack > 0).length < 2) this.st.dl = 0;
    await this.save();
    this.tell();
    await this.pay();
  }

  /** Clears the seats that left or went bust and deals the next hand when two players have chips. */
  async next(now) {
    const t = this.st.t;
    t.seats = t.seats.map((s) => (s && !s.gone && !s.away && s.stack > 0 ? s : null));
    if (!deal(t)) {
      this.st.dl = 0;
      await this.save();
      return this.tell();
    }
    await this.moved(now);
  }

  async pay() {
    for (const o of [...this.st.owe]) {
      const m = await tableMove(this.casino.env, o.account, o.key, o.c, 'poker');
      if (!m.ok && m.err === 'busy') continue;
      this.st.owe = this.st.owe.filter((x) => x.key !== o.key);
      await this.save();
      if (m.ok && !m.dup) for (const c of this.casino.conns()) if (c.account === o.account) this.casino.text(c, ['paid', POKER_TABLE, m.c]);
    }
  }

  /** When the table next needs the alarm: the turn clock, the next deal, or a retry of what is owed. */
  due(now) {
    const at = [this.st.dl || Infinity, this.st.owe.length ? now + RETRY_MS : Infinity];
    const m = Math.min(...at);
    return m === Infinity ? null : m;
  }

  async alarm(now) {
    const t = this.st.t;
    if (this.st.owe.length) await this.pay();
    if (!this.st.dl || now < this.st.dl) return;
    if (!live(t)) return this.next(now);
    const L = legal(t, t.turn);
    if (!L) return;
    act(t, t.turn, L.check ? 'check' : 'fold');
    await this.moved(now);
  }
}
