// A place at a shared-round table (roulette, dice) dealt by the room's casino (net/casino.js, server/casino.js):
// the server's clock opens bets for each round, closes them and draws for everyone at once. This keeps the
// player's bets for the round (confirmed, in flight and not yet sent), everyone's chips on the felt, who is at the
// table, and holds the drawn result (the Last spins entry) and the shown wallet in a reveal gate from "no more bets"
// until the game says its animation landed, or reveal ms after the draw at most.
import { join, now, clock, online } from '../../net/casino.js';
import { balance } from '../../economy/wallet.js';
import { Reveal } from '../../economy/reveal.js';
import { spendable } from './house.js';

const FLUSH = 250, WATCH = 30;
const sum = (b) => Object.values(b).reduce((a, v) => a + v, 0);
const add = (a, b) => { for (const [k, v] of Object.entries(b)) a[k] = (a[k] || 0) + v; return a; };

export class SharedRound {
  /**
   * The game hears drawn(out, { stake, pay }), refused(err), changed() and phased() when the phase moves on. race runs
   * the round on the races' clock, watch is how near (m) a player hears the table's rounds without sitting at it, and
   * reveal how long (ms) after the draw the game's animation has landed at the latest.
   */
  constructor(game, id, { race = false, watch = WATCH, reveal }) {
    this.game = game;
    this.id = id;
    this.race = race;
    this.watch = watch;
    this.reveal = reveal;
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
    this.gate = new Reveal();
    this.held = -1;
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
      this.landed();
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
    if (this.phase !== 'bet' && this.staked && this.held !== r && !this.out) {
      this.held = r;
      this.gate.open(this.until(r), true);
    }
  }

  /** How long from now until round r's animation has landed at the latest. */
  until(r) {
    return r * this.clock.round + this.clock.draw + this.reveal - now();
  }

  /** Holds a drawn result back until the game's animation lands or ms pass, the Last spins entry included. */
  hold(out, ms, wallet) {
    this.out = out;
    this.gate.open(ms, wallet);
    if (!this.next) this.gate.after(() => this.show());
    this.next = out;
  }

  show() {
    if (this.next) this.hist = [this.next, ...this.hist].slice(0, 12);
    this.next = null;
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
    this.gate.settle();
  }

  on(m) {
    const [kind] = m;
    if (kind === 't') {
      const s = m[2], live = s.r === this.r;
      this.hist = s.hist;
      this.who = new Set(s.who);
      if (live) this.felt = s.felt;
      if (live && s.out && this.out && !this.next) this.hist = [s.out, ...s.hist].slice(0, 12);
      else if (live && s.out) this.hold(s.out, this.until(s.r), false);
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
      this.hold(m[3], this.reveal, !!m[4]?.stake);
      this.game.drawn(m[3], m[4]);
    } else if (kind === 'down') this.sent.clear();
    this.game.changed();
  }
}
