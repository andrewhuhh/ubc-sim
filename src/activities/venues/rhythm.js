import { Site, Cast, Groove, signMaterial, keyChip, npcLook } from '../kit/socialkit.js';
import { isTyping, clamp, loadBest, saveBest } from '../kit/clubkit.js';
import { earn, money } from '../../economy/wallet.js';
import { bindings as K } from '../../core/bindings.js';
import { icon } from '../../ui/kit/icons.js';

// A rhythm venue: the player stands on the mark its layout gives (the spot with role V.mark) and hits each step of the
// routine on the beat, while the room's people follow it. Skill is the timing; luck is the order the routine's bars come
// in when V.shuffle is set. A bar of V.loop has its steps `m` (lanes F, B, L, R) at beats `at` (or V.offsets). The first
// spot the layout marks sets the venue's level; each person stands at their own spot's height. Subclasses pose the
// people (pose) and the player (playerPose, drift).

export const LANES = { F: ['forward', 'arrow-up'], B: ['back', 'arrow-down'], L: ['left', 'arrow-left'], R: ['right', 'arrow-right'] };
const GRADES = [[0.95, 'S'], [0.85, 'A'], [0.7, 'B'], [0.5, 'C'], [0, 'D']];
const SPOT = 1.3;
export const ease = (k) => k * k * (3 - 2 * k);

export class Rhythm {
  constructor(ctx, ui, V, spare = 12) {
    this.ctx = ctx;
    this.ui = ui;
    this.V = V;
    this.site = new Site(ctx, V.place, V.id);
    this.site.onBind = () => this.bind();
    this.best = loadBest('ubcsim.' + V.id, (v) => { this.best = v; });
    this.groove = new Groove(ctx.sound, V.bpm, { drums: V.drums !== false });
    this.bar = this.groove.beat * 4;
    this.run = null;
    this.called = -1;
    this.time = 0;
    this.lead = null;
    const S = V.sign;
    this.signMat = signMaterial(512, 128, (g, w, h) => {
      g.fillStyle = S.bg;
      g.fillRect(0, 0, w, h);
      g.fillStyle = S.accent;
      g.fillRect(0, h - 14, w, 14);
      g.textBaseline = 'middle';
      g.textAlign = 'center';
      g.fillStyle = S.ink;
      g.font = '800 50px system-ui, sans-serif';
      g.fillText(S.title, w / 2, 46);
      g.fillStyle = S.accent;
      g.font = '700 26px system-ui, sans-serif';
      g.fillText(S.sub, w / 2, 92);
    });
    this.sign = this.site.sign(4, 1, this.signMat);
    this.cast = new Cast(this.site, [], spare);
    this.materials = [this.signMat, ...this.cast.materials];
    addEventListener('keydown', (e) => this.key(e), true);
  }

  /** The interior opened: hang the sign and stand everyone on their marks. */
  bind() {
    const S = this.site, board = S.spot('sign');
    if (board) {
      this.sign.position.set(board.s, board.tag.y ?? 3, board.t);
      this.sign.rotation.y = S.yaw(board);
    }
    if (!this.cast.people.length) this.stand();
    for (const c of this.cast.people) {
      const sp = S.all(c.role0)[c.k];
      if (sp) Object.assign(c, { s: sp.s, t: sp.t, s0: sp.s, t0: sp.t, y0: sp.y - S.y, y: sp.y - S.y, yaw: S.yaw(sp) });
    }
  }

  /** Stands a person on the k-th spot of a role (placed by bind). */
  add(role, k, o) {
    return this.cast.add({ s: 0, t: 0, s0: 0, t0: 0, y0: 0, yaw: 0, look: npcLook(o.seed * 31), role0: role, k, ...o });
  }

  get area() {
    return this.site.spot('area')?.tag.rect ?? null;
  }

  get loop() {
    return this.run?.loop ?? this.V.loop;
  }

  noteTimes(g, loop = this.loop) {
    const bar = loop[((g % loop.length) + loop.length) % loop.length];
    return (bar.at ?? this.V.offsets).map((o, i) => ({ t: (g * 4 + o) * this.groove.beat, m: bar.m[i] }));
  }

  get onSpot() {
    return this.site.near(this.site.spot(this.V.mark), SPOT);
  }

  get inArea() {
    const a = this.area;
    return !!a && this.site.within(a);
  }

  get loaned() {
    return !!this.run;
  }

  get prompt() {
    const P = this.ctx.player;
    if (P.riding || P.driving || P.swimming || !this.site.ready) return '';
    if (this.run) return K.hint('interact') + ' ' + this.V.text.stop;
    if (this.onSpot) return K.hint('interact') + ' ' + this.V.text.join + (this.best.score ? ' · best ' + this.best.score + ' (' + this.best.grade + ')' : '');
    const c = this.cast.nearest();
    return c ? K.hint('interact') + ' Chat with ' + c.name : '';
  }

  get leaving() {
    return this.run ? { name: this.V.name, go: () => this.stop(this.V.text.left) } : null;
  }

  press() {
    if (!this.prompt) return false;
    if (this.run) this.stop(this.V.text.left);
    else if (this.onSpot) this.start();
    else this.cast.chat(this.cast.nearest());
    return true;
  }

  start() {
    const { player: P, avatar, cam } = this.ctx, mark = this.site.spot(this.V.mark), V = this.V;
    const t = this.groove.now(), g = Math.floor(t / this.bar) + 2;
    const loop = V.shuffle ? [...V.loop].sort(() => Math.random() - 0.5) : V.loop;
    const notes = [];
    for (let b = g; b < g + V.bars; b++) notes.push(...this.noteTimes(b, loop).map((n) => ({ ...n, bar: b, hit: null })));
    this.run = { g, loop, notes, score: 0, combo: 0, maxCombo: 0, counts: { perfect: 0, great: 0, ok: 0, miss: 0 }, move: null, at: -9, lat: 0, last: '' };
    P.heading = mark.heading;
    if (cam) cam.yaw = P.heading + Math.PI;
    if (avatar) avatar.groove = (p) => this.run && this.playerPose(p, this.run, this.groove.now());
    this.ui.hideCard();
    this.ctx.tips?.show('rhythm');
  }

  stop(text) {
    if (!this.run) return;
    this.run = null;
    this.ctx.tips?.hide('rhythm');
    if (this.ctx.avatar) this.ctx.avatar.groove = null;
    if (text) this.ctx.toast(text, 2200);
  }

  key(e) {
    const r = this.run;
    if (!r || isTyping(e) || this.ctx.state() !== 'play') return;
    const m = this.V.lanes.find((l) => K.is(e, LANES[l][0]));
    if (!m) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (!e.repeat) this.hit(m);
  }

  hit(m) {
    const r = this.run, t = this.groove.now(), w = this.V.window;
    let best = null;
    for (const n of r.notes) if (!n.hit && n.m === m && Math.abs(n.t - t) <= w.ok && (!best || Math.abs(n.t - t) < Math.abs(best.t - t))) best = n;
    r.move = m;
    r.at = t;
    this.moved(r, m);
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

  /** A step was hit (on the beat or not). */
  moved() {}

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
    if (this.lead) this.cast.speak(this.lead, V.text.done[acc > 0.85 ? 0 : acc > 0.6 ? 1 : 2], 3000);
    const row = (k, v) => '<li><span>' + k + '</span><b>' + v + '</b></li>';
    this.ui.showCard('<div class="cc-head"><span class="ui-chip sm">' + V.text.chip + '</span><b>' + V.name + ' · ' + V.text.title + '</b></div>'
      + '<div class="cc-total"><b>' + score + '</b><span>grade ' + grade + ' · ' + Math.round(acc * 100) + '% on the beat</span></div>'
      + '<ul class="ui-list">' + row('Perfect / great / ok', r.counts.perfect + ' / ' + r.counts.great + ' / ' + r.counts.ok) + row('Missed', r.counts.miss) + row('Best combo', r.maxCombo) + row(V.text.paid, '+' + money(pay * 100)) + '</ul>'
      + '<div class="cc-best' + (record ? ' new' : '') + '">' + (record ? (prev ? 'New best! Previous ' + prev : V.text.first) : 'Best ' + prev + ' (' + this.best.grade + ')') + '</div>'
      + '<div class="cc-foot">' + K.hint('interact') + ' ' + V.text.again + '</div>', 16000);
    this.ctx.sound?.chime?.([523, 659, 784, 1047]);
    this.ctx.net?.send('clubscore', { c: V.id, s: score });
  }

  heard(name, s) {
    return name + ' ' + this.V.text.heard.replace('{score}', Math.round(s));
  }

  hud() {
    const r = this.run, V = this.V;
    if (!r) return '';
    const t = this.groove.now(), span = 2.2, lead = 0.35;
    const bar = Math.max(0, Math.floor(t / this.bar) - r.g);
    const rows = V.lanes.map((m) => {
      const [id, arrow] = LANES[m];
      const dots = r.notes.filter((n) => n.m === m && !n.hit && n.t > t - lead && n.t < t + span).map((n) => '<i style="left:' + (((n.t - t + lead) / (span + lead)) * 100).toFixed(1) + '%">' + icon(arrow) + '</i>').join('');
      return '<div class="dz-lane">' + keyChip(id, V.labels[m]) + '<div class="dz-track">' + dots + '</div></div>';
    }).join('');
    const intro = t < r.g * this.bar ? 'Get ready · ' + (5 + Math.min(3, Math.floor((t - (r.g - 1) * this.bar) / this.groove.beat))) : r.loop[(r.g + bar) % r.loop.length].name;
    return '<div class="ch-head"><span>' + V.name + '</span><b>Bar ' + Math.min(V.bars, bar + 1) + ' / ' + V.bars + '</b></div>'
      + '<div class="ch-sub">' + intro + '</div>'
      + '<div class="dz" style="--hit:' + ((lead / (span + lead)) * 100).toFixed(1) + '%">' + rows + '</div>'
      + '<div class="ch-stats"><span>Score <b>' + Math.round(r.score) + '</b></span><span>Combo <b>' + r.combo + '</b></span><span>' + (typeof r.last === 'string' ? r.last : '') + '</span></div>';
  }

  /** The lead's call each other bar while the player is in the room. */
  call() {}

  update(dt) {
    this.time += dt;
    const here = this.site.show(), inside = here && this.inArea;
    this.groove.update(inside && this.ctx.state() === 'play', this.V.chords);
    const r = this.run;
    if (r) {
      const { player: P } = this.ctx, mark = this.site.spot(this.V.mark);
      if (!this.onSpot || P.riding || P.driving) return this.stop(this.V.text.off);
      const t = this.groove.now();
      for (const n of r.notes) if (!n.hit && t - n.t > this.V.window.ok) { n.hit = 'miss'; r.counts.miss++; r.combo = 0; r.last = 'Miss'; }
      P.pos.x += (mark.x - P.pos.x) * Math.min(1, dt * 8);
      P.pos.z += (mark.z - P.pos.z) * Math.min(1, dt * 8);
      P.vel.set(0, 0, 0);
      P.heading = mark.heading;
      this.drift(r, t);
      if (r.notes.every((n) => n.hit)) this.finish();
    }
    this.cast.tags(this.ctx.camera, here && this.ctx.state() === 'play');
    if (!here) return;
    const t = this.groove.now();
    this.pose(t);
    const g = Math.floor(t / this.bar);
    if (inside && g !== this.called) {
      this.called = g;
      if (g % 2 === 0) this.call(g);
    }
    this.cast.greet();
    this.cast.render(this.time);
  }

  /** Moves the player's avatar with the step (after the mark holds them). */
  drift() {}

  /** Poses the room's people at groove time t. */
  pose() {}

  /** Poses the player's limbs mid-routine (avatar.groove). */
  playerPose() {}
}

export { clamp };
