import * as THREE from 'three';
import { chuckReturn, rand } from './rules.js';
import { btn, chips, FACES } from './kit.js';
import { balance, spend, earn, money } from '../../economy/wallet.js';
import { canvasTex } from '../kit/clubkit.js';
import { paintMaterial } from '../../render/paint.js';

const MIN = 50, SPOT = 1000, ROLL = 1.9;
const PIPS = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]] };
const ORDER = [2, 5, 1, 6, 3, 4];
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const UP = { 1: [X, 0], 6: [X, Math.PI], 2: [Z, Math.PI / 2], 5: [Z, -Math.PI / 2], 3: [X, -Math.PI / 2], 4: [X, Math.PI / 2] };

export class Dice {
  constructor(fest, b) {
    this.fest = fest;
    this.b = b;
    this.title = 'Chuck-a-luck';
    this.rules = 'Three dice · ' + money(MIN) + '–' + money(SPOT) + ' a face · one match pays 1:1, two 2:1, three 3:1';
    this.chip = 100;
    this.bets = {};
    this.last = {};
    this.dice = [1, 2, 3];
    this.roll = null;
    this.msg = 'Bet on one or more faces, then roll the three dice.';
    const mats = ORDER.map((v) => paintMaterial(new THREE.MeshStandardMaterial({ roughness: 0.45, map: canvasTex(64, 64, (g, w) => {
      g.fillStyle = '#fbf7ee';
      g.fillRect(0, 0, w, w);
      g.fillStyle = v === 1 ? '#c8102e' : '#1a2a44';
      for (const [x, y] of PIPS[v]) { g.beginPath(); g.arc(w / 2 + x * 17, w / 2 + y * 17, v === 1 ? 9 : 6.5, 0, Math.PI * 2); g.fill(); }
    }) })));
    this.materials = mats;
    const geo = new THREE.BoxGeometry(0.11, 0.11, 0.11);
    this.home = [-0.18, 0, 0.18].map((s, i) => fest.at(b, s + 0.6, (i - 1) * 0.05, 1.085));
    this.meshes = this.home.map((p) => {
      const m = new THREE.Mesh(geo, mats);
      m.position.copy(p);
      m.castShadow = true;
      fest.scene.add(m);
      return m;
    });
    this.q = new THREE.Quaternion();
    this.meshes.forEach((m, i) => this.face(m, this.dice[i], i));
  }

  get prompt() {
    return 'Play chuck-a-luck · ' + money(MIN) + '–' + money(SPOT) + ' a face';
  }

  face(m, v, k) {
    const [ax, a] = UP[v];
    m.quaternion.setFromAxisAngle(Y, this.fest.f.h + k * 0.7).multiply(this.q.setFromAxisAngle(ax, a));
  }

  get staked() {
    return Object.values(this.bets).reduce((a, v) => a + v, 0);
  }

  render() {
    const shown = this.roll ? this.roll.flick : this.dice;
    const hit = (f) => !this.roll && this.paid && this.dice.includes(f) && this.paid[f];
    const faces = [1, 2, 3, 4, 5, 6].map((f) => '<button type="button" class="dc-face' + (hit(f) ? ' win' : '') + '" data-a="bet" data-f="' + f + '"' + (this.roll ? ' disabled' : '') + '><span>' + FACES[f - 1] + '</span>' + (this.bets[f] ? '<i>' + money(this.bets[f]) + '</i>' : '<i></i>') + '</button>').join('');
    const s = this.staked;
    return '<div class="dc-dice fc-live' + (this.roll ? ' rolling' : '') + '">' + shown.map((v) => '<span>' + FACES[v - 1] + '</span>').join('') + '</div>'
      + '<div class="dc-faces">' + faces + '</div>'
      + '<div class="fc-msg">' + this.msg + '</div>'
      + '<div class="fc-ctl">' + chips(this.chip) + '<span class="fc-stake">On the table <b>' + money(s) + '</b></span></div>'
      + '<div class="ui-btns">' + btn('roll', 'Roll', !this.roll && s >= MIN && s <= balance(), 'primary') + btn('clear', 'Clear', !this.roll && s > 0) + btn('rebet', 'Rebet', !this.roll && !s && Object.keys(this.last).length > 0) + '</div>';
  }

  act(a, d) {
    if (this.roll) return;
    if (a === 'chip') this.chip = Number(d.v);
    else if (a === 'clear') this.bets = {};
    else if (a === 'rebet') {
      const t = Object.values(this.last).reduce((x, v) => x + v, 0);
      if (t <= balance()) this.bets = { ...this.last };
    } else if (a === 'bet') {
      const v = Math.min(this.chip, SPOT - (this.bets[d.f] || 0));
      if (v <= 0) this.msg = 'Limit is ' + money(SPOT) + ' a face.';
      else if (this.staked + v > balance()) this.msg = 'Not enough on your UBCcard for another chip.';
      else {
        this.bets[d.f] = (this.bets[d.f] || 0) + v;
        this.paid = null;
        this.fest.tone('triangle', 1500, 1300, 0.04, 0.03);
      }
    } else if (a === 'roll') this.go();
    this.fest.refresh(this);
  }

  go() {
    const s = this.staked;
    if (s < MIN || !spend(s)) {
      this.msg = 'Not enough on your UBCcard for ' + money(s) + '.';
      return;
    }
    this.last = { ...this.bets };
    const out = [rand(6) + 1, rand(6) + 1, rand(6) + 1];
    this.roll = { t: 0, out, flick: [1, 1, 1], next: 0, spin: this.meshes.map(() => [new THREE.Vector3(rand(100) - 50, rand(100) - 50, rand(100) - 50).normalize(), 14 + rand(10)]), from: this.meshes.map((_, i) => this.fest.at(this.b, 0.25 + i * 0.05, -0.15, 1.5)) };
    this.msg = 'Rolling…';
    this.fest.say(this.b.npc, 'Dice are flying!');
  }

  tick(dt) {
    const r = this.roll;
    if (!r) return;
    r.t += dt;
    const k = Math.min(1, r.t / ROLL), e = (1 - k) ** 2;
    this.meshes.forEach((m, i) => {
      const h = this.home[i], f = r.from[i];
      const kk = Math.min(1, k * 1.25);
      m.position.lerpVectors(f, h, 1 - (1 - kk) ** 2);
      m.position.y = h.y + Math.abs(Math.cos(kk * Math.PI * 2.5)) * 0.4 * (1 - kk) ** 1.5;
      this.face(m, r.out[i], i);
      m.quaternion.multiply(this.q.setFromAxisAngle(r.spin[i][0], r.spin[i][1] * e));
    });
    if (k > 0.3 && k < 0.95 && Math.floor(k * 9) !== Math.floor((k - dt / ROLL) * 9)) this.fest.noise(0.05, 'highpass', 3000, 2500, 0.03, 1, 0, this.home[1]);
    if ((r.next -= dt) <= 0 && k < 1) {
      r.next = 0.08;
      r.flick = r.flick.map(() => rand(6) + 1);
    }
    if (k >= 1) this.land();
  }

  land() {
    const { out } = this.roll;
    this.roll = null;
    this.dice = out;
    const pay = chuckReturn(this.bets, out), s = this.staked;
    this.paid = { ...this.bets };
    const best = Math.max(...Object.keys(this.bets).map((f) => out.filter((d) => d === Number(f)).length));
    this.msg = out.join(' · ') + '. ' + (pay ? (best === 3 ? 'Triple! ' : best === 2 ? 'Double! ' : '') + 'You get ' + money(pay) + ' back on ' + money(s) + '.' : 'No match this time.');
    if (pay) earn(pay / 100, 'dice');
    this.fest.say(this.b.npc, best === 3 ? 'Three of a kind! Pays 3 to 1!' : pay > s ? 'Winner!' : pay ? 'Some back.' : 'Not your faces.');
    this.fest.tone('sine', pay > s ? 660 : 400, pay > s ? 990 : 320, 0.3, 0.05);
    this.bets = {};
    this.fest.refresh(this);
  }

  live(root) {
    if (!this.roll) return;
    const el = root.querySelector('.fc-live');
    if (el) el.innerHTML = this.roll.flick.map((v) => '<span>' + FACES[v - 1] + '</span>').join('');
  }
}
