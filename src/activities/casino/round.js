// A place at a shared-round table (roulette, dice) dealt by the room's casino (net/casino.js, server/casino.js):
// the server's clock opens bets for each round, closes them and draws for everyone at once. This keeps the
// player's bets for the round (confirmed, in flight and not yet sent), everyone's chips on the felt, who is at the
// table, and holds the shown wallet from "no more bets" until the game says its animation landed.
import { join, now, clock, online } from '../../net/casino.js';
import { balance, holdWallet } from '../../economy/wallet.js';
import { spendable } from './house.js';

const FLUSH = 250, WATCH = 30;
const sum = (b) => Object.values(b).reduce((a, v) => a + v, 0);
const add = (a, b) => { for (const [k, v] of Object.entries(b)) a[k] = (a[k] || 0) + v; return a; };

export class SharedRound {
  /**
   * The game hears drawn(out, { stake, pay }), refused(err), changed() and phased() when the phase moves on. race runs
   * the round on the races' clock, and watch is how near (m) a player hears the table's rounds without sitting at it.
   */
  constructor(game, id, { race = false, watch = WATCH } = {}) {
    this.game = game;
    this.id = id;
    this.race = race;
    this.watch = watch;
    this.table = null;
    this.r = -1;
    this.mine = {};
    this.queued = {};
    this.sent = new Map();
    this.felt = [];
    this.who = new Set();
    this.hist = [];
    this.last = {};
    this.out = null;
    this.next = null;
    this.release = null;
    this.timer = 0;
    this.ph = null;
  }

  get clock() {
    return this.race ? clock.race : clock;
  }

  get round() {
    return Math.floor(now() / this.clock.round);
  }

  /** 'bet' while bets are open, 'shut' from no more bets to the draw, 'draw' after it. */
  get phase() {
    const { round, shut, draw } = this.clock, t = now() % round;
    return t < shut ? 'bet' : t < draw ? 'shut' : 'draw';
  }

  /** How much of the countdown is left, from 1 to 0: the betting window while bets are open, then the wait for the next round. */
  get left() {
    const { round, shut } = this.clock, t = now() % round;
    return Math.max(0, t < shut ? 1 - t / shut : (round - t) / (round - shut));
  }

  get online() {
    return online();
  }

  /** My bets this round as the felt shows them: confirmed, in flight and queued. */
  get bets() {
    const b = add({}, this.mine);
    for (const x of this.sent.values()) add(b, x);
    return add(b, this.queued);
  }

  get staked() {
    return sum(this.bets);
  }

  /** What the player can still bet: the server already took the confirmed bets from the wallet, so only the rest count. */
  get spendable() {
    return spendable(balance(), [...this.sent.values(), this.queued]);
  }

  /** Everyone's stacks: [bets, mine] with mine first. */
  get stacks() {
    return [[this.bets, true], ...this.felt.filter((f) => !f[2]).map((f) => [f[1], false])];
  }

  /** Called every frame with the player's distance from the table and whether they sit at it. */
  tick(dist, at) {
    const watch = at || dist < this.watch;
    if (watch && !this.table) this.table = join(this.game.fest.ctx.net?.room, this.id, this.game.fest.ctx.net?.selfId, (m) => this.on(m));
    else if (!watch && this.table) {
      this.table.leave();
      this.table = null;
      this.who.clear();
    }
    this.table?.at(at);
    const r = this.round;
    if (r !== this.r) {
      if (this.r >= 0 && Object.keys(this.bets).length) this.last = this.bets;
      if (this.next) this.landed();
      this.r = r;
      this.mine = {};
      this.queued = {};
      this.sent.clear();
      this.felt = [];
      this.out = null;
      this.game.changed();
    }
    if (this.phase !== this.ph) {
      this.ph = this.phase;
      this.game.phased();
    }
    if (this.phase !== 'bet' && this.staked && !this.release && !this.out) this.release = holdWallet();
  }

  bet(spot, v) {
    if (this.phase !== 'bet' || !this.table) return false;
    this.queued[spot] = (this.queued[spot] || 0) + v;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), FLUSH);
    return true;
  }

  flush() {
    if (!Object.keys(this.queued).length) return;
    const b = this.queued;
    this.queued = {};
    const n = this.phase === 'bet' && this.table?.ask('bet', this.r, b);
    if (n) this.sent.set(n, b);
    else this.game.refused(this.table && this.online ? 'closed' : 'offline');
    this.game.changed();
  }

  clear() {
    if (this.phase !== 'bet') return;
    this.queued = {};
    if (Object.keys(this.mine).length || this.sent.size) this.table?.ask('clear', this.r);
    this.game.changed();
  }

  rebet() {
    for (const [k, v] of Object.entries(this.last)) this.bet(k, v);
  }

  /** The game's animation landed: the wallet may show the settled balance and the result joins the history. */
  landed() {
    this.release?.();
    this.release = null;
    if (this.next) this.hist = [this.next, ...this.hist].slice(0, 12);
    this.next = null;
  }

  on(m) {
    const [kind] = m;
    if (kind === 't') {
      const s = m[2];
      this.hist = s.hist;
      this.who = new Set(s.who);
      if (s.r === this.r) {
        this.felt = s.felt;
        this.out = s.out;
        this.next = s.out;
      }
    } else if (kind === 'felt') {
      if (m[2] === this.r) this.felt = m[3];
    } else if (kind === 'who') {
      this.who = new Set(m[2]);
    } else if (kind === 'ok') {
      this.sent.delete(m[2]);
      this.mine = m[3];
    } else if (kind === 'no') {
      this.sent.delete(m[2]);
      this.game.refused(m[3]);
    } else if (kind === 'draw') {
      if (m[2] !== this.r) return;
      this.out = this.next = m[3];
      this.game.drawn(m[3], m[4]);
    } else if (kind === 'down') {
      this.sent.clear();
      this.landed();
    }
    this.game.changed();
  }
}
