import * as THREE from 'three';
import { paintMaterial, readable } from '../../render/paint.js';
import { WALL as W } from './recdata.js';
import { colliders, POST } from '../../world/colliders.js';
import { frame, merge, post, beam, block, solid, canvasTex, ground, clamp, loadBest, saveBest } from '../kit/clubkit.js';
import { mapIcon } from '../../ui/maptiles.js';
import { Crew, fmtClock } from '../kit/venuekit.js';
import { earn } from '../../economy/wallet.js';
import { bindings as K } from '../../core/bindings.js';

const LEGS = { sprint: 'Sprint', swim: 'Swim', bike: 'Bike', wall: 'The Wall' };
const GATE_R = 4.5, START_R = 2.6, HAUL = 1.1;

const wallTexture = () => canvasTex(512, 320, (g, w, h) => {
  g.fillStyle = '#c9a36b';
  g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(90, 60, 30, 0.35)';
  g.lineWidth = 3;
  for (const x of [w / 3, (2 * w) / 3]) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
  g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.stroke();
  g.fillStyle = '#002145';
  g.fillRect(0, 18, w, 92);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#f2a900';
  g.font = '900 64px system-ui, sans-serif';
  g.fillText('STORM THE WALL', w / 2, 66);
  g.fillStyle = '#002145';
  g.font = '800 30px system-ui, sans-serif';
  g.fillText('UBC REC · SINCE 1979', w / 2, 150);
  g.font = '700 22px system-ui, sans-serif';
  g.fillText('12 FT · NO LADDERS · TEAMWORK ONLY', w / 2, 190);
});

const bannerTexture = () => canvasTex(512, 96, (g, w, h) => {
  g.fillStyle = '#002145';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#f2a900';
  g.fillRect(0, h - 10, w, 10);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#ffffff';
  g.font = '900 46px system-ui, sans-serif';
  g.fillText('STORM THE WALL', w / 2, h / 2 - 4);
});

export class StormWall {
  constructor(ctx, ui) {
    this.ctx = ctx;
    this.ui = ui;
    this.loaned = false;
    this.f = frame(W.at, W.heading);
    this.best = loadBest('ubcsim.stormwall', (v) => { this.best = v; });
    this.run = null;
    this.time = 0;
    this.top = this.f.o.y + W.height;
    this.start = new THREE.Vector3(W.start[0], ground(...W.start), W.start[1]);
    this.mid = new THREE.Vector3((W.start[0] + W.at[0]) / 2, 0, (W.start[1] + W.at[1]) / 2);
    this.gates = W.gates.map((g, i) => {
      const prev = i ? W.gates[i - 1].at : W.start;
      const dx = g.at[0] - prev[0], dz = g.at[1] - prev[1], l = Math.hypot(dx, dz);
      return { ...g, p: new THREE.Vector3(g.at[0], ground(...g.at), g.at[1]), dir: new THREE.Vector3(dx / l, 0, dz / l) };
    });
    this.propMat = paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, flatShading: true }));
    this.faceMat = paintMaterial(new THREE.MeshStandardMaterial({ map: wallTexture(), roughness: 0.9 }));
    this.bannerMat = readable(paintMaterial(new THREE.MeshStandardMaterial({ map: bannerTexture(), roughness: 0.8, side: THREE.DoubleSide })));
    this.beaconMat = new THREE.MeshBasicMaterial({ color: '#f2a900', transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide });
    this.materials = [this.propMat, this.faceMat, this.bannerMat, this.beaconMat];
    this.build();
    this.crew = new Crew(ctx, this.people());
    this.materials.push(...this.crew.materials);
    const n = this.crew.npcs;
    this.team = { base: n[7], pull: [n[8], n[9]] };
  }

  build() {
    const { f } = this;
    const { scene } = this.ctx;
    const parts = [];
    const y0 = f.o.y, H = W.height, hw = W.width / 2;
    const ply = '#b48c5a', frameC = '#6b4b2e', steel = '#4a515c', chalk = '#f3f1ea', blue = '#2a7fc9', navy = '#002145', gold = '#f2a900';
    parts.push([block(f, 0, 0, W.width, H, 0.3, y0 - 0.2), ply]);
    solid(f, 0, 0, W.width, 0.3, y0 - 0.2, this.top);
    parts.push([block(f, 0, 0.15 + W.deck / 2, W.width, 0.2, W.deck, this.top - 0.2), frameC]);
    solid(f, 0, 0.15 + W.deck / 2, W.width, W.deck, this.top - 0.2, this.top);
    for (const x of [-hw + 0.1, hw - 0.1]) {
      parts.push([block(f, x, 0.15 + W.deck - 0.1, 0.16, H, 0.16, y0), frameC]);
      solid(f, x, 0.15 + W.deck - 0.1, 0.18, 0.18, y0 - 0.2, this.top - 0.2, POST);
      const a = f.pt(x, 0.15 + W.deck), b = f.pt(x, 0.15 + W.deck);
      a.y = this.top + 1.0;
      b.y = this.top;
      parts.push([beam(b, a, 0.06, 0.06), steel]);
    }
    const ra = f.pt(-hw + 0.1, 0.15 + W.deck), rb = f.pt(hw - 0.1, 0.15 + W.deck);
    ra.y = rb.y = this.top + 1.0;
    parts.push([beam(ra, rb, 0.06, 0.06), steel]);
    const steps = 12, rise = H / steps, run = 0.42, sx = hw - 0.8;
    for (let i = 0; i < steps; i++) {
      const d = 0.15 + W.deck + run * (i + 0.5), top = this.top - rise * (i + 1);
      parts.push([block(f, sx, d, 1.4, rise, run, top), frameC]);
      solid(f, sx, d, 1.4, run, top - 0.1, top + rise);
    }
    for (const s of [-1, 1]) {
      for (let d = -24; d < -0.6; d += 2) {
        const a = f.pt(s * hw, d), b = f.pt(s * hw, d + 1.2);
        a.y += 0.03;
        b.y += 0.03;
        parts.push([beam(a, b, 0.08, 0.02), chalk]);
      }
    }
    for (let x = -hw; x < hw; x += 0.6) {
      const a = f.pt(x, -24), b = f.pt(x + 0.3, -24);
      a.y += 0.03;
      b.y += 0.03;
      parts.push([beam(a, b, 0.12, 0.02), gold]);
    }
    const sq = this.start;
    for (const [ax, az, bx, bz] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) {
      const a = sq.clone().add(new THREE.Vector3(ax * 1.6, 0.03, az * 1.6)), b = sq.clone().add(new THREE.Vector3(bx * 1.6, 0.03, bz * 1.6));
      a.y = ground(a.x, a.z) + 0.03;
      b.y = ground(b.x, b.z) + 0.03;
      parts.push([beam(a, b, 0.1, 0.02), chalk]);
    }
    const [la, lb] = W.lane.map(([x, z]) => new THREE.Vector3(x, 0, z));
    const ld = lb.clone().sub(la), len = ld.length();
    ld.normalize();
    const side = new THREE.Vector3(-ld.z, 0, ld.x);
    for (let s = 0; s < len; s += 1.2) {
      const p = la.clone().addScaledVector(ld, s);
      const q = la.clone().addScaledVector(ld, Math.min(len, s + 1.2));
      p.y = ground(p.x, p.z) + 0.025;
      q.y = ground(q.x, q.z) + 0.025;
      parts.push([beam(p, q, 2.4, 0.015), blue]);
      for (const o of [-1.25, 1.25]) {
        const r = p.clone().addScaledVector(side, o);
        r.y = ground(r.x, r.z) + 0.04;
        parts.push([new THREE.SphereGeometry(0.09, 6, 4).scale(1, 0.5, 1).translate(r.x, r.y, r.z), (s / 1.2) % 2 ? '#d8282f' : '#f3f1ea']);
      }
    }
    this.banners = [];
    for (const g of this.gates) {
      const n = new THREE.Vector3(-g.dir.z, 0, g.dir.x);
      const ends = [-1, 1].map((s) => g.p.clone().addScaledVector(n, (s * g.w) / 2));
      for (const e of ends) {
        e.y = ground(e.x, e.z);
        parts.push([post(e.x, e.y, e.y + 3.3, e.z, 0.07), navy]);
        colliders.box(e.x, e.z, 0.08, 0.08, e.y - 0.2, e.y + 3.3, POST);
      }
      const m = new THREE.Mesh(new THREE.PlaneGeometry(g.w, 0.7), this.bannerMat);
      m.position.set(g.p.x, Math.max(ends[0].y, ends[1].y) + 2.95, g.p.z);
      m.rotation.y = Math.atan2(g.dir.x, g.dir.z);
      scene.add(m);
      this.banners.push(m);
    }
    const rack = new THREE.Vector3(W.rack[0], ground(...W.rack), W.rack[1]);
    const rd = this.gates[2].p.clone().sub(this.gates[1].p).setY(0).normalize();
    for (let i = -1; i <= 1; i++) {
      const c = rack.clone().addScaledVector(rd, i * 0.8);
      const ny = new THREE.Vector3(-rd.z, 0, rd.x);
      for (const s of [-0.35, 0.35]) {
        const p = c.clone().addScaledVector(ny, s);
        parts.push([post(p.x, rack.y, rack.y + 0.8, p.z, 0.03), steel]);
        colliders.box(p.x, p.z, 0.04, 0.04, rack.y - 0.2, rack.y + 0.8, POST);
      }
      const a = c.clone().addScaledVector(ny, -0.35), b = c.clone().addScaledVector(ny, 0.35);
      a.y = b.y = rack.y + 0.8;
      parts.push([beam(a, b, 0.06, 0.06), steel]);
    }
    this.mesh = new THREE.Mesh(merge(parts), this.propMat);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    scene.add(this.mesh);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(W.width - 0.1, H - 0.1), this.faceMat);
    const fp = f.pt(0, -0.16);
    face.position.set(fp.x, y0 + H / 2 - 0.15, fp.z);
    face.rotation.y = f.h + Math.PI;
    scene.add(face);
    this.beacon = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 6, 20, 1, true), this.beaconMat);
    this.beacon.visible = false;
    scene.add(this.beacon);
    mapIcon(this.ctx.mapTiles, W.at[0], W.at[1], (g, x, y) => {
      g.fillStyle = '#002145';
      g.fillRect(x - 5, y - 4, 10, 8);
      g.fillStyle = '#f2a900';
      g.fillRect(x - 5, y - 4, 10, 2.5);
    });
  }

  people() {
    const { f } = this;
    const at = (x, d) => { const p = f.pt(x, d); return [p.x, p.z]; };
    const g0 = this.gates[0].at, g1 = this.gates[1].at, wallFront = at(0, -8);
    const off = (p, dx, dz) => [p[0] + dx, p[1] + dz];
    return [
      { name: 'Coach Rita', act: 'stand', at: off(W.start, 3, 1), face: W.start, shirt: '#f2a900', lines: ['Storm the Wall has been a UBC Rec tradition since 1979!', 'Sprint, swim, bike, then the wall. Your team is waiting at the SRC.', 'Step into the chalk box and press ' + K.text('interact') + ' when you are ready.'] },
      { name: 'Dev', act: 'cheer', at: off(g0, 4.8, -1), face: g0, lines: ['Tag! Swim leg, go go go!', 'Swimmers usually do this leg in the Aquatic Centre. Today it is a dry lane.'] },
      { name: 'Mina', act: 'cheer', at: off(g1, -3.5, 4.5), face: g1, lines: ['Your bike is on the rack. Ride it!', 'Helmet on, eyes up, and do not take out a spectator.'] },
      { name: 'Jas', act: 'cheer', at: at(-6, -20), face: at(0, -20), lines: ['Go go go!', 'My team did this last year. My arms still remember.'] },
      { name: 'Omar', act: 'cheer', at: at(-6.4, -12), face: at(0, -12), lines: ['Hit that wall!', 'There is a costume category. Somebody came as a banana.'] },
      { name: 'Lena', act: 'cheer', at: at(5.2, -14), face: at(0, -14), lines: ['You got this!', 'Eight thousand students do intramurals here every year.'] },
      { name: 'Felix', act: 'cheer', at: at(5.6, -6), face: wallFront, lines: ['Up and over!', 'The record teams take this wall in seconds.'] },
      { name: 'Gabe', act: 'kneel', at: at(0.9, -0.9), face: at(0.9, -6), lines: ['Step on my hands and go!', 'Run at the wall and press ' + K.text('interact') + '. We will haul you up.'] },
      { name: 'Tariq', act: 'kneel', lift: W.height, at: at(-1.1, 0.75), face: at(-1.1, -4), lines: ['Grab my hands! We will haul you up!', 'Twelve feet of plywood. You have got this.'] },
      { name: 'Bea', act: 'kneel', lift: W.height, at: at(1.3, 0.75), face: at(1.3, -4), lines: ['Our team name is Wall-E and the Climbers. Do not ask.', 'The Ironman division does the whole relay solo. Absolute legends.'] },
    ];
  }

  get dist() {
    const P = this.ctx.player.pos;
    return Math.hypot(P.x - this.mid.x, P.z - this.mid.z);
  }

  get atStart() {
    const P = this.ctx.player.pos;
    return Math.hypot(P.x - this.start.x, P.z - this.start.z) < START_R;
  }

  get atWall() {
    const [x, d] = this.f.local(this.ctx.player.pos);
    return Math.abs(x) < W.width / 2 - 0.2 && d > -2.8 && d < -0.1 && this.ctx.player.pos.y < this.f.o.y + 1.5;
  }

  get onDeck() {
    const [x, d] = this.f.local(this.ctx.player.pos);
    return Math.abs(x) < W.width / 2 + 0.2 && d > -0.2 && d < 0.4 + W.deck && this.ctx.player.pos.y > this.top - 0.4;
  }

  get prompt() {
    const P = this.ctx.player;
    if (P.driving || P.swimming || P.riding || this.dist > W.area) return '';
    const r = this.run;
    if (r?.phase === 'count') return '';
    if (this.atWall && !this.ctx.trav?.mantle) return K.hint('interact') + ' Get hauled over by your team';
    if (r?.phase === 'live') return '';
    if (this.atStart) return K.hint('interact') + ' Start the Storm the Wall relay' + (this.best.t ? ' · best ' + fmtClock(this.best.t) : '');
    return this.crew.prompt;
  }

  press() {
    if (!this.prompt) return false;
    if (this.atWall) this.haul();
    else if (this.atStart && this.run?.phase !== 'live') this.begin();
    else this.crew.talk();
    return true;
  }

  haul() {
    const trav = this.ctx.trav;
    if (!trav) return;
    const [x] = this.f.local(this.ctx.player.pos);
    const p = this.f.pt(clamp(x, -W.width / 2 + 0.6, W.width / 2 - 0.6), 0.15 + W.deck * 0.45);
    trav.hoist(p.x, this.top, p.z, HAUL);
    this.team.base.thr = 2;
    for (const n of this.team.pull) n.thr = 2;
    this.crew.say(this.team.pull[0], 'Heave!', 1400);
    this.ctx.clubSound.noise(0.25, 'lowpass', 700, 300, 0.08, 0.7);
  }

  begin() {
    this.ui.hideCard();
    this.run = { phase: 'count', t: 0, last: 3, gate: 0, leg: 'sprint', splits: [], legAt: 0 };
    this.ui.flash('3', 900);
    this.ctx.clubSound.beep(880, 0.15);
    this.crew.say(this.crew.npcs[0], 'Runners ready...');
  }

  stop(text) {
    this.run = null;
    this.beacon.visible = false;
    this.ctx.toast(text, 2400);
  }

  split(next) {
    const r = this.run;
    r.splits.push([LEGS[r.leg], r.t - r.legAt]);
    r.legAt = r.t;
    r.leg = next;
    this.ui.flash(LEGS[next] + '!', 900);
    this.ctx.clubSound.tone('square', 1320, 1320, 0.12, 0.05);
  }

  rack() {
    const { bike } = this.ctx;
    if (!bike) return;
    const rd = this.gates[2].p.clone().sub(this.gates[1].p).setY(0).normalize();
    bike.pos.set(W.rack[0] + rd.z * 1.2, 0, W.rack[1] - rd.x * 1.2);
    bike.pos.y = ground(bike.pos.x, bike.pos.z);
    bike.heading = Math.atan2(rd.x, rd.z);
    bike.speed = 0;
    this.ctx.toast('Bike leg · ' + K.text('interact') + ' to ride', 2000);
  }

  finish() {
    const r = this.run;
    r.splits.push([LEGS.wall, r.t - r.legAt]);
    const total = r.t, prev = this.best.t, record = prev == null || total < prev;
    earn(18, 'stormwall');
    if (record) {
      this.best = { t: total, splits: r.splits };
      saveBest('ubcsim.stormwall', this.best);
    }
    r.phase = 'done';
    r.done = this.time;
    this.beacon.visible = false;
    this.ctx.sound.chime?.([523, 659, 784, 1047]);
    this.crew.say(this.team.pull[1], record ? 'Team record! Somebody ring the bell!' : 'Over the wall! Great run!', 3200);
    const row = (k, v, on) => '<li class="ui-row' + (on ? ' on' : '') + '"><span>' + k + '</span><b>' + v + '</b></li>';
    const board = [...W.rivals.map(([name, t]) => ({ name, t })), { name: 'Your team', t: total, you: true }].sort((a, b) => a.t - b.t);
    this.ui.showCard('<div class="cc-head"><span class="ui-chip sm">UBC Rec</span><b>Storm the Wall</b></div>'
      + '<div class="cc-total"><b>' + fmtClock(total) + '</b><span>place ' + (board.findIndex((b) => b.you) + 1) + ' of ' + board.length + '</span></div>'
      + '<ul class="ui-list">' + r.splits.map(([k, v]) => row(k, fmtClock(v))).join('') + '</ul>'
      + '<ul class="ui-list">' + board.map((b, i) => row((i + 1) + '. ' + b.name, fmtClock(b.t), b.you)).join('') + '</ul>'
      + '<div class="cc-best' + (record ? ' new' : '') + '">' + (record ? (prev != null ? 'New best! Previous ' + fmtClock(prev) : 'First wall stormed!') : 'Best ' + fmtClock(prev)) + '</div>'
      + '<div class="cc-foot">Run it again from the chalk box on Athletes Walk</div>', 20000);
  }

  step(dt) {
    const r = this.run;
    if (!r || r.phase === 'done') return;
    const P = this.ctx.player;
    if (r.phase === 'count') {
      r.t += dt;
      if (!this.atStart) return this.stop('False start. Wait for the whistle in the chalk box.');
      const left = 3 - Math.floor(r.t);
      if (left !== r.last && left > 0) { r.last = left; this.ui.flash(String(left), 900); this.ctx.clubSound.beep(880, 0.15); }
      if (r.t >= 3) {
        Object.assign(r, { phase: 'live', t: 0 });
        this.ui.flash('Go!', 700);
        this.ctx.clubSound.tone('square', 2600, 2400, 0.4, 0.06);
      }
      return;
    }
    r.t += dt;
    if (P.driving || this.dist > W.area) return this.stop('Relay abandoned. Your team is very understanding.');
    if (r.t > 300) return this.stop('Five minutes? Your team went for bubble tea.');
    if (r.leg === 'wall') {
      if (this.onDeck) this.finish();
      return;
    }
    const g = this.gates[r.gate];
    if (Math.hypot(P.pos.x - g.p.x, P.pos.z - g.p.z) < GATE_R && Math.abs(P.pos.y - g.p.y) < 3) {
      if (g.leg === 'bike' && !P.riding) return this.warn('Ride through the bike gates');
      if (g.leg !== 'bike' && P.riding) return this.warn('No bikes until the bike leg');
      r.gate++;
      if (g.leg === 'sprint') this.split('swim');
      else if (g.leg === 'swim') { this.split('bike'); this.rack(); }
      else if (r.gate >= this.gates.length) this.split('wall');
      else this.ctx.clubSound.tone('square', 990, 990, 0.08, 0.04);
    }
  }

  warn(text) {
    if (this.time - (this.warned || 0) < 2) return;
    this.warned = this.time;
    this.ctx.toast(text, 1400);
  }

  hud() {
    const r = this.run;
    if (!r || (r.phase === 'done' && this.time - r.done > 8)) return '';
    const P = this.ctx.player.pos, next = r.leg === 'wall' ? null : this.gates[r.gate];
    const target = next ? next.p : this.f.o;
    const far = Math.round(Math.hypot(P.x - target.x, P.z - target.z));
    const legs = ['sprint', 'swim', 'bike', 'wall'], idx = legs.indexOf(r.leg);
    return '<div class="ch-head"><span>Storm the Wall · ' + (r.phase === 'done' ? 'finished' : LEGS[r.leg]) + '</span><b class="ch-time">' + fmtClock(r.phase === 'count' ? 0 : r.t) + '</b></div>'
      + '<div class="ch-sub">' + (r.phase === 'count' ? 'On the whistle…' : r.phase === 'done' ? 'Over the wall!' : next ? 'Next: ' + next.label + ' · ' + far + ' m' : 'Run at the wall · ' + K.hint('interact') + ' for a team haul') + '</div>'
      + '<div class="ui-meter"><i style="width:' + Math.round(((r.phase === 'done' ? 4 : idx) / 4) * 100) + '%"></i></div>'
      + '<div class="ch-stats"><span>Leg <b>' + Math.min(4, idx + 1) + '</b> / 4</span><span>Best <b>' + (this.best.t ? fmtClock(this.best.t) : '—') + '</b></span></div>';
  }

  update(dt) {
    this.time += dt;
    this.step(dt);
    if (this.dist > W.area) {
      if (this.shown) { this.crew.hide(); this.shown = false; }
      return;
    }
    this.shown = true;
    const r = this.run;
    if (r?.phase === 'live') {
      const t = r.leg === 'wall' ? this.f.pt(0, -1.5) : this.gates[r.gate].p;
      this.beacon.visible = true;
      this.beacon.position.set(t.x, t.y + 3, t.z);
      this.beaconMat.opacity = 0.22 + 0.12 * Math.sin(this.time * 4);
    }
    for (const n of [this.team.base, ...this.team.pull]) n.thr = Math.max(0, n.thr - dt * 1.6);
    this.crew.update(dt, this.ctx.camera, this.ctx.state() === 'play');
  }
}
