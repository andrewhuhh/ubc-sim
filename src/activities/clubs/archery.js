import * as THREE from 'three';
import { paintMaterial } from '../../render/paint.js';
import { CLUB_WEAPONS } from '../../combat/weapons.js';
import { POST } from '../../world/colliders.js';
import { ARCHERY as A } from './clubdata.js';
import { frame, merge, post, beam, block, solid, canvasTex, signTexture, mapIcon, clamp, loadBest, saveBest } from '../kit/clubkit.js';
import { bindings as K } from '../../core/bindings.js';

const POOL = 24, FACE_Y = 1.3, BOSS = 1.3, V_FULL = CLUB_WEAPONS.bow.speedMax;
const RING = ['#fbf7ee', '#fbf7ee', '#1b1d22', '#1b1d22', '#2a6fdb', '#2a6fdb', '#d8282f', '#d8282f', '#f6c400', '#f6c400'];
const label = (a) => (a.x ? 'X' : a.n ? String(a.n) : 'M');
const sortEnd = (end) => [...end].sort((a, b) => b.n - a.n || b.x - a.x);
const endSum = (end) => end.reduce((s, a) => s + a.n, 0);
const laneSide = (lane) => (lane.x > 0 ? 'left' : lane.x < 0 ? 'right' : 'middle');

const faceTexture = () => canvasTex(512, 512, (g) => {
  for (let i = 0; i < 10; i++) {
    const r = ((10 - i) / 10) * 255;
    g.beginPath();
    g.arc(256, 256, r, 0, Math.PI * 2);
    g.fillStyle = RING[i];
    g.fill();
    g.lineWidth = 1.5;
    g.strokeStyle = i === 2 || i === 3 ? '#fbf7ee' : '#1b1d22';
    g.stroke();
  }
  g.beginPath();
  g.arc(256, 256, 12.8, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = '#1b1d22';
  g.fillRect(254, 254, 4, 4);
});

export class Archery {
  constructor(ctx, ui) {
    this.ctx = ctx;
    this.ui = ui;
    this.f = frame(A.at, A.heading);
    this.best = loadBest('ubcsim.archery');
    this.round = null;
    this.loaned = false;
    this.arrows = [];
    this.time = 0;
    this.wind = new THREE.Vector3();
    this.rollWind();
    this.propMat = paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, flatShading: true }));
    this.faceMat = paintMaterial(new THREE.MeshStandardMaterial({ map: faceTexture(), roughness: 0.85 }));
    this.signMat = paintMaterial(new THREE.MeshStandardMaterial({ map: signTexture('#002145', '#fbf7ee', '#f2a900', [['UBC', 30, '#f2a900'], ['ARCHERY', 34], ['CLUB', 34], ['18 · 30 · 50 m', 20, '#c9d3df']], (g, x, y) => {
      for (const [c, r] of [['#fbf7ee', 40], ['#1b1d22', 33], ['#2a6fdb', 25], ['#d8282f', 17], ['#f6c400', 9]]) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fillStyle = c; g.fill(); }
    }), roughness: 0.8 }));
    this.materials = [this.propMat, this.faceMat, this.signMat];
    this.build();
  }

  build() {
    const { f } = this;
    const { scene } = this.ctx;
    const parts = [];
    const straw = '#d9b766', wood = '#7a5230', navy = '#1f2a44', white = '#f3ead8';
    this.butts = A.lanes.map((lane, i) => {
      const base = f.pt(lane.x, lane.d);
      const c = new THREE.Vector3(base.x, base.y + FACE_Y, base.z);
      parts.push([new THREE.BoxGeometry(BOSS, BOSS, 0.45).translate(0, 0, 0.225).rotateY(f.h).translate(c.x, c.y, c.z), straw]);
      for (const s of [-1, 1]) {
        const top = c.clone().addScaledVector(f.R, s * 0.5).addScaledVector(f.F, 0.3);
        const foot = top.clone().addScaledVector(f.F, 0.7);
        foot.y = base.y;
        top.y = c.y + 0.5;
        parts.push([beam(foot, top, 0.07, 0.07), wood]);
        const front = top.clone();
        front.y = base.y;
        front.addScaledVector(f.F, -0.15);
        parts.push([beam(front, c.clone().addScaledVector(f.R, s * 0.5).setY(c.y - 0.55), 0.06, 0.06), wood]);
      }
      solid(f, lane.x, lane.d + 0.5, BOSS, 0.8, base.y, base.y + FACE_Y + BOSS / 2);
      const pole = f.pt(lane.x + 1.2, lane.d + 0.4);
      parts.push([post(pole.x, pole.y, pole.y + 3.1, pole.z, 0.025), white]);
      const hex = ['#f2a900', '#d8282f', '#2a6fdb'][i];
      const flag = new THREE.Mesh(merge([[new THREE.PlaneGeometry(0.5, 0.3).translate(0.25, -0.15, 0), hex], [new THREE.PlaneGeometry(0.5, 0.3).rotateY(Math.PI).translate(0.25, -0.15, 0), hex]]), this.propMat);
      flag.position.set(pole.x, pole.y + 3.1, pole.z);
      scene.add(flag);
      return { lane, i, c, flag, face: lane.face / 2 };
    });
    this.faces = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 40), this.faceMat, this.butts.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), f.h + Math.PI);
    for (const b of this.butts) {
      const p = b.c.clone().addScaledVector(f.F, -0.012);
      this.faces.setMatrixAt(b.i, m.compose(p, q, new THREE.Vector3(b.face, b.face, 1)));
    }
    this.faces.castShadow = true;
    scene.add(this.faces);
    const line0 = f.pt(-A.line.half, 0), line1 = f.pt(A.line.half, 0);
    line0.y += 0.02;
    line1.y += 0.02;
    parts.push([beam(line0, line1, 0.12, 0.03), white]);
    for (const d of [-3]) {
      const a = f.pt(-A.line.half, d), b = f.pt(A.line.half, d);
      a.y += 0.02;
      b.y += 0.02;
      parts.push([beam(a, b, 0.06, 0.02), '#cfd6dd']);
    }
    for (const x of [-3, 3]) {
      const a = f.pt(x, 0.3), b = f.pt(x, A.lanes[2].d - 2);
      a.y += 0.015;
      b.y += 0.015;
      parts.push([beam(a, b, 0.05, 0.02), '#cfd6dd']);
    }
    const netD = A.lanes[2].d + 9;
    for (let x = -14; x <= 14; x += 4) {
      const p = f.pt(x, netD);
      parts.push([post(p.x, p.y, p.y + 4, p.z, 0.05), navy]);
    }
    const na = f.pt(0, netD);
    parts.push([new THREE.BoxGeometry(28, 3.7, 0.04).translate(0, 1.95, 0).rotateY(f.h).translate(na.x, na.y, na.z), '#2d3a4f']);
    solid(f, 0, netD, 28, 0.3, na.y, na.y + 4, POST);
    const [sx, sd] = A.shed;
    const shed = f.pt(sx, sd);
    this.shed = shed;
    parts.push([block(f, sx, sd, 5, 2.5, 3.2, shed.y - 0.3), '#8c5a33']);
    parts.push([block(f, sx, sd, 5.6, 0.2, 3.8, shed.y + 2.2), navy]);
    parts.push([block(f, sx + 2.55, sd + 0.6, 0.06, 1.9, 1.1, shed.y), '#5b3a22']);
    parts.push([block(f, sx - 1, sd - 1.61, 1.4, 0.9, 0.04, shed.y + 1.1), '#f2a900']);
    solid(f, sx, sd, 5, 3.2, shed.y - 0.3, shed.y + 2.4);
    const rack = f.pt(sx + 4, sd + 0.6);
    parts.push([block(f, sx + 4, sd + 0.6, 1.6, 0.08, 0.4, rack.y + 1.1), wood]);
    for (const s of [-0.7, 0.7]) {
      const p = f.pt(sx + 4 + s, sd + 0.6);
      parts.push([post(p.x, p.y, p.y + 1.2, p.z, 0.03), wood]);
    }
    for (let i = 0; i < 4; i++) {
      const p = f.pt(sx + 3.5 + i * 0.32, sd + 0.75);
      parts.push([new THREE.BoxGeometry(0.03, 1.45, 0.05).translate(0, 0.725, 0).rotateX(-0.12).rotateY(f.h).translate(p.x, p.y + 0.02, p.z), navy]);
    }
    const sock = f.pt(A.line.half + 2, -1);
    parts.push([post(sock.x, sock.y, sock.y + 4.2, sock.z, 0.04), white]);
    this.sock = new THREE.Mesh(merge([[new THREE.CylinderGeometry(0.09, 0.22, 1.1, 10, 1, true).rotateZ(Math.PI / 2).translate(0.55, 0, 0), '#ff7a00']]), this.propMat);
    this.sock.position.set(sock.x, sock.y + 4.15, sock.z);
    scene.add(this.sock);
    const sign = f.pt(sx + 1.5, sd - 3.6);
    for (const s of [-0.6, 0.6]) {
      const p = sign.clone().addScaledVector(f.R, s);
      parts.push([post(p.x, p.y, p.y + 1.6, p.z, 0.04), wood]);
    }
    this.sign = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.94, 0.06), this.signMat);
    this.sign.position.set(sign.x, sign.y + 1.75, sign.z);
    this.sign.rotation.y = f.h + Math.PI;
    this.sign.castShadow = true;
    scene.add(this.sign);
    this.mesh = new THREE.Mesh(merge(parts), this.propMat);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    scene.add(this.mesh);
    const k = 0.75, arrow = [
      [new THREE.CylinderGeometry(0.007, 0.007, k, 5).rotateX(Math.PI / 2).translate(0, 0, -k / 2), '#d9cbb0'],
      [new THREE.ConeGeometry(0.012, 0.05, 5).rotateX(Math.PI / 2).translate(0, 0, 0.0), '#6b7482'],
      [new THREE.BoxGeometry(0.004, 0.035, 0.08).translate(0, 0.02, -k + 0.06), '#ff2d6f'],
      [new THREE.BoxGeometry(0.004, 0.035, 0.08).translate(0, 0.02, -k + 0.06).rotateZ(2.1), '#2ec4b6'],
      [new THREE.BoxGeometry(0.004, 0.035, 0.08).translate(0, 0.02, -k + 0.06).rotateZ(-2.1), '#2ec4b6'],
    ];
    this.arrowMesh = new THREE.InstancedMesh(merge(arrow), this.propMat, POOL);
    this.arrowMesh.frustumCulled = false;
    this.arrowMesh.castShadow = true;
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < POOL; i++) this.arrowMesh.setMatrixAt(i, zero);
    scene.add(this.arrowMesh);
    mapIcon(this.ctx.mapImage, A.at[0], A.at[1], (g, x, y) => {
      for (const [c, r] of [['#2a6fdb', 6], ['#d8282f', 4], ['#f6c400', 2]]) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fillStyle = c; g.fill(); }
    });
  }

  rollWind() {
    const a = Math.random() * Math.PI * 2, s = A.wind[0] + Math.random() * (A.wind[1] - A.wind[0]);
    this.wind.set(Math.cos(a) * s, 0, Math.sin(a) * s);
  }

  get atLine() {
    const [x, d] = this.f.local(this.ctx.player.pos);
    return Math.abs(x) <= A.line.half && d >= -A.line.depth && d <= 0.5;
  }

  get nearShed() {
    const P = this.ctx.player.pos;
    return Math.hypot(P.x - this.shed.x, P.z - this.shed.z) < 5.5;
  }

  get distance() {
    const P = this.ctx.player.pos;
    return Math.hypot(P.x - this.f.o.x, P.z - this.f.o.z);
  }

  get prompt() {
    const { player: P } = this.ctx;
    if (P.riding || P.driving || P.swimming) return '';
    const r = this.round;
    if (r?.phase === 'collect') return K.hint('interact') + ' ' + (r.end + 1 < A.ends ? 'Collect your arrows for end ' + (r.end + 2) : 'Collect your arrows and total the round');
    if (r) return '';
    if (!this.loaned) return this.nearShed || this.atLine ? K.hint('interact') + ' Borrow a bow from the archery club' : '';
    if (this.atLine) return K.hint('interact') + ' Shoot a round · 3 ends of 6' + (this.best.total ? ' · best ' + this.best.total : '');
    if (this.nearShed) return K.hint('interact') + ' Return the bow';
    return '';
  }

  press() {
    const p = this.prompt;
    if (!p) return false;
    const r = this.round;
    if (r?.phase === 'collect') this.collect();
    else if (!this.loaned) this.borrow();
    else if (this.atLine) this.startRound();
    else this.giveBack('Bow returned. Thanks for shooting with the club!');
    return true;
  }

  borrow() {
    const { paintball, fishing, toast } = this.ctx;
    if (fishing?.equipped) fishing.toggle(false);
    this.loaned = true;
    paintball.lend({ weapons: [CLUB_WEAPONS.bow], empty: 'Out of arrows for this end', fire: (s) => this.fire(s), leave: () => this.giveBack('Bow returned to the club') });
    toast('Recurve bow: hold click to draw, let go to loose. A full draw flies flat to where you aim, a short draw drops. ' + K.text('aim') + ' aims.', 5200);
  }

  giveBack(text) {
    if (!this.loaned) return;
    this.loaned = false;
    this.round = null;
    this.ctx.paintball.endLoan();
    this.ctx.toast(text, 2200);
  }

  startRound() {
    this.rollWind();
    this.clearArrows();
    this.round = { end: 0, ends: [[]], phase: 'shoot', shot: 0 };
    this.ctx.paintball.mag = A.arrows;
    this.ctx.paintball.reloading = 0;
    this.ui.hideCard();
    this.ctx.toast('End 1: six arrows at the ' + A.lanes[0].d + ' m butt (' + laneSide(A.lanes[0]) + ' lane). Take your time.', 3600);
  }

  collect() {
    const r = this.round;
    this.clearArrows();
    if (r.end + 1 >= A.ends) return this.finish();
    r.end++;
    r.ends.push([]);
    r.shot = 0;
    r.phase = 'shoot';
    this.ctx.paintball.mag = A.arrows;
    this.wind.multiplyScalar(0.7 + Math.random() * 0.6).applyAxisAngle(new THREE.Vector3(0, 1, 0), (Math.random() - 0.5) * 0.8);
    const lane = A.lanes[r.end];
    this.ctx.toast('End ' + (r.end + 1) + ': the ' + lane.d + ' m butt (' + laneSide(lane) + ' lane).', 3000);
  }

  finish() {
    const r = this.round;
    const total = r.ends.reduce((s, e) => s + endSum(e), 0);
    const xs = r.ends.flat().filter((a) => a.x).length, tens = r.ends.flat().filter((a) => a.n === 10).length;
    const prev = this.best.total || 0, record = total > prev;
    if (record) {
      this.best = { total, xs };
      saveBest('ubcsim.archery', this.best);
    }
    this.round = null;
    this.ctx.paintball.mag = A.arrows;
    const rows = r.ends.map((e, i) => '<tr><th>' + A.lanes[i].d + ' m</th>' + sortEnd(e).map((a) => '<td class="' + (a.n >= 9 ? 'gold' : '') + '">' + label(a) + '</td>').join('') + '<td><b>' + endSum(e) + '</b></td></tr>').join('');
    this.ui.showCard('<div class="cc-head"><span class="ui-chip sm">Archery</span><b>' + A.name + '</b></div>'
      + '<div class="cc-total"><b>' + total + '</b><span>of ' + A.ends * A.arrows * 10 + ' · ' + tens + ' tens, ' + xs + ' X</span></div>'
      + '<table class="cc-score">' + rows + '</table>'
      + '<div class="cc-best' + (record ? ' new' : '') + '">' + (record ? (prev ? 'New best! Previous ' + prev : 'First round at the club!') : 'Best ' + prev) + '</div>'
      + '<div class="cc-foot">' + K.hint('interact') + ' at the line shoots another round</div>', 20000);
    this.ctx.sound?.chime?.([523, 659, 784]);
    if (total > 0) this.ctx.net?.send('clubscore', { c: 'archery', s: total });
  }

  clearArrows() {
    this.arrows = this.arrows.filter((a) => a.flying);
  }

  aimDistance(eye, dir) {
    const far = eye.clone().addScaledVector(dir, 120);
    let best = null;
    for (const b of this.butts) {
      const h = this.traceButt(b, eye, far);
      if (h && (!best || h.s < best)) best = h.s;
    }
    const w = this.ctx.paintball.world.trace(eye, far);
    if (w && (best == null || w.t < best)) best = w.t;
    return clamp((best ?? 0.5) * 120, 5, 90);
  }

  fire({ eye, dir, muzzle, charge }) {
    const ch = clamp(charge, 0, 1), v = CLUB_WEAPONS.bow.speed + (V_FULL - CLUB_WEAPONS.bow.speed) * ch;
    const D = this.aimDistance(eye, dir);
    const aim = eye.clone().addScaledVector(dir, D);
    const d = aim.sub(muzzle).normalize();
    d.y += (0.5 * A.gravity * D) / (V_FULL * V_FULL);
    d.normalize();
    const r = this.round;
    let scored = false;
    if (r?.phase === 'shoot') {
      if (this.atLine) {
        scored = true;
        r.shot++;
      } else this.ctx.toast('Step up to the shooting line for that arrow to count', 1800);
    }
    if (!r) this.ctx.paintball.mag = A.arrows;
    this.arrows.push({ pos: muzzle.clone(), vel: d.multiplyScalar(v), flying: true, age: 0, scored, end: r?.end ?? -1, q: new THREE.Quaternion() });
    while (this.arrows.length > POOL) this.arrows.shift();
  }

  traceButt(b, a, e) {
    const n = this.f.F, c = b.c;
    const den = (e.x - a.x) * n.x + (e.z - a.z) * n.z;
    if (den <= 1e-9) return null;
    const s = ((c.x - a.x) * n.x + (c.z - a.z) * n.z) / den;
    if (s < 0 || s > 1) return null;
    const px = a.x + (e.x - a.x) * s, py = a.y + (e.y - a.y) * s, pz = a.z + (e.z - a.z) * s;
    const u = (px - c.x) * this.f.R.x + (pz - c.z) * this.f.R.z, w = py - c.y;
    if (Math.abs(u) > BOSS / 2 || Math.abs(w) > BOSS / 2) return null;
    return { s, point: new THREE.Vector3(px, py, pz), u, w, b };
  }

  land(arrow, hit) {
    arrow.flying = false;
    const dir = arrow.vel.clone().normalize();
    arrow.pos.copy(hit.point).addScaledVector(dir, 0.12);
    const r = this.round;
    if (!arrow.scored || !r || arrow.end !== r.end || r.phase !== 'shoot') return;
    let score = { n: 0, x: false };
    if (hit.b && hit.b.i === r.end) {
      const R = hit.b.face, d = Math.hypot(hit.u, hit.w);
      if (d <= R) score = { n: clamp(10 - Math.floor(d / (R / 10)), 1, 10), x: d <= R / 20 };
    }
    r.ends[r.end].push(score);
    this.ui.popup(hit.point, label(score), score.n >= 9);
    const at = hit.point;
    if (hit.b) {
      this.ctx.clubSound.noise(0.08, 'lowpass', 900, 300, 0.22, 0.7, 0, at);
      this.ctx.clubSound.tone('sine', 160, 90, 0.1, 0.12, 0, at);
    }
    if (r.ends[r.end].length >= A.arrows) {
      r.phase = 'collect';
      this.ctx.toast('End ' + (r.end + 1) + ': ' + sortEnd(r.ends[r.end]).map(label).join(' ') + ' = ' + endSum(r.ends[r.end]) + '. Walk up or press ' + K.text('interact') + ' to collect.', 4200);
    }
  }

  step(dt) {
    const world = this.ctx.paintball.world;
    for (const a of this.arrows) {
      if (!a.flying) continue;
      a.age += dt;
      const prev = a.pos.clone();
      a.vel.y -= A.gravity * dt;
      a.vel.x += this.wind.x * A.drift * dt;
      a.vel.z += this.wind.z * A.drift * dt;
      a.pos.addScaledVector(a.vel, dt);
      let hit = null;
      for (const b of this.butts) {
        const h = this.traceButt(b, prev, a.pos);
        if (h && (!hit || h.s < hit.s)) hit = h;
      }
      const w = world.trace(prev, a.pos);
      if (w && (!hit || w.t < hit.s)) hit = { s: w.t, point: w.point, b: null };
      if (hit) this.land(a, hit);
      else if (a.age > 5) {
        a.flying = false;
        a.gone = true;
        if (a.scored && this.round && a.end === this.round.end) this.land(a, { point: a.pos.clone(), b: null });
      }
    }
    this.arrows = this.arrows.filter((a) => !a.gone);
  }

  render() {
    const m = new THREE.Matrix4(), s = new THREE.Vector3(1, 1, 1), Zv = new THREE.Vector3(0, 0, 1), zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < POOL; i++) {
      const a = this.arrows[i];
      if (!a) { this.arrowMesh.setMatrixAt(i, zero); continue; }
      if (a.flying) a.q.setFromUnitVectors(Zv, a.vel.clone().normalize());
      this.arrowMesh.setMatrixAt(i, m.compose(a.pos, a.q, s));
    }
    this.arrowMesh.instanceMatrix.needsUpdate = true;
    const w = this.wind, speed = Math.hypot(w.x, w.z), yaw = Math.atan2(-w.z, w.x);
    for (const b of this.butts) {
      b.flag.rotation.set(0, yaw + Math.sin(this.time * (6 + b.i) + b.i) * 0.12 * speed, -(1 - clamp(speed / 3.5, 0, 1)) * 1.1);
    }
    this.sock.rotation.set(0, yaw + Math.sin(this.time * 3) * 0.05, -(1 - clamp(speed / 3.5, 0, 1)) * 0.9);
  }

  hud() {
    const r = this.round;
    if (!r && !this.loaned) return '';
    const w = this.wind, speed = Math.hypot(w.x, w.z), side = w.x * this.f.R.x + w.z * this.f.R.z, along = w.x * this.f.F.x + w.z * this.f.F.z;
    const windText = speed.toFixed(1) + ' m/s ' + (Math.abs(side) >= Math.abs(along) ? (side > 0 ? 'right to left' : 'left to right') : along > 0 ? 'at your back' : 'in your face');
    if (!r) return '<div class="ch-head"><span>' + A.name + '</span><b>Practice</b></div><div class="ch-sub">Wind ' + windText + ' · ' + K.hint('interact') + ' at the line starts a scored round</div>';
    const lane = A.lanes[r.end];
    const rows = r.ends.map((e, i) => '<tr' + (i === r.end ? ' class="on"' : '') + '><th>' + A.lanes[i].d + ' m</th>' + Array.from({ length: A.arrows }, (_, k) => '<td>' + (e[k] ? label(e[k]) : '') + '</td>').join('') + '<td><b>' + endSum(e) + '</b></td></tr>').join('');
    const total = r.ends.reduce((s, e) => s + endSum(e), 0);
    return '<div class="ch-head"><span>' + A.name + '</span><b>End ' + (r.end + 1) + ' / ' + A.ends + '</b></div>'
      + '<div class="ch-sub">' + lane.d + ' m · ' + laneSide(lane) + ' butt · arrow ' + Math.min(r.shot + 1, A.arrows) + ' of ' + A.arrows + ' · wind ' + windText + '</div>'
      + '<table class="cc-score">' + rows + '<tr class="sum"><th>Total</th><td colspan="' + A.arrows + '"></td><td><b>' + total + '</b></td></tr></table>';
  }

  update(dt) {
    this.time += dt;
    if (this.loaned && this.distance > A.area) this.giveBack('You left the range, so the bow went back to the club');
    if (this.round?.phase === 'collect' && this.atLine === false) {
      const [, d] = this.f.local(this.ctx.player.pos);
      if (d > A.lanes[this.round.end].d - 3) this.collect();
    }
    this.step(dt);
    if (this.distance < 260) this.render();
  }
}
