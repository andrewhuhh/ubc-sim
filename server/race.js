import { DurableObject } from 'cloudflare:workers';
import { RACE, BAN } from '../src/net/protocol.js';
import { lobbyEnd, course, crossing } from '../src/activities/races/racerules.js';
import { gridSlots, onSlot } from '../src/activities/races/grid.js';
import { announce } from './news.js';
import { recordRace } from './raceboard.js';
import { countRace } from './stats.js';
import { generatedName } from '../src/net/autoname.js';

const BURST = 90, RATE = 45;
const r1 = (v) => Math.round(v * 10) / 10;
const r2 = (v) => Math.round(v * 100) / 100;
const fresh = (room, route) => ({ room, route, phase: 'idle', members: {}, racers: {}, riders: {}, confirm: {} });
const PID = /^[\w-]{1,24}$/;

/** The race timings, scaled down in tests by RACE_LOBBY_MS (the lobby's length; the rest keep their ratio to it, except a countdown RACE_COUNT_MS sets and the rider window RACE_RIDE_MS sets). */
export function raceTiming(env) {
  const k = Number(env?.RACE_LOBBY_MS) > 0 ? Number(env.RACE_LOBBY_MS) / RACE.lobby : 1;
  const T = Object.fromEntries(['lobby', 'rush', 'count', 'grace', 'cap'].map((n) => [n, Math.round(RACE[n] * k)]));
  if (Number(env?.RACE_COUNT_MS) > 0) T.count = Number(env.RACE_COUNT_MS);
  T.ride = Number(env?.RACE_RIDE_MS) > 0 ? Number(env.RACE_RIDE_MS) : RACE.ride;
  T.speed = RACE.speed / k;
  T.scale = k;
  return T;
}

/**
 * One route's races in one room, a temporary instance: the lobby, then the race, then the results, after which it
 * closes the racers' sockets and deletes its storage and alarm. Players hold one WebSocket each (hibernation API)
 * from joining the lobby until the results. During the race the racers stream positions at RACE.hz and the object
 * relays them to the other racers, so they see each other at that rate (the world room still carries everyone at
 * its own tick for spectators). The object counts each racer's gates in order from the positions it accepts, so
 * the times and the finish order are its own. At the start it gives each racer a slot on the course's starting grid
 * (grid.js, in lobby order) and the race's mode (Fun or Standard); during the countdown it ignores positions away from
 * the slot, and it ignores every position sent in the other mode. Each finish goes on the course's leaderboard (server/raceboard.js).
 * A passenger rides along from their own socket opened with the driver's net id (`ride`): accepted while that driver is
 * a lobby member or a racer before the go, one passenger per driver, never as a member or racer itself. A rider hears
 * the go, the gates, the finishes and the results like a racer but earns no time, record, stat or announcement, and is
 * dropped (`unride`) when their driver leaves or finishes.
 */
export class Race extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.T = raceTiming(env);
    this.byWs = new WeakMap();
    this.last = new Map();
    this.pending = new Map();
    this.s = null;
    for (const ws of ctx.getWebSockets()) this.add(ws, ws.deserializeAttachment() || {});
    ctx.blockConcurrencyWhile(async () => { this.s = (await ctx.storage.get('s')) || null; });
  }

  async fetch(request) {
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('websocket only', { status: 426 });
    const h = request.headers;
    this.s ||= fresh(h.get('X-Room') || '', h.get('X-Route') || '');
    const [client, server] = Object.values(new WebSocketPair());
    const att = { id: crypto.randomUUID().slice(0, 8), account: h.get('X-Account') || '', name: (decodeURIComponent(h.get('X-Name') || '') || generatedName(h.get('X-Account'))).slice(0, 18), pid: h.get('X-Pid') || '', ride: h.get('X-Ride') || '' };
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment(att);
    const c = this.add(server, att);
    this.text(c, ['hi', Date.now(), this.T, c.id]);
    if (c.ride) await this.board(c);
    else await this.enter(c);
    return new Response(null, { status: 101, webSocket: client });
  }

  add(ws, a) {
    const c = { ws, id: a.id, account: a.account || '', name: a.name || generatedName(a.account), pid: a.pid || '', ride: a.ride || '', tokens: BURST, filled: Date.now() };
    this.byWs.set(ws, c);
    return c;
  }

  conns() {
    return this.ctx.getWebSockets().map((ws) => this.byWs.get(ws)).filter(Boolean);
  }

  text(c, m) {
    try { c.ws.send(JSON.stringify(m)); } catch {}
  }

  /** Sends m to every lobby member, racer or rider. */
  cast(m) {
    const msg = JSON.stringify(m), s = this.s;
    for (const c of this.conns()) if (s.members[c.id] || s.racers[c.id] || s.riders?.[c.id]) try { c.ws.send(msg); } catch {}
  }

  /** The go a racer or rider hears: the go time, the racers and the mode; a rider's also names their driver. */
  goMsg(ride) {
    const s = this.s, racers = Object.entries(s.racers).map(([id, r]) => [id, r.name, r.pid, r.slot]);
    return ['go', ride ? { at: s.go, racers, fun: s.fun, ride } : { at: s.go, racers, fun: s.fun }];
  }

  /** The driver (a lobby member, or a racer still out before the go) whose net id is pid, or undefined. */
  driverOf(pid) {
    const s = this.s, pool = s.phase === 'lobby' ? s.members : s.phase === 'race' && Date.now() < s.go ? s.racers : {};
    return Object.keys(pool).find((id) => pool[id].pid === pid && !pool[id].out);
  }

  /**
   * c asks to ride along with the driver whose net id is c.ride. Refused (`noride`, then closed) unless that driver is a
   * lobby member, or a racer still out before the go, without a passenger, and isn't c's own player. The driver must also
   * confirm c (their `rider` message naming c's own socket pid): until then c waits up to T.ride ms, then is refused.
   */
  async board(c) {
    const s = this.s;
    s.riders ??= {};
    const of = this.driverOf(c.ride);
    if (!of || !c.pid || c.ride === c.pid || Object.values(s.riders).some((r) => r.of === of)) return this.refuse(c);
    if ((s.confirm ??= {})[of] === c.pid) return this.seat(c, of);
    this.pending.set(c.id, { c, of, timer: setTimeout(() => this.refuse(c), this.T.ride) });
  }

  /** Refuses c's ride: `noride`, then its socket closes. */
  refuse(c) {
    clearTimeout(this.pending.get(c.id)?.timer);
    this.pending.delete(c.id);
    this.text(c, ['noride']);
    try { c.ws.close(1000, 'noride'); } catch {}
  }

  /** Seats c as the rider of driver `of` (confirmed by them), and refuses anyone else waiting on that driver. */
  async seat(c, of) {
    const s = this.s;
    clearTimeout(this.pending.get(c.id)?.timer);
    this.pending.delete(c.id);
    s.riders ??= {};
    if (Object.values(s.riders).some((r) => r.of === of) || !this.driverOf(c.ride)) return this.refuse(c);
    s.riders[c.id] = { of, name: c.name, pid: c.pid };
    for (const w of [...this.pending.values()]) if (w.of === of) this.refuse(w.c);
    await this.ctx.storage.put('s', s);
    this.text(c, ['aboard', of]);
    if (s.phase === 'race') this.text(c, this.goMsg(of));
  }

  /** Driver c names who sits in its passenger seat (a net id, or null): seats them if they are waiting, and drops a rider it no longer names. */
  async confirm(c, pid) {
    const s = this.s;
    if (!s.members[c.id] && !s.racers[c.id]) return;
    pid = typeof pid === 'string' && PID.test(pid) ? pid : null;
    (s.confirm ??= {})[c.id] = pid;
    const aboard = Object.values(s.riders ?? {}).find((r) => r.of === c.id);
    if (aboard && aboard.pid !== pid) this.unride(c.id, 'out');
    const w = pid && [...this.pending.values()].find((o) => o.of === c.id && o.c.pid === pid);
    if (w) return this.seat(w.c, c.id);
    if (s.phase !== 'idle') await this.ctx.storage.put('s', s);
  }

  /** Drops the passenger of driver `of` (they left or finished): `unride` with why, then their socket closes. */
  unride(of, why) {
    const s = this.s;
    for (const w of [...this.pending.values()]) if (w.of === of) this.refuse(w.c);
    for (const [id, r] of Object.entries(s.riders ?? {})) {
      if (r.of !== of) continue;
      delete s.riders[id];
      const c = this.conns().find((o) => o.id === id);
      if (!c) continue;
      this.text(c, ['unride', why]);
      try { c.ws.close(1000, 'unride'); } catch {}
    }
  }

  take(c) {
    const now = Date.now();
    c.tokens = Math.min(BURST, c.tokens + ((now - c.filled) / 1000) * RATE);
    c.filled = now;
    if (c.tokens < 1) return false;
    c.tokens -= 1;
    return true;
  }

  /** Puts c in the lobby, opening one if none is open; during a race c waits for the next lobby. */
  async enter(c) {
    const s = this.s;
    if (s.phase === 'race') return this.text(c, ['busy', Object.keys(s.racers).length]);
    if (Object.keys(s.members).length >= (course(s.route)?.max ?? RACE.max)) {
      this.text(c, ['full']);
      try { c.ws.close(1000, 'full'); } catch {}
      return;
    }
    if (s.phase === 'idle') Object.assign(s, { phase: 'lobby', opened: Date.now(), allReady: null, members: {}, racers: {} });
    s.members[c.id] = { name: c.name, account: c.account, pid: c.pid, ready: false };
    await this.lobby();
  }

  /** After any lobby change: works out the start, starts now if it is due, and tells the members. */
  async lobby() {
    const s = this.s, now = Date.now(), list = Object.entries(s.members);
    if (!list.length) return this.clear();
    s.allReady = list.every(([, m]) => m.ready) ? (s.allReady ?? now) : null;
    s.ends = lobbyEnd(s.opened, s.allReady, this.T);
    if (s.ends <= now) return this.start();
    await this.ctx.storage.put('s', s);
    await this.ctx.storage.setAlarm(s.ends);
    this.cast(['lobby', { ends: s.ends, opened: s.opened, members: list.map(([id, m]) => [id, m.name, m.ready, m.pid]) }]);
  }

  async start() {
    const s = this.s;
    s.phase = 'race';
    s.go = Date.now() + this.T.count;
    s.first = null;
    const ids = Object.keys(s.members), slots = gridSlots(s.route, ids.length), now = Date.now();
    s.fun = !!course(s.route)?.fun;
    s.racers = Object.fromEntries(ids.map((id, i) => {
      const m = s.members[id];
      return [id, { name: m.name, account: m.account, pid: m.pid, k: 0, ms: null, out: false, slot: slots[i] || null }];
    }));
    s.members = {};
    this.last.clear();
    for (const [id, r] of Object.entries(s.racers)) if (r.slot) this.last.set(id, { x: r.slot[0], y: 0, z: r.slot[1], t: now, grid: true });
    await this.save();
    const n = Object.keys(s.racers).length;
    for (const c of this.conns()) this.text(c, s.racers[c.id] ? this.goMsg() : s.riders?.[c.id] ? this.goMsg(s.riders[c.id].of) : ['busy', n]);
  }

  /** The course's time cap and finish grace (course() sizes them from its par), on this object's time scale. */
  limits() {
    const c = course(this.s.route);
    return { cap: c?.cap != null ? Math.round(c.cap * this.T.scale) : this.T.cap, grace: c?.grace != null ? Math.round(c.grace * this.T.scale) : this.T.grace };
  }

  /** The race's end: the cap after the go, or the grace after the first finish if sooner. */
  deadline() {
    const s = this.s, { cap, grace } = this.limits();
    return Math.min(s.go + cap, s.first != null ? s.first + grace : Infinity);
  }

  async save() {
    await this.ctx.storage.put('s', this.s);
    await this.ctx.storage.setAlarm(this.deadline());
  }

  done() {
    return Object.values(this.s.racers).every((r) => r.out || r.ms != null);
  }

  /**
   * A racer's position: ignored if sent in the other mode or, before the go, away from their grid slot; relayed to the
   * other racers if the step is possible, then checked against the next gate.
   */
  async move(c, [, x, y, z, h, t, fun]) {
    const s = this.s, r = s.racers[c.id], now = Date.now();
    if (!r || r.out || r.ms != null || ![x, y, z, h, t].every(Number.isFinite) || (fun === 1) !== !!s.fun) return;
    if (r.slot && now < s.go && !onSlot(r.slot, x, z)) return;
    const last = this.last.get(c.id);
    t = Math.max(last ? last.t + 1 : 0, Math.min(now, Math.max(now - RACE.lag, t)));
    if (last && Math.hypot(x - last.x, z - last.z) > (this.T.speed * (Math.min(2000, t - last.t) + RACE.lag)) / 1000) return;
    const p = { x, y, z, t };
    this.last.set(c.id, p);
    const msg = JSON.stringify(['p', c.id, r1(x), r1(y), r1(z), r2(h), t]);
    for (const o of this.conns()) if (o !== c && s.racers[o.id]) try { o.ws.send(msg); } catch {}
    if (!last || last.grid || t <= s.go) return;
    const { seq, version } = course(s.route);
    let a = last, passed = false;
    while (r.k < seq.length) {
      const u = crossing(a, p, seq[r.k]);
      if (u < 0) break;
      const at = a.t + (t - a.t) * u, ms = Math.max(0, Math.round(at - s.go));
      r.k++;
      passed = true;
      this.cast(['g', c.id, r.k, ms]);
      if (r.k === seq.length) {
        r.ms = ms;
        s.first ??= now;
        this.cast(['f', c.id, Object.values(s.racers).filter((o) => o.ms != null && o.ms <= ms).length, ms]);
        this.unride(c.id, 'done');
        if (r.account) await recordRace(this.env, s.route, version, r.account, r.name, ms).catch(() => {});
      }
      a = { x: a.x + (p.x - a.x) * u, y: a.y + (p.y - a.y) * u, z: a.z + (p.z - a.z) * u, t: at };
    }
    if (!passed) return;
    if (this.done()) return this.end();
    await this.save();
  }

  /** c left: out of the lobby, or out of the race (DNF). */
  async leave(c, close) {
    const s = this.s;
    if (close) try { c.ws.close(1000, 'bye'); } catch {}
    if (this.pending.has(c.id)) {
      clearTimeout(this.pending.get(c.id).timer);
      this.pending.delete(c.id);
    }
    if (!s) return;
    if (s.confirm) delete s.confirm[c.id];
    if (s.riders?.[c.id]) {
      delete s.riders[c.id];
      if (s.phase !== 'idle') await this.ctx.storage.put('s', s);
      return;
    }
    if (s.phase === 'lobby' && s.members[c.id]) {
      delete s.members[c.id];
      this.unride(c.id, 'out');
      return this.lobby();
    }
    const r = s.phase === 'race' && s.racers[c.id];
    if (!r || r.out || r.ms != null) return;
    r.out = true;
    this.cast(['out', c.id]);
    this.unride(c.id, 'out');
    if (this.done()) return this.end();
    await this.save();
  }

  /** Sends the results, posts a multi-racer win to the room's chat, cleans up and opens a lobby for anyone waiting. */
  async end() {
    const s = this.s;
    const list = Object.entries(s.racers).map(([id, r]) => ({ id, ...r })).sort((a, b) => (a.ms ?? Infinity) - (b.ms ?? Infinity));
    const res = ['res', list.map((r) => [r.name, r.ms, r.pid, r.id])];
    const waiting = [];
    for (const c of this.conns()) {
      if (!s.racers[c.id] && !s.riders?.[c.id]) {
        if (!c.ride) waiting.push(c);
      }
      else {
        this.text(c, res);
        try { c.ws.close(1000, 'done'); } catch {}
      }
    }
    const win = list[0];
    await countRace(this.env, list, win?.ms != null ? win : null);
    if (list.length >= 2 && win?.ms != null) await announce(this.env, s.room, [{ kind: 'race', account: win.account, name: win.name, route: s.route, ms: win.ms, n: list.length }]);
    await this.clear();
    for (const c of waiting) await this.enter(c);
  }

  /** Back to idle: no state, no storage, no alarm. */
  async clear() {
    this.s = fresh(this.s.room, this.s.route);
    this.last.clear();
    for (const w of [...this.pending.values()]) this.refuse(w.c);
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }

  async alarm() {
    const s = this.s, now = Date.now();
    if (!s) return;
    if (s.phase === 'lobby') {
      if (now >= s.ends) await this.start();
      else await this.ctx.storage.setAlarm(s.ends);
    } else if (s.phase === 'race') {
      if (now >= this.deadline()) await this.end();
      else await this.ctx.storage.setAlarm(this.deadline());
    }
  }

  async webSocketMessage(ws, data) {
    const c = this.byWs.get(ws);
    if (!c || !this.s || typeof data !== 'string' || data.length > RACE.textMax || !this.take(c)) return;
    let m;
    try { m = JSON.parse(data); } catch { return; }
    if (!Array.isArray(m)) return;
    const s = this.s;
    if (m[0] === 'ping') return this.text(c, ['pong', Number(m[1]) || 0, Date.now()]);
    if (s.riders?.[c.id] && m[0] !== 'quit') return;
    if (m[0] === 'ready' && s.phase === 'lobby' && s.members[c.id]) {
      s.members[c.id].ready = !!m[1];
      return this.lobby();
    }
    if (m[0] === 'p' && s.phase === 'race') return this.move(c, m);
    if (m[0] === 'rider') return this.confirm(c, m[1]);
    if (m[0] === 'quit') return this.leave(c, true);
  }

  /** RPC from the Worker (server/bans.js): takes a banned account out of the lobby or race and closes it with BAN.kick (or a staff kick's close code). */
  async ban(account, close = BAN.kick) {
    for (const c of this.conns()) {
      if (c.account !== account) continue;
      try { c.ws.close(close, close === BAN.kick ? 'banned' : 'kicked'); } catch {}
      this.byWs.delete(c.ws);
      await this.leave(c);
    }
  }

  async webSocketClose(ws, code) {
    const c = this.byWs.get(ws);
    if (c) await this.leave(c);
    try { ws.close(code === 1005 || code === 1006 ? 1000 : code, 'bye'); } catch {}
  }

  async webSocketError(ws) {
    const c = this.byWs.get(ws);
    if (c) await this.leave(c);
  }
}
