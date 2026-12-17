import * as THREE from 'three';
import { paintMaterial, readable } from '../../render/paint.js';
import { CLUB_WEAPONS } from './gearmodels.js';
import { Splats } from '../../render/decals.js';
import { heightAt, baseOf } from '../../world/terrain.js';
import { colliders, ARCH, POST } from '../../world/colliders.js';
import { CAIRN as C } from './clubdata.js';
import { Cast, castLook } from '../../npc/cast.js';
import { earn } from '../../economy/wallet.js';
import { frame, merge, post, beam, block, canvasTex, signTexture, clamp, loadBest, saveBest } from '../kit/clubkit.js';
import { mapIcon } from '../../ui/maptiles.js';
import { bindings as K } from '../../core/bindings.js';
import { clock } from '../../core/realtime.js';

const RED = '#c8102e', ROWS = 8, COLS = 6, H = C.shape.h, GROW = 1.03, DAB = 0.27;
const BOT = 0.5 * C.shape.base * GROW, LEAN = (C.shape.base - C.shape.top) * 0.5 * GROW / H, WIDE = Math.sqrt(3);
const FACES = [[0, 1], [WIDE / 2, -0.5], [-WIDE / 2, -0.5]];
const PAINT = { ...CLUB_WEAPONS.paint, name: 'EUS red', mag: C.paint, pods: 0 };
const JACKET = ['#c8102e', '#b30f28', '#d4142f'];

const scienceTexture = () => canvasTex(512, 256, (g, w, h) => {
  g.fillStyle = '#2456b8';
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 70; i++) {
    g.fillStyle = 'rgba(' + (Math.random() < 0.5 ? '20, 50, 140' : '70, 120, 220') + ', 0.35)';
    g.fillRect(Math.random() * w, Math.random() * h, 3 + Math.random() * 6, 20 + Math.random() * 70);
  }
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (let k = 0; k < 3; k++) {
    const x = (k + 0.5) * (w / 3);
    g.fillStyle = '#f3f6ff';
    g.font = '900 ' + (k % 2 ? 34 : 44) + 'px system-ui, sans-serif';
    g.fillText(k % 2 ? 'SCIENCE' : 'SCI', x, h * 0.62);
    g.fillStyle = '#ffd400';
    g.font = '800 22px system-ui, sans-serif';
    g.fillText(k % 2 ? 'WAS HERE' : '#1', x, h * 0.8);
    for (let d = 0; d < 4; d++) g.fillRect(x - 40 + Math.random() * 80, h * 0.66, 4, 12 + Math.random() * 26);
  }
});

const gear = (g, x, y) => {
  g.fillStyle = '#ffd36b';
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    g.fillRect(x + Math.cos(a) * 30 - 7, y + Math.sin(a) * 30 - 7, 14, 14);
  }
  g.beginPath();
  g.arc(x, y, 28, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#c8102e';
  g.beginPath();
  g.arc(x, y, 12, 0, Math.PI * 2);
  g.fill();
};

export class Cairn {
  constructor(ctx, ui) {
    this.ctx = ctx;
    this.ui = ui;
    this.f = frame(C.at, C.heading);
    this.base = new THREE.Vector3(C.at[0], heightAt(C.at[0], C.at[1]), C.at[1]);
    this.best = loadBest('ubcsim.cairn', (v) => { this.best = v; });
    this.job = null;
    this.after = false;
    this.loaned = false;
    this.cells = new Uint8Array(FACES.length * ROWS * COLS);
    this.propMat = paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, flatShading: true }));
    this.coatMat = paintMaterial(new THREE.MeshStandardMaterial({ map: scienceTexture(), roughness: 0.6, flatShading: true }));
    this.signMat = readable(paintMaterial(new THREE.MeshStandardMaterial({ map: signTexture('#c8102e', '#fbf7ee', '#1b1d22', [['EUS', 34, '#ffd36b'], ['ENGINEERING', 28], ['E-WEEK', 28], ['Cairn crew HQ', 20, '#ffe3e6']], gear), roughness: 0.8 })));
    this.beamMat = new THREE.MeshBasicMaterial({ color: '#fff3c4', transparent: true, opacity: 0.14, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    this.splats = new Splats(ctx.scene, 320);
    this.cast = new Cast(ctx, 9);
    this.coatMat.userData.plain = this.signMat.userData.plain = this.beamMat.userData.plain = true;
    this.materials = [this.propMat, this.coatMat, this.signMat, this.beamMat, this.splats.mesh.material, ...this.cast.materials];
    this.build();
    this.crew();
    this.reset();
  }

  build() {
    const { f } = this;
    const { scene } = this.ctx;
    const parts = [];
    const can = (x, d, hex) => {
      const p = f.pt(x, d);
      parts.push([new THREE.CylinderGeometry(0.13, 0.13, 0.3, 10).translate(p.x, p.y + 0.15, p.z), hex]);
      parts.push([new THREE.CylinderGeometry(0.135, 0.135, 0.04, 10).translate(p.x, p.y + 0.3, p.z), '#9aa3ad']);
    };
    can(-1.6, -2.75, RED);
    can(-1.95, -3.0, RED);
    can(-1.25, -3.05, '#d8d2c4');
    parts.push([block(f, -0.8, -2.8, 0.5, 0.06, 0.34, f.pt(-0.8, -2.8).y), '#5a5f68']);
    parts.push([block(f, -0.8, -2.8, 0.38, 0.02, 0.24, f.pt(-0.8, -2.8).y + 0.06), RED]);
    const lamp = f.pt(-4.3, 0.9);
    for (let i = 0; i < 3; i++) {
      const a = f.h + (i * Math.PI * 2) / 3;
      parts.push([beam(new THREE.Vector3(lamp.x + Math.sin(a) * 0.45, lamp.y, lamp.z + Math.cos(a) * 0.45), new THREE.Vector3(lamp.x, lamp.y + 1.7, lamp.z), 0.04, 0.04), '#2b2f36']);
    }
    parts.push([block(f, -4.3, 0.9, 0.42, 0.3, 0.2, lamp.y + 1.7, 0.6), '#f2a900']);
    parts.push([block(f, -4.3, 0.83, 0.34, 0.22, 0.04, lamp.y + 1.74, 0.6), '#fff6d8']);
    const sign = frame(C.hangout, 30).pt(3.2, 0.6);
    const ry = Math.atan2(C.hangout[0] - sign.x, C.hangout[1] - sign.z), ax = Math.cos(ry), az = -Math.sin(ry);
    for (const s of [-0.6, 0.6]) parts.push([post(sign.x + ax * s, sign.y, sign.y + 1.6, sign.z + az * s, 0.04), '#2b2f36']);
    colliders.obb(sign.x, sign.z, ax, az, 0.78, 0.08, sign.y, sign.y + 2.25, POST);
    this.sign = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.94, 0.06), this.signMat);
    this.sign.position.set(sign.x, sign.y + 1.75, sign.z);
    this.sign.rotation.y = ry;
    this.sign.castShadow = true;
    scene.add(this.sign);
    this.mesh = new THREE.Mesh(merge(parts), this.propMat);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    scene.add(this.mesh);
    this.beetle();
    const coat = new THREE.CylinderGeometry(C.shape.top * GROW, C.shape.base * GROW, H * 1.01, 3, 1, true).rotateY(Math.PI).translate(this.base.x, this.base.y + H * 0.505, this.base.z);
    this.coat = new THREE.Mesh(coat, this.coatMat);
    this.coat.visible = false;
    this.coat.castShadow = true;
    scene.add(this.coat);
    this.beam = new THREE.Mesh(new THREE.ConeGeometry(1.1, 7, 14, 1, true).translate(0, -3.5, 0).rotateX(-Math.PI / 2 + 0.18), this.beamMat);
    this.beam.visible = false;
    scene.add(this.beam);
    mapIcon(this.ctx.mapTiles, C.at[0], C.at[1], (g, x, y) => {
      g.fillStyle = RED;
      g.beginPath(); g.moveTo(x, y - 6); g.lineTo(x + 5, y + 4); g.lineTo(x - 5, y + 4); g.closePath(); g.fill();
    });
  }

  beetle() {
    const p = C.esc;
    let cx = 0, cz = 0;
    for (let i = 0; i < p.length; i += 2) { cx += p[i] / 4; cz += p[i + 1] / 4; }
    const y = baseOf({ p }) + C.escH, along = Math.atan2(p[0] - p[6], p[1] - p[7]), yaw = along + 0.35;
    cx += Math.sin(along) * 9;
    cz += Math.cos(along) * 9;
    const dome = (sx, sy, sz, x, yy, z, hex) => [new THREE.SphereGeometry(1, 12, 5, 0, Math.PI * 2, 0, Math.PI / 2).scale(sx, sy, sz).translate(x, yy, z), hex];
    const parts = [
      [new THREE.BoxGeometry(1.56, 0.42, 3.7).translate(0, 0.55, 0), RED],
      [new THREE.BoxGeometry(1.28, 0.36, 1.5).translate(0, 0.94, -0.15), '#26303c'],
      dome(0.7, 0.3, 0.95, 0, 1.1, -0.15, RED),
      dome(0.78, 0.36, 0.95, 0, 0.76, 1.05, RED),
      dome(0.78, 0.4, 1.0, 0, 0.76, -1.2, RED),
      [new THREE.SphereGeometry(0.11, 8, 6).translate(0.5, 0.78, 1.83), '#f3ead8'],
      [new THREE.SphereGeometry(0.11, 8, 6).translate(-0.5, 0.78, 1.83), '#f3ead8'],
      [new THREE.BoxGeometry(1.62, 0.12, 0.14).translate(0, 0.45, 1.9), '#c9d3df'],
      [new THREE.BoxGeometry(1.62, 0.12, 0.14).translate(0, 0.45, -1.9), '#c9d3df'],
    ];
    for (const sx of [-0.74, 0.74]) for (const sz of [-1.2, 1.2]) parts.push([new THREE.CylinderGeometry(0.32, 0.32, 0.22, 12).rotateZ(Math.PI / 2).translate(sx, 0.32, sz), '#1b1d22']);
    const car = new THREE.Mesh(merge(parts.map(([g, hex]) => [g.rotateY(yaw).translate(cx, y, cz), hex])), this.propMat);
    car.castShadow = true;
    this.ctx.scene.add(car);
    colliders.obb(cx, cz, Math.cos(yaw), -Math.sin(yaw), 0.8, 1.9, y, y + 1.4, ARCH);
  }

  crew() {
    const { f, cast } = this;
    const at = (x, d) => f.pt(x, d);
    const jacket = (i) => castLook(i + 3, JACKET[i % 3], i % 2 ? '#1d1f23' : '#24334f');
    this.posts = [at(-3.4, 2.4), at(3.0, -2.6)];
    this.route = [at(7.8, 62), at(7.8, 7), at(3.4, 2.2)];
    this.lookout = cast.add({ name: 'Redjacket Mateo', x: 0, z: 0, look: jacket(0), lines: [
      'We guard the Cairn in shifts. Tonight it is us.',
      'Every faculty tries to paint it. It always ends up red.',
      'Walk right up to the Cairn if you want in on tonight\'s coat.',
    ] });
    this.bucket = cast.add({ name: 'Redjacket Simran', x: 0, z: 0, look: jacket(1), lines: [
      'Rumour is Science bought blue paint. A lot of it.',
      'It is technically night somewhere. Paint fast.',
      'Get the top. Nobody ever gets the top.',
    ] });
    this.guard = cast.add({ name: 'Campus Security', x: 0, z: 0, look: castLook(11, '#c9d93a', '#1c2533'), shown: false, speed: 1.6, lines: [
      'Evening. Just doing my rounds.',
      'Is that fresh paint? Never mind. I did not see anything.',
    ] });
    const [hx, hz] = C.hangout;
    this.lookout.context = () => this.job && (this.guard.shown ? 'I can see Security from here. Don’t count on a long shift.' : 'Main Mall is clear. I’ll keep an eye on it.');
    this.bucket.context = () => this.job && (this.ctx.clubGear.mag < PAINT.mag ? 'Fresh can by my feet if you need it.' : 'Full can? Take a step back and check which faces are still blue.');
    const lines = [
      ['E-Week is the best week. Change my mind.', 'This jacket has more patches than my code has comments.'],
      ['The Beetle on the roof? Never seen it before in my life.', 'We hung a Beetle off a bridge once. Allegedly.'],
      ['APSC 100 taught me teamwork. And how to fake a Gantt chart.', 'Iron Ring ceremony is in March. My pinky is ready.'],
      ['Somebody painted the Cairn blue again? Unacceptable.', 'The jackets get washed never. It is tradition.'],
    ];
    ['Dev', 'Hannah', 'Kofi', 'Yuna'].forEach((name, i) => {
      const a = (i / 4) * Math.PI * 2 + 0.4;
      const x = hx + Math.sin(a) * 1.25, z = hz + Math.cos(a) * 1.25;
      cast.add({ name: 'Redjacket ' + name, x, z, heading: a + Math.PI, look: jacket(i + 2), act: i === 1 ? 'cheer' : 'stand', lines: lines[i] });
    });
  }

  get distance() {
    const P = this.ctx.player.pos;
    return Math.hypot(P.x - this.base.x, P.z - this.base.z);
  }

  get action() {
    const P = this.ctx.player;
    if (P.riding || P.driving || P.swimming) return null;
    const near = this.cast.nearest, d = this.distance, j = this.job;
    if (j) {
      if (near === this.bucket && this.ctx.clubGear.mag < PAINT.mag) return ['Grab a fresh can of EUS red', () => this.refill()];
      if (near) return ['Talk to ' + near.name, () => this.cast.talk(near)];
      return d < 15 ? ['Wrap up and scatter before Security shows', () => this.finish(false)] : null;
    }
    if (d < 3.2) return ['Repaint the Cairn · overnight job' + (this.best.score ? ' · best ' + this.best.score : ''), () => this.start()];
    return near ? ['Talk to ' + near.name, () => this.cast.talk(near)] : null;
  }

  get prompt() {
    const a = this.action;
    return a ? K.hint('interact') + ' ' + a[0] : '';
  }

  get leaving() {
    return this.job ? { name: 'the Cairn job', go: () => this.finish(false) } : null;
  }

  press() {
    const a = this.action;
    if (!a) return false;
    a[1]();
    return true;
  }

  start() {
    const { clubGear: pb, fishing, toast } = this.ctx;
    if (fishing?.equipped) fishing.toggle(false);
    this.reset();
    this.coat.visible = true;
    this.after = true;
    this.saved = pb.stock[PAINT.id];
    this.loaned = true;
    pb.lend({ weapons: [PAINT], empty: 'Out of red. Grab a fresh can from Simran', fire: (s) => this.fire(s), leave: () => this.finish(false) });
    this.job = { t: 0, shots: 0, hits: 0, cans: 1, said: 0 };
    const { f, cast } = this;
    const look = f.pt(4.2, 6.0), can = f.pt(-1.4, -2.2);
    cast.place(this.lookout, look.x, look.z, f.h);
    cast.place(this.bucket, can.x, can.z, Math.atan2(this.base.x - can.x, this.base.z - can.z));
    this.bucket.act = 'paint';
    cast.say(this.lookout, 'Science hit the Cairn. I\'ll watch Main Mall.');
    this.ui.hideCard();
    this.ctx.sound?.chime?.([392, 523]);
  }

  reset() {
    this.cells.fill(0);
    this.splats.clear();
    this.coat.visible = false;
    this.beam.visible = false;
    this.guard.shown = false;
    this.after = false;
    [this.lookout, this.bucket].forEach((n, i) => {
      const p = this.posts[i];
      this.cast.place(n, p.x, p.z, Math.atan2(p.x - this.base.x, p.z - this.base.z));
      n.act = 'stand';
    });
  }

  refill() {
    this.ctx.clubGear.mag = PAINT.mag;
    this.job.cans++;
    this.ctx.clubSound.noise(0.25, 'bandpass', 900, 500, 0.12, 1);
    this.cast.say(this.bucket, ['Fresh can. Go go go.', 'Shake it first. Kidding, no time.', 'That is the good red. Do not waste it.'][this.job.cans % 3], 2400);
  }

  get coverage() {
    return this.cells.reduce((s, c) => s + c, 0) / this.cells.length;
  }

  trace(eye, dir) {
    const ex = eye.x - this.base.x, ey = eye.y - this.base.y, ez = eye.z - this.base.z;
    let best = null;
    FACES.forEach(([nx, nz], k) => {
      const den = nx * dir.x + nz * dir.z + LEAN * dir.y;
      if (den >= -1e-6) return;
      const s = (BOT - (nx * ex + nz * ez + LEAN * ey)) / den;
      if (s <= 0 || (best && s >= best.s)) return;
      const px = ex + dir.x * s, py = ey + dir.y * s, pz = ez + dir.z * s;
      const side = -nz * px + nx * pz;
      if (py < 0 || py > H || Math.abs(side) > (BOT - LEAN * py) * WIDE) return;
      best = { s, k, y: py, side, point: new THREE.Vector3(px + this.base.x, py + this.base.y, pz + this.base.z), normal: new THREE.Vector3(nx, LEAN, nz).normalize() };
    });
    return best;
  }

  fire({ eye, dir, hit }) {
    const j = this.job;
    if (!j) return;
    j.shots++;
    const h = this.trace(eye, dir);
    const wall = hit && Math.hypot(hit.point.x - this.base.x, hit.point.z - this.base.z) > 1.3 ? hit.t * PAINT.range : Infinity;
    if (h && h.s < wall) {
      if (h.s > C.reach) {
        if (j.t - j.said > 3) {
          j.said = j.t;
          this.ctx.toast('Too far · get within ' + C.reach + ' m', 1400);
        }
        return;
      }
      j.hits++;
      this.dab(h, dir);
      return;
    }
    if (hit && hit.kind !== 'water' && hit.t * PAINT.range < 30) this.splats.add(hit.point, hit.normal, RED, 0.45 + Math.random() * 0.2, { along: dir });
  }

  dab(h, dir) {
    this.splats.add(h.point, h.normal, RED, 0.95 + Math.random() * 0.15, { along: dir, bias: 0.02 });
    this.ctx.sound?.splat?.(0.4, 0);
    const before = this.coverage;
    for (let r = 0; r < ROWS; r++) {
      const yc = ((r + 0.5) / ROWS) * H, half = (BOT - LEAN * yc) * WIDE;
      for (let c = 0; c < COLS; c++) {
        const sc = (-1 + ((c + 0.5) * 2) / COLS) * half;
        if (Math.hypot(yc - h.y, sc - h.side) < DAB) this.cells[(h.k * ROWS + r) * COLS + c] = 1;
      }
    }
    const now = this.coverage;
    for (const m of [0.25, 0.5, 0.75, 0.95]) if (before < m && now >= m) this.ui.flash(Math.round(m * 100) + '% red', 900);
  }

  routePoint(p) {
    const pts = this.route, lens = [pts[0].distanceTo(pts[1]), pts[1].distanceTo(pts[2])];
    let s = clamp(p, 0, 1) * (lens[0] + lens[1]);
    const i = s > lens[0] ? 1 : 0;
    if (i) s -= lens[0];
    const a = pts[i], b = pts[i + 1];
    return [a.x + (b.x - a.x) * (s / lens[i]), a.z + (b.z - a.z) * (s / lens[i]), Math.atan2(b.x - a.x, b.z - a.z)];
  }

  step(dt) {
    const j = this.job;
    j.t += dt;
    const left = C.time - j.t, { cast } = this;
    if (j.t >= C.guardAt) {
      const g = this.guard;
      if (!g.shown) {
        g.shown = true;
        g.act = 'walk';
        cast.say(this.lookout, 'Flashlight on Main Mall! Security is doing rounds.');
        this.ctx.clubSound.beep(1200, 0.2);
      }
      const [x, z, heading] = this.routePoint((j.t - C.guardAt) / (C.time - C.guardAt));
      cast.place(g, x, z, heading);
      this.beam.visible = true;
      this.beam.position.set(x + Math.sin(heading) * 0.35, g.y + 1.25, z + Math.cos(heading) * 0.35);
      this.beam.rotation.set(0, heading, 0);
    }
    for (const [at, text] of [[20, 'Twenty seconds! Finish that face!'], [10, 'Ten seconds! Scatter!']]) {
      if (left <= at && left + dt > at) {
        cast.say(this.lookout, text, 3000);
        this.ctx.clubSound.beep(at > 10 ? 1400 : 1800, 0.25);
      }
    }
    if (this.distance > C.area) this.finish(false);
    else if (left <= 0) this.finish(this.distance < C.caught);
  }

  finish(caught) {
    const j = this.job;
    if (!j) return;
    this.job = null;
    this.loaned = false;
    const pb = this.ctx.clubGear;
    pb.endLoan();
    if (this.saved) pb.stock[PAINT.id] = this.saved;
    const cov = this.coverage, full = cov >= 0.95;
    const raw = Math.round(cov * 1000) + (caught ? 0 : 250) + (full ? 250 : 0);
    const score = caught ? Math.round(raw / 2) : raw;
    earn(Math.min(28, score / 50), 'cairn');
    const prev = this.best.score || 0, record = score > prev;
    if (record) {
      this.best = { score, cov };
      saveBest('ubcsim.cairn', this.best);
    }
    const g = this.guard;
    g.act = 'stand';
    this.beam.visible = false;
    this.bucket.act = 'cheer';
    if (g.shown) this.cast.say(g, caught ? 'Again? Every single year.' : 'Huh. Was this not blue an hour ago?', 4200);
    this.cast.say(this.lookout, full ? 'Every face. That is a proper coat.' : cov > 0.6 ? 'Red enough. Mostly.' : 'Science is going to laugh at us.', 4200);
    const rank = score >= 1300 ? 'Redjacket material' : score >= 900 ? 'Iron Ring ready' : score >= 500 ? 'Second-year' : 'Frosh';
    const row = (k, v) => '<li class="ui-row"><span>' + k + '</span><b>' + v + '</b></li>';
    this.ui.showCard('<div class="cc-head"><span class="ui-chip sm">E-Week</span><b>Cairn repaint</b></div>'
      + '<div class="cc-total"><b>' + score + '</b><span>points · ' + rank + '</span></div>'
      + '<ul class="ui-list">' + row('Coverage', Math.round(cov * 100) + '%' + (full ? ' · full coat +250' : '')) + row('Getaway', caught ? 'Caught by Campus Security · half points' : 'Clean · +250')
      + row('Shots on the Cairn', j.hits + ' of ' + j.shots) + row('Cans of red', j.cans) + '</ul>'
      + '<div class="cc-best' + (record ? ' new' : '') + '">' + (record ? (prev ? 'New best! Previous ' + prev : 'First coat on the Cairn!') : 'Best ' + prev) + '</div>'
      + '<div class="cc-foot">' + K.hint('interact') + ' at the Cairn starts another night</div>', 20000);
    this.ctx.sound?.chime?.(caught ? [392, 330, 262] : [523, 659, 784]);
    if (score > 0) this.ctx.net?.send('clubscore', { c: 'cairn', s: score });
  }

  hud() {
    const j = this.job;
    if (!j) return '';
    const cov = this.coverage, left = Math.max(0, C.time - j.t), pb = this.ctx.clubGear;
    const sec = this.guard.shown ? 'Security on Main Mall' : 'Coast is clear';
    return '<div class="ch-head"><span>Cairn repaint</span><b class="ch-time">' + clock(left * 1000) + '</b></div>'
      + '<div class="ch-sub">' + Math.round(cov * 100) + '% EUS red · ' + sec + '</div>'
      + '<div class="ui-meter' + (cov >= 0.95 ? ' good' : '') + '"><i style="width:' + (cov * 100).toFixed(1) + '%"></i></div>'
      + '<div class="ch-stats"><span>Paint <b>' + pb.mag + '</b> / ' + PAINT.mag + '</span><span>' + K.hint('interact') + ' wrap up</span></div>';
  }

  update(dt) {
    const d = this.distance, near = d < 260;
    if (this.job) this.step(dt);
    else if (this.after && d > 150) this.reset();
    this.cast.update(dt, near);
    this.cast.hud(near && this.ctx.state() === 'play');
    this.splats.update(this.ctx.clubGear.splats.uniforms.uLight.value);
  }
}
