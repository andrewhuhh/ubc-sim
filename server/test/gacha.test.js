import { describe, it, expect } from 'vitest';
import { env } from 'cloudflare:test';
import { client } from './helpers.js';
import { apply, fresh } from '../../src/economy/actions.js';
import { rollBox, receive, patch, patchOdds, freshCloset, PATCH } from '../../src/economy/closet.js';
import { BANDS, BOX, PIECE, CATALOG } from '../../src/player/cosmeticdata.js';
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
const funds = (c, n) => send(c, Array.from({ length: n }, () => ({ t: 'earn', src: 'bluechip', c: 6000 })));
const rich = (c) => send(c, [6000, 6000].map((v) => ({ t: 'earn', src: 'bluechip', c: v })).concat([4000, 4000].map((v) => ({ t: 'earn', src: 'dance', c: v }))));
const cloth = (u, b, w) => ({ u, b, w, at: 1 });
async function plant(c, cl) {
  const row = await env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(c.id).first();
  const data = JSON.parse(row.data);
  data.sections.closet = { v: 1, keys: { closet: cl } };
  await env.DB.prepare('UPDATE saves SET data = ? WHERE account_id = ?').bind(JSON.stringify(data), c.id).run();
}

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

  it('rolls the opening on the server and ignores a forged roll', async () => {
    const c = await signedIn();
    await rich(c);
    await send(c, [{ t: 'boxbuy', shop: 'fish', id: 'tidewater-cloth', u: 5 }]);
    const r = await send(c, [{ t: 'open', u: 5, id: 'tidewater.l.souwester', c: 4, w: 0, s: 7, band: 5, out: { piece: { id: 'curio.l.dapper' } } }, { t: 'open', u: 5 }, { t: 'open', u: 99 }]);
    expect(r.data.results.map((x) => x.err ?? 'ok')).toEqual(['ok', 'no_box', 'no_box']);
    const { out } = r.data.results[0];
    expect(out.box).toBe('tidewater-cloth');
    expect(PIECE[out.piece.id].box).toBe('tidewater');
    expect(PIECE[out.piece.id].band).toBeLessThanOrEqual(2);
    expect(out.piece.w).toBeLessThanOrEqual(1);
    const cl = await closet(c);
    expect(cl.pieces).toEqual([out.piece]);
    expect((await save(c)).backpack.keys.backpack.items).toEqual([]);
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
    const cl = await closet(c);
    expect(cl.pieces.length + cl.cloth.length).toBe(1);
    expect((await save(c)).backpack.keys.backpack.items.map((x) => x.u)).toEqual([2]);
  });

  it('refuses forged patchwork and keeps the five cleanest on a failure', async () => {
    const c = await signedIn();
    await funds(c, 1);
    const cl = freshCloset();
    for (let u = 1; u <= 21; u++) cl.cloth.push(cloth(u, 0, u / 100));
    cl.cloth.push(cloth(30, 1, 0.01));
    for (let u = 40; u < 60; u++) cl.cloth.push(cloth(u, 5, 0.01));
    cl.next = 100;
    await plant(c, cl);
    const range = (a, n) => Array.from({ length: n }, (_, i) => a + i);
    const r = await send(c, [
      { t: 'patch', us: range(1, 19) },
      { t: 'patch', us: range(1, 21) },
      { t: 'patch', us: [...range(1, 19), 1] },
      { t: 'patch', us: [...range(1, 19), 30] },
      { t: 'patch', us: [...range(1, 19), 77] },
      { t: 'patch', us: range(40, 20) },
      { t: 'patch', us: 'all' },
    ]);
    expect(r.data.results.map((x) => x.err)).toEqual(['bad_count', 'bad_count', 'bad_count', 'mixed', 'bad_item', 'top_band', 'bad_count']);
    expect((await closet(c)).cloth.length).toBe(42);
    const done = await send(c, [{ t: 'patch', us: range(1, 20), won: true, p: 1 }]);
    const out = done.data.results[0].out;
    expect(out.p).toBeCloseTo(0.75 * 7 / 20 + 0.65 * 8 / 20 + 0.5 * 5 / 20, 10);
    const after = await closet(c);
    if (out.won) {
      expect(PIECE[out.piece.id].band).toBe(1);
      expect(after.pieces.map((x) => x.id)).toEqual([out.piece.id]);
      expect(after.cloth.filter((x) => x.b === 0).map((x) => x.u)).toEqual([21]);
    } else {
      expect(out.kept).toEqual([1, 2, 3, 4, 5]);
      expect(after.cloth.filter((x) => x.b === 0).map((x) => x.u)).toEqual([1, 2, 3, 4, 5, 21]);
      expect(after.pieces).toEqual([]);
    }
    const again = await c.call('POST', '/api/econ', { body: { cid: 'kit', acts: [{ n: seq, t: 'patch', us: range(1, 20) }] } });
    expect(again.data.results[0].dup).toBe(true);
  });

  it('sells cloth to any shopkeeper at the price table', async () => {
    const c = await signedIn();
    await funds(c, 1);
    const cl = freshCloset();
    cl.cloth.push(cloth(1, 2, 0.02), cloth(2, 0, 0.9));
    cl.next = 3;
    await plant(c, cl);
    const local = fresh();
    local.closet = structuredClone(cl);
    const want = apply(local, { t: 'clothsell', shop: 'chef', us: [1, 2], h: 15 }, { now: Date.now() }).c;
    const r = await send(c, [{ t: 'clothsell', shop: 'chef', us: [1, 2, 2], h: 15 }, { t: 'clothsell', shop: 'chef', us: [1, 2], h: 15 }]);
    expect(r.data.results[0].err).toBe('bad_item');
    expect(r.data.results[1]).toMatchObject({ ok: true, c: want, n: 2 });
    expect((await save(c)).wallet.keys.wallet.cents).toBe(6000 + want);
    expect((await closet(c)).cloth).toEqual([]);
  });

  it('never lets a save PUT set the closet', async () => {
    const c = await signedIn();
    const r0 = await funds(c, 1);
    const forged = { closet: { v: 1, keys: { closet: { v: 1, next: 2, pieces: [{ u: 1, id: 'curio.l.dapper', c: 4, w: 0, s: 1, at: 0 }], cloth: [] } } } };
    const r = await c.call('PUT', '/api/save', { body: { v: 2, sections: forged }, headers: { 'If-Match': '"' + r0.data.version + '"' } });
    expect(r.status).toBe(200);
    expect((await closet(c)).pieces).toEqual([]);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM anomalies WHERE kind = 'owned_put' AND account_id = ?").bind(c.id).first('n')).toBeGreaterThan(0);
  });

  it('refuses to roll in the browser', () => {
    const s = fresh();
    s.backpack.items.push({ k: 'box', id: 'kitchen', u: 1, at: 0 });
    expect(apply(s, { t: 'open', u: 1 }, { now: 0 }).err).toBe('server_only');
    expect(apply(s, { t: 'patch', us: [] }, { now: 0 }).err).toBe('server_only');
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

  it('turns duplicates into cloth and keeps the better copy', () => {
    const cl = freshCloset(), id = CATALOG[0].id;
    expect(receive(cl, { id, w: 0.3, s: 1 }, 0).cloth).toBeUndefined();
    const a = receive(cl, { id, w: 0.5, s: 2 }, 0);
    expect(a).toMatchObject({ swapped: false, cloth: { b: 0, w: 0.5 } });
    const b = receive(cl, { id, w: 0.1, s: 3 }, 0);
    expect(b).toMatchObject({ swapped: true, cloth: { b: 0, w: 0.3 }, piece: { w: 0.1, s: 3 } });
    expect(cl.pieces.length).toBe(1);
    expect(cl.cloth.length).toBe(2);
  });

  it('scores patchwork from 75% all Pristine to 25% all Battle-scarred', () => {
    expect(patchOdds(Array(20).fill({ w: 0 }))).toBeCloseTo(0.75);
    expect(patchOdds(Array(20).fill({ w: 0.9 }))).toBeCloseTo(0.25);
    const cl = freshCloset();
    for (let u = 1; u <= PATCH.n; u++) cl.cloth.push(cloth(u, 3, 0.04));
    cl.next = 50;
    const r = patch(cl, cl.cloth.map((x) => x.u), () => 0.1, 0);
    expect(r).toMatchObject({ ok: true, won: true });
    expect(PIECE[r.piece.id].band).toBe(4);
    expect(Math.abs(r.piece.w - 0.04)).toBeLessThanOrEqual(PATCH.spread);
    expect(cl.cloth).toEqual([]);
  });
});
