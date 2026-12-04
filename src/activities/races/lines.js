// Parkour lines: Skyline and Point Grey Traverse, the two hidden Fun-mode runs (coursedata.js kind 'parkour'). Neither
// has a map icon or a place until the player finds its start: a chalk tag on the Gage East Tower roof, and a worn rope
// with a crew hanging out by the Trail 6 lean-tos. Found lines are saved under 'lines'. E at the start joins the line's
// lobby (activities/races/racing.js: the server's Race object online, a solo lobby offline), the ready key works in the
// start zone, and the run forces Fun mode on for its length (the camera stays free). Aerial checkpoints are masts with
// streamers on the roofs, beaches and in the canopy: pass the mast within the streamers' height. The line's fixed swing
// anchors (rooftop masts and tower cranes along Skyline) register in world/anchors.js before traversal builds its anchor
// grid, and main.js keeps the canopy trees near both lines on every graphics preset (racerules.js nearLine), so ranked
// runs swing on the same anchors everywhere. While racing, traffic is ghosted for this player.
import * as THREE from 'three';
import { COURSES } from './coursedata.js';
import { course, crossing } from './racerules.js';
import { Racing } from './racing.js';
import { Cast, castLook } from '../../npc/cast.js';
import { ground, merge, post } from '../kit/clubkit.js';
import { propMaterial, signMaterial } from '../kit/socialkit.js';
import { addAnchor } from '../../world/anchors.js';
import { colliders, ARCH } from '../../world/colliders.js';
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
const TALK = 3.5, FIND = 10, RESULT_MS = 9000, JUMP = 90, MAST_H = 18;
const STEEL = '#8b9096', YELLOW = '#e3b324', CONCRETE = '#9a968c', DRIFT = '#9b8a72', ROPE = '#c9b58a';
const LOOK = {
  skyline: { mast: STEEL, ribbons: ['#ff6b2b', '#f4f1e8', '#2bb3a3', '#ffcf3a'] },
  traverse: { mast: DRIFT, ribbons: ['#2a5fb0', '#f4f1e8', '#c8312b', '#3d9a4a', '#f2c230'] },
};

export class ParkourLines {
  constructor(ctx) {
    this.ctx = ctx;
    this.run = null;
    this.result = null;
    this.near = null;
    this.best = this.loadBest();
    this.found = this.loadFound();
    saves.onReplace('trials', () => { this.best = this.loadBest(); });
    saves.onReplace('lines', () => {
      this.found = this.loadFound();
      for (const l of this.lines) if (this.found.has(l.id)) this.mark(l);
    });
    this.mat = propMaterial();
    const defs = COURSES.filter((c) => c.kind === 'parkour');
    this.cast = new Cast(ctx, defs.reduce((n, c) => n + (c.hang?.length || 0), 0) + 1);
    this.materials = [this.mat, ...this.cast.materials];
    const parts = [];
    this.lines = defs.map((c, i) => {
      const plan = course(c.id), look = LOOK[c.id] || LOOK.skyline;
      const masts = plan.seq.map((g, k) => this.mast(parts, g, plan.seq[k + 1] || plan.seq[k - 1], look));
      for (const r of c.rig || []) this.rig(parts, r);
      const [cx, cz, cy] = c.cue;
      const crew = (c.hang || []).map(([x, z, h], k) => this.cast.add({ name: c.crew, x, z, heading: (h * Math.PI) / 180, look: castLook(90 + i * 7 + k, k ? '#3d6b8a' : '#a0522d', '#2f3437'), lines: [
        'Bluff, the museum, the whole north beach, then up the canyon.',
        'Stay off the sand where you can swing.',
        'Streamers mark it. Go between them, not over.',
      ] }));
      if (c.id === 'skyline') this.tag(c.cue, plan.seq[0]);
      else this.rope(parts, cx, cz);
      return { def: c, id: c.id, name: c.name, short: c.name, plan, masts, crew, cue: { x: cx, z: cz, y: cy ?? ground(cx, cz) }, marked: false };
    });
    const mesh = new THREE.Mesh(merge(parts), this.mat);
    mesh.castShadow = mesh.receiveShadow = true;
    ctx.scene.add(mesh);
    this.lamp = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8), new THREE.MeshBasicMaterial({ color: '#ffd34d' }));
    this.lamp.visible = false;
    ctx.scene.add(this.lamp);
    for (const l of this.lines) if (this.found.has(l.id)) this.mark(l);
    this.racing = new Racing({
      net: ctx.net,
      name: () => account.name || 'You',
      onGo: (route, at) => this.go(route, at),
      onFinish: (ms) => this.netFinish(ms),
      onResults: (route, list) => this.results(route, list),
      onDrop: (route, why) => this.drop(route, why),
    });
  }

  /** The surface a mast at (x, z) stands on: the roof under it if that is below y, else the ground. */
  surface(x, z, y) {
    const b = this.ctx.physics.buildingAt(x, z);
    return b && !b.open && b.top < y ? b.top : ground(x, z);
  }

  /** A checkpoint: a mast with a crossbar of streamers hanging through its height band and a pennant on top. */
  mast(parts, g, next, look) {
    const y = g.y ?? ground(g.x, g.z) + 2.5, band = g.band ?? 2.5, s = this.surface(g.x, g.z, y - band), top = y + band - 1;
    const yaw = Math.atan2(next.x - g.x, next.z - g.z) + Math.PI / 2, ux = Math.sin(yaw), uz = Math.cos(yaw);
    parts.push([post(g.x, s - 0.1, top + 1.2, g.z, 0.07), look.mast]);
    parts.push([new THREE.BoxGeometry(0.07, 0.07, 2.6).rotateY(yaw).translate(g.x, top, g.z), look.mast]);
    const n = 7;
    for (let k = 0; k < n; k++) {
      const f = (k / (n - 1) - 0.5) * 2.4, len = band * 1.7 - (k % 2) * 0.8;
      parts.push([new THREE.BoxGeometry(0.012, len, 0.16).rotateY(yaw + ((k % 3) - 1) * 0.25).translate(g.x + ux * f, top - len / 2, g.z + uz * f), look.ribbons[k % look.ribbons.length]]);
    }
    parts.push([new THREE.BoxGeometry(0.02, 0.36, 0.7).rotateY(yaw).translate(g.x + ux * 0.36, top + 0.95, g.z + uz * 0.36), look.ribbons[0]]);
    return { x: g.x, z: g.z, y: top + 0.3 };
  }

  /** A fixed swing anchor along a line: a rooftop antenna mast, or a tower crane with its jib over the line. */
  rig(parts, [kind, x, z, base, h, jx, jz]) {
    if (kind === 'mast') {
      parts.push([post(x, base - 0.1, base + MAST_H, z, 0.16, 4), STEEL]);
      for (const k of [0.35, 0.6, 0.85]) parts.push([new THREE.BoxGeometry(1.6 - k, 0.06, 0.06).translate(x, base + MAST_H * k, z), STEEL]);
      parts.push([new THREE.SphereGeometry(0.18, 8, 6).translate(x, base + MAST_H + 0.2, z), '#d0302a']);
      addAnchor('mast', x, base, z, MAST_H);
      return;
    }
    const top = base + h, dx = jx - x, dz = jz - z, L = Math.hypot(dx, dz) || 1, ux = dx / L, uz = dz / L, yaw = Math.atan2(ux, uz);
    const reach = L + 6, back = 12;
    parts.push([new THREE.BoxGeometry(2, h, 2).translate(x, base + h / 2, z), YELLOW]);
    parts.push([new THREE.BoxGeometry(3.6, 0.8, 3.6).translate(x, base + 0.4, z), CONCRETE]);
    parts.push([new THREE.BoxGeometry(2.2, 2.2, 2.6).translate(x, top + 1.1, z), YELLOW]);
    parts.push([new THREE.BoxGeometry(0.9, 5.5, 0.9).translate(x, top + 3.25, z), YELLOW]);
    parts.push([new THREE.BoxGeometry(1.3, 1.5, reach).translate(0, 0, reach / 2).rotateY(yaw).translate(x, top + 1.3, z), YELLOW]);
    parts.push([new THREE.BoxGeometry(1.3, 1.2, back).translate(0, 0, -back / 2).rotateY(yaw).translate(x, top + 1.6, z), YELLOW]);
    parts.push([new THREE.BoxGeometry(2.4, 2.4, 2.4).translate(x - ux * (back - 1.5), top + 0.5, z - uz * (back - 1.5)), CONCRETE]);
    parts.push([post(jx, top - 8, top + 0.6, jz, 0.03, 4), '#2b2e31']);
    parts.push([new THREE.BoxGeometry(0.6, 0.8, 0.6).translate(jx, top - 8.4, jz), YELLOW]);
    colliders.obb(x, z, 1, 0, 1, 1, base, top, ARCH);
    addAnchor('crane', x, base, z, h);
    addAnchor('jib', jx, base, jz, h);
  }

  /** Skyline's start: a chalk tag on the East Tower roof, its arrow toward the first checkpoint. */
  tag([x, z, y], first) {
    const mat = signMaterial(256, 256, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      g.strokeStyle = 'rgba(245,243,236,0.92)';
      g.lineWidth = 9;
      g.lineCap = g.lineJoin = 'round';
      g.beginPath();
      g.moveTo(24, 200);
      for (const [px, py] of [[24, 120], [60, 120], [60, 60], [96, 60], [96, 140], [130, 140], [130, 30], [168, 30], [168, 110], [204, 110], [204, 200]]) g.lineTo(px, py);
      g.stroke();
      g.beginPath();
      g.moveTo(40, 232);
      g.lineTo(222, 232);
      g.moveTo(196, 214);
      g.lineTo(226, 232);
      g.lineTo(196, 250);
      g.stroke();
    });
    mat.transparent = true;
    mat.alphaTest = 0.4;
    this.materials.push(mat);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 2.2), mat);
    m.rotation.set(-Math.PI / 2, 0, Math.atan2(first.z - z, first.x - x) * -1);
    m.position.set(x, y + 0.04, z);
    this.ctx.scene.add(m);
  }

  /** The Traverse's start: a driftwood post with a worn rope coiled on it. */
  rope(parts, x, z) {
    const y = ground(x, z);
    parts.push([post(x, y - 0.3, y + 1.5, z, 0.13, 7), DRIFT]);
    for (const k of [0, 1, 2]) parts.push([new THREE.TorusGeometry(0.26 - k * 0.02, 0.035, 5, 14).rotateX(Math.PI / 2 + 0.25 * (k - 1)).translate(x, y + 0.9 + k * 0.09, z), ROPE]);
    parts.push([new THREE.CylinderGeometry(0.03, 0.03, 1.1, 5).rotateZ(0.5).translate(x + 0.3, y + 0.5, z), ROPE]);
  }

  /** A found line gets its place and its map icon. */
  mark(l) {
    if (l.marked) return;
    l.marked = true;
    this.ctx.places?.add({ name: l.name, x: l.cue.x, z: l.cue.z, kind: 'trail' });
    const color = (LOOK[l.id] || LOOK.skyline).ribbons[0];
    mapIcon(this.ctx.mapTiles, l.cue.x, l.cue.z, (g, x, y) => {
      g.beginPath();
      g.arc(x, y, 7, 0, Math.PI * 2);
      g.fillStyle = '#2b2e31';
      g.fill();
      g.strokeStyle = color;
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(x - 4, y + 3);
      g.lineTo(x - 1, y - 3);
      g.lineTo(x + 1, y + 1);
      g.lineTo(x + 4, y - 4);
      g.stroke();
    }, { badge: false });
  }

  find(l) {
    this.found.add(l.id);
    saves.set('lines', { found: [...this.found] });
    stat('lines.found');
    this.mark(l);
    this.ctx.toast('Found a line · ' + l.name, 3200, 'prize');
  }

  get lobby() {
    return this.racing.lobby;
  }

  /** What traffic ghosts for: true while this player's run is on. */
  ghost() {
    return this.run && this.run.phase !== 'wait' ? true : null;
  }

  get prompt() {
    if (this.run || this.lobby || !this.near) return '';
    const best = this.best[this.near.id]?.t;
    return K.hint('interact') + ' Run ' + this.near.name + (best ? ' · best ' + lapClock(best) : '');
  }

  /** E at the start: join the line's lobby. */
  act() {
    const l = this.near;
    if (!l || this.run || this.lobby) return false;
    this.result = null;
    this.racing.join(l);
    if (l.crew[0]) this.cast.talk(l.crew[0]);
    this.ctx.tips?.show('parkourline');
    return true;
  }

  toggleReady() {
    if (!this.lobby) return false;
    return this.racing.toggleReady();
  }

  inZone(route) {
    const P = this.ctx.player.pos, [x, z, r, floor] = route.def.lobby;
    return Math.hypot(P.x - x, P.z - z) <= r && (floor == null || P.y >= floor);
  }

  go(route, at) {
    const P = this.ctx.player;
    if (!this.inZone(route) || P.driving || P.riding) {
      this.racing.leave();
      this.ctx.toast('Not at the start · out of ' + route.short, 2600);
      return;
    }
    const forced = !this.ctx.fun();
    if (forced) this.ctx.setFun(true);
    this.run = { route, at, phase: 'count', k: 0, time: 0, beep: -1, net: !this.racing.local, forced };
    this.result = null;
    this.last = P.pos.clone();
  }

  /** Hands Fun mode back to how the player had it before the run. */
  release(run) {
    this.lamp.visible = false;
    if (!run?.forced) return;
    run.forced = false;
    if (this.ctx.fun()) this.ctx.setFun(false);
  }

  stop(text) {
    const run = this.run;
    this.racing.leave();
    this.run = null;
    this.release(run);
    this.ctx.toast(text, 2600);
  }

  pass(run) {
    run.k++;
    if (run.k < run.route.plan.seq.length) return this.ctx.sound?.chime?.([659, 784, 988]);
    this.ctx.sound?.chime?.([523, 659, 784, 1047]);
    run.phase = 'wait';
    this.release(run);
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
    this.release(run);
    const prev = this.best[run.route.id]?.t;
    run.prev = prev;
    run.record = prev == null || ms < prev;
    stat('race.' + run.route.id);
    if (run.record) {
      this.best[run.route.id] = { t: Math.round(ms) };
      saves.set('trials', { ...(saves.get('trials') || {}), [run.route.id]: { t: Math.round(ms) } });
    }
  }

  results(route, list) {
    const run = this.run?.route === route ? this.run : null;
    this.run = null;
    this.release(run);
    const mine = list.find((r) => r.me), place = list.indexOf(mine) + 1, time = mine?.ms ?? null;
    this.result = { route, time, place, record: !!run?.record, prev: run?.prev, standings: list, until: performance.now() + RESULT_MS, board: null };
    if (time == null) this.ctx.toast(route.short + ' · did not finish', 3000);
    else this.ctx.toast(route.short + (list.length > 1 ? ' · ' + ORD(place) + ' of ' + list.length : '') + ' in ' + lapClock(time) + (run?.record ? ' · new best' : ''), 4000, run?.record ? 'prize' : undefined);
    const res = this.result;
    raceBoard(route.id).then((b) => { if (b) res.board = b; });
  }

  /** The race socket closed early: a lobby ends, and a run carries on solo. */
  drop(route, why) {
    if (this.run) {
      this.run.net = false;
      this.ctx.toast('Lost the race server · finishing solo', 2600);
      return;
    }
    this.ctx.toast(why === 'full' ? route.short + ' is full' : 'The ' + route.short + ' lobby closed', 2400);
  }

  checkpoints() {
    const run = this.run;
    if (!run || run.phase === 'wait') return null;
    return run.route.plan.seq.map((g, i) => ({ x: g.x, z: g.z, done: i < run.k }));
  }

  panel() {
    return !!this.run || !!this.lobby || (!!this.result && performance.now() < this.result.until);
  }

  update(dt) {
    const { player: P, state } = this.ctx, lob = this.lobby;
    this.racing.update(P);
    if (lob && !this.run && (state() !== 'play' || !this.inZone(lob.route))) {
      this.racing.leave();
      this.ctx.toast('Left the ' + lob.route.short + ' start', 2200);
    }
    const run = this.run;
    if (run && run.phase !== 'wait') this.step(run);
    if (this.run) this.last.copy(P.pos);
    this.near = null;
    if (!this.run && !lob && state() === 'play' && !P.driving && !P.riding) {
      for (const l of this.lines) {
        const d = Math.hypot(l.cue.x - P.pos.x, l.cue.z - P.pos.z), dy = Math.abs(l.cue.y - P.pos.y);
        if (d < FIND && dy < 4 && !this.found.has(l.id)) this.find(l);
        const close = d < TALK || l.crew.some((n) => Math.hypot(n.x - P.pos.x, n.z - P.pos.z) < TALK);
        if (close && dy < 2.5 && this.found.has(l.id)) {
          this.near = l;
          break;
        }
      }
    }
    this.cast.update(dt, this.lines.some((l) => l.crew.length && Math.hypot(l.cue.x - P.pos.x, l.cue.z - P.pos.z) < 200));
    this.hud();
  }

  step(run) {
    const P = this.ctx.player, now = this.racing.now();
    if (run.phase === 'count') {
      P.vel.set(0, Math.min(0, P.vel.y), 0);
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
    if (P.driving || P.riding) return this.stop('Off foot · out of ' + run.route.short);
    if (!this.ctx.fun()) return this.stop('Fun mode off · out of ' + run.route.short);
    if (Math.hypot(P.pos.x - this.last.x, P.pos.z - this.last.z) > JUMP) return this.stop(run.route.short + ' cancelled');
    if (!run.net && run.time > run.route.plan.cap) return this.stop(run.route.short + ' · out of time');
    const seq = run.route.plan.seq;
    while (run.phase === 'go' && run.k < seq.length && crossing(this.last, P.pos, seq[run.k]) >= 0) this.pass(run);
    const m = run.phase === 'go' && run.route.masts[run.k];
    this.lamp.visible = !!m;
    if (m) this.lamp.position.set(m.x, m.y, m.z);
  }

  /** The run panel: the lobby, the next checkpoint, or the result and the line's board. */
  hud() {
    const el = $('run');
    if (!this.panel()) {
      if (!el.hidden && el.dataset.by === 'lines') {
        delete el.dataset.by;
        delete el.dataset.lobby;
        el.removeAttribute('data-live');
        el.hidden = true;
      }
      return;
    }
    el.hidden = false;
    el.dataset.by = 'lines';
    const run = this.run, lob = !run && this.lobby, res = !run && !lob && this.result;
    const route = run?.route || lob?.route || res.route, P = this.ctx.player.pos;
    let time = '', rows = '', foot = '';
    el.toggleAttribute('data-live', !res);
    if (lob) {
      const ready = this.racing.ready;
      el.dataset.lobby = lob.busy ? 'busy' : ready ? 'ready' : 'wait';
      time = lob.wait || lob.busy ? '' : clock(lob.ends - this.racing.now());
      rows = lob.wait ? '<li>Connecting</li>' : lob.busy ? '<li>Run on · ' + lob.busy + ' running</li><li>Next lobby opens after</li>'
        : lob.members.map((m) => '<li class="' + (m.ready ? 'ready' : '') + (m.me ? ' me' : '') + '">' + esc(m.name) + '<span>' + (m.ready ? 'Ready' : '') + '</span></li>').join('');
      foot = lob.wait || lob.busy ? '' : K.text('ready') + (ready ? ' to cancel ready' : ' to ready up');
    } else if (run) {
      delete el.dataset.lobby;
      const seq = route.plan.seq;
      time = lapClock(run.time);
      if (run.phase === 'count') rows = '<li>Get ready · ' + Math.max(1, Math.ceil((run.at - this.racing.now()) / 1000)) + '</li>';
      else if (run.phase === 'wait') rows = '<li class="done">Finished · ' + lapClock(run.time) + '</li><li>Waiting for the others</li>';
      else {
        const g = seq[run.k], dy = g.y != null ? Math.round(g.y - P.y) : 0;
        rows = '<li>' + (run.k === seq.length - 1 ? 'Finish' : 'Checkpoint ' + (run.k + 1) + ' of ' + seq.length) + ' · ' + Math.round(Math.hypot(g.x - P.x, g.z - P.z)) + ' m' + (Math.abs(dy) > 6 ? ' · ' + Math.abs(dy) + ' m ' + (dy > 0 ? 'up' : 'down') : '') + '</li>';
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
      if (b?.mine) foot = 'Crew board · ' + ORD(b.mine.place) + ' · best ' + lapClock(b.mine.ms);
      else if (res.record) foot = res.prev != null ? 'New best · was ' + lapClock(res.prev) : 'First finish';
      else if (best != null) foot = 'Best ' + lapClock(best);
      if (b?.top?.length) rows += b.top.slice(0, 3).map(([name, ms, me], i) => '<li class="place board' + (me ? ' me' : '') + '"><b>' + (i + 1) + '</b>' + esc(name) + '<span>' + lapClock(ms) + '</span></li>').join('');
    }
    $('run-name').textContent = route.name;
    $('run-time').textContent = time;
    if ($('run-list').innerHTML !== rows) $('run-list').innerHTML = rows;
    $('run-foot').textContent = foot;
  }

  loadBest() {
    const v = saves.get('trials');
    return v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([, b]) => Number.isFinite(b?.t))) : {};
  }

  loadFound() {
    const v = saves.get('lines');
    return new Set(Array.isArray(v?.found) ? v.found.filter((id) => typeof id === 'string') : []);
  }
}
