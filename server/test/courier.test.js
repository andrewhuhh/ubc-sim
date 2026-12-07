import { env } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import { client, established } from './helpers.js';
import { SESSION_COOKIE } from '../../src/net/protocol.js';
import { TIERS, RULES, PAIRS, STOPS, PICKUPS, DROPOFFS, distOf, parOf, tierOf } from '../../src/activities/courier/courierdata.js';
import { COURIER, courierPay } from '../../src/economy/prices.js';
import { getCourier, postCourier, boardOf, windowOf } from '../courier.js';

async function player() {
  const c = client();
  c.id = (await c.call('POST', '/api/session')).data.account.id;
  await established(c.id);
  return c;
}
/** Calls a courier handler as `c` at time `now`, with the region placing the player at `fix` ({ x, z, at }) or nowhere. */
async function call(c, fn, { body, now, fix = null } = {}) {
  const region = { idFromName: (n) => n, get: () => ({ where: async () => fix }) };
  const req = new Request('https://ubcsim.test/api/courier', {
    method: body ? 'POST' : 'GET',
    headers: { Cookie: SESSION_COOKIE + '=' + c.jar.token, 'CF-Connecting-IP': 'fd00::c0', ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify({ room: 'world', ...body }) : undefined,
  });
  try {
    const res = await fn(req, { ...env, REGION: region }, now);
    return { status: res.status, data: await res.json() };
  } catch (e) {
    return { status: e.status, data: { error: e.code ?? e.message, ...(e.extra || {}) } };
  }
}
const atStop = (id, now) => ({ x: STOPS[id].at[0] + 1, z: STOPS[id].at[1], at: now - 500 });
const T0 = Date.UTC(2026, 11, 7, 20, 0, 0);
const near = (c, now = T0) => boardOf(c.id, windowOf(now)).find((b) => b.tier === 'near');
const stat = async (id, k) => (await env.DB.prepare('SELECT n FROM player_stats WHERE account_id = ? AND stat = ?').bind(id, k).first('n')) ?? 0;
const wallet = async (c) => (await c.call('GET', '/api/save')).data.data?.sections.wallet?.keys.wallet.cents ?? 0;

describe('courier data', () => {
  it('has unique stops, pairs in every tier, and pay rising with tier', () => {
    expect(new Set([...PICKUPS, ...DROPOFFS].map((s) => s.id)).size).toBe(PICKUPS.length + DROPOFFS.length);
    for (const t of Object.keys(TIERS)) expect(PAIRS[t].length, t).toBeGreaterThanOrEqual(TIERS[t].slots * 3);
    for (const [a, b] of PAIRS.mid) expect(tierOf(distOf(a, b))).toBe('mid');
    expect(courierPay('near', 500)).toBeLessThan(courierPay('mid', 1000));
    expect(courierPay('mid', 1500)).toBeLessThan(courierPay('far', 2000));
  });

  it('rolls the same board for an account and window, and a new one next window', () => {
    const w = windowOf(T0);
    expect(boardOf('a', w)).toEqual(boardOf('a', w));
    expect(boardOf('a', w).map((b) => b.from + b.to)).not.toEqual(boardOf('a', w + 1).map((b) => b.from + b.to));
    expect(boardOf('a', w).length).toBe(Object.values(TIERS).reduce((n, t) => n + t.slots, 0));
  });
});

describe('/api/courier', () => {
  it('runs a job from take to an on-time drop, paid, counted and credited', async () => {
    const c = await player(), b = near(c);
    const board = await call(c, getCourier, { now: T0 });
    expect(board.data.board.find((x) => x.tier === 'mid').lock).toBe(2);
    expect(board.data.board.find((x) => x.id === b.id).lock).toBeUndefined();
    expect((await call(c, postCourier, { body: { action: 'take', id: b.id }, now: T0 })).data.job.state).toBe('taken');
    expect((await call(c, postCourier, { body: { action: 'take', id: b.id }, now: T0 })).data.error).toBe('busy');
    expect((await call(c, postCourier, { body: { action: 'pick' }, now: T0 + 30e3, fix: atStop(b.to, T0 + 30e3) })).data.error).toBe('far');
    expect((await call(c, postCourier, { body: { action: 'pick' }, now: T0 + 30e3, fix: { ...atStop(b.from, T0), at: T0 + 30e3 - RULES.fixMs - 1 } })).data.error).toBe('no_fix');
    expect((await call(c, postCourier, { body: { action: 'pick' }, now: T0 + 30e3 })).data.error).toBe('no_fix');
    expect((await call(c, postCourier, { body: { action: 'pick' }, now: T0 + 30e3, fix: atStop(b.from, T0 + 30e3) })).data.job.state).toBe('picked');
    const t = T0 + 30e3 + Math.round(b.par / 2);
    const before = await wallet(c);
    const drop = await call(c, postCourier, { body: { action: 'drop' }, now: t, fix: atStop(b.to, t) });
    expect(drop.data).toMatchObject({ late: false, job: null });
    expect(drop.data.paid).toBe(drop.data.pay);
    expect(drop.data.pay).toBeGreaterThanOrEqual(b.pay);
    expect(drop.data.pay).toBeLessThanOrEqual(Math.floor(b.pay * (1 + COURIER.tip)));
    expect((await wallet(c)) - before).toBe(drop.data.paid);
    expect([await stat(c.id, 'del'), await stat(c.id, 'del:near'), await stat(c.id, 'del:ontime')]).toEqual([1, 1, 1]);
    const after = await call(c, getCourier, { now: t });
    expect(after.data).toMatchObject({ today: 1, job: null });
    expect(after.data.board.find((x) => x.id === b.id).taken).toBe(true);
    expect((await c.call('GET', '/api/transcript')).data.done.map(([id]) => id)).toContain('comm101');
  });

  it('refuses a drop faster than any vehicle, pays a late drop half with no tip, and expires a very late one', async () => {
    const c = await player(), b = near(c);
    await call(c, postCourier, { body: { action: 'take', id: b.id }, now: T0 });
    await call(c, postCourier, { body: { action: 'pick' }, now: T0, fix: atStop(b.from, T0) });
    expect((await call(c, postCourier, { body: { action: 'drop' }, now: T0 + 1000, fix: atStop(b.to, T0 + 1000) })).data.error).toBe('too_soon');
    const late = T0 + b.par + 1000;
    expect((await call(c, postCourier, { body: { action: 'drop' }, now: late, fix: atStop(b.to, late) })).data).toMatchObject({ late: true, tip: 0, pay: Math.round(b.pay * COURIER.late) });

    const d = await player(), e = near(d);
    await call(d, postCourier, { body: { action: 'take', id: e.id }, now: T0 });
    await call(d, postCourier, { body: { action: 'pick' }, now: T0, fix: atStop(e.from, T0) });
    const gone = T0 + e.par * RULES.late + 1;
    expect((await call(d, postCourier, { body: { action: 'drop' }, now: gone, fix: atStop(e.to, gone) })).data.error).toBe('none');
    expect((await env.DB.prepare('SELECT state FROM deliveries WHERE account_id = ?').bind(d.id).first('state'))).toBe('expired');
  });

  it('refuses locked tiers, stale or unknown jobs, and rests a tier after a cancel', async () => {
    const c = await player(), w = windowOf(T0);
    const mid = boardOf(c.id, w).find((x) => x.tier === 'mid');
    expect((await call(c, postCourier, { body: { action: 'take', id: mid.id }, now: T0 })).data).toMatchObject({ error: 'locked', year: 2 });
    expect((await call(c, postCourier, { body: { action: 'take', id: (w - 2) + '.near.0' }, now: T0 })).data.error).toBe('gone');
    expect((await call(c, postCourier, { body: { action: 'take', id: w + '.near.7' }, now: T0 })).data.error).toBe('gone');
    const b = near(c);
    await call(c, postCourier, { body: { action: 'take', id: b.id }, now: T0 });
    expect((await call(c, postCourier, { body: { action: 'cancel' }, now: T0 + 1000 })).status).toBe(200);
    const other = boardOf(c.id, w).filter((x) => x.tier === 'near')[1];
    expect((await call(c, postCourier, { body: { action: 'take', id: other.id }, now: T0 + 2000 })).data.error).toBe('cooldown');
    expect((await call(c, postCourier, { body: { action: 'take', id: other.id }, now: T0 + RULES.coolMs + 2000 })).status).toBe(200);
  });

  it('expires a job never picked up', async () => {
    const c = await player(), b = near(c);
    await call(c, postCourier, { body: { action: 'take', id: b.id }, now: T0 });
    const g = await call(c, getCourier, { now: T0 + RULES.pickMs + 1 });
    expect(g.data.job).toBeNull();
  });

  it('pays the after share past COURIER.full jobs a day and stops at COURIER.max', async () => {
    const c = await player(), day = '2026-12-07';
    const put = env.DB.prepare("INSERT INTO deliveries (account_id, job, tier, from_id, to_id, dist, took_at, state, day) VALUES (?, ?, 'near', 'a', 'b', 300, ?, 'done', ?)");
    await env.DB.batch(Array.from({ length: COURIER.full }, (_, i) => put.bind(c.id, 'old.' + i, T0 - 1000, day)));
    const b = near(c);
    await call(c, postCourier, { body: { action: 'take', id: b.id }, now: T0 });
    await call(c, postCourier, { body: { action: 'pick' }, now: T0, fix: atStop(b.from, T0) });
    const t = T0 + b.par - 1000;
    const drop = (await call(c, postCourier, { body: { action: 'drop' }, now: t, fix: atStop(b.to, t) })).data;
    expect(drop.pay).toBe(Math.round((b.pay + drop.tip) * COURIER.after));
    await env.DB.batch(Array.from({ length: COURIER.max }, (_, i) => put.bind(c.id, 'more.' + i, T0 - 1000, day)));
    const next = boardOf(c.id, windowOf(T0)).filter((x) => x.tier === 'near')[1];
    expect((await call(c, postCourier, { body: { action: 'take', id: next.id }, now: t + 1000 })).data.error).toBe('cap');
  });
});
