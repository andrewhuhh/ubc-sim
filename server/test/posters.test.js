import { env } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import { client } from './helpers.js';

const pin = (id, accountId, expires, status = 'live') =>
  env.DB.prepare('INSERT INTO posters (id, account_id, tx, tz, x, y, z, nx, ny, nz, created_at, expires_at, status) VALUES (?, ?, 0, 0, 0, 0, 0, 1, 0, 0, ?, ?, ?)').bind(id, accountId, Date.now(), expires, status).run();

describe('GET /api/posters me', () => {
  it('reports the live count and when the oldest live poster expires', async () => {
    const c = client();
    const id = (await c.call('POST', '/api/session')).data.account.id;
    const empty = await c.call('GET', '/api/posters?tiles=0:0&me=1');
    expect(empty.data.me).toMatchObject({ live: 0, next: null });
    const now = Date.now();
    await pin('pm1', id, now + 5 * 86400000);
    await pin('pm2', id, now + 2 * 86400000, 'hidden');
    await pin('pm3', id, now - 1000);
    await pin('pm4', id, now + 86400000, 'removed');
    const r = await c.call('GET', '/api/posters?tiles=0:0&me=1');
    expect(r.data.me).toMatchObject({ live: 2, next: now + 2 * 86400000 });
  });
});
