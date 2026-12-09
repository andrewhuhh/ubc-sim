import { describe, it, expect } from 'vitest';
import { apply, fresh } from '../../src/economy/actions.js';
import { seeded } from '../../src/activities/fishing/fishloot.js';
import { ANCHORAGES } from '../../src/world/charterdata.js';
import { offshoreZone, boatOf, rodWhy } from '../../src/activities/fishing/offshore.js';
import { DAY_MS } from '../../src/core/gametime.js';

const T0 = Date.UTC(2026, 0, 1) + 5.5 * DAY_MS;
const why = (boat) => rodWhy({ boat: !!boat, speed: boat?.speed ?? 0 });

describe('casting from a charter deck', () => {
  it('fishes from a charter at anchor, and puts the rod away while she is under way, as a rowboat does', () => {
    expect(why(boatOf(null, { speed: 0.1 }))).toBe('');
    expect(why(boatOf(null, { speed: 6 }))).toBe('Slow down to fish');
    expect(boatOf(null, null)).toBe(null);
    const row = { it: { T: { spec: { boat: true } } }, speed: 0 };
    expect(boatOf(row, { speed: 6 })).toBe(row);
  });

  it('arms the Deep-Sea drop from a deck that held still, and refuses a cast thrown from where a moving deck was', () => {
    const a = ANCHORAGES[2], from = [a.x + 2, a.z + 1], cast = (fix) => {
      const s = fresh();
      s.wallet.owned = ['deep'];
      return apply(s, { t: 'cast', zone: offshoreZone(...from), perfect: true, d: 30, rod: 'deep', boat: 1, dr: 1, p: from, at: [from[0] - 30, from[1]] }, { now: T0, meter: {}, rand: seeded(1), server: true, fix: { mode: 'walk', deck: 2, at: T0, ...fix } });
    };
    expect(cast({ x: from[0], z: from[1] }).line.dp).toBeTruthy();
    expect(cast({ x: from[0] + 18, z: from[1] }).err).toBe('bad_spot');
  });

  it('gives a client that does not play the drop an ordinary Deep-Sea line it can bite on', () => {
    const a = ANCHORAGES[2], from = [a.x + 2, a.z + 1], s = fresh();
    s.wallet.owned = ['deep'];
    const r = apply(s, { t: 'cast', zone: offshoreZone(...from), perfect: true, d: 30, rod: 'deep', boat: 1, p: from, at: [from[0] - 30, from[1]] }, { now: T0, meter: {}, rand: seeded(1), server: true, fix: { mode: 'walk', deck: 2, at: T0, x: from[0], z: from[1] } });
    expect(r.ok).toBe(true);
    expect(r.line.dp).toBeUndefined();
    expect(r.line.b?.k).toBeTruthy();
  });
});
