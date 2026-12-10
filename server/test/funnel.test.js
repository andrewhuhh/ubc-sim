import { env } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import { client, established } from './helpers.js';
import { FUNNEL } from '../../src/net/protocol.js';
import { recordVisit, cleanArrival, serverMilestone, osOf, digestDay, DAY_OFFSET } from '../funnel.js';
import { markPlay, playSpent, STANDING } from '../standing.js';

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

  it('never takes a server-raised step from a client, and keeps the onboarding path once', async () => {
    const c = await guest({});
    await c.call('POST', '/api/funnel', { body: { s: 1, ms: [['play', 0], ...FUNNEL.server.map((k) => [k, 0])], info: { path: 'quick' } } });
    expect(await keys(c.id)).toEqual([{ key: 'play', s: 1 }]);
    expect((await inbound(c.id)).onboard).toBe('quick');
    await c.call('POST', '/api/funnel', { body: { s: 1, ms: [], info: { path: 'custom' } } });
    expect((await inbound(c.id)).onboard).toBe('quick');
    const d = await guest({});
    await d.call('POST', '/api/funnel', { body: { s: 1, ms: [], info: { path: 'speedrun', tier: 'low' } } });
    expect(await inbound(d.id)).toMatchObject({ onboard: null, tier: 'low' });
  });

  it('keeps the inviter of an invite arrival on the server and reports counts, never the account', async () => {
    const tag = 'inv' + Date.now();
    const host = await guest({}), solo = await guest({ src: tag, link: 'invite' }), room = await guest({ src: tag, link: 'room' });
    const make = async (arrival, inviter) => {
      const id = crypto.randomUUID();
      await env.DB.prepare('INSERT INTO accounts (id, created_at, updated_at) VALUES (?, ?, ?)').bind(id, Date.now(), Date.now()).run();
      await recordVisit(env, { accountId: id, created: true, arrival: cleanArrival(arrival), inviter });
      return id;
    };
    const a = await make({ src: tag, link: 'invite' }, host.id), b = await make({ src: tag, link: 'invite' }, host.id);
    const plain = await make({ src: tag }, host.id);
    expect((await inbound(a)).inviter).toBe(host.id);
    expect((await inbound(plain)).inviter).toBe(null);
    expect((await inbound(solo.id)).inviter).toBe(null);
    await solo.call('POST', '/api/funnel', { body: { s: 1, ms: [['play', 0]], info: { path: 'custom' } } });
    await serverMilestone(env, [a, b], 'party');
    await serverMilestone(env, [a], 'voice');
    await serverMilestone(env, [a], 'guest');
    await serverMilestone(env, [b], 'host');
    const get = (q) => client(ORIGIN).call('GET', '/api/admin/funnel?days=7' + q, { headers: ADMIN });
    const mine = (x) => x.k === tag + ' / - / -';
    const r = await get('&by=utm');
    expect(r.data.cohorts.find(mine)).toMatchObject({ n: 5, invite: 3, room: 1, invited: 2, party: 2, voice: 1, host: 1, guest: 1, quick: 0, custom: 1 });
    expect(r.data.totals.inviters).toBeGreaterThanOrEqual(1);
    expect(JSON.stringify(r.data)).not.toContain(host.id);
    expect(r.data.curve.map((x) => x.key)).toEqual(expect.arrayContaining(['voice', 'host', 'guest']));
    const by = (await get('&by=link')).data.cohorts;
    expect(by.find((x) => x.k === 'invite, inviter known').n).toBeGreaterThanOrEqual(2);
    expect(by.find((x) => x.k === 'room, inviter unknown').n).toBeGreaterThanOrEqual(1);
    expect((await get('&by=onboard')).data.cohorts.find((x) => x.k === 'custom').n).toBeGreaterThanOrEqual(1);
    await env.DB.prepare("UPDATE inbound SET sus = 'driver' WHERE account_id IN (?, ?)").bind(a, b).run();
    expect((await get('&by=utm')).data.cohorts.find(mine)).toMatchObject({ n: 3, invited: 0, party: 0, voice: 0 });
    expect((await get('&by=utm&bots=only')).data.cohorts.find(mine)).toMatchObject({ n: 2, invited: 2, party: 2 });
  });

  it('keeps a coarse operating system from the session request and never the user agent', async () => {
    const ua = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1';
    const c = await guest({ dev: 'phone' }, { 'User-Agent': ua });
    const row = await inbound(c.id);
    expect(row.os).toBe('ios');
    expect(JSON.stringify(row)).not.toContain('Mozilla');
    expect([osOf('Mozilla/5.0 (Linux; Android 16; Pixel 10) Chrome/158 Mobile Safari/537.36'), osOf('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/158'), osOf('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15'),
      osOf('Mozilla/5.0 (X11; CrOS x86_64 16000.0.0) Chrome/158'), osOf('Mozilla/5.0 (X11; Linux x86_64) Firefox/150'), osOf(''), osOf(null)]).toEqual(['android', 'windows', 'mac', 'chromeos', 'linux', 'other', 'other']);
    const r = await client(ORIGIN).call('GET', '/api/admin/funnel?days=7&by=devos', { headers: ADMIN });
    expect(r.data.cohorts.find((x) => x.k === 'phone ios').n).toBeGreaterThanOrEqual(1);
  });

  it('counts visits and minutes in play per account and day from the server, and returns that need play', async () => {
    const tag = 'days' + Date.now();
    const a = await guest({ src: tag }), b = await guest({ src: tag }), idle = await guest({ src: tag });
    const rows = async (id) => (await env.DB.prepare('SELECT day, visits, ms FROM play_days WHERE account_id = ? ORDER BY day').bind(id).all()).results;
    const noon = 3 * DAY + (((await inbound(a.id)).created_at + DAY_OFFSET) % DAY) - DAY / 2;
    await age(a.id, noon);
    await age(b.id, noon);
    await age(idle.id, noon);
    const t0 = (await inbound(a.id)).created_at + 60e3, d0 = digestDay(t0);
    await markPlay(env, [a.id, b.id], true, t0);
    await markPlay(env, [a.id], true, t0 + 60e3);
    await markPlay(env, [a.id, b.id], false, t0 + STANDING.beatMs, new Map([[a.id, STANDING.beatMs], [b.id, 90e3]]));
    await markPlay(env, [a.id], false, t0 + 7 * 60e3, new Map([[a.id, 2 * 60e3]]));
    expect(await rows(a.id)).toEqual([{ day: d0, visits: 1, ms: 7 * 60e3 }]);
    await markPlay(env, [a.id], true, t0 + 7 * 60e3 + STANDING.returnMs);
    expect(await rows(a.id)).toEqual([{ day: d0, visits: 2, ms: 7 * 60e3 }]);
    await markPlay(env, [a.id], true, t0 + DAY);
    await markPlay(env, [a.id], false, t0 + DAY + 60e3, new Map([[a.id, 60e3]]));
    expect(await rows(a.id)).toEqual([{ day: d0, visits: 2, ms: 7 * 60e3 }, { day: d0 + 1, visits: 1, ms: 60e3 }]);
    await idle.call('POST', '/api/session');
    const row = (await client(ORIGIN).call('GET', '/api/admin/funnel?days=7&by=utm', { headers: ADMIN })).data.cohorts.find((x) => x.k === tag + ' / - / -');
    expect(row).toMatchObject({ n: 3, e1: 3, played: 2, n0: 2, visits0: 3, min0: 4.3, pd1: 1, pback: 1, pd7: 0, back: 1 });
    expect([playSpent(1, t0), playSpent(0, t0), playSpent(t0 - 60e3, t0), playSpent(t0 - 3600e3, t0), playSpent(t0 + 5, t0)]).toEqual([0, 0, 60e3, 2 * STANDING.beatMs, 0]);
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

describe('funnel hygiene', () => {
  const funnel = async (q = '') => (await client(ORIGIN).call('GET', '/api/admin/funnel?days=1&by=utm' + q, { headers: ADMIN })).data;
  const digest = async () => (await client(ORIGIN).call('GET', '/api/admin/digest?days=1', { headers: ADMIN })).data;
  const cold = async (body = { dev: 'desktop' }, cf = { httpProtocol: 'HTTP/2' }) => {
    const c = client(ORIGIN);
    const r = await c.call('POST', '/api/session', { body, cf });
    c.id = r.data.account.id;
    return c;
  };
  const token = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => (b % 36).toString(36)).join('');

  it('marks a direct desktop arrival on a new device over HTTP/2 as cold, and nothing else', async () => {
    expect((await inbound((await cold()).id)).sus).toBe('cold');
    expect((await inbound((await cold({ dev: 'desktop' }, { httpProtocol: 'HTTP/1.1' })).id)).sus).toBe('cold');
    expect((await inbound((await cold({ dev: 'desktop' }, { httpProtocol: 'HTTP/3' })).id)).sus).toBeNull();
    expect((await inbound((await cold({ dev: 'desktop' }, {})).id)).sus).toBeNull();
    for (const body of [{ dev: 'phone' }, { dev: 'desktop', ref: 'reddit.com' }, { dev: 'desktop', src: 'ig' }, { dev: 'desktop', link: 'invite' }, { dev: 'desktop', app: 'instagram' }, {}]) {
      expect((await inbound((await cold(body)).id)).sus).toBeNull();
    }
    const first = await guest({ dev: 'desktop' });
    await first.call('POST', '/api/auth/logout');
    const again = client(ORIGIN);
    const r = await again.call('POST', '/api/session', { body: { dev: 'desktop' }, headers: { 'X-Device': first.device }, cf: { httpProtocol: 'HTTP/2' } });
    expect(await inbound(r.data.account.id)).toMatchObject({ prior: first.id, sus: null });
    expect((await inbound((await cold({ dev: 'phone', ref: 'reddit.com', auto: true }, { httpProtocol: 'HTTP/3' })).id)).sus).toBe('driver');
    expect((await inbound((await cold({ dev: 'phone', auto: 'yes' })).id)).sus).toBeNull();
  });

  it('never refuses a suspected arrival', async () => {
    const c = client(ORIGIN);
    const r = await c.call('POST', '/api/session', { body: { dev: 'desktop', auto: true }, cf: { httpProtocol: 'HTTP/2' } });
    expect(r.status).toBe(201);
    expect((await c.call('POST', '/api/funnel', { body: { s: 1, ms: [['loaded', 0]] } })).data).toMatchObject({ ok: true, stored: 1 });
    expect((await c.call('PUT', '/api/profile', { body: { name: 'Suspect' + Math.floor(Math.random() * 1e6) } })).status).toBe(200);
  });

  it('counts a cold arrival as suspected only while it never loads and is silent or quits the name step fast', async () => {
    const tag = 'sus' + Date.now();
    const body = { dev: 'desktop' }, quit = (c, state) => c.call('POST', '/api/funnel', { body: { s: 1, ms: [], quit: [state, 0] } });
    const [silent, fast, slow, loaded, other, real] = [await cold(), await cold(), await cold(), await cold(), await cold(), await cold(body, { httpProtocol: 'HTTP/3' })];
    const ids = [silent, fast, slow, loaded, other, real].map((c) => c.id);
    await env.DB.prepare("UPDATE inbound SET utm_source = ? WHERE account_id IN ('" + ids.join("', '") + "')").bind(tag).run();
    await quit(fast, 'name');
    await quit(real, 'name');
    await env.DB.prepare('UPDATE inbound SET created_at = created_at - 60000 WHERE account_id = ?').bind(slow.id).run();
    await quit(slow, 'name');
    await loaded.call('POST', '/api/funnel', { body: { s: 1, ms: [['loaded', 0]] } });
    await quit(other, 'loader');
    const n = (r) => r.cohorts.filter((x) => x.k.startsWith(tag)).reduce((s, x) => s + x.n, 0);
    const before = await funnel('&bots=all');
    const def = await funnel(), only = await funnel('&bots=only');
    expect(def.bots).toBe('exclude');
    expect(n(def)).toBe(4);
    expect(n(only)).toBe(2);
    expect(n(before)).toBe(6);
    expect(def.suspected.n).toBe(only.totals.n);
    expect(def.suspected.cold).toBeGreaterThanOrEqual(2);
    expect(def.totals.n + def.suspected.n).toBe(before.totals.n);
    expect(def.byDev.reduce((s, x) => s + x.n, 0)).toBe(def.totals.n);
    expect(def.quits.reduce((s, x) => s + x.n, 0)).toBe(def.totals.n);
    expect((await client(ORIGIN).call('GET', '/api/admin/funnel?bots=nope', { headers: ADMIN })).status).toBe(400);
    expect((await client(ORIGIN).call('GET', '/api/admin/funnel?bots=toString', { headers: ADMIN })).status).toBe(400);
    const d = await digest();
    expect(d.arrivals.suspected).toBe(def.suspected.n);
    expect(d.arrivals.device.reduce((s, x) => s + x.n, 0)).toBe(d.daily.at(-1).new);
    await silent.call('POST', '/api/funnel', { body: { s: 2, ms: [['loaded', 0]] } });
    expect(n(await funnel())).toBe(5);
    const driver = await cold({ dev: 'desktop', src: tag, auto: true });
    await driver.call('POST', '/api/funnel', { body: { s: 1, ms: [['loaded', 0], ['play', 0]] } });
    expect(n(await funnel())).toBe(5);
    expect((await funnel()).suspected.driver).toBeGreaterThanOrEqual(1);
  });

  it('continues an in-app arrival in the browser its link opened, once and within FUNNEL.handoffMs', async () => {
    const tag = 'ho' + Date.now(), out = token();
    const app = await guest({ src: tag, ref: 'l.instagram.com', app: 'instagram', dev: 'phone', out });
    expect(await inbound(app.id)).toMatchObject({ ho: out, handed_at: null, origin: null, via: null });
    await app.call('POST', '/api/funnel', { body: { s: 1, ms: [], quit: ['inapp', 0] } });
    const before = await funnel();
    await app.call('POST', '/api/session', { body: { ho: out } });
    expect((await inbound(app.id)).handed_at).toBeNull();
    const safari = await guest({ src: tag, dev: 'phone', ho: out });
    expect(await inbound(app.id)).toMatchObject({ ho: null, quit: 'inapp' });
    expect((await inbound(app.id)).handed_at).toBeGreaterThan(0);
    expect(await inbound(safari.id)).toMatchObject({ origin: app.id, via: 'instagram', ref: 'l.instagram.com', app: null, ho: null, sus: null });
    const again = await guest({ src: tag, dev: 'phone', ho: out });
    expect(await inbound(again.id)).toMatchObject({ origin: null, via: null });
    const after = await funnel();
    expect(after.cohorts.find((x) => x.k.startsWith(tag)).n).toBe(2);
    expect(after.handoff.reopened).toBe(before.handoff.reopened + 1);
    expect(after.handoff.continued).toBe(before.handoff.continued + 1);
    expect(after.handoff.left).toBe(before.handoff.left - 1);
    const source = (await client(ORIGIN).call('GET', '/api/admin/funnel?days=1&by=source', { headers: ADMIN })).data;
    expect(source.cohorts.some((x) => x.k === 'utm:' + tag)).toBe(true);
    const bare = await guest({ dev: 'phone', app: 'tiktok', out: token() }), on = await guest({ dev: 'phone', ho: (await inbound(bare.id)).ho });
    expect(await inbound(on.id)).toMatchObject({ via: 'tiktok', origin: bare.id });
    expect((await env.DB.prepare(`SELECT ${(await import('../funnel.js')).GROUPS.source} k FROM inbound i WHERE account_id = ?`).bind(on.id).first()).k).toBe('app:tiktok');
  });

  it('takes a hand-off from a browser that already has an account, and drops a late or malformed token', async () => {
    const known = await guest({ dev: 'phone' });
    const a = await guest({ app: 'facebook', dev: 'phone', out: token() });
    await known.call('POST', '/api/session', { body: { ho: (await inbound(a.id)).ho } });
    expect(await inbound(a.id)).toMatchObject({ ho: null });
    expect((await inbound(a.id)).handed_at).toBeGreaterThan(0);
    expect((await inbound(known.id)).origin).toBeNull();
    const late = await guest({ app: 'instagram', dev: 'phone', out: token() });
    const t = (await inbound(late.id)).ho;
    await env.DB.prepare('UPDATE inbound SET created_at = created_at - ? WHERE account_id = ?').bind(FUNNEL.handoffMs + 1000, late.id).run();
    expect((await inbound((await guest({ dev: 'phone', ho: t })).id)).origin).toBeNull();
    expect((await inbound(late.id)).handed_at).toBeNull();
    expect((await inbound((await guest({ dev: 'desktop', out: token() })).id)).ho).toBeNull();
    expect((await inbound((await guest({ app: 'instagram', dev: 'phone', out: 'DROP TABLE inbound' })).id)).ho).toBeNull();
    expect((await inbound((await guest({ dev: 'phone', ho: 'short' })).id)).origin).toBeNull();
  });
  it('keeps every failure as a load_fails row, for a returning account too, without the agent or an address, capped a day', async () => {
    const fails = async (id) => (await env.DB.prepare('SELECT * FROM load_fails WHERE account_id = ? ORDER BY id').bind(id).all()).results;
    const c = await guest({ dev: 'phone' }, { 'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) Safari/604.1' });
    const ua = { 'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) Safari/604.1' };
    await c.call('POST', '/api/funnel', { headers: ua, body: { s: 1, ms: [], fail: ['crash', 'lean link d39/68 393x852@3'], f: { sha: 'abcdef0123456789', phase: 'load', dev: 'phone', app: 'instagram' } } });
    expect(await fails(c.id)).toMatchObject([{ kind: 'crash', phase: 'load', sha: 'abcdef012345', dev: 'phone', os: 'ios', app: 'instagram', ret: 0, detail: 'lean link d39/68 393x852@3' }]);
    await age(c.id, 3 * DAY);
    await env.DB.prepare('UPDATE accounts SET played_at = ? WHERE id = ?').bind(Date.now() - DAY, c.id).run();
    const r = await c.call('POST', '/api/funnel', { headers: ua, body: { s: 1, ms: [], fail: ['crash', 'play 340s 393x852@3'], f: { sha: 'nope', phase: 'elsewhere', dev: 'fridge', app: 'x' } } });
    expect(r.data).toEqual({ closed: true });
    const rows = await fails(c.id);
    expect(rows[1]).toMatchObject({ kind: 'crash', phase: 'load', sha: null, dev: null, app: null, ret: 1, detail: 'play 340s 393x852@3' });
    expect(Object.keys(rows[0]).sort()).toEqual(['account_id', 'app', 'at', 'detail', 'dev', 'id', 'kind', 'os', 'phase', 'ret', 'sha']);
    await c.call('POST', '/api/funnel', { headers: ua, body: { s: 1, ms: [], fail: ['bogus', 'x'], f: { phase: 'play' } } });
    for (let i = 0; i < FUNNEL.failsDay + 3; i++) await c.call('POST', '/api/funnel', { headers: ua, body: { s: 1, ms: [], fail: ['gl-lost', 'play'], f: { phase: 'play' } } });
    expect(await fails(c.id)).toHaveLength(FUNNEL.failsDay);
    await env.DB.prepare('UPDATE load_fails SET at = at - ? WHERE account_id = ?').bind(2 * DAY, c.id).run();
    await c.call('POST', '/api/funnel', { headers: ua, body: { s: 1, ms: [], fail: ['gl-lost', 'play'], f: { phase: 'play' } } });
    expect((await fails(c.id)).at(-1)).toMatchObject({ kind: 'gl-lost', phase: 'play' });
  });
});
