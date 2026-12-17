import * as THREE from 'three';
import { paintMaterial, readable } from '../../render/paint.js';
import { addEmitter, addRun } from '../../render/emitters.js';
import { TOTEM as T } from './recdata.js';
import { POST } from '../../world/colliders.js';
import { frame, merge, post, block, solid, signTexture, clamp, loadBest, saveBest } from '../kit/clubkit.js';
import { mapIcon } from '../../ui/maptiles.js';
import { earn } from '../../economy/wallet.js';
import { Crew, hourNow } from '../kit/venuekit.js';
import { bindings as K } from '../../core/bindings.js';

const HALF = 1.37, TOP = 0.76, STRIKE = 0.42, WINDOW = 0.3, EARLY = 0.6, LATE = 0.12;
const QUALITY = { perfect: { dur: 0.62, miss: 0.38, arc: 0.22 }, good: { dur: 0.78, miss: 0.14, arc: 0.3 }, ok: { dur: 1.0, miss: 0.04, arc: 0.55 } };
const CAF = [[-601, 212], [-605, 223], [-609, 236], [-610.5, 250.5], [-604, 247], [-599, 226], [-597, 214]];

export class TotemPark {
  constructor(ctx, ui) {
    this.ctx = ctx;
    this.ui = ui;
    this.loaned = false;
    this.f = frame(T.at, T.heading);
    this.best = loadBest('ubcsim.totempong', (v) => { this.best = v; });
    this.game = null;
    this.time = 0;
    this.ball = { a: new THREE.Vector3(), b: new THREE.Vector3(), c: new THREE.Vector3(), t: 0, dur: 1, arc: 0.3, by: '', pos: new THREE.Vector3(), vel: new THREE.Vector3(), live: false, loose: false };
    this.propMat = paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, flatShading: true }));
    this.ballMat = paintMaterial(new THREE.MeshStandardMaterial({ color: '#ff8c1a', roughness: 0.4 }));
    this.paddleMat = paintMaterial(new THREE.MeshStandardMaterial({ color: '#c8102e', roughness: 0.6 }));
    this.bulbMat = new THREE.MeshBasicMaterial({ color: '#ffd58a' });
    this.signMat = readable(paintMaterial(new THREE.MeshStandardMaterial({ map: signTexture('#002145', '#f3ead8', '#f2a900', [['TOTEM PARK', 32], ['Coquihalla Commons', 22, '#ffd27a'], ['Feast · Magda\'s', 20], ['Ping-pong on the lawn', 18, '#c9d3df']]), roughness: 0.8 })));
    this.propMat.userData.plain = this.ballMat.userData.plain = this.paddleMat.userData.plain = this.signMat.userData.plain = true;
    this.bulbMat.userData.instanced = true;
    this.materials = [this.propMat, this.ballMat, this.paddleMat, this.bulbMat, this.signMat];
    this.build();
    this.crew = new Crew(ctx, this.people());
    this.materials.push(...this.crew.materials);
    this.jordan = this.crew.npcs[0];
  }

  build() {
    const { f } = this;
    const { scene } = this.ctx;
    const parts = [];
    const y0 = f.pt(...T.table).y;
    const [tx, td] = T.table;
    const blue = '#24507e', white = '#f2f0ea', concrete = '#9a978f', wood = '#7a5a3a', navy = '#1f2a44', gold = '#d9a21f', cushion = '#3a5f8a';
    parts.push([block(f, tx, td, 1.525, 0.06, 2.74, y0 + TOP - 0.06), blue]);
    for (const s of [-1, 1]) {
      parts.push([block(f, tx + s * 0.74, td, 0.03, 0.005, 2.74, y0 + TOP), white]);
      parts.push([block(f, tx, td + s * 1.355, 1.525, 0.005, 0.03, y0 + TOP), white]);
      parts.push([block(f, tx, td + s * 0.85, 0.5, TOP - 0.06, 0.25, y0), concrete]);
    }
    parts.push([block(f, tx, td, 0.01, 0.005, 2.74, y0 + TOP), white]);
    parts.push([block(f, tx, td, 1.75, 0.15, 0.015, y0 + TOP), '#2a2d33']);
    parts.push([block(f, tx, td, 1.75, 0.025, 0.02, y0 + TOP + 0.15), white]);
    solid(f, tx, td, 1.55, 2.76, y0 - 0.2, y0 + TOP);
    const L = [-2.5, -19.5];
    const ly = f.pt(...L).y;
    const corners = [[-3, -2], [3, -2], [-3, 2], [3, 2]];
    for (const [cx, cd] of corners) {
      const p = f.pt(L[0] + cx, L[1] + cd);
      parts.push([block(f, L[0] + cx, L[1] + cd, 0.14, 2.7, 0.14, ly), wood]);
      solid(f, L[0] + cx, L[1] + cd, 0.16, 0.16, p.y - 0.2, ly + 2.7, POST);
    }
    for (const cd of [-2, 2]) parts.push([block(f, L[0], L[1] + cd, 6.6, 0.16, 0.16, ly + 2.7), wood]);
    for (let i = 0; i < 9; i++) parts.push([block(f, L[0] - 3 + i * 0.75, L[1], 0.08, 0.1, 4.6, ly + 2.86), wood]);
    parts.push([block(f, L[0], L[1], 5.4, 0.02, 3.4, ly + 0.01), '#7a3b2e']);
    for (const [cx, rot] of [[-1.4, 0], [1.4, 0]]) {
      const cd = -1.1;
      parts.push([block(f, L[0] + cx, L[1] + cd, 2.0, 0.42, 0.8, ly, rot), cushion]);
      parts.push([block(f, L[0] + cx, L[1] + cd - 0.38, 2.0, 0.85, 0.18, ly, rot), cushion]);
      for (const s of [-1, 1]) parts.push([block(f, L[0] + cx + s * 0.98, L[1] + cd, 0.16, 0.6, 0.8, ly, rot), navy]);
      solid(f, L[0] + cx, L[1] + cd, 2.1, 0.9, ly - 0.2, ly + 0.42);
    }
    parts.push([block(f, L[0], L[1] + 0.3, 1.2, 0.4, 0.6, ly), wood]);
    parts.push([block(f, L[0] + 0.2, L[1] + 0.3, 0.25, 0.12, 0.18, ly + 0.4), '#e2d3b0']);
    const bags = [[-6.2, 2.2, '#c8102e'], [-4.6, 4.2, gold], [-3.6, 2.0, '#2e7d4f']];
    for (const [x, d, c] of bags) {
      const p = f.pt(x, d);
      parts.push([new THREE.SphereGeometry(0.5, 10, 6).scale(1, 0.45, 1).translate(p.x, p.y + 0.2, p.z), c]);
    }
    const blanket = f.pt(-4.8, 2.9);
    parts.push([block(f, -4.8, 2.9, 2.2, 0.02, 1.8, blanket.y + 0.005), '#5a7bb5']);
    parts.push([block(f, -4.6, 3.0, 0.3, 0.12, 0.22, blanket.y + 0.02), '#e86a33']);
    const sign = f.pt(6.5, -12);
    for (const s of [-0.65, 0.65]) {
      const p = sign.clone().addScaledVector(f.R, s);
      parts.push([post(p.x, p.y, p.y + 1.7, p.z, 0.04), '#4a515c']);
    }
    this.sign = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1, 0.06), this.signMat);
    this.sign.position.set(sign.x, sign.y + 1.85, sign.z);
    this.sign.rotation.y = f.h - Math.PI / 2;
    this.sign.castShadow = true;
    scene.add(this.sign);
    this.mesh = new THREE.Mesh(merge(parts), this.propMat);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    scene.add(this.mesh);
    const bulbs = [];
    for (const [a, b] of [[[-3, -2], [3, -2]], [[-3, 2], [3, 2]], [[-3, -2], [-3, 2]], [[3, -2], [3, 2]]]) {
      for (let i = 1; i < 8; i++) {
        const k = i / 8, p = f.pt(L[0] + a[0] + (b[0] - a[0]) * k, L[1] + a[1] + (b[1] - a[1]) * k);
        bulbs.push(new THREE.Vector3(p.x, ly + 2.62 - Math.sin(k * Math.PI) * 0.35, p.z));
      }
    }
    for (let r = 0; r < bulbs.length; r += 7) addRun(bulbs.slice(r, r + 7).map((p) => [p.x, p.y - 0.1, p.z]), { color: '#ffd58a', power: 0.7, range: 9, floor: ly, pool: 2.4, rank: 1.1 }, 4);
    for (const p of bulbs) addEmitter({ x: p.x, y: p.y, z: p.z, color: '#ffd58a', power: 0, halo: 0.4 });
    this.bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.05, 6, 4), this.bulbMat, bulbs.length);
    bulbs.forEach((p, i) => this.bulbs.setMatrixAt(i, new THREE.Matrix4().makeTranslation(p.x, p.y, p.z)));
    scene.add(this.bulbs);
    this.disc = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.025, 12), this.paddleMat);
    scene.add(this.disc);
    this.ballMesh = new THREE.Mesh(new THREE.SphereGeometry(0.025, 10, 8), this.ballMat);
    this.ballMesh.visible = false;
    scene.add(this.ballMesh);
    const paddle = merge([[new THREE.CylinderGeometry(0.08, 0.08, 0.015, 14).rotateX(Math.PI / 2).translate(0, 0.1, 0), '#ffffff'], [new THREE.BoxGeometry(0.03, 0.1, 0.02), '#7a5a3a']]);
    this.paddles = [0, 1].map(() => {
      const m = new THREE.Mesh(paddle, this.paddleMat);
      m.visible = false;
      scene.add(m);
      return m;
    });
    mapIcon(this.ctx.mapTiles, T.at[0], T.at[1], (g, x, y) => {
      g.fillStyle = '#0055b7';
      g.beginPath(); g.moveTo(x - 5, y); g.lineTo(x, y - 5); g.lineTo(x + 5, y); g.closePath(); g.fill();
      g.fillRect(x - 3.5, y, 7, 4.5);
    });
  }

  people() {
    const { f } = this;
    const at = (x, d) => { const p = f.pt(x, d); return [p.x, p.z]; };
    const [tx, td] = T.table;
    const lounge = at(-2.5, -19.5), blanket = at(-4.8, 2.9);
    return [
      { name: 'Jordan', act: 'paddle', at: at(tx, td + HALF + STRIKE + 0.2), face: at(tx, td - 4), shirt: '#0055b7', lines: ['First to seven. Loser does the caf run to Magda\'s.', 'I have been practising in the lounge since frosh week.', 'Our floor\'s ping-pong ladder is serious business.', 'Step up to the near end and press ' + K.text('interact') + ' if you want a game.'] },
      { name: 'Priya', act: 'sit', lift: 0.35, at: at(-3.9, -20.4), face: at(-3.9, -16), lines: ['Who keeps taking my oat milk from the floor fridge?', 'Fire alarm at 3 a.m. again. Classic Totem.', 'Quiet hours start at eleven. Allegedly.'] },
      { name: 'Mateo', act: 'sit', lift: 0.35, at: at(-1.1, -20.4), face: at(-1.1, -16), lines: ['Feast for brunch, Magda\'s for the late-night caf run.', 'Meal plan dollars feel like Monopoly money.', 'Anyone heading to Pit Night on Wednesday?'] },
      { name: 'Hana (RA)', act: 'stand', at: at(1.6, -17.2), face: lounge, shirt: '#f2a900', lines: ['Floor meeting at nine! Attendance is strongly encouraged.', 'Reminder: no candles, no hot plates, no exceptions.', 'TPRA movie night in the commons this Friday. Bring a blanket.'] },
      { name: 'Ben', act: 'disc', at: at(-1, 11), face: at(3, 25), lines: ['Heads up!', 'Ultimate practice is on Totem Field after this.'] },
      { name: 'Aiko', act: 'disc', at: at(3, 25), face: at(-1, 11), lines: ['Nice throw!', 'Frosh week was a blur, but this lawn was the best part.'] },
      { name: 'Leah', act: 'sit', lift: 0.18, at: at(-6.2, 2.2), face: blanket, lines: ['My roommate\'s alarm went off for forty minutes. Forty.', 'The laundry room is full again. It is always full.', 'First year in Totem. Everyone says you never forget it.'] },
      { name: 'Sam', act: 'sit', lift: 0.18, at: at(-4.6, 4.2), face: blanket, lines: ['Haida House. Best house, no debate.', 'The walk to Buchanan from here is my cardio.', 'Is Feast doing brunch or dinner right now? Nobody knows.'] },
      { name: 'Kai', act: 'sit', lift: 0.18, at: at(-3.6, 2.0), face: blanket, lines: ['Midterm season means a lot of caf runs.', 'Someone microwaved fish on our floor. We know who you are.'] },
      { name: 'Noor', path: CAF, at: [-603.5, 219], face: [-600, 217], lines: ['Caf run! Magda\'s has instant noodles and we have exams.', 'Eleven p.m. is the perfect time for a second dinner.'] },
      { name: 'Theo', path: CAF, at: [-602, 222.5], face: [-603.5, 219], lines: ['Grab me a bag of chips, I\'ll e-transfer you.', 'The Nootka lounge has the comfiest couch on campus.'] },
      { name: 'Chris', path: CAF, at: [-600, 220], face: [-603.5, 219], lines: ['Is it a caf run if we walk this slowly?', 'Totem at night is honestly peaceful.'] },
    ];
  }

  local(p = this.ctx.player.pos) {
    return this.f.local(p);
  }

  get atEnd() {
    const [x, d] = this.local();
    return Math.abs(x - T.table[0]) < 1.6 && d < T.table[1] - HALF + 0.2 && d > T.table[1] - HALF - 3;
  }

  get dist() {
    const P = this.ctx.player.pos;
    return Math.hypot(P.x - this.f.o.x, P.z - this.f.o.z);
  }

  get prompt() {
    const P = this.ctx.player;
    if (P.riding || P.driving || P.swimming || this.dist > T.area) return '';
    const g = this.game;
    if (g && g.phase !== 'over') {
      if (g.phase === 'serve' && g.server === 'you') return K.hint('interact') + ' Serve';
      if (g.phase === 'rally' && this.ball.by === 'them') return K.hint('interact') + ' Swing · hold ' + K.text('left') + ' / ' + K.text('right') + ' to aim';
      return '';
    }
    if (this.atEnd) return K.hint('interact') + ' Challenge Jordan to ping-pong · first to ' + T.to + (this.best.wins ? ' · ' + this.best.wins + ' wins' : '');
    return this.crew.prompt;
  }

  get leaving() {
    const g = this.game;
    return g && g.phase !== 'over' ? { name: 'ping-pong', go: () => this.forfeit() } : null;
  }

  forfeit() {
    this.game = null;
    this.ball.live = this.ball.loose = false;
    this.crew.say(this.jordan, 'Forfeit? Bold.');
  }

  press() {
    if (!this.prompt) return false;
    const g = this.game;
    if (g && g.phase === 'serve') this.shoot('you', 'good');
    else if (g && g.phase === 'rally') this.swing();
    else if (this.atEnd) this.start();
    else this.crew.talk();
    return true;
  }

  start() {
    this.ui.hideCard();
    this.game = { you: 0, them: 0, server: 'you', phase: 'serve', wait: 0, rally: 0, longest: 0 };
    this.crew.say(this.jordan, 'Game on. Your serve.');
    this.ui.flash('First to ' + T.to, 1200);
  }

  pt(x, d, y) {
    const p = this.f.pt(T.table[0] + x, T.table[1] + d);
    p.y = this.f.pt(...T.table).y + y;
    return p;
  }

  shoot(by, q) {
    const g = this.game, b = this.ball, Q = QUALITY[q];
    const dir = by === 'you' ? 1 : -1;
    const keys = this.ctx.keys;
    const aim = by === 'you' ? (keys && K.held(keys, 'right') ? -0.55 : keys && K.held(keys, 'left') ? 0.55 : (Math.random() - 0.5) * 0.5) : (Math.random() - 0.5) * 1.2;
    const fromX = clamp((by === 'you' ? this.local()[0] : this.f.local(this.jordan)[0]) - T.table[0], -0.7, 0.7);
    b.a.copy(this.pt(fromX, -dir * (HALF + STRIKE), 0.95));
    b.c.copy(this.pt(aim * 0.9, dir * HALF * 0.55, TOP + 0.02));
    b.b.copy(this.pt(aim, dir * (HALF + STRIKE), 0.95));
    b.t = 0;
    b.by = by;
    b.q = q;
    b.corner = Math.abs(aim) > 0.45;
    b.dur = by === 'you' ? Q.dur : g.smash ? 0.6 : clamp(1.05 - g.rally * 0.03, 0.62, 1.05);
    b.arc = by === 'you' ? Q.arc : 0.3;
    b.live = true;
    b.loose = false;
    b.bounced = false;
    g.smash = by === 'you' && q === 'ok';
    g.phase = 'rally';
    g.rally++;
    this.ctx.clubSound.tone('triangle', 1400, 1250, 0.05, 0.09, 0, b.a);
    if (by === 'them') this.jordan.thr = 1.6;
    else this.swingT = 0.25;
  }

  swing() {
    const b = this.ball;
    const left = (1 - b.t) * b.dur;
    if (left > EARLY) return;
    this.swingT = 0.25;
    if (left > WINDOW) return this.miss('you', 'Too early!');
    const err = Math.abs(left);
    const q = err < 0.06 ? 'perfect' : err < 0.14 ? 'good' : 'ok';
    this.ui.popup(b.pos.clone().setY(b.pos.y + 0.4), q === 'perfect' ? 'Perfect!' : q === 'good' ? 'Good' : 'Lob', q === 'perfect');
    this.shoot('you', q);
  }

  miss(loser, text) {
    const g = this.game, b = this.ball;
    b.live = false;
    b.loose = true;
    b.vel.set(0, 1.2, 0).addScaledVector(this.f.F, loser === 'you' ? -3 : 3);
    g.phase = 'point';
    g.wait = 1.2;
    g.longest = Math.max(g.longest, g.rally);
    g.rally = 0;
    g.smash = false;
    if (loser === 'you') g.them++;
    else g.you++;
    this.ui.flash(g.you + ' – ' + g.them, 1000);
    if (text) this.ctx.toast(text, 1000);
    const lines = loser === 'you' ? ['Mine!', 'Too slow!', 'That one had spin.'] : ['Nice shot!', 'How did you get that angle?', 'Okay, okay, I see you.'];
    this.crew.say(this.jordan, lines[Math.floor(Math.random() * lines.length)], 1800);
    this.ctx.clubSound.tone('sine', loser === 'you' ? 330 : 660, loser === 'you' ? 260 : 880, 0.25, 0.05);
  }

  over() {
    const g = this.game;
    const won = g.you > g.them, margin = g.you - g.them;
    earn(won ? 20 : 6, 'pong');
    const b = this.best;
    b.played = (b.played || 0) + 1;
    if (won) b.wins = (b.wins || 0) + 1;
    const record = won && margin > (b.margin || 0);
    if (record) b.margin = margin;
    b.rally = Math.max(b.rally || 0, g.longest);
    saveBest('ubcsim.totempong', b);
    g.phase = 'over';
    g.at = this.time;
    this.crew.say(this.jordan, won ? 'Fine, I\'ll do the caf run. Want anything from Magda\'s?' : 'Good game! You owe me instant noodles.', 5000);
    const row = (k, v) => '<li class="ui-row"><span>' + k + '</span><b>' + v + '</b></li>';
    this.ui.showCard('<div class="cc-head"><span class="ui-chip sm">Totem Park</span><b>Lawn ping-pong</b></div>'
      + '<div class="cc-total"><b>' + g.you + ' – ' + g.them + '</b><span>' + (won ? 'you beat Jordan' : 'Jordan wins') + '</span></div>'
      + '<ul class="ui-list">' + row('Longest rally', g.longest) + row('Record', (b.wins || 0) + ' wins of ' + b.played) + row('Best rally ever', b.rally) + '</ul>'
      + '<div class="cc-best' + (record ? ' new' : '') + '">' + (record ? 'Biggest win yet: by ' + margin : won ? 'Best margin ' + b.margin : 'Rematch any time') + '</div>'
      + '<div class="cc-foot">' + K.hint('interact') + ' at the near end of the table for a rematch</div>', 16000);
  }

  rally(dt) {
    const g = this.game, b = this.ball;
    if (!g || g.phase === 'over') return;
    const [x, d] = this.local();
    if (Math.hypot(x - T.table[0], d - (T.table[1] - HALF - 1)) > 6) {
      this.forfeit();
      return this.ctx.toast('You walked away from the table', 1600);
    }
    if (g.phase === 'serve') {
      if (g.server === 'them' && (g.wait -= dt) <= 0) this.shoot('them', 'good');
      return;
    }
    if (g.phase === 'point') {
      if ((g.wait -= dt) > 0) return;
      b.loose = false;
      if ((g.you >= T.to || g.them >= T.to) && Math.abs(g.you - g.them) >= 1) return this.over();
      g.server = Math.floor((g.you + g.them) / 2) % 2 ? 'them' : 'you';
      g.phase = 'serve';
      g.wait = 1.2;
      return;
    }
    b.t += dt / b.dur;
    if (!b.bounced && b.t >= 0.6) {
      b.bounced = true;
      this.ctx.clubSound.tone('sine', 1900, 1700, 0.03, 0.06, 0, b.c);
    }
    if (b.by === 'them' && b.t > 1 + LATE / b.dur) return this.miss('you', 'Missed it!');
    if (b.by === 'you' && b.t >= 1) {
      const Q = QUALITY[b.q];
      const p = Q.miss + (b.corner ? 0.12 : 0) + g.rally * 0.015;
      if (Math.random() < p) return this.miss('them', null);
      this.shoot('them', 'good');
    }
  }

  flight(dt) {
    const b = this.ball;
    if (b.loose) {
      b.vel.y -= 9.8 * dt;
      b.pos.addScaledVector(b.vel, dt);
      const gy = this.f.pt(...T.table).y + 0.025;
      if (b.pos.y < gy) { b.pos.y = gy; b.vel.y *= -0.5; b.vel.x *= 0.7; b.vel.z *= 0.7; }
    } else if (b.live) {
      const k = Math.min(b.t, 1.4);
      if (k < 0.6) {
        const s = k / 0.6;
        b.pos.lerpVectors(b.a, b.c, s).y += b.arc * 4 * s * (1 - s);
      } else {
        const s = (k - 0.6) / 0.4;
        b.pos.lerpVectors(b.c, b.b, s).y += 0.22 * 4 * s * (1 - s);
      }
    }
    this.ballMesh.visible = b.live || b.loose;
    this.ballMesh.position.copy(b.pos);
  }

  pose(dt) {
    const j = this.jordan, g = this.game, b = this.ball;
    const home = this.pt(0, HALF + STRIKE + 0.25, 0);
    let want = 0;
    if (g && b.live && b.by === 'you') want = clamp(this.f.local(b.b)[0] - T.table[0], -0.9, 0.9);
    const cur = this.f.local(j)[0] - T.table[0];
    const nx = cur + (want - cur) * (1 - Math.exp(-6 * dt));
    const p = home.clone().addScaledVector(this.f.R, nx);
    j.amp = Math.min(0.5, Math.abs(want - cur) * 2);
    j.phase += dt * 10 * j.amp;
    j.x = p.x;
    j.z = p.z;
    j.thr = Math.max(0, j.thr - dt * 5);
    j.arm = 0.25;
    const playing = g && g.phase !== 'over';
    const [pj, pp] = this.paddles;
    pj.visible = pp.visible = !!playing;
    if (!playing) return;
    const side = new THREE.Vector3(Math.cos(j.heading), 0, -Math.sin(j.heading));
    pj.position.set(j.x, j.y + 1.0 + j.thr * 0.12, j.z).addScaledVector(side, -0.36);
    pj.rotation.set(0, j.heading, -0.4 - j.thr * 0.5);
    const P = this.ctx.player;
    this.swingT = Math.max(0, (this.swingT || 0) - dt);
    const ph = P.heading, ps = new THREE.Vector3(-Math.cos(ph), 0, Math.sin(ph));
    pp.position.copy(P.pos).addScaledVector(ps, 0.36).add(new THREE.Vector3(0, 1.0 + this.swingT * 0.5, 0));
    pp.rotation.set(0, ph, 0.4 + this.swingT * 3);
  }

  night() {
    const h = hourNow(this.ctx);
    return h >= 20.5 || h < 2;
  }

  hud() {
    const g = this.game;
    if (!g || (g.phase === 'over' && this.time - g.at > 6)) return '';
    const b = this.ball;
    const left = b.live && b.by === 'them' ? (1 - b.t) * b.dur : null;
    const fill = left == null ? 0 : clamp(1 - left / EARLY, 0, 1);
    const cls = left != null && Math.abs(left) < 0.14 ? ' good' : '';
    return '<div class="ch-head"><span>Totem ping-pong</span><b class="ch-time">' + g.you + ' – ' + g.them + '</b></div>'
      + '<div class="ch-sub">You vs Jordan · first to ' + T.to + ' · ' + (g.phase === 'serve' ? (g.server === 'you' ? 'your serve' : 'Jordan serves') : g.phase === 'over' ? 'game over' : 'rally ' + g.rally) + '</div>'
      + '<div class="ui-meter' + cls + '"><i style="width:' + Math.round(fill * 100) + '%"></i></div>'
      + '<div class="ch-stats"><span>Wins <b>' + (this.best.wins || 0) + '</b></span><span>Swing when the bar fills</span></div>';
  }

  update(dt) {
    this.time += dt;
    const near = this.dist < T.area + 40;
    if (!near) {
      if (this.game) { this.game = null; this.ball.live = this.ball.loose = false; }
      if (this.shown) { this.crew.hide(); this.ballMesh.visible = this.disc.visible = false; this.paddles.forEach((p) => { p.visible = false; }); this.shown = false; }
      return;
    }
    this.shown = this.disc.visible = true;
    this.rally(dt);
    this.flight(dt);
    this.pose(dt);
    const night = this.night();
    this.bulbMat.color.set(night ? '#ffd58a' : '#a8946a');
    const caf = this.crew.npcs.slice(-3);
    caf.forEach((n, i) => {
      if (night && !n.speed) { n.speed = 1.35; n.s = i * 1.3; }
      else if (!night && n.speed) { n.speed = 0; n.amp = 0; n.x = n.at[0]; n.z = n.at[1]; n.heading = Math.atan2(n.face[0] - n.x, n.face[1] - n.z); }
    });
    const [ben, aiko] = [this.crew.npcs[4], this.crew.npcs[5]];
    const cyc = (this.time % 5) / 2.5, k = cyc < 1 ? cyc : cyc - 1;
    const a = cyc < 1 ? ben : aiko, c = cyc < 1 ? aiko : ben;
    const e = k * k * (3 - 2 * k);
    this.disc.position.set(a.x + (c.x - a.x) * e, a.y + 1.3 + Math.sin(k * Math.PI) * 1.6, a.z + (c.z - a.z) * e);
    this.disc.rotation.set(0.2, this.time * 14, 0);
    a.thr = k < 0.15 ? 2 * (1 - k / 0.15) : 0;
    c.thr = k > 0.8 ? (k - 0.8) * 5 : 0;
    this.crew.update(dt, this.ctx.camera, this.ctx.state() === 'play');
  }
}
