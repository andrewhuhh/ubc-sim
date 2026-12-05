import { env } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import worker from '../index.js';
import { client, established } from './helpers.js';
import { SESSION_COOKIE, PRESENCE, HOME_ROOM, unitRoom } from '../../src/net/protocol.js';

const ORIGIN = 'https://ubcsim.test';
const until = async (fn, ms = 3000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = fn();
    if (v) return v;
    if (Date.now() > end) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 10));
  }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function player(name) {
  const c = client(ORIGIN);
  await established((await c.call('POST', '/api/session')).data.account.id);
  await c.call('PUT', '/api/profile', { body: { name } });
  c.code = (await c.call('GET', '/api/friends')).data.code;
  return c;
}

async function connect(c) {
  const res = await worker.fetch(new Request(ORIGIN + PRESENCE.path, { headers: { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + c.jar.token } }), env);
  expect(res.status).toBe(101);
  const ws = res.webSocket;
  const got = [];
  ws.accept();
  ws.addEventListener('message', (e) => got.push(JSON.parse(e.data)));
  return { ws, got, send: (m) => ws.send(JSON.stringify(m)) };
}

const befriend = async (a, b) => {
  await a.call('POST', '/api/friends', { body: { action: 'add', code: b.code } });
  await b.call('POST', '/api/friends', { body: { action: 'accept', code: a.code } });
};

describe('presence', () => {
  it('needs a session', async () => {
    const res = await worker.fetch(new Request(ORIGIN + PRESENCE.path, { headers: { Upgrade: 'websocket' } }), env);
    expect(res.status).toBe(401);
  });

  it('shares positions with friends only, at any distance', async () => {
    const a = await player('Ann'), b = await player('Bo'), c = await player('Cy');
    await befriend(a, b);
    const pa = await connect(a), pb = await connect(b), pc = await connect(c);
    pa.send(['p', 'world', 4000, -2500, 0]);
    const f = await until(() => pb.got.find((m) => m[0] === 'f' && m[1].some((e) => e[0] === a.code && e[2] === 4000)));
    expect(f[1].find((e) => e[0] === a.code)).toEqual([a.code, 'world', 4000, -2500, 0]);
    await sleep(1200);
    expect(pc.got.some((m) => m[0] === 'f')).toBe(false);
    pa.ws.close(1000);
    await until(() => pb.got.find((m) => m[0] === 'x' && m[1] === a.code));
    pb.ws.close(1000);
    pc.ws.close(1000);
  });

  it('shows a friend in their unit realm as at home, without the room key', async () => {
    const a = await player('Ann'), b = await player('Bo');
    await befriend(a, b);
    const pa = await connect(a), pb = await connect(b);
    pa.send(['p', unitRoom('0f0e0d0c-0b0a-4000-8000-000000000001'), -640, 206, 0]);
    const f = await until(() => pb.got.find((m) => m[0] === 'f' && m[1].some((e) => e[0] === a.code && e[1] === HOME_ROOM)));
    expect(f[1].find((e) => e[0] === a.code)).toEqual([a.code, HOME_ROOM, -640, 206, 0]);
    pa.ws.close(1000);
    pb.ws.close(1000);
  });

  it('tells both sides when a friendship changes and sends the snapshot', async () => {
    const a = await player('Ann'), b = await player('Bo');
    const pa = await connect(a), pb = await connect(b);
    pa.send(['p', 'world', 1, 2, 1]);
    await befriend(a, b);
    await until(() => pa.got.find((m) => m[0] === 'r'));
    await until(() => pb.got.find((m) => m[0] === 'r'));
    await until(() => pb.got.find((m) => m[0] === 'f' && m[1].some((e) => e[0] === a.code)));
    await a.call('POST', '/api/friends', { body: { action: 'remove', code: b.code } });
    await until(() => pb.got.find((m) => m[0] === 'x' && m[1] === a.code));
    pa.ws.close(1000);
    pb.ws.close(1000);
  });

  it('tells the recipient live when a request is cancelled', async () => {
    const a = await player('Ann'), b = await player('Bo');
    await a.call('POST', '/api/friends', { body: { action: 'add', code: b.code } });
    const pb = await connect(b);
    pb.send(['p', 'world', 1, 2, 1]);
    await sleep(50);
    pb.got.length = 0;
    await a.call('POST', '/api/friends', { body: { action: 'cancel', code: b.code } });
    await until(() => pb.got.find((m) => m[0] === 'r'));
    expect((await b.call('GET', '/api/friends')).data.incoming).toEqual([]);
    pb.ws.close(1000);
  });

  it('delivers messages live', async () => {
    const a = await player('Ann'), b = await player('Bo');
    const pb = await connect(b);
    await a.call('POST', '/api/messages', { body: { to: b.code, body: 'yo' } });
    const m = await until(() => pb.got.find((x) => x[0] === 'm'));
    expect(m[1]).toMatchObject({ from: a.code, to: b.code, body: 'yo', name: 'Ann' });
    pb.ws.close(1000);
  });

  it('relays call signals between friends only, and tells the callee\'s other tabs when one answers', async () => {
    const a = await player('Ann'), b = await player('Bo'), c = await player('Cy');
    await befriend(a, b);
    const pa = await connect(a), pb = await connect(b), pb2 = await connect(b), pc = await connect(c);
    await sleep(50);
    pa.send(['c', b.code, { t: 'ring', id: 'k1' }]);
    await until(() => pb.got.find((m) => m[0] === 'c' && m[1] === a.code && m[2].t === 'ring'));
    await until(() => pb2.got.find((m) => m[0] === 'c' && m[2].t === 'ring'));
    pb.send(['c', a.code, { t: 'ok', id: 'k1' }]);
    await until(() => pa.got.find((m) => m[0] === 'c' && m[2].t === 'ok'));
    await until(() => pb2.got.find((m) => m[0] === 'c' && m[2].t === 'taken' && m[2].id === 'k1'));
    pc.send(['c', b.code, { t: 'ring', id: 'k2' }]);
    await sleep(200);
    expect(pb.got.some((m) => m[0] === 'c' && m[2].id === 'k2')).toBe(false);
    for (const p of [pa, pb, pb2, pc]) p.ws.close(1000);
  });
});
