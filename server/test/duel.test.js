import { env, runInDurableObject } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import worker from '../index.js';
import { client } from './helpers.js';
import { SESSION_COOKIE, PRESENCE, DUEL } from '../../src/net/protocol.js';

const ORIGIN = 'https://ubcsim.test';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 4000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error('timed out');
    await sleep(10);
  }
};

async function player(name, cents = 0) {
  const c = client(ORIGIN);
  const id = (await c.call('POST', '/api/session')).data.account.id;
  await c.call('PUT', '/api/profile', { body: { name } });
  c.code = (await c.call('GET', '/api/friends')).data.code;
  c.id = id;
  await c.call('POST', '/api/econ', { body: { cid: 'seed', acts: [{ n: 1, t: 'earn', src: 'bluechip', c: 100 }] } });
  const data = JSON.parse(await env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(id).first('data'));
  data.sections.wallet.keys.wallet.cents = cents;
  await env.DB.prepare('UPDATE saves SET data = ? WHERE account_id = ?').bind(JSON.stringify(data), id).run();
  c.cents = async () => JSON.parse(await env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(id).first('data')).sections.wallet.keys.wallet.cents;
  return c;
}

async function connect(c) {
  const res = await worker.fetch(new Request(ORIGIN + PRESENCE.path, { headers: { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + c.jar.token } }), env);
  expect(res.status).toBe(101);
  const ws = res.webSocket;
  const got = [];
  ws.accept();
  ws.addEventListener('message', (e) => got.push(JSON.parse(e.data)));
  const p = { ws, got, send: (m) => ws.send(JSON.stringify(m)) };
  p.duel = (t, n = 0) => until(() => got.filter((m) => m[0] === 'd' && m[1].t === t)[n]?.[1]);
  return p;
}

const befriend = async (a, b) => {
  await a.call('POST', '/api/friends', { body: { action: 'add', code: b.code } });
  await b.call('POST', '/api/friends', { body: { action: 'accept', code: a.code } });
};

/** Two friends online, each with a wallet. */
async function pair(ca, cb) {
  const a = await player('Ann', ca), b = await player('Bo', cb);
  await befriend(a, b);
  const pa = await connect(a), pb = await connect(b);
  await sleep(50);
  return { a, b, pa, pb };
}

const presence = () => env.PRESENCE.get(env.PRESENCE.idFromName('global'));

describe('coin flip duels', () => {
  it('escrows both stakes and pays the winner twice the wager, conserving money', async () => {
    const { a, b, pa, pb } = await pair(10_000, 5_000);
    pa.send(['d', 'ask', b.code, 3_000]);
    const ask = await pb.duel('ask');
    expect(ask).toMatchObject({ from: a.code, name: 'Ann', c: 3_000 });
    expect((await pa.duel('sent')).id).toBe(ask.id);
    pb.send(['d', 'yes', ask.id]);
    const fa = await pa.duel('flip'), fb = await pb.duel('flip');
    expect(fa).toEqual(fb);
    expect([a.code, b.code]).toContain(fa.win);
    const [wa, wb] = [await a.cents(), await b.cents()];
    expect(wa + wb).toBe(15_000);
    expect(fa.win === a.code ? [wa, wb] : [wb, wa]).toEqual(fa.win === a.code ? [13_000, 2_000] : [8_000, 7_000]);
    pa.ws.close(1000);
    pb.ws.close(1000);
  });

  it('settles a double accept once, and a replayed settlement moves no money', async () => {
    const { a, b, pa, pb } = await pair(4_000, 4_000);
    const pb2 = await connect(b);
    await sleep(50);
    pa.send(['d', 'ask', b.code, 1_000]);
    const ask = await pb.duel('ask');
    await pb2.duel('ask');
    pb.send(['d', 'yes', ask.id]);
    pb2.send(['d', 'yes', ask.id]);
    pb.send(['d', 'yes', ask.id]);
    const flip = await pa.duel('flip');
    await sleep(300);
    expect(pa.got.filter((m) => m[0] === 'd' && m[1].t === 'flip').length).toBe(1);
    const after = [await a.cents(), await b.cents()];
    expect(after[0] + after[1]).toBe(8_000);
    expect(flip.win === a.code ? after : [after[1], after[0]]).toEqual([5_000, 3_000]);
    const winner = flip.win === a.code ? a.id : b.id;
    await runInDurableObject(presence(), async (inst, state) => {
      await state.storage.put('duel:' + flip.id, { id: flip.id, key: 'replay', a: a.id, b: b.id, ac: a.code, bc: b.code, c: 1_000, stage: 'live', win: winner, until: 0 });
      await inst.alarm();
    });
    expect([await a.cents(), await b.cents()]).toEqual(after);
    for (const p of [pa, pb, pb2]) p.ws.close(1000);
  });

  it('refuses a challenge to someone who is not a friend', async () => {
    const a = await player('Ann', 5_000), c = await player('Cy', 5_000);
    const pa = await connect(a), pc = await connect(c);
    await sleep(50);
    pa.send(['d', 'ask', c.code, 500]);
    expect(await pa.duel('off')).toMatchObject({ to: c.code, why: 'friends' });
    await sleep(200);
    expect(pc.got.some((m) => m[0] === 'd')).toBe(false);
    pa.ws.close(1000);
    pc.ws.close(1000);
  });

  it('refuses a wager either wallet cannot cover, and a stake that vanished before the accept refunds', async () => {
    const { a, b, pa, pb } = await pair(5_000, 800);
    pa.send(['d', 'ask', b.code, 1_000]);
    expect(await pa.duel('off')).toMatchObject({ why: 'funds' });
    pa.send(['d', 'ask', b.code, DUEL.min - 1]);
    expect(await pa.duel('off', 1)).toMatchObject({ why: 'bad' });
    pa.send(['d', 'ask', b.code, 700]);
    const ask = await pb.duel('ask');
    const data = JSON.parse(await env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(b.id).first('data'));
    data.sections.wallet.keys.wallet.cents = 100;
    await env.DB.prepare('UPDATE saves SET data = ? WHERE account_id = ?').bind(JSON.stringify(data), b.id).run();
    pb.send(['d', 'yes', ask.id]);
    expect(await pa.duel('off', 2)).toMatchObject({ id: ask.id, why: 'funds' });
    expect([await a.cents(), await b.cents()]).toEqual([5_000, 100]);
    pa.ws.close(1000);
    pb.ws.close(1000);
  });

  it('keeps one pending challenge per pair with a cooldown, and refunds on decline, timeout and disconnect', async () => {
    const { a, b, pa, pb } = await pair(5_000, 5_000);
    pa.send(['d', 'ask', b.code, 500]);
    const ask = await pb.duel('ask');
    pb.send(['d', 'ask', a.code, 500]);
    expect(await pb.duel('off')).toMatchObject({ why: 'pending' });
    pb.send(['d', 'no', ask.id]);
    expect(await pa.duel('off')).toMatchObject({ id: ask.id, why: 'declined' });
    pa.send(['d', 'ask', b.code, 500]);
    expect(await pa.duel('off', 1)).toMatchObject({ why: 'cool' });
    await runInDurableObject(presence(), (inst) => inst.duels.cool.clear());
    pa.send(['d', 'ask', b.code, 500]);
    const late = await pb.duel('ask', 1);
    expect(await pa.duel('off', 2)).toMatchObject({ id: late.id, why: 'timeout' });
    pb.send(['d', 'yes', late.id]);
    await runInDurableObject(presence(), (inst) => inst.duels.cool.clear());
    pa.send(['d', 'ask', b.code, 500]);
    await pb.duel('ask', 2);
    pb.ws.close(1000);
    expect(await pa.duel('off', 3)).toMatchObject({ why: 'gone' });
    await sleep(100);
    expect(pa.got.some((m) => m[0] === 'd' && m[1].t === 'flip')).toBe(false);
    expect([await a.cents(), await b.cents()]).toEqual([5_000, 5_000]);
    pa.ws.close(1000);
  });
});
