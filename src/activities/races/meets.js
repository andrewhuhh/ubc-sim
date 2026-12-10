// Club race meetups: every course in coursedata.js with a `meet`. A club meets somewhere real (a parking lot, the Nest
// bike racks, a trailhead, the Rose Garden lookout), dressed with its props (meetdress.js), and its organiser NPC is
// who you talk to: E joins the course's lobby (activities/races/racing.js, the server's Race object online, a solo
// lobby offline), and the ready key works once you are in what the course races in. RULES says what that is for each
// kind: a coupe for the car meets (a club loaner or your own, in its own paint; the meets are coupe class), your own bike
// for the rides, on foot for the runs. Leaving it, or the meetup area before the go, takes you out. From the countdown to
// your finish a car racer is locked in: a tap of the interact key does nothing, holding it for LEAVE_HOLD quits the race
// and gets out (seatTarget), and the seat switch is refused. At the countdown each racer is put on their slot of the starting grid
// (gridplace.js) and held there until the go; every meet races in Standard mode (racemode.js holds it), and bike and
// foot races are first person: the camera is held for the race and put back as it was after it. Checkpoints are markers in the course's `posts` style with
// a marshal or volunteer, set out only during your race; the marshal waves at your next checkpoint and a beam of light
// (beam.js) stands on it, so nothing of the course shows outside a race but the meetup. Gates count here (the
// same crossing() the server runs) to drive the panel; online the server's time is the one that counts. While racing,
// traffic is ghosted for this player (world/traffic.js ctx.ghost), and so is every vehicle and player outside the race
// (clearcourse.js, from racers()). A passenger in a racer's coupe rides along (ridealong.js): locked in until the
// driver finishes or leaves (no hold to get out), with the same clear course and the run read-only in the race HUD.
import * as THREE from 'three';
import { COURSES } from './coursedata.js';
import { course, crossing } from './racerules.js';
import { Racing } from './racing.js';
import { placeOnSlot, holdOnSlot } from './gridplace.js';
import { POSTS, verge, canopy, rack, bannerPoles, board, clubFlag, table, ORANGE, WHITE } from './meetdress.js';
import { Cast, castLook } from '../../npc/cast.js';
import { merge } from '../kit/clubkit.js';
import { propMaterial } from '../kit/socialkit.js';
import { bindings as K } from '../../core/bindings.js';
import { saves } from '../../net/saves.js';
import { stat } from '../../core/stats.js';
import { raceBoard } from '../../net/race.js';
import { account } from '../../net/account.js';
import { lapClock } from '../../core/realtime.js';
import { mapIcon } from '../../ui/maptiles.js';
import { raceCue } from '../../audio/racecues.js';
import { lobbyCard, runView, resultCard, milestone } from './raceview.js';
import { Beam } from './beam.js';
import { ground } from '../kit/clubkit.js';
import { LEAVE_HOLD } from '../../ui/leave.js';
import { RideAlong } from './ridealong.js';

const ORD = (n) => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
const TALK = 3, RESULT_MS = 9000, JUMP = 60, WAVE = 250;
/** How long the locked-in driver's exit prompt shows after the interact key goes down, in ms (it also stays while held). */
export const PEEK = 2000;
const SHORT = { grandloop: 'Grand Loop', hillclimb: 'Hillclimb', crit: 'Road Loop', gravel: 'Gravel', stairs: 'Stairs' };

/** What each kind of course is raced in: whether the player is in it, the ready hint, why they're out, and whether the view is held. */
const RULES = {
  car: { in: (m) => !!m.coupe, word: 'meet', need: 'Take a coupe', left: 'Left the coupe', none: 'No coupe at the start', wrong: (m) => !!m.ctx.player.driving?.it && !m.ctx.player.driving.idx && 'Races are coupe class', crew: 'Marshal', roads: (r) => r.t === 'road' },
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
      const marks = [];
      const posts = c.gates.map((g, k) => {
        const v = verge({ x: g[0], z: g[1] }, roads);
        POSTS[c.posts](marks, v, c.color);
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
      const markers = new THREE.Mesh(merge(marks), this.mat);
      markers.castShadow = markers.receiveShadow = true;
      markers.visible = false;
      ctx.scene.add(markers);
      return { def: c, id: c.id, name: c.name, short: SHORT[c.id] || c.name, rule, plan, marshal, posts, markers, color: shirt };
    });
    const mesh = new THREE.Mesh(merge(kit.parts), this.mat);
    mesh.castShadow = mesh.receiveShadow = true;
    ctx.scene.add(mesh);
    this.beam = new Beam(ctx.scene, { race: true });
    this.materials.push(this.beam.mat);
    this.racing = new Racing({
      net: ctx.net,
      mode: ctx.raceMode,
      name: () => account.name || 'You',
      onGo: (route, at) => this.go(route, at),
      onFinish: (ms) => this.netFinish(ms),
      onResults: (route, list) => this.results(route, list),
      onDrop: (route, why) => this.drop(route, why),
    });
    this.ride = new RideAlong(ctx, this.meets.filter((m) => m.def.kind === 'car'));
  }

  /** Whether the runner holds the set position: the countdown of a foot race. */
  get prep() {
    return this.run?.phase === 'count' && this.run.route.def.kind === 'foot';
  }

  /** The lobby the player is in, or null. */
  get lobby() {
    return this.racing.lobby;
  }

  /** The coupe this player drives, a club loaner or their own, or null. */
  get coupe() {
    const D = this.ctx.player.driving, it = D?.it;
    return it && !D.idx && it.T.kind === 'coupe' && (it.loan || (it.own && it.mine)) ? it : null;
  }

  /** Whether this player is locked into their car for the race: from the countdown until they finish. */
  get seatLocked() {
    const run = this.run;
    return (!!run && run.phase !== 'wait' && run.route.def.kind === 'car' && !!this.coupe) || !!this.ride.run;
  }

  /**
   * The vehicle's interact target while locked in: a tap does nothing, a hold quits the race and gets out. Its prompt
   * stays hidden until the interact key goes down, then shows for PEEK ms or while the key is held.
   */
  seatTarget() {
    if (!this.seatLocked) return null;
    if (!this.run) return { key: this.ride.run, prompt: '', act: () => this.ctx.toast('Riding until the finish', 1200) };
    const peek = (this.peek ??= { held: false, until: 0 }), shown = peek.held || performance.now() < peek.until;
    return {
      key: this.run, prompt: shown ? 'Hold ' + K.hint('interact') + ' to exit vehicle and abandon race' : '', act: () => {},
      hold: { ms: LEAVE_HOLD, act: () => this.abandon(), down: () => Object.assign(peek, { held: true, until: performance.now() + PEEK }), up: () => { peek.held = false; } },
    };
  }

  /** The held interact key while locked in: out of the race, then out of the car. */
  abandon() {
    if (this.run) this.stop('Quit the ' + this.run.route.short);
    this.ctx.player.driving?.exit();
  }

  /** The other racers' peer ids while this player's race counts down or runs, else null (clearcourse.js). */
  racers() {
    const run = this.run, race = this.racing.race;
    if (!run || run.phase === 'wait') return this.ride.racers;
    if (this.field?.race !== race) this.field = { race, ids: new Set([...(race?.racers.values() || [])].map((r) => r.pid).filter(Boolean)) };
    return this.field.ids;
  }

  /** Whether the camera is held for a race (bike and foot races are first person). */
  get locked() {
    return !!this.held;
  }

  /** What traffic ghosts for: the racer's car (or true on foot or a bike) while their race is on, else null. */
  ghost() {
    const run = this.run;
    if (!run && this.ride.run) return this.ctx.player.driving?.it || true;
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
    raceCue(this.ctx.sound, 'join');
    this.cast.talk(m.marshal);
    this.ctx.tips?.show(m.def.kind === 'car' ? 'carmeet' : 'clubrace');
    return true;
  }

  /** The ready key in a lobby: ready up in what the course races in, or stop being ready. */
  toggleReady() {
    const lob = this.lobby;
    if (!lob) return false;
    if (!lob.route.rule.in(this) && !this.racing.ready) {
      this.ctx.toast(lob.route.rule.wrong?.(this) || lob.route.rule.need + ' first', 1800);
      return true;
    }
    const was = this.racing.ready, ok = this.racing.toggleReady();
    if (ok) raceCue(this.ctx.sound, was ? 'unready' : 'ready');
    return ok;
  }

  /** The held quit key: out of the race, or out of the lobby. */
  quit() {
    if (this.run) return this.stop('Quit the ' + this.run.route.short);
    const lob = this.lobby;
    if (!lob) return;
    this.racing.leave();
    raceCue(this.ctx.sound, 'quit');
    this.ctx.toast('Left the ' + lob.route.short + ' ' + lob.route.rule.word, 2000);
  }

  go(route, at) {
    const P = this.ctx.player;
    const [lx, lz, lr] = route.def.lot;
    if (!route.rule.in(this) || Math.hypot(P.pos.x - lx, P.pos.z - lz) > lr) {
      this.racing.leave();
      this.ctx.toast(route.rule.none + ' · out of this one', 2600);
      return;
    }
    const slot = this.racing.race?.slot;
    if (slot) placeOnSlot(this.ctx, slot);
    this.run = { route, at, phase: 'count', k: 0, splits: [], time: 0, beep: -1, net: !this.racing.local, slot };
    this.result = null;
    this.last = P.pos.clone();
    this.show(route, true);
  }

  /** Shows a course's flaggers while its race is on. */
  show(route, on) {
    for (const p of route.posts) p.flagger.shown = on;
    route.markers.visible = on;
    route.marshal.act = 'stand';
    if (!on) this.beam.hide();
  }

  stop(text) {
    const run = this.run;
    this.racing.leave();
    this.show(run.route, false);
    this.run = null;
    raceCue(this.ctx.sound, 'quit');
    this.ctx.toast(text, 2600);
  }

  pass(run) {
    run.splits.push(run.time);
    run.k++;
    this.ctx.raceHud.mark(milestone(run.route, run.k));
    const n = run.route.plan.seq.length;
    if (run.k < n) this.beam.flash();
    else this.beam.end();
    if (run.k < n) return raceCue(this.ctx.sound, run.k === n - 1 ? 'last' : 'gate');
    raceCue(this.ctx.sound, 'finish');
    const m = run.route.marshal;
    if (Math.hypot(m.x - this.ctx.player.pos.x, m.z - this.ctx.player.pos.z) < 120) {
      m.act = 'cheer';
      this.cast.say(m, 'Nice one!', 2000);
    }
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
      if (prev != null) raceCue(this.ctx.sound, 'best');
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
    return !!this.run || !!this.lobby || !!this.ride.run || (!!this.result && performance.now() < this.result.until);
  }

  /** Holds first person while a bike or foot race is on, and puts the player's own view back after it. */
  hold() {
    const { cam, views } = this.ctx, want = !!this.run && this.run.route.rule.hold;
    if (want) {
      this.held ??= { view: cam.view };
      cam.view = views.findIndex((v) => v.fp);
    } else if (this.held) {
      cam.view = this.held.view;
      this.held = null;
    }
  }

  update(dt) {
    const { player: P, state } = this.ctx, lob = this.lobby;
    this.racing.update(P);
    this.ride.update(state() === 'play' && !this.run && !lob);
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
    this.beam.update(dt);
    this.cast.update(dt, this.meets.some((m) => Math.hypot(m.marshal.x - P.pos.x, m.marshal.z - P.pos.z) < 300) || !!this.run);
    this.hud();
  }

  step(run, dt) {
    const P = this.ctx.player, now = this.racing.now(), rule = run.route.rule;
    if (run.phase === 'count') {
      const D = P.driving;
      if (D) D.vx = D.vz = D.speed = 0;
      if (P.riding) this.ctx.bike.speed = 0;
      if (run.slot) holdOnSlot(this.ctx, run.slot);
      const n = Math.ceil((run.at - now) / 1000);
      if (n !== run.beep && n > 0) {
        run.beep = n;
        raceCue(this.ctx.sound, 'beep');
        this.ctx.raceHud.count(String(n));
      }
      if (now < run.at) return;
      run.phase = 'go';
      raceCue(this.ctx.sound, run.route.def.kind === 'car' ? 'horn' : 'whistle');
      this.ctx.raceHud.count('GO');
      run.route.marshal.act = 'cheer';
      this.cast.say(run.route.marshal, 'Go!', 1500);
    }
    run.time = Math.max(0, now - run.at);
    if (!rule.in(this)) return this.stop(rule.left + ' · out of the ' + run.route.short);
    if (Math.hypot(P.pos.x - this.last.x, P.pos.z - this.last.z) > JUMP) return this.stop(run.route.short + ' cancelled');
    if (!run.net && run.time > run.route.plan.cap) return this.stop(run.route.short + ' · out of time');
    const seq = run.route.plan.seq;
    while (run.phase === 'go' && run.k < seq.length && crossing(this.last, P.pos, seq[run.k]) >= 0) this.pass(run);
    const g = run.phase === 'go' && seq[run.k];
    if (g) this.beam.at(g, ground(g.x, g.z), run.route.color);
  }

  /** The race HUD: the lobby card, the race's counter, or the result card with the course's board. */
  hud() {
    const H = this.ctx.raceHud;
    if (!this.panel()) return H.clear('meets');
    const own = this.run, run = own || this.ride.run, lob = !run && this.lobby, res = !run && !lob && this.result;
    const quit = lob || (own && own.phase !== 'wait') ? () => this.quit() : null;
    if (lob) return H.show('meets', { card: lobbyCard(lob.route, this.racing, !lob.route.rule.in(this) && lob.route.rule.need), quit });
    if (res) return H.show('meets', { card: resultCard(res, this.best[res.route.id]?.t, 'Club board'), dismiss: () => { res.until = 0; } });
    const { seq, per } = run.route.plan, def = run.route.def, n = seq.length / per, i = Math.min(Math.floor(run.k / per), n - 1);
    const stage = def.passes ? 'Pass ' + (i + 1) + '/' + n + (i % 2 ? ' · down' : ' · up') : n > 1 ? 'Lap ' + (i + 1) + '/' + n : '';
    H.show('meets', { run: runView(run.route, run, this.ctx.player.pos, own ? this.racing : this.ride.view, run.phase === 'go' && stage), quit });
  }

  load() {
    const v = saves.get('trials');
    return v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([, b]) => Number.isFinite(b?.t))) : {};
  }
}
