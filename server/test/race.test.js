import { env, runInDurableObject } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import worker from '../index.js';
import { client } from './helpers.js';
import { SESSION_COOKIE, RACE, raceName } from '../../src/net/protocol.js';
import { LOOP, LINE } from './racecourses.js';
import { lobbyEnd, course, crossing } from '../../src/activities/races/racerules.js';
import { COURSES, GATE } from '../../src/activities/races/coursedata.js';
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

async function racer(roomName, route = LOOP.id, name) {
  const c = client(ORIGIN);
  await c.call('POST', '/api/session');
  if (name) await c.call('PUT', '/api/profile', { body: { name } });
  const pid = 'pid' + crypto.randomUUID().slice(0, 6);
  const res = await worker.fetch(new Request(ORIGIN + RACE.path + '?room=' + roomName + '&route=' + route + '&pid=' + pid, { headers: { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + c.jar.token } }), env);
  expect(res.status).toBe(101);
  const ws = res.webSocket;
  const p = { ws, pid, msgs: [], closed: false, api: c };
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

  it('holds a course to its own player limit', async () => {
    if (!COURSES.some((c) => c.id === 'test-pair')) COURSES.push({ id: 'test-pair', name: 'Pair', max: 2, gates: LINE.gates });
    const r = room(), a = await racer(r, 'test-pair'), b = await racer(r, 'test-pair');
    await until(() => a.lobby()?.members.length === 2);
    const c = await racer(r, 'test-pair');
    await until(() => c.last('full') && c.closed);
    expect(a.lobby().members).toHaveLength(2);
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
    const a = await racer(r, LOOP.id, 'Ada'), b = await racer(r, LOOP.id, 'Bo');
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
    const a = await racer(r, LINE.id);
    a.send(['ready', true]);
    await until(() => a.last('go'), T.rush + 1000);
    await until(() => Date.now() > a.last('go')[1].at + 20, 2000);
    a.send(['quit']);
    await until(() => a.closed);
    const stub = env.RACE.get(env.RACE.idFromName(raceName(r, LINE.id)));
    await until(() => runInDurableObject(stub, async (inst, state) => (await state.storage.list()).size === 0 && (await state.storage.getAlarm()) === null && inst.s.phase === 'idle'));
    const b = await racer(r, LINE.id);
    const lobby = await until(() => b.lobby());
    expect(lobby.members).toHaveLength(1);
    expect(lobby.ends - lobby.opened).toBe(T.lobby);
  });

  it('ends a finished race with results to the racers and closes their sockets', async () => {
    const r = room();
    const a = await racer(r, LINE.id);
    a.send(['ready', true]);
    const go = (await until(() => a.last('go'), T.rush + 1000))[1];
    const pts = LINE.gates.map(([x, z]) => [x, z]);
    a.at(...pts[0]);
    await until(() => Date.now() > go.at + 20, 2000);
    await drive(a, pts.slice(1));
    const res = (await until(() => a.last('res')))[1];
    expect(res).toHaveLength(1);
    expect(res[0][1]).toBeGreaterThan(0);
    await until(() => a.closed);
    const stub = env.RACE.get(env.RACE.idFromName(raceName(r, LINE.id)));
    await until(() => runInDurableObject(stub, async (inst, state) => (await state.storage.list()).size === 0 && (await state.storage.getAlarm()) === null));
  });
});

describe('course rules', () => {
  it('runs the Grand Loop twice through the start, and the Hillclimb up, down and up again', () => {
    const loop = course('grandloop'), climb = course('hillclimb');
    const G = COURSES.find((c) => c.id === 'grandloop').gates, H = COURSES.find((c) => c.id === 'hillclimb').gates;
    expect(loop.seq).toHaveLength(2 * G.length);
    expect(loop.per).toBe(G.length);
    for (const k of [G.length - 1, 2 * G.length - 1]) expect([loop.seq[k].x, loop.seq[k].z]).toEqual(G[0]);
    expect([loop.seq[0].x, loop.seq[0].z]).toEqual(G[1]);
    expect(climb.seq).toHaveLength(3 * (H.length - 1));
    const at = (k) => [climb.seq[k].x, climb.seq[k].z], n = H.length - 1;
    expect(at(n - 1)).toEqual(H[n]);
    expect(at(n)).toEqual(H[n - 1]);
    expect(at(2 * n - 1)).toEqual(H[0]);
    expect(at(3 * n - 1)).toEqual(H[n]);
  });

  it('caps a race at about twice par within 10 to 20 minutes, and gives finishers max(60 s, a quarter of par)', () => {
    expect(course('grandloop').cap).toBe(780000);
    expect(course('grandloop').grace).toBe(97500);
    expect(course('hillclimb').cap).toBe(600000);
    expect(course('hillclimb').grace).toBe(74750);
    COURSES.push({ id: 'test-par', name: 'Par', par: 900000, gates: [[0, 0], [10, 0]] }, { id: 'test-short', name: 'Short', par: 120000, gates: [[0, 0], [10, 0]] });
    expect(course('test-par').cap).toBe(1200000);
    expect(course('test-short').cap).toBe(600000);
    expect(course('test-short').grace).toBe(60000);
    expect(course(LOOP.id).cap).toBe(null);
  });

  it('tests each gate at its own width, and an aerial gate within its height band', () => {
    const g = course('grandloop').seq[0], at = (dx, y = 0) => ({ x: g.x + dx, y, z: g.z - 50 });
    const past = (dx, y) => crossing(at(dx, y), { ...at(dx, y), z: g.z + 50 }, g);
    expect(g.r).toBe(12);
    expect(past(10)).toBeGreaterThan(0);
    expect(past(13)).toBe(-1);
    const L = course(LOOP.id).seq[0];
    expect(L.r).toBe(GATE.hit);
    const ring = { x: 0, z: 0, y: 40, band: 4, r: 3 };
    expect(crossing({ x: -10, y: 0, z: 0 }, { x: 10, y: 0, z: 0 }, ring)).toBe(-1);
    expect(crossing({ x: -10, y: 38, z: 0 }, { x: 10, y: 42, z: 0 }, ring)).toBeCloseTo(0.5);
    expect(crossing({ x: -10, y: 30, z: 0 }, { x: 10, y: 60, z: 0 }, ring)).toBe(-1);
  });

  it('counts a parkour line checkpoint on x and z alone, at any height', () => {
    for (const id of ['skyline', 'traverse']) {
      const { seq } = course(id);
      expect(seq.every((g) => g.y == null && g.band == null)).toBe(true);
      const g = seq[0];
      for (const y of [0, g.r, 150]) expect(crossing({ x: g.x - 20, y, z: g.z }, { x: g.x + 20, y, z: g.z }, g)).toBeCloseTo(0.5);
      expect(crossing({ x: g.x - 20, y: 0, z: g.z + g.r + 1 }, { x: g.x + 20, y: 0, z: g.z + g.r + 1 }, g)).toBe(-1);
    }
  });

  it('lets a course set its own cap, grace and player limit, and a floor under a gate', () => {
    COURSES.push({ id: 'test-set', name: 'Set', par: 660000, cap: 900000, grace: 300000, max: 20, gates: [[0, 0], { x: 10, z: 0, floor: 3.6 }] });
    const c = course('test-set');
    expect([c.cap, c.grace, c.max]).toEqual([900000, 300000, 20]);
    expect(course('grandloop').max).toBe(null);
    const top = c.seq[0];
    expect(crossing({ x: 10, y: 3, z: -5 }, { x: 10, y: 3, z: 5 }, top)).toBe(-1);
    expect(crossing({ x: 10, y: 3.6, z: -5 }, { x: 10, y: 4, z: 5 }, top)).toBeCloseTo(0.5);
  });

  it('gives each course geometry its own version', () => {
    expect(course('grandloop').version).not.toBe(course('hillclimb').version);
    expect(course('grandloop').version).toBe(course('grandloop').version);
  });
});

/** Joins route alone, readies up, waits for the go and parks at the start: returns the go. */
async function soloGo(p, start) {
  p.send(['ready', true]);
  const go = (await until(() => p.last('go'), T.rush + 1000))[1];
  p.at(start.x, start.z);
  await until(() => Date.now() > go.at + 20, 2000);
  return go;
}

describe('race courses', () => {
  it('counts the Grand Loop over both laps: one lap passes 14 gates and does not finish', async () => {
    const c = course('grandloop'), a = await racer(room(), 'grandloop');
    await soloGo(a, c.start);
    await drive(a, c.seq.slice(0, c.per).map((g) => [g.x, g.z]));
    await until(() => a.msgs.filter((m) => m[0] === 'g').length === c.per);
    expect(a.last('f')).toBeUndefined();
    await drive(a, c.seq.slice(c.per).map((g) => [g.x, g.z]));
    const f = await until(() => a.last('f'));
    expect(a.msgs.filter((m) => m[0] === 'g').map((m) => m[2])).toEqual(c.seq.map((_, i) => i + 1));
    expect(f[3]).toBeGreaterThan(0);
  });

  it('only counts the Hillclimb turn once it is reached: skipping the top never starts the descent', async () => {
    const c = course('hillclimb'), a = await racer(room(), 'hillclimb'), n = c.per;
    await soloGo(a, c.start);
    await drive(a, c.seq.slice(0, n - 1).map((g) => [g.x, g.z]));
    await drive(a, c.seq.slice(n, 2 * n).map((g) => [g.x, g.z]));
    await sleep(100);
    expect(a.msgs.filter((m) => m[0] === 'g').length).toBe(n - 1);
    await drive(a, c.seq.slice(n - 1).map((g) => [g.x, g.z]));
    const f = await until(() => a.last('f'));
    expect(f[2]).toBe(1);
    expect(a.msgs.filter((m) => m[0] === 'g').length).toBe(c.seq.length);
  });

  it('times a course out at its own cap, and ends the grace after the first finish', async () => {
    const r = room(), c = course('grandloop'), a = await racer(r, 'grandloop'), b = await racer(r, 'grandloop');
    await until(() => a.lobby()?.members.length === 2);
    b.send(['ready', true]);
    const go = await soloGo(a, c.start);
    b.at(c.start.x, c.start.z);
    const stub = env.RACE.get(env.RACE.idFromName(raceName(r, 'grandloop')));
    const alarm = () => runInDurableObject(stub, (inst, state) => state.storage.getAlarm());
    expect(await alarm()).toBe(go.at + Math.round(c.cap * T.scale));
    await drive(a, c.seq.map((g) => [g.x, g.z]));
    await until(() => a.last('f'));
    const first = await runInDurableObject(stub, (inst) => inst.s.first);
    expect(await alarm()).toBe(first + Math.round(c.grace * T.scale));
    const res = (await until(() => a.last('res'), c.grace * T.scale + 2000))[1];
    expect(res.map(([, ms]) => ms != null)).toEqual([true, false]);
  });

  it('keeps each account best on the course leaderboard and reports the caller place', async () => {
    const c = course('hillclimb'), path = c.seq.map((g) => [g.x, g.z]);
    const run = async (name, pause) => {
      const p = await racer(room(), 'hillclimb', name);
      await soloGo(p, c.start);
      for (const pt of path) {
        p.at(...pt);
        await sleep(pause);
      }
      const ms = (await until(() => p.last('f')))[3];
      await until(() => p.closed);
      return { p, ms };
    };
    const slow = await run('Slowpoke', 40), fast = await run('Quick', 15);
    expect(fast.ms).toBeLessThan(slow.ms);
    const board = async (p) => (await p.api.call('GET', '/api/race/board?route=hillclimb')).data;
    const b1 = await board(fast.p);
    expect(b1.version).toBe(c.version);
    const mine = b1.top.findIndex(([n, ms, me]) => me);
    expect(b1.top[mine]).toEqual(['Quick', fast.ms, true]);
    expect(b1.top.findIndex(([n, ms]) => n === 'Slowpoke' && ms === slow.ms)).toBeGreaterThan(mine);
    expect(b1.mine).toEqual({ ms: fast.ms, place: mine + 1 });
    const bad = await fast.p.api.call('GET', '/api/race/board?route=nope');
    expect(bad.status).toBe(400);
  });
});
