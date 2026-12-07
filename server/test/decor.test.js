import { describe, it, expect } from 'vitest';
import { apply, fresh } from '../../src/economy/actions.js';
import { DECOR, decorPrice } from '../../src/economy/prices.js';
import { DECOR_OWN } from '../../src/activities/residences/decordata.js';

const now = Date.UTC(2026, 11, 7);
const leased = (cents = 50000, decor = []) => {
  const s = fresh();
  s.wallet.cents = cents;
  s.home = { ...s.home, unit: 'brock', since: now - 1000, until: now + 7 * 864e5, decor };
  return s;
};

describe('decorbuyplace', () => {
  it('buys and puts a piece out in one step', () => {
    const s = leased();
    const r = apply(s, { t: 'decorbuyplace', id: 'beanbag', at: [1.5, 2.5, 0] }, { now });
    expect(r).toMatchObject({ ok: true, c: DECOR.beanbag, i: 0, at: { s: 1.5, t: 2.5, r: 0 } });
    expect(s.wallet.cents).toBe(50000 - decorPrice('beanbag'));
    expect(s.home.decor).toEqual([{ id: 'beanbag', s: 1.5, t: 2.5, r: 0 }]);
  });

  it('charges nothing when the spot is taken', () => {
    const s = leased(50000, [{ id: 'beanbag', s: 1.5, t: 2.5, r: 0 }]);
    expect(apply(s, { t: 'decorbuyplace', id: 'beanbag', at: [1.5, 2.5, 0] }, { now })).toMatchObject({ ok: false, err: 'blocked' });
    expect(s.wallet.cents).toBe(50000);
    expect(s.home.decor).toHaveLength(1);
  });

  it('refuses without the money, past the ownership cap or without a live key', () => {
    expect(apply(leased(100), { t: 'decorbuyplace', id: 'beanbag', at: [1.5, 2.5, 0] }, { now })).toMatchObject({ ok: false, err: 'funds' });
    const full = leased(50000, Array.from({ length: DECOR_OWN }, () => ({ id: 'poster' })));
    expect(apply(full, { t: 'decorbuyplace', id: 'beanbag', at: [1.5, 2.5, 0] }, { now })).toMatchObject({ ok: false, err: 'own' });
    expect(apply(leased(), { t: 'decorbuyplace', id: 'beanbag', at: [1.5, 2.5, 0] }, { now: now + 30 * 864e5 })).toMatchObject({ ok: false, err: 'locked' });
  });

  it('new bedding packs the old away', () => {
    const s = leased(50000, [{ id: 'duvetubc', s: 3.55, t: 6.5, r: 0 }]);
    expect(apply(s, { t: 'decorbuyplace', id: 'duvetforest', at: [0, 0, 0] }, { now })).toMatchObject({ ok: true });
    expect(s.home.decor[0]).toEqual({ id: 'duvetubc' });
    expect(s.home.decor[1].id).toBe('duvetforest');
  });
});
