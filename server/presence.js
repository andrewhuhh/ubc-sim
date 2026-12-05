import { DurableObject } from 'cloudflare:workers';
import { PRESENCE, BAN, cleanCode, cleanRoom, presenceRoom } from '../src/net/protocol.js';
import { Duels } from './duel.js';

const CONNS_MAX = 5000;
const TABS_MAX = 6;
const BOUND = 1e5;
const BURST = 20;
const RATE = 5;
const TOLD = new Set(['ok', 'no']);

// Who is online, for friends only. Every tab holds one WebSocket here (hibernation API) whatever region it plays
// in, reports where it is about once a second, and hears where its friends are at most once a second. The Worker
// calls changed() when a friendship changes and deliver() when a message arrives; call signals pass only between
// friends. There is one instance (named 'global'); positions are a few bytes a second per player. Coin flip duels
// between friends run here too (server/duel.js).
export class Presence extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.accts = new Map();
    this.byWs = new WeakMap();
    this.timer = null;
    this.conns = 0;
    this.duels = new Duels(this);
    for (const ws of ctx.getWebSockets()) {
      const a = ws.deserializeAttachment();
      if (a?.account) this.attach(ws, a);
    }
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  async fetch(request) {
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('websocket only', { status: 426 });
    const id = request.headers.get('X-Account'), code = request.headers.get('X-Code'), mute = Number(request.headers.get('X-Mute')) || 0;
    if (!id || !code) return new Response('no account', { status: 400 });
    if (this.conns >= CONNS_MAX || (this.accts.get(id)?.conns.size ?? 0) >= TABS_MAX) return new Response('full', { status: 503 });
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    const att = { account: id, code, mute };
    server.serializeAttachment(att);
    const a = this.attach(server, att);
    a.mute = mute;
    await this.load(a);
    this.snapshot(a, server);
    if (a.conns.size === 1) this.touch(a);
    return new Response(null, { status: 101, webSocket: client });
  }

  attach(ws, att) {
    let a = this.accts.get(att.account);
    if (!a) {
      a = { id: att.account, code: att.code, friends: null, loading: null, conns: new Set(), room: null, x: 0, z: 0, away: 0, dirty: false, out: [], mute: att.mute || 0 };
      this.accts.set(a.id, a);
    }
    a.conns.add(ws);
    this.conns++;
    this.byWs.set(ws, { a, tokens: BURST, filled: Date.now() });
    return a;
  }

  load(a) {
    a.loading ??= this.env.DB.prepare('SELECT f.friend_id AS id, a.code FROM friends f JOIN accounts a ON a.id = f.friend_id WHERE f.account_id = ?').bind(a.id).all()
      .then((r) => { a.friends = new Map(r.results.map((f) => [f.id, f.code])); })
      .finally(() => { a.loading = null; });
    return a.loading;
  }

  entry(a) {
    return [a.code, a.room, Math.round(a.x), Math.round(a.z), a.away];
  }

  text(ws, m) {
    try { ws.send(JSON.stringify(m)); } catch {}
  }

  all(a, m, except) {
    const out = JSON.stringify(m);
    for (const ws of a.conns) if (ws !== except) try { ws.send(out); } catch {}
  }

  online(a) {
    const list = [];
    for (const id of a.friends?.keys() || []) {
      const f = this.accts.get(id);
      if (f?.conns.size) list.push(this.entry(f));
    }
    return list;
  }

  snapshot(a, ws) {
    const list = this.online(a);
    if (list.length) this.text(ws, ['f', list]);
  }

  touch(a) {
    a.dirty = true;
    this.timer ??= setTimeout(() => this.tick(), PRESENCE.tick);
  }

  tick() {
    this.timer = null;
    const told = new Set();
    for (const a of this.accts.values()) {
      if (!a.dirty) continue;
      a.dirty = false;
      const e = this.entry(a);
      for (const id of a.friends?.keys() || []) {
        const f = this.accts.get(id);
        if (!f?.conns.size || !f.friends?.has(a.id)) continue;
        f.out.push(e);
        told.add(f);
      }
    }
    for (const f of told) {
      this.all(f, ['f', f.out]);
      f.out = [];
    }
  }

  async webSocketMessage(ws, data) {
    const c = this.byWs.get(ws);
    if (!c || typeof data !== 'string' || data.length > PRESENCE.signalMax) return;
    const now = Date.now();
    c.tokens = Math.min(BURST, c.tokens + ((now - c.filled) / 1000) * RATE);
    c.filled = now;
    if (c.tokens < 1) return;
    c.tokens -= 1;
    let m;
    try { m = JSON.parse(data); } catch { return; }
    if (!Array.isArray(m)) return;
    const a = c.a;
    if (!a.friends) this.load(a);
    if (m[0] === 'p') {
      const room = m[1] == null ? null : presenceRoom(cleanRoom(m[1]));
      const x = Number(m[2]), z = Number(m[3]);
      if (room && !(Math.abs(x) < BOUND && Math.abs(z) < BOUND)) return;
      a.room = room;
      a.x = room ? x : 0;
      a.z = room ? z : 0;
      a.away = m[4] ? 1 : 0;
      this.touch(a);
    } else if (m[0] === 'c') {
      const code = cleanCode(m[1]);
      const signal = m[2];
      if (!code || !signal || typeof signal !== 'object' || Array.isArray(signal)) return;
      if (muted(a, now)) return;
      for (const [id, fc] of a.friends || []) {
        if (fc !== code) continue;
        const f = this.accts.get(id);
        if (!f?.conns.size || !f.friends?.has(a.id) || muted(f, now)) return;
        this.all(f, ['c', a.code, signal]);
        if (TOLD.has(signal.t)) this.all(a, ['c', code, { t: 'taken', id: signal.id }], ws);
        return;
      }
    } else if (m[0] === 'd') {
      if (!a.friends) await this.load(a);
      await this.duels.message(a, m);
    }
  }

  alarm() {
    return this.duels.alarm();
  }

  drop(ws) {
    const c = this.byWs.get(ws);
    if (!c || !c.a.conns.delete(ws)) return;
    this.conns--;
    const a = c.a;
    if (a.conns.size) return;
    this.duels.gone(a.id);
    this.accts.delete(a.id);
    for (const id of a.friends?.keys() || []) {
      const f = this.accts.get(id);
      if (f?.conns.size) this.all(f, ['x', a.code]);
    }
  }

  webSocketClose(ws, code) {
    this.drop(ws);
    try { ws.close(code === 1005 || code === 1006 ? 1000 : code, 'bye'); } catch {}
  }

  webSocketError(ws) {
    this.drop(ws);
  }

  /** RPC from the Worker: these accounts' friends changed. Reloads them and tells their tabs to refetch. */
  async changed(ids) {
    for (const id of ids) {
      const a = this.accts.get(id);
      if (!a?.conns.size) continue;
      const before = a.friends || new Map();
      await this.load(a);
      for (const [fid, code] of before) if (!a.friends.has(fid)) this.all(a, ['x', code]);
      this.all(a, ['r']);
      const list = this.online(a);
      if (list.length) this.all(a, ['f', list]);
    }
  }

  /** RPC from the Worker: a new message for this account. */
  deliver(id, message) {
    const a = this.accts.get(id);
    if (a?.conns.size) this.all(a, ['m', message]);
  }

  /**
   * RPC from the Worker (server/bans.js): closes a banned account's tabs with BAN.kick and answers the room it was last
   * in and every room any player is in now, so the ban can reach them all.
   */
  ban(id) {
    const a = this.accts.get(id);
    const seen = this.where(id);
    for (const ws of [...(a?.conns || [])]) {
      try { ws.close(BAN.kick, 'banned'); } catch {}
      this.drop(ws);
    }
    return seen;
  }

  /**
   * RPC from the Worker (server/bans.js): mutes (until ms, -1 permanent) or unmutes (0) the account's friend calls, and
   * on a mute ends any call it is on at both ends ({ t: 'end', id: '*' }). Answers where(id).
   */
  mute(id, until) {
    const a = this.accts.get(id);
    if (a) {
      a.mute = until;
      for (const ws of a.conns) try { ws.serializeAttachment({ ...ws.deserializeAttachment(), mute: until }); } catch {}
      if (until && a.friends) {
        for (const [fid, code] of a.friends) {
          const f = this.accts.get(fid);
          if (!f?.conns.size) continue;
          this.all(f, ['c', a.code, { t: 'end', id: '*' }]);
          this.all(a, ['c', code, { t: 'end', id: '*' }]);
        }
      }
    }
    return this.where(id);
  }

  /** RPC from the Worker (server/bans.js): the room the account was last in and every room any player is in now. */
  where(id) {
    const room = this.accts.get(id)?.room ?? null;
    const rooms = new Set();
    for (const o of this.accts.values()) if (o.room) rooms.add(o.room);
    return { room, rooms: [...rooms] };
  }

  /** RPC from the Worker: whether both accounts are online in the same shared room within r metres of each other. */
  near(a, b, r) {
    const x = this.accts.get(a), y = this.accts.get(b);
    if (!x?.conns.size || !y?.conns.size || !x.room || x.room !== y.room || x.room.startsWith('realm:')) return false;
    return (x.x - y.x) ** 2 + (x.z - y.z) ** 2 <= r * r;
  }

  /** RPC from the Worker (server/autoban.js): a moderation notice for this account's tabs alone, ['!', notice]. */
  tell(id, notice) {
    const a = this.accts.get(id);
    if (a?.conns.size) this.all(a, ['!', notice]);
  }

  /** RPC from the Worker: transfers naming these accounts changed (server/etransfer.js). Their tabs refetch. */
  transfers(ids) {
    for (const id of ids) {
      const a = this.accts.get(id);
      if (a?.conns.size) this.all(a, ['t']);
    }
  }
}

/** Whether account a is muted (server/bans.js) at now. */
const muted = (a, now) => a.mute === -1 || a.mute > now;
