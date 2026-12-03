// Liar's dice at the festival: a view over the table the room's Casino DO runs (server/liars.js, the engine in
// liarsdice.js). The server holds the dice, so this shows its state: your own dice in front of your seat, a cup over
// everyone else's, every cup lifted at a call with the matching dice raised, and sends sitting, bids, calls and leaving.
import * as THREE from 'three';
import { legalBid, minCount, diceIn, DICE } from './liarsdice.js';
import { esc, FACES, DIE_UP, ChipStacks, Plaque, dieMaterials, lit } from './kit.js';
import { icon } from '../../ui/kit/icons.js';
import { paintMaterial } from '../../render/paint.js';
import { LIARS, spendable } from './house.js';
import { balance, money } from '../../economy/wallet.js';
import { join, now, online } from '../../net/casino.js';
import { stat } from '../../core/stats.js';

const WATCH = 30, DIE = 0.05, Y = new THREE.Vector3(0, 1, 0);
const face = (f) => FACES[f - 1];
const WORDS = ['ones', 'twos', 'threes', 'fours', 'fives', 'sixes'];
const bid = (q, f) => q + icon('x', 'sm') + icon('dice-' + f, 'sm');
const ERRS = { funds: 'Not enough on your UBCcard.', full: 'The table is full.', seated: 'You already have a seat.', running: 'A game is on. Sit for the next one.', bad_amount: 'Stakes start at ' + money(LIARS.min) + '.', turn: 'Not your turn.', illegal: "You can't bid that.", offline: "Can't reach the dealer.", busy: "Can't reach the dealer." };

/** The engine's view of the table, for legalBid() and minCount(). */
const fromView = (d) => ({ bid: d.bid, seats: d.s.map((s) => s && { n: s.n, out: !!s.o }) });

export class Liars {
  constructor(fest, b) {
    this.fest = fest;
    this.b = b;
    this.rules = 'Ones are wild · last with dice takes the pot';
    this.table = null;
    this.d = null;
    this.who = new Set();
    this.buy = 1000;
    this.q = 1;
    this.f = 2;
    this.pending = 0;
    this.leaving = 0;
    this.msg = '';
    this.shown = '';
    this.seatsAt = b.seats;
    this.mats = dieMaterials();
    const cupMat = lit(paintMaterial(new THREE.MeshStandardMaterial({ color: '#6b3a22', roughness: 0.6 })), 0, 0.5);
    this.materials = [...this.mats, cupMat];
    const die = new THREE.BoxGeometry(DIE, DIE, DIE), cup = new THREE.CylinderGeometry(0.07, 0.085, 0.13, 16);
    this.dice = this.seatsAt.map(() => Array.from({ length: DICE }, () => {
      const m = new THREE.Mesh(die, this.mats);
      m.visible = false;
      m.castShadow = true;
      fest.props.add(m);
      return m;
    }));
    this.cups = this.seatsAt.map(() => {
      const m = new THREE.Mesh(cup, cupMat);
      m.visible = false;
      m.castShadow = true;
      fest.props.add(m);
      return m;
    });
    this.plaques = this.seatsAt.map((s) => new Plaque(fest.props, this.ring(s.a, 1.1, 1.1, 0.3)));
    this.chips = new ChipStacks(fest.props, 120);
    this.q4 = new THREE.Quaternion();
    this.viewA = 0;
  }

  get mine() {
    const d = this.d;
    return d && d.me >= 0 && d.s[d.me] ? { i: d.me, s: d.s[d.me] } : null;
  }

  get myTurn() {
    const d = this.d, m = this.mine;
    return !!(m && d.ph === 'bid' && d.tu === m.i);
  }

  get prompt() {
    return this.mine ? "Back to your seat at liar's dice" : "Play liar's dice";
  }

  company() {
    return this.who;
  }

  opened() {
    this.msg = '';
  }

  on(m) {
    const [kind] = m;
    if (kind === 't') this.state(m[2]);
    else if (kind === 'who') this.who = new Set(m[2]);
    else if (kind === 'ok' && m[2] === this.pending) {
      this.pending = 0;
      this.msg = '';
    } else if (kind === 'no') {
      if (m[2] === this.pending) this.pending = 0;
      this.msg = m[3] === 'stake' ? 'This table plays for ' + money(this.d?.stake || 0) + '.' : ERRS[m[3]] || 'The dealer refused that.';
    } else if (kind === 'paid') this.msg = (this.d?.ph === 'done' ? 'You win ' : 'Back to your UBCcard: ') + money(m[2]) + '.';
    else if (kind === 'down') this.pending = 0;
    this.sync();
  }

  state(d) {
    if (!d || !Array.isArray(d.s)) return;
    const was = this.d, key = d.g + ':' + d.r + ':' + d.ph;
    this.d = d;
    if (d.pot) this.lastPot = d.pot;
    if (this.myTurn && (was?.tu !== d.tu || was?.r !== d.r || was?.ph !== 'bid')) {
      const t = fromView(d), b = d.bid;
      this.f = !b ? 2 : b.f < 6 ? b.f + 1 : 2;
      this.q = minCount(t, this.f) || minCount(t, 6);
      this.msg = '';
    }
    if (key === this.shown) return;
    this.shown = key;
    if (d.ph === 'reveal' && d.last) {
      const L = d.last;
      this.fest.say(this.b.npc, L.count >= L.bid.q ? 'The bid stands!' : 'Liar!', 3000);
      this.fest.tone('sine', 520, L.loser === d.me ? 330 : 780, 0.25, 0.04);
    } else if (d.ph === 'done' && this.mine && was) {
      stat('liars.game');
      if (d.w === d.me) stat('liars.win');
      this.fest.tone('sine', 660, d.w === d.me ? 990 : 440, 0.3, 0.05);
    }
  }

  ring(a, r, y = 0.8, side = 0) {
    return this.fest.at(this.b, Math.sin(a) * r + Math.cos(a) * side, Math.cos(a) * r - Math.sin(a) * side, y);
  }

  get angle() {
    const m = this.mine;
    return m ? this.seatsAt[m.i].a : this.viewA;
  }

  sync() {
    const d = this.d, h = this.b.f.h, lifted = d && (d.ph === 'reveal' || d.ph === 'done') && d.last;
    this.seatsAt.forEach((seat, i) => {
      const x = d?.s[i], shown = lifted ? d.last.dice[i] : i === d?.me ? x?.d : null;
      const cupOn = !!(x && (shown || (d.ph === 'bid' && x.n > 0)));
      this.cups[i].visible = cupOn;
      if (cupOn) this.cups[i].position.copy(shown ? this.ring(seat.a, 0.88, 0.865, 0.24) : this.ring(seat.a, 0.72, 0.865));
      this.dice[i].forEach((m, k) => {
        m.visible = !!shown && k < shown.length;
        if (!m.visible) return;
        const v = shown[k], hit = lifted && (v === 1 || v === d.last.bid.f);
        m.position.copy(this.ring(seat.a, 0.72, 0.8 + DIE / 2 + (hit ? 0.015 : 0), (k - (shown.length - 1) / 2) * 0.065));
        const [ax, an] = DIE_UP[v];
        m.quaternion.setFromAxisAngle(Y, h + seat.a + (k % 2 ? 0.12 : -0.08)).multiply(this.q4.setFromAxisAngle(ax, an));
        m.scale.setScalar(hit ? 1.15 : 1);
      });
      this.plaques[i].set(x && i !== d.me ? this.seatInfo(d, i) : null);
    });
    const pot = d?.pot || 0;
    this.chips.set(pot ? [{ p: this.ring(this.angle, 0.2, 0.8, 0.2), v: pot }] : []);
    this.fest.refresh(this);
  }

  seatInfo(d, i) {
    const s = d.s[i], idle = d.ph === 'idle';
    const status = s.g ? 'away' : s.o ? 'out' : d.tu === i ? 'to bid' : d.bid?.by === i && d.ph === 'bid' ? d.bid.q + ' ' + WORDS[d.bid.f - 1] : '';
    return { name: s.nm, stack: 'ready', pips: idle ? null : [s.n, DICE], note: status, on: d.tu === i, out: !!s.o || !!s.g, won: d.ph === 'done' && d.w === i };
  }

  focus(P) {
    if (!this.mine) {
      const [x, t] = this.b.f.local(P);
      this.viewA = Math.atan2(x, t);
    }
    const a = this.angle;
    return { eye: this.ring(a, 1.6, 1.95), at: this.ring(a, -0.2, 0.8) };
  }

  /** The stake this table plays for, or the one being put together for an empty table. */
  get stake() {
    return this.d?.stake || this.buy;
  }

  get spendable() {
    return spendable(balance(), this.mine ? [] : [this.stake]);
  }

  view() {
    const d = this.d, m = this.mine, info = [['Pot', money(d?.pot || 0)]], rows = [];
    const playing = d && (d.ph === 'bid' || d.ph === 'reveal');
    if (d?.bid && d.ph === 'bid') info.push(['Bid', bid(d.bid.q, d.bid.f)]);
    if (playing) info.push(['Dice in play', String(diceIn(fromView(d)))]);
    if (this.myTurn) {
      const t = fromView(d);
      rows.push([{ step: 'q', label: 'Count', v: this.q, show: String(this.q), lo: this.q > minCount(t, this.f), hi: this.q < diceIn(t) },
        ...[2, 3, 4, 5, 6].map((f) => ({ a: 'f' + f, label: face(f), k: 'chip' + f, sel: f === this.f, on: minCount(t, f) > 0 }))]);
      rows.push([{ a: 'bid', label: 'Bid ' + bid(this.q, this.f), kind: 'go', on: legalBid(t, this.q, this.f) }, { a: 'liar', label: 'Liar!', on: !!d.bid }]);
    } else if (!m && (!d || d.ph === 'idle')) {
      const up = online(), full = d && d.s.every(Boolean);
      if (d?.stake) rows.push([{ a: 'sit', label: this.pending ? 'Sitting…' : 'Sit · ' + money(d.stake), kind: 'go', on: up && !this.pending && !full && this.spendable >= 0 }]);
      else {
        info.push(['Stake', money(this.buy), this.spendable < 0 ? 'lose' : '']);
        rows.push([{ kind: 'tray', a: 'buy', max: this.spendable }, { a: 'sit', label: this.pending ? 'Sitting…' : 'Sit down', kind: 'go', on: up && !this.pending && this.buy >= LIARS.min && this.spendable >= 0 }, { a: 'buy0', label: 'Clear', on: !this.pending && this.buy > 0 }]);
      }
    }
    if (m && d.ph !== 'done') rows.push([{ a: 'leave', label: d.ph === 'idle' ? 'Stand up' : 'Leave game' }]);
    const mineUp = m?.s.d;
    return { info, live: mineUp ? mineUp.map((v) => '<span>' + face(v) + '</span>').join('') : null, msg: this.status(d, m), rows, rules: m ? '' : this.rules };
  }

  status(d, m) {
    if (!online() && this.table) return "Can't reach the dealer.";
    if (this.msg) return this.msg;
    if (!d) return '';
    const name = (i) => (i === d.me ? 'You' : esc(d.s[i]?.nm || 'Seat ' + (i + 1)));
    if (d.ph === 'idle') {
      const n = d.s.filter(Boolean).length;
      return !n ? 'Set a stake and sit to open the table' : n < 2 ? 'Waiting for another player.' : 'Starting soon.';
    }
    if (d.ph === 'reveal' && d.last) {
      const L = d.last;
      return name(L.bid.by) + ' bid ' + bid(L.bid.q, L.bid.f) + '. There ' + (L.count === 1 ? 'is ' : 'are ') + L.count + '. ' + name(L.loser) + (L.loser === d.me ? ' lose' : ' loses') + ' a die.';
    }
    if (d.ph === 'done') return d.w >= 0 ? name(d.w) + (d.w === d.me ? ' take' : ' takes') + ' the pot of ' + money(this.lastPot || 0) + '.' : '';
    if (this.myTurn) return d.bid ? 'Your turn: raise the bid or call liar.' : 'Your turn: open the bidding.';
    return name(d.tu) + ' to bid';
  }

  /** My turn clock, from 1 to 0 on the server's time, or null when it isn't my turn. */
  timer() {
    const d = this.d;
    if (!this.myTurn) return null;
    return d.dl ? Math.max(0, Math.min(1, (d.dl - now()) / d.tl)) : 0;
  }

  act(a, v) {
    const d = this.d, m = this.mine;
    this.msg = '';
    if (a === 'buy' || a === 'buy0') this.buy = a === 'buy' ? this.buy + Number(v.v) : 0;
    else if (a === 'sit') {
      if (this.spendable < 0) this.msg = ERRS.funds;
      else if (!m && !this.pending && this.stake >= LIARS.min) {
        this.pending = this.table?.ask('sit', this.stake) || 0;
        if (!this.pending) this.msg = ERRS.offline;
      }
    } else if (a === 'leave') {
      if (m) this.table?.ask('leave');
    } else if (this.myTurn) {
      const t = fromView(d);
      if (a === 'q-' || a === 'q+') this.q = Math.max(minCount(t, this.f) || 1, Math.min(diceIn(t), this.q + (a === 'q+' ? 1 : -1)));
      else if (/^f[2-6]$/.test(a)) {
        this.f = Number(a[1]);
        if (!legalBid(t, this.q, this.f)) this.q = minCount(t, this.f) || this.q;
      } else if (a === 'bid' && legalBid(t, this.q, this.f)) {
        this.table?.ask('bid', d.g, d.r, this.q, this.f);
        this.fest.tone('triangle', 1300, 1200, 0.05, 0.03);
      } else if (a === 'liar' && d.bid) {
        this.table?.ask('liar', d.g, d.r);
        this.fest.say(this.b.npc, 'Liar!', 2000);
      }
    }
    this.fest.refresh(this);
  }

  tick() {
    const net = this.fest.ctx.net, here = this.fest.active === this.b, dist = this.fest.dist(this.b);
    const watch = here || !!this.mine || dist < WATCH;
    if (watch && !this.table) this.table = join(net?.room, this.b.id, net?.selfId, (m) => this.on(m));
    else if (!watch && this.table) {
      this.table.leave();
      this.table = null;
      this.d = null;
      this.who.clear();
      this.sync();
    }
    this.table?.at(here || !!this.mine);
    if (!this.mine) this.leaving = 0;
    else if (dist > 60 && !this.leaving) this.leaving = this.table?.ask('leave') || 0;
  }
}
