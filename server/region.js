import { DurableObject } from 'cloudflare:workers';
import { RT, CHAT, CHAT_GUARD, BAN, MODES, NEWS as ROOM_NEWS, stateSizeAt, safeText, cleanName, cleanLook, faceLook, cleanRoom, SFU } from '../src/net/protocol.js';
import { hasSlur, hasLink, sameKey } from '../src/net/chatfilter.js';
import { WEAPONS, PAINTBALL, damageCap } from '../src/combat/weapondata.js';
import { PAINTBALL_OPEN } from '../src/core/flags.js';
import { GAIT, SLIDE, BIKE, BOOST, TERMINAL, WALLRUN } from '../src/player/movedata.js';
import { PERK_TOP } from '../src/player/outfitdata.js';
import { TOP_SPEED } from '../src/world/vehicledata.js';
import { grant } from './econ.js';
import { logAnomaly, closetFit } from './save.js';
import { BY_ID as FISH } from '../src/activities/fishing/fishloot.js';
import { COURSES } from '../src/activities/races/coursedata.js';
import { starting } from '../src/activities/fishing/frenzy.js';
import { ZONES } from '../src/activities/fishing/fishzones.js';
import { Parties } from './party.js';
import { offend } from './autoban.js';
import { chatEvaded } from './offences.js';

const GLOBAL = new Set(RT.global);
const FABLED_ST = new Set(['on', 'won', 'lost']);
const HELLO_MAX = 1500;
/** A party SFU message (an offer or answer) may pass RT.textMax, up to SFU.sdpMax. */
const SFU_OP = '[0,["e","party",["sfu",';
const PENDING_MAX = 4;
const REVIEW_EVERY = 4;
const FRESH_MS = 5000;
const BOUND = 1e5;
const BURST = 80;
const RATE = 40;

const FOOT = Math.max(GAIT.fun.sprint * PERK_TOP, GAIT.fun.roll, SLIDE.cap);
/**
 * Top horizontal speed per movement mode, in m/s, from the movement and vehicle configs; the region can't tell fun mode
 * from normal, so each takes the faster gait, and it can't tell the outfit (the wardrobe is the client's), so on foot it
 * allows the fastest outfit perk (outfitdata.js PERK_TOP). Air keeps whatever speed the player left the ground with.
 */
const TOP = { idle: FOOT, walk: FOOT, climb: FOOT, swim: Math.max(GAIT.fun.stroke, GAIT.normal.stroke), ride: BIKE.sprint * BIKE.boost * BIKE.downhill, sit: TOP_SPEED, drive: TOP_SPEED, study: FOOT, wallrun: WALLRUN.cap + WALLRUN.boost };
TOP.air = Math.max(BOOST.zero, ...Object.values(TOP));
/**
 * Movement checks: a state may cover up to SLACK times its mode's top speed (TERMINAL vertically) over the time banked
 * since the last one, up to SPAN seconds, plus GRACE for network jitter. A longer jump needs the teleport counter to
 * move and either an announced travel (['t', x, z], landing within TRAVEL.near metres in TRAVEL.ms) or a teleport token.
 * After RESYNC ms of refused states a teleport token takes the player's new position as is.
 */
const MOVE = { slack: 1.5, span: 2, grace: 0.25, resync: 3000 };
const JUMPS = { burst: 3, ms: 15000 };
const TRAVEL = { burst: 4, ms: 8000, near: 30, within: 15000 };
/** Paintball: shots per weapon may come SHOTS.burst at once and then one per SHOTS.pace of the weapon's rate. A hit must land within SHOTS.ttl of its shot, and within the weapon's range plus SHOTS.reach of where the region last placed the shooter. */
const SHOTS = { burst: 3, pace: 0.9, ttl: 4000, keep: 32, reach: 12 };
const OUT_MS = 6000;
/** A melee hit is vouched within the weapon's reach plus this many metres of movement lag (guns get SHOTS.reach). */
const MELEE_REACH = 3;
/** A reload is honoured after this share of the weapon's reload time. */
const RELOAD_SLACK = 0.85;
/** A spawn shield without a knockout the region saw (a student's paintballs) is granted at most this often. */
const SPAWN_MS = 15000;
const FLAG_MS = 30000;
const WEAPON = new Map(WEAPONS.map((w) => [w.id, w]));
const COMBAT = new Set(RT.combat);
/**
 * Join and leave announcements ('roster' events to the whole region): batched and sent at most once per NEWS.every ms,
 * naming up to NEWS.names players per side. A leave waits NEWS.rejoin ms and is dropped, with the join, if the player
 * comes back in that time, so reloads and reconnects stay quiet.
 */
const NEWS = { every: 2000, rejoin: 30000, names: 24 };
/** Feed lines (catches, wins, tags): FEED.burst per player, then one per FEED.ms; one per player and kind in a batch, at most FEED.batch a batch. */
const FEED = { burst: 3, ms: 20000, batch: 6 };
const GAME_NAMES = new Set(Object.values(ROOM_NEWS.games));
/**
 * Frenzy news: the region's alarm wakes at each frenzy start (frenzy.js) while anyone is connected and announces the
 * frenzies that started since the one stored as `frenzyAt`, up to FRENZY_LATE ms ago, so each goes out once per room.
 */
const FRENZY_LATE = 60000;
const FRENZY_AHEAD = 7200000;
/** Chat counts (no text) go to D1's chat_counts one row per room and hour, written when the hour turns, the room empties or the alarm runs. */
const HOUR = 3600000;
/** Room chat: CHAT.burst lines, then CHAT.rate a second, with CHAT.slack for jitter; a line over CHAT.max is dropped. */
const CHAT_BURST = CHAT.burst + 1;
const CHAT_MS = 1000 / (CHAT.rate * CHAT.slack);
const { fresh: FRESH_CHAT, dup: DUP } = CHAT_GUARD;
/** Movement modes that mark a player busy in the room's player list. */
const BUSY = new Set(['ride', 'sit', 'drive', 'study']);

// One region of the world: every player in it holds a WebSocket here (hibernation API). Movement arrives as
// binary states and goes out once per tick to the players who can see the sender (interest management);
// events go to the players who can see the sender, to one target, or to the whole region (chat).
export class Region extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.conns = new Map();
    this.byWs = new WeakMap();
    this.nextTid = 1;
    this.timer = null;
    this.ticks = 0;
    this.reviewSoon = false;
    this.population = 0;
    this.paid = new Map();
    this.joins = [];
    this.gone = new Map();
    this.feed = [];
    this.newsTimer = null;
    this.census = null;
    this.room = '';
    this.chatCount = null;
    this.talk = new Map();
    this.parties = new Parties(this);
    ctx.blockConcurrencyWhile(async () => { this.chatCount = (await ctx.storage.get('chatCount')) ?? null; });
    for (const ws of ctx.getWebSockets()) {
      const a = ws.deserializeAttachment();
      if (a?.tid) this.add(ws, a);
    }
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  async fetch(request) {
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('websocket only', { status: 426 });
    if (this.conns.size >= RT.regionMax) return new Response('region full', { status: 503 });
    const [client, server] = Object.values(new WebSocketPair());
    const att = { tid: this.allocTid(), account: request.headers.get('X-Account') || '', code: request.headers.get('X-Code') || '', name: decodeURIComponent(request.headers.get('X-Name') || ''), room: cleanRoom(request.headers.get('X-Room')) || '', at: Date.now(), hello: null, open: Number(request.headers.get('X-Chat-Open')) || 0, mute: Number(request.headers.get('X-Mute')) || 0 };
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment(att);
    this.add(server, att);
    server.send(JSON.stringify(['w', att.tid]));
    await this.armFrenzy();
    return new Response(null, { status: 101, webSocket: client });
  }

  allocTid() {
    for (let i = 0; i < 65535; i++) {
      const tid = this.nextTid;
      this.nextTid = (this.nextTid % 65535) + 1;
      if (!this.conns.has(tid)) return tid;
    }
    return 0;
  }

  add(ws, a) {
    const now = Date.now();
    const c = { ws, tid: a.tid, account: a.account, code: a.code || '', at: a.at, open: a.open || 0, hello: null, id: '', name: cleanName(a.name) || '', pos: null, pending: [], view: new Set(), seenBy: new Set(), tokens: BURST, filled: now,
      mv: null, jumps: { at: now, left: JUMPS.burst }, trips: { at: now, left: TRAVEL.burst }, travel: null, fire: {}, shots: new Map(), hp: null, mags: {}, pb: 0, lock: 0, down: 0, shield: 0, spawnAt: 0, flags: {},
      mute: a.mute || 0, away: 0, listing: false, asks: { at: now, left: RT.census.asks } };
    if (a.room) this.room = a.room;
    this.conns.set(c.tid, c);
    this.byWs.set(ws, c);
    if (a.hello) this.setHello(c, a.hello);
    this.nextTid = Math.max(this.nextTid, (a.tid % 65535) + 1);
  }

  /** Takes a hello with the account's stored name in place of the one the client sent. */
  setHello(c, msg) {
    msg[2] = c.name;
    c.hello = msg;
    c.id = String(msg[1] || '').slice(0, 24);
    const s = msg[4];
    if (!c.mv && Array.isArray(s) && [s[1], s[2], s[3]].every((v) => Number.isFinite(v) && Math.abs(v) < BOUND)) c.pos = { x: s[1], y: s[2], z: s[3] };
  }

  hello(c, msg) {
    const first = !c.hello, claim = msg[2];
    this.setHello(c, msg);
    this.keep(c);
    if (first) {
      this.reviewSoon = true;
      this.schedule();
      this.queueRoster(c, true);
      this.parties.seen(c);
    } else this.fanout(c, JSON.stringify([c.tid, msg]));
    if (claim !== c.name) this.rename(c);
  }

  keep(c) {
    try { c.ws.serializeAttachment({ tid: c.tid, account: c.account, code: c.code, name: c.name, room: this.room, at: c.at, hello: c.hello, open: c.open, mute: c.mute }); } catch {}
  }

  /**
   * A hello naming someone else than the stored name may follow a rename (PUT /api/profile), so the stored name is
   * read again, one read at a time per player; peers only ever see the stored one.
   */
  async rename(c) {
    if (c.naming) return void (c.nameAgain = true);
    c.naming = true;
    try {
      do {
        c.nameAgain = false;
        const name = cleanName(await this.env.DB.prepare('SELECT name FROM accounts WHERE id = ?').bind(c.account).first('name')) || '';
        if (name === c.name || this.conns.get(c.tid) !== c) continue;
        c.name = name;
        c.hello = [...c.hello];
        c.hello[2] = name;
        this.keep(c);
        this.fanout(c, JSON.stringify([c.tid, c.hello]));
      } while (c.nameAgain);
    } catch (err) {
      console.error('region rename', err);
    } finally {
      c.naming = false;
    }
  }

  /** A hello wearing cosmetics: its fit is rewritten from the account's closet first, so peers see the real wear and seed. */
  async fitHello(c, msg, seq) {
    const fit = await closetFit(this.env, c.account, msg[3].fit).catch(() => ({}));
    if (c.helloSeq !== seq || this.conns.get(c.tid) !== c) return;
    const look = { ...msg[3] };
    if (Object.keys(fit).length) look.fit = fit;
    else delete look.fit;
    msg[3] = look;
    this.hello(c, msg);
  }

  send(c, data) {
    try { c.ws.send(data); } catch {}
  }

  text(c, m) {
    this.send(c, JSON.stringify(m));
  }

  take(c) {
    const now = Date.now();
    c.tokens = Math.min(BURST, c.tokens + ((now - c.filled) / 1000) * RATE);
    c.filled = now;
    if (c.tokens < 1) return false;
    c.tokens -= 1;
    return true;
  }

  schedule() {
    if (!this.timer) this.timer = setTimeout(() => this.tick(), RT.tick);
  }

  webSocketMessage(ws, data) {
    const c = this.byWs.get(ws);
    if (!c || !this.take(c)) return;
    if (typeof data !== 'string') return this.state(c, data);
    if (data.length > RT.textMax && (data.length > SFU.sdpMax + 512 || !data.startsWith(SFU_OP))) return;
    let m;
    try { m = JSON.parse(data); } catch { return; }
    if (!Array.isArray(m) || !Array.isArray(m[1])) return;
    const to = Number.isInteger(m[0]) ? m[0] : 0;
    const msg = m[1];
    const kind = msg[0];
    if (kind === 'h') {
      if (to || data.length > HELLO_MAX) return;
      const seq = (c.helloSeq = (c.helloSeq || 0) + 1);
      if (msg[3]?.fit) this.fitHello(c, msg, seq);
      else this.hello(c, msg);
      return;
    }
    if (kind === 'e' && msg[1] === 'everyone') {
      if (!to) msg[2] === 2 ? this.summary(c) : this.everyone(c, !!msg[2]);
      return;
    }
    if (!c.hello) return;
    if (kind === 'e' && msg[1] === 'party') {
      if (!to) this.parties.message(c, msg[2]);
      return;
    }
    const target = to ? this.conns.get(to) : null;
    if (to && !target?.hello) return;
    if (kind === 'q') {
      if (target) this.text(c, ['+', to, target.hello, 0, target.code]);
    } else if (kind === 't') {
      if (!to && Number.isFinite(msg[1]) && Number.isFinite(msg[2]) && draw(c.trips, TRAVEL.burst, TRAVEL.ms, Date.now())) c.travel = { x: msg[1], z: msg[2], at: Date.now() };
    } else if (kind === 'e' && (msg[1] === 'roster' || msg[1] === 'unsent' || msg[1] === 'muted')) {
      return;
    } else if (kind === 'e' && msg[1] === 'chat') {
      if (!to) this.chat(c, msg, Date.now());
    } else if (kind === 'e' && COMBAT.has(msg[1])) {
      if (PAINTBALL_OPEN) this.combat(c, msg[1], msg[2], Date.now());
    } else if (kind === 'a') {
      c.away = msg[1] ? 1 : 0;
      this.fanout(c, JSON.stringify([c.tid, ['a', msg[1] ? 1 : 0]]));
    } else if (kind === 'e') {
      if (target) this.text(target, [c.tid, msg]);
      else if (GLOBAL.has(msg[1])) {
        const out = JSON.stringify([c.tid, msg, [c.id, c.name]]);
        for (const o of this.conns.values()) if (o !== c && o.hello) this.send(o, out);
      } else this.fanout(c, JSON.stringify([c.tid, msg]));
    } else if (kind === 'v') {
      const now = Date.now();
      if (target && c.pos && target.pos && !muted(c, now) && !muted(target, now) && dist2(c.pos, target.pos) < RT.voice * RT.voice) this.text(target, [c.tid, msg]);
    }
  }

  /**
   * A room chat line: dropped when it is not a string, runs over CHAT.max or the account's bucket (shared by its tabs),
   * and dropped with an 'unsent' notice to the sender alone when it carries a slur, or a 'muted' one (with the mute's
   * end, -1 permanent) while the account is muted (server/bans.js). A repeat of one of the account's last lines, and
   * from a new player (CHAT_GUARD.fresh) a line too soon, too long or with a link, is dropped with
   * ['e', 'limit', { why, wait }] to the sender alone. Only the counts are kept, never the text.
   */
  chat(c, msg, now) {
    if (typeof msg[2] !== 'string' || !msg[2] || [...msg[2]].length > CHAT.max) return this.countChat(now, false);
    const text = safeText(msg[2]);
    if (!text) return this.countChat(now, false);
    if (muted(c, now)) {
      this.text(c, [0, ['e', 'muted', c.mute]]);
      return this.countChat(now, false);
    }
    const t = this.talker(c, now);
    if (!draw(t.bucket, CHAT_BURST, CHAT_MS, now)) {
      this.flag(c, 'chat', { burst: CHAT_BURST });
      this.offend(c, 'flood', { where: 'room' });
      return this.countChat(now, false);
    }
    if (hasSlur(text)) {
      this.text(c, [0, ['e', 'unsent']]);
      const logged = chatEvaded(this.env, c, c.account, 'room', text, now);
      if (logged) this.ctx.waitUntil?.(logged);
      else this.offend(c, 'slur', { where: 'room' });
      return this.countChat(now, false);
    }
    const why = this.limit(c, t, text, now);
    if (why) {
      this.text(c, [0, ['e', 'limit', why]]);
      if (why.why === 'dup') this.offend(c, 'dup', { where: 'room' });
      return this.countChat(now, false);
    }
    t.said = [...t.said.filter((s) => now - s.at < DUP.ms), { key: sameKey(text), at: now }].slice(-DUP.lines);
    t.at = now;
    this.countChat(now, true);
    const out = JSON.stringify([c.tid, ['e', 'chat', text], [c.id, c.name, c.code]]);
    for (const o of this.conns.values()) if (o !== c && o.hello) this.send(o, out);
  }

  /** The room chat state of the sender's account, shared by its tabs here: the flood bucket, the last lines and when it last spoke. */
  talker(c, now) {
    const key = c.account || 'tid:' + c.tid;
    let t = this.talk.get(key);
    if (!t) this.talk.set(key, (t = { bucket: { at: now, left: CHAT_BURST }, said: [], at: -Infinity }));
    return t;
  }

  /** Why a line that passed the flood bucket and the slur filter is held back, or null: { why: 'dup' | 'slow' | 'long' | 'link', wait? (ms) }. */
  limit(c, t, text, now) {
    const key = sameKey(text);
    if (key && t.said.some((s) => s.key === key && now - s.at < DUP.ms)) return { why: 'dup' };
    if (now >= c.open) return null;
    if (now - t.at < FRESH_CHAT.slow) return { why: 'slow', wait: Math.ceil(FRESH_CHAT.slow - (now - t.at)) };
    if ([...text].length > FRESH_CHAT.max) return { why: 'long', max: FRESH_CHAT.max };
    if (hasLink(text)) return { why: 'link' };
    return null;
  }

  /** Counts one chat line, sent or dropped, in the current hour, writing the last hour's counts first when it has turned. */
  countChat(now, sent) {
    const hour = Math.floor(now / HOUR) * HOUR;
    if (this.chatCount && this.chatCount.hour !== hour) this.flushChat();
    const n = (this.chatCount ||= { hour, sent: 0, dropped: 0 });
    if (sent) n.sent++;
    else n.dropped++;
    this.ctx.storage.put('chatCount', n);
  }

  /** Adds the held chat counts to their room and hour in D1 and forgets them. */
  flushChat() {
    const n = this.chatCount;
    if (!n) return;
    this.chatCount = null;
    this.ctx.storage.delete('chatCount');
    const write = this.env.DB.prepare('INSERT INTO chat_counts (room, hour, sent, dropped) VALUES (?, ?, ?, ?) ON CONFLICT (room, hour) DO UPDATE SET sent = sent + excluded.sent, dropped = dropped + excluded.dropped')
      .bind(this.room || '?', n.hour, n.sent, n.dropped).run().catch((err) => console.error('chat counts', err));
    this.ctx.waitUntil?.(write);
    return write;
  }

  fanout(c, out) {
    for (const tid of c.seenBy) {
      const o = this.conns.get(tid);
      if (o) this.send(o, out);
    }
  }

  state(c, data) {
    const dv = new DataView(data);
    if (dv.byteLength < 2 || dv.getUint8(0) !== 1) return;
    const size = stateSizeAt(dv, 1);
    if (!size || size !== dv.byteLength - 1) return;
    const x = dv.getFloat32(5, true), y = dv.getFloat32(9, true), z = dv.getFloat32(13, true);
    if (![x, y, z].every((v) => Number.isFinite(v) && Math.abs(v) < BOUND)) return;
    if (!this.move(c, x, y, z, dv.getUint8(19), dv.getUint16(22, true), Date.now())) return;
    c.pos = { x, y, z };
    c.pending.push(new Uint8Array(data, 1, size));
    if (c.pending.length > PENDING_MAX) c.pending.shift();
    this.schedule();
  }

  /**
   * Checks one movement state against the last one this connection was allowed (MOVE). The first state after
   * connecting sets the baseline, like the hello does. Returns false when the state must not be relayed.
   */
  move(c, x, y, z, mode, tp, now) {
    const m = c.mv;
    if (!m || !c.pos) {
      c.mv = { at: now, bank: MOVE.span, mode, tp, bad: 0 };
      return true;
    }
    m.bank = Math.min(MOVE.span, m.bank + Math.max(0, now - m.at) / 1000);
    m.at = now;
    const h = Math.hypot(x - c.pos.x, z - c.pos.z), v = Math.abs(y - c.pos.y);
    const top = Math.max(TOP[MODES[m.mode]] ?? TOP.air, TOP[MODES[mode]] ?? TOP.air);
    const need = Math.max(h / (top * MOVE.slack), v / (TERMINAL * MOVE.slack));
    const take = (bank) => {
      Object.assign(m, { bank, mode, tp, bad: 0 });
      return true;
    };
    if (need <= m.bank + MOVE.grace) return take(Math.max(0, m.bank - need));
    const t = c.travel;
    if (tp !== m.tp && t && now - t.at < TRAVEL.within && Math.hypot(x - t.x, z - t.z) < TRAVEL.near) {
      c.travel = null;
      return take(MOVE.span);
    }
    if (tp !== m.tp && draw(c.jumps, JUMPS.burst, JUMPS.ms, now)) return take(MOVE.span);
    if (m.bad && now - m.bad > MOVE.resync && draw(c.jumps, JUMPS.burst, JUMPS.ms, now)) {
      this.flag(c, 'resync', { h: Math.round(h), mode: MODES[mode] });
      return take(MOVE.span);
    }
    m.bad ||= now;
    this.flag(c, tp === m.tp ? (h > top * MOVE.slack * MOVE.span ? 'teleport' : 'speed') : 'jumps', { h: Math.round(h), v: Math.round(v), mode: MODES[mode], top });
    return false;
  }

  /**
   * The paintball events: the region relays only shots, hits and knockouts it can vouch for, marked v: 1. It keeps each
   * player's magazines (shots need rounds, 'reload' refills after the weapon's reload time), whether they are in paintball
   * mode ('pb'), their knockout (a player knocked out acts again after 'spawn' or PAINTBALL.downMax) and spawn shield (no
   * shots fired or taken), and the exit lock: PAINTBALL.exitLock s after a hit between players, leaving is refused and
   * hits still count.
   */
  combat(c, type, d, now) {
    if (!d || typeof d !== 'object' || Array.isArray(d)) return;
    if (type === 'shot') return this.shot(c, d, now);
    if (type === 'hit') return this.hit(c, d, now);
    if (type === 'out') return this.out(c, d, now);
    if (type === 'reload') return this.reload(c, d, now);
    if (type === 'spawn') return this.spawn(c, now);
    if (type === 'pb') return this.mode(c, d, now);
  }

  /** Knocked out and not yet back, or inside the spawn shield: no shots, no hits either way. */
  sidelined(c, now) {
    return (c.down && now - c.down < PAINTBALL.downMax * 1000) || now < c.shield;
  }

  mag(c, w) {
    return (c.mags[w.id] ||= { left: w.mag, ready: 0 });
  }

  shot(c, d, now) {
    const w = WEAPON.get(d.w);
    if (!w || typeof d.id !== 'string' || d.id.length > 48 || c.shots.has(d.id) || !c.pos || this.sidelined(c, now)) return;
    if (!draw((c.fire[w.id] ||= { at: now, left: SHOTS.burst }), SHOTS.burst, w.rate * SHOTS.pace * 1000, now)) return this.flag(c, 'fire', { w: w.id });
    if (w.mode !== 'melee') {
      const m = this.mag(c, w);
      if (now < m.ready || m.left <= 0) return this.flag(c, 'ammo', { w: w.id, left: m.left });
      m.left--;
    }
    const k = Number.isFinite(d.k) ? Math.max(0, Math.min(1, d.k)) : 1;
    c.shots.set(d.id, { w, k, at: now, pos: { ...c.pos }, hit: new Set() });
    if (c.shots.size > SHOTS.keep) c.shots.delete(c.shots.keys().next().value);
    this.fanout(c, JSON.stringify([c.tid, ['e', 'shot', { ...d, from: c.id, v: 1 }]]));
  }

  reload(c, d, now) {
    const w = WEAPON.get(d.w);
    if (!w || w.mode === 'melee') return;
    const m = this.mag(c, w);
    if (m.left >= w.mag || now < m.ready) return;
    m.left = w.mag;
    m.ready = now + w.reload * RELOAD_SLACK * 1000;
  }

  hit(c, d, now) {
    const t = this.byId(d.target);
    const [id, n = '0'] = String(d.shot ?? '').split('/');
    const s = c.shots.get(id), pellet = Number(n);
    if (t && (this.sidelined(c, now) || this.sidelined(t, now))) return;
    let why = '';
    if (!t || t === c || !t.pos) why = 'target';
    else if (!s) why = 'shot';
    else if (!(Number.isInteger(pellet) && pellet >= 0 && pellet < (s.w.pellets || 1)) || s.hit.has(t.tid + '/' + pellet)) why = 'pellet';
    else if (now - s.at > SHOTS.ttl) why = 'late';
    else if (!c.view.has(t.tid)) why = 'view';
    else if (Math.min(dist2(s.pos, t.pos), dist2(c.pos, t.pos)) > (s.w.range + (s.w.mode === 'melee' ? MELEE_REACH : SHOTS.reach)) ** 2) why = 'range';
    else if (!Number.isFinite(d.damage) || d.damage <= 0) why = 'damage';
    if (why) return this.flag(c, 'hit', { why, w: s?.w.id });
    s.hit.add(t.tid + '/' + pellet);
    const damage = Math.min(Math.round(d.damage), damageCap(s.w, s.k));
    const counts = t.pb === 1 || now < t.lock;
    c.lock = now + PAINTBALL.exitLock * 1000;
    if (counts) t.lock = now + PAINTBALL.exitLock * 1000;
    const vec = (p) => (Array.isArray(p) && p.length === 3 && p.every(Number.isFinite) ? p : null);
    const out = { from: c.id, target: t.id, shot: String(d.shot).slice(0, 52), point: vec(d.point), dir: vec(d.dir), color: typeof d.color === 'string' ? d.color.slice(0, 16) : null, damage, v: 1 };
    if (Array.isArray(d.b) && d.b.length <= 12 && d.b.every(Number.isFinite)) out.b = d.b;
    this.vouch(c, t, [c.tid, ['e', 'hit', out]]);
    if (!counts) return;
    const hp = this.health(t, now);
    hp.left -= damage;
    hp.at = now;
    hp.by.set(c.tid, now);
    if (hp.left <= 0) this.knock(t, c, now);
  }

  /**
   * A player says they were knocked out by `d.by`. The region knocks players out itself when its own count of the hits
   * reaches zero (knock), so this only stands for a knockout it already made; anything else is refused.
   */
  out(c, d, now) {
    const s = this.byId(d.by);
    if (c.down && now - c.down < OUT_MS) return;
    const hp = c.hp && this.health(c, now);
    if (!s || s === c || !hp || hp.left > 0 || !(now - (hp.by.get(s.tid) ?? -Infinity) < OUT_MS)) return this.flag(c, 'out', { by: !!s });
    this.knock(c, s, now);
  }

  /** Knocks `c` out by `s`: tells everyone who sees `c`, `s` and `c` itself, announces it and pays the bounty. */
  knock(c, s, now) {
    c.hp = null;
    c.down = now;
    const ev = ['e', 'out', { from: c.id, by: s.id, name: c.name, v: 1 }];
    this.vouch(c, s, [c.tid, ev]);
    this.text(c, [0, ev]);
    this.announce({ kind: 'ko', account: s.account, name: s.name, whoAccount: c.account, who: c.name });
    const key = s.account + '>' + c.account;
    if (!s.account || !c.account || s.account === c.account || now - (this.paid.get(key) ?? -Infinity) < PAINTBALL.bountyEvery * 1000) return;
    this.paid.set(key, now);
    if (this.paid.size > 512) for (const [k, at] of this.paid) if (now - at >= PAINTBALL.bountyEvery * 1000) this.paid.delete(k);
    const paying = grant(this.env, s.account, 'pvp', PAINTBALL.bounty.player, now)
      .then((cents) => { if (cents && this.conns.get(s.tid) === s) this.text(s, [c.tid, ['e', 'paid', { c: cents, v: 1 }]]); })
      .catch((err) => console.error('rt bounty', err));
    this.ctx.waitUntil?.(paying);
  }

  /** Back from a knockout: the spawn shield starts, full magazines, full health; everyone who sees the player is told. */
  spawn(c, now) {
    if (!c.down && now - c.spawnAt < SPAWN_MS) return;
    c.down = 0;
    c.spawnAt = now;
    c.shield = now + PAINTBALL.shield * 1000;
    c.mags = {};
    c.hp = null;
    this.fanout(c, JSON.stringify([c.tid, ['e', 'spawn', { from: c.id, ms: PAINTBALL.shield * 1000, v: 1 }]]));
  }

  /** Paintball mode on or off. Leaving inside the exit lock is refused: the player hears back how long is left. */
  mode(c, d, now) {
    if (d.on) c.pb = 1;
    else if (now >= c.lock) c.pb = 0;
    this.text(c, [0, ['e', 'pb', { on: c.pb, lock: Math.max(0, c.lock - now), v: 1 }]]);
  }

  /** A player's health as the region counts it from vouched hits, with the game's regeneration (PAINTBALL). */
  health(c, now) {
    const hp = (c.hp ||= { left: PAINTBALL.health, at: now, by: new Map() });
    hp.left = Math.min(PAINTBALL.health, hp.left + PAINTBALL.regen * Math.max(0, (now - hp.at) / 1000 - PAINTBALL.regenAfter));
    if (hp.left >= PAINTBALL.health) hp.by.clear();
    hp.at = Math.max(hp.at, now - PAINTBALL.regenAfter * 1000);
    return hp;
  }

  /** Sends a vouched event to everyone who sees `c` and to `also`. */
  vouch(c, also, m) {
    const out = JSON.stringify(m);
    this.fanout(c, out);
    if (!c.seenBy.has(also.tid)) this.send(also, out);
  }

  byId(id) {
    if (typeof id !== 'string' || !id) return null;
    for (const o of this.conns.values()) if (o.hello && o.id === id) return o;
    return null;
  }

  /** Puts a chat offence on the sender's account for the autoban ladder (server/autoban.js), after this message. */
  offend(c, kind, detail) {
    if (c.account) this.ctx.waitUntil?.(offend(this.env, c.account, kind, { detail }));
  }

  /** Counts a refused message and logs it to anomalies at most once per FLAG_MS per connection and kind. Never kicks. */
  flag(c, kind, detail) {
    const f = (c.flags[kind] ||= { n: 0, at: -Infinity });
    f.n++;
    const now = Date.now();
    if (now - f.at < FLAG_MS || !c.account) return;
    f.at = now;
    const n = f.n;
    f.n = 0;
    this.ctx.waitUntil?.(logAnomaly(this.env, c.account, { kind: 'rt_' + kind, detail: { ...detail, n } }, now));
  }

  /** Queues a join (or a delayed leave) for the next roster batch; a second tab of the same player is not announced. */
  queueRoster(c, join) {
    const key = c.account || c.id;
    if (!key) return;
    for (const o of this.conns.values()) if (o !== c && o.hello && (o.account || o.id) === key) return;
    if (join) {
      if (!this.gone.delete(key)) this.joins.push({ tid: c.tid, who: [c.name, c.code] });
    } else {
      const i = this.joins.findIndex((j) => j.tid === c.tid);
      if (i >= 0) this.joins.splice(i, 1);
      else this.gone.set(key, { at: Date.now(), who: [c.name, c.code] });
    }
    this.newsSoon();
  }

  newsSoon() {
    if (!this.newsTimer) this.newsTimer = setTimeout(() => this.flush(), NEWS.every);
  }

  /**
   * The one entry point for room news (server/news.js): an RPC method, so only server code holding this Region's stub
   * can call it. { kind: 'fish', account, id, shiny, kg, amb }, { kind: 'casino', account | name, game, net }, { kind: 'loss', account | name, game, net } or
   * { kind: 'ko', account | name, whoAccount | who } or { kind: 'flip', account, whoAccount, net } (a coin flip duel won
   * from whoAccount) or { kind: 'race', account | name, route, ms, n } (a race won against n - 1 others), announced only while the player is connected here, and
   * { kind: 'frenzy', id, start } for a scheduled frenzy (alarm()), sent to everyone at once, and so is
   * { kind: 'fabled', account, id, zone, st, anon } (server/news.js fabledEvent), with the player's name and, unless anon, the creature's id.
   */
  announce(e) {
    if (!e || typeof e !== 'object') return;
    if (e.kind === 'fabled') {
      const c = this.player(e.account, e.name);
      if (!c || FISH[e.id]?.tier !== 5 || !ZONES[e.zone] || !FABLED_ST.has(e.st)) return;
      const out = JSON.stringify([0, ['e', 'feed', [{ k: 'fabled', ...(e.anon && e.st === 'lost' ? {} : { id: e.id }), zone: e.zone, st: e.st, name: c.name, code: c.code }]]]);
      for (const o of this.conns.values()) if (o.hello) this.send(o, out);
      return;
    }
    if (e.kind === 'frenzy') {
      const f = Number.isSafeInteger(e.start) ? starting(e.start - 1, e.start).find((x) => x.id === e.id) : null;
      if (!f) return;
      const out = JSON.stringify([0, ['e', 'feed', [{ k: 'frenzy', id: f.item.id, zone: f.zone }]]]);
      for (const o of this.conns.values()) if (o.hello) this.send(o, out);
      return;
    }
    const c = this.player(e.account, e.name);
    if (!c) return;
    let item = null;
    if (e.kind === 'fish' && FISH[e.id]?.tier >= 1) item = { k: 'fish', id: e.id, shiny: !!e.shiny, ...(e.kg > 0 && e.kg < 1000 ? { kg: Math.round(e.kg * 100) / 100 } : {}), ...(e.amb && FISH[e.id].tier === 4 ? { amb: 1 } : {}) };
    else if (e.kind === 'casino' && GAME_NAMES.has(e.game) && Number.isSafeInteger(e.net) && e.net > ROOM_NEWS.minWin) item = { k: 'win', game: e.game, c: e.net };
    else if (e.kind === 'loss' && GAME_NAMES.has(e.game) && Number.isSafeInteger(e.net) && e.net < -ROOM_NEWS.minLoss) item = { k: 'loss', game: e.game, c: -e.net };
    else if (e.kind === 'ko' && PAINTBALL_OPEN) {
      const t = this.player(e.whoAccount, e.who);
      if (t && t !== c) item = { k: 'ko', who: t.name, wc: t.code };
    } else if (e.kind === 'race' && COURSES.some((t) => t.id === e.route) && Number.isSafeInteger(e.ms) && e.ms > 0 && Number.isSafeInteger(e.n) && e.n >= 2) {
      item = { k: 'race', r: e.route, ms: e.ms, n: e.n };
    } else if (e.kind === 'flip' && Number.isSafeInteger(e.net) && e.net > ROOM_NEWS.minWin) {
      const t = e.whoAccount ? this.player(e.whoAccount) : null;
      item = { k: 'flip', who: t?.name ?? null, wc: t?.code ?? null, c: e.net };
    }
    if (item) this.post(c, item);
  }

  /** Sets the alarm for the next frenzy start while anyone is connected; an empty region lets it lapse. */
  async armFrenzy() {
    if (!this.conns.size) return;
    const now = Date.now();
    const at = starting(now, now + FRENZY_AHEAD)[0]?.start ?? now + FRENZY_AHEAD;
    const cur = await this.ctx.storage.getAlarm();
    if (cur == null || cur > at) await this.ctx.storage.setAlarm(at);
  }

  async alarm() {
    const now = Date.now();
    const last = Math.max((await this.ctx.storage.get('frenzyAt')) ?? 0, now - FRENZY_LATE);
    const due = starting(last, now);
    if (due.length) await this.ctx.storage.put('frenzyAt', due.at(-1).start);
    for (const f of due) this.announce({ kind: 'frenzy', id: f.id, start: f.start });
    if (this.chatCount && this.chatCount.hour !== Math.floor(now / HOUR) * HOUR) await this.flushChat();
    await this.armFrenzy();
  }

  /**
   * Where the region last placed an account's player, newest tab first: { x, z, mode, at }, or null while it has no
   * position for them. An RPC method for POST /api/econ (server/econ.js), which checks casts against it.
   */
  where(account) {
    let best = null;
    for (const o of this.conns.values()) if (account && o.account === account && o.pos && o.mv && (!best || o.mv.at > best.mv.at)) best = o;
    return best ? { x: best.pos.x, z: best.pos.z, mode: MODES[best.mv.mode] ?? null, at: best.mv.at } : null;
  }

  /** A connected player by account, or by name when no account is given. */
  player(account, name) {
    for (const o of this.conns.values()) if (o.hello && (account ? o.account === account : typeof name === 'string' && name && o.name === name)) return o;
    return null;
  }

  /** Queues a feed line about c, within c's rate limit; a better line of the same kind replaces one already queued. */
  post(c, item) {
    const now = Date.now();
    const same = this.feed.find((f) => f.tid === c.tid && f.item.k === item.k);
    if (same) {
      if (rank(item) > rank(same.item)) same.item = { ...same.item, ...item };
      return;
    }
    if (this.feed.length >= FEED.batch || !draw((c.feedBucket ||= { at: now, left: FEED.burst }), FEED.burst, FEED.ms, now)) return;
    this.feed.push({ tid: c.tid, item: { ...item, name: c.name, code: c.code } });
    this.newsSoon();
  }

  /** Sends one roster event with the queued joins and the leaves whose rejoin window has passed, and one feed event. */
  flush() {
    this.newsTimer = null;
    const now = Date.now();
    const left = [];
    for (const [key, g] of this.gone) {
      if (now - g.at < NEWS.rejoin) continue;
      this.gone.delete(key);
      left.push(g.who);
    }
    const joins = this.joins;
    this.joins = [];
    if (joins.length || left.length) {
      const side = (list) => (list.length ? { n: list.length, names: list.slice(0, NEWS.names) } : null);
      const out = JSON.stringify([0, ['e', 'roster', { join: side(joins.map((j) => j.who)), leave: side(left) }]]);
      const fresh = new Set(joins.map((j) => j.tid));
      for (const o of this.conns.values()) if (o.hello && !fresh.has(o.tid)) this.send(o, out);
    }
    if (this.feed.length) {
      const out = JSON.stringify([0, ['e', 'feed', this.feed.map((f) => f.item)]]);
      this.feed = [];
      for (const o of this.conns.values()) if (o.hello) this.send(o, out);
    }
    if (this.gone.size) this.newsSoon();
  }

  /** Where a player is for the room's player list: position on the RT.census grid (null before any) and flags (1 busy, 2 away). */
  spot(c) {
    const g = RT.census.grid, at = (v) => (c.pos ? Math.round(v / g) * g : null);
    return { x: at(c.pos?.x), z: at(c.pos?.z), f: (BUSY.has(MODES[c.mv?.mode]) ? 1 : 0) | (c.away ? 2 : 0), hello: c.hello };
  }

  /** Subscribes (or unsubscribes) a connection to the room's player list: a full list now, then deltas from census(). */
  everyone(c, on) {
    c.listing = on;
    if (!on || !draw(c.asks, RT.census.asks, RT.census.asksMs, Date.now())) return;
    const add = [];
    for (const o of this.conns.values()) if (o !== c && o.hello) add.push(this.row(o, this.spot(o)));
    this.text(c, [0, ['e', 'everyone', { all: 1, add }]]);
    if (this.census) return;
    this.census = new Map();
    for (const o of this.conns.values()) if (o.hello) this.census.set(o.tid, this.spot(o));
    setTimeout(() => this.recount(), RT.census.every);
  }

  /** Answers a summary of the room's player list: how many others are in it and up to three of their names. */
  summary(c) {
    const now = Date.now();
    if (now - (c.sumAt || 0) < RT.census.sumMin) return;
    c.sumAt = now;
    let n = 0;
    const names = [];
    for (const o of this.conns.values()) {
      if (o === c || !o.hello) continue;
      n++;
      if (names.length < 3) names.push(cleanName(o.name) || '');
    }
    this.text(c, [0, ['e', 'everyone', { sum: [n, names] }]]);
  }

  row(c, s) {
    return [c.tid, cleanName(c.name) || '', c.code, faceLook(cleanLook(c.hello[3])), s.x, s.z, s.f];
  }

  /** Sends the subscribers what changed in the room's player list since the last count, then counts again later while anyone listens. */
  recount() {
    const subs = [...this.conns.values()].filter((o) => o.listing);
    if (!subs.length) {
      this.census = null;
      return;
    }
    const next = new Map(), add = [], move = [], gone = [];
    for (const o of this.conns.values()) {
      if (!o.hello) continue;
      const s = this.spot(o), was = this.census.get(o.tid);
      next.set(o.tid, s);
      if (!was || was.hello !== s.hello) add.push(this.row(o, s));
      else if (was.x !== s.x || was.z !== s.z || was.f !== s.f) move.push([o.tid, s.x, s.z, s.f]);
    }
    for (const tid of this.census.keys()) if (!next.has(tid)) gone.push(tid);
    this.census = next;
    const delta = (tid) => {
      const d = {}, a = add.filter((r) => r[0] !== tid), m = move.filter((r) => r[0] !== tid);
      if (a.length) d.add = a;
      if (m.length) d.move = m;
      if (gone.length) d.gone = gone;
      return Object.keys(d).length ? JSON.stringify([0, ['e', 'everyone', d]]) : null;
    };
    const all = delta(0);
    for (const o of subs) {
      const out = add.some((r) => r[0] === o.tid) || move.some((r) => r[0] === o.tid) ? delta(o.tid) : all;
      if (out) this.send(o, out);
    }
    setTimeout(() => this.recount(), RT.census.every);
  }

  review() {
    const count = [...this.conns.values()].filter((c) => c.hello).length;
    if (count !== this.population) {
      this.population = count;
      const out = JSON.stringify(['n', count]);
      for (const c of this.conns.values()) if (c.hello) this.send(c, out);
    }
    const enter = RT.view * RT.view, leave = RT.viewLeave * RT.viewLeave, now = Date.now();
    const placed = [...this.conns.values()].filter((c) => c.hello && c.pos);
    for (const a of this.conns.values()) {
      if (!a.hello) continue;
      let near = [];
      if (a.pos) {
        for (const b of placed) {
          if (b === a) continue;
          const d = dist2(a.pos, b.pos);
          if (d < (a.view.has(b.tid) ? leave : enter)) near.push([d, b]);
        }
        if (near.length > RT.viewMax) near = near.sort((p, q) => p[0] - q[0]).slice(0, RT.viewMax);
      }
      const next = new Set(near.map((p) => p[1].tid));
      for (const tid of a.view) {
        if (next.has(tid)) continue;
        this.text(a, ['-', tid, 0]);
        this.conns.get(tid)?.seenBy.delete(a.tid);
      }
      for (const [, b] of near) {
        if (a.view.has(b.tid)) continue;
        this.text(a, ['+', b.tid, b.hello, now - b.at < FRESH_MS ? 1 : 0, b.code]);
        b.seenBy.add(a.tid);
      }
      a.view = next;
    }
  }

  tick() {
    this.timer = null;
    let busy = false;
    if (this.reviewSoon || ++this.ticks % REVIEW_EVERY === 0) {
      this.reviewSoon = false;
      this.review();
    }
    const parts = new Map();
    for (const c of this.conns.values()) {
      if (!c.pending.length) continue;
      let n = 0;
      for (const s of c.pending) n += 2 + s.byteLength;
      const out = new Uint8Array(n);
      const dv = new DataView(out.buffer);
      let o = 0;
      for (const s of c.pending) {
        dv.setUint16(o, c.tid, true);
        out.set(s, o + 2);
        o += 2 + s.byteLength;
      }
      parts.set(c.tid, out);
      c.pending = [];
    }
    if (parts.size) {
      busy = true;
      for (const r of this.conns.values()) {
        let n = 1;
        const mine = [];
        for (const tid of r.view) {
          const p = parts.get(tid);
          if (p) { mine.push(p); n += p.byteLength; }
        }
        if (!mine.length) continue;
        const out = new Uint8Array(n);
        out[0] = 1;
        let o = 1;
        for (const p of mine) { out.set(p, o); o += p.byteLength; }
        this.send(r, out);
      }
    }
    if (busy || this.ticks % REVIEW_EVERY) this.schedule();
  }

  /**
   * RPC from the Worker (server/bans.js): closes the banned account's sockets here with BAN.kick and, with a notice
   * ({ name, n }: the player's name and a line in net/banlines.js), tells everyone in the room as a system line.
   */
  ban(account, notice) {
    for (const c of [...this.conns.values()]) {
      if (c.account !== account) continue;
      try { c.ws.close(BAN.kick, 'banned'); } catch {}
      this.drop(c.ws);
    }
    if (!notice || !Number.isInteger(notice.n)) return;
    const out = JSON.stringify([0, ['e', 'feed', [{ k: 'ban', name: cleanName(notice.name) || 'A student', n: notice.n }]]]);
    for (const o of this.conns.values()) if (o.hello) this.send(o, out);
  }

  /**
   * RPC from the Worker (server/bans.js): mutes (until ms, -1 permanent) or unmutes (0) the account's room chat, party
   * chat and voice here. A mute also hangs up its proximity voice ({ x: 1 } to everyone else, who drop the call) and
   * takes its seat in the party call.
   */
  mute(account, until) {
    for (const c of this.conns.values()) {
      if (c.account !== account) continue;
      c.mute = until;
      try { c.ws.serializeAttachment({ ...c.ws.deserializeAttachment(), mute: until }); } catch {}
      if (!until) continue;
      const bye = JSON.stringify([c.tid, ['v', { x: 1 }]]);
      for (const o of this.conns.values()) if (o !== c && o.hello) this.send(o, bye);
      this.parties.unseat(c);
    }
  }

  drop(ws) {
    const c = this.byWs.get(ws);
    if (!c || this.conns.get(c.tid) !== c) return;
    this.conns.delete(c.tid);
    const key = c.account || 'tid:' + c.tid;
    if (![...this.conns.values()].some((o) => (o.account || 'tid:' + o.tid) === key)) this.talk.delete(key);
    const out = JSON.stringify(['-', c.tid, 1]);
    for (const tid of c.seenBy) {
      const o = this.conns.get(tid);
      if (!o) continue;
      o.view.delete(c.tid);
      this.send(o, out);
    }
    for (const tid of c.view) this.conns.get(tid)?.seenBy.delete(c.tid);
    if (c.hello) this.queueRoster(c, false);
    this.parties.drop(c);
    if (!this.conns.size) this.flushChat();
    this.schedule();
  }

  webSocketClose(ws, code) {
    this.drop(ws);
    try { ws.close(code === 1005 || code === 1006 ? 1000 : code, 'bye'); } catch {}
  }

  webSocketError(ws) {
    this.drop(ws);
  }
}

/** How notable a feed line is, so a batch keeps a player's best catch or win. */
const rank = (it) => (it.k === 'win' || it.k === 'flip' || it.k === 'loss' ? it.c : it.k === 'fish' ? (FISH[it.id]?.tier ?? 0) * 2 + (it.shiny ? 1 : 0) : 0);

/** Whether c's account is muted (server/bans.js) at now. */
const muted = (c, now) => c.mute === -1 || c.mute > now;

/** Draws one token from a bucket of `burst` refilling one per `ms`. */
function draw(b, burst, ms, now) {
  b.left = Math.min(burst, b.left + (now - b.at) / ms);
  b.at = now;
  if (b.left < 1) return false;
  b.left -= 1;
  return true;
}

function dist2(a, b) {
  const dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z;
  return dx * dx + dy * dy + dz * dz;
}
