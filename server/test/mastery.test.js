import { it, expect } from 'vitest';
import { env } from 'cloudflare:test';
import { client } from './helpers.js';
import { putEconomy } from '../save.js';
import { cleanItem, fresh } from '../../src/economy/actions.js';
import { BOUND, listable, price, sellable } from '../../src/economy/prices.js';
import { creditLand, drawWindow, masteryAction, masteryView, RESET_MS } from '../../src/activities/fishing/mastery.js';
import { RODS } from '../../src/activities/fishing/roddata.js';
import { LAND_XP } from '../../src/activities/fishing/masterydata.js';

async function fixture({ enabled = true, owned = true, rank = 0, xp = 1200, level = 2 } = {}) {
  const c = client(undefined, enabled ? { MASTERY_OPEN: '1' } : {});
  const id = (await c.call('POST', '/api/session')).data.account.id;
  const s = fresh(), data = { v: 2, sections: {}, econ: { meter: {}, seen: {}, mastery: { predator: { xp, rank } } } };
  if (owned) s.wallet.owned.push('predator');
  putEconomy(data, s);
  data.econ.meter.line = { id: 'coho', kg: 3, zone: 'tower', rod: 'predator', at: Date.now() - 60000 };
  await env.DB.prepare('INSERT INTO saves (account_id, version, data, updated_at) VALUES (?, 1, ?, 1)').bind(id, JSON.stringify(data)).run();
  await env.DB.prepare('INSERT INTO activity_totals (account_id, xp) VALUES (?, ?)').bind(id, 120 * (level - 1)).run();
  let seq = 0;
  return async (act, cid = 'rod', n = ++seq) => {
    const r = await c.call('POST', '/api/econ', { body: { cid, acts: [{ t: 'mastery', op: 'read', rod: 'predator', resetAt: 0, ...act, n }] } });
    expect(r.status).toBe(200);
    return r.data.results[0];
  };
}

it('derives bound, valueless account points and weights all rods independently', () => {
  const rods = {};
  for (const rod of [null, ...RODS.map((r) => r.id)]) creditLand(rods, { rod });
  creditLand(rods, { rod: 'predator', fx: 1 });
  expect(Object.fromEntries(Object.entries(rods).map(([id, r]) => [id, r.xp]))).toEqual(LAND_XP);
  expect(masteryView(rods, 1).stack.count).toBe(0);
  const { stack } = masteryView(rods, 9);
  expect(stack.count).toBe(16);
  expect(BOUND.has(stack.k)).toBe(true);
  expect(price(stack)).toBe(0);
  expect(listable(stack)).toBe(false);
  expect(sellable(stack)).toBe(false);
  expect(cleanItem({ ...stack, id: 'points' })).toBeNull();
});

it('refuses disabled, unowned, unearned and forged actions', async () => {
  const buy = { op: 'learn', rank: 0, xp: 9999, level: 9 };
  expect((await (await fixture({ enabled: false }))(buy)).err).toBe('closed');
  expect((await (await fixture({ owned: false }))(buy)).err).toBe('closed');
  const send = await fixture({ xp: 280 });
  expect((await send(buy)).err).toBe('points');
  expect((await send({ t: 'cast', redirect: 'flight' })).err).toBe('locked');
  expect((await send({ t: 'land', won: true, rod: 'glass' })).ok).toBe(true);
  expect((await send({ t: 'land', won: true })).ok).toBe(false);
  expect((await send(buy)).mastery).toMatchObject({ xp: 300, rank: 1, rodPoints: 0, stack: { count: 2 } });
  expect((await send({ ...buy, rank: 1 })).err).toBe('points');
});

it('never pays for a keystone with rod points, or a second time across devices', async () => {
  const buy = { op: 'learn', rank: 2, level: 9 };
  const low = await fixture({ level: 1, rank: 2, xp: 9999 });
  expect((await low(buy)).err).toBe('points');
  const send = await fixture({ rank: 2 });
  const results = await Promise.all(['a', 'b'].map((cid) => send(buy, cid, 1)));
  expect(results.filter((r) => r.ok)).toHaveLength(1);
  expect((await send(buy, 'a', 1)).dup).toBe(true);
  expect((await send({})).mastery).toMatchObject({ rank: 3, stack: { count: 0 } });
  const reset = await send({ op: 'reset', rank: 3 });
  expect(reset.mastery).toMatchObject({ rank: 0, xp: 1200, rodPoints: 2, stack: { count: 2 } });
  const resetAt = reset.mastery.resetAt;
  expect((await send({ op: 'learn', rank: 0, resetAt })).ok).toBe(true);
  expect((await send({ op: 'reset', rank: 1, resetAt, now: resetAt })).err).toBe('cooldown');
});

it('opens the rolling reset exactly at seven days without touching another rod', () => {
  const rods = { predator: { rank: 3, xp: 1200 }, glass: { rank: 3, xp: 3000 } };
  const action = (op, now) => masteryAction(rods, 3, now, { op, ...masteryView(rods, 3, now) });
  expect(action('reset', 5).mastery.stack.count).toBe(2);
  expect(action('learn', 6).ok).toBe(true);
  expect(action('reset', RESET_MS + 4).ok).toBe(false);
  expect(action('reset', RESET_MS + 5).ok).toBe(true);
  expect(rods.glass).toEqual({ rank: 3, xp: 3000 });
});

it('only the keystone can redirect an already wet-bound throw', () => {
  expect([0, 1, 2, 3].map((r) => drawWindow(r, false, false))).toEqual([0, 0.75, 2, 2]);
  expect([0, 1, 2, 3].map((r) => drawWindow(r, true, true))).toEqual([0, 0, 0, 2]);
  expect(drawWindow(3, true, false)).toBe(0);
});
