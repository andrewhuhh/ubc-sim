import { describe, it, expect } from 'vitest';
import { client } from './helpers.js';
import { env } from 'cloudflare:test';
import { SAVE_KEY_MAX_BYTES } from '../../src/net/protocol.js';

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

    const blob = { v: 1, keys: { wallet: { cents: 1250, owned: ['rod'] }, stats: { sales: 3 }, fishstashed: 1 } };
    const put = await c.call('PUT', '/api/save', { body: blob, headers: { 'If-Match': '"0"' } });
    expect(put.status).toBe(200);
    expect(put.data.version).toBe(1);

    const got = await c.call('GET', '/api/save');
    expect(got.data.version).toBe(1);
    expect(got.data.data).toEqual({
      v: 2,
      sections: {
        notebook: { v: 1, keys: { stats: { sales: 3 } } },
        fishing: { v: 1, keys: { fishstashed: 1 } },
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
  it('never takes an economy from a PUT and drops local-only and unknown keys', async () => {
    const c = await signedIn();
    const items = Array.from({ length: 50 }, (_, u) => ({ k: 'catch', id: 'herring', kg: 0.2, u: u + 1, at: 1 }));
    const blob = {
      v: 1,
      keys: {
        wallet: { cents: 300000, owned: ['cap'] },
        backpack: { v: 1, next: 3, items: [...items, { k: 'bad' }, { k: 'catch', id: 'nope', u: 99 }] },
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
    const keys = { ...sections.wallet?.keys, ...sections.backpack?.keys, ...sections.notebook.keys };
    expect(keys.wallet).toBeUndefined();
    expect(keys.backpack).toBeUndefined();
    expect(r.data.adjusted.wallet.keys.wallet).toEqual({ cents: 0, owned: [] });
    expect(r.data.adjusted.backpack.keys.backpack.items).toEqual([]);
    const log = await env.DB.prepare("SELECT detail FROM anomalies WHERE kind = 'owned_put' ORDER BY id DESC").first();
    expect(JSON.parse(log.detail)).toEqual({ keys: ['wallet', 'backpack'] });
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
    await put(c, 0, { ...section('fishing', { fishstashed: 1, fishbook: { v: 1, total: 9, species: {} } }), ...section('shops', { shops: { v: 1, sat: {} } }) });
    const r = await put(c, 1, { ...section('casino', { chips: 1 }), ...section('held', { held: { u: 4 }, wallet: { cents: 5 } }) });
    expect(r.data.dropped.sort()).toEqual(['casino', 'wallet']);
    const { sections } = (await c.call('GET', '/api/save')).data.data;
    expect(sections.fishing.keys).toEqual({ fishstashed: 1 });
    expect(sections.shops).toBeUndefined();
    expect(sections.held).toEqual({ v: 1, keys: { held: { u: 4 } } });
    expect(sections.wallet).toBeUndefined();
  });

  it("keeps each device's last landed write through old clients and economy writes", async () => {
    const c = await signedIn();
    const named = (version, write) => c.call('PUT', '/api/save', { body: { v: 2, sections: section('held', { held: { u: version } }) }, headers: { 'If-Match': '"' + version + '"', 'Save-Write': write } });
    expect((await named(0, 'a:1')).status).toBe(200);
    expect((await named(1, 'b:1')).status).toBe(200);
    expect((await named(2, 'a:2')).status).toBe(200);
    for (let i = 3; i < 23; i++) expect((await named(i, 'b:x' + i)).status).toBe(200);
    expect((await put(c, 23, section('held', { held: { u: 1 } }))).status).toBe(200);
    expect((await named(24, 'bad id!')).status).toBe(200);
    expect((await c.call('POST', '/api/econ', { body: { cid: 'abc', acts: [{ n: 1, t: 'earn', src: 'cairn', c: 100 }] } })).status).toBe(200);
    const got = (await c.call('GET', '/api/save')).data;
    expect(got.version).toBe(26);
    expect(got.writes).toEqual({ a: ['2', 3], b: ['x22', 23] });
    expect(got.writesFloor).toBe(0);
    expect(got.data.writes).toBeUndefined();
    expect((await named(3, 'a:9')).data).toEqual({ error: 'version_conflict', version: 26 });
    expect((await c.call('GET', '/api/save')).data.writes.a).toEqual(['2', 3]);
  });

  it('retires acknowledged writers when a write lands, and drops the oldest only past 512 unacknowledged', async () => {
    const c = await signedIn();
    const named = (version, headers) => c.call('PUT', '/api/save', { body: { v: 2, sections: section('held', { held: { u: version } }) }, headers: { 'If-Match': '"' + version + '"', ...headers } });
    for (let i = 0; i < 514; i++) expect((await named(i, { 'Save-Write': 'd' + i + ':w' })).status).toBe(200);
    let got = (await c.call('GET', '/api/save')).data;
    expect(Object.keys(got.writes)).toHaveLength(512);
    expect(got.writes.d0 ?? got.writes.d1).toBeUndefined();
    expect(got.writes.d2).toEqual(['w', 3]);
    expect(got.writesFloor).toBe(2);
    expect((await named(514, { 'Save-Write': 'd2:x', 'Save-Ack': 'd2,d3,d4' })).status).toBe(200);
    expect((await named(3, { 'Save-Write': 'd9:x', 'Save-Ack': 'd5' })).status).toBe(412);
    got = (await c.call('GET', '/api/save')).data;
    expect(got.writes.d2).toEqual(['x', 515]);
    expect(got.writes.d3 ?? got.writes.d4).toBeUndefined();
    expect(got.writes.d5).toEqual(['w', 6]);
    expect(Object.keys(got.writes)).toHaveLength(510);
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
