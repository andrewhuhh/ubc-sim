// Clothing on the Marketplace (AGA-566): a closet piece lists while the Shop is open, keeps its colourway and pattern
// seed through a sale, a delist, a return that waits for closet room and a staff reversal, and gets a new instance id
// wherever it lands.
import { env } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import { client } from './helpers.js';
import { LISTINGS } from '../../src/net/protocol.js';
import { PIECE } from '../../src/player/cosmeticdata.js';
import { pieceShopPrice, marketFee, MARKET } from '../../src/economy/prices.js';
import { PIECES_MAX } from '../../src/economy/closet.js';
import { ensureCode } from '../social.js';

const ORIGIN = 'https://ubcsim.test';
const OPEN = { MARKET_OPEN: '1', SHOP_OPEN: '1' };
const ID = 'campus.pompom-beanie', FLOOR = pieceShopPrice(PIECE[ID]);
const BEANIE = { u: 'beanie01', id: ID, c: 1, s: 417, at: 1 };
let seq = 0;
const nonce = () => 'p' + Date.now().toString(36) + '-' + seq++;
const now = () => Date.now();

async function save(id) {
  return JSON.parse(await env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(id).first('data'));
}
async function edit(id, fn) {
  const data = await save(id);
  fn(data.sections);
  await env.DB.prepare('UPDATE saves SET data = ?, version = version + 1 WHERE account_id = ?').bind(JSON.stringify(data), id).run();
}
const closet = async (id) => (await save(id)).sections.closet?.keys.closet.pieces || [];
const looks = (pieces) => pieces.map(({ id, c, s }) => ({ id, c, s }));
const row = (id) => env.DB.prepare('SELECT * FROM market_listings WHERE id = ?').bind(id).first();

/** A verified, day-old player with c cents and these closet pieces; role a staff role; vars the Worker's flags. */
async function player(name, { c = 0, pieces = [], role = null, vars = OPEN } = {}) {
  const p = client(ORIGIN, vars);
  p.id = (await p.call('POST', '/api/session')).data.account.id;
  await p.call('PUT', '/api/profile', { body: { name } });
  await p.call('POST', '/api/econ', { body: { cid: 'seed', acts: [{ n: 1, t: 'earn', src: 'bluechip', c: 100 }] } });
  await env.DB.prepare('UPDATE accounts SET email = ?, role = ?, created_at = created_at - ? WHERE id = ?').bind(p.id + '@test.ubc', role, LISTINGS.age + 1000, p.id).run();
  await ensureCode(env, p.id);
  await edit(p.id, (sec) => {
    sec.wallet.keys.wallet.cents = c;
    sec.closet = { v: 1, keys: { closet: { v: 2, pieces } } };
  });
  p.post = (body) => p.call('POST', '/api/market', { body });
  p.list = (piece, c2) => p.post({ action: 'list', piece, c: c2, nonce: nonce() });
  p.buy = (r) => p.post({ action: 'buy', id: r.id, c: r.c, nonce: nonce() });
  return p;
}

describe('closet pieces on the Marketplace', () => {
  it('is refused while the Shop is closed', async () => {
    const s = await player('Closed', { pieces: [BEANIE], vars: { MARKET_OPEN: '1', SHOP_OPEN: '0' } });
    const r = await s.list(BEANIE.u, FLOOR);
    expect(r.status).toBe(409);
    expect(r.data.error).toBe('closed');
    expect(looks(await closet(s.id))).toEqual([{ id: ID, c: 1, s: 417 }]);
  });

  it('sells inside the store-price band and the buyer gets the same colourway and seed on a new id', async () => {
    const c = FLOOR * 3, s = await player('Seller', { pieces: [BEANIE] }), b = await player('Buyer', { c });
    expect((await s.list(BEANIE.u, FLOOR - 1)).data).toMatchObject({ error: 'price', lo: FLOOR, hi: FLOOR * MARKET.ceil });
    const l = (await s.list(BEANIE.u, c)).data.row;
    expect(l).toMatchObject({ item: { piece: ID, c: 1, s: 417 }, ref: FLOOR, state: 'open' });
    expect(await closet(s.id)).toEqual([]);
    const got = (await b.buy(l)).data.row;
    expect(got.state).toBe('paid');
    const mine = await closet(b.id);
    expect(looks(mine)).toEqual([{ id: ID, c: 1, s: 417 }]);
    expect(mine[0].u).not.toBe(BEANIE.u);
    expect((await save(s.id)).sections.wallet.keys.wallet.cents).toBe(c - marketFee(c));
    console.log('resale trace sale', JSON.stringify({ listed: l.item, buyer: mine }));
  });

  it('refuses a worn, locked or quest-bound piece, and an unknown id', async () => {
    const scarf = { u: 'scarf001', id: 'homecoming.scarf', s: 3, at: 1, q: 'homecoming-2026:scarf' };
    const s = await player('Picky', { pieces: [BEANIE, { ...BEANIE, u: 'locked01', lk: 1 }, scarf] });
    await s.call('PUT', '/api/profile', { body: { look: { fit: { head: [ID, 1, 0, 417, BEANIE.u] } } } });
    expect((await s.list(BEANIE.u, FLOOR)).data.error).toBe('worn');
    expect((await s.list('locked01', FLOOR)).data.error).toBe('locked');
    expect((await s.list('scarf001', FLOOR)).data.error).toBe('not_listable');
    expect((await s.list('nothere1', FLOOR)).data.error).toBe('bad_item');
    expect(await closet(s.id)).toHaveLength(3);
  });

  it('comes back on a delist in its colourway; a return waits while the closet was filled up, then is claimed', async () => {
    const s = await player('Delister', { pieces: [BEANIE, { ...BEANIE, u: 'beanie02', c: 2, s: 9 }] });
    const a = (await s.list(BEANIE.u, FLOOR)).data.row;
    expect((await s.post({ action: 'delist', id: a.id })).data.row.state).toBe('returned');
    expect(looks(await closet(s.id)).sort((x, y) => x.c - y.c)).toEqual([{ id: ID, c: 1, s: 417 }, { id: ID, c: 2, s: 9 }]);

    const back = await closet(s.id), b2 = back.find((x) => x.c === 2);
    const l = (await s.list(b2.u, FLOOR * 2)).data.row;
    await edit(s.id, (sec) => {
      const list = sec.closet.keys.closet.pieces;
      for (let i = list.length; i < PIECES_MAX; i++) list.push({ u: 'zz' + i.toString(36).padStart(6, '0'), id: 'tidewater.windbreaker.solid.kelp', s: 0, at: 1 });
    });
    expect((await s.post({ action: 'delist', id: l.id })).data.row.state).toBe('returning');
    expect(await row(l.id)).toMatchObject({ state: 'returning', why: 'delisted' });
    expect((await s.post({ action: 'claim', id: l.id })).data.error).toBe('closet');
    await edit(s.id, (sec) => { sec.closet.keys.closet.pieces = sec.closet.keys.closet.pieces.filter((x) => !(x.u.startsWith('zz') && x.at === 1 && x.id !== ID)); });
    expect((await s.post({ action: 'claim', id: l.id })).data.row.state).toBe('returned');
    const end = looks(await closet(s.id)).sort((x, y) => x.c - y.c);
    expect(end).toEqual([{ id: ID, c: 1, s: 417 }, { id: ID, c: 2, s: 9 }]);
    console.log('resale trace delist', JSON.stringify({ listed: l.item, closetFull: 'returning', claimed: end }));
  });

  it('a staff reversal takes the piece from the buyer and gives the seller back the same colourway', async () => {
    const c = FLOOR * 2, s = await player('RevSeller', { pieces: [BEANIE] }), b = await player('RevBuyer', { c });
    const l = (await s.list(BEANIE.u, c)).data.row;
    expect((await b.buy(l)).data.row.state).toBe('paid');
    const mod = await player('Mod', { role: 'mod' });
    const r = await mod.call('POST', '/api/admin/market/reverse', { body: { id: l.id, why: 'scam' } });
    expect(r.data.reversal).toMatchObject({ item: 'back', refund: c, clawed: c - marketFee(c) });
    expect(await closet(b.id)).toEqual([]);
    const back = await closet(s.id);
    expect(looks(back)).toEqual([{ id: ID, c: 1, s: 417 }]);
    const notes = (await s.call('GET', '/api/market/notes')).data.notes;
    expect(notes[0].text).toContain('Pompom Knit Beanie · Cream');
    console.log('resale trace reversal', JSON.stringify({ reversal: r.data.reversal, seller: back, note: notes[0].text }));
  });
  it('a reversal while the seller filled their closet waits, and the claim brings back the same colourway', async () => {
    const c = FLOOR, s = await player('FullSeller', { pieces: [BEANIE] }), b = await player('FullBuyer', { c });
    const l = (await s.list(BEANIE.u, c)).data.row;
    expect((await b.buy(l)).data.row.state).toBe('paid');
    await edit(s.id, (sec) => {
      sec.closet.keys.closet.pieces = Array.from({ length: PIECES_MAX }, (_, i) => ({ u: 'zz' + i.toString(36).padStart(6, '0'), id: 'tidewater.windbreaker.solid.kelp', s: 0, at: 1 }));
    });
    const mod = await player('Mod2', { role: 'mod' });
    expect((await mod.call('POST', '/api/admin/market/reverse', { body: { id: l.id, why: 'mistake' } })).data.reversal.item).toBe('waiting');
    expect(await closet(b.id)).toEqual([]);
    expect((await s.post({ action: 'claim', id: l.id })).data.error).toBe('closet');
    await edit(s.id, (sec) => { sec.closet.keys.closet.pieces = []; });
    expect((await s.post({ action: 'claim', id: l.id })).data.row.state).toBe('returned');
    expect(looks(await closet(s.id))).toEqual([{ id: ID, c: 1, s: 417 }]);
  });
});
