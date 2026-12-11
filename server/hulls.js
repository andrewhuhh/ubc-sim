// Charter hulls, run by the Region (server/region.js): one record per charter (world/charterdata.js HELM), so everyone
// in the room, late joiners included, draws a helmed hull in one place and the helm changes hands in one order.
// A record is [i, mode, x, z, a, vx, vz, w, t, helm]; the region holds none for a charter at home.
//
// From a client: ['e', 'helm', [i, 1]] claims charter i's helm (granted with no holder, standing on its deck),
// ['e', 'helm', [i, 0]] lets it go, and ['e', 'hull', [i, x, z, a, vx, vz, w]] is the holder's hull, about ten a
// second and at least one every HELM.stale ms.
//
// To a client, from tid 0: ['e', 'hull', record] when a helm is taken or lost, when a hull anchors or goes home (to
// the whole room), and as the holder steers (each tick to those within RT.viewLeave of the hull, every FAR ms to those
// within SWING.range, never to the holder); a claim is answered with the record either way, and a refused hull with
// the record the region holds. ['e', 'hulls', [record, ...]] follows a hello while any charter is away from home.
//
// A player whose socket closed on a charter's deck (a reload, an update, a crash) is kept for BACK.ms by account. The
// next hello from that account here, once, is told where to come back (AGA-548): ['e', 'aboard', [i]] while charter i
// still runs (at home, or still away when she was away), else ['e', 'aboard', [-1, x, z]], where the region last had
// them, for the client to land on the nearest open shore.
import { RT } from '../src/net/protocol.js';
import { ANCHORAGES, SWING, HELM, ANCHORED, HELMED, COASTING, homeHull, hullPose, hullAt, coastLeft, toLocal, onHull } from '../src/world/charterdata.js';
import { seaAt } from '../src/activities/fishing/offshore.js';
import { SCHOOL, seedOf, sonarAt } from '../src/activities/fishing/schools.js';

const KEY = 'hulls';
const BOUND = 1e5;
/** A helmed record is stored every SAVE ms, sent every FAR ms to those out of view, and sent back to a refused holder at most every ECHO ms. */
const SAVE = 5000;
const FAR = 1000;
const ECHO = 1000;
/** Helm claims and releases: CLAIMS.burst per connection, then one per CLAIMS.ms. */
const CLAIMS = { burst: 4, ms: 2000 };
const TAU = Math.PI * 2;
/** Who left from a deck is kept BACK.ms (stored under BACK.key), when the region last had them within BACK.pad m of it. */
export const BACK = { ms: 180000, pad: 0.5, key: 'aboard' };
const _p = {}, _l = [0, 0];

export class Hulls {
  /** move: the region's movement budget (MOVE: span and grace, in seconds), which a helmed hull's path is held to as a player's is. */
  constructor(region, move) {
    this.region = region;
    this.move = move;
    this.recs = ANCHORAGES.map(() => null);
    this.meta = ANCHORAGES.map(() => ({ at: 0, bank: 0, seen: 0, saved: 0, far: 0, echo: 0, dirty: false }));
    this.timer = null;
    /** account → { i, away, x, z, at }: who left from charter i's deck (away: she was away from home), for BACK.ms. */
    this.left = new Map();
  }

  /** Takes the stored leavers back after the object slept or restarted, dropping any past BACK.ms. */
  loadLeft(stored, now = Date.now()) {
    if (!Array.isArray(stored)) return;
    for (const e of stored) {
      if (!Array.isArray(e) || typeof e[0] !== 'string' || !e[0]) continue;
      const [account, i, away, x, z, at] = e;
      if (Number.isInteger(i) && i >= 0 && i < this.recs.length && [x, z, at].every(Number.isFinite) && now - at <= BACK.ms) this.left.set(account, { i, away: !!away, x, z, at });
    }
  }

  saveLeft(now) {
    for (const [k, e] of this.left) if (now - e.at > BACK.ms) this.left.delete(k);
    const rows = [...this.left].map(([k, e]) => [k, e.i, e.away ? 1 : 0, e.x, e.z, e.at]);
    this.region.ctx.waitUntil?.(rows.length ? this.region.ctx.storage.put(BACK.key, rows) : this.region.ctx.storage.delete(BACK.key));
  }

  /** Takes the stored records back after the object slept or restarted. */
  load(stored) {
    if (!Array.isArray(stored)) return;
    const now = Date.now();
    stored.forEach((rec, i) => {
      if (i >= this.recs.length || !Array.isArray(rec) || rec.length !== 10 || rec[0] !== i || !rec.every(Number.isFinite)) return;
      this.recs[i] = rec;
      this.meta[i].at = now;
    });
    this.watch();
  }

  save() {
    const now = Date.now();
    for (const m of this.meta) m.saved = now;
    this.region.ctx.waitUntil?.(this.recs.some(Boolean) ? this.region.ctx.storage.put(KEY, this.recs) : this.region.ctx.storage.delete(KEY));
  }

  /** Charter i's record, at home when the region holds none. */
  rec(i) {
    return this.recs[i] || homeHull(i);
  }

  /** The records away from home, each brought up to now. */
  list(now) {
    this.sweep(now);
    return this.recs.filter(Boolean);
  }

  /** A connection said hello: it is sent the records away from home, when there are any. */
  greet(c, now) {
    const away = this.list(now);
    if (away.length) this.region.text(c, [0, ['e', 'hulls', away]]);
    this.welcomeBack(c, now);
  }

  /**
   * A hello from an account that left from a deck within BACK.ms: once, it is told to come back aboard while that
   * charter still runs, else where it was, for the nearest shore. The landing is an announced travel the move check takes.
   */
  welcomeBack(c, now) {
    const e = c.account && this.left?.get(c.account);
    if (!e) return;
    this.left.delete(c.account);
    this.saveLeft(now);
    if (now - e.at > BACK.ms) return;
    const runs = !e.away || !!this.recs[e.i];
    if (runs) {
      hullPose(this.rec(e.i), now, _p);
      c.travel = { x: _p.x, z: _p.z, at: now };
    }
    this.region.text(c, [0, ['e', 'aboard', runs ? [e.i] : [-1, Math.round(e.x * 10) / 10, Math.round(e.z * 10) / 10]]]);
  }

  /** The charter whose deck holds (x, z) at now, grown by pad m, or -1. */
  deck(x, z, now, pad = 0) {
    return hullAt(this.recs, x, z, now, pad);
  }

  /** Whether connection c's player stands within pad m of charter i's deck in pose p. */
  aboard(c, p, pad) {
    if (!c.pos || !c.mv) return false;
    toLocal(p, c.pos.x, c.pos.z, _l);
    return onHull(_l[0], _l[1], pad);
  }

  /** Sends charter i's record to the whole room and stores the records. */
  all(i) {
    const out = JSON.stringify([0, ['e', 'hull', this.rec(i)]]);
    for (const o of this.region.conns.values()) if (o.hello) this.region.send(o, out);
    this.meta[i].dirty = false;
    this.save();
    this.watch();
  }

  tell(c, i) {
    this.region.text(c, [0, ['e', 'hull', this.rec(i)]]);
  }

  /** The helm lets go of charter i: it coasts from where the region last had it, or anchors at once when it is at rest or would coast ashore. */
  lose(i, now) {
    const r = this.recs[i], sp = Math.hypot(r[5], r[6]), T = HELM.coast;
    const afloat = [0.5, 1].every((k) => seaAt(r[2] + (r[5] * T * k) / 2, r[3] + (r[6] * T * k) / 2));
    this.recs[i] = (sp > 0.01 || Math.abs(r[7]) > 0.001) && afloat ? [i, COASTING, r[2], r[3], r[4], r[5], r[6], r[7], now, 0] : [i, ANCHORED, r[2], r[3], r[4], 0, 0, 0, now, 0];
    this.meta[i].seen = now;
    this.all(i);
  }

  /**
   * Brings every record up to now: a helm whose holder is gone or silent is lost, a coasting hull that came to rest is
   * anchored there, and one anchored away from home with nobody aboard for HELM.home ms goes home.
   */
  sweep(now) {
    for (let i = 0; i < this.recs.length; i++) {
      const r = this.recs[i], m = this.meta[i];
      if (!r) continue;
      if (r[1] === HELMED) {
        if (this.region.conns.get(r[9])?.hello && now - m.at <= HELM.stale) continue;
        this.lose(i, now);
      } else if (r[1] === COASTING) {
        if (now - r[8] < HELM.coast * 1000) continue;
        hullPose(r, now, _p);
        this.recs[i] = [i, ANCHORED, _p.x, _p.z, _p.a, 0, 0, 0, r[8] + HELM.coast * 1000, 0];
        m.seen = now;
        this.all(i);
      } else {
        hullPose(r, now, _p);
        let held = false;
        for (const o of this.region.conns.values()) if ((held = this.aboard(o, _p, HELM.pad))) break;
        if (held) m.seen = now;
        else if (now - Math.max(m.seen, r[8]) >= HELM.home) {
          this.recs[i] = null;
          this.all(i);
        }
      }
    }
  }

  /** Wakes for the next lost helm or hull coming to rest, while there is one to wait for. */
  watch() {
    if (this.timer || !this.recs.some((r) => r && r[1] !== ANCHORED)) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.sweep(this.region.clock());
      this.watch();
    }, 500);
  }

  /** The room's minute: the check that sends an empty charter home. */
  minute(now) {
    this.sweep(now);
  }

  /** Connection c was sent back to the fountain (Region.back): a charter whose helm it holds goes home at once. */
  home(c) {
    this.recs.forEach((r, i) => {
      if (!r || r[1] !== HELMED || r[9] !== c.tid) return;
      this.recs[i] = null;
      this.all(i);
    });
  }

  /** A connection closed: a helm it held is lost at once. */
  drop(c) {
    const now = this.region.clock();
    if (c.account && c.pos && c.mv && this.left) {
      const i = hullAt(this.recs, c.pos.x, c.pos.z, c.mv.at, BACK.pad);
      if (i >= 0) {
        this.left.set(c.account, { i, away: !!this.recs[i], x: c.pos.x, z: c.pos.z, at: now });
        this.saveLeft(now);
      }
    }
    this.recs.forEach((r, i) => {
      if (r && r[1] === HELMED && r[9] === c.tid) this.lose(i, now);
    });
  }

  message(c, type, d, now) {
    const i = Array.isArray(d) ? d[0] : -1;
    if (!Number.isInteger(i) || i < 0 || i >= this.recs.length) return;
    this.sweep(now);
    if (type === 'helm') this.helm(c, i, d[1] === 1, now);
    else this.hull(c, i, d, now);
  }

  helm(c, i, claim, now) {
    const r = this.rec(i), m = this.meta[i];
    if (!draw((c.helms ||= { at: now, left: CLAIMS.burst }), CLAIMS.burst, CLAIMS.ms, now)) return;
    if (!claim) {
      if (r[1] === HELMED && r[9] === c.tid) this.lose(i, now);
      return;
    }
    if (r[1] === HELMED || this.recs.some((o) => o && o[1] === HELMED && o[9] === c.tid) || !this.aboard(c, hullPose(r, now, _p), HELM.pad)) return this.tell(c, i);
    const k = r[1] === COASTING ? coastLeft((now - r[8]) / 1000) : 0;
    this.recs[i] = [i, HELMED, _p.x, _p.z, _p.a, r[5] * k, r[6] * k, r[7] * k, now, c.tid];
    Object.assign(m, { at: now, bank: 0, seen: now, ping: 0, sonar: false });
    this.all(i);
  }

  /** Sends a refused holder the record the region holds, at most once per ECHO ms. */
  refuse(c, i, now, kind, detail) {
    const m = this.meta[i];
    if (kind) this.region.flag(c, kind, detail);
    if (now - m.echo < ECHO) return;
    m.echo = now;
    this.tell(c, i);
  }

  /**
   * The holder's hull: taken when it is on the sea, within the helm's speed and turn rate, no farther from the last
   * one than the time since allows (the players' budget, at HELM.top and HELM.turn), and its holder is still aboard.
   */
  hull(c, i, d, now) {
    const r = this.recs[i], m = this.meta[i];
    if (!r || r[1] !== HELMED || r[9] !== c.tid) return;
    const [, x, z, a, vx, vz, w] = d;
    if (![x, z, a, vx, vz, w].every((v) => Number.isFinite(v) && Math.abs(v) < BOUND)) return;
    const top = HELM.top * HELM.slack, turn = HELM.turn * HELM.slack, sp = Math.hypot(vx, vz);
    if (sp > top || Math.abs(w) > turn) return this.refuse(c, i, now, 'hull_speed', { i, v: Math.round(sp * 10) / 10, w: Math.round(w * 100) / 100, top });
    const bank = Math.min(this.move.span, m.bank + Math.max(0, now - r[8]) / 1000);
    const h = Math.hypot(x - r[2], z - r[3]), da = Math.abs(((((a - r[4]) % TAU) + TAU + Math.PI) % TAU) - Math.PI);
    const need = Math.max(h / top, da / turn);
    if (need > bank + this.move.grace) return this.refuse(c, i, now, h > top * this.move.span ? 'hull_teleport' : 'hull_speed', { i, h: Math.round(h), a: Math.round(da * 100) / 100, top });
    _p.x = x;
    _p.z = z;
    _p.a = a;
    if (!seaAt(x, z) || !this.aboard(c, _p, HELM.reach)) return this.refuse(c, i, now);
    this.recs[i] = [i, HELMED, x, z, a, vx, vz, w, now, c.tid];
    Object.assign(m, { at: now, bank: bank - need, seen: now, dirty: true });
    this.sonar(c, m, x, z, a, now);
    if (Date.now() - m.saved >= SAVE) this.save();
    this.region.schedule();
  }

  /**
   * The holder's sonar (fishing/schools.js sonarAt), at most every SCHOOL.ping ms: ['e', 'sonar', [s, b]] to them alone
   * while a hidden school is in range, then [0, 0] once when it is lost. Off while the SCHOOL_SEED secret is unset.
   */
  sonar(c, m, x, z, a, now) {
    if (now - (m.ping || 0) < SCHOOL.ping) return;
    const seed = seedOf(this.region.env?.SCHOOL_SEED);
    if (!seed) return;
    m.ping = now;
    const v = sonarAt(seed, now, x, z, a);
    if (v || m.sonar) this.region.text(c, [0, ['e', 'sonar', v || [0, 0]]]);
    m.sonar = !!v;
  }

  /** The tick's share: each hull steered since the last one goes to those in view of it, and every FAR ms to those in range. Returns whether any went out. */
  flush() {
    const now = Date.now(), near = RT.viewLeave * RT.viewLeave, range = SWING.range * SWING.range;
    let sent = false;
    for (let i = 0; i < this.recs.length; i++) {
      const r = this.recs[i], m = this.meta[i];
      if (!r || !m.dirty) continue;
      m.dirty = false;
      sent = true;
      const far = now - m.far >= FAR, out = JSON.stringify([0, ['e', 'hull', r]]);
      if (far) m.far = now;
      for (const o of this.region.conns.values()) {
        if (!o.hello || !o.pos || o.tid === r[9]) continue;
        const d = (o.pos.x - r[2]) ** 2 + (o.pos.z - r[3]) ** 2;
        if (d < near || (far && d < range)) this.region.send(o, out);
      }
    }
    return sent;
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
