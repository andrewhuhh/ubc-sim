import { env, runInDurableObject } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import worker from '../index.js';
import { client, established } from './helpers.js';
import { SESSION_COOKIE, PRESENCE, WAVE } from '../../src/net/protocol.js';
import { presence } from '../social.js';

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
  ws.addEventListener('message', (e) => { got.push(JSON.parse(e.data)); });
  const p = { ws, got, send: (m) => ws.send(JSON.stringify(m)) };
  /** Waves at code and returns the server's answer. */
  p.wave = async (code) => {
    const n = got.length;
    p.send(['wave', code]);
    return (await until(() => got.slice(n).find((m) => m[0] === 'waved' && m[1] === code)))[2];
  };
  return p;
}

const befriend = async (a, b) => {
  await a.call('POST', '/api/friends', { body: { action: 'add', code: b.code } });
  await b.call('POST', '/api/friends', { body: { action: 'accept', code: a.code } });
};
const idOf = (code) => runInDurableObject(presence(env), (p) => [...p.accts.values()].find((x) => x.code === code).id);
const waves = (p, code) => p.got.filter((m) => m[0] === 'wave' && m[1] === code).length;

describe('waves', () => {
  it('delivers a wave to every tab of a friend, and lets them wave back', async () => {
    const a = await player('Ann'), b = await player('Bo');
    await befriend(a, b);
    const pa = await connect(a), pb = await connect(b), pb2 = await connect(b);
    await sleep(50);
    expect(await pa.wave(b.code)).toBe('ok');
    await until(() => waves(pb, a.code) && waves(pb2, a.code));
    expect(await pb.wave(a.code)).toBe('ok');
    await until(() => waves(pa, b.code));
    for (const p of [pa, pb, pb2]) p.ws.close(1000);
  });

  it('refuses a non-friend and delivers nothing', async () => {
    const a = await player('Ann'), c = await player('Cy');
    const pa = await connect(a), pc = await connect(c);
    await sleep(50);
    expect(await pa.wave(c.code)).toBe('friends');
    await sleep(100);
    expect(waves(pc, a.code)).toBe(0);
    for (const p of [pa, pc]) p.ws.close(1000);
  });

  it('says a friend is offline', async () => {
    const a = await player('Ann'), b = await player('Bo');
    await befriend(a, b);
    const pa = await connect(a);
    await sleep(50);
    expect(await pa.wave(b.code)).toBe('offline');
    pa.ws.close(1000);
  });

  it('allows one wave per pair each WAVE.pair and WAVE.max a sender each WAVE.window', async () => {
    const a = await player('Ann'), b = await player('Bo'), c = await player('Cy');
    await befriend(a, b);
    await befriend(a, c);
    const pa = await connect(a), pb = await connect(b), pc = await connect(c);
    await sleep(50);
    expect(await pa.wave(b.code)).toBe('ok');
    expect(await pa.wave(b.code)).toBe('pair');
    await sleep(100);
    expect(waves(pb, a.code)).toBe(1);
    const ida = await idOf(a.code);
    await runInDurableObject(presence(env), (p) => { p.waves.set(ida, Array(WAVE.max).fill(Date.now())); });
    expect(await pa.wave(c.code)).toBe('rate');
    await runInDurableObject(presence(env), (p) => { p.waves.set(ida, Array(WAVE.max).fill(Date.now() - WAVE.window)); });
    expect(await pa.wave(c.code)).toBe('ok');
    await until(() => waves(pc, a.code));
    for (const p of [pa, pb, pc]) p.ws.close(1000);
  });

  it('does no D1 read for a wave the pair or sender limit refuses, and gives the limits back on a block', async () => {
    const a = await player('Ann'), b = await player('Bo'), c = await player('Cy');
    await befriend(a, b);
    await befriend(a, c);
    const pa = await connect(a), pb = await connect(b), pc = await connect(c);
    await sleep(50);
    const reads = () => runInDurableObject(presence(env), (p) => p.reads);
    await runInDurableObject(presence(env), (p) => {
      p.reads = 0;
      p.realEnv = p.env;
      const db = p.env.DB, prepare = db.prepare.bind(db);
      p.env = { ...p.env, DB: { ...db, prepare: (q) => { p.reads++; return prepare(q); } } };
    });
    expect(await pa.wave(b.code)).toBe('ok');
    expect(await reads()).toBe(1);
    expect(await pa.wave(b.code)).toBe('pair');
    expect(await pa.wave(b.code)).toBe('pair');
    expect(await reads()).toBe(1);
    const ida = await idOf(a.code);
    await runInDurableObject(presence(env), (p) => { p.waves.set(ida, Array(WAVE.max).fill(Date.now())); });
    expect(await pa.wave(c.code)).toBe('rate');
    expect(await reads()).toBe(1);
    await runInDurableObject(presence(env), (p) => { p.waves.set(ida, []); });
    expect((await a.call('POST', '/api/friends', { body: { action: 'block', code: c.code } })).status).toBe(200);
    const idc = await idOf(c.code);
    await runInDurableObject(presence(env), (p) => {
      p.accts.get(ida).friends.set(idc, c.code);
      p.accts.get(idc).friends.set(ida, a.code);
    });
    expect(await pa.wave(c.code)).toBe('friends');
    expect(await runInDurableObject(presence(env), (p) => [p.waves.get(ida).length, p.pairs.has(ida + '>' + idc)])).toEqual([0, false]);
    await runInDurableObject(presence(env), (p) => { p.env = p.realEnv; });
    for (const p of [pa, pb, pc]) p.ws.close(1000);
  });

  it('refuses while either side is muted', async () => {
    const a = await player('Ann'), b = await player('Bo');
    await befriend(a, b);
    const pa = await connect(a), pb = await connect(b);
    await sleep(50);
    const ida = await idOf(a.code);
    await runInDurableObject(presence(env), (p) => { p.mute(ida, -1); });
    expect(await pa.wave(b.code)).toBe('muted');
    expect(await pb.wave(a.code)).toBe('unavailable');
    await sleep(100);
    expect(waves(pa, b.code) + waves(pb, a.code)).toBe(0);
    for (const p of [pa, pb]) p.ws.close(1000);
  });

  it('refuses across a block in both directions, even before the friend lists reload', async () => {
    const a = await player('Ann'), b = await player('Bo');
    await befriend(a, b);
    const pa = await connect(a), pb = await connect(b);
    await sleep(50);
    const [ida, idb] = [await idOf(a.code), await idOf(b.code)];
    expect((await a.call('POST', '/api/friends', { body: { action: 'block', code: b.code } })).status).toBe(200);
    expect(await pb.wave(a.code)).toBe('friends');
    expect(await pa.wave(b.code)).toBe('friends');
    await runInDurableObject(presence(env), (p) => {
      p.accts.get(ida).friends.set(idb, b.code);
      p.accts.get(idb).friends.set(ida, a.code);
    });
    expect(await pb.wave(a.code)).toBe('friends');
    expect(await pa.wave(b.code)).toBe('friends');
    await sleep(100);
    expect(waves(pa, b.code) + waves(pb, a.code)).toBe(0);
    for (const p of [pa, pb]) p.ws.close(1000);
  });
});
