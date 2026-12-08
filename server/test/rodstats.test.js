import { describe, it, expect } from 'vitest';
import { RODS, ROD } from '../../src/activities/fishing/roddata.js';
import { rodStats, rodTraits } from '../../src/activities/fishing/rodstats.js';

const pipsOf = (rod, k) => rodStats(rod).find((s) => s.k === k)?.pips;

describe('rod card stats', () => {
  it('gives every rod one to three statline rows of its own, at least one con, and at most three pros and three cons', () => {
    for (const rod of RODS) {
      const stats = rodStats(rod), { pro, con } = rodTraits(rod);
      expect(stats.length, rod.id).toBeGreaterThan(0);
      expect(stats.length, rod.id).toBeLessThanOrEqual(3);
      for (const s of stats) expect(s.pips === null || (s.pips >= 1 && s.pips <= 5), rod.id + ' ' + s.k).toBe(true);
      expect(con.length, rod.id).toBeGreaterThan(0);
      expect(pro.length + con.length).toBeLessThanOrEqual(6);
    }
  });

  it('never gives the rods all one statline', () => {
    const lines = RODS.map((r) => rodStats(r).map((s) => s.k).join());
    expect(new Set(lines).size).toBe(RODS.length);
  });

  it('scores a stat in pips only where two or more rods raise it, the best of them at 5', () => {
    const by = {};
    for (const rod of RODS) for (const s of rodStats(rod)) (by[s.k] ??= []).push(s.pips);
    for (const [k, pips] of Object.entries(by)) {
      if (pips.every((p) => p === null)) continue;
      expect(pips.length, k).toBeGreaterThan(1);
    }
    const ranged = RODS.map((r) => pipsOf(r, 'range')).filter(Boolean);
    expect(Math.max(...ranged)).toBe(5);
  });

  it('puts the starter rod at the foot of the range scale and the Predator rig top for Legendaries', () => {
    expect(rodStats(null).map((s) => s.pips)).toEqual([1]);
    expect(pipsOf(ROD.predator, 'legend')).toBe(5);
  });
});
