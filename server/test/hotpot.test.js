import { env } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import { client } from './helpers.js';
import { apply, fresh } from '../../src/economy/actions.js';
import { HOTPOT, bowlPrice } from '../../src/economy/prices.js';
import { INGREDIENTS, PICKS_MAX, roomFor } from '../../src/activities/venues/bigwaydata.js';
import { seeded } from '../../src/activities/fishing/fishloot.js';

const NOW = Date.UTC(2026, 0, 1);
const BOWL = ['udon', 'udon', 'beef', 'corn', 'enoki', 'bokchoy'];
const even = () => 0.5;
const purse = (cents) => { const s = fresh(); s.wallet.cents = cents; return s; };
const weigh = (s, picks, guess = null, rand = even) => apply(s, { t: 'hotpot', picks, guess }, { now: NOW, rand });
const FULL = bowlPrice(96 * 2 + 56 + 72 + 28 + 24);

describe('a bowl at Big Way', () => {
  it('charges what the tongfuls weigh and puts nothing in the backpack', () => {
    const s = purse(10000), bag = JSON.stringify(s.backpack), r = weigh(s, BOWL);
    expect(r).toEqual({ ok: true, c: FULL, g: 372, price: FULL, off: 0 });
    expect(s.wallet.cents).toBe(10000 - FULL);
    expect(JSON.stringify(s.backpack)).toBe(bag);
  });

  it('takes each tier off for a call that close, and nothing past the last', () => {
    for (const [within, off] of HOTPOT.guess) for (const side of [-1, 1]) {
      const s = purse(10000), r = weigh(s, BOWL, FULL + side * within);
      expect(r.off).toBe(off);
      expect(r.c).toBe(FULL - Math.round(FULL * off));
      expect(s.wallet.cents).toBe(10000 - r.c);
    }
    expect(weigh(purse(10000), BOWL, FULL + HOTPOT.guess.at(-1)[0] + 1).off).toBe(0);
  });

  it('never pays out, whatever is called', () => {
    const rand = seeded(5);
    for (let i = 0; i < 500; i++) {
      const s = purse(10000), picks = [];
      for (let k = 0; k < 12; k++) { const id = INGREDIENTS[Math.floor(rand() * INGREDIENTS.length)].id; if (roomFor(picks, id)) picks.push(id); }
      const r = weigh(s, picks, 10 + Math.floor(rand() * 4000), rand);
      if (r.ok) expect(r.c).toBeGreaterThanOrEqual(0);
      expect(s.wallet.cents).toBeLessThanOrEqual(10000);
    }
  });

  it('needs the full price in the wallet even for a right call', () => {
    const s = purse(FULL - 1);
    expect(weigh(s, BOWL, FULL)).toEqual({ ok: false, err: 'funds', price: FULL });
    expect(s.wallet.cents).toBe(FULL - 1);
  });

  it('refuses a light, overfull, unknown or malformed bowl', () => {
    const s = purse(10000);
    expect(weigh(s, ['puff'])).toMatchObject({ ok: false, err: 'light' });
    for (const picks of [[], null, 'udon', ['udon', 'gold'], ['udon', 'toString'], Array(11).fill('udon'), Array(PICKS_MAX + 1).fill('kelp')]) expect(weigh(s, picks)).toEqual({ ok: false, err: 'bad_item' });
    for (const guess of [0, -5, 'free', NaN]) expect(weigh(s, BOWL, guess).ok).toBe(false);
    expect(s.wallet.cents).toBe(10000);
  });

  it('is won by a perfect judge of weight about as often as it should be', () => {
    const rand = seeded(11), full = [];
    for (const { id } of [...INGREDIENTS, ...INGREDIENTS]) if (roomFor(full, id)) full.push(id);
    const mean = bowlPrice(full.reduce((g, id) => g + INGREDIENTS.find((x) => x.id === id).g, 0));
    let free = 0;
    for (let i = 0; i < 4000; i++) free += weigh(purse(10000), full, Math.round(mean / 10) * 10, rand).off === 1;
    expect(free / 4000).toBeGreaterThan(0.1);
    expect(free / 4000).toBeLessThan(0.4);
  });
});

describe('the Worker weighs it', () => {
  it('rolls the weight itself, ignoring a price or weight the client sends, and replays a retry', async () => {
    const c = client('https://ubcsim.test');
    const id = (await c.call('POST', '/api/session')).data.account.id;
    const send = (acts, cid = 'pot') => c.call('POST', '/api/econ', { body: { cid, acts } });
    await send([{ n: 1, t: 'earn', src: 'bluechip', c: 100 }]);
    const data = JSON.parse(await env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(id).first('data'));
    data.sections.wallet.keys.wallet.cents = 10000;
    await env.DB.prepare('UPDATE saves SET data = ? WHERE account_id = ?').bind(JSON.stringify(data), id).run();
    const cents = async () => JSON.parse(await env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(id).first('data')).sections.wallet.keys.wallet.cents;
    const act = { n: 2, t: 'hotpot', picks: BOWL, guess: null, price: 1, g: 1, c: -5000 };
    const res = await send([act]);
    expect(res.status).toBe(200);
    const paid = 10000 - (await cents());
    expect(paid).toBeGreaterThan(bowlPrice(372 * (1 - HOTPOT.vary)) - 10);
    expect(paid).toBeLessThan(bowlPrice(372 * (1 + HOTPOT.vary)) + 10);
    await send([act]);
    expect(10000 - (await cents())).toBe(paid);
  });
});
