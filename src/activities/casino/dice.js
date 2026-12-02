import * as THREE from 'three';
import { rand } from './rules.js';
import { DICE } from './house.js';
import { FACES, ChipStacks, feltPad, padAt, lit } from './kit.js';
import { money } from '../../economy/wallet.js';
import { SharedRound } from './round.js';
import { canvasTex } from '../kit/clubkit.js';
import { paintMaterial } from '../../render/paint.js';
import { stat } from '../../core/stats.js';

const { min: MIN } = DICE, ROLL = 1.9, LATE = 8;
const PIPS = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]] };
const ORDER = [2, 5, 1, 6, 3, 4];
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const UP = { 1: [X, 0], 6: [X, Math.PI], 2: [Z, Math.PI / 2], 5: [Z, -Math.PI / 2], 3: [X, -Math.PI / 2], 4: [X, Math.PI / 2] };

export class Dice {
  constructor(fest, b) {
    this.fest = fest;
    this.b = b;
    this.rules = 'Three dice · a roll every 30 s · one match pays 1:1, two 2:1, three 3:1';
    this.chip = 100;
    this.round = new SharedRound(this, 'dc');
    this.dice = [1, 2, 3];
    this.roll = null;
    this.msg = this.note = '';
    this.hint = 'Tap a face to bet';
    this.cam = { at: [-0.1, 0.22, 1.03], eye: [-0.1, 1.3, 2.3] };
    const mats = ORDER.map((v) => lit(paintMaterial(new THREE.MeshStandardMaterial({ roughness: 0.45, map: canvasTex(64, 64, (g, w) => {
      g.fillStyle = '#fbf7ee';
      g.fillRect(0, 0, w, w);
      g.fillStyle = v === 1 ? '#c8102e' : '#1a2a44';
      for (const [x, y] of PIPS[v]) { g.beginPath(); g.arc(w / 2 + x * 17, w / 2 + y * 17, v === 1 ? 9 : 6.5, 0, Math.PI * 2); g.fill(); }
    }) })), 0, 0.75));
    this.materials = mats;
    const geo = new THREE.BoxGeometry(0.11, 0.11, 0.11);
    this.home = [-0.18, 0, 0.18].map((s, i) => fest.at(b, s + 0.6, (i - 1) * 0.05, 1.085));
    this.meshes = this.home.map((p) => {
      const m = new THREE.Mesh(geo, mats);
      m.position.copy(p);
      m.castShadow = true;
      fest.props.add(m);
      return m;
    });
    this.q = new THREE.Quaternion();
    this.meshes.forEach((m, i) => this.face(m, this.dice[i], i));
    this.pad = feltPad(fest.props, fest, b, -0.72, 0, 1.56, 0.7, canvasTex(1092, 490, (g, w, h) => {
      g.fillStyle = '#2a4a7a';
      g.fillRect(0, 0, w, h);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = '#f2d27a';
      g.font = '800 34px Georgia, serif';
      g.fillText('CHUCK-A-LUCK  ·  one 1:1  ·  two 2:1  ·  three 3:1', w / 2, h * 0.1);
      const cw = w / 6, top = h * 0.2;
      for (let k = 0; k < 6; k++) {
        const x = k * cw;
        g.strokeStyle = '#f2d27a';
        g.lineWidth = 3;
        g.strokeRect(x + 2, top + 2, cw - 4, h - top - 4);
        const s = cw * 0.62, cx = x + cw / 2, cy = top + (h - top) * 0.42;
        g.fillStyle = '#fbf7ee';
        g.beginPath();
        g.roundRect(cx - s / 2, cy - s / 2, s, s, 16);
        g.fill();
        g.fillStyle = k === 0 ? '#c8102e' : '#1a2a44';
        for (const [px, py] of PIPS[k + 1]) { g.beginPath(); g.arc(cx + px * s * 0.28, cy + py * s * 0.28, s * (k === 0 ? 0.12 : 0.085), 0, Math.PI * 2); g.fill(); }
      }
    }));
    this.pads = [this.pad];
    this.chips = new ChipStacks(fest.props, 90);
    this.cage = this.buildCage();
  }

  buildCage() {
    const { fest, b } = this;
    const brass = new THREE.LineBasicMaterial({ color: '#ffe08a' }), wood = lit(paintMaterial(new THREE.MeshStandardMaterial({ color: '#c9a227', metalness: 0.3, roughness: 0.45 })), 0, 0.45);
    this.materials.push(wood);
    const cone = new THREE.EdgesGeometry(new THREE.CylinderGeometry(0.17, 0.035, 0.2, 8, 1, true), 1);
    const cage = new THREE.Group();
    for (const s of [1, -1]) {
      const l = new THREE.LineSegments(cone, brass);
      l.position.y = s * 0.1;
      l.rotation.x = s > 0 ? 0 : Math.PI;
      cage.add(l);
    }
    for (const s of [1, -1]) {
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.018, 16), wood);
      cap.position.y = s * 0.21;
      cage.add(cap);
    }
    const c = fest.at(b, 1.1, -0.08, 1.33);
    cage.position.copy(c);
    cage.rotation.y = b.f.h;
    for (const s of [-1, 1]) {
      const p = fest.at(b, 1.1 + s * 0.22, -0.08, 1.03);
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.32, 0.04), wood);
      post.position.copy(p).y += 0.16;
      post.rotation.y = b.f.h;
      fest.props.add(post);
    }
    fest.props.add(cage);
    return cage;
  }

  pick(u, v) {
    if (this.round.phase !== 'bet' || v > 0.8) return null;
    const k = Math.min(5, Math.floor(u * 6));
    return { a: 'bet', d: { f: String(k + 1) }, rect: [k / 6, 0, (k + 1) / 6, 0.8] };
  }

  sync() {
    this.chips.set(this.round.stacks.flatMap(([bets, mine], k) => Object.entries(bets).map(([f, v]) => ({ p: padAt(this.pad, (Number(f) - 0.5) / 6 + (mine ? 0 : ((k % 3) - 1) * 0.04), mine ? 0.13 : 0.3), v }))));
    this.fest.refresh(this);
  }

  get prompt() {
    return 'Play chuck-a-luck';
  }

  face(m, v, k) {
    const [ax, a] = UP[v];
    m.quaternion.setFromAxisAngle(Y, this.fest.f.h + k * 0.7).multiply(this.q.setFromAxisAngle(ax, a));
  }

  get staked() {
    return this.round.staked;
  }

  get spendable() {
    return this.round.spendable;
  }

  company() {
    return this.round.who;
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
    const s = this.staked, shown = this.roll ? this.roll.flick : this.dice, open = this.round.phase === 'bet' && this.round.online;
    const players = this.round.felt.filter((f) => !f[2]).length;
    return {
      info: [['On the felt', money(s)], ...(players ? [['Players', String(players + (s ? 1 : 0))]] : [])],
      live: shown.map((v) => '<span>' + FACES[v - 1] + '</span>').join(''), msg: (open && this.note) || this.msg || (this.round.online ? (open ? '' : 'No more bets') : "Can't reach the dealer."), hint: open ? this.hint : '',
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
      else if (this.round.bet(d.f, this.chip)) {
        this.note = '';
        this.msg = '';
        this.fest.tone('triangle', 1500, 1300, 0.04, 0.03);
      } else this.refused(this.round.online ? 'closed' : 'offline');
    }
    this.sync();
  }

  /** No more bets: the cage turns until the dealer's draw arrives. */
  go() {
    this.roll = { t: 0, wait: 0, out: null, r: this.round.r, flick: [1, 1, 1], next: 0, spin: this.meshes.map(() => [new THREE.Vector3(rand(100) - 50, rand(100) - 50, rand(100) - 50).normalize(), 14 + rand(10)]), from: this.meshes.map((_, i) => this.fest.at(this.b, 0.25 + i * 0.05, -0.15, 1.5)) };
    this.msg = this.note = '';
    if (this.fest.active === this.b) this.fest.say(this.b.npc, 'No more bets!');
  }

  drawn(out, mine) {
    if (!this.roll || this.roll.r !== this.round.r) this.go();
    this.roll.out = out.dice;
    this.roll.mine = mine;
    this.roll.wait = 0;
  }

  tick(dt) {
    if (this.roll && this.roll.r !== this.round.round) {
      if (this.roll.out) this.land();
      else {
        this.roll = null;
        this.round.landed();
      }
    }
    this.round.tick(this.fest.dist(this.b), this.fest.active === this.b);
    if (!this.roll && this.round.phase !== 'bet' && this.round.table && !this.round.out) this.go();
    const r = this.roll;
    if (!r) return;
    if (!r.out) {
      if ((r.wait += dt) > LATE) {
        this.roll = null;
        this.round.landed();
        this.msg = "Can't reach the dealer.";
        this.sync();
        return;
      }
      this.cage.rotation.set(0, this.b.f.h, 0);
      this.cage.rotateX(Math.PI * ((this.flips || 0) + r.wait * 2));
      if ((r.next -= dt) <= 0) {
        r.next = 0.08;
        r.flick = r.flick.map(() => rand(6) + 1);
      }
      return;
    }
    r.t += dt;
    const k = Math.min(1, r.t / ROLL), e = (1 - k) ** 2;
    this.cage.rotation.set(0, this.b.f.h, 0);
    this.cage.rotateX(Math.PI * ((this.flips || 0) + 3 * (1 - e)));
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
    if (k >= 1) {
      this.flips = (this.flips || 0) + 3;
      this.land();
    }
  }

  land() {
    const { out, mine } = this.roll;
    this.roll = null;
    this.dice = out;
    const { stake: s, pay } = mine, bets = this.round.bets;
    this.round.landed();
    const best = Math.max(0, ...Object.keys(bets).map((f) => out.filter((d) => d === Number(f)).length));
    this.msg = out.join(' · ') + '. ' + (s ? (pay ? (best === 3 ? 'Triple! ' : best === 2 ? 'Double! ' : '') + 'You get ' + money(pay) + ' back on ' + money(s) + '.' : 'No match this time.') : '');
    if (s) {
      stat('dice.hand');
      if (pay > s) stat('dice.win');
      if (best === 3) stat('dice.triple');
      this.fest.tone('sine', pay > s ? 660 : 400, pay > s ? 990 : 320, 0.3, 0.05);
    }
    if (this.fest.active === this.b) this.fest.say(this.b.npc, best === 3 ? 'Three of a kind! Pays 3 to 1!' : pay > s ? 'Winner!' : pay ? 'Some back.' : s ? 'Not your faces.' : out.join(', ') + '.');
    this.sync();
  }

  timer() {
    return this.round.left;
  }

  waiting() {
    return this.round.phase !== 'bet';
  }

  live(root) {
    if (!this.roll) return;
    const el = root.querySelector('.tr-live');
    if (el) el.innerHTML = this.roll.flick.map((v) => '<span>' + FACES[v - 1] + '</span>').join('');
  }
}
