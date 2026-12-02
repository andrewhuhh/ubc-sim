import { env, runInDurableObject } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import worker from '../index.js';
import { client } from './helpers.js';
import { SESSION_COOKIE, RACE, raceName } from '../../src/net/protocol.js';
import { TRIALS } from '../../src/activities/trials/trialroutes.js';
import { lobbyEnd } from '../../src/activities/trials/racerules.js';
import { raceTiming } from '../race.js';

const ORIGIN = 'https://ubcsim.test';
const T = raceTiming(env);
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
const room = () => 'race-' + crypto.randomUUID().slice(0, 8);
const LOOP = TRIALS.find((t) => t.id === 'loop');

async function racer(roomName, route = 'loop', name) {
  const c = client(ORIGIN);
  await c.call('POST', '/api/session');
  if (name) await c.call('PUT', '/api/profile', { body: { name } });
  const pid = 'pid' + crypto.randomUUID().slice(0, 6);
  const res = await worker.fetch(new Request(ORIGIN + RACE.path + '?room=' + roomName + '&route=' + route + '&pid=' + pid, { headers: { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + c.jar.token } }), env);
  expect(res.status).toBe(101);
  const ws = res.webSocket;
  const p = { ws, pid, msgs: [], closed: false };
  ws.accept();
  ws.addEventListener('message', (e) => p.msgs.push(JSON.parse(e.data)));
  ws.addEventListener('close', () => { p.closed = true; });
  p.id = (await until(() => p.msgs.find((m) => m[0] === 'hi')))[3];
  p.send = (m) => ws.send(JSON.stringify(m));
  p.last = (kind) => p.msgs.filter((m) => m[0] === kind).at(-1);
  p.lobby = () => p.last('lobby')?.[1];
  p.at = (x, z) => p.send(['p', x, 0, z, 0, Date.now()]);
  return p;
}

/** Drives p through the given points, one position every 15 ms. */
async function drive(p, points) {
  for (const [x, z] of points) {
    p.at(x, z);
    await sleep(15);
  }
}

describe('race lobby', () => {
  it('opens on the first join with the full lobby time, and ready-up only cuts it once everyone is ready', async () => {
    const r = room();
    const a = await racer(r);
    const first = await until(() => a.lobby());
    expect(first.ends - first.opened).toBe(T.lobby);
    expect(first.members).toHaveLength(1);
    const b = await racer(r);
    await until(() => a.lobby()?.members.length === 2);
    a.send(['ready', true]);
    await until(() => a.lobby()?.members.find(([id]) => id === a.id)?.[2]);
    expect(a.lobby().ends).toBe(first.ends);
    b.send(['ready', true]);
    const cut = await until(() => (a.lobby()?.members.every((m) => m[2]) ? a.lobby() : null));
    expect(cut.ends).toBeLessThan(first.ends);
    expect(cut.ends - Date.now()).toBeLessThanOrEqual(T.rush);
    expect(cut.ends).toBe(lobbyEnd(first.opened, cut.ends - T.rush, T));
    const go = await until(() => a.last('go'), T.rush + 1000);
    expect(go[1].racers.map(([id]) => id).sort()).toEqual([a.id, b.id].sort());
    expect(b.last('go')[1].at).toBe(go[1].at);
  });

  it('goes back to the full time when someone stops being ready, and leaving the lobby drops you from it', async () => {
    const r = room();
    const a = await racer(r), b = await racer(r);
    await until(() => a.lobby()?.members.length === 2);
    const base = a.lobby().ends;
    a.send(['ready', true]);
    b.send(['ready', true]);
    await until(() => a.lobby()?.ends < base);
    b.send(['ready', false]);
    await until(() => a.lobby()?.ends === base);
    b.ws.close(1000);
    await until(() => a.lobby()?.members.length === 1);
    expect(a.lobby().members[0][0]).toBe(a.id);
  });

  it('starts a lobby of one at the full time, as a solo race', async () => {
    const a = await racer(room());
    const lobby = await until(() => a.lobby());
    const go = await until(() => a.last('go'), T.lobby + 1000);
    expect(Date.now()).toBeGreaterThanOrEqual(lobby.ends);
    expect(go[1].racers).toHaveLength(1);
    expect(go[1].at - lobby.ends).toBeGreaterThanOrEqual(T.count - 50);
  });

  it('refuses an unknown route', async () => {
    const c = client(ORIGIN);
    await c.call('POST', '/api/session');
    const res = await worker.fetch(new Request(ORIGIN + RACE.path + '?room=world&route=nope', { headers: { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + c.jar.token } }), env);
    expect(res.status).toBe(400);
  });
});

describe('race instance', () => {
  it('counts gates in order from positions, so a skipped gate never finishes, and relays positions between racers', async () => {
    const r = room();
    const a = await racer(r, 'loop', 'Ada'), b = await racer(r, 'loop', 'Bo');
    await until(() => a.lobby()?.members.length === 2);
    a.send(['ready', true]);
    b.send(['ready', true]);
    const go = (await until(() => a.last('go'), T.rush + 1000))[1];
    const [start, ...rest] = LOOP.gates.map(([x, z]) => [x, z]);
    a.at(...start);
    b.at(...start);
    await until(() => Date.now() > go.at + 20, 2000);
    await Promise.all([drive(a, [...rest, start]), drive(b, [[start[0] - 80, start[1] + 40], ...rest.slice(1), start])]);
    const fin = await until(() => a.msgs.find((m) => m[0] === 'f' && m[1] === a.id));
    expect(fin[2]).toBe(1);
    expect(fin[3]).toBeGreaterThan(0);
    expect(a.msgs.filter((m) => m[0] === 'g' && m[1] === a.id).map((m) => m[2])).toEqual([...rest, start].map((_, i) => i + 1));
    expect(a.msgs.some((m) => m[0] === 'g' && m[1] === b.id)).toBe(false);
    expect(b.msgs.some((m) => m[0] === 'p' && m[1] === a.id)).toBe(true);
    expect(a.msgs.some((m) => m[0] === 'p' && m[1] === a.id)).toBe(false);
    const res = (await until(() => a.last('res'), T.grace + 2000))[1];
    expect(res.map(([name, ms]) => [name, ms])).toEqual([['Ada', fin[3]], ['Bo', null]]);
  });

  it('cleans itself up after the results: sockets closed, no storage, no alarm, and the next join opens a fresh lobby', async () => {
    const r = room();
    const a = await racer(r, 'core');
    a.send(['ready', true]);
    await until(() => a.last('go'), T.rush + 1000);
    await until(() => Date.now() > a.last('go')[1].at + 20, 2000);
    a.send(['quit']);
    await until(() => a.closed);
    const stub = env.RACE.get(env.RACE.idFromName(raceName(r, 'core')));
    await until(() => runInDurableObject(stub, async (inst, state) => (await state.storage.list()).size === 0 && (await state.storage.getAlarm()) === null && inst.s.phase === 'idle'));
    const b = await racer(r, 'core');
    const lobby = await until(() => b.lobby());
    expect(lobby.members).toHaveLength(1);
    expect(lobby.ends - lobby.opened).toBe(T.lobby);
  });

  it('ends a finished race with results to the racers and closes their sockets', async () => {
    const r = room();
    const a = await racer(r, 'core');
    a.send(['ready', true]);
    const go = (await until(() => a.last('go'), T.rush + 1000))[1];
    const pts = TRIALS.find((t) => t.id === 'core').gates.map(([x, z]) => [x, z]);
    a.at(...pts[0]);
    await until(() => Date.now() > go.at + 20, 2000);
    await drive(a, pts.slice(1));
    const res = (await until(() => a.last('res')))[1];
    expect(res).toHaveLength(1);
    expect(res[0][1]).toBeGreaterThan(0);
    await until(() => a.closed);
    const stub = env.RACE.get(env.RACE.idFromName(raceName(r, 'core')));
    await until(() => runInDurableObject(stub, async (inst, state) => (await state.storage.list()).size === 0 && (await state.storage.getAlarm()) === null));
  });
});
