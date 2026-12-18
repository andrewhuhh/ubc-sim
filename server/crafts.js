// The hidden aircraft, run by the Region (server/region.js) like the charter hulls (server/hulls.js): one record per
// craft away from home (world/craftdata.js: [i, mode, x, y, z, a, pitch, roll, vx, vy, vz, w, t, pilot, g]) and who
// holds each of its seats, so everyone in the room, late joiners included, sees a flown craft in one place and its seats
// change hands in one order. Every event is refused while the craft are closed (CRAFT_OPEN, or the Worker's CRAFT_OPEN
// var '1' for tests and wrangler dev).
//
// From a client: ['e', 'seat', [i, seat, 1]] takes seat `seat` of craft i (seat 0 is the controls), granted when it is
// free, the claimer holds no seat in another craft and the region last placed them within HOME.reach m of a door (any:
// the cabin is one space) or of that seat; ['e', 'seat', [i, seat, 2]] boards from outside, the region picking the seat
// (craftdata boardSeat: the controls while free, else `seat`, else the first free one), so of two players boarding an
// empty craft at once the first flies it and the second rides; ['e', 'seat', [i, seat, 0]] leaves it. CLAIMS.burst per connection, then one per CLAIMS.ms. The pilot
// sends ['e', 'craft', [i, x, y, z, a, pitch, roll, vx, vy, vz, w, g]] about ten a second in flight and one a second at
// rest (net/craftnet.js), g the height the craft rests at over the surface under it (world/craftdata.js restOn).
//
// To a client, from tid 0: ['e', 'craft', record] when a pilot takes or loses the controls, a craft settles, parks or
// goes home (to the whole room), and as the pilot flies (each tick to those within RT.viewLeave of it, every FAR ms to
// those within RANGE, never to the pilot); a claim or a refused report is answered with the record the region holds.
// ['e', 'crew', [i, tid of seat 0, tid of seat 1, ...]] (0 for a free seat) to the whole room whenever a seat changes
// hands, and to the claimer when a claim is refused. After a hello: ['e', 'crafts', [record, ...]] while any craft is
// away from home and ['e', 'crew', ...] for each craft with anyone seated.
//
// Movement states: a seated player sends drive = [i, CABIN, seat, c0, c1, c2] (Crafts.state): dropped and flagged
// rt_craft_seat unless they hold that seat (one naming the seat they left or changed from, for HOME.stale ms after, is
// only dropped: it was sent before the change reached them), and dropped unless their position is within reach of the seat in the pose the
// record gives; while seated the movement budget runs at CRAFT_TOP (Region.move).
//
// A player whose socket closed in a seat (a reload, an update, a crash) is kept for BACK.ms by account. The next hello
// from that account here, once, is told ['e', 'cabin', [i, seat]] while that seat is still free on a craft away from home
// or ['e', 'cabin', [-1, x, z]] (where the region last had them, for the client's nearest landing).
import { RT, stateDrive } from '../src/net/protocol.js';
import { CRAFT_OPEN } from '../src/core/flags.js';
import { HARD, within } from '../src/world/bounddata.js';
import { seaAt } from '../src/activities/fishing/offshore.js';
import { CRAFTS, SHAPE, FLIGHT, FLOAT, PARKED, FLOWN, SETTLING, SETTLE, HOME, CABIN, REC, SKY, craftPose, homePose, toWorld, restOn, boardSeat } from '../src/world/craftdata.js';

const KEY = 'crafts';
const BOUND = 1e5;
/** A flown record is stored every SAVE ms, sent every FAR ms to those out of view within RANGE m, and sent back to a refused pilot at most every ECHO ms. */
const SAVE = 5000;
const FAR = 1000;
const ECHO = 1000;
export const RANGE = 4000;
/** Seat claims and releases: CLAIMS.burst per connection, then one per CLAIMS.ms. */
const CLAIMS = { burst: 4, ms: 2000 };
/** A craft at rest is moving under REST m/s; at rest, a floatplane is on the sea or within REST_Y m of the surface it reports. */
const REST = 0.5, REST_Y = 1;
/** A seat holder's movement states may come from a seat that moved this many seconds of the craft's speed since. */
const LAG = 0.3;
/** A seat holder that sends a state outside any cabin this long (ms) after taking the seat has left it. */
const OUT = 1500;
const TAU = Math.PI * 2;
/** The fastest a seated player may move (m/s): the fastest craft, with the region's slack. */
export const CRAFT_TOP = Math.max(...FLIGHT.map((f) => f.top)) * HOME.slack;
/** Who left from a seat is kept BACK.ms, stored under BACK.key. */
export const BACK = { ms: 180000, key: 'cabin', settle: 20000 };
const _p = {}, _w = [0, 0, 0];

/** Whether the craft are open on this Worker. */
export const craftsOpen = (env) => CRAFT_OPEN || env?.CRAFT_OPEN === '1';

export class Crafts {
  /** move: the region's movement budget (MOVE: span and grace, in seconds), which a flown craft's path is held to as a player's is. */
  constructor(region, move) {
    this.region = region;
    this.move = move;
    this.open = craftsOpen(region.env);
    this.recs = CRAFTS.map(() => null);
    this.seats = CRAFTS.map((c) => SHAPE[c.kind].seats.map(() => 0));
    this.meta = CRAFTS.map(() => ({ at: 0, bank: 0, seen: 0, saved: 0, far: 0, echo: 0, dirty: false }));
    this.timer = null;
    /** account → { i, seat, x, z, at }: who left from craft i's seat, for BACK.ms. */
    this.left = new Map();
  }

  /** Takes the stored records and seats back after the object slept or restarted; seats only for sockets still here. */
  load(stored) {
    if (!stored || !Array.isArray(stored.recs)) return;
    const now = Date.now();
    stored.recs.forEach((rec, i) => {
      if (i >= this.recs.length || !Array.isArray(rec) || rec.length !== REC || rec[0] !== i || !rec.every(Number.isFinite)) return;
      this.recs[i] = rec;
      this.meta[i].at = now;
      this.meta[i].seen = now;
    });
    (stored.seats || []).forEach((row, i) => {
      if (!Array.isArray(row) || i >= this.seats.length) return;
      row.forEach((tid, k) => {
        if (k < this.seats[i].length && Number.isInteger(tid) && tid > 0 && this.region.conns.has(tid)) this.seats[i][k] = tid;
      });
    });
    this.watch();
  }

  save() {
    const now = Date.now();
    for (const m of this.meta) m.saved = now;
    const any = this.recs.some(Boolean) || this.seats.some((r) => r.some(Boolean));
    this.region.ctx.waitUntil?.(any ? this.region.ctx.storage.put(KEY, { recs: this.recs, seats: this.seats }) : this.region.ctx.storage.delete(KEY));
  }

  loadLeft(stored, now = Date.now()) {
    if (!Array.isArray(stored)) return;
    for (const e of stored) {
      if (!Array.isArray(e) || typeof e[0] !== 'string' || !e[0]) continue;
      const [account, i, seat, x, z, at] = e;
      if (Number.isInteger(i) && i >= 0 && i < this.recs.length && Number.isInteger(seat) && [x, z, at].every(Number.isFinite) && now - at <= BACK.ms) this.left.set(account, { i, seat, x, z, at });
    }
  }

  saveLeft(now) {
    for (const [k, e] of this.left) if (now - e.at > BACK.ms) this.left.delete(k);
    const rows = [...this.left].map(([k, e]) => [k, e.i, e.seat, e.x, e.z, e.at]);
    this.region.ctx.waitUntil?.(rows.length ? this.region.ctx.storage.put(BACK.key, rows) : this.region.ctx.storage.delete(BACK.key));
  }

  /** Craft i's record, at home (t 0, y NaN) when the region holds none. */
  rec(i) {
    return this.recs[i] || homeRec(i);
  }

  /** The records away from home, each brought up to now. */
  list(now) {
    this.sweep(now);
    return this.recs.filter(Boolean);
  }

  crew(i) {
    return [0, ['e', 'crew', [i, ...this.seats[i]]]];
  }

  /** A connection said hello: it is sent the records away from home and who sits where, then told where to come back to. */
  greet(c, now) {
    if (!this.open) return;
    const away = this.list(now);
    if (away.length) this.region.text(c, [0, ['e', 'crafts', away]]);
    this.seats.forEach((row, i) => {
      if (row.some(Boolean)) this.region.text(c, this.crew(i));
    });
    this.welcomeBack(c, now);
  }

  /**
   * A hello from an account that left a seat within BACK.ms: once, it is given that seat back while it is free on a craft
   * away from home (with BACK.settle ms more before a state outside the cabin frees it, while the game loads), else told
   * where it was.
   */
  welcomeBack(c, now) {
    const e = c.account && this.left.get(c.account);
    if (!e) return;
    this.left.delete(c.account);
    this.saveLeft(now);
    if (now - e.at > BACK.ms) return;
    const runs = !!this.recs[e.i] && e.seat < this.seats[e.i].length && !this.seats[e.i][e.seat] && !this.seats.some((row) => row.includes(c.tid));
    this.region.text(c, [0, ['e', 'cabin', runs ? [e.i, e.seat] : [-1, Math.round(e.x * 10) / 10, Math.round(e.z * 10) / 10]]]);
    if (!runs) return;
    craftPose(this.recs[e.i], now, _p);
    c.travel = { x: _p.x, z: _p.z, at: now };
    this.take(c, e.i, e.seat, now + BACK.settle);
  }

  /** Sends craft i's record and crew to the whole room and stores them. */
  all(i, crew = false) {
    const out = JSON.stringify([0, ['e', 'craft', this.rec(i)]]), seats = crew && JSON.stringify(this.crew(i));
    for (const o of this.region.conns.values()) {
      if (!o.hello) continue;
      this.region.send(o, out);
      if (seats) this.region.send(o, seats);
    }
    this.meta[i].dirty = false;
    this.save();
    this.watch();
  }

  tell(c, i) {
    this.region.text(c, [0, ['e', 'craft', this.rec(i)]]);
    this.region.text(c, this.crew(i));
  }

  /** The nearest spot (seat k of craft i in pose p, or with doors any door: the cabin is one space) connection c's last placed position is within reach of, or null. */
  near(c, i, k, p, reach, doors = false) {
    if (!c.pos || !c.mv) return null;
    const S = SHAPE[CRAFTS[i].kind], spots = [S.seats[k]];
    if (doors) spots.push(...S.doors);
    let best = null, near = Infinity;
    for (const s of spots) {
      toWorld(Number.isFinite(p.y) ? p : { ...p, y: 0 }, s.lx, s.ly, s.lz, _w);
      const h = Math.hypot(c.pos.x - _w[0], c.pos.z - _w[2]);
      if (h <= reach && h < near && (!Number.isFinite(p.y) || Math.abs(c.pos.y - _w[1]) <= reach)) [best, near] = [s, h];
    }
    return best;
  }

  /**
   * The pilot lets go of craft i: it settles straight down from the pilot's last report onto `g`, the surface the pilot
   * reported under that spot (the ground, a roof or the water), or parks there at once when it was at rest on it. It never
   * glides on past the report, where the surface under it could be another one (a hill, the shore, a building).
   */
  lose(i, now) {
    const r = this.recs[i];
    this.seats[i][0] = 0;
    if (!r) return this.all(i, true);
    const g = Number.isFinite(r[14]) ? r[14] : r[3], still = Math.hypot(r[8], r[9], r[10]) < REST && Math.abs(r[11]) < 0.01;
    this.recs[i] = still && Math.abs(r[3] - g) < REST_Y ? [i, PARKED, r[2], g, r[4], r[5], 0, 0, 0, 0, 0, 0, now, 0, g] : [i, SETTLING, r[2], r[3], r[4], r[5], r[6], r[7], 0, 0, 0, 0, now, 0, g];
    this.meta[i].seen = now;
    this.all(i, true);
  }

  /** How long (ms) a settling record takes to park: its coast, or its sink to the ground when that is longer. */
  settleMs(r) {
    const drop = Number.isFinite(r[14]) ? Math.max(0, r[3] - r[14]) / SETTLE.sink : 0;
    return Math.max(SETTLE.coast, drop) * 1000;
  }

  /**
   * Brings every record up to now: controls whose pilot is gone or silent HOME.stale ms are lost, a settling craft that
   * came to rest is parked there, and one parked away from home with nobody seated and nobody within HOME.pad m for
   * HOME.ms goes home. A craft with anyone in a seat never goes home.
   */
  sweep(now) {
    for (let i = 0; i < this.recs.length; i++) {
      for (let k = 0; k < this.seats[i].length; k++) if (this.seats[i][k] && !this.region.conns.get(this.seats[i][k])?.hello) this.seats[i][k] = 0;
      const r = this.recs[i], m = this.meta[i];
      if (!r) continue;
      if (r[1] === FLOWN) {
        if (this.seats[i][0] === r[13] && this.region.conns.get(r[13])?.hello && now - m.at <= HOME.stale) continue;
        this.lose(i, now);
      } else if (r[1] === SETTLING) {
        const end = r[12] + this.settleMs(r);
        if (now < end) continue;
        craftPose(r, end, _p);
        this.recs[i] = [i, PARKED, _p.x, Number.isFinite(r[14]) ? r[14] : _p.y, _p.z, _p.a, 0, 0, 0, 0, 0, 0, end, 0, r[14]];
        m.seen = now;
        this.all(i);
      } else {
        craftPose(r, now, _p);
        let held = this.seats[i].some(Boolean);
        if (!held) for (const o of this.region.conns.values()) if (o.pos && Math.hypot(o.pos.x - _p.x, o.pos.z - _p.z) <= HOME.pad) { held = true; break; }
        if (held) m.seen = now;
        else if (now - Math.max(m.seen, r[12]) >= HOME.ms) {
          this.recs[i] = null;
          this.all(i);
        }
      }
    }
  }

  /** Wakes for the next lost pilot or craft coming to rest, while there is one to wait for. */
  watch() {
    if (this.timer || !this.recs.some((r) => r && r[1] !== PARKED)) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.sweep(this.region.clock());
      this.watch();
    }, 500);
  }

  /** The room's minute: the check that sends an empty craft home. */
  minute(now) {
    if (this.recs.some(Boolean)) this.sweep(now);
  }

  /** Frees every seat connection c holds; `back` keeps who left for BACK.ms (a socket that closed). */
  unseat(c, now, back = false) {
    for (let i = 0; i < this.seats.length; i++) {
      const k = this.seats[i].indexOf(c.tid);
      if (k < 0) continue;
      if (back && c.account) {
        const x = c.pos?.x ?? this.rec(i)[2], z = c.pos?.z ?? this.rec(i)[4];
        this.left.set(c.account, { i, seat: k, x, z, at: now });
        this.saveLeft(now);
      }
      this.seats[i][k] = 0;
      c.swapped = { i, k, at: now };
      if (k === 0 && this.recs[i]?.[1] === FLOWN && this.recs[i][13] === c.tid) this.lose(i, now);
      else this.all(i, true);
    }
    c.cabin = null;
  }

  /** Connection c was sent back to the fountain (Region.back): it leaves its seat. */
  home(c) {
    this.unseat(c, this.region.clock());
  }

  /** A connection closed: its seats are freed, its pilot's craft settles, and it is kept to come back for BACK.ms. */
  drop(c) {
    this.unseat(c, this.region.clock(), true);
  }

  message(c, type, d, now) {
    if (!this.open) return;
    const i = Array.isArray(d) ? d[0] : -1;
    if (!Number.isInteger(i) || i < 0 || i >= this.recs.length) return;
    this.sweep(now);
    if (type === 'seat') this.seat(c, i, d[1], d[2] === 1 || d[2] === 2, now, d[2] === 2);
    else this.report(c, i, d, now);
  }

  seat(c, i, k, claim, now, board = false) {
    if (!Number.isInteger(k) || k < 0 || k >= this.seats[i].length) return;
    if (!draw((c.cseats ||= { at: now, left: CLAIMS.burst }), CLAIMS.burst, CLAIMS.ms, now)) return;
    const row = this.seats[i];
    if (claim && board && !row.includes(c.tid)) k = boardSeat(row, k);
    if (!claim) {
      if (row[k] !== c.tid) return;
      row[k] = 0;
      c.cabin = null;
      c.swapped = { i, k, at: now };
      if (k === 0 && this.recs[i]?.[1] === FLOWN) return this.lose(i, now);
      return this.all(i, true);
    }
    const r = this.rec(i), p = craftPose(r, now, _p);
    const other = this.seats.some((s, j) => j !== i && s.includes(c.tid));
    const spot = k >= 0 && !row[k] && !other && this.near(c, i, k, p, HOME.reach + LAG * Math.hypot(r[8], r[9], r[10]), true);
    if (!spot) return this.tell(c, i);
    this.take(c, i, k, now, spot);
  }

  /**
   * Seats connection c in seat k of craft i (leaving any other seat of it); seat 0 makes it the pilot. at: when its states
   * may first leave the cabin. spot: the door or seat c claimed from, whose height above the craft's origin puts a craft
   * taken from home (whose height the region doesn't hold) at c's feet less that height.
   */
  take(c, i, k, at, spot = null) {
    const row = this.seats[i], now = this.region.clock(), was = row.indexOf(c.tid), r = this.rec(i), p = craftPose(r, now, {});
    if (was >= 0) {
      row[was] = 0;
      c.swapped = { i, k: was, at: now };
      if (was === 0 && this.recs[i]?.[1] === FLOWN) {
        row[k] = c.tid;
        c.cabin = { i, k, at };
        return this.lose(i, now);
      }
    }
    row[k] = c.tid;
    c.cabin = { i, k, at };
    if (k === 0) {
      const y = Number.isFinite(p.y) ? p.y : (c.pos?.y ?? 0) - (spot?.ly ?? 0);
      const g = Number.isFinite(r[14]) ? r[14] : y;
      const keep = r[1] === SETTLING ? Math.max(0, 1 - (now - r[12]) / 1000 / SETTLE.coast) : 0;
      this.recs[i] = [i, FLOWN, p.x, y, p.z, p.a, p.pitch, p.roll, r[8] * keep, 0, r[10] * keep, r[11] * keep, now, c.tid, g];
      Object.assign(this.meta[i], { at: now, bank: 0, seen: now, echo: 0 });
    }
    this.all(i, true);
  }

  /** Sends a refused pilot the record the region holds, at most once per ECHO ms. */
  refuse(c, i, now, kind, detail) {
    const m = this.meta[i];
    if (kind) this.region.flag(c, kind, detail);
    if (now - m.echo < ECHO) return;
    m.echo = now;
    this.region.text(c, [0, ['e', 'craft', this.rec(i)]]);
  }

  /**
   * The pilot's report: taken when it is finite, within the craft's speeds, climb, sink and turn rate times HOME.slack,
   * no farther from the last record than the time since allows (the players' movement budget at those rates), inside
   * HARD, a floatplane at rest only on the sea or on the surface it reports, and its pilot still in the seat.
   */
  report(c, i, d, now) {
    const r = this.recs[i], m = this.meta[i];
    if (!r || r[1] !== FLOWN || r[13] !== c.tid || this.seats[i][0] !== c.tid || d.length < 12) return;
    const [, x, y, z, a, pitch, roll, vx, vy, vz, w, said] = d;
    if (![x, y, z, a, pitch, roll, vx, vy, vz, w, said].every((v) => Number.isFinite(v) && Math.abs(v) < BOUND) || Math.abs(pitch) > Math.PI || Math.abs(roll) > Math.PI) return;
    if (y > SKY.ceiling) return this.refuse(c, i, now);
    const g = this.ground(i, x, z, y, said);
    const kind = CRAFTS[i].kind, F = FLIGHT[kind], s = HOME.slack;
    const top = F.top * s, up = F.climb * s, down = F.sink * s, turn = (kind === FLOAT ? F.turn : F.yaw) * s, sp = Math.hypot(vx, vz);
    if (sp > top || vy > up || -vy > down || Math.abs(w) > turn) return this.refuse(c, i, now, 'craft_speed', { i, v: r1(sp), vy: r1(vy), w: Math.round(w * 100) / 100, top });
    const bank = Math.min(this.move.span, m.bank + Math.max(0, now - r[12]) / 1000);
    const h = Math.hypot(x - r[2], z - r[4]), dy = Math.abs(y - r[3]), da = Math.abs(((((a - r[5]) % TAU) + TAU + Math.PI) % TAU) - Math.PI);
    const need = Math.max(h / top, dy / Math.max(up, down), da / turn);
    if (need > bank + this.move.grace) return this.refuse(c, i, now, h > top * this.move.span || dy > Math.max(up, down) * this.move.span ? 'craft_teleport' : 'craft_speed', { i, h: Math.round(h), dy: Math.round(dy), a: Math.round(da * 100) / 100, top });
    if (!within(HARD, x, z)) return this.refuse(c, i, now);
    const rest = sp < REST && Math.abs(vy) < REST;
    if (kind === FLOAT && rest && !seaAt(x, z) && Math.abs(y - g) > REST_Y) return this.refuse(c, i, now);
    Object.assign(_p, { x, y, z, a, pitch, roll });
    if (!this.near(c, i, 0, _p, HOME.reach + LAG * Math.hypot(sp, vy))) return this.refuse(c, i, now);
    this.recs[i] = [i, FLOWN, x, y, z, a, pitch, roll, vx, vy, vz, w, now, c.tid, g];
    Object.assign(m, { at: now, bank: bank - need, seen: now, dirty: true });
    if (Date.now() - m.saved >= SAVE) this.save();
    this.region.schedule();
  }

  /**
   * The surface height (origin at rest) a pilot's report says lies under craft i at (x, z), as the region keeps it: the
   * water's exactly over the sea, else held between the lowest dry ground and the tallest roof in the play area and no
   * higher than the craft itself, so a settling craft always comes down, never sinks without end and never parks above
   * the sea.
   */
  ground(i, x, z, y, said) {
    const lo = restOn(i, SKY.ground[0], false), hi = restOn(i, SKY.ground[1], false);
    if (seaAt(x, z)) return restOn(i, SKY.water, true);
    return Math.max(lo, Math.min(said, hi, y + REST_Y));
  }

  /**
   * A movement state from c, before the movement checks: false when it must not be relayed. One naming a cabin seat
   * (drive = [i, CABIN, seat, ...]) passes only from that seat's holder (anyone else is flagged craft_seat) standing
   * where the seat is; it marks c seated (c.cabin), which the movement budget lets move at CRAFT_TOP. A seat holder's
   * state outside the cabin, OUT ms after the claim, leaves the seat.
   */
  state(c, dv, now) {
    if (stateDrive(dv, 1, 1) !== CABIN || stateDrive(dv, 1, 2) === null) {
      if (c.cabin && now - c.cabin.at > OUT) this.unseat(c, now);
      return true;
    }
    const i = stateDrive(dv, 1, 0), k = stateDrive(dv, 1, 2), sw = c.swapped;
    if (this.open && sw && sw.i === i && sw.k === k && this.seats[i][k] !== c.tid && now - sw.at <= HOME.stale) return false;
    if (!this.open) return false;
    if (!Number.isInteger(i) || i < 0 || i >= this.recs.length || !Number.isInteger(k) || this.seats[i][k] !== c.tid) {
      this.region.flag(c, 'craft_seat', { i, seat: k, held: Number.isInteger(i) && this.seats[i] ? this.seats[i][k] ?? null : null });
      return false;
    }
    const r = this.rec(i), x = dv.getFloat32(5, true), y = dv.getFloat32(9, true), z = dv.getFloat32(13, true);
    craftPose(r, now, _p);
    if (!this.near({ pos: { x, y, z }, mv: 1 }, i, k, _p, HOME.reach + LAG * Math.hypot(r[8], r[9], r[10]))) return false;
    c.cabin = { i, k, at: c.cabin?.at ?? now };
    return true;
  }

  /** The tick's share: each craft flown since the last one goes to those in view of it, and every FAR ms to those within RANGE. Returns whether any went out. */
  flush() {
    const now = Date.now(), near = RT.viewLeave * RT.viewLeave, range = RANGE * RANGE;
    let sent = false;
    for (let i = 0; i < this.recs.length; i++) {
      const r = this.recs[i], m = this.meta[i];
      if (!r || !m.dirty) continue;
      m.dirty = false;
      sent = true;
      const far = now - m.far >= FAR, out = JSON.stringify([0, ['e', 'craft', r]]);
      if (far) m.far = now;
      for (const o of this.region.conns.values()) {
        if (!o.hello || !o.pos || o.tid === r[13]) continue;
        const d = (o.pos.x - r[2]) ** 2 + (o.pos.z - r[4]) ** 2;
        if (d < near || (far && d < range)) this.region.send(o, out);
      }
    }
    return sent;
  }
}

/** Craft i's record at home. y and g are NaN there (the client fills its own height in), so the record goes out only once it is away. */
function homeRec(i) {
  const p = homePose(i);
  return [i, PARKED, p.x, NaN, p.z, p.a, 0, 0, 0, 0, 0, 0, 0, 0, NaN];
}

const r1 = (v) => Math.round(v * 10) / 10;

/** Draws one token from a bucket of burst refilling one per ms. */
function draw(b, burst, ms, now) {
  b.left = Math.min(burst, b.left + (now - b.at) / ms);
  b.at = now;
  if (b.left < 1) return false;
  b.left -= 1;
  return true;
}
