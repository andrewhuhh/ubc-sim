// Car meets: the two loan-coupe races (Marine Drive Grand Loop, Spanish Banks Hillclimb). Each meets in a real parking
// lot where a club's coupes are parked (world/parkingdata.js `loan`): a canopy, a folding table and a marshal with a
// clipboard. Talking to the marshal joins the course's lobby (activities/races/racing.js, the server's Race object
// online, a solo lobby offline); the ready key works from the driver's seat of a club coupe. Checkpoints are marshal
// posts on the verge: an orange flag stand and a cone pair, with a flagger standing there during your race, who waves
// at your next checkpoint. Gates count here (the same crossing() the server runs) to drive the panel; online the
// server's time is the one that counts. While racing, traffic is ghosted for this player (world/traffic.js ctx.ghost).
import * as THREE from 'three';
import { COURSES } from './coursedata.js';
import { course, crossing } from './racerules.js';
import { Racing } from './racing.js';
import { Cast, castLook } from '../../npc/cast.js';
import { ground, merge, post, frame, solid } from '../kit/clubkit.js';
import { propMaterial, signMaterial } from '../kit/socialkit.js';
import { bindings as K } from '../../core/bindings.js';
import { saves } from '../../net/saves.js';
import { raceBoard } from '../../net/race.js';
import { account } from '../../net/account.js';
import { clock, lapClock } from '../../core/realtime.js';
import { mapIcon } from '../../ui/maptiles.js';

const $ = (id) => document.getElementById(id);
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => '&#' + c.charCodeAt(0) + ';');
const ORD = (n) => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
const ORANGE = '#e8702a', WHITE = '#f1eee6', STEEL = '#5f6469', NAVY = '#1f3d78', CANVAS = '#2b4f7a';
const TALK = 3, RESULT_MS = 9000, JUMP = 60, WAVE = 250;
const SHORT = { grandloop: 'Grand Loop', hillclimb: 'Hillclimb' };

/** Where a marshal post stands for gate g: on the verge of the nearest road, on the side level with it. */
function verge(g, roads) {
  let best = null;
  for (const r of roads) for (let i = 0; i + 3 < r.p.length; i += 2) {
    const ax = r.p[i], az = r.p[i + 1], dx = r.p[i + 2] - ax, dz = r.p[i + 3] - az, L2 = dx * dx + dz * dz;
    if (!L2) continue;
    const t = Math.max(0, Math.min(1, ((g.x - ax) * dx + (g.z - az) * dz) / L2)), d = Math.hypot(ax + dx * t - g.x, az + dz * t - g.z);
    if (!best || d < best.d) best = { d, ux: dx / Math.sqrt(L2), uz: dz / Math.sqrt(L2), w: r.w || 8 };
  }
  const { ux, uz, w } = best || { ux: 1, uz: 0, w: 8 }, y = ground(g.x, g.z);
  const sides = [1, -1].map((s) => {
    const x = g.x + uz * s * (w / 2 + 2.4), z = g.z - ux * s * (w / 2 + 2.4);
    return { s, x, z, nx: uz * s, nz: -ux * s, off: Math.abs(ground(x, z) - y) };
  }).sort((a, b) => a.off - b.off);
  return { ...sides[0], ux, uz, w };
}

export class CarMeets {
  constructor(ctx) {
    this.ctx = ctx;
    this.run = null;
    this.result = null;
    this.near = null;
    this.best = this.load();
    saves.onReplace('trials', () => { this.best = this.load(); });
    this.mat = propMaterial();
    this.cast = new Cast(ctx, 2 + COURSES.filter((c) => c.meet).reduce((n, c) => n + c.gates.length, 0));
    this.materials = [this.mat, ...this.cast.materials];
    const roads = ctx.data.roads.filter((r) => r.t === 'road');
    const parts = [];
    this.meets = COURSES.filter((c) => c.meet).map((c, i) => {
      const plan = course(c.id), [mx, mz, mh] = c.meet;
      const marshal = this.cast.add({ name: c.club, x: mx, z: mz, heading: (mh * Math.PI) / 180, look: castLook(40 + i, ORANGE, '#2b2e31'), lines: [
        'Club coupes are on us. Bring them back with all four wheels.',
        c.laps ? c.laps + ' laps. Marshals every six hundred metres.' : 'Up to the Trail 6 lot, back down, up again.',
        'Traffic? Drive like it is not there. Tonight it is not.',
      ] });
      this.canopy(parts, c);
      const posts = c.gates.map((g, k) => {
        const v = verge({ x: g[0], z: g[1] }, roads);
        this.post(parts, v);
        const flagger = this.cast.add({ name: 'Marshal', x: v.x + v.nx * 0.9, z: v.z + v.nz * 0.9, heading: Math.atan2(-v.nx, -v.nz), look: castLook(60 + i * 20 + k, ORANGE, '#3a3d40'), shown: false });
        return { x: g[0], z: g[1], v, flagger };
      });
      mapIcon(ctx.mapTiles, mx, mz, (g, x, y) => {
        g.beginPath();
        g.arc(x, y, 7.5, 0, Math.PI * 2);
        g.fillStyle = ORANGE;
        g.fill();
        g.fillStyle = WHITE;
        g.fillRect(x - 4.5, y - 1, 9, 3.2);
        g.fillRect(x - 2.5, y - 3.4, 5, 2.6);
        g.lineWidth = 1.5;
        g.strokeStyle = '#ffffff';
        g.stroke();
      }, { badge: false });
      return { def: c, id: c.id, name: c.name, short: SHORT[c.id] || c.name, plan, marshal, posts };
    });
    const mesh = new THREE.Mesh(merge(parts), this.mat);
    mesh.castShadow = mesh.receiveShadow = true;
    ctx.scene.add(mesh);
    this.racing = new Racing({
      net: ctx.net,
      name: () => account.name || 'You',
      onGo: (route, at) => this.go(route, at),
      onFinish: (ms) => this.netFinish(ms),
      onResults: (route, list) => this.results(route, list),
      onDrop: (route, why) => this.drop(route, why),
    });
  }

  /** The club's tent: four legs, a peaked roof with a banner on the front valance, a folding table and two cones. */
  canopy(parts, c) {
    const [x, z, h] = c.canopy, f = frame([x, z], h), y = f.o.y, S = 1.5;
    for (const [a, b] of [[-S, -S], [S, -S], [-S, S], [S, S]]) {
      const p = f.pt(a, b);
      parts.push([post(p.x, p.y - 0.1, y + 2.4, p.z, 0.035), STEEL]);
    }
    parts.push([new THREE.ConeGeometry(S * Math.SQRT2 + 0.05, 0.7, 4, 1).rotateY(Math.PI / 4 + f.h).translate(x, y + 2.75, z), CANVAS]);
    for (const [a, b, w, rot] of [[0, S, 3, 0], [0, -S, 3, 0], [S, 0, 3, Math.PI / 2], [-S, 0, 3, Math.PI / 2]]) {
      const p = f.pt(a, b);
      parts.push([new THREE.BoxGeometry(w, 0.28, 0.03).rotateY(f.h + rot).translate(p.x, y + 2.27, p.z), CANVAS]);
    }
    const t = f.pt(0, 0.3);
    parts.push([new THREE.BoxGeometry(1.8, 0.05, 0.7).rotateY(f.h).translate(t.x, y + 0.74, t.z), WHITE]);
    for (const a of [-0.8, 0.8]) {
      const p = f.pt(a, 0.3);
      parts.push([post(p.x, p.y, y + 0.72, p.z, 0.02, 4), STEEL]);
    }
    const clip = f.pt(0.3, 0.3);
    parts.push([new THREE.BoxGeometry(0.24, 0.02, 0.32).rotateY(f.h + 0.3).translate(clip.x, y + 0.775, clip.z), '#8a6a44']);
    for (const a of [-2.4, 2.4]) {
      const p = f.pt(a, S + 0.8);
      parts.push([new THREE.ConeGeometry(0.17, 0.5, 8).translate(p.x, p.y + 0.25, p.z), ORANGE]);
    }
    solid(f, 0, 0.3, 1.8, 0.7, y, y + 0.78);
    const banner = signMaterial(512, 64, (g, w, hh) => {
      g.fillStyle = CANVAS;
      g.fillRect(0, 0, w, hh);
      g.fillStyle = WHITE;
      g.font = '700 34px system-ui, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(c.club.toUpperCase(), w / 2, hh / 2 + 2);
    });
    this.materials.push(banner);
    const front = f.pt(0, S + 0.02), sign = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.26), banner);
    sign.position.set(front.x, y + 2.27, front.z);
    sign.rotation.y = f.h;
    this.ctx.scene.add(sign);
  }

  /** A marshal post on the verge: a flag stand with an orange flag and a cone pair at the road's edge. */
  post(parts, v) {
    const y = ground(v.x, v.z);
    parts.push([post(v.x, y - 0.1, y + 2.1, v.z, 0.03), STEEL]);
    parts.push([new THREE.BoxGeometry(0.5, 0.06, 0.5).translate(v.x, y + 0.03, v.z), '#3a3d40']);
    parts.push([new THREE.BoxGeometry(0.02, 0.4, 0.62).rotateY(Math.atan2(v.ux, v.uz)).translate(v.x + v.ux * 0.32, y + 1.86, v.z + v.uz * 0.32), ORANGE]);
    for (const s of [-1.6, 1.6]) {
      const x = v.x - v.nx * 1.4 + v.ux * s, z = v.z - v.nz * 1.4 + v.uz * s, cy = ground(x, z);
      parts.push([new THREE.ConeGeometry(0.16, 0.46, 8).translate(x, cy + 0.23, z), ORANGE]);
      parts.push([new THREE.CylinderGeometry(0.095, 0.115, 0.07, 8).translate(x, cy + 0.27, z), WHITE]);
    }
  }

  /** The lobby the player is in, or null. */
  get lobby() {
    return this.racing.lobby;
  }

  /** The club coupe this player drives, or null. */
  get coupe() {
    const D = this.ctx.player.driving;
    return D?.it?.loan && !D.idx ? D.it : null;
  }

  /** What traffic ghosts for: the racer's car (or true on foot) while their race is on, else null. */
  ghost() {
    const run = this.run;
    return run && run.phase !== 'wait' ? this.ctx.player.driving?.it || true : null;
  }

  get prompt() {
    const lob = this.lobby;
    if (lob && this.ctx.player.driving) return this.coupe ? K.hint('ready') + (this.racing.ready ? ' Not ready' : ' Ready') : '';
    if (this.run || lob || !this.near) return '';
    const best = this.best[this.near.id]?.t;
    return K.hint('interact') + ' Join the ' + this.near.short + ' meet' + (best ? ' · best ' + lapClock(best) : '');
  }

  /** E at the marshal: join the meet's lobby. */
  act() {
    const m = this.near;
    if (!m || this.run || this.lobby) return false;
    this.result = null;
    this.racing.join(m);
    this.cast.talk(m.marshal);
    this.ctx.tips?.show('carmeet');
    return true;
  }

  /** The ready key in a lobby: ready up from a club coupe's driver's seat, or stop being ready. */
  toggleReady() {
    if (!this.lobby) return false;
    if (!this.coupe && !this.racing.ready) {
      this.ctx.toast('Take a club coupe first', 1800);
      return true;
    }
    return this.racing.toggleReady();
  }

  go(route, at) {
    const P = this.ctx.player;
    const [lx, lz, lr] = route.def.lot;
    if (!this.coupe || Math.hypot(P.pos.x - lx, P.pos.z - lz) > lr) {
      this.racing.leave();
      this.ctx.toast('No club coupe at the start · out of this one', 2600);
      return;
    }
    this.run = { route, at, phase: 'count', k: 0, splits: [], time: 0, beep: -1, net: !this.racing.local };
    this.result = null;
    this.last = P.pos.clone();
    this.show(route, true);
  }

  /** Shows a course's flaggers while its race is on. */
  show(route, on) {
    for (const p of route.posts) p.flagger.shown = on;
  }

  stop(text) {
    const run = this.run;
    this.racing.leave();
    this.show(run.route, false);
    this.run = null;
    this.ctx.toast(text, 2600);
  }

  pass(run) {
    run.splits.push(run.time);
    run.k++;
    if (run.k < run.route.plan.seq.length) return this.ctx.sound?.chime?.([659, 784, 988]);
    this.ctx.sound?.chime?.([523, 659, 784, 1047]);
    run.phase = 'wait';
    if (run.net) return;
    const ms = Math.round(run.time);
    this.racing.leave();
    this.netFinish(ms);
    this.results(run.route, [{ name: account.name || 'You', ms, me: true }]);
  }

  /** The server's time for this player's finish: the one that counts for the record. */
  netFinish(ms) {
    const run = this.run;
    if (!run) return;
    run.phase = 'wait';
    run.time = ms;
    const prev = this.best[run.route.id]?.t;
    run.prev = prev;
    run.record = prev == null || ms < prev;
    if (run.record) {
      this.best[run.route.id] = { t: Math.round(ms) };
      saves.set('trials', { ...(saves.get('trials') || {}), [run.route.id]: { t: Math.round(ms) } });
    }
  }

  /** The race's results, in finish order ({ name, ms or null, me }). */
  results(route, list) {
    const run = this.run?.route === route ? this.run : null;
    this.show(route, false);
    this.run = null;
    const mine = list.find((r) => r.me), place = list.indexOf(mine) + 1, time = mine?.ms ?? null;
    this.result = { route, time, place, record: !!run?.record, prev: run?.prev, standings: list, until: performance.now() + RESULT_MS, board: null };
    if (time == null) this.ctx.toast(route.short + ' · did not finish', 3000);
    else this.ctx.toast(route.short + (list.length > 1 ? ' · ' + ORD(place) + ' of ' + list.length : '') + ' in ' + lapClock(time) + (run?.record ? ' · new best' : ''), 4000, run?.record ? 'prize' : undefined);
    const res = this.result;
    raceBoard(route.id).then((b) => { if (b) res.board = b; });
  }

  /** The race socket closed early: a lobby ends, and a race carries on solo. */
  drop(route, why) {
    if (this.run) {
      this.run.net = false;
      this.ctx.toast('Lost the race server · finishing solo', 2600);
      return;
    }
    this.ctx.toast(why === 'full' ? 'The ' + route.short + ' meet is full' : 'The ' + route.short + ' lobby closed', 2400);
  }

  checkpoints() {
    const run = this.run;
    if (!run || run.phase === 'wait') return null;
    const { seq, per } = run.route.plan, from = Math.floor(run.k / per) * per;
    return seq.slice(from, from + per).map((g, i) => ({ x: g.x, z: g.z, done: from + i < run.k }));
  }

  panel() {
    return !!this.run || !!this.lobby || (!!this.result && performance.now() < this.result.until);
  }

  update(dt) {
    const { player: P, state } = this.ctx, lob = this.lobby;
    this.racing.update(P);
    if (lob && !this.run) {
      const [lx, lz, lr] = lob.route.def.lot;
      if (state() !== 'play' || Math.hypot(P.pos.x - lx, P.pos.z - lz) > lr) {
        this.racing.leave();
        this.ctx.toast('Left the ' + lob.route.short + ' meet', 2200);
      }
    }
    const run = this.run;
    if (run && run.phase !== 'wait') this.step(run, dt);
    if (this.run) this.last.copy(P.pos);
    this.near = null;
    if (!this.run && !lob && state() === 'play' && !P.driving && !P.riding) {
      for (const m of this.meets) if (Math.hypot(m.marshal.x - P.pos.x, m.marshal.z - P.pos.z) < TALK && Math.abs(m.marshal.y - P.pos.y) < 2.5) { this.near = m; break; }
    }
    const next = this.run && this.run.phase === 'go' ? this.run.route.plan.seq[this.run.k] : null;
    for (const m of this.meets) for (const p of m.posts) p.flagger.act = next && p.x === next.x && p.z === next.z && Math.hypot(P.pos.x - p.x, P.pos.z - p.z) < WAVE ? 'cheer' : 'stand';
    this.cast.update(dt, this.meets.some((m) => Math.hypot(m.marshal.x - P.pos.x, m.marshal.z - P.pos.z) < 300) || !!this.run);
    this.hud();
  }

  step(run, dt) {
    const P = this.ctx.player, now = this.racing.now();
    if (run.phase === 'count') {
      const D = P.driving;
      if (D) D.vx = D.vz = D.speed = 0;
      const n = Math.ceil((run.at - now) / 1000);
      if (n !== run.beep && n > 0) {
        run.beep = n;
        this.ctx.sound?.chime?.([660]);
      }
      if (now < run.at) return;
      run.phase = 'go';
      this.ctx.sound?.chime?.([1320]);
    }
    run.time = Math.max(0, now - run.at);
    if (!this.coupe) return this.stop('Left the coupe · out of the ' + run.route.short);
    if (Math.hypot(P.pos.x - this.last.x, P.pos.z - this.last.z) > JUMP) return this.stop(run.route.short + ' cancelled');
    if (!run.net && run.time > run.route.plan.cap) return this.stop(run.route.short + ' · out of time');
    const seq = run.route.plan.seq;
    while (run.phase === 'go' && run.k < seq.length && crossing(this.last, P.pos, seq[run.k]) >= 0) this.pass(run);
  }

  /** The race panel: the lobby, the race's laps and checkpoints, or the result and the course's board. */
  hud() {
    const el = $('run');
    if (!this.panel()) {
      if (!el.hidden && el.dataset.by === 'meets') {
        delete el.dataset.by;
        delete el.dataset.lobby;
        el.removeAttribute('data-live');
        el.hidden = true;
      }
      return;
    }
    el.hidden = false;
    el.dataset.by = 'meets';
    const run = this.run, lob = !run && this.lobby, res = !run && !lob && this.result;
    const route = run?.route || lob?.route || res.route, P = this.ctx.player.pos;
    let time = '', rows = '', foot = '';
    el.toggleAttribute('data-live', !res);
    if (lob) {
      const ready = this.racing.ready;
      el.dataset.lobby = lob.busy ? 'busy' : ready ? 'ready' : 'wait';
      time = lob.wait || lob.busy ? '' : clock(lob.ends - this.racing.now());
      rows = lob.wait ? '<li>Connecting</li>' : lob.busy ? '<li>Race on · ' + lob.busy + ' racing</li><li>Next lobby opens after</li>'
        : lob.members.map((m) => '<li class="' + (m.ready ? 'ready' : '') + (m.me ? ' me' : '') + '">' + esc(m.name) + '<span>' + (m.ready ? 'Ready' : '') + '</span></li>').join('');
      foot = lob.wait || lob.busy ? '' : !this.coupe ? 'Take a club coupe' : K.text('ready') + (ready ? ' to cancel ready' : ' to ready up');
    } else if (run) {
      delete el.dataset.lobby;
      const { seq, per } = route.plan, def = route.def, n = seq.length / per, i = Math.min(Math.floor(run.k / per), n - 1);
      time = lapClock(run.time);
      if (run.phase === 'count') rows = '<li>Get ready · ' + Math.max(1, Math.ceil((run.at - this.racing.now()) / 1000)) + '</li>';
      else if (run.phase === 'wait') rows = '<li class="done">Finished · ' + lapClock(run.time) + '</li><li>Waiting for the others</li>';
      else {
        const g = seq[run.k], stage = def.passes ? 'Pass ' + (i + 1) + ' of ' + n + (i % 2 ? ' · down' : ' · up') : 'Lap ' + (i + 1) + ' of ' + n;
        rows = '<li>' + stage + '</li><li>' + (run.k === seq.length - 1 ? 'Finish' : 'Checkpoint ' + ((run.k % per) + 1) + ' of ' + per) + ' · ' + Math.round(Math.hypot(g.x - P.x, g.z - P.z)) + ' m</li>';
      }
      if (run.net && run.phase !== 'count') {
        const f = this.racing.field();
        if (f.n > 1) rows += '<li class="field">' + f.done + ' of ' + f.n + ' in</li>';
      }
    } else {
      delete el.dataset.lobby;
      time = res.time != null ? lapClock(res.time) : 'DNF';
      rows = res.standings.length > 1 ? res.standings.map((r, i) => '<li class="place' + (r.me ? ' me' : '') + '"><b>' + (r.ms != null ? i + 1 : '–') + '</b>' + esc(r.name) + '<span>' + (r.ms != null ? lapClock(r.ms) : 'DNF') + '</span></li>').join('') : '';
      const b = res.board, best = this.best[route.id]?.t;
      if (b?.mine) foot = 'Club board · ' + ORD(b.mine.place) + ' · best ' + lapClock(b.mine.ms);
      else if (res.record) foot = res.prev != null ? 'New best · was ' + lapClock(res.prev) : 'First finish';
      else if (best != null) foot = 'Best ' + lapClock(best);
      if (b?.top?.length) rows += b.top.slice(0, 3).map(([name, ms, me], i) => '<li class="place board' + (me ? ' me' : '') + '"><b>' + (i + 1) + '</b>' + esc(name) + '<span>' + lapClock(ms) + '</span></li>').join('');
    }
    $('run-name').textContent = route.name;
    $('run-time').textContent = time;
    if ($('run-list').innerHTML !== rows) $('run-list').innerHTML = rows;
    $('run-foot').textContent = foot;
  }

  load() {
    const v = saves.get('trials');
    return v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([, b]) => Number.isFinite(b?.t))) : {};
  }
}
