import { describe, it, expect } from 'vitest';
import { env } from 'cloudflare:test';
import { client } from './helpers.js';
import { pityRates, rollBox, cleanCloset } from '../../src/economy/closet.js';
import { BOX, INTRO, PIECE, TIERS } from '../../src/player/cosmeticdata.js';
import { seeded } from '../../src/activities/fishing/fishloot.js';

const signedIn = async () => {
  const c = client();
  c.id = (await c.call('POST', '/api/session')).data.account.id;
  await send(c, [{ t: 'earn', src: 'bluechip', c: 100 }]);
  return c;
};
let seq = 0;
const send = (c, acts) => c.call('POST', '/api/econ', { body: { cid: 'pity', acts: acts.map((a) => ({ n: ++seq, ...a })) } });
const save = async (c) => (await c.call('GET', '/api/save')).data.data.sections;
const closet = async (c) => (await save(c)).closet.keys.closet;
async function plant(c, sections) {
  const row = await env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(c.id).first();
  const data = JSON.parse(row.data);
  for (const [name, keys] of Object.entries(sections)) data.sections[name] = { v: 1, keys: { ...data.sections[name]?.keys, ...keys } };
  await env.DB.prepare('UPDATE saves SET data = ? WHERE account_id = ?').bind(JSON.stringify(data), c.id).run();
}
const STYLE = TIERS.find((t) => t.key === 'style'), RESERVE = TIERS.find((t) => t.key === 'reserve');
const band = (got) => PIECE[got.id].band;
/** A source that rolls the lowest band the weights allow, and a source that rolls the highest. */
const low = () => 0, high = () => 0.999999;

describe('box pity', () => {
  it('holds the base odds until a rule starts, guarantees Epic+ on the epic-th open and Legendary on the hard-th', () => {
    const r = STYLE.rates, p = STYLE.pity;
    expect(pityRates(r, p, { e: 0, l: 0 })).toEqual(r);
    expect(pityRates(r, p, { e: p.epic - 2, l: p.soft - 1 })).toEqual(r);
    expect(pityRates(r, p, { e: p.epic - 1, l: 0 })).toEqual([0, 0, 0, ...r.slice(3)]);
    const soft = pityRates(r, p, { e: 0, l: p.soft }), half = pityRates(r, p, { e: 0, l: (p.soft + p.hard) / 2 });
    const share = (w) => w[5] / w.reduce((a, b) => a + b, 0);
    expect(share(soft)).toBeGreaterThan(share(r));
    expect(share(half)).toBeGreaterThan(share(soft));
    expect(soft.slice(0, 5)).toEqual(r.slice(0, 5));
    expect(pityRates(r, p, { e: 0, l: p.hard - 1 })).toEqual([0, 0, 0, 0, 0, 1]);
    expect(pityRates(TIERS[0].rates, null, { e: 99, l: 999 })).toBe(TIERS[0].rates);
  });

  it('counts per tier across every theme, and a hit resets its counter and every lower one', () => {
    const cl = { pieces: [] };
    for (let i = 0; i < STYLE.pity.epic - 1; i++) expect(band(rollBox(BOX[i % 2 ? 'tidewater' : 'harvest'], low, cl))).toBe(0);
    expect(cl.pity).toEqual({ style: { e: STYLE.pity.epic - 1, l: STYLE.pity.epic - 1 } });
    rollBox(BOX['curio-reserve'], low, cl);
    expect(cl.pity.reserve).toEqual({ e: 1, l: 1 });
    expect(band(rollBox(BOX.thunderbird, low, cl))).toBe(3);
    expect(cl.pity.style).toEqual({ e: 0, l: STYLE.pity.epic });
    expect(band(rollBox(BOX.kitchen, high, cl))).toBe(5);
    expect(cl.pity.style).toEqual({ e: 0, l: 0 });
    rollBox(BOX['kitchen-cloth'], high, cl);
    expect(Object.keys(cl.pity)).toEqual(['style', 'reserve']);
  });

  it('never goes past the guarantees, whatever the luck', () => {
    for (const tier of [STYLE, RESERVE]) {
      const box = BOX['tideline' + tier.id], rand = seeded(11), cl = { pieces: [] };
      let since = { e: 0, l: 0 }, most = { e: 0, l: 0 };
      for (let i = 0; i < 20000; i++) {
        const b = band(rollBox(box, rand, cl));
        since = { e: b >= 3 ? 0 : since.e + 1, l: b === 5 ? 0 : since.l + 1 };
        most = { e: Math.max(most.e, since.e), l: Math.max(most.l, since.l) };
        expect(cl.pity[tier.key]).toEqual(since);
      }
      expect(most.e).toBeLessThan(tier.pity.epic);
      expect(most.l).toBeLessThan(tier.pity.hard);
    }
  });

  it('applies on the server: the epic-th Stylebox an account opens is at least Epic, and the closet keeps the count', async () => {
    const c = await signedIn();
    await plant(c, { wallet: { wallet: { cents: 100000, owned: [] } } });
    const n = STYLE.pity.epic, themes = [['fish', 'tidewater'], ['farm', 'harvest'], ['bookstore', 'thunderbird']];
    const buys = Array.from({ length: n }, (_, i) => ({ t: 'boxbuy', shop: themes[i % 3][0], id: themes[i % 3][1], u: 100 + i }));
    const r = await send(c, buys.concat(buys.map((b) => ({ t: 'open', u: b.u }))));
    const bands = r.data.results.filter((x) => x.out).map((x) => PIECE[x.out.piece.id].band);
    expect(bands).toHaveLength(n);
    let e = 0;
    for (const b of bands) {
      e = b >= 3 ? 0 : e + 1;
      expect(e).toBeLessThan(n);
    }
    const last = bands.lastIndexOf(5);
    expect((await closet(c)).pity.style).toEqual({ e, l: n - 1 - last });
  });

  it('reads an old closet as no opens counted and no intro boxes bought, and clamps a bad one', async () => {
    const c = await signedIn();
    await plant(c, { wallet: { wallet: { cents: 10000, owned: [] } }, closet: { closet: { v: 2, pieces: [] } } });
    const r = await send(c, [{ t: 'boxbuy', shop: 'fish', id: 'tidewater', u: 1 }]);
    expect(r.data.results[0].c).toBe(STYLE.intro);
    expect(await closet(c)).toEqual({ v: 2, pieces: [], intro: { style: 1 } });
    expect(cleanCloset({ pieces: [], pity: { style: { e: 99, l: -4 }, cloth: { e: 3, l: 3 }, reserve: { e: 'x', l: 2.7 } }, intro: { cloth: 40, style: -1, gold: 3 } }))
      .toEqual({ v: 2, pieces: [], pity: { style: { e: STYLE.pity.epic, l: 0 }, reserve: { e: 0, l: 2 } }, intro: { cloth: INTRO } });
  });
});

describe('intro prices', () => {
  it('sells an account its first INTRO boxes of a tier at the intro price, counted across every seller, then the list price', async () => {
    const c = await signedIn();
    await plant(c, { wallet: { wallet: { cents: 100000, owned: [] } } });
    const shops = [['fish', 'tidewater'], ['farm', 'harvest'], ['forage', 'understory'], ['curio', 'curio'], ['beach', 'tideline'], ['chef', 'kitchen'], ['bookstore', 'thunderbird']];
    const cloth = Array.from({ length: INTRO + 2 }, (_, i) => ({ t: 'boxbuy', shop: shops[i % 7][0], id: shops[i % 7][1] + '-cloth' }));
    const r = await send(c, [...cloth, { t: 'boxbuy', shop: 'chef', id: 'kitchen-reserve' }]);
    const paid = r.data.results.map((x) => x.c), list = BOX['tidewater-cloth'];
    expect(paid).toEqual([...Array(INTRO).fill(list.intro), list.price, list.price, RESERVE.intro]);
    const s = await save(c);
    expect(s.wallet.keys.wallet.cents).toBe(100000 - paid.reduce((a, b) => a + b, 0));
    expect(s.closet.keys.closet.intro).toEqual({ cloth: INTRO, reserve: 1 });
  });

  it('charges nothing and counts nothing for a refused buy', async () => {
    const c = await signedIn();
    await plant(c, { wallet: { wallet: { cents: RESERVE.intro - 1, owned: [] } } });
    const r = await send(c, [{ t: 'boxbuy', shop: 'fish', id: 'tidewater-reserve' }, { t: 'boxbuy', shop: 'farm', id: 'tidewater-reserve' }]);
    expect(r.data.results.map((x) => x.err)).toEqual(['funds', 'bad_shop']);
    expect((await closet(c)).intro).toBeUndefined();
  });
});
