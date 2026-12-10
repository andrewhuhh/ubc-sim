import { Cast, castLook } from './cast.js';
import { bodyAxis } from '../core/interact.js';
import { QUALITY } from '../core/quality.js';
import { gameNow } from '../net/clock.js';
import { BUSY, QUEUE_SHARE, POOL, FOLK_LINES } from './hubfolkdata.js';

// Students in a hub realm (the Nest): a small cast pool of its own, drawn only while a hub is shown. When the hub opens,
// a share of the pool by game hour (hubfolkdata.js) sits on free seats (Interiors.hub.seats, typing at tables) and a few
// stand in line at counters ('queue' spots). The picks are seeded by the game day and hour, so players in the hub see
// the same people in the same places. A seat a player or peer holds (ctx.held(i), the client's own guess) is never
// taken, and a student sitting on one that becomes held stands up beside it and leaves a few seconds later; nothing
// here claims seats with the region. They can be talked to, like the crowd outside.

const [OPEN, CLOSE] = ['open', 'close'];
/** How often (s) seated students check whether their seat was taken, and how long (s) one stands before leaving. */
const CHECK = 0.5, LEAVE = 5;
/** Where a student stands up to beside a taken seat (m to the side). */
const ASIDE = 0.7;
/** How far (m) a queue spot must be from any venue spot to be used (venues run their own lines). */
const VENUE_R = 1.5;
const SHIRTS = ['#2f62b0', '#b8322a', '#e0a526', '#3f7a4a', '#6b4a9a', '#d9d4c7', '#24282c', '#c8642a', '#4a8fa8', '#8a2f4a'];
const PANTS = ['#24282c', '#2f3a52', '#5a5048', '#1d2633', '#6b6157'];

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The share of the pool out at game hour h. */
export function busyAt(h) {
  let k = BUSY[0][1];
  for (const [from, share] of BUSY) if (h >= from) k = share;
  return k;
}

/** Picks n distinct indexes of list where ok(i), in a seeded order. */
function pickFree(list, n, ok, rand) {
  const idx = [];
  for (let i = 0; i < list.length; i++) if (ok(i)) idx.push(i);
  for (let i = idx.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [idx[i], idx[j]] = [idx[j], idx[i]];
  }
  return idx.slice(0, n);
}

export class HubFolk {
  /** ctx: { scene, player, camera, held(i): whether hub seat i is held, game?: () => gameNow() }, interiors: the Interiors system. */
  constructor(ctx, interiors) {
    this.ctx = ctx;
    this.interiors = interiors;
    this.size = Math.max(POOL.min, Math.min(POOL.max, Math.round(QUALITY.crowd * POOL.per)));
    this.cast = new Cast(ctx, this.size);
    this.cast.indoor = true;
    interiors.riders.push(this.cast.bodies.people, this.cast.bodies.umbrellas);
    this.pool = Array.from({ length: this.size }, (_, k) => this.cast.add({ name: '', x: 0, z: 0, shown: false, lines: FOLK_LINES, line: k * 5 }));
    this.out = [];
    this.st = null;
    this.t = 0;
    interiors.on(OPEN, (e, st) => {
      if (st === interiors.hub) this.fill(st);
    });
    interiors.on(CLOSE, (e, st) => {
      if (st === this.st) this.clear();
    });
  }

  get materials() {
    return this.cast.materials;
  }

  /** Seats and lines up the hub's students for the game hour now. */
  fill(st) {
    this.clear();
    this.st = st;
    const g = (this.ctx.game || gameNow)(), hour = Math.floor(g.hour), rand = rng(g.day * 31 + hour * 7 + 13);
    const n = Math.round(this.size * busyAt(hour)), queued = Math.round(n * QUEUE_SHARE);
    const seats = st.seats || [], venues = (st.spots || []).filter((s) => s.kind === 'venue');
    const queues = (st.spots || []).filter((s) => s.kind === 'queue' && !venues.some((v) => Math.hypot(v.x - s.x, v.z - s.z) < VENUE_R));
    const sat = pickFree(seats, n - Math.min(queued, queues.length), (i) => !this.ctx.held(i), rand);
    const lined = pickFree(queues, n - sat.length, () => true, rand);
    let k = 0;
    for (const i of sat) {
      const s = seats[i], p = this.pool[k++];
      this.dress(p, rand);
      this.cast.place(p, s.x + Math.sin(s.h) * 0.06, s.z + Math.cos(s.h) * 0.06, s.h);
      Object.assign(p, { y: s.ground, seat: s.y - s.ground, act: s.table != null && rand() < 0.6 ? 'type' : 'sit', at: i, leave: 0, shown: true });
      this.out.push(p);
    }
    for (const q of lined) {
      const s = queues[q], p = this.pool[k++];
      this.dress(p, rand);
      this.cast.place(p, s.x, s.z, s.heading);
      Object.assign(p, { y: s.y, seat: 0, act: 'stand', at: -1, leave: 0, shown: true });
      this.out.push(p);
    }
  }

  dress(p, rand) {
    p.look = castLook(Math.floor(rand() * 1e6), SHIRTS[Math.floor(rand() * SHIRTS.length)], PANTS[Math.floor(rand() * PANTS.length)]);
    p.scale = 0.94 + rand() * 0.1;
  }

  clear() {
    for (const p of this.out) p.shown = false;
    this.out = [];
    this.st = null;
  }

  /** The student in reach to talk to, as a small target for the E pick. */
  target(hint) {
    const n = this.out.length ? this.cast.nearest : null;
    if (!n) return null;
    const b = bodyAxis(n);
    return { key: n, x: b.x, z: b.z, prompt: hint + ' Talk to student', act: () => (this.cast.talk(n), true), hl: { person: n } };
  }

  update(dt) {
    const on = this.out.length > 0 && this.st === this.interiors.hub;
    if (on && (this.t += dt) >= CHECK) {
      this.t = 0;
      const seats = this.st.seats || [];
      for (const p of this.out) {
        if (p.leave) {
          if (performance.now() > p.leave) p.shown = false;
          continue;
        }
        if (p.at < 0 || !this.ctx.held(p.at)) continue;
        const s = seats[p.at], side = Math.cos(s.h), along = -Math.sin(s.h);
        this.cast.place(p, s.x + side * ASIDE, s.z + along * ASIDE, s.h);
        Object.assign(p, { y: s.ground, seat: 0, act: 'stand', at: -1, leave: performance.now() + LEAVE * 1000 });
      }
    }
    this.cast.update(dt, on);
    this.cast.hud(on && this.ctx.state?.() === 'play');
  }
}
