import { describe, it, expect } from 'vitest';
import { apply, fresh, cleanState } from '../../src/economy/actions.js';

const now = Date.UTC(2026, 11, 7);
const leased = (decor = []) => {
  const s = fresh();
  s.wallet.cents = 50000;
  s.home = { ...s.home, unit: 'brock', since: now - 1000, until: now + 7 * 864e5, decor };
  return s;
};

describe('room lights', () => {
  it('switches the ceiling light and keeps it through a load', () => {
    const s = leased();
    expect(apply(s, { t: 'homelights', on: false }, { now })).toEqual({ ok: true });
    expect(s.home.dark).toBe(1);
    expect(cleanState(s).home.dark).toBe(1);
    apply(s, { t: 'homelights', on: true }, { now });
    expect(s.home.dark).toBeUndefined();
    expect(apply(s, { t: 'homelights', on: false }, { now: now + 8 * 864e5 })).toMatchObject({ ok: false, err: 'locked' });
  });

  it('switches a lamp piece, keeps it off through a move and a load, and refuses a piece that gives no light', () => {
    const s = leased([{ id: 'floorlamp', s: 3.5, t: 5.0, r: 0 }, { id: 'beanbag', s: 1.5, t: 2.5, r: 0 }]);
    expect(apply(s, { t: 'decorlight', i: 0, on: false }, { now })).toEqual({ ok: true });
    expect(s.home.decor[0].o).toBe(0);
    expect(apply(s, { t: 'decorplace', i: 0, at: [3.6, 5.2, 0] }, { now })).toMatchObject({ ok: true });
    expect(s.home.decor[0]).toMatchObject({ id: 'floorlamp', o: 0 });
    expect(cleanState(s).home.decor[0]).toMatchObject({ id: 'floorlamp', o: 0 });
    expect(apply(s, { t: 'decorlight', i: 1, on: false }, { now })).toMatchObject({ ok: false, err: 'bad_item' });
    apply(s, { t: 'decorlight', i: 0, on: true }, { now });
    expect(s.home.decor[0].o).toBeUndefined();
  });
});
