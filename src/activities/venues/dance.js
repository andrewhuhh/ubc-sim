import { Site, Cast, Groove, signMaterial, keyChip, npcLook, pick } from '../kit/socialkit.js';
import { isTyping, clamp, loadBest, saveBest } from '../kit/clubkit.js';
import { earn, money } from '../../economy/wallet.js';
import { bindings as K } from '../../core/bindings.js';
import { icon } from '../../ui/kit/icons.js';

// A dance class on a floor whose layout marks the venue's spots: the player's tape mark ('floor', facing the mirror),
// the instructor ('coach'), the class ('dancer', each facing the mirror), the club's sign-up table ('desk'), the
// banner ('sign') and the floor's extent ('area', tag.rect in the interior's frame).

const LANES = [['F', 'forward', 'Rock forward', 'arrow-up'], ['B', 'back', 'Rock back', 'arrow-down'], ['L', 'left', 'Chassé left', 'arrow-left'], ['R', 'right', 'Chassé right', 'arrow-right']];
const COUNTS = ['Two, three, cha-cha-cha!', 'Rock it, back, cha-cha-cha!', 'And two, three, cha-cha-cha!', 'Side, together, side!'];
const GRADES = [[0.95, 'S'], [0.85, 'A'], [0.7, 'B'], [0.5, 'C'], [0, 'D']];
const SPOT = 1.3;
const ease = (k) => k * k * (3 - 2 * k);

export class DanceFloor {
  constructor(ctx, ui, V) {
    this.ctx = ctx;
    this.ui = ui;
    this.V = V;
    this.site = new Site(ctx, V.place, V.id);
    this.site.onBind = () => this.bind();
    this.best = loadBest('ubcsim.' + V.id, (v) => { this.best = v; });
    this.groove = new Groove(ctx.sound, V.bpm);
    this.bar = this.groove.beat * 4;
    this.run = null;
    this.called = -1;
    this.time = 0;
    this.signMat = signMaterial(512, 128, (g, w, h) => {
      g.fillStyle = '#002145';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#f2a900';
      g.fillRect(0, h - 14, w, 14);
      g.textBaseline = 'middle';
      g.textAlign = 'center';
      g.fillStyle = '#fbf7ee';
      g.font = '800 54px system-ui, sans-serif';
      g.fillText(V.name.toUpperCase(), w / 2, 46);
      g.fillStyle = '#f2a900';
      g.font = '700 26px system-ui, sans-serif';
      g.fillText('Latin night · Cha-cha', w / 2, 92);
    });
    this.sign = this.site.sign(4, 1, this.signMat);
    this.cast = new Cast(this.site, []);
    this.coach = null;
    this.materials = [this.signMat, ...this.cast.materials];
    addEventListener('keydown', (e) => this.key(e), true);
  }

  /** The interior opened: stand the class on its marks. */
  bind() {
    const S = this.site, V = this.V, board = S.spot('sign');
    if (board) {
      this.sign.position.set(board.s, board.tag.y ?? 3, board.t);
      this.sign.rotation.y = S.yaw(board);
    }
    if (this.cast.people.length) {
      for (const c of this.cast.people) {
        const sp = c.mark();
        if (sp) Object.assign(c, { s: sp.s, t: sp.t, s0: sp.s, t0: sp.t, yaw: S.yaw(sp) });
      }
      return;
    }
    const add = (sp, o) => sp && this.cast.add({ s: sp.s, t: sp.t, s0: sp.s, t0: sp.t, yaw: S.yaw(sp), look: npcLook(o.seed * 31), ...o });
    const at = (role, i) => () => S.all(role)[i];
    this.coach = add(S.spot('coach'), { ...V.coach, seed: 5, coach: true, mark: at('coach', 0) });
    S.all('dancer').forEach((sp, i) => {
      const [name, lines] = V.dancers[i] || [];
      add(sp, { name, role: name ? 'Dance Club' : null, lines, seed: 11 + i * 7, dancer: true, lag: (i % 3) * 0.02, mark: at('dancer', i) });
    });
    add(S.spot('desk'), { ...V.desk, seed: 77, mark: at('desk', 0) });
  }

  get area() {
    return this.site.spot('area')?.tag.rect ?? null;
  }

  noteTimes(g) {
    const V = this.V, bar = V.loop[((g % V.loop.length) + V.loop.length) % V.loop.length];
    return V.offsets.map((o, i) => ({ t: (g * 4 + o) * this.groove.beat, m: bar.m[i] }));
  }

  state(t) {
    const g = Math.floor(t / this.bar), start = Math.floor(g / this.V.loop.length) * this.V.loop.length;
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
    return this.site.near(this.site.spot('floor'), SPOT);
  }

  get inHall() {
    const a = this.area;
    return !!a && this.site.within(a);
  }

  get loaned() {
    return !!this.run;
  }

  get prompt() {
    const P = this.ctx.player;
    if (P.riding || P.driving || P.swimming || !this.site.ready) return '';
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
    const { player: P, avatar, cam } = this.ctx, floor = this.site.spot('floor');
    const t = this.groove.now(), g = Math.floor(t / this.bar) + 2;
    const notes = [];
    for (let b = g; b < g + this.V.bars; b++) notes.push(...this.noteTimes(b).map((n) => ({ ...n, bar: b, hit: null })));
    this.run = { g, notes, score: 0, combo: 0, maxCombo: 0, counts: { perfect: 0, great: 0, ok: 0, miss: 0 }, move: null, at: -9, lat: 0, last: '' };
    P.heading = floor.heading;
    if (cam) cam.yaw = P.heading + Math.PI;
    if (avatar) avatar.groove = (p) => this.groovePose(p);
    this.ui.hideCard();
  }

  stop(text) {
    if (!this.run) return;
    this.run = null;
    if (this.ctx.avatar) this.ctx.avatar.groove = null;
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
    const r = this.run, t = this.groove.now(), w = this.V.window;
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
    this.ui.popup(above, r.last + (r.combo >= 10 ? ' x' + r.combo : ''), kind === 'perfect');
    if (kind === 'perfect') this.ctx.clubSound?.tone('sine', 1320, 1320, 0.08, 0.04);
  }

  finish() {
    const r = this.run, V = this.V, total = r.notes.length;
    const acc = (r.counts.perfect + r.counts.great * 0.7 + r.counts.ok * 0.4) / total;
    const grade = GRADES.find(([a]) => acc >= a)[1], score = Math.round(r.score);
    const prev = this.best.score || 0, record = score > prev;
    if (record) {
      this.best = { score, grade };
      saveBest('ubcsim.' + V.id, this.best);
    }
    const pay = Math.round((1 + acc * 9) * 4) / 4;
    earn(pay, V.id);
    this.stop();
    this.speakCoach(acc > 0.85 ? 'Beautiful! You\'re ready for the social.' : acc > 0.6 ? 'Nice work! Keep those hips loose.' : 'Good start. Two, three, cha-cha-cha!');
    const row = (k, v) => '<li><span>' + k + '</span><b>' + v + '</b></li>';
    this.ui.showCard('<div class="cc-head"><span class="ui-chip sm">Dance</span><b>' + V.name + ' · Cha-cha</b></div>'
      + '<div class="cc-total"><b>' + score + '</b><span>grade ' + grade + ' · ' + Math.round(acc * 100) + '% on the beat</span></div>'
      + '<ul class="ui-list">' + row('Perfect / great / ok', r.counts.perfect + ' / ' + r.counts.great + ' / ' + r.counts.ok) + row('Missed', r.counts.miss) + row('Best combo', r.maxCombo) + row('Club thanks you', '+' + money(pay * 100)) + '</ul>'
      + '<div class="cc-best' + (record ? ' new' : '') + '">' + (record ? (prev ? 'New best! Previous ' + prev : 'First routine with the club!') : 'Best ' + prev + ' (' + this.best.grade + ')') + '</div>'
      + '<div class="cc-foot">' + K.hint('interact') + ' on the gold tape dances again</div>', 16000);
    this.ctx.sound?.chime?.([523, 659, 784, 1047]);
    this.ctx.net?.send('clubscore', { c: V.id, s: score });
  }

  heard(name, s) {
    return name + ' danced a ' + Math.round(s) + ' cha-cha with the ' + this.V.name;
  }

  speakCoach(text) {
    if (this.coach) this.cast.speak(this.coach, text, 3000);
  }

  hud() {
    const r = this.run, V = this.V;
    if (!r) return '';
    const t = this.groove.now(), span = 2.2, lead = 0.35;
    const bar = Math.max(0, Math.floor(t / this.bar) - r.g);
    const rows = LANES.map(([m, id, label, arrow], i) => {
      const dots = r.notes.filter((n) => n.m === m && !n.hit && n.t > t - lead && n.t < t + span).map((n) => '<i style="left:' + (((n.t - t + lead) / (span + lead)) * 100).toFixed(1) + '%">' + icon(arrow) + '</i>').join('');
      return '<div class="dz-lane l' + i + '">' + keyChip(id, label) + '<div class="dz-track">' + dots + '</div></div>';
    }).join('');
    const intro = t < r.g * this.bar ? 'Get ready · ' + (5 + Math.min(3, Math.floor((t - (r.g - 1) * this.bar) / this.groove.beat))) : V.loop[(r.g + bar) % V.loop.length].name;
    return '<div class="ch-head"><span>' + V.name + '</span><b>Bar ' + Math.min(V.bars, bar + 1) + ' / ' + V.bars + '</b></div>'
      + '<div class="ch-sub">' + intro + '</div>'
      + '<div class="dz" style="--hit:' + ((lead / (span + lead)) * 100).toFixed(1) + '%">' + rows + '</div>'
      + '<div class="ch-stats"><span>Score <b>' + Math.round(r.score) + '</b></span><span>Combo <b>' + r.combo + '</b></span><span>' + (typeof r.last === 'string' ? r.last : '') + '</span></div>';
  }

  update(dt) {
    this.time += dt;
    const here = this.site.show(), hall = here && this.inHall;
    this.groove.update(hall && this.ctx.state() === 'play', this.V.chords);
    const r = this.run;
    if (r) {
      const { player: P, avatar } = this.ctx, floor = this.site.spot('floor');
      if (!this.onSpot || P.riding || P.driving) return this.stop('You left the dance floor');
      const t = this.groove.now();
      for (const n of r.notes) if (!n.hit && t - n.t > this.V.window.ok) { n.hit = 'miss'; r.counts.miss++; r.combo = 0; r.last = 'Miss'; }
      P.pos.x += (floor.x - P.pos.x) * Math.min(1, dt * 8);
      P.pos.z += (floor.z - P.pos.z) * Math.min(1, dt * 8);
      P.vel.set(0, 0, 0);
      P.heading = floor.heading;
      const h = P.heading, k = ease(clamp((t - r.at) / 0.16, 0, 1));
      const fwd = r.move === 'F' ? 0.2 : r.move === 'B' ? -0.2 : 0;
      if (avatar) {
        avatar.root.rotation.y = h;
        avatar.root.position.x += Math.sin(h) * fwd * (1 - k * 0.4) + Math.cos(h) * r.lat;
        avatar.root.position.z += Math.cos(h) * fwd * (1 - k * 0.4) - Math.sin(h) * r.lat;
      }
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
      if (st.g % 2 === 0) this.speakCoach(r ? pick(COUNTS) : this.V.loop[(st.g + 1) % this.V.loop.length].name + '! ' + pick(COUNTS));
    }
    this.cast.greet();
    this.cast.render(this.time);
  }
}
