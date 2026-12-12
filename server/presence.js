import { DurableObject } from 'cloudflare:workers';
import { PRESENCE, WAVE, BAN, SFU, CHAT, VISIT, HOME_ROOM, cleanCode, cleanRoom, presenceRoom, isPass } from '../src/net/protocol.js';
import { Duels } from './duel.js';
import { blockedEither } from './social.js';
import { serverMilestone } from './funnel.js';
import { hubOf } from '../src/interiors/hubdata.js';
import { SfuLinks, sfuMode } from './sfu.js';
import { CALL, ZONES as FIGHT_ZONES, callLine, seasonSkin } from '../src/activities/ballfight/fightdata.js';

const CONNS_MAX = 5000;
const TABS_MAX = 6;
const BOUND = 1e5;
const BURST = 20;
const RATE = 5;
const TOLD = new Set(['ok', 'no']);
const ENDS = new Set(['no', 'busy', 'end']);
const RING_KEEP = 60000;
const LASTS_MAX = 10000;
const WAVES_MAX = 10000;
const SFU_OP = '["s",';
const tabId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('');

// Who is online, for friends only. Every tab holds one WebSocket here (hibernation API) whatever region it plays
// in, reports where it is about once a second, and hears where its friends are at most once a second. The Worker
// calls changed() when a friendship changes and deliver() when a message arrives; call signals pass only between
// friends. There is one instance (named 'global'); positions are a few bytes a second per player. Coin flip duels
// between friends run here too (server/duel.js), and so do waves (wave below).
//
// A friend call on the calls' SFU (server/sfu.js): a ring with sfu: 1 is noted for the ringing tab, and an ok with
// sfu: 1 from a callee tab makes the call between those two tabs. Each then sends ['s', id, ...] (the SFU messages)
// and hears ['s', id, m]; Presence pulls each side's line into the other's session, and the call ends with an end, no
// or busy signal from either side or when either tab closes. Rings and calls are stored (by each socket's tab id), so
// they survive the object hibernating.
export class Presence extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.accts = new Map();
    this.byWs = new WeakMap();
    this.timer = null;
    this.conns = 0;
    this.duels = new Duels(this);
    this.rings = new Map();
    this.calls = new Map();
    this.tabs = new Map();
    this.globalTalk = new Map();
    this.lasts = new Map();
    this.pairs = new Map();
    this.waves = new Map();
    this.sfu = sfuMode(env) ? new SfuLinks(env, { send: (ep, m) => this.text(ep.owner.ws, ['s', ep.owner.k.id, m]), group: (ep) => [ep.owner.k.a.ep, ep.owner.k.b.ep], tag: (ep) => ep.owner.code, keep: (ep) => this.keepCall(ep.owner.k) }) : null;
    for (const ws of ctx.getWebSockets()) {
      const a = ws.deserializeAttachment();
      if (a?.account) this.attach(ws, a);
    }
    if (this.sfu) ctx.blockConcurrencyWhile(() => this.wake());
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  async fetch(request) {
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('websocket only', { status: 426 });
    const id = request.headers.get('X-Account'), code = request.headers.get('X-Code'), mute = Number(request.headers.get('X-Mute')) || 0;
    if (!id || !code) return new Response('no account', { status: 400 });
    if (this.conns >= CONNS_MAX || (this.accts.get(id)?.conns.size ?? 0) >= TABS_MAX) return new Response('full', { status: 503 });
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    const att = { account: id, code, mute, tab: tabId(), ...(request.headers.get('X-Hub-Grant') === '1' ? { hubs: 1 } : {}) };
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
    if (att.last && !this.lasts.has(a.id)) this.lasts.set(a.id, att.last);
    this.conns++;
    if (att.tab) this.tabs.set(att.tab, ws);
    this.byWs.set(ws, { a, tab: att.tab || '', hubs: !!att.hubs, tokens: BURST, filled: Date.now() });
    return a;
  }

  load(a) {
    a.loading ??= this.env.DB.prepare('SELECT f.friend_id AS id, a.code FROM friends f JOIN accounts a ON a.id = f.friend_id WHERE f.account_id = ?').bind(a.id).all()
      .then((r) => { a.friends = new Map(r.results.map((f) => [f.id, f.code])); })
      .finally(() => { a.loading = null; });
    return a.loading;
  }

  entry(a) {
    return [a.code, a.room, Math.round(a.x), Math.round(a.z), a.away, ...(a.hub ? [a.hub] : [])];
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
    if (!c || typeof data !== 'string' || (data.length > PRESENCE.signalMax && (data.length > SFU.sdpMax + 256 || !data.startsWith(SFU_OP)))) return;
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
      a.pass = room && isPass(m[1]) ? m[1] : null;
      if (room && room !== HOME_ROOM && this.lasts.get(a.id) !== room) this.shared(ws, a.id, room);
      const hub = c.hubs && room && !room.startsWith('realm:') ? hubOf(m[5]) : null;
      a.hub = hub ? m[5] : null;
      a.x = hub ? hub.doors[0].x : room ? x : 0;
      a.z = hub ? hub.doors[0].z : room ? z : 0;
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
        if (signal.t === 'ok' && !a.voiced) {
          a.voiced = 1;
          this.ctx.waitUntil?.(serverMilestone(this.env, [a.id, id], 'voice', now));
        }
        if (this.sfu) this.sfuSignal(ws, a, f, signal);
        return;
      }
    } else if (m[0] === 's') {
      const k = this.calls.get(m[1]);
      const side = k && (k.a.ws === ws ? k.a : k.b.ws === ws ? k.b : null);
      if (side) this.sfu.message(side.ep, m.slice(2));
    } else if (m[0] === 'd') {
      if (!a.friends) await this.load(a);
      await this.duels.message(a, m);
    } else if (m[0] === 'wave') {
      const code = cleanCode(m[1]);
      if (!code) return;
      if (!a.friends) await this.load(a);
      this.text(ws, ['waved', code, await this.wave(a, code, now)]);
    }
  }

  /**
   * A wave from account a to its friend with code: delivered to every tab of theirs as ['wave', a.code] and answered
   * with a WAVE_WHY. Friends only, not while either side is muted or blocked, once per pair each WAVE.pair and WAVE.max
   * a sender each WAVE.window (kept in memory, so a hibernation forgets them). The limits are checked and taken before
   * the D1 block read, so a refused repeat costs no read; a block gives them back.
   */
  async wave(a, code, now) {
    if (muted(a, now)) return 'muted';
    let id = null;
    for (const [fid, fc] of a.friends || []) if (fc === code) id = fid;
    const f = id && this.accts.get(id);
    if (!id || (f?.friends && !f.friends.has(a.id))) return 'friends';
    if (!f?.conns.size) return 'offline';
    if (muted(f, now)) return 'unavailable';
    const key = a.id + '>' + id;
    if (now - (this.pairs.get(key) ?? -Infinity) < WAVE.pair) return 'pair';
    const sent = (this.waves.get(a.id) || []).filter((t) => now - t < WAVE.window);
    if (sent.length >= WAVE.max) return 'rate';
    const was = this.pairs.get(key);
    sent.push(now);
    this.waves.set(a.id, sent);
    this.pairs.set(key, now);
    if (await blockedEither(this.env, a.id, id)) {
      sent.splice(sent.indexOf(now), 1);
      if (was === undefined) this.pairs.delete(key);
      else this.pairs.set(key, was);
      return 'friends';
    }
    if (this.pairs.size > WAVES_MAX) for (const [k, t] of this.pairs) if (now - t >= WAVE.pair) this.pairs.delete(k);
    if (this.waves.size > WAVES_MAX) for (const [k, l] of this.waves) if (now - l[l.length - 1] >= WAVE.window) this.waves.delete(k);
    this.all(f, ['wave', a.code]);
    return 'ok';
  }

  /**
   * Remembers the shared room an account last reported, which is where its party is while it sits in its unit: kept past
   * a reload (the oldest LASTS_MAX go) and on the socket for hibernation.
   */
  shared(ws, id, room) {
    this.lasts.delete(id);
    this.lasts.set(id, room);
    if (this.lasts.size > LASTS_MAX) this.lasts.delete(this.lasts.keys().next().value);
    try { ws.serializeAttachment({ ...ws.deserializeAttachment(), last: room }); } catch {}
  }

  alarm() {
    return this.duels.alarm();
  }

  /** Brings back the stored rings and calls whose tabs are still connected, after hibernation. */
  async wake() {
    const now = Date.now();
    for (const [key, r] of await this.ctx.storage.list({ prefix: 'ring:' })) {
      const ws = this.tabs.get(r.tab);
      if (ws && now - r.at < RING_KEEP) this.rings.set(key.slice(5), { ...r, ws });
      else this.ctx.storage.delete(key).catch(() => {});
    }
    for (const [key, s] of await this.ctx.storage.list({ prefix: 'call:' })) {
      const wa = this.tabs.get(s.a.tab), wb = this.tabs.get(s.b.tab);
      if (!wa || !wb) {
        this.ctx.storage.delete(key).catch(() => {});
        continue;
      }
      const k = { id: s.id };
      k.a = { k, ws: wa, tab: s.a.tab, code: s.a.code };
      k.b = { k, ws: wb, tab: s.b.tab, code: s.b.code };
      k.a.ep = this.sfu.open(k.a, s.a.snap);
      k.b.ep = this.sfu.open(k.b, s.b.snap);
      this.calls.set(k.id, k);
    }
  }

  keepCall(k) {
    if (this.calls.get(k.id) !== k) return;
    const side = (x) => ({ tab: x.tab, code: x.code, snap: this.sfu.snap(x.ep) });
    this.ctx.storage.put('call:' + k.id, { id: k.id, a: side(k.a), b: side(k.b) }).catch((err) => console.error('presence call', err));
  }

  /** Notes a ring on the SFU, makes the call when its callee answers ok on the SFU, and ends it on end, no or busy. */
  sfuSignal(ws, a, f, s) {
    const id = s.id;
    if (typeof id !== 'string' || !/^[\w-]{1,32}$/.test(id)) return;
    const now = Date.now();
    for (const [rid, r] of this.rings) if (now - r.at > RING_KEEP) this.unring(rid);
    if (s.t === 'ring' && s.sfu === 1 && !this.calls.has(id)) {
      const tab = this.byWs.get(ws)?.tab;
      if (!tab) return;
      const r = { tab, from: a.id, code: a.code, to: f.id, at: now };
      this.rings.set(id, { ...r, ws });
      this.ctx.storage.put('ring:' + id, r).catch(() => {});
    } else if (s.t === 'ok' && s.sfu === 1) {
      const r = this.rings.get(id), tab = this.byWs.get(ws)?.tab;
      if (!r || !tab || r.from !== f.id || r.to !== a.id || !f.conns.has(r.ws)) return;
      this.unring(id);
      const k = { id };
      k.a = { k, ws: r.ws, tab: r.tab, code: r.code };
      k.b = { k, ws, tab, code: a.code };
      k.a.ep = this.sfu.open(k.a);
      k.b.ep = this.sfu.open(k.b);
      this.calls.set(id, k);
      this.keepCall(k);
    } else if (ENDS.has(s.t)) {
      this.unring(id);
      const k = this.calls.get(id);
      if (k && [k.a.ws, k.b.ws].some((w) => a.conns.has(w))) this.hangUp(k);
    }
  }

  unring(id) {
    if (this.rings.delete(id)) this.ctx.storage.delete('ring:' + id).catch(() => {});
  }

  hangUp(k) {
    this.calls.delete(k.id);
    this.sfu.close(k.a.ep);
    this.sfu.close(k.b.ep);
    this.ctx.storage.delete('call:' + k.id).catch(() => {});
  }

  drop(ws) {
    for (const k of [...this.calls.values()]) if (k.a.ws === ws || k.b.ws === ws) this.hangUp(k);
    for (const [rid, r] of this.rings) if (r.ws === ws) this.unring(rid);
    const c = this.byWs.get(ws);
    if (c?.tab && this.tabs.get(c.tab) === ws) this.tabs.delete(c.tab);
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

  /**
   * RPC from a Region (server/region.js deliver): a global chat line that passed the room's checks, as ['g', [code,
   * name], text] to every tab of every other account online, except accounts that block the sender or that it blocks.
   * Holds the global bucket per account (CHAT.global) across every room; answers { wait } (ms) when it is spent. An
   * account whose code is in `mentions` gets ['g', [code, name], text, 1].
   */
  async global({ account, code, name, level = 0, text, mentions = [], bypass = false }) {
    const now = Date.now();
    const b = this.globalTalk.get(account) || { at: now, left: CHAT.global.burst };
    b.left = Math.min(CHAT.global.burst, b.left + (now - b.at) / CHAT.global.ms);
    b.at = now;
    this.globalTalk.set(account, b);
    if (b.left < 1 && !bypass) return { wait: Math.ceil((1 - b.left) * CHAT.global.ms) };
    b.left = Math.max(0, b.left - 1);
    if (this.globalTalk.size > CONNS_MAX) for (const [k, v] of this.globalTalk) if (now - v.at > CHAT.global.ms * CHAT.global.burst) this.globalTalk.delete(k);
    const r = await this.env.DB.prepare('SELECT blocked_id AS id FROM blocks WHERE account_id = ?1 UNION SELECT account_id AS id FROM blocks WHERE blocked_id = ?1').bind(account).all();
    const blocked = new Set(r.results.map((x) => x.id));
    const from = level > 0 ? [code, name, level] : [code, name], out = JSON.stringify(['g', from, text]), named = JSON.stringify(['g', from, text, 1]);
    for (const a of this.accts.values()) {
      if (a.id === account || blocked.has(a.id)) continue;
      const m = mentions.includes(a.code) ? named : out;
      for (const ws of a.conns) try { ws.send(m); } catch {}
    }
    return {};
  }

  scheduleChanged() {
    for (const a of this.accts.values()) this.all(a, ['events']);
  }

  /**
   * RPC from a Region (server/region.js callGlobal): a ball fight call to Global for fight zone `zone` in `room`, once
   * per CALL.accountMs per account and once per CALL.zoneMs per zone and room (both kept in storage, so they outlast
   * hibernation). Builds the line from the name, the zone and the season's ball and sends ['gf', { code, name, z, ball,
   * line }] to every tab, the caller's too, but those the caller blocks or is blocked by. Answers { line } or { why:
   * 'cooldown' | 'called' | 'zone', wait? } (ms).
   */
  async fightCall({ account, code, name, room, zone }) {
    const place = FIGHT_ZONES[zone];
    if (!place || !account) return { why: 'zone' };
    const now = Date.now();
    if (!this.calls) {
      const kept = await this.ctx.storage.get('fightCalls');
      this.calls ??= kept || {};
    }
    for (const [k, until] of Object.entries(this.calls)) if (until <= now) delete this.calls[k];
    const mine = 'a:' + account, spot = 'z:' + room + ':' + zone;
    if (this.calls[mine] > now) return { why: 'cooldown', wait: this.calls[mine] - now };
    if (this.calls[spot] > now) return { why: 'called', wait: this.calls[spot] - now };
    this.calls[mine] = now + CALL.accountMs;
    this.calls[spot] = now + CALL.zoneMs;
    await this.ctx.storage.put('fightCalls', this.calls);
    const ball = seasonSkin(now).name, line = callLine(name, place.name, ball);
    const r = await this.env.DB.prepare('SELECT blocked_id AS id FROM blocks WHERE account_id = ?1 UNION SELECT account_id AS id FROM blocks WHERE blocked_id = ?1').bind(account).all();
    const blocked = new Set(r.results.map((x) => x.id));
    const id = crypto.randomUUID().replace(/-/g, '').slice(0, 12), going = await this.fightGoing(now);
    going[id] = { until: now + CALL.zoneMs, room, z: zone, by: account, list: [] };
    await this.ctx.storage.put('fightGoing', going);
    const out = JSON.stringify(['gf', { code, name, z: zone, ball, line, id, ms: CALL.zoneMs }]);
    for (const a of this.accts.values()) {
      if (blocked.has(a.id)) continue;
      for (const ws of a.conns) try { ws.send(out); } catch {}
    }
    return { line, id };
  }

  /**
   * RPC from a Region (server/fight.js go): `account` is on its way to call `id`, once per account per call and up to
   * CALL.goMax, from the call's room only and never the caller. Sends ['gfo', { id, code, name, n }] to every tab, the
   * caller's too, but those the player blocks or is blocked by. Answers { z, n } or { why: 'gone' | 'room' | 'self' |
   * 'going' | 'full' }.
   */
  async fightGo({ account, code, name, room, id }) {
    const now = Date.now(), going = await this.fightGoing(now), call = going[id];
    if (!call || !account) return { why: 'gone' };
    if (call.room !== room) return { why: 'room' };
    if (call.by === account) return { why: 'self' };
    if (call.list.some((g) => g[0] === account)) return { why: 'going' };
    if (call.list.length >= CALL.goMax) return { why: 'full' };
    call.list.push([account, code, name]);
    const n = call.list.length;
    await this.ctx.storage.put('fightGoing', going);
    const r = await this.env.DB.prepare('SELECT blocked_id AS id FROM blocks WHERE account_id = ?1 UNION SELECT account_id AS id FROM blocks WHERE blocked_id = ?1').bind(account).all();
    const blocked = new Set(r.results.map((x) => x.id));
    const out = JSON.stringify(['gfo', { id, code, name, n }]);
    for (const a of this.accts.values()) {
      if (blocked.has(a.id)) continue;
      for (const ws of a.conns) try { ws.send(out); } catch {}
    }
    return { z: call.z, n };
  }

  /** The live calls On my way can answer (id: { until, room, z, by, list: [[account, code, name], ...] }), kept in storage; ended ones are dropped. */
  async fightGoing(now) {
    if (!this.going) {
      const kept = await this.ctx.storage.get('fightGoing');
      this.going ??= kept || {};
    }
    for (const [k, c] of Object.entries(this.going)) if (c.until <= now) delete this.going[k];
    return this.going;
  }

  /** RPC from the Worker: a new message for this account. */
  deliver(id, message) {
    const a = this.accts.get(id);
    if (a?.conns.size) this.all(a, ['m', message]);
  }

  /**
   * RPC from the Worker (server/bans.js): closes a banned account's tabs with BAN.kick and answers the room it was last
   * in and every room any player is in now, so the ban can reach them all. A staff kick closes them with
   * STAFF.kick.close instead.
   */
  ban(id, close = BAN.kick) {
    const a = this.accts.get(id);
    const seen = this.where(id);
    for (const ws of [...(a?.conns || [])]) {
      try { ws.close(close, close === BAN.kick ? 'banned' : 'kicked'); } catch {}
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
      if (until && this.sfu) for (const k of [...this.calls.values()]) if ([k.a.ws, k.b.ws].some((w) => a.conns.has(w))) this.hangUp(k);
    }
    return this.where(id);
  }

  /** RPC from the Worker (server/bans.js): the room the account was last in and every room any player is in now; `pass` is the unit it is visiting (protocol.js isPass), as its tab reported it, or null. */
  where(id) {
    const room = this.accts.get(id)?.room ?? null;
    const rooms = new Set();
    for (const o of this.accts.values()) if (o.room) rooms.add(o.room);
    return { room, rooms: [...rooms], pass: this.accts.get(id)?.pass ?? null };
  }

  /** RPC from the Worker (server/staff.js): where an online account is, [code, room, x, z, away], or null when offline. */
  locate(id) {
    const a = this.accts.get(id);
    return a?.conns.size ? this.entry(a) : null;
  }

  /** RPC from a Region (server/party.js): whether the account is online and inside its own unit, as its tab reports it (a visitor reports a pass). */
  atHome(id) {
    const a = this.accts.get(id);
    return !!a?.conns.size && a.room === HOME_ROOM && !a.pass;
  }

  /** RPC from the Worker (server/visit.js): the shared room an online account plays in or last did, where its party is, or null. */
  partyRoom(id) {
    return this.accts.get(id)?.conns.size ? this.lasts.get(id) ?? null : null;
  }

  /** RPC from the Worker (server/visit.js): partyRoom as { room } for the roster call, or { rate: 1 } past VISIT.rate for the account. */
  rosterRoom(id, now = Date.now()) {
    const a = this.accts.get(id);
    if (!a?.conns.size) return { room: null };
    const b = (a.rosterAsks ||= { at: now, left: VISIT.rate.burst });
    b.left = Math.min(VISIT.rate.burst, b.left + (now - b.at) / VISIT.rate.ms);
    b.at = now;
    if (b.left < 1) return { rate: 1 };
    b.left -= 1;
    return { room: this.partyRoom(id) };
  }

  /** RPC from the Worker (server/staff.js): which of these accounts are online, as booleans in the same order. */
  live(ids) {
    return ids.map((id) => !!this.accts.get(id)?.conns.size);
  }

  /** RPC from the Worker: whether both accounts are online in the same shared room within r metres of each other. */
  near(a, b, r) {
    const x = this.accts.get(a), y = this.accts.get(b);
    if (!x?.conns.size || !y?.conns.size || !x.room || x.room !== y.room || x.room.startsWith('realm:') || (x.hub || null) !== (y.hub || null)) return false;
    return (x.x - y.x) ** 2 + (x.z - y.z) ** 2 <= r * r;
  }

  /** RPC from the Worker (server/autoban.js): a moderation notice for this account's tabs alone, ['!', notice]. */
  tell(id, notice) {
    const a = this.accts.get(id);
    if (a?.conns.size) this.all(a, ['!', notice]);
  }

  /** RPC from a unit's Region or the Worker (server/sharedroom.js, server/visit.js): a dorm visit notice for this account's tabs, ['v', kind, body]. */
  visit(id, kind, body) {
    const a = this.accts.get(id);
    if (a?.conns.size) this.all(a, ['v', kind, body]);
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
