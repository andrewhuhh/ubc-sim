import { describe, it, expect, vi, afterEach } from 'vitest';
import { env } from 'cloudflare:test';
import { client } from './helpers.js';
import { apply, fresh, cleanState } from '../../src/economy/actions.js';
import { FARE, COMPASS, price, detailOf } from '../../src/economy/prices.js';
import { stored, economyOf, putEconomy, writeSave } from '../save.js';

const signedIn = async () => {
  const c = client();
  const r = await c.call('POST', '/api/session');
  c.id = r.data.account.id;
  return c;
};
let seq = 0;
const send = (c, acts) => c.call('POST', '/api/econ', { body: { cid: 'dev1', acts: acts.map((a) => ({ n: ++seq, ...a })) } });
const sections = async (c) => (await c.call('GET', '/api/save')).data.data.sections;
/** Writes the account's economy straight to the save, as the server keeps it. */
const seed = async (c, change) => {
  const row = await env.DB.prepare('SELECT version, data FROM saves WHERE account_id = ?').bind(c.id).first();
  const data = row ? stored(row) : { v: 2, sections: {} };
  const s = economyOf(data);
  change(s);
  putEconomy(data, s);
  expect(await writeSave(env, c.id, row?.version ?? 0, data, Date.now())).toBeTruthy();
};
const card = (u, bal) => ({ k: 'catch', id: COMPASS.id, kg: 0.01, u, at: 0, ...(bal == null ? {} : { bal }) });
const T0 = Date.UTC(2026, 11, 3, 20);

afterEach(() => vi.useRealTimers());

describe('bus fare', () => {
  it('charges $2.50 on the server, rides free for two real hours, then charges again', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: T0 });
    const c = await signedIn();
    expect((await send(c, [{ t: 'fare' }])).data.results[0]).toMatchObject({ ok: false, err: 'funds' });
    await seed(c, (s) => { s.wallet.cents = 1000; });
    const first = (await send(c, [{ t: 'fare' }])).data.results[0];
    expect(first).toMatchObject({ ok: true, c: FARE.cents, fare: FARE.cents, until: T0 + FARE.pass });
    expect(FARE.pass).toBe(2 * 60 * 60 * 1000);
    vi.setSystemTime(T0 + FARE.pass - 1000);
    expect((await send(c, [{ t: 'fare' }])).data.results[0]).toMatchObject({ ok: true, c: 0, free: true, until: T0 + FARE.pass });
    expect((await sections(c)).wallet.keys.wallet).toEqual({ cents: 750, owned: [], pass: T0 + FARE.pass });
    vi.setSystemTime(T0 + FARE.pass);
    expect((await send(c, [{ t: 'fare' }])).data.results[0]).toMatchObject({ ok: true, c: FARE.cents, until: T0 + 2 * FARE.pass });
    expect((await sections(c)).wallet.keys.wallet.cents).toBe(500);
  });

  it('ignores a pass or a price the device claims', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: T0 });
    const c = await signedIn();
    await seed(c, (s) => { s.wallet.cents = 300; });
    const r = await send(c, [{ t: 'fare', c: 1, until: T0 + 1e9 }, { t: 'fare' }]);
    expect(r.data.results.map((x) => x.c)).toEqual([FARE.cents, 0]);
    const put = await c.call('PUT', '/api/save', { headers: { 'If-Match': '*' }, body: { sections: { wallet: { v: 1, keys: { wallet: { cents: 300, owned: [], pass: T0 + 1e9 } } } } } });
    expect(put.status).toBeLessThan(500);
    expect((await sections(c)).wallet.keys.wallet).toEqual({ cents: 50, owned: [], pass: T0 + FARE.pass });
  });

  it('takes the fare from a Compass card that covers it before the wallet', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: T0 });
    const c = await signedIn();
    await seed(c, (s) => {
      s.wallet.cents = 1000;
      s.backpack.items.push(card(1), card(2, 260), card(3, 100));
      s.backpack.next = 4;
    });
    const r = (await send(c, [{ t: 'fare' }])).data.results[0];
    expect(r).toMatchObject({ ok: true, c: 0, fare: FARE.cents, card: 2 });
    const after = await sections(c);
    expect(after.wallet.keys.wallet.cents).toBe(1000);
    expect(after.backpack.keys.backpack.items.map((e) => e.bal ?? null)).toEqual([null, 10, 100]);
    vi.setSystemTime(T0 + FARE.pass);
    expect((await send(c, [{ t: 'fare' }])).data.results[0]).toMatchObject({ c: 0, card: 1 });
    vi.setSystemTime(T0 + 2 * FARE.pass);
    expect((await send(c, [{ t: 'fare' }])).data.results[0]).toMatchObject({ c: FARE.cents });
    const end = await sections(c);
    expect(end.wallet.keys.wallet.cents).toBe(1000 - FARE.cents);
    expect(end.backpack.keys.backpack.items.map((e) => e.bal)).toEqual([COMPASS.load - FARE.cents, 10, 100]);
  });

  it('prices a Compass card at its balance and keeps the balance through a clean', () => {
    expect(price({ k: 'catch', id: 'compass' })).toBe(COMPASS.load);
    expect(price({ k: 'catch', id: 'compass', bal: 65 })).toBe(65);
    expect(detailOf({ k: 'catch', id: 'compass', bal: 65 })).toBe('$0.65 left');
    const s = fresh();
    s.backpack.items.push(card(1, 65), card(2, 9999));
    s.wallet.pass = 5;
    const clean = cleanState(s);
    expect(clean.backpack.items.map((e) => e.bal)).toEqual([65, COMPASS.load]);
    expect(clean.wallet.pass).toBe(5);
    expect(apply(fresh(), { t: 'fare' }, { now: 0 })).toMatchObject({ ok: false, err: 'funds' });
  });
});
