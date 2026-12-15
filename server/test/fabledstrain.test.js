import { describe, it, expect } from 'vitest';
import { apply, fresh, shinyOdds } from '../../src/economy/actions.js';
import { BY_ID as FISH, AMBUSH, PREDATORS, SHINY_ODDS, roll, ambushOf, seeded, newFight, stepFight, catchOf, parOf } from '../../src/activities/fishing/fishloot.js';
import { ZONES } from '../../src/activities/fishing/fishzones.js';
import { ROD, RODS } from '../../src/activities/fishing/roddata.js';
import { FABLED_ODDS, STRAIN } from '../../src/activities/fishing/fableddata.js';
import { fabledPar, strainOf, snapOdds, snapAt, lineOf, newFabledFight, stepFabled } from '../../src/activities/fishing/fabled.js';
import { rodStats, rodTraits } from '../../src/activities/fishing/rodstats.js';
import { DAY_MS } from '../../src/core/gametime.js';

const T0 = Date.UTC(2026, 0, 1) + (5 + 12 / 24) * DAY_MS;
const OFF = [null, ...RODS.filter((r) => r.id !== FABLED_ODDS.rod)];
const name = (rod) => rod?.id ?? 'starter';

/** A bot with a perfect read of the fight: in the bar, the sounding band held low, against the pull, and letting go on every run, breach and thrash. */
const clean = (m) => [m.phase === 2 ? m.tension < 0.52 : m.run > 0 || m.thrash > 0 ? false : m.zv < (m.fish - m.zone - m.zoneH / 2) * 4, m.coil ? -m.coil.dir : Math.abs(m.show) > 0.3 ? -Math.sign(m.show) : 0];
/** The same read, but it leans on the line: it holds on into runs and breaches until the tension reads 0.9 and rides the top of the sounding band. */
const rough = (m) => {
  const [hold, sweep] = clean(m);
  if (m.phase === 2) return [m.tension < 0.69, sweep];
  if (m.run > 0) return [m.tension < 0.9, sweep];
  return [hold, sweep];
};
const fight = (id, line, bot, rand) => {
  const m = newFabledFight({ ...catchOf(id, 1500), line }, rand);
  while (!m.result && m.t < 600) stepFabled(m, 1 / 30, ...bot(m), rand);
  return m;
};
const landed = (rod, bot, n, seed) => {
  const rand = seeded(seed);
  let won = 0;
  for (let i = 0; i < n; i++) if (fight('caddy', { id: 'caddy', ...(rod ? { rod: rod.id } : {}), sr: strainOf(rod, rand) ?? undefined }, bot, rand).result === 'won') won++;
  return won / n;
};

describe('the Predator rig baseline (pinned from main before the strain change)', { timeout: 60000 }, () => {
  it('keeps its data, the ambush ladder and the shared odds', () => {
    expect(ROD.predator).toEqual({ id: 'predator', name: 'Predator Live-Bait Rig', short: 'Predator Rig', shop: 'landsend', price: 69900, colors: ['#3d4a2c', '#c8783a'], salt: true, reach: 1.5, ambush: { p: 0.13, epic: 0.6, hidden: 1.2, tension: 0.35, runs: 0.7, small: 2.4 }, tackle: { lure: 'livebait', wander: 1.4 } });
    expect(AMBUSH).toEqual({ p: 0.01, after: 10, beat: 1600, epic: 0.5 });
    expect([...PREDATORS]).toEqual(['lingcod', 'bluelingcod', 'chinook', 'halibut', 'yelloweye', 'sablefish', 'tiger', 'vermilion', 'sevengill', 'soupfin', 'albacore', 'blueshark']);
    expect(FABLED_ODDS).toEqual({ p: 0.01, treasure: 0.02, rod: 'predator' });
    expect(SHINY_ODDS).toBe(1 / 128);
    for (const sk of [0, 3, 8]) expect(shinyOdds(ROD.predator, sk)).toBe(SHINY_ODDS);
  });

  it('splits only Common and Uncommon ambushes at 60% and keeps the 13% trigger', () => {
    const { p, epic } = ROD.predator.ambush;
    const tierOf = (tier, chance, share) => {
      const rolls = [chance, share];
      const am = ambushOf(ZONES.tower, new Set(['night']), { kind: 'fish', tier }, AMBUSH.after, () => rolls.shift() ?? 0, false, p, epic);
      return am && FISH[am.id].tier;
    };
    for (const tier of [0, 1, 2, 3]) {
      expect(tierOf(tier, 0.13, 0)).toBe(null);
      expect(tierOf(tier, 0.12999, 0.59999)).toBe(tier <= 1 ? 3 : 4);
      expect(tierOf(tier, 0.12999, 0.6)).toBe(4);
    }
    expect(tierOf(4, 0, 0)).toBe(null);
    for (const rod of OFF) expect(rod?.ambush).toBeUndefined();
  });

  it('rolls exactly the same bites, ambushes and shinies on a seeded run', () => {
    const rod = ROD.predator, tags = new Set(['tower', 'rock', 'sea', 'clear', 'summer', 'night', 'highTide']), rand = seeded(42);
    const bites = [0, 0, 0, 0, 0, 0], ambushes = [0, 0, 0, 0, 0, 0];
    let shiny = 0, ambushShiny = 0;
    for (let i = 0; i < 20000; i++) {
      const c = roll(ZONES.tower, tags, rand, { rod });
      bites[c.item.tier]++;
      if (c.shiny) shiny++;
      const am = ambushOf(ZONES.tower, tags, c.item, 99, rand, false, rod.ambush.p, rod.ambush.epic, shinyOdds(rod, 5));
      if (am) { ambushes[FISH[am.id].tier]++; if (am.shiny) ambushShiny++; }
    }
    expect({ bites, ambushes, shiny, ambushShiny }).toEqual({ bites: [10194, 5208, 2916, 1505, 177, 0], ambushes: [0, 0, 0, 1050, 1318, 0], shiny: 162, ambushShiny: 16 });
  });

  it('fights an ambushing Legendary exactly as before', () => {
    const m = newFight(catchOf('tyee', 30), seeded(7), { rod: ROD.predator, ambush: true }), rand = seeded(8);
    for (let i = 0; i < 3000 && !m.result; i++) stepFight(m, 1 / 30, i % 17 < 9, rand);
    expect({ t: +m.t.toFixed(4), prog: m.prog, tension: +m.tension.toFixed(6), phase: m.phase, result: m.result }).toEqual({ t: 34.6, prog: 1, tension: 0.698333, phase: 3, result: 'won' });
  });

  it('fights every Fabled as pinned (re-pinned when Hooked became a plain fight, AGA-400), with no strain tracked and no test of the line', () => {
    const want = { caddy: [24.8667, 33.5667, 25.7667], kraken: [28.3667, 24.4667, 25.5667], oldjaws: [31.6667, 25.9, 27.1333], hoarder: [31.6667, 25.9, 27.1333] };
    for (const [id, times] of Object.entries(want)) times.forEach((t, i) => {
      const seed = i + 1, m = newFabledFight({ ...catchOf(id, 1500), line: { id, rod: 'predator' } }, seeded(seed)), rand = seeded(seed + 100);
      expect(m.sr).toBe(undefined);
      expect(m.wear).toBe(undefined);
      while (!m.result && m.t < 600) stepFabled(m, 1 / 30, ...clean(m), rand);
      expect([+m.t.toFixed(4), m.phase, m.result, m.misses]).toEqual([t, 5, 'won', 0]);
      expect(m.strain).toBe(undefined);
    });
  });

  it('never tests the rig\'s line on the server, whatever wear is reported', () => {
    const s = fresh(), meter = {};
    s.wallet.owned = ['predator'];
    s.fishbook.total = AMBUSH.after;
    meter.line = { id: 'tyee', kg: 35, shiny: false, zone: 'tower', tags: ['night'], at: T0, b: { k: 'runner', at: 0, nib: [], win: 900 }, hk: T0, hr: 0, rod: 'predator', am: { id: 'caddy', kg: 1500 } };
    let now = T0 + parOf(catchOf('tyee', 35)) * 1000 + 20;
    const on = apply(s, { t: 'land', won: true, q: { r: 0, f: 1, s: 0, l: 0 } }, { now, meter, rand: () => 0, server: true }).ambush;
    expect(on.sr).toBe(undefined);
    now += AMBUSH.beat + fabledPar() * 1000 + 20;
    expect(apply(s, { t: 'land', won: true, q: { r: 0, f: 1, s: 0, l: 0, u: 0, w: [99, 99, 99, 99] } }, { now, meter, server: true })).toMatchObject({ ok: true });
    expect(s.fishbook.species.caddy).toBeTruthy();
  });

  it('keeps its card: top Legendaries bar and the whole-fight hold', () => {
    expect(rodStats(ROD.predator).find((s) => s.k === 'legend').pips).toBe(5);
    expect(rodTraits(ROD.predator).pro).toContain('Line never snaps on a strike');
  });
});

describe('Fabled line strain off the Predator rig', { timeout: 60000 }, () => {
  it('never tests the line after Hooked, and never lets a rod pass a later stage end for free: a perfect stage still carries the floor', () => {
    for (const rod of OFF) {
      expect(snapOdds(lineOf(rod), 0), name(rod)).toBeGreaterThan(0);
      expect(snapAt({ id: 'caddy', rod: rod?.id, sr: [0, 0, 0, 0] }, [99, 0, 0, 0]), name(rod)).toBe(2);
      expect(snapAt({ id: 'caddy', rod: rod?.id, sr: [0.999, 0.999, 0.999, 0.999] }, [0, 0, 0, 0]), name(rod)).toBe(0);
    }
  });

  it('is never worse than the old flat 50% coin flip, and an unreported or bad wear counts as full', () => {
    for (const rod of OFF) for (const w of [0, 0.01, 0.05, 0.1, 0.5, 5, 99]) expect(snapOdds(lineOf(rod), w)).toBeLessThanOrEqual(STRAIN.max);
    expect(STRAIN.max).toBe(0.5);
    expect(snapAt({ id: 'caddy', sr: [0.49, 0.49, 0.9, 0.9] }, undefined)).toBe(2);
    expect(snapAt({ id: 'caddy', sr: [0.9, 0.49, 0.9, 0.9] }, [0, 'x', 0, 0])).toBe(2);
    expect(snapAt({ id: 'caddy', sr: [0.9, 0.9, 0.9, 0.49] }, [0, 0, 0])).toBe(4);
  });

  it('climbs with wear, and the heavy line takes twice the wear for the same odds from half the floor', () => {
    const k = lineOf(ROD.heavy);
    expect(k).toBe(2);
    for (const rod of OFF) if (rod?.id !== 'heavy') expect(lineOf(rod)).toBe(1);
    for (let w = 0; w < 0.19; w += 0.01) {
      expect(snapOdds(1, w + 0.01)).toBeGreaterThanOrEqual(snapOdds(1, w));
      expect(snapOdds(k, w)).toBeLessThan(snapOdds(1, w));
    }
    expect(snapOdds(k, 2 * STRAIN.budget)).toBe(STRAIN.max);
    expect(snapOdds(k, 0)).toBe(STRAIN.floor / 2);
  });

  it('ends the client fight where the server would refuse it, and lands it where the server lands it', () => {
    const rand = seeded(31);
    let snaps = 0, wins = 0;
    for (let i = 0; i < 200; i++) {
      const line = { id: 'caddy', sr: strainOf(null, rand) }, m = fight('caddy', line, i % 2 ? clean : rough, rand);
      if (m.result === 'won') { wins++; expect(snapAt(line, m.strain)).toBe(0); }
      if (m.result === 'snap' && m.tension < 1 && m.strain.length) { snaps++; expect(snapAt(line, m.strain)).toBe(m.strain.length); }
    }
    expect(snaps).toBeGreaterThan(0);
    expect(wins).toBeGreaterThan(0);
  });

  it('pays off clean play on every rod, the heavy line most', () => {
    const n = 300, starter = { clean: landed(null, clean, n, 5), rough: landed(null, rough, n, 5) };
    for (const rod of OFF) {
      const good = landed(rod, clean, n, 5), bad = landed(rod, rough, n, 5);
      expect(good - bad, name(rod)).toBeGreaterThan(0.15);
      expect(good, name(rod)).toBeGreaterThan(1 / 16 + 0.3);
      expect(good, name(rod)).toBeLessThan(landed(ROD.predator, clean, n, 5));
    }
    expect(landed(ROD.heavy, clean, n, 5)).toBeGreaterThan(starter.clean + 0.05);
    expect(landed(ROD.heavy, rough, n, 5)).toBeGreaterThan(starter.rough + 0.05);
  });

  it('refuses on the server a landing whose reported wear fails a test, and lands one that passes', () => {
    const land = (w) => {
      const s = fresh(), meter = {};
      s.fishbook.total = AMBUSH.after;
      meter.line = { id: 'caddy', kg: 1500, zone: 'tower', tags: ['night'], at: T0, b: { k: 'runner', at: 0, nib: [], win: 900 }, hk: T0, hr: 0, amb: 'tyee', sr: [0.3, 0.3, 0.3, 0.3] };
      return apply(s, { t: 'land', won: true, q: { r: 0, f: 1, s: 0, l: 0, u: 0, w } }, { now: T0 + fabledPar() * 1000 + 20, meter, server: true });
    };
    expect(land([0, 0, 0, 0]).ok).toBe(true);
    expect(land([0, 0, STRAIN.budget, 0])).toEqual({ ok: false, err: 'snapped' });
    expect(land(undefined)).toEqual({ ok: false, err: 'snapped' });
  });
});

describe('the buffs off the Predator rig', { timeout: 60000 }, () => {
  it('lets Legendaries take the heavy line two and a half times as often, and only that rod', () => {
    const tags = new Set(['tower', 'rock', 'sea', 'clear', 'summer', 'day']), count = (rod) => {
      const rand = seeded(3);
      let n = 0;
      for (let i = 0; i < 40000; i++) if (roll(ZONES.tower, tags, rand, { rod }).item.tier === 4) n++;
      return n;
    };
    expect(RODS.filter((r) => r.legend).map((r) => r.id)).toEqual(['heavy']);
    const base = count(null), heavy = count(ROD.heavy);
    expect(heavy / base).toBeGreaterThan(2.1);
    expect(heavy / base).toBeLessThan(2.9);
    const legend = (rod) => rodStats(rod).find((s) => s.k === 'legend')?.pips;
    expect(legend(ROD.heavy)).toBeGreaterThan(1);
    expect(legend(ROD.heavy)).toBeLessThan(legend(ROD.predator));
  });

  it('carries the Glass rod\'s streak shiny odds to the fish that ambush its catch', () => {
    const odds = shinyOdds(ROD.glass, ROD.glass.streak.max);
    expect(odds).toBeGreaterThan(SHINY_ODDS * 3);
    const rand = seeded(9);
    let shiny = 0, n = 0;
    for (let i = 0; i < 60000; i++) {
      const am = ambushOf(ZONES.tower, new Set(['night']), FISH.herring, 99, rand, false, 1, 0, odds);
      if (am && FISH[am.id].shiny) { n++; if (am.shiny) shiny++; }
    }
    expect(shiny / n).toBeGreaterThan(odds * 0.8);
    expect(shiny / n).toBeLessThan(odds * 1.2);
  });
});

describe('the Glass rod\'s streak bonus on Legendary shinies', { timeout: 60000 }, () => {
  const G = ROD.glass, S = G.streak;

  it('raises only a Legendary\'s shiny odds, only on Glass, only while the streak runs', () => {
    expect(S.legend).toBeGreaterThan(S.shiny);
    for (let sk = 0; sk <= S.max; sk++) {
      expect(shinyOdds(G, sk, true) > shinyOdds(G, sk), 'streak ' + sk).toBe(sk >= S.from);
      for (const rod of RODS.filter((r) => r.id !== 'glass')) expect(shinyOdds(rod, sk, true), rod.id).toBe(shinyOdds(rod, sk));
      expect(shinyOdds(null, sk, true)).toBe(SHINY_ODDS);
    }
    expect(shinyOdds(G, S.max, true)).toBe(1 / 6);
    expect(shinyOdds(G, 0, true)).toBe(S.base);
  });

  it('steepens only streaks 6 to 8 of a Legendary\'s odds, and keeps the base, streaks 0 to 5 and other catches as shipped', () => {
    const ramp = (top, sk) => (sk < 3 ? 1 / 80 : 1 / 80 + ((top - 1 / 80) * (Math.min(sk, 8) - 2)) / 6);
    expect([S.base, S.from, S.max, S.shiny, S.legend]).toEqual([1 / 80, 3, 8, 1 / 32, 1 / 12]);
    for (let sk = 0; sk <= 10; sk++) {
      expect(shinyOdds(G, sk), 'streak ' + sk).toBeCloseTo(ramp(1 / 32, sk), 12);
      if (sk <= 5) expect(shinyOdds(G, sk, true), 'streak ' + sk).toBeCloseTo(ramp(1 / 12, sk), 12);
    }
    expect([6, 7, 8, 9].map((sk) => shinyOdds(G, sk, true))).toEqual([1 / 11, 1 / 8, 1 / 6, 1 / 6]);
    for (let sk = S.from; sk <= S.max; sk++) {
      expect(shinyOdds(G, sk, true), 'streak ' + sk).toBeGreaterThan(shinyOdds(G, sk - 1, true));
      if (sk >= 6) expect(shinyOdds(G, sk, true), 'streak ' + sk).toBeGreaterThan(ramp(1 / 12, sk));
    }
  });

  it('rolls it on the server for Legendary bites and ambushers alone, and loses it when the streak breaks', () => {
    const tags = new Set(['tower', 'rock', 'sea', 'clear', 'summer', 'night', 'highTide']);
    const rate = (sk) => {
      const rand = seeded(17), n = [0, 0, 0, 0, 0], hit = [0, 0, 0, 0, 0];
      for (let i = 0; i < 60000; i++) {
        const c = roll(ZONES.tower, tags, rand, { rod: G, luck: 0.4, shiny: shinyOdds(G, sk), legend: shinyOdds(G, sk, true) });
        if (!c.item.shiny || c.item.kind === 'junk') continue;
        const t = c.item.tier === 4 ? 4 : 0;
        n[t]++;
        if (c.shiny) hit[t]++;
      }
      return { legend: hit[4] / n[4], other: hit[0] / n[0], n: n[4] };
    };
    const hot = rate(S.max), cold = rate(0);
    expect(hot.n).toBeGreaterThan(500);
    expect(hot.legend).toBeGreaterThan(shinyOdds(G, S.max, true) * 0.75);
    expect(cold.legend).toBeLessThan(S.base * 2.5);
    expect(hot.other).toBeLessThan(S.shiny * 1.3);
    expect(Math.abs(hot.other - S.shiny)).toBeLessThan(Math.abs(hot.other - shinyOdds(G, S.max, true)));

    const am = (sk) => {
      const rand = seeded(23);
      let n = 0, hit = 0;
      for (let i = 0; i < 30000; i++) {
        const a = ambushOf(ZONES.tower, tags, FISH.herring, 99, rand, false, 1, 0, shinyOdds(G, sk), shinyOdds(G, sk, true));
        if (a && FISH[a.id].tier === 4 && FISH[a.id].shiny) { n++; if (a.shiny) hit++; }
      }
      return hit / n;
    };
    expect(am(S.max)).toBeGreaterThan(shinyOdds(G, S.max, true) * 0.75);
    expect(am(0)).toBeLessThan(S.base * 2.5);

    const server = (sk) => {
      const s = fresh();
      s.wallet.owned = ['glass'];
      s.fishbook.total = AMBUSH.after;
      let n = 0, hit = 0;
      for (let seed = 1; seed <= 30000; seed++) {
        const line = apply(s, { t: 'cast', zone: 'tower', perfect: true, d: 32, rod: 'glass' }, { now: T0, meter: { sk }, rand: seeded(seed), server: true }).line;
        if (FISH[line.id].tier === 4 && FISH[line.id].shiny) { n++; if (line.shiny) hit++; }
      }
      return { n, p: hit / n };
    };
    const on = server(S.max), off = server(0);
    expect(on.n).toBeGreaterThan(300);
    expect(on.p).toBeGreaterThan(shinyOdds(G, S.max, true) * 0.7);
    expect(off.p).toBeLessThan(S.base * 3);

    const s = fresh(), meter = { sk: S.max }, ctx = { now: T0, meter, rand: seeded(5), server: true };
    s.wallet.owned = ['glass'];
    apply(s, { t: 'cast', zone: 'tower', perfect: true, d: 32, rod: 'glass' }, ctx);
    expect(apply(s, { t: 'miss' }, ctx).sk).toBe(0);
    expect(shinyOdds(G, meter.sk, true)).toBe(S.base);
  });
});

describe('the Fabled fight after AGA-400', () => {
  it('makes Hooked a plain fight: no runs, pull or wear and no line test, wherever the rod points', () => {
    for (const id of ['caddy', 'kraken', 'oldjaws', 'hoarder']) for (let seed = 1; seed <= 20; seed++) {
      const m = newFabledFight({ ...catchOf(id, 1500), line: { id, rod: 'surf', sr: [0, 0.999, 0.999, 0.999] } }, seeded(seed)), rand = seeded(seed + 50), evs = new Set();
      for (let i = 0; m.phase === 1 && !m.result && i < 30 * 300; i++) for (const e of stepFabled(m, 1 / 30, rand() < 0.2 ? rand() < 0.5 : m.zv < (m.fish - m.zone - m.zoneH / 2) * 4, rand() * 2 - 1, rand)) evs.add(e);
      expect(m.result, id).toBe(undefined);
      expect(m.phase, id).toBe(2);
      expect([...evs].filter((e) => ['run', 'warn', 'pull', 'fray', 'gave'].includes(e)), id).toEqual([]);
      expect(m.strain[0], id).toBe(undefined);
    }
  });

  it('counts the rod\'s heading only in the Caddy\'s and the Kraken\'s signature stage', () => {
    const at = (id, sweep, phase) => {
      const m = newFabledFight({ ...catchOf(id, 1500), line: { id, rod: 'predator' } }, seeded(3)), rand = seeded(9);
      Object.assign(m, { phase, prog: 0.5, stamina: 0.9 });
      for (let i = 0; i < 120 && !m.result && m.phase === phase; i++) stepFabled(m, 1 / 30, m.zv < (m.fish - m.zone - m.zoneH / 2) * 4, sweep, rand);
      return [+m.prog.toFixed(6), +m.tension.toFixed(6)];
    };
    for (const id of ['caddy', 'kraken', 'oldjaws', 'hoarder']) for (const phase of [1, 2, 3, 4, 5]) {
      const same = at(id, -1, phase).join() === at(id, 1, phase).join();
      expect(same, id + ' stage ' + phase).toBe(!(phase === 3 && (id === 'caddy' || id === 'kraken')));
    }
  });
});
