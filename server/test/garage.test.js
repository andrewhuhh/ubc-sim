import { env, runInDurableObject } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import worker from '../index.js';
import { client } from './helpers.js';
import { SESSION_COOKIE, RT, MODES, regionName, writeState, stateBytes } from '../../src/net/protocol.js';
import { VEHICLES } from '../../src/economy/prices.js';
import { CAR_PICKUP } from '../../src/economy/actions.js';
import { PARKADES } from '../../src/world/parkingdata.js';
import { CARS_OPEN } from '../../src/core/flags.js';

// Buying a personal vehicle and taking its keys through POST /api/econ, and the region hearing of it end to end: the
// econ route refreshes the room's garage fact itself (server/cars.js refreshGarage), so a car is callable at once.

const ORIGIN = 'https://ubcsim.test';
const OPEN = { CARS_OPEN: '1' };
const WALK = MODES.indexOf('walk');
const T = PARKADES.find((p) => p.id === 'thunderbird'), FAR = PARKADES.find((p) => p.id === 'rose');
const until = async (fn, ms = 3000) => {
  for (let waited = 0; ; waited += 10) {
    const v = await fn();
    if (v) return v;
    if (waited >= ms) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 10));
  }
};
const region = (room) => env.REGION.get(env.REGION.idFromName(regionName(room)));
const garage = async (id) => JSON.parse(await env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(id).first('data')).sections.garage?.keys.garage;

/** A signed-in player with `c` cents, in `room` at `at` (the region has their position), acting through /api/econ. */
async function player(room, at, c, overrides = OPEN) {
  const p = client(ORIGIN, overrides);
  p.account = (await p.call('POST', '/api/session')).data.account.id;
  let n = 0;
  p.act = async (a) => {
    const r = await p.call('POST', '/api/econ', { body: { cid: 'cars', room, acts: [{ n: ++n, ...a }] } });
    return r.data.results[0];
  };
  await p.act({ t: 'earn', src: 'bluechip', c: 100 });
  const data = JSON.parse(await env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(p.account).first('data'));
  data.sections.wallet.keys.wallet.cents = c;
  await env.DB.prepare('UPDATE saves SET data = ?, version = version + 1 WHERE account_id = ?').bind(JSON.stringify(data), p.account).run();
  const res = await worker.fetch(new Request(ORIGIN + RT.path + '?room=' + room, { headers: { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + p.jar.token } }), env);
  const ws = res.webSocket;
  p.text = [];
  ws.accept();
  ws.addEventListener('message', (e) => {
    if (typeof e.data === 'string') p.text.push(JSON.parse(e.data));
  });
  const tid = (await until(() => p.text.find((m) => m[0] === 'w')))[1];
  p.send = (msg) => ws.send(JSON.stringify([0, msg]));
  p.of = (type) => p.text.filter((m) => m[0] === 0 && m[1][1] === type).map((m) => m[1][2]);
  let seq = 0;
  p.at = async (x, z) => {
    const full = [++seq, x, 0, z, 0, WALK, 0, 0], buf = new ArrayBuffer(1 + stateBytes(full)), dv = new DataView(buf);
    dv.setUint8(0, 1);
    writeState(dv, 1, full);
    ws.send(buf);
    await until(() => runInDurableObject(region(room), (r) => { const o = r.conns.get(tid); return o?.pos && Math.abs(o.pos.x - x) < 0.5 && Math.abs(o.pos.z - z) < 0.5; }));
  };
  p.send(['h', 'id-' + p.account, 'P' + tid, { top: 'tee' }, [0, at.x, 0, at.z, 0, 0, 0, 0], 0, null, 1]);
  await until(() => runInDurableObject(region(room), (r) => !!r.conns.get(tid)?.hello));
  await p.at(at.x, at.z);
  return p;
}

describe('buying a personal vehicle', () => {
  it(CARS_OPEN ? 'is open without the Worker var once the flag is on' : 'is closed while the flag is off', async () => {
    const p = await player('garage-closed', T, VEHICLES.coupe, {});
    expect(await p.act({ t: 'mktbuy', car: 'coupe', paint: 1 })).toMatchObject(CARS_OPEN ? { ok: true } : { ok: false, err: 'closed' });
  });

  it('charges the price, waits at the parkade nearest where the region has the buyer, and refuses a second or one beyond the wallet', async () => {
    const p = await player('garage-buy', { x: T.x + 40, z: T.z }, VEHICLES.ev + VEHICLES.motorcycle);
    expect(await p.act({ t: 'mktbuy', car: 'ev', paint: 9 })).toMatchObject({ ok: false, err: 'bad_item' });
    expect(await p.act({ t: 'mktbuy', car: 'tank', paint: 0 })).toMatchObject({ ok: false, err: 'bad_item' });
    expect(await p.act({ t: 'mktbuy', car: 'ev', paint: 2, at: [FAR.x, FAR.z] })).toMatchObject({ ok: true, c: VEHICLES.ev, spot: 'thunderbird' });
    expect(await p.act({ t: 'mktbuy', car: 'ev', paint: 3 })).toMatchObject({ ok: false, err: 'owned' });
    expect(await p.act({ t: 'mktbuy', car: 'coupe', paint: 0 })).toMatchObject({ ok: false, err: 'funds' });
    expect((await garage(p.account)).cars).toEqual([{ id: 'ev', paint: 2, got: expect.any(Number), keys: 0, spot: 'thunderbird' }]);
  });
});

describe('the keys', () => {
  it('are handed over only within reach of the parkade, and the region can call the car at once', async () => {
    const room = 'garage-keys';
    const p = await player(room, { x: T.x + CAR_PICKUP + 10, z: T.z }, VEHICLES.coupe);
    expect(await p.act({ t: 'mktbuy', car: 'coupe', paint: 1 })).toMatchObject({ ok: true, spot: 'thunderbird' });
    expect(await runInDurableObject(region(room), (r) => r.cars.garages.size)).toBe(0);
    p.send(['e', 'car', [1, 'coupe', T.x, T.z, 0]]);
    expect(await until(() => p.of('carno')[0])).toEqual(['own']);
    expect(await p.act({ t: 'carkeys', id: 'coupe' })).toMatchObject({ ok: false, err: 'far' });
    await p.at(T.x + 2, T.z);
    expect(await p.act({ t: 'carkeys', id: 'sedan' })).toMatchObject({ ok: false, err: 'bad_item' });
    expect(await p.act({ t: 'carkeys', id: 'coupe' })).toMatchObject({ ok: true, id: 'coupe' });
    expect(await p.act({ t: 'carkeys', id: 'coupe' })).toMatchObject({ ok: false, err: 'bad_item' });
    expect((await garage(p.account)).cars).toEqual([{ id: 'coupe', paint: 1, got: expect.any(Number), keys: 1 }]);
    expect(await runInDurableObject(region(room), (r) => [...(r.cars.garages.get(p.account) || [])])).toEqual([['coupe', 1]]);
    await new Promise((r) => setTimeout(r, 50));
    p.send(['e', 'car', [1, 'coupe', T.x, T.z, 0]]);
    const rec = await until(() => p.of('car')[0]);
    expect(rec.slice(2, 4)).toEqual(['coupe', 1]);
  });
});
