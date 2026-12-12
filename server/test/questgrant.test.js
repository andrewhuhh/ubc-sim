import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { client, established } from './helpers.js';
import { env } from 'cloudflare:test';
import { grantPiece } from '../econ.js';
import { PIECE } from '../../src/player/cosmeticdata.js';
import { apply, fresh, cleanState } from '../../src/economy/actions.js';
import { cleanCloset, PIECES_MAX, QUEST_MAX } from '../../src/economy/closet.js';
import { pieceBound } from '../../src/economy/prices.js';
import { netWorth } from '../../src/economy/worth.js';

const T0 = Date.UTC(2026, 11, 12, 18);
const BOUND = 'test.quest-scarf', TRADE = 'test.quest-pin', PLAIN = 'tidewater.windbreaker.solid.kelp';

beforeAll(() => {
  PIECE[BOUND] = { id: BOUND, box: 'test', band: 2, slot: 'acc', name: 'Quest Scarf', base: 'scarf', pattern: 'solid', c: ['#f2a900', '#002145'], trim: null, src: 'quest' };
  PIECE[TRADE] = { ...PIECE[BOUND], id: TRADE, name: 'Quest Pin', trade: true };
});
afterAll(() => {
  delete PIECE[BOUND];
  delete PIECE[TRADE];
});

async function player() {
  const c = client();
  c.id = (await c.call('POST', '/api/session')).data.account.id;
  await established(c.id);
  return c;
}
const closet = async (c) => (await c.call('GET', '/api/save')).data.data?.sections.closet?.keys.closet.pieces ?? [];
const book = async (c) => JSON.parse((await env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(c.id).first('data'))).econ;

describe('grantPiece', () => {
  it('grants a quest piece once per account and key, answering the same instance on a retry', async () => {
    const c = await player();
    const first = await grantPiece(env, c.id, 'homecoming-2026:scarf', BOUND, {}, T0);
    expect(first).toMatchObject({ id: BOUND, new: true });
    expect(await grantPiece(env, c.id, 'homecoming-2026:scarf', BOUND, {}, T0 + 1000)).toEqual({ ...first, new: false });
    const mine = await closet(c);
    expect(mine.filter((x) => x.id === BOUND)).toEqual([expect.objectContaining({ u: first.u, q: 'homecoming-2026:scarf', at: T0 })]);
    const other = await player();
    expect(await grantPiece(env, other.id, 'homecoming-2026:scarf', BOUND, {}, T0)).toMatchObject({ new: true });
  });

  it('gives a second key its own instance', async () => {
    const c = await player();
    const a = await grantPiece(env, c.id, 'q1:scarf', BOUND, {}, T0), b = await grantPiece(env, c.id, 'q2:scarf', BOUND, {}, T0);
    expect(a.u).not.toBe(b.u);
    expect((await closet(c)).length).toBe(2);
  });

  it('refuses a piece that is not a quest piece and a bad key', async () => {
    const c = await player();
    await expect(grantPiece(env, c.id, 'q:x', PLAIN, {}, T0)).rejects.toThrow(/not a quest piece/);
    await expect(grantPiece(env, c.id, 'Bad Key', BOUND, {}, T0)).rejects.toThrow(/bad key/);
    expect(await closet(c)).toEqual([]);
  });

  it('keeps the key of a tradable piece in the econ book, so selling it never earns a second', async () => {
    const c = await player();
    const got = await grantPiece(env, c.id, 'q:pin', TRADE, {}, T0);
    expect((await book(c)).quests).toEqual(['q:pin']);
    const sold = await c.call('POST', '/api/econ', { body: { cid: 'testcid1', acts: [{ n: 1, t: 'piecesell', shop: 'chef', us: [got.u] }] } });
    expect(sold.status).toBe(200);
    expect((await closet(c)).some((x) => x.u === got.u)).toBe(false);
    expect(await grantPiece(env, c.id, 'q:pin', TRADE, {}, T0)).toEqual({ u: null, id: TRADE, new: false });
    expect(await closet(c)).toEqual([]);
  });
});

describe('bound quest pieces', () => {
  const state = (pieces) => cleanState({ ...fresh(), closet: { v: 2, pieces } });

  it('are bound unless the piece says trade', () => {
    expect(pieceBound(PIECE[BOUND])).toBe(true);
    expect(pieceBound(PIECE[TRADE])).toBe(false);
    expect(pieceBound(PIECE[PLAIN])).toBe(false);
  });

  it('cannot be sold to a shopkeeper and are worth nothing', () => {
    const s = state([{ u: 'abcdefg1', id: BOUND, s: 1, at: 1, q: 'q:scarf' }, { u: 'abcdefg2', id: PLAIN, s: 1, at: 2 }]);
    expect(apply(s, { t: 'piecesell', shop: 'chef', us: ['abcdefg1'] }, { now: T0 })).toMatchObject({ ok: false, err: 'bound' });
    const plainOnly = state([{ u: 'abcdefg2', id: PLAIN, s: 1, at: 2 }]);
    expect(netWorth(s)).toBe(netWorth(plainOnly));
  });

  it('keep their grant key through the save cleaner, and room past the piece cap', () => {
    const many = Array.from({ length: PIECES_MAX }, (_, i) => ({ u: 'p' + String(i).padStart(7, '0'), id: PLAIN, s: 0, at: i }));
    const cl = cleanCloset({ pieces: [...many, { u: 'qqqqqqq1', id: BOUND, s: 3, at: 9e9, q: 'q:scarf' }, { u: 'zzzzzzz1', id: PLAIN, s: 0, at: 1 }] });
    expect(cl.pieces.length).toBe(PIECES_MAX + 1);
    expect(cl.pieces.at(-1)).toMatchObject({ u: 'qqqqqqq1', q: 'q:scarf' });
    expect(cleanCloset({ pieces: [{ u: 'qqqqqqq1', id: BOUND, s: 3, at: 1, q: 'Not A Key' }] }).pieces[0].q).toBeUndefined();
    expect(QUEST_MAX).toBeGreaterThan(0);
  });
});

describe('colourways', () => {
  it('keep a ways index on an owned copy and in a grant', async () => {
    PIECE[BOUND].ways = [['Gold', '#f2a900', '#002145'], ['Navy', '#002145', '#f2a900']];
    try {
      expect(cleanCloset({ pieces: [{ u: 'abcdefg1', id: BOUND, c: 1, s: 0, at: 0 }, { u: 'abcdefg2', id: BOUND, c: 5, s: 0, at: 0 }] }).pieces.map((x) => x.c)).toEqual([1, undefined]);
      const c = await player();
      expect(await grantPiece(env, c.id, 'q:navy', BOUND, { c: 1 }, T0)).toMatchObject({ c: 1, new: true });
    } finally {
      delete PIECE[BOUND].ways;
    }
  });
});
