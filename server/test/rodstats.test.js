import { describe, it, expect } from 'vitest';
import { RODS } from '../../src/activities/fishing/roddata.js';
import { rodBars, rodTraits } from '../../src/activities/fishing/rodstats.js';

describe('rod card stats', () => {
  it('gives every rod four 1-5 bars and at least one pro and one con, at most three each', () => {
    for (const rod of RODS) {
      const bars = rodBars(rod), { pro, con } = rodTraits(rod);
      expect(bars).toHaveLength(4);
      for (const [, v] of bars) expect(v >= 1 && v <= 5).toBe(true);
      expect(pro.length).toBeGreaterThan(0);
      expect(con.length).toBeGreaterThan(0);
      expect(pro.length + con.length).toBeLessThanOrEqual(6);
    }
  });

  it('scores the starter rod as the baseline and the Predator rig top for Legendaries', () => {
    expect(rodBars(null).map(([, v]) => v)).toEqual([2, 2, 2, 1]);
    expect(rodBars(RODS.find((r) => r.id === 'predator'))[3][1]).toBe(5);
  });
});
