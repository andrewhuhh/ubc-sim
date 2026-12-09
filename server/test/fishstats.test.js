import { describe, it, expect, vi, afterEach } from 'vitest';
import { env } from 'cloudflare:test';
import { client } from './helpers.js';
import { LINE } from '../../src/economy/actions.js';
import { BY_ID as FISH, catchOf, parOf, gradeParts } from '../../src/activities/fishing/fishloot.js';
import { FISH_STATS, recordLands, pruneFishStats } from '../fishstats.js';

const ADMIN = { Authorization: 'Bearer test-admin-key-0123456789' };
const DAY_MS = 864e5;
const T0 = Date.UTC(2026, 0, 6, 20);
let seq = 0;
const send = (c, acts) => c.call('POST', '/api/econ', { body: { cid: 'fs1', acts: acts.map((a) => ({ n: ++seq, ...a })) } });
const at = (t) => vi.useFakeTimers({ toFake: ['Date'], now: t });
const signedIn = async () => {
  const c = client();
  const r = await c.call('POST', '/api/session');
  return Object.assign(c, { id: r.data.account.id });
};
const graded = (id) => !['junk', 'treasure'].includes(FISH[id].kind);
const lands = (since) => env.DB.prepare('SELECT * FROM fish_lands WHERE at >= ? ORDER BY id').bind(since).all().then((r) => r.results);

/** Casts at t, hooks on the bite `r` ms late and lands the catch (won) with fight report `q` at `over` times par, or loses it; `won` may be a function of the cast's line. */
const land = async (c, t, { won: wins = true, r = 0, q = {}, over = 1 } = {}) => {
  at(t);
  const line = (await send(c, [{ t: 'cast', zone: 'tower', d: 4 }])).data.results[0].line, won = typeof wins === 'function' ? wins(line) : wins;
  at(t + line.b.at + r);
  await send(c, [{ t: 'hook', r }]);
  const par = parOf(catchOf(line.id, line.kg)) * 1000;
  at(t + line.b.at + r + par * over + 20);
  const res = (await send(c, [{ t: 'land', won, ...(won ? { q: { r, f: 1, s: 0, l: 0, t: Math.round(par * over), ...q } } : {}) }])).data.results[0];
  return { line, res };
};

afterEach(() => vi.useRealTimers());

describe('fishing land telemetry', () => {
  it('keeps every graded land, won or lost, with the grade, its parts and inputs, and no account', async () => {
    const c = await signedIn();
    let t = T0, kept = 0;
    const seen = [];
    for (let i = 0; i < 10 && kept < 3; i++, t += LINE.gap + 60e3) {
      const wins = (l) => !graded(l.id) || kept % 2 === 0;
      const { line, res } = await land(c, t, { won: wins, q: { f: 0.9, s: 1, l: 2 } });
      const won = wins(line);
      expect(res.ok).toBe(true);
      if (!graded(line.id) || res.ambush) continue;
      kept++;
      seen.push({ line, res, won });
    }
    expect(seen.some((x) => x.won) && seen.some((x) => !x.won)).toBe(true);
    const rows = await lands(T0);
    expect(rows).toHaveLength(seen.length);
    for (const [i, { line, res, won }] of seen.entries()) {
      const row = rows[i], c2 = catchOf(line.id, line.kg);
      expect(row).toMatchObject({ fish: line.id, tier: FISH[line.id].tier, won: won ? 1 : 0, rod: null });
      expect(row.player).toMatch(/^[0-9a-f]{16}$/);
      expect(Object.values(row)).not.toContain(c.id);
      expect(row.win).toBeCloseTo(line.b.win / 1000, 3);
      expect(row.hook).toBeGreaterThanOrEqual(0);
      if (!won) {
        expect(row).toMatchObject({ grade: null, h: null, f: null, r: null, fight: null, reel: null });
        continue;
      }
      expect(row).toMatchObject({ grade: res.g, fight: 0.9, snaps: 1, slack: 2, miss: 0 });
      const p = gradeParts(c2, { hook: row.hook, win: row.win, fight: row.fight, snaps: row.snaps, slack: row.slack, reel: row.reel, par: row.par });
      expect(p.g).toBe(res.g);
      for (const k of ['h', 'f', 'r', 's']) expect(row[k]).toBeCloseTo(p[k], 3);
      expect(row.reel / row.par).toBeGreaterThanOrEqual(1);
    }
    expect(new Set(rows.map((r) => r.player)).size).toBe(1);
  });

  it('salts the player by day, so the same account groups within a day only', async () => {
    const t = Date.UTC(2026, 2, 1, 12), tel = { fish: 'perch', tier: 0, won: 0 };
    await recordLands(env, 'acct-a', [tel, tel], t);
    await recordLands(env, 'acct-a', [tel], t + DAY_MS);
    await recordLands(env, 'acct-b', [tel], t);
    const rows = await lands(t);
    expect(rows).toHaveLength(4);
    expect(rows[0].player).toBe(rows[1].player);
    expect(rows[2].player).not.toBe(rows[0].player);
    expect(rows[3].player).not.toBe(rows[0].player);
  });

  it('answers admins with per-tier grade rates, part quartiles, per-player rates and runs', async () => {
    const now = Date.UTC(2026, 4, 1, 12);
    const won = (tier, grade, h, f, r, extra = {}) => ({ fish: 'x', tier, rod: 'starter', won: 1, grade, h, f, r, s: 0.3 * h + 0.4 * f + 0.3 * r, hook: 0.3, win: 1, fight: f, snaps: 0, slack: 0, miss: 0, reel: 10, par: 8, ...extra });
    await recordLands(env, 'p1', [won(0, 2, 1, 1, 1), won(0, 2, 1, 1, 1), won(0, 1, 0.9, 0.5, 0.9), won(0, 2, 1, 1, 1), won(0, 3, 1, 1, 1)], now - 3 * DAY_MS);
    await recordLands(env, 'p2', [won(0, 0, 0.2, 0.9, 0.9), { fish: 'x', tier: 0, won: 0, hook: 0.5, win: 1 }, won(2, 1, 0.9, 0.9, 0.4, { rod: 'glass' })], now - 2 * DAY_MS);
    await recordLands(env, 'p3', [won(0, 2, 1, 1, 1)], now - (FISH_STATS.keepDays + 1) * DAY_MS);
    expect((await client().call('GET', '/api/admin/fishstats')).status).not.toBe(200);
    at(now);
    const r = await client().call('GET', '/api/admin/fishstats?days=7', { headers: ADMIN });
    expect(r.status).toBe(200);
    const t0 = r.data.groups.find((g) => g.k === 0), t2 = r.data.groups.find((g) => g.k === 2);
    expect(r.data.all).toMatchObject({ n: 8, won: 7 });
    expect(t0).toMatchObject({ n: 7, won: 6, grades: [1, 1, 3, 1], niceRate: 83.3, greatRate: 66.7, excellentRate: 16.7, held: { h: 1, f: 1, r: 0 } });
    expect(t0.parts.f).toMatchObject({ n: 6, p50: 1 });
    expect(t0.inputs.reelPar.p50).toBe(1.25);
    expect(t0.players).toMatchObject({ days: 2, steady: 1, greatRate: { n: 1, p50: 80 }, runs: { 0: 1, 1: 0, 2: 1, '3-4': 0 } });
    expect(t2).toMatchObject({ n: 1, held: { h: 0, f: 0, r: 1 } });
    const byRod = await client().call('GET', '/api/admin/fishstats?days=7&by=rod&tier=2', { headers: ADMIN });
    expect(byRod.data.groups).toEqual([expect.objectContaining({ k: 'glass', n: 1 })]);
    expect((await client().call('GET', '/api/admin/fishstats?by=zone', { headers: ADMIN })).status).toBe(400);
  });

  it('prunes lands past keepDays', async () => {
    const now = Date.UTC(2026, 6, 1);
    await recordLands(env, 'old', [{ fish: 'perch', tier: 0, won: 0 }], now - (FISH_STATS.keepDays + 1) * DAY_MS);
    await recordLands(env, 'new', [{ fish: 'perch', tier: 0, won: 0 }], now - DAY_MS);
    expect(await pruneFishStats(env, now)).toBeGreaterThanOrEqual(1);
    const left = await env.DB.prepare('SELECT at FROM fish_lands WHERE at < ?').bind(now - FISH_STATS.keepDays * DAY_MS).all();
    expect(left.results).toHaveLength(0);
    expect((await lands(now - 2 * DAY_MS)).length).toBe(1);
  });
});
