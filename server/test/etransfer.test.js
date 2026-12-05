import { env } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import worker from '../index.js';
import { client } from './helpers.js';
import { SESSION_COOKIE, PRESENCE, XFER } from '../../src/net/protocol.js';
import { WALLET_MAX } from '../../src/economy/actions.js';
import { tableMove } from '../econ.js';

const ORIGIN = 'https://ubcsim.test';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let seq = 0;
const nonce = () => 'n' + Date.now().toString(36) + '-' + seq++;

async function wallet(id) {
  return JSON.parse(await env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(id).first('data')).sections.wallet.keys.wallet.cents;
}

async function player(name, cents = 0, email = true) {
  const c = client(ORIGIN);
  const id = (await c.call('POST', '/api/session')).data.account.id;
  await c.call('PUT', '/api/profile', { body: { name } });
  c.code = (await c.call('GET', '/api/friends')).data.code;
  c.id = id;
  await c.call('POST', '/api/econ', { body: { cid: 'seed', acts: [{ n: 1, t: 'earn', src: 'bluechip', c: 100 }] } });
  await setWallet(id, cents);
  if (email) await env.DB.prepare('UPDATE accounts SET email = ? WHERE id = ?').bind(id + '@test.ubc', id).run();
  c.cents = () => wallet(id);
  c.post = (body) => c.call('POST', '/api/transfers', { body });
  c.send = (to, cents, memo) => c.post({ action: 'send', code: to.code, c: cents, memo, nonce: nonce() });
  c.ask = (to, cents, memo) => c.post({ action: 'request', code: to.code, c: cents, memo, nonce: nonce() });
  c.list = async () => (await c.call('GET', '/api/transfers')).data;
  return c;
}

async function setWallet(id, cents) {
  const data = JSON.parse(await env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(id).first('data'));
  data.sections.wallet.keys.wallet.cents = cents;
  await env.DB.prepare('UPDATE saves SET data = ? WHERE account_id = ?').bind(JSON.stringify(data), id).run();
}

const befriend = async (a, b) => {
  await a.call('POST', '/api/friends', { body: { action: 'add', code: b.code } });
  await b.call('POST', '/api/friends', { body: { action: 'accept', code: a.code } });
};

async function pair(ca, cb, opts = {}) {
  const a = await player('Ann', ca, opts.ea ?? true), b = await player('Bo', cb, opts.eb ?? true);
  await befriend(a, b);
  return { a, b };
}

const row = (id) => env.DB.prepare('SELECT * FROM transfers WHERE id = ?').bind(id).first();
const moves = (id) => env.DB.prepare("SELECT account_id, key, c FROM table_moves WHERE key LIKE ? ORDER BY key").bind('xfer:' + id + ':%').all().then((r) => r.results);

describe('e-transfers: send', () => {
  it('escrows on send and deposits on accept, once', async () => {
    const { a, b } = await pair(10_000, 500);
    const s = await a.send(b, 2_500, 'pizza');
    expect(s.status).toBe(201);
    expect(s.data.state).toBe('pending');
    expect(await a.cents()).toBe(7_500);
    expect(await b.cents()).toBe(500);
    const inbox = await b.list();
    expect(inbox.open).toHaveLength(1);
    expect(inbox.open[0]).toMatchObject({ id: s.data.id, kind: 'send', mine: false, code: a.code, name: 'Ann', c: 2_500, memo: 'pizza', state: 'pending' });
    const ok = await b.post({ action: 'accept', id: s.data.id });
    expect(ok.status).toBe(200);
    expect(ok.data.state).toBe('done');
    expect(await b.cents()).toBe(3_000);
    const again = await b.post({ action: 'accept', id: s.data.id });
    expect(again.status).toBe(200);
    expect(await b.cents()).toBe(3_000);
    expect(await a.cents()).toBe(7_500);
    expect((await a.list()).history[0]).toMatchObject({ id: s.data.id, mine: true, state: 'done' });
    expect(await moves(s.data.id)).toEqual([{ account_id: b.id, key: 'xfer:' + s.data.id + ':in', c: 2_500 }, { account_id: a.id, key: 'xfer:' + s.data.id + ':out', c: -2_500 }]);
  });

  it('applies a retried send (same nonce) once', async () => {
    const { a, b } = await pair(10_000, 0);
    const body = { action: 'send', code: b.code, c: 1_000, nonce: nonce() };
    const [r1, r2] = await Promise.all([a.post(body), a.post(body)]);
    expect(r1.data.id).toBe(r2.data.id);
    expect(await a.cents()).toBe(9_000);
    expect(await env.DB.prepare('SELECT COUNT(*) AS n FROM transfers WHERE by_id = ?').bind(a.id).first('n')).toBe(1);
  });

  it('returns the money on decline and on cancel, and only the right side may answer', async () => {
    const { a, b } = await pair(10_000, 0);
    const s1 = (await a.send(b, 1_000)).data.id, s2 = (await a.send(b, 2_000)).data.id;
    expect(await a.cents()).toBe(7_000);
    expect((await a.post({ action: 'accept', id: s1 })).status).toBe(404);
    expect((await b.post({ action: 'cancel', id: s1 })).status).toBe(404);
    expect((await b.post({ action: 'decline', id: s1 })).data.state).toBe('returned');
    expect((await a.post({ action: 'cancel', id: s2 })).data.state).toBe('returned');
    expect(await a.cents()).toBe(10_000);
    expect(await b.cents()).toBe(0);
    expect((await b.post({ action: 'accept', id: s2 })).status).toBe(409);
    expect((await row(s1)).why).toBe('declined');
    expect((await row(s2)).why).toBe('cancelled');
    expect(await b.cents()).toBe(0);
  });

  it('returns an unanswered transfer after it expires, from either side\'s next look', async () => {
    const { a, b } = await pair(10_000, 0);
    const id = (await a.send(b, 4_000)).data.id;
    await env.DB.prepare('UPDATE transfers SET expires_at = ? WHERE id = ?').bind(Date.now() - 1, id).run();
    const seen = await b.list();
    expect(seen.open).toHaveLength(0);
    expect(seen.history[0]).toMatchObject({ id, state: 'returned', why: 'expired' });
    expect(await a.cents()).toBe(10_000);
    expect((await b.post({ action: 'accept', id })).status).toBe(409);
    expect(await b.cents()).toBe(0);
  });

  it('refuses a send the wallet can\'t cover and logs it as failed', async () => {
    const { a, b } = await pair(500, 0);
    const r = await a.send(b, 1_000);
    expect(r.status).toBe(402);
    expect(r.data.error).toBe('funds');
    expect(await a.cents()).toBe(500);
    expect((await env.DB.prepare('SELECT state FROM transfers WHERE by_id = ?').bind(a.id).first('state'))).toBe('failed');
  });

  it('never deposits past the wallet cap: the transfer waits', async () => {
    const { a, b } = await pair(10_000, WALLET_MAX - 500);
    const id = (await a.send(b, 1_000)).data.id;
    const r = await b.post({ action: 'accept', id });
    expect(r.status).toBe(409);
    expect(r.data.error).toBe('cap');
    expect(await b.cents()).toBe(WALLET_MAX - 500);
    expect((await row(id)).state).toBe('pending');
    await setWallet(b.id, 0);
    expect((await b.post({ action: 'accept', id })).data.state).toBe('done');
    expect(await b.cents()).toBe(1_000);
  });
});

describe('e-transfers: requests', () => {
  it('pays a request in one step, once', async () => {
    const { a, b } = await pair(0, 5_000);
    const q = await a.ask(b, 1_200, 'rent');
    expect(q.status).toBe(201);
    expect(q.data.state).toBe('pending');
    expect((await b.list()).open[0]).toMatchObject({ kind: 'request', mine: false, c: 1_200, memo: 'rent', code: a.code });
    expect((await a.post({ action: 'pay', id: q.data.id })).status).toBe(404);
    const [p1, p2] = await Promise.all([b.post({ action: 'pay', id: q.data.id }), b.post({ action: 'pay', id: q.data.id })]);
    expect([p1.status, p2.status]).toContain(200);
    for (const p of [p1, p2]) expect([200, 409]).toContain(p.status);
    expect(await b.cents()).toBe(3_800);
    expect(await a.cents()).toBe(1_200);
    expect((await row(q.data.id)).state).toBe('paid');
  });

  it('declines, cancels and expires a request without moving money', async () => {
    const { a, b } = await pair(0, 5_000);
    const q1 = (await a.ask(b, 1_000)).data.id;
    expect((await a.ask(b, 1_000)).data.error).toBe('pending');
    expect((await b.post({ action: 'decline', id: q1 })).data.state).toBe('closed');
    const q2 = (await a.ask(b, 1_000)).data.id;
    expect((await a.post({ action: 'cancel', id: q2 })).data.state).toBe('closed');
    const q3 = (await a.ask(b, 1_000)).data.id;
    await env.DB.prepare('UPDATE transfers SET expires_at = ? WHERE id = ?').bind(Date.now() - 1, q3).run();
    expect((await b.post({ action: 'pay', id: q3 })).status).toBe(409);
    expect((await row(q3))).toMatchObject({ state: 'closed', why: 'expired' });
    expect(await b.cents()).toBe(5_000);
    expect(await a.cents()).toBe(0);
  });

  it('refuses to pay a request the wallet can\'t cover and leaves it open', async () => {
    const { a, b } = await pair(0, 300);
    const id = (await a.ask(b, 1_000)).data.id;
    const r = await b.post({ action: 'pay', id });
    expect(r.status).toBe(402);
    expect((await row(id)).state).toBe('pending');
    await setWallet(b.id, 2_000);
    expect((await b.post({ action: 'pay', id })).data.state).toBe('paid');
    expect(await b.cents()).toBe(1_000);
    expect(await a.cents()).toBe(1_000);
  });
});

describe('e-transfers: limits', () => {
  it('needs friends both ways, and a block hides the player and ends what is pending', async () => {
    const a = await player('Ann', 10_000), b = await player('Bo', 0), c = await player('Cy', 0);
    expect((await a.send(b, 1_000)).data.error).toBe('friends');
    await a.call('POST', '/api/friends', { body: { action: 'add', code: c.code } });
    expect((await a.send(c, 1_000)).data.error).toBe('friends');
    await befriend(a, b);
    const id = (await a.send(b, 1_000)).data.id;
    const q = (await b.ask(a, 500)).data.id;
    await b.call('POST', '/api/friends', { body: { action: 'block', code: a.code } });
    expect((await a.send(b, 1_000)).status).toBe(404);
    expect((await a.ask(b, 1_000)).status).toBe(404);
    await a.list();
    expect(await row(id)).toMatchObject({ state: 'returned', why: 'ended' });
    expect(await row(q)).toMatchObject({ state: 'closed', why: 'ended' });
    expect(await a.cents()).toBe(10_000);
    expect(await b.cents()).toBe(0);
  });

  it('needs a verified email to send or pay, not to request or receive', async () => {
    const { a, b } = await pair(10_000, 10_000, { ea: false });
    const r = await a.send(b, 1_000);
    expect(r.status).toBe(403);
    expect(r.data.error).toBe('verify');
    expect((await a.list()).verified).toBe(false);
    const id = (await b.ask(a, 1_000)).data.id;
    expect((await a.post({ action: 'pay', id })).data.error).toBe('verify');
    const q = (await a.ask(b, 1_000)).data.id;
    expect((await b.post({ action: 'pay', id: q })).data.state).toBe('paid');
    const s = (await b.send(a, 1_000)).data.id;
    expect((await a.post({ action: 'accept', id: s })).data.state).toBe('done');
    expect(await a.cents()).toBe(12_000);
  });

  it('caps the amount, the memo and its words', async () => {
    const { a, b } = await pair(1_000_000, 0);
    expect((await a.send(b, XFER.max + 1)).data.error).toBe('bad_amount');
    expect((await a.send(b, XFER.min - 1)).data.error).toBe('bad_amount');
    expect((await a.send(b, 150.5)).data.error).toBe('bad_amount');
    expect((await a.send(b, 1_000, 'k1ke')).data.error).toBe('not_sent');
    expect((await a.send(b, 1_000, { x: 1 })).data.error).toBe('bad_memo');
    const id = (await a.send(b, 1_000, 'x'.repeat(90))).data.id;
    expect((await row(id)).memo).toHaveLength(XFER.memo);
    expect(await a.cents()).toBe(999_000);
  });

  it('holds pending sends, daily totals and the hourly rate', async () => {
    const { a, b } = await pair(10_000_000, 0);
    const ids = [];
    for (let i = 0; i < XFER.outMax; i++) ids.push((await a.send(b, XFER.max)).data.id);
    expect((await a.send(b, XFER.max)).data.error).toBe('too_many');
    for (const id of ids) await b.post({ action: 'accept', id });
    expect((await a.list()).left).toBe(XFER.daySent - XFER.outMax * XFER.max);
    expect((await a.send(b, XFER.max)).data.error).toBe('day_cap');
    await env.DB.prepare('UPDATE transfers SET sent_at = sent_at - ? WHERE by_id = ?').bind(25 * 3600 * 1000, a.id).run();
    for (let i = 0; i < XFER.perHour - XFER.outMax - 1; i++) expect((await a.send(b, XFER.min)).status).toBe(201);
    expect((await a.ask(b, XFER.min)).status).toBe(201);
    expect((await a.send(b, XFER.min)).data.error).toBe('rate_limited');
  });

  it('caps what one account receives a day across senders', async () => {
    const b = await player('Bo', 0);
    const senders = [];
    for (let i = 0; i < 3; i++) {
      const s = await player('Alt' + i, 10_000_000);
      await befriend(s, b);
      senders.push(s);
    }
    let got = 0, refused = null;
    outer: for (const s of senders) {
      for (let i = 0; i < 5; i++) {
        const r = await s.send(b, XFER.max);
        if (r.status !== 201) { refused = r.data.error; break outer; }
        got += XFER.max;
        await b.post({ action: 'accept', id: r.data.id });
      }
    }
    expect(got).toBe(XFER.dayGot);
    expect(refused).toBe('their_day_cap');
    expect(await b.cents()).toBe(XFER.dayGot);
  });
});

describe('e-transfers: restarts and replays', () => {
  it('drives rows left between moves to their end, moving money once', async () => {
    const { a, b } = await pair(10_000, 0);
    const old = Date.now() - XFER.stale - 1;
    const id1 = (await a.send(b, 1_000)).data.id;
    await env.DB.prepare("UPDATE transfers SET state = 'accepting', at = ? WHERE id = ?").bind(old, id1).run();
    const id2 = (await a.send(b, 2_000)).data.id;
    await env.DB.prepare("UPDATE transfers SET state = 'returning', why = 'declined', at = ? WHERE id = ?").bind(old, id2).run();
    const q = (await b.ask(a, 3_000)).data.id;
    await env.DB.prepare("UPDATE transfers SET state = 'paying', sent_at = ?, at = ? WHERE id = ?").bind(old, old, q).run();
    await tableMove(env, a.id, 'xfer:' + q + ':out', -3_000, 'xfer');
    const stuck = { id: 'stucksend0000001', kind: 'send', from_id: a.id, to_id: b.id, by_id: a.id, nonce: 'stuck-nonce-1', c: 500, state: 'sending', created_at: old, expires_at: Date.now() + XFER.ttl, sent_at: old, at: old };
    await env.DB.prepare('INSERT INTO transfers (' + Object.keys(stuck).join(', ') + ') VALUES (' + Object.keys(stuck).map(() => '?').join(', ') + ')').bind(...Object.values(stuck)).run();
    await b.list();
    await a.list();
    expect((await row(id1)).state).toBe('done');
    expect((await row(id2)).state).toBe('returned');
    expect((await row(q)).state).toBe('paid');
    expect((await row(stuck.id)).state).toBe('pending');
    expect(await a.cents()).toBe(10_000 - 1_000 - 3_000 - 500);
    expect(await b.cents()).toBe(1_000 + 3_000);
    await env.DB.prepare("UPDATE transfers SET state = 'accepting', at = ? WHERE id = ?").bind(old, id1).run();
    await b.list();
    expect(await b.cents()).toBe(4_000);
  });

  it('tells both sides over the presence socket', async () => {
    const { a, b } = await pair(10_000, 0);
    const res = await worker.fetch(new Request(ORIGIN + PRESENCE.path, { headers: { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + b.jar.token } }), env);
    const ws = res.webSocket, got = [];
    ws.accept();
    ws.addEventListener('message', (e) => got.push(JSON.parse(e.data)));
    await sleep(50);
    await a.send(b, 1_000);
    for (let i = 0; i < 100 && !got.some((m) => m[0] === 't'); i++) await sleep(10);
    expect(got.some((m) => m[0] === 't')).toBe(true);
    ws.close(1000);
  });
});
