import { env, runInDurableObject } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import { client, established } from './helpers.js';
import { SESSION_COOKIE } from '../../src/net/protocol.js';
import { TIERS, RULES, PAIRS, STOPS, PICKUPS, DROPOFFS, distOf, tierOf, handOf } from '../../src/activities/courier/courierdata.js';
import { COURIER, courierPay } from '../../src/economy/prices.js';
import { PAYOUTS, WALLET_MAX } from '../../src/economy/actions.js';
import { getCourier, postCourier, boardOf, windowOf, FASTEST, quoteOf, creditQuoted } from '../courier.js';
import { medalsOf, parOf } from '../../src/activities/courier/courierdata.js';
import { COURIER_SPEED, COURIER_FARES, courierFare } from '../../src/economy/prices.js';
const fare = (b) => courierFare(b.tier, b.dist);
/** Draws the quoted Courier meter (PAYOUTS.courierq) down to `left` cents at T0, a payout at a time. */
const drainTo = async (id, left) => {
  for (let i = 0, rest = PAYOUTS.courierq.burst - left; rest > 0; i++, rest -= PAYOUTS.courierq.max) await grantOnce(env, id, 'courierq', Math.min(rest, PAYOUTS.courierq.max), 'courier:drain' + i, T0);
};
import { grantOnce } from '../econ.js';
import { bump } from '../stats.js';
import { COURSES } from '../../src/activities/transcript/transcriptdata.js';
import { BUS_STOPS } from '../../src/world/stopdata.js';
import { HUB } from '../../src/world/trafficdata.js';
import campus from '../../data/campus.json';

async function player() {
  const c = client();
  c.id = (await c.call('POST', '/api/session')).data.account.id;
  await established(c.id);
  return c;
}
/**
 * Calls a courier handler as `c` at time `now`. The region places the player per `fixes` ({ room: [{ tid, x, z, at }] }),
 * or with `fix` as one connection (tid 1) in the world room; the Presence object lists every room in `fixes`.
 */
async function call(c, fn, { body, now, quotes = false, fix = null, fixes = fix ? { world: [conn(1, fix)] } : {} } = {}) {
  const region = { idFromName: (n) => n, get: (name) => ({ fixes: async () => (fixes[name.split('/')[0]] || []).map((f) => ({ opened: OPENED, hops: [], ...f })) }) };
  const pres = { idFromName: (n) => n, get: () => ({ where: async () => ({ room: Object.keys(fixes)[0] || null, rooms: ['world', ...Object.keys(fixes)] }) }) };
  const req = new Request('https://ubcsim.test/api/courier?v=2', {
    method: body ? 'POST' : 'GET',
    headers: { Cookie: SESSION_COOKIE + '=' + c.jar.token, 'CF-Connecting-IP': 'fd00::c0', ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  try {
    const res = await fn(req, { ...env, REGION: region, PRESENCE: pres, COURIER_QUOTES: quotes ? '1' : '' }, now);
    return { status: res.status, data: await res.json() };
  } catch (e) {
    return { status: e.status, data: { error: e.message, ...(e.extra || {}) } };
  }
}
const OPENED = Date.UTC(2026, 11, 7, 19, 0, 0);
/** A region connection: tid, the fix, and anything else ({ opened, hops }). */
const conn = (tid, fix, more = {}) => ({ tid, ...fix, ...more });
const atStop = (id, now) => ({ x: handOf(id).x + 1, z: handOf(id).z, at: now - 500 });
const T0 = Date.UTC(2026, 11, 7, 20, 0, 0);
const nears = (c, now = T0) => boardOf(c.id, windowOf(now)).filter((b) => b.tier === 'near');
const near = (c, now = T0) => nears(c, now)[0];
const stat = async (id, k) => (await env.DB.prepare('SELECT n FROM player_stats WHERE account_id = ? AND stat = ?').bind(id, k).first('n')) ?? 0;
const wallet = async (c) => (await c.call('GET', '/api/save')).data.data?.sections.wallet?.keys.wallet.cents ?? 0;
const row = (id, job) => env.DB.prepare('SELECT * FROM deliveries WHERE account_id = ? AND job = ?').bind(id, job).first();
const anomalies = async (id) => (await env.DB.prepare("SELECT COUNT(*) AS n FROM anomalies WHERE account_id = ? AND kind = 'courier'").bind(id).first('n')) || 0;
const fill = (id, n, prefix, state = 'done') => env.DB.batch(Array.from({ length: n }, (_, i) => env.DB.prepare("INSERT INTO deliveries (account_id, job, tier, from_id, to_id, dist, took_at, state, pay, paid, day) VALUES (?, ?, 'near', 'a', 'b', 300, ?, ?, 0, 0, '2026-12-07')").bind(id, prefix + i, T0 - 1000, state)));

/** Takes and picks up `b` for `c` at T0, in the world room as connection tid 1. */
async function picked(c, b) {
  await call(c, postCourier, { body: { action: 'take', id: b.id }, now: T0 });
  expect((await call(c, postCourier, { body: { action: 'pick' }, now: T0, fix: atStop(b.from, T0) })).data.job.state).toBe('picked');
}

describe('courier data', () => {
  it('has unique stops, pairs in every tier, and pay rising with tier', () => {
    expect(new Set([...PICKUPS, ...DROPOFFS].map((s) => s.id)).size).toBe(PICKUPS.length + DROPOFFS.length);
    for (const t of Object.keys(TIERS)) expect(PAIRS[t].length, t).toBeGreaterThanOrEqual(TIERS[t].slots * 3);
    for (const [a, b] of PAIRS.mid) expect(tierOf(distOf(a, b))).toBe('mid');
    expect(courierPay('near', 500)).toBeLessThan(courierPay('mid', 1000));
    expect(courierPay('mid', 1500)).toBeLessThan(courierPay('far', 2000));
  });

  it('keeps the largest owed pay (far, full tip) under one PAYOUTS.courier payout, and never refuses a car', () => {
    expect(Math.floor(courierPay('far', TIERS.far.max) * (1 + COURIER.tip))).toBeLessThanOrEqual(PAYOUTS.courier.max);
    expect(FASTEST).toBeGreaterThanOrEqual(60);
  });

  it('puts Gage Mini Mart on its reachable doorstep inside the default reach, and names the Wreck Beach market', async () => {
    expect(STOPS.gagemart).toMatchObject({ at: [-420.7, -992.5] });
    expect(STOPS.gagemart.r).toBeUndefined();
    expect(STOPS.market.name).toBe('Wreck Beach Night Market');
    const c = await player(), w = windowOf(T0);
    const job = Array.from({ length: 2000 }, (_, k) => boardOf(c.id, w + k)).flat().find((b) => b.tier === 'near' && b.from === 'gagemart');
    const now = (+job.id.split('.')[0]) * RULES.window + 1000;
    await call(c, postCourier, { body: { action: 'take', id: job.id }, now });
    expect((await call(c, postCourier, { body: { action: 'pick' }, now, fix: { x: -420.7, z: -992.5, at: now } })).data.job.state).toBe('picked');
  });

  it('gives every stop a sender or recipient to hand over to, near the place its pay is measured from', () => {
    for (const s of [...PICKUPS, ...DROPOFFS]) {
      expect(s.hand, s.id).toHaveLength(3);
      expect(Math.hypot(s.hand[0] - s.at[0], s.hand[1] - s.at[1]), s.id).toBeLessThanOrEqual(25);
    }
  });

  it('hands over only beside the sender and the recipient, not anywhere at the place', async () => {
    const c = await player(), w = windowOf(T0);
    const job = Array.from({ length: 2000 }, (_, k) => boardOf(c.id, w + k)).flat().find((b) => b.tier === 'near' && b.from === 'bookstore');
    const now = (+job.id.split('.')[0]) * RULES.window + 1000, h = handOf('bookstore');
    await call(c, postCourier, { body: { action: 'take', id: job.id }, now });
    expect((await call(c, postCourier, { body: { action: 'pick' }, now, fix: { x: STOPS.bookstore.at[0], z: STOPS.bookstore.at[1], at: now } })).data.error).toBe('far');
    expect((await call(c, postCourier, { body: { action: 'pick' }, now, fix: { x: h.x + RULES.reach + 1, z: h.z, at: now } })).data.error).toBe('far');
    expect((await call(c, postCourier, { body: { action: 'pick' }, now, fix: { x: h.x + 1.5, z: h.z, at: now } })).data.job.state).toBe('picked');
  });

  it('rolls the same board for an account and window, and a new one next window', () => {
    const w = windowOf(T0);
    expect(boardOf('a', w)).toEqual(boardOf('a', w));
    expect(boardOf('a', w).map((b) => b.from + b.to)).not.toEqual(boardOf('a', w + 1).map((b) => b.from + b.to));
    expect(boardOf('a', w).length).toBe(Object.values(TIERS).reduce((n, t) => n + t.slots, 0));
  });
});

describe('/api/courier', () => {
  it('only opens replacement ids as the corresponding tier is consumed, including across a board turn', async () => {
    const c = await player(), w = windowOf(T0);
    const get = async (now) => (await call(c, getCourier, { now })).data.board.filter((b) => !b.taken);
    const take = async (id, now) => call(c, postCourier, { body: { action: 'take', id }, now });
    const start = await get(T0), initial = start.filter((b) => b.tier === 'near');
    const replacement = w + '.near.3';
    expect((await take(replacement, T0)).data.error).toBe('gone');
    await picked(c, initial[1]);
    const now = T0 + 60e3;
    expect((await call(c, postCourier, { body: { action: 'drop' }, now, fix: atStop(initial[1].to, now) })).status).toBe(200);
    const after = await get(now);
    expect(after.filter((b) => b.id !== replacement)).toEqual(start.filter((b) => b.id !== initial[1].id));
    expect(after.length).toBe(start.length);
    expect((await take(initial[1].id, now)).data.error).toBe('gone');
    expect((await take(w + '.near.4', now)).data.error).toBe('gone');
    expect((await take(replacement, T0 + RULES.window)).data.job).toMatchObject(after.find((b) => b.id === replacement));
  });

  it('keeps all three nearby slots available beyond single-digit replacement ids', async () => {
    const c = await player(), w = windowOf(T0);
    await fill(c.id, 12, w + '.near.');
    const open = (await call(c, getCourier, { now: T0 })).data.board.filter((b) => b.tier === 'near' && !b.taken);
    expect(open.map((b) => b.id)).toEqual([12, 13, 14].map((i) => w + '.near.' + i));
    expect((await call(c, postCourier, { body: { action: 'take', id: open[2].id }, now: T0 })).data.job).toMatchObject(open[2]);
  });

  it('runs a job from take to an on-time drop, paid once, counted and credited', async () => {
    const c = await player(), b = near(c);
    const board = await call(c, getCourier, { now: T0 });
    expect(board.data.board.find((x) => x.tier === 'mid').lock).toBe(3);
    expect((await call(c, postCourier, { body: { action: 'take', id: b.id }, now: T0 })).data.job.state).toBe('taken');
    expect((await call(c, postCourier, { body: { action: 'take', id: nears(c)[1].id }, now: T0 })).data.error).toBe('busy');
    expect((await call(c, postCourier, { body: { action: 'pick' }, now: T0 + 30e3, fix: atStop(b.to, T0 + 30e3) })).data.error).toBe('far');
    expect((await call(c, postCourier, { body: { action: 'pick' }, now: T0 + 30e3, fix: { ...atStop(b.from, T0), at: T0 + 30e3 - RULES.fixMs - 1 } })).data.error).toBe('no_fix');
    expect((await call(c, postCourier, { body: { action: 'pick', room: 'world' }, now: T0 + 30e3 })).data.error).toBe('no_fix');
    expect((await call(c, postCourier, { body: { action: 'pick' }, now: T0 + 30e3, fix: atStop(b.from, T0 + 30e3) })).data.job.state).toBe('picked');
    const t = T0 + 30e3 + Math.round(b.par / 2);
    const before = await wallet(c);
    const drop = await call(c, postCourier, { body: { action: 'drop' }, now: t, fix: atStop(b.to, t) });
    expect(drop.data).toMatchObject({ late: false, job: null });
    expect(drop.data.paid).toBe(drop.data.pay);
    expect(drop.data.pay).toBe(b.pay + drop.data.tip);
    expect(drop.data.tip).toBeLessThanOrEqual(Math.floor(b.pay * COURIER.tip));
    expect((await wallet(c)) - before).toBe(drop.data.paid);
    expect(await row(c.id, b.id)).toMatchObject({ state: 'done', pay: drop.data.pay, paid: drop.data.paid });
    expect([await stat(c.id, 'del'), await stat(c.id, 'del:near'), await stat(c.id, 'del:ontime')]).toEqual([1, 1, 1]);
    expect((await call(c, postCourier, { body: { action: 'drop' }, now: t + 1000, fix: atStop(b.to, t + 1000) })).data.error).toBe('none');
    expect((await wallet(c)) - before).toBe(drop.data.paid);
    const after = await call(c, getCourier, { now: t });
    expect(after.data).toMatchObject({ today: 1, job: null });
    expect(after.data.board.find((x) => x.id === b.id).taken).toBe(true);
    expect((await c.call('GET', '/api/progress')).data.xp).toBe(42);
    expect((await c.call('GET', '/api/progress')).data.done.map(([id]) => id)).toContain('comm101');
  });

  it('holds one open job per account even when two takes race', async () => {
    const c = await player(), [a, b] = nears(c);
    const both = await Promise.all([a, b].map((x) => call(c, postCourier, { body: { action: 'take', id: x.id }, now: T0 })));
    expect(both.filter((r) => r.status === 200).length).toBe(1);
    expect(both.find((r) => r.status !== 200).data.error).toBe('busy');
    await expect(env.DB.prepare("INSERT INTO deliveries (account_id, job, tier, from_id, to_id, dist, took_at, state, day) VALUES (?, 'x', 'near', 'a', 'b', 1, 1, 'taken', 'd')").bind(c.id).run()).rejects.toThrow();
  });
});

describe('courier position and identity', () => {
  it('fails closed while two connections have fresh positions, in one room or two, and ignores a stale one', async () => {
    const c = await player(), b = near(c);
    await call(c, postCourier, { body: { action: 'take', id: b.id }, now: T0 });
    const here = atStop(b.from, T0);
    expect((await call(c, postCourier, { body: { action: 'pick' }, now: T0, fixes: { world: [{ tid: 1, ...here }, { tid: 2, ...here, x: 900 }] } })).data.error).toBe('ambiguous');
    expect((await call(c, postCourier, { body: { action: 'pick' }, now: T0, fixes: { world: [{ tid: 1, ...here }], 'room-abc': [{ tid: 4, ...here }] } })).data.error).toBe('ambiguous');
    const stale = { tid: 2, ...here, x: 900, at: T0 - RULES.fixMs - 1 };
    expect((await call(c, postCourier, { body: { action: 'pick' }, now: T0, fixes: { world: [{ tid: 1, ...here }, stale] } })).data.job.state).toBe('picked');
  });

  it('places the player by the server, never by the room the request names', async () => {
    const c = await player(), b = near(c);
    await call(c, postCourier, { body: { action: 'take', id: b.id }, now: T0 });
    expect((await call(c, postCourier, { body: { action: 'pick', room: 'room-abc' }, now: T0, fixes: { 'room-abc': [] } })).data.error).toBe('no_fix');
    expect((await call(c, postCourier, { body: { action: 'pick', room: 'room-zzz' }, now: T0, fix: atStop(b.from, T0) })).data.job.state).toBe('picked');
    expect((await row(c.id, b.id)).room).toBe('world');
  });

  it('binds the drop to the pickup connection: another tab never completes it while that connection is open', async () => {
    const c = await player(), b = near(c);
    await picked(c, b);
    const t = T0 + Math.round(b.par / 2);
    const there = atStop(b.to, t);
    expect((await call(c, postCourier, { body: { action: 'drop' }, now: t, fixes: { world: [conn(1, { ...there, at: t - RULES.fixMs - 1 }), conn(2, there)] } })).data.error).toBe('no_fix');
    expect((await call(c, postCourier, { body: { action: 'drop' }, now: t, fixes: { world: [conn(1, atStop(b.from, t)), conn(2, there, { opened: t - 1000 })] } })).data.error).toBe('far');
    expect((await call(c, postCourier, { body: { action: 'drop' }, now: t, fixes: { world: [conn(1, there), conn(2, there)] } })).data.late).toBe(false);
  });

  it('takes a replacement only once the pickup connection closed and the replacement opened after the pickup', async () => {
    const c = await player(), b = near(c);
    await picked(c, b);
    const t = T0 + Math.round(b.par / 2), there = atStop(b.to, t);
    expect((await call(c, postCourier, { body: { action: 'drop' }, now: t, fixes: { world: [conn(7, there, { opened: T0 - 1000 })] } })).data.error).toBe('conn');
    expect((await call(c, postCourier, { body: { action: 'drop' }, now: t, fixes: { world: [conn(1, there, { opened: OPENED - 5000 })] } })).data.error).toBe('conn');
    expect((await call(c, postCourier, { body: { action: 'drop' }, now: t, fixes: { world: [conn(8, there, { opened: T0 + 1000 }), conn(9, there, { opened: T0 + 2000 })] } })).data.error).toBe('ambiguous');
    expect((await call(c, postCourier, { body: { action: 'drop' }, now: t, fixes: { 'room-abc': [conn(1, there)] } })).data.error).toBe('room');
    const drop = await call(c, postCourier, { body: { action: 'drop' }, now: t, fixes: { world: [conn(9, there, { opened: T0 + 1000 })] } });
    expect(drop.data).toMatchObject({ late: false });
    expect((await row(c.id, b.id)).conn).toBe('9:' + (T0 + 1000));
  });
});

describe('courier speed', () => {
  it('lets a car-speed leg through and refuses a faster one, logging it once per job', async () => {
    const c = await player(), b = nears(c).find((x) => x.dist > 400) || near(c);
    await picked(c, b);
    const tele = T0 + 1000;
    for (let i = 0; i < 3; i++) expect((await call(c, postCourier, { body: { action: 'drop' }, now: tele + i, fix: atStop(b.to, tele + i) })).data.error).toBe('too_soon');
    expect(await anomalies(c.id)).toBe(1);
    const car = T0 + Math.ceil((b.dist / 55) * 1000);
    expect((await call(c, postCourier, { body: { action: 'drop' }, now: car, fix: atStop(b.to, car) })).data.late).toBe(false);
  });

  it('holds every leg to its distance at FASTEST, bus or not, and waits out a real bus rider without flagging them', async () => {
    const c = await player();
    await env.DB.batch(COURSES.slice(0, 16).map((x) => env.DB.prepare('INSERT INTO credits (account_id, course, at) VALUES (?, ?, 1)').bind(c.id, x.id)));
    const b = boardOf(c.id, windowOf(T0)).find((x) => x.tier === 'far');
    const floor = Math.ceil((b.dist / FASTEST) * 1000);
    await picked(c, b);
    const t = T0 + floor - 1000, there = atStop(b.to, t);
    const [, ax, az] = BUS_STOPS[0], [, bx, bz] = BUS_STOPS[5];
    const ride = { fx: ax + 3, fz: az, x: bx, z: bz + 4, at: T0 + 5000 };
    const drop = (fixes, now = t) => call(c, postCourier, { body: { action: 'drop' }, now, fixes });
    const early = await drop({ world: [conn(1, there, { hops: [ride] })] });
    expect(early.data).toMatchObject({ error: 'early', at: T0 + floor });
    expect((await drop({ world: [conn(1, there, { hops: [ride] })] })).data.error).toBe('early');
    expect(await anomalies(c.id)).toBe(0);
    await bump(env, c.id, { bus: 3 });
    expect((await drop({ world: [conn(1, there)] })).data.error).toBe('too_soon');
    expect((await drop({ world: [conn(1, there, { hops: [{ ...ride, at: T0 - 1000 }] })] })).data.error).toBe('too_soon');
    expect((await drop({ world: [conn(1, there, { hops: [{ ...ride, fx: 2000, fz: 2000 }] })] })).data.error).toBe('too_soon');
    expect((await drop({ world: [conn(1, there, { hops: [{ ...ride, x: 2000, z: 2000 }] })] })).data.error).toBe('too_soon');
    expect(await anomalies(c.id)).toBe(1);
    const ok = T0 + floor, at = atStop(b.to, ok);
    expect((await drop({ world: [conn(1, at, { hops: [ride] })] }, ok)).status).toBe(200);
  });

  it('keeps its bus stop list in step with the campus data', () => {
    const want = campus.stops.map((x) => (x.n === HUB.stop ? [x.n, ...HUB.stand] : [x.n, x.x, x.z]));
    expect(BUS_STOPS).toEqual(want);
  });

  it('pays a late drop half with no tip, and expires a very late one or one never picked up', async () => {
    const c = await player(), b = near(c);
    await picked(c, b);
    const late = T0 + b.par + 1000;
    expect((await call(c, postCourier, { body: { action: 'drop' }, now: late, fix: atStop(b.to, late) })).data).toMatchObject({ late: true, tip: 0, pay: Math.round(b.pay * COURIER.late) });

    const d = await player(), e = near(d);
    await picked(d, e);
    const gone = T0 + e.par * RULES.late + 1;
    expect((await call(d, postCourier, { body: { action: 'drop' }, now: gone, fix: atStop(e.to, gone) })).data.error).toBe('none');
    expect((await row(d.id, e.id)).state).toBe('expired');

    const f = await player(), g = near(f);
    await call(f, postCourier, { body: { action: 'take', id: g.id }, now: T0 });
    expect((await call(f, getCourier, { now: T0 + RULES.pickMs + 1 })).data.job).toBeNull();
  });
});

describe('courier caps and locks', () => {
  it('preserves every legacy board gate and enforces that level on take', async () => {
    for (const [credits, mid, far] of [[0, false, false], [21, false, false], [24, true, false], [45, true, false], [48, true, true], [72, true, true], [120, true, true]]) {
      const c = await player(), put = env.DB.prepare('INSERT INTO credits (account_id, course, at) VALUES (?, ?, 1)');
      let left = credits;
      const rows = [];
      for (const course of COURSES) {
        const cr = course.cr ?? 3;
        if (cr > left) continue;
        rows.push(put.bind(c.id, course.id));
        left -= cr;
      }
      expect(left).toBe(0);
      if (rows.length) await env.DB.batch(rows);
      const { data } = await call(c, getCourier, { now: T0 });
      expect(data.level).toBe(1 + Math.floor(credits / 12));
      for (const [tier, open] of [['far', far], ['mid', mid], ['near', true]]) {
        const job = data.board.find((b) => b.tier === tier);
        expect(!job.lock).toBe(open);
        const r = await call(c, postCourier, { body: { action: 'take', id: job.id }, now: T0 });
        if (!open) expect(r.data.error).toBe('locked');
        else {
          expect(r.data.job.state).toBe('taken');
          break;
        }
      }
    }
  });
  it('refuses locked tiers, stale or unknown jobs, and rests a tier after a cancel', async () => {
    const c = await player(), w = windowOf(T0);
    const mid = boardOf(c.id, w).find((x) => x.tier === 'mid');
    expect((await call(c, postCourier, { body: { action: 'take', id: mid.id }, now: T0 })).data).toMatchObject({ error: 'locked', level: 3 });
    expect((await call(c, postCourier, { body: { action: 'take', id: (w - 2) + '.near.0' }, now: T0 })).data.error).toBe('gone');
    expect((await call(c, postCourier, { body: { action: 'take', id: w + '.near.7' }, now: T0 })).data.error).toBe('gone');
    const [b, other] = nears(c);
    await call(c, postCourier, { body: { action: 'take', id: b.id }, now: T0 });
    expect((await call(c, postCourier, { body: { action: 'cancel' }, now: T0 + 1000 })).status).toBe(200);
    expect((await call(c, postCourier, { body: { action: 'take', id: other.id }, now: T0 + 2000 })).data.error).toBe('cooldown');
    expect((await call(c, postCourier, { body: { action: 'take', id: other.id }, now: T0 + RULES.coolMs + 2000 })).status).toBe(200);
  });

  it('pays the after share past COURIER.full finished jobs a day and stops at COURIER.max', async () => {
    const c = await player();
    await fill(c.id, COURIER.full, 'old.');
    const b = near(c);
    await picked(c, b);
    const t = T0 + b.par - 1000;
    const drop = (await call(c, postCourier, { body: { action: 'drop' }, now: t, fix: atStop(b.to, t) })).data;
    expect(drop.pay).toBe(Math.round((b.pay + drop.tip) * COURIER.after));
    await fill(c.id, COURIER.max - COURIER.full - 1, 'more.');
    expect((await call(c, postCourier, { body: { action: 'take', id: nears(c)[1].id }, now: t + 1000 })).data.error).toBe('cap');
  });

  it('counts the caps across accounts on one device, open jobs reserved, but never across a shared IP alone', async () => {
    const a = await player(), alt = await player(), stranger = await player();
    await env.DB.prepare("UPDATE sessions SET device = 'dev-shared', ip_hash = 'ip1' WHERE account_id IN (?, ?)").bind(a.id, alt.id).run();
    await env.DB.prepare("UPDATE sessions SET device = 'dev-other', ip_hash = 'ip1' WHERE account_id = ?").bind(stranger.id).run();
    await fill(a.id, COURIER.max - 1, 'a.');
    expect((await call(alt, postCourier, { body: { action: 'take', id: near(alt).id }, now: T0 })).status).toBe(200);
    expect((await call(a, postCourier, { body: { action: 'take', id: near(a).id }, now: T0 })).data.error).toBe('cap');
    expect((await call(stranger, postCourier, { body: { action: 'take', id: near(stranger).id }, now: T0 })).status).toBe(200);
  });
});

describe('Region.fixes', () => {
  it('lists each connection with when it opened, and records only accepted announced travels as hops', async () => {
    await runInDurableObject(env.REGION.get(env.REGION.idFromName('courier-fixes/0')), async (inst) => {
      const ws = { send() {}, close() {}, serializeAttachment() {}, deserializeAttachment() { return null; } };
      inst.add(ws, { tid: 41, account: 'acc-fixes', at: 1234, name: 'A' });
      const c = inst.conns.get(41), now = Date.now();
      expect(inst.move(c, 0, 0, 0, 1, 0, now)).toBe(true);
      c.pos = { x: 0, y: 0, z: 0 };
      expect(inst.move(c, 900, 0, 900, 1, 1, now + 100)).toBe(true);
      c.pos = { x: 900, y: 0, z: 900 };
      expect(inst.fixes('acc-fixes')[0].hops).toEqual([]);
      c.travel = { x: 1800, z: 1800, at: now + 200 };
      expect(inst.move(c, 1801, 0, 1800, 1, 2, now + 300)).toBe(true);
      const [f] = inst.fixes('acc-fixes');
      expect(f).toMatchObject({ tid: 41, opened: 1234, x: 900, z: 900, hops: [{ fx: 900, fz: 900, x: 1801, z: 1800, at: now + 300 }] });
      expect(inst.fixes('someone-else')).toEqual([]);
    });
  });
});

describe('courier cap races', () => {
  it('lets only one of two racing takes on linked accounts fill the last slot of the day', async () => {
    const a = await player(), alt = await player();
    await env.DB.prepare("UPDATE sessions SET device = 'dev-race' WHERE account_id IN (?, ?)").bind(a.id, alt.id).run();
    await fill(a.id, COURIER.max - 1, 'r.');
    const both = await Promise.all([a, alt].map((p) => call(p, postCourier, { body: { action: 'take', id: near(p).id }, now: T0 })));
    expect(both.filter((r) => r.status === 200).length).toBe(1);
    expect(both.find((r) => r.status !== 200).data.error).toBe('cap');
  });
});

describe('courier payouts', () => {
  it('pays a finished job left unpaid by save contention on the next request, once', async () => {
    const c = await player();
    await env.DB.prepare("INSERT INTO deliveries (account_id, job, tier, from_id, to_id, dist, took_at, state, pay, day) VALUES (?, 'lost.1', 'near', 'bluechip', 'totem', 500, ?, 'done', 420, '2026-12-07')").bind(c.id, T0).run();
    const before = await wallet(c);
    await call(c, getCourier, { now: T0 });
    await call(c, getCourier, { now: T0 + 1000 });
    expect((await wallet(c)) - before).toBe(420);
    expect((await row(c.id, 'lost.1')).paid).toBe(420);
  });

  it('grants once per key, whatever retries', async () => {
    const c = await player(), before = await wallet(c);
    expect(await grantOnce(env, c.id, 'courier', 300, 'courier:k1', T0)).toBe(300);
    expect(await grantOnce(env, c.id, 'courier', 300, 'courier:k1', T0)).toBe(300);
    expect((await wallet(c)) - before).toBe(300);
  });

  it('shows the credited amount beside the owed pay when the meter clips it', async () => {
    const c = await player();
    await grantOnce(env, c.id, 'courier', PAYOUTS.courier.max, 'courier:drain1', T0);
    await grantOnce(env, c.id, 'courier', PAYOUTS.courier.burst - PAYOUTS.courier.max, 'courier:drain2', T0);
    const b = near(c);
    await picked(c, b);
    const t = T0 + Math.round(b.par / 2);
    const drop = (await call(c, postCourier, { body: { action: 'drop' }, now: t, fix: atStop(b.to, t) })).data;
    expect(drop.paid).toBeLessThan(drop.pay);
    expect((await row(c.id, b.id)).paid).toBe(drop.paid);
  });
});

describe('courier quotes (COURIER_QUOTES)', () => {
  const q = { quotes: true };
  const quoted = async (c, b, extra = {}) => {
    const seen = (await call(c, getCourier, { ...q, now: T0 })).data.board.find((x) => x.id === b.id)?.quote;
    const r = await call(c, postCourier, { ...q, body: { action: 'take', id: b.id, quote: seen, ...extra }, now: T0 });
    return r.data;
  };
  const dropAt = (c, b, ms) => call(c, postCourier, { ...q, body: { action: 'drop' }, now: T0 + ms, fix: atStop(b.to, T0 + ms) });
  const pickNow = (c, b) => call(c, postCourier, { ...q, body: { action: 'pick' }, now: T0, fix: atStop(b.from, T0) });

  it('lists a full quote on every open row only while on, and none while off', async () => {
    const c = await player();
    const off = (await call(c, getCourier, { now: T0 })).data.board;
    expect(off.some((b) => b.quote)).toBe(false);
    const on = (await call(c, getCourier, { ...q, now: T0 })).data.board.find((b) => b.tier === 'near');
    const m = medalsOf(on.par);
    expect(on.quote).toEqual({ on: fare(on), silver: Math.round(fare(on) * (1 + COURIER_SPEED.silver)), gold: Math.round(fare(on) * (1 + COURIER_SPEED.gold)), late: Math.round(fare(on) * COURIER.late), tip: Math.floor(fare(on) * COURIER.tip), ...m });
    expect(m.goldMs).toBeLessThan(m.silverMs);
    expect(m.silverMs).toBeLessThan(on.par);
  });

  it('pays exactly the quoted medal amount plus a tip within its ceiling, credited in full', async () => {
    const seen = new Set();
    for (const ms of [0.3, 0.65, 0.95]) {
      const c = await player(), b = near(c);
      const { job } = await quoted(c, b);
      await pickNow(c, b);
      const leg = Math.max(Math.ceil((b.dist / FASTEST) * 1000) + 1000, Math.round(b.par * ms));
      const want = leg <= job.quote.goldMs ? 'gold' : leg <= job.quote.silverMs ? 'silver' : 'bronze';
      const before = await wallet(c);
      const d = (await dropAt(c, b, leg)).data;
      expect(d.medal).toBe(want);
      seen.add(want);
      const base = want === 'gold' ? job.quote.gold : want === 'silver' ? job.quote.silver : job.quote.on;
      expect(d.pay - d.tip).toBe(base);
      expect(d.tip).toBeLessThanOrEqual(job.quote.tip);
      expect(d.paid).toBe(d.pay);
      expect((await wallet(c)) - before).toBe(d.pay);
    }
    expect(seen.size).toBe(3);
  });

  it('pays the quoted late amount with no tip, and still counts the delivery for quests', async () => {
    const c = await player(), b = near(c);
    const { job } = await quoted(c, b);
    await pickNow(c, b);
    const d = (await dropAt(c, b, b.par + 1000)).data;
    expect(d).toMatchObject({ late: true, medal: null, tip: 0, pay: job.quote.late, paid: job.quote.late });
    expect(await stat(c.id, 'del')).toBe(1);
  });

  it('never cuts a quote after acceptance: a drained meter quotes less up front, says how long until full, and pays it whole', async () => {
    const c = await player();
    await drainTo(c.id, 150);
    const row0 = (await call(c, getCourier, { ...q, now: T0 })).data.board.find((x) => x.tier === 'near');
    expect(row0.quote).toMatchObject({ on: 150, gold: 150, full: fare(row0) });
    expect(row0.quote.wait).toBe(Math.ceil(((fare(row0) - 150) / PAYOUTS.courierq.perMin) * 60000));
    expect(row0.quote.tip).toBe(0);
    const b = boardOf(c.id, windowOf(T0)).find((x) => x.id === row0.id);
    await quoted(c, b);
    await pickNow(c, b);
    const d = (await dropAt(c, b, Math.round(b.par * 0.3) + 2000)).data;
    expect(d.paid).toBe(d.pay);
    expect(d.pay).toBeGreaterThanOrEqual(150);
  });

  it('refuses to take below the amount the player saw, answering the new quote', async () => {
    const c = await player(), b = near(c);
    const seen = quoteOf(b, { funds: 4000, perMin: 50 }, 0);
    await drainTo(c.id, 100);
    const r = await call(c, postCourier, { ...q, body: { action: 'take', id: b.id, quote: seen }, now: T0 });
    expect(r.data.error).toBe('requote');
    expect(r.data.quote.on).toBe(100);
    expect(await row(c.id, b.id)).toBeNull();
    expect((await call(c, postCourier, { ...q, body: { action: 'take', id: b.id, quote: r.data.quote }, now: T0 })).data.job.quote.on).toBe(100);
  });

  it('takes only on terms covering every amount and cutoff shown: missing, partial, stale or legacy quotes are refused', async () => {
    const c = await player(), b = near(c);
    const shown = (await call(c, getCourier, { ...q, now: T0 })).data.board.find((x) => x.id === b.id).quote;
    const take = (quote) => call(c, postCourier, { ...q, body: { action: 'take', id: b.id, ...(quote === undefined ? {} : { quote }) }, now: T0 });
    for (const bad of [undefined, null, shown.on, { on: shown.on }, { ...shown, gold: shown.gold + 1 }, { ...shown, goldMs: shown.goldMs + 5000 }, { ...shown, tip: '9' }]) {
      const r = await take(bad);
      expect(r.data.error, JSON.stringify(bad)).toBe('requote');
      expect(r.data.quote).toEqual(shown);
    }
    expect(await row(c.id, b.id)).toBeNull();
    const lower = { ...shown, on: shown.on - 1, late: shown.late - 1 };
    expect((await take(lower)).data.job.quote).toEqual(shown);
  });

  it('reserves a finished but unpaid job before quoting the next', async () => {
    const c = await player();
    await drainTo(c.id, PAYOUTS.courierq.burst - PAYOUTS.courierq.max);
    await env.DB.prepare("INSERT INTO deliveries (account_id, job, tier, from_id, to_id, dist, took_at, state, pay, day) VALUES (?, 'lost.1', 'near', 'bluechip', 'totem', 500, ?, 'done', 900, '2026-12-07')").bind(c.id, T0).run();
    const quote = (await call(c, getCourier, { ...q, now: T0 })).data.board.find((x) => x.tier === 'near').quote;
    expect(quote.on).toBeLessThanOrEqual(PAYOUTS.courierq.burst - PAYOUTS.courierq.max - 900);
  });

  it('locks the day share at take, honours the quote after the flag turns off, and replays a drop only once', async () => {
    const c = await player();
    await fill(c.id, COURIER_FARES.full, 'old.');
    const b = near(c);
    const { job } = await quoted(c, b);
    expect(job.quote.on).toBe(Math.round(fare(b) * COURIER_FARES.after));
    await pickNow(c, b);
    const t = Math.round(b.par * 0.95);
    const d = (await call(c, postCourier, { body: { action: 'drop' }, now: T0 + t, fix: atStop(b.to, T0 + t) })).data;
    expect(d.pay - d.tip).toBe(d.medal === 'gold' ? job.quote.gold : d.medal === 'silver' ? job.quote.silver : job.quote.on);
    const before = await wallet(c);
    expect((await dropAt(c, b, t + 500)).data.error).toBe('none');
    expect(await wallet(c)).toBe(before);
  });

  it('takes and collects in one step beside the sender, and keeps the job taken when not there', async () => {
    const c = await player(), [b, other] = nears(c);
    const shownOf = async (cc, bb) => (await call(cc, getCourier, { ...q, now: T0 })).data.board.find((x) => x.id === bb.id).quote;
    const r = await call(c, postCourier, { ...q, body: { action: 'take', id: b.id, collect: true, quote: await shownOf(c, b) }, now: T0, fix: atStop(b.from, T0) });
    expect(r.data.job).toMatchObject({ state: 'picked', picked: T0 });
    const c2 = await player(), b2 = near(c2);
    const far = await call(c2, postCourier, { ...q, body: { action: 'take', id: b2.id, collect: true, quote: await shownOf(c2, b2) }, now: T0, fix: atStop(b2.to, T0) });
    expect(far.data).toMatchObject({ collect: 'far', job: { state: 'taken' } });
    expect((await call(c, postCourier, { ...q, body: { action: 'take', id: other.id, collect: true, quote: await shownOf(c, other) }, now: T0, fix: atStop(other.from, T0) })).data.error).toBe('busy');
  });

  it('releases nothing it never held: a cancelled or expired quote leaves the meter untouched', async () => {
    for (const end of ['cancel', 'expire']) {
      const c = await player(), [b, other] = nears(c);
      const { job } = await quoted(c, b);
      const later = end === 'cancel' ? T0 + 1000 : T0 + RULES.pickMs + 1000;
      if (end === 'cancel') await call(c, postCourier, { ...q, body: { action: 'cancel' }, now: later });
      const board = (await call(c, getCourier, { ...q, now: later })).data;
      expect(board.job).toBeNull();
      expect(job.quote.on).toBe(fare(b));
      expect(board.board.find((x) => x.id === other.id).quote.on).toBe(fare(other));
      expect((await row(c.id, b.id)).state).toBe(end === 'cancel' ? 'dropped' : 'expired');
    }
  });

  it('pays the accepted quote even when the day fills to its limit and past the full-pay share mid-job', async () => {
    const c = await player(), b = near(c);
    const { job } = await quoted(c, b);
    await pickNow(c, b);
    await fill(c.id, COURIER_FARES.max, 'linked.');
    const d = (await dropAt(c, b, Math.round(b.par * 0.95))).data;
    expect(d.pay - d.tip).toBe(d.medal === 'gold' ? job.quote.gold : d.medal === 'silver' ? job.quote.silver : job.quote.on);
    expect(d.paid).toBe(d.pay);
  });

  const setWallet = async (id, cents) => {
    const data = JSON.parse(await env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(id).first('data'));
    data.sections.wallet.keys.wallet.cents = cents;
    await env.DB.prepare('UPDATE saves SET data = ?, version = version + 1 WHERE account_id = ?').bind(JSON.stringify(data), id).run();
  };
  const fullAt = async (c, b) => {
    const { job } = await quoted(c, b);
    await pickNow(c, b);
    return job;
  };

  it('keeps the part the wallet ceiling holds back pending, shows it, and credits it once when room returns', async () => {
    const c = await player(), b = near(c);
    await grantOnce(env, c.id, 'courier', 1, 'seed', T0);
    await fullAt(c, b);
    await setWallet(c.id, WALLET_MAX - 100);
    const d = (await dropAt(c, b, b.par + 1000)).data;
    expect(d).toMatchObject({ pay: d.pay, paid: 100, pending: d.pay - 100 });
    expect(await wallet(c)).toBe(WALLET_MAX);
    const held = (await call(c, getCourier, { ...q, now: T0 + b.par + 2000 })).data;
    expect(held.last).toEqual({ job: b.id, pay: d.pay, paid: 100, pending: d.pay - 100 });
    expect(held.pending).toBe(d.pay - 100);
    expect((await dropAt(c, b, b.par + 3000)).data.error).toBe('none');
    await setWallet(c.id, 5000);
    const back = await Promise.all([0, 1, 2].map(() => call(c, getCourier, { ...q, now: T0 + b.par + 4000 })));
    expect(await wallet(c)).toBe(5000 + d.pay - 100);
    for (const r of back) expect(r.data.last.paid + r.data.last.pending).toBe(d.pay);
    const reload = (await call(c, getCourier, { ...q, now: T0 + b.par + 9000 })).data;
    expect(reload.last).toEqual({ job: b.id, pay: d.pay, paid: d.pay, pending: 0 });
    expect(reload.pending).toBe(0);
    expect(await wallet(c)).toBe(5000 + d.pay - 100);
    expect((await row(c.id, b.id)).paid).toBe(d.pay);
  });

  it('credits a held remainder in instalments as room frees bit by bit, never more than owed', async () => {
    const c = await player(), b = near(c);
    await grantOnce(env, c.id, 'courier', 1, 'seed', T0);
    await fullAt(c, b);
    await setWallet(c.id, WALLET_MAX);
    const d = (await dropAt(c, b, b.par + 1000)).data;
    expect(d).toMatchObject({ paid: 0, pending: d.pay });
    expect((await row(c.id, b.id)).paid).toBeNull();
    let t = T0 + b.par + 2000, credited = 0;
    for (const step of [30, 0, 45]) {
      await setWallet(c.id, WALLET_MAX - step);
      await Promise.all([call(c, getCourier, { ...q, now: (t += 1000) }), call(c, getCourier, { ...q, now: t })]);
      credited += step;
      expect(await wallet(c)).toBe(WALLET_MAX);
      expect((await row(c.id, b.id)).paid ?? 0).toBe(credited);
    }
    await setWallet(c.id, 0);
    await call(c, getCourier, { ...q, now: (t += 1000) });
    await call(c, getCourier, { ...q, now: (t += 1000) });
    expect(await wallet(c)).toBe(d.pay - credited);
    expect((await row(c.id, b.id)).paid).toBe(d.pay);
  });

  it('pays a quoted drop whose credit was lost to save contention in full on the next request', async () => {
    const c = await player(), b = near(c);
    const { job } = await quoted(c, b);
    await env.DB.prepare("UPDATE deliveries SET state = 'late', done_at = ?, pay = ? WHERE account_id = ? AND job = ?").bind(T0, job.quote.late, c.id, b.id).run();
    const before = await wallet(c);
    const r = (await call(c, getCourier, { ...q, now: T0 + 1000 })).data;
    expect(r.last).toEqual({ job: b.id, pay: job.quote.late, paid: job.quote.late, pending: 0 });
    expect((await wallet(c)) - before).toBe(job.quote.late);
  });

  const churn = async (id, n, t) => {
    for (let i = 0; i < n; i++) await grantOnce(env, id, 'courier', 1, 'other:' + i, t);
  };

  it('never pays a held remainder twice when a stalled claim resumes after its key has left the save', async () => {
    const c = await player(), b = near(c);
    await grantOnce(env, c.id, 'courier', 1, 'seed', T0);
    await fullAt(c, b);
    await setWallet(c.id, WALLET_MAX - 100);
    const d = (await dropAt(c, b, b.par + 1000)).data;
    const stale = { job: b.id, pay: d.pay, paid: 100 };
    await setWallet(c.id, 0);
    await call(c, getCourier, { ...q, now: T0 + b.par + 2000 });
    expect(await wallet(c)).toBe(d.pay - 100);
    await churn(c.id, 70, T0 + b.par + 3000);
    const before = await wallet(c);
    expect(await creditQuoted(env, c.id, stale, T0 + b.par + 4000)).toBe(d.pay);
    expect(await wallet(c)).toBe(before);
    expect((await row(c.id, b.id)).paid).toBe(d.pay);
  });

  it('commits a quoted credit and its delivery mark together: a crash before the batch credits nothing, one after it nothing twice', async () => {
    const c = await player(), b = near(c);
    const { job } = await quoted(c, b);
    await env.DB.prepare("UPDATE deliveries SET state = 'late', done_at = ?, pay = ? WHERE account_id = ? AND job = ?").bind(T0, job.quote.late, c.id, b.id).run();
    const start = await wallet(c), r = { job: b.id, pay: job.quote.late, paid: null };
    const crashed = { ...env, DB: new Proxy(env.DB, { get: (db, k) => (k === 'batch' ? async () => { throw new Error('crash'); } : typeof db[k] === 'function' ? db[k].bind(db) : db[k]) }) };
    await expect(creditQuoted(crashed, c.id, r, T0 + 100)).rejects.toThrow('crash');
    expect(await wallet(c)).toBe(start);
    expect((await row(c.id, b.id)).paid).toBeNull();
    await churn(c.id, 70, T0 + 500);
    const mid = await wallet(c);
    expect(await creditQuoted(env, c.id, r, T0 + 1000)).toBe(job.quote.late);
    expect((await wallet(c)) - mid).toBe(job.quote.late);
    await churn(c.id, 70, T0 + 2000);
    const after = await wallet(c);
    expect(await creditQuoted(env, c.id, r, T0 + 3000)).toBe(job.quote.late);
    await call(c, getCourier, { ...q, now: T0 + 4000 });
    expect(await wallet(c)).toBe(after);
  });

  it('answers a retried take of the open job with its original terms, collecting only when asked and beside the sender', async () => {
    const c = await player(), b = near(c);
    const { job } = await quoted(c, b);
    await fill(c.id, COURIER_FARES.max - 1, 'later.');
    const again = (await call(c, postCourier, { ...q, body: { action: 'take', id: b.id, quote: { on: 1 } }, now: T0 + 500 })).data;
    expect(again.job).toEqual(job);
    const collect = (await call(c, postCourier, { ...q, body: { action: 'take', id: b.id, collect: true }, now: T0 + 600, fix: atStop(b.from, T0 + 600) })).data;
    expect(collect.job).toMatchObject({ state: 'picked', quote: job.quote });
    expect((await call(c, postCourier, { body: { action: 'take', id: b.id }, now: T0 + 700 })).data.error).toBe('busy');
  });

  it('gives the full-pay share to only one of two linked accounts racing for its last slot, the other its half quote', async () => {
    const a = await player(), alt = await player();
    await env.DB.prepare("UPDATE sessions SET device = 'dev-share' WHERE account_id IN (?, ?)").bind(a.id, alt.id).run();
    await fill(a.id, COURIER_FARES.full - 1, 's.');
    const [x, y] = await Promise.all([a, alt].map((p) => quoted(p, near(p))));
    const won = [x, y].filter((r) => r.job), lost = [x, y].filter((r) => r.error);
    expect(won.length).toBe(1);
    expect(won[0].job.quote.on).toBe(won[0] === x ? fare(near(a)) : fare(near(alt)));
    expect(lost[0].error).toBe('requote');
    const loser = won[0] === x ? alt : a;
    expect(lost[0].quote.on).toBe(Math.round(fare(near(loser)) * COURIER_FARES.after));
    const r = await call(loser, postCourier, { ...q, body: { action: 'take', id: near(loser).id, quote: lost[0].quote }, now: T0 });
    expect(r.data.job.quote.on).toBe(Math.round(fare(near(loser)) * COURIER_FARES.after));
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM deliveries WHERE account_id IN (?, ?) AND state = 'taken' AND json_extract(quote, '$.on') = ?").bind(a.id, alt.id, fare(near(a))).first('n') + 0).toBeLessThanOrEqual(1);
  });

  it('frees the full-pay share when the linked job holding it is cancelled or expires, and keeps flag-off takes unchanged', async () => {
    for (const end of ['cancel', 'expire']) {
      const a = await player(), alt = await player();
      await env.DB.prepare('UPDATE sessions SET device = ? WHERE account_id IN (?, ?)').bind('dev-' + end, a.id, alt.id).run();
      await fill(a.id, COURIER_FARES.full - 1, end + '.');
      expect((await quoted(alt, near(alt))).job.quote.on).toBe(fare(near(alt)));
      const later = end === 'cancel' ? T0 + 1000 : T0 + RULES.pickMs + 1000;
      const half = (await call(a, getCourier, { ...q, now: T0 })).data.board.find((x) => x.id === near(a).id).quote;
      expect(half.on).toBe(Math.round(fare(near(a)) * COURIER_FARES.after));
      if (end === 'cancel') await call(alt, postCourier, { ...q, body: { action: 'cancel' }, now: later });
      const full = (await call(a, getCourier, { ...q, now: later })).data.board.find((x) => x.id === near(a).id).quote;
      expect(full.on).toBe(fare(near(a)));
      expect((await call(a, postCourier, { ...q, body: { action: 'take', id: near(a).id, quote: full }, now: later })).data.job.quote.on).toBe(fare(near(a)));
    }
    const a = await player(), alt = await player();
    await env.DB.prepare("UPDATE sessions SET device = 'dev-off' WHERE account_id IN (?, ?)").bind(a.id, alt.id).run();
    await fill(a.id, COURIER.full - 1, 'off.');
    const both = await Promise.all([a, alt].map((p) => call(p, postCourier, { body: { action: 'take', id: near(p).id }, now: T0 })));
    expect(both.every((r) => r.status === 200 && !r.data.job.quote)).toBe(true);
  });

  it('lets only one of two racing quoted takes through', async () => {
    const c = await player(), [a, b] = nears(c);
    const [x, y] = await Promise.all([quoted(c, a), quoted(c, b)]);
    expect([x, y].filter((r) => !r.error).length).toBe(1);
    expect([x, y].find((r) => r.error).error).toBe('busy');
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM deliveries WHERE account_id = ? AND state = 'taken'").bind(c.id).first('n'))).toBe(1);
  });
});

describe('courier quotes through the Worker on accounts linked by a real shared device', () => {
  const quotes = { COURIER_QUOTES: '1' };
  const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Vancouver', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const signUp = async (device, over) => {
    const c = client('https://ubcsim.test', over);
    c.id = (await c.call('POST', '/api/session', { headers: { 'X-Device': device } })).data.account.id;
    await established(c.id);
    return c;
  };
  const shown = async (c) => {
    const d = (await c.call('GET', '/api/courier?v=2')).data;
    return d.board.find((b) => b.tier === 'near' && !b.taken && !b.lock);
  };
  const take = (c, b, more = {}) => c.call('POST', '/api/courier?v=2', { body: { action: 'take', id: b.id, ...(b.quote ? { quote: b.quote } : {}), ...more } });

  it('links the sign-ups by device, gives the last full-pay slot to one take, the other its half quote, and answers a retry with the original terms', async () => {
    const device = 'int-' + crypto.randomUUID().replace(/-/g, '');
    const a = await signUp(device, quotes), alt = await signUp(device, quotes);
    expect((await env.DB.prepare('SELECT COUNT(DISTINCT device) AS n FROM sessions WHERE account_id IN (?, ?)').bind(a.id, alt.id).first('n'))).toBe(1);
    await env.DB.batch(Array.from({ length: COURIER_FARES.full - 1 }, (_, i) => env.DB.prepare("INSERT INTO deliveries (account_id, job, tier, from_id, to_id, dist, took_at, state, pay, paid, day) VALUES (?, ?, 'near', 'a', 'b', 300, ?, 'done', 0, 0, ?)").bind(a.id, 'int.' + i, Date.now() - 60000, today())));
    const [ra, rb] = await Promise.all([shown(a), shown(alt)]);
    expect(ra.quote.on).toBe(fare(ra));
    expect(rb.quote.on).toBe(fare(rb));
    const [x, y] = await Promise.all([take(a, ra), take(alt, rb)]);
    expect([x, y].filter((r) => r.status === 200).length).toBe(1);
    const [winner, row, won] = x.status === 200 ? [a, ra, x] : [alt, rb, y];
    const [loser, lrow, lost] = x.status === 200 ? [alt, rb, y] : [a, ra, x];
    expect(won.data.job.quote.on).toBe(fare(row));
    expect(lost.status).toBe(409);
    expect(lost.data).toMatchObject({ error: 'requote', quote: { on: Math.round(fare(lrow) * COURIER_FARES.after) } });
    expect((await take(loser, { ...lrow, quote: lost.data.quote })).data.job.quote.on).toBe(Math.round(fare(lrow) * COURIER_FARES.after));
    const again = await take(winner, { ...row, quote: { on: 1 } });
    expect(again.status).toBe(200);
    expect(again.data.job).toEqual(won.data.job);
    expect((await winner.call('GET', '/api/courier?v=2')).data.today).toBe(COURIER_FARES.full + 1);
  });

  it('keeps flag-off takes on listed pay through the Worker, linked or not', async () => {
    const device = 'off-' + crypto.randomUUID().replace(/-/g, '');
    const a = await signUp(device), alt = await signUp(device);
    const [ra, rb] = await Promise.all([shown(a), shown(alt)]);
    expect(ra.quote).toBeUndefined();
    const [x, y] = await Promise.all([take(a, ra), take(alt, rb)]);
    expect([x, y].every((r) => r.status === 200 && !r.data.job.quote)).toBe(true);
    expect((await take(a, ra)).data.error).toBe('busy');
  });
});


describe('courier stable fares (COURIER_QUOTES, COURIER_FARES: Nearby, and M1 for Across campus and Far)', () => {
  const q = { quotes: true };
  const at = (now) => ({ ...q, now });
  /** A player at Level 5 (48 credits): every tier unlocked. */
  const leveled = async () => {
    const c = await player(), put = env.DB.prepare('INSERT INTO credits (account_id, course, at) VALUES (?, ?, 1)'), rows = [];
    let left = 48;
    for (const course of COURSES) {
      const cr = course.cr ?? 3;
      if (cr > left) continue;
      rows.push(put.bind(c.id, course.id));
      left -= cr;
    }
    await env.DB.batch(rows);
    return c;
  };
  const tierOfBoard = (c, tier) => boardOf(c.id, windowOf(T0)).find((x) => x.tier === tier);
  const meterOf = async (id) => JSON.parse(await env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(id).first('data')).econ.meter.pay;
  /** Takes row `b` on the quote the board shows, picks it up and drops it `ms` later: the drop's answer. */
  const run = async (c, b, ms, opts = q) => {
    const seen = opts.quotes ? (await call(c, getCourier, { ...opts, now: T0 })).data.board.find((x) => x.id === b.id).quote : undefined;
    const took = await call(c, postCourier, { ...opts, body: { action: 'take', id: b.id, ...(seen ? { quote: seen } : {}) }, now: T0 });
    await call(c, postCourier, { ...opts, body: { action: 'pick' }, now: T0, fix: atStop(b.from, T0) });
    return { seen, took: took.data, drop: (await call(c, postCourier, { ...opts, body: { action: 'drop' }, now: T0 + ms, fix: atStop(b.to, T0 + ms) })).data };
  };

  it('prices Across campus at $16 + $3/km and Far at $20 + $3/km, keeping Nearby and the shared day', () => {
    expect(COURIER_FARES).toEqual({ near: { base: 1400, perKm: 400 }, mid: { base: 1600, perKm: 300 }, far: { base: 2000, perKm: 300 }, full: 30, max: 40, after: 0.5 });
    expect(PAYOUTS.courierq).toEqual({ max: 4500, burst: 30000, perMin: 1400, server: true });
  });

  it('quotes every route of every tier its stable fare, with speed pay and the whole tip inside one payout, fully funded by a fresh meter', () => {
    const fresh = { funds: Math.min(PAYOUTS.courierq.burst, PAYOUTS.courierq.max), perMin: PAYOUTS.courierq.perMin };
    for (const tier of ['near', 'mid', 'far']) for (const [from, to] of PAIRS[tier]) {
      const dist = distOf(from, to), b = { tier, from, to, dist, par: parOf(tier, dist) };
      const quote = quoteOf(b, fresh, 0);
      expect(quote.full, from + '→' + to).toBeUndefined();
      expect(quote.on).toBe(courierFare(tier, dist));
      expect(quote.gold).toBe(Math.round(quote.on * (1 + COURIER_SPEED.gold)));
      expect(quote.silver).toBe(Math.round(quote.on * (1 + COURIER_SPEED.silver)));
      expect(quote.gold + quote.tip).toBeLessThanOrEqual(PAYOUTS.courierq.max);
      expect(quote.tip).toBe(Math.floor(quote.on * COURIER.tip));
      expect(quoteOf(b, fresh, COURIER_FARES.full).on).toBe(Math.round(courierFare(tier, dist) * COURIER_FARES.after));
    }
  });

  it('quotes Across campus and Far on the board and pays them from the quoted meter, leaving the listed meter alone', async () => {
    const c = await leveled();
    const rows = (await call(c, getCourier, at(T0))).data.board;
    expect(rows.filter((b) => !b.taken).every((b) => b.quote)).toBe(true);
    for (const tier of ['mid', 'far']) expect(rows.some((b) => b.tier === tier && b.quote?.on === fare(b))).toBe(true);
    const b = tierOfBoard(c, 'far');
    const { seen, took, drop } = await run(c, b, Math.round(b.par * 0.3) + 2000);
    expect(seen.on).toBe(fare(b));
    expect(took.job.quote).toEqual(seen);
    expect(drop.paid).toBe(drop.pay);
    expect(drop.pay).toBeGreaterThanOrEqual(seen.on);
    expect(drop.pay).toBeLessThanOrEqual(seen.gold + seen.tip);
    const meter = await meterOf(c.id);
    expect(meter.courierq.left).toBe(PAYOUTS.courierq.burst - drop.pay);
    expect(meter.courier).toBeUndefined();
  });

  it('keeps every tier on listed pay, the listed meter and the old limits with quotes off', async () => {
    const c = await leveled();
    const rows = (await call(c, getCourier, { now: T0 })).data;
    expect(rows.board.some((b) => b.quote)).toBe(false);
    expect(rows.max).toBeUndefined();
    const b = tierOfBoard(c, 'mid');
    const { took, drop } = await run(c, b, Math.round(b.par * 0.9), {});
    expect(took.job.quote).toBeUndefined();
    expect(drop.pay - drop.tip).toBe(courierPay('mid', b.dist));
    expect('pending' in drop).toBe(false);
    const meter = await meterOf(c.id);
    expect(meter.courier.left).toBe(PAYOUTS.courier.burst - drop.paid);
    expect(meter.courierq).toBeUndefined();
    const d = await leveled();
    await fill(d.id, COURIER.max, 'off.');
    expect((await call(d, postCourier, { body: { action: 'take', id: tierOfBoard(d, 'far').id }, now: T0 })).data.error).toBe('cap');
  });

  it('counts one day across tiers: with quotes on every tier pays half past COURIER_FARES.full and stops at COURIER_FARES.max', async () => {
    const c = await leveled();
    await fill(c.id, COURIER.max, 'day.');
    const m = tierOfBoard(c, 'mid');
    const on = (await call(c, getCourier, at(T0))).data;
    expect(on.max).toBe(COURIER_FARES.max);
    const seen = on.board.find((x) => x.id === m.id).quote;
    expect(seen.on).toBe(Math.round(fare(m) * COURIER_FARES.after));
    expect((await call(c, postCourier, { ...q, body: { action: 'take', id: m.id, quote: seen }, now: T0 })).data.job.quote.on).toBe(seen.on);
    const d = await leveled();
    await fill(d.id, COURIER_FARES.max, 'full.');
    const f = tierOfBoard(d, 'far');
    const shown = (await call(d, getCourier, at(T0))).data.board.find((x) => x.id === f.id).quote;
    expect((await call(d, postCourier, { ...q, body: { action: 'take', id: f.id, quote: shown }, now: T0 })).data.error).toBe('cap');
  });

  it('lets only one of a linked Nearby and Far take have the last full-fare slot, the other requoted at half', async () => {
    const a = await leveled(), alt = await leveled();
    await env.DB.prepare("UPDATE sessions SET device = 'dev-mixed' WHERE account_id IN (?, ?)").bind(a.id, alt.id).run();
    await fill(a.id, COURIER_FARES.full - 1, 'mx.');
    const b = near(a), f = tierOfBoard(alt, 'far');
    const seen = (await call(a, getCourier, at(T0))).data.board.find((x) => x.id === b.id).quote;
    const seenF = (await call(alt, getCourier, at(T0))).data.board.find((x) => x.id === f.id).quote;
    expect([seen.on, seenF.on]).toEqual([fare(b), fare(f)]);
    const [x, y] = await Promise.all([call(a, postCourier, { ...q, body: { action: 'take', id: b.id, quote: seen }, now: T0 }), call(alt, postCourier, { ...q, body: { action: 'take', id: f.id, quote: seenF }, now: T0 })]);
    const [won, lost, row] = x.data.job ? [x, y, f] : [y, x, b];
    expect(won.data.job.quote.on).toBe(fare(won === x ? b : f));
    expect(lost.data).toMatchObject({ error: 'requote', quote: { on: Math.round(fare(row) * COURIER_FARES.after) } });
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM deliveries WHERE account_id IN (?, ?) AND day = '2026-12-07' AND state IN ('done', 'late', 'taken', 'picked')").bind(a.id, alt.id).first('n')).toBe(COURIER_FARES.full);
  });
});
