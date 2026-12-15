import { env } from 'cloudflare:test';
import { it, expect, vi, afterEach } from 'vitest';
import { client, logLine } from './helpers.js';
import { flushAlerts } from '../alerts.js';
import { ALERTS } from '../modconfig.js';
import { DROP_END } from '../../src/activities/fishing/depth.js';

const hooks = { ...env, LOGS_WEBHOOK_URL: 'https://discord.test/logs' };
const drop = { t: 'drop', h: [] };
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function angler() {
  await env.DB.prepare('DELETE FROM mod_alerts').run();
  const sent = [], c = client(undefined, hooks);
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    expect(String(url)).toBe(hooks.LOGS_WEBHOOK_URL);
    sent.push(logLine(JSON.parse(init.body)));
    return new Response(null, { status: 204 });
  });
  const id = (await c.call('POST', '/api/session')).data.account.id;
  const now = Date.now();
  vi.useFakeTimers({ toFake: ['Date'], now });
  let seq = 0;
  const send = async (at, ...acts) => {
    vi.setSystemTime(at);
    const r = await c.call('POST', '/api/econ', { body: { cid: 'test', acts: acts.map(a => ({ n: ++seq, ...a })) } });
    expect(r.status).toBe(200);
    return r.data.results;
  };
  const cast = async at => {
    const line = { at, zone: 'wreck', rod: 'deep', tags: [], dp: { r: 1, q: [], t: [] } };
    await env.DB.prepare("UPDATE saves SET data = json_set(data, '$.econ.meter.line', json(?)) WHERE account_id = ?").bind(JSON.stringify(line), id).run();
  };
  const rows = async () => (await env.DB.prepare('SELECT kind, detail FROM anomalies WHERE account_id = ? ORDER BY id').bind(id).all()).results
    .map(r => [r.kind, JSON.parse(r.detail)]);
  await send(now);
  await cast(now);
  return { now, sent, send, rows, cast };
}

it('keeps recovered refusals as one diagnostic, ignoring replays and leaving other failures actionable', async () => {
  const { now, sent, send, rows } = await angler();
  expect(await send(now + 500, drop, drop)).toMatchObject([{ ok: false, err: 'early' }, { ok: false, err: 'early' }]);
  expect(await send(now + 900, { ...drop, n: 2 }, drop, { t: 'earn', src: 'fake', c: 5 })).toMatchObject([{ dup: true }, { err: 'early' }, { err: 'bad_source' }]);
  expect(await send(now + DROP_END, drop)).toMatchObject([{ ok: true }]);
  await flushAlerts(hooks, now + 120000);
  expect(sent).toHaveLength(1);
  expect(sent[0]).toContain('earn from an unknown source');
  expect(sent[0]).not.toContain('drop');
  expect(await rows()).toMatchObject([
    ['drop_recovered', [{ castAt: now, firstAt: now + 500, lastAt: now + 900, attempts: 3, times: [now + 500, now + 500, now + 900], recoveredAt: now + DROP_END }]],
    ['econ', [{ err: 'bad_source' }]],
  ]);
});

it('does not clear an abandoned cast when the next one recovers', async () => {
  const { now, sent, send, rows, cast } = await angler();
  await send(now + 500, drop);
  await cast(now + 8000);
  await send(now + 8500, drop);
  await send(now + 8000 + DROP_END, drop);
  await flushAlerts(hooks, now + 120000);
  expect(sent).toHaveLength(1);
  expect(await rows()).toMatchObject([['econ', [{ castAt: now }]], ['drop_recovered', [{ castAt: now + 8000 }]]]);
});

it('retains the history of an expired alert when a late drop finally succeeds', async () => {
  const { now, sent, send, rows } = await angler();
  await send(now + 500, drop);
  await flushAlerts(hooks, now + 120000);
  expect(await send(now + 121000, drop)).toMatchObject([{ ok: true }]);
  await flushAlerts(hooks, now + 240000);
  expect(sent).toHaveLength(1);
  expect(await rows()).toMatchObject([['econ', [{ castAt: now, recoveredAt: now + 121000 }]]]);
});

it('alerts once per unresolved cast without further traffic and recaps casts, not attempts', async () => {
  const { now, sent, send, rows, cast } = await angler();
  await send(now + 500, drop, drop);
  await cast(now + 8000);
  await send(now + 8500, drop);
  expect(sent).toEqual([]);
  expect(await flushAlerts(hooks, now + 60000)).toBe(0);
  const tick = now + 120000;
  expect(await flushAlerts(hooks, tick)).toBe(2);
  expect(await flushAlerts(hooks, tick + 1000)).toBe(0);
  expect(sent).toHaveLength(1);
  expect(sent[0]).toContain('drop too early');
  expect(sent[0]).toContain('no recovery recorded');
  expect(await rows()).toMatchObject([['econ', [{ castAt: now, attempts: 2 }]], ['econ', [{ castAt: now + 8000, attempts: 1 }]]]);
  await flushAlerts(hooks, tick + ALERTS.flagMs);
  expect(sent).toHaveLength(2);
  expect(sent[1]).toContain('2 total in 10 min (including the first)');
});
