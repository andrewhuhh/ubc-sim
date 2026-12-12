import { env } from 'cloudflare:test';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { client, established } from './helpers.js';
import { SESSION_COOKIE } from '../../src/net/protocol.js';
import { QUEST, placeOf, statKeys } from '../../src/activities/quests/questdata.js';
import { SPOTS } from '../../src/activities/quests/spots.js';
import { BY_ID as FISH, recordable } from '../../src/activities/fishing/fishloot.js';
import { fresh } from '../../src/economy/actions.js';
import { putEconomy, stored, economyOf } from '../save.js';
import { bump } from '../stats.js';
import { getQuests, postQuests, stateOf } from '../quests.js';
import { PIECE } from '../../src/player/cosmeticdata.js';

const Q = QUEST.homecoming;
const OPENED = 1;

async function player({ staff = false } = {}) {
  const c = client();
  c.id = (await c.call('POST', '/api/session')).data.account.id;
  await established(c.id);
  if (staff) await env.DB.prepare("UPDATE accounts SET role = 'mod' WHERE id = ?").bind(c.id).run();
  return c;
}

/** Calls a quests handler as `c`; the region places the player at `at` ({ x, z }) and answers `crew` for company in a hub. */
async function call(c, fn, { body, at = null, crew = false, open = '1', now } = {}) {
  const fixes = at ? [{ tid: 1, opened: OPENED, x: at.x, y: at.y ?? 0, z: at.z, zone: at.realm ?? at.zone ?? null, at: Date.now(), hops: [] }] : [];
  const region = { idFromName: (n) => n, get: () => ({ fixes: async () => fixes, crew: async () => crew }) };
  const pres = { idFromName: (n) => n, get: () => ({ where: async () => ({ room: 'world', rooms: ['world'] }) }) };
  const req = new Request('https://ubcsim.test/api/quests', {
    method: body ? 'POST' : 'GET',
    headers: { Cookie: SESSION_COOKIE + '=' + c.jar.token, 'CF-Connecting-IP': 'fd00::c0', ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  try {
    const res = await fn(req, { ...env, QUESTS: open, REGION: region, PRESENCE: pres }, now);
    return { status: res.status, data: await res.json() };
  } catch (e) {
    return { status: e.status, data: { error: e.message } };
  }
}
const post = (c, op, o = {}) => call(c, postQuests, { body: { id: 'homecoming', op }, ...o });

async function addFish(id, n) {
  const sp = Object.values(FISH).find(recordable);
  const row = await env.DB.prepare('SELECT version, data FROM saves WHERE account_id = ?').bind(id).first();
  const data = row ? stored(row) : { v: 2, sections: {} };
  const s = row ? economyOf(data) : fresh();
  const e = (s.fishbook.species[sp.id] ||= { n: 0 });
  e.n = (e.n || 0) + n;
  putEconomy(data, s);
  await env.DB.prepare('INSERT INTO saves (account_id, version, data, updated_at) VALUES (?, 1, ?, ?) ON CONFLICT (account_id) DO UPDATE SET data = excluded.data, version = version + 1')
    .bind(id, JSON.stringify(data), Date.now()).run();
}
/** Puts an account at step `n` with the step's base fact `base`. */
async function setStep(id, n, base = 0, at = 0) {
  const k = statKeys('homecoming');
  for (const [stat, v] of [[k.step, n], [k.base, base], [k.at, at]]) await env.DB.prepare('INSERT INTO player_stats (account_id, stat, n) VALUES (?, ?, ?) ON CONFLICT (account_id, stat) DO UPDATE SET n = excluded.n').bind(id, stat, v).run();
}
const door = () => SPOTS['nest-door'];
/** A stand-in quest scarf while UBCS-508's homecoming.scarf isn't in the catalog. */
const STAND_IN = { id: 'homecoming.scarf', box: 'homecoming', band: 2, slot: 'acc', name: 'Homecoming Scarf', base: 'scarf', pattern: 'solid', c: ['#f2a900', '#002145'], trim: null, src: 'quest' };
let added = false;
beforeAll(() => {
  if (!PIECE[STAND_IN.id]) (PIECE[STAND_IN.id] = STAND_IN), (added = true);
});
afterAll(() => {
  if (added) delete PIECE[STAND_IN.id];
});
async function scarves(id) {
  const s = economyOf(stored(await env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(id).first()));
  return s.closet.pieces.filter((x) => x.q === Q.reward.piece.key);
}
const inside = () => SPOTS['nest-in'];

describe('quests', () => {
  it('is shut while QUESTS is off, except to staff', async () => {
    const c = await player(), s = await player({ staff: true });
    expect((await call(c, getQuests, { open: '' })).data).toEqual({ off: true });
    expect((await post(c, 'talk', { open: '', at: door() })).status).toBe(403);
    expect((await call(s, getQuests, { open: '' })).data.quests).toEqual([{ id: 'homecoming', step: 0, done: false }]);
    expect((await call(c, getQuests)).data.quests[0].step).toBe(0);
  });

  it('meets the Thunderbird only by talking at its spot, placed by the region', async () => {
    const c = await player();
    expect((await post(c, 'talk')).status).toBe(409);
    expect((await post(c, 'check', { at: door() })).data.step).toBe(0);
    expect((await post(c, 'talk', { at: { x: door().x + door().r + 5, z: door().z } })).data.step).toBe(0);
    expect((await post(c, 'talk', { at: { ...door(), zone: 'nest' } })).data.step).toBe(0);
    const r = await post(c, 'talk', { at: door() });
    expect(r.data).toMatchObject({ step: 1, passed: 0, done: false });
    expect((await post(c, 'talk', { at: door() })).data).toEqual({ id: 'homecoming', step: 1, done: false });
  });

  it('counts a fact only from when its step began', async () => {
    const c = await player();
    await addFish(c.id, 3);
    await post(c, 'talk', { at: door() });
    expect((await stateOf(env, c.id, 'homecoming')).base).toBe(3);
    expect((await post(c, 'check')).data.step).toBe(1);
    await addFish(c.id, 1);
    expect((await post(c, 'check')).data).toMatchObject({ step: 2, passed: 1 });
    await bump(env, c.id, { del: 1 });
    expect((await post(c, 'check')).data).toMatchObject({ step: 3, passed: 2 });
    await bump(env, c.id, { bus: 2 });
    expect((await post(c, 'check')).data).toMatchObject({ step: 4, passed: 3 });
  });

  it('advances once under concurrent requests', async () => {
    const c = await player();
    const all = await Promise.all([1, 2, 3, 4].map(() => post(c, 'talk', { at: door() })));
    expect(all.filter((r) => r.data.passed === 0)).toHaveLength(1);
    expect((await stateOf(env, c.id, 'homecoming')).step).toBe(1);
  });

  it('finds the Skyline crew on the roof, not on the ground under it', async () => {
    const c = await player();
    await setStep(c.id, 5);
    const p = placeOf(Q.steps[5]);
    expect((await post(c, 'check', { at: { x: p.x + p.r + 3, z: p.z, y: p.y } })).data.step).toBe(5);
    expect((await post(c, 'check', { at: { x: p.x, z: p.z, y: 90 } })).data.step).toBe(5);
    expect((await post(c, 'check', { at: p })).data).toMatchObject({ step: 6, passed: 5 });
  });

  it('grants the scarf on a later visit when the piece reaches the catalog after the quest was done', async () => {
    const c = await player();
    const id = Q.reward.piece.id, had = PIECE[id];
    delete PIECE[id];
    await setStep(c.id, 6, 0, Date.now());
    expect((await post(c, 'talk', { at: inside(), crew: true })).data).toMatchObject({ done: true });
    expect(await scarves(c.id)).toHaveLength(0);
    PIECE[id] = had ?? STAND_IN;
    try {
      await call(c, getQuests);
      await call(c, getQuests);
      expect(await scarves(c.id)).toHaveLength(1);
    } finally {
      if (!had) delete PIECE[id];
    }
  });

  it('finishes with company in the Nest: an award, the course and its XP, once', async () => {
    const c = await player();
    await setStep(c.id, 6, 0, Date.now());
    expect((await post(c, 'talk', { at: inside() })).data.step).toBe(6);
    expect((await post(c, 'talk', { at: { ...inside(), realm: null }, crew: true })).data.step).toBe(6);
    expect((await post(c, 'talk', { at: { ...inside(), y: 0 }, crew: true })).data.step).toBe(6);
    expect((await post(c, 'check', { at: inside(), crew: true })).data.step).toBe(6);
    const r = await post(c, 'talk', { at: inside(), crew: true });
    expect(r.data).toMatchObject({ step: 7, done: true, passed: 6, xp: 70 });
    const s = economyOf(stored(await env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(c.id).first()));
    expect(s.backpack.items.filter((x) => x.k === 'award' && x.ev === 'homecoming')).toHaveLength(1);
    expect(await scarves(c.id)).toEqual([expect.objectContaining({ id: Q.reward.piece.id, q: Q.reward.piece.key })]);
    expect(await env.DB.prepare("SELECT course FROM credits WHERE account_id = ? AND course = 'tbird100'").bind(c.id).first('course')).toBe('tbird100');
    expect((await post(c, 'talk', { at: inside(), crew: true })).data).toEqual({ id: 'homecoming', step: 7, done: true });
  });

  it('stalls a Nest step cleanly once zones are rolled back (HUBS off, QUESTS on): no zone, no company, the same step, no error', async () => {
    const c = await player();
    await setStep(c.id, 6, 0, Date.now());
    for (const at of [{ ...inside(), realm: null }, { ...inside(), realm: null, y: 0 }]) {
      const r = await post(c, 'talk', { at, crew: false });
      expect(r.status).toBe(200);
      expect(r.data).toEqual({ id: 'homecoming', step: 6, done: false });
    }
    expect((await call(c, getQuests)).data.quests[0]).toEqual({ id: 'homecoming', step: 6, done: false });
  });

  it('counts an arrival on the invite link since the step began as company', async () => {
    const c = await player(), friend = await player();
    const since = Date.now() - 1000;
    await setStep(c.id, 6, 0, since);
    await env.DB.prepare('INSERT INTO invites (token, account_id, created_at) VALUES (?, ?, ?)').bind('tok-quests', c.id, since - 5000).run();
    await env.DB.prepare('INSERT INTO invite_arrivals (account_id, token, created_at) VALUES (?, ?, ?)').bind(friend.id, 'tok-quests', since - 10).run();
    expect((await post(c, 'talk', { at: inside() })).data.step).toBe(6);
    await env.DB.prepare('UPDATE invite_arrivals SET created_at = ? WHERE account_id = ?').bind(since + 10, friend.id).run();
    expect((await post(c, 'talk', { at: inside() })).data).toMatchObject({ step: 7, done: true });
  });
});
