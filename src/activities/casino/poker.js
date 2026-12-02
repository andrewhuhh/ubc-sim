import * as THREE from 'three';
import { table, sit, deal, act, legal, fold, botMove, potTotal, best, SEATS } from './holdem.js';
import { rand } from './rules.js';
import { step, esc, CardRow, ChipStacks } from './kit.js';
import { canvasTex } from '../kit/clubkit.js';
import { paintMaterial } from '../../render/paint.js';
import { POKER } from './house.js';
import { balance, chips, money } from '../../economy/wallet.js';
import { stat } from '../../core/stats.js';

const { sb: SB, bb: BB, buyMin: BUY_MIN } = POKER, TURN = 25000, PAUSE = 4500, KEY = 'ubcsim.pokerseat';
const BOTS = ['Bea', 'Raj', 'Theo', 'Mei', 'Kofi', 'Ines'];
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
const save = (v) => { try { v ? localStorage.setItem(KEY, JSON.stringify(v)) : localStorage.removeItem(KEY); } catch {} };

export function fromPub(p) {
  const t = table(SB, BB);
  Object.assign(t, { hand: p.n, phase: p.ph, board: p.b.slice(), button: p.bt, turn: p.tu, bet: p.bet, min: p.min, result: p.r, blinds: p.bl });
  t.seats = p.s.map((s) => s && { id: s.id, name: s.nm, bot: !!s.bot, stack: s.st, start: s.st, bet: s.bt, total: s.tt, cards: s.in ? s.c || [-1, -1] : [], folded: !!s.f, allin: !!s.a, acted: !!s.ac, show: !!s.c, gone: !!s.g });
  return t;
}

function toPub(t, host, dl, out) {
  return {
    h: host, n: t.hand, ph: t.phase, b: t.board, bt: t.button, tu: t.turn, bet: t.bet, min: t.min, bl: t.blinds, r: t.result, dl, o: out, l: t.last,
    s: t.seats.map((s) => s && { id: s.id, nm: s.name, bot: s.bot ? 1 : 0, st: s.stack, bt: s.bet, tt: s.total, f: s.folded ? 1 : 0, a: s.allin ? 1 : 0, ac: s.acted ? 1 : 0, in: s.cards.length === 2 ? 1 : 0, c: s.show ? s.cards : undefined, g: s.gone ? 1 : 0 }),
  };
}

export class Poker {
  constructor(fest, b) {
    this.fest = fest;
    this.b = b;
    this.rules = 'Up to 6 players · blinds ' + money(SB) + '/' + money(BB) + ' · buy in from ' + money(BUY_MIN) + ', no maximum';
    this.net = fest.ctx.net;
    this.host = null;
    this.pub = null;
    this.t = null;
    this.hole = null;
    this.buy = 1000;
    this.raiseTo = 0;
    this.pending = null;
    this.out = {};
    this.wait = 0;
    this.botAt = 0;
    this.msg = '';
    this.seatsAt = b.seats;
    this.board = new CardRow(fest.props, [0, 1, 2, 3, 4].map((i) => [fest.at(b, (i - 2) * 0.13, 0.05, 0.802), b.f.h]));
    this.holes = this.seatsAt.map((s) => new CardRow(fest.props, [-1, 1].map((k) => [s.card.clone().addScaledVector(s.side, k * 0.065), s.yaw])));
    this.chips = new ChipStacks(fest.props, 220);
    const dmat = paintMaterial(new THREE.MeshStandardMaterial({ roughness: 0.4, map: canvasTex(64, 64, (g, w) => {
      g.fillStyle = '#fbf8f1';
      g.fillRect(0, 0, w, w);
      g.fillStyle = '#1a2a44';
      g.font = '900 34px system-ui, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('D', w / 2, w / 2 + 2);
    }) }));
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
      sp.position.copy(this.ring(s.a, 1.12, 0.9));
      sp.visible = false;
      fest.props.add(sp);
      return { sp, cv, key: '' };
    });
    this.viewA = 0;
    const rec = load();
    if (rec?.stack > 0) {
      chips('out', typeof rec.tb === 'string' ? rec.tb : this.tb, rec.stack);
      setTimeout(() => fest.ctx.toast?.('Cashed out ' + money(rec.stack) + ' from poker', 2400), 1500);
    }
    save(null);
    const net = this.net;
    if (!net) return;
    net.on('pkask', (d, id) => this.asked(id));
    net.on('pkstate', (d, id) => this.state(d, id));
    net.on('pkhole', (d, id) => { if (id === this.host && Array.isArray(d?.c) && d.c.length === 2) { this.hole = { n: d.n, c: d.c.map(Number) }; this.sync(); } });
    net.on('pksit', (d, id, peer) => this.amHost && this.seat(id, peer?.name || d?.nm, Math.round(Number(d?.buy))));
    net.on('pkno', (d, id) => { if (id === this.host) this.refund(String(d?.why || 'The table is full.')); });
    net.on('pkact', (d, id) => { if (this.amHost && d?.n === this.t.hand) this.apply(this.t.seats.findIndex((s) => s?.id === id), String(d.a), Number(d.to)); });
    net.on('pkleave', (d, id) => this.amHost && this.remove(id));
    net.on('pkbots', (d, id) => this.amHost && this.t.seats.some((s) => s?.id === id) && this.bots());
    net.on('leave', (peer) => this.gone(peer.id));
    net.on('join', (peer) => { if (this.amHost) this.send(peer.id); });
    net.send('pkask', 1);
  }

  get tb() {
    return (this.net?.room || 'solo') + '/' + this.b.id;
  }

  get me() {
    return this.net?.selfId || 'me';
  }

  get amHost() {
    return !!this.t && this.host === this.me;
  }

  alive(id) {
    return id === this.me || !!this.net?.peers.has(id);
  }

  get mine() {
    const i = this.pub ? this.pub.s.findIndex((s) => s?.id === this.me) : -1;
    return i < 0 ? null : { i, s: this.pub.s[i] };
  }

  get humans() {
    return (this.pub?.s || []).filter((s) => s && !s.bot && !s.g);
  }

  opened() {
    this.net?.send('pkask', 1);
  }

  get prompt() {
    return this.mine ? 'Open your seat at the poker table' : 'Join the Texas Hold\'em table · blinds ' + money(SB) + '/' + money(BB);
  }

  asked(id) {
    if (!this.amHost) return;
    this.send(id);
    const s = this.t.seats.find((x) => x?.id === id);
    if (s?.cards.length === 2) this.net.send('pkhole', { n: this.t.hand, c: s.cards }, id);
  }

  send(to) {
    this.net?.send('pkstate', this.pub, to);
  }

  publish(out = {}) {
    const t = this.t;
    const cur = t.seats[t.turn];
    this.pub = toPub(t, this.me, cur && !cur.bot ? Math.max(0, this.deadline - performance.now()) : 0, Object.keys(out).length ? out : undefined);
    this.pub.at = performance.now();
    this.send();
    this.local(this.pub);
  }

  state(d, from) {
    if (!d || !Array.isArray(d.s) || d.s.length !== SEATS) return;
    const ok = from === this.host || !this.host || !this.alive(this.host) || (d.h === from && from < this.host);
    if (!ok) {
      if (this.amHost && d.h === from && from > this.me) this.send(from);
      return;
    }
    if (this.amHost && from !== this.me) this.yieldTable();
    this.host = d.h;
    d.at = performance.now();
    if (d.h === this.me && !this.t) {
      this.t = fromPub(d);
      this.t.phase = 'done';
      this.wait = 1.5;
      this.publish();
      return;
    }
    this.local(d);
  }

  local(d) {
    this.pub = d;
    const m = this.mine, rec = load();
    if (m) {
      save({ stack: m.s.st, tb: this.tb });
      if (this.pending) { this.pending = null; this.msg = 'You sat down with ' + money(m.s.st) + '.'; }
    } else if (rec) {
      const amt = d.o?.[this.me] ?? rec.stack;
      save(null);
      if (amt > 0) chips('out', rec.tb || this.tb, amt);
      this.msg = amt > 0 ? 'You left the table with ' + money(amt) + '.' : 'You are out of chips. Buy in again any time.';
      this.hole = null;
    }
    if (this.hole && this.hole.n !== d.n) this.hole = null;
    const L = this.legal();
    if (L?.raise && (this.raiseTo < L.minTo || this.raiseTo > L.maxTo)) this.raiseTo = L.minTo;
    if (d.ph === 'done' && d.r && this.lastShown !== d.n) {
      this.lastShown = d.n;
      const p = d.r.pots[0], w = d.s[p.winners[0]];
      if (m) stat('holdem.hand');
      if (m && d.r.pots.some((x) => x.winners.includes(m.i))) stat('holdem.win');
      this.fest.say(this.b.npc, w ? w.nm + ' wins ' + money(d.r.pots.reduce((a, x) => a + (x.winners.includes(p.winners[0]) ? Math.floor(x.amount / x.winners.length) : 0), 0)) + (p.hand ? ' with ' + p.hand.toLowerCase() : '') + '.' : 'Pot shipped.', 4000);
      this.fest.tone('sine', 660, 990, 0.25, 0.04);
    }
    this.sync();
  }

  sync() {
    const d = this.pub;
    this.board.set(d?.ph && d.ph !== 'idle' ? d.b : []);
    this.seatsAt.forEach((s, i) => {
      const x = d?.s[i];
      s.npc.shown = !!x?.bot;
      if (x?.bot) s.npc.name = x.nm;
      const inHand = x && x.in && !x.f && d.ph !== 'idle';
      this.holes[i].set(inHand ? (x.c || (x.id === this.me && this.hole ? this.hole.c : [null, null])) : []);
      this.plaque(this.plaques[i], x && x.id !== this.me ? this.seatInfo(d, i) : null);
    });
    this.lay();
    this.fest.refresh(this);
  }

  ring(a, r, y = 0.802, side = 0) {
    return this.fest.at(this.b, Math.sin(a) * r + Math.cos(a) * side, Math.cos(a) * r - Math.sin(a) * side, y);
  }

  lay() {
    const d = this.pub, live = d && d.ph !== 'idle';
    const m = this.mine, a = m ? this.seatsAt[m.i].a : this.viewA;
    this.board.place([0, 1, 2, 3, 4].map((i) => [this.ring(a, 0.08, 0.803, (i - 2) * 0.13), this.b.f.h + a]));
    const stacks = [];
    let pot = 0;
    this.seatsAt.forEach((seat, i) => {
      const x = d?.s[i];
      if (!x) return;
      stacks.push({ p: this.ring(seat.a, 1.02, 0.8, 0.12), v: x.st });
      if (live && x.bt) stacks.push({ p: this.ring(seat.a, 0.62, 0.8), v: x.bt });
      pot += (x.tt || 0) - (live ? x.bt || 0 : 0);
    });
    if (live && pot > 0) stacks.push({ p: this.ring(a, 0.32, 0.8, 0.22), v: pot });
    this.chips.set(stacks);
    this.button.visible = !!live && d.s[d.bt] != null;
    if (this.button.visible) this.button.position.copy(this.ring(this.seatsAt[d.bt].a, 0.92, 0.806, -0.16));
  }

  seatInfo(d, i) {
    const s = d.s[i];
    const status = s.g ? 'left' : s.f && s.in ? 'fold' : s.a ? 'all-in' : !s.in && d.ph !== 'idle' && d.ph !== 'done' ? 'next hand' : '';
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
    const m = this.mine;
    if (!m) {
      const [x, t] = this.b.f.local(P);
      this.viewA = Math.atan2(x, t);
    }
    const a = m ? this.seatsAt[m.i].a : this.viewA;
    return { eye: this.ring(a, 1.55, 1.75), at: this.ring(a, 0.3, 0.8) };
  }

  legal() {
    const d = this.pub, m = this.mine;
    if (!d || !m || d.tu !== m.i) return null;
    return legal(fromPub(d), m.i);
  }

  view() {
    const d = this.pub, m = this.mine;
    const pot = d ? d.s.reduce((a, s) => a + (s?.tt || 0), 0) : 0;
    const info = [['Pot', money(pot)]];
    const hand = m && this.hole && m.s.in ? this.hole.c : null;
    if (hand && d.b.length) info.push(['You have', best([...hand, ...d.b]).name.toLowerCase()]);
    const L = this.legal(), rows = [];
    if (L) {
      rows.push([{ a: 'fold', label: 'Fold' }, L.check ? { a: 'check', label: 'Check', kind: 'go' } : { a: 'call', label: 'Call ' + money(L.call), kind: 'go' }]);
      if (L.raise) rows.push([{ step: 'raise', label: d.bet ? 'Raise to' : 'Bet', v: this.raiseTo, lo: this.raiseTo > L.minTo, hi: this.raiseTo < L.maxTo }, { a: 'raise', label: d.bet ? 'Raise' : 'Bet' }, { a: 'allin', label: 'All-in ' + money(L.maxTo - (m.s.bt || 0)) }]);
    } else if (!m) {
      const full = d && d.s.every(Boolean) && !d.s.some((s) => s.bot);
      info.push(['Buy in', money(this.buy)]);
      rows.push([{ kind: 'tray', a: 'buy', max: balance() - this.buy }, { a: 'sit', label: this.pending ? 'Sitting…' : 'Sit down', kind: 'go', on: !this.pending && !full && this.buy >= BUY_MIN && balance() >= this.buy }, { a: 'buy0', label: 'Clear', on: !this.pending && this.buy > 0 }]);
    }
    if (m) {
      const free = d.s.some((s) => !s), r = [];
      if (this.humans.length < 2 && free && d.s.filter(Boolean).length < 4) r.push({ a: 'bots', label: 'Fill seats with bots', kind: d.s.some((s) => s?.bot) ? 'wood' : 'go' });
      r.push({ a: 'leave', label: 'Cash out ' + money(m.s.st) });
      rows.push(r);
    }
    return { info, msg: this.status(d, m), timer: L ? this.timeLeft() / TURN : null, rows, rules: m ? '' : this.rules };
  }

  status(d, m) {
    if (d?.ph === 'done' && d.r) return this.result(d);
    if (!d || d.s.every((s) => !s)) return this.msg || 'Buy in to open the table';
    if (d.ph === 'idle') return (this.msg ? this.msg + ' ' : '') + (d.s.filter((s) => s && s.st > 0).length < 2 ? 'Waiting for another player.' + (m && this.humans.length < 2 ? ' Fill seats with bots to play solo.' : '') : 'Next hand is coming up.');
    const t = d.s[d.tu];
    if (m && d.tu === m.i) return 'Your turn' + (d.bet > (m.s.bt || 0) ? ': ' + money(d.bet - m.s.bt) + ' to call.' : '.');
    return (t ? esc(t.nm) + ' to act' : 'Dealing') + ' · ' + d.ph;
  }

  result(d) {
    return d.r.pots.map((p, k) => (d.r.pots.length > 1 ? (k ? 'Side pot ' : 'Main pot ') : '') + p.winners.map((i) => esc(d.s[i]?.nm || 'Seat ' + (i + 1))).join(' and ') + (p.winners.length > 1 ? ' split ' : ' wins ') + money(p.amount) + (p.hand ? ' · ' + p.hand : '')).join('<br>');
  }

  timeLeft() {
    const d = this.pub;
    return d?.dl ? Math.max(0, d.dl - (performance.now() - d.at)) : 0;
  }

  act(a, v) {
    const d = this.pub, m = this.mine;
    if (a === 'buy' || a === 'buy0') this.buy = a === 'buy' ? this.buy + Number(v.v) : 0;
    else if (a === 'raise-' || a === 'raise+') {
      const L = this.legal();
      if (L) this.raiseTo = step(this.raiseTo, a === 'raise+' ? 1 : -1, L.minTo, L.maxTo);
    } else if (a === 'sit') this.sit();
    else if (a === 'leave') this.leave();
    else if (a === 'bots') this.amHost ? this.bots() : this.net?.send('pkbots', 1, this.host);
    else if (['fold', 'check', 'call', 'raise', 'allin'].includes(a) && m && d.tu === m.i) {
      const to = a === 'allin' ? (m.s.bt || 0) + m.s.st : this.raiseTo;
      const move = a === 'allin' ? 'raise' : a;
      if (a === 'allin' && !this.legal()?.raise) this.request('call', 0);
      else this.request(move, to);
    }
    this.fest.refresh(this);
  }

  request(a, to) {
    if (this.amHost) this.apply(this.mine.i, a, to);
    else this.net?.send('pkact', { n: this.pub.n, a, to }, this.host);
  }

  sit() {
    if (this.pending || this.mine || !chips('in', this.tb, this.buy)) return;
    const name = this.fest.ctx.avatar?.look?.name || 'Player';
    this.pending = { buy: this.buy, at: performance.now() };
    this.msg = 'Buying in for ' + money(this.buy) + '…';
    if (this.host && this.host !== this.me && this.alive(this.host)) return this.net.send('pksit', { nm: name, buy: this.buy }, this.host);
    if (!this.amHost) {
      this.t = table(SB, BB);
      this.host = this.me;
    }
    this.seat(this.me, name, this.buy);
  }

  refund(why) {
    if (!this.pending) return;
    chips('out', this.tb, this.pending.buy);
    this.pending = null;
    this.msg = why;
    this.fest.refresh(this);
  }

  leave() {
    if (!this.mine) return;
    if (this.amHost) return this.remove(this.me);
    this.net?.send('pkleave', 1, this.host);
    this.leaving = performance.now();
  }

  seat(id, name, buy) {
    const t = this.t;
    if (!(Number.isSafeInteger(buy) && buy >= BUY_MIN) || t.seats.some((s) => s?.id === id)) return;
    let i = t.seats.findIndex((s) => !s);
    if (i < 0 && (t.phase === 'idle' || t.phase === 'done')) {
      i = t.seats.findIndex((s) => s?.bot);
      if (i >= 0) t.seats[i] = null;
    }
    if (i < 0) {
      if (id === this.me) this.refund('The table is full.');
      else this.net?.send('pkno', { why: 'The table is full.' }, id);
      return;
    }
    sit(t, i, { id, name: String(name || 'Player').slice(0, 18), stack: buy });
    if (t.phase === 'idle') this.wait = 1.2;
    this.publish();
  }

  bots() {
    const t = this.t;
    const want = Math.max(0, 4 - t.seats.filter(Boolean).length);
    const names = BOTS.filter((n) => !t.seats.some((s) => s?.name === n));
    for (let k = 0; k < want; k++) {
      const i = t.seats.findIndex((s) => !s);
      if (i < 0) break;
      sit(t, i, { id: 'bot-' + names[k], name: names[k], bot: true, stack: 1000 + rand(11) * 100 });
    }
    if (t.phase === 'idle') this.wait = 1.2;
    this.fest.say(this.b.npc, 'Bea, Raj and friends are always up for a hand.');
    this.publish();
  }

  remove(id, why = 'left') {
    const t = this.t, i = t.seats.findIndex((s) => s?.id === id);
    if (i < 0) return;
    const s = t.seats[i], out = { [id]: s.stack };
    if (t.phase !== 'idle' && t.phase !== 'done' && s.cards.length === 2) {
      fold(t, i);
      s.stack = 0;
      s.gone = true;
      if (t.phase === 'done') this.wait = PAUSE / 1000;
      this.dealt();
    } else t.seats[i] = null;
    if (t.seats.filter((x) => x && !x.bot && !x.gone).length === 0) return this.close(out);
    this.publish(out);
    if (id === this.me && (t.phase === 'idle' || t.phase === 'done')) this.handoff();
  }

  handoff(out) {
    const lead = this.t.seats.filter((s) => s && !s.bot && !s.gone && this.alive(s.id)).map((s) => s.id).sort()[0];
    if (!lead || lead === this.me) return false;
    this.t.phase = 'idle';
    this.publish(out);
    this.pub.h = this.host = lead;
    this.send();
    this.t = null;
    return true;
  }

  close(out) {
    this.t.seats.fill(null);
    this.t.phase = 'idle';
    this.publish(out);
  }

  yieldTable() {
    const out = {};
    for (const s of this.t.seats) if (s && !s.bot) out[s.id] = s.stack + (this.t.phase === 'done' || this.t.phase === 'idle' ? 0 : s.total);
    this.t.seats.fill(null);
    this.t.phase = 'idle';
    this.publish(out);
    this.t = null;
  }

  gone(id) {
    if (this.amHost) {
      if (this.t.seats.some((s) => s?.id === id)) this.remove(id, 'gone');
      return;
    }
    if (id !== this.host || !this.pub) return;
    const left = this.pub.s.filter((s) => s && !s.bot && !s.g && s.id !== id && this.alive(s.id)).map((s) => s.id).sort();
    this.host = left[0] || null;
    if (this.host !== this.me) {
      if (!this.host) { this.pub = null; this.sync(); }
      return;
    }
    const t = fromPub(this.pub), mid = t.phase !== 'idle' && t.phase !== 'done';
    t.seats = t.seats.map((s) => (s && s.id !== id && (s.bot || this.alive(s.id)) ? s : null));
    for (const s of t.seats) if (s) {
      if (mid && left.length > 1) s.stack += s.total;
      Object.assign(s, { bet: 0, total: 0, cards: [], folded: false, allin: false, acted: false, show: false });
    }
    Object.assign(t, { phase: 'idle', board: [], turn: -1, bet: 0, result: null });
    this.t = t;
    this.wait = 2;
    this.hole = null;
    this.msg = mid ? 'The dealer left mid-hand, so that hand was called off. You are dealing now.' : 'You are dealing now.';
    this.publish();
  }

  apply(i, a, to) {
    const t = this.t;
    if (i < 0 || !act(t, i, a, to)) return;
    this.fest.tone('triangle', a === 'fold' ? 500 : 1300, a === 'fold' ? 400 : 1200, 0.05, 0.03);
    this.dealt();
    this.publish();
  }

  dealt() {
    const t = this.t, s = t.seats[t.turn];
    this.deadline = performance.now() + TURN;
    this.botAt = s?.bot ? 0.9 + rand(9) / 10 : 0;
    if (t.phase === 'done') this.wait = PAUSE / 1000;
  }

  next() {
    const t = this.t, out = {};
    for (let i = 0; i < SEATS; i++) {
      const s = t.seats[i];
      if (!s) continue;
      if (s.gone) t.seats[i] = null;
      else if (s.stack <= 0) {
        t.seats[i] = null;
        if (!s.bot) out[s.id] = 0;
      }
    }
    if (!t.seats.some((s) => s && !s.bot)) return this.close(out);
    if (this.handoff(out)) return;
    if (deal(t)) {
      for (const s of t.seats) if (s && !s.bot && s.cards.length === 2) {
        if (s.id === this.me) this.hole = { n: t.hand, c: s.cards.slice() };
        else this.net?.send('pkhole', { n: t.hand, c: s.cards }, s.id);
      }
      this.fest.tone('triangle', 900, 700, 0.06, 0.04);
      this.dealt();
    }
    this.publish(out);
  }

  tick(dt) {
    if (this.pending && performance.now() - this.pending.at > 6000) this.refund('No answer from the dealer. Your buy-in is back on your card.');
    if (this.leaving && performance.now() - this.leaving > 5000) {
      this.leaving = 0;
      if (this.mine) this.local({ ...this.pub, s: this.pub.s.map((s) => (s?.id === this.me ? null : s)) });
    }
    if (this.mine && !this.leaving && this.fest.dist(this.b) > 60) this.leave();
    if (!this.amHost) return;
    const t = this.t;
    if (t.phase === 'idle' || t.phase === 'done') {
      if ((this.wait -= dt) <= 0) {
        this.wait = 3;
        if (t.phase === 'done' || t.seats.filter((s) => s && s.stack > 0).length >= 2) this.next();
      }
      return;
    }
    const s = t.seats[t.turn];
    if (!s) return;
    if (s.bot) {
      if ((this.botAt -= dt) > 0) return;
      const [a, to] = botMove(t, t.turn);
      return this.apply(t.turn, a, to);
    }
    if (performance.now() > this.deadline) this.apply(t.turn, legal(t, t.turn).check ? 'check' : 'fold');
  }

  live(root) {
    const bar = root.querySelector('.tr-timer > i');
    if (bar) bar.style.width = Math.round((this.timeLeft() / TURN) * 100) + '%';
  }
}
