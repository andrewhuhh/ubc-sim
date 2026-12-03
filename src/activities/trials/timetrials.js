import * as THREE from 'three';
import { heightAt, GROUND } from '../../world/terrain.js';
import { TRIALS, TRIAL, presets } from './trialroutes.js';
import { bindings as K } from '../../core/bindings.js';
import { saves } from '../../net/saves.js';
import { crossing, course } from './racerules.js';
import { Racing } from './racing.js';
import { Meetups } from './meetups.js';
import { clock } from '../../core/realtime.js';

const $ = (id) => document.getElementById(id);
const ground = (x, z) => heightAt(x, z) + GROUND;
const fmtTime = (ms) => clock(ms, Math.floor) + '.' + Math.floor(ms % 1000 / 100);
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => '&#' + c.charCodeAt(0) + ';');

export class TimeTrials {
  constructor(ctx) {
    this.ctx = ctx;
    this.run = null;
    this.result = null;
    this.near = null;
    this.left = null;
    this.holdStart = null;
    this.last = ctx.player.pos.clone();
    this.best = this.load();
    this.discovered = new Set(saves.get('trialDiscoveries', []));
    this.mapped = new Set();
    this.boards = new Map();
    saves.onReplace('trials', () => { this.best = this.load(); });
    saves.onReplace('trialDiscoveries', (v) => {
      for (const id of v || []) this.discovered.add(id);
      this.drawMapIcons();
    });
    this.routes = TRIALS.map((def) => this.layout(def));
    this.meetups = new Meetups(ctx.scene, this.routes);
    this.materials = this.meetups.materials;
    this.drawMapIcons();
    this.racing = new Racing({
      net: ctx.net,
      onGo: (route, at) => this.start(route, { at }),
      onFinish: (ms) => this.netFinish(ms),
      onResults: (route, list) => this.netResults(route, list),
      onDrop: (route, why) => this.netDrop(route, why),
      onBoard: (board) => {
        const route = this.routes.find((r) => r.id === board.route);
        if (!route) return;
        this.boards.set(route.id, { entries: board.entries, at: performance.now(), loading: false, error: false });
        this.meetups.board(route, board.entries, fmtTime);
      },
    });
    $('run-ready').addEventListener('click', () => this.toggleReady());
    $('run-leave').addEventListener('click', () => {
      if (this.run) this.stop('Race abandoned');
      else {
        this.left = this.lobby?.route || this.near;
        this.racing.leave();
        this.result = null;
        this.near = null;
      }
    });
    $('run-join').addEventListener('click', () => this.press());
  }

  get lobby() { return this.racing.lobby; }
  get firstPerson() { return !!this.run && !this.run.restored && !!this.run.route.def.firstPerson; }
  get forcedMode() { return this.run && !this.run.restored ? this.run.want : null; }
  get mode() { return this.run && !this.run.restored ? this.run.route.def.mode : null; }
  get mount() { return this.ctx.driving?.() || (this.ctx.player.riding ? 'bike' : 'foot'); }

  layout(def) {
    const gates = def.gates.map(([x, z, deg, y]) => {
      const h = deg * Math.PI / 180;
      return { p: new THREE.Vector3(x, y ?? ground(x, z), z), h, F: new THREE.Vector3(Math.sin(h), 0, Math.cos(h)), R: new THREE.Vector3(Math.cos(h), 0, -Math.sin(h)) };
    });
    const seq = gates.map((_, i) => i).slice(1);
    if (def.loop) seq.push(0);
    return { def, id: def.id, name: def.name, gates, seq, course: course(def.id) };
  }

  discoveredPlaces() {
    return this.routes.filter((r) => r.def.hidden && this.discovered.has(r.id)).map((r) => ({ name: r.name, x: r.gates[0].p.x, z: r.gates[0].p.z, kind: 'trial' }));
  }

  drawMapIcons() {
    const img = this.ctx.mapImage;
    if (!img) return;
    const g = img.canvas.getContext('2d');
    for (const r of this.routes) {
      if (this.mapped.has(r.id) || r.def.hidden && !this.discovered.has(r.id)) continue;
      const x = (r.gates[0].p.x - img.minx) * img.scale, y = (r.gates[0].p.z - img.minz) * img.scale;
      g.save();
      g.beginPath();
      g.arc(x, y, 7, 0, Math.PI * 2);
      g.fillStyle = '#234843';
      g.fill();
      g.fillStyle = '#eee9d8';
      g.font = 'bold 9px sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(r.def.hidden ? '↟' : r.def.vehicle === 'car' ? 'M' : r.def.vehicle === 'bike' ? 'B' : 'R', x, y);
      g.restore();
      this.mapped.add(r.id);
    }
  }

  refusal(route, during = false) {
    if (this.mount === route.def.vehicle) {
      const start = route.gates[0].p, pos = this.ctx.player.pos;
      if (!during && (Math.hypot(start.x - pos.x, start.z - pos.z) >= TRIAL.startRadius || Math.abs(start.y - pos.y) >= 4)) return route.def.vehicle === 'car' ? 'Drive to the road marks to join' : 'Return to the start marks';
      return '';
    }
    if (route.def.vehicle === 'foot') return 'Leave your vehicle to run';
    if (route.def.vehicle === 'bike') return 'Bring your bike · ' + K.text('bike');
    return 'Take a coupe from the meetup';
  }

  get prompt() {
    if (this.run || this.lobby || !this.near || !this.ctx.active()) return '';
    const no = this.refusal(this.near);
    return no || K.hint('race') + (this.racing.online ? ' Join ' : ' Practice unranked · ') + this.near.name;
  }

  press() {
    if (!this.ctx.active()) return false;
    if (this.run) {
      if (this.armed && this.holdStart == null) this.holdStart = performance.now();
      return true;
    }
    if (this.lobby) return true;
    if (!this.near) return false;
    const no = this.refusal(this.near);
    if (no) this.ctx.toast(no, 2400);
    else if (this.racing.online) this.racing.join(this.near);
    else this.start(this.near);
    return true;
  }

  toggleReady() { return this.racing.toggleReady(); }
  release() { this.holdStart = null; this.armed = true; }

  start(route, { at = null } = {}) {
    const no = this.refusal(route);
    if (!this.ctx.active() || no) {
      this.racing.leave();
      this.ctx.toast(no || 'Leave your current activity before racing', 2400);
      return false;
    }
    if (this.run) this.restoreMode(this.run);
    const want = route.def.mode === 'fun';
    this.run = { route, phase: 'count', t: 0, time: 0, k: 0, splits: [], beep: -1, hold: this.ctx.player.pos.clone(), want, funWas: this.ctx.fun?.get(), viewWas: this.ctx.view?.get(), net: at != null, go: at };
    this.result = null;
    this.holdStart = null;
    this.armed = false;
    this.last.copy(this.ctx.player.pos);
    this.ctx.fun?.force(want);
    if (route.def.firstPerson) this.ctx.view?.force(true);
    this.ctx.toast(route.name + (at == null ? ' · unranked practice' : ' · server race'), 2200);
  }

  restoreMode(run) {
    if (!run || run.restored) return;
    run.restored = true;
    if (run.funWas != null) this.ctx.fun?.restore(run.funWas);
    if (run.route.def.firstPerson && run.viewWas != null) this.ctx.view?.restore(run.viewWas);
  }

  stop(text) {
    const run = this.run;
    if (!run) return;
    this.run = null;
    if (run.net) this.racing.leave();
    this.restoreMode(run);
    this.holdStart = null;
    this.left = run.route;
    this.meetups.update(null);
    this.ctx.toast(text, 2600);
  }

  pass(run) {
    run.splits.push(run.time);
    run.k++;
    if (run.k >= run.route.seq.length) this.finish(run);
    else this.ctx.sound?.chime?.([659, 784, 988]);
  }

  finish(run) {
    if (run.net) {
      run.phase = 'wait';
      return;
    }
    this.restoreMode(run);
    this.run = null;
    this.holdStart = null;
    this.left = run.route;
    this.result = { route: run.route, time: run.time, practice: true, until: performance.now() + TRIAL.resultMs };
    this.ctx.sound?.chime?.([523, 659, 784, 1047]);
    this.ctx.toast('Practice · ' + fmtTime(run.time) + ' · not ranked', 3500);
  }

  netFinish(ms) {
    const run = this.run;
    if (!run?.net || !Number.isFinite(ms)) return;
    run.phase = 'wait';
    run.time = ms;
    run.verified = true;
    const prev = this.best[run.route.id]?.t;
    run.record = prev == null || ms < prev;
    if (run.record) {
      this.best[run.route.id] = { t: Math.round(ms), splits: run.splits.map(Math.round) };
      saves.set('trials', this.best);
    }
    this.ctx.sound?.chime?.([523, 659, 784, 1047]);
  }

  netResults(route, list) {
    const run = this.run?.net && this.run.route === route ? this.run : null;
    if (!run) return;
    const mine = list.find((r) => r.me);
    if (!run.verified && mine?.ms != null) this.netFinish(mine.ms);
    this.restoreMode(run);
    this.run = null;
    this.holdStart = null;
    this.left = route;
    this.result = { route, time: mine?.ms ?? null, record: run.record, standings: list, until: performance.now() + TRIAL.resultMs };
    this.refreshBoard(route, true);
    this.ctx.toast(route.name + ' · ' + (mine?.ms == null ? 'did not finish' : fmtTime(mine.ms)), 3500);
  }

  netDrop(route, why) {
    const run = this.run;
    if (run?.net && run.verified) {
      this.run = null;
      this.restoreMode(run);
      this.holdStart = null;
      this.result = { route, time: run.time, record: run.record, until: performance.now() + TRIAL.resultMs };
      this.ctx.toast('Connection lost · your finish was recorded', 3000);
    } else if (run?.net) this.stop('Race connection lost · run cancelled, not ranked');
    else this.ctx.toast(why === 'full' ? 'Meetup full · try again shortly' : 'Race unavailable · rejoin to retry', 3000);
    this.left = route;
  }

  checkpoints() {
    const run = this.run;
    if (!run) return null;
    return run.route.seq.map((gi, k) => ({ x: run.route.gates[gi].p.x, z: run.route.gates[gi].p.z, done: k < run.k }));
  }

  async refreshBoard(route, force = false) {
    if (!this.racing.online) return;
    const old = this.boards.get(route.id);
    if (old?.loading || !force && old && performance.now() - old.at < 30000) return;
    const board = { entries: old?.entries, loading: true, at: performance.now(), error: false };
    this.boards.set(route.id, board);
    try {
      const result = await this.racing.leaderboard(route);
      board.entries = result.entries;
      this.meetups.board(route, result.entries, fmtTime);
    } catch {
      board.error = true;
    } finally {
      board.loading = false;
    }
  }

  panel() { return !!this.run || !!this.lobby || !!this.near || !!this.result && performance.now() < this.result.until; }

  update(dt) {
    const { player: P, state } = this.ctx;
    const lob = this.lobby;
    if (lob && !this.run) {
      if (this.refusal(lob.route) || !this.ctx.active() || state() !== 'play') {
        this.racing.leave();
        this.ctx.toast('Left the meetup queue', 2000);
      }
    }
    const run = this.run;
    if (run) {
      if (run.want !== this.ctx.fun?.get()) this.ctx.fun?.force(run.want);
      if (run.route.def.firstPerson && this.ctx.view?.get() !== 3) this.ctx.view?.force(true);
      if (!this.ctx.active() || state() !== 'play' || this.refusal(run.route, true)) this.stop('Race cancelled');
      else if (P.pos.distanceTo(this.last) > 40) this.stop('Left the course · run cancelled');
      else if (this.holdStart != null && performance.now() - this.holdStart >= TRIAL.giveUp * 1000) this.stop('Race abandoned');
      else {
        if (run.net) this.racing.update(P, { mode: this.ctx.fun?.get() ? 'fun' : 'normal', mount: this.mount, firstPerson: this.ctx.view?.get() === 3 });
        if (run.net || this.ctx.active()) this.step(run, dt);
      }
    }
    this.last.copy(P.pos);
    this.near = null;
    if (this.left && P.pos.distanceTo(this.left.gates[0].p) > TRIAL.startRadius + 6) this.left = null;
    if (!this.run && state() === 'play') {
      for (const route of this.routes) {
        const start = route.gates[0].p;
        const at = route.def.meetup;
        const byStart = Math.hypot(start.x - P.pos.x, start.z - P.pos.z) < TRIAL.startRadius && Math.abs(start.y - P.pos.y) < 4;
        const byBoard = at && Math.hypot(at[0] - P.pos.x, at[1] - P.pos.z) < 20 && Math.abs(ground(...at) - P.pos.y) < 4;
        if (!byStart && !byBoard) continue;
        if (route.def.hidden && !this.discovered.has(route.id)) {
          this.discovered.add(route.id);
          saves.set('trialDiscoveries', [...this.discovered]);
          this.drawMapIcons();
          this.ctx.toast('Found ' + route.name, 2600);
        }
        if (route !== this.left) this.near = route;
        break;
      }
    }
    if (this.near) this.refreshBoard(this.near);
    for (const route of this.routes) {
      const at = route.def.meetup;
      if (at && Math.hypot(P.pos.x - at[0], P.pos.z - at[1]) < 20) this.refreshBoard(route);
    }
    this.meetups.update(this.run);
    this.hud();
  }

  step(run, dt) {
    if (run.phase === 'wait') return;
    const { player: P, bike } = this.ctx;
    if (run.phase === 'count') {
      run.t = run.net ? TRIAL.countdown - (run.go - this.racing.now()) / 1000 : run.t + dt;
      bike.speed = 0;
      if (P.driving) P.driving.vx = P.driving.vz = P.driving.speed = 0;
      if (!P.driving) P.pos.copy(run.hold);
      P.vel.set(0, 0, 0);
      const n = Math.ceil(TRIAL.countdown - run.t);
      if (n !== run.beep && n > 0) {
        run.beep = n;
        this.ctx.sound?.chime?.([660]);
      }
      if (run.t >= TRIAL.countdown) {
        run.phase = 'go';
        this.ctx.sound?.chime?.([1320]);
      }
      return;
    }
    run.time = run.net ? Math.max(0, this.racing.now() - run.go) : run.time + dt * 1000;
    const gate = run.route.course.seq[run.k];
    if (crossing(this.last, P.pos, gate) >= 0) this.pass(run);
  }

  hud() {
    const el = $('run');
    if (!this.panel()) { el.hidden = true; return; }
    const run = this.run, lob = !run && this.lobby;
    const res = !run && !lob && this.result && performance.now() < this.result.until ? this.result : null;
    const route = run?.route || lob?.route || res?.route || this.near;
    if (!route) { el.hidden = true; return; }
    el.hidden = false;
    el.toggleAttribute('data-live', !res);
    el.toggleAttribute('data-racing', !!run);
    if (lob) el.dataset.lobby = this.racing.ready ? 'ready' : 'wait';
    else delete el.dataset.lobby;
    $('run-name').textContent = route.name;
    $('run-kind').textContent = run ? run.net ? 'SERVER RACE' : 'UNRANKED PRACTICE' : lob ? 'MEETUP QUEUE' : res ? res.practice ? 'PRACTICE RESULT · UNRANKED' : 'RACE RESULTS' : 'MEETUP';
    $('run-time').textContent = run ? run.phase === 'count' ? String(Math.max(1, Math.ceil(TRIAL.countdown - run.t))) : fmtTime(run.time) : res ? res.time == null ? 'DNF' : fmtTime(res.time) : lob?.ends ? clock(lob.ends - this.racing.now()) : '';
    let rows = '', foot = '';
    if (lob) {
      rows = lob.wait ? '<li>Connecting…</li>' : lob.busy ? '<li>Race in progress · ' + lob.busy + ' racers</li>' : lob.members.map((m) => '<li class="' + (m.ready ? 'ready ' : '') + (m.me ? 'me' : '') + '">' + esc(m.name) + '<span>' + (m.ready ? 'Ready' : 'Not ready') + '</span></li>').join('');
      foot = lob.wait || lob.busy ? 'Leave the start to exit' : K.text('ready') + (this.racing.ready ? ' · undo ready' : ' · ready to start sooner');
    } else if (run) {
      if (run.phase === 'wait') rows = '<li>' + (run.verified ? 'Finished · waiting for the field' : 'Checking finish with server…') + '</li>';
      else if (run.phase === 'count') rows = '<li>Hold at the start</li>';
      else {
        const gate = route.gates[route.seq[run.k]].p;
        rows = '<li>' + (run.k === route.seq.length - 1 ? 'Finish' : 'Checkpoint ' + (run.k + 1) + ' / ' + route.seq.length) + '<span>' + Math.round(gate.distanceTo(this.ctx.player.pos)) + ' m</span></li>';
      }
      foot = 'Hold ' + K.text('race') + ' to leave' + (route.def.firstPerson ? ' · first person' : '');
    } else if (res) {
      rows = (res.standings || []).map((r, i) => '<li class="place' + (r.me ? ' me' : '') + '"><b>' + (r.ms == null ? '–' : i + 1) + '</b>' + esc(r.name) + '<span>' + (r.ms == null ? 'DNF' : fmtTime(r.ms)) + '</span></li>').join('');
      foot = res.practice ? 'Practice times are not ranked' : res.record ? 'Personal best · server verified' : 'Server verified results';
    } else {
      rows = '<li>' + esc(presets(route.def)) + '</li>';
      foot = this.refusal(route) || (this.racing.online ? 'Everyone queued starts when the timer ends' : 'Offline · practice is not ranked');
    }
    if ($('run-list').innerHTML !== rows) $('run-list').innerHTML = rows;
    $('run-foot').textContent = foot;
    $('run-board').hidden = !!run;
    if (!run) {
      const board = this.boards.get(route.id);
      const entries = board?.entries;
      const records = entries?.length ? entries.slice(0, 5).map((r, i) => '<li class="' + (r.me ? 'me' : '') + '"><b>' + (i + 1) + '</b>' + esc(r.name) + '<span>' + fmtTime(r.ms) + '</span></li>').join('') : '<li>' + (!this.racing.online ? 'Offline · records unavailable' : board?.error ? 'Records unavailable' : !board || board.loading ? 'Loading records…' : 'No finishes yet') + '</li>';
      if ($('run-records').innerHTML !== records) $('run-records').innerHTML = records;
    }
    $('run-ready').hidden = !lob || !!lob.wait || !!lob.busy;
    $('run-ready').textContent = this.racing.ready ? 'Not ready' : 'Ready';
    $('run-join').hidden = !!run || !!lob || !!res || !this.ctx.active() || !!this.refusal(route);
    $('run-join').textContent = this.racing.online ? 'Join race' : 'Practice unranked';
    $('run-leave').hidden = !run && !lob;
    $('giveup-bar').style.width = run && this.holdStart != null ? Math.min(100, (performance.now() - this.holdStart) / (TRIAL.giveUp * 10)) + '%' : '0%';
  }

  load() {
    const v = saves.get('trials');
    return v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([id, b]) => TRIALS.some((r) => r.id === id) && Number.isFinite(b?.t))) : {};
  }
}
