// Club race meetups: every course in coursedata.js with a `meet`. A club meets somewhere real (a parking lot, the Nest
// bike racks, a trailhead, the Rose Garden lookout), dressed with its props (meetdress.js), and its organiser NPC is
// who you talk to: E joins the course's lobby (activities/races/racing.js, the server's Race object online, a solo
// lobby offline), and the ready key works once you are in what the course races in. RULES says what that is for each
// kind: a club coupe for the car meets, your own bike for the rides, on foot for the runs. Leaving it, or the meetup
// area before the go, takes you out. Bike and foot races are first person in Standard mode: the camera and Fun mode
// are held for the race and put back as they were after it. Checkpoints are markers in the course's `posts` style with
// a marshal or volunteer standing there during your race, who waves at your next checkpoint. Gates count here (the
// same crossing() the server runs) to drive the panel; online the server's time is the one that counts. While racing,
// traffic is ghosted for this player (world/traffic.js ctx.ghost).
import * as THREE from 'three';
import { COURSES } from './coursedata.js';
import { course, crossing } from './racerules.js';
import { Racing } from './racing.js';
import { POSTS, verge, canopy, rack, bannerPoles, board, clubFlag, table, ORANGE, WHITE } from './meetdress.js';
import { Cast, castLook } from '../../npc/cast.js';
import { merge } from '../kit/clubkit.js';
import { propMaterial } from '../kit/socialkit.js';
import { bindings as K } from '../../core/bindings.js';
import { saves } from '../../net/saves.js';
import { stat } from '../../core/stats.js';
import { raceBoard } from '../../net/race.js';
import { account } from '../../net/account.js';
import { clock, lapClock } from '../../core/realtime.js';
import { mapIcon } from '../../ui/maptiles.js';

const $ = (id) => document.getElementById(id);
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => '&#' + c.charCodeAt(0) + ';');
const ORD = (n) => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
const TALK = 3, RESULT_MS = 9000, JUMP = 60, WAVE = 250;
const SHORT = { grandloop: 'Grand Loop', hillclimb: 'Hillclimb', crit: 'Road Loop', gravel: 'Gravel', stairs: 'Stairs' };

/** What each kind of course is raced in: whether the player is in it, the ready hint, why they're out, and whether the view is held. */
const RULES = {
  car: { in: (m) => !!m.coupe, word: 'meet', need: 'Take a club coupe', left: 'Left the coupe', none: 'No club coupe at the start', crew: 'Marshal', roads: (r) => r.t === 'road' },
  bike: { in: (m) => m.ctx.player.riding && !m.ctx.player.driving, word: 'ride', need: 'Get on your bike', left: 'Off the bike', none: 'No bike at the start', crew: 'Volunteer', roads: () => true, hold: true },
  foot: { in: (m) => !m.ctx.player.riding && !m.ctx.player.driving, word: 'run', need: 'Off the bike for the run', left: 'Runners stay on foot', none: 'On foot at the start', crew: 'Volunteer', roads: (r) => r.t !== 'road', hold: true },
};

/** The props a `dress` entry names, built by meetdress.js. */
const DRESS = {
  canopy: (kit, c, at) => canopy(kit, at, c.club, c.color),
  rack: (kit, c, at, n) => rack(kit, at, n, [c.color, '#e8e3d6', '#2b2e31']),
  banner: (kit, c, at) => bannerPoles(kit, at, c.club, c.color),
  board: (kit, c, at) => board(kit, at, c.name, c.color),
  flag: (kit, c, at) => clubFlag(kit, at, c.club, c.color),
  table: (kit, c, at) => table(kit, at),
};

/** A course's map glyph: a car for the meets, two wheels for the rides, a stride for the runs. */
const GLYPH = {
  car: (g, x, y) => {
    g.fillRect(x - 4.5, y - 1, 9, 3.2);
    g.fillRect(x - 2.5, y - 3.4, 5, 2.6);
  },
  bike: (g, x, y) => {
    for (const s of [-2.6, 2.6]) {
      g.beginPath();
      g.arc(x + s, y + 1, 2.1, 0, Math.PI * 2);
      g.fill();
    }
  },
  foot: (g, x, y) => {
    g.beginPath();
    g.arc(x + 0.6, y - 3.4, 1.4, 0, Math.PI * 2);
    g.fill();
    g.fillRect(x - 0.8, y - 2, 2.2, 4);
    g.fillRect(x - 3, y + 1.6, 3, 1.6);
    g.fillRect(x + 1, y + 1.6, 3, 1.6);
  },
};

export class Meets {
  constructor(ctx) {
    this.ctx = ctx;
    this.run = null;
    this.result = null;
    this.near = null;
    this.held = null;
    this.best = this.load();
    saves.onReplace('trials', () => { this.best = this.load(); });
    this.mat = propMaterial();
    const clubs = COURSES.filter((c) => c.meet);
    this.cast = new Cast(ctx, clubs.reduce((n, c) => n + 1 + (c.group?.length || 0) + c.gates.length, 0));
    this.materials = [this.mat, ...this.cast.materials];
    const kit = { parts: [], scene: ctx.scene, materials: this.materials };
    this.meets = clubs.map((c, i) => {
      const rule = RULES[c.kind], plan = course(c.id), [mx, mz, mh] = c.meet, shirt = c.kind === 'car' ? ORANGE : c.color;
      const roads = ctx.data.roads.filter(rule.roads);
      const marshal = this.cast.add({ name: c.club, x: mx, z: mz, heading: (mh * Math.PI) / 180, look: castLook(40 + i, shirt, '#2b2e31'), lines: c.lines });
      for (const [k, [gx, gz, gh]] of (c.group || []).entries()) this.cast.add({ name: c.club, x: gx, z: gz, heading: (gh * Math.PI) / 180, act: 'stretch', look: castLook(140 + i * 10 + k, k % 2 ? WHITE : c.color, '#2b2e31') });
      for (const [prop, at, ...args] of c.dress || []) DRESS[prop](kit, c, at, ...args);
      const posts = c.gates.map((g, k) => {
        const v = verge({ x: g[0], z: g[1] }, roads);
        POSTS[c.posts](kit.parts, v, c.color);
        const flagger = this.cast.add({ name: rule.crew, x: v.x + v.nx * 0.9, z: v.z + v.nz * 0.9, heading: Math.atan2(-v.nx, -v.nz), look: castLook(60 + i * 20 + k, shirt, '#3a3d40'), shown: false });
        return { x: g[0], z: g[1], flagger };
      });
      mapIcon(ctx.mapTiles, mx, mz, (g, x, y) => {
        g.beginPath();
        g.arc(x, y, 7.5, 0, Math.PI * 2);
        g.fillStyle = c.kind === 'car' ? ORANGE : c.color;
        g.fill();
        g.fillStyle = WHITE;
        GLYPH[c.kind](g, x, y);
        g.lineWidth = 1.5;
        g.strokeStyle = '#ffffff';
        g.beginPath();
        g.arc(x, y, 7.5, 0, Math.PI * 2);
        g.stroke();
      }, { badge: false });
      return { def: c, id: c.id, name: c.name, short: SHORT[c.id] || c.name, rule, plan, marshal, posts };
    });
    const mesh = new THREE.Mesh(merge(kit.parts), this.mat);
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

  /** The lobby the player is in, or null. */
  get lobby() {
    return this.racing.lobby;
  }

  /** The club coupe this player drives, or null. */
  get coupe() {
    const D = this.ctx.player.driving;
    return D?.it?.loan && !D.idx ? D.it : null;
  }

  /** Whether the camera and Fun mode are held for a race (bike and foot races are first person in Standard mode). */
  get locked() {
    return !!this.held;
  }

  /** What traffic ghosts for: the racer's car (or true on foot or a bike) while their race is on, else null. */
  ghost() {
    const run = this.run;
    return run && run.phase !== 'wait' ? this.ctx.player.driving?.it || true : null;
  }

  get prompt() {
    const lob = this.lobby;
    if (lob) return lob.route.rule.in(this) ? K.hint('ready') + (this.racing.ready ? ' Not ready' : ' Ready') : '';
    if (this.run || !this.near) return '';
    const best = this.best[this.near.id]?.t;
    return K.hint('interact') + ' Join the ' + this.near.short + ' ' + this.near.rule.word + (best ? ' · best ' + lapClock(best) : '');
  }

  /** E at the organiser: join the course's lobby. */
  act() {
    const m = this.near;
    if (!m || this.run || this.lobby) return false;
    this.result = null;
    this.racing.join(m);
    this.cast.talk(m.marshal);
    this.ctx.tips?.show(m.def.kind === 'car' ? 'carmeet' : 'clubrace');
    return true;
  }

  /** The ready key in a lobby: ready up in what the course races in, or stop being ready. */
  toggleReady() {
    const lob = this.lobby;
    if (!lob) return false;
    if (!lob.route.rule.in(this) && !this.racing.ready) {
      this.ctx.toast(lob.route.rule.need + ' first', 1800);
      return true;
    }
    return this.racing.toggleReady();
  }

  go(route, at) {
    const P = this.ctx.player;
    const [lx, lz, lr] = route.def.lot;
    if (!route.rule.in(this) || Math.hypot(P.pos.x - lx, P.pos.z - lz) > lr) {
      this.racing.leave();
      this.ctx.toast(route.rule.none + ' · out of this one', 2600);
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
    stat('race.' + run.route.id);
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
    this.ctx.toast(why === 'full' ? 'The ' + route.short + ' ' + route.rule.word + ' is full' : 'The ' + route.short + ' lobby closed', 2400);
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

  /** Holds first person and Standard mode while a bike or foot race is on, and puts the player's own back after it. */
  hold() {
    const { cam, settings, views, setFun } = this.ctx, want = !!this.run && this.run.route.rule.hold;
    if (want) {
      this.held ??= { view: cam.view, fun: settings.fun };
      cam.view = views.findIndex((v) => v.fp);
      settings.fun = false;
    } else if (this.held) {
      cam.view = this.held.view;
      setFun(this.held.fun);
      this.held = null;
    }
  }

  update(dt) {
    const { player: P, state } = this.ctx, lob = this.lobby;
    this.racing.update(P);
    if (lob && !this.run) {
      const [lx, lz, lr] = lob.route.def.lot;
      if (state() !== 'play' || Math.hypot(P.pos.x - lx, P.pos.z - lz) > lr) {
        this.racing.leave();
        this.ctx.toast('Left the ' + lob.route.short + ' ' + lob.route.rule.word, 2200);
      }
    }
    const run = this.run;
    if (run && run.phase !== 'wait') this.step(run, dt);
    this.hold();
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
    const P = this.ctx.player, now = this.racing.now(), rule = run.route.rule;
    if (run.phase === 'count') {
      const D = P.driving;
      if (D) D.vx = D.vz = D.speed = 0;
      if (P.riding) this.ctx.bike.speed = 0;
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
    if (!rule.in(this)) return this.stop(rule.left + ' · out of the ' + run.route.short);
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
      foot = lob.wait || lob.busy ? '' : !route.rule.in(this) ? route.rule.need : K.text('ready') + (ready ? ' to cancel ready' : ' to ready up');
    } else if (run) {
      delete el.dataset.lobby;
      const { seq, per } = route.plan, def = route.def, n = seq.length / per, i = Math.min(Math.floor(run.k / per), n - 1);
      time = lapClock(run.time);
      if (run.phase === 'count') rows = '<li>Get ready · ' + Math.max(1, Math.ceil((run.at - this.racing.now()) / 1000)) + '</li>';
      else if (run.phase === 'wait') rows = '<li class="done">Finished · ' + lapClock(run.time) + '</li><li>Waiting for the others</li>';
      else {
        const g = seq[run.k], stage = def.passes ? 'Pass ' + (i + 1) + ' of ' + n + (i % 2 ? ' · down' : ' · up') : n > 1 ? 'Lap ' + (i + 1) + ' of ' + n : '';
        rows = (stage ? '<li>' + stage + '</li>' : '') + '<li>' + (run.k === seq.length - 1 ? 'Finish' : 'Checkpoint ' + ((run.k % per) + 1) + ' of ' + per) + ' · ' + Math.round(Math.hypot(g.x - P.x, g.z - P.z)) + ' m</li>';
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
