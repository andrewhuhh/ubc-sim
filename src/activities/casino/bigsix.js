// The Big Six money wheel at the festival: a big upright wheel of 54 slots on the shared round clock
// (server/casino.js draws the slot, round.js keeps the player's bets). Anyone nearby sees it spin up at no more bets
// and slow down onto the server's slot under the pointer.
import * as THREE from 'three';
import { BIG_SIX, BIG_SIX_ODDS } from './rules.js';
import { BIG6 } from './house.js';
import { ChipStacks, feltPad, padAt, lit, FELT_ART } from './kit.js';
import { money } from '../../economy/wallet.js';
import { drawIcon } from '../../ui/kit/icons.js';
import { SharedRound } from './round.js';
import { canvasTex } from '../kit/clubkit.js';
import { paintMaterial } from '../../render/paint.js';
import { stat } from '../../core/stats.js';

const { min: MIN } = BIG6;
const TAU = Math.PI * 2, N = BIG_SIX.length, STEP = TAU / N, R = 1.05, V0 = 5, RAMP = 0.6, SLOW = 5, LATE = 8;
const SPOTS = ['1', '2', '5', '10', '20', 'joker', 'logo'];
const COLOR = { 1: '#f2a900', 2: '#0055b7', 5: '#c8102e', 10: '#2e7d4f', 20: '#6b4fa0', joker: '#1d2026', logo: '#002145' };
const name = (s) => (s === 'joker' ? 'Joker' : s === 'logo' ? 'UBC' : money(s * 100).replace('.00', ''));
const INK = { 1: 'var(--ui-on-gold)' };
const chip = (s) => '<i style="background:' + COLOR[s] + (INK[s] ? ';color:' + INK[s] : '') + '">' + name(s) + '</i>';

export class BigSix {
  constructor(fest, b) {
    this.fest = fest;
    this.b = b;
    this.rules = 'A spin every 30 s · pays its number to 1 · Joker and UBC 40:1';
    this.chip = 100;
    this.round = new SharedRound(this, 'b6', { reveal: BIG6.reveal });
    this.spin = null;
    this.angle = 0;
    this.slot = 0;
    this.result = null;
    this.msg = this.note = '';
    this.hint = 'Tap a symbol to bet';
    this.spots = [SPOTS.map((s) => ({ label: name(s), d: { s } }))];
    this.cam = { at: [0, -0.8, 1.4], eye: [0, 3.1, 2.9] };
    this.materials = [];
    this.centre = fest.at(b, 0, -1.9, 2.05);
    this.build();
    this.layout();
    b.fit.push(...[0, 1, 2, 3, 4, 5, 6, 7].map((k) => fest.at(b, Math.sin((k * TAU) / 8) * (R + 0.1), -1.9, 2.05 + Math.cos((k * TAU) / 8) * (R + 0.1))));
  }

  build() {
    const { fest, b } = this;
    const tex = canvasTex(1024, 1024, (g, w) => {
      const c = w / 2;
      g.fillStyle = '#3a2418';
      g.fillRect(0, 0, w, w);
      BIG_SIX.forEach((s, i) => {
        const a0 = i * STEP - STEP / 2 - Math.PI / 2, a1 = a0 + STEP;
        g.beginPath();
        g.moveTo(c, c);
        g.arc(c, c, c * 0.97, a0, a1);
        g.closePath();
        g.fillStyle = COLOR[s];
        g.fill();
        g.strokeStyle = '#f2d27a';
        g.lineWidth = 3;
        g.stroke();
        g.save();
        g.translate(c, c);
        g.rotate(i * STEP - Math.PI / 2);
        g.fillStyle = '#fbf7ee';
        g.textAlign = 'right';
        g.textBaseline = 'middle';
        g.font = '900 46px system-ui, sans-serif';
        if (s === 'joker') {
          g.strokeStyle = '#fbf7ee';
          drawIcon(g, 'star', c * 0.92 - 46, -21, 46, true);
        } else g.fillText(name(s), c * 0.92, 2);
        g.restore();
      });
    }, FELT_ART);
    const hubTex = canvasTex(512, 512, (g, w) => {
      const c = w / 2;
      g.beginPath();
      g.arc(c, c, c - 6, 0, TAU);
      g.fillStyle = '#002145';
      g.fill();
      g.lineWidth = 12;
      g.strokeStyle = '#f2a900';
      g.stroke();
      g.fillStyle = '#f2a900';
      g.font = '900 108px system-ui, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('BIG', c, c * 0.62);
      g.fillText('SIX', c, c * 1.4);
    }, FELT_ART);
    const face = lit(paintMaterial(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55 })), 0.2, 0.85);
    const wood = lit(paintMaterial(new THREE.MeshStandardMaterial({ color: '#5a3a22', roughness: 0.7 })), 0, 0.4);
    const brass = lit(paintMaterial(new THREE.MeshStandardMaterial({ color: '#d9b44a', metalness: 0.4, roughness: 0.35 })), 0, 0.6);
    const cap = lit(paintMaterial(new THREE.MeshStandardMaterial({ map: hubTex, roughness: 0.6, transparent: true })), 0.2, 0.85);
    this.materials.push(face, wood, brass, cap);
    const g = new THREE.Group();
    g.position.copy(this.centre);
    g.rotation.y = b.f.h;
    const wheel = (this.wheel = new THREE.Group());
    const disc = new THREE.Mesh(new THREE.CircleGeometry(R, N * 2), face);
    disc.position.z = 0.045;
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.05, R + 0.05, 0.1, N, 1, true).rotateX(Math.PI / 2), wood);
    const back = new THREE.Mesh(new THREE.CircleGeometry(R + 0.05, 32).rotateY(Math.PI), wood);
    back.position.z = -0.05;
    const pegs = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.012, 0.012, 0.07, 6).rotateX(Math.PI / 2), brass, N);
    const m = new THREE.Matrix4();
    for (let i = 0; i < N; i++) {
      const a = (i + 0.5) * STEP;
      pegs.setMatrixAt(i, m.makeTranslation(Math.sin(a) * (R - 0.015), Math.cos(a) * (R - 0.015), 0.08));
    }
    wheel.add(disc, rim, back, pegs);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.16, 12).rotateX(Math.PI / 2), brass);
    hub.position.z = 0.06;
    this.flap = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.2, 4).rotateZ(Math.PI).translate(0, -0.1, 0), brass);
    this.flap.position.set(0, R + 0.12, 0.09);
    const mast = new THREE.Mesh(new THREE.BoxGeometry(0.16, R + 0.35, 0.08), wood);
    mast.position.set(0, R / 2 + 0.05, -0.1);
    const face0 = new THREE.Mesh(new THREE.CircleGeometry(R * 0.5, 40), cap);
    face0.position.z = 0.055;
    const h = STEP / 2, w = 0.024, r0 = R * 0.52, r1 = R * 0.97, top = Math.PI / 2;
    const wedge = (a, b, ha, hb) => {
      const sh = new THREE.Shape();
      sh.moveTo(Math.cos(top - ha) * a, Math.sin(top - ha) * a);
      sh.absarc(0, 0, b, top - hb, top + hb, false);
      sh.lineTo(Math.cos(top + ha) * a, Math.sin(top + ha) * a);
      sh.closePath();
      return sh;
    };
    const ring = wedge(r0, r1, h, h), shade = new THREE.Shape().absarc(0, 0, R * 0.985, 0, TAU, false);
    ring.holes.push(wedge(r0 + w, r1 - w, h - w / (r0 + w), h - w / (r1 - w)));
    shade.holes.push(wedge(r0, r1, h, h));
    const flat = (color) => new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false });
    this.frame = new THREE.Mesh(new THREE.ShapeGeometry(ring, 6), flat('#fbf7ee'));
    this.shade = new THREE.Mesh(new THREE.ShapeGeometry(shade, 48), flat('#000000'));
    this.frame.position.z = 0.003;
    this.mark = new THREE.Group().add(this.shade, this.frame);
    this.mark.position.z = 0.049;
    this.mark.visible = false;
    this.markT = 0;
    g.add(wheel, face0, hub, this.flap, mast, this.mark);
    for (const s of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.3, 0.1), wood);
      leg.position.set(s * 0.55, -1.05, -0.12);
      leg.rotation.z = s * 0.28;
      g.add(leg);
    }
    for (const o of [disc, rim, mast]) o.castShadow = true;
    fest.props.add(g);
  }

  layout() {
    const { fest, b } = this;
    const W = 1240, H = 280, cw = W / SPOTS.length;
    this.pad = feltPad(fest.props, fest, b, 0, 0, 3.1, 0.7, canvasTex(W, H, (g) => {
      g.fillStyle = '#2a4a7a';
      g.fillRect(0, 0, W, H);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      SPOTS.forEach((s, k) => {
        const x = k * cw;
        g.fillStyle = COLOR[s];
        g.beginPath();
        g.roundRect(x + 12, 14, cw - 24, H - 28, 18);
        g.fill();
        g.strokeStyle = '#f2d27a';
        g.lineWidth = 4;
        g.stroke();
        g.fillStyle = '#fbf7ee';
        g.font = '900 ' + (s === 'joker' || s === 'logo' ? 50 : 64) + 'px system-ui, sans-serif';
        if (s === 'joker') {
          g.strokeStyle = '#fbf7ee';
          drawIcon(g, 'star', x + cw / 2 - 25, H * 0.42 - 25, 50, true);
        } else g.fillText(name(s), x + cw / 2, H * 0.42);
        g.font = '700 30px system-ui, sans-serif';
        g.fillText(BIG_SIX_ODDS[s] + ':1', x + cw / 2, H * 0.76);
      });
    }, FELT_ART));
    this.pads = [this.pad];
    this.chips = new ChipStacks(fest.props, 90);
  }

  pick(u) {
    if (this.round.phase !== 'bet') return null;
    const k = Math.min(SPOTS.length - 1, Math.floor(u * SPOTS.length));
    return { a: 'bet', d: { s: SPOTS[k] }, rect: [k / SPOTS.length, 0, (k + 1) / SPOTS.length, 1] };
  }

  sync() {
    this.chips.set(this.round.stacks.flatMap(([bets, mine], k) => Object.entries(bets).map(([s, v]) => ({ p: padAt(this.pad, (SPOTS.indexOf(s) + 0.5) / SPOTS.length + (mine ? 0 : ((k % 3) - 1) * 0.03), mine ? 0.62 : 0.3), v }))));
    this.fest.refresh(this);
  }

  get prompt() {
    return 'Play Big Six';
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
    const s = this.staked, open = this.round.phase === 'bet' && this.round.online;
    const live = this.spin ? chip(BIG_SIX[this.slot]) : this.result != null ? chip(BIG_SIX[this.result]) : open ? 'Place your bets' : 'No more bets';
    const players = this.round.felt.filter((f) => !f[2]).length;
    return {
      info: [...(this.result != null && !this.spin ? [['Landed', '<span class="tr-hist">' + chip(BIG_SIX[this.result]) + '</span>']] : []), ['Last spins', '<span class="tr-hist">' + (this.round.hist.map((o) => chip(BIG_SIX[o.i])).join('') || '–') + '</span>'], ['On the felt', money(s)], ...(players ? [['Players', String(players + (s ? 1 : 0))]] : [])],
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
      else if (this.round.bet(d.s, this.chip)) {
        this.note = this.msg = '';
        this.fest.tone('triangle', 1500, 1300, 0.04, 0.03);
      } else this.refused(this.round.online ? 'closed' : 'offline');
    }
    this.sync();
  }

  /** No more bets: the wheel spins up and keeps turning until the dealer's slot arrives. */
  go() {
    this.spin = { r: this.round.r, t: 0, v: 0, wait: 0, i: null };
    this.result = null;
    this.mark.visible = false;
    this.msg = this.note = '';
    if (this.fest.active === this.b) this.fest.say(this.b.npc, 'No more bets!');
  }

  /** The slot is known: slow down from the current speed so the wheel stops with it under the pointer. */
  drawn(out, mine) {
    if (!this.spin || this.spin.r !== this.round.r) this.go();
    const s = this.spin, v = Math.max(s.v, V0);
    let d = (((out.i * STEP - this.angle) % TAU) + TAU) % TAU;
    while ((2 * d) / v < SLOW) d += TAU;
    Object.assign(s, { i: out.i, mine, from: this.angle, v, T: (2 * d) / v, t: 0 });
  }

  land() {
    const { i, mine } = this.spin;
    this.spin = null;
    this.angle = i * STEP;
    this.result = i;
    this.mark.visible = true;
    this.markT = 0;
    const sym = BIG_SIX[i], { stake: s, pay } = mine;
    this.round.landed();
    this.msg = name(sym) + '. ' + (s ? (pay ? 'You win ' + money(pay) + ' back on ' + money(s) + '.' : 'Not your symbol.') : '');
    if (s) {
      stat('bigsix.hand');
      if (pay > s) stat('bigsix.win');
      if (pay && BIG_SIX_ODDS[sym] === 40) stat('bigsix.top');
      this.fest.tone('sine', pay > s ? 660 : 400, pay > s ? 990 : 320, 0.3, 0.05);
    }
    if (this.fest.active === this.b) this.fest.say(this.b.npc, name(sym) + (BIG_SIX_ODDS[sym] === 40 ? '! Forty to one!' : pay > s ? ' pays!' : '.'));
    this.sync();
  }

  tick(dt) {
    if (this.spin && this.spin.r !== this.round.round) {
      if (this.spin.i != null) this.land();
      else {
        this.spin = null;
        this.round.landed();
      }
    }
    this.round.tick(this.fest.dist(this.b), this.fest.active === this.b);
    if (!this.spin && this.round.phase !== 'bet' && this.round.table && !this.round.out) this.go();
    const s = this.spin, was = Math.floor(this.angle / STEP + 0.5);
    let speed = 0;
    if (s && s.i == null) {
      if ((s.wait += dt) > LATE) {
        this.spin = null;
        this.round.landed();
        this.msg = "Can't reach the dealer.";
        this.sync();
        return;
      }
      s.v = Math.min(V0, s.v + (V0 / RAMP) * dt);
      this.angle = (this.angle + s.v * dt) % TAU;
      speed = s.v;
    } else if (s) {
      s.t = Math.min(s.T, s.t + dt);
      this.angle = (s.from + s.v * s.t - (s.v * s.t * s.t) / (2 * s.T)) % TAU;
      speed = s.v * (1 - s.t / s.T);
      if (s.t >= s.T) this.land();
    } else if (this.result != null) this.angle = this.result * STEP;
    this.wheel.rotation.z = this.angle;
    if (this.mark.visible) {
      this.markT += dt;
      this.shade.material.opacity = 0.55 * Math.min(1, this.markT * 3);
      this.frame.material.opacity = this.markT < 3 ? 0.6 + 0.4 * Math.cos(this.markT * 7) : 1;
    }
    this.slot = ((Math.floor(this.angle / STEP + 0.5) % N) + N) % N;
    const frac = (((this.angle / STEP + 0.5) % 1) + 1) % 1;
    this.flap.rotation.z = speed > 0 ? -0.5 * Math.max(0, 1 - frac * 3) * Math.min(1, speed) : 0;
    if (speed > 0 && speed < 3 && Math.floor(this.angle / STEP + 0.5) !== was) this.fest.noise(0.03, 'highpass', 3200, 2600, 0.025, 1, 0, this.centre);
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
    if (el) el.innerHTML = chip(BIG_SIX[this.slot]);
  }
}
