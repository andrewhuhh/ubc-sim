import { describe, it, expect } from 'vitest';
import { streakChip } from '../../src/activities/fishing/fishhud.js';
import { ROD, RODS } from '../../src/activities/fishing/roddata.js';
import { STREAK, shinyOdds } from '../../src/economy/actions.js';

describe('the fishing HUD streak chip', () => {
  it('shows on every rod whose catches the streak lifts, and never on the Dredge Rod', () => {
    expect(streakChip(null, 2)).toEqual({ n: 2, max: STREAK.max, from: null });
    for (const rod of RODS) expect(streakChip(rod, 1) === null).toBe(!!rod.scrap);
    expect(RODS.filter((r) => r.scrap).map((r) => r.id)).toEqual(['dredge']);
  });

  it('stays hidden until a streak starts', () => {
    for (const rod of [null, ...RODS]) expect(streakChip(rod, 0)).toBeNull();
    expect(streakChip(null, 1)).toEqual({ n: 1, max: STREAK.max, from: null });
  });

  it('marks the Glass ramp and max from its rod data and fills at 8', () => {
    const G = ROD.glass, S = G.streak;
    expect(streakChip(G, 1)).toEqual({ n: 1, max: 8, from: 3 });
    expect(streakChip(G, S.from)).toEqual({ n: 3, max: 8, from: 3 });
    expect(shinyOdds(G, S.from - 1)).toBe(S.base);
    expect(shinyOdds(G, S.from)).toBeGreaterThan(S.base);
    expect(streakChip(G, S.max)).toEqual({ n: 8, max: 8, from: 3 });
  });

  it('follows a reset and a rod swap from the one server streak, never a stale count', () => {
    expect(streakChip(ROD.glass, 0)).toBeNull();
    expect(streakChip(ROD.surf, 8)).toEqual({ n: STREAK.max, max: STREAK.max, from: null });
    expect(streakChip(ROD.glass, 8).n).toBe(8);
    expect(streakChip(ROD.glass, null)).toBeNull();
    expect(streakChip(ROD.glass, undefined)).toBeNull();
  });
});
