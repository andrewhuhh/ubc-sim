import { it, expect } from 'vitest';
import { env } from 'cloudflare:test';
import { client } from './helpers.js';
import { putEconomy } from '../save.js';
import { cleanItem, fresh } from '../../src/economy/actions.js';
import { BOUND, listable, price, sellable } from '../../src/economy/prices.js';
import { creditLand, masteryRig, spendBurst, masteryAction, masteryView, RESET_MS } from '../../src/activities/fishing/mastery.js';
import { RODS, ROD } from '../../src/activities/fishing/roddata.js';
import { catchOf, newFight, stepFight } from '../../src/activities/fishing/fishloot.js';
import { LAND_XP } from '../../src/activities/fishing/masterydata.js';

async function fixture({ enabled = true, owned = true, rank = 0, xp = 1200, level = 2, hooked = false } = {}) {
  const c = client(undefined, enabled == null ? {} : { MASTERY_OPEN: enabled ? '1' : '0' });
  const id = (await c.call('POST', '/api/session')).data.account.id;
  const s = fresh(), data = { v: 2, sections: {}, econ: { meter: {}, seen: {}, mastery: { predator: { xp, rank, path: rank ? 'risk' : null } } } };
  if (owned) s.wallet.owned.push('predator');
  putEconomy(data, s);
  if (hooked) data.econ.meter.line = { id: 'coho', kg: 3, zone: 'tower', rod: 'predator', at: Date.now() - 60000 };
  await env.DB.prepare('INSERT INTO saves (account_id, version, data, updated_at) VALUES (?, 1, ?, 1)').bind(id, JSON.stringify(data)).run();
  await env.DB.prepare('INSERT INTO activity_totals (account_id, xp) VALUES (?, ?)').bind(id, 120 * (level - 1)).run();
  let seq = 0;
  const send = async (act, cid = 'rod', n = ++seq) => {
    const r = await c.call('POST', '/api/econ', { body: { cid, acts: [{ t: 'mastery', op: 'read', rod: 'predator', path: 'risk', resetAt: 0, ...act, n }] } });
    expect(r.status).toBe(200);
    return r.data.results[0];
  };
  return Object.assign(send, { client: c, saved: async () => JSON.parse(await env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(id).first('data')) });
}

it('keeps gate-off lands uncredited and casts unmodified even with a saved build', async () => {
  const send = await fixture({ enabled: false, rank: 3, hooked: true });
  expect((await send({ t: 'land', won: true })).ok).toBe(true);
  expect((await send.saved()).econ.mastery.predator.xp).toBe(1200);
  const cast = await send({ t: 'cast', d: 16, zone: 'tower', rig: { path: 'risk', rank: 3 } });
  expect(cast.ok).toBe(true);
  expect(cast.line.rig).toBeUndefined();
  expect((await send({ op: 'reset', rank: 3 })).err).toBe('closed');
});

it('opens by default and marks each earned rod point once', async () => {
  const send = await fixture({ enabled: null, xp: 280, hooked: true });
  const land = await send({ t: 'land', won: true });
  expect(land).toMatchObject({ ok: true, rp: 1 });
  expect(await send({ t: 'land', won: true }, 'rod', 1)).toMatchObject({ dup: true });
  expect((await send({})).mastery).toMatchObject({ xp: 300, rodPoints: 1, next: 1200 });
  const rods = { predator: { xp: 300, rank: 0 } };
  expect(creditLand(rods, { rod: 'predator' })).toBe(false);
  rods.predator.xp = 1180;
  expect(creditLand(rods, { rod: 'predator' })).toBe(true);
  expect(creditLand(rods, { rod: 'predator' })).toBe(false);
});

it('keeps mastery private and preserves it across ordinary save writes', async () => {
  const send = await fixture({ rank: 2 });
  const save = await send.client.call('GET', '/api/save');
  expect(save.data.data.econ).toBeUndefined();
  const body = { v: 2, sections: save.data.data.sections, econ: { mastery: { predator: { rank: 3, xp: 99999 } } } };
  const result = await send.client.call('PUT', '/api/save', { body, headers: { 'If-Match': '"' + save.data.version + '"' } });
  expect(result.status).toBe(200);
  expect((await send({})).mastery).toMatchObject({ rank: 2, xp: 1200, stack: { count: 2 } });
});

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
  const send = await fixture({ xp: 280, hooked: true });
  expect((await send(buy)).err).toBe('points');
  expect((await send({ ...buy, path: 'forged' })).err).toBe('path');
  expect((await send({ t: 'land', won: true, rod: 'glass' })).ok).toBe(true);
  expect((await send({ t: 'land', won: true })).ok).toBe(false);
  expect((await send(buy)).mastery).toMatchObject({ xp: 300, rank: 1, rodPoints: 0, stack: { count: 2 } });
  expect((await send({ ...buy, rank: 1, path: 'comfort' })).err).toBe('path');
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

it('earns exactly two Predator points while XP keeps growing past the retired thresholds', () => {
  const rods = {};
  for (let xp = 0; xp <= 10820; xp += 20) {
    if (xp) creditLand(rods, { rod: 'predator' });
    const view = masteryView(rods, 2, 0);
    expect(view.xp).toBe(xp);
    expect(view.rodPoints).toBe(xp < 300 ? 0 : xp < 1200 ? 1 : 2);
    expect(view.next).toBe(xp < 300 ? 300 : xp < 1200 ? 1200 : undefined);
  }
});

it('survives a post-cap landing and duplicate refunds without minting either currency', async () => {
  const send = await fixture({ rank: 3, xp: 10800, hooked: true });
  expect((await send({ t: 'land', won: true })).ok).toBe(true);
  expect((await send({})).mastery).toMatchObject({ xp: 10820, rank: 3, rodPoints: 0, stack: { count: 0 } });
  const reset = { op: 'reset', rank: 3 };
  const refunds = await Promise.all(['first', 'second'].map((id) => send(reset, id, 1)));
  expect(refunds.filter((r) => r.ok)).toHaveLength(1);
  expect((await send(reset, 'first', 1)).dup).toBe(true);
  const { mastery } = await send({});
  expect(mastery).toMatchObject({ rank: 0, xp: 10820, rodPoints: 2, stack: { count: 2 } });
  expect(mastery).not.toHaveProperty('next');
  for (const rank of [0, 1, 2]) {
    expect((await send({ op: 'learn', path: 'comfort', rank, resetAt: mastery.resetAt })).ok).toBe(true);
  }
  expect((await send({})).mastery).toMatchObject({ xp: 10820, rank: 3, rodPoints: 0, stack: { count: 0 } });
});

it('opens the rolling reset exactly at seven days without touching another rod', () => {
  const rods = { predator: { rank: 3, xp: 1200, path: 'risk' }, glass: { rank: 3, xp: 3000 } };
  const action = (op, now) => masteryAction(rods, 3, now, { op, ...masteryView(rods, 3, now), path: 'risk' });
  expect(action('reset', 5).mastery.stack.count).toBe(2);
  expect(action('learn', 6).ok).toBe(true);
  expect(action('reset', RESET_MS + 4).ok).toBe(false);
  expect(action('reset', RESET_MS + 5).ok).toBe(true);
  expect(rods.glass).toEqual({ rank: 3, xp: 3000 });
});

const build = (path) => masteryRig(ROD.predator, { path, rank: 3 });
const fight = (path) => newFight(catchOf('tyee', 30), () => 0.5, { rod: build(path) });

it('locks the server build at cast and ignores a forged loadout', async () => {
  const send = await fixture({ rank: 2 });
  const cast = await send({ t: 'cast', zone: 'tower', d: 16, rig: { path: 'comfort', rank: 3 } });
  expect(cast.line?.rig).toEqual({ path: 'risk', rank: 2 });
  expect(build('risk').fabled).toBeUndefined();
  expect(fight('risk').pace).toBe(fight(null).pace);
  expect(fight('risk').zoneH).toBeCloseTo(fight(null).zoneH * 0.95);
  const coho = catchOf('coho', 3);
  expect(newFight(coho, Math.random, { rod: build('risk') }).zoneH).toBe(newFight(coho).zoneH);
  expect(build('risk').ambush.epic).toBe(0.5);
  expect(ROD.predator.ambush.epic).toBe(0.6);
  expect(build('comfort').ambush.epic).toBe(0.6);
});

it('Comfort starts ahead and credits only one clean non-breach run', () => {
  const m = fight('comfort'), base = fight(null);
  expect(m.zoneH).toBeGreaterThan(base.zoneH);
  expect(m.prog - base.prog).toBeCloseTo(0.04);
  const end = (phase, pulled) => {
    const before = m.prog;
    Object.assign(m, { run: 0.001, phase, pulled });
    stepFight(m, 0.001, false, () => 0.5);
    return m.prog - before;
  };
  expect(end(1, true)).toBeCloseTo(0);
  expect(end(2, false)).toBeCloseTo(0.14);
  expect(end(1, false)).toBeCloseTo(0.04);
  expect(end(1, false)).toBeCloseTo(0);
});

it('Momentum breaks an unfinished chain on miss, banks one burst and cannot stack', () => {
  const m = fight('momentum');
  Object.assign(m, { chain: 1.49, fish: 0.9 });
  stepFight(m, 0.02, false, () => 0.5);
  expect(m.chain).toBe(0);
  expect(spendBurst(m)).toBe(false);
  Object.assign(m, { chain: 1.49, fish: 0.1 });
  stepFight(m, 0.02, false, () => 0.5);
  expect(m.ready).toBe(true);
  m.run = 0.5;
  expect(spendBurst(m)).toBe(false);
  m.run = 0;
  const early = structuredClone(m);
  expect(spendBurst(early)).toBe(true);
  for (const f of [m, early]) stepFight(f, 0.02, false, () => 0.5);
  expect(early.prog).toBeGreaterThan(m.prog);
  expect(spendBurst(early)).toBe(false);
  expect(spendBurst(m)).toBe(true);
});
