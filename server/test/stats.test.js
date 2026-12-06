import { env, runInDurableObject } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import worker from '../index.js';
import { client, established } from './helpers.js';
import { SESSION_COOKIE, PRESENCE, SLING } from '../../src/net/protocol.js';
import { BY_ID, recordable } from '../../src/activities/fishing/fishloot.js';

const ITEMS = Object.values(BY_ID);
import { presence } from '../social.js';
import { bump, countCatches, countRound } from '../stats.js';

const ORIGIN = 'https://ubcsim.test';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function player(name) {
  const c = client(ORIGIN);
  c.id = (await c.call('POST', '/api/session')).data.account.id;
  await established(c.id);
  await c.call('PUT', '/api/profile', { body: { name } });
  c.code = (await c.call('GET', '/api/friends')).data.code;
  return c;
}
const befriend = async (a, b) => {
  await a.call('POST', '/api/friends', { body: { action: 'add', code: b.code } });
  await b.call('POST', '/api/friends', { body: { action: 'accept', code: a.code } });
};
const stat = async (id, k) => (await env.DB.prepare('SELECT n FROM player_stats WHERE account_id = ? AND stat = ?').bind(id, k).first('n')) ?? 0;
const card = async (c, code) => (await c.call('GET', '/api/player?code=' + code)).data;

describe('player stats counters', () => {
  it('sums counts, keeps maxima and counts only fish catches per spot and rod', async () => {
    const a = await player('Ann');
    const fish = ITEMS.find((it) => recordable(it)), junk = ITEMS.find((it) => it.kind === 'junk');
    await countCatches(env, a.id, [{ id: fish.id, zone: 'tower' }, { id: fish.id, zone: 'tower', rod: 'surf' }, { id: junk.id, zone: 'tower' }]);
    expect([await stat(a.id, 'zone:tower'), await stat(a.id, 'rod:starter'), await stat(a.id, 'rod:surf')]).toEqual([2, 1, 1]);
    await countRound(env, a.id, 'Blackjack', 500);
    await countRound(env, a.id, 'Blackjack', -1200);
    await countRound(env, a.id, 'Blackjack', 300);
    await countRound(env, a.id, 'Nonsense', 300);
    expect([await stat(a.id, 'cas:bj:n'), await stat(a.id, 'cas:bj:w'), await stat(a.id, 'cas:bj:net'), await stat(a.id, 'cas:bj:best')]).toEqual([3, 2, -400, 500]);
    await bump(env, a.id, { 'bad': 1.5 });
    expect(await stat(a.id, 'bad')).toBe(0);
  });

  it('counts a settled casino round from the Casino object', async () => {
    const a = await player('Ann');
    await runInDurableObject(env.CASINO.get(env.CASINO.idFromName('stats-' + crypto.randomUUID().slice(0, 8))), async (inst) => {
      inst.settled(a.id, 'Roulette', 3500);
      inst.settled(a.id, 'Roulette', -100);
      await sleep(50);
    });
    expect([await stat(a.id, 'cas:roulette:n'), await stat(a.id, 'cas:roulette:w'), await stat(a.id, 'cas:roulette:net'), await stat(a.id, 'cas:roulette:best')]).toEqual([2, 1, 3400, 3500]);
  });

  it('counts races entered, races against others and wins when a race ends', async () => {
    const a = await player('Ann'), b = await player('Bo');
    await runInDurableObject(env.RACE.get(env.RACE.idFromName('stats/race/' + crypto.randomUUID().slice(0, 8))), async (inst) => {
      inst.s = { room: 'stats', route: 'stairs', phase: 'race', members: {}, racers: { 1: { name: 'Ann', account: a.id, ms: 50000, out: false }, 2: { name: 'Bo', account: b.id, ms: 61000, out: false } } };
      await inst.end();
      inst.s = { room: 'stats', route: 'stairs', phase: 'race', members: {}, racers: { 1: { name: 'Bo', account: b.id, ms: 70000, out: false } } };
      await inst.end();
    });
    expect([await stat(a.id, 'race'), await stat(a.id, 'race:vs'), await stat(a.id, 'race:win')]).toEqual([1, 1, 1]);
    expect([await stat(b.id, 'race'), await stat(b.id, 'race:vs'), await stat(b.id, 'race:win')]).toEqual([2, 1, 0]);
  });
});

describe('web-sling distance', () => {
  it('credits at most SLING.rate m/s of the time since the last report, and SLING.window of it at once', async () => {
    const a = await player('Ann');
    const res = await worker.fetch(new Request(ORIGIN + PRESENCE.path, { headers: { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + a.jar.token } }), env);
    const ws = res.webSocket;
    ws.accept();
    const back = (ms) => runInDurableObject(presence(env), (p) => { [...p.accts.values()].find((x) => x.id === a.id).slung = Date.now() - ms; });
    const send = async (m) => {
      ws.send(JSON.stringify(['l', m]));
      await sleep(80);
    };
    await back(10000);
    await send(150);
    expect(await stat(a.id, 'sling')).toBe(150);
    await back(10000);
    await send(1e6);
    expect(await stat(a.id, 'sling')).toBe(150 + SLING.rate * 10);
    await send(1e6);
    expect(await stat(a.id, 'sling')).toBeLessThan(150 + SLING.rate * 11);
    const was = await stat(a.id, 'sling');
    await back(3600000);
    await send(1e9);
    expect(await stat(a.id, 'sling')).toBe(was + (SLING.rate * SLING.window) / 1000);
    await send(-5);
    await send('x');
    expect(await stat(a.id, 'sling')).toBe(was + (SLING.rate * SLING.window) / 1000);
    ws.close(1000);
  });
});

describe('profile stats on GET /api/player', () => {
  it('shows fishing, sling and races to anyone and the casino only to friends and yourself', async () => {
    const a = await player('Ann'), b = await player('Bo'), c = await player('Cy');
    const byTier = (t) => ITEMS.find((it) => recordable(it) && it.tier === t);
    const junk = ITEMS.find((it) => it.kind === 'junk');
    const book = { v: 1, total: 13, species: { [byTier(0).id]: { n: 7 }, [byTier(2).id]: { n: 3 }, [byTier(4).id]: { n: 1 }, [junk.id]: { n: 2 } } };
    await env.DB.prepare('INSERT INTO saves (account_id, version, data, updated_at) VALUES (?, 1, ?, ?)').bind(b.id, JSON.stringify({ v: 2, sections: { fishing: { v: 1, keys: { fishbook: book } } } }), Date.now()).run();
    await bump(env, b.id, { 'zone:tower': 4, 'zone:spanish': 9, 'rod:starter': 2, 'rod:jig': 11, sling: 4321, race: 6, 'race:vs': 4, 'race:win': 3, 'cas:bj:n': 5, 'cas:bj:w': 2, 'cas:bj:net': -700 }, { 'cas:bj:best': 900 });
    await env.DB.batch([
      env.DB.prepare('INSERT INTO table_moves (account_id, key, c, at) VALUES (?, ?, ?, ?)').bind(b.id, 'duel:x1:a', -2000, 1),
      env.DB.prepare('INSERT INTO table_moves (account_id, key, c, at) VALUES (?, ?, ?, ?)').bind(b.id, 'duel:x1:w', 4000, 1),
      env.DB.prepare('INSERT INTO table_moves (account_id, key, c, at) VALUES (?, ?, ?, ?)').bind(b.id, 'duel:x2:b', -500, 1),
      env.DB.prepare('INSERT INTO table_moves (account_id, key, c, at) VALUES (?, ?, ?, ?)').bind(b.id, 'duel:x3:a', -300, 1),
      env.DB.prepare('INSERT INTO table_moves (account_id, key, c, at) VALUES (?, ?, ?, ?)').bind(b.id, 'duel:x3:r', 300, 1),
    ]);
    const open = { fish: [7, 0, 3, 0, 1, 0], rod: 'jig', spot: 'spanish', sling: 4321, races: [6, 4, 3] };
    expect((await card(c, b.code)).stats).toEqual(open);
    await befriend(a, b);
    const casino = [['bj', 5, 2, -700, 900], ['flip', 2, 1, 1500, 2000]];
    expect((await card(a, b.code)).stats).toEqual({ ...open, casino });
    expect((await card(b, b.code)).stats).toEqual({ ...open, casino });
    expect((await card(a, c.code)).stats).toEqual({ fish: [0, 0, 0, 0, 0, 0], rod: null, spot: null, sling: 0, races: [0, 0, 0] });
  });
});
