// The races at the Wreck Beach night market: a sand oval beside the market, its tote booth (a table in the
// Festival, dealt by the room's casino as 'hr' on the races' clock), the big odds board in the infield and a few
// regulars who bet and cheer. The server draws the finishing order at the off; every client plays the same seeded
// script for it (racedata.js), so everyone nearby watches the same race on the server's clock.
import * as THREE from 'three';
import { HORSES, KINDS, KIND_NAMES, RACE, RACE_MIN, RACE_REVEAL, odds, form, script, progress, seeded, chances, field } from './racedata.js';
import { ChipStacks, feltPad, padAt, lit, FELT_ART } from './kit.js';
import { money } from '../../economy/wallet.js';
import { SharedRound } from './round.js';
import { merge, solid } from '../kit/clubkit.js';
import { paintMaterial } from '../../render/paint.js';
import { castLook } from '../../npc/cast.js';
import { now } from '../../net/casino.js';
import { stat } from '../../core/stats.js';
import { clock } from '../../core/realtime.js';
import { liveCanvas, artCanvas } from '../../render/canvasart.js';

/** The oval in the market's frame: its centre, half the straights, the lanes' radii and the rails. The line is at s. */
const T = { s: 52, d: 3, half: 12, lane0: 9, lane: 0.55, inner: 8.4, outer: 13.6 };
const WATCH = 90, SHOW = 160, LATE = 8, BACK = 8, ROWS = 9, COLS = [0, 0.55, 0.7, 0.85, 1];
const SPOTS = ['w', 'p', 's'];
const LEGS = [[0.15, 0.5, 0], [-0.15, 0.5, 0.6], [0.15, -0.5, 3.3], [-0.15, -0.5, 3.9]];
const REGULARS = [
  ['Walt', 61, '#3d4f63', '#26304a', 47, ['I watch the turn. Everybody else watches the line.', 'Never bet the grey on sand.', 'This bit of rail is my spot. Best view of the home straight.']],
  ['Bev', 62, '#c8102e', '#1d2430', 49.5, ['I had the winner last race. In my head.', 'I write my picks down now. Walt kept asking for proof.', 'You never hear the hooves over the shouting at the finish.']],
  ['Kenji', 63, '#2e7d4f', '#3a3a40', 55.5, ['I like a show bet. Third still gives you something to cheer for.', 'I used to pick by colour. My spreadsheet does about as well.', 'It’s the odds board I can’t take my eyes off.']],
  ['Marisol', 64, '#f2a900', '#26304a', 57.5, ['Thunderbird is overrated. Says me, every race.', 'If I lose my voice, tell Thunderbird it was worth it.', 'I only came down for a walk. Then I heard the race call.']],
  ['Ollie', 65, '#9fb8d6', '#1d2430', 44.5, ['I’m just here to sketch the horses. They never stand still.', 'The trick to drawing a race is leaving out most of the legs.', 'My notebook has five pages of grandstands and one good horse.']],
];
const short = (i) => HORSES[i].name.split(' ')[0].replace(/'s$/, '');
const odd = (h) => (h / 100).toFixed(2);

/** A point on lane radius R, x metres round the oval from the line (home straight first), with the way it faces. */
function oval(R, x) {
  const { s, d, half } = T, P = 4 * half + 2 * Math.PI * R;
  x = ((x % P) + P) % P;
  if (x < half) return [s + x, d - R, 1, 0];
  x -= half;
  if (x < Math.PI * R) { const a = x / R; return [s + half + R * Math.sin(a), d - R * Math.cos(a), Math.cos(a), Math.sin(a)]; }
  x -= Math.PI * R;
  if (x < 2 * half) return [s + half - x, d + R, -1, 0];
  x -= 2 * half;
  if (x < Math.PI * R) { const a = x / R; return [s - half - R * Math.sin(a), d + R * Math.cos(a), -Math.cos(a), -Math.sin(a)]; }
  return [s - half + (x - Math.PI * R), d - R, 1, 0];
}
const lap = (R) => 4 * T.half + 2 * Math.PI * R;

function horseMesh(h, i, mat) {
  const dark = '#1d1a17', skin = '#e0b48a';
  const body = merge([
    [new THREE.CapsuleGeometry(0.27, 0.95, 4, 10).rotateX(Math.PI / 2).scale(1, 1.1, 1).translate(0, 1.25, 0), h.coat],
    [new THREE.BoxGeometry(0.22, 0.75, 0.32).rotateX(0.65).translate(0, 1.62, 0.72), h.coat],
    [new THREE.BoxGeometry(0.2, 0.22, 0.56).rotateX(0.35).translate(0, 1.88, 1.08), h.coat],
    [new THREE.BoxGeometry(0.06, 0.62, 0.1).rotateX(0.65).translate(0, 1.74, 0.6), dark],
    [new THREE.BoxGeometry(0.1, 0.55, 0.12).rotateX(-0.5).translate(0, 1.12, -0.8), dark],
    ...[-1, 1].map((k) => [new THREE.BoxGeometry(0.05, 0.12, 0.05).translate(k * 0.07, 2.05, 0.9), h.coat]),
    [new THREE.BoxGeometry(0.3, 0.34, 0.26).rotateX(0.9).translate(0, 1.8, 0.1), h.silk],
    ...[-1, 1].map((k) => [new THREE.BoxGeometry(0.08, 0.08, 0.36).translate(k * 0.15, 1.78, 0.36), h.silk]),
    ...[-1, 1].map((k) => [new THREE.BoxGeometry(0.09, 0.3, 0.1).rotateX(-0.7).translate(k * 0.2, 1.52, 0.08), '#f1ece2']),
    ...[-1, 1].map((k) => [new THREE.BoxGeometry(0.08, 0.14, 0.18).translate(k * 0.21, 1.36, 0.2), dark]),
    [new THREE.SphereGeometry(0.1, 8, 6).translate(0, 1.98, 0.32), skin],
    [new THREE.SphereGeometry(0.115, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 2.0, 0.32), h.trim],
  ]);
  const g = new THREE.Group(), m = new THREE.Mesh(body, mat);
  m.castShadow = true;
  g.add(m);
  const cloth = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.3, 0.5).translate(0, 1.33, -0.12), lit(paintMaterial(new THREE.MeshStandardMaterial({ roughness: 0.8, map: numberTex(h, i) })), 0, 0.3));
  g.add(cloth);
  const leg = merge([
    [new THREE.BoxGeometry(0.13, 0.5, 0.16).translate(0, -0.25, 0), h.coat],
    [new THREE.BoxGeometry(0.08, 0.45, 0.09).translate(0, -0.72, 0), h.coat],
    [new THREE.BoxGeometry(0.11, 0.08, 0.13).translate(0, -0.97, 0.02), dark],
  ]);
  const legs = LEGS.map(([x, z]) => {
    const l = new THREE.Mesh(leg, mat);
    l.position.set(x, 1.0, z);
    l.castShadow = true;
    g.add(l);
    return l;
  });
  return { g, legs, cloth, phase: i, x: 0, back: false };
}

function numberTex(h, i) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const g = cv.getContext('2d');
  g.fillStyle = h.silk;
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = h.trim;
  g.font = '900 44px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(String(i + 1), 32, 35);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** A canvas texture that can be drawn again. */
function board(w, h, scale = 1) {
  const { cv, g } = artCanvas(w, h, scale);
  const tex = liveCanvas(new THREE.CanvasTexture(cv));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return { w, h, g, tex, key: '' };
}

export class Derby {
  constructor(fest, b) {
    this.fest = fest;
    this.b = b;
    this.f = fest.f;
    this.rules = 'Win: 1st · Place: top 2 · Show: top 3 · odds are fixed when you bet';
    this.chip = 100;
    this.round = new SharedRound(this, 'hr', { race: true, watch: WATCH, reveal: RACE_REVEAL });
    this.msg = this.note = '';
    this.hint = 'Tap W, P or S beside a horse';
    this.spots = HORSES.map((h, i) => SPOTS.map((s) => ({
      label: (i + 1) + ' · ' + h.name + ' · ' + KIND_NAMES[s], d: { b: s + (i + 1) },
    })));
    this.cam = { at: [0, -0.05, 1.03], eye: [0, 1.2, 2.3] };
    this.fit = b.fit;
    this.shot = { eye: new THREE.Vector3(), at: new THREE.Vector3(), on: false };
    this.centre = this.f.pt(T.s, T.d);
    this.lastT = 0;
    this.r = -1;
    this.sc = null;
    this.prev = null;
    this.done = false;
    this.mine = null;
    this.odds = odds(0);
    this.materials = [];
    this.group = new THREE.Group();
    this.group.position.copy(this.f.o);
    this.group.rotation.y = this.f.h;
    fest.scene.add(this.group);
    this.track();
    this.horseMat = paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, flatShading: true }));
    this.horses = HORSES.map((h, i) => {
      const o = horseMesh(h, i, this.horseMat);
      this.group.add(o.g);
      this.materials.push(o.cloth.material);
      return o;
    });
    this.materials.push(this.horseMat);
    this.pad = feltPad(fest.props, fest, b, 0, 0, 2.6, 0.86, (this.padTex = board(1300, 430, FELT_ART)).tex);
    this.pads = [this.pad];
    this.materials.push(this.pad.material);
    this.chips = new ChipStacks(fest.props, 140);
    this.regulars = REGULARS.map(([name, seed, shirt, pants, s, lines]) => {
      const p = this.f.pt(s, T.d - T.outer - 0.55);
      return { s, n: fest.cast.add({ name, x: p.x, z: p.z, heading: this.f.h, look: castLook(seed, shirt, pants), lines }) };
    });
    this.place(0);
  }

  /** The sand, rails, line, odds board and bleachers, in the market's frame (x along it, z out to sea). */
  track() {
    const y = (s, d) => this.f.pt(s, d).y - this.f.o.y;
    const outline = (R, n) => {
      const pts = [], P = lap(R);
      for (let k = 0; k < n; k++) { const [s, d] = oval(R, (k / n) * P); pts.push(new THREE.Vector2(s, -d)); }
      return pts;
    };
    const shape = new THREE.Shape(outline(T.outer - 0.3, 160));
    shape.holes.push(new THREE.Path(outline(T.inner + 0.2, 160)));
    const sand = new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2);
    const pos = sand.attributes.position;
    for (let k = 0; k < pos.count; k++) pos.setY(k, y(pos.getX(k), pos.getZ(k)) + 0.05);
    sand.computeVertexNormals();
    const sandMat = paintMaterial(new THREE.MeshStandardMaterial({ color: '#b48c62', roughness: 1, polygonOffset: true, polygonOffsetFactor: -2 }));
    const band = new THREE.Mesh(sand, sandMat);
    band.receiveShadow = true;
    this.group.add(band);
    const parts = [], white = '#f4f1ea';
    for (const R of [T.inner, T.outer]) {
      const n = Math.round(lap(R) / 2.4);
      let last = null;
      for (let k = 0; k <= n; k++) {
        const [s, d] = oval(R, (k / n) * lap(R)), h = y(s, d);
        if (k < n) parts.push([new THREE.BoxGeometry(0.08, 1.05, 0.08).translate(s, h + 0.52, d), white]);
        if (last) {
          const [s0, d0, h0] = last, len = Math.hypot(s - s0, d - d0);
          parts.push([new THREE.BoxGeometry(len + 0.06, 0.07, 0.09).rotateY(-Math.atan2(d - d0, s - s0)).translate((s + s0) / 2, (h + h0) / 2 + 1.02, (d + d0) / 2), white]);
        }
        last = [s, d, h];
      }
    }
    const fin = T.s, d0 = T.d - T.outer + 0.3, d1 = T.d - T.inner - 0.2;
    parts.push([new THREE.BoxGeometry(0.14, 0.02, d1 - d0).translate(fin, y(fin, (d0 + d1) / 2) + 0.07, (d0 + d1) / 2), white]);
    parts.push([new THREE.CylinderGeometry(0.06, 0.06, 2.6, 8).translate(fin, y(fin, d1 + 0.3) + 1.3, d1 + 0.3), '#c8102e']);
    parts.push([new THREE.CylinderGeometry(0.28, 0.28, 0.04, 16).rotateX(Math.PI / 2).translate(fin, y(fin, d1 + 0.3) + 2.6, d1 + 0.3), '#c8102e']);
    const bx = T.s, bd = T.d, by = y(bx, bd);
    for (const k of [-1, 1]) {
      parts.push([new THREE.BoxGeometry(0.22, 6.2, 0.22).translate(bx + k * 3.7, by + 3.1, bd + 0.4), '#2a2d33']);
      solid(this.f, bx + k * 3.7, bd + 0.4, 0.3, 0.3, this.f.o.y + by - 0.3, this.f.o.y + by + 6.2);
    }
    parts.push([new THREE.BoxGeometry(8.2, 4.2, 0.16).translate(bx, by + 4.1, bd + 0.14), '#1d2026']);
    const bs = 43, bw = 10;
    for (let k = 0; k < 3; k++) {
      const dd = T.d - T.outer - 1.3 - k * 0.9, top = 0.42 * (k + 1), h = y(bs, dd);
      parts.push([new THREE.BoxGeometry(bw, top, 0.9).translate(bs, h + top / 2, dd), k % 2 ? '#8a6a4a' : '#7a5a3a']);
      solid(this.f, bs, dd, bw, 0.9, this.f.o.y + h - 0.3, this.f.o.y + h + top);
    }
    const props = new THREE.Mesh(merge(parts), paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, flatShading: true })));
    props.castShadow = props.receiveShadow = true;
    this.group.add(props);
    this.tote = board(1024, 512);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(7.9, 3.95).rotateY(Math.PI), lit(paintMaterial(new THREE.MeshStandardMaterial({ map: this.tote.tex, roughness: 0.6 })), 0.35, 1));
    screen.position.set(bx, by + 4.1, bd + 0.05);
    this.group.add(screen);
    this.materials.push(sandMat, props.material, screen.material);
  }

  get prompt() {
    return 'Bet on the races';
  }

  get staked() {
    return this.round.staked;
  }

  get spendable() {
    return this.round.spendable;
  }

  opened() {
    this.msg = this.note = '';
  }

  changed() {
    this.sync();
  }

  phased() {
    this.note = '';
    const ph = this.round.phase;
    if (ph === 'shut' && this.fest.active === this.b) this.fest.say(this.b.npc, 'No more bets!');
    this.sync();
  }

  refused(err) {
    this.note = err === 'funds' ? 'Not enough on your UBCcard.' : err === 'closed' ? 'No more bets.' : err === 'min' ? 'Minimum ' + money(RACE_MIN) + ' a race.' : err === 'offline' || err === 'busy' ? "Can't reach the tote." : 'The tote refused that bet.';
  }

  drawn(out, mine) {
    this.mine = mine;
  }

  /** Seconds since the off of the round on now, negative before it. */
  get t() {
    const c = this.round.clock;
    return (now() - (this.round.r * c.round + c.draw)) / 1000;
  }

  /** The past finishing orders, newest first; a race still being run joins them when it finishes. */
  get past() {
    return this.round.hist.map((o) => o?.order).filter(Array.isArray);
  }

  /** The regulars' bets this round: one each, at a seeded moment in the betting window, mostly on the fancied horses. */
  regularBets(r) {
    const g = seeded(r, 3), win = chances(field(r)).w, shut = this.round.clock.shut / 1000;
    return this.regulars.map((reg, k) => {
      let x = g(), i = 0;
      while (i < 7 && x >= win[i]) x -= win[i++];
      const kind = 'wwps'[Math.floor(g() * 4)], c = [500, 1000, 1000, 2000, 2500, 5000][Math.floor(g() * 6)];
      return { reg, i, kind, c, at: 4 + g() * (shut - 10), k, said: false };
    });
  }

  sync() {
    const stacks = [];
    const at = (spot, k, mine) => {
      const i = Number(spot.slice(1)) - 1, col = SPOTS.indexOf(spot[0]);
      const u = mine ? COLS[col + 1] + 0.012 : COLS[col + 2] - 0.012 - (k % 2) * 0.017, v = 1 - (i + 1.5) / ROWS;
      return padAt(this.pad, u, v + (mine ? 0 : ((k % 3) - 1) * 0.02));
    };
    this.round.stacks.forEach(([bets, mine], k) => { for (const [spot, v] of Object.entries(bets)) stacks.push({ p: at(spot, k + 1, mine), v }); });
    const tr = (now() % this.round.clock.round) / 1000;
    for (const n of this.npcBets || []) if (n.at <= tr || this.round.phase !== 'bet') stacks.push({ p: at(n.kind + (n.i + 1), n.k, false), v: n.c });
    this.chips.set(stacks);
    this.fest.refresh(this);
  }

  pick(u, v) {
    if (this.round.phase !== 'bet') return null;
    const row = Math.floor((1 - v) * ROWS) - 1, col = COLS.findIndex((c, k) => u >= c && u < COLS[k + 1]) - 1;
    if (row < 0 || row > 7 || col < 0) return null;
    return { a: 'bet', d: { b: SPOTS[col] + (row + 1) }, rect: [COLS[col + 1], 1 - (row + 2) / ROWS, COLS[col + 2], 1 - (row + 1) / ROWS] };
  }

  act(a, d) {
    if (a === 'chip') this.chip = Number(d.v);
    else if (a === 'clear') this.round.clear();
    else if (a === 'rebet') {
      const t = Object.values(this.round.last).reduce((x, v) => x + v, 0);
      if (t <= this.spendable) this.round.rebet();
      else this.note = 'Not enough on your UBCcard to rebet ' + money(t) + '.';
    } else if (a === 'bet') {
      if (this.chip > this.spendable) this.note = 'Not enough on your UBCcard for another chip.';
      else if (this.round.bet(d.b, this.chip)) {
        this.note = this.msg = '';
        this.fest.tone('triangle', 1500, 1300, 0.04, 0.03);
      } else this.refused(this.round.online ? 'closed' : 'offline');
    }
    this.sync();
  }

  /** Running order at t: horse indices, leader first. */
  order(t) {
    if (!this.sc) return null;
    if (this.done && this.round.out?.order) return this.round.out.order;
    return HORSES.map((_, i) => i).sort((a, b) => progress(this.sc, b, t) - progress(this.sc, a, t));
  }

  view() {
    const s = this.staked, ph = this.round.phase, open = ph === 'bet' && this.round.online;
    return {
      info: [['Race', String(this.round.r % 1000)], ['On the board', money(s)]],
      live: this.status(), msg: (open && this.note) || this.msg || (this.round.online ? (open ? '' : this.sc ? '' : 'No more bets') : "Can't reach the tote."), hint: open ? this.hint : '',
      rows: [[{ kind: 'tray', a: 'chip', sel: this.chip, max: open ? this.spendable : 0 }, { a: 'clear', label: 'Clear', on: open && s > 0 }, { a: 'rebet', label: 'Rebet', on: open && !s && Object.keys(this.round.last).length > 0 }]],
    };
  }

  /** The rail's live line: the countdown, the gates, the running order or the result. */
  status() {
    const ph = this.round.phase, c = this.round.clock;
    if (ph === 'bet') return 'Off in ' + clock(c.shut - (now() % c.round) + (c.draw - c.shut));
    if (!this.sc) return 'At the gate';
    const o = this.order(this.t);
    return (this.done ? 'Result ' : '') + o.slice(0, 3).map((i, k) => (k + 1) + '. ' + short(i)).join('  ');
  }

  timer() {
    return this.round.left;
  }

  waiting() {
    return this.round.phase !== 'bet';
  }

  live(root) {
    const el = root.querySelector('.tr-live');
    const s = this.status();
    if (el && el.textContent !== s) el.textContent = s;
  }

  focus() {
    const v = this.shot;
    if (!this.sc || this.round.phase === 'bet') {
      this.b.fit = this.fit;
      this.fest.view.fov = this.b.fov;
      v.on = false;
      return { eye: this.fest.at(this.b, ...this.cam.eye), at: this.fest.at(this.b, ...this.cam.at) };
    }
    this.b.fit = null;
    this.fest.view.fov = 44;
    const lead = this.horses[this.order(this.t)[0]].g, aim = lead.getWorldPosition(new THREE.Vector3());
    aim.y += 1.2;
    const eye = this.f.pt(this.b.x, this.b.d - 4.5);
    eye.y += 6.5;
    if (!v.on) { v.at.copy(aim); v.on = true; }
    v.at.lerp(aim, 0.08);
    v.eye.copy(eye);
    return { eye: v.eye, at: v.at };
  }

  /** Puts horse i in lane i at u (0 the gate, 1 the line, 2 laps a race), facing on or back. */
  put(o, i, u, back, speed, dt) {
    const R = T.lane0 + i * T.lane, [s, d, ts, td] = oval(R, u * RACE.laps * lap(R));
    const h = this.f.pt(s, d).y - this.f.o.y;
    o.phase += dt * speed * 1.6;
    const amp = Math.min(1, speed / 5), bob = Math.abs(Math.sin(o.phase)) * 0.09 * amp;
    o.g.position.set(s, h + bob, d);
    o.g.rotation.y = Math.atan2(ts, td) + (back ? Math.PI : 0);
    o.legs.forEach((l, k) => { l.rotation.x = Math.sin(o.phase + LEGS[k][2]) * 0.75 * amp; });
  }

  place(dt) {
    const ph = this.round.phase, t = this.t, tr = (now() % this.round.clock.round) / 1000;
    this.horses.forEach((o, i) => {
      if (this.sc && ph !== 'bet') {
        const u = progress(this.sc, i, t), du = (progress(this.sc, i, t + 0.05) - u) / 0.05;
        return this.put(o, i, u, false, du * RACE.laps * lap(T.lane0 + i * T.lane), dt);
      }
      const prev = this.prev;
      if (prev && prev.r === this.round.r - 1 && tr < BACK) {
        const end = progress(prev.sc, i, 999), u = 1 + (end - 1) * (1 - tr / BACK);
        return this.put(o, i, u, true, ((end - 1) * RACE.laps * lap(T.lane0)) / BACK, dt);
      }
      this.put(o, i, 0, false, 0, dt);
      o.legs[0].rotation.x = Math.max(0, Math.sin(this.fest.time * 0.7 + i * 1.3)) * 0.3;
    });
  }

  tick(dt) {
    const P = this.fest.ctx.player.pos, near = Math.hypot(P.x - this.centre.x, P.z - this.centre.z);
    this.round.tick(near, this.fest.active === this.b);
    const r = this.round.r;
    if (r !== this.r) {
      if (!this.done) this.round.landed();
      if (this.sc) this.prev = { r: this.r, sc: this.sc };
      this.r = r;
      this.sc = null;
      this.done = false;
      this.mine = null;
      this.odds = odds(r);
      this.npcBets = this.regularBets(r);
      for (const n of this.regulars) n.n.act = 'stand';
      this.padKey = '';
    }
    this.group.visible = near < SHOW;
    if (!this.group.visible) return;
    const ph = this.round.phase, t = this.t, out = this.round.out;
    if (!this.sc && out?.order && ph === 'draw') {
      this.sc = script(r, out.order);
      if (t < 2 && near < 60) this.fest.tone('square', 990, 990, 0.35, 0.035);
      if (this.fest.active === this.b) this.fest.say(this.b.npc, "And they're off!");
      for (const n of this.regulars) n.n.act = 'cheer';
    }
    if (ph === 'draw' && !this.sc && t > LATE && !this.done) {
      this.done = true;
      this.round.landed();
      if (this.staked) this.msg = "Can't reach the tote.";
    }
    this.place(dt);
    this.regularsTick(t);
    if (this.sc && !this.done && t >= this.sc.T[out.order[2]]) this.finish(out.order);
    this.boards();
  }

  finish(order) {
    this.done = true;
    this.round.landed();
    const m = this.mine, s = m?.stake || 0, pay = m?.pay || 0;
    this.msg = s ? (pay ? 'You get ' + money(pay) + ' back on ' + money(s) + '.' : 'No luck this race.') : '';
    if (s) {
      stat('race.bet');
      if (pay > s) stat('race.win');
      if (this.fest.active === this.b) this.fest.tone('sine', pay > s ? 660 : 400, pay > s ? 990 : 320, 0.3, 0.05);
    }
    if (this.fest.active === this.b) this.fest.say(this.b.npc, HORSES[order[0]].name + ' wins it!');
    for (const n of this.npcBets) {
      const won = order.indexOf(n.i) < KINDS[n.kind];
      n.reg.n.act = won ? 'cheer' : 'stand';
      this.fest.say(n.reg.n, won ? (n.kind === 'w' ? 'Yes! ' + HORSES[n.i].name + '!' : 'Paid. I will take it.') : ['Next race.', 'Robbed.', 'Should have gone show.'][n.k % 3], 3000);
    }
    this.sync();
  }

  /** The regulars bet when their moment comes, then shout their horse home. */
  regularsTick(t) {
    const tr = (now() % this.round.clock.round) / 1000, t0 = this.lastT;
    this.lastT = t;
    let moved = false;
    for (const n of this.npcBets) {
      if (!n.said && tr >= n.at && this.round.phase === 'bet') {
        n.said = moved = true;
        this.fest.say(n.reg.n, money(n.c).replace('.00', '') + ' on ' + HORSES[n.i].name + ' to ' + KIND_NAMES[n.kind] + '.', 3000);
      }
      if (this.sc && !this.done && t > 4 && Math.floor((t + n.k * 1.7) / 6) !== Math.floor((t0 + n.k * 1.7) / 6)) this.fest.say(n.reg.n, 'Come on, ' + short(n.i) + '!', 2200);
    }
    if (moved) this.sync();
  }

  /** Redraws the pad and the infield board when what they show changes. */
  boards() {
    const past = this.past, fm = form(past), r = this.round.r;
    const padKey = r + '|' + past.length + '|' + (past[0] || []).join();
    if (padKey !== this.padKey) {
      this.padKey = padKey;
      this.drawPad(fm);
    }
    const ph = this.round.phase, st = this.status(), key = r + st + ph + padKey;
    if (key === this.tote.key) return;
    this.tote.key = key;
    this.drawTote(fm, past);
  }

  drawPad(fm) {
    const { g, w: W, h: H, tex } = this.padTex, rh = H / ROWS, o = this.odds;
    g.fillStyle = '#1f6b45';
    g.fillRect(0, 0, W, H);
    g.textBaseline = 'middle';
    g.strokeStyle = '#f2d27a';
    g.lineWidth = 3;
    g.fillStyle = '#f2d27a';
    g.font = '800 30px Georgia, serif';
    g.textAlign = 'left';
    g.fillText('RACE ' + (this.round.r % 1000), 16, rh / 2);
    g.textAlign = 'center';
    ['WIN', 'PLACE', 'SHOW'].forEach((t, k) => g.fillText(t, ((COLS[k + 1] + COLS[k + 2]) / 2) * W, rh / 2));
    HORSES.forEach((h, i) => {
      const y = (i + 1) * rh;
      for (let k = 0; k < 4; k++) g.strokeRect(COLS[k] * W + 1.5, y + 1.5, (COLS[k + 1] - COLS[k]) * W - 3, rh - 3);
      g.fillStyle = h.silk;
      g.fillRect(10, y + 7, rh - 14, rh - 14);
      g.fillStyle = h.trim;
      g.font = '900 28px system-ui, sans-serif';
      g.textAlign = 'center';
      g.fillText(String(i + 1), 10 + (rh - 14) / 2, y + rh / 2 + 1);
      g.textAlign = 'left';
      g.fillStyle = '#fbf7ee';
      g.font = '700 30px Georgia, serif';
      g.fillText(h.name, rh + 10, y + rh / 2 + 1);
      g.fillStyle = '#cfe3d4';
      g.font = '600 22px system-ui, sans-serif';
      g.textAlign = 'right';
      g.fillText(fm[i].join('-') || '–', COLS[1] * W - 12, y + rh / 2 + 1);
      g.textAlign = 'center';
      g.fillStyle = '#fbf7ee';
      g.font = '800 30px system-ui, sans-serif';
      SPOTS.forEach((k, c) => g.fillText(odd(o[k][i]), ((COLS[c + 1] + COLS[c + 2]) / 2) * W, y + rh / 2 + 1));
    });
    tex.needsUpdate = true;
  }

  drawTote(fm, past) {
    const { g, w: W, h: H, tex } = this.tote, ph = this.round.phase, o = this.odds;
    g.fillStyle = '#0d1117';
    g.fillRect(0, 0, W, H);
    g.textBaseline = 'middle';
    g.fillStyle = '#f2a900';
    g.font = '900 40px system-ui, sans-serif';
    g.textAlign = 'left';
    g.fillText('WRECK BEACH DERBY · RACE ' + (this.round.r % 1000), 24, 38);
    g.textAlign = 'right';
    g.fillStyle = '#fbf7ee';
    const live = ph !== 'bet' && !!this.sc && !this.done, ran = !!this.sc && this.done;
    g.fillText(ph === 'bet' ? this.status().toUpperCase() : ran ? 'RESULT' : live ? "THEY'RE OFF" : 'AT THE GATE', W - 24, 38);
    const rh = (H - 96) / 8, top = 82;
    const rows = live || ran ? this.order(ran ? 999 : this.t) : HORSES.map((_, i) => i);
    g.font = '700 24px system-ui, sans-serif';
    g.fillStyle = '#8b94a3';
    g.textAlign = 'right';
    if (!live && !ran) ['FORM', 'WIN', 'PLACE', 'SHOW'].forEach((h, k) => g.fillText(h, [700, 820, 910, 1000][k], top - 10));
    rows.forEach((i, k) => {
      const y = top + k * rh + rh / 2, h = HORSES[i], dim = ran && k > 2;
      g.globalAlpha = dim ? 0.45 : 1;
      g.textAlign = 'left';
      g.fillStyle = '#fbf7ee';
      g.font = '800 34px system-ui, sans-serif';
      if (live || ran) g.fillText(String(k + 1), 24, y);
      g.fillStyle = h.silk;
      g.fillRect(80, y - rh * 0.38, rh * 0.76, rh * 0.76);
      g.fillStyle = h.trim;
      g.textAlign = 'center';
      g.font = '900 30px system-ui, sans-serif';
      g.fillText(String(i + 1), 80 + rh * 0.38, y + 1);
      g.textAlign = 'left';
      g.fillStyle = '#fbf7ee';
      g.font = '700 34px system-ui, sans-serif';
      g.fillText(h.name, 80 + rh + 8, y);
      g.textAlign = 'right';
      if (ran && k < 3) {
        g.fillStyle = '#f2a900';
        g.fillText(SPOTS.slice(k).map((s) => odd(o[s][i])).join('  '), 1000, y);
      } else if (!live && !ran) {
        g.fillStyle = '#8b94a3';
        g.font = '600 28px system-ui, sans-serif';
        g.fillText(fm[i].join('-') || '–', 700, y);
        g.fillStyle = '#fbf7ee';
        g.font = '800 30px system-ui, sans-serif';
        SPOTS.forEach((s, c) => g.fillText(odd(o[s][i]), [820, 910, 1000][c], y));
      }
    });
    g.globalAlpha = 1;
    if (ran) {
      g.fillStyle = '#8b94a3';
      g.font = '600 22px system-ui, sans-serif';
      g.textAlign = 'right';
      g.fillText('PAYS PER $1: WIN  PLACE  SHOW', 1000, top - 10);
    } else if (past[0]) {
      g.fillStyle = '#8b94a3';
      g.font = '600 22px system-ui, sans-serif';
      g.textAlign = 'left';
      g.fillText('LAST ' + past[0].slice(0, 3).map((i) => i + 1).join('-'), 24, top - 10);
    }
    tex.needsUpdate = true;
  }
}
