import { describe, it, expect } from 'vitest';
import { apply, fresh, cleanState } from '../../src/economy/actions.js';
import { SCALE, STACK } from '../../src/activities/residences/decordata.js';

const now = Date.UTC(2026, 11, 9);
const leased = () => {
  const s = fresh();
  s.wallet.cents = 1e7;
  s.home = { ...s.home, unit: 'brock', since: now - 1000, until: now + 7 * 864e5 };
  return s;
};
const go = (s, a) => apply(s, a, { now, server: true });

describe('decor bounds', () => {
  it('puts the stock chair away for a gaming chair and refuses it back while the chair stands there', () => {
    const s = leased();
    expect(go(s, { t: 'decorbuyplace', id: 'gamechair', at: [0.95, 5.7, 1] })).toMatchObject({ ok: false, err: 'blocked' });
    expect(go(s, { t: 'stockaway', n: 2 })).toEqual({ ok: true });
    expect(go(s, { t: 'stockaway', n: 2 })).toMatchObject({ ok: false, err: 'bad_item' });
    expect(go(s, { t: 'stockaway', n: 99 })).toMatchObject({ ok: false, err: 'bad_item' });
    expect(go(s, { t: 'decorbuyplace', id: 'gamechair', at: [0.95, 5.7, 1] })).toMatchObject({ ok: true });
    expect(go(s, { t: 'stockback', n: 2 })).toMatchObject({ ok: false, err: 'blocked' });
    expect(cleanState(s).home.gone).toEqual([2]);
  });

  it('stacks on shelf pieces at most STACK high and keeps a held-up piece in place', () => {
    const s = leased();
    expect(go(s, { t: 'decorbuyplace', id: 'fridge', at: [2, 6, 0] })).toMatchObject({ ok: true });
    expect(go(s, { t: 'decorbuyplace', id: 'fridge', at: [2, 6, 0, 0.7] }).at).toMatchObject({ y: 0.85, k: 0.7 });
    expect(go(s, { t: 'decorbuyplace', id: 'fridge', at: [2, 6, 0, 0.5] })).toMatchObject({ ok: true });
    expect(STACK).toBe(3);
    expect(go(s, { t: 'decorbuyplace', id: 'desklamp', at: [2, 6, 0] })).toMatchObject({ ok: false, err: 'stack' });
    expect(go(s, { t: 'decorclear', i: 0 })).toMatchObject({ ok: false, err: 'under' });
    expect(go(s, { t: 'decorplace', i: 1, at: [2, 6, 0, 1] })).toMatchObject({ ok: false, err: 'under' });
    expect(go(s, { t: 'decorclear', i: 2 })).toEqual({ ok: true });
    const c = cleanState(s).home.decor;
    expect(c[1]).toMatchObject({ y: 0.85, k: 0.7 });
  });

  it('clamps scale and a wall piece height and packs away what a tampered save puts out of bounds', () => {
    const s = leased();
    expect(go(s, { t: 'decorbuyplace', id: 'plant', at: [3.0, 5.2, 0, 40] }).at.k).toBe(SCALE.max);
    expect(go(s, { t: 'decorbuyplace', id: 'ledstrip', at: [0, 6.2, 1, 1, 50] }).at.y).toBeLessThan(2.7);
    expect(go(s, { t: 'decorbuyplace', id: 'rug', at: [2, 2, 0, 1, 0, 9] })).toMatchObject({ ok: false, err: 'bad_spot' });
    s.home.decor.push({ id: 'beanbag', s: 2.3, t: 5.2, r: 0, y: 2, k: 9 });
    const c = cleanState(s).home.decor;
    expect(c[0].k).toBe(SCALE.max);
    expect(c.at(-1).s).toBeUndefined();
  });
});
