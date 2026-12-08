import { describe, it, expect } from 'vitest';
import { apply, fresh } from '../../src/economy/actions.js';
import { roll, seeded, AMBUSH, BY_ID } from '../../src/activities/fishing/fishloot.js';
import { ZONES } from '../../src/activities/fishing/fishzones.js';
import { DEEP_SEA, deepSea, coastDist, offshoreZone } from '../../src/activities/fishing/offshore.js';
import { ROD } from '../../src/activities/fishing/roddata.js';
import { DAY_MS } from '../../src/core/gametime.js';

const T0 = Date.UTC(2026, 0, 1) + (5 + 12 / 24) * DAY_MS;
const owner = (...ids) => { const s = fresh(); s.wallet.owned = ids; s.fishbook.total = AMBUSH.after; return s; };
const DEEP = { tower: [-1620, -1180], wreck: [-1520, 360], spanish: [1560, -2280] };
const shelf = [-1500, 0];
const cast = (s, from, extra = {}, seed = 1) => apply(s, { t: 'cast', zone: offshoreZone(...from), d: 20, at: [from[0] + 20, from[1]], p: from, ...extra }, { now: T0, rand: seeded(seed) });

describe('the deep sea', () => {
  it('starts at the Bluewater rod\u2019s line, 250 m from the coast', () => {
    expect(DEEP_SEA.off).toBe(ROD.deep.deep.off);
    for (const [id, p] of Object.entries(DEEP)) {
      expect(deepSea(...p)).toBe(true);
      expect(offshoreZone(...p)).toBe(id);
    }
    expect(coastDist(...shelf, DEEP_SEA.off)).toBeLessThan(DEEP_SEA.off);
    expect(deepSea(...shelf)).toBe(false);
    expect(deepSea(0, 0)).toBe(false);
  });

  it('rolls no junk for any rod, and treasure as often as anywhere', () => {
    const tags = new Set(['day', 'rain']), rand = seeded(7);
    let junk = 0, treasure = 0, shelfJunk = 0;
    for (let i = 0; i < 20000; i++) {
      const a = roll(ZONES.tower, tags, rand, { deepSea: true }).item, b = roll(ZONES.tower, tags, rand).item;
      if (a.kind === 'junk') junk++;
      if (a.kind === 'treasure') treasure++;
      if (b.kind === 'junk') shelfJunk++;
    }
    expect(junk).toBe(0);
    expect(shelfJunk).toBeGreaterThan(1000);
    expect(treasure).toBeGreaterThan(0);
  });

  it('lands no junk from a cast thrown there, from a boat or not, and still rolls junk on the shelf', () => {
    const kinds = (from, extra) => {
      const seen = new Set();
      for (let i = 1; i <= 600; i++) {
        const r = cast(owner(), from, extra, i);
        expect(r.ok).toBe(true);
        seen.add(BY_ID[r.line.id].kind);
      }
      return seen;
    };
    for (const p of Object.values(DEEP)) {
      expect(kinds(p, { boat: 1 }).has('junk')).toBe(false);
      expect(kinds(p, {}).has('junk')).toBe(false);
    }
    expect(kinds(shelf, { boat: 1 }).has('junk')).toBe(true);
  });

  it('refuses the dredge rod out there, and keeps it working on the shelf', () => {
    for (const p of Object.values(DEEP)) expect(cast(owner('dredge'), p, { rod: 'dredge', boat: 1 })).toEqual({ ok: false, err: 'deep_sea' });
    expect(cast(owner('dredge'), shelf, { rod: 'dredge', boat: 1 }).ok).toBe(true);
  });

  it('keeps the Bluewater rod\u2019s boat and 250 m rules', () => {
    expect(cast(owner('deep'), DEEP.tower, { rod: 'deep' })).toEqual({ ok: false, err: 'shallow' });
    expect(cast(owner('deep'), shelf, { rod: 'deep', boat: 1 })).toEqual({ ok: false, err: 'shallow' });
    expect(cast(owner('deep'), DEEP.tower, { rod: 'deep', boat: 1 }).ok).toBe(true);
  });
});
