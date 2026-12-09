import { describe, it, expect } from 'vitest';
import { apply, fresh } from '../../src/economy/actions.js';
import { MARKET_DECOR, decorPrice } from '../../src/economy/prices.js';
import { DECOR_OWN } from '../../src/activities/residences/decordata.js';

const now = Date.UTC(2026, 11, 9);
const leased = (cents = 100000, decor = []) => {
  const s = fresh();
  s.wallet.cents = cents;
  s.home = { ...s.home, unit: 'brock', since: now - 1000, until: now + 7 * 864e5, decor };
  return s;
};

describe('mktbuy', () => {
  it('buys a Marketplace-only piece into the decor box, packed', () => {
    const s = leased();
    const r = apply(s, { t: 'mktbuy', id: 'arcade' }, { now });
    expect(r).toMatchObject({ ok: true, c: MARKET_DECOR.arcade, i: 0 });
    expect(s.wallet.cents).toBe(100000 - MARKET_DECOR.arcade);
    expect(s.home.decor).toEqual([{ id: 'arcade' }]);
    expect(decorPrice('arcade')).toBe(MARKET_DECOR.arcade);
  });

  it('refuses Decor app pieces, and the Decor app refuses Marketplace-only ones', () => {
    expect(apply(leased(), { t: 'mktbuy', id: 'beanbag' }, { now })).toMatchObject({ ok: false, err: 'bad_item' });
    expect(apply(leased(), { t: 'decorbuy', id: 'arcade' }, { now })).toMatchObject({ ok: false, err: 'bad_item' });
    expect(apply(leased(), { t: 'decorbuyplace', id: 'pennant', at: [1, 1, 0] }, { now })).toMatchObject({ ok: false, err: 'bad_item' });
    expect(apply(leased(), { t: 'mktbuy', id: 'nope' }, { now })).toMatchObject({ ok: false, err: 'bad_item' });
  });

  it('refuses without the money, past the ownership cap or without a live key', () => {
    expect(apply(leased(100), { t: 'mktbuy', id: 'pennant' }, { now })).toMatchObject({ ok: false, err: 'funds' });
    expect(apply(leased(100000, Array.from({ length: DECOR_OWN }, () => ({ id: 'rug' }))), { t: 'mktbuy', id: 'pennant' }, { now })).toMatchObject({ ok: false, err: 'full' });
    expect(apply(leased(), { t: 'mktbuy', id: 'pennant' }, { now: now + 30 * 864e5 })).toMatchObject({ ok: false, err: 'locked' });
  });

  it('places a bought piece like any other', () => {
    const s = leased();
    apply(s, { t: 'mktbuy', id: 'trunk' }, { now });
    expect(apply(s, { t: 'decorplace', i: 0, at: [1.5, 2.5, 0] }, { now }).ok).toBe(true);
  });
});
