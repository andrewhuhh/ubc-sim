// The seasonal ball fight, run by the Region (server/region.js), which is authoritative: it keeps who is in which zone's
// fight, each fighter's 5 charges (ready-times, each reloading on its own), 3-pip health with regeneration, knockouts,
// respawn points and the spawn shield, the exit lock, the out-of-zone countdown and the rejoin cooldown. Rules and
// zones come from activities/ballfight/fightdata.js. Both sides must be in the same zone's fight for a hit to count:
// everyone else sees the balls fly past and is never hit. Each zone with fighters runs rounds (server/fightround.js):
// the region scores knockouts while a round is live, turns throws off for the results, and hands the finished round
// to fightpay.settle(), which records and pays it.
//
// From a client: ['e', 'bf', { on: 1 | 0 }] join (standing in a zone) or leave, ['e', 'bf', { inside: 1 | 0 }] entered or
// left an interior (outside the zone unless FIGHT.interiorsInBounds), ['e', 'shot', { id, o, dir }] a throw from o along dir at FIGHT.speed (or
// { id, swing: 1 } a swing), ['e', 'hit', { target, shot, point, dir }] and ['e', 'spawn', {}] back from a knockout.
// To the player: [0, ['e', 'bf', { on, zone, lock, wait, why, v: 1 }]] (why: 'zone' not in one, 'lock' leaving too soon,
// 'cooldown' rejoining too soon, 'out' removed after the countdown, 'closed'). To the room, from the region so players out of the fighter's view take it too: [0, ['e', 'bf', { from,
// on, zone, v: 1 }]] as fighters come and go, and on a first hello and every join [0, ['e', 'bf', { list: [[id, zone, pips], ...], v: 1 }]].
// Vouched and relayed: 'shot' to everyone who sees the thrower, 'hit' { from, target, shot, point, dir, pips } and
// 'out' { from, by, name } to everyone who sees either side (the thrower hears its own hit from the region, tid 0; the
// knocked-out player hears its 'out' only that way, with at: [x, y, z], their respawn point, the zone's farthest from the thrower), 'spawn' { from, ms } to everyone who sees the player
// when the region brings them back FIGHT.respawn s after the knockout (a client's earlier 'spawn' is ignored), then
// FIGHT.shield s with no hits taken and no throws.
// Start spots: when a round's countdown starts (or a fighter joins during it) each fighter hears [0, ['e', 'bfpos',
// { zone, at: [x, y, z], v: 1 }]], its start spot (fightdata.js startSpot); until the go the region ignores their
// positions off it (pinned), their throws, and every hit. Hits and knockouts count only while the round is live.
// Rounds: [0, ['e', 'bfr', { zone, ph, n, left, paused, grace, why, board, v: 1 }]] (Round.board) to the zone's fighters and
// everyone standing in the zone, on every phase change, clock change, knockout while live, join and leave; and
// [0, ['e', 'bfr', { zone, paid: cents, v: 1 }]] to each fighter the round paid. A round with ROUND.feedAt or more
// fighters placed that ends on the score or the clock is a room news line, { k: 'fightround', z, kos, n } (Region.post)
// from the winner, unless settle() shouted it to every room.
//
// Announce in Global: ['e', 'bfcall', {}] from a fighter, or a player standing in a zone, whose zone has no round live
// or showing results and has fewer than CALL.full fighters. The region refuses guests who can't post to Global, mutes
// and bans (Region.callGlobal), Presence the account's and the zone's cooldowns (Presence.fightCall), and Presence
// builds the line and posts it to Global. The caller hears [0, ['e', 'bfcall', { ok: 1 } | { why, wait? }]]; a zone
// called stays 'called' on its round's board (Round.called) for the zone cooldown. The Global line, ['gf', { code,
// name, z, ball, line, id, ms }], carries the call's id and how long it lives (CALL.zoneMs).
//
// On my way: ['e', 'bfgo', { id }] answers call `id` from anywhere in the caller's room, at most one try per
// CALL.goGapMs per connection (one at a time). The region refuses guests who can't post to Global, mutes and bans as
// for a call; Presence (Presence.fightGo) takes each account once per call, up to CALL.goMax, refusing the caller and
// other rooms, and sends ['gfo', { id, code, name, n }] (n: everyone on their way) to every tab but those the player
// blocks or is blocked by, the caller's too. The player hears [0, ['e', 'bfgo', { id, ok: 1, z, n } | { id?, why,
// wait? }]] (why: 'gone' no such call or it ended, 'wait', 'global', 'muted', 'banned', 'room', 'self', 'going'
// already answered, 'full', 'error').
//
// Stats (numbers only, no chat): the hour's counts per zone and per account and zone are held in memory as `stats`, kept
// in Durable Object storage by the region's minute alarm (save()) and when the room empties (idle()), and go to D1's
// fight_hours and fight_players in one batch when the hour turns (flush(), migration 0038).
import { FIGHT, ROUND, CALL, ZONES, inZone, zoneAt, farthestSpawn, startSpot, onSpot } from '../src/activities/ballfight/fightdata.js';
import { Round } from './fightround.js';
import { settle } from './fightpay.js';
import { presence } from './social.js';
import { activeBan } from './session.js';
import { generatedName } from '../src/net/autoname.js';

/** Throws: FIGHT.charges at once, each back FIGHT.reload s after it went (honoured from SLACK of that), and FIGHT.cadence s apart (from JITTER of that, for network jitter); swings at most one per SWING ms. */
const SLACK = 0.85, JITTER = 0.5;
const SWING = 400;
/** A hit lands within TTL ms of its throw, no farther off than the ball can fly in the time since (at SPEED times its speed) plus REACH m of movement lag. */
const TTL = 2000, REACH = 12, SPEED = 1.25, KEEP = 32;
/** Movement modes that take a fighter out of the zone: riding, seated, driving, studying. */
const AWAY = new Set([4, 6, 7, 8]);

const HOUR = 3600000;
/** A call's id, as Presence.fightCall makes it. */
const CALL_ID = /^[0-9a-f]{12}$/;

const dist2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;
const muted = (c, now) => c.mute === -1 || c.mute > now;
const vec = (p) => (Array.isArray(p) && p.length === 3 && p.every(Number.isFinite) ? p.map((v) => Math.round(v * 1000) / 1000) : null);

export class Fights {
  /** host: the Region ({ conns, text(c, m), send(c, data), fanout(c, out), flag(c, kind, detail), byId(id) }). */
  constructor(host) {
    this.host = host;
    this.stats = null;
    this.dirty = false;
    this.rounds = new Map();
  }

  /** Zone `zone`'s round, made on first use. */
  round(zone) {
    let r = this.rounds.get(zone);
    if (!r) this.rounds.set(zone, (r = new Round(zone)));
    return r;
  }

  /** Moves zone's round on at `now` and tells the zone when anything changed (or `changed` says it did); the timer brings it back at its next deadline. */
  sync(zone, now = Date.now(), changed = false) {
    const r = this.rounds.get(zone);
    if (!r) return;
    for (let ev, i = 0; (ev = r.step(now)) && i < 4; i++) {
      changed = true;
      if (ev === 'count') this.place(r, now);
      if (ev === 'open') for (const o of this.host.conns.values()) if (o.bf?.zone === r.zone) o.bf.spot = null;
      if (ev === 'live') this.start(r, now);
      if (ev === 'done') this.finish(r);
    }
    if (changed) this.tell(r, now);
    if (r.timer) clearTimeout(r.timer);
    r.timer = null;
    const at = r.wake();
    if (at) r.timer = setTimeout(() => this.sync(zone, Date.now()), Math.max(0, at - now) + 20);
    else if (!r.rows.size) this.rounds.delete(zone);
  }

  /** Who hears zone's round: its fighters and everyone standing in it. */
  tell(r, now, only = null) {
    const out = [0, ['e', 'bfr', { ...r.board(now), v: 1 }]];
    if (only) return this.host.text(only, out);
    const zone = ZONES[r.zone];
    for (const o of this.host.conns.values()) if (o.hello && (o.bf?.zone === r.zone || (o.pos && inZone(zone, o.pos.x, o.pos.z)))) this.host.text(o, out);
  }

  /** The countdown: each of zone r's fighters without one gets a free start spot, told to them, with the jump there allowed. */
  place(r, now) {
    const zone = ZONES[r.zone], fighters = [...this.host.conns.values()].filter((o) => o.bf?.zone === r.zone);
    const taken = new Set(fighters.map((o) => o.bf.spot?.[3]).filter((i) => i != null));
    for (const o of fighters) {
      const f = o.bf;
      if (f.spot) continue;
      let i = 0;
      while (taken.has(i)) i++;
      taken.add(i);
      const at = startSpot(zone, i);
      f.spot = [...at, i];
      if (f.timer) clearTimeout(f.timer);
      Object.assign(f, { timer: null, outAt: 0, hp: null });
      o.travel = { x: at[0], z: at[2], at: now };
      this.host.text(o, [0, ['e', 'bfpos', { zone: r.zone, at, v: 1 }]]);
    }
  }

  /** Whether a position at (x, z) is refused: a fighter holding a start spot through the countdown stays on it. */
  pinned(c, x, z) {
    const f = c.bf;
    return !!f?.spot && this.rounds.get(f.zone)?.ph === 'count' && !onSpot(f.spot, x, z);
  }

  /** A round starts: everyone in it from their start spot, with full health and charges and a short shield. */
  start(r, now) {
    for (const o of this.host.conns.values()) {
      const f = o.bf;
      if (f?.zone !== r.zone) continue;
      f.spot = null;
      if (this.down(f, now)) continue;
      Object.assign(f, { hp: null, shield: now + ROUND.shield * 1000, hold: 0 });
      f.charges.fill(0);
    }
  }

  /** A round ended: settle() records and pays it; the paid hear their pay, and a big enough round is room news. */
  finish(r) {
    const round = r.result(this.host.room || '?', ZONES[r.zone].id);
    const top = r.ranked().filter((w) => w.in);
    const news = (res) => {
      for (const [account, cents] of Object.entries(res?.paid || {})) {
        if (!cents) continue;
        for (const o of this.host.conns.values()) if (o.account === account) this.host.text(o, [0, ['e', 'bfr', { zone: r.zone, paid: cents, v: 1 }]]);
      }
      const win = top[0] && this.host.byId(top[0].id);
      if (win && !res?.shout && round.reason !== 'empty' && top.length >= ROUND.feedAt) this.host.post?.(win, { k: 'fightround', z: r.zone, kos: top[0].kos, n: top.length });
    };
    const run = this.host.env?.DB ? settle(this.host.env, round).then(news) : Promise.resolve(news(null));
    this.host.ctx?.waitUntil?.(run);
    this.settling = run;
  }

  /** The hour's stats, writing the last hour's first when it has turned. */
  hour(now) {
    const hour = Math.floor(now / HOUR) * HOUR;
    if (this.stats && this.stats.hour !== hour) this.flush();
    return (this.stats ||= { hour, zones: {}, people: {} });
  }

  /** Adds n to key in zone's hour row and, for an account, in its row for the zone. */
  count(c, zone, key, n = 1, now = Date.now()) {
    const z = ZONES[zone]?.id;
    if (!z) return;
    const h = this.hour(now);
    const row = (h.zones[z] ||= { joins: 0, players: {}, throws: 0, swings: 0, hits: 0, kos: 0, peak: 0, longest: 0 });
    if (key in row) row[key] += n;
    if (c.account) {
      const p = (h.people[c.account + '|' + z] ||= { joins: 0, throws: 0, swings: 0, hits: 0, kos: 0, downs: 0, ms: 0 });
      p[key] += n;
      if (key === 'joins') row.players[c.account] = 1;
    }
    this.dirty = true;
    return row;
  }

  /** Ends c's session in its zone: its time in the fight and the zone's longest session. */
  close(c, f, now) {
    if (!f.since || f.zone < 0) return;
    const ms = Math.max(0, now - f.since);
    f.since = 0;
    const row = this.count(c, f.zone, 'ms', ms, now);
    if (row) row.longest = Math.max(row.longest, ms);
  }

  /** Keeps the held stats in storage when they changed since the last save (the region's minute alarm). */
  save() {
    if (!this.dirty) return;
    this.dirty = false;
    return this.host.ctx.storage.put('fightStats', this.stats);
  }

  /** The room emptied: keeps the hour in storage and wakes the region when it turns, so a player back within the hour counts once. */
  async idle() {
    if (!this.stats) return;
    await this.save();
    const at = this.stats.hour + HOUR, storage = this.host.ctx.storage;
    const cur = await storage.getAlarm();
    if (cur == null || cur > at) await storage.setAlarm(at);
  }

  /** Adds the held hour to D1 in one batch and forgets it. */
  flush() {
    const h = this.stats;
    this.dirty = false;
    if (!h) return;
    this.stats = null;
    this.host.ctx.storage.delete('fightStats');
    const room = this.host.room || '?', db = this.host.env.DB;
    const rows = [];
    for (const [z, r] of Object.entries(h.zones)) {
      rows.push(db.prepare('INSERT INTO fight_hours (room, hour, zone, joins, players, throws, swings, hits, kos, peak, longest) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (room, hour, zone) DO UPDATE SET joins = joins + excluded.joins, players = players + excluded.players, throws = throws + excluded.throws, swings = swings + excluded.swings, hits = hits + excluded.hits, kos = kos + excluded.kos, peak = max(peak, excluded.peak), longest = max(longest, excluded.longest)')
        .bind(room, h.hour, z, r.joins, Object.keys(r.players).length, r.throws, r.swings, r.hits, r.kos, r.peak, r.longest));
    }
    for (const [k, p] of Object.entries(h.people)) {
      const i = k.lastIndexOf('|'), account = k.slice(0, i), z = k.slice(i + 1);
      rows.push(db.prepare('INSERT INTO fight_players (account_id, zone, joins, throws, swings, hits, kos, downs, ms) SELECT ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM accounts WHERE id = ?) ON CONFLICT (account_id, zone) DO UPDATE SET joins = joins + excluded.joins, throws = throws + excluded.throws, swings = swings + excluded.swings, hits = hits + excluded.hits, kos = kos + excluded.kos, downs = downs + excluded.downs, ms = ms + excluded.ms')
        .bind(account, z, p.joins, p.throws, p.swings, p.hits, p.kos, p.downs, Math.round(p.ms), account));
    }
    if (!rows.length) return;
    const write = db.batch(rows).catch((err) => console.error('fight stats', err));
    this.host.ctx.waitUntil?.(write);
    return write;
  }

  /** A fighter's record, made on first use. */
  of(c) {
    return (c.bf ||= { zone: -1, charges: new Array(FIGHT.charges).fill(0), swing: 0, shots: new Map(), hp: null, lock: 0, down: 0, shield: 0, hold: 0, spawn: null, spot: null, rejoin: 0, outAt: 0, timer: null, back: null, inside: 0 });
  }

  in(c) {
    return c.bf && c.bf.zone >= 0;
  }

  message(c, type, d, now) {
    if (!d || typeof d !== 'object' || Array.isArray(d)) return;
    if (type === 'bf') return this.mode(c, d, now);
    if (type === 'bfcall') return this.call(c, now);
    if (type === 'bfgo') return this.go(c, d, now);
    if (!this.in(c)) return;
    if (type === 'shot') return this.shot(c, d, now);
    if (type === 'hit') return this.hit(c, d, now);
    if (type === 'spawn') return this.spawn(c, now);
  }

  /** Announce in Global for c's zone (see the header); answers c and resolves when done. */
  async call(c, now) {
    const f = this.of(c), zone = f.zone >= 0 ? f.zone : c.pos ? zoneAt(c.pos.x, c.pos.z) : -1;
    const tell = (d) => this.host.text(c, [0, ['e', 'bfcall', { ...d, v: 1 }]]);
    if (zone < 0) return tell({ why: 'zone' });
    const r = this.rounds.get(zone);
    if (r && r.ph !== 'open' && r.ph !== 'count') return tell({ why: 'live' });
    if ((r?.fighters ?? 0) >= CALL.full) return tell({ why: 'full' });
    if (r && now < r.called) return tell({ why: 'called', wait: r.called - now });
    if (f.calling) return;
    f.calling = true;
    try {
      const res = await this.host.callGlobal(c, zone, now);
      if (res?.line || res?.why === 'called') this.round(zone).called = now + (res.line ? CALL.zoneMs : res.wait);
      tell(res?.line ? { ok: 1 } : { why: res?.why || 'error', ...(res?.wait ? { wait: res.wait } : {}) });
      if (res?.line || res?.why === 'called') this.sync(zone, now, true);
    } finally {
      f.calling = false;
    }
  }

  /** On my way to call d.id (see the header); answers c and resolves when done. */
  async go(c, d, now) {
    const f = this.of(c), id = typeof d.id === 'string' && CALL_ID.test(d.id) ? d.id : null;
    const tell = (x) => this.host.text(c, [0, ['e', 'bfgo', { ...(id ? { id } : {}), ...x, v: 1 }]]);
    if (!id) return tell({ why: 'gone' });
    if (f.going) return;
    if (now < (f.goAt || 0)) return tell({ why: 'wait', wait: f.goAt - now });
    f.goAt = now + CALL.goGapMs;
    if (!c.account || now < c.open) return tell({ why: 'global' });
    if (muted(c, now)) return tell({ why: 'muted' });
    f.going = true;
    try {
      if (await activeBan(this.host.env, c.account, now).catch(() => null)) return tell({ why: 'banned' });
      const name = c.name || generatedName(c.account || c.id);
      const res = await presence(this.host.env).fightGo({ account: c.account, code: c.code, name, room: this.host.room || 'world', id }).catch((err) => (console.error('fight go', err), null));
      if (res?.n) this.host.logChat?.(c, 'global', name + ' is on their way', 'ok', null, now);
      tell(res?.n ? { ok: 1, z: res.z, n: res.n } : { why: res?.why || 'error' });
    } finally {
      f.going = false;
    }
  }

  reply(c, f, extra = {}, now = Date.now()) {
    this.host.text(c, [0, ['e', 'bf', { on: f.zone >= 0 ? 1 : 0, zone: f.zone, lock: Math.max(0, f.lock - now), wait: Math.max(0, f.rejoin - now), ...extra, v: 1 }]]);
  }

  /** Tells the whole room a fighter came or went, so labels can show their pips. */
  news(c, f) {
    const out = JSON.stringify([0, ['e', 'bf', { from: c.id, on: f.zone >= 0 ? 1 : 0, zone: f.zone, v: 1 }]]);
    for (const o of this.host.conns.values()) if (o !== c && o.hello) this.host.send(o, out);
  }

  /** The fighters in the room, for a player who just arrived or joined. */
  roster(c) {
    const list = [];
    for (const o of this.host.conns.values()) if (o !== c && this.in(o) && o.id) list.push([o.id, o.bf.zone, this.pips(o, Date.now())]);
    if (list.length) this.host.text(c, [0, ['e', 'bf', { list, v: 1 }]]);
  }

  mode(c, d, now) {
    const f = this.of(c);
    if (d.inside === 0 || d.inside === 1) {
      f.inside = d.inside;
      return this.check(c, null, now);
    }
    if (d.on) {
      if (f.zone >= 0) return this.reply(c, f, {}, now);
      if (now < f.rejoin) return this.reply(c, f, { why: 'cooldown' }, now);
      const zone = c.pos ? zoneAt(c.pos.x, c.pos.z) : -1;
      if (zone < 0 || (f.inside && !FIGHT.interiorsInBounds)) return this.reply(c, f, { why: 'zone' }, now);
      Object.assign(f, { zone, charges: new Array(FIGHT.charges).fill(0), hp: null, down: 0, shield: 0, hold: 0, lock: 0, outAt: 0, since: now, spot: null });
      const row = this.count(c, zone, 'joins', 1, now);
      if (row) row.peak = Math.max(row.peak, [...this.host.conns.values()].filter((o) => o.bf?.zone === zone).length);
      this.reply(c, f, {}, now);
      this.roster(c);
      this.news(c, f);
      this.round(zone).join(c, now);
      this.sync(zone, now, true);
      if (this.rounds.get(zone)?.ph === 'count') this.place(this.rounds.get(zone), now);
      return;
    }
    if (f.zone < 0) return this.reply(c, f, {}, now);
    if (now < f.lock || (f.down && now - f.down < FIGHT.downMax * 1000)) return this.reply(c, f, { why: 'lock' }, now);
    this.leave(c, f, now, null);
  }

  /** Takes c out of its fight; removed (why set) starts the rejoin cooldown. */
  leave(c, f, now, why) {
    if (f.timer) clearTimeout(f.timer);
    if (f.back) clearTimeout(f.back);
    this.close(c, f, now);
    const zone = f.zone;
    Object.assign(f, { zone: -1, timer: null, back: null, outAt: 0, hp: null, down: 0, shield: 0, hold: 0, lock: 0, spot: null });
    f.shots.clear();
    if (why) f.rejoin = now + FIGHT.rejoin * 1000;
    this.reply(c, f, why ? { why } : {}, now);
    this.news(c, f);
    this.out(c, zone, now);
  }

  /** c is out of zone's round. */
  out(c, zone, now) {
    const r = this.rounds.get(zone);
    if (!r) return;
    r.leave(c, now);
    this.sync(zone, now, true);
  }

  /** After a movement state (mode as packed) or an interior change: outside the zone starts the countdown, back inside stops it. */
  check(c, mode, now) {
    const f = c.bf;
    if (!f || f.zone < 0 || !c.pos) return;
    if (mode != null) f.mode = mode;
    const out = (f.inside && !FIGHT.interiorsInBounds) || AWAY.has(f.mode) || !inZone(ZONES[f.zone], c.pos.x, c.pos.z);
    if (out && !f.outAt && !(f.down && now - f.down < FIGHT.downMax * 1000)) {
      f.outAt = now;
      f.timer = setTimeout(() => {
        f.timer = null;
        if (f.outAt && f.zone >= 0 && this.host.conns.get(c.tid) === c) this.leave(c, f, Date.now(), 'out');
      }, FIGHT.outside * 1000);
    } else if (!out && f.outAt) {
      f.outAt = 0;
      if (f.timer) clearTimeout(f.timer);
      f.timer = null;
    }
  }

  /** Knocked out and not yet back, or inside the spawn shield: no hits taken; knocked out: no throws either. */
  down(f, now) {
    return f.down && now - f.down < FIGHT.downMax * 1000;
  }

  /** Whether throws count in zone's fight: not through a countdown (before the go) or the results. */
  armed(zone) {
    const ph = this.rounds.get(zone)?.ph;
    return ph !== 'count' && ph !== 'done';
  }

  shot(c, d, now) {
    const f = c.bf;
    if (typeof d.id !== 'string' || !d.id || d.id.length > 48 || f.shots.has(d.id) || !c.pos || this.down(f, now) || now < (f.hold || 0) || !this.armed(f.zone)) return;
    if (d.swing) {
      if (now - f.swing < SWING) return this.host.flag(c, 'fire', { w: 'swing' });
      f.swing = now;
    } else {
      const i = f.charges.findIndex((t) => t <= now);
      if (i < 0) return this.host.flag(c, 'ammo', { w: 'ball' });
      if (now - (f.thrown || 0) < FIGHT.cadence * JITTER * 1000) return this.host.flag(c, 'fire', { w: 'ball' });
      f.thrown = now;
      f.charges[i] = now + FIGHT.reload * SLACK * 1000;
    }
    this.count(c, f.zone, d.swing ? 'swings' : 'throws', 1, now);
    if (!d.swing) this.rounds.get(f.zone)?.throw(c);
    f.shield = 0;
    f.lock = now + FIGHT.exitLock * 1000;
    f.shots.set(d.id, { swing: !!d.swing, at: now, pos: { ...c.pos }, hit: new Set() });
    if (f.shots.size > KEEP) f.shots.delete(f.shots.keys().next().value);
    const out = d.swing ? { id: d.id, from: c.id, swing: 1, v: 1 } : { id: d.id, from: c.id, o: vec(d.o), dir: vec(d.dir), v: 1 };
    this.host.fanout(c, JSON.stringify([c.tid, ['e', 'shot', out]]));
  }

  hit(c, d, now) {
    const f = c.bf;
    const t = this.host.byId(d.target);
    const s = f.shots.get(String(d.shot ?? ''));
    let why = '';
    if (!t || t === c || !t.pos) why = 'target';
    else if (!this.in(t) || t.bf.zone !== f.zone) why = 'party';
    else if (!s) why = 'shot';
    else if (s.hit.has(t.tid)) why = 'twice';
    else if (now - s.at > TTL) why = 'late';
    else if (!c.view.has(t.tid)) why = 'view';
    else {
      const d2 = Math.min(dist2(s.pos, t.pos), dist2(c.pos, t.pos));
      const reach = s.swing ? FIGHT.reach + 3 : (FIGHT.speed * SPEED * (now - s.at)) / 1000 + REACH;
      if (d2 > reach * reach) why = 'range';
    }
    if (why) return why === 'party' || why === 'target' ? undefined : this.host.flag(c, 'hit', { why });
    const g = t.bf;
    if (this.down(g, now) || now < g.shield || this.down(f, now) || this.rounds.get(f.zone)?.ph !== 'live') return;
    s.hit.add(t.tid);
    f.lock = g.lock = now + FIGHT.exitLock * 1000;
    const hp = this.health(g, now);
    hp.left -= 1;
    hp.at = now;
    hp.base = hp.left;
    this.count(c, f.zone, 'hits', 1, now);
    const out = ['e', 'hit', { from: c.id, target: t.id, shot: String(d.shot).slice(0, 52), point: vec(d.point), dir: vec(d.dir), pips: Math.max(0, hp.left), ...(s.swing ? { swing: 1 } : {}), v: 1 }];
    this.both(c, t, c, out);
    if (hp.left <= 0) this.knock(t, c, now);
  }

  /** Sends msg from `from` to everyone who sees a or b, and to both but `skip`; `from` gets it as from the region (tid 0), since a client drops messages under its own tid. */
  both(a, b, from, msg, skip = null) {
    const out = JSON.stringify([from.tid, msg]);
    for (const tid of new Set([...a.seenBy, ...b.seenBy, a.tid, b.tid])) {
      const o = this.host.conns.get(tid);
      if (!o || o === skip) continue;
      if (o === from) this.host.text(o, [0, msg]);
      else this.host.send(o, out);
    }
  }

  /** Knocks t out by s: everyone who sees either is told; t also hears its respawn point, the zone's farthest from s. */
  knock(t, s, now) {
    const g = t.bf;
    this.count(s, g.zone, 'kos', 1, now);
    this.count(t, g.zone, 'downs', 1, now);
    g.hp = null;
    g.down = now;
    g.spawn = farthestSpawn(ZONES[g.zone], s.pos);
    if (g.timer) clearTimeout(g.timer);
    g.timer = null;
    g.outAt = 0;
    if (g.back) clearTimeout(g.back);
    g.back = setTimeout(() => {
      g.back = null;
      if (this.host.conns.get(t.tid) === t && g.down === now) this.spawn(t, Date.now());
    }, FIGHT.respawn * 1000);
    const ev = { from: t.id, by: s.id, name: t.name, v: 1 };
    this.both(s, t, t, ['e', 'out', ev], t);
    this.host.text(t, [0, ['e', 'out', { ...ev, at: g.spawn }]]);
    const r = this.rounds.get(g.zone);
    if (!r?.scoring) return;
    if (r.ko(s, t, now)) r.end('score', now) && this.finish(r);
    this.sync(g.zone, now, true);
  }

  /** Back from a knockout, FIGHT.respawn s after it (the client's word earlier is ignored): the shield starts with throws held for as long, charges and health are full, and the jump to the respawn point is allowed. */
  spawn(c, now) {
    const f = c.bf;
    if (!f.down || now - f.down < FIGHT.respawn * 1000) return;
    if (f.back) clearTimeout(f.back);
    f.back = null;
    f.down = 0;
    f.shield = f.hold = now + FIGHT.shield * 1000;
    f.charges.fill(0);
    f.hp = null;
    if (f.spawn) c.travel = { x: f.spawn[0], z: f.spawn[2], at: now };
    this.host.fanout(c, JSON.stringify([c.tid, ['e', 'spawn', { from: c.id, ms: FIGHT.shield * 1000, v: 1 }]]));
  }

  /** Health in pips from the vouched hits: FIGHT.regenAfter s after the last hit one pip comes back, then one every FIGHT.regenEvery s. */
  health(f, now) {
    const hp = (f.hp ||= { left: FIGHT.pips, base: FIGHT.pips, at: now });
    const since = (now - hp.at) / 1000;
    if (since >= FIGHT.regenAfter) hp.left = Math.min(FIGHT.pips, hp.base + 1 + Math.floor((since - FIGHT.regenAfter) / FIGHT.regenEvery));
    return hp;
  }

  pips(c, now) {
    return c.bf?.hp ? Math.max(0, this.health(c.bf, now).left) : FIGHT.pips;
  }

  /** A closing connection takes its fighter out quietly. */
  drop(c) {
    if (!this.in(c)) return;
    if (c.bf.timer) clearTimeout(c.bf.timer);
    if (c.bf.back) clearTimeout(c.bf.back);
    const now = Date.now(), zone = c.bf.zone;
    this.close(c, c.bf, now);
    c.bf.zone = -1;
    this.news(c, c.bf);
    this.out(c, zone, now);
  }
}
