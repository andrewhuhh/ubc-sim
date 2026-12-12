import { describe, it, expect } from 'vitest';
import { apply, fresh, LINE } from '../../src/economy/actions.js';
import { AMBUSH, DEEP_BITE, BY_ID, TEMPERS, bitePlan, catchOf, parOf, gradeParts, newFight, stepFight, seeded } from '../../src/activities/fishing/fishloot.js';
import { offshoreZone } from '../../src/activities/fishing/offshore.js';
import { ROD, paceOf } from '../../src/activities/fishing/roddata.js';
import { DAY_MS } from '../../src/core/gametime.js';

const T0 = Date.UTC(2026, 0, 1) + (5 + 12 / 24) * DAY_MS, BITE = 9000;
const DEEP = [-1620, -1180], SHELF = [-1500, 0];
const owner = (...ids) => { const s = fresh(); s.wallet.owned = ids; s.fishbook.total = AMBUSH.after; return s; };
const median = (a) => a.sort((x, y) => x - y)[a.length >> 1];
const castAt = (from, rod, seed, perfect = false) => {
  const s = owner(...(rod ? [rod] : []));
  return apply(s, { t: 'cast', zone: offshoreZone(...from), d: 20, perfect, at: [from[0] + 20, from[1]], p: from, boat: 1, ...(rod ? { rod } : {}) }, { now: T0, rand: seeded(seed) });
};
const deepLine = (id, kg) => ({ id, kg, zone: 'tower', tags: [], at: T0, b: { k: 'runner', at: BITE, nib: [], win: 900 }, rod: 'deep' });
const hooked = (line) => {
  const s = owner('deep'), meter = { line };
  expect(apply(s, { t: 'hook', r: 0 }, { now: T0 + BITE, meter, server: true })).toEqual({ ok: true });
  return { s, meter };
};
const land = (s, meter, now) => apply(s, { t: 'land', won: true, q: { r: 0, f: 1, s: 0, l: 0 } }, { now, meter, rand: () => 0.99, server: true });

describe('deep-sea bites', () => {
  it('wait DEEP_BITE s longer for every temperament, after the perfect cast, and not on the shelf', () => {
    const tags = new Set(['day']), perfect = new Set(['day', 'perfect']);
    for (const [id, k] of [['mako', 'striker'], ['albacore', 'runner'], ['hagfish', 'nibbler'], ['opah', 'cautious']]) {
      const it = BY_ID[id], shore = [], deep = [], shoreP = [], deepP = [];
      for (let i = 1; i <= 401; i++) {
        shore.push(bitePlan(it, tags, seeded(i)).at);
        deep.push(bitePlan(it, tags, seeded(i), false, null, true).at);
        shoreP.push(bitePlan(it, perfect, seeded(i)).at);
        deepP.push(bitePlan(it, perfect, seeded(i), false, null, true).at);
      }
      expect(Math.abs(median(shore) - TEMPERS[k].wait[0] * 1000)).toBeLessThan(TEMPERS[k].wait[0] * 150);
      expect(median(deep) - median(shore)).toBeCloseTo(DEEP_BITE * 1000, -1);
      expect(median(deepP) - median(shoreP)).toBeCloseTo(DEEP_BITE * 1000, -1);
    }
  });

  it('come a quarter sooner on the Deep-Sea Rod, on top of the longer wait', () => {
    const it = BY_ID.albacore, tags = new Set(['day', 'deep']);
    for (let i = 1; i <= 50; i++) {
      const any = bitePlan(it, tags, seeded(i), false, null, true).at, deep = bitePlan(it, tags, seeded(i), false, ROD.deep, true).at;
      expect(Math.abs(deep - any * ROD.deep.deep.bite)).toBeLessThanOrEqual(1);
    }
  });

  it('are decided by the server from where the cast was thrown: any rod from the deep sea waits longer, the shelf does not', () => {
    const wait = (from, rod) => median(Array.from({ length: 301 }, (_, i) => castAt(from, rod, i + 1).line.b.at));
    expect(wait(DEEP, null) - wait(SHELF, null)).toBeGreaterThan(DEEP_BITE * 1000 * 0.7);
    expect(wait(DEEP, 'predator') - wait(SHELF, 'predator')).toBeGreaterThan(DEEP_BITE * 1000 * 0.7);
    expect(wait(DEEP, 'deep')).toBeLessThan(wait(DEEP, null));
  });
});

describe('the Deep-Sea Rod\u2019s slower fights', () => {
  const c = catchOf('albacore', 30), pace = paceOf(ROD.deep, c.item.tier), par = parOf(c) / pace;

  it('fill the catch bar at the rod\u2019s pace for the fish\u2019s tier: quick for a Rare, slowest for a Legendary', () => {
    expect(ROD.deep.fight.pace).toEqual([1, 1, 0.7, 0.55, 0.5]);
    expect(pace).toBeLessThan(1);
    const slow = newFight(c, seeded(1), { rod: ROD.deep }), fast = newFight(c, seeded(1));
    const a = slow.prog, b = fast.prog;
    stepFight(slow, 0.1, true, seeded(2));
    stepFight(fast, 0.1, true, seeded(2));
    expect(slow.prog - a).toBeCloseTo((fast.prog - b) * pace, 5);
  });

  it('stretch par with the pace: a landing under its share of the longer par is refused', () => {
    const early = hooked(deepLine('albacore', 30));
    expect(land(early.s, early.meter, T0 + BITE + par * LINE.par * 1000 - 50)).toEqual({ ok: false, err: 'too_fast' });
    const plain = hooked(deepLine('albacore', 30));
    expect(land(plain.s, plain.meter, T0 + BITE + parOf(c) * LINE.par * 1000 + 20)).toEqual({ ok: false, err: 'too_fast' });
    const ok = hooked(deepLine('albacore', 30));
    expect(land(ok.s, ok.meter, T0 + BITE + par * LINE.par * 1000 + 20).ok).toBe(true);
  });

  it('grade the reel against the longer par, so a fight landed at it grades like any other landed at its own', () => {
    const { s, meter } = hooked(deepLine('albacore', 30));
    const r = land(s, meter, T0 + BITE + par * 1000 + 20);
    expect(r.ok).toBe(true);
    expect(r.g).toBe(3);
    const deep = gradeParts(c, { hook: 0, win: 0.9, fight: 1, reel: par, par }), shore = gradeParts(c, { hook: 0, win: 0.9, fight: 1, reel: parOf(c), par: parOf(c) });
    expect(deep.r).toBeCloseTo(shore.r, 5);
  });
});
