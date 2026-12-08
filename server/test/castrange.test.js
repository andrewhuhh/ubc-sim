import { describe, it, expect } from 'vitest';
import { RANGE, rangeOf, tierWeights, roll, seeded } from '../../src/activities/fishing/fishloot.js';
import { ZONES } from '../../src/activities/fishing/fishzones.js';
import { ROD } from '../../src/activities/fishing/roddata.js';

const tags = (...t) => new Set(t);
const ratio = (a, b) => a.map((w, t) => w / b[t]);

describe('cast range', () => {
  it('runs from 0 at RANGE.from m to 1 at RANGE.to m', () => {
    expect(rangeOf(4)).toBe(0);
    expect(rangeOf(RANGE.from)).toBe(0);
    expect(rangeOf((RANGE.from + RANGE.to) / 2)).toBeCloseTo(0.5);
    expect(rangeOf(RANGE.to)).toBe(1);
    expect(rangeOf(90)).toBe(1);
  });

  it('keeps the starter\u2019s perfect cast as it was, and never pays a shorter perfect cast less', () => {
    const z = ZONES.tower, plain = tierWeights(z, tags('day'));
    const at = (d) => ratio(tierWeights(z, tags('day', 'perfect'), undefined, 0, 1, rangeOf(d)), plain);
    at(RANGE.ref).slice(2).forEach((m, i) => expect(m).toBeCloseTo([1.4, 1.7, 2][i], 6));
    at(10).slice(2).forEach((m, i) => expect(m).toBeCloseTo([1.4, 1.7, 2][i], 6));
    const far = at(RANGE.to);
    expect(far[4]).toBeGreaterThan(2.9);
    expect(far[2]).toBeLessThan(far[3]);
    expect(far[3]).toBeLessThan(far[4]);
  });

  it('lifts Rare and up on any cast that lands further out', () => {
    const z = ZONES.tower, near = tierWeights(z, tags('day'), undefined, 0, 1, rangeOf(12)), far = tierWeights(z, tags('day'), undefined, 0, 1, rangeOf(28));
    expect(near).toEqual(tierWeights(z, tags('day')));
    expect(far[4] / near[4]).toBeCloseTo(1 + RANGE.tier[4] * rangeOf(28), 6);
    expect(far[0]).toBe(near[0]);
  });

  it('thins junk to none at full range, rolls bigger fish, and leaves the dredge alone', () => {
    const z = ZONES.spanish, n = 6000, count = (range, rod = null) => {
      const rand = seeded(3);
      let junk = 0, size = 0, fish = 0;
      for (let i = 0; i < n; i++) {
        const c = roll(z, tags('day'), rand, { range, rod });
        if (c.item.kind === 'junk') junk++;
        if (c.item.kind === 'fish') { size += c.size; fish++; }
      }
      return { junk, size: size / fish };
    };
    const near = count(0), far = count(1);
    expect(near.junk).toBeGreaterThan(n * 0.08);
    expect(far.junk).toBe(0);
    expect(far.size).toBeGreaterThan(near.size * 1.1);
    expect(count(1, ROD.dredge)).toEqual(count(0, ROD.dredge));
  });
});
