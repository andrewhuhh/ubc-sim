// A shared room: a Region (server/region.js) more than one account may be in under rules of its own. The Region runs
// one SharedRoom beside its parties; a room's kind (ROOMS) is all that sets a residence unit apart from any later hub:
//   owner   the room belongs to the account in its name, who is always let in and whose leaving ends everyone's stay
//   entry   'invite' (guests come in on the owner's invite, held here) or 'open' (anyone, up to cap)
//   cap     accounts in the room at once, the owner included
//   seats   how many a seat key holds when it is not 1
//   mirror  whether joins, departures and catches go to the Discord activity log
//   channel the room's name in the chat log, the chat counts and the mirror (never an account)
// A region whose room has no kind is a plain room and none of this runs there.
//
// A unit (dorm visits, VISIT in src/net/protocol.js): the owner invites a friend or party member (POST /api/visit/invite,
// server/visit.js, which checks the friendship, the blocks and the ban; the room checks the rest). An invite is
// { id, guest, expires }, single use, one per guest, at most VISIT.invites outstanding and VISIT.rate a minute. Go
// (POST /api/visit/go) turns it into a place in the room for VISIT.admit ms, in which the guest connects with the room's
// pass (protocol.js passRoom: this object's id, never the owner's account). A guest who disconnects keeps the place for
// VISIT.grace (a reload), and one who says [0, ['e', 'visit', 'leave']] gives it up at once (their sockets close); so does the room when the owner disconnects, after which guests get ['e', 'visitend',
// { why: 'left', in: VISIT.notice }], invites are voided and the guests' sockets close with VISIT.close. A lease that
// ran out, a sold unit ('lease') or a home moved to another unit or building ('moved') ends the stay at once, as does
// the owner removing a guest ('removed') or a block between them ('blocked'). Guests get the server's copy of the home
// (homeOf) as [0, ['e', 'home', home]] after their hello and whenever it changes: the room reads the save again when
// the owner's client says so ([0, ['e', 'visit', 'home']]), every minute while guests are in, and when the lease is up.
// Seats: [0, ['e', 'seat', key | null]] claims or frees one, answered [0, ['e', 'seat', key, 1 | 0]]; a tab holds one
// seat, kept on its socket so it survives the object sleeping.
//
// Trace: every refusal, admission, notice, eviction and close writes one console.log line of JSON (trace below) for
// Workers Logs, tagged t: 'visit'. A line never names an account, a code, a name or the pass: a guest is `g`, a number
// the room hands out at Go (the owner is 0), kept with the room's state and meaning nothing outside this room.
//
// Everything is kept in the object's storage under KEY and timed by the Region's alarm (due), so it survives hibernation.
import { VISIT, HOME_ROOM, passRoom } from '../src/net/protocol.js';
import { keyLive } from '../src/economy/actions.js';
import { hungOf } from '../src/activities/residences/hung.js';
import { stored, economyOf } from './save.js';
import { presence } from './social.js';
import { serverMilestone } from './funnel.js';

const KEY = 'room';
const MINUTE = 60000;
const nonce = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('');

/** The kinds of shared room. A hub is one more row: { entry: 'open', cap, seats, mirror: true, channel }. */
export const ROOMS = {
  unit: { owner: true, entry: 'invite', cap: VISIT.cap, seats: VISIT.seats, mirror: false, channel: HOME_ROOM },
};

/** The kind of a room by its name, or null for a plain room. */
export const roomKind = (room) => (room?.startsWith(HOME_ROOM) ? ROOMS.unit : null);

/** Whether dorm visits are switched on: the one server flag (the VISITS var). Off, nothing is advertised and every visit call answers 'off'. */
export const visitsOn = (env) => env.VISITS === '1';

/**
 * The server's copy of an account's home for its room: { live (keyLive), lease (ms its lease ends, 0 when bought),
 * view } where view is what a visitor is sent, { unit, b, paint, dark, decor, gone, hung } as stored (hung: hung.js
 * hungOf). Never the locker, the lease dates or the recall.
 */
export async function homeOf(env, account, now = Date.now()) {
  const row = await env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(account).first();
  const home = row ? economyOf(stored(row)).home : null;
  if (!home?.unit) return { live: false, lease: 0, view: null };
  const view = { unit: home.unit };
  for (const k of ['b', 'paint', 'dark', 'decor', 'gone']) if (home[k] !== undefined) view[k] = home[k];
  view.hung = hungOf(home);
  return { live: keyLive(home, now), lease: home.own ? 0 : home.until || 0, view };
}

/** A kind's name in ROOMS, 'other' for one set by hand, null for a plain room. */
const kindName = (cfg) => (cfg ? Object.keys(ROOMS).find((k) => ROOMS[k] === cfg) ?? 'other' : null);

function draw(b, burst, ms, now) {
  b.left = Math.min(burst, b.left + (now - b.at) / ms);
  b.at = now;
  if (b.left < 1) return false;
  b.left -= 1;
  return true;
}

export class SharedRoom {
  /** host: the Region ({ ctx, env, conns, room, text(c, m), drop(ws), keep(c), arm() }). */
  constructor(host) {
    this.host = host;
    /** Whether visits are switched on: the Worker says so on every socket it hands over (X-Visits), and its calls come only while they are. */
    this.on = visitsOn(host.env);
    /** The time invites, graces and notices run on, in ms; tests replace it to step time by hand. */
    this.now = () => Date.now();
    /** A kind set by hand in place of the room name's (tests of a hub). */
    this.kind = null;
    this.st = null;
    this.polled = 0;
    this.asked = 0;
    host.ctx.blockConcurrencyWhile(async () => {
      this.st = (await host.ctx.storage.get(KEY)) ?? null;
      if (this.st?.room && !host.room) host.room = this.st.room;
    });
  }

  get cfg() {
    return this.kind ?? roomKind(this.host.room);
  }

  /** The owner's account, from the room's name. */
  get owner() {
    return this.cfg?.owner ? this.host.room.slice(HOME_ROOM.length + 1) : '';
  }

  /** The room's name wherever it is written down (chat log, chat counts, mirror): its kind's channel, else the room itself. */
  get channel() {
    return this.cfg?.channel ?? (this.host.room || 'world');
  }

  /** What the welcome advertises to every client, or null: { visits: 1 } while the flag is on. */
  get caps() {
    return this.on ? { visits: 1 } : null;
  }

  state() {
    return (this.st ||= { room: this.host.room, invites: [], members: {}, away: 0, end: null, rate: null, asks: {}, home: null, lease: 0 });
  }

  save() {
    if (!this.st) return;
    this.st.room ||= this.host.room;
    this.host.ctx.storage.put(KEY, this.st).catch((err) => console.error('shared room', String(err)));
    this.host.ctx.waitUntil?.(this.host.arm());
  }

  tabs(account) {
    return [...this.host.conns.values()].filter((c) => c.account === account);
  }

  /** The owner's tab that said hello, or null while the owner is out. */
  host1() {
    return this.tabs(this.owner).find((c) => c.hello) ?? null;
  }

  /** Accounts holding a place: the owner and every guest of a unit, the accounts connected in an open room. */
  count() {
    if (this.cfg?.owner) return 1 + Object.keys(this.st?.members || {}).length;
    return new Set([...this.host.conns.values()].map((c) => c.account || 'tid:' + c.tid)).size;
  }

  guests() {
    const m = this.st?.members || {};
    return [...this.host.conns.values()].filter((c) => m[c.account]);
  }

  /**
   * One line of the visit trace: { t: 'visit', ev, kind (ROOMS), guests (places held by guests as the line is written;
   * accounts connected in an open room), ...f }. ev and what f adds:
   *   refuse        at ('socket' | 'go'), why, g
   *   admit         g                                  Go took up an invite
   *   join          tid, g, ms                         a guest's socket came in
   *   seat_refused  seat, held, tid, g, ms
   *   visitend      why (null: a 'left' notice cancelled), in (ms), n (sockets told), and tid, g when it went to one guest
   *   evict         why ('left' | 'lease' | 'moved' | 'removed' | 'blocked' | 'leave' | 'grace' | 'no_show'), g, ms, tids
   *   close         code, why, tid, g, ms
   *   invite        op ('created' | 'expired' | 'voided' | 'refused'), n, out (invites outstanding), why
   * g: the guest's number in this room (0 the owner, null an account the room holds no place for); ms: since their Go.
   */
  trace(ev, f) {
    const st = this.st, cfg = this.cfg;
    console.log(JSON.stringify({ t: 'visit', ev, kind: kindName(cfg), guests: cfg && !cfg.owner ? this.count() : Object.keys(st?.members || {}).length, ...f }));
  }

  /** { g, ms } of an account for the trace. */
  who(account) {
    if (this.cfg?.owner && account === this.owner) return { g: 0, ms: null };
    const tag = this.st?.tags?.[account];
    return tag ? { g: tag[0], ms: this.now() - tag[1] } : { g: null, ms: null };
  }

  /** Traces a guest whose place is gone and forgets their number. */
  gone(account, why, tids = []) {
    this.trace('evict', { why, ...this.who(account), tids });
    if (this.st?.tags) delete this.st.tags[account];
  }

  push(account, kind, body) {
    this.host.ctx.waitUntil?.(presence(this.host.env).visit(account, kind, body).catch((err) => console.error('visit push', String(err))));
  }

  /** Why a new socket of `account` may not come in, or null. `visit` marks one that came by the room's pass, not its name. */
  admit(account, visit) {
    const why = this.admits(account, visit);
    if (why) this.trace('refuse', { at: 'socket', why, g: this.who(account).g });
    return why;
  }

  admits(account, visit) {
    const cfg = this.cfg;
    if (!cfg) return visit ? 'not_invited' : null;
    if (cfg.owner && !visit) return null;
    if (!this.on) return 'off';
    this.settle(this.now());
    if (cfg.entry === 'open') return this.tabs(account).length || this.count() < cfg.cap ? null : 'full';
    return this.st?.members[account] && !this.st.end ? null : 'not_invited';
  }

  /** A socket the room let in: the owner coming back cancels a 'left' notice, a guest takes up its place. */
  joined(c) {
    const st = this.st;
    if (!st || !this.cfg?.owner) return;
    if (c.account === this.owner) {
      if (!st.away && st.end?.why !== 'left') return;
      st.away = 0;
      if (st.end?.why === 'left') {
        st.end = null;
        const told = this.guests();
        for (const g of told) this.host.text(g, [0, ['e', 'visitend', null]]);
        this.trace('visitend', { why: null, in: 0, n: told.length });
      }
    } else if (st.members[c.account]) {
      st.members[c.account] = { off: 0 };
      this.trace('join', { tid: c.tid, ...this.who(c.account) });
      this.host.ctx.waitUntil?.(Promise.all([serverMilestone(this.host.env, [c.account], 'guest'), serverMilestone(this.host.env, [this.owner], 'host')]));
    } else return;
    this.save();
  }

  /** A guest's first hello: the home as the server holds it, and a notice already running. */
  greet(c) {
    const st = this.st;
    if (!st?.members[c.account]) return;
    if (st.home) this.host.text(c, [0, ['e', 'home', st.home]]);
    if (st.end) {
      const left = Math.max(0, st.end.at - this.now());
      this.host.text(c, [0, ['e', 'visitend', { why: st.end.why, in: left }]]);
      this.trace('visitend', { why: st.end.why, in: left, n: 1, tid: c.tid, g: this.who(c.account).g });
    }
  }

  /** A socket closed: the owner's last starts the room's grace when anyone is in or invited, a guest's last its own. */
  drop(c) {
    const st = this.st;
    if (!st || !this.cfg?.owner || this.tabs(c.account).length) return;
    const now = this.now();
    if (c.account === this.owner) {
      if (!Object.keys(st.members).length && !st.invites.length) return;
      st.away ||= now;
    } else if (st.members[c.account]) st.members[c.account] = { off: now };
    else return;
    this.save();
  }

  /** ['e', 'seat', key | null] and ['e', 'visit', 'leave' | 'home'] from a client. */
  message(c, msg) {
    const cfg = this.cfg;
    if (!cfg || !this.on) return;
    if (msg[1] === 'seat') {
      const key = msg[2];
      if (key == null) {
        if (c.seat) this.host.keep(Object.assign(c, { seat: null }));
        return;
      }
      if (typeof key !== 'string' || !VISIT.seatKey.test(key)) return;
      let held = 0;
      for (const o of this.host.conns.values()) if (o !== c && o.seat === key) held++;
      const ok = held < (cfg.seats?.[key] ?? 1);
      if (ok && c.seat !== key) this.host.keep(Object.assign(c, { seat: key }));
      this.host.text(c, [0, ['e', 'seat', key, ok ? 1 : 0]]);
      if (!ok) this.trace('seat_refused', { seat: key, held, tid: c.tid, ...this.who(c.account) });
    } else if (msg[2] === 'leave') {
      if (!this.st?.members[c.account]) return;
      const out = this.tabs(c.account);
      delete this.st.members[c.account];
      for (const o of out) this.close(o, 'leave');
      this.gone(c.account, 'leave', out.map((o) => o.tid));
      this.save();
    } else if (msg[2] === 'home') {
      const now = this.now();
      if (c.account !== this.owner || !this.st || now - this.asked < VISIT.home) return;
      this.asked = now;
      this.host.ctx.waitUntil?.(this.refresh());
    }
  }

  /** Reads the owner's home again and takes it; a failed read changes nothing. */
  async refresh() {
    if (!this.st || !this.cfg?.owner) return;
    const h = await homeOf(this.host.env, this.owner, this.now()).catch((err) => (console.error('visit home', String(err)), null));
    if (h) this.take(h);
    else if (this.st.lease && this.st.lease <= this.now()) this.st.lease = this.now() + MINUTE;
  }

  /** Takes a fresh copy of the home: a dead key or another unit or building ends every stay, a change goes to the guests. */
  take(h) {
    const st = this.state(), was = st.home;
    if (!h.live) return this.end('lease', 0);
    st.lease = h.lease;
    st.home = h.view;
    if (was && (was.unit !== h.view.unit || was.b !== h.view.b)) return this.end('moved', 0);
    if (JSON.stringify(was) !== JSON.stringify(h.view)) for (const g of this.guests()) this.host.text(g, [0, ['e', 'home', h.view]]);
    this.save();
  }

  /** Ends every guest's stay in `ms` and voids the invites. */
  end(why, ms) {
    const st = this.state(), now = this.now();
    const void_ = st.invites.splice(0);
    for (const v of void_) this.push(v.guest, 'void', { id: v.id });
    if (void_.length) this.trace('invite', { op: 'voided', n: void_.length, out: 0, why });
    if (why !== 'left') st.home = null;
    st.away = 0;
    if (Object.keys(st.members).length) {
      st.end = { why, at: now + ms };
      const told = this.guests();
      for (const g of told) this.host.text(g, [0, ['e', 'visitend', { why, in: ms }]]);
      this.trace('visitend', { why, in: ms, n: told.length });
      if (ms <= 0) this.evict(why);
    }
    this.save();
  }

  /** Closes every guest's sockets and frees their places. */
  evict(why) {
    const st = this.st, out = this.guests(), put = Object.keys(st.members);
    st.members = {};
    st.end = null;
    for (const g of out) this.close(g, why);
    for (const account of put) this.gone(account, why, out.filter((c) => c.account === account).map((c) => c.tid));
  }

  close(c, why) {
    this.trace('close', { code: VISIT.close, why, tid: c.tid, ...this.who(c.account) });
    try { c.ws.close(VISIT.close, 'visit over'); } catch {}
    this.host.drop(c.ws);
  }

  /** Runs everything whose time has come: lapsed invites and places, the owner's grace, a notice that ran out. */
  settle(now) {
    const st = this.st;
    if (!st) return;
    let changed = false;
    const live = st.invites.filter((v) => v.expires > now);
    if (live.length !== st.invites.length) {
      const n = st.invites.length - live.length;
      changed = !!(st.invites = live);
      this.trace('invite', { op: 'expired', n, out: live.length });
    }
    for (const [k, at] of Object.entries(st.asks)) if (now - at >= VISIT.ask) changed = delete st.asks[k];
    for (const [account, m] of Object.entries(st.members)) {
      if (!m.off || this.tabs(account).length || now < (m.until ?? m.off + VISIT.grace)) continue;
      delete st.members[account];
      this.gone(account, m.until ? 'no_show' : 'grace');
      changed = true;
    }
    if (st.end && now >= st.end.at) changed = !this.evict(st.end.why);
    if (st.away && now - st.away >= VISIT.grace) return this.end('left', VISIT.notice);
    if (changed) this.save();
  }

  /** When the Region's alarm must next run for the room (ms), or null. */
  due() {
    const st = this.st;
    if (!st) return null;
    const at = [];
    if (st.away) at.push(st.away + VISIT.grace);
    if (st.end) at.push(st.end.at);
    const members = Object.values(st.members);
    for (const m of members) if (m.off) at.push(m.until ?? m.off + VISIT.grace);
    if (st.lease && members.length) at.push(st.lease);
    return at.length ? Math.min(...at) : null;
  }

  /** The Region's alarm: settles, and reads the home again when the lease is up or a minute has passed with guests in. */
  async alarm() {
    const now = this.now(), st = this.st;
    if (!st) return;
    this.settle(now);
    if (!Object.keys(st.members).length) return;
    if ((st.lease && now >= st.lease) || (this.guests().length && now - this.polled >= MINUTE)) {
      this.polled = now;
      await this.refresh();
    }
  }

  /** RPC (server/visit.js invite): the owner invites `guest` ({ account, code }); `h` is homeOf(owner). Answers { ok, id, expires } or { ok: false, err }. */
  invite(guest, h) {
    const no = (err) => (this.trace('invite', { op: 'refused', n: 1, out: this.st?.invites.length ?? 0, why: err }), { ok: false, err }), cfg = this.cfg, now = this.now();
    if (cfg?.entry !== 'invite') return no('not_home');
    this.settle(now);
    const who = this.host1();
    if (!who || !h?.live) return no('not_home');
    this.take(h);
    const st = this.state(), old = st.invites.findIndex((v) => v.guest === guest.account);
    if (old < 0 && st.invites.length >= VISIT.invites) return no('outstanding');
    if (!st.members[guest.account] && this.count() >= cfg.cap) return no('full');
    if (!draw((st.rate ||= { at: now, left: VISIT.rate.burst }), VISIT.rate.burst, VISIT.rate.ms, now)) return (this.save(), no('rate'));
    if (old >= 0) {
      this.push(guest.account, 'void', { id: st.invites.splice(old, 1)[0].id });
      this.trace('invite', { op: 'voided', n: 1, out: st.invites.length, why: 'replaced' });
    }
    const v = { id: nonce() + this.host.ctx.id.toString(), guest: guest.account, expires: now + VISIT.ttl };
    st.invites.push(v);
    this.trace('invite', { op: 'created', n: 1, out: st.invites.length });
    this.save();
    this.push(guest.account, 'invite', { id: v.id, from: [who.code, who.name], expires: v.expires });
    return { ok: true, id: v.id, expires: v.expires };
  }

  /** RPC (server/visit.js ask): `from` ({ account, code, name }), a friend, asks the owner to have them over. */
  ask(from) {
    const no = (err) => ({ ok: false, err }), now = this.now();
    this.settle(now);
    if (this.cfg?.entry !== 'invite' || !this.host1()) return no('away');
    const st = this.state();
    if (now - (st.asks[from.account] ?? -Infinity) < VISIT.ask) return no('rate');
    st.asks[from.account] = now;
    this.save();
    this.push(this.owner, 'ask', { from: [from.code, from.name] });
    return { ok: true };
  }

  /** RPC (server/visit.js go): `account` takes up invite `id`. Answers { ok, room, owner: [code, name], home } or { ok: false, err }. */
  async go(id, account) {
    const no = (err) => (this.trace('refuse', { at: 'go', why: err, g: this.who(account).g }), { ok: false, err });
    if (this.cfg?.entry !== 'invite' || !this.st) return no('expired');
    this.host.blocks.delete(this.owner);
    const [blocked, h] = await Promise.all([this.host.blocked(this.owner), homeOf(this.host.env, this.owner, this.now()).catch(() => null)]);
    const now = this.now(), cfg = this.cfg;
    this.settle(now);
    const st = this.state(), find = () => st.invites.findIndex((v) => v.id === id && v.guest === account);
    if (find() < 0) return no('expired');
    if (blocked.has(account)) {
      this.unvite(account, 'blocked');
      return no('blocked');
    }
    const who = this.host1();
    if (!who || st.away || st.end) return no('gone');
    if (h) this.take(h);
    if (find() < 0 || !st.home) return no('gone');
    if (!st.members[account] && this.count() >= cfg.cap) return no('full');
    st.invites.splice(find(), 1);
    if (!this.tabs(account).length) st.members[account] = { off: now, until: now + VISIT.admit };
    if (st.members[account]) {
      const tags = (st.tags ||= {});
      tags[account] = [tags[account]?.[0] ?? (st.seq = (st.seq || 0) + 1), now];
    }
    this.trace('admit', { g: this.who(account).g });
    this.save();
    return { ok: true, room: passRoom(this.host.ctx.id.toString()), owner: [who.code, who.name], home: st.home };
  }

  /** Voids the invite held for `account`, telling them. */
  unvite(account, why) {
    const st = this.st, i = st ? st.invites.findIndex((v) => v.guest === account) : -1;
    if (i < 0) return;
    this.push(account, 'void', { id: st.invites.splice(i, 1)[0].id });
    this.trace('invite', { op: 'voided', n: 1, out: st.invites.length, why });
    this.save();
  }

  /** RPC (server/visit.js remove, server/social.js on a block): puts a guest out at once ('removed' | 'blocked'); a block voids their invite too. Answers whether they were in. */
  remove(account, why = 'removed') {
    const st = this.st;
    if (!st) return false;
    if (why === 'blocked') this.unvite(account, why);
    if (!st.members[account]) return false;
    const out = this.tabs(account);
    delete st.members[account];
    this.trace('visitend', { why, in: 0, n: out.length, g: this.who(account).g });
    for (const c of out) {
      this.host.text(c, [0, ['e', 'visitend', { why, in: 0 }]]);
      this.close(c, why);
    }
    this.gone(account, why, out.map((c) => c.tid));
    this.save();
    return true;
  }
}
