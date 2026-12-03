import { env, runInDurableObject } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import worker from '../index.js';
import { client } from './helpers.js';
import { SESSION_COOKIE, RACE, raceName } from '../../src/net/protocol.js';
import { course, crossing, racePolicy, routeVersion } from '../../src/activities/trials/racerules.js';
import { raceTiming } from '../race.js';

const ORIGIN = 'https://ubcsim.test', T = raceTiming(env);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const room = () => 'race-new-' + crypto.randomUUID().slice(0, 8);
async function until(fn, ms = 4000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const value = await fn();
    if (value) return value;
    await sleep(10);
  }
  throw new Error('timed out');
}

async function socket(c, roomName, route, session = '') {
  return worker.fetch(new Request(ORIGIN + RACE.path + '?' + new URLSearchParams({ room: roomName, route, pid: 'runner', session }), {
    headers: { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + c.jar.token },
  }), env);
}

async function racer(roomName = room(), route = 'mall', c = null) {
  c ||= client(ORIGIN);
  if (!c.jar.token) await c.call('POST', '/api/session');
  const p = { c, room: roomName, route, msgs: [], session: null, closed: false };
  const attach = async (res) => {
    expect(res.status).toBe(101);
    const ws = p.ws = res.webSocket;
    ws.accept();
    ws.addEventListener('message', (e) => {
      const m = JSON.parse(e.data);
      p.msgs.push(m);
      if (m[0] === 'session') {
        p.session = m[1];
        void socket(c, roomName, route, m[1]).then(attach);
      }
    });
    ws.addEventListener('close', () => { if (p.ws === ws && !p.session) p.closed = true; });
  };
  await attach(await socket(c, roomName, route));
  p.send = (m) => p.ws.send(JSON.stringify(m));
  p.last = (kind) => p.msgs.filter((m) => m[0] === kind).at(-1);
  p.id = (await until(() => p.last('hi')))[3];
  p.at = (g, policy = {}) => p.send(['p', g.x, g.y ?? 0, g.z, 0, Date.now(), policy.mode ?? course(route).route.mode, policy.mount ?? course(route).route.vehicle, policy.firstPerson ?? true]);
  return p;
}

async function start(p) {
  p.send(['ready', true]);
  const go = (await until(() => p.last('go')))[1];
  p.at(course(p.route).start);
  await until(() => Date.now() > go.at + 10);
  return go;
}

async function drive(p, slow = 1) {
  const track = course(p.route);
  let a = track.start;
  for (const b of track.seq) {
    const distance = Math.hypot(b.x - a.x, b.z - a.z, (b.y ?? 0) - (a.y ?? 0));
    const n = Math.max(1, Math.ceil(distance / (track.speed / T.scale * 0.02)));
    for (let i = 1; i <= n; i++) {
      await sleep(25 * slow);
      const k = i / n;
      p.at({ x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, y: (a.y ?? 0) + ((b.y ?? 0) - (a.y ?? 0)) * k });
    }
    a = b;
  }
  return (await until(() => p.last('res')))[1];
}

describe('deadline opt-in queues and dedicated sessions', () => {
  it('opts unready members in at the full deadline and gives late arrivals a different session object', async () => {
    const name = room(), a = await racer(name), b = await racer(name);
    await until(() => a.last('lobby')?.[1].members.length === 2);
    const first = a.last('lobby')[1];
    expect(first.ends - first.opened).toBe(T.lobby);
    a.send(['ready', true]);
    await sleep(T.rush + 30);
    expect(a.last('go')).toBeUndefined();
    await until(() => a.last('go') && b.last('go'));
    expect(Date.now()).toBeGreaterThanOrEqual(first.ends);
    expect(a.last('go')[1].racers.map(([id]) => id).sort()).toEqual([a.id, b.id].sort());
    expect(a.session).toBe(b.session);
    const late = await racer(name);
    expect(late.last('go')).toBeUndefined();
    const q = env.RACE.get(env.RACE.idFromName(raceName(name, 'mall')));
    expect(await runInDurableObject(q, (inst) => Object.keys(inst.s.members))).toEqual([late.id]);
    await start(late);
    expect(late.session).not.toBe(a.session);
    expect(await runInDurableObject(q, (inst) => inst.s.phase)).toBe('idle');
    a.send(['quit']); b.send(['quit']); late.send(['quit']);
  });

  it('withdraws the accelerated start, removes disconnected queue members, and retains the full opt-in deadline', async () => {
    const name = room(), a = await racer(name), b = await racer(name);
    const base = a.last('lobby')[1].ends;
    a.send(['ready', true]);
    b.send(['ready', true]);
    await until(() => a.last('lobby')?.[1].ends < base);
    a.send(['ready', false]);
    await until(() => a.last('lobby')?.[1].ends === base);
    b.ws.close(1000);
    await until(() => a.last('lobby')?.[1].members.length === 1);
    await sleep(T.rush + 30);
    expect(a.last('session')).toBeUndefined();
    const q = env.RACE.get(env.RACE.idFromName(raceName(name, 'mall')));
    await runInDurableObject(q, async (inst) => {
      inst.s.opened = Date.now() - T.lobby - 1;
      await inst.alarm();
    });
    await until(() => a.last('go'));
    expect(await runInDurableObject(q, async (_, ctx) => (await ctx.storage.list()).size)).toBe(0);
    a.send(['quit']);
  });

  it('admits only the frozen ready roster and records disconnects as DNF', async () => {
    const name = room(), a = await racer(name), b = await racer(name);
    a.send(['ready', true]); b.send(['ready', true]);
    await until(() => a.last('go') && b.last('go'));
    expect(a.session).toBe(b.session);
    const outsider = client(ORIGIN);
    await outsider.call('POST', '/api/session');
    expect((await socket(outsider, name, 'mall', a.session)).status).toBe(403);
    a.ws.close(1000);
    await until(() => b.msgs.some((m) => m[0] === 'out' && m[1] === a.id));
    b.send(['quit']);
    const stub = env.RACE.get(env.RACE.idFromName(raceName(name, 'mall') + '/session/' + a.session));
    await until(() => runInDurableObject(stub, async (inst, ctx) => inst.s.phase === 'idle' && (await ctx.storage.list()).size === 0));
    expect((await a.c.call('GET', '/api/race?board=1&route=mall')).data.entries).toEqual([]);
  });

  it('expires a silent session so missing handoffs cannot strand a race', async () => {
    const p = await racer();
    await start(p);
    const stub = env.RACE.get(env.RACE.idFromName(raceName(p.room, p.route) + '/session/' + p.session));
    await runInDurableObject(stub, async (inst) => {
      inst.s.go = Date.now() - T.idle - 100;
      inst.s.racers[p.id].last = null;
      await inst.alarm();
    });
    await until(() => p.last('res'));
    expect(p.last('res')[1][0][1]).toBeNull();
  });
});

describe('validated race records', () => {
  it('requires cars to stage at the road marks rather than starting from the meetup board', async () => {
    const p = await racer(room(), 'marine');
    p.send(['ready', true]);
    await until(() => p.last('go'));
    const [x, z] = course('marine').route.meetup;
    p.at({ x, z });
    await until(() => p.last('out'));
    expect(p.last('out')[2]).toBe('start');
  });

  it('rejects wrong mode, mount, camera, start position and impossible movement without publishing a record', async () => {
    for (const policy of [{ mode: 'fun' }, { mount: 'car' }, { firstPerson: false }]) {
      const p = await racer();
      await start(p);
      p.at(course('mall').start, policy);
      await until(() => p.last('out'));
      expect(p.last('out')[2]).toBe('rules');
      expect((await p.c.call('GET', '/api/race?board=1&route=mall')).data.entries).toEqual([]);
    }
    const speed = await racer();
    await start(speed);
    speed.at({ x: 99999, y: 0, z: 99999 });
    await until(() => speed.last('out'));
    expect(speed.last('out')[2]).toBe('speed');
    const startAway = await racer();
    startAway.send(['ready', true]);
    await until(() => startAway.last('go'));
    startAway.at(course('mall').seq[3]);
    await until(() => startAway.last('out'));
    expect(startAway.last('out')[2]).toBe('start');
  });

  it('uses checkpoint elevation on the server, not only horizontal proximity', async () => {
    const p = await racer(room(), 'canopy');
    await start(p);
    const track = course('canopy'), gate = track.seq[0];
    p.at({ ...gate, y: gate.y - 20 });
    await sleep(50);
    expect(p.last('g')).toBeUndefined();
    p.at(gate);
    await until(() => p.last('g'));
    expect(p.last('g')[2]).toBe(1);
    p.send(['quit']);
  });

  it('persists only validated finishes across session cleanup and rooms, keeps personal bests, and partitions versions', async () => {
    const p = await racer(room(), 'canopy');
    await start(p);
    const result = await drive(p);
    expect(result[0][1]).toBeGreaterThan(0);
    const first = (await p.c.call('GET', '/api/race?board=1&route=canopy')).data;
    expect(first.version).toBe(course('canopy').version);
    expect(first.entries).toEqual([{ name: expect.any(String), ms: result[0][1], at: expect.any(Number), me: true }]);
    expect(first.entries[0]).not.toHaveProperty('account_id');
    const stub = env.RACE.get(env.RACE.idFromName(raceName(p.room, p.route) + '/session/' + p.session));
    await until(() => runInDurableObject(stub, async (_, ctx) => (await ctx.storage.list()).size === 0));
    const other = await racer(room(), 'canopy', p.c);
    await start(other);
    await drive(other, 3);
    expect((await p.c.call('GET', '/api/race?board=1&route=canopy')).data.entries[0].ms).toBe(result[0][1]);
    const observer = client(ORIGIN);
    await observer.call('POST', '/api/session');
    expect((await observer.call('GET', '/api/race?board=1&route=canopy')).data.entries[0].me).toBe(false);
    const stored = await env.DB.prepare('SELECT version, session FROM race_records WHERE route = ?').bind('canopy').all();
    expect(stored.results).toEqual([{ version: course('canopy').version, session: p.session }]);
    await env.DB.prepare('UPDATE race_records SET version = ? WHERE route = ?').bind('old-course', 'canopy').run();
    expect((await p.c.call('GET', '/api/race?board=1&route=canopy')).data.entries).toEqual([]);
  });
});

describe('shared route policy and geometry', () => {
  it('intersects elevated spheres, retains ground-only gates and uses route radii', () => {
    const gate = { x: 0, y: 20, z: 0, radius: 2 };
    expect(crossing({ x: -5, y: 0, z: 0 }, { x: 5, y: 0, z: 0 }, gate)).toBe(-1);
    expect(crossing({ x: -5, y: 20, z: 0 }, { x: 5, y: 20, z: 0 }, gate)).toBe(0.5);
    expect(crossing({ x: 0, z: 0 }, { x: 0, z: 0 }, gate)).toBe(-1);
    expect(crossing({ x: -5, y: 0, z: 0 }, { x: 5, y: 100, z: 0 }, { x: 0, z: 0, radius: 2 })).toBe(0.5);
    expect(crossing({ x: -5, y: 20, z: 3 }, { x: 5, y: 20, z: 3 }, gate)).toBe(-1);
    expect(course('canopy').seq[0].y).toBeGreaterThan(0);
  });

  it('changes board versions when geometry or restrictions change, and checks all policies', () => {
    const route = course('mall').route;
    expect(routeVersion({ ...route, radius: route.radius + 1 })).not.toBe(routeVersion(route));
    expect(routeVersion({ ...route, firstPerson: false })).not.toBe(routeVersion(route));
    expect(routeVersion({ ...route, version: route.version + 1 })).not.toBe(routeVersion(route));
    expect(racePolicy(route, 'normal', 'foot', true)).toBe(true);
    expect(racePolicy(route, 'fun', 'foot', true)).toBe(false);
    expect(racePolicy(route, 'normal', 'bike', true)).toBe(false);
    expect(racePolicy(route, 'normal', 'foot', false)).toBe(false);
  });
});
