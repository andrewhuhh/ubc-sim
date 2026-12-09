// Personal vehicles, run by the Region (server/region.js): whose bought car is out in the room, where, and who may
// drive it. The region is the authority; clients only draw what it reports (the wire format is in net/protocol.js,
// "Personal vehicles", and the numbers are CAR there).
//
// The garage: server/rt.js passes the cars an account owns with keys in hand as X-Garage ('coupe.2,ev.0': id.paint) when
// a socket opens, and POST /api/econ calls Region.garage after a batch that changed them (refreshGarage). An account
// with no garage can call nothing, so a room where nobody owns a car holds no state here.
//
// One car per account is out at a time, under a cid of its own. It stays while its owner is in the room, CAR.grace ms
// after the owner's last socket here closed (an owner Presence still has online in a realm keeps it: entering a
// residence closes the room's socket), and until nobody has been in it for CAR.idle ms.
//
// Trace: a call taken, a call or dismiss refused, a park taken and a car leaving the room each write one console.log
// line of JSON (trace below), in the visit trace's shape (server/sharedroom.js trace), never with an account, name or code.
import { CAR, MODES, stateMode, stateDrive, regionName, cleanRoom } from '../src/net/protocol.js';
import { nearRoad } from '../src/world/roadmask.js';
import { presence } from './social.js';

const KEY = 'cars';
const DRIVE = MODES.indexOf('drive');
const BOUND = 1e5;
const CID_MAX = 65535;
const REALM = 'realm:';
/** Park reports: PARKS.burst per connection, then one per PARKS.ms. */
const PARKS = { burst: 4, ms: 2000 };
/** Refusal lines in the trace: one per connection per REFUSALS.ms; the rest are dropped (the carno answer is not). */
const REFUSALS = { burst: 1, ms: 2000 };
const ID = /^[a-z0-9_]{1,24}$/;
const r2 = (v) => Math.round(v * 100) / 100;
const turn = (a) => Math.round(Math.atan2(Math.sin(a), Math.cos(a)) * 1000) / 1000;

/** A garage fact ('coupe.2,ev.0') as a Map of car id to paint; anything malformed is left out. */
export function parseGarage(fact) {
  const out = new Map();
  if (typeof fact !== 'string') return out;
  for (const part of fact.split(',')) {
    const [id, paint, more] = part.split('.'), p = Number(paint);
    if (ID.test(id) && paint !== '' && more === undefined && Number.isInteger(p) && p >= 0 && p < CAR.paints && out.size < CAR.garage) out.set(id, p);
  }
  return out;
}

/** The garage fact of a save's `garage` key ({ cars: [{ id, paint, keys }] }): the cars with keys in hand, '' for none. */
export function garageFact(garage) {
  const out = new Map();
  for (const car of Array.isArray(garage?.cars) ? garage.cars : []) {
    if (!car || !car.keys || typeof car.id !== 'string' || !ID.test(car.id) || out.size >= CAR.garage) continue;
    out.set(car.id, Number.isInteger(car.paint) && car.paint >= 0 && car.paint < CAR.paints ? car.paint : 0);
  }
  return [...out].map(([id, paint]) => id + '.' + paint).join(',');
}

/** The garage fact stored for an account, read without loading its save; '' when it has none or the read fails. */
export async function garageOf(env, accountId) {
  try {
    const g = await env.DB.prepare("SELECT json_extract(data, '$.sections.garage.keys.garage') AS g FROM saves WHERE account_id = ?").bind(accountId).first('g');
    return g ? garageFact(JSON.parse(g)) : '';
  } catch (err) {
    console.error('garage', err);
    return '';
  }
}

/** Tells the room an account is in that its garage changed from `was` (a fact) to what `data` (its save) now holds. Never throws. */
export async function refreshGarage(env, accountId, room, was, data) {
  const fact = garageFact(data?.sections?.garage?.keys?.garage), name = cleanRoom(room);
  if (fact === was || !name || name.startsWith(REALM)) return;
  try {
    await env.REGION.get(env.REGION.idFromName(regionName(name))).garage(accountId, fact);
  } catch (err) {
    console.error('garage refresh', err);
  }
}

export class Cars {
  constructor(region) {
    this.region = region;
    /** cid -> { cid, account, tid, id, paint, x, z, a, seen, gone, away } */
    this.cars = new Map();
    /** account -> Map(id -> paint), for the accounts with a socket or a car here that own any. */
    this.garages = new Map();
    /** account -> when its last call was taken. */
    this.called = new Map();
    this.next = 1;
    this.timer = null;
  }

  /** Takes the stored cars and garages back after the object slept or restarted; a car whose owner has no socket left starts its grace now. */
  load(stored) {
    if (!stored || typeof stored !== 'object') return;
    const now = this.region.clock();
    for (const [account, fact] of Array.isArray(stored.garages) ? stored.garages : []) if (typeof account === 'string') this.garages.set(account, parseGarage(fact));
    for (const car of Array.isArray(stored.cars) ? stored.cars : []) {
      if (!car || !Number.isInteger(car.cid) || typeof car.account !== 'string' || !ID.test(car.id) || ![car.x, car.z, car.a, car.seen].every(Number.isFinite)) continue;
      const owner = this.socket(car.account);
      this.cars.set(car.cid, { ...car, tid: owner?.tid ?? 0, gone: owner ? 0 : car.gone || now, away: !owner && !!car.away });
    }
    if (Number.isInteger(stored.next)) this.next = stored.next;
    this.prune();
    this.watch();
  }

  save() {
    const cars = [...this.cars.values()], garages = [...this.garages].filter(([, g]) => g.size).map(([account, g]) => [account, [...g].map(([id, paint]) => id + '.' + paint).join(',')]);
    this.region.ctx.waitUntil?.(cars.length || garages.length ? this.region.ctx.storage.put(KEY, { next: this.next, cars, garages }) : this.region.ctx.storage.delete(KEY));
  }

  /** A socket of an account in the room, the one saying hello first. */
  socket(account, not) {
    let any = null;
    for (const o of this.region.conns.values()) {
      if (!account || o.account !== account || o === not) continue;
      if (o.hello) return o;
      any ||= o;
    }
    return any;
  }

  /** The car an account has out, if any. */
  of(account) {
    for (const car of this.cars.values()) if (car.account === account) return car;
    return null;
  }

  /** Forgets the garages of accounts with no socket and no car here. Returns whether any went. */
  prune() {
    let cut = false;
    for (const account of this.garages.keys()) {
      if (this.socket(account) || this.of(account)) continue;
      this.garages.delete(account);
      this.called.delete(account);
      cut = true;
    }
    return cut;
  }

  record(car, mine) {
    return [car.cid, car.tid, car.id, car.paint, car.x, car.z, car.a, mine ? 1 : 0];
  }

  /** Sends a car's record to the whole room. */
  all(car) {
    const mine = JSON.stringify([0, ['e', 'car', this.record(car, true)]]), other = JSON.stringify([0, ['e', 'car', this.record(car, false)]]);
    for (const o of this.region.conns.values()) if (o.hello) this.region.send(o, o.account === car.account ? mine : other);
  }

  /**
   * One line of the car trace: { t: 'car', ev, room ('world' | 'invite'), tid (the caller's or the owner's; 0 when the
   * owner has no socket here), kind (the car id, left out when the one asked for is not a well-formed id), ...f }. ev and what f adds:
   *   call    cid
   *   refuse  why ('realm' | 'own' | 'aboard' | 'slow' | 'far' | 'road'), and x, z (the spot asked for, in whole metres) for 'far' and 'road';
   *           at most one line per connection per REFUSALS.ms
   *   park    cid, x, z (whole metres)
   *   gone    cid, why ('dismiss' | 'replaced' | 'garage' | 'idle' | 'owner': gone past the grace and not in a realm)
   */
  trace(ev, tid, id, f) {
    const room = this.region.room;
    console.log(JSON.stringify({ t: 'car', ev, room: !room || room === 'world' ? 'world' : 'invite', tid, kind: ID.test(id) ? id : undefined, ...f }));
  }

  /** Takes a car out of the room and tells everyone. */
  despawn(car, why) {
    if (this.cars.get(car.cid) !== car) return;
    this.cars.delete(car.cid);
    this.trace('gone', car.tid, car.id, { cid: car.cid, why });
    const out = JSON.stringify([0, ['e', 'cargone', [car.cid]]]);
    for (const o of this.region.conns.values()) {
      if (o.car === car.cid) o.car = 0;
      if (o.hello) this.region.send(o, out);
    }
    this.prune();
    this.save();
  }

  /** A socket opened for an account with this garage fact: its car, if one waits out its grace, is its again. */
  connect(c, fact) {
    if (!c?.account) return;
    const g = parseGarage(fact), had = this.garages.has(c.account);
    if (g.size) this.garages.set(c.account, g);
    else this.garages.delete(c.account);
    const car = this.of(c.account);
    if (car && !car.tid) {
      Object.assign(car, { tid: c.tid, gone: 0, away: false });
      this.all(car);
    }
    if (car && !g.has(car.id)) this.despawn(car, 'garage');
    else if (g.size || had || car) this.save();
  }

  /** RPC (Region.garage, from refreshGarage): an account's garage changed mid-session. A car out that it no longer holds goes. */
  refresh(account, fact) {
    if (!account || (!this.socket(account) && !this.of(account))) return;
    const g = parseGarage(fact);
    if (g.size) this.garages.set(account, g);
    else this.garages.delete(account);
    const car = this.of(account);
    if (car && !g.has(car.id)) this.despawn(car, 'garage');
    else this.save();
  }

  /** A connection said hello: it is sent the cars out, when there are any. */
  greet(c, now) {
    this.sweep(now);
    if (this.cars.size) this.region.text(c, [0, ['e', 'cars', [...this.cars.values()].map((car) => this.record(car, car.account === c.account))]]);
  }

  /** Whether another account's player is in the car, by the last state the region took from each connection. */
  ridden(car) {
    for (const o of this.region.conns.values()) if (o.car === car.cid && o.account !== car.account) return true;
    return false;
  }

  /** Refuses c with a carno of why (and wait, for 'slow'); at is the spot asked for, which only the trace carries. */
  no(c, id, why, wait, at) {
    const now = this.region.clock();
    if (draw((c.carLogs ||= { at: now, left: REFUSALS.burst }), REFUSALS.burst, REFUSALS.ms, now)) this.trace('refuse', c.tid, id, at ? { why, x: Math.round(at[0]), z: Math.round(at[1]) } : { why });
    this.region.text(c, [0, ['e', 'carno', wait === undefined ? [why] : [why, wait]]]);
  }

  message(c, d, now) {
    if (!Array.isArray(d) || !c.account) return;
    this.sweep(now);
    if (d[0] === 1) this.call(c, d, now);
    else if (d[0] === 0) this.dismiss(c);
    else if (d[0] === 2) this.park(c, d, now);
  }

  call(c, d, now) {
    const [, id, x, z, a] = d;
    if (typeof id !== 'string' || ![x, z, a].every((v) => Number.isFinite(v) && Math.abs(v) < BOUND)) return;
    if (!this.region.room || this.region.room.startsWith(REALM)) return this.no(c, id, 'realm');
    const paint = this.garages.get(c.account)?.get(id);
    if (paint === undefined) return this.no(c, id, 'own');
    const cur = this.of(c.account);
    if (cur && this.ridden(cur)) return this.no(c, id, 'aboard');
    const wait = CAR.every - (now - (this.called.get(c.account) ?? -Infinity));
    if (wait > 0) return this.no(c, id, 'slow', Math.ceil(wait));
    if (!c.pos || Math.hypot(x - c.pos.x, z - c.pos.z) > CAR.near) return this.no(c, id, 'far', undefined, [x, z]);
    if (!nearRoad(x, z)) return this.no(c, id, 'road', undefined, [x, z]);
    this.called.set(c.account, now);
    if (cur) this.despawn(cur, 'replaced');
    const car = { cid: this.alloc(), account: c.account, tid: c.tid, id, paint, x: r2(x), z: r2(z), a: turn(a), seen: now, gone: 0, away: false };
    this.cars.set(car.cid, car);
    this.trace('call', c.tid, id, { cid: car.cid });
    this.all(car);
    this.save();
  }

  alloc() {
    for (let i = 0; i < CID_MAX; i++) {
      const cid = this.next;
      this.next = (this.next % CID_MAX) + 1;
      if (!this.cars.has(cid)) return cid;
    }
    return 0;
  }

  dismiss(c) {
    const car = this.of(c.account);
    if (!car) return;
    if (this.ridden(car)) return this.no(c, car.id, 'aboard');
    this.despawn(car, 'dismiss');
  }

  /** The owner's report of where the car now stands, taken near where the region has the owner. */
  park(c, d, now) {
    const car = this.of(c.account), [, x, z, a] = d;
    if (!car || ![x, z, a].every((v) => Number.isFinite(v) && Math.abs(v) < BOUND)) return;
    if (!draw((c.parks ||= { at: now, left: PARKS.burst }), PARKS.burst, PARKS.ms, now)) return;
    if (!c.pos || Math.hypot(x - c.pos.x, z - c.pos.z) > CAR.park) return;
    Object.assign(car, { x: r2(x), z: r2(z), a: turn(a) });
    this.trace('park', c.tid, car.id, { cid: car.cid, x: Math.round(x), z: Math.round(z) });
    this.all(car);
    this.save();
  }

  /**
   * A movement state from c, before the movement checks: false when it must not be relayed. A state in a personal
   * car's seat 0 passes only from the owner's account (anyone else's is flagged car_seat), and one naming a car that
   * isn't out is dropped.
   */
  state(c, dv) {
    const ref = stateMode(dv, 1) === DRIVE ? stateDrive(dv, 1, 0) : null;
    if (!(ref < 0)) {
      c.car = 0;
      return true;
    }
    const car = this.cars.get(-ref);
    c.car = 0;
    if (!car) return false;
    if (!((stateDrive(dv, 1, 5) ?? 0) | 0) && c.account !== car.account) {
      this.region.flag(c, 'car_seat', { cid: car.cid, car: car.id, owner: car.account });
      return false;
    }
    c.car = car.cid;
    car.seen = this.region.clock();
    return true;
  }

  /** A connection closed: its account's car passes to another of its sockets, or starts its grace. */
  drop(c) {
    const car = this.of(c.account);
    if (car && car.tid === c.tid) {
      const other = this.socket(c.account, c);
      Object.assign(car, { tid: other?.tid ?? 0, gone: other ? 0 : this.region.clock(), away: false });
      this.all(car);
      this.save();
      this.watch();
    } else if (this.prune()) this.save();
  }

  /** Brings every car up to now: one somebody is in is seen, one left CAR.idle ms goes, and one whose owner has been gone CAR.grace ms is settled. */
  sweep(now) {
    for (const car of [...this.cars.values()]) {
      for (const o of this.region.conns.values()) if (o.car === car.cid) car.seen = now;
      if (now - car.seen >= CAR.idle) this.despawn(car, 'idle');
      else if (car.gone && !car.away && now - car.gone >= CAR.grace) this.settle(car);
    }
  }

  /** The owner has been gone from the room past the grace: the car stays only while Presence has them online in a realm. */
  async settle(car) {
    if (car.asking) return;
    car.asking = true;
    let home = false;
    try {
      const at = await presence(this.region.env).locate(car.account);
      home = typeof at?.[1] === 'string' && at[1].startsWith(REALM);
    } catch (err) {
      console.error('car owner', err);
    }
    car.asking = false;
    if (this.cars.get(car.cid) !== car || !car.gone) return;
    if (!home) return this.despawn(car, 'owner');
    if (!car.away) {
      car.away = true;
      this.save();
    }
  }

  /** Wakes when the next owner's grace runs out. */
  watch() {
    if (this.timer) return;
    let at = Infinity;
    for (const car of this.cars.values()) if (car.gone && !car.away) at = Math.min(at, car.gone + CAR.grace);
    if (at === Infinity) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.sweep(this.region.clock());
      this.watch();
    }, Math.max(50, at - this.region.clock() + 50));
  }

  /** The room's minute: the sweep, and another look for each owner away in a realm. */
  minute(now) {
    this.sweep(now);
    for (const car of this.cars.values()) if (car.gone && car.away) this.settle(car);
  }
}

/** Draws one token from a bucket of burst refilling one per ms. */
function draw(b, burst, ms, now) {
  b.left = Math.min(burst, b.left + (now - b.at) / ms);
  b.at = now;
  if (b.left < 1) return false;
  b.left -= 1;
  return true;
}
