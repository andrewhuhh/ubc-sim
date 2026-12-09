import { env } from 'cloudflare:test';
import { describe, it, expect, afterEach } from 'vitest';
import { client as baseClient } from './helpers.js';

const client = () => baseClient(undefined, { EMAIL });
import { sha256 } from '../http.js';
import { LINK_TTL } from '../magic.js';

const sent = [];
const EMAIL = { async send(msg) { sent.push(msg); return { messageId: 'm' + sent.length }; } };
afterEach(() => { sent.length = 0; });

const guest = async () => {
  const c = client();
  const r = await c.call('POST', '/api/session');
  return { c, id: r.data.account.id };
};

async function linkFor(c, email) {
  const r = await c.call('POST', '/api/auth/email', { body: { email } });
  expect(r.status).toBe(202);
  const mail = sent.at(-1);
  expect(mail.to).toBe(email.trim().toLowerCase());
  expect(mail.from).toEqual({ email: 'signin@ubcsim.ca', name: 'UBC Simulator' });
  return new URL(/https?:\/\/\S+/.exec(mail.text)[0]).searchParams.get('signin');
}

describe('magic link', () => {
  it('attaches the email to the guest that asked, once', async () => {
    const { c, id } = await guest();
    const token = await linkFor(c, '  Andrew@Example.com ');
    const stored = await env.DB.prepare('SELECT COUNT(*) AS n FROM magic_links WHERE token_hash = ?').bind(await sha256(token)).first();
    expect(stored.n).toBe(1);
    const r = await c.call('POST', '/api/auth/consume', { body: { token } });
    expect(r.status).toBe(200);
    expect(r.data.account).toMatchObject({ id, email: 'andrew@example.com' });
    expect(r.data.switched).toBe(false);
    expect(r.setCookie).toMatch(/HttpOnly/);
    expect((await c.call('POST', '/api/auth/consume', { body: { token } })).data.error).toBe('link_used');
  });

  it('signs another device into the same account', async () => {
    const a = await guest();
    await a.c.call('PUT', '/api/profile', { body: { name: 'Thunderbird Two' } });
    const token = await linkFor(a.c, 'two@example.com');
    const phone = client();
    const r = await phone.call('POST', '/api/auth/consume', { body: { token } });
    expect(r.data.account).toMatchObject({ id: a.id, name: 'Thunderbird Two' });
    const s = await phone.call('POST', '/api/session');
    expect(s.data.account.id).toBe(a.id);
  });

  it('signs a guest into the account that already has the email and leaves the guest alone', async () => {
    const owner = await guest();
    await owner.c.call('POST', '/api/auth/consume', { body: { token: await linkFor(owner.c, 'taken@example.com') } });
    const other = await guest();
    const r = await other.c.call('POST', '/api/auth/consume', { body: { token: await linkFor(other.c, 'taken@example.com') } });
    expect(r.data.account.id).toBe(owner.id);
    expect(r.data.switched).toBe(true);
    const left = await env.DB.prepare('SELECT email FROM accounts WHERE id = ?').bind(other.id).first();
    expect(left.email).toBe(null);
  });

  it('mails a browser without a session the link of an email that has an account, and nobody else', async () => {
    const owner = await guest();
    await owner.c.call('POST', '/api/auth/consume', { body: { token: await linkFor(owner.c, 'back@example.com') } });
    sent.length = 0;
    const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM accounts').first('n');
    const lost = client();
    expect((await lost.call('POST', '/api/auth/email', { body: { email: 'nobody@example.com' } })).status).toBe(202);
    expect(sent).toHaveLength(0);
    const token = await linkFor(lost, 'back@example.com');
    const r = await lost.call('POST', '/api/auth/consume', { body: { token } });
    expect(r.data.account.id).toBe(owner.id);
    expect((await lost.call('POST', '/api/session')).data.account.id).toBe(owner.id);
    expect(await env.DB.prepare('SELECT COUNT(*) AS n FROM accounts').first('n')).toBe(n);
    await linkFor(client(), 'back@example.com');
    expect((await client().call('POST', '/api/auth/email', { body: { email: 'back@example.com' } })).status).toBe(429);
  });

  it('takes the session and a shared name from the guest left behind', async () => {
    const owner = await guest();
    await owner.c.call('PUT', '/api/profile', { body: { name: 'Okanagan' } });
    await owner.c.call('POST', '/api/auth/consume', { body: { token: await linkFor(owner.c, 'named@example.com') } });
    const other = await guest();
    await other.c.call('PUT', '/api/profile', { body: { name: 'okanagan' } });
    const token = await linkFor(other.c, 'named@example.com');
    const old = other.c.jar.token;
    const r = await other.c.call('POST', '/api/auth/consume', { body: { token } });
    expect(r.data.account).toMatchObject({ id: owner.id, name: 'Okanagan' });
    expect((await env.DB.prepare('SELECT name FROM accounts WHERE id = ?').bind(other.id).first()).name).toBe(null);
    const stale = client();
    stale.jar.token = old;
    expect((await stale.call('GET', '/api/save')).status).toBe(401);
    expect((await owner.c.call('POST', '/api/session')).data.account.name).toBe('Okanagan');
  });

  it('refuses an expired link', async () => {
    const { c } = await guest();
    const token = await linkFor(c, 'late@example.com');
    await env.DB.prepare('UPDATE magic_links SET expires_at = ? WHERE token_hash = ?').bind(Date.now() - 1, await sha256(token)).run();
    const r = await c.call('POST', '/api/auth/consume', { body: { token } });
    expect(r.status).toBe(410);
    expect(r.data.error).toBe('link_expired');
    expect(LINK_TTL).toBeLessThanOrEqual(15 * 60 * 1000);
  });

  it('retires older links for the email once one is used', async () => {
    const { c } = await guest();
    const first = await linkFor(c, 'twice@example.com');
    const second = await linkFor(c, 'twice@example.com');
    await c.call('POST', '/api/auth/consume', { body: { token: second } });
    expect((await c.call('POST', '/api/auth/consume', { body: { token: first } })).status).toBe(410);
  });

  it('rejects unknown tokens, bad emails, missing sessions and too many requests', async () => {
    const { c } = await guest();
    expect((await c.call('POST', '/api/auth/consume', { body: { token: 'nope' } })).status).toBe(400);
    expect((await c.call('POST', '/api/auth/email', { body: { email: 'not-an-email' } })).status).toBe(400);
    expect((await client().call('POST', '/api/auth/email', { body: { email: 'not-an-email' } })).status).toBe(400);
    for (let i = 0; i < 3; i++) await linkFor(c, 'spam@example.com');
    expect((await c.call('POST', '/api/auth/email', { body: { email: 'spam@example.com' } })).status).toBe(429);
    expect(sent).toHaveLength(3);
  });

  it('answers 502 when the email service refuses', async () => {
    const c = baseClient(undefined, { EMAIL: { send: async () => { throw Object.assign(new Error('no'), { code: 'E_SENDER_DOMAIN_NOT_AVAILABLE' }); } } });
    await c.call('POST', '/api/session');
    expect((await c.call('POST', '/api/auth/email', { body: { email: 'a@example.com' } })).status).toBe(502);
  });
});
