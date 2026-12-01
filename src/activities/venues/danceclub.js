import { DANCE as D } from './venuedata.js';
import { Site, Cast, Groove, box, cyl, propMaterial, signMaterial, keyChip, pick } from '../kit/socialkit.js';
import { isTyping, clamp, loadBest, saveBest } from '../kit/clubkit.js';
import { earn, money } from '../../economy/wallet.js';
import { bindings as K } from '../../core/bindings.js';

const LANES = [['F', 'forward', 'Rock forward', '▲'], ['B', 'back', 'Rock back', '▼'], ['L', 'left', 'Chassé left', '◀'], ['R', 'right', 'Chassé right', '▶']];
const LANE = Object.fromEntries(LANES.map((l, i) => [l[0], i]));
const COUNTS = ['Two, three, cha-cha-cha!', 'Rock it, back, cha-cha-cha!', 'And two, three, cha-cha-cha!', 'Side, together, side!'];
const GRADES = [[0.95, 'S'], [0.85, 'A'], [0.7, 'B'], [0.5, 'C'], [0, 'D']];
const FACE = -Math.PI / 2;
const ease = (k) => k * k * (3 - 2 * k);

export class DanceClub {
  constructor(ctx, ui) {
    this.ctx = ctx;
    this.ui = ui;
    this.site = new Site(ctx, (it) => it.spec?.title === D.nest, D.floor);
    this.best = loadBest('ubcsim.dance');
    this.groove = new Groove(ctx.sound, D.bpm);
    this.bar = this.groove.beat * 4;
    this.run = null;
    this.called = -1;
    this.time = 0;
    this.propMat = propMaterial();
    this.signMat = signMaterial(512, 128, (g, w, h) => {
      g.fillStyle = '#002145';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#f2a900';
      g.fillRect(0, h - 14, w, 14);
      g.textBaseline = 'middle';
      g.textAlign = 'center';
      g.fillStyle = '#fbf7ee';
      g.font = '800 54px system-ui, sans-serif';
      g.fillText('UBC DANCE CLUB', w / 2, 46);
      g.fillStyle = '#f2a900';
      g.font = '700 26px system-ui, sans-serif';
      g.fillText('Latin & Ballroom · Cha-cha night', w / 2, 92);
    });
    this.build();
    const cast = [{ name: 'Elena', role: 'Instructor', s: D.coach[0], t: D.coach[1], yaw: -FACE, seed: 5, coach: true, lines: ['Welcome to Latin night! Grab the gold tape spot and join in.', 'Cha-cha starts on two: two, three, cha-cha-cha.', 'Small steps! Your hips do the work, not your feet.', 'Eyes up, watch the mirror, not your shoes.'] }];
    const rows = [[-36, [-20, -17.5, -14.5, -12]], [-31.5, [-19.25, -12.75]], [-27, [-20, -17.5, -14.5, -12]]];
    const talk = { 0: ['I came for the free first lesson in first year. Still here!', 'Competition season is coming, so we drill the basics.'], 5: ['Hit the arrow on the beat and you\'ll look great.', 'The chassé is three quick steps: cha-cha-cha.'], 8: ['Socials after lessons are the best part.', 'You\'re doing better than my first night.'] };
    const names = ['Jun', 'Priya', 'Mateo', 'Aiko', 'Owen', 'Zara', 'Felix', 'Mei', 'Ravi', 'Talia'];
    let n = 0;
    for (const [s, ts] of rows) for (const t of ts) { cast.push({ name: talk[n] ? names[n] : null, role: talk[n] ? 'Dance Club' : null, s, t, yaw: FACE, seed: 11 + n * 7, lines: talk[n], dancer: true, lag: (n % 3) * 0.02 }); n++; }
    cast.push({ name: 'Grace', role: 'Club exec', s: -18, t: -23.9, yaw: 0, seed: 77, lines: ['Sign up here! Membership covers every lesson this term.', 'We\'re one of the biggest clubs on campus, all levels welcome.', 'Ballroom, Latin and street styles, plus a competitive team.'] });
    this.cast = new Cast(this.site, cast);
    this.materials = [this.propMat, this.signMat, ...this.cast.materials];
    addEventListener('keydown', (e) => this.key(e), true);
  }

  build() {
    const S = this.site, wood = '#c09060', gold = '#f2a900', navy = '#1f2a44';
    const [sx, sz] = D.spot;
    const parts = [
      [box(13, 0.02, 14, -32.5, 0, -16), wood],
      [box(0.06, 2.3, 17, -43.9, 0.35, -16), '#bcd3df'],
      [box(0.09, 0.08, 17.2, -43.88, 0.3, -16), '#5d636b'],
      [box(0.09, 0.08, 17.2, -43.88, 2.65, -16), '#5d636b'],
      [box(0.06, 0.06, 16, -43.4, 1.0, -16), '#c9a46a'],
      [box(0.8, 0.012, 0.1, sx, 0.02, sz, 0.785), gold],
      [box(0.8, 0.012, 0.1, sx, 0.02, sz, -0.785), gold],
      [box(1.8, 0.75, 0.8, -18, 0, -23), navy],
      [box(1.7, 0.4, 0.02, -18, 0.25, -22.59), gold],
      [box(0.36, 0.02, 0.26, -18.3, 0.75, -23.05), '#3b3f46'],
      [box(0.36, 0.24, 0.02, -18.3, 0.76, -23.18), '#2a2e34'],
      [box(0.22, 0.04, 0.3, -17.5, 0.75, -23), '#fbf7ee'],
    ];
    for (const t of [-14, -16, -18]) parts.push([box(0.05, 0.2, 0.05, -43.4, 0.8, t), '#8a8f96']);
    for (const t of [-24.2, -7.8]) parts.push([cyl(0.03, 0.04, 1.2, -42.6, 0, t, 6), '#2a2e34'], [box(0.45, 0.75, 0.42, -42.6, 1.2, t), '#18191d'], [cyl(0.13, 0.13, 0.02, -42.37, 1.5, t, 10).rotateZ(Math.PI / 2).translate(-0.15, 1.5, 0), '#3b3f46']);
    S.mesh(parts, this.propMat);
    const sign = S.sign(4, 1, this.signMat);
    sign.position.set(-43.84, 3.05, -16);
    sign.rotation.y = Math.PI / 2;
    S.solid(-18, -23, 1.8, 0.8, 0.8);
    for (const t of [-24.2, -7.8]) S.solid(-42.6, t, 0.5, 0.45, 2);
  }

  noteTimes(g) {
    const bar = D.loop[((g % D.loop.length) + D.loop.length) % D.loop.length];
    return D.offsets.map((o, i) => ({ t: (g * 4 + o) * this.groove.beat, m: bar.m[i] }));
  }

  state(t) {
    const g = Math.floor(t / this.bar), start = Math.floor(g / D.loop.length) * D.loop.length;
    let fwd = 0, lat = 0, m = null, at = 0, prev = { fwd: 0, lat: 0 };
    for (let b = start - 1; b <= g; b++) {
      for (const n of this.noteTimes(b)) {
        if (n.t > t || n.t < start * this.bar) continue;
        prev = { fwd, lat };
        if (n.m === 'F') fwd = 0.22;
        else if (n.m === 'B') fwd = -0.22;
        else { fwd = 0; lat += n.m === 'L' ? 0.14 : -0.14; }
        m = n.m;
        at = n.t;
      }
    }
    const k = ease(clamp((t - at) / 0.16, 0, 1));
    return { m, since: t - at, fwd: prev.fwd + (fwd - prev.fwd) * k, lat: prev.lat + (lat - prev.lat) * k, g };
  }

  pose(c, st, t) {
    const beat = t / this.groove.beat, step = clamp(1 - st.since / 0.3, 0, 1);
    const fy = Math.sin(c.yaw), fx = Math.cos(c.yaw);
    c.s = c.s0 + fy * st.fwd + fx * st.lat;
    c.t = c.t0 + fx * st.fwd - fy * st.lat;
    c.pose[0] = st.m === 'L' || st.m === 'F' ? step * 1.4 : -step * 1.4;
    c.pose[1] = 0.12 + step * 0.35;
    c.pose[2] = 0.55 + 0.2 * Math.sin(beat * Math.PI);
    c.pose[4] = st.m && st.since < 0.35 && (st.m === 'L' || st.m === 'R') ? 0.55 : 0;
    c.pose[5] = Math.sin(beat * Math.PI) * 0.25;
    c.y = Math.abs(Math.sin(beat * Math.PI)) * 0.03;
  }

  groovePose(p) {
    const r = this.run;
    if (!r) return;
    const t = this.groove.now(), beat = t / this.groove.beat, sway = Math.sin(beat * Math.PI);
    const k = clamp(1 - (t - r.at) / 0.35, 0, 1);
    p.hipRoll = 0.1 * sway;
    p.hipYaw = 0.12 * sway;
    p.hipY = -0.03 - 0.02 * Math.abs(sway);
    p.spZ = -0.05 * sway;
    p.hdY = 0.15 * sway;
    for (let i = 0; i < 2; i++) {
      const sx = i ? 1 : -1;
      p['shX' + i] = -0.35;
      p['shZ' + i] = sx * (0.85 + 0.15 * sway);
      p['elX' + i] = -0.7;
      p['thX' + i] = 0;
      p['thZ' + i] = 0;
      p['kn' + i] = 0.08;
      p['ft' + i] = 0;
    }
    if (r.move === 'F') { p.thX1 = -0.5 * k; p.kn1 = 0.15 * k; }
    if (r.move === 'B') { p.thX0 = 0.45 * k; p.kn0 = 0.35 * k; }
    if (r.move === 'L') { p.thZ1 = 0.32 * k; p.shZ1 += 0.6 * k; }
    if (r.move === 'R') { p.thZ0 = -0.32 * k; p.shZ0 -= 0.6 * k; }
  }

  get onSpot() {
    if (!this.site.here) return false;
    const [s, t] = this.site.local(this.ctx.player.pos);
    return Math.hypot(s - D.spot[0], t - D.spot[1]) < 1.3;
  }

  get inHall() {
    const [s0, s1, t0, t1] = D.area;
    return this.site.within(1, s0, s1, t0, t1);
  }

  get loaned() {
    return !!this.run;
  }

  get prompt() {
    const P = this.ctx.player;
    if (P.riding || P.driving || P.swimming) return '';
    if (this.run) return K.hint('interact') + ' Stop dancing';
    if (this.onSpot) return K.hint('interact') + ' Join the cha-cha routine' + (this.best.score ? ' · best ' + this.best.score + ' (' + this.best.grade + ')' : '');
    const c = this.cast.nearest();
    return c ? K.hint('interact') + ' Chat with ' + c.name : '';
  }

  press() {
    if (!this.prompt) return false;
    if (this.run) this.stop('You stepped off the floor. Come back any time!');
    else if (this.onSpot) this.start();
    else this.cast.chat(this.cast.nearest());
    return true;
  }

  start() {
    const { player: P, avatar, cam, toast } = this.ctx;
    const t = this.groove.now(), g = Math.floor(t / this.bar) + 2;
    const notes = [];
    for (let b = g; b < g + D.bars; b++) notes.push(...this.noteTimes(b).map((n) => ({ ...n, bar: b, hit: null })));
    this.run = { g, notes, score: 0, combo: 0, maxCombo: 0, counts: { perfect: 0, great: 0, ok: 0, miss: 0 }, move: null, at: -9, lat: 0, last: '' };
    P.heading = this.site.heading(-1, 0);
    if (cam) cam.yaw = P.heading + Math.PI;
    avatar.groove = (p) => this.groovePose(p);
    this.ui.hideCard();
    toast('Cha-cha! Hit ' + LANES.map((l) => K.text(l[1])).join(' ') + ' as each step reaches the line. ' + K.text('interact') + ' stops.', 4200);
  }

  stop(text) {
    if (!this.run) return;
    this.run = null;
    this.ctx.avatar.groove = null;
    if (text) this.ctx.toast(text, 2200);
  }

  key(e) {
    const r = this.run;
    if (!r || isTyping(e) || this.ctx.state() !== 'play') return;
    const lane = LANES.find((l) => K.is(e, l[1]));
    if (!lane) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (!e.repeat) this.hit(lane[0]);
  }

  hit(m) {
    const r = this.run, t = this.groove.now(), w = D.window;
    let best = null;
    for (const n of r.notes) if (!n.hit && n.m === m && Math.abs(n.t - t) <= w.ok && (!best || Math.abs(n.t - t) < Math.abs(best.t - t))) best = n;
    r.move = m;
    r.at = t;
    r.lat += m === 'L' ? 0.12 : m === 'R' ? -0.12 : 0;
    const above = this.ctx.player.pos.clone();
    above.y += 2.3;
    if (!best) {
      r.combo = 0;
      r.last = 'Off beat';
      this.ui.popup(above, 'Off beat');
      return;
    }
    const d = Math.abs(best.t - t), kind = d <= w.perfect ? 'perfect' : d <= w.great ? 'great' : 'ok';
    best.hit = kind;
    r.counts[kind]++;
    r.combo++;
    r.maxCombo = Math.max(r.maxCombo, r.combo);
    r.score += { perfect: 300, great: 200, ok: 100 }[kind] * (1 + Math.min(4, Math.floor(r.combo / 10)) * 0.25);
    r.last = { perfect: 'Perfect', great: 'Great', ok: 'OK' }[kind];
    this.ui.popup(above, r.last + (r.combo >= 10 ? ' ×' + r.combo : ''), kind === 'perfect');
    if (kind === 'perfect') this.ctx.clubSound?.tone('sine', 1320, 1320, 0.08, 0.04);
  }

  finish() {
    const r = this.run, total = r.notes.length;
    const acc = (r.counts.perfect + r.counts.great * 0.7 + r.counts.ok * 0.4) / total;
    const grade = GRADES.find(([a]) => acc >= a)[1], score = Math.round(r.score);
    const prev = this.best.score || 0, record = score > prev;
    if (record) {
      this.best = { score, grade };
      saveBest('ubcsim.dance', this.best);
    }
    const pay = Math.round((1 + acc * 9) * 4) / 4;
    earn(pay, 'dance');
    this.stop();
    this.speakCoach(acc > 0.85 ? 'Beautiful! You\'re ready for the social.' : acc > 0.6 ? 'Nice work! Keep those hips loose.' : 'Good start. Two, three, cha-cha-cha!');
    const row = (k, v) => '<li><span>' + k + '</span><b>' + v + '</b></li>';
    this.ui.showCard('<div class="cc-head"><span class="ui-chip sm">Dance</span><b>' + D.name + ' · Cha-cha</b></div>'
      + '<div class="cc-total"><b>' + score + '</b><span>grade ' + grade + ' · ' + Math.round(acc * 100) + '% on the beat</span></div>'
      + '<ul class="ui-list">' + row('Perfect / great / ok', r.counts.perfect + ' / ' + r.counts.great + ' / ' + r.counts.ok) + row('Missed', r.counts.miss) + row('Best combo', r.maxCombo) + row('Club thanks you', '+' + money(pay * 100)) + '</ul>'
      + '<div class="cc-best' + (record ? ' new' : '') + '">' + (record ? (prev ? 'New best! Previous ' + prev : 'First routine with the club!') : 'Best ' + prev + ' (' + this.best.grade + ')') + '</div>'
      + '<div class="cc-foot">' + K.hint('interact') + ' on the gold tape dances again</div>', 16000);
    this.ctx.sound?.chime?.([523, 659, 784, 1047]);
    this.ctx.net?.send('clubscore', { c: 'dance', s: score });
  }

  speakCoach(text) {
    this.cast.speak(this.cast.people[0], text, 3000);
  }

  hud() {
    const r = this.run;
    if (!r) return '';
    const t = this.groove.now(), span = 2.2, lead = 0.35;
    const bar = Math.max(0, Math.floor(t / this.bar) - r.g);
    const rows = LANES.map(([m, id, label, arrow], i) => {
      const dots = r.notes.filter((n) => n.m === m && !n.hit && n.t > t - lead && n.t < t + span).map((n) => '<i style="left:' + (((n.t - t + lead) / (span + lead)) * 100).toFixed(1) + '%">' + arrow + '</i>').join('');
      return '<div class="dz-lane l' + i + '">' + keyChip(id, label) + '<div class="dz-track">' + dots + '</div></div>';
    }).join('');
    const intro = t < r.g * this.bar ? 'Get ready · ' + (5 + Math.min(3, Math.floor((t - (r.g - 1) * this.bar) / this.groove.beat))) : D.loop[(r.g + bar) % D.loop.length].name;
    return '<div class="ch-head"><span>' + D.name + '</span><b>Bar ' + Math.min(D.bars, bar + 1) + ' / ' + D.bars + '</b></div>'
      + '<div class="ch-sub">' + intro + '</div>'
      + '<div class="dz" style="--hit:' + ((lead / (span + lead)) * 100).toFixed(1) + '%">' + rows + '</div>'
      + '<div class="ch-stats"><span>Score <b>' + Math.round(r.score) + '</b></span><span>Combo <b>' + r.combo + '</b></span><span>' + (typeof r.last === 'string' ? r.last : '') + '</span></div>';
  }

  update(dt) {
    this.time += dt;
    const here = this.site.show(), hall = here && this.inHall;
    this.groove.update(hall && this.ctx.state() === 'play', D.chords);
    const r = this.run;
    if (r) {
      const { player: P, avatar } = this.ctx;
      if (!this.onSpot || P.riding || P.driving) return this.stop('You left the dance floor');
      const t = this.groove.now();
      for (const n of r.notes) if (!n.hit && t - n.t > D.window.ok) { n.hit = 'miss'; r.counts.miss++; r.combo = 0; r.last = 'Miss'; }
      const spot = this.site.pt(D.spot[0], D.spot[1]);
      P.pos.x += (spot.x - P.pos.x) * Math.min(1, dt * 8);
      P.pos.z += (spot.z - P.pos.z) * Math.min(1, dt * 8);
      P.vel.set(0, 0, 0);
      P.heading = this.site.heading(-1, 0);
      const h = P.heading, k = ease(clamp((t - r.at) / 0.16, 0, 1));
      const fwd = r.move === 'F' ? 0.2 : r.move === 'B' ? -0.2 : 0;
      avatar.root.rotation.y = h;
      avatar.root.position.x += Math.sin(h) * fwd * (1 - k * 0.4) + Math.cos(h) * r.lat;
      avatar.root.position.z += Math.cos(h) * fwd * (1 - k * 0.4) - Math.sin(h) * r.lat;
      if (r.notes.every((n) => n.hit)) this.finish();
    }
    this.cast.tags(this.ctx.camera, here && this.ctx.state() === 'play');
    if (!here) return;
    const t = this.groove.now(), st = this.state(t);
    for (const c of this.cast.people) {
      if (c.dancer) this.pose(c, this.state(t - c.lag), t);
      else if (c.coach) this.pose(c, st, t);
      else { c.pose[1] = 0; c.pose[2] = 0.1; c.pose[5] = Math.sin(this.time * 0.4) * 0.3; }
    }
    if (hall && st.g !== this.called) {
      this.called = st.g;
      if (st.g % 2 === 0) this.speakCoach(r ? pick(COUNTS) : D.loop[(st.g + 1) % D.loop.length].name + '! ' + pick(COUNTS));
    }
    this.cast.greet();
    this.cast.render(this.time);
  }
}
