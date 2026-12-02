import { describe, it, expect } from 'vitest';
import { client } from './helpers.js';
import { env } from 'cloudflare:test';
import { WALLET_MAX_CENTS, WALLET_GAIN, BACKPACK_MAX_ITEMS, SAVE_KEY_MAX_BYTES } from '../../src/net/protocol.js';
import { capWallet } from '../save.js';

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
    expect(got.data.data).toEqual({
      v: 2,
      sections: {
        wallet: { v: 1, keys: { wallet: { cents: 1250, owned: ['rod'] } } },
        notebook: { v: 1, keys: { stats: { sales: 3 } } },
        fishing: { v: 1, keys: { fishbook: { salmon: { n: 2, best: 4.5 } } } },
      },
    });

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
    expect((await c.call('GET', '/api/save')).data.data.sections.notebook.keys.stats.a).toBe(2);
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
    const { sections } = (await c.call('GET', '/api/save')).data.data;
    const keys = { ...sections.wallet.keys, ...sections.backpack.keys, ...sections.notebook.keys };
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

const section = (name, keys, v = 1) => ({ [name]: { v, keys } });
const put = (c, version, sections) => c.call('PUT', '/api/save', { body: { v: 2, sections }, headers: { 'If-Match': '"' + version + '"' } });

describe('save sections', () => {
  it('replaces only the sections sent and keeps their versions', async () => {
    const c = await signedIn();
    await put(c, 0, { ...section('fishing', { fishbook: { v: 1, total: 1, species: {} } }), ...section('shops', { shops: { v: 1, sat: {} } }) });
    const r = await put(c, 1, { ...section('shops', { shops: { v: 1, sat: { bookstore: { fish: [2, 5] } } } }, 3), ...section('casino', { chips: 1 }), ...section('held', { held: { u: 4 }, wallet: { cents: 5 } }) });
    expect(r.data.dropped.sort()).toEqual(['casino', 'wallet']);
    const { sections } = (await c.call('GET', '/api/save')).data.data;
    expect(sections.fishing.keys.fishbook.total).toBe(1);
    expect(sections.shops).toEqual({ v: 3, keys: { shops: { v: 1, sat: { bookstore: { fish: [2, 5] } } } } });
    expect(sections.held).toEqual({ v: 1, keys: { held: { u: 4 } } });
    expect(sections.wallet).toBeUndefined();
  });

  it('reads a shape-1 save as sections', async () => {
    const c = await signedIn();
    const { data } = await c.call('POST', '/api/session');
    await env.DB.prepare('INSERT INTO saves (account_id, version, data, updated_at) VALUES (?, 3, ?, 1)').bind(data.account.id, JSON.stringify({ v: 1, keys: { wallet: { cents: 70, owned: [] }, waypoints: [[1, 2]] } })).run();
    const got = (await c.call('GET', '/api/save')).data;
    expect(got.version).toBe(3);
    expect(got.data.sections).toEqual({ wallet: { v: 1, keys: { wallet: { cents: 70, owned: [] } } }, waypoints: { v: 1, keys: { waypoints: [[1, 2]] } } });
  });
});

describe('wallet gain cap', () => {
  const wallet = (cents) => section('wallet', { wallet: { cents, owned: [] } });

  it('clamps a gain over the bucket, reports it and logs an anomaly', async () => {
    const c = await signedIn();
    await put(c, 0, wallet(1000));
    const r = await put(c, 1, wallet(1000 + WALLET_GAIN.burst * 5));
    expect(r.status).toBe(200);
    expect(r.data.adjusted.wallet.keys.wallet.cents).toBe(1000 + WALLET_GAIN.burst);
    const got = (await c.call('GET', '/api/save')).data.data.sections.wallet;
    expect(got).toEqual({ v: 1, keys: { wallet: { cents: 1000 + WALLET_GAIN.burst, owned: [] } } });
    const log = await env.DB.prepare("SELECT kind, detail FROM anomalies WHERE kind = 'wallet_gain' ORDER BY id DESC").first();
    expect(JSON.parse(log.detail)).toMatchObject({ was: 1000, want: 1000 + WALLET_GAIN.burst * 5, kept: 1000 + WALLET_GAIN.burst });
    const more = await put(c, 2, wallet(1000 + WALLET_GAIN.burst + 50_000));
    expect(more.data.adjusted.wallet.keys.wallet.cents).toBeLessThan(1000 + WALLET_GAIN.burst + 50_000);
  });

  it('lets normal play and spending through untouched', async () => {
    const c = await signedIn();
    await put(c, 0, wallet(WALLET_MAX_CENTS - 10));
    expect((await put(c, 1, wallet(500))).data.adjusted).toBeUndefined();
    const r = await put(c, 2, wallet(500 + 20_000));
    expect(r.data.adjusted).toBeUndefined();
  });

  it('refills the bucket over time', () => {
    const prev = { v: 1, keys: { wallet: { cents: 0, owned: [] } }, gain: { at: 0, left: 0 } };
    const next = (cents) => ({ v: 1, keys: { wallet: { cents, owned: [] } } });
    expect(capWallet(prev, next(WALLET_GAIN.perMinute), 60_000).anomaly).toBeNull();
    expect(capWallet(prev, next(WALLET_GAIN.perMinute + 1), 60_000).section.keys.wallet.cents).toBe(WALLET_GAIN.perMinute);
    expect(capWallet(prev, next(WALLET_GAIN.burst), 3_600_000).section.gain.left).toBe(0);
    expect(capWallet(undefined, next(WALLET_MAX_CENTS), 5).section.gain).toEqual({ at: 5, left: WALLET_GAIN.burst });
  });
});
