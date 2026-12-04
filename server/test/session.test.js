import { env } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import { client } from './helpers.js';
import { sha256 } from '../http.js';
import { ROTATE_GRACE } from '../session.js';

describe('POST /api/session', () => {
  it('creates a guest account and sets a hardened cookie', async () => {
    const c = client();
    const r = await c.call('POST', '/api/session');
    expect(r.status).toBe(201);
    expect(r.data.created).toBe(true);
    expect(r.data.account).toMatchObject({ name: null, look: null, email: null });
    expect(r.data.save.version).toBe(0);
    expect(r.setCookie).toMatch(/HttpOnly/);
    expect(r.setCookie).toMatch(/Secure/);
    expect(r.setCookie).toMatch(/SameSite=Lax/);
    expect(r.setCookie).toMatch(/Path=\/api/);
    expect(r.setCookie).toMatch(/Max-Age=\d{7,}/);
  });

  it('stores only a hash of the token', async () => {
    const c = client();
    await c.call('POST', '/api/session');
    const raw = await env.DB.prepare('SELECT COUNT(*) AS n FROM sessions WHERE token_hash = ?').bind(c.jar.token).first();
    const hashed = await env.DB.prepare('SELECT COUNT(*) AS n FROM sessions WHERE token_hash = ?').bind(await sha256(c.jar.token)).first();
    expect(raw.n).toBe(0);
    expect(hashed.n).toBe(1);
  });

  it('rotates the token and keeps the account', async () => {
    const c = client();
    const first = await c.call('POST', '/api/session');
    const old = c.jar.token;
    const again = await c.call('POST', '/api/session');
    expect(again.status).toBe(200);
    expect(again.data.created).toBe(false);
    expect(again.data.account.id).toBe(first.data.account.id);
    expect(c.jar.token).not.toBe(old);
  });

  it('lets a just-rotated token through for the grace period, then refuses it', async () => {
    const c = client();
    const first = await c.call('POST', '/api/session');
    const old = c.jar.token;
    await c.call('POST', '/api/session');
    const tab = client();
    tab.jar.token = old;
    const racing = await tab.call('POST', '/api/session');
    expect(racing.data.account.id).toBe(first.data.account.id);

    await env.DB.prepare('UPDATE sessions SET replaced_at = ? WHERE token_hash = ?').bind(Date.now() - ROTATE_GRACE - 1000, await sha256(old)).run();
    const stale = client();
    stale.jar.token = old;
    expect((await stale.call('GET', '/api/save')).status).toBe(401);
  });

  it('starts a new guest for an unknown or expired cookie', async () => {
    const c = client();
    const first = await c.call('POST', '/api/session');
    await env.DB.prepare('UPDATE sessions SET expires_at = 0 WHERE token_hash = ?').bind(await sha256(c.jar.token)).run();
    const next = await c.call('POST', '/api/session');
    expect(next.data.created).toBe(true);
    expect(next.data.account.id).not.toBe(first.data.account.id);
  });
});

describe('PUT /api/profile', () => {
  it('writes the name and look and returns them on the next session', async () => {
    const c = client();
    await c.call('POST', '/api/session');
    const look = { build: 'slim', top: 'hoodie', hair: 'bun', bag: 'none', topColor: '#c8102e', pantsColor: '#222222', skin: '#e0b48c', hairColor: '#2b1d14', name: 'ignored', evil: '<script>' };
    const r = await c.call('PUT', '/api/profile', { body: { name: '  Thunder   bird  ', look } });
    expect(r.status).toBe(200);
    expect(r.data.account.name).toBe('Thunder bird');
    expect(r.data.account.look).toEqual({ build: 'slim', top: 'hoodie', hair: 'bun', bag: 'none', topColor: '#c8102e', pantsColor: '#222222', skin: '#e0b48c', hairColor: '#2b1d14' });
    const s = await c.call('POST', '/api/session');
    expect(s.data.account.name).toBe('Thunder bird');
  });

  it('rejects empty names, missing sessions and non-JSON bodies', async () => {
    const c = client();
    expect((await c.call('PUT', '/api/profile', { body: { name: 'x' } })).status).toBe(401);
    await c.call('POST', '/api/session');
    expect((await c.call('PUT', '/api/profile', { body: { name: '   ' } })).status).toBe(400);
    expect((await c.call('PUT', '/api/profile', { raw: 'name=x', headers: { 'Content-Type': 'application/x-www-form-urlencoded' } })).status).toBe(415);
  });
});

describe('POST /api/auth/logout', () => {
  it('ends the session and clears the cookie, and the next session is a new guest', async () => {
    const c = client();
    const first = await c.call('POST', '/api/session');
    const old = c.jar.token;
    const r = await c.call('POST', '/api/auth/logout');
    expect(r.status).toBe(200);
    expect(r.setCookie).toMatch(/Max-Age=0/);
    expect(r.setCookie).toMatch(/Path=\/api/);
    expect(c.jar.token).toBe(null);
    const left = await env.DB.prepare('SELECT COUNT(*) AS n FROM sessions WHERE token_hash = ?').bind(await sha256(old)).first();
    expect(left.n).toBe(0);
    c.jar.token = old;
    expect((await c.call('PUT', '/api/profile', { body: { name: 'Stale Cookie' } })).status).toBe(401);
    c.jar.token = null;
    const next = await c.call('POST', '/api/session');
    expect(next.status).toBe(201);
    expect(next.data.account.id).not.toBe(first.data.account.id);
    expect(await env.DB.prepare('SELECT id FROM accounts WHERE id = ?').bind(first.data.account.id).first()).not.toBe(null);
  });

  it('answers without a session', async () => {
    const r = await client().call('POST', '/api/auth/logout');
    expect(r.status).toBe(200);
    expect(r.setCookie).toMatch(/Max-Age=0/);
  });
});

describe('router', () => {
  it('answers health, 404s unknown routes and refuses another protocol', async () => {
    const c = client();
    expect((await c.call('GET', '/api/health')).data.ok).toBe(true);
    expect((await c.call('GET', '/api/nope')).status).toBe(404);
    expect((await c.call('GET', '/api/health', { headers: { 'X-UBCSim-Protocol': '99' } })).status).toBe(426);
  });
});
