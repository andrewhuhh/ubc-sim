import { env } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import worker from '../index.js';
import { client, established } from './helpers.js';
import { SESSION_COOKIE, RT, PRESENCE } from '../../src/net/protocol.js';
import { offend, score, LADDER } from '../autoban.js';

const ORIGIN = 'https://ubcsim.test';
const ADMIN = { Authorization: 'Bearer test-admin-key-0123456789' };
const MIN = 60e3, HOUR = 3600e3, DAY = 86400e3;
const until = async (fn, ms = 2000) => {
  for (let waited = 0; ; waited += 10) {
    const v = await fn();
    if (v) return v;
    if (waited >= ms) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 10));
  }
};

async function account(name, old = true) {
  const c = client(ORIGIN);
  c.id = (await c.call('POST', '/api/session')).data.account.id;
  if (old) await established(c.id);
  await c.call('PUT', '/api/profile', { body: { name } });
  c.code = (await c.call('GET', '/api/friends')).data.code;
  return c;
}

const admin = (method, path, body) => client(ORIGIN).call(method, '/api/admin/' + path, { body, headers: ADMIN });
const actions = (id) => env.DB.prepare('SELECT * FROM mod_actions WHERE account_id = ? ORDER BY id').bind(id).all().then((r) => r.results);
const activeBan = (id, now) => env.DB.prepare('SELECT * FROM bans WHERE account_id = ? AND lifted_at IS NULL AND (expires_at IS NULL OR expires_at > ?) ORDER BY id DESC LIMIT 1').bind(id, now).first();

describe('autoban score', () => {
  it('halves offences every half-life and forgets them past the lookback', async () => {
    const a = await account('Ann');
    const t0 = Date.now() - 2 * DAY;
    await offend(env, a.id, 'flood', {}, t0);
    expect((await score(env, a.id, t0)).own).toBeCloseTo(1);
    expect((await score(env, a.id, t0 + LADDER.halfLife)).own).toBeCloseTo(0.5);
    expect((await score(env, a.id, t0 + LADDER.lookback + 1)).own).toBe(0);
  });

  it('weighs offences double on a VPN session', async () => {
    const a = await account('Ann');
    await env.DB.prepare('UPDATE sessions SET vpn = 1 WHERE account_id = ?').bind(a.id).run();
    const t = Date.now();
    await offend(env, a.id, 'flood', {}, t);
    expect((await score(env, a.id, t)).own).toBeCloseTo(LADDER.vpnWeight * LADDER.points.flood);
  });

  it('counts flooding at most once a minute', async () => {
    const a = await account('Ann');
    const t = Date.now();
    for (let i = 0; i < 5; i++) await offend(env, a.id, 'flood', {}, t + i * 1000);
    await offend(env, a.id, 'flood', {}, t + LADDER.every + 1);
    expect(await env.DB.prepare('SELECT COUNT(*) AS n FROM offences WHERE account_id = ?').bind(a.id).first('n')).toBe(2);
  });
});

describe('autoban ladder', () => {
  it('warns, mutes for 10 minutes, then an hour, then bans for a day, each step once', async () => {
    const a = await account('Ann');
    const pres = (await worker.fetch(new Request(ORIGIN + PRESENCE.path, { headers: { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + a.jar.token } }), env)).webSocket;
    const got = [];
    pres.accept();
    pres.addEventListener('message', (e) => got.push(JSON.parse(e.data)));
    await new Promise((r) => setTimeout(r, 50));
    const t = Date.now();
    expect(await offend(env, a.id, 'slur', {}, t)).toMatchObject({ action: 'warn' });
    await until(() => got.some((m) => m[0] === '!' && m[1].k === 'warn'));
    expect(await offend(env, a.id, 'slur', {}, t + 1000)).toMatchObject({ action: 'mute', ms: 10 * MIN });
    expect(await env.DB.prepare('SELECT kind, actor, expires_at FROM bans WHERE account_id = ? ORDER BY id DESC LIMIT 1').bind(a.id).first()).toEqual({ kind: 'mute', actor: 'auto', expires_at: t + 1000 + 10 * MIN });
    expect(await offend(env, a.id, 'flood', {}, t + 2000)).toBe(null);
    expect(await offend(env, a.id, 'slur', {}, t + 3000)).toMatchObject({ action: 'mute', ms: HOUR });
    const ban = await offend(env, a.id, 'slur', {}, t + 4000);
    expect(ban).toMatchObject({ action: 'ban', ms: DAY });
    expect((await activeBan(a.id, t + 5000)).expires_at).toBe(t + 4000 + DAY);
    expect((await actions(a.id)).map((m) => m.action)).toEqual(['warn', 'mute', 'mute', 'ban']);
    pres.close(1000);
  });

  it('flags a second automatic ban within 30 days for review instead of making it permanent', async () => {
    const a = await account('Ann');
    const t = Date.now() - 3 * DAY;
    await offend(env, a.id, 'chat_evasion', { detail: { rule: 'slur' } }, t);
    const second = await offend(env, a.id, 'chat_evasion', { detail: { rule: 'slur' } }, t + 2 * DAY);
    expect(second).toMatchObject({ action: 'review', ms: DAY });
    const ban = await activeBan(a.id, t + 2 * DAY + 1);
    expect(ban.expires_at).toBe(t + 2 * DAY + DAY);
  });

  it('bans for a day straight away for evading the slur filter; milder evasion only scores', async () => {
    const a = await account('Ann'), b = await account('Bo');
    const t = Date.now();
    expect(await offend(env, a.id, 'name_evasion', { detail: { rule: 'hate', why: 'normalised' } }, t)).toMatchObject({ action: 'ban', ms: DAY });
    expect(await offend(env, b.id, 'chat_evasion', { detail: { rule: 'profanity' } }, t)).toBe(null);
    expect((await score(env, b.id, t)).own).toBeCloseTo(LADDER.points.evasion.profanity);
  });

  it('never goes past a mute on reports alone, and counts each established reporter once', async () => {
    const a = await account('Ann');
    const fresh = await account('New', false);
    await fresh.call('POST', '/api/report', { body: { code: a.code, reason: 'harassment', lines: ['hey'] } });
    await fresh.call('POST', '/api/report', { body: { code: a.code, reason: 'harassment', lines: ['hey'] } });
    expect((await score(env, a.id)).reports).toBe(0);
    for (let i = 0; i < 12; i++) {
      const r = await account('R' + i);
      expect((await r.call('POST', '/api/report', { body: { code: a.code, reason: 'harassment', lines: ['hey'] } })).status).toBe(201);
      if (i === 0) expect((await r.call('POST', '/api/report', { body: { code: a.code, reason: 'harassment', lines: ['again'] } })).status).toBe(201);
    }
    expect((await score(env, a.id)).reports).toBe(12 * LADDER.reports.each);
    const steps = (await actions(a.id)).map((m) => m.action);
    expect(steps).toEqual(['warn', 'mute', 'mute']);
    expect((await activeBan(a.id, Date.now())).kind).toBe('mute');
  });
});

describe('chat offences', () => {
  it('scores a plain slur in room chat and a direct message, and bans a disguised one for a day', async () => {
    const a = await account('Ann'), b = await account('Bo'), e = await account('Eve');
    const room = 'ab-' + crypto.randomUUID().slice(0, 8);
    const ws = (await worker.fetch(new Request(ORIGIN + RT.path + '?room=' + room, { headers: { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + a.jar.token } }), env)).webSocket;
    const got = [];
    ws.accept();
    ws.addEventListener('message', (m) => typeof m.data === 'string' && got.push(JSON.parse(m.data)));
    await until(() => got.find((m) => m[0] === 'w'));
    ws.send(JSON.stringify([0, ['h', 'id-ann', 'Ann', { top: 'tee' }, [0, 0, 1, 0, 0, 0, 0, 0], 0, null]]));
    ws.send(JSON.stringify([0, ['e', 'chat', 'you nigger']]));
    await until(() => env.DB.prepare("SELECT 1 FROM offences WHERE account_id = ? AND kind = 'slur'").bind(a.id).first());
    expect((await a.call('POST', '/api/messages', { body: { to: b.code, body: 'kike' } })).status).toBe(201);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM offences WHERE account_id = ? AND kind = 'slur'").bind(a.id).first('n')).toBe(2);
    expect((await actions(a.id)).map((m) => m.action)).toEqual(['warn', 'mute']);
    ws.close(1000);

    expect((await e.call('POST', '/api/messages', { body: { to: b.code, body: 'k1ke' } })).status).toBe(201);
    expect((await actions(e.id)).map((m) => [m.action, m.ms])).toEqual([['ban', DAY]]);
    expect((await e.call('GET', '/api/friends')).status).toBe(403);
  });
});

describe('solicit offences', () => {
  it('scores a solicitation in a direct message 3 points, replaces the line, and records it as evasion when disguised', async () => {
    const a = await account('Ann'), b = await account('Bo'), e = await account('Eve');
    const r = await a.call('POST', '/api/messages', { body: { to: b.code, body: 'who wanna fuk' } });
    expect(r.status).toBe(201);
    expect(r.data.message?.body ?? r.data.body).not.toMatch(/fuk/);
    const row = await env.DB.prepare("SELECT points, detail FROM offences WHERE account_id = ? AND kind = 'solicit'").bind(a.id).first();
    expect(row.points).toBe(3);
    expect(JSON.parse(row.detail).where).toBe('dm');
    expect((await actions(a.id)).map((m) => m.action)).toEqual(['warn']);
    await e.call('POST', '/api/messages', { body: { to: b.code, body: 'wh0 w4nna f u k' } });
    const ev = await env.DB.prepare("SELECT points, detail FROM offences WHERE account_id = ? AND kind = 'chat_evasion'").bind(e.id).first();
    expect([ev.points, JSON.parse(ev.detail).rule]).toEqual([3, 'solicit']);
  });
});

describe('mod-admin', () => {
  it('lists automatic actions, reverses a ban and starts the ladder over, and confirms a review as permanent', async () => {
    const a = await account('Ann'), b = await account('Bo');
    const t = Date.now();
    await offend(env, a.id, 'chat_evasion', { detail: { rule: 'slur' } }, t);
    expect((await a.call('GET', '/api/friends')).status).toBe(403);
    const { actions: list } = (await admin('GET', 'autoban')).data;
    const mine = list.find((m) => m.account_id === a.id);
    expect(mine).toMatchObject({ action: 'ban', code: a.code, name: 'Ann' });
    expect((await admin('POST', 'autoban', { action: 'reverse', id: mine.id })).data).toEqual({ reversed: mine.id });
    expect((await a.call('GET', '/api/friends')).status).toBe(200);
    expect((await score(env, a.id)).own).toBe(0);
    expect((await admin('POST', 'autoban', { action: 'reverse', id: mine.id })).status).toBe(409);

    await offend(env, b.id, 'chat_evasion', { detail: { rule: 'slur' } }, t - 2 * DAY);
    await offend(env, b.id, 'chat_evasion', { detail: { rule: 'hate' } }, t);
    const open = (await admin('GET', 'autoban?open=1')).data.actions;
    const review = open.find((m) => m.account_id === b.id);
    expect(review.action).toBe('review');
    expect((await admin('POST', 'autoban', { action: 'confirm', id: review.id })).status).toBe(200);
    expect((await activeBan(b.id, t + 400 * DAY)).expires_at).toBe(null);
    expect((await admin('GET', 'autoban?open=1')).data.actions.some((m) => m.id === review.id)).toBe(false);
  });
});
