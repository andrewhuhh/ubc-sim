import { env } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import { client, established } from './helpers.js';
import { FUNNEL } from '../../src/net/protocol.js';

const ORIGIN = 'https://ubcsim.test';
const ADMIN = { Authorization: 'Bearer test-admin-key-0123456789' };
const DAY = 864e5;
const inbound = (id) => env.DB.prepare('SELECT * FROM inbound WHERE account_id = ?').bind(id).first();
const keys = async (id) => (await env.DB.prepare('SELECT key, s FROM milestones WHERE account_id = ? ORDER BY key').bind(id).all()).results;
const days = async (id) => (await env.DB.prepare('SELECT day FROM seen WHERE account_id = ? ORDER BY day').bind(id).all()).results.map((r) => r.day);
const age = (id, ms) => env.DB.batch([
  env.DB.prepare('UPDATE accounts SET created_at = created_at - ? WHERE id = ?').bind(ms, id),
  env.DB.prepare('UPDATE inbound SET created_at = created_at - ? WHERE account_id = ?').bind(ms, id),
]);

async function guest(body, headers = {}) {
  const c = client(ORIGIN);
  const r = await c.call('POST', '/api/session', { body, headers });
  c.id = r.data.account.id;
  c.device = r.data.device;
  return c;
}

describe('inbound funnel', () => {
  it('keeps a new account\'s cleaned arrival and nothing from a returning one', async () => {
    const c = await guest({ ref: 'reddit.com', src: 'tiktok', med: 'video', camp: 'dec_launch', link: 'invite', app: 'tiktok', dev: 'phone', extra: 'x' });
    expect(await inbound(c.id)).toMatchObject({ ref: 'reddit.com', utm_source: 'tiktok', utm_medium: 'video', utm_campaign: 'dec_launch', link: 'invite', app: 'tiktok', dev: 'phone', prior: null, quit: null });
    expect(Object.keys(await inbound(c.id))).not.toContain('ip_hash');
    await c.call('POST', '/api/session', { body: { ref: 'google.com' } });
    expect((await inbound(c.id)).ref).toBe('reddit.com');
    const bad = await guest({ ref: 'https://evil.com/path?q=1', src: 'a b<c>', link: 'party', dev: 'fridge' });
    expect(await inbound(bad.id)).toMatchObject({ ref: null, utm_source: null, link: null, dev: null });
    const none = await guest(undefined);
    expect(await inbound(none.id)).toMatchObject({ ref: null, dev: null });
  });

  it('marks the days after sign-up a session starts on, up to FUNNEL.days', async () => {
    const c = await guest({});
    await c.call('POST', '/api/session');
    expect(await days(c.id)).toEqual([]);
    await age(c.id, DAY + 1000);
    await c.call('POST', '/api/session');
    await age(c.id, 6 * DAY);
    await c.call('POST', '/api/session');
    await c.call('POST', '/api/session');
    await age(c.id, 30 * DAY);
    await c.call('POST', '/api/session');
    expect(await days(c.id)).toEqual([1, 7]);
  });

  it('ties a new guest on the same device to the earlier account and counts it as that account\'s return', async () => {
    const a = await guest({});
    await age(a.id, 2 * DAY);
    await a.call('POST', '/api/auth/logout');
    const b = client(ORIGIN);
    const r = await b.call('POST', '/api/session', { body: {}, headers: { 'X-Device': a.device } });
    expect(r.data.account.id).not.toBe(a.id);
    expect((await inbound(r.data.account.id)).prior).toBe(a.id);
    expect(await days(a.id)).toEqual([2]);
    const other = await guest({}, { 'X-Device': 'another-device-0123456789' });
    expect((await inbound(other.id)).prior).toBe(null);
  });

  it('stores each milestone once, dated by the server, and the first session\'s quit point', async () => {
    const c = await guest({});
    const t = Date.now();
    let r = await c.call('POST', '/api/funnel', { body: { s: 1, ms: [['loaded', 5000], ['play', 999999999], ['act:fishing', 0], ['act:nonsense', 0], ['friend', 0], ['bogus', 0]], quit: ['onboard2', 0], info: { tier: 'low', peers: 3, near: true } } });
    expect(r.status).toBe(200);
    expect(await keys(c.id)).toEqual([{ key: 'act:fishing', s: 1 }, { key: 'loaded', s: 1 }, { key: 'play', s: 1 }]);
    const row = await inbound(c.id);
    expect(row).toMatchObject({ quit: 'onboard2', tier: 'low', peers: 3, near_on: 1 });
    const loaded = await env.DB.prepare("SELECT at FROM milestones WHERE account_id = ? AND key = 'loaded'").bind(c.id).first('at');
    expect(loaded).toBeLessThanOrEqual(t);
    expect((await env.DB.prepare("SELECT at FROM milestones WHERE account_id = ? AND key = 'play'").bind(c.id).first('at'))).toBeGreaterThanOrEqual(row.created_at);
    r = await c.call('POST', '/api/funnel', { body: { s: 2, ms: [['loaded', 0], ['m5', 0]], quit: ['play', 0], info: { tier: 'high', peers: 1 } } });
    expect(await keys(c.id)).toEqual([{ key: 'act:fishing', s: 1 }, { key: 'loaded', s: 1 }, { key: 'm5', s: 2 }, { key: 'play', s: 1 }]);
    expect(await inbound(c.id)).toMatchObject({ quit: 'onboard2', tier: 'low', peers: 3 });
    await age(c.id, FUNNEL.window + 2 * 3600e3);
    r = await c.call('POST', '/api/funnel', { body: { s: 2, ms: [['m15', 0]] } });
    expect(r.data).toEqual({ closed: true });
    expect((await client(ORIGIN).call('POST', '/api/funnel', { body: { s: 1, ms: [] } })).status).toBe(401);
  });

  it('marks a first friend for both new accounts from the server', async () => {
    const a = await guest({}), b = await guest({});
    await Promise.all([established(a.id), established(b.id)]);
    await a.call('PUT', '/api/profile', { body: { name: 'Fen' } });
    await b.call('PUT', '/api/profile', { body: { name: 'Gus' } });
    const codeOf = async (c) => (await c.call('GET', '/api/friends')).data.code;
    await a.call('POST', '/api/friends', { body: { action: 'add', code: await codeOf(b) } });
    await b.call('POST', '/api/friends', { body: { action: 'accept', code: await codeOf(a) } });
    expect(await keys(a.id)).toEqual([{ key: 'friend', s: 0 }]);
    expect(await keys(b.id)).toEqual([{ key: 'friend', s: 0 }]);
  });

  it('reports cohorts, the milestone curve, quits and returns to the admin key only', async () => {
    expect((await client(ORIGIN).call('GET', '/api/admin/funnel')).status).toBe(404);
    const tag = 'cohort' + Date.now();
    const a = await guest({ src: tag, dev: 'desktop' }), b = await guest({ src: tag, dev: 'phone' });
    await a.call('POST', '/api/funnel', { body: { s: 1, ms: [['loaded', 0], ['play', 0], ['m5', 0]], quit: ['play', 0] } });
    await b.call('POST', '/api/funnel', { body: { s: 1, ms: [['loaded', 0]], quit: ['title', 0] } });
    await age(a.id, 2 * DAY);
    await age(b.id, 2 * DAY);
    await a.call('POST', '/api/session');
    const r = await client(ORIGIN).call('GET', '/api/admin/funnel?days=7', { headers: ADMIN });
    expect(r.status).toBe(200);
    const row = r.data.cohorts.find((x) => x.k === 'utm:' + tag);
    expect(row).toMatchObject({ n: 2, loaded: 2, play: 1, m5: 1, e1: 2, d1: 0, back: 1 });
    expect(r.data.curve.map((x) => x.key).indexOf('loaded')).toBeLessThan(r.data.curve.map((x) => x.key).indexOf('play'));
    expect(r.data.quits.find((q) => q.quit === 'title').n).toBeGreaterThanOrEqual(1);
    expect(r.data.totals.n).toBeGreaterThanOrEqual(2);
    expect((await client(ORIGIN).call('GET', '/api/admin/funnel?by=nope', { headers: ADMIN })).status).toBe(400);
  });
  it('splits m15 accounts by a Courier job taken on day 0 for the quest D1/D7 comparison', async () => {
    const [q, n, low] = [await guest({}), await guest({}), await guest({})];
    for (const c of [q, n]) await c.call('POST', '/api/funnel', { body: { s: 1, ms: [['m15', 0]] } });
    for (const c of [q, n, low]) await age(c.id, 9 * DAY);
    const row = await env.DB.prepare('SELECT created_at FROM inbound WHERE account_id = ?').bind(q.id).first();
    await env.DB.prepare("INSERT INTO deliveries (account_id, job, tier, from_id, to_id, dist, took_at, state, day) VALUES (?, '1.near.0', 'near', 'loafe', 'orchard', 600, ?, 'done', '2026-11-28')").bind(q.id, row.created_at + 3600e3).run();
    await env.DB.prepare('INSERT INTO seen (account_id, day) VALUES (?, 1), (?, 7)').bind(q.id, q.id).run();
    const before = (await client(ORIGIN).call('GET', '/api/admin/funnel?days=30&by=quest', { headers: ADMIN })).data.cohorts;
    const k = (name) => before.find((x) => x.k === name);
    expect(k('m15, Courier on day 0').d7).toBeGreaterThanOrEqual(1);
    expect(k('m15, Courier on day 0').e7).toBeGreaterThanOrEqual(1);
    expect(k('m15, no Courier on day 0').e7).toBeGreaterThanOrEqual(1);
    expect(k('below m15').n).toBeGreaterThanOrEqual(1);
  });

  it('keeps no inbound row for crawlers, headless browsers and scripts', async () => {
    const ua = (v) => ({ 'User-Agent': v });
    const bots = await Promise.all(['Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X) Chrome/158.0 Mobile Safari/537.36 (compatible; Googlebot/2.1)', 'curl/8.5.0', 'Lightpanda/1.0', 'Mozilla/5.0 HeadlessChrome/158.0'].map((v) => guest({ dev: 'phone' }, ua(v))));
    for (const b of bots) expect(await inbound(b.id)).toBeNull();
    const human = await guest({ dev: 'phone' }, ua('Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.6.1 Mobile/15E148 Safari/604.1'));
    expect(await inbound(human.id)).toMatchObject({ dev: 'phone' });
  });

  it('keeps a load failure from any page session until the account loads, and no quit replaces it', async () => {
    const c = await guest({ dev: 'phone', app: 'instagram' });
    await c.call('POST', '/api/funnel', { body: { s: 1, ms: [], quit: ['name', 0] } });
    expect(await inbound(c.id)).toMatchObject({ quit: 'name', fail: null });
    await c.call('POST', '/api/funnel', { body: { s: 2, ms: [], fail: ['crash', 'prepare data<script>'] } });
    expect(await inbound(c.id)).toMatchObject({ quit: 'crash', fail: 'prepare datascript' });
    await c.call('POST', '/api/funnel', { body: { s: 1, ms: [], quit: ['loader', 0], fail: ['bogus', 'x'] } });
    await c.call('POST', '/api/funnel', { body: { s: 2, ms: [], fail: ['error', 'later'] } });
    expect(await inbound(c.id)).toMatchObject({ quit: 'crash', fail: 'prepare datascript' });
    const d = await guest({ dev: 'phone' });
    await d.call('POST', '/api/funnel', { body: { s: 1, ms: [['loaded', 0]] } });
    await d.call('POST', '/api/funnel', { body: { s: 1, ms: [], fail: ['gl-lost', 'play'] } });
    expect(await inbound(d.id)).toMatchObject({ quit: null, fail: null });
    const r = await client(ORIGIN).call('GET', '/api/admin/funnel?days=1', { headers: ADMIN });
    expect(r.data.fails).toContainEqual({ quit: 'crash', k: 'instagram', fail: 'prepare datascript', n: expect.any(Number) });
  });
});
