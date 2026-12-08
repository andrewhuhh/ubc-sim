import { env } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import { client } from './helpers.js';
const program1 = 'computer-science-ba', program2 = 'computer-science-bsc', program3 = 'general-arts';

async function player() {
  const c = client();
  c.id = (await c.call('POST', '/api/session')).data.account.id;
  c.code = (await c.call('GET', '/api/friends')).data.code;
  return c;
}
const put = (c, revision, standing, program) => c.call('PUT', '/api/identity', { body: { revision, standing, program } });
const get = (c) => c.call('GET', '/api/identity');
const profile = (c, target) => c.call('GET', '/api/player?code=' + target.code);

describe('voluntary campus identity', () => {
  it('keeps profiles available before deployment and leaves a chosen identity alone on a second migration', async () => {
    const a = await player();
    const migration = env.TEST_MIGRATIONS.find((m) => m.name.startsWith('0047_'));
    const apply = () => env.DB.batch(migration.queries.map((sql) => env.DB.prepare(sql)));
    await env.DB.prepare('DROP TABLE campus_identity').run();
    const old = await profile(a, a);
    expect(old.status).toBe(200);
    expect(old.data).not.toHaveProperty('identity');
    await apply();
    const chosen = (await put(a, 0, 'exchange', null)).data;
    await apply();
    expect((await get(a)).data).toEqual(chosen);
  });
  it('starts neutral even on an established account, and publishes only selected tags', async () => {
    const a = await player(), b = await player();
    await env.DB.prepare('UPDATE accounts SET created_at=1, returned_at=2, grad_at=3 WHERE id=?').bind(a.id).run();
    await env.DB.prepare("INSERT INTO credits(account_id,course,at) VALUES (?,'biol111',2)").bind(a.id).run();
    await env.DB.prepare('INSERT INTO saves(account_id,version,data,updated_at) VALUES (?,8,?,2)').bind(a.id, '{"v":2,"sections":{}}').run();
    const save = (await a.call('GET', '/api/save')).data;
    expect((await profile(b, a)).data.identity).toBeUndefined();
    expect((await put(a, 0, null, null)).data.revision).toBe(0);
    expect((await put(a, 0, null, program1)).data.nextChange).toBe(0);
    expect((await profile(b, a)).data.identity).toEqual({ program: program1 });
    expect((await get(b)).data.revision).toBe(0);
    expect((await put(a, 1, 'year3', program1)).data.nextChange).toBe(0);
    expect((await profile(b, a)).data.identity).toEqual({ standing: 'year3', program: program1 });
    expect((await put(a, 2, null, null)).data.nextChange).toBeGreaterThan(Date.now());
    expect((await profile(b, a)).data.identity).toBeUndefined();
    expect((await put(a, 3, null, program1)).status).toBe(429);
    expect((await a.call('GET', '/api/save')).data).toEqual(save);
    expect(await env.DB.prepare("SELECT at FROM credits WHERE account_id=? AND course='biol111'").bind(a.id).first('at')).toBe(2);
    await a.call('POST', '/api/friends', { body: { action: 'block', code: b.code } });
    expect((await profile(b, a)).status).toBe(404);
  });
  it('shares a weekly deadline but does not charge for a previously unset tag', async () => {
    const a = await player();
    await put(a, 0, 'year4', null);
    const changed = (await put(a, 1, 'alum', null)).data;
    expect(changed.nextChange - Date.now()).toBeGreaterThan(7 * 86400000 - 5000);
    expect((await put(a, 1, 'alum', null)).data).toEqual(changed);
    expect((await put(a, 2, 'alum', program1)).data.nextChange).toBe(changed.nextChange);
    expect((await put(a, 3, 'year2', program1)).data.identity.nextChange).toBe(changed.nextChange);
    expect((await put(a, 3, 'alum', program2)).status).toBe(429);
    await env.DB.prepare('UPDATE campus_identity SET next_change=? WHERE account_id=?').bind(Date.now() - 1, a.id).run();
    const after = await put(a, 3, 'grad', null);
    expect(after.status).toBe(200);
    expect(after.data.nextChange).toBeGreaterThan(Date.now());
    expect((await put(a, 4, 'grad', program2)).status).toBe(429);
  });
  it('accepts an explicit not-listed or undeclared choice, never a custom program, degree or faculty', async () => {
    const a = await player(), b = await player();
    const body = { standing: null, program: 'not-listed', revision: 0, degree: 'Custom degree', faculty: 'Custom faculty' };
    expect((await a.call('PUT', '/api/identity', { body })).status).toBe(200);
    expect((await profile(b, a)).data.identity).toEqual({ program: 'not-listed' });
    expect((await put(a, 1, null, 'My new program')).status).toBe(400);
    expect((await put(a, 1, null, 'general-arts')).status).toBe(200);
    expect((await profile(b, a)).data.identity).toEqual({ program: 'general-arts' });
  });
  it('rejects unauthenticated, unknown, and stale writes and serializes simultaneous corrections', async () => {
    expect((await get(client())).status).toBe(401);
    expect((await put(client(), 0, null, program1)).status).toBe(401);
    const a = await player();
    for (const [rev, s, f] of [[0, 'professor', null], [0, 'year1', 'constructor'], [0, [], null], [-1, null, null], [0, null, undefined]])
      expect((await put(a, rev, s, f)).status).toBe(400);
    const results = await Promise.all([put(a, 0, 'year1', program2), put(a, 0, 'year2', program1)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const corrections = await Promise.all([put(a, 1, 'alum', program3), put(a, 1, 'grad', null)]);
    expect(corrections.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await get(a)).data.revision).toBe(2);
    expect((await put(a, 0, 'prospective', null)).status).toBe(409);
  });
});
