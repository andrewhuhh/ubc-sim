import { env } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import { client, established } from './helpers.js';
import { SOCIAL, cleanCode, cleanMessage } from '../../src/net/protocol.js';

async function player(name) {
  const c = client();
  await established((await c.call('POST', '/api/session')).data.account.id);
  if (name) await c.call('PUT', '/api/profile', { body: { name } });
  const r = await c.call('GET', '/api/friends');
  c.code = r.data.code;
  return c;
}

const act = (c, action, code) => c.call('POST', '/api/friends', { body: { action, code } });
const names = (list) => list.map((f) => f.name);

describe('friend codes', () => {
  it('cleans codes and messages', () => {
    expect(cleanCode('abc-de2f')).toBe('ABCDE2F');
    expect(cleanCode('ABCDE0F')).toBe(null);
    expect(cleanCode('ABC')).toBe(null);
    expect(cleanMessage('  hi\u0007 there ')).toBe('hi there');
    expect(cleanMessage('x'.repeat(900)).length).toBe(SOCIAL.messageMax);
    expect(cleanMessage('   ')).toBe(null);
  });

  it('gives every account one stable code', async () => {
    const a = await player('Ann');
    expect(cleanCode(a.code)).toBe(a.code);
    expect((await a.call('GET', '/api/friends')).data.code).toBe(a.code);
    expect((await client().call('GET', '/api/friends')).status).toBe(401);
  });
});

describe('friends', () => {
  it('sends, accepts and removes a request', async () => {
    const a = await player('Ann'), b = await player('Bo');
    let r = await act(a, 'add', b.code.toLowerCase());
    expect(r.status).toBe(200);
    expect(names(r.data.outgoing)).toEqual(['Bo']);
    r = await b.call('GET', '/api/friends');
    expect(names(r.data.incoming)).toEqual(['Ann']);
    r = await act(b, 'accept', a.code);
    expect(names(r.data.friends)).toEqual(['Ann']);
    expect(r.data.incoming).toEqual([]);
    expect(names((await a.call('GET', '/api/friends')).data.friends)).toEqual(['Bo']);
    r = await act(a, 'remove', b.code);
    expect(r.data.friends).toEqual([]);
    expect((await b.call('GET', '/api/friends')).data.friends).toEqual([]);
  });

  it('turns crossing requests into a friendship', async () => {
    const a = await player('Ann'), b = await player('Bo');
    await act(a, 'add', b.code);
    const r = await act(b, 'add', a.code);
    expect(names(r.data.friends)).toEqual(['Ann']);
    expect(r.data.outgoing).toEqual([]);
  });

  it('declines and cancels', async () => {
    const a = await player('Ann'), b = await player('Bo'), c = await player('Cy');
    await act(a, 'add', b.code);
    await act(a, 'add', c.code);
    expect((await act(b, 'decline', a.code)).data.incoming).toEqual([]);
    expect(names((await act(a, 'cancel', c.code)).data.outgoing)).toEqual([]);
    expect((await c.call('GET', '/api/friends')).data.incoming).toEqual([]);
    expect((await act(b, 'accept', a.code)).status).toBe(404);
  });

  it('lets only the sender cancel a request', async () => {
    const a = await player('Ann'), b = await player('Bo');
    await act(a, 'add', b.code);
    expect(names((await act(b, 'cancel', a.code)).data.incoming)).toEqual(['Ann']);
    expect(names((await act(a, 'cancel', b.code)).data.outgoing)).toEqual([]);
    expect((await b.call('GET', '/api/friends')).data.incoming).toEqual([]);
    expect((await act(a, 'cancel', b.code)).status).toBe(200);
  });

  it('refuses bad actions, unknown codes and yourself', async () => {
    const a = await player('Ann');
    expect((await act(a, 'hug', a.code)).status).toBe(400);
    expect((await act(a, 'add', 'ZZZZZZZ')).status).toBe(404);
    expect((await act(a, 'add', a.code)).status).toBe(400);
  });

  it('blocks: ends the friendship, hides the blocker and refuses requests and messages', async () => {
    const a = await player('Ann'), b = await player('Bo');
    await act(a, 'add', b.code);
    await act(b, 'accept', a.code);
    let r = await act(a, 'block', b.code);
    expect(r.data.friends).toEqual([]);
    expect(names(r.data.blocked)).toEqual(['Bo']);
    expect((await act(b, 'add', a.code)).status).toBe(404);
    expect((await b.call('POST', '/api/messages', { body: { to: a.code, body: 'hey' } })).status).toBe(404);
    r = await act(a, 'unblock', b.code);
    expect(r.data.blocked).toEqual([]);
    expect((await act(b, 'add', a.code)).status).toBe(200);
  });

  it('rate-limits new requests', async () => {
    const a = await player('Ann');
    const me = await env.DB.prepare('SELECT id FROM accounts WHERE code = ?').bind(a.code).first('id');
    const now = Date.now();
    const stmts = [];
    for (let i = 0; i < SOCIAL.requestsPerHour; i++) {
      const id = crypto.randomUUID();
      stmts.push(env.DB.prepare('INSERT INTO accounts (id, created_at, updated_at) VALUES (?, ?, ?)').bind(id, now, now));
      stmts.push(env.DB.prepare('INSERT INTO friend_requests (from_id, to_id, created_at) VALUES (?, ?, ?)').bind(me, id, now));
    }
    await env.DB.batch(stmts);
    const b = await player('Bo');
    expect((await act(a, 'add', b.code)).status).toBe(429);
  });
});

describe('messages', () => {
  it('sends, lists threads, pages a conversation and marks it read', async () => {
    const a = await player('Ann'), b = await player('Bo');
    await a.call('PUT', '/api/profile', { body: { look: { hair: 'bun', skin: '#8d5524' } } });
    await act(a, 'add', b.code);
    await act(b, 'accept', a.code);
    const sent = await a.call('POST', '/api/messages', { body: { to: b.code, body: '  meet at the fountain ' } });
    expect(sent.status).toBe(201);
    expect(sent.data.message).toMatchObject({ from: a.code, to: b.code, body: 'meet at the fountain', read: false });
    await b.call('POST', '/api/messages', { body: { to: a.code, body: 'omw' } });
    await a.call('POST', '/api/messages', { body: { to: b.code, body: 'k' } });
    let r = await b.call('GET', '/api/messages');
    expect(r.data.threads).toHaveLength(1);
    expect(r.data.threads[0]).toMatchObject({ code: a.code, name: 'Ann', look: { hair: 'bun', skin: '#8d5524' }, unread: 2 });
    expect(r.data.threads[0].last.body).toBe('k');
    r = await b.call('GET', '/api/messages?with=' + a.code);
    expect(r.data.messages.map((m) => m.body)).toEqual(['k', 'omw', 'meet at the fountain']);
    r = await b.call('GET', '/api/messages?with=' + a.code + '&before=' + r.data.messages[1].id);
    expect(r.data.messages.map((m) => m.body)).toEqual(['meet at the fountain']);
    await b.call('POST', '/api/messages/read', { body: { with: a.code } });
    expect((await b.call('GET', '/api/messages')).data.threads[0].unread).toBe(0);
  });

  it('caps length, rate and messages to strangers', async () => {
    const a = await player('Ann'), b = await player('Bo');
    expect((await a.call('POST', '/api/messages', { body: { to: b.code, body: ' ' } })).status).toBe(400);
    const long = await a.call('POST', '/api/messages', { body: { to: b.code, body: 'y'.repeat(2000) } });
    expect(long.data.message.body.length).toBe(SOCIAL.messageMax);
    for (let i = 1; i < SOCIAL.strangerMax; i++) expect((await a.call('POST', '/api/messages', { body: { to: b.code, body: 'hi ' + i } })).status).toBe(201);
    expect((await a.call('POST', '/api/messages', { body: { to: b.code, body: 'hello?' } })).status).toBe(403);
    await b.call('POST', '/api/messages', { body: { to: a.code, body: 'who is this' } });
    expect((await a.call('POST', '/api/messages', { body: { to: b.code, body: 'Ann!' } })).status).toBe(201);
    await act(a, 'add', b.code);
    await act(b, 'accept', a.code);
    let status = 0;
    for (let i = 0; i < SOCIAL.messagesPerMinute && status !== 429; i++) status = (await a.call('POST', '/api/messages', { body: { to: b.code, body: 'spam ' + i } })).status;
    expect(status).toBe(429);
  });
});

describe('player card', () => {
  it('shows public records to anyone and the wallet and best flip only to friends', async () => {
    const { course } = await import('../../src/activities/races/racerules.js');
    const a = await player('Ann'), b = await player('Bo'), c = await player('Cy');
    const id = (await env.DB.prepare('SELECT id FROM accounts WHERE code = ?').bind(b.code).first()).id;
    await env.DB.batch([
      env.DB.prepare('INSERT INTO race_records (route, version, account_id, name, ms, at) VALUES (?, ?, ?, ?, ?, ?)').bind('stairs', course('stairs').version, id, 'Bo', 401234, 1),
      env.DB.prepare('INSERT INTO race_records (route, version, account_id, name, ms, at) VALUES (?, ?, ?, ?, ?, ?)').bind('stairs', 'old', id, 'Bo', 1000, 1),
      env.DB.prepare('INSERT INTO table_moves (account_id, key, c, at) VALUES (?, ?, ?, ?)').bind(id, 'duel:x1:w', 4000, 1),
      env.DB.prepare('INSERT INTO table_moves (account_id, key, c, at) VALUES (?, ?, ?, ?)').bind(id, 'duel:x2:a', -90000, 1),
    ]);
    let r = await c.call('GET', '/api/player?code=' + b.code);
    expect(r.status).toBe(200);
    expect(r.data.races).toEqual([['stairs', 401234]]);
    expect(r.data.fish).toEqual([]);
    expect('wallet' in r.data || 'flip' in r.data).toBe(false);
    await act(a, 'add', b.code);
    expect('wallet' in (await a.call('GET', '/api/player?code=' + b.code)).data).toBe(false);
    await act(b, 'accept', a.code);
    r = await a.call('GET', '/api/player?code=' + b.code);
    expect(r.data.wallet).toBeTypeOf('number');
    expect(r.data.flip).toBe(2000);
    await act(b, 'block', c.code);
    expect((await c.call('GET', '/api/player?code=' + b.code)).status).toBe(404);
    expect((await a.call('GET', '/api/player?code=ZZZZZZZ')).status).toBe(404);
  });
});
