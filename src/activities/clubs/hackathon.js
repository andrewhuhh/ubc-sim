import * as THREE from 'three';
import { paintMaterial } from '../../render/paint.js';
import { POST } from '../../world/colliders.js';
import { HACKATHON as C } from './clubdata.js';
import { Cast, castLook } from '../../npc/cast.js';
import { earn } from '../../economy/wallet.js';
import { frame, merge, post, block, solid, canvasTex, clamp, loadBest, saveBest } from '../kit/clubkit.js';
import { mapIcon } from '../../ui/maptiles.js';
import { bindings as K } from '../../core/bindings.js';
import { clock } from '../../core/realtime.js';
import { icon, drawIcon } from '../../ui/kit/icons.js';

const STATIONS = {
  laptop: { at: [2.4, 0.4], name: 'your laptop' },
  rack: { at: [7.2, -0.8], name: 'the build server' },
  board: { at: [-4.6, -2.0], name: 'the whiteboard' },
  ta: { at: [-1.5, -1.6], name: 'the TA' },
  pizza: { at: [-6.0, 2.6], name: 'the pizza table' },
};
const JOBS = [
  ['laptop', 'Build failing: missing semicolon', 'Found the semicolon. It was in a comment.'],
  ['laptop', 'Segfault in main()', 'Explained it to the rubber duck. Off by one.'],
  ['rack', 'Flaky test: test_timezone_vancouver', 'Re-ran CI. Green. Nobody touch anything.'],
  ['rack', 'CI runner out of disk', 'Deleted node_modules. Freed 9 GB.'],
  ['board', 'Merge conflict in package-lock.json', 'Drew the git graph until it made sense.'],
  ['board', 'Judges want an architecture diagram', 'Three boxes, two arrows, one cloud. Perfect.'],
  ['ta', 'Racket error: missing parenthesis', 'The TA counted the parens. There were 47.'],
  ['ta', 'Is Stack Overflow a citation?', 'The TA said yes. Sort of.'],
  ['pizza', 'Team morale critically low', 'Pizza deployed. Morale restored.'],
  ['pizza', 'Teammate is hangry', 'Fed Jun. He has stopped growling.'],
];
const KEYS = Object.keys(STATIONS), REACH = 1.8, BUILD = 1337;
const prize = (s) => (s >= 1400 ? 'Grand prize: mechanical keyboards' : s >= 1000 ? 'Best Use of Duct Tape' : s >= 600 ? 'Most Commits After 3 a.m.' : 'Participation sticker');

const boardTexture = () => canvasTex(256, 144, (g, w, h) => {
  g.fillStyle = '#f7f7f2';
  g.fillRect(0, 0, w, h);
  g.strokeStyle = '#2a6fdb';
  g.lineWidth = 3;
  g.font = '700 13px system-ui, sans-serif';
  g.fillStyle = '#2a6fdb';
  for (const [x, y, t] of [[14, 20, 'frontend'], [100, 20, 'API'], [180, 20, 'DB?']]) {
    g.strokeRect(x, y, 62, 30);
    g.fillText(t, x + 8, y + 20);
  }
  g.beginPath();
  g.moveTo(76, 35); g.lineTo(100, 35); g.moveTo(162, 35); g.lineTo(180, 35);
  g.stroke();
  g.strokeStyle = '#d8282f';
  g.beginPath();
  g.moveTo(20, 100); g.lineTo(120, 100); g.lineTo(150, 80); g.moveTo(60, 100); g.lineTo(90, 124); g.lineTo(150, 124); g.lineTo(150, 80);
  g.stroke();
  g.fillStyle = '#d8282f';
  g.fillText('main', 20, 92);
  g.fillText('pls-work-v3', 150, 74);
  g.fillStyle = '#1b1d22';
  g.fillText('TODO: sleep', 168, 128);
});

export class Hackathon {
  constructor(ctx, ui) {
    this.ctx = ctx;
    this.ui = ui;
    this.f = frame(C.at, C.heading);
    this.best = loadBest('ubcsim.hackathon', (v) => { this.best = v; });
    this.game = null;
    this.loaned = false;
    this.drawn = -1;
    this.stations = Object.fromEntries(KEYS.map((k) => {
      const [x, d] = STATIONS[k].at;
      return [k, { ...STATIONS[k], key: k, p: this.f.pt(x, d) }];
    }));
    this.screenTex = canvasTex(512, 288, () => {});
    this.propMat = paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, flatShading: true }));
    this.screenMat = paintMaterial(new THREE.MeshStandardMaterial({ map: this.screenTex, emissive: '#ffffff', emissiveMap: this.screenTex, emissiveIntensity: 0.55, roughness: 0.5 }));
    this.boardMat = paintMaterial(new THREE.MeshStandardMaterial({ map: boardTexture(), roughness: 0.4 }));
    this.markMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    this.cast = new Cast(ctx, 6);
    this.materials = [this.propMat, this.screenMat, this.boardMat, this.markMat, ...this.cast.materials];
    this.build();
    this.crew();
    this.drawScreen();
  }

  build() {
    const { f } = this;
    const { scene } = this.ctx;
    const parts = [];
    const tilt = (w, h, d, x, dd, y, rx, hex) => {
      const p = f.pt(x, dd);
      parts.push([new THREE.BoxGeometry(w, h, d).rotateX(rx).rotateY(f.h).translate(p.x, y ?? p.y, p.z), hex]);
    };
    const legs = (x, d, w, depth, top) => {
      for (const sx of [-1, 1]) for (const sd of [-1, 1]) {
        const p = f.pt(x + sx * (w / 2 - 0.06), d + sd * (depth / 2 - 0.06));
        parts.push([post(p.x, p.y, top, p.z, 0.025), '#4a515c']);
      }
    };
    const table = (x, d, w, depth, hex) => {
      const top = f.pt(x, d).y + 0.72;
      parts.push([block(f, x, d, w, 0.04, depth, top), hex]);
      legs(x, d, w, depth, top);
      solid(f, x, d, w, depth, top - 0.72, top + 0.04);
      return top;
    };
    const chair = (x, d) => {
      const y = f.pt(x, d).y;
      parts.push([block(f, x, d, 0.42, 0.05, 0.42, y + 0.42), '#1f2a44']);
      parts.push([block(f, x, d + 0.2, 0.42, 0.42, 0.04, y + 0.47), '#1f2a44']);
      parts.push([post(f.pt(x, d).x, y, y + 0.42, f.pt(x, d).z, 0.03), '#4a515c']);
    };
    const laptop = (x, d, top, hex) => {
      tilt(0.34, 0.018, 0.24, x, d, top + 0.05, 0, '#2b2f36');
      tilt(0.34, 0.22, 0.014, x, d - 0.12, top + 0.17, -0.25, hex);
    };
    const ta = table(-3.4, -0.6, 2.4, 0.8, '#e9e4d8'), tb = table(3.0, -0.6, 2.4, 0.8, '#e9e4d8');
    for (const x of [-4.0, -2.8]) { chair(x, 0.25); laptop(x, -0.55, ta, '#7fd1ff'); }
    for (const x of [2.4, 3.6]) { chair(x, 0.25); laptop(x, -0.55, tb, x < 3 ? '#a6ffb3' : '#7fd1ff'); }
    for (const [x, d, hex] of [[-3.4, -0.85, '#ff7a00'], [-2.2, -0.4, '#2ec4b6'], [3.0, -0.8, '#1b1d22'], [4.1, -0.4, '#d8282f']]) {
      const p = f.pt(x, d);
      parts.push([new THREE.CylinderGeometry(0.033, 0.033, 0.13, 8).translate(p.x, ta + 0.11, p.z), hex]);
    }
    const duck = f.pt(1.95, -0.45);
    parts.push([new THREE.SphereGeometry(0.075, 8, 6).scale(1, 0.8, 1.3).translate(duck.x, tb + 0.1, duck.z), '#ffd400']);
    parts.push([new THREE.SphereGeometry(0.05, 8, 6).translate(duck.x, tb + 0.19, duck.z + 0.05), '#ffd400']);
    parts.push([new THREE.ConeGeometry(0.02, 0.05, 6).rotateX(Math.PI / 2).translate(duck.x, tb + 0.185, duck.z + 0.11), '#ff7a00']);
    const pz = table(-6.0, 1.8, 1.2, 0.6, '#c9a36b');
    for (const [x, d, n] of [[-6.25, 1.75, 3], [-5.7, 1.85, 1]]) parts.push([block(f, x, d, 0.42, 0.05 * n, 0.42, pz + 0.04), '#f3ead8']);
    for (let i = 0; i < 5; i++) {
      const p = f.pt(-6.5 + i * 0.12, 2.0);
      parts.push([new THREE.CylinderGeometry(0.033, 0.033, 0.13, 8).translate(p.x, pz + 0.105, p.z), ['#2a6fdb', '#c0c6cf', '#2a6fdb', '#6dff2e', '#c0c6cf'][i]]);
    }
    const rack = f.pt(7.2, -1.6);
    parts.push([block(f, 7.2, -1.6, 0.6, 1.25, 0.6, rack.y), '#2b2f36']);
    for (let i = 0; i < 5; i++) parts.push([block(f, 7.2, -1.29, 0.5, 0.025, 0.02, rack.y + 0.2 + i * 0.2), i % 2 ? '#6dff2e' : '#2ec4b6']);
    solid(f, 7.2, -1.6, 0.6, 0.6, rack.y, rack.y + 1.25);
    const scr = f.pt(0, -3.6);
    for (const x of [-1.3, 1.3]) {
      const p = f.pt(x, -3.6);
      parts.push([post(p.x, p.y, p.y + 2.5, p.z, 0.05), '#2b2f36']);
    }
    solid(f, 0, -3.6, 2.9, 0.2, scr.y, scr.y + 2.6, POST);
    const wb = f.pt(-4.6, -2.9);
    for (const x of [-5.4, -3.8]) {
      const p = f.pt(x, -2.9);
      parts.push([post(p.x, p.y, p.y + 1.9, p.z, 0.03), '#9aa3ad']);
    }
    solid(f, -4.6, -2.9, 1.8, 0.2, wb.y, wb.y + 1.95, POST);
    this.mesh = new THREE.Mesh(merge(parts), this.propMat);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    scene.add(this.mesh);
    this.screen = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.58, 0.08), this.screenMat);
    this.screen.position.set(scr.x, scr.y + 1.7, scr.z);
    this.screen.rotation.y = f.h;
    this.board = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.0, 0.04), this.boardMat);
    this.board.position.set(wb.x, wb.y + 1.35, wb.z);
    this.board.rotation.y = f.h;
    this.marks = new THREE.InstancedMesh(new THREE.ConeGeometry(0.17, 0.42, 8).rotateX(Math.PI), this.markMat, KEYS.length);
    this.marks.frustumCulled = false;
    const zero = new THREE.Matrix4().makeScale(0, 0, 0), c = new THREE.Color();
    KEYS.forEach((_, i) => { this.marks.setMatrixAt(i, zero); this.marks.setColorAt(i, c.set('#f2a900')); });
    for (const o of [this.screen, this.board]) o.castShadow = true;
    scene.add(this.screen, this.board, this.marks);
    mapIcon(this.ctx.mapTiles, C.at[0], C.at[1], (g, x, y) => {
      g.fillStyle = '#002145';
      g.font = '800 9px system-ui, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('</>', x, y + 0.5);
    });
  }

  crew() {
    const { f, cast } = this;
    const add = (name, x, d, heading, look, act, lines, seat = 0) => {
      const p = f.pt(x, d);
      return cast.add({ name, x: p.x, z: p.z, heading, look, act, lines, seat });
    };
    const back = f.h + Math.PI;
    add('Priya', -4.0, 0.25, back, castLook(21, '#002145', '#2d3340'), 'type', ['My code compiles. I am scared.', 'We are pivoting to blockchain. Again.', 'CPSC 110 taught me everything is a list. Everything.'], 0.46);
    add('Jun', -2.8, 0.25, back, castLook(22, '#3b3f46', '#24334f'), 'type', ['Who wrote this? Oh. Me. Twenty minutes ago.', 'Four energy drinks in. I can hear colours.', 'The X-wing labs were full, so we hack outside.'], 0.46);
    add('Aiko', 3.6, 0.25, back, castLook(23, '#8a5a9e', '#1d1f23'), 'type', ['It works on my machine.', 'Our demo is a slide deck and a prayer.', 'Do not touch the duck. The duck is load-bearing.'], 0.46);
    this.pacer = add('Liam', -1, 3.0, f.h + Math.PI / 2, castLook(24, '#4f86b8', '#3c4f6e'), 'walk', ['Yes Mom, I am eating. Pizza counts.', 'No, it is not a party. It is a hackathon.', 'I will sleep after judging. Probably.']);
    this.pacer.speed = 0.9;
    this.ta = add('Nadia (TA)', -1.5, -2.4, f.h, castLook(25, '#f2a900', '#2d3340'), 'stand', ['Office hours are now, apparently.', 'Have you tried reading the whole error message?', 'I cannot give you the answer, but line 42 looks lonely.', 'PrairieLearn is not down. Refresh.']);
    this.ta.context = () => {
      if (!this.game) return;
      const job = this.game.jobs[0];
      return job ? 'Start with ' + this.stations[job.station].name + '. Read the first error, not the last one.' : 'Green across the board. Good time to breathe.';
    };
    this.pacer.context = () => this.game && (this.game.t > C.time - 15 ? 'Can somebody stall the judges? I mean, welcome the judges?' : 'If anyone needs me, I’m practising the demo out loud.');
  }

  get here() {
    const P = this.ctx.player.pos;
    return Math.hypot(P.x - this.f.o.x, P.z - this.f.o.z);
  }

  station() {
    const P = this.ctx.player.pos;
    let best = REACH, out = null;
    for (const k of KEYS) {
      const s = this.stations[k], d = Math.hypot(P.x - s.p.x, P.z - s.p.z);
      if (d < best) { best = d; out = s; }
    }
    return out;
  }

  get action() {
    const P = this.ctx.player;
    if (P.riding || P.driving || P.swimming) return null;
    const near = this.cast.nearest, g = this.game;
    if (g) {
      const s = this.station(), job = s && g.jobs.find((j) => j.station === s.key);
      if (job) return ['Fix: ' + job.text, () => this.fix(job)];
      return near ? ['Talk to ' + near.name, () => this.cast.talk(near)] : null;
    }
    if (near) return ['Talk to ' + near.name, () => this.cast.talk(near)];
    return this.here < 7 ? ['Join the hack: fix the build before judging' + (this.best.score ? ' · best ' + this.best.score : ''), () => this.start()] : null;
  }

  get prompt() {
    const a = this.action;
    return a ? K.hint('interact') + ' ' + a[0] : '';
  }

  press() {
    const a = this.action;
    if (!a) return false;
    a[1]();
    return true;
  }

  start() {
    this.game = { t: 0, jobs: [], next: 0, fixed: 0, missed: 0, score: 0 };
    this.loaned = true;
    this.ui.hideCard();
    this.ctx.sound?.chime?.([523, 659]);
    this.cast.say(this.ta, 'Judging in ' + C.time + ' seconds. The build is red. Go!');
  }

  spawn() {
    const g = this.game;
    const busy = new Set(g.jobs.map((j) => j.station));
    const open = JOBS.filter(([k]) => !busy.has(k));
    if (!open.length) return;
    const [station, text, fixed] = open[Math.floor(Math.random() * open.length)];
    g.jobs.push({ station, text, fixed, age: 0 });
    this.ctx.clubSound.tone('square', 660, 440, 0.18, 0.05);
  }

  fix(job) {
    const g = this.game, s = this.stations[job.station];
    const pts = 100 + Math.round((C.ttl - job.age) * 5);
    g.jobs.splice(g.jobs.indexOf(job), 1);
    g.fixed++;
    g.score += pts;
    this.ui.popup(s.p.clone().setY(s.p.y + 2), '+' + pts, pts > 160);
    this.ctx.toast(job.fixed, 2200);
    this.ctx.clubSound.tone('square', 880, 1320, 0.14, 0.05);
    if (job.station === 'ta') this.cast.say(this.ta, 'I did not give you the answer. Remember that.', 2600);
    if (!g.jobs.length) g.next = Math.min(g.next, g.t + 1);
  }

  step(dt) {
    const g = this.game;
    g.t += dt;
    if (g.t >= g.next && g.jobs.length < 3) {
      this.spawn();
      g.next = g.t + C.gap[0] + Math.random() * (C.gap[1] - C.gap[0]);
    }
    for (const j of [...g.jobs]) {
      j.age += dt;
      if (j.age < C.ttl) continue;
      g.jobs.splice(g.jobs.indexOf(j), 1);
      g.missed++;
      g.score -= 50;
      this.ui.flash('Prod is on fire −50', 1100);
      this.ctx.clubSound.tone('sawtooth', 220, 110, 0.35, 0.06);
    }
    if (g.t >= C.time) this.finish();
    else if (this.here > C.area) this.finish('You wandered off. The team demoed without you.');
  }

  finish(note) {
    const g = this.game;
    this.game = null;
    this.loaned = false;
    const score = Math.max(0, g.score), prev = this.best.score || 0, record = score > prev;
    earn(Math.min(28, score / 80), 'hack');
    if (record) {
      this.best = { score, fixed: g.fixed };
      saveBest('ubcsim.hackathon', this.best);
    }
    this.cast.say(this.ta, g.missed > g.fixed ? 'Bold of you to demo a stack trace.' : 'The demo worked. Nobody breathe.', 4200);
    const row = (k, v) => '<li class="ui-row"><span>' + k + '</span><b>' + v + '</b></li>';
    this.ui.showCard('<div class="cc-head"><span class="ui-chip sm">Hack Night</span><b>Judging at ICICS</b></div>'
      + '<div class="cc-total"><b>' + score + '</b><span>points · ' + prize(score) + '</span></div>'
      + '<ul class="ui-list">' + row('Jobs fixed', g.fixed) + row('Prod fires', g.missed ? g.missed + icon('x', 'sm') + '−50' : 'none') + row('Build #' + BUILD, g.jobs.length ? 'still red' : 'green') + '</ul>'
      + (note ? '<div class="cc-foot">' + note + '</div>' : '')
      + '<div class="cc-best' + (record ? ' new' : '') + '">' + (record ? (prev ? 'New best! Previous ' + prev : 'First hackathon at ICICS!') : 'Best ' + prev) + '</div>'
      + '<div class="cc-foot">' + K.hint('interact') + ' by the screen hacks again</div>', 20000);
    this.ctx.sound?.chime?.(g.missed > g.fixed ? [392, 330, 262] : [523, 659, 784]);
    if (score > 0) this.ctx.net?.send('clubscore', { c: 'hack', s: score });
  }

  drawScreen() {
    const g = this.screenTex.image.getContext('2d'), game = this.game, w = 512, h = 288;
    g.fillStyle = '#0f1720';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#002145';
    g.fillRect(0, 0, w, 44);
    g.textBaseline = 'middle';
    g.font = '800 22px system-ui, sans-serif';
    g.fillStyle = '#f2a900';
    g.fillText('ICICS HACK NIGHT', 16, 23);
    g.textAlign = 'right';
    g.fillStyle = '#fbf7ee';
    g.fillText(game ? 'Judging in ' + clock((C.time - game.t) * 1000) : 'Judging at 9 a.m.', w - 16, 23);
    g.textAlign = 'left';
    const red = !game || game.jobs.length;
    g.font = '700 20px ui-monospace, monospace';
    g.fillStyle = red ? '#ff5a5f' : '#6dff2e';
    g.strokeStyle = g.fillStyle;
    drawIcon(g, red ? 'x' : 'check', 16, 60, 24);
    g.fillText('build #' + BUILD + (red ? ' failing' : ' passing'), 46, 72);
    g.font = '600 16px ui-monospace, monospace';
    const rows = game ? game.jobs : [{ text: 'Team Duck Typing needs a hand', station: null, age: 0 }];
    rows.forEach((j, i) => {
      const y = 108 + i * 46;
      g.fillStyle = '#ff5a5f';
      g.strokeStyle = g.fillStyle;
      drawIcon(g, 'x', 16, y - 8, 16);
      g.fillText(j.text, 40, y);
      if (!j.station) return;
      g.fillStyle = '#9fb0c8';
      g.strokeStyle = g.fillStyle;
      drawIcon(g, 'arrow-right', 16, y + 11, 16);
      g.fillText(this.stations[j.station].name, 40, y + 19);
      g.fillStyle = '#26303c';
      g.fillRect(360, y + 13, 136, 8);
      g.fillStyle = j.age > C.ttl * 0.66 ? '#ff5a5f' : '#f2a900';
      g.fillRect(360, y + 13, 136 * (1 - j.age / C.ttl), 8);
    });
    g.fillStyle = '#9fb0c8';
    g.fillText(game ? 'fixed ' + game.fixed + '   prod fires ' + game.missed + '   score ' + game.score : 'Press ' + K.text('interact') + ' by the screen to join', 16, h - 20);
    this.screenTex.needsUpdate = true;
  }

  render(t) {
    const m = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0), c = new THREE.Color(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1);
    KEYS.forEach((k, i) => {
      const job = this.game?.jobs.find((j) => j.station === k);
      if (!job) return this.marks.setMatrixAt(i, zero);
      const p = this.stations[k].p;
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t * 3);
      this.marks.setMatrixAt(i, m.compose(new THREE.Vector3(p.x, p.y + 2.5 + Math.sin(t * 4 + i) * 0.12, p.z), q, s));
      this.marks.setColorAt(i, c.set('#f2a900').lerp(new THREE.Color('#ff2d2d'), clamp(job.age / C.ttl, 0, 1)));
    });
    this.marks.instanceMatrix.needsUpdate = true;
    this.marks.instanceColor.needsUpdate = true;
  }

  hud() {
    const g = this.game;
    if (!g) return '';
    const row = (j) => '<li class="ui-row"><span>' + icon('x', 'sm') + ' ' + j.text + '</span><b>' + this.stations[j.station].name + ' · ' + Math.ceil(C.ttl - j.age) + 's</b></li>';
    return '<div class="ch-head"><span>Hack Night · build #' + BUILD + '</span><b class="ch-time">' + clock((C.time - g.t) * 1000) + '</b></div>'
      + '<div class="ch-sub">Fixed ' + g.fixed + ' · prod fires ' + g.missed + ' · score ' + g.score + '</div>'
      + (g.jobs.length ? '<ul class="ui-list">' + g.jobs.map(row).join('') + '</ul>' : '<div class="ch-sub">All green. Enjoy it while it lasts.</div>');
  }

  update(dt) {
    const near = this.here < 220;
    if (this.game) this.step(dt);
    const p = this.pacer, a = this.f.pt(1 + Math.sin(this.cast.time * 0.25) * 2.5, 3.0);
    p.heading = Math.cos(this.cast.time * 0.25) > 0 ? this.f.h + Math.PI / 2 : this.f.h - Math.PI / 2;
    this.cast.place(p, a.x, a.z);
    this.cast.update(dt, near);
    this.cast.hud(near && this.ctx.state() === 'play');
    if (!near) return;
    this.render(this.cast.time);
    const tick = this.game ? Math.floor(this.game.t * 2) : -1;
    if (tick !== this.drawn) {
      this.drawn = tick;
      this.drawScreen();
    }
  }
}
