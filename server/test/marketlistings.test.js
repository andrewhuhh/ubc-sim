import { env } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import worker from '../index.js';
import { client } from './helpers.js';
import { SESSION_COOKIE, PRESENCE } from '../../src/net/protocol.js';
import { LISTINGS, XFER } from '../../src/net/protocol.js';
import { price, marketFee, decorPrice, BAG } from '../../src/economy/prices.js';
import { worthOf } from '../save.js';
import { tickMarket } from '../market.js';
import { MARKET_OPEN } from '../../src/core/flags.js';

const ORIGIN = 'https://ubcsim.test';
const OPEN = { MARKET_OPEN: '1' };
let seq = 0;
const nonce = () => 'n' + Date.now().toString(36) + '-' + seq++;
const now = () => Date.now();
const FISH = { k: 'catch', id: 'tyee', kg: 20, shiny: true };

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

/** A signed-in player with a verified, day-old account, `c` cents and the given backpack items (uids 1, 2, ...). */
async function player(name, c = 0, items = [], opts = {}) {
  const p = client(ORIGIN, opts.closed ? {} : OPEN);
  p.id = (await p.call('POST', '/api/session')).data.account.id;
  await p.call('PUT', '/api/profile', { body: { name } });
  await p.call('POST', '/api/econ', { body: { cid: 'seed', acts: [{ n: 1, t: 'earn', src: 'bluechip', c: 100 }] } });
  if (opts.email !== false) await env.DB.prepare('UPDATE accounts SET email = ? WHERE id = ?').bind(p.id + '@test.ubc', p.id).run();
  if (opts.fresh !== true) await env.DB.prepare('UPDATE accounts SET created_at = created_at - ? WHERE id = ?').bind(LISTINGS.age + 1000, p.id).run();
  await edit(p.id, (sec) => {
    sec.wallet.keys.wallet.cents = c;
    const b = (sec.backpack ||= { v: 1, keys: {} }).keys.backpack ||= { items: [], next: 1 };
    b.items = items.map((it, i) => ({ ...it, u: i + 1, at: now() }));
    b.next = items.length + 1;
    if (opts.home) sec.home = { v: 1, keys: { home: opts.home } };
  });
  p.post = (body) => p.call('POST', '/api/market', { body });
  p.list = (u, c2, extra = {}) => p.post({ action: 'list', u, c: c2, nonce: nonce(), ...extra });
  p.buy = (row, n = nonce()) => p.post({ action: 'buy', id: row.id, c: row.c, nonce: n });
  p.get = async () => (await p.call('GET', '/api/market')).data;
  return p;
}
/** The pushes p's Presence socket gets, as they arrive. */
async function pushes(p) {
  const ws = (await worker.fetch(new Request(ORIGIN + PRESENCE.path, { headers: { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + p.jar.token } }), env)).webSocket;
  const got = [];
  ws.accept();
  ws.addEventListener('message', (e) => { got.push(JSON.parse(e.data)); });
  await new Promise((r) => setTimeout(r, 50));
  return got;
}
const until = async (fn, ms = 2000) => {
  const end = Date.now() + ms;
  while (!(await fn())) {
    if (Date.now() > end) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 10));
  }
};
const told = (got) => got.filter((m) => m[0] === '!' && m[1]?.k === 'ledger').length;

const row = (id) => env.DB.prepare('SELECT * FROM market_listings WHERE id = ?').bind(id).first();
const lease = () => ({ unit: 'brock', since: now() - 1000, until: now() + 7 * 864e5, decor: [{ id: 'arcade' }] });

describe('market: listing', () => {
  it(MARKET_OPEN ? 'is open without the Worker var once the flag is on' : 'is closed while the flag is off', async () => {
    const p = await player('Shut', 0, [FISH], { closed: true });
    expect((await p.call('GET', '/api/market')).status).toBe(MARKET_OPEN ? 200 : 404);
  });

  it('escrows the item: it leaves the backpack as the row opens, and a repeated nonce answers the same row', async () => {
    const p = await player('Seller', 0, [FISH]);
    const floor = price(FISH), n = nonce();
    const r = await p.post({ action: 'list', u: 1, c: floor * 2, nonce: n });
    expect(r.status).toBe(201);
    expect(r.data.row).toMatchObject({ state: 'open', c: floor * 2, ref: floor, fee: marketFee(floor * 2), mine: true });
    expect(await bag(p.id)).toEqual([]);
    const again = await p.post({ action: 'list', u: 1, c: floor * 2, nonce: n });
    expect(again.data.row.id).toBe(r.data.row.id);
    expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM market_listings WHERE seller_id = ?').bind(p.id).first('n'))).toBe(1);
  });

  it('refuses prices outside the band, locked items, Compass cards, unverified and new sellers, and an 11th listing', async () => {
    const p = await player('Picky', 0, [FISH, { ...FISH, lk: 1 }, { k: 'catch', id: 'compass', bal: 300 }]);
    const floor = price(FISH);
    expect((await p.list(1, floor - 1)).data.error).toBe('price');
    expect((await p.list(1, floor * 10 + 1)).data.error).toBe('price');
    expect((await p.list(2, floor)).data.error).toBe('locked');
    expect((await p.list(3, 500)).data.error).toBe('not_listable');
    expect(await bag(p.id)).toHaveLength(3);
    expect((await (await player('Nomail', 0, [FISH], { email: false })).list(1, floor)).data.error).toBe('verify');
    expect((await (await player('Newbie', 0, [FISH], { fresh: true })).list(1, floor)).data.error).toBe('too_new');
    const many = await player('Many', 0, Array.from({ length: LISTINGS.open + 1 }, () => ({ k: 'fungi', id: 'shaggy', kg: 0.3 })));
    for (let u = 1; u <= LISTINGS.open; u++) expect((await many.list(u, price({ k: 'fungi', id: 'shaggy', kg: 0.3 }))).status).toBe(201);
    expect((await many.list(LISTINGS.open + 1, price({ k: 'fungi', id: 'shaggy', kg: 0.3 }))).data.error).toBe('too_many');
  });
});

describe('market: buying', () => {
  it('moves the item and the money once: buyer charged, seller paid less the fee, a repeated nonce charges nothing more', async () => {
    const s = await player('Sel', 0, [FISH]), b = await player('Buy', 1_000_000);
    const c = price(FISH) * 2;
    const l = (await s.list(1, c)).data.row;
    const n = nonce();
    const r = await b.buy(l, n);
    expect(r.status).toBe(200);
    expect(r.data.row.state).toBe('paid');
    expect(await cents(b.id)).toBe(1_000_000 - c);
    expect(await cents(s.id)).toBe(c - marketFee(c));
    const got = await bag(b.id);
    expect(got).toHaveLength(1);
    expect(got[0]).toMatchObject({ k: 'catch', id: 'tyee', shiny: true, u: (await row(l.id)).got_u });
    expect((await b.buy(l, n)).data.row.id).toBe(l.id);
    const mine = (await s.get()).mine.find((r) => r.id === l.id);
    expect(mine).toMatchObject({ state: 'paid', bought: false });
    expect(typeof mine.buyer).toBe('string');
    expect(await cents(b.id)).toBe(1_000_000 - c);
  });

  it("tells the seller's open tabs to sync their ledger on a sale, a payout the cron makes and an item it returns", async () => {
    const s = await player('Told', 0, [FISH, FISH, FISH]), b = await player('Teller', 1_000_000);
    const got = await pushes(s);
    const c = price(FISH) * 2;
    const l = (await s.list(1, c)).data.row;
    expect(told(got)).toBe(0);
    expect((await b.buy(l)).data.row.state).toBe('paid');
    await until(() => told(got) === 1);
    const l2 = (await s.list(2, c)).data.row;
    await env.DB.prepare("UPDATE market_listings SET state = 'sold', buyer_id = ?, sold_at = ?, at = ? WHERE id = ?").bind(b.id, now(), now() - LISTINGS.stale - 1, l2.id).run();
    await tickMarket(env);
    expect((await row(l2.id)).state).toBe('paid');
    await until(() => told(got) === 2);
    const l3 = (await s.list(3, c)).data.row;
    await env.DB.prepare('UPDATE market_listings SET expires_at = ? WHERE id = ?').bind(now() - 1, l3.id).run();
    await tickMarket(env);
    expect((await row(l3.id)).state).toBe('returned');
    await until(() => told(got) === 3);
  });

  it('refuses a stale price, your own listing, no money and no room', async () => {
    const s = await player('Sel2', 0, [FISH]);
    const l = (await s.list(1, price(FISH))).data.row;
    const poor = await player('Poor', 10);
    expect((await poor.buy(l)).data.error).toBe('funds');
    expect((await s.buy(l)).data.error).toBe('own');
    const b = await player('Late', 1_000_000);
    expect((await b.post({ action: 'buy', id: l.id, c: l.c + 1, nonce: nonce() })).data.error).toBe('price');
    const full = await player('Full', 1_000_000, Array.from({ length: BAG.base }, () => ({ k: 'catch', id: 'herring', kg: 0.1 })));
    expect((await full.buy(l)).data.error).toBe('full');
    expect((await row(l.id)).state).toBe('open');
  });

  it('two buyers at once: exactly one gets it and only that one pays', async () => {
    const s = await player('Race', 0, [FISH]);
    const l = (await s.list(1, price(FISH))).data.row;
    const [a, b] = [await player('A1', 1_000_000), await player('B1', 1_000_000)];
    const res = await Promise.all([a.buy(l), b.buy(l)]);
    expect(res.filter((r) => r.status === 200)).toHaveLength(1);
    expect(res.filter((r) => r.status === 409).map((r) => r.data.error)).toEqual(['gone']);
    const paid = [1_000_000 - (await cents(a.id)), 1_000_000 - (await cents(b.id))].sort((x, y) => x - y);
    expect(paid).toEqual([0, l.c]);
    expect((await bag(a.id)).length + (await bag(b.id)).length).toBe(1);
  });

  it('a purchase racing a delist resolves to exactly one of them', async () => {
    for (let i = 0; i < 4; i++) {
      const s = await player('Del' + i, 0, [FISH]);
      const l = (await s.list(1, price(FISH))).data.row;
      const b = await player('Bd' + i, 1_000_000);
      const [bought, delisted] = await Promise.all([b.buy(l), s.post({ action: 'delist', id: l.id })]);
      const end = await row(l.id);
      const sellerHas = (await bag(s.id)).length, buyerHas = (await bag(b.id)).length;
      expect(sellerHas + buyerHas).toBe(1);
      if (end.state === 'paid') {
        expect(bought.status).toBe(200);
        expect(delisted.data.error).toBe('sold');
        expect(buyerHas).toBe(1);
        expect(await cents(b.id)).toBe(1_000_000 - l.c);
      } else {
        expect(end.state).toBe('returned');
        expect(bought.status).toBe(409);
        expect(sellerHas).toBe(1);
        expect(await cents(b.id)).toBe(1_000_000);
      }
    }
  });
});

describe('market: delist, expiry and claims', () => {
  it('delist puts the item back; expiry returns it on the cron; a full backpack waits for a claim', async () => {
    const s = await player('Back', 0, [FISH, { ...FISH, id: 'sturgeon', shiny: false }]);
    const a = (await s.list(1, price(FISH))).data.row;
    expect((await s.post({ action: 'delist', id: a.id })).data.row.state).toBe('returned');
    expect((await bag(s.id)).some((e) => e.id === 'tyee')).toBe(true);
    const b = (await s.list(2, price({ k: 'catch', id: 'sturgeon', kg: 20 }))).data.row;
    await env.DB.prepare('UPDATE market_listings SET expires_at = ? WHERE id = ?').bind(now() - 1, b.id).run();
    await edit(s.id, (sec) => {
      const bp = sec.backpack.keys.backpack;
      bp.items.push(...Array.from({ length: BAG.base }, (_, i) => ({ k: 'catch', id: 'herring', kg: 0.1, u: 100 + i, at: now() })));
      bp.next = 100 + BAG.base;
    });
    await tickMarket(env);
    expect((await row(b.id)).state).toBe('returning');
    await edit(s.id, (sec) => { sec.backpack.keys.backpack.items = sec.backpack.keys.backpack.items.filter((e) => e.id !== 'herring'); });
    expect((await s.post({ action: 'claim', id: b.id })).data.row.state).toBe('returned');
    expect((await bag(s.id)).some((e) => e.id === 'sturgeon')).toBe(true);
  });

  it('lists a packed decor piece and delivers it to a buyer with a lease, not to one without', async () => {
    const s = await player('Deco', 0, [], { home: lease() });
    const c = decorPrice('arcade');
    const l = (await s.post({ action: 'list', decor: 0, c, nonce: nonce() })).data.row;
    expect(l.item).toEqual({ decor: 'arcade' });
    expect((await save(s.id)).sections.home.keys.home.decor).toEqual([]);
    const homeless = await player('Homeless', 1_000_000);
    expect((await homeless.buy(l)).data.error).toBe('locked');
    const b = await player('Renter', 1_000_000, [], { home: { ...lease(), decor: [] } });
    expect((await b.buy(l)).status).toBe(200);
    expect((await save(b.id)).sections.home.keys.home.decor).toEqual([{ id: 'arcade' }]);
  });
});

describe('market: worth and caps', () => {
  it('worthOf counts open listings at their floor', async () => {
    const s = await player('Worth', 0, [FISH]);
    await s.list(1, price(FISH) * 3);
    expect(await bag(s.id)).toEqual([]);
    expect((await worthOf(env, s.id)).worth).toBe(price(FISH));
  });

  it('the premium over the floor counts against the e-transfer daily caps', async () => {
    const cheap = { k: 'catch', id: 'thunderbird' };
    const floor = price(cheap);
    const s = await player('Prem', 0, [cheap, cheap]);
    const l1 = (await s.list(1, floor * 10)).data.row;
    const b = await player('PremB', 10_000_000);
    await env.DB.prepare("INSERT INTO transfers (id, kind, from_id, to_id, by_id, nonce, c, state, created_at, expires_at, sent_at, at) VALUES (?, 'send', ?, ?, ?, 'x', ?, 'done', ?, ?, ?, ?)")
      .bind('t' + seq++, b.id, s.id, b.id, XFER.daySent - floor * 9 + 1, now(), now() + 1000, now(), now()).run();
    expect((await b.buy(l1)).data.error).toBe('day_cap');
  });
});
