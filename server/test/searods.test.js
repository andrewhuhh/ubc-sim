import { describe, it, expect } from 'vitest';
import { apply, fresh, LINE } from '../../src/economy/actions.js';
import { AMBUSH, BY_ID, catchOf, parOf, roll, seeded } from '../../src/activities/fishing/fishloot.js';
import { BANDS, REACH_CAP, SNAP, STARTER_SEA, seaOf, snapMs } from '../../src/activities/fishing/depth.js';
import { offshoreZone } from '../../src/activities/fishing/offshore.js';
import { ZONES } from '../../src/activities/fishing/fishzones.js';
import { ROD } from '../../src/activities/fishing/roddata.js';
import { DAY_MS } from '../../src/core/gametime.js';

const T0 = Date.UTC(2026, 0, 1) + (5 + 12 / 24) * DAY_MS, DEEP = [-1620, -1180], SHELF = [-1500, 0];
const castFrom = (from, rod, seed = 1) => {
  const s = fresh(), meter = {};
  s.wallet.owned = rod ? [rod] : [];
  s.fishbook.total = AMBUSH.after;
  const r = apply(s, { t: 'cast', zone: offshoreZone(...from), d: 20, at: [from[0] + 20, from[1]], p: from, boat: 1, ...(rod ? { rod } : {}) }, { now: T0, meter, rand: seeded(seed), server: true, fix: { mode: 'sit', at: T0, x: from[0], z: from[1] } });
  return { s, meter, r };
};

describe('other rods in the deep sea', () => {
  it('refuses the Glass and Dredge rods out there and keeps them working on the shelf', () => {
    for (const id of ['glass', 'dredge']) {
      expect(seaOf(ROD[id])).toBe(null);
      expect(castFrom(DEEP, id).r).toEqual({ ok: false, err: 'deep_sea' });
      expect(castFrom(SHELF, id).r.ok).toBe(true);
    }
  });

  it('fishes each rod at its own band, decided on the server, and leaves the Predator rig as it was', () => {
    const band = (rod) => castFrom(DEEP, rod).meter.line.dd ?? 0;
    expect(band('heavy')).toBe(2);
    expect(band('jig')).toBe(2);
    expect(band('surf')).toBe(1);
    expect(band('redline')).toBe(1);
    expect(band(null)).toBe(STARTER_SEA.band);
    expect(band('twin')).toBe(0);
    const pred = castFrom(DEEP, 'predator').meter.line;
    expect(pred.dd).toBe(undefined);
    expect(pred.ds).toBe(undefined);
    expect(castFrom(SHELF, 'heavy').meter.line.dd).toBe(undefined);
    expect(seaOf(ROD.deep).band).toBe(BANDS);
  });

  it('rolls rarer, heavier fish for a rod that reaches deeper, never past REACH_CAP times the record', () => {
    const zone = ZONES.tower, tags = new Set(['day']), rand = seeded(4), stats = (depth) => {
      let rare = 0, size = 0, n = 0;
      for (let i = 0; i < 20000; i++) {
        const c = roll(zone, tags, rand, { deepSea: true, depth });
        if (c.item.tier >= 2) rare++;
        if (c.item.kind === 'fish') { size += c.size; n++; expect(c.size).toBeLessThan(REACH_CAP); }
      }
      return { rare, size: size / n };
    };
    const shallow = stats(0), deep = stats(2);
    expect(deep.rare).toBeGreaterThan(shallow.rare);
    expect(deep.size).toBeGreaterThan(shallow.size * 1.05);
  });

  it('parts the line on a weak rod at a server-rolled time that scales with rarity', () => {
    const rand = seeded(8), mean = (rod, tier) => {
      let t = 0;
      for (let i = 0; i < 4000; i++) t += snapMs(rod, tier, rand);
      return t / 4000;
    };
    expect(snapMs(null, 0, rand)).toBe(null);
    expect(snapMs(ROD.heavy, 4, rand)).toBe(null);
    expect(snapMs(ROD.predator, 4, rand)).toBe(null);
    expect(snapMs(ROD.deep, 4, rand)).toBe(null);
    expect(mean(null, 4) / 1000).toBeCloseTo(1 / SNAP[4], -1);
    expect(mean(null, 2)).toBeGreaterThan(mean(null, 4) * 3);
    expect(mean(ROD.redline, 4)).toBeGreaterThan(mean(null, 4) * 2);
  });

  it('tells the snap time on the hook and refuses a landing after it, whatever the client claims', () => {
    const line = { id: 'bluefin', kg: 200, zone: 'tower', tags: [], at: T0, b: { k: 'runner', at: 9000, nib: [], win: 900 }, ds: 1 };
    const hooked = (seed) => {
      const s = fresh(), meter = { line: { ...line, b: { ...line.b } } };
      s.fishbook.total = AMBUSH.after;
      const r = apply(s, { t: 'hook', r: 0 }, { now: T0 + 9000, meter, rand: seeded(seed), server: true });
      return { s, meter, r };
    };
    let a = null;
    for (let seed = 1; seed < 200 && !a; seed++) {
      const h = hooked(seed);
      if (h.r.ls > parOf(catchOf('bluefin', 200)) * LINE.par * 1000 + 2000) a = { h, seed };
    }
    expect(a).not.toBe(null);
    const { ls } = a.h.r;
    expect(a.h.meter.line.ls).toBe(ls);
    const late = apply(a.h.s, { t: 'land', won: true, q: { r: 0, f: 1, s: 0, l: 0, t: 1000 } }, { now: T0 + 9000 + ls + 100, meter: a.h.meter, rand: () => 0.99, server: true });
    expect(late).toEqual({ ok: false, err: 'snapped' });
    const again = hooked(a.seed);
    const early = apply(again.s, { t: 'land', won: true, q: { r: 0, f: 1, s: 0, l: 0 } }, { now: T0 + 9000 + ls - 100, meter: again.meter, rand: () => 0.99, server: true });
    expect(early.ok).toBe(true);
  });
});
