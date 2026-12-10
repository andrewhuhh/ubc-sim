// Hub zones: a hub interior (src/interiors/hubdata.js, the Nest first) is a zone of its parent room's Region
// (server/region.js) on the same socket, never a room of its own, so parties, the party call and pings, Global chat,
// the casino and race objects, bans and mutes carry on across its door. One zone per hub per parent room (world and
// every invite room have their own Nest); a shared room (server/sharedroom.js) has none. The Region runs one HubZones
// beside its parties and calls it from a few hooks; with the HUBS var off none of them changes anything.
//
// Crossing (HUBS in src/net/protocol.js): [0, ['e', 'hub', [1, key, door]]] asks in at a door, granted when the region
// holds the player on foot within HUB.near m of it, or when they announced a travel (['t', x, z]) landing by it; else
// refused with [0, ['e', 'hubno', [why]]] ('off', 'full', 'far', 'mode', 'slow'). [0, ['e', 'hub', [0]]] asks out and is
// always granted, at the door the region holds the player by, else the one they came in at; the answer is
// [0, ['e', 'hub', [0, door, why?]]], which the region also sends when it puts a player out ('slow': the crossing never
// landed; 'stray': STRAY ms of states outside the hub). A granted crossing is the region's own transition: the player
// is placed at the door (HUB.realmY inside, the door's ground outside), states from the space they left are dropped
// unflagged for HUB.cross ms, and the first state within HUB.land m of the door lands them with a full movement budget.
// Until they land nobody sees them and they see nobody.
//
// A teleport out (bus stop, party summon, race, wall return, unstuck): a leave the client asked for, followed within
// HOP ms by an announced travel the region accepts (finite, within its TRAVEL budget, not past the wall), lands at the
// travel point instead of the door. The travel is spent on it, the region holds the player at the travel point, and
// the landing is the one the region asks of any announced travel: the first state within TRAVEL.near m of the point,
// within TRAVEL.within ms of the announcement, with a new teleport counter; it is kept as a hop from the door
// (Region.fixes). No landing in that time puts the player back at the door, as a leave with no travel holds them. A
// travel before the leave, after HOP ms, a second one, or one after an eviction changes nothing here.
//
// Inside: players see and are seen only by the zone, Nearby lines stay in the zone and within HUB.hear m of height, a
// state outside the hub's footprint and floors or in a mode that isn't on foot is not relayed and is flagged (rt_hub),
// and a seat ([0, ['e', 'seat', key | null]], answered [0, ['e', 'seat', key, 1 | 0]]) has one holder per key, freed on
// null, on leaving and when the socket goes (a silent one after RT.silent). The zone a tab is in rides on its socket,
// so it survives the object sleeping; a new socket starts outside. Refusals and evictions are logged as one JSON line
// each, in the visit trace's shape (server/sharedroom.js trace): ({ t: 'hub', ev ('refuse', 'evict', 'seat_refused'), why, hub, room: 'world' | 'invite', n, tid, ... }), never with an account, name or code; 'refuse' and 'seat_refused' together at most one line per connection per 2 s.
import { HUB, HUBS, hubOf, hubDoor, inHub } from '../src/interiors/hubdata.js';
import { MODES, staffRank } from '../src/net/protocol.js';
import { pastWall } from '../src/world/bounddata.js';
import { roomKind } from './sharedroom.js';

/** Whether hub zones are switched on: the one server flag (the HUBS var). */
export const hubsOn = (env) => env.HUBS === '1';
/**
 * Whether a socket gets hub zones (X-Hub-Grant): the switch is on and the account's stored role is Mod or Dev (admin), never
 * anything the client sends. Staff first. Region and Presence code from before the staff gate turned zones on for every
 * socket on X-Hubs '1', and an object can keep running that code for minutes after a deploy (AGA-445, 9 Dec): the Worker
 * sends X-Hubs '0' always and only the new code reads X-Hub-Grant, so no mix of versions grants a socket the role didn't.
 */
export const hubsFor = (env, role) => hubsOn(env) && staffRank(role) >= staffRank('mod');

const ASKS = { burst: 4, ms: 2000 };
/** 'refuse' and 'seat_refused' log lines: one per connection per REFUSALS.ms; the rest are dropped (the answer to the client is not). */
const REFUSALS = { burst: 1, ms: 2000 };
const STRAY = 3000;
/** How long after a leave an announced travel still becomes its landing (ms). */
const HOP = 2000;
/** Modes a player may hold inside, and the ones they may walk in with. */
const INSIDE = new Set(['idle', 'walk', 'air', 'climb', 'sit', 'stance']);
const AFOOT = new Set(['idle', 'walk', 'air', 'climb', 'stance']);

function draw(b, burst, ms, now) {
  b.left = Math.min(burst, b.left + (now - b.at) / ms);
  b.at = now;
  if (b.left < 1) return false;
  b.left -= 1;
  return true;
}

export class HubZones {
  /** host: the Region ({ env, conns, room, parties, clock(), text(c, m), keep(c), flag(c, kind, detail), hop(c, fx, fz, x, z, now) }); travel: its TRAVEL; move: its MOVE. */
  constructor(host, travel, move) {
    this.host = host;
    this.travel = travel;
    this.move = move;
    /** Whether this room has had zones switched on: the Worker's HUBS var, or a socket it granted them (X-Hub-Grant). */
    this.on = hubsOn(host.env);
  }

  /** Whether this room has hub zones: the flag is on and it is a plain room. */
  get open() {
    return this.on && !roomKind(this.host.room);
  }

  /** The welcome's capabilities with hubs: 1 added while this room has zones and the socket may use them (c.hubs). */
  caps(caps, c) {
    return this.open && c.hubs ? { ...caps, hubs: 1 } : caps;
  }

  log(ev, c, more) {
    const now = this.host.clock();
    if (ev !== 'evict' && !draw((c.hubLogs ||= { at: now, left: REFUSALS.burst }), REFUSALS.burst, REFUSALS.ms, now)) return;
    console.log(JSON.stringify({ t: 'hub', ev, room: !this.host.room || this.host.room === 'world' ? 'world' : 'invite', tid: c.tid, ...more }));
  }

  /** Distinct players in a hub's zone, those still crossing in included. */
  count(key, but) {
    const seen = new Set();
    for (const o of this.host.conns.values()) if (o.zone?.k === key && o !== but) seen.add(o.account || 'tid:' + o.tid);
    return seen;
  }

  /** The hub an account has a tab in, or null. */
  of(account) {
    for (const o of this.host.conns.values()) if (o.zone && o.account === account && o.hello) return o.zone.k;
    return null;
  }

  /** Whether two connections are in different spaces: different zones, or either still crossing. */
  apart(a, b) {
    return a.zone?.k !== b.zone?.k || !!a.cross || !!b.cross;
  }

  /** A socket that came back from the object's sleep in a zone: placed at its door until its next state. */
  restore(c, zone) {
    const hub = hubOf(zone?.k), d = hub?.doors[zone.d];
    if (!d) return;
    c.zone = { k: zone.k, d: zone.d, at: zone.at || 0 };
    c.pos = { x: d.x, y: HUB.realmY, z: d.z };
  }

  /** ['e', 'hub', [1, key, door]] and ['e', 'hub', [0]] from a client. */
  message(c, m, now) {
    if (!Array.isArray(m)) return;
    if (m[0] === 1) this.enter(c, m[1], m[2], now);
    else if (m[0] === 0 && c.zone) this.leave(c, null, now);
  }

  enter(c, key, door, now) {
    const hub = this.open && c.hubs ? hubOf(key) : null, d = hub && Number.isInteger(door) ? hub.doors[door] : null;
    const no = (why) => {
      this.host.text(c, [0, ['e', 'hubno', [why]]]);
      if (hub) this.log('refuse', c, { why, hub: key, n: this.count(key).size });
    };
    if (!hub) return no('off');
    if (!draw((c.hubAsks ||= { at: now, left: ASKS.burst }), ASKS.burst, ASKS.ms, now)) return no('slow');
    if (c.zone) return c.zone.k === key ? this.host.text(c, [0, ['e', 'hub', [1, key, c.zone.d]]]) : no('mode');
    if (c.bf || c.cross || (c.mv && !AFOOT.has(MODES[c.mv.mode]))) return no('mode');
    const t = c.travel, flown = !!d && !!t && now - t.at < this.travel.within && Math.hypot(t.x - d.x, t.z - d.z) < this.travel.near;
    if (!d || !c.pos || !(flown || Math.hypot(c.pos.x - d.x, c.pos.z - d.z) <= HUB.near)) return no('far');
    const inside = this.count(key, c);
    if (inside.size >= hub.cap && !inside.has(c.account || 'tid:' + c.tid)) return no('full');
    if (flown) c.travel = null;
    this.unsee(c);
    c.zone = { k: key, d: door, at: now };
    this.place(c, d, HUB.realmY, now);
    this.host.text(c, [0, ['e', 'hub', [1, key, door]]]);
    this.told(c);
  }

  /** Puts c out of its zone at a door, saying so; `why` marks an eviction. */
  leave(c, why, now) {
    const z = c.zone, hub = hubOf(z.k);
    const near = c.cross ? -1 : hubDoor(hub, c.pos.x, c.pos.z), door = near >= 0 ? near : z.d;
    this.unsee(c);
    c.zone = null;
    c.seat = null;
    c.stray = 0;
    this.place(c, hub.doors[door], hub.y, now);
    if (!why) c.cross.out = now;
    this.host.text(c, [0, ['e', 'hub', why ? [0, door, why] : [0, door]]]);
    if (why) this.log('evict', c, { why, hub: z.k, n: this.count(z.k).size, ms: Math.max(0, now - z.at) });
    this.told(c);
  }

  /** Holds c at a door until its crossing lands. */
  place(c, d, y, now) {
    c.pos = { x: d.x, y, z: d.z };
    c.cross = { x: d.x, z: d.z, until: now + HUB.cross };
    c.mv ||= { at: now, bank: this.move.span, mode: 0, tp: 0, bad: 0 };
    c.pending = [];
    this.host.keep(c);
  }

  /** An announced travel the region just accepted (c.travel): within HOP ms of a leave c asked for, it becomes that leave's landing. */
  travelled(c, now) {
    const k = c.cross, t = c.travel;
    if (!t || k?.out == null || now - k.out > HOP || pastWall(t.x, t.z)) return;
    c.travel = null;
    c.cross = { x: t.x, z: t.z, until: t.at + this.travel.within, from: c.pos };
    c.pos = { x: t.x, y: c.pos.y, z: t.z };
  }

  /** After a crossing: the party's roster names who is inside, and views are worked out again. */
  told(c) {
    const p = this.host.parties.of.get(c.account);
    if (p) this.host.parties.share(p);
    this.host.reviewSoon = true;
    this.host.schedule();
  }

  /** Takes c out of every view and empties its own. */
  unsee(c) {
    const gone = JSON.stringify(['-', c.tid, 0]);
    for (const tid of c.seenBy) {
      const o = this.host.conns.get(tid);
      if (!o) continue;
      o.view.delete(c.tid);
      this.host.send(o, gone);
    }
    for (const tid of c.view) {
      this.host.conns.get(tid)?.seenBy.delete(c.tid);
      this.host.text(c, ['-', tid, 0]);
    }
    c.seenBy.clear();
    c.view.clear();
  }

  /**
   * One movement state before the region's own checks. False when it must be dropped here: a state from the space a
   * crossing player left, or one outside the hub or off foot from a player inside (flagged; STRAY ms of them puts the
   * player out at their door). `tp` is the state's teleport counter.
   */
  gate(c, x, y, z, mode, now, tp) {
    const k = c.cross, hub = c.zone && hubOf(c.zone.k);
    const fits = !hub || (inHub(hub, x, y, z) && INSIDE.has(MODES[mode]));
    if (k) {
      const h = Math.hypot(x - k.x, z - k.z);
      if (k.from ? now < k.until && h < this.travel.near && tp !== c.mv.tp : h <= HUB.land && fits) {
        if (k.from) this.host.hop(c, k.from.x, k.from.z, x, z, now);
        c.cross = null;
        c.mv = null;
        this.host.reviewSoon = true;
        return true;
      }
      if (now < k.until) return false;
      c.cross = null;
      if (k.from) c.pos = k.from;
      if (hub) {
        this.leave(c, 'slow', now);
        return false;
      }
    }
    if (!hub) return true;
    if (fits) {
      c.stray = 0;
      return true;
    }
    c.stray ||= now;
    this.host.flag(c, 'hub', { why: INSIDE.has(MODES[mode]) ? 'bounds' : 'mode', hub: c.zone.k, mode: MODES[mode] });
    if (now - c.stray >= STRAY) this.leave(c, 'stray', now);
    return false;
  }

  /** Where a Nearby line is heard from: the sender's spot, with their zone and height inside one; nowhere while crossing. */
  ear(c, at) {
    if (!at || c.cross) return c.cross ? null : at;
    return c.zone ? { ...at, y: c.pos.y, hub: c.zone.k } : at;
  }

  /** Whether o hears a Nearby line said at `at` (ear): the same space, and inside a hub within HUB.hear m of height. */
  hears(at, o) {
    if (o.cross || at.hub !== o.zone?.k) return false;
    return !at.hub || Math.abs(o.pos.y - at.y) <= HUB.hear;
  }

  /** The channel a Nearby line from c is logged and mirrored under: the room's, with '#' and the hub from inside one. */
  channel(c, room) {
    return c?.zone ? room + '#' + c.zone.k : room;
  }

  /** Every zone channel of a room, for a report's lines. */
  channels(room) {
    return this.open ? Object.keys(HUBS).map((k) => room + '#' + k) : [];
  }

  /** A player's row in the room's player list: inside a hub, at its first door (on the list's grid) with the hub's key. */
  spot(c, s, grid) {
    if (!c.zone) return s;
    const d = hubOf(c.zone.k).doors[0];
    return { ...s, x: Math.round(d.x / grid) * grid, z: Math.round(d.z / grid) * grid, h: c.zone.k };
  }

  /** ['e', 'seat', key | null] from a player in a zone. */
  seat(c, key) {
    if (key == null) {
      if (c.seat) this.host.keep(Object.assign(c, { seat: null }));
      return;
    }
    const hub = hubOf(c.zone.k);
    if (typeof key !== 'string' || !HUB.seatKey.test(key) || Number(key.slice(1)) >= hub.seats) return;
    let ok = !c.cross;
    for (const o of this.host.conns.values()) if (o !== c && o.zone?.k === c.zone.k && o.seat === key) ok = false;
    if (ok && c.seat !== key) this.host.keep(Object.assign(c, { seat: key }));
    if (!ok) this.log('seat_refused', c, { why: c.cross ? 'crossing' : 'taken', hub: c.zone.k, seat: key, n: this.count(c.zone.k).size });
    this.host.text(c, [0, ['e', 'seat', key, ok ? 1 : 0]]);
  }
}
