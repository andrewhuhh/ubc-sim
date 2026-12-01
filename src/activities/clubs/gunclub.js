import * as THREE from 'three';
import { paintMaterial } from '../../render/paint.js';
import { CLUB_WEAPONS } from '../../combat/weapons.js';
import { GUNCLUB as G } from './clubdata.js';
import { frame, merge, post, beam, block, prism, solid, canvasTex, signTexture, mapIcon, clamp, loadBest, saveBest } from '../kit/clubkit.js';
import { bindings as K } from '../../core/bindings.js';

const CARD = { w: 0.5, h: 0.8 }, PLATE = 0.2, HOLES = 48;
const fmtS = (s) => s.toFixed(2) + ' s';
const UP = new THREE.Vector3(0, 1, 0);

const cardTexture = (noshoot) => canvasTex(160, 256, (g, w, h) => {
  g.fillStyle = noshoot ? '#f7f5ef' : '#c9a36b';
  g.beginPath();
  g.moveTo(w * 0.3, 0); g.lineTo(w * 0.7, 0); g.lineTo(w * 0.7, h * 0.18); g.lineTo(w, h * 0.3); g.lineTo(w, h); g.lineTo(0, h); g.lineTo(0, h * 0.3); g.lineTo(w * 0.3, h * 0.18);
  g.closePath();
  g.fill();
  g.strokeStyle = noshoot ? '#1b1d22' : 'rgba(60, 40, 20, 0.7)';
  g.lineWidth = noshoot ? 6 : 2;
  g.stroke();
  if (noshoot) {
    g.lineWidth = 10;
    g.beginPath();
    g.moveTo(w * 0.25, h * 0.45); g.lineTo(w * 0.75, h * 0.85); g.moveTo(w * 0.75, h * 0.45); g.lineTo(w * 0.25, h * 0.85);
    g.stroke();
    g.fillStyle = '#1b1d22';
    g.font = '800 22px system-ui, sans-serif';
    g.textAlign = 'center';
    g.fillText('NO SHOOT', w / 2, h * 0.36);
    return;
  }
  g.strokeRect(w * 0.36, h * 0.03, w * 0.28, h * 0.13);
  g.strokeRect(w * 0.3, h * 0.33, w * 0.4, h * 0.4);
  g.strokeRect(w * 0.15, h * 0.26, w * 0.7, h * 0.62);
  g.fillStyle = 'rgba(60, 40, 20, 0.8)';
  g.font = '700 16px system-ui, sans-serif';
  g.textAlign = 'center';
  g.fillText('A', w / 2, h * 0.55);
});

export class GunClub {
  constructor(ctx, ui) {
    this.ctx = ctx;
    this.ui = ui;
    this.f = frame(G.at, G.heading);
    this.best = loadBest('ubcsim.gunclub');
    this.loaned = false;
    this.stage = null;
    this.time = 0;
    this.holes = [];
    this.propMat = paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, flatShading: true }));
    this.cardMat = paintMaterial(new THREE.MeshStandardMaterial({ map: cardTexture(false), transparent: false, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.9 }));
    this.noMat = paintMaterial(new THREE.MeshStandardMaterial({ map: cardTexture(true), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.9 }));
    this.holeMat = new THREE.MeshBasicMaterial({ color: '#15120e', polygonOffset: true, polygonOffsetFactor: -2 });
    this.signMat = paintMaterial(new THREE.MeshStandardMaterial({ map: signTexture('#2b2f36', '#f3ead8', '#ff7a00', [['UBC SPORT', 30], ['SHOOTING CLUB', 30], ['Practical range', 20, '#ffb15a'], [G.stage, 20, '#c9d3df']], (g, x, y) => {
      g.strokeStyle = '#ff7a00'; g.lineWidth = 6; g.beginPath(); g.arc(x, y, 30, 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.moveTo(x - 42, y); g.lineTo(x + 42, y); g.moveTo(x, y - 42); g.lineTo(x, y + 42); g.stroke();
    }), roughness: 0.8 }));
    this.materials = [this.propMat, this.cardMat, this.noMat, this.holeMat, this.signMat];
    this.build();
  }

  build() {
    const { f } = this;
    const { scene } = this.ctx;
    const parts = [];
    const berm = '#6f7a48', steel = '#4a515c', navy = '#1f2a44', white = '#f3ead8', wood = '#7a5230';
    parts.push([prism(f, -15.5, 17, 40, 7, 1.6, 3.6, true), berm]);
    parts.push([prism(f, 15.5, 17, 40, 7, 1.6, 3.6, true), berm]);
    parts.push([prism(f, 0, 38, 38, 8, 2, 4.6, false), berm]);
    solid(f, -15.5, 17, 4.5, 40, this.f.o.y - 1, this.f.o.y + 3.4);
    solid(f, 15.5, 17, 4.5, 40, this.f.o.y - 1, this.f.o.y + 3.4);
    solid(f, 0, 38, 38, 5, this.f.o.y - 1, this.f.o.y + 4.4);
    const y0 = this.f.o.y;
    parts.push([block(f, 0, -1, 21, 0.16, 4.8, y0 + 2.75), navy]);
    for (const x of [-10, 0, 10]) for (const d of [-3.2, 1.2]) {
      const p = f.pt(x, d);
      parts.push([post(p.x, p.y, y0 + 2.8, p.z, 0.08), steel]);
      solid(f, x, d, 0.2, 0.2, p.y, y0 + 2.8);
    }
    parts.push([block(f, 3, -2.6, 4.2, 0.08, 0.8, y0 + 0.9), wood]);
    for (const x of [1.2, 4.8]) parts.push([block(f, x, -2.6, 0.08, 0.9, 0.7, y0), wood]);
    parts.push([block(f, 2, -2.6, 0.5, 0.3, 0.35, y0 + 0.98), '#ff7a00']);
    this.boxes = G.boxes.map(([x, d], i) => {
      const c = f.pt(x, d);
      for (const [ax, ad, bx, bd] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) {
        const a = f.pt(x + ax, d + ad), b = f.pt(x + bx, d + bd);
        a.y += 0.03;
        b.y += 0.03;
        parts.push([beam(a, b, 0.08, 0.03), white]);
      }
      const pole = f.pt(x - 1.3, d - 1.2);
      parts.push([post(pole.x, pole.y, pole.y + 1.3, pole.z, 0.03), '#ff7a00']);
      parts.push([new THREE.BoxGeometry(0.3, 0.3, 0.04).rotateY(f.h).translate(pole.x, pole.y + 1.45, pole.z), ['#d8282f', '#f2a900', '#2a6fdb'][i]]);
      return { x, d, c, i };
    });
    this.targets = G.targets.map((t, i) => {
      const base = f.pt(t.x, t.d);
      const tgt = { ...t, i, base, up: t.kind === 'noshoot' || t.kind === 'plate' ? 1 : 0, goal: 1, down: false, hit: false, m: new THREE.Matrix4(), c: new THREE.Vector3(), n: new THREE.Vector3(), ux: new THREE.Vector3(), uy: new THREE.Vector3(), swing: 0 };
      if (t.kind === 'plate') {
        parts.push([post(base.x, base.y, base.y + t.y - PLATE, base.z, 0.03), steel]);
        parts.push([block(f, t.x, t.d, 0.4, 0.06, 0.3, base.y), steel]);
      } else if (t.kind === 'noshoot') {
        for (const s of [-0.18, 0.18]) {
          const p = f.pt(t.x + s, t.d + 0.02);
          parts.push([post(p.x, p.y, p.y + 0.45, p.z, 0.02), wood]);
        }
      } else if (t.kind === 'popup') {
        parts.push([block(f, t.x, t.d + 0.1, 0.8, 0.25, 0.5, base.y), steel]);
      } else if (t.kind === 'swinger') {
        for (const s of [-1.3, 1.3]) {
          const p = f.pt(t.x + s, t.d + 0.3);
          parts.push([post(p.x, p.y, p.y + 2.9, p.z, 0.05), steel]);
        }
        const a = f.pt(t.x - 1.3, t.d + 0.3), b = f.pt(t.x + 1.3, t.d + 0.3);
        a.y = b.y = base.y + 2.9;
        parts.push([beam(a, b, 0.08, 0.08), steel]);
      }
      return tgt;
    });
    const sign = f.pt(-12, -6);
    for (const s of [-0.65, 0.65]) {
      const p = sign.clone().addScaledVector(f.R, s);
      parts.push([post(p.x, p.y, p.y + 1.7, p.z, 0.04), steel]);
    }
    this.sign = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1, 0.06), this.signMat);
    this.sign.position.set(sign.x, sign.y + 1.85, sign.z);
    this.sign.rotation.y = f.h + Math.PI;
    this.sign.castShadow = true;
    scene.add(this.sign);
    this.mesh = new THREE.Mesh(merge(parts), this.propMat);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    scene.add(this.mesh);
    const plateGeo = merge([[new THREE.CircleGeometry(PLATE, 20), '#f2efe6'], [new THREE.CylinderGeometry(PLATE, PLATE, 0.02, 20).rotateX(Math.PI / 2).translate(0, 0, -0.012), '#9aa3ad']]);
    const n = (k) => this.targets.filter((t) => k.includes(t.kind)).length;
    this.plates = new THREE.InstancedMesh(plateGeo, this.propMat, n(['plate']));
    this.cards = new THREE.InstancedMesh(new THREE.PlaneGeometry(CARD.w, CARD.h), this.cardMat, n(['popup', 'swinger']));
    this.nos = new THREE.InstancedMesh(new THREE.PlaneGeometry(CARD.w, CARD.h), this.noMat, n(['noshoot']));
    this.holeMesh = new THREE.InstancedMesh(new THREE.CircleGeometry(0.018, 8), this.holeMat, HOLES);
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < HOLES; i++) this.holeMesh.setMatrixAt(i, zero);
    for (const o of [this.plates, this.cards, this.nos, this.holeMesh]) {
      o.frustumCulled = false;
      o.castShadow = o !== this.holeMesh;
      scene.add(o);
    }
    mapIcon(this.ctx.mapImage, G.at[0], G.at[1], (g, x, y) => {
      g.strokeStyle = '#ff7a00';
      g.lineWidth = 1.6;
      g.beginPath(); g.arc(x, y, 4, 0, Math.PI * 2); g.moveTo(x - 6.5, y); g.lineTo(x + 6.5, y); g.moveTo(x, y - 6.5); g.lineTo(x, y + 6.5); g.stroke();
    });
    this.reset();
    this.render(0);
  }

  get local() {
    return this.f.local(this.ctx.player.pos);
  }

  boxAt() {
    const [x, d] = this.local;
    return this.boxes.find((b) => Math.abs(x - b.x) <= 1.1 && Math.abs(d - b.d) <= 1.1) || null;
  }

  get atLine() {
    const [x, d] = this.local;
    return Math.abs(x) <= 10.5 && d >= -4 && d <= 2;
  }

  get distance() {
    const P = this.ctx.player.pos;
    return Math.hypot(P.x - this.f.o.x, P.z - this.f.o.z);
  }

  get prompt() {
    const { player: P } = this.ctx;
    if (P.riding || P.driving || P.swimming) return '';
    const st = this.stage;
    if (st?.phase === 'live') return st.t > 1 ? K.hint('interact') + ' Stop the stage' : '';
    if (st?.phase === 'standby') return '';
    if (!this.loaned) return this.atLine ? K.hint('interact') + ' Sign out a club pistol' : '';
    if (this.boxAt()?.i === 0) return K.hint('interact') + ' Make ready · ' + G.stage + (this.best.total ? ' · best ' + fmtS(this.best.total) : '');
    if (this.atLine) return K.hint('interact') + ' Return the pistol';
    return '';
  }

  press() {
    if (!this.prompt) return false;
    const st = this.stage;
    if (st?.phase === 'live') this.finish(true);
    else if (!this.loaned) this.signOut();
    else if (this.boxAt()?.i === 0) this.makeReady();
    else this.giveBack('Pistol returned and cleared');
    return true;
  }

  signOut() {
    const { paintball, fishing, toast } = this.ctx;
    if (fishing?.equipped) fishing.toggle(false);
    this.loaned = true;
    paintball.lend({ weapons: [CLUB_WEAPONS.club], fire: (s) => this.fire(s), leave: () => this.giveBack('Pistol returned and cleared') });
    toast('Club pistol, ' + CLUB_WEAPONS.club.mag + '-round magazines. Step into the red box and press ' + K.text('interact') + ' to make ready. ' + K.text('reload') + ' reloads.', 4800);
  }

  giveBack(text) {
    if (!this.loaned) return;
    this.loaned = false;
    this.stage = null;
    this.reset();
    this.ctx.paintball.endLoan();
    this.ctx.toast(text, 2200);
  }

  reset() {
    for (const t of this.targets) {
      t.hit = t.down = false;
      t.goal = t.kind === 'plate' || t.kind === 'noshoot' ? 1 : 0;
      t.up = t.goal;
      t.fall = 0;
      t.swinging = false;
      t.swing = 0;
      t.upAt = 0;
      t.nsHits = 0;
    }
    this.holes = [];
  }

  makeReady() {
    const pb = this.ctx.paintball;
    this.reset();
    pb.stock.club = { mag: CLUB_WEAPONS.club.mag, reserve: CLUB_WEAPONS.club.mag * CLUB_WEAPONS.club.pods };
    pb.reloading = 0;
    this.ui.hideCard();
    this.stage = { phase: 'standby', t: 0, wait: G.standby[0] + Math.random() * (G.standby[1] - G.standby[0]), last: 0, shots: 0, faults: 0, visited: new Set([0]) };
    this.ui.flash('Standby', 2600);
  }

  fire({ eye, dir, far, hit }) {
    const st = this.stage;
    if (st?.phase === 'standby') {
      this.ctx.toast('Wait for the beep', 1200);
      return;
    }
    let best = null;
    const limit = hit ? hit.t : 1;
    const len = eye.distanceTo(far);
    for (const t of this.targets) {
      if (t.up < 0.6) continue;
      const h = this.trace(t, eye, dir);
      if (h && h.s / len < limit && (!best || h.s < best.s)) best = h;
    }
    if (st?.phase === 'live') {
      st.shots++;
      st.last = st.t;
      if (!this.boxAt()) {
        st.faults++;
        this.ctx.toast('Foot fault: shoot from inside a box (+' + G.penalty.fault + ' s)', 1500);
      }
    }
    if (best) this.strike(best);
  }

  trace(t, eye, dir) {
    const den = dir.dot(t.n);
    if (den >= -1e-6) return null;
    const s = t.c.clone().sub(eye).dot(t.n) / den;
    if (s <= 0) return null;
    const p = eye.clone().addScaledVector(dir, s), rel = p.clone().sub(t.c);
    const u = rel.dot(t.ux), v = rel.dot(t.uy);
    if (t.kind === 'plate') return Math.hypot(u, v) <= PLATE ? { s, t, p, u, v } : null;
    if (Math.abs(u) > CARD.w / 2 || Math.abs(v) > CARD.h / 2) return null;
    if (v > CARD.h * 0.32 && Math.abs(u) > CARD.w * 0.2) return null;
    return { s, t, p, u, v };
  }

  strike({ t, p, u, v }) {
    const snd = this.ctx.clubSound, st = this.stage;
    if (t.kind === 'plate') {
      [[1460, 0.5], [2310, 0.35], [3720, 0.22], [5120, 0.12]].forEach(([fr, l], i) => snd.tone('sine', fr, fr * 0.997, l + 0.2, 0.08 / (i + 1), 0, p));
      if (!t.down) {
        t.down = t.hit = true;
        t.goal = 0;
      }
      return;
    }
    snd.noise(0.06, 'bandpass', 700, 300, 0.25, 1.2, 0, p);
    if (this.holes.length >= HOLES) this.holes.shift();
    this.holes.push({ t, u, v });
    if (t.kind === 'noshoot') {
      t.nsHits++;
      if (st?.phase === 'live') this.ctx.toast('No-shoot hit (+' + G.penalty.noshoot + ' s)', 1600);
      return;
    }
    if (!t.hit) {
      t.hit = true;
      if (t.kind === 'popup') t.goal = 0;
    }
  }

  finish(stopped) {
    const st = this.stage;
    const required = this.targets.filter((t) => t.kind !== 'noshoot');
    const misses = required.filter((t) => !t.hit).length;
    const ns = this.targets.reduce((s, t) => s + t.nsHits, 0);
    const raw = stopped && !st.shots ? st.t : st.last;
    const total = raw + misses * G.penalty.miss + ns * G.penalty.noshoot + st.faults * G.penalty.fault;
    const prev = this.best.total, record = prev == null || total < prev;
    if (record) {
      this.best = { total, raw };
      saveBest('ubcsim.gunclub', this.best);
    }
    this.stage = { ...st, phase: 'done' };
    this.ctx.clubSound.beep(1600, 0.2);
    const row = (k, v) => '<li class="ui-row"><span>' + k + '</span><b>' + v + '</b></li>';
    this.ui.showCard('<div class="cc-head"><span class="ui-chip sm">Practical</span><b>' + G.stage + '</b></div>'
      + '<div class="cc-total"><b>' + total.toFixed(2) + '</b><span>seconds</span></div>'
      + '<ul class="ui-list">' + row('Raw time', fmtS(raw)) + row('Targets down', required.length - misses + ' of ' + required.length) + row('Misses', misses ? misses + ' × ' + G.penalty.miss + ' s' : 'none')
      + row('No-shoots', ns ? ns + ' × ' + G.penalty.noshoot + ' s' : 'none') + row('Foot faults', st.faults ? st.faults + ' × ' + G.penalty.fault + ' s' : 'none') + row('Shots fired', st.shots) + '</ul>'
      + '<div class="cc-best' + (record ? ' new' : '') + '">' + (record ? (prev != null ? 'New best! Previous ' + fmtS(prev) : 'First run of the stage!') : 'Best ' + fmtS(prev)) + '</div>'
      + '<div class="cc-foot">' + K.hint('interact') + ' in the red box runs it again</div>', 20000);
    this.ctx.net?.send('clubscore', { c: 'gun', s: Math.round(total * 1000) });
  }

  step(dt) {
    const st = this.stage;
    if (!st || st.phase === 'done') return;
    st.t += dt;
    if (st.phase === 'standby') {
      if (st.t >= st.wait) {
        st.phase = 'live';
        st.t = 0;
        this.ctx.clubSound.beep();
        this.ui.flash('Beep!', 600);
      }
      return;
    }
    const box = this.boxAt();
    if (box && !st.visited.has(box.i)) {
      st.visited.add(box.i);
      for (const t of this.targets) {
        if (t.box !== box.i) continue;
        if (t.kind === 'popup') { t.goal = 1; t.upAt = st.t; }
        if (t.kind === 'swinger') { t.goal = 1; t.swinging = true; }
      }
    }
    for (const t of this.targets) if (t.kind === 'popup' && t.goal === 1 && !t.hit && st.t - t.upAt > G.popupTime) t.goal = 0;
    const required = this.targets.filter((t) => t.kind !== 'noshoot');
    if (required.every((t) => t.hit)) this.finish(false);
    else if (st.t > 180) this.finish(true);
  }

  pose(t, dt) {
    t.up += (t.goal - t.up) * (1 - Math.exp(-(t.kind === 'plate' ? 9 : 12) * dt));
    const { f } = this;
    const m = t.m.identity();
    const yaw = new THREE.Matrix4().makeRotationY(f.h + Math.PI);
    if (t.kind === 'plate') {
      m.makeTranslation(t.base.x, t.base.y + t.y - PLATE, t.base.z).multiply(yaw);
      m.multiply(new THREE.Matrix4().makeRotationX(-(1 - t.up) * 1.45)).multiply(new THREE.Matrix4().makeTranslation(0, PLATE, 0));
    } else if (t.kind === 'popup') {
      m.makeTranslation(t.base.x, t.base.y + 0.25, t.base.z).multiply(yaw);
      m.multiply(new THREE.Matrix4().makeRotationX(-(1 - t.up) * 1.5)).multiply(new THREE.Matrix4().makeTranslation(0, CARD.h / 2, 0));
    } else if (t.kind === 'noshoot') {
      m.makeTranslation(t.base.x, t.base.y + 0.45 + CARD.h / 2, t.base.z).multiply(yaw);
    } else {
      if (t.swinging) t.swing += dt;
      const a = Math.sin(t.swing * Math.PI * 2 / 2.4) * 0.75 * (t.swinging ? 1 : 0);
      m.makeTranslation(t.base.x + f.F.x * 0.3, t.base.y + 2.85, t.base.z + f.F.z * 0.3).multiply(yaw);
      m.multiply(new THREE.Matrix4().makeRotationZ(a)).multiply(new THREE.Matrix4().makeTranslation(0, -1.1 - CARD.h / 2, 0));
    }
    t.c.setFromMatrixPosition(m);
    t.n.setFromMatrixColumn(m, 2).normalize();
    t.ux.setFromMatrixColumn(m, 0).normalize();
    t.uy.setFromMatrixColumn(m, 1).normalize();
  }

  render(dt) {
    const c = new THREE.Color();
    let pi = 0, ci = 0, ni = 0;
    for (const t of this.targets) {
      this.pose(t, dt);
      if (t.kind === 'plate') {
        this.plates.setMatrixAt(pi, t.m);
        this.plates.setColorAt(pi++, c.set(t.hit ? '#ffb15a' : '#ffffff'));
      } else if (t.kind === 'noshoot') this.nos.setMatrixAt(ni++, t.m);
      else this.cards.setMatrixAt(ci++, t.m);
    }
    const m = new THREE.Matrix4(), off = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < HOLES; i++) {
      const h = this.holes[i];
      this.holeMesh.setMatrixAt(i, h ? m.copy(h.t.m).multiply(off.makeTranslation(h.u, h.v, 0.004)) : zero);
    }
    for (const o of [this.plates, this.cards, this.nos, this.holeMesh]) o.instanceMatrix.needsUpdate = true;
    if (this.plates.instanceColor) this.plates.instanceColor.needsUpdate = true;
  }

  hud() {
    if (!this.loaned) return '';
    const st = this.stage, pb = this.ctx.paintball, s = pb.stock.club || { mag: 0, reserve: 0 };
    const required = this.targets.filter((t) => t.kind !== 'noshoot');
    const down = required.filter((t) => t.hit).length;
    const time = st ? (st.phase === 'live' ? st.t : st.phase === 'done' ? st.last : 0) : 0;
    const box = this.boxAt();
    return '<div class="ch-head"><span>' + G.stage + '</span><b class="ch-time">' + time.toFixed(2) + '</b></div>'
      + '<div class="ch-sub">' + (st?.phase === 'live' ? (box ? ['Red', 'Gold', 'Blue'][box.i] + ' box' : 'Moving') + ' · targets ' + down + ' / ' + required.length : st?.phase === 'standby' ? 'Standby…' : 'Red box, then ' + K.hint('interact') + ' to make ready') + '</div>'
      + '<div class="ch-stats"><span>Mag <b>' + s.mag + '</b> / ' + s.reserve + '</span><span>' + (pb.reloading > 0 ? 'Reloading…' : K.hint('reload') + ' reload') + '</span></div>';
  }

  update(dt) {
    this.time += dt;
    if (this.loaned && this.distance > G.area) this.giveBack('You left the bay, so the pistol went back to the club');
    this.step(dt);
    if (this.distance < 260) this.render(dt);
  }
}
