// The seasonal ball fight, run by the Region (server/region.js), which is authoritative: it keeps who is in which zone's
// fight, each fighter's 5 charges (ready-times, each reloading on its own), 3-pip health with regeneration, knockouts,
// respawn points and the spawn shield, the exit lock, the out-of-zone countdown and the rejoin cooldown. Rules and
// zones come from activities/ballfight/fightdata.js. Both sides must be in the same zone's fight for a hit to count:
// everyone else sees the balls fly past and is never hit. Fights pay nothing.
//
// From a client: ['e', 'bf', { on: 1 | 0 }] join (standing in a zone) or leave, ['e', 'bf', { inside: 1 | 0 }] entered or
// left an interior (which counts as outside the zone), ['e', 'shot', { id, o, dir, k }] a throw from o along dir at windup share k (or
// { id, swing: 1 } a swing), ['e', 'hit', { target, shot, point, dir }] and ['e', 'spawn', {}] back from a knockout.
// To the player: [0, ['e', 'bf', { on, zone, lock, wait, why, v: 1 }]] (why: 'zone' not in one, 'lock' leaving too soon,
// 'cooldown' rejoining too soon, 'out' removed after the countdown, 'closed'). To the room: [tid, ['e', 'bf', { from,
// on, zone, v: 1 }]] as fighters come and go, and on a first hello [0, ['e', 'bf', { list: [[id, zone, pips], ...], v: 1 }]].
// Vouched and relayed: 'shot' to everyone who sees the thrower, 'hit' { from, target, shot, point, dir, pips } and
// 'out' { from, by, name } to everyone who sees either side (the thrower hears its own hit from the region, tid 0; the
// knocked-out player hears its 'out' only that way, with at: [x, y, z], their respawn point, the zone's farthest from the thrower), 'spawn' { from, ms } to everyone who sees the player.
// A knockout is also a room news line, { k: 'ko', who, wc, z } (Region.post), rate limited by KO_NEWS.
import { FIGHT, ZONES, inZone, zoneAt, farthestSpawn, throwSpeed } from '../src/activities/ballfight/fightdata.js';

/** Throws: FIGHT.charges at once, each back FIGHT.reload s after it went (honoured from SLACK of that); swings at most one per SWING ms. */
const SLACK = 0.85;
const SWING = 400;
/** A hit lands within TTL ms of its throw, no farther off than the ball can fly in the time since (at SPEED times its speed) plus REACH m of movement lag. */
const TTL = 4000, REACH = 12, SPEED = 1.25, KEEP = 32;
/** A knockout is room news ({ k: 'ko', who, wc, z } through the Region's feed) at most once per zone every KO_NEWS ms, on top of the thrower's feed bucket. */
const KO_NEWS = 30000;
/** Movement modes that take a fighter out of the zone: riding, seated, driving, studying. */
const AWAY = new Set([4, 6, 7, 8]);

const dist2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;
const vec = (p) => (Array.isArray(p) && p.length === 3 && p.every(Number.isFinite) ? p.map((v) => Math.round(v * 1000) / 1000) : null);

export class Fights {
  /** host: the Region ({ conns, text(c, m), send(c, data), fanout(c, out), flag(c, kind, detail), byId(id) }). */
  constructor(host) {
    this.host = host;
  }

  /** A fighter's record, made on first use. */
  of(c) {
    return (c.bf ||= { zone: -1, charges: new Array(FIGHT.charges).fill(0), swing: 0, shots: new Map(), hp: null, lock: 0, down: 0, shield: 0, spawn: null, rejoin: 0, outAt: 0, timer: null, inside: 0 });
  }

  in(c) {
    return c.bf && c.bf.zone >= 0;
  }

  message(c, type, d, now) {
    if (!d || typeof d !== 'object' || Array.isArray(d)) return;
    if (type === 'bf') return this.mode(c, d, now);
    if (!this.in(c)) return;
    if (type === 'shot') return this.shot(c, d, now);
    if (type === 'hit') return this.hit(c, d, now);
    if (type === 'spawn') return this.spawn(c, now);
  }

  reply(c, f, extra = {}, now = Date.now()) {
    this.host.text(c, [0, ['e', 'bf', { on: f.zone >= 0 ? 1 : 0, zone: f.zone, lock: Math.max(0, f.lock - now), wait: Math.max(0, f.rejoin - now), ...extra, v: 1 }]]);
  }

  /** Tells the whole room a fighter came or went, so labels can show their pips. */
  news(c, f) {
    const out = JSON.stringify([c.tid, ['e', 'bf', { from: c.id, on: f.zone >= 0 ? 1 : 0, zone: f.zone, v: 1 }]]);
    for (const o of this.host.conns.values()) if (o !== c && o.hello) this.host.send(o, out);
  }

  /** The fighters in the room, for a player who just arrived. */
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
      if (zone < 0 || f.inside) return this.reply(c, f, { why: 'zone' }, now);
      Object.assign(f, { zone, charges: new Array(FIGHT.charges).fill(0), hp: null, down: 0, shield: 0, lock: 0, outAt: 0 });
      this.reply(c, f, {}, now);
      return this.news(c, f);
    }
    if (f.zone < 0) return this.reply(c, f, {}, now);
    if (now < f.lock || (f.down && now - f.down < FIGHT.downMax * 1000)) return this.reply(c, f, { why: 'lock' }, now);
    this.leave(c, f, now, null);
  }

  /** Takes c out of its fight; removed (why set) starts the rejoin cooldown. */
  leave(c, f, now, why) {
    if (f.timer) clearTimeout(f.timer);
    Object.assign(f, { zone: -1, timer: null, outAt: 0, hp: null, down: 0, shield: 0, lock: 0 });
    f.shots.clear();
    if (why) f.rejoin = now + FIGHT.rejoin * 1000;
    this.reply(c, f, why ? { why } : {}, now);
    this.news(c, f);
  }

  /** After a movement state (mode as packed) or an interior change: outside the zone starts the countdown, back inside stops it. */
  check(c, mode, now) {
    const f = c.bf;
    if (!f || f.zone < 0 || !c.pos) return;
    if (mode != null) f.mode = mode;
    const out = f.inside || AWAY.has(f.mode) || !inZone(ZONES[f.zone], c.pos.x, c.pos.z);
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

  shot(c, d, now) {
    const f = c.bf;
    if (typeof d.id !== 'string' || !d.id || d.id.length > 48 || f.shots.has(d.id) || !c.pos || this.down(f, now)) return;
    if (d.swing) {
      if (now - f.swing < SWING) return this.host.flag(c, 'fire', { w: 'swing' });
      f.swing = now;
    } else {
      const i = f.charges.findIndex((t) => t <= now);
      if (i < 0) return this.host.flag(c, 'ammo', { w: 'ball' });
      f.charges[i] = now + FIGHT.reload * SLACK * 1000;
    }
    f.shield = 0;
    f.lock = now + FIGHT.exitLock * 1000;
    const k = Number.isFinite(d.k) ? Math.max(0, Math.min(1, d.k)) : 0;
    f.shots.set(d.id, { swing: !!d.swing, k, at: now, pos: { ...c.pos }, hit: new Set() });
    if (f.shots.size > KEEP) f.shots.delete(f.shots.keys().next().value);
    const out = d.swing ? { id: d.id, from: c.id, swing: 1, v: 1 } : { id: d.id, from: c.id, o: vec(d.o), dir: vec(d.dir), k, v: 1 };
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
      const reach = s.swing ? FIGHT.reach + 3 : (throwSpeed(s.k) * SPEED * (now - s.at)) / 1000 + REACH;
      if (d2 > reach * reach) why = 'range';
    }
    if (why) return why === 'party' || why === 'target' ? undefined : this.host.flag(c, 'hit', { why });
    const g = t.bf;
    if (this.down(g, now) || now < g.shield || this.down(f, now)) return;
    s.hit.add(t.tid);
    f.lock = g.lock = now + FIGHT.exitLock * 1000;
    const hp = this.health(g, now);
    hp.left -= 1;
    hp.at = now;
    hp.base = hp.left;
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
    g.hp = null;
    g.down = now;
    g.spawn = farthestSpawn(ZONES[g.zone], s.pos);
    if (g.timer) clearTimeout(g.timer);
    g.timer = null;
    g.outAt = 0;
    const ev = { from: t.id, by: s.id, name: t.name, v: 1 };
    this.both(s, t, t, ['e', 'out', ev], t);
    this.host.text(t, [0, ['e', 'out', { ...ev, at: g.spawn }]]);
    const news = (this.koNews ||= new Map());
    if (now - (news.get(g.zone) ?? -Infinity) < KO_NEWS) return;
    news.set(g.zone, now);
    this.host.post?.(s, { k: 'ko', who: t.name, wc: t.code, z: g.zone });
  }

  /** Back from a knockout: the shield starts, charges and health are full, and the jump to the respawn point is allowed. */
  spawn(c, now) {
    const f = c.bf;
    if (!f.down) return;
    f.down = 0;
    f.shield = now + FIGHT.shield * 1000;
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
    c.bf.zone = -1;
    this.news(c, c.bf);
  }
}
