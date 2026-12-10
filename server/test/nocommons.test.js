import { describe, it, expect } from 'vitest';
import { apply, fresh } from '../../src/economy/actions.js';
import { AMBUSH, BY_ID, noCommons, roll, tierWeights, seeded } from '../../src/activities/fishing/fishloot.js';
import { RODS, ROD } from '../../src/activities/fishing/roddata.js';
import { ZONES } from '../../src/activities/fishing/fishzones.js';
import { DAY_MS } from '../../src/core/gametime.js';
import { commonsToast, deepSea, NO_COMMON_TOASTS } from '../../src/activities/fishing/offshore.js';

const T0 = Date.UTC(2026, 0, 1) + (5 + 12 / 24) * DAY_MS;
const tiersOf = (zone, tags, rod, n = 4000) => {
  const rand = seeded(7), t = [0, 0, 0, 0, 0, 0];
  for (let i = 0; i < n; i++) {
    const { item } = roll(zone, tags, rand, { rod });
    if (item.kind !== 'junk' && item.kind !== 'treasure') t[item.tier]++;
  }
  return t;
};

describe('perfect casts on specialty rods (AGA-546)', () => {
  it('keep Commons off every specialty rod but the Dredge Rod, only on a perfect cast', () => {
    const perfect = new Set(['day', 'perfect']), plain = new Set(['day']);
    for (const rod of RODS) {
      expect(noCommons(rod, perfect)).toBe(!rod.scrap);
      expect(noCommons(rod, plain)).toBe(false);
    }
    expect(noCommons(null, perfect)).toBe(false);
    expect(ROD.dredge.scrap).toBeTruthy();
  });

  it('roll no Common on a perfect cast with a specialty rod, and Commons as before without one', () => {
    const zone = { ...ZONES.tower, junk: 0, hidden: [] }, perfect = new Set(['day', 'perfect']);
    for (const id of ['surf', 'jig', 'redline', 'predator', 'heavy', 'twin', 'glass']) expect(tiersOf(zone, perfect, ROD[id])[0]).toBe(0);
    expect(tiersOf(zone, perfect, null)[0]).toBeGreaterThan(1000);
    expect(tiersOf(zone, new Set(['day']), ROD.surf)[0]).toBeGreaterThan(1000);
  });

  it('reweights the other tiers in proportion', () => {
    const zone = { ...ZONES.tower, junk: 0, hidden: [] }, tags = new Set(['day', 'perfect']);
    const tw = tierWeights(zone, tags), t = tiersOf(zone, tags, ROD.twin, 20000), sum = tw.slice(1, 5).reduce((a, b) => a + b, 0), got = t.reduce((a, b) => a + b, 0);
    for (let i = 1; i < 5; i++) expect(Math.abs(t[i] / got - tw[i] / sum)).toBeLessThan(0.015);
  });

  it('falls back to the whole pool at a spot with nothing but Commons', () => {
    const zone = { ...ZONES.tower, junk: 0, hidden: [], tiers: [1, 0, 0, 0, 0] };
    const t = tiersOf(zone, new Set(['day', 'perfect']), ROD.surf, 500);
    expect(t[0]).toBeGreaterThan(490);
    expect(t[0]).toBe(t.reduce((a, b) => a + b, 0));
  });

  it('holds on the server cast: a perfect line on an owned rod never holds a Common', () => {
    const commons = { rod: 0, starter: 0 };
    for (let i = 1; i <= 400; i++) {
      for (const rod of ['surf', null]) {
        const s = fresh();
        s.wallet.owned = rod ? [rod] : [];
        s.fishbook.total = AMBUSH.after;
        const r = apply(s, { t: 'cast', zone: 'tower', perfect: true, d: 32, ...(rod ? { rod } : {}) }, { now: T0 + i * 3600e3, rand: seeded(i) });
        expect(r.ok).toBe(true);
        const it = BY_ID[r.line.id];
        if (it.kind !== 'junk' && it.kind !== 'treasure' && it.tier === 0) commons[rod ? 'rod' : 'starter']++;
      }
    }
    expect(commons.rod).toBe(0);
    expect(commons.starter).toBeGreaterThan(40);
  });

  it('toasts only from shore, never from a boat or the deep sea, and only the first few times (AGA-552)', () => {
    const perfect = new Set(['day', 'perfect']), DEEP = [-1620, -1180];
    expect(deepSea(...DEEP)).toBe(true);
    expect(commonsToast(ROD.surf, perfect, false, null, 0)).toBe(true);
    expect(commonsToast(ROD.surf, perfect, true, null, 0)).toBe(false);
    expect(commonsToast(ROD.deep, perfect, true, DEEP, 0)).toBe(false);
    expect(commonsToast(ROD.predator, perfect, false, DEEP, 0)).toBe(false);
    expect(commonsToast(ROD.surf, perfect, false, null, NO_COMMON_TOASTS)).toBe(false);
    expect(commonsToast(ROD.surf, new Set(['day']), false, null, 0)).toBe(false);
    expect(commonsToast(null, perfect, false, null, 0)).toBe(false);
  });
});
