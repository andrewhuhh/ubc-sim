// Cosmetic parcels are locked behind the visible Level 1 (standing.js levelsOf: some XP and a revealed Transcript), on the
// real Worker routes: buying (phone and stall, one or ten) and opening are refused with 'level' below it, what an account
// already holds is kept, and the next act after a level-up works at once.
import { env } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import { client, levelUp } from './helpers.js';
import { BOX } from '../../src/player/cosmeticdata.js';
import { BOX_PACK } from '../../src/economy/prices.js';
import { apply, fresh } from '../../src/economy/actions.js';
import { parcelsOpen, PARCEL_LEVEL } from '../../src/net/levelrule.js';

const BOXED = BOX['tidewater-cloth'];
let who = 0;

async function save(id) {
  return JSON.parse(await env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(id).first('data'));
}
async function edit(id, fn) {
  const data = await save(id);
  fn(data.sections);
  await env.DB.prepare('UPDATE saves SET data = ?, version = version + 1 WHERE account_id = ?').bind(JSON.stringify(data), id).run();
}
const snap = async (id) => {
  const s = (await save(id)).sections;
  return { cents: s.wallet.keys.wallet.cents, items: s.backpack.keys.backpack.items.map((x) => x.k + ':' + x.id), pieces: s.closet?.keys.closet.pieces.length ?? 0 };
};

/** A fresh account with `cents`, `held` unopened parcels (as a study session leaves them) and a level state: `xp` activity XP, `back` a revealed Transcript. */
async function player({ cents = 100000, held = 0, xp = 0, back = false } = {}) {
  const p = client(), name = 'Gate' + who++;
  p.id = (await p.call('POST', '/api/session')).data.account.id;
  await p.call('PUT', '/api/profile', { body: { name } });
  await p.call('POST', '/api/econ', { body: { cid: 'seed' + name, acts: [{ n: 1, t: 'earn', src: 'bluechip', c: 100 }] } });
  await edit(p.id, (s) => {
    s.wallet.keys.wallet.cents = cents;
    const bag = s.backpack.keys.backpack;
    for (let i = 0; i < held; i++) bag.items.push({ k: 'box', id: BOXED.id, u: bag.next++, at: 1 });
  });
  if (xp) await env.DB.prepare('INSERT INTO activity_totals (account_id, xp) VALUES (?, ?) ON CONFLICT(account_id) DO UPDATE SET xp = ?').bind(p.id, xp, xp).run();
  if (back) await env.DB.prepare('UPDATE accounts SET returned_at = 1 WHERE id = ?').bind(p.id).run();
  let n = 1;
  p.act = async (a) => (await p.call('POST', '/api/econ', { body: { cid: 'gate' + name, acts: [{ n: n++, ...a }] } })).data.results[0];
  return p;
}

describe('the parcel level rule', () => {
  it('opens at the visible Level 1 and not at a level nobody shows (0)', () => {
    expect(PARCEL_LEVEL).toBe(1);
    expect([undefined, null, NaN, 0, 0.5].map(parcelsOpen)).toEqual([false, false, false, false, false]);
    expect([1, 2, 40].map(parcelsOpen)).toEqual([true, true, true]);
  });

  it('is decided by the economy rules: boxbuy and open refuse with level while closed and change nothing', () => {
    const s = fresh();
    s.wallet.cents = 100000;
    const before = JSON.stringify(s);
    for (const a of [{ t: 'boxbuy', shop: 'phone', id: BOXED.id }, { t: 'boxbuy', shop: BOXED.shop, id: BOXED.id }, { t: 'boxbuy', shop: 'phone', id: BOXED.id, qty: BOX_PACK }, { t: 'open', u: 1 }]) {
      expect(apply(s, a, { now: 1, server: true, shop: true, parcels: false })).toEqual({ ok: false, err: 'level' });
    }
    expect(JSON.stringify(s)).toBe(before);
    expect(apply(s, { t: 'boxbuy', shop: 'phone', id: BOXED.id }, { now: 1, server: true, shop: true, parcels: true }).ok).toBe(true);
  });
});

describe('Level 0 on the server', () => {
  for (const [what, setup] of [
    ['a new account', {}],
    ['XP before the Transcript is revealed', { xp: 240 }],
    ['a revealed Transcript with no XP', { back: true }],
  ]) {
    it('refuses every buy and open for ' + what + ', and keeps what it holds', async () => {
      const a = await player({ ...setup, held: 2 });
      const before = await snap(a.id);
      expect(await a.act({ t: 'boxbuy', shop: 'phone', id: BOXED.id })).toMatchObject({ ok: false, err: 'level' });
      expect(await a.act({ t: 'boxbuy', shop: BOXED.shop, id: BOXED.id })).toMatchObject({ ok: false, err: 'level' });
      expect(await a.act({ t: 'boxbuy', shop: 'phone', id: BOXED.id, qty: BOX_PACK })).toMatchObject({ ok: false, err: 'level' });
      const held = (await save(a.id)).sections.backpack.keys.backpack.items.find((x) => x.k === 'box');
      expect(await a.act({ t: 'open', u: held.u })).toMatchObject({ ok: false, err: 'level' });
      expect(await snap(a.id)).toEqual(before);
    });
  }

  it('leaves everything else in the same batch alone', async () => {
    const a = await player({ cents: 5000 });
    const r = await a.call('POST', '/api/econ', { body: { cid: 'mix' + a.id, acts: [{ n: 1, t: 'boxbuy', shop: 'phone', id: BOXED.id }, { n: 2, t: 'earn', src: 'bluechip', c: 100 }, { n: 3, t: 'bagbuy', shop: 'bookstore' }] } });
    expect(r.data.results[0]).toMatchObject({ ok: false, err: 'level' });
    expect(r.data.results[1].err).not.toBe('level');
    expect(r.data.results[2].err).not.toBe('level');
  });
});

describe('Level 1 on the server', () => {
  it('buys singly and by ten and opens, at once after the level comes', async () => {
    const a = await player({ held: 1, xp: 0, back: true });
    const first = (await save(a.id)).sections.backpack.keys.backpack.items.find((x) => x.k === 'box');
    expect((await a.act({ t: 'open', u: first.u })).err).toBe('level');
    await env.DB.prepare('INSERT INTO activity_totals (account_id, xp) VALUES (?, 4) ON CONFLICT(account_id) DO UPDATE SET xp = xp + 4').bind(a.id).run();
    expect(await a.act({ t: 'open', u: first.u })).toMatchObject({ ok: true, out: { box: BOXED.id } });
    expect(await a.act({ t: 'boxbuy', shop: 'phone', id: BOXED.id })).toMatchObject({ ok: true, item: { k: 'box', id: BOXED.id } });
    expect(await a.act({ t: 'boxbuy', shop: BOXED.shop, id: BOXED.id })).toMatchObject({ ok: true });
    const pack = await a.act({ t: 'boxbuy', shop: 'phone', id: BOXED.id, qty: BOX_PACK });
    expect(pack.ok).toBe(true);
    expect(pack.boxes).toHaveLength(BOX_PACK);
  });

  it('opens what a level-0 account was left with, such as a study session reward', async () => {
    const a = await player({ cents: 0 });
    const now = Date.now(), dur = 25 * 60000;
    await env.DB.prepare('INSERT INTO study (account_id, started_at, dur, beat_at) VALUES (?, ?, ?, ?)').bind(a.id, now - dur - 1, dur, now).run();
    const done = await a.call('POST', '/api/study', { body: { action: 'finish' } });
    const boxes = done.data.reward.boxes;
    expect(boxes.length).toBeGreaterThan(0);
    const bag = (await save(a.id)).sections.backpack.keys.backpack.items.filter((x) => x.k === 'box');
    expect(bag.map((x) => x.id).sort()).toEqual([...boxes].sort());
    expect((await a.act({ t: 'open', u: bag[0].u })).err).toBe('level');
    expect((await save(a.id)).sections.backpack.keys.backpack.items.filter((x) => x.k === 'box')).toHaveLength(boxes.length);
    await levelUp(a.id);
    expect(await a.act({ t: 'open', u: bag[0].u })).toMatchObject({ ok: true });
  });
});
