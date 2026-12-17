import { DurableObject } from 'cloudflare:workers';
import { RT, CHAT, CHAT_GUARD, BAN, MODES, NEWS as ROOM_NEWS, stateSizeAt, safeText, cleanName, cleanLook, faceLook, cleanRoom, cleanMentions, SFU, HOME_ROOM, COMMUNITY, SHOUT, staffRank, staffCan } from '../src/net/protocol.js';
import { hasLink, hasSlur, replaced, maskProfanity, sameKey, repeatKey, nearSame } from '../src/net/chatfilter.js';
import { sillyLine } from '../src/net/silly.js';
import { BALLFIGHT_OPEN } from '../src/core/flags.js';
import { GAIT, SLIDE, BIKE, BOOST, TERMINAL, WALLRUN } from '../src/player/movedata.js';
import { PERK_TOP } from '../src/player/outfitdata.js';
import { TOP_SPEED } from '../src/world/vehicledata.js';
import { WALL, pastWall, outSince, mayReturn, atReturn } from '../src/world/bounddata.js';
import { logAnomaly, closetFit } from './save.js';
import { BY_ID as FISH } from '../src/activities/fishing/fishloot.js';
import { BY_ID as FUNGI, RARITY } from '../src/activities/foraging/fungiloot.js';
import { COURSES } from '../src/activities/races/coursedata.js';
import { starting } from '../src/activities/fishing/frenzy.js';
import { skyStarting } from '../src/core/gametime.js';
import { SKY } from '../src/core/skydata.js';
import { ZONES } from '../src/activities/fishing/fishzones.js';
import { BOAT_FISH } from '../src/activities/fishing/offshore.js';
import { ZONES as FIGHT_ZONES } from '../src/activities/ballfight/fightzones.js';
import { Parties } from './party.js';
import { SharedRoom } from './sharedroom.js';
import { Fights } from './fight.js';
import { Hulls, BACK } from './hulls.js';
import { Cars } from './cars.js';
import { Crafts, BACK as CRAFT_BACK, CRAFT_TOP } from './crafts.js';
import { HubZones } from './hubzone.js';
import { offend } from './autoban.js';
import { chatOffence } from './offences.js';
import { staffChatAlert } from './alerts.js';
import { ChatLog, verdictOf } from './chatlog.js';
import { ChatMirror } from './chatmirror.js';
import { presence } from './social.js';
import { activeBan } from './session.js';
import { generatedName } from '../src/net/autoname.js';
import { STANDING, markPlay, playSpent, levelsOf } from './standing.js';
import { serverMilestone } from './funnel.js';
import { shouted } from './news.js';

const GLOBAL = new Set(RT.global);
const SCOPES = new Set(CHAT.scopes);
const LOCAL2 = CHAT.local * CHAT.local;
/** How long a sender's block list is trusted before it is read again (a block or unblock drops it at once). */
const BLOCKS_MS = 60000;
const FABLED_ST = new Set(['on', 'won', 'lost']);
const HELLO_MAX = 1500;
/** A party SFU message (an offer or answer) may pass RT.textMax, up to SFU.sdpMax. */
const SFU_OP = '[0,["e","party",["sfu",';
/** The WebRTC description a talker opens a proximity voice link with (net/relay.js); a listener only answers. */
const VOICE_OFFER = 'offer';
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
export const TOP = { idle: FOOT, stance: FOOT, walk: FOOT, climb: FOOT, swim: Math.max(GAIT.fun.stroke, GAIT.normal.stroke), ride: BIKE.sprint * BIKE.boost * BIKE.downhill, sit: TOP_SPEED, drive: TOP_SPEED, study: FOOT, wallrun: WALLRUN.cap + WALLRUN.boost };
TOP.air = Math.max(BOOST.zero, ...Object.values(TOP));
/**
 * Movement checks: each connection holds a budget of seconds (mv.bank) that fills with the region's clock, up to SPAN,
 * and a state spends the time its distance takes at SLACK times its mode's top speed (TERMINAL vertically). The budget
 * may run GRACE seconds into debt for network jitter, and elapsed time pays the debt back before anything else, so a
 * sustained run holds to SLACK times the cap however often states arrive, and a burst after a stall has the stall's
 * time (up to SPAN + GRACE) to spend. A state the budget can't cover is not relayed and leaves the player where the
 * region had them; it is flagged (Region.flag), never kicked. A longer jump needs the teleport counter to move and
 * either an announced travel (['t', x, z], landing within TRAVEL.near metres in TRAVEL.ms) or a teleport token; both
 * refill the budget. After RESYNC ms of refused states a teleport token takes the player's new position as is.
 */
export const MOVE = { slack: 1.5, span: 2, grace: 0.25, resync: 3000 };
const JUMPS = { burst: 3, ms: 15000 };
const TRAVEL = { burst: 4, ms: 8000, near: 30, within: 15000 };
/** Accepted announced travels kept per connection (Region.fixes), newest last. */
const HOPS = 8;
const FLAG_MS = 30000;
const COMBAT = new Set(RT.combat);
/**
 * Join announcements ('roster' events to the whole region): batched and sent at most once per NEWS.every ms, naming up
 * to NEWS.names players per side. Leaves are never announced, but an announced player who comes back within NEWS.rejoin
 * ms isn't announced again, so reloads and reconnects stay quiet. A join is announced only once the player is in play
 * (hello msg[7], set when the game starts, not while it loads). A first-ever entry
 * (server/funnel.js firstEntry) is also named on the batch's `first` side, at most NEWS.firsts batches a room per
 * NEWS.firstMs; past that, a plain join.
 */
const NEWS = { every: 2000, rejoin: 30000, names: 24, firsts: 2, firstMs: 60000 };
/** Feed lines (catches, wins, tags): FEED.burst per player, then one per FEED.ms; one per player and kind in a batch, at most FEED.batch a batch. */
const FEED = { burst: 3, ms: 20000, batch: 6 };
const GAME_NAMES = new Set(Object.values(ROOM_NEWS.games));
/**
 * Frenzy news: the region's alarm wakes at each frenzy start (frenzy.js) while anyone is connected and announces the
 * frenzies that started since the one stored as `frenzyAt`, up to FRENZY_LATE ms ago, so each goes out once per room.
 * Rare sky events (core/gametime.js skyStarting, starting on whole minutes) go out the same way from `skyAt` on the minute alarm.
 */
const FRENZY_LATE = 60000;
const FRENZY_AHEAD = 7200000;
/** Chat counts (no text) go to D1's chat_counts one row per room and hour, written when the hour turns, the room empties or the alarm runs. */
const HOUR = 3600000;
/**
 * Concurrency (server/digest.js): while anyone is connected the alarm wakes every MINUTE and samples the players online
 * (distinct accounts that said hello). The hour's samples, its room visits (those that had another player in sight) and
 * parties formed are kept in storage as `conc` and go to D1's concurrency one row per room and hour, written like chat counts.
 */
const MINUTE = 60000;
/** Room chat: CHAT.burst lines, then CHAT.rate a second, with CHAT.slack for jitter; a line over CHAT.max is dropped. */
const CHAT_BURST = CHAT.burst + 1;
const CHAT_MS = 1000 / (CHAT.rate * CHAT.slack);
const { fresh: FRESH_CHAT, dup: DUP, repeat: REPEAT } = CHAT_GUARD;
/** Movement modes that mark a player busy in the room's player list. */
const BUSY = new Set(['ride', 'sit', 'drive', 'study']);

// One region of the world: every player in it holds a WebSocket here (hibernation API). Movement arrives as
// binary states and goes out once per tick to the players who can see the sender (interest management);
// events go to the players who can see the sender, to one target, or to the whole region (chat).
export class Region extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    /** The time movement checks and their flags run on, in ms; tests replace it to step time by hand. */
    this.clock = () => Date.now();
    this.conns = new Map();
    this.byWs = new WeakMap();
    this.nextTid = 1;
    this.timer = null;
    this.ticks = 0;
    this.reviewSoon = false;
    this.population = 0;
    this.joins = [];
    this.gone = new Map();
    this.feed = [];
    this.newsTimer = null;
    this.census = null;
    this.room = '';
    this.chatCount = null;
    this.conc = null;
    this.talk = new Map();
    this.blocks = new Map();
    this.chatLog = new ChatLog(env, ctx);
    this.chatMirror = new ChatMirror(env, ctx);
    this.parties = new Parties(this);
    this.shared = new SharedRoom(this);
    this.fights = new Fights(this);
    this.hulls = new Hulls(this, MOVE);
    this.cars = new Cars(this);
    this.crafts = new Crafts(this, MOVE);
    this.hubs = new HubZones(this, TRAVEL, MOVE);
    this.fightsOpen = BALLFIGHT_OPEN;
    ctx.blockConcurrencyWhile(async () => {
      this.chatCount = (await ctx.storage.get('chatCount')) ?? null;
      this.conc = (await ctx.storage.get('conc')) ?? null;
      this.fights.stats = (await ctx.storage.get('fightStats')) ?? null;
      this.hulls.load(await ctx.storage.get('hulls'));
      this.hulls.loadLeft?.(await ctx.storage.get(BACK.key));
      this.cars.load(await ctx.storage.get('cars'));
      this.crafts.load(await ctx.storage.get('crafts'));
      this.crafts.loadLeft(await ctx.storage.get(CRAFT_BACK.key));
    });
    for (const ws of ctx.getWebSockets()) {
      const a = ws.deserializeAttachment();
      if (a?.tid) this.add(ws, a);
    }
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  async fetch(request) {
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('websocket only', { status: 426 });
    if (this.conns.size >= RT.regionMax) return new Response('region full', { status: 503 });
    const account = request.headers.get('X-Account') || '', visit = request.headers.get('X-Visit') === '1';
    this.shared.on = request.headers.get('X-Visits') === '1';
    const refused = this.shared.admit(account, visit);
    if (refused) return new Response(refused, { status: 403 });
    const [client, server] = Object.values(new WebSocketPair());
    const att = { tid: this.allocTid(), account, code: request.headers.get('X-Code') || '', name: decodeURIComponent(request.headers.get('X-Name') || ''), room: visit ? this.room : cleanRoom(request.headers.get('X-Room')) || '', at: Date.now(), hello: null, open: Number(request.headers.get('X-Chat-Open')) || 0, mute: Number(request.headers.get('X-Mute')) || 0, first: request.headers.get('X-First') === '1' ? 1 : 0, role: staffRank(request.headers.get('X-Role')) >= 0 ? request.headers.get('X-Role') : '', level: cleanLevel(request.headers.get('X-Level')), ...(request.headers.get('X-Hub-Grant') === '1' ? { hubs: 1 } : {}) };
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment(att);
    this.add(server, att);
    this.cars.connect(this.conns.get(att.tid), request.headers.get('X-Garage'));
    this.shared.joined(this.conns.get(att.tid));
    this.hubs.on ||= !!att.hubs;
    const caps = this.hubs.caps(this.shared.caps, att);
    server.send(JSON.stringify(['w', att.tid, ...(caps ? [att.level, caps] : att.level > 0 ? [att.level] : [])]));
    await this.arm();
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
      mv: null, jumps: { at: now, left: JUMPS.burst }, trips: { at: now, left: TRAVEL.burst }, travel: null, bf: null, flags: {},
      mute: a.mute || 0, role: staffRank(a.role) >= 0 ? a.role : '', level: cleanLevel(a.level), first: a.first || 0, announced: a.announced || 0, played: a.played || 0, saw: a.saw || 0, away: 0, listing: false, asks: { at: now, left: RT.census.asks }, heard: a.at || 0, seat: a.seat || null, hubs: a.hubs || 0 };
    if (a.room) this.room = a.room;
    this.conns.set(c.tid, c);
    this.byWs.set(ws, c);
    if (a.hello) this.setHello(c, a.hello);
    if (a.zone) this.hubs.restore(c, a.zone);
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
    if (!c.announced) this.queueRoster(c, true, msg[7] === 1);
    const playing = msg[7] === 1 && !c.played && !!c.account;
    if (playing) c.played = Date.now();
    this.keep(c);
    if (playing) this.ctx.waitUntil?.(markPlay(this.env, [c.account], true).then(() => this.refreshLevels([c.account])));
    if (first) {
      this.reviewSoon = true;
      this.schedule();
      this.parties.seen(c);
      if (this.fightsOpen) this.fights.roster(c);
      this.hulls.greet(c, this.clock());
      this.cars.greet(c, this.clock());
      this.crafts.greet(c, this.clock());
      this.shared.greet(c);
    } else this.fanout(c, JSON.stringify([c.tid, msg]));
    if (claim !== c.name) this.rename(c);
  }

  keep(c) {
    try { c.ws.serializeAttachment({ tid: c.tid, account: c.account, code: c.code, name: c.name, room: this.room, at: c.at, hello: c.hello, open: c.open, mute: c.mute, role: c.role, level: c.level, saw: c.saw, first: c.first, announced: c.announced, played: c.played, ...(c.seat ? { seat: c.seat } : {}), ...(c.zone ? { zone: c.zone } : {}), ...(c.hubs ? { hubs: 1 } : {}) }); } catch {}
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
    if (!c) return;
    c.heard = Date.now();
    if (!this.take(c)) return;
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
      if (target) this.text(c, ['+', to, target.hello, 0, target.code, ...levelTail(target)]);
    } else if (kind === 't') {
      if (!to && Number.isFinite(msg[1]) && Number.isFinite(msg[2]) && draw(c.trips, TRAVEL.burst, TRAVEL.ms, this.clock())) {
        c.travel = { x: msg[1], z: msg[2], at: this.clock() };
        this.hubs.travelled(c, c.travel.at);
      }
    } else if (kind === 'e' && (msg[1] === 'roster' || msg[1] === 'said' || msg[1] === 'muted' || msg[1] === 'hulls' || msg[1] === 'sonar' || msg[1] === 'aboard' || msg[1] === 'home' || msg[1] === 'visitend' || msg[1] === 'cars' || msg[1] === 'cargone' || msg[1] === 'carno' || msg[1] === 'crafts' || msg[1] === 'crew' || msg[1] === 'cabin')) {
      return;
    } else if (kind === 'e' && (msg[1] === 'hub' || msg[1] === 'hubno')) {
      if (!to && msg[1] === 'hub') this.hubs.message(c, msg[2], this.clock());
    } else if (kind === 'e' && (msg[1] === 'craft' || (msg[1] === 'seat' && Array.isArray(msg[2])))) {
      if (!to && !c.zone) this.crafts.message(c, msg[1], msg[2], this.clock());
    } else if (kind === 'e' && msg[1] === 'seat' && c.zone) {
      if (!to) this.hubs.seat(c, msg[2]);
    } else if (kind === 'e' && (msg[1] === 'seat' || msg[1] === 'visit')) {
      if (!to) this.shared.message(c, msg);
    } else if (kind === 'e' && msg[1] === 'chat') {
      if (!to) this.chat(c, msg, Date.now());
    } else if (kind === 'e' && COMBAT.has(msg[1])) {
      if (this.fightsOpen && !c.zone) this.fights.message(c, msg[1], msg[2], Date.now());
    } else if (kind === 'e' && msg[1] === 'back') {
      if (!to) this.edge(c, msg[1]);
    } else if (kind === 'e' && (msg[1] === 'helm' || msg[1] === 'hull')) {
      if (!to && !c.zone) this.hulls.message(c, msg[1], msg[2], this.clock());
    } else if (kind === 'e' && msg[1] === 'car') {
      if (!to && !c.zone) this.cars.message(c, msg[2], this.clock());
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
      if (target && c.pos && target.pos && !muted(c, now) && !muted(target, now) && !this.hubs.apart(c, target) && dist2(c.pos, target.pos) < RT.voice * RT.voice) {
        this.text(target, [c.tid, msg]);
        if (!c.voiced && c.account && msg[1]?.d?.type === VOICE_OFFER) {
          c.voiced = 1;
          this.ctx.waitUntil?.(serverMilestone(this.env, [c.account], 'voice', now));
        }
      }
    }
  }

  /**
   * A room chat line: dropped when it is not a string, runs over CHAT.max or the account's bucket (shared by its tabs),
   * and with a 'muted' notice (with the mute's end, -1 permanent) while the account is muted (server/bans.js). A line
   * with a slur or harassment is an offence (server/offences.js chatOffence) and goes out as a generated line
   * (net/silly.js), to the sender too as ['e', 'said', line]. A repeat of one of the account's last lines, and
   * from a new player (CHAT_GUARD.fresh) a line too soon, too long or with a link, is dropped with
   * ['e', 'limit', { why, wait }] to the sender alone. The counts go to chat_counts (a replaced line counts as dropped), and
   * the line, with its original text and verdict, to the chat log (server/chatlog.js) when it is sent, replaced or
   * dropped for a mute or a flood (a global line once Presence takes it or refuses it with a wait).
   * msg[3] is the line's scope (CHAT.scopes, local when missing): see deliver. A party line from someone in no party is
   * dropped with limit 'party', a global line from a new player with limit 'global'. msg[4] lists the players it
   * @mentions (cleanMentions); a replaced line mentions nobody.
   */
  chat(c, msg, now) {
    if (!staffCan(c.role, 'chatBypass')) return this.chatLine(c, msg, now, false);
    return this.staffNow(c).then((bypass) => this.chatLine(c, msg, now, bypass));
  }

  /**
   * Whether the connection's account holds a role that may bypass chat limits (STAFF.can chatBypass), read from its
   * account row now (the source requireRole reads), so a demotion takes effect on the next line. The role cached from
   * the Worker's header is replaced by what the row says; never throws (a failed read means no bypass).
   */
  async staffNow(c) {
    const role = await this.env.DB.prepare('SELECT role FROM accounts WHERE id = ?').bind(c.account).first('role').catch(() => null);
    c.role = staffRank(role) >= 0 ? role : '';
    try { c.ws.serializeAttachment({ ...c.ws.deserializeAttachment(), role: c.role }); } catch {}
    return staffCan(c.role, 'chatBypass');
  }

  /** The chat line itself. `bypass` (a mod or admin, checked by staffNow): the limits and the harass and solicit replacements are measured but not applied, and a line they would have stopped goes to the log as 'ok:staff'; slurs, length, mutes and the sanitizer still apply to staff. */
  chatLine(c, msg, now, bypass) {
    if (typeof msg[2] !== 'string' || !msg[2] || [...msg[2]].length > CHAT.max) return this.countChat(now, false);
    const text = safeText(msg[2]);
    if (!text) return this.countChat(now, false);
    const scope = SCOPES.has(msg[3]) ? msg[3] : 'local';
    if (muted(c, now)) {
      this.text(c, [0, ['e', 'muted', c.mute]]);
      this.logChat(c, scope, text, 'dropped:muted', null, now);
      return this.countChat(now, false);
    }
    const shut = scope === 'party' ? !this.parties.of.get(c.account) : scope === 'global' && now < c.open && !bypass;
    if (shut) {
      this.text(c, [0, ['e', 'limit', { why: scope }]]);
      return this.countChat(now, false);
    }
    let used = false;
    const t = this.talker(c, now);
    if (!draw(t.bucket, CHAT_BURST, CHAT_MS, now)) {
      if (!bypass) {
        this.flag(c, 'chat', { burst: CHAT_BURST });
        this.offend(c, 'flood', { where: 'room' });
        this.logChat(c, scope, text, 'dropped:flood', null, now);
        return this.countChat(now, false);
      }
      used = true;
    }
    const names = [...this.conns.values()].filter((o) => o !== c && o.hello).map((o) => o.name);
    const slur = bypass && hasSlur(text);
    const caught = bypass ? slur : chatOffence(this.env, c, c.account, 'room', text, names, now);
    if (bypass) used ||= !slur && replaced(text, names);
    if (caught && !bypass) this.ctx.waitUntil?.(caught);
    const why = this.limit(c, t, text, now, scope);
    if (why) {
      if (!bypass) {
        this.text(c, [0, ['e', 'limit', why]]);
        if (why.why === 'dup') this.offend(c, 'dup', { where: 'room' });
        else if (why.why === 'repeat') this.offend(c, 'flood', { where: 'global' });
        return this.countChat(now, false);
      }
      used = true;
    }
    t.said = [...t.said.filter((s) => now - s.at < DUP.ms), { key: sameKey(text), at: now }].slice(-DUP.lines);
    t.at = now;
    this.countChat(now, !caught);
    const line = caught ? (t.silly = sillyLine(t.silly)) : text;
    if (caught) this.text(c, [0, ['e', 'said', line]]);
    let verdict = bypass ? (slur ? 'replaced:slur:staff' : maskProfanity(text) !== text ? 'masked' : used ? 'ok:staff' : 'ok') : verdictOf(text, caught);
    const sent = caught ? line : null;
    if (slur) this.ctx.waitUntil?.(staffChatAlert(this.env, c, text, scope));
    if (scope !== 'global') this.logChat(c, scope, text, verdict, sent, now);
    const out = this.deliver(c, scope, line, this.hubs.ear(c, c.pos && { x: c.pos.x, z: c.pos.z }), caught ? [] : cleanMentions(msg[4], c.code, line), bypass);
    if (scope === 'global') out.then((wait) => this.logChat(c, scope, text, wait ? 'dropped:flood' : verdict, sent, now));
  }

  /**
   * A ball fight call to Global for `zone` (server/fight.js call): refused with why 'global' for a guest who can't post
   * to Global yet, 'muted' while muted and 'banned' with an active ban; else Presence.fightCall builds and posts the line
   * and answers { line } or a refusal ({ why, wait }). A posted line goes to the chat log in Global. Never throws.
   */
  async callGlobal(c, zone, now) {
    if (!c.account || now < c.open) return { why: 'global' };
    if (muted(c, now)) return { why: 'muted' };
    if (await activeBan(this.env, c.account, now).catch(() => null)) return { why: 'banned' };
    const r = await presence(this.env).fightCall({ account: c.account, code: c.code, name: c.name || generatedName(c.account || c.id), room: this.room || 'world', zone }).catch((err) => (console.error('fight call', err), null));
    if (r?.line) this.logChat(c, 'global', r.line, 'ok', null, now);
    return r;
  }

  /** Queues a chat line for the chat log in its channel: this room ('world' without one), 'global' or the sender's party; a Global line that went out also goes to the chat mirror (server/chatmirror.js) as it was read. Never throws. */
  logChat(c, scope, text, verdict, sent, now) {
    const party = scope === 'party' && this.parties.of.get(c.account);
    const room = scope === 'local' ? this.hubs.channel(c, this.shared.channel) : this.shared.channel;
    this.chatLog.add(c, scope === 'global' ? 'global' : scope === 'party' ? party && 'party:' + party.id : room, text, verdict, sent, now);
    if (scope === 'global' && c?.account && !verdict.startsWith('dropped')) this.chatMirror.chat(c, scope, room, sent ?? text);
  }

  /** Whether this room's activity goes to Discord: plain rooms and shared rooms that opt in, never residence units. */
  get mirrored() {
    return this.shared.cfg?.mirror ?? true;
  }

  /**
   * RPC from the Worker (server/social.js postReport): writes the pending chat log lines and answers the channels a
   * report from this account reads, this room and the account's party here when it has one.
   */
  async reportRooms(account) {
    await this.chatLog.flush();
    const party = this.parties.of.get(account);
    return [this.shared.channel, ...this.hubs.channels(this.shared.channel), ...(party ? ['party:' + party.id] : [])];
  }

  /**
   * Sends a chat line that passed every check to its scope only, never to an account that blocks the sender or that
   * the sender blocks: local to the tabs here within CHAT.local metres of `at` (where the sender stood when it was
   * sent; nobody when unknown), party to the other members' tabs as a party say, global to Presence, which fans it out
   * to every room and holds the global bucket (a refusal comes back as limit 'global' with its wait). Resolves with
   * that wait for a global line, else undefined. A recipient whose code is in `mentions` gets its copy flagged (1 after
   * the line, m: 1 on a party say); nobody else learns who was mentioned.
   */
  async deliver(c, scope, line, at, mentions = [], bypass = false) {
    if (scope === 'global') {
      const r = await presence(this.env).global({ account: c.account, code: c.code, name: c.name, level: c.level, text: line, mentions, bypass }).catch((err) => (console.error('global chat', err), null));
      if (r?.wait) this.text(c, [0, ['e', 'limit', { why: 'global', wait: r.wait }]]);
      return r?.wait;
    }
    const blocked = await this.blocked(c.account);
    if (scope === 'party') {
      const p = this.parties.of.get(c.account);
      const out = { t: 'say', from: [c.code, c.name, ...levelTail(c)], text: line };
      for (const m of p?.members || []) if (!blocked.has(m.account)) this.parties.tell(m.account, mentions.includes(m.code) ? { ...out, m: 1 } : out, c);
      return;
    }
    if (!at) return;
    const out = JSON.stringify([c.tid, ['e', 'chat', line], [c.id, c.name, c.code, ...levelTail(c)]]), named = JSON.stringify([c.tid, ['e', 'chat', line, 1], [c.id, c.name, c.code, ...levelTail(c)]]);
    for (const o of this.conns.values()) if (o !== c && o.hello && o.pos && (o.pos.x - at.x) ** 2 + (o.pos.z - at.z) ** 2 <= LOCAL2 && this.hubs.hears(at, o) && !blocked.has(o.account)) this.send(o, mentions.includes(o.code) ? named : out);
  }

  /** The accounts that block this one or that it blocks, held BLOCKS_MS and dropped early by blocksChanged. */
  blocked(account) {
    const now = Date.now(), hit = this.blocks.get(account);
    if (hit && now - hit.at < BLOCKS_MS) return hit.set;
    const set = account ? this.env.DB.prepare('SELECT blocked_id AS id FROM blocks WHERE account_id = ?1 UNION SELECT account_id AS id FROM blocks WHERE blocked_id = ?1').bind(account).all()
      .then((r) => new Set(r.results.map((b) => b.id)), () => new Set()) : Promise.resolve(new Set());
    this.blocks.set(account, { at: now, set });
    return set;
  }

  /** RPC from the Worker (server/social.js): a block between these accounts was made or lifted. */
  blocksChanged(ids) {
    for (const id of ids) this.blocks.delete(id);
  }

  /** The room chat state of the sender's account, shared by its tabs here: the flood bucket, the last lines and when it last spoke. */
  talker(c, now) {
    const key = c.account || 'tid:' + c.tid;
    let t = this.talk.get(key);
    if (!t) this.talk.set(key, (t = { bucket: { at: now, left: CHAT_BURST }, said: [], at: -Infinity }));
    return t;
  }

  /** Why a line that passed the flood bucket and the slur filter is held back, or null: { why: 'dup' | 'repeat' | 'slow' | 'long' | 'link', wait? (ms) }. A Global line that is the same as, or near-identical to, REPEAT.n - 1 of the account's lines within REPEAT.ms is 'repeat' (dropped lines count too). */
  limit(c, t, text, now, scope) {
    const key = sameKey(text);
    if (key && t.said.some((s) => s.key === key && now - s.at < DUP.ms)) return { why: 'dup' };
    if (scope === 'global') {
      const rk = repeatKey(text);
      t.repeats = (t.repeats || []).filter((s) => now - s.at < REPEAT.ms);
      const n = t.repeats.filter((s) => nearSame(s.key, rk)).length;
      t.repeats.push({ key: rk, at: now });
      if (n >= REPEAT.n - 1) return { why: 'repeat' };
    }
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
      .bind(this.room ? this.shared.channel : '?', n.hour, n.sent, n.dropped).run().catch((err) => console.error('chat counts', err));
    this.ctx.waitUntil?.(write);
    return write;
  }

  /** The hour's concurrency held for D1, writing the last hour's first when it has turned. */
  concHour(now) {
    const hour = Math.floor(now / HOUR) * HOUR;
    if (this.conc && this.conc.hour !== hour) this.flushConc();
    return (this.conc ||= { hour, mins: {}, peak: 0, sessions: 0, social: 0, parties: 0 });
  }

  /** Samples this minute's players online. */
  sample(now) {
    const n = new Set([...this.conns.values()].filter((c) => c.hello).map((c) => c.account || 'tid:' + c.tid)).size;
    const h = this.concHour(now), m = Math.floor((now - h.hour) / MINUTE);
    h.mins[m] = Math.max(h.mins[m] ?? 0, n);
    h.peak = Math.max(h.peak, n);
    this.ctx.storage.put('conc', h);
  }

  /** Counts one each of keys (sessions, social, parties) in the hour. */
  tally(...keys) {
    const h = this.concHour(Date.now());
    for (const k of keys) h[k]++;
    this.ctx.storage.put('conc', h);
  }

  /** Adds the held hour to its room in D1 (a residence room as HOME_ROOM, never its account) and forgets it. */
  flushConc() {
    const h = this.conc;
    if (!h) return;
    this.conc = null;
    this.ctx.storage.delete('conc');
    const room = this.room.startsWith(HOME_ROOM) ? HOME_ROOM : this.room || '?';
    const mins = Object.entries(h.mins).map(([m, n]) => m + ':' + n).join(',');
    const write = this.env.DB.prepare("INSERT INTO concurrency (room, hour, mins, peak, sessions, social, parties) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (room, hour) DO UPDATE SET mins = CASE WHEN mins = '' THEN excluded.mins WHEN excluded.mins = '' THEN mins ELSE mins || ',' || excluded.mins END, peak = max(peak, excluded.peak), sessions = sessions + excluded.sessions, social = social + excluded.social, parties = parties + excluded.parties")
      .bind(room, h.hour, mins, h.peak, h.sessions, h.social, h.parties).run().catch((err) => console.error('concurrency', err));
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
    const now = this.clock();
    if (pastWall(x, z)) return this.wall(c, now);
    if (!this.hubs.gate(c, x, y, z, dv.getUint8(19), now, dv.getUint16(22, true))) return;
    if (!this.cars.state(c, dv)) return;
    if (!this.crafts.state(c, dv, now)) return;
    if (!this.move(c, x, y, z, dv.getUint8(19), dv.getUint16(22, true), now)) return;
    if (c.bf && this.fights.pinned(c, x, z)) return;
    c.pos = { x, y, z };
    c.out = outSince(c.out, x, z, now);
    if (c.bf) this.fights.check(c, dv.getUint8(19), now);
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
    const top = Math.max(TOP[MODES[m.mode]] ?? TOP.air, TOP[MODES[mode]] ?? TOP.air, c.cabin ? CRAFT_TOP : 0);
    const need = Math.max(h / (top * MOVE.slack), v / (TERMINAL * MOVE.slack));
    const take = (bank) => {
      Object.assign(m, { bank, mode, tp, bad: 0 });
      return true;
    };
    if (need <= m.bank + MOVE.grace) return take(m.bank - need);
    if (tp !== m.tp && c.back && now - c.back < TRAVEL.within && atReturn(x, z)) {
      c.back = 0;
      return take(MOVE.span);
    }
    const t = c.travel;
    if (tp !== m.tp && t && now - t.at < TRAVEL.within && Math.hypot(x - t.x, z - t.z) < TRAVEL.near) {
      c.travel = null;
      this.hop(c, c.pos.x, c.pos.z, x, z, now);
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

  /** Keeps an accepted announced travel, from where to where (fixes). */
  hop(c, fx, fz, x, z, now) {
    (c.hops ||= []).push({ fx, fz, x, z, at: now });
    if (c.hops.length > HOPS) c.hops.shift();
  }

  /** A state past the hard wall (world/bounddata.js): dropped, and the client is sent the position the region holds. */
  wall(c, now) {
    if (!c.pos || now - (c.wallAt || 0) < WALL.every) return;
    c.wallAt = now;
    this.text(c, [0, ['e', 'wall', [c.pos.x, c.pos.y, c.pos.z]]]);
  }

  /** The map edge's messages from a client (world/bounds.js): 'back' asks for the fountain return. */
  edge(c, type) {
    if (type === 'back') this.back(c);
  }

  /** The client asks to be sent back to the fountain: granted only while the region has held it outside SAFE long enough. */
  back(c) {
    const now = this.clock(), ok = mayReturn(c.pos, c.out, now);
    c.back = ok ? now : 0;
    if (ok) {
      this.hulls.home(c);
      this.crafts.home(c);
    }
    this.text(c, [0, ['e', 'back', ok ? 1 : 0]]);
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
    const now = this.clock();
    if (now - f.at < FLAG_MS || !c.account) return;
    f.at = now;
    const n = f.n;
    f.n = 0;
    this.ctx.waitUntil?.(logAnomaly(this.env, c.account, { kind: 'rt_' + kind, detail: { ...detail, n } }, now));
  }

  /**
   * Queues a join (once playing) for the next roster batch, or on a leave drops it if still queued, else notes when an
   * announced player left. A second tab of an announced player, or a reconnect within NEWS.rejoin of its leave, counts as
   * announced without a line.
   */
  queueRoster(c, join, playing = false) {
    const key = c.account || c.id;
    if (!key) return;
    const twin = [...this.conns.values()].some((o) => o !== c && o.announced && (o.account || o.id) === key);
    if (join) {
      const gone = this.gone.get(key);
      const back = gone && Date.now() < gone.until;
      if (gone) {
        clearTimeout(gone.timer);
        if (!back) this.finishLeave(key);
        else this.gone.delete(key);
      }
      if (twin || back) {
        c.announced = 1;
        c.first = 0;
        return;
      }
      if (!playing) return;
      c.announced = 1;
      this.joins.push({ key, tid: c.tid, who: [c.name, c.code], first: c.first });
      c.first = 0;
    } else {
      if (!c.announced || twin) return;
      const i = this.joins.findIndex((j) => j.key === key);
      if (i >= 0) return void this.joins.splice(i, 1);
      const timer = setTimeout(() => this.finishLeave(key), NEWS.rejoin);
      this.gone.set(key, { timer, until: Date.now() + NEWS.rejoin, who: [c.name, c.code] });
      return;
    }
    this.newsSoon();
  }

  finishLeave(key) {
    const gone = this.gone.get(key);
    if (!gone) return;
    this.gone.delete(key);
    if (this.mirrored) this.chatMirror.left(this.room, gone.who);
  }

  newsSoon() {
    if (!this.newsTimer) this.newsTimer = setTimeout(() => this.flush(), NEWS.every);
  }

  /**
   * The one entry point for room news (server/news.js): an RPC method, so only server code holding this Region's stub
   * can call it. { kind: 'fish', account, id, shiny, kg, amb }, { kind: 'casino', account | name, game, net }, { kind: 'loss', account | name, game, net } or
   * { kind: 'flip', account, whoAccount, net } (a coin flip duel won
   * from whoAccount) or { kind: 'race', account | name, route, ms, n } (a race won against n - 1 others) or { kind: 'derby', account, id, kg }
   * (a derby lead taken from another player, server/derby.js) or { kind: 'forage', account, id, kg } (a Rare or better mushroom, server/news.js forageEvent), announced only while the player is connected here, and
   * { kind: 'frenzy', id, start } for a scheduled frenzy (alarm()), sent to everyone at once, and so are
   * { kind: 'sky', id, start } for a scheduled rare sky event (alarm()) and { kind: 'sky', id, start, end, forced, off? } for one
   * staff forced or ended (server/sky.js, broadcast to every room), and
   * { kind: 'fabled', account, id, zone, st, anon } (server/news.js fabledEvent), with the player's name and, unless anon, the creature's id.
   * The newsletter's { kind: 'issue', n, tally } goes to everyone at once, and so does a ball fight round's paid win
   * { kind: 'fightwin', account, name, code, zone, kos, n } (server/fightpay.js, broadcast to every room); and { kind: 'record', account, rec, v, id } (an all-time
   * record, server/tops.js) is announced like a catch, only while its holder is connected here.
   */
  announce(e) {
    if (!e || typeof e !== 'object') return;
    if (e.kind === 'fabled') {
      const c = this.player(e.account, e.name);
      if (!c || FISH[e.id]?.tier !== 5 || !ZONES[e.zone] || !FABLED_ST.has(e.st)) return;
      if (e.st === 'won' && this.mirrored) this.chatMirror.caught(this.room, { id: e.id, name: c.name, code: c.code });
      const out = JSON.stringify([0, ['e', 'feed', [{ k: 'fabled', ...(e.anon && e.st === 'lost' ? {} : { id: e.id }), zone: e.zone, st: e.st, name: c.name, code: c.code }]]]);
      for (const o of this.conns.values()) if (o.hello) this.send(o, out);
      return;
    }
    if (e.kind === 'issue') {
      if (!Number.isSafeInteger(e.n) || e.n < 0) return;
      const out = JSON.stringify([0, ['e', 'feed', [{ k: 'issue', n: e.n, ...(e.tally ? { tally: 1 } : {}) }]]]);
      for (const o of this.conns.values()) if (o.hello) this.send(o, out);
      return;
    }
    if (e.kind === 'fightwin') {
      const z = FIGHT_ZONES.findIndex((f) => f.id === e.zone);
      if (z < 0 || typeof e.name !== 'string' || !Number.isSafeInteger(e.kos) || !Number.isSafeInteger(e.n) || e.n < 2) return;
      const out = JSON.stringify([0, ['e', 'feed', [{ k: 'fightwin', name: e.name.slice(0, 24), code: typeof e.code === 'string' ? e.code.slice(0, 12) : null, z, kos: e.kos, n: e.n }]]]);
      for (const o of this.conns.values()) if (o.hello) this.send(o, out);
      return;
    }
    if (e.kind === 'sky') {
      const w = e.forced ? (SKY.events[e.id] && Number.isSafeInteger(e.start) && Number.isSafeInteger(e.end) && e.end > e.start && e.end - e.start <= SKY.forcedMax ? e : null)
        : Number.isSafeInteger(e.start) ? skyStarting(e.start - 1, e.start).find((x) => x.id === e.id) : null;
      if (!w) return;
      const out = JSON.stringify([0, ['e', 'feed', [{ k: 'sky', id: w.id, start: w.start, end: w.end, ...(e.forced ? { f: 1 } : {}), ...(e.off ? { off: 1 } : {}) }]]]);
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
    if (e.kind === 'fish' && shouted(FISH[e.id], e.shiny)) item = { k: 'fish', id: e.id, shiny: !!e.shiny, ...(e.kg > 0 && e.kg < 1000 ? { kg: Math.round(e.kg * 100) / 100 } : {}), ...(e.amb && FISH[e.id].tier === 4 ? { amb: 1 } : {}) };
    else if (e.kind === 'casino' && GAME_NAMES.has(e.game) && Number.isSafeInteger(e.net) && e.net > ROOM_NEWS.minWin) item = { k: 'win', game: e.game, c: e.net };
    else if (e.kind === 'loss' && GAME_NAMES.has(e.game) && Number.isSafeInteger(e.net) && e.net < -ROOM_NEWS.minLoss) item = { k: 'loss', game: e.game, c: -e.net };
    else if (e.kind === 'race' && COURSES.some((t) => t.id === e.route) && Number.isSafeInteger(e.ms) && e.ms > 0 && Number.isSafeInteger(e.n) && e.n >= 2) {
      item = { k: 'race', r: e.route, ms: e.ms, n: e.n };
    } else if (e.kind === 'forage' && RARITY[FUNGI[e.id]?.tier] >= ROOM_NEWS.forageTier) {
      item = { k: 'forage', id: e.id, ...(e.kg > 0 && e.kg < 100 ? { kg: Math.round(e.kg * 1000) / 1000 } : {}) };
    } else if (e.kind === 'derby' && FISH[e.id] && Number.isFinite(e.kg) && e.kg > 0) {
      item = { k: 'derby', id: e.id, kg: Math.round(e.kg * 100) / 100 };
    } else if (e.kind === 'record' && e.rec === 'rich' && Number.isSafeInteger(e.v) && e.v > 0) {
      item = { k: 'record', rec: 'rich', c: e.v };
    } else if (e.kind === 'record' && e.rec === 'fish' && FISH[e.id] && Number.isFinite(e.v) && e.v > 0 && e.v < 1000) {
      item = { k: 'record', rec: 'fish', id: e.id, kg: Math.round(e.v * 100) / 100 };
    } else if (e.kind === 'flip' && Number.isSafeInteger(e.net) && e.net > ROOM_NEWS.minWin) {
      const t = e.whoAccount ? this.player(e.whoAccount) : null;
      item = { k: 'flip', who: t?.name ?? null, wc: t?.code ?? null, c: e.net };
    }
    if (item) this.post(c, item);
  }

  /** While anyone is connected, sets the alarm for the next minute's sample or the next frenzy start, whichever is first; an empty region lets it lapse. */
  async arm() {
    const due = [this.shared.due(), this.parties.due()].reduce((a, b) => (b == null ? a : a == null ? b : Math.min(a, b)), null);
    if (!this.conns.size && due == null) return;
    const now = Date.now();
    const at = Math.min(this.conns.size ? Math.min(starting(now, now + FRENZY_AHEAD)[0]?.start ?? now + FRENZY_AHEAD, (Math.floor(now / MINUTE) + 1) * MINUTE) : Infinity, due == null ? Infinity : Math.max(due, now + 200));
    const cur = await this.ctx.storage.getAlarm();
    if (cur == null || cur > at) await this.ctx.storage.setAlarm(at);
  }

  /**
   * The Discord invite (SHOUT in net/protocol.js): while anyone is connected, a { k: 'invite' } feed item, with no URL,
   * goes to every player here about every SHOUT.roomMs (+-SHOUT.jitter), first one a period after the alarm first sees the
   * room. Each client holds it while busy and enforces its own once-an-hour cap (ui/discordshout.js). Sent from
   * the server alone (tid 0), never mirrored or logged. Nothing is sent without COMMUNITY.discord; the schedule is memory only, so a hibernated room starts a fresh period.
   */
  invite(now) {
    if (!COMMUNITY.discord || !this.conns.size) return void (this.inviteAt = 0);
    const wait = () => SHOUT.roomMs * (1 + SHOUT.jitter * (Math.random() * 2 - 1));
    if (!this.inviteAt) this.inviteAt = now + wait();
    if (now < this.inviteAt) return;
    this.inviteAt = now + wait();
    const out = JSON.stringify([0, ['e', 'feed', [{ k: 'invite' }]]]);
    for (const o of this.conns.values()) if (o.hello) this.send(o, out);
  }

  async alarm() {
    const now = Date.now();
    await this.shared.alarm();
    const last = Math.max((await this.ctx.storage.get('frenzyAt')) ?? 0, now - FRENZY_LATE);
    const due = starting(last, now);
    if (due.length) await this.ctx.storage.put('frenzyAt', due.at(-1).start);
    for (const f of due) this.announce({ kind: 'frenzy', id: f.id, start: f.start });
    const skyLast = Math.max((await this.ctx.storage.get('skyAt')) ?? 0, now - FRENZY_LATE), sky = skyStarting(skyLast, now);
    if (sky.length) await this.ctx.storage.put('skyAt', sky.at(-1).start);
    for (const w of sky) this.announce({ kind: 'sky', id: w.id, start: w.start });
    this.invite(now);
    if (this.chatCount && this.chatCount.hour !== Math.floor(now / HOUR) * HOUR) await this.flushChat();
    if (this.fights.stats && this.fights.stats.hour !== Math.floor(now / HOUR) * HOUR) await this.fights.flush();
    else await this.fights.save();
    this.hulls.minute(now);
    this.cars.minute(now);
    this.crafts.minute(now);
    this.parties.sweep(now);
    this.reap(now);
    if (this.conns.size) this.sample(now);
    else await this.flushConc();
    if (now - (this.beatAt || 0) >= STANDING.beatMs) {
      this.beatAt = now;
      const spent = new Map();
      for (const o of this.conns.values()) {
        if (!o.played || !o.account) continue;
        spent.set(o.account, Math.max(spent.get(o.account) ?? 0, playSpent(o.played, now)));
        o.played = now;
        this.keep(o);
      }
      if (spent.size) await markPlay(this.env, [...spent.keys()], false, now, spent);
      await this.refreshLevels([...new Set([...this.conns.values()].map((o) => o.account).filter(Boolean))]);
    }
    await this.arm();
  }

  /**
   * Closes and drops every connection silent for RT.silent ms: a socket that died without a close event (a phone that
   * slept, a network that went away) would otherwise stay in the room for good. The last sign of life is its last
   * message or its last `ping`, which the runtime answers and times without waking the object. Runs on the minute alarm.
   */
  reap(now) {
    for (const c of [...this.conns.values()]) {
      let ping = 0;
      try { ping = this.ctx.getWebSocketAutoResponseTimestamp(c.ws)?.getTime() ?? 0; } catch {}
      if (now - Math.max(c.heard, ping) < RT.silent) continue;
      this.drop(c.ws);
      try { c.ws.close(RT.silentClose, 'silent'); } catch {}
    }
  }

  /** Whether two connections are the same player: one account's tabs and devices never see or list each other. */
  same(a, b) {
    return a === b || (!!a.account && a.account === b.account);
  }

  /**
   * Every connection of an account in this region: [{ tid, opened (ms it connected), x, y, z, zone (the hub it is inside, server/hubzone.js, or null), mode, at (null before the
   * region placed it), hops: [{ fx, fz, x, z, at }] (its last HOPS accepted announced travels, from where to where) }].
   * An RPC method for Courier (server/courier.js), which binds a job to the connection that picked it up.
   */
  fixes(account) {
    const out = [];
    for (const o of this.conns.values()) {
      if (!account || o.account !== account) continue;
      const placed = o.pos && o.mv;
      out.push({ tid: o.tid, opened: o.at || 0, x: placed ? o.pos.x : null, y: placed ? o.pos.y : null, z: placed ? o.pos.z : null, zone: o.zone?.k ?? null, mode: placed ? MODES[o.mv.mode] ?? null : null, at: placed ? o.mv.at : null, hops: o.hops || [] });
    }
    return out;
  }

  /**
   * Whether an account has company in a hub: it is inside one (server/hubzone.js) with another member of its party, online,
   * inside the same hub. An RPC method for quests (server/quests.js 'crew' steps).
   */
  crew(account) {
    const k = this.hubs.of(account), p = this.parties.of.get(account);
    return !!k && !!p && p.members.some((m) => m.account !== account && !m.off && this.hubs.of(m.account) === k);
  }

  /**
   * Where the region last placed an account's player, newest tab first: { x, z, mode, at, deck }, or null while it has no
   * position for them; deck is the charter whose deck (grown by BOAT_FISH.deck m) held them there, by its hull record, or -1. An RPC method for POST /api/econ (server/econ.js), which checks casts against it.
   */
  where(account) {
    let best = null;
    for (const o of this.conns.values()) if (account && o.account === account && o.pos && o.mv && (!best || o.mv.at > best.mv.at)) best = o;
    return best ? { x: best.pos.x, z: best.pos.z, mode: MODES[best.mv.mode] ?? null, at: best.mv.at, deck: this.hulls.deck(best.pos.x, best.pos.z, best.mv.at, BOAT_FISH.deck) } : null;
  }

  /** RPC from the Worker (server/cars.js refreshGarage): the cars an account owns with keys changed mid-session. */
  garage(account, fact) {
    this.cars.refresh(account, fact);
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

  /** Sends one roster event with the queued joins, and one feed event. */
  flush() {
    this.newsTimer = null;
    const now = Date.now();
    const joins = this.joins;
    this.joins = [];
    if (joins.length) {
      const side = (list) => (list.length ? { n: list.length, names: list.slice(0, NEWS.names) } : null);
      const firsts = joins.filter((j) => j.first).map((j) => j.who);
      const first = firsts.length && draw((this.firsts ||= { at: now, left: NEWS.firsts }), NEWS.firsts, NEWS.firstMs, now) ? { first: side(firsts) } : {};
      const out = JSON.stringify([0, ['e', 'roster', { join: side(joins.map((j) => j.who)), ...first }]]);
      const fresh = new Set(joins.map((j) => j.tid));
      for (const o of this.conns.values()) if (o.hello && !fresh.has(o.tid)) this.send(o, out);
      if (this.mirrored) this.chatMirror.joined(this.room, joins.map((j) => j.who));
    }
    if (this.feed.length) {
      const out = JSON.stringify([0, ['e', 'feed', this.feed.map((f) => f.item)]]);
      for (const { item: it } of this.feed) if (it.k === 'fish' && FISH[it.id] && this.mirrored) this.chatMirror.caught(this.room, it);
      this.feed = [];
      for (const o of this.conns.values()) if (o.hello) this.send(o, out);
    }
  }

  /** Where a player is for the room's player list: position on the RT.census grid (null before any) and flags (1 busy, 2 away). */
  spot(c) {
    const g = RT.census.grid, at = (v) => (c.pos ? Math.round(v / g) * g : null);
    return this.hubs.spot(c, { x: at(c.pos?.x), z: at(c.pos?.z), f: (BUSY.has(MODES[c.mv?.mode]) ? 1 : 0) | (c.away ? 2 : 0), hello: c.hello }, g);
  }

  /** Subscribes (or unsubscribes) a connection to the room's player list: a full list now, then deltas from census(). */
  everyone(c, on) {
    c.listing = on;
    if (!on || !draw(c.asks, RT.census.asks, RT.census.asksMs, Date.now())) return;
    const add = [];
    for (const o of this.conns.values()) if (!this.same(o, c) && o.hello) add.push(this.row(o, this.spot(o)));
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
      if (this.same(o, c) || !o.hello) continue;
      n++;
      if (names.length < 3) names.push(cleanName(o.name) || '');
    }
    this.text(c, [0, ['e', 'everyone', { sum: [n, names] }]]);
  }

  row(c, s) {
    return [c.tid, cleanName(c.name) || '', c.code, faceLook(cleanLook(c.hello[3])), s.x, s.z, s.f, ...(s.h ? [s.h] : [])];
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
      else if (was.x !== s.x || was.z !== s.z || was.f !== s.f || was.h !== s.h) move.push([o.tid, s.x, s.z, s.f, ...(s.h ? [s.h] : [])]);
    }
    for (const tid of this.census.keys()) if (!next.has(tid)) gone.push(tid);
    this.census = next;
    const delta = (mine) => {
      const d = {}, a = add.filter((r) => !mine.has(r[0])), m = move.filter((r) => !mine.has(r[0]));
      if (a.length) d.add = a;
      if (m.length) d.move = m;
      if (gone.length) d.gone = gone;
      return Object.keys(d).length ? JSON.stringify([0, ['e', 'everyone', d]]) : null;
    };
    const all = delta(new Set());
    for (const o of subs) {
      const mine = new Set([...this.conns.values()].filter((p) => this.same(p, o)).map((p) => p.tid));
      const out = add.some((r) => mine.has(r[0])) || move.some((r) => mine.has(r[0])) ? delta(mine) : all;
      if (out) this.send(o, out);
    }
    setTimeout(() => this.recount(), RT.census.every);
  }

  review() {
    const count = new Set([...this.conns.values()].filter((c) => c.hello).map((c) => c.account || 'tid:' + c.tid)).size;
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
          if (this.same(a, b) || this.hubs.apart(a, b)) continue;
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
        this.text(a, ['+', b.tid, b.hello, now - b.at < FRESH_MS ? 1 : 0, b.code, ...levelTail(b)]);
        b.seenBy.add(a.tid);
      }
      a.view = next;
      if (next.size && !a.saw) {
        a.saw = 1;
        this.keep(a);
      }
    }
  }

  tick() {
    this.timer = null;
    let busy = this.hulls.flush();
    if (this.crafts.flush()) busy = true;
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
  ban(account, notice, close = BAN.kick) {
    for (const c of [...this.conns.values()]) {
      if (c.account !== account) continue;
      try { c.ws.close(close, close === BAN.kick ? 'banned' : 'kicked'); } catch {}
      this.drop(c.ws);
    }
    if (!notice || !Number.isInteger(notice.n)) return;
    const out = JSON.stringify([0, ['e', 'feed', [{ k: 'ban', name: cleanName(notice.name) || 'A student', n: notice.n }]]]);
    for (const o of this.conns.values()) if (o.hello) this.send(o, out);
  }

  /** RPCs from the Worker for dorm visits (server/visit.js, server/social.js), answered by the shared room (server/sharedroom.js). */
  visitInvite(guest, home) {
    return this.shared.invite(guest, home);
  }

  visitAsk(from) {
    return this.shared.ask(from);
  }

  visitGo(id, account) {
    return this.shared.go(id, account);
  }

  visitRemove(account, why) {
    return this.shared.remove(account, why);
  }

  /** RPC from the Worker (server/visit.js): 2 when both accounts are in one party here, 1 when only a is in a party here, else 0. */
  partied(a, b) {
    this.parties.sweep();
    const p = this.parties.of.get(a);
    return !p ? 0 : p === this.parties.of.get(b) ? 2 : 1;
  }

  /** RPC from the Worker (server/visit.js): the other members of account's party here, [[account, code, name, on]], or null. */
  partyRoster(account) {
    return this.parties.roster(account);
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

  /**
   * Re-reads the public level (standing.js levelsOf) of these accounts here, and tells the players who see a tab whose
   * level changed ('l', tid, level): a level-up, or a first reveal once the account has come back into play. Never throws.
   */
  async refreshLevels(accounts) {
    if (!accounts.length) return;
    try {
      const levels = await levelsOf(this.env, accounts);
      for (const c of this.conns.values()) {
        const level = levels.get(c.account);
        if (level === undefined || level === c.level) continue;
        c.level = level;
        this.keep(c);
        const m = JSON.stringify(['l', c.tid, level]);
        this.send(c, m);
        for (const tid of c.seenBy) {
          const o = this.conns.get(tid);
          if (o) this.send(o, m);
        }
      }
    } catch (err) {
      console.error('levels', err);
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
    this.fights.drop(c);
    this.hulls.drop(c);
    this.cars.drop(c);
    this.crafts.drop(c);
    this.shared.drop(c);
    if (c.played && c.account) {
      const now = Date.now();
      this.ctx.waitUntil?.(markPlay(this.env, [c.account], false, now, new Map([[c.account, playSpent(c.played, now)]])));
    }
    if (c.hello && !this.room.startsWith(HOME_ROOM)) this.tally(...(c.saw ? ['sessions', 'social'] : ['sessions']));
    if (!this.conns.size) {
      this.flushChat();
      this.chatLog.flush();
      this.flushConc();
      this.ctx.waitUntil?.(this.fights.idle());
    }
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
const rank = (it) => (it.k === 'win' || it.k === 'flip' || it.k === 'loss' ? it.c : it.k === 'fish' ? (FISH[it.id]?.tier ?? 0) * 2 + (it.shiny ? 1 : 0) : it.k === 'forage' ? RARITY[FUNGI[it.id]?.tier] ?? 0 : it.k === 'derby' ? it.kg : 0);

/** A level a request or attachment carries, as a whole number: 0 (nothing to show) unless 1 or more. */
const cleanLevel = (v) => (Number.isSafeInteger(Number(v)) && Number(v) > 0 ? Number(v) : 0);
/** The level as the optional last element of a tuple: nothing for a player with none to show. */
const levelTail = (c) => (c.level > 0 ? [c.level] : []);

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
