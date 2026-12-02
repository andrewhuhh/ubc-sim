import { describe, it, expect } from 'vitest';
import { env } from 'cloudflare:test';
import { client } from './helpers.js';
import { PAYOUTS, RIDES, apply, fresh } from '../../src/economy/actions.js';
import { BOOKSTORE } from '../../src/activities/venues/venuedata.js';

const signedIn = async () => {
  const c = client();
  await c.call('POST', '/api/session');
  return c;
};
let seq = 0;
const send = (c, acts, cid = 'dev1') => c.call('POST', '/api/econ', { body: { cid, acts: acts.map((a) => ({ n: ++seq, ...a })) } });
const wallet = async (c) => (await c.call('GET', '/api/save')).data.data.sections.wallet.keys.wallet;
const bag = async (c) => (await c.call('GET', '/api/save')).data.data.sections.backpack.keys.backpack.items;

describe('POST /api/econ', () => {
  it('pays out, stashes and sells at the server price', async () => {
    const c = await signedIn();
    const r = await send(c, [{ t: 'earn', src: 'cairn', c: 500 }, { t: 'stash', it: { k: 'catch', id: 'herring', kg: 0.2 }, u: 7 }]);
    expect(r.status).toBe(200);
    expect(r.data.results.map((x) => x.ok)).toEqual([true, true]);
    expect(r.data.results[1].u).toBe(7);
    expect(r.data.sections.wallet.keys.wallet.cents).toBe(500);
    const expected = fresh();
    expected.wallet.cents = 500;
    apply(expected, { t: 'stash', it: { k: 'catch', id: 'herring', kg: 0.2 }, u: 7 }, { now: 0 });
    const want = apply(expected, { t: 'sell', shop: 'fish', us: [7], h: 9 }, { now: 0 }).c;
    const sold = await send(c, [{ t: 'sell', shop: 'fish', us: [7], h: 9 }]);
    expect(sold.data.results[0]).toMatchObject({ ok: true, c: want });
    expect(await wallet(c)).toEqual({ cents: 500 + want, owned: [] });
    expect(await bag(c)).toEqual([]);
  });

  it('refuses a forged sale: items the backpack lacks, unknown items and shops that do not buy them', async () => {
    const c = await signedIn();
    await send(c, [{ t: 'stash', it: { k: 'fungi', id: 'chanterelle', kg: 0.1 }, u: 1 }]);
    const r = await send(c, [
      { t: 'sell', shop: 'fish', us: [999] },
      { t: 'sell', shop: 'fish', us: [1] },
      { t: 'sell', shop: 'nope', us: [1] },
      { t: 'stash', it: { k: 'basket', id: 'farm', items: Array(40).fill('pumpkin') } },
      { t: 'stash', it: { k: 'catch', id: 'gold-bar' } },
      { t: 'sell', shop: 'forage', us: [1, 1] },
    ]);
    expect(r.data.results.map((x) => x.err)).toEqual(['bad_item', 'bad_item', 'bad_shop', 'bad_item', 'bad_item', 'bad_item']);
    expect((await wallet(c)).cents).toBe(0);
    expect((await bag(c)).map((e) => e.u)).toEqual([1]);
  });

  it('holds sizes to the item range', async () => {
    const c = await signedIn();
    await send(c, [{ t: 'stash', it: { k: 'catch', id: 'herring', kg: 9000, shiny: true }, u: 1 }]);
    const [e] = await bag(c);
    expect(e.kg).toBe(0.3);
  });

  it('skips a replayed batch', async () => {
    const c = await signedIn();
    const acts = [{ n: 1, t: 'earn', src: 'stormwall', c: 800 }];
    await c.call('POST', '/api/econ', { body: { cid: 'replay', acts } });
    const again = await c.call('POST', '/api/econ', { body: { cid: 'replay', acts } });
    expect(again.data.results).toEqual([{ n: 1, dup: true }]);
    expect(again.data.seen).toBe(1);
    expect((await wallet(c)).cents).toBe(800);
  });

  it('caps payouts per claim and per minute, and logs it', async () => {
    const c = await signedIn();
    const r = await send(c, Array.from({ length: 10 }, () => ({ t: 'earn', src: 'hack', c: 1e6 })));
    expect(r.data.results[0].c).toBe(PAYOUTS.hack.max);
    expect((await wallet(c)).cents).toBe(PAYOUTS.hack.burst);
    expect((await send(c, [{ t: 'earn', src: 'made-up', c: 5 }])).data.results[0].err).toBe('bad_source');
    const { accountId } = await env.DB.prepare('SELECT account_id AS accountId FROM saves ORDER BY updated_at DESC').first();
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM anomalies WHERE kind = 'econ' AND account_id = ?").bind(accountId).first('n')).toBeGreaterThan(0);
  });

  it('pays casino games only from what was staked there', async () => {
    const c = await signedIn();
    await send(c, [{ t: 'earn', src: 'cairn', c: 1000 }]);
    const r = await send(c, [{ t: 'earn', src: 'roulette', c: 5000 }, { t: 'spend', src: 'roulette', c: 100 }, { t: 'earn', src: 'roulette', c: 5000 }, { t: 'earn', src: 'roulette', c: 3600 }]);
    expect(r.data.results.map((x) => x.c)).toEqual([0, 100, 3600, 0]);
    expect((await wallet(c)).cents).toBe(1000 - 100 + 3600);
  });

  it('buys Bookstore items at the listed price, once, and never on credit', async () => {
    const c = await signedIn();
    const cap = BOOKSTORE.items.find((it) => it.id === 'cap');
    const r = await send(c, [{ t: 'buy', id: 'cap' }, { t: 'earn', src: 'bluechip', c: cap.price }, { t: 'buy', id: 'cap' }, { t: 'buy', id: 'cap' }, { t: 'spend', c: 1e6 }]);
    expect(r.data.results.map((x) => x.err ?? 'ok')).toEqual(['funds', 'ok', 'ok', 'owned', 'funds']);
    expect(await wallet(c)).toEqual({ cents: 0, owned: ['cap'] });
  });

  it('rejects malformed requests', async () => {
    const c = await signedIn();
    expect((await c.call('POST', '/api/econ', { body: { cid: 'a b', acts: [] } })).status).toBe(400);
    expect((await c.call('POST', '/api/econ', { body: { cid: 'a', acts: [{ t: 'earn' }] } })).status).toBe(400);
    expect((await client().call('POST', '/api/econ', { body: { cid: 'a', acts: [] } })).status).toBe(401);
  });
});

describe('PUT /api/save and the economy', () => {
  it('ignores a forged wallet, backpack or shops section once the account has an economy', async () => {
    const c = await signedIn();
    const r0 = await send(c, [{ t: 'earn', src: 'pong', c: 200 }]);
    const forged = {
      wallet: { v: 1, keys: { wallet: { cents: 9_999_999, owned: ['hoodie'] } } },
      backpack: { v: 1, keys: { backpack: { v: 1, next: 2, items: [{ k: 'catch', id: 'thunderbird', u: 1, at: 1 }] } } },
      shops: { v: 1, keys: { shops: { v: 1, sat: {} } } },
      held: { v: 1, keys: { held: { u: 1 } } },
    };
    const r = await c.call('PUT', '/api/save', { body: { v: 2, sections: forged }, headers: { 'If-Match': '"' + r0.data.version + '"' } });
    expect(r.status).toBe(200);
    expect(r.data.imported).toBeUndefined();
    expect(r.data.adjusted.wallet.keys.wallet).toEqual({ cents: 200, owned: [] });
    expect(await wallet(c)).toEqual({ cents: 200, owned: [] });
    expect(await bag(c)).toEqual([]);
    expect((await c.call('GET', '/api/save')).data.data.sections.held.keys.held).toEqual({ u: 1 });
  });

  it('never imports a device economy, even into a new account', async () => {
    const c = await signedIn();
    const sections = { wallet: { v: 1, keys: { wallet: { cents: 4321, owned: ['cap'] } } }, backpack: { v: 1, keys: { backpack: { v: 1, next: 2, items: [{ k: 'catch', id: 'herring', u: 1, at: 1 }] } } } };
    const r = await c.call('PUT', '/api/save', { body: { v: 2, sections }, headers: { 'If-Match': '0' } });
    expect(r.data.adjusted.wallet.keys.wallet).toEqual({ cents: 0, owned: [] });
    expect((await send(c, [{ t: 'earn', src: 'pong', c: 100 }])).data.sections.wallet.keys.wallet).toEqual({ cents: 100, owned: [] });
    expect(await bag(c)).toEqual([]);
  });

  it('charges the scooter fare from the server table', async () => {
    const c = await signedIn();
    const r = await send(c, [{ t: 'ride', kind: 'scooter' }, { t: 'earn', src: 'pong', c: 150 }, { t: 'ride', kind: 'scooter', c: 1 }, { t: 'ride', kind: 'bus' }]);
    expect(r.data.results.map((x) => x.err ?? x.c)).toEqual(['funds', 150, RIDES.scooter, 'bad_item']);
    expect((await wallet(c)).cents).toBe(150 - RIDES.scooter);
  });

  it('keeps progress saved before the economy moved to the server', async () => {
    const c = await signedIn();
    const { data } = await c.call('POST', '/api/session');
    const old = { v: 2, sections: { wallet: { v: 1, keys: { wallet: { cents: 123456, owned: ['cap'] } }, gain: { at: 1, left: 5 } }, backpack: { v: 1, keys: { backpack: { v: 1, next: 4, items: [{ k: 'catch', id: 'herring', kg: 0.2, u: 3, at: 1 }] } } } } };
    await env.DB.prepare('INSERT INTO saves (account_id, version, data, updated_at) VALUES (?, 5, ?, 1)').bind(data.account.id, JSON.stringify(old)).run();
    const r = await send(c, [{ t: 'sell', shop: 'fish', us: [3], h: 12 }]);
    expect(r.data.results[0].ok).toBe(true);
    expect(r.data.from).toBe(5);
    expect(r.data.sections.wallet.keys.wallet.cents).toBe(123456 + r.data.results[0].c);
    expect(r.data.sections.wallet.keys.wallet.owned).toEqual(['cap']);
  });
});
