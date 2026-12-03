import { env, runInDurableObject } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import worker from '../index.js';
import { client } from './helpers.js';
import { SESSION_COOKIE, RACE, raceName } from '../../src/net/protocol.js';
import { TRIALS } from '../../src/activities/trials/trialroutes.js';
import { course, lobbyEnd } from '../../src/activities/trials/racerules.js';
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
const RUN = TRIALS.find((t) => t.id === 'mall');

async function racer(roomName, route = 'mall', name) {
  const c = client(ORIGIN);
  await c.call('POST', '/api/session');
  if (name) await c.call('PUT', '/api/profile', { body: { name } });
  const pid = 'pid' + crypto.randomUUID().slice(0, 6);
  const p = { pid, route, msgs: [], closed: false };
  const connect = async (session = '') => {
    const res = await worker.fetch(new Request(ORIGIN + RACE.path + '?' + new URLSearchParams({ room: roomName, route, pid, session }), { headers: { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + c.jar.token } }), env);
    expect(res.status).toBe(101);
    const ws = p.ws = res.webSocket;
    ws.accept();
    ws.addEventListener('message', (e) => {
      const m = JSON.parse(e.data);
      p.msgs.push(m);
      if (m[0] === 'session') { p.session = m[1]; void connect(m[1]); }
    });
    ws.addEventListener('close', () => { if (p.ws === ws && (session || !p.session)) p.closed = true; });
  };
  await connect();
  p.id = (await until(() => p.msgs.find((m) => m[0] === 'hi')))[3];
  p.send = (m) => p.ws.send(JSON.stringify(m));
  p.last = (kind) => p.msgs.filter((m) => m[0] === kind).at(-1);
  p.lobby = () => p.last('lobby')?.[1];
  p.at = (x, z, y = 0) => { p.position = [x, z, y]; p.send(['p', x, y, z, 0, Date.now(), course(route).route.mode, course(route).route.vehicle, true]); };
  return p;
}

/** Drives p through the given points, one position every 15 ms. */
async function drive(p, points) {
  for (const [x, z, y = 0] of points) {
    const a = p.position, n = Math.max(1, Math.ceil(Math.hypot(x - a[0], z - a[1], y - a[2]) / (course(p.route).speed / T.scale * 0.02)));
    for (let i = 1; i <= n; i++) {
      await sleep(25);
      p.at(a[0] + (x - a[0]) * i / n, a[1] + (z - a[1]) * i / n, a[2] + (y - a[2]) * i / n);
    }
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
    expect((await until(() => b.last('go')))[1].at).toBe(go[1].at);
  });

  it('goes back to the full time when someone stops being ready, and leaving the lobby drops you from it', async () => {
    const r = room();
    const a = await racer(r), b = await racer(r);
    await until(() => a.lobby()?.members.length === 2);
    const base = a.lobby().ends;
    a.send(['ready', true]);
    b.send(['ready', true]);
    await until(() => a.lobby()?.members.every((m) => m[2]));
    b.send(['ready', false]);
    await until(() => a.lobby()?.ends === base);
    b.ws.close(1000);
    await until(() => a.lobby()?.members.length === 1);
    expect(a.lobby().members[0][0]).toBe(a.id);
  });

  it('starts a lobby of one at the full time, as a solo race', async () => {
    const a = await racer(room());
    const lobby = await until(() => a.lobby());
    expect(lobby.ends - lobby.opened).toBe(T.lobby);
    await sleep(T.rush + 30);
    expect(a.last('go')).toBeUndefined();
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
    const a = await racer(r, 'mall', 'Ada'), b = await racer(r, 'mall', 'Bo');
    await until(() => a.lobby()?.members.length === 2);
    a.send(['ready', true]);
    b.send(['ready', true]);
    const go = (await until(() => a.last('go'), T.rush + 1000))[1];
    await until(() => b.last('go'));
    const [start, ...rest] = RUN.gates.map(([x, z]) => [x, z]);
    a.at(...start);
    b.at(...start);
    await until(() => Date.now() > go.at + 20, 2000);
    await Promise.all([drive(a, rest), drive(b, [[start[0] + 80, start[1] - 40], ...rest.slice(1)])]);
    const fin = await until(() => a.msgs.find((m) => m[0] === 'f' && m[1] === a.id));
    expect(fin[2]).toBe(1);
    expect(fin[3]).toBeGreaterThan(0);
    expect(a.msgs.filter((m) => m[0] === 'g' && m[1] === a.id).map((m) => m[2])).toEqual(rest.map((_, i) => i + 1));
    expect(a.msgs.some((m) => m[0] === 'g' && m[1] === b.id)).toBe(false);
    expect(b.msgs.some((m) => m[0] === 'p' && m[1] === a.id)).toBe(true);
    expect(a.msgs.some((m) => m[0] === 'p' && m[1] === a.id)).toBe(false);
    const res = (await until(() => a.last('res'), T.grace + 2000))[1];
    expect(res.map(([name, ms]) => [name, ms])).toEqual([['Ada', fin[3]], ['Bo', null]]);
  });

  it('cleans itself up after the results: sockets closed, no storage, no alarm, and the next join opens a fresh lobby', async () => {
    const r = room();
    const a = await racer(r, 'canopy');
    a.send(['ready', true]);
    await until(() => a.last('go'), T.rush + 1000);
    await until(() => Date.now() > a.last('go')[1].at + 20, 2000);
    a.send(['quit']);
    await until(() => a.closed);
    const stub = env.RACE.get(env.RACE.idFromName(raceName(r, 'canopy') + '/session/' + a.session));
    await until(() => runInDurableObject(stub, async (inst, state) => (await state.storage.list()).size === 0 && (await state.storage.getAlarm()) === null && inst.s.phase === 'idle'));
    const b = await racer(r, 'canopy');
    const lobby = await until(() => b.lobby());
    expect(lobby.members).toHaveLength(1);
    expect(lobby.ends - lobby.opened).toBe(T.lobby);
  });

  it('ends a finished race with results to the racers and closes their sockets', async () => {
    const r = room();
    const a = await racer(r, 'canopy');
    a.send(['ready', true]);
    const go = (await until(() => a.last('go'), T.rush + 1000))[1];
    const pts = TRIALS.find((t) => t.id === 'canopy').gates.map(([x, z, , y]) => [x, z, y]);
    a.at(...pts[0]);
    await until(() => Date.now() > go.at + 20, 2000);
    await drive(a, pts.slice(1));
    const res = (await until(() => a.last('res')))[1];
    expect(res).toHaveLength(1);
    expect(res[0][1]).toBeGreaterThan(0);
    await until(() => a.closed);
    const stub = env.RACE.get(env.RACE.idFromName(raceName(r, 'canopy') + '/session/' + a.session));
    await until(() => runInDurableObject(stub, async (inst, state) => (await state.storage.list()).size === 0 && (await state.storage.getAlarm()) === null));
  });
});
