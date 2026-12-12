import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { env } from 'cloudflare:test';
import { client, established } from './helpers.js';
import { PIECE, CATALOG } from '../../src/player/cosmeticdata.js';
import { apply, fresh, cleanState } from '../../src/economy/actions.js';
import { catalogue, todayDrop, dropDay, onSale, DROP } from '../../src/economy/shopdrop.js';
import { pieceShopPrice, SHOP_BAND } from '../../src/economy/prices.js';

const T0 = Date.UTC(2026, 11, 12, 18);
const COMMON = 'tidewater.windbreaker.solid.kelp';
const RARES = CATALOG.filter((p) => p.band === 2 && !p.chroma).slice(0, 12).map((p) => p.id);
const WAYS = [['Navy', '#002145', '#f2a900'], ['Gold', '#f2a900', '#002145']];
const saved = {};
// The rules run against stand-in stock only: the shipped stock (Campus) is held for this file and restored after.

const STOCK = CATALOG.filter((p) => p.src === 'shop').map((p) => p.id);

beforeAll(() => {
  for (const id of STOCK) PIECE[id].src = 'held';
  for (const id of [COMMON, ...RARES]) saved[id] = { ...PIECE[id] };
  Object.assign(PIECE[COMMON], { src: 'shop', ways: WAYS });
  for (const id of RARES) PIECE[id].src = 'shop';
});
afterAll(() => {
  for (const [id, p] of Object.entries(saved)) {
    for (const k of Object.keys(PIECE[id])) delete PIECE[id][k];
    Object.assign(PIECE[id], p);
  }
  for (const id of STOCK) PIECE[id].src = 'shop';
});

const state = (cents = 10000, pieces = []) => {
  const s = cleanState({ ...fresh(), closet: { v: 2, pieces } });
  s.wallet.cents = cents;
  return s;
};
let seed = 1;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const ctx = { now: T0, server: true, shop: true, rand };

describe('shop drop', () => {
  it('changes once a day at DROP.hour UTC and is the same for every call', () => {
    const d = dropDay(T0);
    expect(new Date(d.ends).getUTCHours()).toBe(DROP.hour);
    expect(dropDay(d.ends - 1).n).toBe(d.n);
    expect(dropDay(d.ends).n).toBe(d.n + 1);
    expect(todayDrop(T0)).toEqual(todayDrop(T0 + 3600e3));
    expect(todayDrop(T0).ids.length).toBe(DROP.n);
    expect(todayDrop(T0).ids).not.toEqual(todayDrop(T0 + DROP.day).ids);
  });

  it('sells Commons and Uncommons from the Catalogue and Rares only in their drop', () => {
    expect(catalogue().map((p) => p.id)).toEqual([COMMON]);
    expect(onSale(COMMON, T0)).toBe(true);
    const ids = todayDrop(T0).ids, out = RARES.find((id) => !ids.includes(id));
    expect(onSale(ids[0], T0)).toBe(true);
    expect(onSale(out, T0)).toBe(false);
    expect(onSale('tidewater.windbreaker.solid.harbour', T0)).toBe(false);
  });
});

describe('piecebuy', () => {
  it('buys a piece into the closet at its Shop price, in the colourway asked for', () => {
    const s = state();
    const r = apply(s, { t: 'piecebuy', id: COMMON, c: 1 }, ctx);
    expect(r).toMatchObject({ ok: true, c: SHOP_BAND[0] * 100 });
    expect(s.wallet.cents).toBe(10000 - pieceShopPrice(PIECE[COMMON]));
    expect(s.closet.pieces).toEqual([expect.objectContaining({ id: COMMON, c: 1, at: T0 })]);
    expect(apply(s, { t: 'piecebuy', id: COMMON, c: 1 }, ctx)).toEqual({ ok: false, err: 'owned' });
    expect(apply(s, { t: 'piecebuy', id: COMMON, c: 0 }, ctx).ok).toBe(true);
  });

  it('refuses off sale, a bad colourway, short funds, the client and a closed Shop', () => {
    const out = RARES.find((id) => !todayDrop(T0).ids.includes(id));
    expect(apply(state(), { t: 'piecebuy', id: out }, ctx)).toEqual({ ok: false, err: 'bad_item' });
    expect(apply(state(), { t: 'piecebuy', id: COMMON, c: 7 }, ctx)).toEqual({ ok: false, err: 'bad_item' });
    expect(apply(state(100), { t: 'piecebuy', id: COMMON, c: 0 }, ctx)).toEqual({ ok: false, err: 'funds' });
    expect(apply(state(), { t: 'piecebuy', id: COMMON, c: 0 }, { ...ctx, server: false })).toEqual({ ok: false, err: 'server_only' });
    expect(apply(state(), { t: 'piecebuy', id: COMMON, c: 0 }, { ...ctx, shop: false })).toEqual({ ok: false, err: 'closed' });
  });

  it('is refused by the Worker while the Shop is off, and runs with SHOP_OPEN', async () => {
    const c = client('https://ubcsim.test', { SHOP_OPEN: '0' });
    c.id = (await c.call('POST', '/api/session')).data.account.id;
    await established(c.id);
    const res = await c.call('POST', '/api/econ', { body: { cid: 'shopcid1', acts: [{ n: 1, t: 'piecebuy', id: COMMON, c: 0 }] } });
    expect(res.data.results[0]).toMatchObject({ ok: false, err: 'closed' });
    const open = client('https://ubcsim.test', { SHOP_OPEN: '1' });
    open.id = (await open.call('POST', '/api/session')).data.account.id;
    const r = await open.call('POST', '/api/econ', { body: { cid: 'shopcid2', acts: [{ n: 1, t: 'piecebuy', id: COMMON, c: 0 }] } });
    expect(r.data.results[0]).toMatchObject({ ok: false, err: 'funds' });
  });
});

describe('outfitbuy', () => {
  const GAMEDAY = ['campus.wordmark-hoodie', 'campus.sweatpants', 'campus.ball-cap', 'campus.knit-scarf'];
  const before = {};
  beforeAll(() => {
    for (const id of GAMEDAY) {
      before[id] = PIECE[id].src;
      PIECE[id].src = 'shop';
    }
  });
  afterAll(() => {
    for (const id of GAMEDAY) PIECE[id].src = before[id];
  });

  it('buys the pieces not owned in their colourway at the outfit share, and refuses once all are owned', async () => {
    const { BUNDLE, OUTFIT_SHARE } = await import('../../src/economy/bundledata.js');
    const b = BUNDLE.gameday, s = state(10000, [{ u: 'abcdefg1', id: 'campus.ball-cap', c: 0, s: 0, at: 0 }]);
    const full = b.pieces.filter(([id]) => id !== 'campus.ball-cap').reduce((n, [id]) => n + pieceShopPrice(PIECE[id]), 0);
    const r = apply(s, { t: 'outfitbuy', id: 'gameday' }, ctx);
    expect(r).toMatchObject({ ok: true, c: Math.round(full * OUTFIT_SHARE) });
    expect(r.out.pieces.map((x) => [x.id, x.c])).toEqual([['campus.wordmark-hoodie', 0], ['campus.sweatpants', 1], ['campus.knit-scarf', 0]]);
    expect(s.closet.pieces.length).toBe(4);
    expect(apply(s, { t: 'outfitbuy', id: 'gameday' }, ctx)).toEqual({ ok: false, err: 'owned' });
  });

  it('refuses an outfit off sale, short funds, the client and a closed Shop', () => {
    expect(apply(state(), { t: 'outfitbuy', id: 'rowing' }, ctx)).toEqual({ ok: false, err: 'bad_item' });
    expect(apply(state(100), { t: 'outfitbuy', id: 'gameday' }, ctx)).toEqual({ ok: false, err: 'funds' });
    expect(apply(state(), { t: 'outfitbuy', id: 'gameday' }, { ...ctx, server: false })).toEqual({ ok: false, err: 'server_only' });
    expect(apply(state(), { t: 'outfitbuy', id: 'gameday' }, { ...ctx, shop: false })).toEqual({ ok: false, err: 'closed' });
  });
});

describe('boxbuy from the phone', () => {
  it('buys a box from anywhere while the Shop is open, on the intro meter like a stall buy', () => {
    const s = state(5000);
    const r = apply(s, { t: 'boxbuy', shop: 'phone', id: 'tidewater', u: 0 }, ctx);
    expect(r).toMatchObject({ ok: true, c: 1499, item: { k: 'box', id: 'tidewater' } });
    expect(s.closet.intro.style).toBe(1);
    expect(s.wallet.cents).toBe(5000 - 1499);
  });

  it('is refused while the Shop is closed; a stall still checks its own boxes', () => {
    expect(apply(state(), { t: 'boxbuy', shop: 'phone', id: 'tidewater', u: 0 }, { ...ctx, shop: false })).toEqual({ ok: false, err: 'closed' });
    expect(apply(state(), { t: 'boxbuy', shop: 'farm', id: 'tidewater', u: 0 }, ctx)).toEqual({ ok: false, err: 'bad_shop' });
    expect(apply(state(), { t: 'boxbuy', shop: 'fish', id: 'tidewater', u: 0 }, { ...ctx, shop: false })).toMatchObject({ ok: true });
  });
});
