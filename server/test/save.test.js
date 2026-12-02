import { describe, it, expect } from 'vitest';
import { client } from './helpers.js';
import { WALLET_MAX_CENTS, BACKPACK_MAX_ITEMS, SAVE_KEY_MAX_BYTES } from '../../src/net/protocol.js';

const signedIn = async () => {
  const c = client();
  await c.call('POST', '/api/session');
  return c;
};

describe('GET/PUT /api/save', () => {
  it('starts empty, imports once with If-Match 0 and round-trips', async () => {
    const c = await signedIn();
    const empty = await c.call('GET', '/api/save');
    expect(empty.data).toEqual({ version: 0, updatedAt: null, data: null });
    expect(empty.headers.get('ETag')).toBe('"0"');

    const blob = { v: 1, keys: { wallet: { cents: 1250, owned: ['rod'] }, stats: { sales: 3 }, fishbook: { salmon: { n: 2, best: 4.5 } } } };
    const put = await c.call('PUT', '/api/save', { body: blob, headers: { 'If-Match': '"0"' } });
    expect(put.status).toBe(200);
    expect(put.data.version).toBe(1);

    const got = await c.call('GET', '/api/save');
    expect(got.data.version).toBe(1);
    expect(got.data.data).toEqual(blob);

    const again = await c.call('PUT', '/api/save', { body: blob, headers: { 'If-Match': '"0"' } });
    expect(again.status).toBe(412);
    expect(again.data).toEqual({ error: 'version_conflict', version: 1 });
  });

  it('rejects a stale version and accepts the current one', async () => {
    const c = await signedIn();
    await c.call('PUT', '/api/save', { body: { v: 1, keys: { stats: { a: 1 } } }, headers: { 'If-Match': '0' } });
    const ok = await c.call('PUT', '/api/save', { body: { v: 1, keys: { stats: { a: 2 } } }, headers: { 'If-Match': '"1"' } });
    expect(ok.data.version).toBe(2);
    expect(ok.headers.get('ETag')).toBe('"2"');
    const stale = await c.call('PUT', '/api/save', { body: { v: 1, keys: { stats: { a: 3 } } }, headers: { 'If-Match': '"1"' } });
    expect(stale.status).toBe(412);
    expect(stale.data.version).toBe(2);
    expect((await c.call('GET', '/api/save')).data.data.keys.stats.a).toBe(2);
  });

  it('needs If-Match and a session', async () => {
    const c = await signedIn();
    expect((await c.call('PUT', '/api/save', { body: { v: 1, keys: {} } })).status).toBe(428);
    expect((await client().call('GET', '/api/save')).status).toBe(401);
  });

  it('keeps accounts apart', async () => {
    const a = await signedIn(), b = await signedIn();
    await a.call('PUT', '/api/save', { body: { v: 1, keys: { stats: { a: 1 } } }, headers: { 'If-Match': '0' } });
    expect((await b.call('GET', '/api/save')).data.version).toBe(0);
  });
});

describe('import caps', () => {
  it('clamps the wallet and backpack and drops local-only and unknown keys', async () => {
    const c = await signedIn();
    const items = Array.from({ length: BACKPACK_MAX_ITEMS + 50 }, (_, u) => ({ k: 'fish', id: 'salmon', u, at: 1 }));
    const blob = {
      v: 1,
      keys: {
        wallet: { cents: 1e12, owned: ['rod', 'rod', 5, 'x'.repeat(100)] },
        backpack: { v: 1, next: 3, items: [...items, { k: 'bad' }] },
        stats: { sales: 'x'.repeat(3000), wins: -1e15, ok: 4 },
        settings: { fov: 90 },
        keys: { jump: 'Space' },
        made_up: 1,
      },
    };
    const r = await c.call('PUT', '/api/save', { body: blob, headers: { 'If-Match': '0' } });
    expect(r.status).toBe(200);
    expect(r.data.dropped.sort()).toEqual(['keys', 'made_up', 'settings']);
    const { keys } = (await c.call('GET', '/api/save')).data.data;
    expect(keys.wallet).toEqual({ cents: WALLET_MAX_CENTS, owned: ['rod'] });
    expect(keys.backpack.items).toHaveLength(BACKPACK_MAX_ITEMS);
    expect(keys.backpack.next).toBe(BACKPACK_MAX_ITEMS);
    expect(keys.stats).toEqual({ sales: 'x'.repeat(2000), wins: -1e9, ok: 4 });
  });

  it('drops a key over its size cap and refuses bodies over the request cap', async () => {
    const c = await signedIn();
    const big = { notes: 'x'.repeat(1999) };
    const handbook = Object.fromEntries(Array.from({ length: Math.ceil(SAVE_KEY_MAX_BYTES / 2000) + 5 }, (_, i) => ['p' + i, big]));
    const r = await c.call('PUT', '/api/save', { body: { v: 1, keys: { handbook, stats: { a: 1 } } }, headers: { 'If-Match': '0' } });
    expect(r.data.dropped).toEqual(['handbook']);
    const huge = await c.call('PUT', '/api/save', { raw: JSON.stringify({ v: 1, keys: { stats: { s: 'x'.repeat(400 * 1024) } } }), headers: { 'If-Match': '1', 'Content-Type': 'application/json' } });
    expect(huge.status).toBe(413);
  });
});
