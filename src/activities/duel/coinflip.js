// Coin flip duels between friends. The server (server/duel.js, through the Presence socket in net/social.js) owns the
// challenge, the escrow, the flip and the payout; this keeps the one duel on screen (a challenge you sent or got, the
// toss and its result), syncs the ledger when money moved, and tosses a 3D coin between the two avatars.
import * as THREE from 'three';
import { DUEL } from '../../net/protocol.js';
import { sync } from '../../net/ledger.js';
import { balance, money } from '../../economy/wallet.js';
import { Reveal } from '../../economy/reveal.js';

const TOSS = 2.2, REST = 1.6, RISE = 1.9, SPINS = 7, R = 0.22;
const WHY = { declined: 'Declined', timeout: 'No answer', gone: 'They left', funds: 'Not enough money', cap: 'Over the wallet cap', friends: 'Friends only', pending: 'Already pending', cool: 'Wait a moment', offline: 'Offline', bad: 'Not a valid wager', busy: 'Busy, try again' };

function face(text, bg) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const g = cv.getContext('2d');
  g.fillStyle = bg;
  g.beginPath();
  g.arc(64, 64, 64, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = 'rgba(90,60,0,0.55)';
  g.lineWidth = 6;
  g.beginPath();
  g.arc(64, 64, 54, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = '#5a3c00';
  g.font = 'bold 64px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 64, 68);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function coinMesh() {
  const rim = new THREE.MeshStandardMaterial({ color: 0xc99a2e, metalness: 0.8, roughness: 0.35 });
  const heads = new THREE.MeshStandardMaterial({ map: face('H', '#f2c14e'), metalness: 0.6, roughness: 0.4 });
  const tails = new THREE.MeshStandardMaterial({ map: face('T', '#e8b23a'), metalness: 0.6, roughness: 0.4 });
  const m = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 0.03, 32), [rim, heads, tails]);
  m.visible = false;
  return m;
}

export class CoinFlip {
  /** ctx: { social, scene, me: () => Vector3, avatarAt: (code) => Vector3 | null, name: (code) => string | null, changed(), show(), notify } */
  constructor(ctx) {
    this.ctx = ctx;
    this.cur = null;
    this.coin = coinMesh();
    ctx.scene.add(this.coin);
    this.toss = null;
    ctx.social.listen('duel', (m) => this.receive(m));
    ctx.social.listen('friends', () => { if (this.cur?.phase === 'ask' && !ctx.social.isFriend(this.cur.code)) this.close(); });
  }

  name(code) {
    return this.ctx.name(code) || (this.cur?.code === code && this.cur.name) || 'Friend';
  }

  /** Why a challenge to code for cents can't be sent from here, or null. */
  refuse(code, cents) {
    if (!this.ctx.social.isFriend(code)) return WHY.friends;
    if (!this.ctx.social.online.has(code)) return WHY.offline;
    if (!Number.isSafeInteger(cents) || cents < DUEL.min) return 'At least ' + money(DUEL.min);
    if (cents > balance()) return WHY.funds;
    if (this.busy) return 'Finish this flip first';
    return null;
  }

  get busy() {
    return !!this.cur && (this.cur.phase === 'ask' || this.cur.phase === 'send' || this.cur.phase === 'flip');
  }

  challenge(code, cents) {
    const why = this.refuse(code, cents);
    if (why) return why;
    if (!this.ctx.social.duel('ask', code, cents)) return "Can't reach the server";
    this.cur = { id: null, dir: 'out', code, c: cents, phase: 'send', until: 0 };
    this.ctx.changed();
    return null;
  }

  answer(yes) {
    const d = this.cur;
    if (!d || d.dir !== 'in' || d.phase !== 'ask') return;
    this.ctx.social.duel(yes ? 'yes' : 'no', d.id);
    d.phase = yes ? 'wait' : 'off';
    if (!yes) d.why = 'declined';
    this.ctx.changed();
  }

  close() {
    if (this.cur?.dir === 'in' && this.cur.phase === 'ask') return this.answer(false);
    if (this.busy) return;
    this.cur = null;
    this.ctx.changed();
  }

  receive(m) {
    const d = this.cur;
    if (m.t === 'ask') {
      if (this.busy) return this.ctx.social.duel('no', m.id);
      this.cur = { id: m.id, dir: 'in', code: m.from, name: typeof m.name === 'string' ? m.name.slice(0, 24) : null, c: m.c, phase: 'ask', until: performance.now() + Math.max(0, m.until - Date.now()) };
      this.ctx.notify(this.name(m.from) + ' wants to flip for ' + money(m.c));
      this.ctx.show();
    } else if (m.t === 'sent' && d?.dir === 'out' && d.phase === 'send' && d.code === m.to) {
      Object.assign(d, { id: m.id, phase: 'ask', until: performance.now() + Math.max(0, m.until - Date.now()) });
    } else if (m.t === 'off' && d && (m.id ? m.id === d.id : d.phase === 'send' && d.code === m.to)) {
      Object.assign(d, { phase: 'off', why: m.why });
    } else if (m.t === 'flip' && d && d.id === m.id) {
      const me = this.ctx.social.code;
      Object.assign(d, { phase: 'flip', side: m.side, won: m.win === me });
      const gate = new Reveal().open(DUEL.reveal, true);
      gate.after(() => {
        if (this.cur === d) d.phase = 'done';
        this.ctx.changed();
      });
      sync();
      this.start(m.a === me ? m.b : m.a, m.side, () => gate.settle());
      this.ctx.show();
    } else return;
    this.ctx.changed();
  }

  /** Tosses the coin between you and the friend (or in front of you when they're out of view); it lands on side. */
  start(code, side, done) {
    const me = this.ctx.me(), them = this.ctx.avatarAt(code);
    const at = them && them.distanceTo(me) < 30 ? me.clone().lerp(them, 0.5) : me.clone();
    const axis = them ? new THREE.Vector3(them.x - me.x, 0, them.z - me.z).normalize() : new THREE.Vector3(1, 0, 0);
    this.toss = { at, base: at.y + 1.2, yaw: Math.atan2(axis.x, axis.z), side, t: 0, done };
    this.coin.visible = true;
  }

  /** Frame update: the coin's arc, spin and rest. */
  update(dt) {
    const s = this.toss;
    if (!s) return;
    s.t += dt;
    const k = Math.min(1, s.t / TOSS);
    const up = s.side === 'heads' ? 0 : Math.PI;
    this.coin.position.set(s.at.x, s.base + RISE * 4 * k * (1 - k), s.at.z);
    this.coin.rotation.set((1 - (1 - k) ** 2) * SPINS * Math.PI * 2 + up, s.yaw, 0, 'YXZ');
    this.coin.scale.setScalar(s.t > TOSS + REST ? Math.max(0, 1 - (s.t - TOSS - REST) * 4) : 1);
    if (k >= 1 && s.done) {
      s.done();
      s.done = null;
    }
    if (s.t > TOSS + REST + 0.25) {
      this.coin.visible = false;
      this.toss = null;
    }
  }

  /** Words for the current duel's state on the phone. */
  status() {
    const d = this.cur;
    if (!d) return '';
    if (d.phase === 'off') return WHY[d.why] || 'Cancelled';
    if (d.phase === 'flip') return 'Flipping…';
    if (d.phase === 'done') return (d.side === 'heads' ? 'Heads' : 'Tails') + ' · ' + (d.won ? 'You won ' + money(d.c) : this.name(d.code) + ' won ' + money(d.c));
    if (d.phase === 'wait' || d.phase === 'send') return 'Waiting…';
    return d.dir === 'in' ? this.name(d.code) + ' challenges you' : 'Waiting for ' + this.name(d.code);
  }

  /** Share of the answer window left (0..1) while a challenge is open, else null. */
  left() {
    const d = this.cur;
    return d?.phase === 'ask' ? Math.max(0, Math.min(1, (d.until - performance.now()) / DUEL.answer)) : null;
  }
}
