import * as THREE from 'three';
import { WHEEL, colorOf } from './rules.js';
import { ROULETTE } from './house.js';
import { ChipStacks, feltPad, padAt } from './kit.js';
import { balance, play, money } from '../../economy/wallet.js';
import { canvasTex } from '../kit/clubkit.js';
import { paintMaterial } from '../../render/paint.js';
import { stat } from '../../core/stats.js';

const { min: MIN, spot: SPOT, table: TABLE } = ROULETTE;
const SPIN = 5.2, WAIT = 0.55, TAU = Math.PI * 2, STEP = TAU / 37;
const RED = '#c8102e', BLACK = '#1d2026', GREEN = '#1f7a4a';
const fill = (n) => (n === 0 ? GREEN : colorOf(n) === 'red' ? RED : BLACK);
const OUTSIDE = [['low', '1–18'], ['even', 'EVEN'], ['red', ''], ['black', ''], ['odd', 'ODD'], ['high', '19–36']];
const COLS = 14, ROWS = 5;
const CELLS = [{ bet: 'n0', text: '0', x: 0, y: 0, w: 1, h: 3, n: 0 }];
for (let r = 0; r < 3; r++) {
  for (let c = 0; c < 12; c++) CELLS.push({ bet: 'n' + (c * 3 + 3 - r), text: String(c * 3 + 3 - r), x: 1 + c, y: r, w: 1, h: 1, n: c * 3 + 3 - r });
  CELLS.push({ bet: 'c' + (3 - r), text: '2:1', x: 13, y: r, w: 1, h: 1 });
}
['1st 12', '2nd 12', '3rd 12'].forEach((text, k) => CELLS.push({ bet: 'd' + (k + 1), text, x: 1 + k * 4, y: 3, w: 4, h: 1 }));
OUTSIDE.forEach(([bet, text], k) => CELLS.push({ bet, text, x: 1 + k * 2, y: 4, w: 2, h: 1 }));
const uvOf = (c) => [c.x / COLS, 1 - (c.y + c.h) / ROWS, (c.x + c.w) / COLS, 1 - c.y / ROWS];

export class Roulette {
  constructor(fest, b) {
    this.fest = fest;
    this.b = b;
    this.rules = 'Single-zero European wheel · chips ' + money(MIN) + '–' + money(SPOT) + ' a spot, ' + money(TABLE) + ' a spin · straight 35:1, dozens and columns 2:1, evens 1:1';
    this.chip = 100;
    this.bets = {};
    this.last = {};
    this.history = [];
    this.spin = null;
    this.msg = 'Place bets, then spin';
    this.hint = 'Click or tap the felt to place chips';
    this.cam = { at: [0.3, 0.22, 1.03], eye: [0.3, 1.35, 2.4] };
    this.build();
    this.layout();
  }

  layout() {
    const { fest, b } = this;
    const W = 1140, H = 456, cw = W / COLS, ch = H / ROWS;
    this.pad = feltPad(fest.props, fest, b, 0.63, 0, 1.9, 0.76, canvasTex(W, H, (g) => {
      g.fillStyle = '#1f6b45';
      g.fillRect(0, 0, W, H);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      for (const c of CELLS) {
        const x = c.x * cw, y = c.y * ch, w = c.w * cw, h = c.h * ch;
        if (c.n === 0) { g.fillStyle = GREEN; g.fillRect(x, y, w, h); }
        g.strokeStyle = '#f2d27a';
        g.lineWidth = 3;
        g.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3);
        if (c.n > 0) {
          g.fillStyle = fill(c.n);
          g.beginPath();
          g.ellipse(x + w / 2, y + h / 2, w * 0.36, h * 0.38, 0, 0, Math.PI * 2);
          g.fill();
        }
        if (c.bet === 'red' || c.bet === 'black') {
          g.fillStyle = c.bet === 'red' ? RED : BLACK;
          g.beginPath();
          g.moveTo(x + w / 2, y + h * 0.18); g.lineTo(x + w * 0.75, y + h / 2); g.lineTo(x + w / 2, y + h * 0.82); g.lineTo(x + w * 0.25, y + h / 2);
          g.closePath();
          g.fill();
          g.strokeStyle = '#f2d27a';
          g.lineWidth = 2;
          g.stroke();
          continue;
        }
        g.fillStyle = '#fbf7ee';
        g.font = (c.n != null ? '800 40px' : '700 30px') + ' Georgia, serif';
        g.fillText(c.text, x + w / 2, y + h / 2 + 2);
      }
    }));
    this.pads = [this.pad];
    this.chips = new ChipStacks(fest.props, 120);
    this.dolly = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.024, 0.05, 10), this.mats[2]);
    this.dolly.visible = false;
    fest.props.add(this.dolly);
  }

  centre(bet) {
    const [u0, v0, u1, v1] = uvOf(CELLS.find((c) => c.bet === bet));
    return padAt(this.pad, (u0 + u1) / 2, (v0 + v1) / 2);
  }

  pick(u, v) {
    if (this.spin) return null;
    const x = u * COLS, y = (1 - v) * ROWS;
    const c = CELLS.find((c) => x >= c.x && x < c.x + c.w && y >= c.y && y < c.y + c.h);
    return c && { a: 'bet', d: { b: c.bet }, rect: uvOf(c) };
  }

  sync() {
    this.chips.set(Object.entries(this.bets).map(([bet, v]) => ({ p: this.centre(bet), v })));
    this.dolly.visible = this.result != null && !this.spin;
    if (this.dolly.visible) this.dolly.position.copy(this.centre('n' + this.result)).y += 0.025;
    this.fest.refresh(this);
  }

  get prompt() {
    return 'Play roulette · ' + money(MIN) + '–' + money(SPOT) + ' a spot';
  }

  build() {
    const { fest, b } = this;
    const tex = canvasTex(512, 512, (g, w) => {
      const c = w / 2;
      g.fillStyle = '#5a3a22';
      g.fillRect(0, 0, w, w);
      WHEEL.forEach((n, i) => {
        const a0 = i * STEP - STEP / 2 - Math.PI / 2, a1 = a0 + STEP;
        g.beginPath();
        g.moveTo(c, c);
        g.arc(c, c, c * 0.96, a0, a1);
        g.closePath();
        g.fillStyle = fill(n);
        g.fill();
        g.strokeStyle = '#d9b44a';
        g.lineWidth = 2;
        g.stroke();
        g.save();
        g.translate(c, c);
        g.rotate(a0 + STEP / 2 + Math.PI / 2);
        g.fillStyle = '#fbf7ee';
        g.font = '700 22px system-ui, sans-serif';
        g.textAlign = 'center';
        g.fillText(String(n), 0, -c * 0.82);
        g.restore();
      });
      g.beginPath();
      g.arc(c, c, c * 0.62, 0, TAU);
      g.fillStyle = '#7a5230';
      g.fill();
      g.beginPath();
      g.arc(c, c, c * 0.2, 0, TAU);
      g.fillStyle = '#d9b44a';
      g.fill();
    });
    this.mats = [paintMaterial(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5 })), paintMaterial(new THREE.MeshStandardMaterial({ color: '#4a2f1c', roughness: 0.7 })), paintMaterial(new THREE.MeshStandardMaterial({ color: '#f5f2ea', roughness: 0.25 }))];
    const R = 0.36, base = fest.at(b, -0.85, 0, 1.03);
    this.bowl = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.07, R + 0.1, 0.12, 32, 1, true), this.mats[1]);
    this.bowl.position.copy(base).y += 0.06;
    this.wheel = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 0.04, 37), [this.mats[1], this.mats[0], this.mats[1]]);
    this.wheel.position.copy(base).y += 0.04;
    this.spindle = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.12, 8), this.mats[1]);
    this.spindle.position.set(0, 0.07, 0);
    this.wheel.add(this.spindle);
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 8), this.mats[2]);
    this.base = base;
    this.R = R;
    for (const m of [this.bowl, this.wheel, this.ball]) { m.castShadow = true; fest.props.add(m); }
    this.angle = 0;
    this.ballAt = { a: 0, r: R * 0.83, y: 0.08 };
    this.place();
  }

  place() {
    this.wheel.rotation.y = this.angle;
    const { a, r, y } = this.ballAt;
    this.ball.position.set(this.base.x + Math.sin(a) * r, this.base.y + y, this.base.z + Math.cos(a) * r);
  }

  pocketAngle(n) {
    return this.angle + Math.PI / 2 - WHEEL.indexOf(n) * STEP;
  }

  get staked() {
    return Object.values(this.bets).reduce((a, v) => a + v, 0);
  }

  view() {
    const s = this.staked;
    const live = this.spin ? 'No more bets…' : this.result != null ? '<i class="' + colorOf(this.result) + '">' + this.result + '</i>' + (this.result ? (colorOf(this.result) === 'red' ? 'Red' : 'Black') + ' · ' + (this.result % 2 ? 'Odd' : 'Even') : 'Zero') : 'Place your bets';
    return {
      info: [['Last spins', '<span class="tr-hist">' + (this.history.map((n) => '<i class="' + colorOf(n) + '">' + n + '</i>').join('') || '–') + '</span>'], ['On the felt', money(s)]],
      live, msg: this.msg, hint: this.hint,
      rows: [[...[50, 100, 500].map((v) => ({ a: 'chip', kind: 'chip', v, sel: v === this.chip })), { a: 'spin', label: 'Spin', kind: 'go', on: !this.spin && s >= MIN && s <= balance() }, { a: 'clear', label: 'Clear', on: !this.spin && s > 0 }, { a: 'rebet', label: 'Rebet', on: !this.spin && !s && Object.keys(this.last).length > 0 }]],
    };
  }

  act(a, d) {
    if (this.spin) return;
    if (a === 'chip') this.chip = Number(d.v);
    else if (a === 'clear') this.bets = {};
    else if (a === 'rebet') {
      const t = Object.values(this.last).reduce((x, v) => x + v, 0);
      if (t <= balance()) this.bets = { ...this.last };
      else this.msg = 'Not enough on your card to rebet ' + money(t) + '.';
    } else if (a === 'bet') {
      const v = Math.min(this.chip, SPOT - (this.bets[d.b] || 0), TABLE - this.staked);
      if (v <= 0) this.msg = 'Table limit: ' + money(SPOT) + ' a spot, ' + money(TABLE) + ' a spin.';
      else if (this.staked + v > balance()) this.msg = 'Not enough on your UBCcard for another chip.';
      else {
        this.bets[d.b] = (this.bets[d.b] || 0) + v;
        this.result = null;
        this.msg = 'Bets: ' + Object.keys(this.bets).length + ' spot' + (Object.keys(this.bets).length > 1 ? 's' : '') + '.';
        this.fest.tone('triangle', 1500, 1300, 0.04, 0.03);
      }
    } else if (a === 'spin') this.go();
    this.sync();
  }

  go() {
    const s = this.staked;
    if (s < MIN || s > balance()) {
      this.msg = 'Not enough on your UBCcard for ' + money(s) + '.';
      return;
    }
    this.last = { ...this.bets };
    const spin = (this.spin = { t: 0, n: null, shift: 0, e1: 1, w: 1.6 + Math.random() });
    this.result = null;
    this.msg = 'The ball is rolling…';
    this.fest.say(this.b.npc, 'No more bets!');
    this.fest.noise(SPIN * 0.8, 'bandpass', 2400, 900, 0.03, 2, 0, this.base);
    play({ t: 'roulette', bets: this.bets }).then((r) => {
      if (this.spin !== spin) return;
      if (!r.ok) {
        this.spin = null;
        this.msg = r.err === 'funds' ? 'Not enough on your UBCcard for ' + money(s) + '.' : r.err === 'offline' || r.err === 'busy' ? "Can't reach the dealer. Your bets are still yours." : 'The dealer refused those bets.';
        this.sync();
        return;
      }
      const i = WHEEL.indexOf(r.out.n);
      spin.n = r.out.n;
      spin.pay = r.out.pay;
      spin.e1 = (1 - Math.min(1, spin.t / SPIN)) ** 2;
      spin.shift = i ? i * STEP - TAU : 0;
    });
  }

  land() {
    const { n, pay } = this.spin;
    this.spin = null;
    this.result = n;
    const s = this.staked;
    this.paid = { ...this.bets };
    this.history = [n, ...this.history].slice(0, 9);
    const name = n + (n ? ' ' + (colorOf(n) === 'red' ? 'red' : 'black') : '');
    this.msg = n + ' ' + (n ? colorOf(n) : 'green') + '. ' + (pay ? 'You win ' + money(pay) + ' back on ' + money(s) + '.' : 'No winners on your spots.');
    stat('roulette.hand');
    if (pay > s) stat('roulette.win');
    this.fest.say(this.b.npc, name + (pay > s ? '! Winner on the layout.' : n === 0 ? '. Zero, house collects.' : '.'));
    this.fest.tone('sine', pay > s ? 660 : 400, pay > s ? 990 : 320, 0.3, 0.05);
    this.bets = {};
    this.sync();
  }

  tick(dt) {
    this.angle = (this.angle + dt * (this.spin ? 1.6 * Math.max(0.25, 1 - this.spin.t / SPIN) : 0.25)) % TAU;
    const s = this.spin;
    if (!s) {
      if (this.result != null) this.ballAt.a = this.pocketAngle(this.result);
      this.place();
      return;
    }
    if (s.n != null || s.t < SPIN * WAIT) s.t += dt;
    const k = Math.min(1, s.t / SPIN), e = (1 - k) ** 2;
    this.ballAt.a = this.pocketAngle(s.n ?? 0) - e * TAU * (4 + s.w) + (s.shift * e) / s.e1;
    const drop = Math.max(0, (k - 0.62) / 0.38);
    this.ballAt.r = this.R * (1.12 - 0.29 * Math.min(1, drop * 1.4));
    this.ballAt.y = 0.09 + (drop > 0 && drop < 0.8 ? Math.abs(Math.sin(drop * 14)) * 0.03 * (1 - drop) : 0);
    this.place();
    if (s.t >= SPIN) this.land();
  }

  live(root) {
    if (!this.spin) return;
    const el = root.querySelector('.tr-live');
    const i = Math.round(((((this.angle + Math.PI / 2 - this.ballAt.a) % TAU) + TAU) % TAU) / STEP) % 37;
    if (el) el.innerHTML = '<i class="' + colorOf(WHEEL[i]) + '">' + WHEEL[i] + '</i>No more bets…';
  }
}
