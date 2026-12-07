// One zone's ball fight round (server/fight.js keeps one per zone that has fighters). Pure: it never sends or
// schedules; Fights calls step() at wake() and after every join or leave, and sends board() on each change.
//
// Phases: 'open' (0 or 1 fighter, no clock), 'count' (ROUND.count s once a 2nd fighter is in), 'live' (ROUND.live s or
// the first to ROUND.first KOs; down to one fighter the clock stops for ROUND.grace s, then the round ends 'empty'),
// 'done' (ROUND.results s of results, then 'count' again with 2 or more fighters, else 'open').
// Rows are kept by account (a guest by player id): a fighter who leaves keeps a greyed row with the score frozen and
// picks it back up on rejoining the same round. Places go to the fighters still in at the end, by KOs, then fewer
// downs, then who reached the score first.
import { ROUND, CALL } from '../src/activities/ballfight/fightdata.js';
import { generatedName } from '../src/net/autoname.js';

const S = 1000;

export class Round {
  constructor(zone) {
    this.zone = zone;
    this.ph = 'open';
    this.ends = 0;
    this.started = 0;
    this.ended = 0;
    this.paused = 0;
    this.left = 0;
    this.reason = '';
    this.n = 0;
    this.rows = new Map();
    this.called = 0;
  }

  key(c) {
    return c.account || 'p:' + c.id;
  }

  /** c is fighting in this zone now. */
  join(c, now) {
    const k = this.key(c);
    const row = this.rows.get(k) || { account: c.account || null, kos: 0, downs: 0, ms: 0, throws: 0, victims: {}, at: now, since: 0, in: false };
    Object.assign(row, { id: c.id, name: c.name || generatedName(c.account || c.id), code: c.code || null });
    if (!row.in) Object.assign(row, { in: true, since: now });
    this.rows.set(k, row);
  }

  /** c stopped fighting in this zone (left, removed or gone). */
  leave(c, now) {
    const row = this.rows.get(this.key(c));
    if (!row?.in) return;
    row.in = false;
    row.ms += now - row.since;
    if (this.ph === 'open' || this.ph === 'count') this.rows.delete(this.key(c));
  }

  get fighters() {
    let n = 0;
    for (const r of this.rows.values()) if (r.in) n++;
    return n;
  }

  get scoring() {
    return this.ph === 'live';
  }

  throw(c) {
    const row = this.scoring && this.rows.get(this.key(c));
    if (row) row.throws++;
  }

  /** s knocked t out: scored while live. True when s reached ROUND.first. */
  ko(s, t, now) {
    if (!this.scoring) return false;
    const a = this.rows.get(this.key(s)), b = this.rows.get(this.key(t));
    if (b) b.downs++;
    if (!a) return false;
    a.kos++;
    a.at = now;
    if (t.account) a.victims[t.account] = (a.victims[t.account] || 0) + 1;
    return a.kos >= ROUND.first;
  }

  /** Rows in rank order: by KOs, then fewer downs, then who got there first. */
  ranked() {
    return [...this.rows.values()].sort((a, b) => b.kos - a.kos || a.downs - b.downs || a.at - b.at);
  }

  /** Places, 1.. for fighters still in (in rank order), 0 for those who left. */
  places() {
    const out = new Map();
    let p = 0;
    for (const r of this.ranked()) out.set(r, r.in ? ++p : 0);
    return out;
  }

  /** The next time step() has something to do, or 0. */
  wake() {
    if (this.ph === 'open') return 0;
    return this.paused ? this.paused + ROUND.grace * S : this.ends;
  }

  /**
   * Moves the round on at `now`: returns 'count', 'live', 'done', 'open', 'pause' or 'resume' when the phase or the clock
   * changed (Fights sends the board), or ''. 'live' means a new round started (Fights refills the fighters).
   */
  step(now) {
    const n = this.fighters;
    if (this.ph === 'open') {
      if (n < 2) return '';
      return this.count(now);
    }
    if (this.ph === 'count') {
      if (n < 2) return this.open();
      if (now < this.ends) return '';
      this.ph = 'live';
      this.n++;
      this.started = now;
      this.ends = now + ROUND.live * S;
      this.paused = 0;
      for (const [k, r] of this.rows) {
        if (!r.in) this.rows.delete(k);
        else Object.assign(r, { kos: 0, downs: 0, ms: 0, throws: 0, victims: {}, at: now, since: now });
      }
      return 'live';
    }
    if (this.ph === 'live') {
      if (this.paused) {
        if (n >= 2) {
          this.ends = now + this.left;
          this.paused = 0;
          return 'resume';
        }
        return now >= this.paused + ROUND.grace * S ? this.end('empty', now) : '';
      }
      if (n < 2) {
        this.paused = now;
        this.left = Math.max(0, this.ends - now);
        return 'pause';
      }
      return now >= this.ends ? this.end('time', now) : '';
    }
    if (now < this.ends) return '';
    for (const [k, r] of this.rows) if (!r.in) this.rows.delete(k);
    return n >= 2 ? this.count(now) : this.open();
  }

  count(now) {
    this.ph = 'count';
    this.ends = now + ROUND.count * S;
    this.paused = 0;
    return 'count';
  }

  open() {
    this.ph = 'open';
    this.ends = 0;
    this.paused = 0;
    return 'open';
  }

  /** Ends the live round for `reason` ('score', 'time' or 'empty'): results start. */
  end(reason, now) {
    this.ph = 'done';
    this.reason = reason;
    this.ended = now;
    this.paused = 0;
    this.ends = now + ROUND.results * S;
    for (const r of this.rows.values()) if (r.in) {
      r.ms += now - r.since;
      r.since = now;
    }
    return 'done';
  }

  /** The finished round for fightpay.settle(): fighters with an account, placed when still in. */
  result(room, zoneId) {
    const places = this.places();
    const players = this.ranked().filter((r) => r.account).map((r) => ({ account: r.account, name: r.name, code: r.code, kos: r.kos, downs: r.downs, place: places.get(r), ms: r.ms, throws: r.throws, victims: { ...r.victims } }));
    return { room, zone: zoneId, started: this.started, ended: this.ended, reason: this.reason, players };
  }

  /** What clients get: { zone, ph, n, left (ms to the phase's end, or the frozen clock while paused), paused, why, board: [[id, name, kos, downs, place], ...] }. */
  board(now) {
    const places = this.places();
    const left = this.paused ? this.left : this.ph === 'open' ? 0 : Math.max(0, this.ends - now);
    return {
      zone: this.zone, ph: this.ph, n: this.n, left, ...(this.paused ? { paused: 1, grace: Math.max(0, this.paused + ROUND.grace * S - now) } : {}),
      ...(this.ph === 'done' ? { why: this.reason } : {}),
      ...(now < this.called ? { called: this.called - now } : {}),
      ...(this.fighters >= CALL.full ? { full: 1 } : {}),
      board: this.ranked().map((r) => [r.id, r.name, r.kos, r.downs, places.get(r)]),
    };
  }
}
