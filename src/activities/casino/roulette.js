import * as THREE from 'three';
import { WHEEL, colorOf, ROULETTE_BETS, rouletteReturn, rouletteWins, rand } from './rules.js';
import { btn, chips } from './kit.js';
import { balance, spend, earn, money } from '../../economy/wallet.js';
import { canvasTex } from '../kit/clubkit.js';
import { paintMaterial } from '../../render/paint.js';

const MIN = 50, SPOT = 1000, TABLE = 4000, SPIN = 5.2, TAU = Math.PI * 2, STEP = TAU / 37;
const RED = '#c8102e', BLACK = '#1d2026', GREEN = '#1f7a4a';
const fill = (n) => (n === 0 ? GREEN : colorOf(n) === 'red' ? RED : BLACK);

export class Roulette {
  constructor(fest, b) {
    this.fest = fest;
    this.b = b;
    this.title = 'Roulette';
    this.rules = 'Single-zero European wheel · chips ' + money(MIN) + '–' + money(SPOT) + ' a spot, ' + money(TABLE) + ' a spin · straight 35:1, dozens and columns 2:1, evens 1:1';
    this.chip = 100;
    this.bets = {};
    this.last = {};
    this.history = [];
    this.spin = null;
    this.msg = 'Pick a chip, click the layout, then spin.';
    this.build();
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
    for (const m of [this.bowl, this.wheel, this.ball]) { m.castShadow = true; fest.scene.add(m); }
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

  cell(bet, text, cls = '') {
    const v = this.bets[bet], win = this.result != null && !this.spin && rouletteWins(bet, this.result) && this.paid?.[bet];
    return '<button type="button" class="rb ' + cls + (win ? ' win' : '') + '" data-a="bet" data-b="' + bet + '"' + (this.spin ? ' disabled' : '') + '>' + text + (v ? '<i>' + money(v).replace('.00', '') + '</i>' : '') + '</button>';
  }

  render() {
    let grid = this.cell('n0', '0', 'zero');
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 12; col++) {
        const n = col * 3 + (3 - row);
        grid += this.cell('n' + n, n, colorOf(n));
      }
      grid += this.cell('c' + (3 - row), '2:1', 'col');
    }
    const out = ['d1', 'd2', 'd3'].map((k) => this.cell(k, ROULETTE_BETS[k][0], 'doz')).join('') + ['low', 'even', 'red', 'black', 'odd', 'high'].map((k) => this.cell(k, k === 'red' ? '<s class="dot red"></s>' : k === 'black' ? '<s class="dot black"></s>' : ROULETTE_BETS[k][0], 'out')).join('');
    const hist = this.history.map((n) => '<i class="' + colorOf(n) + '">' + n + '</i>').join('');
    const s = this.staked;
    return '<div class="rl-top"><div class="rl-live fc-live">' + (this.spin ? 'No more bets…' : this.result != null ? '<i class="' + colorOf(this.result) + '">' + this.result + '</i>' + (this.result ? (colorOf(this.result) === 'red' ? 'Red' : 'Black') + ' · ' + (this.result % 2 ? 'Odd' : 'Even') : 'Zero') : 'Place your bets') + '</div><div class="rl-hist">' + hist + '</div></div>'
      + '<div class="rl-board">' + grid + '</div><div class="rl-out">' + out + '</div>'
      + '<div class="fc-msg">' + this.msg + '</div>'
      + '<div class="fc-ctl">' + chips(this.chip) + '<span class="fc-stake">On the table <b>' + money(s) + '</b></span></div>'
      + '<div class="ui-btns">' + btn('spin', 'Spin', !this.spin && s >= MIN && s <= balance(), 'primary') + btn('clear', 'Clear', !this.spin && s > 0) + btn('rebet', 'Rebet', !this.spin && !s && Object.keys(this.last).length > 0) + '</div>';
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
    this.fest.refresh(this);
  }

  go() {
    const s = this.staked;
    if (s < MIN || !spend(s)) {
      this.msg = 'Not enough on your UBCcard for ' + money(s) + '.';
      return;
    }
    const n = WHEEL[rand(37)];
    this.last = { ...this.bets };
    this.spin = { t: 0, n, a0: this.ballAt.a, w: 1.6 + rand(100) / 100 };
    this.result = null;
    this.msg = 'The ball is rolling…';
    this.fest.say(this.b.npc, 'No more bets!');
    this.fest.noise(SPIN * 0.8, 'bandpass', 2400, 900, 0.03, 2, 0, this.base);
  }

  land() {
    const { n } = this.spin;
    this.spin = null;
    this.result = n;
    const pay = rouletteReturn(this.bets, n), s = this.staked;
    this.paid = { ...this.bets };
    this.history = [n, ...this.history].slice(0, 9);
    const name = n + (n ? ' ' + (colorOf(n) === 'red' ? 'red' : 'black') : '');
    this.msg = n + ' ' + (n ? colorOf(n) : 'green') + '. ' + (pay ? 'You win ' + money(pay) + ' back on ' + money(s) + '.' : 'No winners on your spots.');
    if (pay) earn(pay / 100, 'roulette');
    this.fest.say(this.b.npc, name + (pay > s ? '! Winner on the layout.' : n === 0 ? '. Zero, house collects.' : '.'));
    this.fest.tone('sine', pay > s ? 660 : 400, pay > s ? 990 : 320, 0.3, 0.05);
    this.bets = {};
    this.fest.refresh(this);
  }

  tick(dt) {
    this.angle = (this.angle + dt * (this.spin ? 1.6 * Math.max(0.25, 1 - this.spin.t / SPIN) : 0.25)) % TAU;
    const s = this.spin;
    if (!s) {
      if (this.result != null) this.ballAt.a = this.pocketAngle(this.result);
      this.place();
      return;
    }
    s.t += dt;
    const k = Math.min(1, s.t / SPIN), e = (1 - k) ** 2;
    this.ballAt.a = this.pocketAngle(s.n) - e * TAU * (4 + s.w);
    const drop = Math.max(0, (k - 0.62) / 0.38);
    this.ballAt.r = this.R * (1.12 - 0.29 * Math.min(1, drop * 1.4));
    this.ballAt.y = 0.09 + (drop > 0 && drop < 0.8 ? Math.abs(Math.sin(drop * 14)) * 0.03 * (1 - drop) : 0);
    this.place();
    if (s.t >= SPIN) this.land();
  }

  live(root) {
    if (!this.spin) return;
    const el = root.querySelector('.fc-live');
    const i = Math.round(((((this.angle + Math.PI / 2 - this.ballAt.a) % TAU) + TAU) % TAU) / STEP) % 37;
    if (el) el.innerHTML = '<i class="' + colorOf(WHEEL[i]) + '">' + WHEEL[i] + '</i>No more bets…';
  }
}
