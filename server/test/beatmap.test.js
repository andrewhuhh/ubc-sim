import { describe, it, expect } from 'vitest';
import { apply, fresh, shinyOdds, LINE } from '../../src/economy/actions.js';
import { BY_ID as FISH, AMBUSH, SHINY_ODDS, roll, seeded, pool } from '../../src/activities/fishing/fishloot.js';
import { ZONES } from '../../src/activities/fishing/fishzones.js';
import { ROD, RODS } from '../../src/activities/fishing/roddata.js';
import { SNAG, biteAt, snagAt, sitOf } from '../../src/activities/fishing/tackle.js';
import { MAP, GRADES, LEVEL_MAX, notesOf, judge, liftOf, fullEnd } from '../../src/activities/fishing/beatmap.js';
import { FABLED_ODDS } from '../../src/activities/fishing/fableddata.js';
import { DAY_MS } from '../../src/core/gametime.js';
import { createHash } from 'node:crypto';

const T0 = Date.UTC(2026, 0, 1) + (5 + 12 / 24) * DAY_MS;
const owner = (...ids) => { const s = fresh(); s.wallet.owned = ids; s.fishbook.total = AMBUSH.after; return s; };
const hits = (notes, off = 0) => notes.map((n) => n.t + off);
/** A jig cast on the server: the state, its meter and the line it put out. */
const jigCast = (seed = 3, zone = 'spanish') => {
  const s = owner('jig'), meter = {}, r = apply(s, { t: 'cast', zone, d: 20, rod: 'jig', bm: MAP.v }, { now: T0, meter, rand: seeded(seed), server: true });
  return { s, meter, r, notes: notesOf(r.line.bm.s) };
};
const beat = (c, at, w, extra = {}, seed = 5) => apply(c.s, { t: 'beat', w, ...extra }, { now: T0 + at, meter: c.meter, rand: seeded(seed), server: true });

describe('the beatmap: timing and input', () => {
  it('builds the same short map from the same seed: a lead-in, then phrases of notes', () => {
    const a = notesOf(77), b = notesOf(77);
    expect(a).toEqual(b);
    expect(a).toHaveLength(MAP.stages * MAP.notes);
    expect(a[0].t).toBe(MAP.lead);
    for (let i = 1; i < a.length; i++) expect(a[i].t).toBeGreaterThan(a[i - 1].t);
    const lens = Array.from({ length: 200 }, (_, i) => fullEnd(i * 7919));
    expect(Math.max(...lens)).toBeLessThanOrEqual(5000);
    expect(new Set(Array.from({ length: 50 }, (_, i) => JSON.stringify(notesOf(i).map((n) => n.t)))).size).toBeGreaterThan(5);
  });

  it('marks each note Perfect, Good or a miss by how far the tap lands from it, and lets lead-in taps go', () => {
    const notes = notesOf(9), W = MAP.win;
    const one = (d) => judge(notes, [notes[0].t + d]).marks[0] ?? judge(notes, [notes[0].t + d], notes[0].t + 2 * W.miss).marks[0];
    expect(one(0)).toBe('p');
    expect(one(W.perfect)).toBe('p');
    expect(one(-W.perfect - 1)).toBe('g');
    expect(one(W.good)).toBe('g');
    expect(one(W.good + 1)).toBe('m');
    expect(one(-W.miss)).toBe('m');
    const lead = judge(notes, [100, 300, 500, ...hits(notes)]);
    expect(lead.misses).toBe(0);
    expect(lead.grade).toBe('S');
  });

  it('counts a note nobody tapped and a stray tap as misses, and fails the map at the last life', () => {
    const notes = notesOf(9);
    const skip = judge(notes, hits(notes).filter((_, i) => i !== 4));
    expect(skip.marks[4]).toBe('m');
    expect(skip.misses).toBe(1);
    expect(skip.fail).toBe(false);
    expect(skip.level).toBe(MAP.stages);
    const none = judge(notes, []);
    expect(none.fail).toBe(true);
    expect(none.end).toBe(notes[MAP.lives - 1].t + MAP.win.miss);
    expect(none.level).toBe(0);
    expect(none.grade).toBe(GRADES[0]);
  });

  it('fails a mashed map: taps with no note in reach are misses', () => {
    const notes = notesOf(21), mash = [];
    for (let t = notes[0].t - MAP.win.miss; t < fullEnd(21); t += SNAG.gap) mash.push(t);
    const j = judge(notes, mash);
    expect(j.fail).toBe(true);
    expect(j.level).toBeLessThanOrEqual(1);
  });

  it('grades a run by the phrases cleared, and an S only for a clean, tight run', () => {
    const notes = notesOf(31), all = hits(notes);
    expect(judge(notes, all).level).toBe(LEVEL_MAX);
    expect(judge(notes, hits(notes, 100)).level).toBe(MAP.stages);
    for (let st = 0; st < MAP.stages - 1; st++) {
      const upto = notes.filter((n) => n.st <= st).at(-1).t;
      expect(judge(notes, all.filter((t) => t <= upto)).level).toBe(st + 1);
    }
  });

  it('is still running until the map ends by the clock it is given, then ends at the same time whatever comes after', () => {
    const notes = notesOf(5), all = hits(notes);
    expect(judge(notes, all, notes.at(-1).t).end).toBe(null);
    expect(judge(notes, all, fullEnd(5)).end).toBe(fullEnd(5));
    expect(judge(notes, [...all, fullEnd(5) + 50, fullEnd(5) + 400]).end).toBe(fullEnd(5));
  });

  it('lifts rarer bites more at a higher level, never less, and never past the last level', () => {
    expect(liftOf(0)).toEqual([1, 1, 1]);
    for (let l = 1; l <= LEVEL_MAX; l++) liftOf(l).forEach((v, t) => expect(v).toBeGreaterThanOrEqual(liftOf(l - 1)[t]));
    expect(liftOf(99)).toEqual(liftOf(LEVEL_MAX));
    expect(liftOf(-3)).toEqual(liftOf(0));
    expect(liftOf(LEVEL_MAX)[2]).toBeLessThanOrEqual(ROD.heavy.legend);
    for (let l = 0; l <= LEVEL_MAX; l++) expect(liftOf(l)[0]).toBeLessThanOrEqual(liftOf(l)[1]);
  });
});

describe('the jig beatmap on the server', () => {
  it('puts out a line with only the map on it: nothing bites, hooks or lands until the map ends', () => {
    const c = jigCast();
    expect(c.r.ok).toBe(true);
    expect(c.r.line.bm.s).toBeTypeOf('number');
    for (const k of ['id', 'kg', 'b', 'am']) expect(c.r.line[k]).toBe(undefined);
    expect(apply(c.s, { t: 'hook', r: 0, w: [] }, { now: T0 + 3000, meter: c.meter, server: true })).toEqual({ ok: false, err: 'no_line' });
    expect(apply(c.s, { t: 'land', won: true, q: {} }, { now: T0 + 3000, meter: { ...c.meter }, server: true }).ok).toBe(false);
    expect(c.meter.line).toBe(c.r.line);
  });

  it('refuses to end the map before the server\'s clock says it is over', () => {
    const c = jigCast(), end = fullEnd(c.r.line.bm.s), all = hits(c.notes);
    expect(beat(c, end - SNAG.lag - 100, all.filter((t) => t <= end - SNAG.lag - 100))).toEqual({ ok: false, err: 'too_soon' });
    expect(c.meter.line.b).toBe(undefined);
    expect(beat(c, end, all).ok).toBe(true);
  });

  it('grades the taps itself: a grade the client claims counts for nothing, and taps from the future throw the list out', () => {
    const c = jigCast(), end = fullEnd(c.r.line.bm.s);
    const r = beat(c, end + 50, [], { g: LEVEL_MAX, level: LEVEL_MAX, grade: 'S' });
    expect(r.ok).toBe(true);
    expect(r.g).toBe(0);
    const d = jigCast(), perfect = hits(d.notes);
    expect(beat(d, d.notes[4].t, [...perfect.slice(0, 4), d.notes[4].t + SNAG.lag + 500]).ok).toBe(true);
    expect(d.meter.line.bm.l).toBe(0);
    const e = jigCast();
    expect(beat(e, fullEnd(e.r.line.bm.s) + 30, hits(e.notes)).g).toBe(LEVEL_MAX);
  });

  it('holds the bite and its nibbles until MAP.gap after the map\'s end, and the jig drops from there', () => {
    for (let seed = 1; seed < 40; seed++) {
      const c = jigCast(seed), end = fullEnd(c.r.line.bm.s), r = beat(c, end + 20, hits(c.notes), {}, seed);
      const line = r.line;
      expect(line.bm.e).toBe(end);
      expect(line.b.at).toBeGreaterThanOrEqual(end + MAP.gap);
      for (const t of line.b.nib) expect(t).toBeGreaterThan(end + MAP.gap);
      expect(biteAt(line, ROD.jig, hits(c.notes))).toBeGreaterThanOrEqual(end + MAP.gap);
      expect(snagAt(line, ROD.jig, ZONES[line.zone], hits(c.notes))).toBeGreaterThanOrEqual(end + sitOf(ROD.jig, ZONES[line.zone], line.at) - 1);
    }
  });

  it('ends a late answer no earlier than the server heard it, less the latency allowance', () => {
    const c = jigCast(), end = fullEnd(c.r.line.bm.s), late = end + 4000, r = beat(c, late, hits(c.notes));
    expect(r.line.bm.e).toBe(late - SNAG.lag);
    expect(r.line.b.at).toBeGreaterThanOrEqual(late - SNAG.lag + MAP.gap);
  });

  it('keeps the bait when the last note is tapped: a hook then is refused and the line stays out', () => {
    const c = jigCast(), last = c.notes.at(-1).t, all = hits(c.notes);
    expect(apply(c.s, { t: 'hook', r: 0, w: all }, { now: T0 + last, meter: c.meter, server: true })).toEqual({ ok: false, err: 'no_line' });
    expect(c.meter.line.bm).toBeTruthy();
    const r = beat(c, fullEnd(c.r.line.bm.s) + 10, all);
    expect(r.ok).toBe(true);
    expect(r.line.b.at - last).toBeGreaterThan(MAP.win.miss + MAP.gap - 1);
  });

  it('still gives a failed map a normal bite that can be hooked and landed, with no bait lost', () => {
    const c = jigCast(8), r = beat(c, fullEnd(c.r.line.bm.s), []);
    expect(r.ok).toBe(true);
    expect(r.g).toBe(0);
    const line = r.line, end = line.bm.e;
    expect(FISH[line.id]).toBeTruthy();
    const w = [end + 300], bite = biteAt(line, ROD.jig, w);
    expect(bite).toBeLessThan(Infinity);
    const h = apply(c.s, { t: 'hook', r: 100, w }, { now: T0 + bite + 100, meter: c.meter, server: true });
    expect(h).toEqual({ ok: true });
    expect(c.meter.line.hk).toBe(T0 + bite + 100);
  });

  it('lets the line be reeled in or cut during the map', () => {
    const c = jigCast();
    expect(apply(c.s, { t: 'reelin', w: [1000] }, { now: T0 + 2000, meter: c.meter, server: true })).toEqual({ ok: true, snag: false });
    expect(c.meter.line).toBe(undefined);
    const d = jigCast();
    expect(apply(d.s, { t: 'reelin', how: 'cut', w: [] }, { now: T0 + 2000, meter: d.meter, server: true }).ok).toBe(true);
  });

  it('keeps the dev ambush hooks and the frenzy flag through the map', () => {
    const s = owner('jig'), r = apply(s, { t: 'cast', zone: 'spanish', d: 20, rod: 'jig', bm: MAP.v, amb: 1 }, { now: T0, rand: seeded(2) });
    const b = apply(s, { t: 'beat', w: [], line: r.line }, { now: T0 + 9000, rand: seeded(3) });
    expect(b.ok).toBe(true);
    expect(b.line.am).toBeTruthy();
    expect(b.line.bm.tg).toBe(undefined);
  });

  it('lifts Rare, Epic and Legendary bites by level, within the lift\'s bounds', () => {
    const count = (level, n = 3000) => {
      const tiers = [0, 0, 0, 0, 0, 0];
      for (let i = 0; i < n; i++) {
        const c = jigCast(1000 + i), notes = c.notes, w = level === 0 ? [] : level === LEVEL_MAX ? hits(notes) : hits(notes, 100);
        const r = beat(c, fullEnd(c.r.line.bm.s) + 5, w, {}, 50000 + i);
        tiers[FISH[r.line.id].tier]++;
      }
      return tiers;
    };
    const lo = count(0), hi = count(LEVEL_MAX);
    expect(hi[4]).toBeGreaterThan(lo[4] * 1.4);
    expect(hi[4]).toBeLessThan(lo[4] * MAP.lift[2][LEVEL_MAX] * 1.25);
    expect(hi[2] + hi[3]).toBeGreaterThan(lo[2] + lo[3]);
  });
});

describe('a client from before the beatmap', () => {
  /** The jig's bite as a client from before the beatmap (main before #810, tackle.js biteAt) plays it. */
  const oldBiteAt = (line, w) => {
    const T = ROD.jig.tackle, at = line.b.at;
    let last = 0;
    for (const t of w) {
      if (t > at) return last + T.drop > at ? at : t + Math.round(T.drop / 3);
      last = t;
    }
    return last + T.drop > at ? at : Infinity;
  };
  const oldCast = (seed, s = owner('jig'), meter = {}) => ({ s, meter, r: apply(s, { t: 'cast', zone: 'spanish', d: 20, rod: 'jig' }, { now: T0, meter, rand: seeded(seed), server: true }) });
  const shortest = MAP.lead + MAP.stages * Math.min(...MAP.bars.map((b) => b.reduce((a, x) => a + x, 0))) + (MAP.stages - 1) * MAP.rest + MAP.win.miss + MAP.gap;
  const jigTaps = (upto) => Array.from({ length: Math.floor(upto / 700) }, (_, i) => 700 * (i + 1));

  it('gets an ordinary jig line it can play: a bite, no map, no beat to send', () => {
    const { s, meter, r } = oldCast(3);
    expect(r.ok).toBe(true);
    expect(r.line.bm).toBe(undefined);
    expect(FISH[r.line.id]).toBeTruthy();
    expect(r.line.b.at).toBeGreaterThanOrEqual(shortest);
    expect(apply(s, { t: 'beat', w: [] }, { now: T0 + 9000, meter, rand: seeded(1), server: true })).toEqual({ ok: false, err: 'no_line' });
  });

  it('is never stranded and never loses its bait: the old client\'s bite is the server\'s, it hooks, and reeling in works', () => {
    for (let seed = 1; seed < 60; seed++) {
      const { s, meter, r } = oldCast(seed), line = r.line, w = jigTaps(line.b.at + 3000);
      const bite = oldBiteAt(line, w);
      expect(biteAt(line, ROD.jig, w)).toBe(bite);
      expect(snagAt(line, ROD.jig, ZONES[line.zone], w)).toBeGreaterThan(bite);
      const sent = w.filter((t) => t <= bite + 100);
      expect(apply(s, { t: 'hook', r: 100, w: sent }, { now: T0 + bite + 100, meter, server: true })).toEqual({ ok: true });
      const c = oldCast(seed);
      expect(apply(c.s, { t: 'reelin', w: jigTaps(1500) }, { now: T0 + 1500, meter: c.meter, server: true })).toEqual({ ok: true, snag: false });
    }
  });

  it('never gets the beatmap\'s odds, nor a quicker bite than playing the map', () => {
    const N = 2500, legs = { old: 0, zero: 0, s: 0 }, wait = { old: 0, zero: 0 };
    for (let i = 0; i < N; i++) {
      const o = oldCast(3000 + i).r.line;
      if (FISH[o.id].tier === 4) legs.old++;
      wait.old += o.b.at;
      const z = jigCast(3000 + i), zr = beat(z, z.notes[2].t + MAP.win.miss + 1, [], {}, 9000 + i).line;
      if (FISH[zr.id].tier === 4) legs.zero++;
      wait.zero += zr.b.at;
      const t = jigCast(3000 + i), tr = beat(t, fullEnd(t.r.line.bm.s) + 1, hits(t.notes), {}, 9000 + i).line;
      if (FISH[tr.id].tier === 4) legs.s++;
    }
    expect(legs.old).toBeLessThan(legs.s * 0.75);
    expect(Math.abs(legs.old - legs.zero)).toBeLessThan(4 * Math.sqrt(legs.zero + 1));
    expect(wait.old / N).toBeGreaterThan(wait.zero / N - 400);
  });

  it('saves no time by failing the map early: the jig and its bite wait for the whole map', () => {
    const c = jigCast(4), failAt = c.notes[2].t + MAP.win.miss, r = beat(c, failAt + 5, []);
    expect(r.g).toBe(0);
    expect(r.line.bm.e).toBe(fullEnd(c.r.line.bm.s));
    expect(r.line.b.at).toBeGreaterThanOrEqual(fullEnd(c.r.line.bm.s) + MAP.gap);
  });
});

describe('what the beatmap leaves alone', () => {
  it('casts every other rod exactly as before, bite, ambush and shiny included (seeded digests from main)', () => {
    const DIGEST = { starter: 'aa9e6f242fbdf9ea', surf: '8a2918b1dc5fcb0d', redline: 'cfef610ec0424d96', predator: 'c57684f33a029ca6', heavy: '859e0b9690f8dbd5', twin: '8770f35ff7b970ea', dredge: '72fca912865628f1', glass: 'c938b092aa4609c0' };
    for (const rod of Object.keys(DIGEST)) {
      const id = rod === 'starter' ? '' : rod, s = fresh();
      s.wallet.owned = id ? [id] : [];
      s.fishbook.total = 40;
      const rand = seeded(7), meter = {}, lines = [];
      let now = Date.UTC(2026, 0, 3) + 0.3 * DAY_MS;
      for (let i = 0; i < 300; i++) {
        now += 4000;
        meter.sk = i % 9;
        const r = apply(s, { t: 'cast', zone: ['spanish', 'wreck', 'tower'][i % 3], perfect: i % 4 === 0, d: 20, ...(id ? { rod: id } : {}) }, { now, meter, rand, server: true });
        lines.push(r.line);
        delete meter.line;
        meter.cast = 0;
        s.backpack.items.length = 0;
      }
      expect(createHash('sha256').update(JSON.stringify(lines)).digest('hex').slice(0, 16), rod).toBe(DIGEST[rod]);
    }
  });

  it('gives only the jig a beatmap, and leaves the Predator rig, ambush and Fabled gates as they were', () => {
    expect(RODS.filter((r) => r.tackle?.map).map((r) => r.id)).toEqual(['jig']);
    expect(ROD.predator).toEqual({ id: 'predator', name: 'Predator Live-Bait Rig', short: 'Predator Rig', shop: 'landsend', price: 69900, colors: ['#3d4a2c', '#c8783a'], salt: true, reach: 1.5, ambush: { p: 0.13, epic: 0.3, hidden: 1.2, tension: 0.35, runs: 0.7, small: 2.4 }, tackle: { lure: 'livebait', wander: 1.4 } });
    expect(AMBUSH).toEqual({ p: 0.01, after: 10, beat: 1600, epic: 0.5 });
    expect(FABLED_ODDS).toEqual({ p: 0.01, treasure: 0.02, rod: 'predator' });
  });

  it('never changes shiny odds: the streak odds stay the jig\'s own, and a lifted roll shines at the same rate', () => {
    for (let sk = 0; sk < 9; sk++) {
      expect(shinyOdds(ROD.jig, sk)).toBe(SHINY_ODDS);
      expect(shinyOdds(ROD.jig, sk, true)).toBe(SHINY_ODDS);
    }
    const zone = ZONES.spanish, tags = new Set(['day', 'perfect']), share = (lift) => {
      const rand = seeded(4);
      let leg = 0, sh = 0;
      for (let i = 0; i < 40000; i++) {
        const c = roll(zone, tags, rand, { rod: ROD.jig, shiny: 0.5, legend: 0.5, lift });
        if (c.item.tier === 4 && c.item.shiny) { leg++; if (c.shiny) sh++; }
      }
      return sh / leg;
    };
    expect(Math.abs(share(liftOf(LEVEL_MAX)) - 0.5)).toBeLessThan(0.04);
    expect(Math.abs(share(null) - 0.5)).toBeLessThan(0.04);
    expect(pool(zone, tags).some(([it]) => it.tier === 4)).toBe(true);
  });

  it('never lifts a frenzy or breach fish, junk or treasure', () => {
    const zone = ZONES.spanish, tags = new Set(['day']), force = FISH.herring;
    for (let i = 0; i < 200; i++) expect(roll(zone, tags, seeded(i), { force, lift: liftOf(LEVEL_MAX) }).item).toBe(force);
    expect(LINE.lag).toBe(250);
  });
});
