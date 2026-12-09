import { env, runInDurableObject } from 'cloudflare:test';
import { describe, it, expect, vi } from 'vitest';
import worker from '../index.js';
import { client } from './helpers.js';
import { SESSION_COOKIE, RT, PRESENCE, CAR, MODES, regionName, unitRoom, writeState, readState, stateBytes, stateSizeAt } from '../../src/net/protocol.js';
import { nearRoad } from '../../src/world/roadmask.js';
import { Cars, parseGarage, garageFact, garageOf, refreshGarage } from '../cars.js';

// Personal vehicles through the real Region (server/cars.js): the garage fact at connect and on a refresh, every
// refusal of a call, the spawn and despawn everyone hears, late joiners, who may drive, and when a car goes.

const ORIGIN = 'https://ubcsim.test';
const until = async (fn, ms = 3000) => {
  for (let waited = 0; ; waited += 10) {
    const v = await fn();
    if (v) return v;
    if (waited >= ms) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 10));
  }
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const DRIVE = MODES.indexOf('drive'), WALK = MODES.indexOf('walk');
/** A spot on a road, and one 26 m from it that is off every road. */
const ROAD = { x: -700, z: -80 }, LAWN = { x: -700, z: -106 };
const region = (room) => env.REGION.get(env.REGION.idFromName(regionName(room)));
/** Moves a room's clock ms ahead of the wall clock and brings its cars up to it. */
const skip = (room, ms) => runInDurableObject(region(room), (r) => {
  r.clock = () => Date.now() + ms;
  r.cars.sweep(r.clock());
});
const out = (room) => runInDurableObject(region(room), (r) => [...r.cars.cars.values()].map((c) => ({ ...c })));
const anomalies = async (p) => (await env.DB.prepare('SELECT kind FROM anomalies WHERE account_id = ?').bind(p.account).all()).results.map((r) => r.kind);

async function signUp(cars) {
  const c = client(ORIGIN);
  const account = (await c.call('POST', '/api/session')).data.account.id;
  if (cars) await env.DB.prepare('INSERT INTO saves (account_id, version, data, updated_at) VALUES (?, 1, ?, ?)').bind(account, JSON.stringify({ v: 2, sections: { garage: { v: 1, keys: { garage: { cars } } } } }), Date.now()).run();
  return { c, account };
}

async function join(who, room, at, name) {
  const res = await worker.fetch(new Request(ORIGIN + RT.path + '?room=' + room, { headers: { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + who.c.jar.token } }), env);
  const ws = res.webSocket;
  const p = { ...who, ws, text: [], got: [], tid: 0, seq: 0 };
  ws.accept();
  ws.addEventListener('message', (e) => {
    if (typeof e.data === 'string') p.text.push(JSON.parse(e.data));
    else e.data.arrayBuffer().then((b) => {
      const dv = new DataView(b);
      for (let o = 1; o < dv.byteLength; o += 2 + stateSizeAt(dv, o + 2)) p.got.push({ tid: dv.getUint16(o, true), a: readState(dv, o + 2) });
    });
  });
  p.tid = (await until(() => p.text.find((m) => m[0] === 'w')))[1];
  p.send = (msg) => ws.send(JSON.stringify([0, msg]));
  p.state = (x, z, mode = WALK, drive, speed = 1) => {
    const full = [++p.seq, x, 0, z, 0, mode, speed, 0, ...(drive ? [drive] : [])], buf = new ArrayBuffer(1 + stateBytes(full));
    const dv = new DataView(buf);
    dv.setUint8(0, 1);
    writeState(dv, 1, full);
    ws.send(buf);
  };
  p.of = (type) => p.text.filter((m) => m[0] === 0 && m[1][1] === type).map((m) => m[1][2]);
  p.call = (id, x = ROAD.x, z = ROAD.z, a = 0.5) => p.send(['e', 'car', [1, id, x, z, a]]);
  ws.send(JSON.stringify([0, ['h', 'id-' + name, name, { top: 'tee' }, [0, at.x, 0, at.z, 0, 0, 0, 0], 0, null, 1]]));
  await until(() => runInDurableObject(region(room), (r) => !!r.conns.get(p.tid)?.hello));
  return p;
}

const COUPE = [{ id: 'coupe', paint: 2, got: 1, keys: 1 }];
const owner = async (room, name = 'Owner', cars = COUPE, at = ROAD) => join(await signUp(cars), room, at, name);
const guest = async (room, name = 'Guest', at = ROAD) => join(await signUp(), room, at, name);
/** Calls the owner's coupe and returns its record as the owner hears it. */
async function called(p, id = 'coupe') {
  const n = p.of('car').length;
  p.call(id);
  return until(() => p.of('car')[n]);
}

describe('the garage fact', () => {
  it('lists only the cars with keys, and reads back what it writes', () => {
    expect(garageFact({ cars: [{ id: 'coupe', paint: 2, keys: 1 }, { id: 'ev', paint: 0, keys: 0, spot: 'north' }, { id: 'suv', paint: 99, keys: true }, { id: 'Bad Id', keys: 1 }, null] })).toBe('coupe.2,suv.0');
    expect(garageFact(undefined)).toBe('');
    expect(garageFact({ cars: 'coupe' })).toBe('');
    expect([...parseGarage('coupe.2,suv.0')]).toEqual([['coupe', 2], ['suv', 0]]);
    expect(parseGarage('coupe,ev.x,.1,ev.-1,ev.1.5,UP.1').size).toBe(0);
    expect(parseGarage(null).size).toBe(0);
    expect(parseGarage(Array.from({ length: 40 }, (_, i) => 'c' + i + '.1').join(',')).size).toBe(CAR.garage);
  });

  it('is read from the save without loading it, and is empty for an account with none', async () => {
    const a = await signUp(COUPE), b = await signUp();
    expect(await garageOf(env, a.account)).toBe('coupe.2');
    expect(await garageOf(env, b.account)).toBe('');
    await env.DB.prepare('INSERT INTO saves (account_id, version, data, updated_at) VALUES (?, 1, ?, ?)').bind(b.account, JSON.stringify({ v: 2, sections: {} }), Date.now()).run();
    expect(await garageOf(env, b.account)).toBe('');
  });
});

describe('the road mask', () => {
  it('holds the road and not the lawn', () => {
    expect(nearRoad(ROAD.x, ROAD.z)).toBe(true);
    expect(nearRoad(LAWN.x, LAWN.z)).toBe(false);
  });
});

describe('calling a personal vehicle', () => {
  it('changes nothing in a room where nobody owns a car', async () => {
    const room = 'cars-none';
    const a = await guest(room, 'Ann'), b = await guest(room, 'Bo');
    a.call('coupe');
    expect((await until(() => a.of('carno')[0]))).toEqual(['own']);
    a.send(['e', 'car', [0]]);
    a.send(['e', 'car', [2, ROAD.x, ROAD.z, 0]]);
    a.state(ROAD.x + 1, ROAD.z, DRIVE, [3, 0, 0, 0, 0, 0]);
    await until(() => b.got.some((g) => g.tid === a.tid && g.a[5] === DRIVE));
    expect(b.of('cars').length + b.of('car').length + a.of('cars').length).toBe(0);
    expect(await out(room)).toEqual([]);
    expect(await runInDurableObject(region(room), async (r) => [r.cars.garages.size, await r.ctx.storage.get('cars')])).toEqual([0, undefined]);
  });

  it('refuses a car without keys, a spot off the road, one too far, and a second call within the limit', async () => {
    const room = 'cars-refuse';
    const a = await owner(room, 'Ann', [...COUPE, { id: 'ev', paint: 1, keys: 0, spot: 'north' }]), b = await guest(room, 'Bo');
    a.call('ev');
    a.call('sedan');
    a.call('coupe', LAWN.x, LAWN.z);
    a.call('coupe', ROAD.x + 40, ROAD.z);
    await until(() => a.of('carno').length === 4);
    expect(a.of('carno')).toEqual([['own'], ['own'], ['road'], ['far']]);
    a.send(['e', 'car', [1, 'coupe', 'x', 0, 0]]);
    a.send(['e', 'car', [1, 'coupe', ROAD.x, ROAD.z, Infinity]]);
    a.send(['e', 'car', 'call']);
    expect(await out(room)).toEqual([]);

    const rec = await called(a);
    expect(rec).toEqual([rec[0], a.tid, 'coupe', 2, ROAD.x, ROAD.z, 0.5, 1]);
    expect(rec[0]).toBeGreaterThan(0);
    expect(await until(() => b.of('car')[0])).toEqual([rec[0], a.tid, 'coupe', 2, ROAD.x, ROAD.z, 0.5, 0]);
    a.call('coupe');
    const slow = await until(() => a.of('carno')[4]);
    expect(slow[0]).toBe('slow');
    expect(slow[1]).toBeGreaterThan(CAR.every - 3000);
    expect(slow[1]).toBeLessThanOrEqual(CAR.every);
    expect(b.of('carno')).toEqual([]);
    expect((await out(room)).length).toBe(1);
  });

  it('refuses a call in a realm', async () => {
    const who = await signUp(COUPE);
    const a = await join(who, unitRoom(who.account), ROAD, 'Ann');
    expect(await runInDurableObject(region(unitRoom(who.account)), (r) => r.cars.garages.size)).toBe(0);
    await runInDurableObject(region(unitRoom(who.account)), (r) => r.cars.garages.set(who.account, parseGarage('coupe.2')));
    a.call('coupe');
    expect(await until(() => a.of('carno')[0])).toEqual(['realm']);
    expect(await out(unitRoom(who.account))).toEqual([]);
  });

  it('keeps one car an owner: a new call replaces it, and a dismiss takes it away', async () => {
    const room = 'cars-one';
    const a = await owner(room, 'Ann', [...COUPE, { id: 'ev', paint: 5, keys: 1 }]), b = await guest(room, 'Bo');
    const first = await called(a);
    await skip(room, CAR.every + 100);
    const second = await called(a, 'ev');
    expect(second.slice(0, 4)).toEqual([second[0], a.tid, 'ev', 5]);
    expect(second[0]).not.toBe(first[0]);
    await until(() => b.of('car').length === 2);
    expect(b.of('cargone')).toEqual([[first[0]]]);
    expect(b.text.findIndex((m) => m[1]?.[1] === 'cargone')).toBeLessThan(b.text.findIndex((m) => m[1]?.[1] === 'car' && m[1][2][0] === second[0]));
    expect((await out(room)).map((c) => c.id)).toEqual(['ev']);
    b.send(['e', 'car', [0]]);
    a.send(['e', 'car', [0]]);
    await until(() => b.of('cargone').length === 2);
    expect(a.of('cargone')).toEqual([[first[0]], [second[0]]]);
    expect(await out(room)).toEqual([]);
  });

  it('refuses a call and a dismiss while another account rides, and takes them once the seat is empty', async () => {
    const room = 'cars-aboard';
    const a = await owner(room, 'Ann'), b = await guest(room, 'Bo');
    const rec = await called(a);
    b.state(ROAD.x, ROAD.z, DRIVE, [-rec[0], 0, 2, 0, 0, 1], 0);
    await until(() => a.got.some((g) => g.tid === b.tid && g.a[8]?.[0] === -rec[0]));
    await skip(room, CAR.every + 100);
    a.call('coupe');
    a.send(['e', 'car', [0]]);
    await until(() => a.of('carno').length === 2);
    expect(a.of('carno')).toEqual([['aboard'], ['aboard']]);
    expect((await out(room)).map((c) => c.cid)).toEqual([rec[0]]);
    b.state(ROAD.x, ROAD.z + 1);
    await until(() => runInDurableObject(region(room), (r) => r.conns.get(b.tid).car === 0));
    a.send(['e', 'car', [0]]);
    expect(await until(() => b.of('cargone')[0])).toEqual([rec[0]]);
  });

  it('shows a late joiner the cars out, where their owners last parked them', async () => {
    const room = 'cars-late';
    const a = await owner(room, 'Ann'), b = await guest(room, 'Bo');
    const rec = await called(a);
    b.send(['e', 'car', [2, ROAD.x + 5, ROAD.z, 1]]);
    a.send(['e', 'car', [2, ROAD.x + 40, ROAD.z, 1]]);
    a.send(['e', 'car', [2, ROAD.x + 6, ROAD.z + 2, 7]]);
    const parked = await until(() => b.of('car')[1]);
    expect(parked).toEqual([rec[0], a.tid, 'coupe', 2, ROAD.x + 6, ROAD.z + 2, 0.717, 0]);
    expect(b.of('car').length).toBe(2);
    const late = await guest(room, 'Cy');
    expect(await until(() => late.of('cars')[0])).toEqual([parked]);
    b.send(['e', 'cars', [[9, 0, 'x', 0, 0, 0, 0, 1]]]);
    b.send(['e', 'cargone', [rec[0]]]);
    b.send(['e', 'carno', ['own']]);
    late.state(ROAD.x, ROAD.z + 1);
    await until(() => a.got.some((g) => g.tid === late.tid));
    expect([late.of('cars').length, late.of('cargone').length, late.of('carno').length, a.of('cars').length, a.of('cargone').length, a.of('carno').length]).toEqual([1, 0, 0, 0, 0, 0]);
  });

  it('takes a garage refresh mid-session, and removes a car the account no longer holds', async () => {
    const room = 'cars-refresh';
    const a = await guest(room, 'Ann'), b = await guest(room, 'Bo');
    a.call('sedan');
    expect(await until(() => a.of('carno')[0])).toEqual(['own']);
    const data = { v: 2, sections: { garage: { v: 1, keys: { garage: { cars: [{ id: 'sedan', paint: 3, keys: 1 }] } } } } };
    await refreshGarage(env, a.account, room, '', data);
    const rec = await called(a, 'sedan');
    expect(rec.slice(2, 4)).toEqual(['sedan', 3]);
    await refreshGarage(env, a.account, room, 'sedan.3', data);
    await refreshGarage(env, a.account, 'realm:unit:' + a.account, '', data);
    await refreshGarage(env, a.account, 'Not A Room', '', data);
    expect((await out(room)).length).toBe(1);
    await refreshGarage(env, a.account, room, 'sedan.3', { v: 2, sections: {} });
    expect(await until(() => b.of('cargone')[0])).toEqual([rec[0]]);
    await skip(room, CAR.every + 100);
    a.call('sedan');
    expect(await until(() => a.of('carno')[1])).toEqual(['own']);
    await runInDurableObject(region(room), (r) => r.garage(b.account + 'x', 'coupe.1'));
    expect(await runInDurableObject(region(room), (r) => r.cars.garages.size)).toBe(0);
  });
});

describe('driving a personal vehicle', () => {
  it('relays seat 0 only from the owner, drops and logs anyone else, and lets anyone ride', async () => {
    const room = 'cars-drive';
    const a = await owner(room, 'Ann'), b = await guest(room, 'Bo'), w = await guest(room, 'Wes');
    const rec = await called(a), car = -rec[0];
    b.state(ROAD.x + 1, ROAD.z, DRIVE, [car, 0, 2, 0, 0, 0]);
    b.state(ROAD.x + 2, ROAD.z, DRIVE, [car, 0, 2, 0, 0]);
    b.state(ROAD.x + 1, ROAD.z, DRIVE, [car - 7, 0, 2, 0, 0, 1]);
    b.state(ROAD.x + 0.5, ROAD.z, WALK);
    await until(() => w.got.some((g) => g.tid === b.tid && g.a[5] === WALK));
    expect(w.got.filter((g) => g.tid === b.tid && g.a[5] === DRIVE)).toEqual([]);
    expect(await until(async () => (await anomalies(b)).length && anomalies(b))).toEqual(['rt_car_seat']);

    // Owner at the wheel and a passenger beside them, 50 m/s down the road for a second and a half.
    for (let k = 1; k <= 18; k++) {
      a.state(ROAD.x + k * 4, ROAD.z, DRIVE, [car, 0, 2, 0, 0, 0], 50);
      b.state(ROAD.x + k * 4, ROAD.z + 0.6, DRIVE, [car, 0, 2, 0, 0, 1], 50);
      await wait(80);
    }
    await until(() => w.got.some((g) => g.tid === a.tid && Math.abs(g.a[1] - (ROAD.x + 72)) < 0.01) && w.got.some((g) => g.tid === b.tid && Math.abs(g.a[1] - (ROAD.x + 72)) < 0.01));
    expect(w.got.find((g) => g.tid === a.tid && g.a[5] === DRIVE).a[8]).toEqual([car, 0, 2, 0, 0, 0]);
    expect(w.got.find((g) => g.tid === b.tid && g.a[5] === DRIVE).a[8]).toEqual([car, 0, 2, 0, 0, 1]);
    expect(await runInDurableObject(region(room), (r) => [r.conns.get(a.tid).car, r.conns.get(b.tid).car])).toEqual([rec[0], rec[0]]);
    await wait(100);
    expect(await anomalies(a)).toEqual([]);
    expect(await anomalies(b)).toEqual(['rt_car_seat']);
    expect(await anomalies(w)).toEqual([]);
  });

  it('lets a second tab of the owner drive, and passes the car to it when the first closes', async () => {
    const room = 'cars-tabs';
    const who = await signUp(COUPE);
    const a = await join(who, room, ROAD, 'Ann'), a2 = await join(who, room, ROAD, 'Ann'), w = await guest(room, 'Wes');
    const rec = await called(a);
    expect(await until(() => a2.of('car')[0])).toEqual([rec[0], a.tid, 'coupe', 2, ROAD.x, ROAD.z, 0.5, 1]);
    a2.state(ROAD.x + 1, ROAD.z, DRIVE, [-rec[0], 0, 2, 0, 0, 0]);
    await until(() => w.got.some((g) => g.tid === a2.tid && g.a[5] === DRIVE));
    a.ws.close(1000);
    expect(await until(() => w.of('car')[1])).toEqual([rec[0], a2.tid, 'coupe', 2, ROAD.x, ROAD.z, 0.5, 0]);
    await skip(room, CAR.grace + 1000);
    expect((await out(room)).map((c) => [c.tid, c.gone])).toEqual([[a2.tid, 0]]);
    expect(await anomalies(a2)).toEqual([]);
  });
});

describe('when a personal vehicle goes', () => {
  it('waits out the owner\'s grace: a reconnect keeps it, and it goes 30 s after a disconnect', async () => {
    const room = 'cars-grace';
    const who = await signUp(COUPE);
    const a = await join(who, room, ROAD, 'Ann'), b = await guest(room, 'Bo');
    const rec = await called(a);
    a.ws.close(1000);
    expect(await until(() => b.of('car')[1])).toEqual([rec[0], 0, 'coupe', 2, ROAD.x, ROAD.z, 0.5, 0]);
    await skip(room, CAR.grace - 2000);
    expect((await out(room)).length).toBe(1);

    const back = await join(who, room, ROAD, 'Ann');
    expect(back.tid).not.toBe(a.tid);
    expect(await until(() => back.of('cars')[0])).toEqual([[rec[0], back.tid, 'coupe', 2, ROAD.x, ROAD.z, 0.5, 1]]);
    expect(await until(() => b.of('car')[2])).toEqual([rec[0], back.tid, 'coupe', 2, ROAD.x, ROAD.z, 0.5, 0]);
    await skip(room, CAR.grace * 3);
    expect((await out(room)).length).toBe(1);
    back.state(ROAD.x + 1, ROAD.z, DRIVE, [-rec[0], 0, 2, 0, 0, 0]);
    await until(() => b.got.some((g) => g.tid === back.tid && g.a[5] === DRIVE));

    back.ws.close(1000);
    await until(() => b.of('car').length === 4);
    await skip(room, CAR.grace * 4 - 2000);
    expect((await out(room)).length).toBe(1);
    await skip(room, CAR.grace * 4 + 100);
    expect(await until(() => b.of('cargone')[0])).toEqual([rec[0]]);
    expect(await out(room)).toEqual([]);
    expect(await runInDurableObject(region(room), async (r) => [r.cars.garages.size, await r.ctx.storage.get('cars')])).toEqual([0, undefined]);
  });

  it('keeps the car of an owner Presence has in a realm, until they go offline', async () => {
    const room = 'cars-realm';
    const who = await signUp(COUPE);
    const a = await join(who, room, ROAD, 'Ann'), b = await guest(room, 'Bo');
    const rec = await called(a);
    const pres = (await worker.fetch(new Request(ORIGIN + PRESENCE.path, { headers: { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + who.c.jar.token } }), env)).webSocket;
    pres.accept();
    pres.send(JSON.stringify(['p', unitRoom(who.account), 0, 0, 0]));
    const presence = env.PRESENCE.get(env.PRESENCE.idFromName('global'));
    await until(() => runInDurableObject(presence, (o) => o.accts.get(who.account)?.room?.startsWith('realm:')));
    a.ws.close(1000);
    await until(() => b.of('car').length === 2);
    await skip(room, CAR.grace + 100);
    await until(async () => (await out(room))[0]?.away);
    expect(b.of('cargone')).toEqual([]);
    pres.close(1000);
    await until(() => runInDurableObject(presence, (o) => !o.accts.get(who.account)?.conns.size));
    await runInDurableObject(region(room), (r) => r.cars.minute(r.clock()));
    expect(await until(() => b.of('cargone')[0])).toEqual([rec[0]]);
  });

  it('goes after 15 min with nobody in it, and stays while someone sits in it', async () => {
    const room = 'cars-idle';
    const a = await owner(room, 'Ann'), b = await guest(room, 'Bo');
    const rec = await called(a);
    b.state(ROAD.x, ROAD.z, DRIVE, [-rec[0], 0, 2, 0, 0, 1], 0);
    await until(() => runInDurableObject(region(room), (r) => r.conns.get(b.tid).car === rec[0]));
    await skip(room, CAR.idle + 1000);
    expect((await out(room)).length).toBe(1);
    b.state(ROAD.x, ROAD.z + 1);
    await until(() => runInDurableObject(region(room), (r) => r.conns.get(b.tid).car === 0));
    await skip(room, CAR.idle * 2 - 1000);
    expect((await out(room)).length).toBe(1);
    expect(a.of('cargone')).toEqual([]);
    await skip(room, CAR.idle * 2 + 2000);
    expect(await until(() => a.of('cargone')[0])).toEqual([rec[0]]);
    expect(await until(() => b.of('cargone')[0])).toEqual([rec[0]]);
    a.state(ROAD.x + 1, ROAD.z, DRIVE, [-rec[0], 0, 2, 0, 0, 0]);
    a.state(ROAD.x + 1, ROAD.z + 1);
    await until(() => b.got.some((g) => g.tid === a.tid && g.a[5] === WALK));
    expect(b.got.filter((g) => g.tid === a.tid && g.a[5] === DRIVE)).toEqual([]);
    expect(await anomalies(a)).toEqual([]);
  });

  it('comes back from storage after the room slept, its owner\'s grace starting again', async () => {
    const room = 'cars-sleep';
    const a = await owner(room, 'Ann');
    const rec = await called(a);
    const kept = await until(() => runInDurableObject(region(room), (r) => r.ctx.storage.get('cars')));
    expect(kept.cars.map((c) => [c.cid, c.account, c.id])).toEqual([[rec[0], a.account, 'coupe']]);
    expect(kept.garages).toEqual([[a.account, 'coupe.2']]);
    const woke = await runInDurableObject(region(room), (r) => {
      const here = new Cars(r), away = new Cars({ ...r, clock: r.clock, conns: new Map(), ctx: {} });
      here.load(kept);
      away.load(kept);
      clearTimeout(away.timer);
      return [[...here.cars.values()].map((c) => [c.tid, c.gone]), [...away.cars.values()].map((c) => [c.tid, c.gone > 0]), here.garages.get(a.account).get('coupe'), here.next];
    });
    expect(woke).toEqual([[[a.tid, 0]], [[0, true]], 2, kept.next]);
  });
});

describe('the car trace', () => {
  /** The car lines written to the console while fn runs, parsed. */
  async function traced(fn) {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      await fn();
    } finally {
      var lines = log.mock.calls.map((c) => String(c[0])).filter((l) => l.startsWith('{"t":"car"'));
      log.mockRestore();
    }
    return lines.map((l) => JSON.parse(l));
  }

  it('writes one line for each refusal, call, park and car gone, and never an account', async () => {
    const room = 'cars-trace';
    const a = await owner(room, 'Ann', [...COUPE, { id: 'ev', paint: 5, keys: 1 }]), b = await guest(room, 'Bo');
    let cid, next;
    const lines = await traced(async () => {
      const refused = async (n, ms, ...call) => {
        await skip(room, ms);
        a.call(...call);
        return (await until(() => a.of('carno')[n]))[0];
      };
      expect(await refused(0, 0, 'sedan')).toBe('own');
      expect(await refused(1, 2100, 'ann@example.com')).toBe('own');
      expect(await refused(2, 4200, 'coupe', LAWN.x + 0.4, LAWN.z - 0.4)).toBe('road');
      expect(await refused(3, 6300, 'coupe', ROAD.x + 40.6, ROAD.z)).toBe('far');
      cid = (await called(a))[0];
      expect(await refused(4, 8400, 'coupe')).toBe('slow');
      await skip(room, 10500);
      a.send(['e', 'car', [2, ROAD.x + 3.4, ROAD.z - 1.6, 1]]);
      await until(() => b.of('car').length === 2);
      a.send(['e', 'car', [2, ROAD.x + 400, ROAD.z, 1]]);
      b.state(ROAD.x, ROAD.z, DRIVE, [-cid, 0, 2, 0, 0, 1], 0);
      await until(() => runInDurableObject(region(room), (r) => r.conns.get(b.tid).car === cid));
      a.send(['e', 'car', [0]]);
      expect(await until(() => a.of('carno')[5])).toEqual(['aboard']);
      b.state(ROAD.x, ROAD.z + 1);
      await until(() => runInDurableObject(region(room), (r) => r.conns.get(b.tid).car === 0));
      await skip(room, 12600);
      next = (await called(a, 'ev'))[0];
      a.send(['e', 'car', [0]]);
      await until(() => b.of('cargone').length === 2);
    });
    const at = { t: 'car', room: 'invite', tid: a.tid };
    expect(lines).toEqual([
      { ...at, ev: 'refuse', kind: 'sedan', why: 'own' },
      { ...at, ev: 'refuse', why: 'own' },
      { ...at, ev: 'refuse', kind: 'coupe', why: 'road', x: Math.round(LAWN.x + 0.4), z: Math.round(LAWN.z - 0.4) },
      { ...at, ev: 'refuse', kind: 'coupe', why: 'far', x: Math.round(ROAD.x + 40.6), z: ROAD.z },
      { ...at, ev: 'call', kind: 'coupe', cid },
      { ...at, ev: 'refuse', kind: 'coupe', why: 'slow' },
      { ...at, ev: 'park', kind: 'coupe', cid, x: Math.round(ROAD.x + 3.4), z: Math.round(ROAD.z - 1.6) },
      { ...at, ev: 'refuse', kind: 'coupe', why: 'aboard' },
      { ...at, ev: 'gone', kind: 'coupe', cid, why: 'replaced' },
      { ...at, ev: 'call', kind: 'ev', cid: next },
      { ...at, ev: 'gone', kind: 'ev', cid: next, why: 'dismiss' },
    ]);
    expect(Object.keys(lines[2])).toEqual(['t', 'ev', 'room', 'tid', 'kind', 'why', 'x', 'z']);
    const text = JSON.stringify(lines);
    for (const secret of [a.account, b.account, 'Ann', 'id-Ann', 'example.com']) expect(text).not.toContain(secret);
  });

  it('traces a realm refusal and why a car left on its own, caps refusal lines at one per 2 s, and names the world room', async () => {
    const who = await signUp(COUPE), home = unitRoom(who.account);
    const a = await join(who, home, ROAD, 'Ann');
    await runInDurableObject(region(home), (r) => r.cars.garages.set(who.account, parseGarage('coupe.2')));
    const room = 'cars-trace-gone';
    const c = await owner(room, 'Cy'), d = await guest(room, 'Di');
    let cid;
    const lines = await traced(async () => {
      a.call('coupe');
      await until(() => a.of('carno')[0]);
      cid = (await called(c))[0];
      await skip(room, CAR.idle + 1000);
      await until(() => d.of('cargone')[0]);
      cid = [cid, (await called(c))[0]];
      await runInDurableObject(region(room), (r) => r.cars.refresh(c.account, ''));
      await until(() => d.of('cargone')[1]);
    });
    const at = { t: 'car', room: 'invite', tid: c.tid, kind: 'coupe' };
    expect(lines).toEqual([
      { ...at, tid: a.tid, ev: 'refuse', why: 'realm' },
      { ...at, ev: 'call', cid: cid[0] },
      { ...at, ev: 'gone', cid: cid[0], why: 'idle' },
      { ...at, ev: 'call', cid: cid[1] },
      { ...at, ev: 'gone', cid: cid[1], why: 'garage' },
    ]);
    expect(JSON.stringify(lines)).not.toContain(who.account);
    expect(await traced(async () => {
      await skip(room, CAR.idle * 2);
      for (let i = 0; i < 5; i++) d.call('coupe', LAWN.x, LAWN.z);
      await until(() => d.of('carno').length === 5);
      await skip(room, CAR.idle * 2 + 2100);
      d.call('coupe');
      await until(() => d.of('carno').length === 6);
    })).toEqual([{ t: 'car', ev: 'refuse', room: 'invite', tid: d.tid, kind: 'coupe', why: 'own' }, { t: 'car', ev: 'refuse', room: 'invite', tid: d.tid, kind: 'coupe', why: 'own' }]);
    expect(await traced(() => {
      new Cars({ room: 'world' }).trace('call', 4, 'coupe', { cid: 9 });
      new Cars({ room: '' }).trace('refuse', 5, 'Not An Id', { why: 'own' });
    })).toEqual([{ t: 'car', ev: 'call', room: 'world', tid: 4, kind: 'coupe', cid: 9 }, { t: 'car', ev: 'refuse', room: 'world', tid: 5, why: 'own' }]);
  });
});
