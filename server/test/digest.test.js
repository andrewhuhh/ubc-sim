import { env, runInDurableObject } from 'cloudflare:test';
import { describe, it, expect, vi, afterEach } from 'vitest';
import worker from '../index.js';
import { client } from './helpers.js';
import { SESSION_COOKIE, RT, FUNNEL, HOME_ROOM, regionName, unitRoom } from '../../src/net/protocol.js';
import { digest, digestEmbed, postDigest, DIGEST } from '../digest.js';
import { digestDay, DAY_OFFSET } from '../funnel.js';

const ORIGIN = 'https://ubcsim.test';
const ADMIN = { Authorization: 'Bearer test-admin-key-0123456789' };
const HOOK = 'https://discord.test/api/webhooks/9/digest';
const DAY = 864e5, HOUR = 3600e3, MINUTE = 60e3;
const until = async (fn, ms = 3000) => {
  for (let waited = 0; ; waited += 10) {
    const v = await fn();
    if (v) return v;
    if (waited >= ms) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 10));
  }
};
const region = (room) => env.REGION.get(env.REGION.idFromName(regionName(room)));
const startOf = (day) => day * DAY - DAY_OFFSET;
const inbound = (id) => env.DB.prepare('SELECT * FROM inbound WHERE account_id = ?').bind(id).first();

async function guest(body = {}) {
  const c = client(ORIGIN);
  const r = await c.call('POST', '/api/session', { body });
  c.id = r.data.account.id;
  return c;
}

async function player(room, name) {
  const c = await guest({});
  const ws = (await worker.fetch(new Request(ORIGIN + RT.path + '?room=' + encodeURIComponent(room), { headers: { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + c.jar.token } }), env)).webSocket;
  const p = { ws, c, text: [] };
  ws.accept();
  ws.addEventListener('message', (e) => { if (typeof e.data === 'string') p.text.push(JSON.parse(e.data)); });
  await until(() => p.text.find((m) => m[0] === 'w'));
  ws.send(JSON.stringify([0, ['h', 'id-' + name, name, { top: 'tee' }, [0, 0, 1, 0, 0, 0, 0, 0], 0, null]]));
  return p;
}

afterEach(() => vi.restoreAllMocks());

describe('identity question', () => {
  it('keeps the first answer from the enum on the inbound row', async () => {
    const c = await guest({});
    expect((await client(ORIGIN).call('POST', '/api/funnel/who', { body: { who: 'student' } })).status).toBe(401);
    expect((await c.call('POST', '/api/funnel/who', { body: { who: 'professor' } })).status).toBe(400);
    expect((await inbound(c.id)).who).toBeNull();
    const r = await c.call('POST', '/api/funnel/who', { body: { who: 'alum' } });
    expect(r.data).toMatchObject({ ok: true, stored: true });
    expect((await c.call('POST', '/api/funnel/who', { body: { who: 'visiting' } })).data.stored).toBe(false);
    expect((await inbound(c.id)).who).toBe('alum');
    const s = await guest({});
    await s.call('POST', '/api/funnel/who', { body: { who: 'skip' } });
    expect((await inbound(s.id)).who).toBe('skip');
    expect(FUNNEL.who).toEqual(['student', 'alum', 'incoming', 'visiting', 'skip']);
  });

  it('breaks the funnel down by answer', async () => {
    const a = await guest({}), b = await guest({});
    await a.call('POST', '/api/funnel/who', { body: { who: 'incoming' } });
    const r = await client(ORIGIN).call('GET', '/api/admin/funnel?days=1&by=who', { headers: ADMIN });
    expect(r.status).toBe(200);
    expect(r.data.cohorts.find((x) => x.k === 'incoming').n).toBeGreaterThanOrEqual(1);
    expect(r.data.cohorts.find((x) => x.k === '(not asked)').n).toBeGreaterThanOrEqual(1);
    expect(b.id).toBeTruthy();
  });
});

describe('daily players', () => {
  it('marks each day an account starts a session on, and whether it was made before that day', async () => {
    const c = await guest({});
    const day = digestDay(Date.now());
    const row = () => env.DB.prepare('SELECT back FROM active WHERE day = ? AND account_id = ?').bind(day, c.id).first();
    expect((await row()).back).toBe(0);
    await env.DB.batch([
      env.DB.prepare('UPDATE accounts SET created_at = created_at - ? WHERE id = ?').bind(2 * DAY, c.id),
      env.DB.prepare('DELETE FROM active WHERE account_id = ?').bind(c.id),
    ]);
    await c.call('POST', '/api/session');
    await c.call('POST', '/api/session');
    expect((await row()).back).toBe(1);
    expect((await env.DB.prepare('SELECT count(*) n FROM active WHERE account_id = ?').bind(c.id).first()).n).toBe(1);
  });
});

describe('room concurrency', () => {
  it('samples players online each minute and counts visits, visits with another player in sight and parties', async () => {
    const room = 'conc-' + crypto.randomUUID().slice(0, 8);
    const a = await player(room, 'Ava'), b = await player(room, 'Ben');
    await until(() => runInDurableObject(region(room), (r) => [...r.conns.values()].filter((o) => o.hello && o.saw).length === 2));
    const hour = await runInDurableObject(region(room), async (r) => {
      r.sample(Date.now());
      r.tally('parties');
      expect(await r.ctx.storage.getAlarm()).toBeLessThanOrEqual(Date.now() + MINUTE);
      return r.conc.hour;
    });
    a.ws.close(1000);
    await until(() => runInDurableObject(region(room), (r) => r.conc?.sessions === 1));
    b.ws.close(1000);
    const row = await until(() => env.DB.prepare('SELECT * FROM concurrency WHERE room = ? AND hour = ?').bind(room, hour).first());
    expect(row).toMatchObject({ peak: 2, sessions: 2, social: 2, parties: 1 });
    expect(row.mins).toMatch(/^\d+:2$/);
    expect(await runInDurableObject(region(room), (r) => r.conc)).toBeNull();
  });

  it('counts a residence room under its kind, never its account, and not as a visit', async () => {
    const c = await guest({});
    const room = unitRoom(c.id);
    const ws = (await worker.fetch(new Request(ORIGIN + RT.path + '?room=' + encodeURIComponent(room), { headers: { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + c.jar.token } }), env)).webSocket;
    ws.accept();
    ws.send(JSON.stringify([0, ['h', 'id-solo', 'Solo', { top: 'tee' }, [0, 0, 1, 0, 0, 0, 0, 0], 0, null]]));
    await until(() => runInDurableObject(region(room), (r) => [...r.conns.values()].some((o) => o.hello)));
    const hour = await runInDurableObject(region(room), (r) => (r.sample(Date.now()), r.conc.hour));
    ws.close(1000);
    const row = await until(() => env.DB.prepare('SELECT * FROM concurrency WHERE room = ? AND hour = ?').bind(HOME_ROOM, hour).first());
    expect(row.sessions).toBe(0);
    expect(await env.DB.prepare('SELECT count(*) n FROM concurrency WHERE room LIKE ?').bind('%' + c.id + '%').first('n')).toBe(0);
  });
});

describe('digest', () => {
  const day = digestDay(Date.UTC(2026, 10, 3, 20));
  const now = startOf(day + 1) + 9 * HOUR;
  const seed = async () => {
    const h = startOf(day) + 19 * HOUR;
    await env.DB.prepare('DELETE FROM concurrency WHERE hour >= ? AND hour < ?').bind(startOf(day) - HOUR, startOf(day + 1)).run();
    await env.DB.batch([
      env.DB.prepare('INSERT INTO concurrency (room, hour, mins, peak, sessions, social, parties) VALUES (?, ?, ?, ?, ?, ?, ?)').bind('realm', h, '0:3,1:5,1:4', 5, 10, 4, 2),
      env.DB.prepare('INSERT INTO concurrency (room, hour, mins, peak, sessions, social, parties) VALUES (?, ?, ?, ?, ?, ?, ?)').bind('other', h, '1:2', 2, 2, 2, 1),
      env.DB.prepare('INSERT INTO concurrency (room, hour, mins, peak, sessions, social, parties) VALUES (?, ?, ?, ?, ?, ?, ?)').bind('realm', startOf(day) + 2 * HOUR, '5:1', 1, 1, 0, 0),
    ]);
  };

  it('sums rooms per minute for the peak, its hour and the median, and shares visits with others in sight', async () => {
    await seed();
    const d = await digest(env, { days: 1, end: day, now });
    const row = d.daily[0];
    expect(row).toMatchObject({ peak: 7, peakHour: 19, median: 0, sessions: 13, social: 6, parties: 3 });
    expect(d.rooms.find((r) => r.room === 'realm')).toMatchObject({ peak: 5, sessions: 11 });
    const embed = digestEmbed(await digest(env, { days: 7, end: day, now }));
    expect(embed.fields.find((f) => f.name === 'Online').value).toBe('Peak 7 at 7 pm · median 0');
    expect(embed.url).toBe('https://ubcsim.ca/api/admin/digest');
    expect(embed.description).toContain('7-day average:');
    expect(embed.fields.find((f) => f.name.startsWith('Arrivals')).name).toContain('7 days');
    expect(JSON.stringify(embed).length).toBeLessThan(6000);
  });

  it('serves the digest to admins only', async () => {
    expect((await client(ORIGIN).call('GET', '/api/admin/digest')).status).toBe(404);
    const c = await guest({ src: 'digesttest', dev: 'phone' });
    await c.call('POST', '/api/funnel', { body: { s: 1, ms: [['loaded', 0]] } });
    await c.call('POST', '/api/funnel/who', { body: { who: 'student' } });
    const r = await client(ORIGIN).call('GET', '/api/admin/digest?days=2', { headers: ADMIN });
    expect(r.status).toBe(200);
    expect(r.data.daily).toHaveLength(2);
    expect(r.data.daily[1].new).toBeGreaterThanOrEqual(1);
    expect(r.data.daily[1].players).toBeGreaterThanOrEqual(1);
    expect(r.data.arrivals.source.find((x) => x.k === 'utm:digesttest')).toMatchObject({ n: 1, loaded: 1, loadedPct: 100 });
    expect(r.data.arrivals.device.find((x) => x.k === 'phone').n).toBeGreaterThanOrEqual(1);
    expect(r.data.arrivals.who.find((x) => x.k === 'student').n).toBeGreaterThanOrEqual(1);
    expect(r.data.cohorts.length).toBeGreaterThanOrEqual(1);
  });

  it('posts yesterday once a day from the post hour, retries a refused post, and stays off when switched off', async () => {
    await seed();
    const sent = [];
    let status = 500;
    const real = globalThis.fetch;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      if (String(url) !== HOOK) return real(url, init);
      sent.push(JSON.parse(init.body));
      return new Response(null, { status });
    });
    const on = { ...env, FEEDBACK_WEBHOOK_URL: HOOK };
    await env.DB.prepare('DELETE FROM digests WHERE day = ?').bind(day).run();
    const early = startOf(day + 1) + (DIGEST.postHour - 1) * HOUR;
    expect(await postDigest(on, early)).toBe(false);
    expect(await postDigest({ ...on, DIGEST_DISCORD: '0' }, now)).toBe(false);
    expect(await postDigest(env, now)).toBe(false);
    expect(sent).toHaveLength(0);
    expect(await postDigest(on, now)).toBe(false);
    expect(sent).toHaveLength(1);
    status = 204;
    expect(await postDigest(on, now + MINUTE)).toBe(true);
    expect(await postDigest(on, now + 2 * MINUTE)).toBe(false);
    expect(sent).toHaveLength(2);
    expect(sent[1].embeds[0].title).toBe('Daily digest · Tue, Nov 3');
    expect(sent[1].allowed_mentions).toEqual({ parse: [] });
  });
});
