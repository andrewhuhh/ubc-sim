import { env } from 'cloudflare:test';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { client } from './helpers.js';
import { ROUTES } from '../api.js';
import { hubsFor } from '../hubzone.js';
import { loadAccount } from '../session.js';
import { STAFF, staffRank, staffCan } from '../../src/net/protocol.js';

const ORIGIN = 'https://ubcsim.test';
const ADMIN = { Authorization: 'Bearer test-admin-key-0123456789' };
const EMAIL = 'contrib.tester@example.test';

async function account(name, role = null) {
  const c = client(ORIGIN);
  c.id = (await c.call('POST', '/api/session')).data.account.id;
  if (role) await env.DB.prepare('UPDATE accounts SET role = ? WHERE id = ?').bind(role, c.id).run();
  expect((await c.call('PUT', '/api/profile', { body: { name } })).status).toBe(200);
  c.code = (await c.call('GET', '/api/friends')).data.code;
  return c;
}
const byKey = (body) => client(ORIGIN).call('POST', '/api/admin/contributor', { body, headers: ADMIN });
const flag = (id) => env.DB.prepare('SELECT contributor FROM accounts WHERE id = ?').bind(id).first('contributor');
const auditRows = (id) => env.DB.prepare("SELECT actor, role, detail FROM staff_actions WHERE action = 'contributor' AND target = ? ORDER BY id").bind(id).all().then((r) => r.results);

afterEach(() => vi.restoreAllMocks());

describe('contributor badge', () => {
  it('lets an admin set and clear it by code and by email, and refuses mods, helpers and players', async () => {
    const logs = [];
    for (const m of ['log', 'info', 'warn', 'error']) vi.spyOn(console, m).mockImplementation((...a) => logs.push(a.map(String).join(' ')));
    const admin = await account('Ada Admin', 'admin'), mod = await account('Moe Mod', 'mod'), helper = await account('Hal Helper', 'helper'), player = await account('Pat Player');
    const t = await account('Ella Contrib');
    await env.DB.prepare('UPDATE accounts SET email = ? WHERE id = ?').bind(EMAIL, t.id).run();

    for (const c of [mod, helper, player, t]) {
      expect((await c.call('POST', '/api/admin/contributor', { body: { code: t.code, on: true } })).status).toBe(403);
      expect((await c.call('POST', '/api/admin/contributor', { body: { email: EMAIL, on: true } })).status).toBe(403);
    }
    expect((await client(ORIGIN).call('POST', '/api/admin/contributor', { body: { code: t.code, on: true } })).status).toBe(404);
    expect(await flag(t.id)).toBe(0);

    const a = await admin.call('POST', '/api/admin/contributor', { body: { code: t.code, on: true } });
    expect(a.status).toBe(200);
    expect(a.data).toEqual({ code: t.code, name: 'Ella Contrib', contributor: true });
    expect(await flag(t.id)).toBe(1);
    expect((await admin.call('POST', '/api/admin/contributor', { body: { code: t.code, on: false } })).data.contributor).toBe(false);
    expect(await flag(t.id)).toBe(0);

    const b = await byKey({ email: '  Contrib.Tester@Example.test ', on: true });
    expect(b.status).toBe(200);
    expect(b.data).toEqual({ code: t.code, name: 'Ella Contrib', contributor: true });
    expect(await flag(t.id)).toBe(1);
    expect((await byKey({ email: EMAIL, on: true })).data.contributor).toBe(true);
    const c = await byKey({ email: EMAIL, on: false });
    expect(c.data).toEqual({ code: t.code, name: 'Ella Contrib', contributor: false });
    expect(await flag(t.id)).toBe(0);
    expect((await byKey({ code: t.code, on: true })).data.contributor).toBe(true);

    expect((await byKey({ email: 'nobody@example.test', on: true })).status).toBe(404);
    expect((await byKey({ email: 'not an email', on: true })).status).toBe(400);
    expect((await byKey({ code: t.code })).status).toBe(400);
    expect((await byKey({ code: t.code, on: 'yes' })).status).toBe(400);
    expect((await byKey({ code: 'ZZZZZZZ', on: true })).status).toBe(404);

    const rows = await auditRows(t.id);
    expect(rows.map((r) => [r.actor, r.role, JSON.parse(r.detail).on])).toEqual([
      [admin.id, 'admin', true], [admin.id, 'admin', false], ['key', 'admin', true], ['key', 'admin', false], ['key', 'admin', true],
    ]);
    for (const r of rows) expect(r.detail.toLowerCase()).not.toContain('contrib.tester');
    for (const r of [a, b, c]) expect(JSON.stringify(r.data).toLowerCase()).not.toContain('contrib.tester');
    expect(logs.join('\n').toLowerCase()).not.toContain('contrib.tester');
  });

  it('grants nothing: no role, no staff route, and hubs only as any player gets them', async () => {
    const t = await account('Only Contrib'), mod = await account('Hub Mod', 'mod');
    expect((await byKey({ code: t.code, on: true })).status).toBe(200);
    const acct = await loadAccount(env, t.id);
    expect(acct.role).toBeUndefined();
    expect(acct.contributor).toBe(true);
    expect(staffRank(acct.role)).toBe(-1);
    for (const perm of new Set(Object.values(STAFF.can).flatMap(Object.keys))) expect(staffCan(acct.role, perm)).toBe(false);
    expect(STAFF.roles).not.toContain('contributor');
    expect(hubsFor({ HUBS: '1' }, acct.role)).toBe(true);
    expect(hubsFor({ HUBS: '' }, acct.role)).toBe(false);
    expect(hubsFor({ HUBS: '1' }, (await loadAccount(env, mod.id)).role)).toBe(true);

    const staffRoutes = Object.keys(ROUTES).filter((r) => r.split(' ')[1].startsWith('/api/admin/'));
    expect(staffRoutes.length).toBeGreaterThan(20);
    for (const r of staffRoutes) {
      const [m, path] = r.split(' ');
      const st = (await t.call(m, path, { body: m === 'GET' ? undefined : { code: t.code, on: true, role: 'admin', action: path.endsWith('/prints') ? 'approve' : 'mute' } })).status;
      expect(st, r).toBe(403);
    }
    const s = (await t.call('POST', '/api/session')).data;
    expect(s.account.role).toBeUndefined();
    expect(s.roles[t.code]).toBeUndefined();
    expect(s.staff).not.toContain(t.code);
    expect(s.contributors).toContain(t.code);
  });

  it('leaves every field old clients read unchanged and adds only contributors', async () => {
    const viewer = await account('Old Client'), staff = await account('Staff Contrib', 'admin'), t = await account('New Contrib');
    const before = (await viewer.call('POST', '/api/session')).data;
    const mine = (await t.call('POST', '/api/session')).data.account;
    await byKey({ code: t.code, on: true });
    await byKey({ code: staff.code, on: true });
    const after = (await viewer.call('POST', '/api/session')).data;
    expect(Object.keys(after).sort()).toEqual(Object.keys(before).sort());
    expect(after.staff).toEqual(before.staff);
    expect(after.roles).toEqual(before.roles);
    expect(after.account).toEqual(before.account);
    expect(before.contributors).not.toContain(t.code);
    expect(after.contributors).toEqual(expect.arrayContaining([t.code, staff.code]));
    expect(after.roles[staff.code]).toBe('admin');
    expect(after.staff).toContain(staff.code);
    const { contributor, ...rest } = (await t.call('POST', '/api/session')).data.account;
    expect(contributor).toBe(true);
    expect(rest).toEqual(mine);
    await byKey({ code: t.code, on: false });
    expect((await t.call('POST', '/api/session')).data.account.contributor).toBeUndefined();
    expect((await viewer.call('POST', '/api/session')).data.contributors).not.toContain(t.code);
  });
});
