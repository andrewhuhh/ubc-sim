import { describe, it, expect } from 'vitest';
import { apply, fresh, LINE } from '../../src/economy/actions.js';
import { AMBUSH, BY_ID, catchOf, parOf, roll, seeded, noCommons } from '../../src/activities/fishing/fishloot.js';
import { DEPTH, SPOOL, BANDS, DROP_END, spoolOf, holdsOf, overrunAt, bandAt, stretchAt, tiersAt, growAt } from '../../src/activities/fishing/depth.js';
import { offshoreZone } from '../../src/activities/fishing/offshore.js';
import { ZONES } from '../../src/activities/fishing/fishzones.js';
import { ROD, paceOf } from '../../src/activities/fishing/roddata.js';
import { DAY_MS } from '../../src/core/gametime.js';

const T0 = Date.UTC(2026, 0, 1) + (5 + 12 / 24) * DAY_MS, FROM = [-1620, -1180];
/** Three clean holds from the splash that run the line past the band-4 mark before the drift sets it. */
const DEEP4 = [[700, 1540], [1720, 2360], [2540, 3070]];
/** One hold from the splash past its overrun, closed just after it as the client sends it: tangles at splash + limit. */
const NEST = [[700, 1601]];
const angler = (rod = 'deep') => { const s = fresh(); s.wallet.owned = [rod]; s.fishbook.total = AMBUSH.after; return { s, meter: {} }; };
const ctx = (meter, now, seed = 1) => ({ now, meter, rand: seeded(seed), server: true, fix: { mode: 'sit', at: now, x: FROM[0], z: FROM[1] } });
const cast = ({ s, meter }, rod = 'deep', seed = 1) => apply(s, { t: 'cast', zone: offshoreZone(...FROM), d: 20, at: [FROM[0] + 20, FROM[1]], p: FROM, boat: 1, rod, dr: 1 }, ctx(meter, T0, seed));
const drop = ({ s, meter }, h, now, seed = 2) => apply(s, { t: 'drop', h }, ctx(meter, now, seed));

describe('the Deep-Sea drop', () => {
  it('plays the free spool: line out grows with each hold squared, a hold past the overrun tangles a band shallower, and the drift sets it', () => {
    expect(spoolOf([])).toMatchObject({ depth: 0, band: 0, stop: DROP_END, tangle: false });
    expect(spoolOf([[700, 1500]]).depth).toBeCloseTo(SPOOL.gain * 800 ** 2);
    expect(spoolOf([[0, 1500]]).depth).toBeCloseTo(SPOOL.gain * 800 ** 2);
    expect(spoolOf([[700, 1000], [1100, 1400]]).depth).toBeCloseTo(SPOOL.gain * (300 ** 2 + (1400 - 1000 - SPOOL.regrip) ** 2));
    const deep = spoolOf(DEEP4);
    expect(deep.depth).toBeGreaterThan(DEPTH.m[BANDS]);
    expect(deep).toMatchObject({ band: BANDS, stop: DROP_END, tangle: false });
    const nest = spoolOf(NEST);
    expect(nest).toMatchObject({ tangle: true, stop: DEPTH.splash + SPOOL.limit, band: Math.max(0, bandAt(SPOOL.gain * SPOOL.limit ** 2) - 1) });
    const late = spoolOf([[700, 1540], [1720, 2360], [2540, 3500]]);
    expect(late.tangle).toBe(true);
    expect(late.stop).toBeCloseTo(2540 + overrunAt(spoolOf(DEEP4.slice(0, 2)).depth));
    expect(spoolOf([[2900, 3600]])).toMatchObject({ tangle: false, stop: DROP_END });
    expect(spoolOf([[2900, 3600]]).depth).toBeCloseTo(SPOOL.gain * (DROP_END - 2900) ** 2);
    expect(spoolOf([[700, null]], 1200)).toMatchObject({ on: 700, tangle: false });
    expect(spoolOf([[700, null]], 1200).depth).toBeCloseTo(SPOOL.gain * 500 ** 2);
    expect([0, 119, 120, 299, 300].map(bandAt)).toEqual([0, 0, 1, 3, 4]);
    expect(spoolOf([[0, 1], [2, 3], [10, 690]]).depth).toBe(0);
    expect(spoolOf([[700, 1000], [1050, 1150]]).depth).toBeCloseTo(SPOOL.gain * 300 ** 2);
  });

  it('cleans the holds it is sent: in order, apart, and none past the server clock', () => {
    expect(holdsOf(DEEP4, DROP_END)).toEqual(DEEP4);
    expect(holdsOf(DEEP4, 2400)).toEqual(DEEP4.slice(0, 2));
    expect(holdsOf([[900, 800]], DROP_END)).toEqual([]);
    expect(holdsOf([[700, 1500], [1400, 1800]], DROP_END)).toEqual([[700, 1500]]);
    expect(holdsOf('x', DROP_END)).toEqual([]);
    expect(holdsOf(Array.from({ length: 40 }, (_, i) => [i * 10, i * 10 + 5]), DROP_END)).toHaveLength(SPOOL.holds);
  });

  it('hides the catch at the cast, so a drop is never a choice between two rolls', () => {
    const a = angler(), r = cast(a);
    expect(r.ok).toBe(true);
    expect(r.line).toEqual({ zone: offshoreZone(...FROM), tags: expect.any(Array), at: T0, rod: 'deep', dp: 1 });
    expect(a.meter.line.id).toBeTruthy();
    const shelf = angler('predator');
    expect(cast(shelf, 'predator').line.id).toBeTruthy();
  });

  it('reads the depth from the holds against the server clock, and ignores any depth the client claims', () => {
    const a = angler();
    cast(a);
    const r = apply(a.s, { t: 'drop', h: DEEP4, dd: 0, depth: 0 }, ctx(a.meter, T0 + DROP_END + 30));
    expect(r.ok).toBe(true);
    expect(r.line.dd).toBe(BANDS);
    expect(r.line.id).toBeTruthy();
    const b = angler();
    cast(b);
    expect(apply(b.s, { t: 'drop', h: [], dd: BANDS, depth: BANDS }, ctx(b.meter, T0 + DROP_END + 30)).line.dd).toBe(0);
  });

  it('voids holds dated past the server clock, so a forged deep drop sent early scores only what has happened', () => {
    const a = angler();
    cast(a);
    const nest = spoolOf(NEST), r = drop(a, [...NEST, [2000, 2500]], T0 + nest.stop + 30);
    expect(r.ok).toBe(true);
    expect(r.line.dd).toBe(nest.band);
    const b = angler();
    cast(b);
    expect(drop(b, DEEP4, T0 + 1600)).toEqual({ ok: false, err: 'early' });
  });

  it('refuses a drop sent while the spool still runs, then takes it once the drift sets it', () => {
    const a = angler();
    cast(a);
    expect(drop(a, DEEP4.slice(0, 2), T0 + 2500)).toEqual({ ok: false, err: 'early' });
    expect(a.meter.line.dd).toBe(undefined);
    expect(drop(a, DEEP4.slice(0, 2), T0 + DROP_END + 30).line.dd).toBe(spoolOf(DEEP4.slice(0, 2)).band);
  });

  it('takes a tangled drop as soon as the overrun has passed, one band shallower', () => {
    const a = angler(), nest = spoolOf(NEST);
    cast(a);
    expect(drop(a, NEST, T0 + nest.stop + 30).line.dd).toBe(nest.band);
  });

  it('counts the band-4 mark as the perfect cast on the Deep-Sea Rod, and only that', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const a = angler(), at = T0 + DROP_END + 30;
      apply(a.s, { t: 'cast', zone: offshoreZone(...FROM), d: 20, at: [FROM[0] + 20, FROM[1]], p: FROM, boat: 1, rod: 'deep', dr: 1, perfect: true }, ctx(a.meter, T0, seed));
      expect(a.meter.line.tags).not.toContain('perfect');
      const r = drop(a, DEEP4, at, seed + 300);
      expect(r.line.tags).toContain('perfect');
      expect(noCommons(ROD.deep, new Set(r.line.tags))).toBe(true);
      expect(BY_ID[r.line.id].tier).toBeGreaterThan(0);
      const b = angler();
      apply(b.s, { t: 'cast', zone: offshoreZone(...FROM), d: 20, at: [FROM[0] + 20, FROM[1]], p: FROM, boat: 1, rod: 'deep', dr: 1, perfect: true }, ctx(b.meter, T0, seed));
      const shallow = drop(b, DEEP4.slice(0, 2), at, seed + 300).line;
      expect(shallow.tags).not.toContain('perfect');
      expect(noCommons(ROD.deep, new Set(shallow.tags))).toBe(false);
      expect(BY_ID[shallow.id].tier).toBeGreaterThan(1);
    }
  });

  it('takes one drop a line, and a late one keeps the hidden band-0 catch', () => {
    const a = angler();
    cast(a);
    const hidden = a.meter.line.id;
    const r = drop(a, DEEP4, T0 + DROP_END + LINE.lag + 100);
    expect(r.line.dd).toBe(0);
    expect(r.line.id).toBe(hidden);
    expect(drop(a, DEEP4, T0 + DROP_END + LINE.lag + 200)).toEqual({ ok: false, err: 'no_line' });
    const shelf = angler('predator');
    cast(shelf, 'predator');
    expect(drop(shelf, DEEP4, T0 + DROP_END + 30)).toEqual({ ok: false, err: 'no_line' });
  });

  it('bites after the drop stops, with no nibble during it', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const a = angler();
      cast(a, 'deep', seed);
      const stop = DROP_END, line = drop(a, DEEP4, T0 + stop + 30, seed + 100).line;
      expect(line.b.at).toBeGreaterThanOrEqual(stop + DEPTH.settle);
      for (const t of line.b.nib) expect(t).toBeGreaterThan(stop);
    }
  });

  it('lets nothing nibble within settle of the stop, so a hold that worked or ended the drop can never strike a nibble', () => {
    let nibs = 0;
    for (let seed = 1; seed <= 80; seed++) {
      const a = angler(), h = seed % 2 ? NEST : DEEP4, stop = spoolOf(h).stop;
      cast(a, 'deep', seed);
      const line = drop(a, h, T0 + stop + 30, seed + 100).line;
      nibs += line.b.nib.length;
      for (const t of line.b.nib) expect(t).toBeGreaterThan(stop + DEPTH.settle);
      expect(line.b.at).toBeGreaterThanOrEqual(stop + DEPTH.settle);
    }
    expect(nibs).toBeGreaterThan(0);
  });

  it('rolls rarer fish deeper', () => {
    const zone = ZONES[offshoreZone(...FROM)], tags = new Set(['day', 'deep']), rand = seeded(11), tier = (depth) => {
      const n = [0, 0, 0, 0, 0, 0];
      for (let i = 0; i < 20000; i++) n[roll(zone, tags, rand, { rod: ROD.deep, deepSea: true, depth }).item.tier]++;
      return n;
    };
    const top = tier(BANDS), bottom = tier(0);
    expect(tiersAt(BANDS)[3]).toBeGreaterThan(1);
    expect(top[3] / top[2]).toBeGreaterThan((bottom[3] / bottom[2]) * 1.03);
    expect(top[0] + top[1]).toBe(0);
  });

  it('grows deep fish on log odds: median 30\u201350% heavier at the deepest band, easing toward 2.5\u00d7 and never past it', () => {
    const { over, cap, size } = ROD.deep.deep, rand = seeded(21), n = 40000, top = [], flat = [];
    for (let i = 0; i < n; i++) {
      const s = rand() ** size * over;
      flat.push(s);
      top.push(growAt(BANDS, s, rand(), over, cap));
      expect(growAt(0, s, rand(), over, cap)).toBe(s);
    }
    const mid = (a) => a.sort((x, y) => x - y)[a.length >> 1];
    expect(mid(top) / mid(flat)).toBeGreaterThan(1.3);
    expect(mid(top) / mid(flat)).toBeLessThan(1.5);
    expect(Math.max(...top)).toBeLessThan(cap);
    expect(top.filter((x) => x >= 2.4).length / n).toBeLessThan(0.01);
  });

  it('stretches par with depth: the too_fast floor and the reel grade follow the longer fight', () => {
    const c = catchOf('albacore', 30), base = parOf(c) / paceOf(ROD.deep, c.item.tier), deep = base * stretchAt(BANDS);
    expect(stretchAt(0)).toBe(1);
    expect(stretchAt(BANDS)).toBeGreaterThan(1.2);
    const hooked = (dd) => {
      const s = fresh(), meter = { line: { id: 'albacore', kg: 30, zone: 'tower', tags: [], at: T0, b: { k: 'runner', at: 9000, nib: [], win: 900 }, rod: 'deep', dp: 1, dd } };
      s.wallet.owned = ['deep'];
      expect(apply(s, { t: 'hook', r: 0 }, { now: T0 + 9000, meter, server: true })).toEqual({ ok: true });
      return (at, q = { r: 0, f: 1, s: 0, l: 0 }) => apply(s, { t: 'land', won: true, q }, { now: T0 + 9000 + at, meter, rand: () => 0.99, server: true });
    };
    expect(hooked(BANDS)(base * LINE.par * 1000 + 20)).toEqual({ ok: false, err: 'too_fast' });
    expect(hooked(BANDS)(deep * LINE.par * 1000 + 20).ok).toBe(true);
    expect(hooked(0)(base * LINE.par * 1000 + 20).ok).toBe(true);
    expect(hooked(BANDS)(deep * 1000 + 20).g).toBe(3);
  });
});
