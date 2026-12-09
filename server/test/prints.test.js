import { env } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import { client } from './helpers.js';
import { fresh } from '../../src/economy/actions.js';
import { PRINT } from '../../src/activities/residences/decordata.js';
import { putEconomy } from '../save.js';

const pin = (id, accountId, expires, status = 'live') =>
  env.DB.prepare("INSERT INTO posters (id, account_id, tx, tz, x, y, z, nx, ny, nz, created_at, expires_at, status, image) VALUES (?, ?, 0, 0, 0, 0, 0, 1, 0, 0, ?, ?, ?, x'52494646')").bind(id, accountId, Date.now(), expires, status).run();
const uuid = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const keepOf = async (id) => (await env.DB.prepare('SELECT keep, image IS NOT NULL AS img, status, expires_at FROM posters WHERE id = ?').bind(id).first());

async function resident() {
  const c = client();
  c.id = (await c.call('POST', '/api/session')).data.account.id;
  const s = fresh();
  s.home = { ...s.home, unit: 'brock', since: Date.now() - 1000, until: Date.now() + 7 * 864e5 };
  const data = { v: 2, sections: {} };
  putEconomy(data, s);
  await env.DB.prepare('INSERT INTO saves (account_id, version, data, updated_at) VALUES (?, 1, ?, ?)').bind(c.id, JSON.stringify(data), Date.now()).run();
  return c;
}

describe('poster prints', () => {
  it('hangs only your own live posters, keeps their image past the week and counts in keep', async () => {
    const c = await resident(), other = await resident(), now = Date.now();
    await pin(uuid(1), c.id, now + 864e5);
    await pin(uuid(2), other.id, now + 864e5);
    await pin(uuid(3), c.id, now + 864e5, 'hidden');
    expect((await c.call('GET', '/api/home/prints')).data.posters.map((p) => p.id)).toEqual([uuid(1)]);
    expect((await c.call('POST', '/api/home/prints', { body: { poster: uuid(2) } })).status).toBe(404);
    expect((await c.call('POST', '/api/home/prints', { body: { poster: uuid(3) } })).status).toBe(404);
    const r = await c.call('POST', '/api/home/prints', { body: { poster: uuid(1) } });
    expect(r.data).toMatchObject({ ok: true, i: 0 });
    expect(r.data.sections).toBeTruthy();
    expect((await c.call('POST', '/api/home/prints', { body: { poster: uuid(1) } })).data).toMatchObject({ error: 'hung' });
    expect((await keepOf(uuid(1))).keep).toBe(1);
    expect((await c.call('POST', '/api/econ', { body: { cid: 'p1', from: r.data.version, acts: [{ t: 'decorbuy', id: 'print', n: 1 }] } })).data.results?.[0]).toMatchObject({ ok: false });
    await c.call('DELETE', '/api/posters/' + uuid(1));
    const k = await keepOf(uuid(1));
    expect(k).toMatchObject({ keep: 1, img: 1, status: 'live' });
    expect(k.expires_at).toBeLessThanOrEqual(Date.now());
    expect((await c.call('GET', '/api/posters/' + uuid(1))).status).toBe(200);
    expect((await c.call('POST', '/api/home/prints/drop', { body: { i: 0 } })).data).toMatchObject({ ok: true, poster: uuid(1) });
    expect((await keepOf(uuid(1))).keep).toBe(0);
    expect((await c.call('GET', '/api/posters/' + uuid(1))).status).toBe(404);
  });

  it('caps prints at PRINT.own and hides a print once review hides its poster', async () => {
    const c = await resident(), now = Date.now();
    for (let n = 0; n <= PRINT.own; n++) await pin(uuid(100 + n), c.id, now + 864e5);
    for (let n = 0; n < PRINT.own; n++) expect((await c.call('POST', '/api/home/prints', { body: { poster: uuid(100 + n) } })).data.ok).toBe(true);
    expect((await c.call('POST', '/api/home/prints', { body: { poster: uuid(100 + PRINT.own) } })).data).toMatchObject({ error: 'prints' });
    await env.DB.prepare("UPDATE posters SET status = 'hidden' WHERE id = ?").bind(uuid(100)).run();
    expect((await c.call('GET', '/api/posters/' + uuid(100))).status).toBe(404);
  });
});
