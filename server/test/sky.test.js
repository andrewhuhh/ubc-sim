import { env, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { describe, it, expect, vi, afterEach } from 'vitest';
import worker from '../index.js';
import { client } from './helpers.js';
import { SESSION_COOKIE, RT, regionName } from '../../src/net/protocol.js';
import { skyStarting, skyLive, forceSky, sunHeightAt } from '../../src/core/gametime.js';
import { SKY } from '../../src/core/skydata.js';

const ORIGIN = 'https://ubcsim.test', MIN = 60000;
const admin = { Authorization: 'Bearer ' + env.ADMIN_KEY };
const until = async (fn, ms = 2000) => {
  for (let waited = 0; ; waited += 10) {
    const v = await fn();
    if (v) return v;
    if (waited >= ms) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 10));
  }
};
/** A fixed instant ahead of the real clock (so Durable Object alarms set on it never fire on their own), pinned with vi.useFakeTimers per test. */
const BASE = Date.UTC(2040, 0, 2);
const pin = (t) => vi.useFakeTimers({ toFake: ['Date'], now: t });
/** The first hour from `from` with no scheduled window overlapping the next `span` ms. */
const quiet = (from, span) => {
  for (let t = from; ; t += 60 * MIN) if (!skyStarting(t - SKY.forcedMax, t + span).some((w) => w.end > t)) return t;
};
const dark = (t) => sunHeightAt(t) < SKY.dark && sunHeightAt(t + SKY.settle) < SKY.dark;
const region = (room) => env.REGION.get(env.REGION.idFromName(regionName(room)));
const sky = (p) => p.text.filter((m) => m[0] === 0 && m[1]?.[1] === 'feed').flatMap((m) => m[1][2]).filter((it) => it.k === 'sky');

async function player(room) {
  const c = client(ORIGIN);
  await c.call('POST', '/api/session');
  const res = await worker.fetch(new Request(ORIGIN + RT.path + '?room=' + room, { headers: { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + c.jar.token } }), env);
  expect(res.status).toBe(101);
  const ws = res.webSocket, p = { ws, text: [], tid: null };
  ws.accept();
  ws.addEventListener('message', (e) => {
    if (typeof e.data !== 'string') return;
    const m = JSON.parse(e.data);
    p.text.push(m);
    if (m[0] === 'w') p.tid = m[1];
  });
  await until(() => p.tid != null);
  ws.send(JSON.stringify([0, ['h', 'id-Ann', 'Ann', { top: 'tee' }, [0, 0, 1, 0, 0, 0, 0, 0], 0, null]]));
  await until(() => runInDurableObject(region(room), (r) => [...r.conns.values()].some((o) => o.tid === p.tid && o.hello)));
  return p;
}

describe('rare sky events', () => {
  afterEach(() => {
    vi.useRealTimers();
    forceSky([]);
  });

  it('keeps the admin trigger to admins', async () => {
    pin(BASE);
    const c = client(ORIGIN);
    expect((await c.call('POST', '/api/admin/sky', { body: { id: 'aurora' } })).status).toBe(404);
    await c.call('POST', '/api/session');
    expect((await c.call('POST', '/api/admin/sky', { body: { id: 'aurora' } })).status).toBe(403);
    expect((await c.call('POST', '/api/admin/sky', { body: { id: 'comet' }, headers: admin })).status).toBe(400);
    expect((await c.call('POST', '/api/admin/sky', { body: { id: 'aurora', mins: 0 }, headers: admin })).status).toBe(400);
    expect((await c.call('POST', '/api/admin/sky', { body: { id: 'aurora', mins: SKY.forcedMax / MIN + 1 }, headers: admin })).status).toBe(400);
  });

  it('forces a window that sessions carry, the fishing conditions read and every room hears, and ends it', async () => {
    pin(quiet(BASE, SKY.forcedMax));
    const p = await player('world');
    const c = client(ORIGIN);
    const r = await c.call('POST', '/api/admin/sky', { body: { id: 'aurora', mins: 15 }, headers: admin });
    expect(r.status).toBe(200);
    const [w] = r.data.forced;
    expect(w).toMatchObject({ id: 'aurora', end: w.start + 15 * MIN });
    expect((await c.call('GET', '/api/admin/sky', { headers: admin })).data.forced).toContainEqual(w);
    const s = await client(ORIGIN).call('POST', '/api/session');
    expect(s.data.sky).toContainEqual(w);
    expect(skyLive(Date.now()).has('aurora')).toBe(true);
    expect(await until(() => sky(p)[0])).toEqual({ k: 'sky', id: 'aurora', start: w.start, end: w.end, f: 1 });
    const audit = await env.DB.prepare("SELECT actor FROM staff_actions WHERE action = 'sky'").first();
    expect(audit.actor).toBe('key');
    const off = await c.call('POST', '/api/admin/sky', { body: { id: 'aurora', off: true }, headers: admin });
    expect(off.data.forced).toHaveLength(1);
    expect(off.data.forced[0].end).toBeLessThanOrEqual(Date.now());
    expect(await until(() => sky(p)[1])).toMatchObject({ k: 'sky', id: 'aurora', f: 1, off: 1 });
    expect((await client(ORIGIN).call('POST', '/api/session')).data.sky.every((x) => x.end <= Date.now())).toBe(true);
    expect(skyLive(Date.now()).has('aurora')).toBe(false);
    p.ws.close(1000);
    forceSky([]);
  });

  it('starts a forced night event at the next dark', async () => {
    let dusk = BASE;
    while (dark(dusk)) dusk += MIN;
    while (!dark(dusk)) dusk += MIN;
    pin(dusk - 10 * MIN);
    const r = await client(ORIGIN).call('POST', '/api/admin/sky', { body: { id: 'meteors', start: 'dark', mins: 5 }, headers: admin });
    expect(r.status).toBe(200);
    expect(r.data.forced[0].start).toBe(dusk);
    await client(ORIGIN).call('POST', '/api/admin/sky', { body: { id: 'meteors', off: true }, headers: admin });
    forceSky([]);
  });

  it('announces each scheduled event once when it starts, from the region alarm', async () => {
    const w = skyStarting(BASE, BASE + 30 * 86400000)[0];
    pin(w.start - 30000);
    const room = 'test-' + crypto.randomUUID().slice(0, 8);
    const a = await player(room), stub = region(room);
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    expect(sky(a)).toEqual([]);
    vi.setSystemTime(w.start + 1000);
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    expect(await until(() => sky(a)[0])).toEqual({ k: 'sky', id: w.id, start: w.start, end: w.end });
    await runDurableObjectAlarm(stub);
    await new Promise((r) => setTimeout(r, 100));
    expect(sky(a)).toHaveLength(1);
    a.ws.close(1000);
  });
});
