import { env } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import worker from '../index.js';
import { client } from './helpers.js';
import { SESSION_COOKIE, RT, writeState, readState, stateBytes, stateSizeAt } from '../../src/net/protocol.js';

const ORIGIN = 'https://ubcsim.test';
const until = async (fn, ms = 2000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = fn();
    if (v) return v;
    if (Date.now() > end) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 10));
  }
};

async function player(room, x, z, name) {
  const c = client(ORIGIN);
  await c.call('POST', '/api/session');
  const res = await worker.fetch(new Request(ORIGIN + RT.path + '?room=' + room, { headers: { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + c.jar.token } }), env);
  expect(res.status).toBe(101);
  const ws = res.webSocket;
  const p = { ws, text: [], bin: [], tid: 0, x, z };
  ws.accept();
  ws.addEventListener('message', (e) => {
    if (typeof e.data === 'string') p.text.push(JSON.parse(e.data));
    else e.data.arrayBuffer().then((b) => p.bin.push(b));
  });
  p.tid = (await until(() => p.text.find((m) => m[0] === 'w')))[1];
  p.send = (to, msg) => ws.send(JSON.stringify([to, msg]));
  p.move = (x2, z2) => {
    const a = [1234, x2, 1, z2, 0.5, 1, 3.2, 0];
    const buf = new ArrayBuffer(1 + stateBytes(a));
    const dv = new DataView(buf);
    dv.setUint8(0, 1);
    writeState(dv, 1, a);
    ws.send(buf);
  };
  p.send(0, ['h', 'id-' + name, name, { top: 'tee' }, [0, x, 1, z, 0, 0, 0, 0], 0, null]);
  return p;
}

describe('realtime regions', () => {
  it('needs a session', async () => {
    const res = await worker.fetch(new Request(ORIGIN + RT.path + '?room=world', { headers: { Upgrade: 'websocket' } }), env);
    expect(res.status).toBe(401);
  });

  it('refuses other origins and bad rooms', async () => {
    const c = client(ORIGIN);
    await c.call('POST', '/api/session');
    const h = { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + c.jar.token };
    expect((await worker.fetch(new Request(ORIGIN + RT.path + '?room=world', { headers: { ...h, Origin: 'https://evil.test' } }), env)).status).toBe(403);
    expect((await worker.fetch(new Request(ORIGIN + RT.path + '?room=../x', { headers: h }), env)).status).toBe(400);
  });

  it('round-trips a packed state through the binary codec', () => {
    const a = [99, 1.5, 2.25, -3.5, 1.2345, 4, 5.5, 7, [1, 2, 3, 4, 5], 2];
    const dv = new DataView(new ArrayBuffer(stateBytes(a)));
    writeState(dv, 0, a);
    expect(stateSizeAt(dv, 0)).toBe(stateBytes(a));
    expect(readState(dv, 0)).toEqual([99, 1.5, 2.25, -3.5, 1.2345, 4, 5.5, 7, [1, 2, 3, 4, 5], 2]);
  });

  it('carries the body tilt as an optional tail', () => {
    for (const [a, out] of [
      [[5, 0, 0, 0, 0, 2, 9, 1, null, 0, 0xc0ff], [5, 0, 0, 0, 0, 2, 9, 1, null, 0, 0xc0ff]],
      [[5, 0, 0, 0, 0, 2, 9, 1, [1, 2], 3, 513], [5, 0, 0, 0, 0, 2, 9, 1, [1, 2], 3, 513]],
      [[5, 0, 0, 0, 0, 2, 9, 1, null, 3], [5, 0, 0, 0, 0, 2, 9, 1, null, 3]],
    ]) {
      const dv = new DataView(new ArrayBuffer(stateBytes(a) + 4));
      expect(writeState(dv, 0, a)).toBe(stateBytes(a));
      expect(stateSizeAt(dv, 0)).toBe(stateBytes(a));
      expect(readState(dv, 0)).toEqual(out);
    }
  });

  it('shows nearby players, relays their movement and scopes events', async () => {
    const room = 'test-' + crypto.randomUUID().slice(0, 8);
    const a = await player(room, 0, 0, 'Ann');
    const b = await player(room, 20, 0, 'Bo');
    const far = await player(room, 1000, 0, 'Far');
    await until(() => a.text.find((m) => m[0] === '+' && m[1] === b.tid));
    await until(() => b.text.find((m) => m[0] === '+' && m[1] === a.tid));
    expect(a.text.find((m) => m[0] === '+' && m[1] === b.tid)[2][2]).toBe('Bo');
    expect(a.text.find((m) => m[0] === '+' && m[1] === b.tid)[4]).toMatch(/^[2-9A-Z]{7}$/);
    expect(far.text.some((m) => m[0] === '+')).toBe(false);
    await until(() => far.text.find((m) => m[0] === 'n' && m[1] === 3));

    b.move(21, 0);
    const bin = await until(() => a.bin[0]);
    const dv = new DataView(bin);
    expect(dv.getUint8(0)).toBe(1);
    expect(dv.getUint16(1, true)).toBe(b.tid);
    expect(readState(dv, 3).slice(1, 4)).toEqual([21, 1, 0]);
    expect(far.bin.length).toBe(0);

    b.send(0, ['e', 'emote', 'wave']);
    b.send(0, ['e', 'chat', 'hi all']);
    await until(() => far.text.find((m) => m[1]?.[1] === 'chat'));
    expect(far.text.find((m) => m[1]?.[1] === 'chat')).toEqual([b.tid, ['e', 'chat', 'hi all'], ['id-Bo', 'Bo']]);
    await until(() => a.text.find((m) => m[1]?.[1] === 'emote'));
    expect(far.text.some((m) => m[1]?.[1] === 'emote')).toBe(false);

    b.send(far.tid, ['v', { d: 'offer' }]);
    b.send(a.tid, ['v', { d: 'offer' }]);
    await until(() => a.text.find((m) => m[1]?.[0] === 'v'));
    expect(far.text.some((m) => m[1]?.[0] === 'v')).toBe(false);

    b.ws.close(1000);
    await until(() => a.text.find((m) => m[0] === '-' && m[1] === b.tid && m[2] === 1));
    for (const p of [a, far]) p.ws.close(1000);
  });

  it('drops players from view when they walk away', async () => {
    const room = 'test-' + crypto.randomUUID().slice(0, 8);
    const a = await player(room, 0, 0, 'Ann');
    const b = await player(room, 10, 0, 'Bo');
    await until(() => a.text.find((m) => m[0] === '+' && m[1] === b.tid));
    b.move(RT.viewLeave + 50, 0);
    await until(() => a.text.find((m) => m[0] === '-' && m[1] === b.tid && m[2] === 0), 3000);
    for (const p of [a, b]) p.ws.close(1000);
  });

  it('serves STUN-only ICE servers without TURN secrets', async () => {
    const c = client(ORIGIN);
    await c.call('POST', '/api/session');
    const r = await c.call('GET', '/api/rt/ice');
    expect(r.status).toBe(200);
    expect(r.data.turn).toBe(false);
    expect(r.data.iceServers[0].urls[0]).toMatch(/^stun:/);
  });
});
