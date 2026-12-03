import { DurableObject } from 'cloudflare:workers';
import { RACE, raceName } from '../src/net/protocol.js';
import { course, crossing, racePolicy, lobbyEnd } from '../src/activities/trials/racerules.js';
import { announce } from './news.js';
import { recordRace, raceBoard } from './raceboard.js';

const BURST = 90, RATE = 45;
const r1 = (v) => Math.round(v * 10) / 10;
const r2 = (v) => Math.round(v * 100) / 100;
const fresh = (room, route) => ({ room, route, phase: 'idle', members: {}, racers: {} });

export function raceTiming(env) {
  const k = Number(env?.RACE_LOBBY_MS) > 0 ? Number(env.RACE_LOBBY_MS) / RACE.lobby : 1;
  const T = Object.fromEntries(['lobby', 'rush', 'count', 'grace', 'cap', 'idle'].map((n) => [n, Math.round(RACE[n] * k)]));
  T.count = Math.max(200, T.count);
  T.idle = Math.max(1000, T.idle);
  T.scale = k;
  return T;
}

export class Race extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.T = raceTiming(env);
    this.byWs = new WeakMap();
    this.s = null;
    for (const ws of ctx.getWebSockets()) this.add(ws, ws.deserializeAttachment() || {});
    ctx.blockConcurrencyWhile(async () => {
      this.s = (await ctx.storage.get('s')) || null;
      if (this.s && (!course(this.s.route) || (this.s.phase === 'race' && !this.s.session))) {
        for (const c of this.conns()) try { c.ws.close(1000, 'course retired'); } catch {}
        await ctx.storage.deleteAlarm();
        await ctx.storage.deleteAll();
        this.s = null;
      }
    });
  }

  fetch(request) {
    return this.ctx.blockConcurrencyWhile(() => this.handleFetch(request));
  }

  async handleFetch(request) {
    const url = new URL(request.url), h = request.headers;
    if (url.pathname === '/init' && request.method === 'POST') {
      const s = await request.json();
      if (!this.s) {
        this.s = s;
        await this.save();
      }
      return Response.json({ ok: this.s.session === s.session });
    }
    if (h.get('Upgrade') !== 'websocket') return new Response('websocket only', { status: 426 });
    const session = h.get('X-Session'), account = h.get('X-Account') || '';
    let id;
    if (session) {
      if (this.s?.session !== session || this.s.phase !== 'race') return new Response('session ended', { status: 410 });
      id = Object.keys(this.s.racers).find((key) => this.s.racers[key].account === account);
      if (!id || this.s.racers[id].out || this.s.racers[id].ms != null) return new Response('not admitted', { status: 403 });
    } else {
      this.s ||= fresh(h.get('X-Room') || '', h.get('X-Route') || '');
      if (this.conns().some((c) => c.account === account && this.s.members[c.id])) return new Response('already queued', { status: 409 });
      if (Object.keys(this.s.members).length >= RACE.max) return new Response('queue full', { status: 429 });
      id = crypto.randomUUID().slice(0, 8);
    }
    if (this.conns().some((c) => c.id === id)) return new Response('already connected', { status: 409 });
    const [client, server] = Object.values(new WebSocketPair());
    const att = { id, account, name: decodeURIComponent(h.get('X-Name') || 'Player').slice(0, 18), pid: h.get('X-Pid') || '' };
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment(att);
    const c = this.add(server, att);
    this.text(c, ['hi', Date.now(), this.T, c.id]);
    if (session) this.text(c, ['go', this.go()]);
    else await this.enter(c);
    return new Response(null, { status: 101, webSocket: client });
  }

  add(ws, a) {
    const c = { ws, ...a, tokens: BURST, filled: Date.now() };
    this.byWs.set(ws, c);
    return c;
  }

  conns() {
    return this.ctx.getWebSockets().map((ws) => this.byWs.get(ws)).filter(Boolean);
  }

  text(c, m) {
    try { c.ws.send(JSON.stringify(m)); } catch {}
  }

  cast(m) {
    for (const c of this.conns()) if (this.s.members[c.id] || this.s.racers[c.id]) this.text(c, m);
  }

  take(c) {
    const now = Date.now();
    c.tokens = Math.min(BURST, c.tokens + ((now - c.filled) / 1000) * RATE);
    c.filled = now;
    if (c.tokens < 1) return false;
    c.tokens -= 1;
    return true;
  }

  async enter(c) {
    const s = this.s;
    if (s.phase === 'idle') Object.assign(s, { phase: 'lobby', opened: Date.now() });
    s.members[c.id] = { name: c.name, account: c.account, pid: c.pid, ready: false };
    await this.lobby();
  }

  async lobby() {
    const s = this.s;
    if (s.phase === 'launch') return;
    const now = Date.now(), list = Object.entries(s.members);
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
    if (s.phase !== 'lobby') return;
    const members = Object.entries(s.members);
    if (!members.length) return this.lobby();
    const session = crypto.randomUUID();
    s.phase = 'launch';
    const track = course(s.route);
    s.launch = { ...fresh(s.room, s.route), phase: 'race', session, version: track.version, track,
      go: Date.now() + this.T.count, first: null,
      racers: Object.fromEntries(members.map(([id, m]) => [id, { name: m.name, account: m.account, pid: m.pid, k: 0, ms: null, out: false, last: null }])) };
    await this.ctx.storage.put('s', s);
    await this.ctx.storage.setAlarm(Date.now() + 1000);
    await this.dispatch();
  }

  async dispatch() {
    const s = this.s, next = s.launch;
    const stub = this.env.RACE.get(this.env.RACE.idFromName(raceName(s.room, s.route) + '/session/' + next.session));
    const res = await stub.fetch(new Request('https://race.internal/init', { method: 'POST', body: JSON.stringify(next) }));
    if (!res.ok) throw new Error('race session unavailable');
    for (const c of this.conns()) if (next.racers[c.id]) {
      this.text(c, ['session', next.session]);
      try { c.ws.close(1000, 'session'); } catch {}
    }
    for (const id of Object.keys(next.racers)) delete s.members[id];
    delete s.launch;
    s.phase = 'lobby';
    await this.lobby();
  }

  go() {
    const s = this.s;
    return { at: s.go, session: s.session, racers: Object.entries(s.racers).map(([id, r]) => [id, r.name, r.pid]) };
  }

  deadline() {
    const s = this.s;
    return Math.min(s.go + this.T.cap, s.first != null ? s.first + this.T.grace : Infinity,
      ...Object.values(s.racers).filter((r) => !r.out && r.ms == null).map((r) => Math.max(s.go, r.last?.received || s.go) + this.T.idle));
  }

  async save() {
    await this.ctx.storage.put('s', this.s);
    await this.ctx.storage.setAlarm(this.deadline());
  }

  done() {
    return Object.values(this.s.racers).every((r) => r.out || r.ms != null);
  }

  async disqualify(c, why) {
    const r = this.s.racers[c.id];
    if (!r || r.out || r.ms != null) return;
    r.out = true;
    this.cast(['out', c.id, why]);
    if (this.done()) await this.end();
    else await this.save();
  }

  async move(c, [, x, y, z, h, t, mode, mount, firstPerson]) {
    const s = this.s, r = s.racers[c.id], now = Date.now(), track = s.track;
    if (!r || r.out || r.ms != null || ![x, y, z, h, t].every(Number.isFinite)) return;
    if (!racePolicy(track.route, mode, mount, firstPerson)) return this.disqualify(c, 'rules');
    if ([x, y, z].some((v) => Math.abs(v) > 100000)) return this.disqualify(c, 'position');
    const last = r.last, speed = track.speed / this.T.scale;
    if (last && (now - last.received > this.T.idle || t <= last.t)) return;
    t = Math.min(now, Math.max(now - RACE.lag, t));
    if (last && t <= last.t) return;
    const p = { x, y, z, t, received: now };
    if (!last || t <= s.go) {
      if (crossing(p, p, { ...track.start, radius: track.startRadius }) < 0) return this.disqualify(c, 'start');
    }
    const burst = speed * RACE.lag / 1000 + 2;
    const budget = last ? Math.min(burst, (r.budget ?? burst) + speed * (t - last.t) / 1000) : burst;
    const distance = last ? Math.hypot(x - last.x, y - last.y, z - last.z) : 0;
    if (distance > budget) return this.disqualify(c, 'speed');
    r.budget = budget - distance;
    r.last = p;
    for (const o of this.conns()) if (o !== c && s.racers[o.id]) this.text(o, ['p', c.id, r1(x), r1(y), r1(z), r2(h), t]);
    if (last && t > s.go) {
      let a = { ...last, t: Math.max(s.go, last.t) };
      while (r.k < track.seq.length) {
        const u = crossing(a, p, track.seq[r.k]);
        if (u < 0) break;
        const at = a.t + (t - a.t) * u, ms = Math.max(1, Math.round(at - s.go));
        r.k++;
        this.cast(['g', c.id, r.k, ms]);
        if (r.k === track.seq.length) {
          r.ms = ms;
          r.finishedAt = now;
          s.first ??= now;
          await this.ctx.storage.put('s', s);
          await recordRace(this.env, s, r);
          this.cast(['f', c.id, Object.values(s.racers).filter((o) => o.ms != null && o.ms <= ms).length, ms]);
        }
        a = { x: a.x + (p.x - a.x) * u, y: a.y + (p.y - a.y) * u, z: a.z + (p.z - a.z) * u, t: at };
      }
    }
    if (this.done()) return this.end();
    await this.save();
  }

  async leave(c, close) {
    if (close) try { c.ws.close(1000, 'bye'); } catch {}
    const s = this.s;
    if (!s) return;
    if (s.members[c.id]) {
      delete s.members[c.id];
      return this.lobby();
    }
    if (s.phase === 'race') await this.disqualify(c, 'disconnect');
  }

  async end() {
    const s = this.s;
    if (s.phase !== 'race') return;
    s.phase = 'results';
    await this.ctx.storage.put('s', s);
    await this.ctx.storage.setAlarm(Date.now() + 1000);
    await this.results();
  }

  async results() {
    const s = this.s;
    const list = Object.entries(s.racers).map(([id, r]) => ({ id, ...r })).sort((a, b) => (a.ms ?? Infinity) - (b.ms ?? Infinity));
    for (const r of list) if (r.ms != null) await recordRace(this.env, s, r);
    for (const c of this.conns()) {
      this.text(c, ['board', await raceBoard(this.env, s.route, s.version, c.account)]);
      this.text(c, ['res', list.map((r) => [r.name, r.ms, r.pid, r.id])]);
      try { c.ws.close(1000, 'done'); } catch {}
    }
    const win = list[0];
    if (list.length >= 2 && win?.ms != null) {
      try { await announce(this.env, s.room, [{ kind: 'race', account: win.account, name: win.name, route: s.route, ms: win.ms, n: list.length }]); } catch {}
    }
    await this.clear();
  }

  async clear() {
    this.s = fresh(this.s.room, this.s.route);
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }

  alarm() {
    return this.ctx.blockConcurrencyWhile(() => this.handleAlarm());
  }

  async handleAlarm() {
    const s = this.s, now = Date.now();
    if (!s) return;
    if (s.phase === 'launch') return this.dispatch();
    if (s.phase === 'lobby') return this.lobby();
    if (s.phase === 'results') return this.results();
    if (s.phase !== 'race') return;
    for (const [id, r] of Object.entries(s.racers)) if (!r.out && r.ms == null && now >= Math.max(s.go, r.last?.received || s.go) + this.T.idle) {
      r.out = true;
      this.cast(['out', id, 'idle']);
    }
    if (this.done() || now >= Math.min(s.go + this.T.cap, s.first != null ? s.first + this.T.grace : Infinity)) return this.end();
    await this.save();
  }

  webSocketMessage(ws, data) {
    return this.ctx.blockConcurrencyWhile(() => this.message(ws, data));
  }

  async message(ws, data) {
    const c = this.byWs.get(ws);
    if (!c || !this.s || typeof data !== 'string' || data.length > RACE.textMax || !this.take(c)) return;
    let m;
    try { m = JSON.parse(data); } catch { return; }
    if (!Array.isArray(m)) return;
    const s = this.s;
    if (m[0] === 'ping') return this.text(c, ['pong', Number(m[1]) || 0, Date.now()]);
    if (m[0] === 'ready' && s.phase === 'lobby' && s.members[c.id] && typeof m[1] === 'boolean') {
      const r = s.members[c.id];
      r.ready = m[1];
      return this.lobby();
    }
    if (m[0] === 'p' && s.phase === 'race') return this.move(c, m);
    if (m[0] === 'quit') return this.leave(c, true);
  }

  webSocketClose(ws, code) {
    return this.ctx.blockConcurrencyWhile(() => this.closed(ws, code));
  }

  async closed(ws, code) {
    const c = this.byWs.get(ws);
    this.byWs.delete(ws);
    if (c) await this.leave(c);
    try { ws.close(code === 1005 || code === 1006 ? 1000 : code, 'bye'); } catch {}
  }

  webSocketError(ws) {
    return this.ctx.blockConcurrencyWhile(() => this.closed(ws, 1011));
  }
}
