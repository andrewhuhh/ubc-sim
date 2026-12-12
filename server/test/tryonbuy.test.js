// End to end (AGA-566): try a piece on in a non-default colourway, buy it, keep it on, reload; the closet holds that
// colourway and the saved look wears the bought copy.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { env } from 'cloudflare:test';
import { client, established } from './helpers.js';
import { grant } from '../econ.js';
import { PIECE } from '../../src/player/cosmeticdata.js';
import { wearPiece } from '../../src/economy/closet.js';

const ID = 'campus.pompom-beanie';
let was;
beforeAll(() => {
  was = PIECE[ID].src;
  PIECE[ID].src = 'shop';
});
afterAll(() => {
  PIECE[ID].src = was;
});

describe('try on, buy, keep it on, reload', () => {
  it('keeps the bought colourway in the closet and on the saved look', async () => {
    const c = client('https://ubcsim.test', { SHOP_OPEN: '1' });
    c.id = (await c.call('POST', '/api/session')).data.account.id;
    await established(c.id);
    expect(await grant(env, c.id, 'courier', 3000)).toBe(3000);

    const tried = wearPiece({}, [ID, 1, 0, 0, null]);
    const bought = await c.call('POST', '/api/econ', { body: { cid: 'tryonbuy1', acts: [{ n: 1, t: 'piecebuy', id: ID, c: 1 }] } });
    const r = bought.data.results[0];
    expect(r).toMatchObject({ ok: true, c: 1000, out: { piece: { id: ID, c: 1 } } });

    const kept = await c.call('PUT', '/api/profile', { body: { look: { fit: tried } } });
    expect(kept.status).toBe(200);

    const again = (await c.call('POST', '/api/session')).data.account;
    const closet = (await c.call('GET', '/api/save')).data.data.sections.closet.keys.closet.pieces;
    expect(closet).toEqual([expect.objectContaining({ id: ID, c: 1, u: r.out.piece.u })]);
    expect(again.look.fit.head).toEqual([ID, 1, 0, r.out.piece.s, r.out.piece.u]);
    console.log('tryonbuy trace', JSON.stringify({ tried: tried.head, bought: { c: r.c, piece: r.out.piece }, reload: { closet, fit: again.look.fit } }));
  });
});
