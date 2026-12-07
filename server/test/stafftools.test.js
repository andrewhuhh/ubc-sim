import { env, runInDurableObject } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import worker from '../index.js';
import { client } from './helpers.js';
import { SESSION_COOKIE, RT, PRESENCE, BAN, STAFF } from '../../src/net/protocol.js';

const ORIGIN = 'https://ubcsim.test';
const ADMIN = { Authorization: 'Bearer test-admin-key-0123456789' };
const until = async (fn, ms = 3000) => {
  for (let waited = 0; ; waited += 10) {
    const v = await fn();
    if (v) return v;
    if (waited >= ms) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 10));
  }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const presenceObj = () => env.PRESENCE.get(env.PRESENCE.idFromName('global'));
let ips = 0;

async function account(name, role = null) {
  const c = client(ORIGIN);
  const ip = 'fd00::7a:' + (++ips).toString(16), raw = c.call;
  c.call = (method, path, o = {}) => raw(method, path, { ...o, headers: { 'CF-Connecting-IP': ip, ...o.headers } });
  c.id = (await c.call('POST', '/api/session')).data.account.id;
  if (role) await env.DB.prepare('UPDATE accounts SET role = ? WHERE id = ?').bind(role, c.id).run();
  await c.call('PUT', '/api/profile', { body: { name } });
  c.code = (await c.call('GET', '/api/friends')).data.code;
  return c;
}

const sock = (c, path) => worker.fetch(new Request(ORIGIN + path, { headers: { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + c.jar.token } }), env);

async function live(c, room = null) {
  const p = { c, got: [], closed: null };
  const res = await sock(c, PRESENCE.path);
  expect(res.status).toBe(101);
  p.pres = res.webSocket;
  p.pres.accept();
  p.pres.addEventListener('message', (e) => p.got.push(JSON.parse(e.data)));
  p.pres.addEventListener('close', (e) => { p.presClosed = e.code; });
  if (room) {
    const r = await sock(c, RT.path + '?room=' + room);
    expect(r.status).toBe(101);
    p.ws = r.webSocket;
    p.text = [];
    p.ws.accept();
    p.ws.addEventListener('message', (e) => { if (typeof e.data === 'string') p.text.push(JSON.parse(e.data)); });
    p.ws.addEventListener('close', (e) => { p.closed = e.code; });
    await until(() => p.text.find((m) => m[0] === 'w'));
  }
  p.where = (r, x, z) => p.pres.send(JSON.stringify(['p', r, x, z, 0]));
  return p;
}

const locate = (c, code, start) => c.call('POST', '/api/admin/locate', { body: { code, ...(start ? { start: true } : {}) } });
const kick = (c, code) => c.call('POST', '/api/admin/kick', { body: { code } });
const rows = (actor, action, target) => env.DB.prepare('SELECT * FROM staff_actions WHERE actor = ? AND action = ? AND target = ? ORDER BY id').bind(actor, action, target).all().then((r) => r.results);

describe('staff locate', () => {
  it('lets mods and admins locate any online player, refuses helpers and players, and logs each start', async () => {
    const helper = await account('Hal Help', 'helper'), mod = await account('Mo Mod', 'mod'), admin = await account('Ad Admin', 'admin');
    const plain = await account('Pat Player'), t = await account('Tara Target');
    const pt = await live(t);
    pt.where('world', 1234, -567);
    await until(() => runInDurableObject(presenceObj(), (o) => o.accts.get(t.id)?.x === 1234));

    expect((await locate(helper, t.code, true)).status).toBe(403);
    expect((await locate(plain, t.code, true)).status).toBe(403);
    expect((await plain.call('GET', '/api/admin/find?q=Tara')).status).toBe(403);
    expect(await rows(helper.id, 'locate', t.id)).toEqual([]);

    for (const c of [mod, admin]) {
      const r = await locate(c, t.code, true);
      expect(r.status).toBe(200);
      expect(r.data).toMatchObject({ code: t.code, name: 'Tara Target', room: 'world', x: 1234, z: -567, away: false });
      expect(r.data.id).toBeUndefined();
      const logged = await rows(c.id, 'locate', t.id);
      expect(logged).toHaveLength(1);
      expect(logged[0]).toMatchObject({ actor: c.id, role: c === mod ? 'mod' : 'admin', target: t.id, counted: 0 });
    }

    expect((await locate(mod, t.code)).status).toBe(200);
    expect(await rows(mod.id, 'locate', t.id)).toHaveLength(1);
    expect((await locate(mod, t.code, true)).status).toBe(200);
    expect(await rows(mod.id, 'locate', t.id)).toHaveLength(2);

    expect((await locate(mod, admin.code, true)).status).toBe(403);

    const audit = await admin.call('GET', '/api/admin/audit');
    expect(audit.data.actions.some((a) => a.action === 'locate' && a.target_code === t.code && a.actor_code === mod.code)).toBe(true);

    const found = await mod.call('GET', '/api/admin/find?q=' + t.code);
    expect(found.data.players[0]).toEqual({ code: t.code, name: 'Tara Target', role: null, online: true });
    pt.pres.close(1000);
  });

  it('answers offline for a player with no live tab, and ends once they go', async () => {
    const mod = await account('Mo Two', 'mod'), t = await account('Off Line');
    expect((await locate(mod, t.code, true)).data.error).toBe('offline');
    const pt = await live(t);
    pt.where('world', 5, 6);
    await until(async () => (await locate(mod, t.code)).status === 200);
    pt.pres.close(1000);
    await until(async () => (await locate(mod, t.code)).status === 404);
    expect((await mod.call('GET', '/api/admin/find?q=' + t.code)).data.players[0].online).toBe(false);
  });

  it('stops answering the moment the role is removed', async () => {
    const mod = await account('Mo Three', 'mod'), t = await account('Tracked');
    const pt = await live(t);
    pt.where('world', 10, 20);
    await until(async () => (await locate(mod, t.code, true)).status === 200);
    expect((await client(ORIGIN).call('POST', '/api/admin/role', { body: { code: mod.code, role: null }, headers: ADMIN })).status).toBe(200);
    const r = await locate(mod, t.code);
    expect(r.status).toBe(403);
    expect(r.data.x).toBeUndefined();
    pt.pres.close(1000);
  });

  it('never sends a non-friend position to a player, over presence or the API', async () => {
    const mod = await account('Mo Four', 'mod'), snoop = await account('Snoop'), t = await account('Private');
    const ps = await live(snoop), pm = await live(mod), pt = await live(t);
    ps.where('world', 0, 0);
    pm.where('world', 0, 0);
    pt.where('world', 777, 888);
    await until(async () => (await locate(mod, t.code, true)).status === 200);
    for (let i = 0; i < 3; i++) await locate(mod, t.code);
    expect((await locate(snoop, t.code, true)).status).toBe(403);
    ps.pres.send(JSON.stringify(['l', t.code]));
    await sleep(PRESENCE.tick + 300);
    for (const p of [ps, pm]) expect(JSON.stringify(p.got)).not.toContain(t.code);
    for (const p of [ps, pm, pt]) p.pres.close(1000);
  });
});

describe('staff kick', () => {
  it('lets helpers and up kick players below them, never peers, players or the target themselves', async () => {
    const helper = await account('Hal Kick', 'helper'), helper2 = await account('Hal Peer', 'helper'), mod = await account('Mo Kick', 'mod'), plain = await account('Pat Kick');
    const t = await account('Kick Me');
    expect((await kick(plain, t.code)).status).toBe(403);
    expect((await kick(helper, helper2.code)).status).toBe(403);
    expect((await kick(helper, mod.code)).status).toBe(403);
    expect((await kick(helper, helper.code)).status).toBe(400);
    expect((await kick(helper, t.code)).status).toBe(200);
    expect((await kick(mod, helper.code)).status).toBe(200);
    expect(await rows(helper.id, 'kick', t.id)).toEqual([expect.objectContaining({ role: 'helper', counted: 1 })]);
  });

  it('closes every socket without a ban, tells the player once, and lets them straight back in', async () => {
    const room = 'kick-live';
    const mod = await account('Mo Boot', 'mod'), t = await account('Booted'), other = await account('Bystander');
    const pt = await live(t, room), po = await live(other, room);
    pt.where(room, 0, 0);
    await until(() => runInDurableObject(presenceObj(), (o) => o.accts.get(t.id)?.room === room));
    const r = await kick(mod, t.code);
    expect(r.status).toBe(200);
    expect(r.data.kicked).toBe(true);
    await until(() => pt.closed === STAFF.kick.close && pt.presClosed === STAFF.kick.close);
    expect(pt.closed).not.toBe(BAN.kick);
    expect(pt.got.filter((m) => m[0] === '!')).toEqual([['!', { k: 'kick' }]]);
    expect(po.closed).toBe(null);
    expect(JSON.stringify(po.text)).not.toContain('Booted');
    expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM bans WHERE account_id = ?').bind(t.id).first('n'))).toBe(0);
    expect((await t.call('POST', '/api/session')).status).toBe(200);
    const back = await live(t, room);
    expect(back.closed).toBe(null);
    for (const p of [back, po]) {
      p.ws.close(1000);
      p.pres.close(1000);
    }
  });

  it('holds a per-target cooldown and counts toward the hourly cap', async () => {
    const helper = await account('Hal Cool', 'helper'), mod = await account('Mo Cool', 'mod');
    const a = await account('Cool A'), b = await account('Cool B');
    expect((await kick(helper, a.code)).status).toBe(200);
    const again = await kick(helper, a.code);
    expect(again.status).toBe(429);
    expect(again.data.error).toBe('cooldown');
    expect(again.data.retryAt).toBeGreaterThan(Date.now());
    expect((await kick(mod, a.code)).status).toBe(200);
    expect((await kick(helper, b.code)).status).toBe(200);
    await env.DB.prepare("UPDATE staff_actions SET at = at - ? WHERE actor = ? AND action = 'kick'").bind(STAFF.kick.cooldown + 1, helper.id).run();
    expect((await kick(helper, a.code)).status).toBe(200);
    expect(await rows(helper.id, 'kick', a.id)).toHaveLength(2);

    const now = Date.now();
    for (let i = 0; i < STAFF.caps.helper; i++) {
      await env.DB.prepare("INSERT INTO staff_actions (at, actor, role, action, target, counted) VALUES (?, ?, 'helper', 'mute', 'x', 1)").bind(now - 1000, helper.id).run();
    }
    const capped = await kick(helper, b.code);
    expect(capped.status).toBe(429);
    expect(capped.data.error).toBe('cap');
  });
});
