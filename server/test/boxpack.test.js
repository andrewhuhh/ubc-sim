// Buying ten boxes at once from the phone Shop (AGA-571) on the real Worker routes: charged once at the per-box prices
// (the intro price for those left on the tier's meter), ten unopened boxes in the backpack, or nothing at all.
import { env } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import { client, levelUp } from './helpers.js';
import { BOX, INTRO } from '../../src/player/cosmeticdata.js';
import { apply, fresh, cleanState } from '../../src/economy/actions.js';
import { boxPrice, boxesPrice, BOX_PACK, bagCap } from '../../src/economy/prices.js';

const RESERVE = BOX['kitchen-reserve'];

async function save(id) {
  return JSON.parse(await env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(id).first('data'));
}
async function edit(id, fn) {
  const data = await save(id);
  fn(data.sections);
  await env.DB.prepare('UPDATE saves SET data = ?, version = version + 1 WHERE account_id = ?').bind(JSON.stringify(data), id).run();
}
const sec = async (id) => (await save(id)).sections;
const boxes = (s) => s.backpack.keys.backpack.items.filter((x) => x.k === 'box');
const snap = async (id) => {
  const s = await sec(id);
  return { cents: s.wallet.keys.wallet.cents, items: s.backpack.keys.backpack.items.length, intro: s.closet?.keys.closet.intro ?? null };
};

let who = 0;
async function player(cents, setup) {
  const p = client(), name = 'Pack' + who++;
  p.id = (await p.call('POST', '/api/session')).data.account.id;
  await levelUp(p.id);
  await p.call('PUT', '/api/profile', { body: { name } });
  await p.call('POST', '/api/econ', { body: { cid: 'seed' + name, acts: [{ n: 1, t: 'earn', src: 'bluechip', c: 100 }] } });
  await edit(p.id, (s) => {
    s.wallet.keys.wallet.cents = cents;
    setup?.(s);
  });
  let n = 1;
  p.act = async (a) => (await p.call('POST', '/api/econ', { body: { cid: 'pack' + name, acts: [{ n: n++, ...a }] } })).data.results[0];
  return p;
}
const intro = (k) => (s) => { s.closet.keys.closet.intro = { reserve: k }; };

describe('Buy 10 boxes', () => {
  it('charges once for ten unopened boxes at the list price, which stay through a reload and open as before', async () => {
    const a = await player(100000, intro(INTRO));
    const before = await snap(a.id);
    const r = await a.act({ t: 'boxbuy', shop: 'phone', id: RESERVE.id, qty: BOX_PACK });
    expect(r).toMatchObject({ ok: true, c: 10 * RESERVE.price });
    expect(r.c).toBe(79990);
    expect(r.boxes).toHaveLength(10);
    expect(new Set(r.boxes.map((x) => x.u)).size).toBe(10);
    expect(r.boxes.every((x) => x.k === 'box' && x.id === RESERVE.id)).toBe(true);
    const after = await snap(a.id);
    expect(after.cents).toBe(before.cents - 79990);
    expect(after.items).toBe(before.items + 10);
    const reload = (await a.call('POST', '/api/session')).status;
    expect(reload).toBe(200);
    const kept = boxes(await sec(a.id));
    expect(kept.map((x) => x.u).sort()).toEqual(r.boxes.map((x) => x.u).sort());
    const opened = await a.act({ t: 'open', u: r.boxes[0].u });
    expect(opened).toMatchObject({ ok: true, out: { box: RESERVE.id, piece: { id: expect.stringMatching(/^kitchen\./) } } });
    expect(boxes(await sec(a.id))).toHaveLength(9);
    console.log('boxpack trace', JSON.stringify({ box: RESERVE.id, paid: r.c, uids: r.boxes.map((x) => x.u), opened: opened.out.piece.id, left: 9 }));
  });

  it('prices the ones left on the intro meter at the intro price and the rest at list, and fills the meter', async () => {
    const a = await player(100000, intro(INTRO - 3));
    const want = 3 * RESERVE.intro + 7 * RESERVE.price;
    const r = await a.act({ t: 'boxbuy', shop: 'phone', id: RESERVE.id, qty: 10 });
    expect(r).toMatchObject({ ok: true, c: want });
    expect(want).toBe(3 * 2499 + 7 * 7999);
    expect((await snap(a.id)).intro.reserve).toBe(INTRO);
    const fresh10 = await player(100000);
    const all = await fresh10.act({ t: 'boxbuy', shop: 'phone', id: RESERVE.id, qty: 10 });
    expect(all.c).toBe(10 * RESERVE.intro);
    expect((await snap(fresh10.id)).intro.reserve).toBe(10);
  });

  it('buys nothing without the money for all ten', async () => {
    const a = await player(79989, intro(INTRO));
    const before = await snap(a.id);
    expect((await a.act({ t: 'boxbuy', shop: 'phone', id: RESERVE.id, qty: 10 })).err).toBe('funds');
    expect(await snap(a.id)).toEqual(before);
  });

  it('buys nothing without backpack room for all ten', async () => {
    const a = await player(100000, (s) => {
      intro(INTRO)(s);
      const bag = s.backpack.keys.backpack, free = bagCap(bag) - bag.items.length;
      for (let i = 0; i < free - 9; i++) bag.items.push({ k: 'box', id: 'tidewater', u: bag.next + i, at: 1 });
      bag.next += free - 9;
    });
    const before = await snap(a.id);
    expect((await a.act({ t: 'boxbuy', shop: 'phone', id: RESERVE.id, qty: 10 })).err).toBe('full');
    expect(await snap(a.id)).toEqual(before);
    expect((await a.act({ t: 'boxbuy', shop: 'phone', id: RESERVE.id })).ok).toBe(true);
  });

  it('takes only 1 or 10', async () => {
    const a = await player(1000000, intro(INTRO));
    const before = await snap(a.id);
    for (const qty of [0, 2, 9, 11, 100, -10, 10.5, '10', null]) {
      const r = await a.act({ t: 'boxbuy', shop: 'phone', id: RESERVE.id, qty });
      expect([qty, r.err]).toEqual([qty, qty === null ? undefined : 'bad_qty']);
      if (qty === null) expect(r.ok).toBe(true);
    }
    expect((await snap(a.id)).items).toBe(before.items + 1);
  });

  it('leaves the single buy as it was', async () => {
    const a = await player(100000, intro(INTRO));
    const one = await a.act({ t: 'boxbuy', shop: 'phone', id: RESERVE.id });
    expect(one).toMatchObject({ ok: true, c: boxPrice(RESERVE, { intro: { reserve: INTRO } }), item: { k: 'box', id: RESERVE.id } });
    expect(one.boxes).toBeUndefined();
    const two = await a.act({ t: 'boxbuy', shop: 'phone', id: RESERVE.id, qty: 1 });
    expect(two).toMatchObject({ ok: true, c: 7999, item: { k: 'box', id: RESERVE.id } });
  });

  it('is decided by the server only: a device never predicts ten', () => {
    const s = cleanState(fresh());
    s.wallet.cents = 100000;
    expect(apply(s, { t: 'boxbuy', shop: 'phone', id: RESERVE.id, qty: 10 }, { now: 1, server: false, shop: true, rand: Math.random })).toEqual({ ok: false, err: 'server_only' });
    expect(boxesPrice(RESERVE, null, 10)).toBe(24990);
  });
});
