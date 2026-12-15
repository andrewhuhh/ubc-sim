import * as THREE from 'three';
import { WHEEL, colorOf } from './rules.js';
import { ROULETTE } from './house.js';
import { ChipStacks, feltPad, padAt, lit, FELT_ART } from './kit.js';
import { money } from '../../economy/wallet.js';
import { SharedRound } from './round.js';
import { canvasTex } from '../kit/clubkit.js';
import { paintMaterial } from '../../render/paint.js';
import { stat } from '../../core/stats.js';

const { min: MIN } = ROULETTE;
const SPIN = 5.2, WAIT = 0.55, LATE = 8, TAU = Math.PI * 2, STEP = TAU / 37;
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
const SPOTS = Array.from({ length: ROWS }, (_, y) => CELLS.filter((c) => c.y === y).map(({ bet, text }) => ({
  label: bet.startsWith('c') ? 'Column ' + bet[1] : text || (bet === 'red' ? 'Red' : 'Black'), d: { b: bet },
})));

export class Roulette {
  constructor(fest, b) {
    this.fest = fest;
    this.b = b;
    this.rules = 'Single zero · a spin every 30 s · straight 35:1, dozens and columns 2:1, evens 1:1';
    this.chip = 100;
    this.round = new SharedRound(this, 'rl', { reveal: ROULETTE.reveal });
    this.spin = null;
    this.msg = this.note = '';
    this.hint = 'Tap the felt to bet';
    this.spots = SPOTS;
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
    }, FELT_ART));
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
    if (this.round.phase !== 'bet') return null;
    const x = u * COLS, y = (1 - v) * ROWS;
    const c = CELLS.find((c) => x >= c.x && x < c.x + c.w && y >= c.y && y < c.y + c.h);
    return c && { a: 'bet', d: { b: c.bet }, rect: uvOf(c) };
  }

  sync() {
    this.chips.set(this.round.stacks.flatMap(([bets, mine], k) => Object.entries(bets).map(([bet, v]) => {
      const p = this.centre(bet);
      if (!mine) p.x += ((k % 3) - 1) * 0.03, p.z += 0.02;
      return { p, v };
    })));
    this.dolly.visible = this.result != null && !this.spin;
    if (this.dolly.visible) this.dolly.position.copy(this.centre('n' + this.result)).y += 0.025;
    this.fest.refresh(this);
  }

  get prompt() {
    return 'Play roulette';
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
    }, FELT_ART);
    this.mats = [lit(paintMaterial(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5 })), 0, 0.75), lit(paintMaterial(new THREE.MeshStandardMaterial({ color: '#4a2f1c', roughness: 0.7 })), 0, 0.45), lit(paintMaterial(new THREE.MeshStandardMaterial({ color: '#f5f2ea', roughness: 0.25 })), 0, 0.8)];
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
    return this.round.staked;
  }

  get spendable() {
    return this.round.spendable;
  }

  opened() {
    this.msg = this.note = '';
  }

  changed() {
    this.sync();
  }

  phased() {
    this.note = '';
    this.sync();
  }

  refused(err) {
    this.note = err === 'funds' ? 'Not enough on your UBCcard.' : err === 'closed' ? 'No more bets.' : err === 'min' ? 'Table minimum ' + money(MIN) + '.' : err === 'offline' || err === 'busy' ? "Can't reach the dealer." : 'The dealer refused that bet.';
  }

  view() {
    const s = this.staked, ph = this.round.phase, open = ph === 'bet' && this.round.online;
    const live = this.spin ? 'No more bets…' : this.result != null ? '<i class="' + colorOf(this.result) + '">' + this.result + '</i>' + (this.result ? (colorOf(this.result) === 'red' ? 'Red' : 'Black') + ' · ' + (this.result % 2 ? 'Odd' : 'Even') : 'Zero') : open ? 'Place your bets' : 'No more bets';
    const players = this.round.felt.filter((f) => !f[2]).length;
    return {
      info: [['Last spins', '<span class="tr-hist">' + (this.round.hist.map((o) => '<i class="' + colorOf(o.n) + '">' + o.n + '</i>').join('') || '–') + '</span>'], ['On the felt', money(s)], ...(players ? [['Players', String(players + (s ? 1 : 0))]] : [])],
      live, msg: (open && this.note) || this.msg || (this.round.online ? '' : "Can't reach the dealer."), hint: open ? this.hint : '',
      rows: [[{ kind: 'tray', a: 'chip', sel: this.chip, max: open ? this.spendable : 0 }, { a: 'clear', label: 'Clear', on: open && s > 0 }, { a: 'rebet', label: 'Rebet', on: open && !s && Object.keys(this.round.last).length > 0 }]],
    };
  }

  act(a, d) {
    if (a === 'chip') this.chip = Number(d.v);
    else if (a === 'clear') this.round.clear();
    else if (a === 'rebet') {
      const t = Object.values(this.round.last).reduce((x, v) => x + v, 0);
      if (t <= this.spendable) this.round.rebet();
      else this.note = 'Not enough on your UBCcard to rebet ' + money(t) + '.';
    } else if (a === 'bet') {
      if (this.chip > this.spendable) this.note = 'Not enough on your UBCcard for another chip.';
      else if (this.round.bet(d.b, this.chip)) {
        this.note = '';
        this.result = null;
        this.msg = '';
        this.fest.tone('triangle', 1500, 1300, 0.04, 0.03);
      } else this.refused(this.round.online ? 'closed' : 'offline');
    }
    this.sync();
  }

  /** No more bets: the ball goes round until the dealer's draw arrives. */
  go() {
    this.spin = { t: 0, n: null, shift: 0, e1: 1, w: 1.6 + Math.random(), r: this.round.r, wait: 0 };
    this.result = null;
    this.msg = this.note = '';
    if (this.fest.active === this.b) this.fest.say(this.b.npc, 'No more bets!');
    this.fest.noise(SPIN * 0.8, 'bandpass', 2400, 900, 0.03, 2, 0, this.base);
  }

  drawn(out, mine) {
    if (!this.spin || this.spin.r !== this.round.r) this.go();
    const spin = this.spin, i = WHEEL.indexOf(out.n);
    spin.n = out.n;
    spin.mine = mine;
    spin.e1 = (1 - Math.min(1, spin.t / SPIN)) ** 2;
    spin.shift = i ? i * STEP - TAU : 0;
  }

  land() {
    const { n, mine } = this.spin;
    this.spin = null;
    this.result = n;
    const { stake: s, pay } = mine;
    this.round.landed();
    const name = n + (n ? ' ' + (colorOf(n) === 'red' ? 'red' : 'black') : '');
    this.msg = n + ' ' + (n ? colorOf(n) : 'green') + '. ' + (s ? (pay ? 'You win ' + money(pay) + ' back on ' + money(s) + '.' : 'No winners on your spots.') : '');
    if (s) {
      stat('roulette.hand');
      if (pay > s) stat('roulette.win');
    }
    if (this.fest.active === this.b) this.fest.say(this.b.npc, name + (pay > s ? '! Winner on the layout.' : n === 0 ? '. Zero, house collects.' : '.'));
    if (s) this.fest.tone('sine', pay > s ? 660 : 400, pay > s ? 990 : 320, 0.3, 0.05);
    this.sync();
  }

  tick(dt) {
    if (this.spin && this.spin.r !== this.round.round) {
      if (this.spin.n != null) this.land();
      else {
        this.spin = null;
        this.round.landed();
      }
    }
    this.round.tick(this.fest.dist(this.b), this.fest.active === this.b);
    if (!this.spin && this.round.phase !== 'bet' && this.round.table && !this.round.out) this.go();
    if (this.spin && this.spin.n == null && (this.spin.wait += dt) > LATE) {
      this.spin = null;
      this.round.landed();
      this.msg = "Can't reach the dealer.";
      this.sync();
    }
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

  timer() {
    return this.round.left;
  }

  waiting() {
    return this.round.phase !== 'bet';
  }

  live(root) {
    if (!this.spin) return;
    const el = root.querySelector('.tr-live');
    const i = Math.round(((((this.angle + Math.PI / 2 - this.ballAt.a) % TAU) + TAU) % TAU) / STEP) % 37;
    if (el) el.innerHTML = '<i class="' + colorOf(WHEEL[i]) + '">' + WHEEL[i] + '</i>No more bets…';
  }
}
