import { describe, it, expect, vi, afterEach } from 'vitest';
import { env } from 'cloudflare:test';
import { client } from './helpers.js';
import { PAYOUTS, LINE, STREAK, WALLET_MAX, apply, fresh, cleanState } from '../../src/economy/actions.js';
import { BY_ID as FISH, AMBUSH, TEMPERS, catchOf, parOf, gradeOf, temperOf, seeded } from '../../src/activities/fishing/fishloot.js';
import { catchEvent } from '../news.js';
import { GRADE_PAY, MERCH, price } from '../../src/economy/prices.js';
import { FUNGI } from '../../src/activities/foraging/fungiloot.js';
import { TEND_MS } from '../../src/activities/farm/farmloot.js';
import { SLOTS, windowOf, orderAt, payOf, pickFor, satisfies, keyOf } from '../../src/activities/farm/orders.js';
import { frenzies, breaches, BREACH } from '../../src/activities/fishing/frenzy.js';
import { offshoreZone } from '../../src/activities/fishing/offshore.js';
import { DAY_MS, weatherAt, rainedBetween } from '../../src/core/gametime.js';

/** A server time (ms) at game hour `hour` on game day `day`. */
const gameMs = (hour, day = 5) => Date.UTC(2026, 0, 1) + (day + hour / 24) * DAY_MS;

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
    const noon = Date.UTC(2026, 0, 12, 20);
    vi.useFakeTimers({ toFake: ['Date'], now: noon });
    const r = await send(c, [{ t: 'earn', src: 'cairn', c: 500 }, { t: 'stash', it: { k: 'produce', id: 'garlic' }, u: 7 }]);
    expect(r.status).toBe(200);
    expect(r.data.results.map((x) => x.ok)).toEqual([true, true]);
    expect(r.data.results[1].item.u).toBe(7);
    expect(r.data.sections.wallet.keys.wallet.cents).toBe(500);
    const expected = fresh();
    expected.wallet.cents = 500;
    apply(expected, { t: 'stash', it: { k: 'produce', id: 'garlic' }, u: 7 }, { now: 0 });
    const want = apply(expected, { t: 'sell', shop: 'farm', us: [7] }, { now: noon }).c;
    const sold = await send(c, [{ t: 'sell', shop: 'farm', us: [7] }]);
    vi.useRealTimers();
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

  it('without refs, points later acts of a cid at the uid its item got when another device held the one it asked for', async () => {
    const c = await signedIn();
    await send(c, [{ t: 'stash', it: { k: 'produce', id: 'garlic' }, u: 1 }], 'phone');
    const acts = [{ n: 1, t: 'stash', it: { k: 'produce', id: 'leek' }, u: 1 }, { n: 2, t: 'take', us: [1] }];
    const r = await c.call('POST', '/api/econ', { body: { cid: 'laptop', acts } });
    expect(r.data.results[0].item.u).toBe(2);
    expect(r.data.results[1].ok).toBe(true);
    expect((await bag(c)).map((e) => e.id)).toEqual(['garlic']);
  });

  it('with refs, resolves items named by the act that made them and takes a uid as the item there', async () => {
    const c = await signedIn();
    await send(c, [{ t: 'stash', it: { k: 'produce', id: 'garlic' }, u: 1 }], 'phone');
    const post = (acts) => c.call('POST', '/api/econ', { body: { cid: 'tab1', refs: 1, acts } });
    const r = await post([{ n: 1, t: 'stash', it: { k: 'produce', id: 'leek' }, u: 1 }]);
    expect(r.data.results[0].item.u).toBe(2);
    const again = await post([{ n: 1, t: 'stash', it: { k: 'produce', id: 'leek' }, u: 1 }, { n: 2, t: 'sell', shop: 'farm', us: [1] }, { n: 3, t: 'take', us: ['tab1:1'] }, { n: 4, t: 'take', us: ['tab1:9'] }, { n: 5, t: 'sell', shop: 'farm', us: ['gone:1'] }]);
    expect(again.data.results[0]).toEqual({ n: 1, dup: true, u: 2 });
    expect(again.data.results.slice(1).map((x) => x.ok || x.err)).toEqual([true, true, 'stale_ref', 'stale_ref']);
    expect(await bag(c)).toEqual([]);
    expect((await wallet(c)).cents).toBeGreaterThan(0);
  });

  it('never gives a new item a uid an earlier item had', async () => {
    const c = await signedIn();
    await send(c, [{ t: 'stash', it: { k: 'produce', id: 'garlic' }, u: 1 }, { t: 'stash', it: { k: 'produce', id: 'leek' }, u: 2 }, { t: 'take', us: [1] }]);
    const r = await send(c, [{ t: 'stash', it: { k: 'produce', id: 'pumpkin' }, u: 1 }]);
    expect(r.data.results[0].item.u).toBe(3);
  });

  it('applies a cid once however late it comes back, after any number of other cids', async () => {
    const c = await signedIn();
    const post = (cid, acts) => c.call('POST', '/api/econ', { body: { cid, acts } });
    await post('first', [{ n: 1, t: 'earn', src: 'cairn', c: 300 }, { n: 2, t: 'stash', it: { k: 'produce', id: 'garlic' }, u: 1 }]);
    for (let i = 0; i < 70; i++) await post('tab' + i, [{ n: 1, t: 'earn', src: 'pong', c: 1 }]);
    const again = await post('first', [{ n: 1, t: 'earn', src: 'cairn', c: 300 }, { n: 2, t: 'stash', it: { k: 'produce', id: 'garlic' }, u: 1 }, { n: 3, t: 'earn', src: 'cairn', c: 5 }]);
    expect(again.data.results.map((x) => x.dup || x.ok)).toEqual([true, true, true]);
    expect(again.data.results[1].u).toBe(1);
    expect((await wallet(c)).cents).toBe(375);
    expect((await bag(c)).map((e) => e.id)).toEqual(['garlic']);
    const rows = await env.DB.prepare('SELECT COUNT(*) AS n FROM econ_cids').first('n');
    expect(rows).toBeGreaterThanOrEqual(71);
  });
  it('falls back to the save book for replays until migration 0009 has made econ_cids', async () => {
    const c = await signedIn();
    const post = (acts) => c.call('POST', '/api/econ', { body: { cid: 'pre', acts } });
    await env.DB.prepare('DROP TABLE econ_cids').run();
    try {
      await post([{ n: 1, t: 'earn', src: 'cairn', c: 300 }]);
      expect((await post([{ n: 1, t: 'earn', src: 'cairn', c: 300 }])).data.results).toEqual([{ n: 1, dup: true }]);
    } finally {
      await env.DB.prepare('CREATE TABLE econ_cids (account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE, cid TEXT NOT NULL, n INTEGER NOT NULL, made TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (account_id, cid))').run();
    }
    const moved = await post([{ n: 1, t: 'earn', src: 'cairn', c: 300 }, { n: 2, t: 'earn', src: 'pong', c: 50 }]);
    expect(moved.data.results.map((x) => x.dup || x.ok)).toEqual([true, true]);
    expect((await wallet(c)).cents).toBe(350);
    expect(await env.DB.prepare("SELECT n FROM econ_cids WHERE cid = 'pre'").first('n')).toBe(2);
  });

  it('logs where a refused cast was thrown from, with the new coast-reach refusal apart from the rest', async () => {
    const c = await signedIn();
    const r = await send(c, [{ t: 'cast', zone: 'tower', d: 20, p: [0.04, 0], at: [20, 0] }, { t: 'cast', zone: 'tower', boat: 1, d: 20, p: [0, 0], at: [20, 0] }]);
    expect(r.data.results.map((x) => x.err)).toEqual(['far_coast', 'bad_spot']);
    const { accountId } = await env.DB.prepare('SELECT account_id AS accountId FROM saves ORDER BY updated_at DESC').first();
    const detail = JSON.parse(await env.DB.prepare("SELECT detail FROM anomalies WHERE kind = 'econ' AND account_id = ? ORDER BY id DESC").bind(accountId).first('detail'));
    expect(detail).toEqual([
      { t: 'cast', err: 'far_coast', p: [0, 0], zone: 'tower', boat: 0, fix: null },
      { t: 'cast', err: 'bad_spot', p: [0, 0], zone: 'tower', boat: 1, fix: null },
    ]);
  });

  it('caps payouts per claim and per minute, and logs it', async () => {
    const c = await signedIn();
    const r = await send(c, Array.from({ length: 10 }, () => ({ t: 'earn', src: 'cairn', c: 1e6 })));
    expect(r.data.results[0].c).toBe(PAYOUTS.cairn.max);
    expect((await wallet(c)).cents).toBe(PAYOUTS.cairn.burst);
    expect((await send(c, [{ t: 'earn', src: 'made-up', c: 5 }])).data.results[0].err).toBe('bad_source');
    const { accountId } = await env.DB.prepare('SELECT account_id AS accountId FROM saves ORDER BY updated_at DESC').first();
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM anomalies WHERE kind = 'econ' AND account_id = ?").bind(accountId).first('n')).toBeGreaterThan(0);
  });

  it('refuses the retired paintball bounties: ball fights pay nothing', async () => {
    const c = await signedIn();
    const r = await send(c, [{ t: 'earn', src: 'pvp', c: 800 }, { t: 'earn', src: 'paintball', c: 300 }]);
    expect(r.data.results.map((x) => x.err)).toEqual(['bad_source', 'bad_source']);
    expect(await wallet(c)).toEqual({ cents: 0, owned: [] });
    expect(apply(fresh(), { t: 'earn', src: 'pvp', c: 100 }, { now: 0, trusted: true })).toMatchObject({ ok: false, err: 'bad_source' });
  });

  it('buys Bookstore items at the listed price, once, and never on credit', async () => {
    const c = await signedIn();
    const r = await send(c, [{ t: 'buy', id: 'cap' }, { t: 'earn', src: 'bluechip', c: MERCH.cap }, { t: 'buy', id: 'cap' }, { t: 'buy', id: 'cap' }, { t: 'spend', c: 1e6 }]);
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

  it('no longer takes blackjack moves through the economy', async () => {
    const c = await funded(6000);
    const r = await send(c, [{ t: 'bj', op: 'deal', bet: 100 }]);
    expect(r.data.results[0]).toMatchObject({ ok: false, err: 'bad_action' });
    expect((await wallet(c)).cents).toBe(6000);
  });

  it('refuses the retired poker bank act', async () => {
    const c = await funded(6000);
    await send(c, [{ t: 'spend', c: 3000 }]);
    const r = await send(c, [
      { t: 'poker', op: 'in', tb: 'room-x/pk', c: 3001 },
    ]);
    expect(r.data.results.map((x) => x.err)).toEqual(['bad_action']);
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

  afterEach(() => vi.useRealTimers());
  const T0 = gameMs(12);
  const at = (t) => vi.useFakeTimers({ toFake: ['Date'], now: t });
  const clean = (line, extra = {}) => ({ r: 0, f: 1, s: 0, l: 0, t: Math.round(parOf(catchOf(line.id, line.kg)) * 1000), ...extra });
  /** Casts at t, hooks on the bite and lands the catch at par with a clean fight. Returns [cast, hook, land] results. */
  const catchAt = async (c, t, cast = {}, q = {}) => {
    at(t);
    const line = (await send(c, [{ t: 'cast', zone: 'tower', d: 4, ...cast }])).data.results[0].line;
    at(t + line.b.at);
    const hook = (await send(c, [{ t: 'hook', r: 0 }])).data.results[0];
    at(t + line.b.at + parOf(catchOf(line.id, line.kg)) * 1000 + 20);
    const land = (await send(c, [{ t: 'land', won: true, q: clean(line, q) }])).data.results[0];
    return [line, hook, land];
  };

  it('rolls the catch on the server and ignores the catch the client claims', async () => {
    const c = await signedIn();
    at(T0);
    const cast = await send(c, [{ t: 'cast', zone: 'acadia', d: 4 }]);
    const line = cast.data.results[0].line;
    expect(line.zone).toBe('acadia');
    const early = await send(c, [{ t: 'land', won: true, line: { id: 'thunderbird', kg: 9, zone: 'acadia', tags: [] } }]);
    expect(early.data.results[0].err).toBe('too_fast');
    const t = T0 + LINE.gap;
    at(t);
    const again = (await send(c, [{ t: 'cast', zone: 'acadia' }])).data.results[0];
    expect(again.ok).toBe(true);
    at(t + again.line.b.at);
    expect((await send(c, [{ t: 'hook', r: 0 }])).data.results[0].ok).toBe(true);
    at(t + again.line.b.at + 30000);
    const landed = await send(c, [{ t: 'land', won: true, line: { id: 'thunderbird', kg: 9, zone: 'acadia', tags: [] } }]);
    const got = landed.data.results[0];
    expect(got.ok).toBe(true);
    expect(got.line.id).not.toBe(undefined);
    const sections = await owned(c);
    expect(sections.fishing.keys.fishbook.total).toBe(1);
    expect(Object.keys(sections.fishing.keys.fishbook.species)).toEqual([got.line.id]);
  });

  it('counts each landed fish for its spot and rod on the profile stats', async () => {
    const c = await signedIn();
    const id = (await c.call('POST', '/api/session')).data.account.id;
    let fish = 0;
    for (let i = 0; i < 4; i++) {
      const [line, , land] = await catchAt(c, T0 + i * 600000);
      expect(land.ok).toBe(true);
      if (FISH[line.id].kind !== 'junk' && FISH[line.id].kind !== 'treasure') fish++;
    }
    const n = async (k) => (await env.DB.prepare('SELECT n FROM player_stats WHERE account_id = ? AND stat = ?').bind(id, k).first('n')) ?? 0;
    expect([await n('zone:tower'), await n('rod:starter')]).toEqual([fish, fish]);
  });

  it('refuses a land with no cast, a replayed land and casts faster than a line can be thrown', async () => {
    const c = await signedIn();
    expect((await send(c, [{ t: 'land', won: true, line: { id: 'perch', kg: 0.2, zone: 'acadia', tags: [] } }])).data.results[0].err).toBe('no_line');
    const r = await send(c, [{ t: 'cast', zone: 'garden' }, { t: 'cast', zone: 'garden' }, { t: 'cast', zone: 'atlantis' }]);
    expect(r.data.results.map((x) => x.err ?? 'ok')).toEqual(['ok', 'too_fast', 'bad_zone']);
  });

  it('holds a new cast back until the last line could have been reeled in, unless it was landed', async () => {
    const c = await signedIn();
    at(T0);
    const line = (await send(c, [{ t: 'cast', zone: 'tower', perfect: true }])).data.results[0].line;
    at(T0 + LINE.gap + 100);
    expect((await send(c, [{ t: 'cast', zone: 'tower', d: 4 }])).data.results[0].err).toBe('too_fast');
    at(T0 + line.b.at);
    expect((await send(c, [{ t: 'hook', r: 0 }])).data.results[0].ok).toBe(true);
    at(T0 + line.b.at + 30000);
    expect((await send(c, [{ t: 'land', won: true }])).data.results[0].ok).toBe(true);
    const t = T0 + line.b.at + 30000;
    expect((await send(c, [{ t: 'cast', zone: 'tower', d: 4 }])).data.results[0].ok).toBe(true);
    at(t + LINE.gap + 100);
    expect((await send(c, [{ t: 'land', won: false }])).data.results[0].ok).toBe(true);
    expect((await send(c, [{ t: 'cast', zone: 'tower', d: 4 }])).data.results[0].ok).toBe(true);
  });

  it('charges the wind-in from when a line is given up, so putting the rod away and recasting does not skip it', async () => {
    const c = await signedIn(), full = (LINE.far / LINE.reel) * 1000 * LINE.slack;
    at(T0);
    expect((await send(c, [{ t: 'cast', zone: 'tower', perfect: true }])).data.results[0].ok).toBe(true);
    const t = T0 + full + 10000;
    at(t);
    const [off, again] = (await send(c, [{ t: 'reelin' }, { t: 'cast', zone: 'tower', d: 4 }])).data.results;
    expect(again.err).toBe('too_fast');
    expect(off).toMatchObject({ ok: true, free: t + full });
    at(t + full - 1);
    expect((await send(c, [{ t: 'cast', zone: 'tower', d: 4 }])).data.results[0]).toMatchObject({ err: 'too_fast', free: t + full });
    at(t + full);
    expect((await send(c, [{ t: 'cast', zone: 'tower', d: 4 }])).data.results[0].ok).toBe(true);
  });

  it('charges only the line still out when it is reeled to the bank, and the whole cast after a missed bite', async () => {
    const c = await signedIn(), wm = (1000 * LINE.slack) / LINE.reel, full = LINE.far * wm;
    at(T0);
    expect((await send(c, [{ t: 'cast', zone: 'tower', perfect: true }])).data.results[0].ok).toBe(true);
    let t = T0 + full + 10000;
    at(t);
    expect((await send(c, [{ t: 'reelin', left: 4 }])).data.results[0].free).toBe(t + 4 * wm);
    at((t += 4 * wm));
    const line = (await send(c, [{ t: 'cast', zone: 'tower', perfect: true }])).data.results[0].line;
    expect(line).toBeTruthy();
    at((t += line.b.at + 10));
    expect((await send(c, [{ t: 'miss' }])).data.results[0].free).toBe(t + full);
    at(t + full - 1);
    expect((await send(c, [{ t: 'cast', zone: 'tower', d: 4 }])).data.results[0].err).toBe('too_fast');
    at(t + full);
    expect((await send(c, [{ t: 'cast', zone: 'tower', d: 4 }])).data.results[0].ok).toBe(true);
  });

  it('charges a line left on the water (a reload mid-fight) the whole wind-in from the next cast', async () => {
    const c = await signedIn(), full = (LINE.far / LINE.reel) * 1000 * LINE.slack;
    at(T0);
    const line = (await send(c, [{ t: 'cast', zone: 'tower', perfect: true }])).data.results[0].line;
    at(T0 + line.b.at);
    expect((await send(c, [{ t: 'hook', r: 0 }])).data.results[0].ok).toBe(true);
    const t = T0 + line.b.at + 10000;
    at(t);
    expect((await send(c, [{ t: 'cast', zone: 'tower', d: 4 }])).data.results[0]).toMatchObject({ err: 'too_fast', free: t + full });
    at(t + full);
    expect((await send(c, [{ t: 'cast', zone: 'tower', d: 4 }])).data.results[0].ok).toBe(true);
  });

  it('rolls the conditions at the server hour: a cast claiming night at noon gets day tags', async () => {
    const c = await signedIn();
    at(T0);
    const line = (await send(c, [{ t: 'cast', zone: 'tower', h: 23, d: 4 }])).data.results[0].line;
    expect(line.tags).toContain('day');
    expect(line.tags).not.toContain('night');
    const c2 = await signedIn();
    at(gameMs(23));
    const night = (await send(c2, [{ t: 'cast', zone: 'tower', h: 12, d: 4 }])).data.results[0].line;
    expect(night.tags).toContain('night');
  });

  it('prices sales at the server hour, not the hour the client claims', async () => {
    const lateNight = gameMs(3), afternoon = gameMs(14);
    const sale = (now) => {
      const s = fresh();
      apply(s, { t: 'stash', it: { k: 'produce', id: 'garlic' }, u: 7 }, { now });
      return apply(s, { t: 'sell', shop: 'farm', us: [7] }, { now }).c;
    };
    expect(sale(afternoon)).toBeGreaterThan(sale(lateNight));
    const c = await signedIn();
    at(lateNight);
    await send(c, [{ t: 'stash', it: { k: 'produce', id: 'garlic' }, u: 7 }]);
    const sold = (await send(c, [{ t: 'sell', shop: 'farm', us: [7], h: 14 }])).data.results[0];
    expect(sold.c).toBe(sale(lateNight));
  });

  it('rejects a hook before the bite the server rolled, which loses the bait', async () => {
    const c = await signedIn();
    at(T0);
    const line = (await send(c, [{ t: 'cast', zone: 'tower', d: 4 }])).data.results[0].line;
    expect(line.b.at).toBeGreaterThan(LINE.lag + 300);
    at(T0 + (line.b.nib[0] ?? line.b.at - LINE.lag - 300));
    expect((await send(c, [{ t: 'hook', r: 0 }])).data.results[0].err).toBe('early');
    at(T0 + line.b.at + 30000);
    expect((await send(c, [{ t: 'land', won: true }])).data.results[0].err).toBe('no_line');
  });

  it('lands only a hooked fish, and no faster than par allows', async () => {
    const c = await signedIn();
    at(T0);
    const line = (await send(c, [{ t: 'cast', zone: 'tower', d: 4 }])).data.results[0].line;
    at(T0 + line.b.at + 5000);
    expect((await send(c, [{ t: 'land', won: true }])).data.results[0].err).toBe('no_hook');
    const t = T0 + 60000;
    at(t);
    const next = (await send(c, [{ t: 'cast', zone: 'tower', d: 4 }])).data.results[0].line;
    at(t + next.b.at + LINE.slow + next.b.win + 1);
    expect((await send(c, [{ t: 'hook', r: 0 }])).data.results[0].err).toBe('late');
    const t2 = t + 120000;
    at(t2);
    const third = (await send(c, [{ t: 'cast', zone: 'tower', d: 4 }])).data.results[0].line;
    at(t2 + third.b.at);
    expect((await send(c, [{ t: 'hook', r: 0 }])).data.results[0].ok).toBe(true);
    at(t2 + third.b.at + parOf(catchOf(third.id, third.kg)) * LINE.par * 500);
    expect((await send(c, [{ t: 'land', won: true, q: clean(third) }])).data.results[0].err).toBe('too_fast');
  });

  it('grades a clean catch, stamps its grade and records Excellent catches toward mastery', async () => {
    const c = await signedIn();
    for (let i = 0, t = T0; i < 12; i++, t += 120000) {
      const [line, hook, land] = await catchAt(c, t);
      expect(hook.ok).toBe(true);
      expect(land.ok).toBe(true);
      const it = FISH[line.id];
      if (it.kind === 'junk' || it.kind === 'treasure') {
        expect(land.g).toBe(0);
        continue;
      }
      expect(land.g).toBe(3);
      if (!it.release) expect(land.item.q).toBe(3);
      at(t + 60000);
      const book = (await owned(c)).fishing.keys.fishbook.species[line.id];
      expect(book.g).toBe(3);
      expect(book.x).toBeGreaterThan(0);
      const [, , sloppy] = await catchAt(c, t + 61000, {}, { f: 0.4, s: 3, l: 4 });
      expect(sloppy.g).toBe(0);
      return;
    }
    throw new Error('no gradable catch in 12 casts');
  }, 20000);

  it('rolls a rare ambush on the server: a won fight puts a Legendary on the line, and the first catch is gone', () => {
    const veteran = () => { const s = fresh(); s.fishbook.total = AMBUSH.after; return s; };
    const cast = (s, meter, rand, a = {}) => apply(s, { t: 'cast', zone: 'tower', d: 4, ...a }, { now: T0, meter, rand, server: true }).line;
    expect(cast(fresh(), {}, () => 0).am).toBe(undefined);
    expect(cast(fresh(), {}, seeded(1), { amb: 1 }).am).toBe(undefined);
    let s, meter, line;
    for (let seed = 1; seed < 5000 && FISH[line?.am?.id]?.tier !== 4; seed++) { s = veteran(); meter = {}; line = cast(s, meter, seeded(seed)); }
    expect(FISH[line.am.id].tier).toBe(4);
    expect(FISH[line.id].tier).toBeLessThan(4);
    let now = T0 + line.b.at;
    expect(apply(s, { t: 'hook', r: 0 }, { now, meter, server: true }).ok).toBe(true);
    now += parOf(catchOf(line.id, line.kg)) * 1000 + 20;
    const took = apply(s, { t: 'land', won: true, q: clean(line) }, { now, meter, server: true });
    expect(took).toMatchObject({ ok: true, ambush: { id: line.am.id, kg: line.am.kg, amb: line.id, hk: now + AMBUSH.beat } });
    expect(s.fishbook.total).toBe(AMBUSH.after);
    expect(meter.line.id).toBe(line.am.id);
    expect(apply(s, { t: 'hook', r: 0 }, { now, meter, server: true }).err).toBe('no_line');
    const legend = meter.line;
    now += AMBUSH.beat + parOf(catchOf(legend.id, legend.kg)) * 1000 + 20;
    const landed = apply(s, { t: 'land', won: true, q: clean(legend) }, { now, meter, server: true });
    expect(landed.ok && landed.g).toBe(3);
    expect(Object.keys(s.fishbook.species)).toEqual([legend.id]);
    expect(catchEvent('x', landed.line)).toEqual({ kind: 'fish', account: 'x', id: legend.id, shiny: legend.shiny, kg: expect.any(Number), amb: 1 });
    const s2 = veteran(), m2 = {};
    m2.line = { ...took.ambush };
    expect(apply(s2, { t: 'land', won: false }, { now, meter: m2, server: true })).toEqual({ ok: true, sk: 0 });
    expect(s2.fishbook.total).toBe(AMBUSH.after);
  });

  it('grades competent play Great at every tier, Legendary included, and keeps sloppy play ungraded', () => {
    const competent = [[1, 0, 1.02], [1, 0, 1.01], [0.88, 0, 1.31], [0.78, 0, 2.06], [0.57, 1, 3.2]];
    competent.forEach(([fight, slack, over], tier) => {
      const it = Object.values(FISH).find((x) => x.tier === tier && x.kind === 'fish'), c = catchOf(it.id, it.kg[0]), win = TEMPERS[temperOf(it)].win;
      expect(gradeOf(c, { hook: 0.3, win, fight, slack, reel: parOf(c) * over })).toBeGreaterThanOrEqual(2);
      expect(gradeOf(c, { hook: win, win, fight: 0.3, snaps: 3, slack: 4, reel: parOf(c) * 7 })).toBe(0);
    });
  });

  it('builds a streak from Great or better catches, caps its luck and resets it on a sloppy catch or a lost fish', () => {
    const s = fresh(), meter = {}, rand = seeded(5);
    let now = T0, want = 0;
    const one = (q) => {
      const line = apply(s, { t: 'cast', zone: 'tower', d: 4 }, { now, meter, rand, server: true }).line;
      expect(line.sk || 0).toBe(want);
      now += line.b.at;
      expect(apply(s, { t: 'hook', r: 0 }, { now, meter, server: true }).ok).toBe(true);
      now += parOf(catchOf(line.id, line.kg)) * 1000 + 20;
      const r = apply(s, { t: 'land', won: true, q: { ...clean(line), ...q } }, { now, meter, server: true });
      const kind = FISH[line.id].kind;
      if (kind !== 'junk' && kind !== 'treasure') want = r.g >= 2 ? Math.min(STREAK.max, want + 1) : 0;
      expect(r.sk).toBe(want);
      now += 60000;
      return r;
    };
    for (let i = 0; i < 12; i++) one({});
    expect(want).toBe(STREAK.max);
    expect(STREAK.max * STREAK.step).toBeCloseTo(0.25);
    one({});
    expect(meter.sk).toBe(STREAK.max);
    while (want) one({ f: 0.3, s: 4, l: 4 });
    expect(meter.sk).toBe(0);
    for (let i = 0; i < 6 && want < 2; i++) one({});
    apply(s, { t: 'cast', zone: 'tower', d: 4 }, { now, meter, rand, server: true });
    now += 5000;
    expect(apply(s, { t: 'land', won: false }, { now, meter, server: true })).toMatchObject({ ok: true, sk: 0 });
    expect(meter.sk).toBe(0);
  });

  it('prices a catch by its grade: Nice, Great and Excellent are worth 5, 15 and 30% more', () => {
    const items = [0, 1, 2, 3].map((q, i) => ({ k: 'catch', id: 'lingcod', kg: 12, u: i + 1, at: 0, ...(q ? { q } : {}) }));
    const s = cleanState({ backpack: { items } });
    expect(s.backpack.items.map((e) => e.q ?? 0)).toEqual([0, 1, 2, 3]);
    const base = price(items[0]);
    for (const q of [1, 2, 3]) expect(Math.abs(price(items[q]) - base * GRADE_PAY[q])).toBeLessThanOrEqual(1);
    const sold = [1, 2, 3, 4].map((u) => apply(s, { t: 'sell', shop: 'fish', us: [u] }, { now: T0 + u * 86400000 * 7 }).c);
    for (const q of [1, 2, 3]) expect(sold[q] / sold[0]).toBeCloseTo(GRADE_PAY[q], 2);
    expect(cleanState({ backpack: { items: [{ k: 'catch', id: 'lingcod', kg: 12, q: 7, u: 1 }] } }).backpack.items[0].q).toBeUndefined();
  });

  it('winds a full cast in within 4 s and allows the next cast once that time has passed', async () => {
    expect(LINE.far / LINE.reel).toBe(4);
    const c = await signedIn();
    expect((await send(c, [{ t: 'cast', zone: 'tower', perfect: true }, { t: 'reelin' }])).data.results.map((r) => r.ok)).toEqual([true, true]);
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
    expect(a.kg).toBeLessThanOrEqual(spec.kg[1] * 1.25);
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
      farm: { v: 1, keys: { plots: { x: { crop: 'radish', stage: 9, at: 0 } }, orders: { done: { '0:1': 1 } }, farm: { best: 3 } } },
    };
    const r = await c.call('PUT', '/api/save', { body: { v: 2, sections: forged }, headers: { 'If-Match': '"' + r0.data.version + '"' } });
    expect(r.status).toBe(200);
    const s = await owned(c);
    expect(s.fishing.keys).toEqual({ fishbook: { v: 1, total: 0, species: {} }, fishstashed: 1 });
    expect(s.fungi.keys.fungi.count).toBe(1);
    expect(s.fungi.keys.cultivatedFungi).toEqual([]);
    expect(s.farm.keys).toEqual({ plots: {}, orders: { done: {} }, farm: { best: 3 } });
  });
});

describe('payout caps at an honest pace', () => {
  const run = (minutes, every, act, { from = 0, ...opts } = {}) => {
    const s = fresh(), meter = {}, out = [];
    for (let t = from; t <= from + minutes * 60e3; t += every * 1000) out.push(apply(s, act(t), { now: t, meter, ...opts }));
    return out;
  };

  it('pays every run in full at the fastest honest pace for each activity', () => {
    for (const [src, every] of [['cairn', 75], ['stormwall', 45], ['trail6', 42], ['pong', 42]]) {
      const paid = run(30, every, () => ({ t: 'earn', src, c: PAYOUTS[src].max }));
      expect(paid.every((r) => r.ok && !r.clipped), src).toBe(true);
    }
  });

  it('accepts a lucky foraging run, every species in turn every 30 s, and the largest find there is', () => {
    const wild = FUNGI.filter((f) => !f.cultivated);
    let from = 6 * 3600000;
    while (!rainedBetween(from - 3600000, from)) from += 6 * 3600000;
    const finds = run(18, 30, (t) => ({ t: 'forage', id: wild[((t - from) / 30e3) % wild.length].id }), { rand: () => 0.5, from });
    expect(finds.every((r) => r.ok)).toBe(true);
    expect(run(0, 1, () => ({ t: 'forage', id: 'thunderbird' }), { rand: () => 1, from })[0].ok).toBe(true);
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
  const cast = async (to, from, d = 32) => (await send(await signedIn(), [{ t: 'cast', zone: from ? offshoreZone(...from) : 'tower', perfect: d === 32, d, at: to, p: from }])).data.results[0].line;

  it('hooks the frenzy fish for a cast thrown into it from within reach', async () => {
    const { f, t } = frenzy();
    at(t);
    const line = await cast([f.x, f.z], [f.x - 32, f.z]);
    expect(line).toMatchObject({ fz: f.id, id: f.item.id, zone: f.zone });
  });

  it('ignores a forged frenzy cast whose thrower is out of reach', async () => {
    const { f, t } = frenzy();
    at(t);
    expect((await cast([f.x, f.z], [f.x - 200, f.z]))?.fz).toBeUndefined();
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

describe('weather on POST /api/econ', () => {
  afterEach(() => vi.useRealTimers());
  const castIn = async (t, wx) => {
    vi.useFakeTimers({ toFake: ['Date'], now: t });
    const r = await send(await signedIn(), [{ t: 'cast', zone: 'tower', wx, d: 4 }]);
    vi.useRealTimers();
    return r.data.results[0].line.tags;
  };
  const when = (kind) => {
    for (let t = gameMs(12, 40); ; t += 600000) if (weatherAt(t).kind === kind) return t;
  };

  it('rolls casts in the weather the game schedules, not the weather the client claims', async () => {
    const fog = await castIn(when('fog'), 'clear');
    expect(fog).toContain('fog');
    const clear = await castIn(when('clear'), 'fog');
    expect(clear).not.toContain('fog');
    expect(clear).not.toContain('rain');
  });

  it('lets rain-only mushrooms be picked only in a spawn window that saw rain', async () => {
    const WINDOW = 21600000;
    const pick = async (t) => {
      vi.useFakeTimers({ toFake: ['Date'], now: t });
      const r = await send(await signedIn(), [{ t: 'forage', id: 'thunderbird', rain: true }]);
      vi.useRealTimers();
      return r.data.results[0];
    };
    let wet = Math.ceil(gameMs(12, 40) / WINDOW) * WINDOW, dry = wet;
    while (!rainedBetween(wet - 3600000, wet + 3600000)) wet += WINDOW;
    while (rainedBetween(dry - 3600000, dry + WINDOW)) dry += WINDOW;
    expect((await pick(wet + 3600000)).ok).toBe(true);
    expect((await pick(dry + 4 * 3600000)).err).toBe('no_rain');
  });
});

describe('farm market orders', () => {
  const noon = Date.UTC(2026, 0, 12, 20);
  afterEach(() => vi.useRealTimers());

  const bagFor = (o, now) => {
    if (o.kind === 'produce') {
      const s = fresh();
      for (const x of o.need) for (let n = 0; n < x.n; n++) expect(apply(s, { t: 'stash', it: { k: 'produce', id: x.id } }, { now }).ok).toBe(true);
      return s;
    }
    const item = o.kind === 'basket' ? { k: 'basket', id: 'farm', items: Array.from({ length: o.min }, (_, i) => ['kale', 'cabbage', 'leek', 'garlic', 'carrots', 'lettuce'][i % o.kinds]) }
      : { k: 'garden', id: o.cat === 'Flowers' ? 'aster' : o.tier >= 2 ? 'corn' : 'radish', v: 0.2 };
    return cleanState({ backpack: { next: 2, items: [{ ...item, u: 1, at: now }] } });
  };

  it('is the same for everyone in a window and asks only for what can be picked or grown', () => {
    for (let slot = 0; slot < SLOTS.length; slot++) {
      const win = windowOf(slot, noon);
      expect(orderAt(slot, win)).toEqual(orderAt(slot, win));
    }
    const pick = orderAt(0, windowOf(0, noon));
    expect(new Set(pick.need.map((x) => x.id)).size).toBe(pick.need.length);
  });

  it('pays the shop price times the slot rate, once per window', () => {
    for (let slot = 0; slot < SLOTS.length; slot++) {
      const o = orderAt(slot, windowOf(slot, noon)), s = bagFor(o, noon), list = pickFor(o, s.backpack.items);
      expect(list).not.toBe(null);
      expect(satisfies(o, list)).toBe(true);
      const r = apply(s, { t: 'order', slot, us: list.map((e) => e.u) }, { now: noon });
      expect(r).toMatchObject({ ok: true, c: payOf(o, list) });
      expect(s.wallet.cents).toBe(r.c);
      expect(s.orders.done[keyOf(slot, o.win)]).toBe(1);
      expect(s.backpack.items).toHaveLength(0);
      const s2 = bagFor(o, noon);
      s2.orders = s.orders;
      expect(apply(s2, { t: 'order', slot, us: pickFor(o, s2.backpack.items).map((e) => e.u) }, { now: noon })).toEqual({ ok: false, err: 'done' });
    }
  });

  it('refuses items that do not fill the order, and a window that moved on', () => {
    const o = orderAt(0, windowOf(0, noon)), s = bagFor(o, noon);
    const us = s.backpack.items.map((e) => e.u);
    expect(apply(s, { t: 'order', slot: 0, us: us.slice(1) }, { now: noon }).err).toBe('bad_item');
    expect(apply(s, { t: 'order', slot: 0, us: [...us, 999] }, { now: noon }).err).toBe('bad_item');
    expect(apply(s, { t: 'order', slot: 9, us }, { now: noon }).err).toBe('bad_item');
    expect(apply(s, { t: 'order', slot: 0, us }, { now: noon + SLOTS[0].len }).err).toBe('bad_item');
    expect(s.wallet.cents).toBe(0);
  });

  it('forgets filled orders from earlier windows and holds payouts to a meter', () => {
    const o = orderAt(0, windowOf(0, noon)), s = bagFor(o, noon);
    s.orders.done['0:1'] = 1;
    const meter = { pay: { order: { at: noon, left: 0 } } };
    expect(apply(s, { t: 'order', slot: 0, us: s.backpack.items.map((e) => e.u) }, { now: noon, meter })).toEqual({ ok: false, err: 'too_fast' });
    expect(s.backpack.items.length).toBeGreaterThan(0);
    expect(apply(s, { t: 'order', slot: 0, us: s.backpack.items.map((e) => e.u) }, { now: noon })).toMatchObject({ ok: true });
    expect(Object.keys(s.orders.done)).toEqual([keyOf(0, o.win)]);
  });

  it('keeps the filled orders on the server and ignores a forged save', async () => {
    const c = await signedIn();
    vi.useFakeTimers({ toFake: ['Date'], now: noon });
    const o = orderAt(0, windowOf(0, noon));
    const stash = await send(c, o.need.flatMap((x) => Array.from({ length: x.n }, () => ({ t: 'stash', it: { k: 'produce', id: x.id } }))));
    const us = stash.data.results.map((x) => x.item.u);
    const r = await send(c, [{ t: 'order', slot: 0, us }, { t: 'order', slot: 0, us }]);
    expect(r.data.results.map((x) => x.err ?? 'ok')).toEqual(['ok', 'done']);
    expect(r.data.sections.farm.keys.orders.done[keyOf(0, o.win)]).toBe(1);
    expect((await wallet(c)).cents).toBe(r.data.results[0].c);
  });
});

describe('the fishing streak in /api/econ answers', () => {
  it('answers every batch with the server streak, so a reload learns it and a lost fish shows 0 at once', async () => {
    const c = await funded(6000);
    expect((await send(c, [])).data.sk).toBe(0);
    const id = (await c.call('POST', '/api/session')).data.account.id;
    const data = JSON.parse(await env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(id).first('data'));
    data.econ.meter.sk = 6;
    data.econ.meter.line = { id: 'coho', kg: 2, zone: 'tower', tags: [], at: 0, rod: 'glass' };
    await env.DB.prepare('UPDATE saves SET data = ? WHERE account_id = ?').bind(JSON.stringify(data), id).run();
    expect((await send(c, [])).data.sk).toBe(6);
    const lost = await send(c, [{ t: 'land', won: false }]);
    expect(lost.data.results[0]).toMatchObject({ ok: true, sk: 0 });
    expect(lost.data.sk).toBe(0);
    expect((await send(c, [])).data.sk).toBe(0);
  });
});
