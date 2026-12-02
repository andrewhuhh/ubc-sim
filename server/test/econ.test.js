import { describe, it, expect, vi, afterEach } from 'vitest';
import { env } from 'cloudflare:test';
import { client } from './helpers.js';
import { PAYOUTS, RIDES, LINE, POKER_HOUSE, WALLET_MAX, apply, fresh } from '../../src/economy/actions.js';
import { rouletteReturn, chuckReturn, bjSettle, bjValue } from '../../src/activities/casino/rules.js';
import { FUNGI } from '../../src/activities/foraging/fungiloot.js';
import { TEND_MS } from '../../src/activities/farm/farmloot.js';
import { BOOKSTORE } from '../../src/activities/venues/venuedata.js';
import { frenzies, breaches, BREACH } from '../../src/activities/fishing/frenzy.js';

const signedIn = async () => {
  const c = client();
  await c.call('POST', '/api/session', { headers: { 'CF-Connecting-IP': '10.0.' + Math.floor(Math.random() * 255) + '.' + Math.floor(Math.random() * 255) } });
  return c;
};
let seq = 0;
const send = (c, acts, cid = 'dev1') => c.call('POST', '/api/econ', { body: { cid, acts: acts.map((a) => ({ n: ++seq, ...a })) } });
const wallet = async (c) => (await c.call('GET', '/api/save')).data.data.sections.wallet.keys.wallet;
const bag = async (c) => (await c.call('GET', '/api/save')).data.data.sections.backpack.keys.backpack.items;

describe('POST /api/econ', () => {
  it('pays out, stashes and sells at the server price', async () => {
    const c = await signedIn();
    const r = await send(c, [{ t: 'earn', src: 'cairn', c: 500 }, { t: 'stash', it: { k: 'produce', id: 'garlic' }, u: 7 }]);
    expect(r.status).toBe(200);
    expect(r.data.results.map((x) => x.ok)).toEqual([true, true]);
    expect(r.data.results[1].item.u).toBe(7);
    expect(r.data.sections.wallet.keys.wallet.cents).toBe(500);
    const expected = fresh();
    expected.wallet.cents = 500;
    apply(expected, { t: 'stash', it: { k: 'produce', id: 'garlic' }, u: 7 }, { now: 0 });
    const want = apply(expected, { t: 'sell', shop: 'farm', us: [7], h: 9 }, { now: 0 }).c;
    const sold = await send(c, [{ t: 'sell', shop: 'farm', us: [7], h: 9 }]);
    expect(sold.data.results[0]).toMatchObject({ ok: true, c: want });
    expect(await wallet(c)).toEqual({ cents: 500 + want, owned: [] });
    expect(await bag(c)).toEqual([]);
  });

  it('refuses a forged sale: items the backpack lacks, unknown items and shops that do not buy them', async () => {
    const c = await signedIn();
    await send(c, [{ t: 'stash', it: { k: 'produce', id: 'garlic' }, u: 1 }]);
    const r = await send(c, [
      { t: 'sell', shop: 'fish', us: [999] },
      { t: 'sell', shop: 'fish', us: [1] },
      { t: 'sell', shop: 'nope', us: [1] },
      { t: 'stash', it: { k: 'basket', id: 'farm', items: Array(40).fill('pumpkin') } },
      { t: 'stash', it: { k: 'catch', id: 'gold-bar' } },
      { t: 'sell', shop: 'farm', us: [1, 1] },
    ]);
    expect(r.data.results.map((x) => x.err)).toEqual(['bad_item', 'bad_item', 'bad_shop', 'bad_item', 'bad_item', 'bad_item']);
    expect((await wallet(c)).cents).toBe(0);
    expect((await bag(c)).map((e) => e.u)).toEqual([1]);
  });

  it('refuses fish, mushrooms and crops that skip the server roll', async () => {
    const c = await signedIn();
    const r = await send(c, [{ t: 'stash', it: { k: 'catch', id: 'thunderbird' } }, { t: 'stash', it: { k: 'fungi', id: 'matsutake', kg: 2 } }, { t: 'stash', it: { k: 'garden', id: 'radish', v: 0.2 } }]);
    expect(r.data.results.map((x) => x.err)).toEqual(['bad_item', 'bad_item', 'bad_item']);
    expect(await bag(c)).toEqual([]);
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

  it('refuses a forged paintball bounty: player knockouts are server-only and student ones are capped', async () => {
    const c = await signedIn();
    const r = await send(c, [{ t: 'earn', src: 'pvp', c: PAYOUTS.pvp.max }, { t: 'earn', src: 'paintball', c: 5000 }]);
    expect(r.data.results[0]).toMatchObject({ ok: false, err: 'server_only' });
    expect(r.data.results[1]).toMatchObject({ ok: true, c: PAYOUTS.paintball.max, clipped: true });
    expect(await wallet(c)).toEqual({ cents: PAYOUTS.paintball.max, owned: [] });
    const odd = await env.DB.prepare("SELECT detail FROM anomalies WHERE kind = 'econ' AND detail LIKE '%server_only%'").all();
    expect(odd.results.length).toBeGreaterThan(0);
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

const funded = async (cents = 12000) => {
  const c = await signedIn();
  await send(c, [{ t: 'earn', src: 'bluechip', c: 6000 }, { t: 'earn', src: 'bluechip', c: 6000 }].slice(0, Math.ceil(cents / 6000)));
  return c;
};

const rich = async (cents) => {
  const c = await funded(6000);
  const id = (await c.call('POST', '/api/session')).data.account.id;
  const data = JSON.parse(await env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(id).first('data'));
  data.sections.wallet.keys.wallet.cents = cents;
  await env.DB.prepare('UPDATE saves SET data = ? WHERE account_id = ?').bind(JSON.stringify(data), id).run();
  return c;
};

describe('casino tables on the server', () => {
  it('refuses forged payout claims', async () => {
    const c = await funded(6000);
    const r = await send(c, ['roulette', 'dice', 'blackjack', 'poker'].map((src) => ({ t: 'earn', src, c: 5000 })));
    expect(r.data.results.map((x) => x.err)).toEqual(['bad_source', 'bad_source', 'bad_source', 'bad_source']);
    expect((await wallet(c)).cents).toBe(6000);
  });

  it('never runs a game in the browser', () => {
    const s = fresh();
    s.wallet.cents = 1000;
    expect(apply(s, { t: 'roulette', bets: { red: 100 } }, { now: 0 })).toEqual({ ok: false, err: 'server_only' });
    expect(apply(s, { t: 'bj', op: 'deal', bet: 100 }, { now: 0 }).err).toBe('server_only');
    expect(s.wallet.cents).toBe(1000);
  });

  it('draws the outcome itself and pays from the rules, whatever the client claims', async () => {
    const c = await funded(6000);
    const r = await send(c, [
      { t: 'roulette', bets: { n17: 100, red: 50 }, out: { n: 17 }, pay: 999999, c: 999999 },
      { t: 'dice', bets: { 6: 100 }, out: { dice: [6, 6, 6] }, dice: [6, 6, 6], c: 999999 },
    ]);
    const [spin, roll] = r.data.results;
    expect(spin.ok && roll.ok).toBe(true);
    expect(spin.c).toBe(rouletteReturn({ n17: 100, red: 50 }, spin.out.n));
    expect(roll.c).toBe(chuckReturn({ 6: 100 }, roll.out.dice));
    expect((await wallet(c)).cents).toBe(6000 - 150 - 100 + spin.c + roll.c);
  });

  it('refuses malformed bets and bets the wallet does not cover', async () => {
    const c = await funded(6000);
    await send(c, [{ t: 'spend', c: 3000 }]);
    const r = await send(c, [
      { t: 'roulette', bets: { n37: 100 } },
      { t: 'roulette', bets: { red: -100, black: 300 } },
      { t: 'roulette', bets: { red: 10 } },
      { t: 'roulette', bets: { red: 3001 } },
      { t: 'roulette', bets: { n1: 1000, n2: 1000, n3: 1001 } },
      { t: 'dice', bets: { 7: 100 } },
      { t: 'dice', bets: { 1: 0.5, 2: 100 } },
      { t: 'dice', bets: { 1: 1000, 2: 1000, 3: 1000, 4: 1000, 5: 1000, 6: 1000 } },
      { t: 'bj', op: 'deal', bet: 3001 },
      { t: 'poker', op: 'in', tb: 'room-x/pk', c: 3001 },
    ]);
    expect(r.data.results.map((x) => x.err)).toEqual(['bad_bet', 'bad_bet', 'bad_bet', 'funds', 'funds', 'bad_bet', 'bad_bet', 'funds', 'funds', 'funds']);
    expect((await wallet(c)).cents).toBe(3000);
  });

  it('holds balances up to the $10,000,000 wallet cap', async () => {
    expect(WALLET_MAX).toBe(1_000_000_000);
    const c = await rich(50_000_000);
    expect((await send(c, [{ t: 'earn', src: 'pong', c: 2000 }])).data.results[0].c).toBe(2000);
    expect((await wallet(c)).cents).toBe(50_002_000);
    const d = await rich(WALLET_MAX - 100);
    expect((await send(d, [{ t: 'earn', src: 'pong', c: 2000 }])).data.results[0].c).toBe(100);
    expect((await wallet(d)).cents).toBe(WALLET_MAX);
  });

  it('takes large bets with no table limit and logs a big win without blocking it', async () => {
    const c = await rich(5_000_000);
    const r = await send(c, [
      { t: 'roulette', bets: { red: 1_000_000, black: 1_000_000 } },
      { t: 'dice', bets: { 1: 500_000, 2: 500_000, 3: 500_000, 4: 500_000, 5: 500_000, 6: 500_000 } },
    ]);
    const [spin, roll] = r.data.results;
    expect(spin.ok && roll.ok).toBe(true);
    expect(spin.c).toBe(rouletteReturn({ red: 1_000_000, black: 1_000_000 }, spin.out.n));
    expect(roll.c).toBe(chuckReturn({ 1: 500_000, 2: 500_000, 3: 500_000, 4: 500_000, 5: 500_000, 6: 500_000 }, roll.out.dice));
    expect((await wallet(c)).cents).toBe(5_000_000 - 2_000_000 - 3_000_000 + spin.c + roll.c);
    const big = await env.DB.prepare("SELECT detail FROM anomalies WHERE kind = 'econ' AND detail LIKE '%\"big\"%'").all();
    expect(big.results.some((x) => JSON.parse(x.detail).some((d) => d.big === roll.c))).toBe(true);
    const d = await rich(2_000_000);
    const deal = (await send(d, [{ t: 'bj', op: 'deal', bet: 1_000_000 }])).data.results[0];
    expect(deal.ok).toBe(true);
    expect(deal.out.hands[0].bet).toBe(1_000_000);
    const tb = 'room-' + crypto.randomUUID().slice(0, 8) + '/pk';
    const buy = (await send(d, [{ t: 'poker', op: 'in', tb, c: 1_000_000 }])).data.results[0];
    expect(buy).toMatchObject({ ok: true, c: 1_000_000 });
    expect(await env.DB.prepare('SELECT chips FROM casino_tables WHERE id = ?').bind(tb).first('chips')).toBe(1_000_000);
  });

  it('takes a replayed bet once', async () => {
    const c = await funded(6000);
    const acts = [{ n: 1, t: 'roulette', bets: { black: 100 } }];
    const first = await c.call('POST', '/api/econ', { body: { cid: 'spin', acts } });
    const again = await c.call('POST', '/api/econ', { body: { cid: 'spin', acts } });
    expect(again.data.results).toEqual([{ n: 1, dup: true }]);
    expect((await wallet(c)).cents).toBe(6000 - 100 + first.data.results[0].c);
  });

  it('keeps blackjack moves in turn and settles with bjSettle', async () => {
    const c = await funded(12000);
    expect((await send(c, [{ t: 'bj', op: 'hit' }, { t: 'bj', op: 'stand' }, { t: 'bj', op: 'deal', bet: 50 }, { t: 'bj', op: 'deal', bet: 99999 }])).data.results.map((x) => x.err)).toEqual(['no_hand', 'no_hand', 'bad_bet', 'funds']);
    let spent = 0, paid = 0, deal;
    for (let k = 0; k < 20; k++) {
      deal = (await send(c, [{ t: 'bj', op: 'deal', bet: 200 }])).data.results[0];
      spent += 200;
      paid += deal.c;
      if (deal.out.phase === 'play') break;
    }
    expect(deal.out.phase).toBe('play');
    const again = (await send(c, [{ t: 'bj', op: 'deal', bet: 200 }])).data.results[0];
    expect(again).toMatchObject({ ok: false, err: 'in_hand' });
    expect(again.out.hands).toEqual(deal.out.hands);
    let out = deal.out;
    for (let k = 0; out.phase === 'play' && k < 12; k++) {
      const r = (await send(c, [{ t: 'bj', op: k ? 'stand' : 'hit' }])).data.results[0];
      expect(r.ok).toBe(true);
      paid += r.c;
      out = r.out;
    }
    expect(out.phase).toBe('done');
    expect(out.dealer.length).toBeGreaterThanOrEqual(2);
    const settled = out.hands.reduce((a, h) => a + Math.floor(bjSettle(h, out.dealer).pay), 0);
    expect(settled).toBe(out.hands.reduce((a, h) => a + ({ blackjack: h.bet * 2.5, win: h.bet * 2, push: h.bet }[h.res] || 0), 0));
    expect((await send(c, [{ t: 'bj', op: 'hit' }, { t: 'bj', op: 'double' }])).data.results.map((x) => x.err)).toEqual(['no_hand', 'no_hand']);
    expect((await wallet(c)).cents).toBe(12000 - spent + paid);
  });

  it('never shows the hole card before the dealer plays', async () => {
    const c = await funded(12000);
    let r;
    for (let k = 0; k < 20; k++) {
      r = await send(c, [{ t: 'bj', op: 'deal', bet: 100 }]);
      if (r.data.results[0].out.phase === 'play') break;
    }
    const out = r.data.results[0].out;
    expect(out.phase).toBe('play');
    expect(out.dealer).toHaveLength(1);
    const { data } = await c.call('POST', '/api/session');
    const stored = JSON.parse(await env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(data.account.id).first('data'));
    expect(stored.econ.house.bj.dealer[0]).toBe(out.dealer[0]);
    expect(Number.isInteger(stored.econ.house.bj.dealer[1])).toBe(true);
    const save = await c.call('GET', '/api/save');
    expect(save.data.data.econ).toBeUndefined();
    expect(JSON.stringify(save.data)).not.toContain('"dealer"');
    expect(JSON.stringify(r.data)).not.toContain('"shoe":[');
    const look = (await send(c, [{ t: 'bj', op: 'look' }])).data.results[0];
    expect(look.out.dealer).toEqual(out.dealer);
    if (bjValue(out.dealer[0]) < 10) expect(out.peek).toBe(false);
  });

  it('cashes out of a poker table no more than was bought in there, plus the house float', async () => {
    const tb = 'room-' + crypto.randomUUID().slice(0, 8) + '/pk';
    const a = await funded(6000), b = await funded(6000);
    const bought = await send(a, [{ t: 'poker', op: 'in', tb, c: 1000 }, { t: 'poker', op: 'in', tb, c: 100 }, { t: 'poker', op: 'in', tb, c: 99999 }]);
    expect(bought.data.results.map((x) => x.err ?? 'ok')).toEqual(['ok', 'bad_amount', 'funds']);
    const minted = await send(a, [{ t: 'poker', op: 'out', tb, c: 1e6 }, { t: 'poker', op: 'out', tb, c: 1e6 }, { t: 'poker', op: 'out', tb: 'elsewhere/pk', c: 1e6 }]);
    expect(minted.data.results.map((x) => x.c)).toEqual([1000 + POKER_HOUSE.burst, 0, 0]);
    expect(await env.DB.prepare('SELECT chips FROM casino_tables WHERE id = ?').bind(tb).first('chips')).toBe(0);
    await send(b, [{ t: 'poker', op: 'in', tb, c: 2000 }]);
    const won = await send(a, [{ t: 'poker', op: 'out', tb, c: 2500 }]);
    expect(won.data.results[0].c).toBe(2000);
    expect((await wallet(a)).cents).toBe(6000 + POKER_HOUSE.burst + 2000);
    expect((await wallet(b)).cents).toBe(4000);
    expect(await env.DB.prepare('SELECT chips FROM casino_tables WHERE id = ?').bind(tb).first('chips')).toBe(0);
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

describe('server rolls: fishing, foraging and the farm', () => {
  const owned = async (c) => (await c.call('GET', '/api/save')).data.data.sections;

  it('rolls the catch on the server and ignores the catch the client claims', async () => {
    const c = await signedIn();
    const cast = await send(c, [{ t: 'cast', zone: 'acadia', h: 9, wx: 'rain', d: 4 }]);
    const line = cast.data.results[0].line;
    expect(line.zone).toBe('acadia');
    const early = await send(c, [{ t: 'land', won: true, line: { id: 'thunderbird', kg: 9, zone: 'acadia', tags: [] } }]);
    expect(early.data.results[0].err).toBe('too_fast');
    await new Promise((r) => setTimeout(r, LINE.gap));
    expect((await send(c, [{ t: 'cast', zone: 'acadia', h: 9 }])).data.results[0].ok).toBe(true);
    await new Promise((r) => setTimeout(r, LINE.land + 100));
    const landed = await send(c, [{ t: 'land', won: true, line: { id: 'thunderbird', kg: 9, zone: 'acadia', tags: [] } }]);
    const got = landed.data.results[0];
    expect(got.ok).toBe(true);
    expect(got.line.id).not.toBe(undefined);
    const sections = await owned(c);
    expect(sections.fishing.keys.fishbook.total).toBe(1);
    expect(Object.keys(sections.fishing.keys.fishbook.species)).toEqual([got.line.id]);
  });

  it('refuses a land with no cast, a replayed land and casts faster than a line can be thrown', async () => {
    const c = await signedIn();
    expect((await send(c, [{ t: 'land', won: true, line: { id: 'perch', kg: 0.2, zone: 'acadia', tags: [] } }])).data.results[0].err).toBe('no_line');
    const r = await send(c, [{ t: 'cast', zone: 'garden' }, { t: 'cast', zone: 'garden' }, { t: 'cast', zone: 'atlantis' }]);
    expect(r.data.results.map((x) => x.err ?? 'ok')).toEqual(['ok', 'too_fast', 'bad_zone']);
  });

  it('holds a new cast back until the last line could have been reeled in, unless it was landed', async () => {
    const c = await signedIn();
    expect((await send(c, [{ t: 'cast', zone: 'tower', perfect: true, d: 4 }])).data.results[0].ok).toBe(true);
    await new Promise((r) => setTimeout(r, LINE.gap + 100));
    expect((await send(c, [{ t: 'cast', zone: 'tower', d: 4 }])).data.results[0].err).toBe('too_fast');
    expect((await send(c, [{ t: 'land', won: true }])).data.results[0].ok).toBe(true);
    expect((await send(c, [{ t: 'cast', zone: 'tower', d: 4 }])).data.results[0].ok).toBe(true);
    await new Promise((r) => setTimeout(r, LINE.gap + 100));
    expect((await send(c, [{ t: 'land', won: false }])).data.results[0].ok).toBe(true);
    expect((await send(c, [{ t: 'cast', zone: 'tower', d: 4 }])).data.results[0].ok).toBe(true);
  });

  it('winds a full cast in within 4 s and allows the next cast once that time has passed', async () => {
    expect(LINE.far / LINE.reel).toBe(4);
    const c = await signedIn();
    expect((await send(c, [{ t: 'cast', zone: 'tower', perfect: true }])).data.results[0].ok).toBe(true);
    await new Promise((r) => setTimeout(r, LINE.gap + 100));
    expect((await send(c, [{ t: 'cast', zone: 'tower' }])).data.results[0].err).toBe('too_fast');
    await new Promise((r) => setTimeout(r, (LINE.far / LINE.reel) * 1000 * LINE.slack - LINE.gap));
    expect((await send(c, [{ t: 'cast', zone: 'tower' }])).data.results[0].ok).toBe(true);
  }, 10000);

  it('rolls mushroom sizes on the server and keeps the log there', async () => {
    const c = await signedIn();
    const r = await send(c, [{ t: 'forage', id: 'chanterelle', kg: 99 }, { t: 'forage', id: 'gold' }]);
    const [a, b] = r.data.results;
    const spec = FUNGI.find((f) => f.id === 'chanterelle');
    expect(a.ok).toBe(true);
    expect(a.kg).toBeLessThanOrEqual(spec.kg[1]);
    expect(b.err).toBe('bad_item');
    expect((await owned(c)).fungi.keys.fungi).toEqual({ count: 1, best: { chanterelle: a.kg } });
    const many = await send(c, Array.from({ length: 60 }, () => ({ t: 'forage', id: 'matsutake' })));
    expect(many.data.results.some((x) => x.err === 'too_fast')).toBe(true);
  });

  it('grows crops on the server clock: a seed, tends five minutes apart, then a harvest it rolls', async () => {
    const c = await signedIn();
    await send(c, [{ t: 'stash', it: { k: 'seed', id: 'radish', s: 'farm' } }]);
    const r = await send(c, [{ t: 'plant', id: 'p1', crop: 'radish' }, { t: 'plant', id: 'p2', crop: 'radish' }, { t: 'tend', id: 'p1' }, { t: 'harvest', id: 'p1', v: 99 }, { t: 'tend', id: 'nope' }]);
    expect(r.data.results.map((x) => x.err ?? 'ok')).toEqual(['ok', 'no_seed', 'too_soon', 'not_ripe', 'no_plot']);
    const { accountId } = await env.DB.prepare('SELECT account_id AS accountId FROM saves ORDER BY updated_at DESC').first();
    const row = await env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(accountId).first();
    const data = JSON.parse(row.data);
    data.sections.farm.keys.plots.p1.at -= TEND_MS;
    await env.DB.prepare('UPDATE saves SET data = ? WHERE account_id = ?').bind(JSON.stringify(data), accountId).run();
    const t1 = await send(c, [{ t: 'tend', id: 'p1' }, { t: 'tend', id: 'p1' }]);
    expect(t1.data.results.map((x) => x.err ?? x.stage)).toEqual([1, 'too_soon']);
  });

  it('never lets a PUT set the notebooks or the plots', async () => {
    const c = await signedIn();
    const r0 = await send(c, [{ t: 'forage', id: 'chanterelle' }]);
    const forged = {
      fishing: { v: 1, keys: { fishbook: { v: 1, total: 999, species: { thunderbird: { n: 9, kg: 9 } } }, fishstashed: 1 } },
      fungi: { v: 1, keys: { fungi: { count: 999, best: {} }, cultivatedFungi: [] } },
      farm: { v: 1, keys: { plots: { x: { crop: 'radish', stage: 9, at: 0 } }, farm: { best: 3 } } },
    };
    const r = await c.call('PUT', '/api/save', { body: { v: 2, sections: forged }, headers: { 'If-Match': '"' + r0.data.version + '"' } });
    expect(r.status).toBe(200);
    const s = await owned(c);
    expect(s.fishing.keys).toEqual({ fishbook: { v: 1, total: 0, species: {} }, fishstashed: 1 });
    expect(s.fungi.keys.fungi.count).toBe(1);
    expect(s.fungi.keys.cultivatedFungi).toEqual([]);
    expect(s.farm.keys).toEqual({ plots: {}, farm: { best: 3 } });
  });
});

describe('payout caps at an honest pace', () => {
  const run = (minutes, every, act, opts = {}) => {
    const s = fresh(), meter = {}, out = [];
    for (let t = 0; t <= minutes * 60e3; t += every * 1000) out.push(apply(s, act(t), { now: t, meter, ...opts }));
    return out;
  };

  it('pays every run in full at the fastest honest pace for each activity', () => {
    for (const [src, every] of [['cairn', 75], ['hack', 80], ['stormwall', 45], ['trail6', 42], ['pong', 42], ['paintball', 10]]) {
      const paid = run(30, every, () => ({ t: 'earn', src, c: PAYOUTS[src].max }));
      expect(paid.every((r) => r.ok && !r.clipped), src).toBe(true);
    }
    const pvp = run(30, 30, () => ({ t: 'earn', src: 'pvp', c: PAYOUTS.pvp.max }), { trusted: true });
    expect(pvp.every((r) => r.ok && !r.clipped)).toBe(true);
  });

  it('still clips a forged student-knockout pace to the bucket', () => {
    const paid = run(10, 2, () => ({ t: 'earn', src: 'paintball', c: PAYOUTS.paintball.max }));
    expect(paid.some((r) => r.clipped)).toBe(true);
    expect(paid.reduce((a, r) => a + r.c, 0)).toBeLessThanOrEqual(PAYOUTS.paintball.burst + PAYOUTS.paintball.perMin * 10);
  });

  it('accepts a lucky foraging run, every species in turn every 30 s, and the largest find there is', () => {
    const wild = FUNGI.filter((f) => !f.cultivated);
    const finds = run(18, 30, (t) => ({ t: 'forage', id: wild[(t / 30e3) % wild.length].id }), { rand: () => 0.5 });
    expect(finds.every((r) => r.ok)).toBe(true);
    expect(run(0, 1, () => ({ t: 'forage', id: 'thunderbird' }), { rand: () => 1 })[0].ok).toBe(true);
  });
});

describe('frenzies and breaches on POST /api/econ', () => {
  afterEach(() => vi.useRealTimers());
  const at = (t) => vi.useFakeTimers({ toFake: ['Date'], now: t });
  const week = Date.UTC(2026, 0, 5);
  const frenzy = () => {
    for (let t = week; ; t += 60000) {
      const f = frenzies(t)[0];
      if (f) return { f, t: Math.round((f.start + f.end) / 2) };
    }
  };
  const cast = async (to, from, d = 32) => (await send(await signedIn(), [{ t: 'cast', zone: 'tower', perfect: d === 32, d, at: to, p: from }])).data.results[0].line;

  it('hooks the frenzy fish for a cast thrown into it from within reach', async () => {
    const { f, t } = frenzy();
    at(t);
    const line = await cast([f.x, f.z], [f.x - 32, f.z]);
    expect(line).toMatchObject({ fz: f.id, id: f.item.id, zone: f.zone });
  });

  it('ignores a forged frenzy cast whose thrower is out of reach', async () => {
    const { f, t } = frenzy();
    at(t);
    expect((await cast([f.x, f.z], [f.x - 200, f.z])).fz).toBeUndefined();
    expect((await cast([f.x, f.z], [f.x - 32, f.z], 4)).fz).toBeUndefined();
    expect((await cast([f.x, f.z])).fz).toBeUndefined();
  });

  it('ignores a cast that lands outside the frenzy radius', async () => {
    const { f, t } = frenzy();
    at(t);
    expect((await cast([f.x + f.r + 2, f.z], [f.x + f.r + 2 - 32, f.z])).fz).toBeUndefined();
  });

  it('boosts a breach only within 10 s of it', async () => {
    const b = breaches(-1337, -821, 400, week, week + 3600000).find((x) => x.zone === 'tower');
    at(b.t + 3000);
    expect((await cast([b.x, b.z], [b.x - 32, b.z])).br).toBe(b.id);
    at(b.t + BREACH.window + 5000);
    expect((await cast([b.x, b.z], [b.x - 32, b.z])).br).toBeUndefined();
  });
});
