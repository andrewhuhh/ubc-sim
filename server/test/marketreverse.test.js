import { env } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import { client } from './helpers.js';
import { LISTINGS, MARKET_REV } from '../../src/net/protocol.js';
import { price, marketFee, decorPrice } from '../../src/economy/prices.js';
import { ensureCode } from '../social.js';

const ORIGIN = 'https://ubcsim.test';
const OPEN = { MARKET_OPEN: '1' };
let seq = 0;
const nonce = () => 'n' + Date.now().toString(36) + '-' + seq++;
const now = () => Date.now();
const FISH = { k: 'catch', id: 'tyee', kg: 20 };
const SHINY = { k: 'catch', id: 'tyee', kg: 20, shiny: true };

async function save(id) {
  return JSON.parse(await env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(id).first('data'));
}
async function edit(id, fn) {
  const data = await save(id);
  fn(data.sections);
  await env.DB.prepare('UPDATE saves SET data = ?, version = version + 1 WHERE account_id = ?').bind(JSON.stringify(data), id).run();
}
const bag = async (id) => (await save(id)).sections.backpack.keys.backpack.items;
const cents = async (id) => (await save(id)).sections.wallet.keys.wallet.cents;
const decor = async (id) => (await save(id)).sections.home?.keys.home.decor || [];
const row = (id) => env.DB.prepare('SELECT * FROM market_listings WHERE id = ?').bind(id).first();
const lease = (pieces = []) => ({ unit: 'brock', since: now() - 1000, until: now() + 7 * 864e5, decor: pieces });

/** A signed-in, verified, day-old player with c cents and the given backpack items; role a staff role. */
async function player(name, { c = 0, items = [], role = null, home } = {}) {
  const p = client(ORIGIN, OPEN);
  p.id = (await p.call('POST', '/api/session')).data.account.id;
  await p.call('PUT', '/api/profile', { body: { name } });
  await p.call('POST', '/api/econ', { body: { cid: 'seed', acts: [{ n: 1, t: 'earn', src: 'bluechip', c: 100 }] } });
  await env.DB.prepare('UPDATE accounts SET email = ?, role = ?, created_at = created_at - ? WHERE id = ?').bind(p.id + '@test.ubc', role, LISTINGS.age + 1000, p.id).run();
  await ensureCode(env, p.id);
  p.code = await env.DB.prepare('SELECT code FROM accounts WHERE id = ?').bind(p.id).first('code');
  await edit(p.id, (sec) => {
    sec.wallet.keys.wallet.cents = c;
    const b = (sec.backpack ||= { v: 1, keys: {} }).keys.backpack ||= { items: [], next: 1 };
    b.items = items.map((it, i) => ({ ...it, u: i + 1, at: now() }));
    b.next = items.length + 1;
    if (home) sec.home = { v: 1, keys: { home } };
  });
  p.post = (body) => p.call('POST', '/api/market', { body });
  p.list = (u, c2, extra = {}) => p.post({ action: 'list', u, c: c2, nonce: nonce(), ...extra });
  p.buy = (r) => p.post({ action: 'buy', id: r.id, c: r.c, nonce: nonce() });
  p.reverse = (body) => p.call('POST', '/api/admin/market/reverse', { body });
  p.trades = async (q = '') => (await p.call('GET', '/api/admin/market/trades?q=' + encodeURIComponent(q))).data;
  p.notes = async () => (await p.call('GET', '/api/market/notes')).data.notes;
  return p;
}

/** seller lists item at c and buyer buys it: { s, b, sale }. */
async function sold(item = FISH, c = price(FISH) * 2, opts = {}) {
  const s = await player('Seller', { items: [item], c: opts.sellerC ?? 0, home: opts.sellerHome }), b = await player('Buyer', { c: opts.buyerC ?? c, home: opts.buyerHome });
  const l = (await s.list(1, c)).data.row;
  const got = await b.buy(l);
  expect(got.data.row.state).toBe('paid');
  return { s, b, sale: got.data.row };
}

describe('market reverse', () => {
  it('puts the item back with the seller, refunds the buyer, claws back the proceeds and leaves both a note once', async () => {
    const c = price(FISH) * 2, { s, b, sale } = await sold(FISH, c, { sellerC: 500 });
    const mod = await player('Mod', { role: 'mod' });
    expect(await cents(s.id)).toBe(500 + c - marketFee(c));
    const r = await mod.reverse({ id: sale.id, why: 'scam' });
    expect(r.status).toBe(200);
    expect(r.data.reversal).toMatchObject({ why: 'scam', mode: 'full', rule: 'refund', item: 'back', refund: c, clawed: c - marketFee(c), short: 0 });
    expect(await cents(b.id)).toBe(c);
    expect(await cents(s.id)).toBe(500);
    expect(await bag(b.id)).toEqual([]);
    expect((await bag(s.id)).map((e) => e.id)).toEqual(['tyee']);
    expect(await row(sale.id)).toMatchObject({ state: 'reversed', why: 'reversed' });
    const a = await env.DB.prepare("SELECT action, target, counted, detail FROM staff_actions WHERE actor = ? AND action = 'market_reverse'").bind(mod.id).first();
    expect(a).toMatchObject({ target: s.id, counted: 1 });
    expect(JSON.parse(a.detail)).toMatchObject({ id: sale.id, why: 'scam', rule: 'refund', moved: 'back', buyer: { name: 'Buyer' } });
    expect(a.detail).not.toMatch(/ip|@test/);
    const sn = await s.notes(), bn = await b.notes();
    expect(sn).toHaveLength(1);
    expect(sn[0].text).toMatch(/^A moderator reversed your sale of Tyee salmon|^A moderator reversed your sale of/);
    expect(sn[0].text).toContain('Scam');
    expect(bn[0].text).toContain('refunded');
    expect(bn[0].text).not.toContain('Mod');
    expect(await s.notes()).toEqual([]);
  });

  it('a double reverse moves nothing more and answers the first reversal', async () => {
    const c = price(FISH) * 2, { s, b, sale } = await sold(FISH, c, { sellerC: 0 });
    const mod = await player('Mod', { role: 'mod' }), other = await player('Mod2', { role: 'mod' });
    const [x, y] = await Promise.all([mod.reverse({ id: sale.id, why: 'mistake' }), other.reverse({ id: sale.id, why: 'mistake' })]);
    expect([x.status, y.status].sort()).toEqual([200, 409]);
    expect((x.status === 409 ? x : y).data).toMatchObject({ error: 'reversed', reversal: { why: 'mistake' } });
    expect((await mod.reverse({ id: sale.id, why: 'scam' })).data.error).toBe('reversed');
    expect(await cents(b.id)).toBe(c);
    expect(await cents(s.id)).toBe(0);
    expect((await bag(s.id)).length).toBe(1);
    expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM market_reversals WHERE listing_id = ?').bind(sale.id).first('n'))).toBe(1);
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM staff_actions WHERE action = 'market_reverse' AND json_extract(detail, '$.id') = ?").bind(sale.id).first('n'))).toBe(1);
  });

  it('takes the item out of the buyer relist, and a buy racing the reversal resolves to exactly one of them', async () => {
    const c = price(FISH) * 2;
    const run = async (race) => {
      const { s, b, sale } = await sold(FISH, c);
      const relist = (await b.list((await bag(b.id))[0].u, c)).data.row;
      expect(relist.state).toBe('open');
      const third = await player('Third', { c });
      const mod = await player('Mod', { role: 'mod' });
      const [rev, buy] = race ? await Promise.all([mod.reverse({ id: sale.id, why: 'scam' }), third.buy(relist)]) : [await mod.reverse({ id: sale.id, why: 'scam' }), await third.buy(relist)];
      const items = (await bag(s.id)).length + (await bag(b.id)).length + (await bag(third.id)).length + ((await row(relist.id)).state === 'open' ? 1 : 0);
      expect(items).toBe(1);
      if (rev.status === 200) {
        expect(rev.data.reversal.item).toBe('back');
        expect(buy.data.error).toBe('gone');
        expect(await row(relist.id)).toMatchObject({ state: 'reversed', why: 'staff' });
        expect((await bag(s.id)).length).toBe(1);
        expect(await cents(third.id)).toBe(c);
      } else {
        expect(rev.data.error).toBe('item_gone');
        expect(buy.data.row.state).toBe('paid');
        expect((await bag(third.id)).length).toBe(1);
      }
      return rev.status;
    };
    expect(await run(false)).toBe(200);
    expect([200, 409]).toContain(await run(true));
  });

  it('refuses a full reversal when the item is gone, and premium only moves back the price above the floor', async () => {
    const c = price(FISH) * 3, { s, b, sale } = await sold(FISH, c);
    await edit(b.id, (sec) => { sec.backpack.keys.backpack.items = []; sec.wallet.keys.wallet.cents += price(FISH); });
    const mod = await player('Mod', { role: 'mod' });
    expect((await mod.reverse({ id: sale.id, why: 'scam' })).data.error).toBe('item_gone');
    const r = await mod.reverse({ id: sale.id, why: 'scam', premium: true });
    expect(r.data.reversal).toMatchObject({ mode: 'premium', item: 'kept', refund: c - price(FISH), clawed: c - price(FISH) });
    expect(await cents(b.id)).toBe(price(FISH) + c - price(FISH));
    expect(await cents(s.id)).toBe(c - marketFee(c) - (c - price(FISH)));
  });

  it('when the seller is short: scam refunds the buyer in full and logs the debt; dupe refunds only what was recovered and destroys the item', async () => {
    const c = price(FISH) * 2, fee = marketFee(c);
    const a = await sold(FISH, c);
    await edit(a.s.id, (sec) => { sec.wallet.keys.wallet.cents = 1000; });
    const mod = await player('Mod', { role: 'mod' });
    const r1 = (await mod.reverse({ id: a.sale.id, why: 'scam' })).data.reversal;
    expect(r1).toMatchObject({ rule: 'refund', refund: c, clawed: 1000, short: c - fee - 1000 });
    expect(await cents(a.s.id)).toBe(0);
    expect(await cents(a.b.id)).toBe(c);
    const debt = await env.DB.prepare("SELECT detail FROM anomalies WHERE account_id = ? AND kind = 'market_debt'").bind(a.s.id).first('detail');
    expect(JSON.parse(debt)).toMatchObject({ id: a.sale.id, short: c - fee - 1000 });

    const d = await sold(FISH, c);
    await edit(d.s.id, (sec) => { sec.wallet.keys.wallet.cents = 1000; });
    const r2 = (await mod.reverse({ id: d.sale.id, why: 'dupe' })).data.reversal;
    expect(r2).toMatchObject({ rule: 'recovered', item: 'destroyed', clawed: 1000, refund: c - (c - fee - 1000) });
    expect(await bag(d.s.id)).toEqual([]);
    expect(await bag(d.b.id)).toEqual([]);
    expect(await cents(d.s.id)).toBe(0);
  });

  it('alt burns the money: the seller pays back, the buyer gets nothing, the item goes back to the seller', async () => {
    const c = price(FISH) * 2, { s, b, sale } = await sold(FISH, c);
    const mod = await player('Mod', { role: 'mod' });
    const r = (await mod.reverse({ id: sale.id, why: 'alt' })).data.reversal;
    expect(r).toMatchObject({ rule: 'burn', refund: 0, clawed: c - marketFee(c), item: 'back' });
    expect(await cents(b.id)).toBe(0);
    expect(await cents(s.id)).toBe(0);
    expect((await bag(s.id)).length).toBe(1);
    expect((await b.notes())[0].text).toContain('No refund');
  });

  it('a device link between buyer and seller turns a short scam refund into recovered only', async () => {
    const c = price(FISH) * 2, fee = marketFee(c), { s, b, sale } = await sold(FISH, c);
    await edit(s.id, (sec) => { sec.wallet.keys.wallet.cents = 0; });
    await env.DB.prepare('UPDATE sessions SET device = ? WHERE account_id IN (?, ?)').bind('dev-' + s.id.slice(0, 8), s.id, b.id).run();
    const mod = await player('Mod', { role: 'mod' });
    const r = (await mod.reverse({ id: sale.id, why: 'scam' })).data.reversal;
    expect(r).toMatchObject({ rule: 'recovered', clawed: 0, short: c - fee, refund: fee });
  });

  it('takes a placed decor piece down, and waits for the seller to have a lease before it goes back', async () => {
    const c = decorPrice('arcade');
    const s = await player('Decorator', { home: lease([{ id: 'arcade' }]) }), b = await player('Collector', { c, home: lease() });
    const l = (await s.list(undefined, c, { decor: 0 })).data.row;
    expect((await b.buy(l)).data.row.state).toBe('paid');
    await edit(b.id, (sec) => { sec.home.keys.home.decor[0] = { id: 'arcade', s: 1, x: 0.5, z: 0.5, r: 0 }; });
    await edit(s.id, (sec) => { sec.home.keys.home.until = now() - 1000; });
    const mod = await player('Mod', { role: 'mod' });
    const r = (await mod.reverse({ id: l.id, why: 'mistake' })).data.reversal;
    expect(r.item).toBe('waiting');
    expect(await decor(b.id)).toEqual([]);
    expect(await row(l.id)).toMatchObject({ state: 'returning', why: 'reversed' });
    await edit(s.id, (sec) => { sec.home.keys.home.until = now() + 864e5; });
    await s.call('GET', '/api/market');
    expect(await row(l.id)).toMatchObject({ state: 'returned' });
    expect((await decor(s.id)).map((e) => e.id)).toEqual(['arcade']);
  });

  it('refuses helpers, your own trades, device-linked trades, a mod over the admin line and past the hourly cap', async () => {
    const c = price(FISH) * 2, { s, b, sale } = await sold(FISH, c);
    const helper = await player('Helper', { role: 'helper' });
    expect((await helper.trades(b.code)).trades.map((t) => t.id)).toContain(sale.id);
    expect((await helper.reverse({ id: sale.id, why: 'scam' })).status).toBe(403);
    expect((await b.call('GET', '/api/admin/market/trades')).status).toBe(403);
    await env.DB.prepare("UPDATE accounts SET role = 'mod' WHERE id = ?").bind(b.id).run();
    expect((await b.reverse({ id: sale.id, why: 'scam' })).data.error).toBe('self');
    await env.DB.prepare('UPDATE accounts SET role = NULL WHERE id = ?').bind(b.id).run();
    const mod = await player('Linked', { role: 'mod' });
    await env.DB.prepare('UPDATE sessions SET device = ? WHERE account_id IN (?, ?)').bind('dev-' + mod.id.slice(0, 8), mod.id, s.id).run();
    expect((await mod.reverse({ id: sale.id, why: 'scam' })).data.error).toBe('linked');
    expect((await mod.reverse({ id: sale.id, why: 'other' })).data.error).toBe('note');
    expect((await mod.reverse({ id: sale.id, why: 'nope' })).data.error).toBe('bad_reason');

    const big = await sold(SHINY, MARKET_REV.adminOver + 2000, { buyerC: MARKET_REV.adminOver + 2000 });
    const mod2 = await player('Mod', { role: 'mod' }), admin = await player('Admin', { role: 'admin' });
    expect((await mod2.reverse({ id: big.sale.id, why: 'scam' })).data.error).toBe('admin');
    expect((await admin.reverse({ id: big.sale.id, why: 'scam' })).status).toBe(200);

    for (let i = 0; i < MARKET_REV.hour.mod; i++) {
      await env.DB.prepare("INSERT INTO market_reversals (listing_id, seller_id, buyer_id, actor, role, why, mode, rule, item, refund, clawed, short, seller_note, buyer_note, at) VALUES (?, 'x', 'y', ?, 'mod', 'scam', 'full', 'refund', 'back', 0, 0, 0, '', '', ?)")
        .bind('cap' + i + mod2.id.slice(0, 8), mod2.id, now()).run();
    }
    expect((await mod2.reverse({ id: sale.id, why: 'scam' })).data.error).toBe('cap');
  });

  it('finds trades by listing id and player, with both sides, whether the buyer still holds it and any reversal', async () => {
    const c = price(FISH) * 2, { s, b, sale } = await sold(FISH, c);
    const mod = await player('Marta', { role: 'mod' });
    const [t] = (await mod.trades(sale.id)).trades;
    expect(t).toMatchObject({ id: sale.id, c, ref: price(FISH), seller: { name: 'Seller', code: s.code }, buyer: { name: 'Buyer', code: b.code }, holds: 'held', reversal: null });
    expect(t.seller.id).toBeUndefined();
    await mod.reverse({ id: sale.id, why: 'mistake' });
    const [u] = (await mod.trades(s.code)).trades;
    expect(u).toMatchObject({ id: sale.id, holds: null, reversal: { why: 'mistake', item: 'back', by: 'Marta' } });
  });
});
