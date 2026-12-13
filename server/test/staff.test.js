import { env } from 'cloudflare:test';
import { describe, it, expect, vi, afterEach } from 'vitest';
import worker from '../index.js';
import { client, logLine } from './helpers.js';
import { STAFF, SESSION_COOKIE } from '../../src/net/protocol.js';
import { offend } from '../autoban.js';
import { flushAlerts, payload } from '../alerts.js';
import { ALERTS } from '../modconfig.js';

const ORIGIN = 'https://ubcsim.test';
const HOOK = 'https://discord.test/api/webhooks/9/mod';
const ADMIN = { Authorization: 'Bearer test-admin-key-0123456789' };
const H = 3600e3, D = 24 * H;
let ips = 0;

const hooked = (respond = () => new Response(null, { status: 204 })) => {
  const sent = [];
  const real = globalThis.fetch;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    if (String(url) !== HOOK) return real(url, init);
    const body = JSON.parse(init.body);
    Object.defineProperty(body, 'line', { value: body.embeds ? logLine(body) : body.content });
    sent.push(body);
    return respond();
  });
  return sent;
};

async function account(name, role = null, overrides = {}) {
  const c = client(ORIGIN, overrides);
  const ip = 'fd00::5f:' + (++ips).toString(16), raw = c.call;
  c.call = (method, path, o = {}) => raw(method, path, { ...o, headers: { 'CF-Connecting-IP': ip, ...o.headers } });
  c.id = (await c.call('POST', '/api/session')).data.account.id;
  if (role) await env.DB.prepare('UPDATE accounts SET role = ? WHERE id = ?').bind(role, c.id).run();
  expect((await c.call('PUT', '/api/profile', { body: { name } })).status).toBe(200);
  c.code = (await c.call('GET', '/api/friends')).data.code;
  return c;
}
const act = (c, body) => c.call('POST', '/api/admin/bans', { body });
const key = (method, path, body) => client(ORIGIN).call(method, '/api/admin/' + path, { body, headers: ADMIN });
const report = (c, them, lines, reason = 'harassment', note) => c.call('POST', '/api/report', { body: { code: them.code, reason, note, lines } });

afterEach(() => vi.restoreAllMocks());

describe('staff roles', () => {
  it('lets each role do what STAFF.can allows and refuses the rest', async () => {
    const helper = await account('Hal Helper', 'helper'), mod = await account('Moe Mod', 'mod'), admin = await account('Ada Admin', 'admin');
    const t = await account('Target One');
    const s = async (c, body) => (await act(c, { code: t.code, ...body })).status;

    expect(await s(helper, { action: 'mute', ms: H })).toBe(201);
    expect(await s(helper, { action: 'mute', ms: 2 * H })).toBe(403);
    expect(await s(helper, { action: 'mute' })).toBe(403);
    expect(await s(helper, { action: 'unmute' })).toBe(403);
    expect(await s(helper, { action: 'timeout', ms: H })).toBe(403);
    expect(await s(helper, { action: 'ban' })).toBe(403);
    expect((await helper.call('GET', '/api/admin/players?q=Tar')).status).toBe(403);

    expect(await s(mod, { action: 'mute', ms: 7 * D })).toBe(201);
    expect(await s(mod, { action: 'mute' })).toBe(403);
    expect(await s(mod, { action: 'unmute' })).toBe(200);
    expect(await s(mod, { action: 'timeout', ms: 8 * D })).toBe(403);
    expect(await s(mod, { action: 'timeout', ms: 7 * D })).toBe(201);
    expect(await s(mod, { action: 'unban' })).toBe(200);
    expect(await s(mod, { action: 'ban' })).toBe(403);
    expect(await s(mod, { action: 'ban', ms: H })).toBe(403);

    expect(await s(admin, { action: 'ban', quiet: true })).toBe(201);
    expect(await s(mod, { action: 'unban' })).toBe(403);
    expect(await s(admin, { action: 'unban' })).toBe(200);
    expect(await s(admin, { action: 'mute' })).toBe(201);
    expect(await s(admin, { action: 'unmute' })).toBe(200);

    const { results } = await env.DB.prepare('SELECT actor, role, action FROM staff_actions WHERE target = ? ORDER BY id').bind(t.id).all();
    expect(results.map((r) => [r.actor, r.role, r.action])).toEqual([
      [helper.id, 'helper', 'mute'], [mod.id, 'mod', 'mute'], [mod.id, 'mod', 'unmute'], [mod.id, 'mod', 'timeout'], [mod.id, 'mod', 'unban'],
      [admin.id, 'admin', 'ban'], [admin.id, 'admin', 'unban'], [admin.id, 'admin', 'mute'], [admin.id, 'admin', 'unmute'],
    ]);
  });

  it('never lets a role act on a peer or anyone above it', async () => {
    const h1 = await account('Helper A', 'helper'), h2 = await account('Helper B', 'helper');
    const m1 = await account('Mod A', 'mod'), m2 = await account('Mod B', 'mod');
    const a1 = await account('Admin A', 'admin'), a2 = await account('Admin B', 'admin');
    const s = async (c, them, body) => (await act(c, { code: them.code, ...body })).status;
    for (const [c, them] of [[h1, h2], [h1, m1], [h1, a1], [m1, m2], [m1, a1], [a1, a2]]) {
      expect(await s(c, them, { action: 'mute', ms: 60000 }), c.code + '>' + them.code).toBe(403);
    }
    expect(await s(m1, h1, { action: 'timeout', ms: H })).toBe(201);
    expect(await s(a1, m1, { action: 'mute', ms: H })).toBe(201);
    expect(await s(a1, a1, { action: 'mute', ms: H })).toBe(400);
    expect((await act(m1, { code: a2.code, action: 'mute', ms: H })).data.error).toBe('staff');
  });

  it('refuses actions past the hourly cap, logs the hit and alerts Discord once', async () => {
    const sent = hooked();
    const helper = await account('Busy Helper', 'helper', { DISCORD_WEBHOOK_URL: HOOK });
    const t = await account('Cap Target');
    for (let i = 0; i < STAFF.caps.helper; i++) expect((await act(helper, { code: t.code, action: 'mute', ms: 60000 })).status).toBe(201);
    const over = await act(helper, { code: t.code, action: 'mute', ms: 60000 });
    expect([over.status, over.data.error]).toEqual([429, 'cap']);
    expect((await act(helper, { code: t.code, action: 'mute', ms: 60000 })).status).toBe(429);
    const caps = sent.filter((p) => p.line.startsWith('**Action cap**'));
    expect(caps).toHaveLength(1);
    expect(caps[0].line).toContain('Busy Helper');
    expect(caps[0].line).toContain('helper');
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM staff_actions WHERE actor = ? AND action = 'cap'").bind(helper.id).first('n'))).toBe(2);
    await env.DB.prepare('UPDATE staff_actions SET at = at - ? WHERE actor = ?').bind(H, helper.id).run();
    expect((await act(helper, { code: t.code, action: 'mute', ms: 60000 })).status).toBe(201);
    expect((await act(client(ORIGIN), { code: t.code })).status).toBe(404);
    for (let i = 0; i < STAFF.caps.mod + 2; i++) expect((await key('POST', 'bans', { code: t.code, action: 'mute', ms: 60000 })).status).toBe(201);
  });

  it('lets only an admin promote and demote, below admin; the key alone makes admins', async () => {
    const admin = await account('Root Admin', 'admin'), mod = await account('Some Mod', 'mod'), helper = await account('Some Helper', 'helper');
    const p = await account('Promo Player');
    const set = (c, who, role) => c.call('POST', '/api/admin/role', { body: { code: who.code, role } });
    expect((await set(mod, p, 'helper')).status).toBe(403);
    expect((await set(helper, p, 'helper')).status).toBe(403);
    expect((await set(p, p, 'helper')).status).toBe(403);
    expect((await set(admin, p, 'admin')).status).toBe(403);
    expect((await set(admin, p, 'boss')).status).toBe(400);
    expect((await set(admin, p, 'mod')).data.role).toBe('mod');
    expect((await p.call('POST', '/api/session')).data.account.role).toBe('mod');
    const s = (await client(ORIGIN).call('POST', '/api/session')).data;
    expect(s.roles[p.code]).toBe('mod');
    expect(s.roles[admin.code]).toBe('admin');
    expect(s.staff).toContain(admin.code);
    expect(s.staff).not.toContain(p.code);
    expect((await set(admin, p, null)).data.role).toBeNull();
    expect((await p.call('POST', '/api/session')).data.account.role).toBeUndefined();
    const other = await account('Other Admin', 'admin');
    expect((await set(admin, other, null)).status).toBe(403);
    expect((await key('POST', 'role', { code: p.code, role: 'admin' })).data.role).toBe('admin');
    expect((await key('POST', 'role', { code: p.code, role: null })).data.role).toBeNull();
    const log = await env.DB.prepare("SELECT actor, role, detail FROM staff_actions WHERE action = 'role' AND target = ? ORDER BY id").bind(p.id).all();
    expect(log.results.map((r) => [r.actor, r.role, JSON.parse(r.detail).to])).toEqual([[admin.id, 'admin', 'mod'], [admin.id, 'admin', null], ['key', 'admin', 'admin'], ['key', 'admin', null]]);
  });

  it('exempts staff names from the staff name rule', async () => {
    const m = await account('Plain Mod', 'mod'), p = await account('Plain Player');
    expect((await m.call('PUT', '/api/profile', { body: { name: 'Moderator Moe' } })).status).toBe(200);
    expect((await p.call('PUT', '/api/profile', { body: { name: 'Moderator Moe' } })).status).toBe(400);
  });
});

describe('mod panel routes', () => {
  it('gates each route by role', async () => {
    const helper = await account('Gate Helper', 'helper'), mod = await account('Gate Mod', 'mod'), admin = await account('Gate Admin', 'admin'), p = await account('Gate Player');
    const t = await account('Gate Target');
    const routes = [
      ['GET', '/api/admin/queue', null, 'helper'],
      ['GET', '/api/admin/reports', null, 'helper'],
      ['POST', '/api/admin/queue', { code: t.code, action: 'dismiss' }, 'mod'],
      ['GET', '/api/admin/bans?page=0&active=1', null, 'mod'],
      ['GET', '/api/admin/autoban?page=0', null, 'mod'],
      ['GET', '/api/admin/audit?page=0', null, 'mod'],
      ['POST', '/api/admin/role', { code: t.code, role: null }, 'admin'],
      ['GET', '/api/admin/feedback', null, 'admin'],
    ];
    for (const [m, path, body, min] of routes) {
      for (const [c, role] of [[helper, 'helper'], [mod, 'mod'], [admin, 'admin']]) {
        const want = STAFF.roles.indexOf(role) >= STAFF.roles.indexOf(min);
        const st = (await c.call(m, path, { body: body ?? undefined })).status;
        expect(want ? st < 300 : st === 403, role + ' ' + m + ' ' + path + ' ' + st).toBe(true);
      }
      expect((await p.call(m, path, { body: body ?? undefined })).status).toBe(403);
      expect((await client(ORIGIN).call(m, path, { body: body ?? undefined })).status).toBe(404);
    }
    expect((await key('POST', 'autoban', { action: 'confirm', id: 0 })).status).toBe(404);
  });

  it('sends a player\'s account id only to staff who may see ids, in the profile and the Mod app reads', async () => {
    const player = await account('Plain Player'), helper = await account('Id Helper', 'helper'), mod = await account('Id Mod', 'mod'), admin = await account('Id Admin', 'admin');
    const t = await account('Id Target');
    await report(player, t, ['spam line'], 'spam');
    for (const [c, sees] of [[player, false], [helper, false], [mod, true], [admin, true]]) {
      const r = await c.call('GET', '/api/player?code=' + t.code);
      expect(r.status).toBe(200);
      expect(r.data.code).toBe(t.code);
      expect(r.data.id, 'profile read by ' + (await c.call('GET', '/api/friends')).data.code).toBe(sees ? t.id : undefined);
      expect(JSON.stringify(r.data).includes(t.id)).toBe(sees);
    }
    for (const [c, sees] of [[helper, false], [mod, true], [admin, true]]) {
      const q = (await c.call('GET', '/api/admin/queue')).data.players.find((x) => x.code === t.code);
      expect(q.id).toBe(sees ? t.id : undefined);
      const f = (await c.call('GET', '/api/admin/find?q=' + t.code)).data.players.find((x) => x.code === t.code);
      expect(f.id).toBe(sees ? t.id : undefined);
    }
    expect((await key('GET', 'find?q=' + t.code)).data.players[0].id).toBe(t.id);
  });

  it('queues open reports by player, closes them, and pages the active list, autoban and audit', async () => {
    const mod = await account('Queue Mod', 'mod');
    const a = await account('Reporter A'), b = await account('Reporter B'), bad = await account('Queue Troll');
    await report(a, bad, ['first line', 'second line']);
    await report(b, bad, ['second line', 'third line'], 'spam', 'floods global chat');
    const q = (await mod.call('GET', '/api/admin/queue')).data;
    const row = q.players.find((x) => x.code === bad.code);
    expect((await mod.call('GET', '/api/admin/queue?focus=' + bad.code)).data.players).toEqual([row]);
    expect((await mod.call('GET', '/api/admin/queue?focus=' + a.code)).data.players).toEqual([]);
    expect((await a.call('GET', '/api/admin/queue?focus=' + bad.code)).status).toBe(403);
    expect(row).toMatchObject({ name: 'Queue Troll', reports: 2, reporters: 2, muted: 0, banned: 0, notes: ['floods global chat'] });
    expect(row.reasons).toEqual(expect.arrayContaining([['harassment', 1], ['spam', 1]]));
    expect(row.lines).toEqual(['first line', 'second line', 'third line']);
    expect((await act(mod, { code: bad.code, action: 'timeout', ms: H })).status).toBe(201);
    expect((await mod.call('GET', '/api/admin/queue')).data.players.find((x) => x.code === bad.code).banned).toBeGreaterThan(Date.now());
    expect((await mod.call('POST', '/api/admin/queue', { body: { code: bad.code, action: 'resolve' } })).data.closed).toBe(2);
    expect((await mod.call('GET', '/api/admin/queue')).data.players.find((x) => x.code === bad.code)).toBeUndefined();

    const active = (await mod.call('GET', '/api/admin/bans?page=0&active=1')).data;
    expect(active.bans.every((x) => x.active)).toBe(true);
    expect(active.bans.length).toBeLessThanOrEqual(STAFF.page);
    expect(active.bans.find((x) => x.code === bad.code)).toBeTruthy();

    const audit = (await mod.call('GET', '/api/admin/audit?page=0')).data;
    expect(audit.actions.slice(0, 2).map((x) => [x.action, x.actor_code, x.target_code, x.role])).toEqual([['resolve', mod.code, bad.code, 'mod'], ['timeout', mod.code, bad.code, 'mod']]);
    for (let i = 0; i < STAFF.page + 1; i++) await env.DB.prepare("INSERT INTO staff_actions (at, actor, role, action) VALUES (?, 'key', 'admin', 'filler')").bind(Date.now()).run();
    const p0 = (await mod.call('GET', '/api/admin/audit?page=0')).data, p1 = (await mod.call('GET', '/api/admin/audit?page=1')).data;
    expect([p0.actions.length, p0.more, p1.page]).toEqual([STAFF.page, true, 1]);
    expect(p1.actions[0].id).toBeLessThan(p0.actions[STAFF.page - 1].id);
  });

  it('lets a mod reverse an autoban step but only an admin confirm a review', async () => {
    const mod = await account('Auto Mod', 'mod'), admin = await account('Auto Admin', 'admin');
    const once = await account('One Time Troll'), bad = await account('Repeat Troll'), now = Date.now();
    const evade = (who, t) => offend(env, who.id, 'chat_evasion', { detail: { rule: 'slur' } }, t);
    const first = (await evade(once, now)).id;
    expect((await mod.call('POST', '/api/admin/autoban', { body: { action: 'reverse', id: first } })).data.reversed).toBe(first);
    await evade(bad, now - 2 * D);
    const review = await evade(bad, now);
    expect(review.action).toBe('review');
    const list = (await mod.call('GET', '/api/admin/autoban?page=0')).data;
    expect(list.actions.find((x) => x.id === review.id)).toBeTruthy();
    expect((await mod.call('GET', '/api/admin/autoban?focus=' + review.id)).data.actions.map((a) => a.id)).toEqual([review.id]);
    expect((await once.call('GET', '/api/admin/autoban?focus=' + review.id)).status).toBe(403);
    expect((await mod.call('POST', '/api/admin/autoban', { body: { action: 'confirm', id: review.id } })).status).toBe(403);
    expect((await admin.call('POST', '/api/admin/autoban', { body: { action: 'confirm', id: review.id } })).data.confirmed).toBe(review.id);
    const log = await env.DB.prepare("SELECT action, role FROM staff_actions WHERE target IN (?, ?) AND action IN ('reverse', 'confirm') ORDER BY id").bind(once.id, bad.id).all();
    expect(log.results).toEqual([{ action: 'reverse', role: 'mod' }, { action: 'confirm', role: 'admin' }]);
  });
});

describe('Discord alerts', () => {
  it('sends one message per reported player per batch window, masked, without IPs or emails', async () => {
    const sent = hooked();
    const a = await account('Alert A', null, { DISCORD_WEBHOOK_URL: HOOK }), b = await account('Alert B', null, { DISCORD_WEBHOOK_URL: HOOK });
    const bad = await account('Mouthy', null);
    await env.DB.prepare("UPDATE accounts SET email = 'secret-person@example.com' WHERE id = ?").bind(bad.id).run();
    expect((await report(a, bad, ['hello', 'you fucking faggot'], 'harassment', 'he is a fucking creep @everyone ' + 'x'.repeat(200))).status).toBe(201);
    expect((await report(b, bad, ['more abuse'], 'hate')).status).toBe(201);
    const reports = sent.filter((p) => p.line.startsWith('**Report**'));
    expect(reports).toHaveLength(1);
    const [p] = reports;
    expect(Object.keys(p).sort()).toEqual(['allowed_mentions', 'content', 'embeds', 'username']);
    expect(p.allowed_mentions).toEqual({ parse: [] });
    expect(p.line).toContain('Mouthy (' + bad.code + ')');
    expect(p.line).toContain('· Harassment/bullying ·');
    expect(p.line).toMatch(/note: "he is a f(\\\*)+ creep @\u200beveryone x+…"/);
    expect(p.line).not.toMatch(/faggot|fucking/i);
    expect(p.line).toMatch(/· Review lines in Reports$/);
    expect(p.embeds[0]).toMatchObject({ title: 'Open Reports', url: ALERTS.origin + '/?mod=reports&focus=' + bad.code });
    expect(p.embeds[0].url).not.toMatch(/localhost|workers\.dev|127\.0/);
    expect(JSON.stringify(sent)).not.toMatch(/hello|more abuse|you f/);
    expect(p.line).not.toContain('example.com');
    expect(p.line).not.toMatch(/fd00:|\d+\.\d+\.\d+\.\d+/);

    await flushAlerts({ ...env, DISCORD_WEBHOOK_URL: HOOK });
    expect(sent.filter((x) => x.line.startsWith('**Report**'))).toHaveLength(1);
    await flushAlerts({ ...env, DISCORD_WEBHOOK_URL: HOOK }, Date.now() + ALERTS.reportMs + 1);
    const after = sent.filter((x) => x.line.startsWith('**Report**'));
    expect(after).toHaveLength(2);
    expect(after[1].embeds[0].url).toBe(p.embeds[0].url);
    expect(after[1].line).toContain('2 reports, 2 reporters');
    expect(after[1].line).toMatch(/Hate speech, Harassment\/bullying|Harassment\/bullying, Hate speech/);
  });

  it('alerts staff bans and timeouts, autoban bans and reviews, and masks a slur name', async () => {
    const sent = hooked();
    const hooks = { ...env, DISCORD_WEBHOOK_URL: HOOK };
    const mod = await account('Alert Mod', 'mod', { DISCORD_WEBHOOK_URL: HOOK }), t = await account('Timed Out');
    expect((await act(mod, { code: t.code, action: 'timeout', ms: D, reason: 'spam' })).status).toBe(201);
    expect(sent.at(-1).line).toBe('**Timeout** Timed Out (' + t.code + ') · 1 d · spam · by Alert Mod \\(' + mod.code + ', mod\\)');
    expect((await act(mod, { code: t.code, action: 'mute', ms: H })).status).toBe(201);
    expect(sent).toHaveLength(2);
    expect(sent.at(-1).line).toBe('**Mute** Timed Out (' + t.code + ') · 1 h · by Alert Mod \\(' + mod.code + ', mod\\)');

    const bad = await account('Slur Guy');
    await env.DB.prepare("UPDATE accounts SET name = 'faggot99' WHERE id = ?").bind(bad.id).run();
    const at = Date.now();
    for (let i = 0; i < 4; i++) await offend(hooks, bad.id, 'slur', { detail: { where: 'room' } }, at);
    expect(sent.at(-1).line).toMatch(/^\*\*Autoban\*\* f\*\*\* \(/);
    expect(sent.at(-1).line).toContain('1 d ban');
    for (let i = 0; i < 4; i++) await offend(hooks, bad.id, 'slur', { detail: { where: 'room' } }, at + 2 * D);
    expect(sent.at(-1).line).toMatch(/^\*\*Autoban review\*\*/);
    const id = await env.DB.prepare("SELECT id FROM mod_actions WHERE account_id = ? AND action = 'review'").bind(bad.id).first('id');
    expect(sent.at(-1).embeds[0].url).toBe(ALERTS.origin + '/?mod=auto&focus=' + id);
    expect(sent.every((p) => !/faggot/.test(p.line))).toBe(true);
  });

  it('never holds up or fails the request when Discord is down or slow', async () => {
    let hung = 0;
    const real = globalThis.fetch;
    vi.spyOn(globalThis, 'fetch').mockImplementation((url, init) => (String(url) === HOOK ? (hung++, new Promise(() => {})) : real(url, init)));
    const a = await account('Slow A'), bad = await account('Slow Target');
    const waits = [];
    const res = await worker.fetch(new Request(ORIGIN + '/api/report', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: SESSION_COOKIE + '=' + a.jar.token, 'CF-Connecting-IP': 'fd00::77' },
      body: JSON.stringify({ code: bad.code, reason: 'spam', lines: ['x'] }),
    }), { ...env, DISCORD_WEBHOOK_URL: HOOK }, { waitUntil: (p) => waits.push(p), passThroughOnException() {} });
    expect(res.status).toBe(201);
    expect(hung).toBe(1);
    expect(waits).toHaveLength(1);
    vi.restoreAllMocks();
    vi.spyOn(globalThis, 'fetch').mockImplementation((url, init) => (String(url) === HOOK ? Promise.reject(new Error('down')) : real(url, init)));
    const b = await account('Down B', null, { DISCORD_WEBHOOK_URL: HOOK }), bad2 = await account('Down Target');
    expect((await report(b, bad2, ['y'])).status).toBe(201);
    const big = payload('needs', 'x'.repeat(5000), ['y'.repeat(5000)]);
    expect(big.content.length).toBeLessThanOrEqual(2000);
    expect(big.embeds[0].description.length).toBeLessThanOrEqual(4096);
  });
});
