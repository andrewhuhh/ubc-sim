import { env, runInDurableObject } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import worker from '../index.js';
import { client, established } from './helpers.js';
import { SESSION_COOKIE, PRESENCE, HOME_ROOM, unitRoom } from '../../src/net/protocol.js';
import { SfuApi } from '../sfu.js';
import { presence } from '../social.js';
import { fakeSfu } from './fakesfu.js';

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
  it('invalidates the schedule for guests across rooms on edits, cancellations and clears', async () => {
    const a = client(ORIGIN), b = client(ORIGIN);
    for (const c of [a, b]) await c.call('POST', '/api/session');
    const pa = await connect(a), pb = await connect(b);
    pa.send(['p', 'world', 0, 0, 0]);
    pb.send(['p', 'world-2', 0, 0, 0]);
    const start = Date.now() + 305e3;
    for (const edit of [{ kind: 'derby', name: 'Test', start }, { off: true }, { clear: true }]) {
      const r = await a.call('POST', '/api/admin/events', { body: { id: 'edit', ...edit }, headers: { Authorization: 'Bearer test-admin-key-0123456789' } });
      expect(r.status).toBe(200);
      for (const p of [pa, pb]) {
        await until(() => p.got.some((m) => m[0] === 'events'));
        expect(p.got.filter((m) => ['g', 'events'].includes(m[0]))).toEqual([['events']]);
        p.got.length = 0;
      }
      const { data } = await b.call('GET', '/api/events');
      expect(data.events.some((e) => e.id === 'edit')).toBe(!!edit.start);
    }
    pa.ws.close(1000);
    pb.ws.close(1000);
  });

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

  it('delivers a DM once, to the recipient only, as the stored message plus the sender\'s name (chat tabs and Messages read the same)', async () => {
    const a = await player('Ann'), b = await player('Bo');
    const pa = await connect(a), pb = await connect(b);
    const sent = await a.call('POST', '/api/messages', { body: { to: b.code, body: 'meet at the nest' } });
    expect(sent.status).toBe(201);
    const m = await until(() => pb.got.find((x) => x[0] === 'm'));
    expect(m[1]).toEqual({ ...sent.data.message, name: 'Ann' });
    expect(Object.keys(sent.data.message).sort()).toEqual(['at', 'body', 'from', 'id', 'read', 'to']);
    await sleep(50);
    expect(pb.got.filter((x) => x[0] === 'm')).toHaveLength(1);
    expect(pa.got.some((x) => x[0] === 'm')).toBe(false);
    pa.ws.close(1000);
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
    const voiced = (await env.DB.prepare("SELECT a.code FROM milestones m JOIN accounts a ON a.id = m.account_id WHERE m.key = 'voice' AND a.code IN (?, ?, ?)").bind(a.code, b.code, c.code).all()).results.map((x) => x.code);
    expect(voiced.sort()).toEqual([a.code, b.code].sort());
    for (const p of [pa, pb, pb2, pc]) p.ws.close(1000);
  });

  it('runs a friend call on the SFU between the ringing tab and the answering tab only, keeps it through hibernation and ends it', async () => {
    const sfu = fakeSfu();
    await runInDurableObject(presence(env), (p) => { p.sfu.api = new SfuApi(env, sfu.fetch); });
    const a = await player('Ann'), b = await player('Bo'), c = await player('Cy');
    await befriend(a, b);
    const pa = await connect(a), pb = await connect(b), pb2 = await connect(b), pc = await connect(c);
    await sleep(50);
    const sfus = (p) => p.got.filter((m) => m[0] === 's').map((m) => m[2]);
    const offer = 'v=0 ' + 'o'.repeat(9000);
    pa.send(['c', b.code, { t: 'ring', id: 'q1', sfu: 1 }]);
    await until(() => pb.got.find((m) => m[0] === 'c' && m[2].t === 'ring' && m[2].sfu === 1));
    pb2.send(['s', 'q1', 'pub', 0, offer, '0']);
    pb.send(['c', a.code, { t: 'ok', id: 'q1', sfu: 1 }]);
    await until(() => pa.got.find((m) => m[0] === 'c' && m[2].t === 'ok'));
    for (const p of [pa, pb]) p.send(['s', 'q1', 'pub', 0, offer, '0']);
    pc.send(['s', 'q1', 'pub', 0, offer, '0']);
    await until(() => sfus(pa).some((m) => m.a) && sfus(pb).some((m) => m.a));
    pa.send(['s', 'q1', 'up', 0]);
    pb.send(['s', 'q1', 'up', 0]);
    const oa = await until(() => sfus(pa).find((m) => m.o)), ob = await until(() => sfus(pb).find((m) => m.o));
    expect(Object.values(oa.m)).toEqual([b.code]);
    expect(Object.values(ob.m)).toEqual([a.code]);
    pa.send(['s', 'q1', 'ans', oa.q, 'v=0 answer sdp']);
    pb.send(['s', 'q1', 'ans', ob.q, 'v=0 answer sdp']);
    await until(() => sfu.calls.filter((x) => x.path.endsWith('/renegotiate')).length === 2);
    const [sa, sb] = sfu.calls.filter((x) => x.body?.tracks?.[0]?.location === 'local').map((x) => x.path.split('/')[2]);
    expect(sfu.pulled(sa)).toEqual([sb]);
    expect(sfu.pulled(sb)).toEqual([sa]);
    expect(sfus(pb2)).toEqual([]);
    expect(sfus(pc)).toEqual([]);
    expect(sfu.calls.filter((x) => x.path === '/sessions/new')).toHaveLength(2);
    const back = await runInDurableObject(presence(env), async (p) => {
      p.calls.clear();
      await p.wake();
      const k = p.calls.get('q1');
      return k && [k.a.ep.sid, k.b.ep.sid, k.a.ep.up, [...k.a.ep.pulls.keys()], k.a.ws === [...p.accts.values()].find((x) => x.code === k.a.code).conns.values().next().value];
    });
    expect(back).toEqual([sa, sb, true, [sb], true]);
    pa.send(['c', b.code, { t: 'end', id: 'q1' }]);
    await until(() => pb.got.find((m) => m[0] === 'c' && m[2].t === 'end'));
    expect(await runInDurableObject(presence(env), async (p) => p.calls.has('q1') || !!(await p.ctx.storage.get('call:q1')))).toBe(false);
    for (const p of [pa, pb, pb2, pc]) p.ws.close(1000);
  });

  it('hangs up an SFU friend call when one side is muted', async () => {
    const sfu = fakeSfu();
    await runInDurableObject(presence(env), (p) => { p.sfu.api = new SfuApi(env, sfu.fetch); });
    const a = await player('Mia'), b = await player('Neo');
    await befriend(a, b);
    const pa = await connect(a), pb = await connect(b);
    await sleep(50);
    pa.send(['c', b.code, { t: 'ring', id: 'm1', sfu: 1 }]);
    await until(() => pb.got.find((m) => m[0] === 'c' && m[2].t === 'ring'));
    pb.send(['c', a.code, { t: 'ok', id: 'm1', sfu: 1 }]);
    for (let i = 0; i < 100 && !(await runInDurableObject(presence(env), (p) => p.calls.has('m1'))); i++) await sleep(20);
    expect(await runInDurableObject(presence(env), (p) => p.calls.has('m1'))).toBe(true);
    await runInDurableObject(presence(env), (p) => { p.mute([...p.accts.values()].find((x) => x.code === a.code).id, -1); });
    expect(await runInDurableObject(presence(env), async (p) => p.calls.has('m1') || !!(await p.ctx.storage.get('call:m1')))).toBe(false);
    await until(() => pb.got.find((m) => m[0] === 'c' && m[2].t === 'end' && m[2].id === '*'));
    for (const p of [pa, pb]) p.ws.close(1000);
  });
});
