// Texas Hold'em at the festival: a view over the table the room's Casino DO deals (server/poker.js). The server
// holds the seats, the deck and the betting; this shows its state, sends the player's buy-in, moves and leaving,
// and animates. Your hole cards are held up in front of your camera, the others' are backs at their seats, and
// hands that reach a showdown flip onto the felt.
import * as THREE from 'three';
import { table, legal, best, SEATS } from './holdem.js';
import { step, esc, CardRow, ChipStacks, cardMaterial, heldCardMaterial, lit, CARD_W, CARD_H } from './kit.js';
import { canvasTex } from '../kit/clubkit.js';
import { paintMaterial } from '../../render/paint.js';
import { POKER, spendable } from './house.js';
import { balance, money, holdWallet } from '../../economy/wallet.js';
import { join, now, online } from '../../net/casino.js';
import { stat } from '../../core/stats.js';

const { sb: SB, bb: BB, buyMin: BUY_MIN } = POKER, WATCH = 30, AWARD = 1.4, FLIP = 0.3;
const HELD = new THREE.PlaneGeometry(CARD_W, CARD_H), HELD_W = CARD_W * 0.9, HELD_H = CARD_H * 0.55;
const ERRS = { funds: 'Not enough on your UBCcard.', full: 'The table is full.', seated: 'You already have a seat.', bad_amount: 'Buy in from ' + money(BUY_MIN) + '.', turn: 'Not your turn.', illegal: "You can't do that now.", offline: "Can't reach the dealer.", busy: "Can't reach the dealer." };

/** The engine's table rebuilt from a view, for legal(). */
function fromView(d) {
  const t = table(SB, BB);
  Object.assign(t, { hand: d.n, phase: d.ph, board: d.b, button: d.bt, turn: d.tu, bet: d.bet, min: d.min });
  t.seats = d.s.map((s) => s && { stack: s.st, bet: s.bt, total: s.tt, cards: s.in ? [-1, -1] : [], folded: !!s.f, allin: !!s.a, acted: !!s.ac });
  return t;
}

/** What each seat won on a finished hand, from its pots. */
function winnings(d) {
  const won = Array(SEATS).fill(0);
  for (const p of d.r?.pots || []) {
    const share = Math.floor(p.amount / p.winners.length);
    p.winners.forEach((i, k) => { won[i] += share + (k < p.amount - share * p.winners.length ? 1 : 0); });
  }
  return won;
}

export class Poker {
  constructor(fest, b) {
    this.fest = fest;
    this.b = b;
    this.rules = 'Blinds ' + money(SB) + '/' + money(BB) + ' · buy in from ' + money(BUY_MIN);
    this.table = null;
    this.d = null;
    this.who = new Set();
    this.buy = 1000;
    this.raiseTo = 0;
    this.pending = 0;
    this.leaving = 0;
    this.msg = '';
    this.award = null;
    this.release = null;
    this.shownAt = -1;
    this.seatsAt = b.seats;
    this.board = new CardRow(fest.props, [0, 1, 2, 3, 4].map(() => [new THREE.Vector3(), 0]));
    for (const m of this.board.meshes) m.scale.setScalar(1.35);
    this.faceUp = this.seatsAt.map(() => new CardRow(fest.props, [0, 1].map(() => [new THREE.Vector3(), 0])));
    this.flips = this.seatsAt.map(() => 0);
    this.held = this.seatsAt.map(() => {
      const g = new THREE.Group();
      g.visible = false;
      [-1, 1].forEach((k) => {
        const m = new THREE.Mesh(HELD, cardMaterial(null));
        m.position.set(k * CARD_W * 0.32, 0, k * 0.002);
        m.renderOrder = 10 + k;
        m.rotation.z = -k * 0.12;
        g.add(m);
      });
      fest.props.add(g);
      return g;
    });
    this.chips = new ChipStacks(fest.props, 220);
    const dmat = lit(paintMaterial(new THREE.MeshStandardMaterial({ roughness: 0.4, map: canvasTex(64, 64, (g, w) => {
      g.fillStyle = '#fbf8f1';
      g.fillRect(0, 0, w, w);
      g.fillStyle = '#1a2a44';
      g.font = '900 34px system-ui, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('D', w / 2, w / 2 + 2);
    }) })), 0.3, 0.7);
    this.materials = [dmat];
    this.button = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.012, 18), dmat);
    this.button.visible = false;
    fest.props.add(this.button);
    this.plaques = this.seatsAt.map((s) => {
      const cv = document.createElement('canvas');
      cv.width = 256;
      cv.height = 96;
      const map = new THREE.CanvasTexture(cv);
      map.colorSpace = THREE.SRGBColorSpace;
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthWrite: false }));
      sp.scale.set(0.36, 0.135, 1);
      sp.position.copy(this.ring(s.a, 1.12, 1.02));
      sp.visible = false;
      fest.props.add(sp);
      return { sp, cv, key: '' };
    });
    this.viewA = 0;
    this.cam = new THREE.Vector3();
  }

  get mine() {
    const d = this.d;
    return d && d.me >= 0 && d.s[d.me] ? { i: d.me, s: d.s[d.me] } : null;
  }

  get prompt() {
    return this.mine ? 'Open your seat at the poker table' : "Join the Texas Hold'em table · blinds " + money(SB) + '/' + money(BB);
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
      this.msg = ERRS[m[3]] || 'The dealer refused that.';
    } else if (kind === 'paid') this.msg = 'Cashed out ' + money(m[2]) + '.';
    else if (kind === 'down') {
      this.pending = 0;
      this.landed();
    }
    this.sync();
  }

  state(d) {
    if (!d || !Array.isArray(d.s) || d.s.length !== SEATS) return;
    if (d.n !== this.d?.n) {
      this.flips.fill(0);
      this.award = null;
    }
    this.d = d;
    const m = this.mine, L = this.legal();
    if (L?.raise && (this.raiseTo < L.minTo || this.raiseTo > L.maxTo)) this.raiseTo = L.minTo;
    if (d.ph === 'done' && d.r && this.shownAt !== d.n) {
      this.shownAt = d.n;
      const won = winnings(d), w = d.r.pots[0]?.winners[0];
      if (m?.s.in) {
        stat('holdem.hand');
        if (won[m.i]) stat('holdem.win');
        this.release?.();
        this.release = holdWallet();
      }
      this.award = { t: 0, won };
      if (d.s[w]) this.fest.say(this.b.npc, d.s[w].nm + ' wins ' + money(won[w]) + (d.r.pots[0].hand ? ' with ' + d.r.pots[0].hand.toLowerCase() : '') + '.', 4000);
      this.fest.tone('sine', 660, 990, 0.25, 0.04);
    }
  }

  /** The pot-award animation landed: the wallet may show what the hand settled. */
  landed() {
    this.release?.();
    this.release = null;
  }

  sync() {
    const d = this.d, live = d && d.ph !== 'idle';
    this.board.set(live ? d.b : []);
    this.seatsAt.forEach((s, i) => {
      const x = d?.s[i];
      const shown = live && x?.c && (x.f ? false : d.ph === 'done' && d.r?.show);
      this.faceUp[i].set(shown ? x.c : []);
      this.held[i].visible = !!(live && x?.in && !x.f && !shown && d.ph !== 'done');
      const mats = i === d?.me && x?.c ? x.c.map(cardMaterial) : [cardMaterial(null), cardMaterial(null)];
      this.held[i].children.forEach((c, k) => { c.material = mats[k]; });
      this.plaque(this.plaques[i], x && i !== d.me ? this.seatInfo(d, i) : null);
    });
    this.lay();
    this.fest.refresh(this);
  }

  ring(a, r, y = 0.802, side = 0) {
    return this.fest.at(this.b, Math.sin(a) * r + Math.cos(a) * side, Math.cos(a) * r - Math.sin(a) * side, y);
  }

  /** The angle the player looks at the table from: their seat, or where they stand. */
  get angle() {
    const m = this.mine;
    return m ? this.seatsAt[m.i].a : this.viewA;
  }

  lay() {
    const d = this.d, live = d && d.ph !== 'idle', a = this.angle, h = this.b.f.h;
    this.board.place([0, 1, 2, 3, 4].map((i) => [this.ring(a, 0.12, 0.803, (i - 2) * 0.165), h + a]));
    this.seatsAt.forEach((seat, i) => {
      this.faceUp[i].place([-1, 1].map((k) => [this.ring(seat.a, 0.78, 0.804, k * 0.065), h + seat.a]));
      const g = this.held[i];
      g.scale.setScalar(1);
      g.position.copy(this.ring(seat.a, 1.08, 1.0));
      g.lookAt(this.ring(seat.a, 0, 1.25));
    });
    const stacks = [], aw = this.award && this.award.t < AWARD ? this.award : null, k = aw ? Math.min(1, aw.t / AWARD) : 1;
    let pot = 0;
    this.seatsAt.forEach((seat, i) => {
      const x = d?.s[i];
      if (!x) return;
      stacks.push({ p: this.ring(seat.a, 1.0, 0.8, 0.13), v: x.st - (aw ? aw.won[i] : 0) });
      if (live && x.bt) stacks.push({ p: this.ring(seat.a, 0.6, 0.8), v: x.bt });
      pot += (x.tt || 0) - (live ? x.bt || 0 : 0);
    });
    const potAt = this.ring(a, 0.36, 0.8, 0.3);
    if (aw) aw.won.forEach((v, i) => { if (v) stacks.push({ p: potAt.clone().lerp(this.ring(this.seatsAt[i].a, 1.0, 0.8, 0.13), k * k * (3 - 2 * k)), v }); });
    else if (live && pot > 0) stacks.push({ p: potAt, v: pot });
    this.chips.set(stacks);
    this.button.visible = !!live && d.s[d.bt] != null;
    if (this.button.visible) this.button.position.copy(this.ring(this.seatsAt[d.bt].a, 0.9, 0.806, -0.17));
    this.holdUp();
  }

  /** Your hole cards, held up in the lower right in front of the camera while the table view is up: scaled to fit
   * narrow screens and kept above the rail. */
  holdUp() {
    const m = this.mine, g = m && this.held[m.i], cam = this.fest.ctx.camera;
    if (!g) return;
    const up = !!(g.visible && cam && this.fest.active === this.b && this.fest.view.k > 0.6), c = m.s.c;
    if (c) g.children.forEach((x, k) => { x.material = up ? heldCardMaterial(c[k]) : cardMaterial(c[k]); });
    if (!up) {
      if (this.up) {
        this.up = false;
        this.lay();
      }
      return;
    }
    this.up = true;
    const d = 0.65, w = Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2) * d, hw = w * cam.aspect;
    const rail = -1 + (2 * Math.min(this.fest.railH, innerHeight * 0.6)) / innerHeight;
    const s = Math.min(1, (0.46 * hw) / HELD_W, (0.32 * w) / HELD_H);
    g.scale.setScalar(s);
    cam.updateMatrixWorld();
    g.position.copy(this.cam.set(hw * 0.95 - HELD_W * s, Math.min(-0.1 * w, (rail + 0.05) * w + HELD_H * s), -d).applyMatrix4(cam.matrixWorld));
    g.quaternion.copy(cam.quaternion);
    g.rotateX(-0.25);
  }

  seatInfo(d, i) {
    const s = d.s[i];
    const status = s.g ? 'away' : s.f && s.in ? 'fold' : s.a ? 'all-in' : !s.in && d.ph !== 'idle' && d.ph !== 'done' ? 'next hand' : '';
    return { name: s.nm + (d.bt === i && d.ph !== 'idle' ? ' Ⓓ' : ''), stack: money(s.st), note: s.bt ? 'bet ' + money(s.bt) : status, on: d.tu === i, out: !!s.f || !!s.g, won: d.ph === 'done' && !!d.r?.pots.some((p) => p.winners.includes(i)) };
  }

  plaque(p, s) {
    p.sp.visible = !!s;
    const key = s ? JSON.stringify(s) : '';
    if (!s || key === p.key) return;
    p.key = key;
    const g = p.cv.getContext('2d'), W = p.cv.width, H = p.cv.height;
    g.clearRect(0, 0, W, H);
    g.globalAlpha = s.out ? 0.6 : 1;
    g.beginPath();
    g.roundRect(4, 4, W - 8, H - 8, 18);
    g.fillStyle = 'rgba(14, 20, 28, 0.85)';
    g.fill();
    g.lineWidth = 6;
    g.strokeStyle = s.won ? '#7fe0a6' : s.on ? '#f2d27a' : 'rgba(242, 210, 122, 0.35)';
    g.stroke();
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#fbf7ee';
    g.font = '800 34px system-ui, sans-serif';
    g.fillText(s.name, W / 2, 34, W - 28);
    const note = s.note ? ' · ' + s.note : '';
    g.font = '700 28px system-ui, sans-serif';
    const a = g.measureText(s.stack).width, b = g.measureText(note).width, x = (W - a - b) / 2;
    g.textAlign = 'left';
    g.fillText(s.stack, x, 70);
    g.fillStyle = '#f2d27a';
    g.fillText(note, x + a, 70);
    p.sp.material.map.needsUpdate = true;
  }

  focus(P) {
    if (!this.mine) {
      const [x, t] = this.b.f.local(P);
      this.viewA = Math.atan2(x, t);
    }
    const a = this.angle;
    return { eye: this.ring(a, 1.3, 2.25), at: this.ring(a, -0.05, 0.8) };
  }

  /** The wallet less the buy-in being put together, which the server takes only once it seats you. */
  get spendable() {
    return spendable(balance(), this.mine ? [] : [this.buy]);
  }

  legal() {
    const d = this.d, m = this.mine;
    if (!d || !m || d.tu !== m.i || d.ph === 'done' || d.ph === 'idle') return null;
    return legal(fromView(d), m.i);
  }

  view() {
    const d = this.d, m = this.mine;
    const pot = d ? d.s.reduce((a, s) => a + (s?.tt || 0), 0) : 0;
    const info = [['Pot', money(pot)]];
    const hand = m?.s.c;
    if (hand && d.b.length && !m.s.f) info.push(['You have', best([...hand, ...d.b]).name.toLowerCase()]);
    const L = this.legal(), rows = [];
    if (L) {
      rows.push([{ a: 'fold', label: 'Fold' }, L.check ? { a: 'check', label: 'Check', kind: 'go' } : { a: 'call', label: 'Call ' + money(L.call), kind: 'go' }]);
      if (L.raise) rows.push([{ step: 'raise', label: d.bet ? 'Raise to' : 'Bet', v: this.raiseTo, lo: this.raiseTo > L.minTo, hi: this.raiseTo < L.maxTo }, { a: 'raise', label: d.bet ? 'Raise' : 'Bet' }, { a: 'allin', label: 'All-in ' + money(L.maxTo - (m.s.bt || 0)) }]);
    } else if (!m) {
      const full = d && d.s.every(Boolean), up = online();
      info.push(['Buy in', money(this.buy), this.spendable < 0 ? 'lose' : '']);
      rows.push([{ kind: 'tray', a: 'buy', max: this.spendable }, { a: 'sit', label: this.pending ? 'Sitting…' : 'Sit down', kind: 'go', on: up && !this.pending && !full && this.buy >= BUY_MIN && this.spendable >= 0 }, { a: 'buy0', label: 'Clear', on: !this.pending && this.buy > 0 }]);
    }
    if (m) rows.push([{ a: 'leave', label: 'Cash out ' + money(m.s.st) }]);
    return { info, msg: this.status(d, m), rows, rules: m ? '' : this.rules };
  }

  status(d, m) {
    if (!online() && this.table) return "Can't reach the dealer.";
    if (d?.ph === 'done' && d.r) return this.result(d);
    if (!d || d.s.every((s) => !s)) return this.msg || 'Buy in to open the table';
    if (d.ph === 'idle') return this.msg || (d.s.filter((s) => s && s.st > 0).length < 2 ? 'Waiting for another player.' : 'Next hand is coming up.');
    const t = d.s[d.tu];
    if (m && d.tu === m.i) return 'Your turn' + (d.bet > (m.s.bt || 0) ? ': ' + money(d.bet - m.s.bt) + ' to call.' : '.');
    return this.msg || (t ? esc(t.nm) + ' to act' : 'Dealing') + ' · ' + d.ph;
  }

  result(d) {
    return d.r.pots.map((p, k) => (d.r.pots.length > 1 ? (k ? 'Side pot ' : 'Main pot ') : '') + p.winners.map((i) => esc(d.s[i]?.nm || 'Seat ' + (i + 1))).join(' and ') + (p.winners.length > 1 ? ' split ' : ' wins ') + money(p.amount) + (p.hand ? ' · ' + p.hand : '')).join('<br>');
  }

  /** My turn clock, from 1 to 0 on the server's time, or null when it isn't my turn. */
  timer() {
    const d = this.d;
    if (!this.legal()) return null;
    return d.dl ? Math.max(0, Math.min(1, (d.dl - now()) / d.tl)) : 0;
  }

  act(a, v) {
    const d = this.d, m = this.mine;
    this.msg = '';
    if (a === 'buy' || a === 'buy0') this.buy = a === 'buy' ? this.buy + Number(v.v) : 0;
    else if (a === 'raise-' || a === 'raise+') {
      const L = this.legal();
      if (L) this.raiseTo = step(this.raiseTo, a === 'raise+' ? 1 : -1, L.minTo, L.maxTo);
    } else if (a === 'sit') {
      if (this.spendable < 0) this.msg = ERRS.funds;
      else if (!m && !this.pending && this.buy >= BUY_MIN) {
        this.pending = this.table?.ask('sit', this.buy) || 0;
        if (!this.pending) this.msg = ERRS.offline;
      }
    } else if (a === 'leave') {
      if (m) this.table?.ask('leave');
    } else if (['fold', 'check', 'call', 'raise', 'allin'].includes(a) && this.legal()) {
      const L = this.legal();
      const [move, to] = a === 'allin' ? (L.raise ? ['raise', L.maxTo] : ['call', 0]) : [a, a === 'raise' ? this.raiseTo : 0];
      this.table?.ask('act', d.n, move, to);
      this.fest.tone('triangle', a === 'fold' ? 500 : 1300, a === 'fold' ? 400 : 1200, 0.05, 0.03);
    }
    this.fest.refresh(this);
  }

  tick(dt) {
    const net = this.fest.ctx.net, here = this.fest.active === this.b, dist = this.fest.dist(this.b);
    const watch = here || !!this.mine || dist < WATCH;
    if (watch && !this.table) this.table = join(net?.room, this.b.id, net?.selfId, (m) => this.on(m));
    else if (!watch && this.table) {
      this.table.leave();
      this.table = null;
      this.d = null;
      this.who.clear();
      this.landed();
      this.sync();
    }
    this.table?.at(here || !!this.mine);
    if (!this.mine) this.leaving = 0;
    else if (dist > 60 && !this.leaving) this.leaving = this.table?.ask('leave') || 0;
    if (this.award && this.award.t < AWARD) {
      this.award.t += dt;
      if (this.award.t >= AWARD) this.landed();
      this.lay();
    }
    this.faceUp.forEach((row, i) => {
      if (!row.meshes[0].visible || this.flips[i] >= FLIP) return;
      this.flips[i] = Math.min(FLIP, this.flips[i] + dt);
      for (const c of row.meshes) c.scale.x = Math.max(0.02, this.flips[i] / FLIP);
    });
    this.holdUp();
  }
}
