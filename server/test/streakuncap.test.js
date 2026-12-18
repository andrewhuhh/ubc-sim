import { describe, it, expect } from 'vitest';
import { apply, fresh, STREAK, shinyOdds } from '../../src/economy/actions.js';
import { AMBUSH, catchOf, parOf, seeded } from '../../src/activities/fishing/fishloot.js';
import { ROD } from '../../src/activities/fishing/roddata.js';
import { streakChip } from '../../src/activities/fishing/fishhud.js';
import { DAY_MS } from '../../src/core/gametime.js';

const T0 = Date.UTC(2026, 0, 1) + (5 + 12 / 24) * DAY_MS, BITE = 6000;
const line = (rod) => ({ id: 'coho', kg: 2, zone: 'tower', tags: [], at: T0, b: { k: 'runner', at: BITE, nib: [], win: 900 }, ...(rod ? { rod } : {}) });
const clean = { r: 0, f: 1, s: 0, l: 0 }, sloppy = { r: 0, f: 0.4, s: 2, l: 3 };
const landed = (rod, sk, q = clean) => {
  const s = fresh(), meter = { line: line(rod), sk };
  if (rod) s.wallet.owned = [rod];
  s.fishbook.total = AMBUSH.after;
  apply(s, { t: 'hook', r: 0, w: [] }, { now: T0 + BITE, meter, server: true });
  const c = catchOf('coho', 2);
  return apply(s, { t: 'land', won: true, q }, { now: T0 + BITE + parOf(c) * 1000 + 20, meter, rand: () => 0.99, server: true });
};

describe('the fishing streak count has no ceiling', () => {
  it('keeps counting past the odds cap on the starter rod and on the Glass Rod', () => {
    for (const [rod, max] of [[null, STREAK.max], ['glass', ROD.glass.streak.max]]) {
      for (const from of [max - 1, max, max + 1, 40, 250]) {
        const r = landed(rod, from);
        expect(r.g).toBeGreaterThanOrEqual(2);
        expect(r.sk).toBe(from + 1);
      }
    }
  });

  it('still resets to 0 on a catch under Great', () => {
    for (const sk of [3, STREAK.max + 1, 120]) {
      const r = landed(null, sk, sloppy);
      expect(r.g).toBeLessThan(2);
      expect(r.sk).toBe(0);
    }
  });

  it('shows the whole count on the HUD chip, on every rod', () => {
    expect(streakChip(null, 5).n).toBe(5);
    expect(streakChip(null, 6).n).toBe(6);
    expect(streakChip(ROD.surf, 137).n).toBe(137);
    expect(streakChip(ROD.glass, 9)).toEqual({ n: 9, from: 3 });
    expect(streakChip(ROD.glass, 0)).toBeNull();
  });

  it('leaves the odds where the old cap put them', () => {
    for (const rod of Object.values(ROD)) {
      const S = rod.streak;
      if (!S) continue;
      for (const legend of [false, true]) expect(shinyOdds(rod, S.max + 40, legend)).toBe(shinyOdds(rod, S.max, legend));
    }
    expect(shinyOdds(null, 200)).toBe(shinyOdds(null, STREAK.max));
  });

  it('rolls the same cast at any streak past the cap', () => {
    const cast = (sk) => {
      const s = fresh(), meter = { sk };
      return apply(s, { t: 'cast', zone: 'tower', d: 4 }, { now: T0, meter, rand: seeded(9), server: true });
    };
    const a = cast(STREAK.max), b = cast(STREAK.max + 30);
    expect(a.ok).toBe(true);
    expect(b.ok).toBe(true);
    expect(b.line).toEqual({ ...a.line, sk: STREAK.max + 30 });
  });
});
