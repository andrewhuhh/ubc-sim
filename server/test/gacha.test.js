import { describe, it, expect } from 'vitest';
import { env } from 'cloudflare:test';
import { client } from './helpers.js';
import { apply, fresh, WALLET_MAX } from '../../src/economy/actions.js';
import { rollBox, receive, freshCloset, mintId, legacyId, cleanCloset, fitFromCloset } from '../../src/economy/closet.js';
import { piecePrice } from '../../src/economy/prices.js';
import { SHOPS } from '../../src/activities/shops/shopdata.js';
import { BANDS, BOX, PIECE, CATALOG, WEAR } from '../../src/player/cosmeticdata.js';
import { seeded } from '../../src/activities/fishing/fishloot.js';

const signedIn = async () => {
  const c = client();
  const r = await c.call('POST', '/api/session', { headers: { 'CF-Connecting-IP': '10.7.' + Math.floor(Math.random() * 255) + '.' + Math.floor(Math.random() * 255) } });
  c.id = r.data.account.id;
  return c;
};
let seq = 0;
const send = (c, acts, cid = 'kit') => c.call('POST', '/api/econ', { body: { cid, acts: acts.map((a) => ({ n: ++seq, ...a })) } });
const save = async (c) => (await c.call('GET', '/api/save')).data.data.sections;
const closet = async (c) => (await save(c)).closet.keys.closet;
const cents = async (c) => (await save(c)).wallet.keys.wallet.cents;
const funds = (c, n) => send(c, Array.from({ length: n }, () => ({ t: 'earn', src: 'bluechip', c: 6000 })));
const rich = (c) => send(c, [6000, 6000].map((v) => ({ t: 'earn', src: 'bluechip', c: v })).concat([4000, 4000].map((v) => ({ t: 'earn', src: 'dance', c: v }))));
const TOP = CATALOG.find((p) => p.slot === 'top' && p.band === 2);
const LEG = PIECE['curio.l.dapper'];
const FACULTY = ['tidewater.l.oceanographer', 'harvest.l.agronomist', 'understory.l.forester', 'curio.l.artsmajor', 'tideline.l.kinmajor', 'kitchen.l.labcoat', 'thunderbird.l.redjacket'];
const piece = (u, id, w, extra = {}) => ({ u, id, w, s: 5, at: 1, ...extra });
async function plant(c, sections) {
  const row = await env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(c.id).first();
  const data = JSON.parse(row.data);
  for (const [name, keys] of Object.entries(sections)) data.sections[name] = { v: 1, keys: { ...data.sections[name]?.keys, ...keys } };
  await env.DB.prepare('UPDATE saves SET data = ? WHERE account_id = ?').bind(JSON.stringify(data), c.id).run();
}
const anomalies = (c, kind) => env.DB.prepare('SELECT detail FROM anomalies WHERE kind = ? AND account_id = ?').bind(kind, c.id).all().then((r) => r.results.map((x) => JSON.parse(x.detail)));

describe('cosmetics on POST /api/econ', () => {
  it('sells boxes only at their seller and for money the wallet holds', async () => {
    const c = await signedIn();
    await rich(c);
    const r = await send(c, [
      { t: 'boxbuy', shop: 'fish', id: 'tidewater-cloth', u: 3 },
      { t: 'boxbuy', shop: 'farm', id: 'tidewater-cloth' },
      { t: 'boxbuy', shop: 'fish', id: 'gold-box' },
      { t: 'boxbuy', shop: 'fish', id: 'tidewater-reserve' },
      { t: 'stash', it: { k: 'box', id: 'tidewater-cloth' } },
    ]);
    expect(r.data.results.map((x) => x.err ?? x.c)).toEqual([BOX['tidewater-cloth'].price, 'bad_shop', 'bad_item', 'funds', 'bad_item']);
    expect(r.data.results[0].item).toMatchObject({ k: 'box', id: 'tidewater-cloth', u: 3 });
    const s = await save(c);
    expect(s.wallet.keys.wallet.cents).toBe(20000 - BOX['tidewater-cloth'].price);
    expect(s.backpack.keys.backpack.items.map((x) => x.k)).toEqual(['box']);
  });

  it('rolls the opening on the server into a piece with its own id and ignores a forged roll', async () => {
    const c = await signedIn();
    await rich(c);
    await send(c, [{ t: 'boxbuy', shop: 'fish', id: 'tidewater-cloth', u: 5 }]);
    const r = await send(c, [{ t: 'open', u: 5, id: 'tidewater.l.souwester', c: 4, w: 0, s: 7, band: 5, out: { piece: { id: 'curio.l.dapper' } } }, { t: 'open', u: 5 }, { t: 'open', u: 99 }]);
    expect(r.data.results.map((x) => x.err ?? 'ok')).toEqual(['ok', 'no_box', 'no_box']);
    const { out } = r.data.results[0];
    expect(out.box).toBe('tidewater-cloth');
    expect(out.copies).toBe(1);
    expect(out.piece.u).toMatch(/^[0-9a-z]{8}$/);
    expect(PIECE[out.piece.id].box).toBe('tidewater');
    expect(PIECE[out.piece.id].band).toBeLessThanOrEqual(2);
    expect(out.piece.w).toBeLessThanOrEqual(1);
    const cl = await closet(c);
    expect(cl).toEqual({ v: 2, pieces: [out.piece] });
    expect((await save(c)).backpack.keys.backpack.items).toEqual([]);
  });

  it('keeps every roll, duplicates included, as its own instance', async () => {
    const c = await signedIn();
    await rich(c);
    await plant(c, { closet: { closet: { v: 2, pieces: [piece('aaaaaaaa', TOP.id, 0.2), piece('bbbbbbbb', TOP.id, 0.05)] } } });
    const r = await send(c, Array.from({ length: 6 }, (_, i) => ({ t: 'boxbuy', shop: 'chef', id: 'kitchen-cloth', u: 40 + i })).concat(Array.from({ length: 6 }, (_, i) => ({ t: 'open', u: 40 + i }))));
    const opened = r.data.results.filter((x) => x.out).map((x) => x.out.piece);
    expect(opened.length).toBe(6);
    const cl = await closet(c);
    expect(cl.pieces.slice(0, 2).map((x) => [x.u, x.id, x.w])).toEqual([['aaaaaaaa', TOP.id, 0.2], ['bbbbbbbb', TOP.id, 0.05]]);
    expect(cl.pieces.length).toBe(8);
    expect(new Set(cl.pieces.map((x) => x.u)).size).toBe(8);
  });

  it('applies a replayed open once', async () => {
    const c = await signedIn();
    await rich(c);
    await send(c, [{ t: 'boxbuy', shop: 'beach', id: 'tideline-cloth', u: 1 }, { t: 'boxbuy', shop: 'beach', id: 'tideline-cloth', u: 2 }]);
    const batch = { cid: 'replay', acts: [{ n: 1, t: 'open', u: 1 }] };
    const a = await c.call('POST', '/api/econ', { body: batch });
    const b = await c.call('POST', '/api/econ', { body: batch });
    expect(a.data.results[0].ok).toBe(true);
    expect(b.data.results[0]).toEqual({ n: 1, dup: true });
    expect((await closet(c)).pieces.length).toBe(1);
    expect((await save(c)).backpack.keys.backpack.items.map((x) => x.u)).toEqual([2]);
  });

  it('never lets a save PUT set the closet', async () => {
    const c = await signedIn();
    const r0 = await funds(c, 1);
    const forged = { closet: { v: 1, keys: { closet: { v: 2, pieces: [{ u: 'forgedid', id: 'curio.l.dapper', c: 4, w: 0, s: 1, at: 0 }] } } } };
    const r = await c.call('PUT', '/api/save', { body: { v: 2, sections: forged }, headers: { 'If-Match': '"' + r0.data.version + '"' } });
    expect(r.status).toBe(200);
    expect((await closet(c)).pieces).toEqual([]);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM anomalies WHERE kind = 'owned_put' AND account_id = ?").bind(c.id).first('n')).toBeGreaterThan(0);
  });

  it('refuses to roll in the browser', () => {
    const s = fresh();
    s.backpack.items.push({ k: 'box', id: 'kitchen', u: 1, at: 0 });
    expect(apply(s, { t: 'open', u: 1 }, { now: 0 }).err).toBe('server_only');
  });
});

describe('selling pieces', () => {
  const owned = () => [piece('aaaaaaaa', TOP.id, 0.02), piece('bbbbbbbb', TOP.id, 0.9), piece('cccccccc', LEG.id, 0.1, { c: 4 })];

  it('pays the same piece price at every shopkeeper, whatever the hour or weather', async () => {
    const want = owned().reduce((s, x) => s + piecePrice(PIECE[x.id], x.w, x.c), 0);
    expect(piecePrice(PIECE[LEG.id], 0.1, 4)).toBe(Math.round(500 * WEAR[1].mult * 1.5 * 100));
    for (const shop of SHOPS) {
      const c = await signedIn();
      await funds(c, 1);
      await plant(c, { closet: { closet: { v: 2, pieces: owned() } } });
      const r = await send(c, [{ t: 'piecesell', shop: shop.id, us: ['aaaaaaaa', 'bbbbbbbb', 'cccccccc'], h: shop.id === 'chef' ? 12 : 3, wet: true }]);
      expect(r.data.results[0]).toMatchObject({ ok: true, c: want, n: 3 });
      expect(await cents(c)).toBe(6000 + want);
      expect((await closet(c)).pieces).toEqual([]);
    }
  });

  it('buys the faculty legendaries like any other piece', async () => {
    const c = await signedIn();
    await funds(c, 1);
    await plant(c, { closet: { closet: { v: 2, pieces: FACULTY.map((id, i) => piece('fac0000' + i, id, 0.3)) } } });
    const r = await send(c, [{ t: 'piecesell', shop: 'chef', us: FACULTY.map((_, i) => 'fac0000' + i) }]);
    expect(r.data.results[0]).toMatchObject({ ok: true, c: FACULTY.length * piecePrice(PIECE[FACULTY[0]], 0.3), n: FACULTY.length });
  });

  it('refuses an unowned, repeated or worn piece and a shop that is not a shopkeeper, and applies a replay once', async () => {
    const c = await signedIn();
    await funds(c, 1);
    await plant(c, { closet: { closet: { v: 2, pieces: owned() } } });
    const worn = await c.call('PUT', '/api/profile', { body: { look: { top: 'tee', fit: { outfit: [LEG.id, 4, 0, 0, 'cccccccc'] } } } });
    expect(worn.data.account.look.fit.outfit[4]).toBe('cccccccc');
    const r = await send(c, [
      { t: 'piecesell', shop: 'chef', us: ['zzzzzzzz'] },
      { t: 'piecesell', shop: 'chef', us: ['aaaaaaaa', 'aaaaaaaa'] },
      { t: 'piecesell', shop: 'bookstore', us: ['aaaaaaaa'] },
      { t: 'piecesell', shop: 'chef', us: [] },
      { t: 'piecesell', shop: 'chef', us: ['cccccccc'] },
      { t: 'piecesell', shop: 'chef', us: ['bbbbbbbb'] },
    ]);
    expect(r.data.results.map((x) => x.err ?? x.c)).toEqual(['bad_item', 'bad_item', 'bad_shop', 'bad_item', 'worn', piecePrice(TOP, 0.9)]);
    const again = await c.call('POST', '/api/econ', { body: { cid: 'kit', acts: [{ n: seq, t: 'piecesell', shop: 'chef', us: ['aaaaaaaa'] }] } });
    expect(again.data.results[0].dup).toBe(true);
    expect((await closet(c)).pieces.map((x) => x.u)).toEqual(['aaaaaaaa', 'cccccccc']);
    expect(await cents(c)).toBe(6000 + piecePrice(TOP, 0.9));
  });

  it('sells a worn piece when told to take it off, and takes it out of the saved look', async () => {
    const c = await signedIn();
    await funds(c, 1);
    await plant(c, { closet: { closet: { v: 2, pieces: owned() } } });
    await c.call('PUT', '/api/profile', { body: { look: { hair: 'bun', fit: { top: [TOP.id, null, 0, 0, 'aaaaaaaa'], outfit: [LEG.id, 4, 0, 0, 'cccccccc'] } } } });
    const r = await send(c, [{ t: 'piecesell', shop: 'fish', us: ['cccccccc'], off: true }]);
    expect(r.data.results[0]).toMatchObject({ ok: true, c: piecePrice(PIECE[LEG.id], 0.1, 4) });
    const look = (await c.call('POST', '/api/session')).data.account.look;
    expect(look).toEqual({ hair: 'bun', fit: { top: [TOP.id, null, 0.02, 5, 'aaaaaaaa'] } });
  });
});

describe('retired cloth', () => {
  const CLOTH = [[0, 0.01, 35], [2, 0.02, 288], [4, 0.9, 1100]];
  const v1 = () => ({ v: 1, next: 9, pieces: [{ u: 1, id: TOP.id, w: 0.3, s: 42, at: 1 }, { u: 2, id: LEG.id, c: 1, w: 0.01, s: 7, at: 1 }], cloth: CLOTH.map(([b, w], i) => ({ u: 3 + i, b, w, at: 1 })) });

  it('sells leftover cloth into the wallet once, keeps the pieces under derived ids and keeps the worn look', async () => {
    const c = await signedIn();
    await funds(c, 1);
    await plant(c, { closet: { closet: v1() } });
    const worth = CLOTH.reduce((s, [, , v]) => s + v, 0);
    expect(await cents(c)).toBe(6000 + worth);
    const look = await c.call('PUT', '/api/profile', { body: { look: { fit: { top: [TOP.id, null, 0.3, 42] } } } });
    expect(look.data.account.look.fit.top).toEqual([TOP.id, null, 0.3, 42, legacyId(1)]);
    const r = await send(c, [{ t: 'earn', src: 'cairn', c: 100 }]);
    expect(r.data.sections.wallet.keys.wallet.cents).toBe(6100 + worth);
    expect(r.data.sections.closet.keys.closet).toEqual({ v: 2, pieces: [{ u: legacyId(1), id: TOP.id, w: 0.3, s: 42, at: 1 }, { u: legacyId(2), id: LEG.id, c: 1, w: 0.01, s: 7, at: 1 }] });
    expect(await closet(c)).toEqual(r.data.sections.closet.keys.closet);
    await send(c, [{ t: 'earn', src: 'cairn', c: 100 }]);
    expect(await cents(c)).toBe(6200 + worth);
    expect(await anomalies(c, 'cloth_retired')).toEqual([{ n: 3, want: worth, got: worth }]);
    const sold = await send(c, [{ t: 'piecesell', shop: 'chef', us: [legacyId(2)] }]);
    expect(sold.data.results[0].ok).toBe(true);
  });

  it('fills the wallet to its cap and logs what it could not pay', async () => {
    const c = await signedIn();
    await funds(c, 1);
    await plant(c, { wallet: { wallet: { cents: WALLET_MAX - 100, owned: [] } }, closet: { closet: v1() } });
    await send(c, [{ t: 'take', us: [] }]);
    expect(await cents(c)).toBe(WALLET_MAX);
    expect(await anomalies(c, 'cloth_retired')).toEqual([{ n: 3, want: 1423, got: 100, clipped: true }]);
    expect((await closet(c)).cloth).toBeUndefined();
  });
});

describe('closet rules', () => {
  it('rolls bands at their rates and wear within the box cap', () => {
    const rand = seeded(42), n = 200000, count = BANDS.map(() => 0);
    let top = 0;
    for (let i = 0; i < n; i++) {
      const r = rollBox(BOX.thunderbird, rand);
      count[PIECE[r.id].band]++;
      top = Math.max(top, r.w);
      if (PIECE[r.id].chroma) expect(r.c).toBeGreaterThanOrEqual(0);
    }
    BANDS.forEach((b, i) => expect(Math.abs(count[i] / n - b.rate)).toBeLessThan(Math.max(0.004, b.rate * 0.2)));
    expect(top).toBeLessThanOrEqual(BOX.thunderbird.wearMax);
  });

  it('caps clothboxes at Rare and leaves Commons out of Reserve styleboxes', () => {
    const rand = seeded(7), n = 50000, cloth = BANDS.map(() => 0), reserve = BANDS.map(() => 0);
    for (let i = 0; i < n; i++) {
      cloth[PIECE[rollBox(BOX['kitchen-cloth'], rand).id].band]++;
      reserve[PIECE[rollBox(BOX['kitchen-reserve'], rand).id].band]++;
    }
    expect(cloth.slice(3)).toEqual([0, 0, 0]);
    expect(Math.abs(cloth[2] / n - 9 / 96)).toBeLessThan(0.006);
    expect(reserve[0]).toBe(0);
    expect(Math.abs(reserve[5] / n - 0.015)).toBeLessThan(0.003);
    expect(Math.abs(reserve[3] / n - 0.14)).toBeLessThan(0.01);
  });

  it('keeps duplicates as separate copies with fresh ids, skipping an id already taken', () => {
    const cl = freshCloset(), id = CATALOG[0].id, rand = seeded(3);
    const a = receive(cl, { id, w: 0.3, s: 1 }, 0, rand), b = receive(cl, { id, w: 0.5, s: 2 }, 0, rand);
    expect([a.copies, b.copies]).toEqual([1, 2]);
    expect(a.piece.u).not.toBe(b.piece.u);
    expect(cl.pieces.map((x) => x.w)).toEqual([0.3, 0.5]);
    const zero = () => 0;
    cl.pieces.push({ u: '00000000', id, w: 0, s: 0, at: 0 });
    let calls = 0;
    expect(mintId(cl, () => (calls++ < 8 ? 0 : 0.5))).toBe('iiiiiiii');
    expect(() => mintId(cl, zero)).toThrow();
  });

  it('derives distinct ids for numbered pieces and resolves a look from before ids to the cleanest copy', () => {
    const ids = new Set(Array.from({ length: 5000 }, (_, i) => legacyId(i + 1)));
    expect(ids.size).toBe(5000);
    expect(legacyId(2 ** 31 - 1)).toMatch(/^[0-9a-z]{7}$/);
    const cl = cleanCloset({ pieces: [{ u: 7, id: TOP.id, w: 0.4, s: 1 }, { u: 'abcdefgh', id: TOP.id, w: 0.1, s: 2 }, { u: 'abcdefgh', id: TOP.id, w: 0, s: 3 }, { u: 'BAD', id: TOP.id, w: 0, s: 3 }] });
    expect(cl.pieces.map((x) => x.u)).toEqual([legacyId(7), 'abcdefgh']);
    expect(fitFromCloset({ top: [TOP.id, null, 0, 0] }, cl).top).toEqual([TOP.id, null, 0.1, 2, 'abcdefgh']);
    expect(fitFromCloset({ top: [TOP.id, null, 0, 0, legacyId(7)] }, cl).top).toEqual([TOP.id, null, 0.4, 1, legacyId(7)]);
    expect(fitFromCloset({ top: [TOP.id, null, 0, 0, 'zzzzzzzz'] }, cl)).toEqual({});
  });
});
