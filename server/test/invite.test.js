import { env } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import worker from '../index.js';
import { client } from './helpers.js';
import { SESSION_COOKIE, PRESENCE, INVITE, unitRoom } from '../../src/net/protocol.js';
import { inviteToken, inviteUrl, withoutInvite, landSpot, landing } from '../../src/net/invitelink.js';
import { arrivalOf } from '../../src/net/arrival.js';
import { inviterOf } from '../invite.js';

const ORIGIN = 'https://ubcsim.test';
const until = async (fn, ms = 3000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 20));
  }
};

async function guest(body) {
  const c = client(ORIGIN);
  const r = await c.call('POST', '/api/session', { body });
  c.id = r.data.account.id;
  return c;
}

async function online(c, room, x, z) {
  const res = await worker.fetch(new Request(ORIGIN + PRESENCE.path, { headers: { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + c.jar.token } }), env);
  const ws = res.webSocket;
  ws.accept();
  ws.send(JSON.stringify(['p', room, x, z, 0]));
  return ws;
}

describe('invite links', () => {
  it('reads and writes the link, and the arrival carries its token', () => {
    const t = 'abcdefgh12345678';
    expect(inviteToken('?i=' + t)).toBe(t);
    expect(inviteToken('?i=ABC')).toBe(null);
    expect(inviteToken('?i=abcdefgh1234567')).toBe(null);
    expect(inviteToken('?near=x')).toBe(null);
    expect(inviteUrl('https://ubcsim.ca/?utm_source=x#top', t)).toBe('https://ubcsim.ca/?i=' + t);
    expect(inviteUrl('https://ubcsim.ca/', t, 'den')).toBe('https://ubcsim.ca/?room=den&i=' + t);
    expect(withoutInvite('?room=den&i=' + t)).toBe('?room=den');
    expect(withoutInvite('?i=' + t)).toBe('');
    expect(arrivalOf({ search: '?i=' + t })).toMatchObject({ link: 'invite', inv: t });
    expect(arrivalOf({ search: '?i=bad<token>' })).toEqual({ link: 'invite', dev: 'desktop' });
    expect(arrivalOf({ search: '?room=den' })).not.toHaveProperty('inv');
  });

  it('lands beside the inviter, facing them, in the same room only', () => {
    const s = landSpot([100, 200], [100, 300]);
    expect(Math.hypot(s.x - 100, s.z - 200)).toBeCloseTo(INVITE.near);
    expect(s).toMatchObject({ x: 100, z: 204 });
    expect(Math.cos(s.heading)).toBeCloseTo(-1);
    expect(Math.hypot(landSpot([5, 5], [5, 5]).x - 5, landSpot([5, 5], [5, 5]).z - 5)).toBeCloseTo(INVITE.near);
    const ok = { status: 200, data: { name: 'Ann', code: 'A', room: 'world', at: [100, 200] } };
    expect(landing(ok, 'world', [100, 300])).toMatchObject({ land: true, x: 100, z: 204, name: 'Ann' });
    expect(landing(ok, 'room-den', [0, 0])).toEqual({ name: 'Ann', away: true });
    expect(landing({ status: 200, data: { name: 'Ann', room: null, at: null } }, 'world')).toEqual({ name: 'Ann', away: true });
    expect(landing({ status: 200, data: { name: 'Ann', at: [NaN, 1], room: 'world' } }, 'world')).toEqual({ name: 'Ann', away: true });
    expect(landing({ status: 410, data: { error: 'expired' } }, 'world')).toEqual({ gone: 'expired' });
    expect(landing({ status: 404, data: { error: 'not_found' } }, 'world')).toEqual({ gone: 'not_found' });
    expect(landing({ status: 200, data: { self: true } }, 'world')).toBe(null);
    expect(landing({ status: 400, data: null }, 'world')).toBe(null);
    expect(landing(null, 'world')).toBe(null);
  });

  it('gives a guest one link, lands a friend on it and records whose it was', async () => {
    const a = await guest({});
    await a.call('PUT', '/api/profile', { body: { name: 'Ann' } });
    const r = await a.call('POST', '/api/invite', { body: {} });
    expect(r.status).toBe(200);
    expect(r.data.token).toMatch(INVITE.token);
    expect(r.data.expires).toBeGreaterThan(Date.now() + INVITE.ttl - 60e3);
    expect((await a.call('POST', '/api/invite', { body: {} })).data.token).toBe(r.data.token);
    const t = r.data.token;

    const b = await guest({ link: 'invite', inv: t });
    expect(await env.DB.prepare('SELECT link FROM inbound WHERE account_id = ?').bind(b.id).first('link')).toBe('invite');
    expect(await inviterOf(env, t, b.id)).toBe(a.id);
    expect(await inviterOf(env, t, a.id)).toBe(null);
    expect(await inviterOf(env, 'nope')).toBe(null);

    const off = await b.call('GET', '/api/invite?t=' + t);
    expect(off.status).toBe(200);
    expect(off.data).toMatchObject({ name: 'Ann', room: null, at: null });
    expect(JSON.stringify(off.data)).not.toContain(a.id);

    const ws = await online(a, 'world', 1200, -340);
    const on = await until(async () => { const g = await b.call('GET', '/api/invite?t=' + t); return g.data.at ? g : null; });
    expect(on.data).toMatchObject({ name: 'Ann', room: 'world', at: [1200, -340] });
    ws.send(JSON.stringify(['p', unitRoom(a.id), 5, 5, 0]));
    await until(async () => (await b.call('GET', '/api/invite?t=' + t)).data.at === null);
    ws.close(1000);

    expect((await a.call('GET', '/api/invite?t=' + t)).data).toMatchObject({ self: true, at: null });
  });

  it('refuses a bad, unknown, expired or blocked link, and needs a session', async () => {
    const a = await guest({}), b = await guest({});
    const t = (await a.call('POST', '/api/invite', { body: {} })).data.token;
    expect((await b.call('GET', '/api/invite?t=BAD')).status).toBe(400);
    expect((await b.call('GET', '/api/invite?t=zzzzzzzzzzzzzzzz')).status).toBe(404);
    expect((await client(ORIGIN).call('GET', '/api/invite?t=' + t)).status).toBe(401);

    const code = (await a.call('GET', '/api/friends')).data.code;
    await b.call('POST', '/api/friends', { body: { action: 'block', code } });
    expect((await b.call('GET', '/api/invite?t=' + t)).status).toBe(404);
    await b.call('POST', '/api/friends', { body: { action: 'unblock', code } });
    expect((await b.call('GET', '/api/invite?t=' + t)).status).toBe(200);

    await env.DB.prepare('UPDATE invites SET created_at = created_at - ? WHERE token = ?').bind(INVITE.ttl, t).run();
    const dead = await b.call('GET', '/api/invite?t=' + t);
    expect(dead.status).toBe(410);
    expect(landing(dead, 'world')).toEqual({ gone: 'expired' });
    expect(await inviterOf(env, t, b.id)).toBe(null);
    const late = await guest({ link: 'invite', inv: t });
    expect(await env.DB.prepare('SELECT link FROM inbound WHERE account_id = ?').bind(late.id).first('link')).toBe('invite');

    const fresh = (await a.call('POST', '/api/invite', { body: {} })).data.token;
    expect(fresh).not.toBe(t);
    expect(await env.DB.prepare('SELECT count(*) n FROM invites WHERE account_id = ?').bind(a.id).first('n')).toBe(1);
  });
});
