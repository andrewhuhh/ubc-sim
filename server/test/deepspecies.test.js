import { describe, it, expect } from 'vitest';
import { apply, fresh } from '../../src/economy/actions.js';
import { AMBUSH, LOOT, ambushers, pool, roll, seeded } from '../../src/activities/fishing/fishloot.js';
import { BANDS, DEPTH, markAt } from '../../src/activities/fishing/depth.js';
import { offshoreZone } from '../../src/activities/fishing/offshore.js';
import { ZONES } from '../../src/activities/fishing/fishzones.js';
import { RODS, ROD } from '../../src/activities/fishing/roddata.js';
import { DAY_MS } from '../../src/core/gametime.js';

const DEEP = { thornyhead: 2, grenadier: 2, prowfish: 3, humboldt: 3, frilled: 4, giantsquid: 4 };
const IDS = new Set(Object.keys(DEEP));
const ALL_TAGS = ['day', 'night', 'twilight', 'rain', 'fog', 'snow', 'summer', 'winter', 'lowTide', 'highTide', 'sand', 'rock', 'perfect', 'deep', 'sea', 'fresh'];
const T0 = Date.UTC(2026, 0, 1) + (5 + 12 / 24) * DAY_MS, FROM = [-1620, -1180];
const HITS = Array.from({ length: BANDS }, (_, i) => markAt(i) + 20);
const ctx = (meter, now, seed) => ({ now, meter, rand: seeded(seed), server: true, fix: { mode: 'sit', at: now, x: FROM[0], z: FROM[1] } });

describe('the deep-only species', () => {
  it('are in LOOT with the bands they were given', () => {
    for (const [id, band] of Object.entries(DEEP)) expect(LOOT.find((it) => it.id === id)?.band).toBe(band);
    expect(LOOT.filter((it) => it.band).map((it) => it.id).sort()).toEqual([...IDS].sort());
  });

  it('never bite from the shore or above their band, whatever the conditions', () => {
    for (const zone of Object.values(ZONES)) {
      const tags = new Set([zone.id, zone.kind, ...ALL_TAGS]);
      expect(pool(zone, tags).some(([it]) => IDS.has(it.id))).toBe(false);
      expect(ambushers(zone, tags).some(([it]) => IDS.has(it.id))).toBe(false);
      expect(ambushers(zone, tags, 3).some(([it]) => IDS.has(it.id))).toBe(false);
      for (let band = 0; band <= BANDS; band++) {
        const ids = new Set(pool(zone, tags, band).map(([it]) => it.id));
        for (const [id, b] of Object.entries(DEEP)) if (!zone.fresh) expect(ids.has(id)).toBe(band >= b);
      }
    }
  });

  it('never roll on any rod without a drop', () => {
    const zone = ZONES[offshoreZone(...FROM)], rand = seeded(5);
    for (const rod of [null, ...RODS]) {
      for (let i = 0; i < 4000; i++) {
        const c = roll(zone, new Set(['night', 'deep', 'perfect']), rand, { rod, deepSea: true, luck: 0.4 });
        expect(IDS.has(c.item.id)).toBe(false);
      }
    }
  });

  it('never roll for another rod fishing its own deep-sea band', () => {
    const zone = ZONES[offshoreZone(...FROM)], rand = seeded(6);
    for (const rod of RODS.filter((r) => !r.deep && r.sea)) {
      for (let i = 0; i < 4000; i++) {
        const c = roll(zone, new Set(['night', 'perfect']), rand, { rod, deepSea: true, luck: 0.4, depth: rod.sea.band || BANDS - 1 });
        expect(IDS.has(c.item.id)).toBe(false);
      }
    }
  });

  it('roll at their band on the Deep-Sea Rod, and none from a deeper band rolls above it', () => {
    const zone = ZONES[offshoreZone(...FROM)], rand = seeded(9);
    for (let band = 1; band <= BANDS; band++) {
      const seen = new Set();
      for (let i = 0; i < 60000; i++) {
        const id = roll(zone, new Set(['night', 'deep']), rand, { rod: ROD.deep, deepSea: true, depth: band }).item.id;
        if (IDS.has(id)) seen.add(id);
      }
      expect([...seen].sort()).toEqual(Object.keys(DEEP).filter((id) => DEEP[id] <= band).sort());
    }
  }, 30000);

  it('stay out of reach of a forged depth: only the drop act sets it', () => {
    for (let seed = 1; seed <= 150; seed++) {
      const s = fresh(), meter = {};
      s.wallet.owned = ['deep'];
      s.fishbook.total = AMBUSH.after;
      const r = apply(s, { t: 'cast', zone: offshoreZone(...FROM), d: 20, at: [FROM[0] + 20, FROM[1]], p: FROM, boat: 1, rod: 'deep', dr: 1, depth: BANDS, dd: BANDS }, ctx(meter, T0, seed));
      expect(r.ok).toBe(true);
      expect(IDS.has(meter.line.id)).toBe(false);
      const d = apply(s, { t: 'drop', w: HITS, depth: BANDS, dd: BANDS }, ctx(meter, T0 + markAt(0) + DEPTH.tol + 30, seed + 500));
      expect(d.line.dd).toBe(0);
      expect(IDS.has(d.line.id)).toBe(false);
    }
  });
});
