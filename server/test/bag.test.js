import { describe, it, expect } from 'vitest';
import { env } from 'cloudflare:test';
import { client } from './helpers.js';
import { apply, fresh, cleanState } from '../../src/economy/actions.js';
import { BAG, BAG_UPS, bagCap, bagPrice } from '../../src/economy/prices.js';
import { cleanSave, BACKPACK_MAX_ITEMS } from '../../src/net/protocol.js';
import { stored, economyOf, putEconomy, writeSave } from '../save.js';

const signedIn = async () => {
  const c = client();
  const r = await c.call('POST', '/api/session');
  c.id = r.data.account.id;
  return c;
};
let seq = 0;
const send = (c, acts) => c.call('POST', '/api/econ', { body: { cid: 'dev1', acts: acts.map((a) => ({ n: ++seq, ...a })) } });
const owned = async (c) => (await c.call('GET', '/api/save')).data.data.sections;
/** Writes the account's economy straight to the save, as the server keeps it. */
const seed = async (c, change) => {
  const row = await env.DB.prepare('SELECT version, data FROM saves WHERE account_id = ?').bind(c.id).first();
  const data = row ? stored(row) : { v: 2, sections: {} };
  const s = economyOf(data);
  change(s);
  putEconomy(data, s);
  expect(await writeSave(env, c.id, row?.version ?? 0, data, Date.now())).toBeTruthy();
};
const garlic = (n, from = 1) => Array.from({ length: n }, (_, i) => ({ k: 'produce', id: 'garlic', u: from + i, at: 0 }));
const rich = (up = 0, cents = 1e8) => {
  const s = fresh();
  s.wallet.cents = cents;
  if (up) s.backpack.up = up;
  return s;
};

describe('backpack upgrades', () => {
  it('prices each upgrade $50 more than the last, from $50, up to 2,000 slots', () => {
    expect(BAG_UPS).toBe(30);
    expect([0, 1, 2, 29].map(bagPrice)).toEqual([5000, 10000, 15000, 150000]);
    expect(bagPrice(30)).toBe(null);
    expect(Array.from({ length: BAG_UPS }, (_, i) => bagPrice(i)).reduce((a, b) => a + b, 0)).toBe(2_325_000);
    expect(bagCap({})).toBe(500);
    expect(bagCap({ up: 1 })).toBe(550);
    expect(bagCap({ up: BAG_UPS })).toBe(2000);
    expect(bagCap({ up: 99 })).toBe(2000);
  });

  it('sells upgrades only at the Bookstore, never on credit, and stops at the cap', () => {
    const s = rich();
    expect(apply(s, { t: 'bagbuy', shop: 'fish' }, { now: 0 }).err).toBe('bad_shop');
    let spent = 0;
    for (let i = 0; i < BAG_UPS; i++) {
      const r = apply(s, { t: 'bagbuy', shop: BAG.shop }, { now: 0 });
      expect(r).toEqual({ ok: true, c: bagPrice(i), cap: BAG.base + BAG.step * (i + 1) });
      spent += r.c;
    }
    expect(apply(s, { t: 'bagbuy', shop: BAG.shop }, { now: 0 }).err).toBe('max');
    expect(s.wallet.cents).toBe(1e8 - spent);
    expect(bagCap(s.backpack)).toBe(BAG.max);
    const poor = rich(3, bagPrice(3) - 1);
    expect(apply(poor, { t: 'bagbuy', shop: BAG.shop }, { now: 0 }).err).toBe('funds');
    expect(poor.backpack.up).toBe(3);
  });

  it('lets every full check use the room bought', () => {
    const s = rich(1);
    s.backpack.items = garlic(BAG.base);
    s.backpack.next = BAG.base + 1;
    expect(apply(s, { t: 'stash', it: { k: 'produce', id: 'garlic' } }, { now: 0 }).ok).toBe(true);
    expect(apply(s, { t: 'cast', zone: 'tower', d: 4 }, { now: 0 }).ok).toBe(true);
    s.backpack.items = garlic(bagCap(s.backpack));
    expect(apply(s, { t: 'stash', it: { k: 'produce', id: 'garlic' } }, { now: 0 }).err).toBe('full');
    expect(apply(s, { t: 'cast', zone: 'tower', d: 4 }, { now: 0 }).err).toBe('full');
  });

  it('buys an upgrade through the API and keeps it in the save', async () => {
    const c = await signedIn();
    expect((await send(c, [{ t: 'bagbuy', shop: BAG.shop }])).data.results[0].err).toBe('funds');
    await seed(c, (s) => { s.wallet.cents = 20000; s.backpack.items = garlic(BAG.base); s.backpack.next = BAG.base + 1; });
    expect((await send(c, [{ t: 'stash', it: { k: 'produce', id: 'garlic' } }])).data.results[0].err).toBe('full');
    const r = await send(c, [{ t: 'bagbuy', shop: BAG.shop }, { t: 'bagbuy', shop: BAG.shop }, { t: 'bagbuy', shop: BAG.shop }]);
    expect(r.data.results.map((x) => x.ok ? x.c : x.err)).toEqual([5000, 10000, 'funds']);
    const sec = await owned(c);
    expect(sec.wallet.keys.wallet.cents).toBe(5000);
    expect(sec.backpack.keys.backpack.up).toBe(2);
    expect((await send(c, [{ t: 'stash', it: { k: 'produce', id: 'garlic' } }])).data.results[0].ok).toBe(true);
  });

  it('reads saves from before upgrades as a 500-slot backpack, and keeps a bigger one whole', () => {
    const old = { wallet: { cents: 100, owned: [] }, backpack: { v: 1, next: 601, items: garlic(600) } };
    const s = cleanState(old);
    expect(s.backpack.up).toBe(undefined);
    expect(bagCap(s.backpack)).toBe(500);
    expect(s.backpack.items.length).toBe(500);
    const big = cleanState({ ...old, backpack: { ...old.backpack, up: 2 } });
    expect(big.backpack.items.length).toBe(600);
    expect(cleanState({ backpack: { items: [], up: 999 } }).backpack.up).toBe(BAG_UPS);
    expect(cleanState({ backpack: { items: [], up: -3 } }).backpack.up).toBe(undefined);
    const full = { v: 2, sections: { backpack: { v: 1, keys: { backpack: { v: 1, next: 2001, up: 30, items: garlic(2000) } } } } };
    expect(BACKPACK_MAX_ITEMS).toBe(BAG.max);
    const kept = cleanSave(full).data.sections.backpack?.keys.backpack;
    expect(kept?.up).toBe(30);
    expect(kept.items.length).toBe(2000);
  });
});
