import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { client } from './helpers.js';
import { activityAward, activityTotal } from '../xp.js';

async function player() {
  const c = client();
  c.id = (await c.call('POST', '/api/session')).data.account.id;
  return c;
}

describe('activity XP', () => {
  it('keeps cached protocol-2 clients quiet while current clients see progress and both keep their Courier gates', async () => {
    const c = await player(), headers = { 'X-UBCSim-Protocol': '2' };
    await env.DB.prepare("INSERT INTO credits (account_id, course, at) VALUES (?, 'biol410', 1)").bind(c.id).run();
    await env.DB.prepare('UPDATE accounts SET returned_at = 1, grad_at = 2 WHERE id = ?').bind(c.id).run();
    expect((await c.call('GET', '/api/transcript', { headers })).data).toEqual({ revealed: false, year: 1, credits: 0, alumAt: null, done: [], fresh: [], have: {} });
    expect((await c.call('GET', '/api/progress', { headers })).data).toMatchObject({ revealed: true, xp: 60, level: 1 });
    for (const [suffix, field, lock] of [['', 'year', 2], ['?v=2', 'level', 3]]) {
      const path = '/api/courier' + suffix;
      const board = (await c.call('GET', path, { headers })).data;
      expect(board[field]).toBe(1);
      const job = board.board.find((b) => b.tier === 'mid');
      expect(job.lock).toBe(lock);
      expect((await c.call('POST', path, { headers, body: { action: 'take', id: job.id } })).data).toMatchObject({ error: 'locked', [field]: lock });
    }
    expect((await c.call('POST', '/api/econ', { headers, body: { cid: 'cached', acts: [{ n: 1, t: 'earn', src: 'cairn', c: 100 }] } })).data.results[0].ok).toBe(true);
  });
  it('credits one common landed fish below every milestone, never its replay or a forged land', async () => {
    const c = await player(), now = Date.now();
    const land = (n) => c.call('POST', '/api/econ', { body: { cid: 'angler', acts: [{ n, t: 'land', won: true, line: { id: 'thunderbird' }, xp: 5000 }] } });
    const line = { id: 'herring', kg: 0.25, zone: 'tower', tags: [], at: now - 120000, hk: now - 60000, hr: 0, rod: 'starter', b: { k: 'nibbler', at: 0, nib: [], win: 900 } };
    await env.DB.prepare('INSERT INTO saves (account_id, version, data, updated_at) VALUES (?, 1, ?, ?)')
      .bind(c.id, JSON.stringify({ v: 2, sections: {}, econ: { seen: {}, meter: { line } } }), now).run();
    expect((await land(1)).data.results[0]).toMatchObject({ ok: true, line: { id: 'herring' } });
    expect((await land(1)).data.results[0]).toMatchObject({ dup: true });
    expect((await land(2)).data.results[0]).toMatchObject({ err: 'no_line' });
    expect((await c.call('GET', '/api/progress')).data).toMatchObject({ xp: 4, level: 1, done: [], revealed: false });
  });

  it('awards actual study rewards but not a missed session or repeated finish', async () => {
    const c = await player(), now = Date.now(), dur = 25 * 60000;
    const finish = () => c.call('POST', '/api/study', { body: { action: 'finish' } });
    await env.DB.prepare('INSERT INTO study (account_id, started_at, dur, beat_at) VALUES (?, ?, ?, ?)').bind(c.id, now - dur, dur, now - dur).run();
    expect((await finish()).data.why).toBe('missed');
    expect(await activityTotal(env, c.id)).toBe(0);
    await env.DB.prepare('UPDATE study SET started_at = ?, beat_at = ?, missed = 0, active = 1 WHERE account_id = ?').bind(now - dur - 1, now, c.id).run();
    expect((await finish()).data.reward.boxes.length).toBeGreaterThan(0);
    expect((await finish()).data.error).toBe('none');
    expect(await activityTotal(env, c.id)).toBe(20);
  });

  it('caps concurrent receipts per account, source and Vancouver day; stale writes and retries never pay', async () => {
    const c = await player(), t = Date.parse('2026-07-01T06:59:00Z'), next = t + 60000;
    const award = (source, keys, now, ok = true) => env.DB.batch([
      env.DB.prepare('UPDATE accounts SET name = name WHERE id = ?').bind(ok ? c.id : 'missing'),
      activityAward(env, c.id, source, keys, now),
    ]);
    await award('study', ['stale'], t, false);
    expect(await activityTotal(env, c.id)).toBe(0);
    const keys = Array.from({ length: 20 }, (_, i) => String(i));
    await Promise.all([award('fish', keys, t), award('fish', keys.toReversed(), t), award('study', keys, t), award('courier', keys, t)]);
    expect(await activityTotal(env, c.id)).toBe(140);
    const row = await env.DB.prepare("SELECT receipt FROM activity_xp WHERE account_id = ? AND source = 'fish' LIMIT 1").bind(c.id).first();
    await award('fish', [row.receipt, 'new', 'new'], next);
    expect(await activityTotal(env, c.id)).toBe(144);
  });

  it('reapplies the standalone migration without replaying receipts, milestones or an archived edition', async () => {
    const c = await player(), at = Date.now(), sections = [{ id: 'grads', rows: [{ rank: 1, name: 'Former grad' }] }];
    const put = env.DB.prepare('INSERT INTO credits (account_id, course, at) VALUES (?, ?, ?)');
    await env.DB.batch([
      put.bind(c.id, 'biol410', at), activityAward(env, c.id, 'courier', ['old-job'], at),
      env.DB.prepare("INSERT INTO newsletter (week, kind, n, body, at) VALUES ('2026-01-04', 'issue', 999, ?, ?)").bind(JSON.stringify({ sections }), at),
    ]);
    const { queries } = env.TEST_MIGRATIONS.find((m) => m.name.includes('0048_activity_xp'));
    for (let i = 0; i < 2; i++) await env.DB.batch(queries.map((q) => env.DB.prepare(q)));
    expect((await c.call('GET', '/api/progress')).data).toMatchObject({ xp: 72, done: [['biol410', at]], fresh: [] });
    expect((await c.call('GET', '/api/newsletter?n=999')).data.issue.sections).toEqual(sections);
  });
});
