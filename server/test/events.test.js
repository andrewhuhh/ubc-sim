import { describe, it, expect, vi, afterEach } from 'vitest';
import { env } from 'cloudflare:test';
import { client } from './helpers.js';
import { LINE } from '../../src/economy/actions.js';
import { BY_ID as FISH, catchOf, parOf, recordable } from '../../src/activities/fishing/fishloot.js';
import { EVENT } from '../../src/activities/events/eventdata.js';
import { onCatch } from '../derby.js';
import { tickEvents, phaseOf } from '../events.js';

const ADMIN = { Authorization: 'Bearer test-admin-key-0123456789' };
const DAY_MS = 86400e3;
const T0 = Date.UTC(2026, 0, 6, 20);
const MIN = 60e3;
let seq = 0;
const send = (c, acts) => c.call('POST', '/api/econ', { body: { cid: 'ev1', acts: acts.map((a) => ({ n: ++seq, ...a })) } });
const at = (t) => vi.useFakeTimers({ toFake: ['Date'], now: t });
const signedIn = async () => {
  const c = client();
  const r = await c.call('POST', '/api/session');
  return Object.assign(c, { id: r.data.account.id });
};
const schedule = (body) => client().call('POST', '/api/admin/events', { body, headers: ADMIN });
const board = async (c, id) => (await c.call('GET', '/api/events/board?id=' + id)).data.board;
const bag = async (c) => (await c.call('GET', '/api/save')).data.data.sections.backpack.keys.backpack.items;
/** Casts at t, hooks on the bite and lands the catch at par with a clean fight; returns the land result. */
const catchAt = async (c, t) => {
  at(t);
  const line = (await send(c, [{ t: 'cast', zone: 'tower', d: 4 }])).data.results[0].line;
  at(t + line.b.at);
  await send(c, [{ t: 'hook', r: 0 }]);
  at(t + line.b.at + parOf(catchOf(line.id, line.kg)) * 1000 + 20);
  return (await send(c, [{ t: 'land', won: true, q: { r: 0, f: 1, s: 0, l: 0, t: Math.round(parOf(catchOf(line.id, line.kg)) * 1000) } }])).data.results[0];
};

/** Catches from t on until a fish (not junk or treasure) lands; returns the land result. */
const fishAt = async (c, t) => {
  for (let i = 0; i < 8; i++, t += LINE.gap + 60e3) {
    const land = await catchAt(c, t);
    if (land.ok && recordable(FISH[land.line.id])) return land;
  }
  throw new Error('no fish landed');
};

afterEach(() => vi.useRealTimers());

describe('admin schedule', () => {
  it('directs guests to the next schedule edge including each reminder and the final minute', async () => {
    at(T0 - 2 * DAY_MS - 1);
    await schedule({ id: 'edges', kind: 'derby', name: 'Test', start: T0, mins: 30 });
    const guest = client();
    for (const offset of [-2 * DAY_MS, -60 * MIN, -15 * MIN, -5 * MIN, -MIN, 0, 30 * MIN, 30 * MIN + EVENT.after]) {
      const { data } = await guest.call('GET', '/api/events');
      expect(data.next).toBe(T0 + offset);
      at(data.next);
    }
  });

  it('needs the admin key, and schedules, moves and cancels an event', async () => {
    at(T0);
    expect((await client().call('POST', '/api/admin/events', { body: { id: 'x1', kind: 'derby', name: 'Test', start: T0 } })).status).toBe(404);
    expect((await schedule({ id: 'x1', kind: 'race', name: 'Test', start: T0 })).data.error).toBe('bad_kind');
    expect((await schedule({ id: 'x1', kind: 'derby', name: 'Test', start: T0, mins: 0 })).data.error).toBe('bad_mins');
    const r = await schedule({ id: 'x1', kind: 'derby', name: 'Test Derby', start: new Date(T0 + 3600e3).toISOString(), mins: 30 });
    expect(r.data.event).toMatchObject({ id: 'x1', state: 'soon', start: T0 + 3600e3, end: T0 + 3600e3 + 30 * MIN, title: "Test Derby '26" });
    const c = await signedIn();
    expect((await c.call('GET', '/api/events')).data.events.find((e) => e.id === 'x1').state).toBe('soon');
    await schedule({ id: 'x1', start: T0 - MIN });
    expect((await c.call('GET', '/api/events')).data.events.find((e) => e.id === 'x1').state).toBe('live');
    await schedule({ id: 'x1', off: true });
    expect((await c.call('GET', '/api/events')).data.events.some((e) => e.id === 'x1')).toBe(false);
    expect((await c.call('GET', '/api/events/board?id=x1')).status).toBe(404);
  });

  it('sends the login notice only to an account active in the last week', async () => {
    at(T0);
    await schedule({ id: 'x2', kind: 'derby', name: 'Notice Derby', start: T0 + 3600e3 });
    const fresh = await signedIn();
    expect((await fresh.call('GET', '/api/events')).data.note).toBe(false);
    await env.DB.prepare('INSERT INTO saves (account_id, version, data, updated_at) VALUES (?, 1, ?, ?)').bind(fresh.id, JSON.stringify({ v: 2, sections: {} }), T0 - DAY_MS).run();
    expect((await fresh.call('GET', '/api/events')).data.note).toBe(true);
    await env.DB.prepare('UPDATE saves SET updated_at = ? WHERE account_id = ?').bind(T0 - EVENT.recent - 1, fresh.id).run();
    expect((await fresh.call('GET', '/api/events')).data.note).toBe(false);
  });
});

describe('derby board', () => {
  it('counts a legal catch during the window, and never a forged or refused one', async () => {
    at(T0);
    await schedule({ id: 'd1', kind: 'derby', name: 'Board Derby', start: T0, mins: 45 });
    const c = await signedIn();
    at(T0 + 1000);
    await send(c, [{ t: 'cast', zone: 'tower', d: 4 }]);
    const forged = (await send(c, [{ t: 'land', won: true, line: { id: 'chinook', kg: 30, zone: 'tower', tags: [] } }])).data.results[0];
    expect(forged.ok).toBe(false);
    expect((await send(c, [{ t: 'land', won: true, line: { id: 'chinook', kg: 30, zone: 'tower', tags: [] } }])).data.results[0].ok).toBe(false);
    expect((await board(c, 'd1')).species).toEqual([]);
    const land = await fishAt(c, T0 + LINE.gap + 2000);
    const b = await board(c, 'd1');
    expect(b.n).toBe(1);
    expect(b.mine.catches).toBe(1);
    expect(b.species).toEqual([{ id: land.line.id, rows: [{ name: expect.any(String), kg: Math.round(land.line.kg * 1000) / 1000, shiny: !!land.line.shiny, me: true }] }]);
  });

  it('does not count a catch before the start or after the end', async () => {
    at(T0);
    await schedule({ id: 'd2', kind: 'derby', name: 'Window Derby', start: T0 + 30 * MIN, mins: 15 });
    const c = await signedIn();
    await fishAt(c, T0);
    at(T0 + 30 * MIN);
    expect((await board(c, 'd2')).n).toBe(0);
    const inside = await fishAt(c, T0 + 31 * MIN);
    await fishAt(c, T0 + 50 * MIN);
    const b = await board(c, 'd2');
    expect(b.n).toBe(1);
    expect(b.mine.catches).toBe(1);
    expect(b.species.map((x) => x.id)).toEqual([inside.line.id]);
  });

  it('breaks ties by the earlier catch and announces only a lead taken from someone else', async () => {
    at(T0);
    await schedule({ id: 'd3', kind: 'derby', name: 'Tie Derby', start: T0, mins: 45 });
    const a = await signedIn(), b = await signedIn(), d = await signedIn();
    const ev = { id: 'd3', kind: 'derby', name: 'Tie Derby', start: T0, mins: 45 };
    expect(await onCatch(env, ev, a.id, [{ id: 'perch', kg: 0.5 }], T0 + 1)).toEqual([]);
    expect(await onCatch(env, ev, b.id, [{ id: 'perch', kg: 0.5 }], T0 + 2)).toEqual([]);
    expect(await onCatch(env, ev, a.id, [{ id: 'perch', kg: 0.6 }], T0 + 3)).toEqual([]);
    expect(await onCatch(env, ev, d.id, [{ id: 'perch', kg: 0.6 }], T0 + 4)).toEqual([]);
    expect(await onCatch(env, ev, d.id, [{ id: 'herring', kg: 0.1 }, { id: 'textbook', kg: 1 }], T0 + 5)).toEqual([]);
    at(T0 + 10);
    const rows = (await board(a, 'd3')).species.find((s) => s.id === 'perch').rows;
    expect(rows.map((r) => [r.kg, r.me])).toEqual([[0.6, true], [0.6, false], [0.5, false]]);
    expect(await onCatch(env, ev, b.id, [{ id: 'perch', kg: 0.7 }], T0 + 6)).toEqual([{ kind: 'derby', account: b.id, id: 'perch', kg: 0.7 }]);
    expect((await board(a, 'd3')).mine.best).toEqual([['perch', 0.6, 2]]);
  });
});

describe('settling', () => {
  it('gives each species leader a trophy and every player a badge, bound and unsellable, and posts to Discord once', async () => {
    at(T0);
    await schedule({ id: 'd4', kind: 'derby', name: 'Prize Derby', start: T0, mins: 45 });
    const a = await signedIn(), b = await signedIn();
    const ev = { id: 'd4', kind: 'derby', name: 'Prize Derby', start: T0, mins: 45 };
    await onCatch(env, ev, a.id, [{ id: 'perch', kg: 0.6 }], T0 + 1);
    await onCatch(env, ev, b.id, [{ id: 'perch', kg: 0.5 }, { id: 'herring', kg: 1.2 }], T0 + 2);
    const posts = [];
    const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      posts.push(JSON.parse(init.body).embeds[0].title);
      return new Response(null, { status: 204 });
    });
    const hook = { ...env, FEEDBACK_WEBHOOK_URL: 'https://discord.test/hook' };
    try {
      await tickEvents(hook, T0 + MIN);
      await tickEvents(hook, T0 + 2 * MIN);
      await tickEvents(hook, T0 + 45 * MIN + 10e3);
      expect(posts.filter((p) => p.startsWith('Prize Derby'))).toEqual(["Prize Derby '26 is on"]);
      await tickEvents(hook, T0 + 47 * MIN);
      await tickEvents(hook, T0 + 48 * MIN);
      expect(posts.filter((p) => p.startsWith('Prize Derby'))).toEqual(["Prize Derby '26 is on", "Prize Derby '26 results"]);
      await tickEvents({ ...hook, EVENT_DISCORD: '0' }, T0 + 49 * MIN);
    } finally {
      fetch.mockRestore();
    }
    at(T0 + 50 * MIN);
    const ia = (await bag(a)).filter((x) => x.k === 'award'), ib = (await bag(b)).filter((x) => x.k === 'award');
    expect(ia.map((x) => [x.id, x.sp ?? null]).sort()).toEqual([['badge', null], ['trophy', 'perch']]);
    expect(ib.map((x) => [x.id, x.sp ?? null]).sort()).toEqual([['badge', null], ['trophy', 'herring']]);
    ia.sort((x, y) => (x.id === 'trophy' ? -1 : 1));
    expect(ia[0]).toMatchObject({ ev: 'd4', t: "Prize Derby '26", d: T0, kg: 0.6 });
    const sell = (await send(a, [{ t: 'sell', shop: 'curio', us: [ia[0].u] }])).data.results[0];
    expect(sell.ok).toBe(false);
    expect((await bag(a)).filter((x) => x.k === 'award')).toHaveLength(2);
    const pick = await a.call('PUT', '/api/profile', { body: { showcase: { k: 'award', u: ia[0].u } } });
    expect(pick.data.card.showcase).toMatchObject({ k: 'award', id: 'trophy', sp: 'perch', t: "Prize Derby '26" });
    expect((await b.call('PUT', '/api/profile', { body: { showcase: { k: 'award', u: 9999 } } })).status).toBe(403);
  });
});

describe('measurement', () => {
  it('marks session starts and catches per phase, and the baseline a week earlier', async () => {
    const ev = { id: 'm1', kind: 'derby', name: 'Measured', start: T0 + 8 * DAY_MS, mins: 45 };
    expect(phaseOf(ev, T0 + DAY_MS).phase).toBe('base');
    expect(phaseOf(ev, ev.start + 50 * MIN).phase).toBe('after');
    at(T0);
    await schedule(ev);
    at(T0 + DAY_MS + MIN);
    const c = await signedIn();
    at(ev.start + MIN);
    await c.call('POST', '/api/session');
    const s = (await client().call('GET', '/api/admin/events?id=m1', { headers: ADMIN })).data.stats;
    expect(s.phases.base).toMatchObject({ players: 1, new: 1, arrivals: 1 });
    expect(s.phases.live).toMatchObject({ players: 1, new: 0, returning: 1 });
  });
});
