import { describe, it, expect } from 'vitest';
import { apply, fresh, LINE } from '../../src/economy/actions.js';
import { AMBUSH, BY_ID, catchOf, parOf, roll, seeded } from '../../src/activities/fishing/fishloot.js';
import { DEPTH, BANDS, DROP_END, markAt, depthOf, stopAt, stretchAt, tiersAt, growAt } from '../../src/activities/fishing/depth.js';
import { offshoreZone } from '../../src/activities/fishing/offshore.js';
import { ZONES } from '../../src/activities/fishing/fishzones.js';
import { ROD } from '../../src/activities/fishing/roddata.js';
import { DAY_MS } from '../../src/core/gametime.js';

const T0 = Date.UTC(2026, 0, 1) + (5 + 12 / 24) * DAY_MS, FROM = [-1620, -1180];
const HITS = Array.from({ length: BANDS }, (_, i) => markAt(i) + 20);
const angler = (rod = 'deep') => { const s = fresh(); s.wallet.owned = [rod]; s.fishbook.total = AMBUSH.after; return { s, meter: {} }; };
const ctx = (meter, now, seed = 1) => ({ now, meter, rand: seeded(seed), server: true, fix: { mode: 'sit', at: now, x: FROM[0], z: FROM[1] } });
const cast = ({ s, meter }, rod = 'deep', seed = 1) => apply(s, { t: 'cast', zone: offshoreZone(...FROM), d: 20, at: [FROM[0] + 20, FROM[1]], p: FROM, boat: 1, rod, dr: 1 }, ctx(meter, T0, seed));
const drop = ({ s, meter }, w, now, seed = 2) => apply(s, { t: 'drop', w }, ctx(meter, now, seed));

describe('the Deep-Sea drop', () => {
  it('counts marks hit in a row from the first, and stops at the first miss or off tap', () => {
    expect(depthOf([])).toBe(0);
    expect(depthOf(HITS)).toBe(BANDS);
    expect(depthOf(HITS.slice(0, 2))).toBe(2);
    expect(depthOf([HITS[0], HITS[1] + DEPTH.tol + 40, HITS[2], HITS[3]])).toBe(1);
    expect(depthOf([HITS[0] - 400, ...HITS])).toBe(0);
    expect(stopAt(BANDS, HITS)).toBe(HITS.at(-1));
    expect(stopAt(1, [HITS[0]])).toBe(markAt(1) + DEPTH.tol);
    expect(stopAt(1, [HITS[0], HITS[0] + 300])).toBe(HITS[0] + 300);
  });

  it('hides the catch at the cast, so a drop is never a choice between two rolls', () => {
    const a = angler(), r = cast(a);
    expect(r.ok).toBe(true);
    expect(r.line).toEqual({ zone: offshoreZone(...FROM), tags: expect.any(Array), at: T0, rod: 'deep', dp: 1 });
    expect(a.meter.line.id).toBeTruthy();
    const shelf = angler('predator');
    expect(cast(shelf, 'predator').line.id).toBeTruthy();
  });

  it('reads the depth from the taps against the server clock, and ignores any depth the client claims', () => {
    const a = angler();
    cast(a);
    const r = apply(a.s, { t: 'drop', w: HITS, dd: 0, depth: 0 }, ctx(a.meter, T0 + HITS.at(-1) + 30));
    expect(r.ok).toBe(true);
    expect(r.line.dd).toBe(BANDS);
    expect(r.line.id).toBeTruthy();
    const b = angler();
    cast(b);
    expect(apply(b.s, { t: 'drop', w: [], dd: BANDS, depth: BANDS }, ctx(b.meter, T0 + markAt(0) + DEPTH.tol + 30)).line.dd).toBe(0);
  });

  it('scores a forged deep drop sent before its marks have passed on the server clock as no depth', () => {
    const a = angler();
    cast(a);
    const r = drop(a, HITS, T0 + markAt(1));
    expect(r.ok).toBe(true);
    expect(r.line.dd).toBe(0);
  });

  it('refuses a drop sent while it is still running, then takes it once its next mark has passed', () => {
    const a = angler();
    cast(a);
    expect(drop(a, HITS.slice(0, 2), T0 + markAt(1) + 40)).toEqual({ ok: false, err: 'early' });
    expect(a.meter.line.dd).toBe(undefined);
    expect(drop(a, HITS.slice(0, 2), T0 + markAt(2) + DEPTH.tol + 30).line.dd).toBe(2);
  });

  it('voids taps dated past the server clock, so a forged list scores nothing', () => {
    const a = angler();
    cast(a);
    const r = drop(a, [...HITS.slice(0, 1), markAt(3) + 20], T0 + markAt(1) + DEPTH.tol + 30);
    expect(r.ok).toBe(true);
    expect(r.line.dd).toBe(0);
  });

  it('takes one drop a line, and a late one keeps the hidden band-0 catch', () => {
    const a = angler();
    cast(a);
    const hidden = a.meter.line.id;
    const r = drop(a, HITS, T0 + DROP_END + LINE.lag + 100);
    expect(r.line.dd).toBe(0);
    expect(r.line.id).toBe(hidden);
    expect(drop(a, HITS, T0 + DROP_END + LINE.lag + 200)).toEqual({ ok: false, err: 'no_line' });
    const shelf = angler('predator');
    cast(shelf, 'predator');
    expect(drop(shelf, HITS, T0 + HITS.at(-1) + 30)).toEqual({ ok: false, err: 'no_line' });
  });

  it('bites after the drop stops, with no nibble during it', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const a = angler();
      cast(a, 'deep', seed);
      const stop = HITS.at(-1), line = drop(a, HITS, T0 + stop + 30, seed + 100).line;
      expect(line.b.at).toBeGreaterThanOrEqual(stop + DEPTH.settle);
      for (const t of line.b.nib) expect(t).toBeGreaterThan(stop);
    }
  });

  it('lets nothing nibble within settle of the stop, so a tap that worked or ended the drop can never strike a nibble', () => {
    let nibs = 0;
    for (let seed = 1; seed <= 80; seed++) {
      const a = angler(), w = seed % 2 ? [DEPTH.splash + 200] : [HITS[0]], stop = stopAt(depthOf(w), w);
      cast(a, 'deep', seed);
      const line = drop(a, w, T0 + stop + 30, seed + 100).line;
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
    expect(top[3]).toBeGreaterThan(bottom[3] * 1.08);
    expect(top[0]).toBeLessThan(bottom[0]);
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
    const c = catchOf('albacore', 30), base = parOf(c) / ROD.deep.fight.pace, deep = base * stretchAt(BANDS);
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
