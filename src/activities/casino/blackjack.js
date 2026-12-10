import * as THREE from 'three';
import { bjTotal, bjValue } from './rules.js';
import { BJ, spendable } from './house.js';
import { CardRow, ChipStacks, feltPad, padAt, lit, FELT_ART } from './kit.js';
import { balance, money } from '../../economy/wallet.js';
import { Reveal } from '../../economy/reveal.js';
import { join, now, online } from '../../net/casino.js';
import { canvasTex } from '../kit/clubkit.js';
import { paintMaterial } from '../../render/paint.js';
import { stat } from '../../core/stats.js';

const WATCH = 30, PACE = BJ.card / 1000, CARDS = 7, SPOT = 0.143, HOLD = BJ.turn * 2 * BJ.seats + 20000;
const SEAT_S = [-1.05, -0.35, 0.35, 1.05], SEAT_U = SEAT_S.map((s) => 0.5 + s / 3);
const RESULT = { blackjack: 'Blackjack', win: 'Win', push: 'Push', lose: 'Lose', bust: 'Bust' };
const ERR = { funds: 'Not enough on your UBCcard.', closed: 'Bets are closed.', min: 'Table minimum ' + money(BJ.min) + '.', turn: 'Not your turn.', not_allowed: 'Not allowed on this hand.', offline: "Can't reach the dealer.", busy: "Can't reach the dealer." };
const total = (cs) => {
  const t = bjTotal(cs);
  return (t.soft && t.total < 21 ? 'soft ' : '') + t.total;
};

/**
 * A seat at the blackjack booth, dealt by the room's Casino DO (server/blackjack.js) over net/casino.js. Everyone
 * near the booth watches one table's hands; Sit takes the first free seat (an overflow table when this one is
 * full). Cards come off the server's view one at a time, in deal order, and the wallet is held from the deal until
 * this player's hand has settled on screen.
 */
export class Blackjack {
  constructor(fest, b) {
    this.fest = fest;
    this.b = b;
    this.rules = 'Min ' + money(BJ.min) + ' · 4 decks, reshuffled at 75% · dealer stands on soft 17 · blackjack 3:2 · double on any two · split once';
    this.t = null;
    this.table = null;
    this.known = {};
    this.vis = {};
    this.queue = [];
    this.wait = 0;
    this.bet = 200;
    this.msg = '';
    this.done = -1;
    this.gate = new Reveal();
    this.was = false;
    this.cam = { at: [0, 0.2, 1.03], eye: [0, 1.1, 2.05] };
    b.places = SEAT_S.map((s) => {
      const p = b.f.pt(s, 0.85);
      return { x: p.x, z: p.z, h: b.f.h + Math.PI, ground: p.y };
    });
    this.pad = feltPad(fest.props, fest, b, 0, 0, 3.0, 0.84, canvasTex(1200, 336, (g, w, h) => {
      g.fillStyle = '#1f6b45';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#f2d27a';
      g.lineWidth = 3;
      g.strokeRect(8, 8, w - 16, h - 16);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = '#f2d27a';
      g.font = '800 30px Georgia, serif';
      g.fillText('BLACKJACK PAYS 3 TO 2', w / 2, h * 0.4);
      g.font = '600 20px Georgia, serif';
      g.fillStyle = 'rgba(251,247,238,0.75)';
      g.fillText('Dealer must stand on all 17s', w / 2, h * 0.49);
      g.strokeStyle = 'rgba(251,247,238,0.8)';
      g.lineWidth = 4;
      for (const u of SEAT_U) {
        g.beginPath();
        g.arc(u * w, h * (1 - SPOT), 30, 0, Math.PI * 2);
        g.stroke();
      }
    }, FELT_ART));
    this.dealer = new CardRow(fest.props, Array.from({ length: CARDS }, (_, i) => [fest.at(b, (i - (CARDS - 1) / 2) * 0.13, -0.27, 1.033), b.f.h]));
    this.rows = SEAT_S.map(() => [0, 1].map(() => new CardRow(fest.props, Array.from({ length: CARDS }, () => [new THREE.Vector3(), b.f.h]))));
    this.chips = new ChipStacks(fest.props, 80);
    this.mats = [lit(paintMaterial(new THREE.MeshStandardMaterial({ color: '#f2d27a', roughness: 0.4 })), 0.5, 0.9), lit(paintMaterial(new THREE.MeshStandardMaterial({ color: '#fbf7ee', roughness: 0.4 })), 0.4, 0.8)];
    [this.ring, this.turnRing] = this.mats.map((m, k) => {
      const r = new THREE.Mesh(new THREE.RingGeometry(0.066 + k * 0.012, 0.076 + k * 0.012, 32).rotateX(-Math.PI / 2), m);
      r.visible = false;
      fest.props.add(r);
      return r;
    });
    this.sync();
  }

  get prompt() {
    return 'Play blackjack';
  }

  /** My seat at the table being watched: { i, seat }, or null. */
  get me() {
    const i = this.t?.seats.findIndex((s) => s?.me && !s.gone) ?? -1;
    return i >= 0 ? { i, seat: this.t.seats[i] } : null;
  }

  get seat() {
    return this.me?.i ?? -1;
  }

  opened() {
    this.msg = '';
  }

  shown(i, j) {
    const h = this.t.seats[i].hands[j];
    return h.cards.slice(0, this.vis[i + ':' + j] || 0);
  }

  dealerShown() {
    const v = this.t;
    return (v.hole ? [v.dealer[0], null] : v.dealer).slice(0, this.vis.d || 0);
  }

  /** The wallet less the bet being put together, which the server takes only once it accepts it. */
  get spendable() {
    const me = this.me;
    return spendable(balance(), me && this.t?.phase === 'bet' && !me.seat.bet ? [this.bet] : []);
  }

  view() {
    const v = this.t, me = this.me;
    if (!v) return { info: [], msg: this.table && online() ? '' : "Can't reach the dealer.", rows: [] };
    const d = this.dealerShown(), settled = v.phase === 'done' && this.done === v.n;
    const info = [['Dealer', d.length ? (d.includes(null) ? bjValue(d[0]) + ' showing' : total(d)) : '–'], ['Table ' + (v.id === 'bj' ? 1 : Number(v.id.slice(2)) + 1), v.seats.filter(Boolean).length + '/' + BJ.seats]];
    me?.seat.hands.forEach((h, j) => {
      const res = settled && h.res;
      info.push([(me.seat.hands.length > 1 ? 'Hand ' + (j + 1) : 'You') + ' · ' + money(h.bet), total(this.shown(me.i, j)) + (res ? ' · ' + RESULT[res] : ''), (res || '') + (v.phase === 'play' && v.turn?.[0] === me.i && v.turn[1] === j && me.seat.hands.length > 1 ? ' on' : '')]);
    });
    const mine = me && v.phase === 'play' && v.turn?.[0] === me.i && !this.queue.length;
    let rows, status;
    if (!me) {
      rows = [[{ a: 'sit', label: 'Sit', kind: 'go', on: online() }]];
      status = v.phase === 'play' ? (v.seats[v.turn?.[0]]?.name || '') + ' to play' : v.phase === 'bet' ? 'Betting' : '';
    } else if (v.phase === 'bet' && !me.seat.bet) {
      rows = [[{ kind: 'tray', a: 'add', max: this.spendable }, { a: 'deal', label: 'Bet ' + money(this.bet), kind: 'go', on: this.bet >= BJ.min && this.spendable >= 0 }, { a: 'clear', label: 'Clear', on: this.bet > 0 }, { a: 'quit', label: 'Leave seat' }]];
      status = 'Place your bet';
    } else if (v.phase === 'bet') {
      rows = [[{ a: 'clear', label: 'Clear' }, { a: 'quit', label: 'Leave seat' }]];
      status = 'Waiting for the deal';
    } else if (mine) {
      const h = me.seat.hands[v.turn[1]], two = h.cards.length === 2, cash = this.spendable >= h.bet;
      const pair = two && me.seat.hands.length === 1 && bjValue(h.cards[0]) === bjValue(h.cards[1]);
      rows = [[{ a: 'hit', label: 'Hit', kind: 'go' }, { a: 'stand', label: 'Stand' }, { a: 'double', label: 'Double', on: two && cash }, { a: 'split', label: 'Split', on: pair && cash }]];
      status = 'Your turn';
    } else {
      rows = [[{ a: 'quit', label: 'Leave seat' }]];
      status = v.phase === 'play' ? (v.seats[v.turn?.[0]]?.name || '') + ' to play' : '';
    }
    return { info, msg: this.msg || status, rows, hint: 'Shoe ' + v.shoe };
  }

  /** The bet or turn clock, from 1 to 0 on the server's time, or null while nothing is timed. */
  timer() {
    const v = this.t;
    if (!v || !(v.phase === 'bet' || (v.phase === 'play' && !this.queue.length))) return null;
    return Math.max(0, Math.min(1, (v.until - now()) / v.span));
  }

  act(a, d) {
    const me = this.me;
    if (a === 'add') {
      this.bet += Number(d.v);
      this.fest.tone('triangle', 1500, 1300, 0.04, 0.03);
      return this.sync();
    }
    if (a === 'clear' && !me?.seat.bet) {
      this.bet = 0;
      return this.sync();
    }
    if (a === 'deal') {
      if (this.spendable < 0) {
        this.msg = ERR.funds;
        return this.sync();
      }
      return this.ask('bet', this.bet);
    }
    if (['sit', 'quit', 'clear', 'hit', 'stand', 'double', 'split'].includes(a)) this.ask(a);
  }

  ask(kind, ...args) {
    this.msg = '';
    if (!this.table?.ask(kind, ...args)) this.msg = ERR.offline;
    this.sync();
  }

  on(m) {
    const [kind] = m;
    if (kind === 't') this.take(m[2]);
    else if (kind === 'no') this.msg = ERR[m[3]] || 'The dealer refused that.';
    else if (kind === 'shuffle') {
      this.msg = 'Shuffle';
      this.fest.say(this.b.npc, 'Shuffle. Fresh four-deck shoe.');
    } else if (kind === 'down') {
      this.msg = ERR.offline;
      this.land();
    }
    this.sync();
  }

  /** A new view of the table: queues the cards it added, in the order the server dealt them. */
  take(v) {
    const old = this.t;
    this.t = v;
    if (old?.phase !== v.phase) this.msg = this.msg === 'Shuffle' ? this.msg : '';
    if (v.phase === 'bet' || v.phase === 'idle') {
      this.known = {};
      this.vis = {};
      this.queue = [];
      this.land();
      return;
    }
    const count = { d: v.hole ? 2 : v.dealer.length };
    v.seats.forEach((s, i) => s?.hands.forEach((h, j) => (count[i + ':' + j] = h.cards.length)));
    if (!old || old.id !== v.id || old.n !== v.n) {
      this.known = { ...count };
      this.vis = { ...count };
      this.queue = [];
      this.done = v.n;
      return;
    }
    const push = (k) => {
      this.queue.push(k);
      this.known[k] = (this.known[k] || 0) + 1;
    };
    if (old.phase === 'bet') {
      this.known = {};
      for (let k = 0; k < 2; k++) {
        v.seats.forEach((s, i) => s?.hands.length && push(i + ':0'));
        push('d');
      }
      if (this.me?.seat.hands.length && !this.gate.on) this.gate.open(HOLD, true);
    }
    v.seats.forEach((s, i) => {
      if (s?.hands.length !== 2 || this.known[i + ':1'] != null) return;
      this.known[i + ':0'] = this.known[i + ':1'] = this.vis[i + ':1'] = 1;
      this.vis[i + ':0'] = Math.min(this.vis[i + ':0'] || 0, 1);
    });
    for (const k of Object.keys(count).sort((x, y) => (x === 'd') - (y === 'd') || x.localeCompare(y))) while ((this.known[k] || 0) < count[k]) push(k);
  }

  /** The cards and the dealer's draw are all on the felt: shows the result and lets the wallet catch up. */
  settled() {
    const v = this.t, seat = v.seats.find((s) => s?.me);
    this.done = v.n;
    const d = bjTotal(v.dealer).total, bj = v.dealer.length === 2 && d === 21;
    const dealer = bj ? 'Dealer has blackjack.' : d > 21 ? 'Dealer busts with ' + d + '.' : 'Dealer stands on ' + d + '.';
    this.land();
    if (!seat?.hands.length) {
      this.msg = dealer;
      return;
    }
    const bet = seat.hands.reduce((a, h) => a + h.bet, 0), pay = seat.pay || 0;
    this.msg = dealer + ' ' + (pay > bet ? 'You win ' + money(pay - bet) + '.' : pay === bet ? 'Your bet comes back.' : 'You lose ' + money(bet - pay) + '.');
    stat('blackjack.hand');
    if (pay > bet) stat('blackjack.win');
    this.fest.say(this.b.npc, pay > bet ? ['Nicely played.', 'Winner winner.', 'The shoe likes you tonight.'][v.n % 3] : pay === bet ? 'Push.' : ['House takes this one.', 'Tough beat.', 'Next one is yours.'][d % 3]);
    this.fest.tone('sine', pay > bet ? 660 : 330, pay > bet ? 990 : 260, 0.25, 0.05);
  }

  land() {
    this.gate.settle();
  }

  sync() {
    const v = this.t, stacks = [];
    this.dealer.set(v ? this.dealerShown() : [], v?.hole ? 1 : 99);
    this.rows.forEach((rows, i) => {
      const s = v?.seats[i], n = s?.hands.length || 0;
      rows.forEach((row, j) => {
        const off = SEAT_S[i] + (j - (n - 1) / 2) * 0.17;
        row.place(row.meshes.map((_, k) => [this.fest.at(this.b, off - 0.04 + k * 0.032, 0.14 - k * 0.022, 1.033 + k * 0.0006), this.b.f.h]));
        row.set(j < n ? this.shown(i, j) : []);
      });
      const bet = n ? s.hands.reduce((a, h) => a + h.bet, 0) : s?.me && v.phase === 'bet' && !s.bet ? this.bet : s?.bet || 0;
      if (bet) stacks.push({ p: padAt(this.pad, SEAT_U[i], SPOT), v: bet });
    });
    this.chips.set(stacks);
    const me = this.me, turn = v?.phase === 'play' ? v.turn?.[0] : null;
    this.ring.visible = !!me;
    if (me) this.ring.position.copy(padAt(this.pad, SEAT_U[me.i], SPOT, 0.002));
    this.turnRing.visible = turn != null;
    if (turn != null) this.turnRing.position.copy(padAt(this.pad, SEAT_U[turn], SPOT, 0.002));
    this.fest.refresh(this);
  }

  tick(dt) {
    const active = this.fest.active === this.b, net = this.fest.ctx.net;
    if ((active || this.fest.dist(this.b) < WATCH) && !this.table) this.table = join(net?.room, 'bj', net?.selfId, (m) => this.on(m));
    else if (!active && this.fest.dist(this.b) >= WATCH && this.table) {
      this.table.leave();
      this.table = this.t = null;
      this.queue = [];
      this.land();
      this.sync();
    }
    if (this.was && !active && this.me) this.table?.ask('quit');
    this.was = active;
    if (!this.t || (this.wait -= dt) > 0) return;
    if (this.queue.length) {
      const k = this.queue.shift();
      this.vis[k] = (this.vis[k] || 0) + 1;
      this.wait = PACE;
      this.fest.tone('triangle', 900, 700, 0.05, 0.04);
      this.sync();
    } else if (this.t.phase === 'done' && this.done !== this.t.n) {
      this.settled();
      this.sync();
    }
  }
}
