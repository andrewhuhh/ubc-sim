// Races through the server (server/race.js): the route's lobby, then the race instance. The Race object runs the
// lobby timer, the go, the gates and the finish order; this side holds the socket, streams the player's position at
// RACE.hz while racing and shows the other racers from the instance's stream, interpolated RACE.delay ms behind the
// server's clock (net.steer overrides their world-room positions until the results). TimeTrials runs the course
// and the panel; it hears the go, its own finish and the results through the callbacks.
import { RACE } from '../../net/protocol.js';
import { raceSocket, raceOnline, raceLeaderboard } from '../../net/race.js';
import { serverClock } from '../../core/realtime.js';

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const STALE = 1000, AHEAD = 100;

export class Racing {
  constructor({ net, onGo, onFinish, onResults, onDrop, onBoard }) {
    this.net = net;
    this.cb = { onGo, onFinish, onResults, onDrop, onBoard };
    this.boards = new Map();
    this.sock = null;
    this.me = null;
    this.lobby = null;
    this.race = null;
    this.sentAt = 0;
  }

  /** Whether a race can go through the server. */
  get online() {
    return raceOnline();
  }

  /** The server's time, in ms. */
  now() {
    return serverClock.now();
  }

  async leaderboard(route) {
    const board = await raceLeaderboard(typeof route === 'string' ? route : route.id);
    this.boards.set(board.route, board);
    this.cb.onBoard?.(board);
    return board;
  }

  /** Joins route's lobby (opening it if none is open). */
  join(route) {
    this.leave();
    this.lobby = { route, ends: 0, members: [], busy: 0, wait: true };
    const sock = (this.sock = raceSocket(this.net?.room || 'world', route.id, this.net?.selfId || '', (m) => {
      if (this.sock === sock) this.on(m);
    }));
  }

  /** Leaves the lobby or the race. */
  leave() {
    this.sock?.close();
    this.sock = null;
    this.lobby = null;
    this.end();
  }

  get ready() {
    return !!this.lobby?.members.find((m) => m.me)?.ready;
  }

  toggleReady() {
    if (!this.lobby || this.lobby.wait || this.lobby.busy) return false;
    this.sock?.send(['ready', !this.ready]);
    return true;
  }

  on(m) {
    const [kind] = m;
    if (kind === 'hi') this.me = m[3];
    else if (kind === 'lobby' && this.lobby) {
      const d = m[1] || {};
      Object.assign(this.lobby, { wait: false, busy: 0, ends: Number(d.ends) || 0, members: (d.members || []).map(([id, name, ready]) => ({ id, name: String(name), ready: !!ready, me: id === this.me })) });
    } else if (kind === 'busy' && this.lobby) Object.assign(this.lobby, { wait: false, busy: m[1] | 0, members: [] });
    else if (kind === 'full') this.drop(kind);
    else if (kind === 'board') {
      this.boards.set(m[1].route, m[1]);
      this.cb.onBoard?.(m[1]);
    }
    else if (kind === 'go' && this.lobby) this.go(m[1] || {});
    else if (kind === 'p') this.sample(m);
    else if (kind === 'f' && this.race) {
      const r = this.race.racers.get(m[1]);
      if (r) r.ms = m[3];
      if (m[1] === this.me) this.cb.onFinish(m[3], m[2]);
    } else if (kind === 'out' && this.race) {
      const r = this.race.racers.get(m[1]);
      if (r) r.out = true;
      if (m[1] === this.me) this.drop(m[2] || 'race');
    } else if (kind === 'res' && this.race) {
      const { route } = this.race;
      const list = (m[1] || []).map(([name, ms, , id]) => ({ name: String(name), ms: Number.isFinite(ms) ? ms : null, me: id === this.me }));
      this.sock?.close();
      this.sock = null;
      this.end();
      this.cb.onResults(route, list);
    } else if (kind === 'down') this.drop(this.race ? 'race' : 'lobby');
  }

  drop(why) {
    const was = this.lobby?.route || this.race?.route;
    this.sock?.close();
    this.sock = null;
    this.lobby = null;
    this.end();
    if (was) this.cb.onDrop(was, why);
  }

  go({ at, racers }) {
    const { route } = this.lobby;
    this.lobby = null;
    this.race = { route, at: Number(at) || this.now(), racers: new Map() };
    for (const [id, name, pid] of racers || []) {
      const r = { name: String(name), pid, buf: [], ms: null, out: false };
      this.race.racers.set(id, r);
      if (id !== this.me && pid) this.net?.steer?.(pid, () => this.pose(r));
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
    r.buf.push({ x, y, z, h, t });
    if (r.buf.length > 32) r.buf.shift();
  }

  /** A racer's position RACE.delay ms behind the server's clock, from the instance's stream, or null when it has gone quiet. */
  pose(r) {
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

  /** Streams the player's position to the instance at RACE.hz while racing. */
  update(P, { mode, mount, firstPerson } = {}) {
    if (!this.race || !this.sock) return;
    const now = performance.now();
    if (now - this.sentAt < 1000 / RACE.hz - 2) return;
    this.sentAt = now;
    this.sock.send(['p', Math.round(P.pos.x * 100) / 100, Math.round(P.pos.y * 100) / 100, Math.round(P.pos.z * 100) / 100, Math.round(P.heading * 1000) / 1000, Math.round(this.now()), mode, mount, firstPerson]);
  }

  /** The racers still out on the course, the finished ones and the field size, for the panel. */
  field() {
    const list = [...(this.race?.racers.values() || [])];
    return { n: list.length, done: list.filter((r) => r.ms != null).length };
  }
}
