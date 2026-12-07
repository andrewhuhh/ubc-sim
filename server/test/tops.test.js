import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { env } from 'cloudflare:test';
import { client } from './helpers.js';
import { TOPS } from '../../src/net/protocol.js';
import { weekStart, weekEnd, weekKey, tallyAt, keyStart } from '../../src/net/topsclock.js';
import { COURSES } from '../../src/activities/races/coursedata.js';
import { course } from '../../src/activities/races/racerules.js';
import { tickTops, ties } from '../tops.js';

const ADMIN = { Authorization: 'Bearer test-admin-key-0123456789' };
const H = 3600e3, MIN = 60e3;
// The week of Sun Jul 12 2026 18:00 PDT (UTC-7) to Sun Jul 19 18:00 PDT.
const W0 = Date.UTC(2026, 6, 13, 1), W1 = Date.UTC(2026, 6, 20, 1);
const MID = W0 + 2 * 24 * H;
let seq = 0;

const acct = async (name, o = {}) => {
  const id = 'tops-' + ++seq;
  await env.DB.prepare('INSERT INTO accounts (id, name, code, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)').bind(id, name, 'TC' + seq, o.role ?? null, o.created ?? 1, 1).run();
  return id;
};
const worth = (id, now, peak = now) => env.DB.prepare("INSERT INTO saves (account_id, version, data, updated_at, worth, worth_peak) VALUES (?, 1, '{}', 1, ?, ?)").bind(id, now, peak).run();
const move = (id, c, at, key = 'rl:' + ++seq) => env.DB.prepare('INSERT INTO table_moves (account_id, key, c, at) VALUES (?, ?, ?, ?)').bind(id, key, c, at).run();
const caught = (id, n, zone = 'tower') => env.DB.prepare("INSERT INTO player_stats (account_id, stat, n) VALUES (?, ?, ?) ON CONFLICT (account_id, stat) DO UPDATE SET n = n + excluded.n").bind(id, 'zone:' + zone, n).run();
const record = (id, zone, kind, item, kg, score, at) => env.DB.prepare('INSERT INTO fish_records (zone, kind, account_id, item, kg, shiny, score, at) VALUES (?, ?, ?, ?, ?, 0, ?, ?)').bind(zone, kind, id, item, kg, score, at).run();
const raced = (id, name, route, ms, at) => env.DB.prepare('INSERT INTO race_records (route, version, account_id, name, ms, at) VALUES (?, ?, ?, ?, ?, ?)').bind(route, course(route).version, id, name, ms, at).run();
const ban = (id) => env.DB.prepare("INSERT INTO bans (account_id, reason, issued_at, kind) VALUES (?, 'test', 1, 'ban')").bind(id).run();
const at = (t) => vi.useFakeTimers({ toFake: ['Date'], now: t });
const board = (snap, id) => snap.sections.find((s) => s.id === id);
const names = (s) => s?.rows.map((r) => r.name) ?? [];
const issueOf = async () => (await client().call('GET', '/api/newsletter')).data;

beforeEach(async () => {
  for (const t of ['newsletter', 'tops_marks', 'tops_records', 'table_moves', 'player_stats', 'fish_records', 'race_records', 'saves', 'bans', 'inbound', 'accounts']) await env.DB.prepare('DELETE FROM ' + t).run();
});
afterEach(() => vi.useRealTimers());

describe('week clock', () => {
  it('runs publish to publish on the Vancouver clock', () => {
    expect(weekStart(W0)).toBe(W0);
    expect(weekStart(W0 - 1)).toBe(W0 - 7 * 24 * H);
    expect(weekStart(W1 - 1)).toBe(W0);
    expect(weekEnd(W0)).toBe(W1);
    expect(weekKey(W0)).toBe('2026-07-12');
    expect(keyStart('2026-07-12')).toBe(W0);
    expect(tallyAt(W0)).toBe(Date.UTC(2026, 6, 16, 1));
    expect(TOPS.hour).toBe(18);
  });

  it('keeps the publish hour across the spring DST change', () => {
    const before = Date.UTC(2026, 2, 2, 2);
    expect(weekStart(Date.UTC(2026, 2, 8, 12))).toBe(before);
    expect(weekEnd(before)).toBe(Date.UTC(2026, 2, 9, 1));
    expect(weekEnd(before) - before).toBe(167 * H);
    expect(weekKey(weekEnd(before))).toBe('2026-03-08');
  });
});

describe('ties', () => {
  it('shows everyone tied at a shown value and shares their rank', () => {
    const rows = [9, 7, 7, 5, 5, 5, 2].map((v, i) => ({ name: 'p' + i, v }));
    expect(ties(rows).rows.map((r) => [r.v, r.rank])).toEqual([[9, 1], [7, 2], [7, 2]]);
    expect(ties(rows.slice(1)).rows.map((r) => [r.v, r.rank])).toEqual([[7, 1], [7, 1], [5, 3], [5, 3], [5, 3]]);
    const wide = Array.from({ length: 30 }, (_, i) => ({ name: 'q' + i, v: 1 }));
    expect(ties(wide)).toMatchObject({ more: 30 - TOPS.cap });
    expect(ties(wide).rows).toHaveLength(TOPS.cap);
  });
});

describe('weekly issue', () => {
  it('freezes the week at its end with the right winners, ties included', async () => {
    const [ana, bo, cy, di] = [await acct('Ana'), await acct('Bo'), await acct('Cy'), await acct('Di')];
    await caught(ana, 5);
    await tickTops(env, W0 + MIN);
    await worth(ana, 50_000, 90_000);
    await worth(bo, 70_000);
    await worth(cy, 70_000);
    await worth(di, 10_000, 120_000);
    await move(ana, -1_000, W0 + H);
    await move(ana, 4_000, W0 + 2 * H);
    await move(bo, 3_000, W0 + H);
    await move(cy, 3_000, W0 + H);
    await move(di, -9_000, W0 + H);
    await move(di, 99_000, W0 - H);
    await move(bo, 50_000, W0 + H, 'xfer:7:in');
    await caught(ana, 3);
    await caught(bo, 4, 'pond');
    const route = COURSES[0].id;
    await raced(bo, 'Bo', route, 90_000, W0 + H);
    await raced(cy, 'Cy', route, 90_000, W0 + 2 * H);
    await raced(ana, 'Ana', route, 80_000, W0 - H);
    await record(ana, 'tower', 'big', 'herring', 3.2, 3.2, W0 + H);
    await record(bo, 'pond', 'big', 'perch', 3.2, 3.2, W0 - 2 * 24 * H);

    const { published } = await tickTops(env, W1 + MIN);
    expect(published.map((s) => [s.kind, s.n, s.week])).toEqual([['issue', 1, '2026-07-12']]);
    at(W1 + 2 * MIN);
    const { issue, issues } = await issueOf();
    expect(issues).toEqual([[1, '2026-07-12', W1 + MIN]]);
    expect(names(board(issue, 'rich'))).toEqual(['Bo', 'Cy', 'Ana']);
    expect(board(issue, 'rich').rows.map((r) => r.rank)).toEqual([1, 1, 3]);
    expect(names(board(issue, 'peak'))).toEqual(['Di', 'Ana', 'Bo', 'Cy']);
    expect(board(issue, 'casino').rows.map((r) => [r.name, r.v, r.rank])).toEqual([['Ana', 3_000, 1], ['Bo', 3_000, 1], ['Cy', 3_000, 1]]);
    expect(board(issue, 'loss')).toEqual({ id: 'loss', c: 9_000, n: 1 });
    expect(board(issue, 'fish').rows.map((r) => [r.name, r.v])).toEqual([['Bo', 4], ['Ana', 3]]);
    expect(board(issue, 'big').rows.map((r) => [r.name, r.item, r.fresh ?? 0])).toEqual([['Bo', 'perch', 0], ['Ana', 'herring', 1]]);
    expect(board(issue, 'race').routes).toEqual([{ route, ms: 90_000, rows: [{ name: 'Bo' }, { name: 'Cy' }] }]);
    expect((await tickTops(env, W1 + 2 * MIN)).published).toEqual([]);
  });

  it('keeps staff, banned, bot and hidden accounts off every board', async () => {
    const funnel = await acct('Early');
    await env.DB.prepare('INSERT INTO inbound (account_id, created_at) VALUES (?, ?)').bind(funnel, 1000).run();
    const ok = await acct('Fine'), mod = await acct('Mod', { role: 'mod' }), banned = await acct('Banned'), bot = await acct('Bot', { created: 5000 });
    const c = client(), s = await c.call('POST', '/api/session');
    const hid = s.data.account.id;
    await env.DB.prepare("UPDATE accounts SET name = 'Hidden' WHERE id = ?").bind(hid).run();
    expect((await c.call('POST', '/api/newsletter/me', { body: { hidden: true } })).data).toEqual({ hidden: true });
    expect((await c.call('GET', '/api/newsletter/me')).data).toEqual({ hidden: true });
    expect((await c.call('POST', '/api/newsletter/me', { body: { hidden: 'yes' } })).status).toBe(400);
    await ban(banned);
    await tickTops(env, W0 + MIN);
    for (const id of [ok, mod, banned, bot, hid]) {
      await worth(id, 5_000);
      await move(id, 2_000, W0 + H);
      await move(id, -1_000, W0 + 2 * H, 'bj:' + id);
      await caught(id, 2);
      await raced(id, 'x', COURSES[0].id, 70_000, W0 + H);
      await record(id, 'z-' + id, 'big', 'herring', 1, 1, W0 + H);
    }
    await tickTops(env, W1 + MIN);
    at(W1 + 2 * MIN);
    const { issue } = await issueOf();
    for (const id of ['rich', 'peak', 'casino', 'fish', 'big']) expect(names(board(issue, id))).toEqual(['Fine']);
    expect(board(issue, 'race').routes[0].rows).toEqual([{ name: 'Fine' }]);
    const text = JSON.stringify(issue);
    for (const n of ['Mod', 'Banned', 'Bot', 'Hidden']) expect(text).not.toContain(n);
  });

  it('counts a guest by name only, never a code or id', async () => {
    const c = client(), s = await c.call('POST', '/api/session');
    const id = s.data.account.id;
    const { code } = await env.DB.prepare('SELECT code FROM accounts WHERE id = ?').bind(id).first() || {};
    await env.DB.prepare("UPDATE accounts SET name = 'Guesty' WHERE id = ?").bind(id).run();
    await worth(id, 3_000);
    await tickTops(env, W0 + MIN);
    await tickTops(env, W1 + MIN);
    at(W1 + 2 * MIN);
    const { issue } = await issueOf();
    expect(board(issue, 'rich').rows).toEqual([{ name: 'Guesty', v: 3_000, rank: 1 }]);
    expect(JSON.stringify(issue)).not.toContain(id);
    if (code) expect(JSON.stringify(issue)).not.toContain(code);
  });
});

describe('worst casino', () => {
  it('is anonymous: the biggest loss and how many share it, no name, code or id', async () => {
    const a = await acct('Loser A'), b = await acct('Loser B'), c = await acct('Small Loss'), w = await acct('Winner');
    await tickTops(env, W0 + MIN);
    await move(a, -12_000, W0 + H);
    await move(b, -15_000, W0 + H);
    await move(b, 3_000, W0 + 2 * H);
    await move(c, -500, W0 + H);
    await move(w, 800, W0 + H);
    await tickTops(env, W1 + MIN);
    at(W1 + 2 * MIN);
    const { issue } = await issueOf();
    expect(board(issue, 'loss')).toEqual({ id: 'loss', c: 12_000, n: 2 });
    const text = JSON.stringify(issue);
    for (const s of ['Loser A', 'Loser B', 'Small Loss', a, b, c, 'TC' + (seq - 3), 'TC' + (seq - 2), 'TC' + (seq - 1)]) expect(text).not.toContain(s);
    expect(names(board(issue, 'casino'))).toEqual(['Winner']);
  });

  it('is empty when nobody lost: a net of zero is no loss', async () => {
    const a = await acct('Even'), b = await acct('Up');
    await tickTops(env, W0 + MIN);
    await move(a, -2_000, W0 + H);
    await move(a, 2_000, W0 + 2 * H);
    await move(b, 1_000, W0 + H);
    await tickTops(env, W1 + MIN);
    at(W1 + 2 * MIN);
    const { issue } = await issueOf();
    expect(board(issue, 'loss')).toBeUndefined();
    expect(names(board(issue, 'casino'))).toEqual(['Up']);
  });
});

describe('tally, live and admin', () => {
  it('writes the midweek tally once it is due and shows the week so far live', async () => {
    const a = await acct('Ana');
    await tickTops(env, W0 + MIN);
    await move(a, 5_000, W0 + H);
    expect((await tickTops(env, MID)).published).toEqual([]);
    const { published } = await tickTops(env, tallyAt(W0) + MIN);
    expect(published.map((s) => s.kind)).toEqual(['tally']);
    at(tallyAt(W0) + 2 * MIN);
    const got = await issueOf();
    expect(got.issue).toBeNull();
    expect(names(board(got.tally, 'casino'))).toEqual(['Ana']);
    await move(a, 1_000, W0 + 2 * H);
    const live = (await client().call('GET', '/api/newsletter/live')).data.live;
    expect(board(live, 'casino').rows[0].v).toBe(6_000);
    expect(board(live, 'peak')).toBeUndefined();
    await move(a, 1_000, W0 + 3 * H);
    expect(board((await client().call('GET', '/api/newsletter/live')).data.live, 'casino').rows[0].v).toBe(6_000);
    at(tallyAt(W0) + 2 * MIN + TOPS.liveMs);
    expect(board((await client().call('GET', '/api/newsletter/live')).data.live, 'casino').rows[0].v).toBe(7_000);
  });

  it('previews, publishes now, refuses a second publish, rebuilds in place and rewrites the tally', async () => {
    const a = await acct('Ana');
    at(MID);
    expect((await client().call('GET', '/api/admin/newsletter')).status).toBe(404);
    await move(a, 5_000, W0 + H);
    const view = (await client().call('GET', '/api/admin/newsletter', { headers: ADMIN })).data;
    expect(view.week).toBe('2026-07-12');
    expect(view.issue).toBeNull();
    expect(names(board(view.preview, 'casino'))).toEqual(['Ana']);
    const pub = await client().call('POST', '/api/admin/newsletter', { body: { act: 'publish', week: '2026-07-12' }, headers: ADMIN });
    expect(pub.data.issue.n).toBe(1);
    expect((await client().call('POST', '/api/admin/newsletter', { body: { act: 'publish', week: '2026-07-12' }, headers: ADMIN })).status).toBe(409);
    await move(a, 2_000, W0 + 2 * H);
    const re = await client().call('POST', '/api/admin/newsletter', { body: { act: 'rebuild', week: '2026-07-12' }, headers: ADMIN });
    expect(re.data.issue.n).toBe(1);
    expect(board(re.data.issue, 'casino').rows[0].v).toBe(7_000);
    expect((await client().call('POST', '/api/admin/newsletter', { body: { act: 'rebuild', week: '2026-07-05' }, headers: ADMIN })).status).toBe(404);
    expect((await client().call('POST', '/api/admin/newsletter', { body: { act: 'publish', week: '2026-08-02' }, headers: ADMIN })).status).toBe(400);
    const tally = await client().call('POST', '/api/admin/newsletter', { body: { act: 'tally' }, headers: ADMIN });
    expect(tally.data.tally.kind).toBe('tally');
    expect((await client().call('GET', '/api/newsletter?n=1')).data.issue.n).toBe(1);
    expect((await client().call('GET', '/api/newsletter?n=9')).status).toBe(404);
  });
});

describe('record news', () => {
  it('announces a new richest-ever holder and any bigger fish, after a silent first look', async () => {
    const a = await acct('Ana'), b = await acct('Bo');
    await worth(a, 10_000);
    await record(a, 'tower', 'big', 'herring', 2, 2, W0);
    expect((await tickTops(env, W0 + MIN)).records).toEqual([]);
    await env.DB.prepare('UPDATE saves SET worth_peak = 20000 WHERE account_id = ?').bind(a).run();
    expect((await tickTops(env, W0 + 2 * MIN)).records).toEqual([]);
    await worth(b, 30_000);
    await record(b, 'pond', 'big', 'perch', 2.5, 2.5, W0 + 3 * MIN);
    const { records } = await tickTops(env, W0 + 3 * MIN);
    expect(records).toEqual([{ kind: 'record', account: b, rec: 'rich', v: 30_000 }, { kind: 'record', account: b, rec: 'fish', v: 2.5, id: 'perch' }]);
    expect((await tickTops(env, W0 + 4 * MIN)).records).toEqual([]);
  });
});
