// Races through the server (server/race.js): the route's lobby, then the race instance. The Race object runs the
// lobby timer, the go, the gates and the finish order; this side holds the socket, streams the player's position at
// RACE.hz while racing and shows the other racers from the instance's stream, interpolated RACE.delay ms behind the
// server's clock (net.steer overrides their world-room positions until the results). The minigame that owns a
// course runs it and its panel; it hears the go, its own finish and the results through the callbacks. The go carries
// the race's mode, which `mode` (racemode.js) holds from then until this player finishes or leaves or the race ends,
// and this player's slot on the starting grid (grid.js, `race.slot`), where the minigame places them. Offline (no
// account session) the same lobby runs here, solo, on the same timings, and the minigame times its own finish.
import { RACE } from '../../net/protocol.js';
import { lobbyEnd, course } from './racerules.js';
import { gridSlots } from './grid.js';
import { raceSocket, raceOnline } from '../../net/race.js';
import { serverClock } from '../../core/realtime.js';

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const STALE = 1000, AHEAD = 100, SNAP = 3, RIDER = 300;

/** The net id of whoever sits in a passenger seat of the car P drives, or null. */
const passenger = (P) => {
  const D = P?.driving;
  if (!D?.it || D.idx) return null;
  let best = null, at = Infinity;
  for (const [id, [it, i]] of D.remoteSeat || []) if (it === D.it && i > 0 && i < at) [best, at] = [id, i];
  return best;
};

export class Racing {
  constructor({ net, name, mode, onGo, onFinish, onResults, onDrop }) {
    this.net = net;
    this.name = name;
    this.mode = mode;
    this.local = false;
    this.cb = { onGo, onFinish, onResults, onDrop };
    this.sock = null;
    this.me = null;
    this.lobby = null;
    this.race = null;
    this.sentAt = 0;
    this.rider = { sock: null, pid: null, at: 0 };
  }

  /** Whether a race can go through the server. */
  get online() {
    return raceOnline();
  }

  /** The server's time, in ms. */
  now() {
    return serverClock.now();
  }

  /** Joins route's lobby (opening it if none is open). */
  join(route) {
    this.leave();
    if (!this.online) {
      const now = this.now();
      this.local = true;
      this.me = 'me';
      this.lobby = { route, opened: now, ends: now + RACE.lobby, members: [{ id: 'me', name: this.name?.() || 'You', ready: false, me: true }], busy: 0, wait: false };
      return;
    }
    this.lobby = { route, ends: 0, members: [], busy: 0, wait: true };
    this.me = null;
    const sock = (this.sock = raceSocket(this.net?.room || 'world', route.id, this.net?.selfId || '', (m) => {
      if (this.sock === sock) this.on(m);
    }));
  }

  /** Leaves the lobby or the race. */
  leave() {
    this.sock?.close();
    this.sock = null;
    this.lobby = null;
    this.local = false;
    this.end();
    this.mode?.release();
  }

  get ready() {
    return !!this.lobby?.members.find((m) => m.me)?.ready;
  }

  toggleReady() {
    if (!this.lobby || this.lobby.wait || this.lobby.busy) return false;
    if (this.local) {
      const l = this.lobby, m = l.members[0];
      m.ready = !m.ready;
      l.ends = lobbyEnd(l.opened, m.ready ? this.now() : null, RACE);
      return true;
    }
    this.sock?.send(['ready', !this.ready]);
    return true;
  }

  on(m) {
    const [kind] = m;
    if (kind === 'hi') this.me = m[3];
    else if (kind === 'lobby' && this.lobby) {
      const d = m[1] || {};
      if (this.lobby.busy) this.rider.sock = null;
      Object.assign(this.lobby, { wait: false, busy: 0, ends: Number(d.ends) || 0, members: (d.members || []).map(([id, name, ready]) => ({ id, name: String(name), ready: !!ready, me: id === this.me })) });
    } else if (kind === 'busy' && this.lobby) Object.assign(this.lobby, { wait: false, busy: m[1] | 0, members: [] });
    else if (kind === 'full') this.drop('full');
    else if (kind === 'go' && this.lobby) this.go(m[1] || {});
    else if (kind === 'p') this.sample(m);
    else if (kind === 'f' && this.race) {
      const r = this.race.racers.get(m[1]);
      if (r) r.ms = m[3];
      if (m[1] === this.me) {
        this.mode?.release();
        this.cb.onFinish(m[3], m[2]);
      }
    } else if (kind === 'out' && this.race) {
      const r = this.race.racers.get(m[1]);
      if (r) r.out = true;
    } else if (kind === 'res' && this.race) {
      const { route } = this.race;
      const list = (m[1] || []).map(([name, ms, , id]) => ({ name: String(name), ms: Number.isFinite(ms) ? ms : null, me: id === this.me }));
      this.sock = null;
      this.end();
      this.mode?.release();
      this.cb.onResults(route, list);
    } else if (kind === 'down') this.drop(this.race ? 'race' : 'lobby');
  }

  drop(why) {
    const was = this.lobby?.route || this.race?.route;
    this.sock?.close();
    this.sock = null;
    this.lobby = null;
    this.end();
    this.mode?.release();
    if (was) this.cb.onDrop(was, why);
  }

  /** The countdown: holds the race's mode, then shows every other racer on their grid slot at once. */
  go({ at, racers, fun }) {
    const { route } = this.lobby, now = this.now();
    this.lobby = null;
    this.race = { route, at: Number(at) || now, racers: new Map(), fun: !!fun, slot: null };
    this.mode?.hold(!!fun);
    for (const [id, name, pid, slot] of racers || []) {
      const r = { name: String(name), pid, buf: [], ms: null, out: false };
      const spot = Array.isArray(slot) && slot.length === 3 && slot.every(Number.isFinite) ? slot : null;
      this.race.racers.set(id, r);
      if (id === this.me) this.race.slot = spot;
      else if (pid) {
        const y = this.net?.peers?.get(pid)?.state?.y;
        if (spot && Number.isFinite(y)) {
          r.buf.push({ x: spot[0], y, z: spot[1], h: spot[2], t: now - RACE.delay });
          r.snap = true;
        }
        this.net?.steer?.(pid, () => this.pose(r));
      }
    }
    this.cb.onGo(route, this.race.at, this.race.racers.size);
  }

  end() {
    for (const r of this.race?.racers.values() || []) if (r.pid) this.net?.steer?.(r.pid, null);
    this.race = null;
  }

  sample([, id, x, y, z, h, t]) {
    const r = this.race?.racers.get(id);
    if (!r || ![x, y, z, h, t].every(Number.isFinite)) return;
    const last = r.buf[r.buf.length - 1];
    if (last && t <= last.t) return;
    if (last && Math.hypot(x - last.x, z - last.z) > SNAP) {
      r.buf.length = 0;
      r.snap = true;
    }
    r.buf.push({ x, y, z, h, t });
    if (r.buf.length > 32) r.buf.shift();
  }

  /** A racer's position RACE.delay ms behind the server's clock, from the instance's stream, or null when it has gone quiet; `snapped` after a jump (the starting grid). */
  pose(r) {
    const p = this.at(r);
    if (p && r.snap) {
      r.snap = false;
      p.snapped = true;
    }
    return p;
  }

  at(r) {
    const b = r.buf, t = this.now() - RACE.delay;
    if (!b.length || t - b[b.length - 1].t > STALE) return null;
    let a = b[0], c = null;
    for (let i = 1; i < b.length; i++) {
      if (b[i].t > t) { c = b[i]; break; }
      a = b[i];
    }
    while (b.length > 2 && b[1].t < t - 500) b.shift();
    if (!c) {
      const p = b[b.length - 2];
      if (!p) return { x: a.x, y: a.y, z: a.z, heading: a.h };
      const k = Math.min(AHEAD, t - a.t) / Math.max(1, a.t - p.t), dt = Math.max(1, a.t - p.t) / 1000;
      return { x: a.x + (a.x - p.x) * k, y: a.y + (a.y - p.y) * k, z: a.z + (a.z - p.z) * k, heading: a.h, vx: (a.x - p.x) / dt, vz: (a.z - p.z) / dt };
    }
    if (t < a.t) return { x: a.x, y: a.y, z: a.z, heading: a.h };
    const k = (t - a.t) / Math.max(1, c.t - a.t), dt = Math.max(1, c.t - a.t) / 1000;
    return { x: a.x + (c.x - a.x) * k, y: a.y + (c.y - a.y) * k, z: a.z + (c.z - a.z) * k, heading: wrap(a.h + wrap(c.h - a.h) * k), vx: (c.x - a.x) / dt, vz: (c.z - a.z) / dt };
  }

  /** Tells the Race object who sits in this driver's passenger seat (it seats only that rider): on a new socket and on each change, at most every RIDER ms. */
  confirmRider(P) {
    if (!this.sock || this.me == null || (!this.lobby && !this.race)) return;
    const pid = passenger(P), r = this.rider, now = performance.now();
    if ((r.sock === this.sock && r.pid === pid) || now - r.at < RIDER) return;
    Object.assign(r, { sock: this.sock, pid, at: now });
    this.sock.send(['rider', pid]);
  }

  /** Starts a solo lobby when its time is up, and streams the player's position to the instance at RACE.hz while racing. */
  update(P) {
    this.confirmRider(P);
    if (this.local && this.lobby && this.now() >= this.lobby.ends) {
      const id = this.lobby.route.id;
      this.go({ at: this.now() + RACE.count, racers: [['me', this.lobby.members[0].name, '', gridSlots(id, 1)[0]]], fun: !!course(id)?.fun });
    }
    if (!this.race || !this.sock) return;
    const now = performance.now();
    if (now - this.sentAt < 1000 / RACE.hz - 2) return;
    this.sentAt = now;
    this.sock.send(['p', Math.round(P.pos.x * 100) / 100, Math.round(P.pos.y * 100) / 100, Math.round(P.pos.z * 100) / 100, Math.round(P.heading * 1000) / 1000, Math.round(this.now()), (this.mode ? this.mode.on : this.race.fun) ? 1 : 0]);
  }

  /** The racers still out on the course, the finished ones and the field size, for the panel. */
  field() {
    const list = [...(this.race?.racers.values() || [])];
    return { n: list.length, done: list.filter((r) => r.ms != null).length };
  }
}
