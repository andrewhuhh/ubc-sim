import { env } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import { client } from './helpers.js';
import { cleanState, quote } from '../../src/economy/actions.js';
import { itemWorth, netWorth } from '../../src/economy/worth.js';
import { piecePrice, homeResale } from '../../src/economy/prices.js';
import { SHOPS } from '../../src/activities/shops/shopdata.js';
import { CATALOG, BOXES } from '../../src/player/cosmeticdata.js';
import { tableMove } from '../econ.js';

async function player() {
  const c = client();
  c.id = (await c.call('POST', '/api/session')).data.account.id;
  c.code = (await c.call('GET', '/api/friends')).data.code;
  return c;
}
const earn = (c, n, cents) => c.call('POST', '/api/econ', { body: { cid: 'w', acts: [{ n, t: 'earn', src: 'bluechip', c: cents }] } });
const worth = async (c) => (await c.call('GET', '/api/worth')).data;
const best = (e) => Math.max(0, ...SHOPS.map((shop) => quote(shop, e, 1, 0)));

describe('net worth', () => {
  it('adds the wallet, the best shop price of every item, closet pieces and a bought home, locked items too', () => {
    const piece = CATALOG[0];
    const s = cleanState({
      wallet: { cents: 1234, owned: ['surf'] },
      backpack: { items: [{ k: 'produce', id: 'garlic', u: 1, lk: 1 }, { k: 'catch', id: 'compass', u: 2, bal: 100 }, { k: 'box', id: BOXES[0].id, u: 3 }] },
      home: { unit: 'wesbrook', own: true, items: [{ k: 'produce', id: 'garlic', u: 4 }] },
      closet: { pieces: [{ u: 'pc000001', id: piece.id, w: 0.2 }] },
    });
    expect(s.backpack.items.map((e) => e.k)).toEqual(['produce', 'catch', 'box']);
    expect(s.backpack.items[0].lk).toBe(1);
    const garlic = best({ k: 'produce', id: 'garlic' });
    expect(garlic).toBeGreaterThan(0);
    expect(itemWorth({ k: 'box', id: BOXES[0].id })).toBe(0);
    expect(itemWorth({ k: 'catch', id: 'compass', bal: 100 })).toBe(best({ k: 'catch', id: 'compass', bal: 100 }));
    expect(s.closet.pieces.length).toBe(1);
    const closet = piecePrice(piece, s.closet.pieces[0].w, s.closet.pieces[0].c);
    expect(netWorth(s)).toBe(1234 + 2 * garlic + best({ k: 'catch', id: 'compass', bal: 100 }) + closet + homeResale('wesbrook'));
  });

  it('is kept with every save write, and its peak only rises', async () => {
    const c = await player();
    expect(await worth(c)).toEqual({ worth: 0, peak: 0 });
    await earn(c, 1, 5000);
    expect(await worth(c)).toEqual({ worth: 5000, peak: 5000 });
    expect(await tableMove(env, c.id, 'k1', -3000, 'roulette')).toMatchObject({ ok: true });
    expect(await worth(c)).toEqual({ worth: 2000, peak: 5000 });
    await earn(c, 2, 1000);
    expect(await worth(c)).toEqual({ worth: 3000, peak: 5000 });
    const v = (await c.call('GET', '/api/save')).data.version;
    const put = await c.call('PUT', '/api/save', { headers: { 'If-Match': '"' + v + '"' }, body: { v: 2, sections: { wallet: { v: 1, keys: { wallet: { cents: 9e6 } } } }, worth: 9e6, worth_peak: 9e6 } });
    expect(put.status).toBe(200);
    expect(await worth(c)).toEqual({ worth: 3000, peak: 5000 });
  });

  it('values a save written before the columns existed once, when it is first read', async () => {
    const c = await player();
    await earn(c, 1, 4000);
    await env.DB.prepare('UPDATE saves SET worth = NULL, worth_peak = NULL WHERE account_id = ?').bind(c.id).run();
    expect(await worth(c)).toEqual({ worth: 4000, peak: 4000 });
    expect(await env.DB.prepare('SELECT worth, worth_peak FROM saves WHERE account_id = ?').bind(c.id).first()).toEqual({ worth: 4000, worth_peak: 4000 });
  });

  it('moves both sides of a transfer without raising either peak through escrow', async () => {
    const a = await player(), b = await player();
    await earn(a, 1, 6000);
    await earn(b, 1, 1000);
    await tableMove(env, a.id, 'xfer:1:send', -2500, 'transfer');
    expect(await worth(a)).toEqual({ worth: 3500, peak: 6000 });
    await tableMove(env, b.id, 'xfer:1:take', 2500, 'transfer');
    expect(await worth(b)).toEqual({ worth: 3500, peak: 3500 });
    await tableMove(env, a.id, 'xfer:2:send', -1000, 'transfer');
    await tableMove(env, a.id, 'xfer:2:back', 1000, 'transfer');
    expect(await worth(a)).toEqual({ worth: 3500, peak: 6000 });
  });

  it('shows the peak to anyone and the current net worth only to friends', async () => {
    const a = await player(), b = await player();
    await earn(b, 1, 2000);
    let r = await a.call('GET', '/api/player?code=' + b.code);
    expect(r.data.peak).toBe(2000);
    expect('worth' in r.data).toBe(false);
    await a.call('POST', '/api/friends', { body: { action: 'add', code: b.code } });
    await b.call('POST', '/api/friends', { body: { action: 'accept', code: a.code } });
    r = await a.call('GET', '/api/player?code=' + b.code);
    expect([r.data.worth, r.data.peak]).toEqual([2000, 2000]);
    expect((await b.call('GET', '/api/player?code=' + b.code)).data.worth).toBe(2000);
    expect((await client().call('GET', '/api/worth')).status).toBe(401);
  });

  it('keeps saving without the columns until migration 0014 is applied', async () => {
    const c = await player();
    await env.DB.batch([env.DB.prepare('ALTER TABLE saves DROP COLUMN worth_peak'), env.DB.prepare('ALTER TABLE saves DROP COLUMN worth')]);
    try {
      expect((await earn(c, 1, 700)).status).toBe(200);
      expect((await c.call('GET', '/api/save')).data.data.sections.wallet.keys.wallet.cents).toBe(700);
      expect(await worth(c)).toEqual({});
      const r = await c.call('GET', '/api/player?code=' + c.code);
      expect([r.status, 'peak' in r.data, 'worth' in r.data]).toEqual([200, false, false]);
    } finally {
      await env.DB.batch([env.DB.prepare('ALTER TABLE saves ADD COLUMN worth INTEGER'), env.DB.prepare('ALTER TABLE saves ADD COLUMN worth_peak INTEGER')]);
    }
    expect(await worth(c)).toEqual({ worth: 700, peak: 700 });
  });
});
