import { LIARS } from '../src/activities/casino/house.js';
import { table, sit, start, bid, liar, after, out, minCount, SEATS } from '../src/activities/casino/liarsdice.js';
import { tableMove } from './econ.js';

export const LIARS_TABLE = 'ld';
const RETRY_MS = 5000;
const playing = (t) => t.phase === 'bid' || t.phase === 'reveal';

/**
 * The room's liar's dice table, run by the Casino DO (server/casino.js) with the engine in liarsdice.js. Seats are
 * keyed by account. Sitting before a game moves the table's stake from the wallet into the pot with tableMove; the
 * first player to sit sets the stake. The last player with dice takes the whole pot: there is no house cut and no
 * house player, so the pot is only ever what was bought in. Each player's dice go to that player alone until a call
 * lifts every cup. A player who leaves mid-game forfeits their stake; a seat whose socket drops drops out when its
 * turn comes, unless the account reconnects first. The table and what is still owed live in storage.
 */
export class LiarsTable {
  constructor(casino, k = 1) {
    this.casino = casino;
    this.ms = Object.fromEntries(['turn', 'reveal', 'pause', 'start', 'rush'].map((x) => [x, Math.round(LIARS[x] * k)]));
    this.st = { t: table(), dl: 0, owe: [], settled: 0 };
    this.buying = new Set();
  }

  async load() {
    this.st = (await this.casino.ctx.storage.get('liars')) || this.st;
  }

  save() {
    return this.casino.ctx.storage.put('liars', this.st);
  }

  seatOf(account) {
    return account ? this.st.t.seats.findIndex((s) => s?.id === account) : -1;
  }

  /** What one connection may see: its own dice, and everyone's only in a reveal. */
  view(c) {
    const t = this.st.t, me = this.seatOf(c.account);
    return {
      g: t.game, r: t.round, ph: t.phase, stake: t.stake, pot: t.pot, tu: t.turn, bid: t.bid, last: t.last, w: t.winner,
      dl: this.st.dl, tl: this.ms.turn, me,
      s: t.seats.map((s, i) => s && { nm: s.name, p: s.pid, n: s.n, o: s.out ? 1 : 0, g: s.away ? 1 : 0, d: i === me && t.phase === 'bid' ? s.dice : undefined }),
    };
  }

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
    for (const c of this.casino.conns()) if (c !== skip && c.subs.has(LIARS_TABLE)) this.casino.text(c, ['t', LIARS_TABLE, this.view(c)]);
  }

  /**
   * ['sit', 'ld', stake, seq] answers ['ok', 'ld', seq, seat] or ['no', 'ld', seq, err]; ['bid', 'ld', game, round, count, face, seq]
   * and ['liar', 'ld', game, round, seq] answer 'no' when refused; ['leave', 'ld', seq]. Every change reaches the table as ['t', 'ld', view].
   */
  async on(c, m) {
    const [kind] = m, seq = m[m.length - 1];
    if (!Number.isSafeInteger(seq) || seq <= c.seq) return this.casino.flag(c, 'replay', { seq });
    c.seq = seq;
    const no = (err) => this.casino.text(c, ['no', LIARS_TABLE, seq, err]);
    if (!c.account) return no('offline');
    if (kind === 'sit') return this.sit(c, m[2], seq, no);
    if (kind === 'leave') return this.leave(c);
    if (kind !== 'bid' && kind !== 'liar') return;
    const t = this.st.t, i = this.seatOf(c.account);
    if (i < 0 || m[2] !== t.game || m[3] !== t.round || t.phase !== 'bid' || t.turn !== i) return no('turn');
    if (kind === 'bid' ? !bid(t, i, m[4], m[5]) : !liar(t, i)) return no('illegal');
    await this.moved();
  }

  async sit(c, stake, seq, no) {
    const t = this.st.t;
    if (t.phase !== 'idle') return no('running');
    if (!Number.isSafeInteger(stake) || stake < LIARS.min) return no('bad_amount');
    if (t.stake && stake !== t.stake) return no('stake');
    if (this.seatOf(c.account) >= 0 || this.buying.has(c.account)) return no('seated');
    if (t.seats.every(Boolean)) return no('full');
    this.buying.add(c.account);
    const key = LIARS_TABLE + ':in:' + c.account + ':' + crypto.randomUUID();
    const m = await tableMove(this.casino.env, c.account, key, -stake, 'liars');
    this.buying.delete(c.account);
    if (!m.ok) return no(m.err);
    const i = t.seats.findIndex((s) => !s);
    if (t.phase !== 'idle' || i < 0 || (t.stake && stake !== t.stake) || this.seatOf(c.account) >= 0) {
      await tableMove(this.casino.env, c.account, key + ':back', stake, 'liars');
      return no(t.phase !== 'idle' ? 'running' : i < 0 ? 'full' : 'stake');
    }
    Object.assign(sit(t, i, { id: c.account, name: c.name }), { pid: c.pid, away: false, paid: stake });
    t.stake = stake;
    t.pot += stake;
    const seated = t.seats.filter(Boolean).length, now = Date.now();
    if (seated === SEATS) this.st.dl = Math.min(this.st.dl || Infinity, now + this.ms.rush);
    else if (seated >= 2 && !this.st.dl) this.st.dl = now + this.ms.start;
    await this.save();
    this.casino.text(c, ['ok', LIARS_TABLE, seq, i]);
    this.tell();
  }

  /** Leaving before the game gets the stake back; leaving during one forfeits it. */
  async leave(c) {
    const i = this.seatOf(c.account);
    if (i < 0) return;
    const t = this.st.t, s = t.seats[i];
    if (t.phase === 'idle') {
      this.owe(s.id, s.paid, 'back');
      t.pot -= s.paid;
      t.seats[i] = null;
      const seated = t.seats.filter(Boolean).length;
      if (seated < 2) this.st.dl = 0;
      if (!seated) t.stake = 0;
    } else if (playing(t)) out(t, i);
    else t.seats[i] = null;
    await this.moved();
  }

  /** The socket closed: with no other socket for the account, the seat is away (and gone at once before a game). */
  async gone(c) {
    const i = this.seatOf(c.account);
    if (i < 0 || this.casino.conns().some((x) => x !== c && x.account === c.account && x.subs.has(LIARS_TABLE))) return;
    if (!playing(this.st.t)) return this.leave(c);
    this.st.t.seats[i].away = true;
    await this.moved();
  }

  owe(account, c, why) {
    this.st.owe.push({ account, c, key: LIARS_TABLE + ':' + why + ':' + this.st.t.game + ':' + account + ':' + crypto.randomUUID() });
  }

  /** After any change: an away seat drops out on its turn, a finished game pays the pot, the clock restarts, everyone hears. */
  async moved(now = Date.now()) {
    const t = this.st.t;
    while (t.phase === 'bid' && t.seats[t.turn]?.away) out(t, t.turn);
    if (t.phase === 'done' && this.st.settled !== t.game) {
      this.st.settled = t.game;
      const w = t.seats[t.winner];
      if (w && t.pot) this.owe(w.id, t.pot, 'pot');
      for (const s of t.seats) if (s?.paid) this.casino.settled(s.id, "Liar's dice", (s === w ? t.pot : 0) - s.paid);
      t.pot = 0;
      this.st.dl = now + this.ms.pause;
    } else if (t.phase === 'bid') this.st.dl = now + this.ms.turn;
    else if (t.phase === 'reveal') this.st.dl = now + this.ms.reveal;
    await this.save();
    this.tell();
    await this.pay();
  }

  async pay() {
    for (const o of [...this.st.owe]) {
      const m = await tableMove(this.casino.env, o.account, o.key, o.c, 'liars');
      if (!m.ok && m.err === 'busy') continue;
      this.st.owe = this.st.owe.filter((x) => x.key !== o.key);
      await this.save();
      if (m.ok && !m.dup) for (const c of this.casino.conns()) if (c.account === o.account) this.casino.text(c, ['paid', LIARS_TABLE, m.c]);
    }
  }

  due(now) {
    const m = Math.min(this.st.dl || Infinity, this.st.owe.length ? now + RETRY_MS : Infinity);
    return m === Infinity ? null : m;
  }

  /** The clock ran out: start the game, move for a player who ran out of time, end the reveal, or clear a finished table. */
  async alarm(now) {
    const t = this.st.t;
    if (this.st.owe.length) await this.pay();
    if (!this.st.dl || now < this.st.dl) return;
    this.st.dl = 0;
    if (t.phase === 'idle') {
      if (!start(t)) return this.save();
    } else if (t.phase === 'bid') {
      if (t.bid) liar(t, t.turn);
      else bid(t, t.turn, minCount(t, 2), 2);
    } else if (t.phase === 'reveal') after(t);
    else if (t.phase === 'done') {
      this.st.t = Object.assign(table(), { game: t.game });
      await this.save();
      return this.tell();
    }
    await this.moved(now);
  }
}
