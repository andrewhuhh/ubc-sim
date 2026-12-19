// Shop activation, end to end (AGA-566) on the real Worker routes with the flags as shipped (no Worker overrides):
// browse what is on sale, try a colourway on, buy it, wear it and reload, buy a box from the phone and open it, list
// the bought piece on the Marketplace and have another player buy it in that colourway, while the Homecoming scarf
// stays bound everywhere.
import { env } from 'cloudflare:test';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { client, levelUp } from './helpers.js';
import { LISTINGS } from '../../src/net/protocol.js';
import { PIECE, CATALOG, POOLS, BOXES, THEMES, listed } from '../../src/player/cosmeticdata.js';
import { SHOP_OPEN, MARKET_OPEN } from '../../src/core/flags.js';
import { catalogue, todayDrop, onSale, bundlesOnSale } from '../../src/economy/shopdrop.js';
import { pieceShopPrice, boxPrice } from '../../src/economy/prices.js';
import { BUNDLE, BUNDLES, OUTFIT_SHARE } from '../../src/economy/bundledata.js';
import { wearPiece } from '../../src/economy/closet.js';
import { BOX } from '../../src/player/cosmeticdata.js';
import { grantPiece } from '../econ.js';
import { ensureCode } from '../social.js';

const BEANIE = 'campus.pompom-beanie', SCARF = 'homecoming.scarf';
let seq = 0;
const nonce = () => 'f' + Date.now().toString(36) + '-' + seq++;

async function save(id) {
  return JSON.parse(await env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(id).first('data'));
}
async function edit(id, fn) {
  const data = await save(id);
  fn(data.sections);
  await env.DB.prepare('UPDATE saves SET data = ?, version = version + 1 WHERE account_id = ?').bind(JSON.stringify(data), id).run();
}
const closet = async (id) => (await save(id)).sections.closet?.keys.closet.pieces || [];
const bag = async (id) => (await save(id)).sections.backpack.keys.backpack.items;

/** A verified, day-old player with c cents, on the Worker as shipped. */
async function player(name, c) {
  const p = client();
  p.id = (await p.call('POST', '/api/session')).data.account.id;
  await levelUp(p.id);
  await p.call('PUT', '/api/profile', { body: { name } });
  await p.call('POST', '/api/econ', { body: { cid: 'seed' + name, acts: [{ n: 1, t: 'earn', src: 'bluechip', c: 100 }] } });
  await env.DB.prepare('UPDATE accounts SET email = ?, created_at = created_at - ? WHERE id = ?').bind(p.id + '@test.ubc', LISTINGS.age + 1000, p.id).run();
  await ensureCode(env, p.id);
  await edit(p.id, (sec) => { sec.wallet.keys.wallet.cents = c; });
  let n = 1;
  p.cid = 'flow' + name;
  p.act = async (a) => (await p.call('POST', '/api/econ', { body: { cid: p.cid, acts: [{ n: n++, ...a }] } })).data.results[0];
  p.market = (body) => p.call('POST', '/api/market', { body: { nonce: nonce(), ...body } });
  return p;
}

describe('Shop activation, end to end', () => {
  afterEach(() => vi.useRealTimers());

  it('ships with the Shop and the Marketplace on, Campus, Street and Eyewear in stock and the scarf bound', async () => {
    expect(SHOP_OPEN).toBe(true);
    expect(MARKET_OPEN).toBe(true);
    const shelf = catalogue().map((p) => p.id), now = Date.now(), today = todayDrop(now).ids;
    expect(shelf).toContain(BEANIE);
    expect(shelf).toContain('street.leopard-babytee');
    expect(shelf).toContain('eyewear.square-frames');
    expect(shelf.every((id) => ['campus', 'street', 'eyewear'].includes(PIECE[id].box) && PIECE[id].band <= 1)).toBe(true);
    expect(today).toHaveLength(8);
    expect(today.every((id) => ['campus', 'street', 'eyewear', 'costume'].includes(PIECE[id].box) && PIECE[id].band >= 2 && PIECE[id].band <= 3)).toBe(true);
    expect(onSale('campus.prismatic-varsity', now)).toBe(false);
    expect(onSale(SCARF, now)).toBe(false);

    const funds = 20000, a = await player('Ava', funds), b = await player('Ben', 5000);
    const trace = {};

    const tried = wearPiece({}, [BEANIE, 1, 0, 0, null]);
    const bought = await a.act({ t: 'piecebuy', id: BEANIE, c: 1 });
    expect(bought).toMatchObject({ ok: true, c: pieceShopPrice(PIECE[BEANIE]), out: { piece: { id: BEANIE, c: 1 } } });
    const u = bought.out.piece.u;
    expect((await a.act({ t: 'piecebuy', id: BEANIE, c: 1 })).err).toBe('owned');
    expect((await a.call('PUT', '/api/profile', { body: { look: { fit: tried } } })).status).toBe(200);
    const reload = (await a.call('POST', '/api/session')).data.account;
    expect(reload.look.fit.head).toEqual([BEANIE, 1, 0, bought.out.piece.s, u]);
    trace.wear = { tried: tried.head, bought: bought.out.piece, reloaded: reload.look.fit.head };

    const box = BOX.tidewater, price = boxPrice(box, null);
    const got = await a.act({ t: 'boxbuy', shop: 'phone', id: 'tidewater' });
    expect(got).toMatchObject({ ok: true, c: price, item: { k: 'box', id: 'tidewater' } });
    const opened = await a.act({ t: 'open', u: got.item.u });
    expect(opened).toMatchObject({ ok: true, out: { box: 'tidewater', piece: { id: expect.stringMatching(/^tidewater\./) } } });
    expect((await bag(a.id)).some((e) => e.k === 'box')).toBe(false);
    trace.box = { paid: got.c, rolled: opened.out.piece.id };

    expect((await a.market({ action: 'list', piece: u, c: 2000 })).data.error).toBe('worn');
    expect((await a.call('PUT', '/api/profile', { body: { look: { outfit: 'none' } } })).status).toBe(200);
    const listed = (await a.market({ action: 'list', piece: u, c: 2000 })).data.row;
    expect(listed).toMatchObject({ item: { piece: BEANIE, c: 1 }, ref: pieceShopPrice(PIECE[BEANIE]), state: 'open' });
    const sale = (await b.market({ action: 'buy', id: listed.id, c: listed.c })).data.row;
    expect(sale.state).toBe('paid');
    const bens = await closet(b.id);
    expect(bens.map(({ id, c }) => ({ id, c }))).toEqual([{ id: BEANIE, c: 1 }]);
    expect((await closet(a.id)).some((x) => x.u === u)).toBe(false);
    trace.resale = { listed: listed.item, buyer: bens[0] };

    const scarf = await grantPiece(env, a.id, 'homecoming-2026:scarf', SCARF);
    expect(scarf.new).toBe(true);
    expect((await a.market({ action: 'list', piece: scarf.u, c: 2000 })).data.error).toBe('not_listable');
    expect((await a.act({ t: 'piecesell', shop: 'fish', us: [scarf.u] })).err).toBe('bound');
    expect((await a.act({ t: 'piecebuy', id: SCARF })).err).toBe('bad_item');
    expect((await closet(a.id)).some((x) => x.u === scarf.u && x.id === SCARF)).toBe(true);
    trace.scarf = { granted: scarf, list: 'not_listable', sell: 'bound', buy: 'bad_item' };
    console.log('shopflow trace', JSON.stringify(trace));
  });

  it('sells a Street piece in a colourway and a Street outfit, worn and kept through a reload', async () => {
    const TEE = 'street.leopard-babytee', c = PIECE[TEE].ways.length - 1;
    const day = 86400000, from = Date.now();
    let on = null, off = null;
    for (let k = 0; k < 365 && (on == null || off == null); k++) {
      const t = from + k * day, sale = bundlesOnSale(t).some((x) => x.id === 'downtown');
      if (sale) on ??= t;
      else off ??= t;
    }
    expect(on).not.toBeNull();
    if (off != null) {
      vi.useFakeTimers({ toFake: ['Date'], now: off });
      expect(onSale('street.belted-trench', off)).toBe(false);
      const early = await player('Kit', 40000);
      expect((await early.act({ t: 'outfitbuy', id: 'downtown' })).err).toBe('bad_item');
    }
    vi.useFakeTimers({ toFake: ['Date'], now: on });
    const a = await player('Cal', 40000), trace = {};
    const tee = await a.act({ t: 'piecebuy', id: TEE, c });
    expect(tee).toMatchObject({ ok: true, c: pieceShopPrice(PIECE[TEE]), out: { piece: { id: TEE, c } } });

    for (const o of BUNDLES) {
      const on = o.pieces.reduce((f, [id, k]) => wearPiece(f, [id, k, 0, 0, null]), {});
      expect([o.id, Object.values(on).map((e) => e[0]).sort()]).toEqual([o.id, o.pieces.map(([id]) => id).sort()]);
    }
    const b = BUNDLE.downtown, full = b.pieces.reduce((n, [id]) => n + pieceShopPrice(PIECE[id]), 0);
    const fit = await a.act({ t: 'outfitbuy', id: 'downtown' });
    expect(fit).toMatchObject({ ok: true, c: Math.round(full * OUTFIT_SHARE) });
    expect(fit.out.pieces.map((x) => [x.id, x.c])).toEqual(b.pieces);
    expect((await a.act({ t: 'outfitbuy', id: 'downtown' })).err).toBe('owned');
    const owned = await closet(a.id);
    expect(owned.map(({ id, c }) => [id, c])).toEqual([[TEE, c], ...b.pieces]);
    expect((await save(a.id)).sections.wallet.keys.wallet.cents).toBe(40000 - tee.c - fit.c);

    const worn = fit.out.pieces.reduce((f, x) => wearPiece(f, [x.id, x.c, 0, x.s, x.u]), {});
    expect((await a.call('PUT', '/api/profile', { body: { look: { fit: worn } } })).status).toBe(200);
    const reload = (await a.call('POST', '/api/session')).data.account;
    expect(reload.look.fit).toEqual(worn);
    expect(Object.values(reload.look.fit).map((e) => e[0]).sort()).toEqual(b.pieces.map(([id]) => id).sort());
    const after = await closet(a.id);
    expect(after.map(({ id, c, u }) => [id, c, u])).toEqual(owned.map(({ id, c, u }) => [id, c, u]));
    trace.street = { piece: tee.out.piece, paid: tee.c };
    trace.outfit = { id: 'downtown', paid: fit.c, full, pieces: fit.out.pieces.map(({ id, c, u }) => [id, c, u]) };
    trace.reloaded = reload.look.fit;
    console.log('streetflow trace', JSON.stringify(trace));
  });

  it('sells Eyewear in a colourway, worn with a hat and kept through a reload', async () => {
    const FRAMES = 'eyewear.square-frames', c = PIECE[FRAMES].ways.length - 1, a = await player('Dee', 20000);
    const got = await a.act({ t: 'piecebuy', id: FRAMES, c });
    expect(got).toMatchObject({ ok: true, c: pieceShopPrice(PIECE[FRAMES]), out: { piece: { id: FRAMES, c } } });
    expect((await a.act({ t: 'piecebuy', id: FRAMES, c })).err).toBe('owned');
    const hat = await a.act({ t: 'piecebuy', id: BEANIE, c: 0 });
    expect(hat.ok).toBe(true);
    expect((await save(a.id)).sections.wallet.keys.wallet.cents).toBe(20000 - got.c - hat.c);
    const g = got.out.piece, h = hat.out.piece;
    const worn = wearPiece(wearPiece({}, [h.id, h.c, 0, h.s, h.u]), [g.id, g.c, 0, g.s, g.u]);
    expect(Object.keys(worn).sort()).toEqual(['eyes', 'head']);
    expect((await a.call('PUT', '/api/profile', { body: { look: { fit: worn } } })).status).toBe(200);
    const reload = (await a.call('POST', '/api/session')).data.account;
    expect(reload.look.fit).toEqual(worn);
    expect((await closet(a.id)).map(({ id, c, u }) => [id, c, u])).toEqual([[FRAMES, c, g.u], [BEANIE, 0, h.u]]);
    console.log('eyewearflow trace', JSON.stringify({ piece: g, paid: got.c, hat: { id: h.id, c: h.c, paid: hat.c }, reloaded: reload.look.fit }));
  });

  it('sells only the Rare and Epic costumes, in Today, while the Exotics and Legendaries stay held', async () => {
    const SHOP = ['costume.cat-ears', 'costume.raccoon-onesie', 'costume.bunny-onesie'];
    const costumes = CATALOG.filter((p) => p.box === 'costume');
    expect(costumes.filter((p) => p.src === 'shop').map((p) => p.id).sort()).toEqual([...SHOP].sort());
    const held = costumes.filter((p) => !SHOP.includes(p.id));
    expect(held.length).toBe(9);
    expect(held.every((p) => p.band >= 4 && p.src === 'held' && !listed(p))).toBe(true);
    expect(catalogue().some((p) => p.box === 'costume')).toBe(false);
    expect(Object.values(POOLS).flat(2).every((p) => THEMES.some((t) => t.id === p.box))).toBe(true);
    expect(BOXES.every((b) => THEMES.some((t) => t.id === b.theme))).toBe(true);
    expect(listed(PIECE['campus.prismatic-varsity'])).toBe(false);
    const day = 86400000, from = Date.now(), seen = new Set();
    let both = null;
    for (let i = 0; i < 365; i++) {
      const ids = todayDrop(from + i * day).ids;
      ids.filter((id) => id.startsWith('costume.')).forEach((id) => seen.add(id));
      if (!both && ids.includes('costume.cat-ears') && ids.includes('costume.bunny-onesie')) both = from + i * day;
    }
    expect([...seen].sort()).toEqual([...SHOP].sort());
    expect(both).not.toBeNull();

    vi.useFakeTimers({ toFake: ['Date'], now: both });
    const a = await player('Eve', 20000), trace = { day: new Date(both).toISOString() };
    for (const p of held) expect([p.id, (await a.act({ t: 'piecebuy', id: p.id })).err]).toEqual([p.id, 'bad_item']);
    const ears = await a.act({ t: 'piecebuy', id: 'costume.cat-ears', c: 2 });
    expect(ears).toMatchObject({ ok: true, c: 2500, out: { piece: { id: 'costume.cat-ears', c: 2 } } });
    const bunny = await a.act({ t: 'piecebuy', id: 'costume.bunny-onesie' });
    expect(bunny).toMatchObject({ ok: true, c: 6000, out: { piece: { id: 'costume.bunny-onesie', c: 0 } } });
    expect((await a.act({ t: 'piecebuy', id: 'costume.bunny-onesie' })).err).toBe('owned');
    expect((await a.act({ t: 'piecebuy', id: 'costume.bunny-onesie', c: 0 })).err).toBe('owned');
    const cocoa = await a.act({ t: 'piecebuy', id: 'costume.bunny-onesie', c: 1 });
    expect(cocoa).toMatchObject({ ok: true, c: 6000, out: { piece: { id: 'costume.bunny-onesie', c: 1 } } });
    expect((await a.act({ t: 'piecebuy', id: 'costume.bunny-onesie', c: 3 })).err).toBe('bad_item');
    expect((await save(a.id)).sections.wallet.keys.wallet.cents).toBe(20000 - 2500 - 6000 - 6000);
    const e = ears.out.piece, b = bunny.out.piece, k = cocoa.out.piece;
    const worn = wearPiece({}, [k.id, k.c, 0, k.s, k.u]);
    expect((await a.call('PUT', '/api/profile', { body: { look: { fit: worn } } })).status).toBe(200);
    const reload = (await a.call('POST', '/api/session')).data.account;
    expect(reload.look.fit).toEqual(worn);
    expect((await closet(a.id)).map(({ id, c, u }) => [id, c, u])).toEqual([[e.id, 2, e.u], [b.id, 0, b.u], [k.id, 1, k.u]]);
    trace.held = held.length + ' x bad_item';
    trace.bought = [[e.id, e.c, ears.c], [b.id, b.c, bunny.c], [k.id, k.c, cocoa.c]];
    trace.reloaded = reload.look.fit;
    console.log('costumeflow trace', JSON.stringify(trace));
  });
});
