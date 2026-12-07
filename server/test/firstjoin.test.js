import { env } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import worker from '../index.js';
import { client } from './helpers.js';
import { SESSION_COOKIE, RT, FUNNEL } from '../../src/net/protocol.js';
import { firstEntry } from '../funnel.js';

const ORIGIN = 'https://ubcsim.test';
const until = async (fn, ms = 2000) => {
  for (let waited = 0; ; waited += 10) {
    const v = await fn();
    if (v) return v;
    if (waited >= ms) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 10));
  }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const roster = (p) => p.text.filter((m) => m[0] === 0 && m[1]?.[1] === 'roster').map((m) => m[1][2]);
const newRoom = () => 'test-' + crypto.randomUUID().slice(0, 8);

/** A guest account (headers on its POST /api/session, such as a bot's User-Agent), named. */
async function guest(name, headers) {
  const c = client(ORIGIN);
  const account = (await c.call('POST', '/api/session', { headers })).data.account.id;
  expect((await c.call('PUT', '/api/profile', { body: { name } })).status).toBe(200);
  return { c, account, name };
}

/** Connects a guest to a room and says hello, in play unless playing is false (still loading). */
async function enter(g, room, x = 0, playing = true) {
  const res = await worker.fetch(new Request(ORIGIN + RT.path + '?room=' + room, { headers: { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + g.c.jar.token } }), env);
  expect(res.status).toBe(101);
  const ws = res.webSocket;
  const p = { ws, text: [] };
  ws.accept();
  ws.addEventListener('message', (e) => { if (typeof e.data === 'string') p.text.push(JSON.parse(e.data)); });
  await until(() => p.text.find((m) => m[0] === 'w'));
  ws.send(JSON.stringify([0, ['h', 'id-' + g.name, g.name, { top: 'tee' }, [0, x, 1, 0, 0, 0, 0, 0], 0, null, playing ? 1 : 0]]));
  return p;
}

/** A watcher alone in a fresh room, past its own join batch. */
async function watcher(room) {
  const g = await guest('Wat');
  await env.DB.prepare('UPDATE inbound SET entered_at = 1 WHERE account_id = ?').bind(g.account).run();
  const w = await enter(g, room);
  await sleep(2200);
  w.text.length = 0;
  return w;
}

describe('first-time join news', () => {
  it('names a first-ever entry once; a repeat login and a reconnect get the plain join', async () => {
    const room = newRoom();
    const w = await watcher(room);
    const bo = await guest('Bo');
    const p = await enter(bo, room, 500);
    const news = await until(() => roster(w)[0], 4000);
    expect(news.join.n).toBe(1);
    expect(news.first).toEqual({ n: 1, names: [['Bo', expect.stringMatching(/^[2-9A-Z]{7}$/)]] });
    expect(await env.DB.prepare('SELECT entered_at FROM inbound WHERE account_id = ?').bind(bo.account).first('entered_at')).toBeGreaterThan(0);

    p.ws.close(1000);
    await sleep(100);
    const again = await enter(bo, room, 500);
    await sleep(2500);
    expect(roster(w)).toHaveLength(1);

    const room2 = newRoom();
    const w2 = await watcher(room2);
    expect((await bo.c.call('POST', '/api/session')).data.account.id).toBe(bo.account);
    const later = await enter(bo, room2, 500);
    const plain = await until(() => roster(w2)[0], 4000);
    expect(plain.join.names.map((n) => n[0])).toEqual(['Bo']);
    expect(plain.first).toBeUndefined();
    for (const s of [w, again, w2, later]) s.ws.close(1000);
  }, 20000);

  it('never names a bot, a VPN or muted session, an account from a used device, or an old account', async () => {
    const bot = await guest('Rob', { 'User-Agent': 'curl/8.4' });
    expect(await firstEntry(env, bot.account, false)).toBe(false);

    const vee = await guest('Vee');
    expect(await firstEntry(env, vee.account, true)).toBe(false);
    expect(await firstEntry(env, vee.account, false)).toBe(false);

    const alt = await guest('Alt');
    await env.DB.prepare('UPDATE inbound SET prior = ? WHERE account_id = ?').bind(vee.account, alt.account).run();
    expect(await firstEntry(env, alt.account, false)).toBe(false);

    const old = await guest('Old');
    expect(await firstEntry(env, old.account, false, Date.now() + FUNNEL.firstMs)).toBe(false);

    const ok = await guest('Ok');
    expect(await firstEntry(env, ok.account, false)).toBe(true);
    expect(await firstEntry(env, ok.account, false)).toBe(false);

    const room = newRoom();
    const w = await watcher(room);
    const flagged = await guest('Vpn');
    await env.DB.prepare('UPDATE sessions SET vpn = 1 WHERE account_id = ?').bind(flagged.account).run();
    const sockets = [await enter(bot, room, 100), await enter(flagged, room, 200)];
    const news = await until(() => roster(w)[0], 4000);
    expect(news.join.n).toBe(2);
    expect(news.first).toBeUndefined();
    for (const s of [w, ...sockets]) s.ws.close(1000);
  }, 20000);

  it('coalesces a burst into one batch and caps first-time batches per room', async () => {
    const room = newRoom();
    const w = await watcher(room);
    const wave = async (names) => {
      const gs = await Promise.all(names.map((n) => guest(n)));
      const before = roster(w).length;
      const ps = await Promise.all(gs.map((g, i) => enter(g, room, 100 * (i + 1))));
      return { ps, news: await until(() => roster(w)[before], 4000) };
    };
    const a = await wave(['A1', 'A2', 'A3', 'A4']);
    expect(roster(w)).toHaveLength(1);
    expect(a.news.first.n).toBe(4);
    expect(a.news.join.n).toBe(4);
    await sleep(2100);
    const b = await wave(['B1']);
    expect(b.news.first.n).toBe(1);
    await sleep(2100);
    const c = await wave(['C1', 'C2']);
    expect(c.news.first).toBeUndefined();
    expect(c.news.join.n).toBe(2);
    for (const s of [w, ...a.ps, ...b.ps, ...c.ps]) s.ws.close(1000);
  }, 30000);

  it('announces a join only once the player starts, and a leave only after an announced join', async () => {
    const room = newRoom();
    const w = await watcher(room);
    const lo = await guest('Lo');
    const bounce = await enter(lo, room, 100, false);
    await sleep(2500);
    bounce.ws.close(1000);
    await sleep(2500);
    expect(roster(w)).toEqual([]);

    const st = await guest('St');
    const p = await enter(st, room, 200, false);
    await sleep(2500);
    expect(roster(w)).toEqual([]);
    p.ws.send(JSON.stringify([0, ['h', 'id-St', 'St', { top: 'tee' }, [0, 200, 1, 0, 0, 0, 0, 0], 0, null, 1]]));
    const news = await until(() => roster(w)[0], 4000);
    expect(news.join.names.map((n) => n[0])).toEqual(['St']);
    expect(news.first.names.map((n) => n[0])).toEqual(['St']);
    p.ws.send(JSON.stringify([0, ['h', 'id-St', 'St', { top: 'polo' }, [0, 200, 1, 0, 0, 0, 0, 0], 0, null, 1]]));
    await sleep(2500);
    expect(roster(w)).toHaveLength(1);
    p.ws.close(1000);
    const left = await until(() => roster(w)[1], 35000);
    expect(left.leave.names.map((n) => n[0])).toEqual(['St']);
    expect(left.join).toBeNull();
    expect(roster(w)).toHaveLength(2);
    w.ws.close(1000);
  }, 60000);
});
