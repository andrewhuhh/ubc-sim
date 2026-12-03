import { env, runInDurableObject } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import worker from '../index.js';
import { client } from './helpers.js';
import { SESSION_COOKIE, CASINO, RT, NEWS, regionName } from '../../src/net/protocol.js';
import { ROULETTE } from '../../src/activities/casino/house.js';
import { rouletteReturn, bigSixReturn, BIG_SIX } from '../../src/activities/casino/rules.js';
import { raceReturn, odds } from '../../src/activities/casino/racedata.js';

const ORIGIN = 'https://ubcsim.test';
const ROUND = Number(env.CASINO_ROUND_MS), SHUT = Math.round((CASINO.shut * ROUND) / CASINO.round);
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
const roundNow = () => Math.floor(Date.now() / ROUND);
const RACE_ROUND = Math.round((CASINO.race.round * ROUND) / CASINO.round), RACE_SHUT = Math.round((CASINO.race.shut * ROUND) / CASINO.round);
/** Waits for the start of a fresh betting window and returns its round. */
const opening = async () => {
  await until(() => Date.now() % ROUND < ROUND * 0.1, ROUND * 2);
  return roundNow();
};

let seq = 0;
async function player(room, cents) {
  const c = client(ORIGIN);
  const id = (await c.call('POST', '/api/session')).data.account.id;
  if (cents != null) {
    await c.call('POST', '/api/econ', { body: { cid: 'seed', acts: [{ n: 1, t: 'earn', src: 'bluechip', c: 100 }] } });
    const data = JSON.parse(await env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(id).first('data'));
    data.sections.wallet.keys.wallet.cents = cents;
    await env.DB.prepare('UPDATE saves SET data = ? WHERE account_id = ?').bind(JSON.stringify(data), id).run();
  }
  const res = await worker.fetch(new Request(ORIGIN + CASINO.path + '?room=' + room, { headers: { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + c.jar.token } }), env);
  expect(res.status).toBe(101);
  const ws = res.webSocket;
  const p = { ws, c, id, msgs: [] };
  ws.accept();
  ws.addEventListener('message', (e) => p.msgs.push(JSON.parse(e.data)));
  await until(() => p.msgs.find((m) => m[0] === 'hi'));
  p.send = (m) => ws.send(JSON.stringify(m));
  p.sub = async (table) => {
    p.send(['sub', table, 'pid-' + id.slice(0, 6), true]);
    await until(() => p.msgs.find((m) => m[0] === 't' && m[1] === table));
  };
  p.bet = async (table, r, bets, n = ++seq) => {
    p.send(['bet', table, r, bets, n]);
    return (await until(() => p.msgs.find((m) => (m[0] === 'ok' || m[0] === 'no') && m[2] === n)));
  };
  p.cents = async () => JSON.parse(await env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(id).first('data')).sections.wallet.keys.wallet.cents;
  p.draw = (table, r) => until(() => p.msgs.find((m) => m[0] === 'draw' && m[1] === table && m[2] === r), ROUND * 3);
  return p;
}

const room = () => 'casino-' + crypto.randomUUID().slice(0, 8);

/** Puts a casino player in the room's Region too and collects the room's feed lines. */
async function listen(rm, p, name) {
  expect((await p.c.call('PUT', '/api/profile', { body: { name } })).status).toBe(200);
  const res = await worker.fetch(new Request(ORIGIN + RT.path + '?room=' + rm, { headers: { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + p.c.jar.token } }), env);
  expect(res.status).toBe(101);
  const ws = res.webSocket, feed = [];
  ws.accept();
  ws.addEventListener('message', (e) => {
    if (typeof e.data !== 'string') return;
    const m = JSON.parse(e.data);
    if (m[0] === 0 && m[1]?.[1] === 'feed') feed.push(...m[1][2].filter((it) => it.k !== 'frenzy'));
  });
  ws.send(JSON.stringify([0, ['h', 'id-' + name, name, { top: 'tee' }, [0, 0, 1, 0, 0, 0, 0, 0], 0, null]]));
  const region = env.REGION.get(env.REGION.idFromName(regionName(rm)));
  await until(() => runInDurableObject(region, (r) => [...r.conns.values()].some((o) => o.hello && o.account === p.id)));
  return { ws, feed };
}

describe('casino tables', () => {
  it('needs a session and a room', async () => {
    expect((await worker.fetch(new Request(ORIGIN + CASINO.path + '?room=world', { headers: { Upgrade: 'websocket' } }), env)).status).toBe(401);
    const c = client(ORIGIN);
    await c.call('POST', '/api/session');
    expect((await worker.fetch(new Request(ORIGIN + CASINO.path + '?room=../x', { headers: { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + c.jar.token } }), env)).status).toBe(400);
  });

  it('answers a ping with the time it was answered, so the client clock can bracket it', async () => {
    const p = await player(room());
    const sent = Date.now();
    p.send(['ping', sent]);
    const pong = await until(() => p.msgs.find((m) => m[0] === 'pong'));
    expect(pong[1]).toBe(sent);
    expect(pong[2]).toBeGreaterThanOrEqual(sent);
    expect(pong[2]).toBeLessThanOrEqual(Date.now());
  });

  it('settles one shared roulette round for everyone at the table', async () => {
    const rm = room();
    const a = await player(rm, 10_000), b = await player(rm, 10_000), watcher = await player(rm);
    for (const p of [a, b, watcher]) await p.sub('rl');
    const r = await opening();
    expect((await a.bet('rl', r, { red: 500, n17: 100 }))[0]).toBe('ok');
    expect((await b.bet('rl', r, { black: 1000 }))[0]).toBe('ok');
    expect(await a.cents()).toBe(10_000 - 600);
    await until(() => watcher.msgs.some((m) => m[0] === 'felt' && m[3].length === 2));
    const [da, db, dw] = await Promise.all([a.draw('rl', r), b.draw('rl', r), watcher.draw('rl', r)]);
    expect(db[3]).toEqual(da[3]);
    expect(dw[3]).toEqual(da[3]);
    const n = da[3].n;
    expect(da[4]).toEqual({ stake: 600, pay: rouletteReturn({ red: 500, n17: 100 }, n) });
    expect(dw[4]).toEqual({ stake: 0, pay: 0 });
    await until(async () => (await a.cents()) === 10_000 - 600 + da[4].pay && (await b.cents()) === 10_000 - 1000 + db[4].pay);
  });

  it('spins one Big Six wheel for everyone and pays the symbol it lands on', async () => {
    const rm = room();
    const a = await player(rm, 10_000), b = await player(rm, 10_000), watcher = await player(rm);
    for (const p of [a, b, watcher]) await p.sub('b6');
    const r = await opening();
    const mine = { 1: 300, 2: 200, joker: 100 };
    expect((await a.bet('b6', r, mine))[0]).toBe('ok');
    expect((await b.bet('b6', r, { logo: 10 }))[3]).toBe('min');
    expect((await b.bet('b6', r, { 3: 500 }))[3]).toBe('bad_bet');
    expect((await b.bet('b6', r, { 20: 500 }))[0]).toBe('ok');
    await until(() => watcher.msgs.some((m) => m[0] === 'felt' && m[1] === 'b6' && m[3].length === 2));
    const [da, db, dw] = await Promise.all([a.draw('b6', r), b.draw('b6', r), watcher.draw('b6', r)]);
    expect(db[3]).toEqual(da[3]);
    expect(dw[3]).toEqual(da[3]);
    const i = da[3].i;
    expect(Number.isInteger(i) && i >= 0 && i < BIG_SIX.length).toBe(true);
    expect(da[4]).toEqual({ stake: 600, pay: bigSixReturn(mine, i) });
    expect(db[4]).toEqual({ stake: 500, pay: bigSixReturn({ 20: 500 }, i) });
    await until(async () => (await a.cents()) === 10_000 - 600 + da[4].pay && (await b.cents()) === 10_000 - 500 + db[4].pay);
  });

  it('announces a round lost by more than NEWS.minLoss net, however much its losing bets came to', async () => {
    const rm = room();
    const even = await player(rm, 400_000), over = await player(rm, 400_000);
    const { feed } = await listen(rm, even, 'Even');
    await listen(rm, over, 'Over');
    const every = (c) => Object.fromEntries(Array.from({ length: 37 }, (_, n) => ['n' + n, c]));
    for (const p of [even, over]) await p.sub('rl');
    const r = await opening();
    expect((await even.bet('rl', r, every(NEWS.minLoss)))[0]).toBe('ok');
    expect((await over.bet('rl', r, every(NEWS.minLoss + 1)))[0]).toBe('ok');
    const [de, dov] = await Promise.all([even.draw('rl', r), over.draw('rl', r)]);
    const drawn = Date.now();
    expect(de[4]).toEqual({ stake: 37 * NEWS.minLoss, pay: 36 * NEWS.minLoss });
    expect(dov[4]).toEqual({ stake: 37 * (NEWS.minLoss + 1), pay: 36 * (NEWS.minLoss + 1) });
    await until(() => feed.length, 5000);
    expect(Date.now() - drawn).toBeGreaterThanOrEqual((ROULETTE.reveal * ROUND) / CASINO.round - 20);
    await sleep(2500);
    expect(feed).toEqual([{ k: 'loss', game: 'Roulette', c: NEWS.minLoss + 1, name: 'Over', code: expect.any(String) }]);
  }, 20000);

  it('refuses a forged bet after no more bets, for another round, or one the wallet cannot cover', async () => {
    const p = await player(room(), 2000);
    await p.sub('dc');
    const r = await opening();
    expect(await p.bet('dc', r + 1, { 6: 100 })).toEqual(['no', 'dc', expect.any(Number), 'closed']);
    expect(await p.bet('dc', r - 1, { 6: 100 })).toEqual(['no', 'dc', expect.any(Number), 'closed']);
    expect((await p.bet('dc', r, { 6: 5000 }))[3]).toBe('funds');
    expect((await p.bet('dc', r, { 7: 100 }))[3]).toBe('bad_bet');
    expect((await p.bet('dc', r, { 6: 10 }))[3]).toBe('min');
    await until(() => Date.now() % ROUND >= SHUT && roundNow() === r, ROUND);
    expect((await p.bet('dc', r, { 6: 100 }))[3]).toBe('closed');
    expect(await p.cents()).toBe(2000);
    const late = await env.DB.prepare("SELECT detail FROM anomalies WHERE account_id = ? AND kind = 'casino_late'").bind(p.id).first('detail');
    expect(JSON.parse(late).n).toBeGreaterThan(0);
  });

  it('takes a replayed bet once', async () => {
    const p = await player(room(), 2000);
    await p.sub('rl');
    const r = await opening();
    const n = ++seq;
    expect((await p.bet('rl', r, { red: 100 }, n))[0]).toBe('ok');
    p.send(['bet', 'rl', r, { red: 100 }, n]);
    p.send(['bet', 'rl', r, { red: 100 }, n - 1]);
    await sleep(100);
    expect(p.msgs.filter((m) => m[0] === 'ok' || m[0] === 'no')).toHaveLength(1);
    expect(await p.cents()).toBe(1900);
  });

  it('pays a player who disconnected mid-round, and logs a big win', async () => {
    const p = await player(room(), 5_000_000);
    await p.sub('dc');
    const r = await opening();
    const bets = { 1: 500_000, 2: 500_000, 3: 500_000, 4: 500_000, 5: 500_000, 6: 500_000 };
    expect((await p.bet('dc', r, bets))[0]).toBe('ok');
    p.ws.close();
    await until(async () => (await p.cents()) > 2_000_000, ROUND * 4);
    const pay = (await p.cents()) - 2_000_000;
    expect(pay).toBeGreaterThanOrEqual(2_000_000);
    const big = await env.DB.prepare("SELECT detail FROM anomalies WHERE account_id = ? AND kind = 'econ'").bind(p.id).all();
    expect(big.results.some((x) => JSON.parse(x.detail).some((d) => d.t === 'dice' && d.big === pay))).toBe(true);
  });

  it('runs one race for everyone on its own clock, pays win, place and show at the posted odds and conserves money', async () => {
    const rm = room();
    const a = await player(rm, 50_000), b = await player(rm, 50_000), watcher = await player(rm);
    for (const p of [a, b, watcher]) await p.sub('hr');
    await until(() => Date.now() % RACE_ROUND < RACE_ROUND * 0.1, RACE_ROUND * 2);
    const r = Math.floor(Date.now() / RACE_ROUND);
    const betsA = { w1: 1000, p4: 500, s8: 300 }, betsB = { w2: 2000, w3: 2000, s5: 700 };
    expect((await a.bet('hr', r, betsA))[0]).toBe('ok');
    expect((await b.bet('hr', r, betsB))[0]).toBe('ok');
    expect((await a.bet('hr', r, { w9: 100 }))[3]).toBe('bad_bet');
    expect((await a.bet('hr', r, { w1: 10 }))[0]).toBe('ok');
    const staked = 1800 + 10 + 4700;
    expect((await a.cents()) + (await b.cents())).toBe(100_000 - staked);
    const draw = (p) => until(() => p.msgs.find((m) => m[0] === 'draw' && m[1] === 'hr' && m[2] === r), RACE_ROUND * 2);
    const [da, db, dw] = await Promise.all([draw(a), draw(b), draw(watcher)]);
    const order = da[3].order;
    expect([...order].sort()).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(db[3]).toEqual(da[3]);
    expect(dw[3]).toEqual(da[3]);
    const payA = raceReturn({ ...betsA, w1: 1010 }, order, r), payB = raceReturn(betsB, order, r);
    expect(da[4]).toEqual({ stake: 1810, pay: payA });
    expect(db[4]).toEqual({ stake: 4700, pay: payB });
    const o = odds(r);
    if (order[0] === 1) expect(payB).toBeGreaterThanOrEqual(Math.floor((2000 * o.w[1]) / 100));
    await until(async () => (await a.cents()) === 50_000 - 1810 + payA && (await b.cents()) === 50_000 - 4700 + payB, RACE_ROUND);
    expect((await a.cents()) + (await b.cents()) + (staked - payA - payB)).toBe(100_000);
    expect(dw[4]).toEqual({ stake: 0, pay: 0 });
    await until(() => Date.now() % RACE_ROUND >= RACE_SHUT && Math.floor(Date.now() / RACE_ROUND) === r + 1, RACE_ROUND * 2);
    expect((await a.bet('hr', r + 1, { w1: 100 }))[3]).toBe('closed');
  }, RACE_ROUND * 5);

  it('refunds bets cleared before no more bets', async () => {
    const p = await player(room(), 2000);
    await p.sub('rl');
    const r = await opening();
    expect((await p.bet('rl', r, { odd: 300 }))[0]).toBe('ok');
    const n = ++seq;
    p.send(['clear', 'rl', r, n]);
    expect(await until(() => p.msgs.find((m) => m[0] === 'ok' && m[2] === n))).toEqual(['ok', 'rl', n, {}]);
    expect(await p.cents()).toBe(2000);
    const d = await p.draw('rl', r);
    expect(d[4]).toEqual({ stake: 0, pay: 0 });
  });
});
