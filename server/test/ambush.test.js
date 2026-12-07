import { describe, it, expect } from 'vitest';
import { apply, fresh } from '../../src/economy/actions.js';
import { BY_ID as FISH, AMBUSH, PREDATORS, ambushOf, ambushers, catchOf, parOf, seeded, conditions } from '../../src/activities/fishing/fishloot.js';
import { ZONES } from '../../src/activities/fishing/fishzones.js';
import { ROD } from '../../src/activities/fishing/roddata.js';
import { FABLED_ODDS } from '../../src/activities/fishing/fableddata.js';
import { fabledOf, fabledPar, cutOf, newFabledFight, stepFabled } from '../../src/activities/fishing/fabled.js';
import { DAY_MS } from '../../src/core/gametime.js';

const T0 = Date.UTC(2026, 0, 1) + (5 + 12 / 24) * DAY_MS;
const tower = ZONES.tower, day = new Set(['day', 'summer', 'highTide']);
const clean = (line) => ({ r: 0, f: 1, s: 0, l: 0, t: Math.round(parOf(catchOf(line.id, line.kg)) * 1000) });
const veteran = (owned = []) => { const s = fresh(); s.fishbook.total = AMBUSH.after; s.wallet.owned = owned; return s; };
const tierOf = (am) => FISH[am.id].tier;

describe('the ambush ladder', () => {
  it('lets Epic predators take only Common and Uncommon catches, Legendaries take up to Epic, and nothing but a Fabled take a Legendary', () => {
    const always = () => 0;
    for (const id of ['herring', 'rockfish']) {
      const am = ambushOf(tower, day, FISH[id], 99, always, false, 1, 1);
      expect(tierOf(am)).toBe(3);
      expect(PREDATORS.has(am.id)).toBe(true);
      expect(tierOf(ambushOf(tower, day, FISH[id], 99, always, false, 1, 0))).toBe(4);
    }
    for (const id of ['coho', 'lingcod']) expect(tierOf(ambushOf(tower, day, FISH[id], 99, always, false, 1, 1))).toBe(4);
    expect(ambushOf(tower, day, FISH.tyee, 99, always, false, 1, 1)).toBe(null);
    expect(ambushers(tower, day, 3).every(([it]) => PREDATORS.has(it.id))).toBe(true);
  });

  it('splits the Predator rig ambushes on small catches about 30:70 Epic to Legendary, and keeps the chance to the rod', () => {
    const rand = seeded(7), A = ROD.predator.ambush;
    let epic = 0, legend = 0, none = 0;
    for (let i = 0; i < 40000; i++) {
      const am = ambushOf(tower, day, FISH.herring, 99, rand, false, A.p, A.epic);
      if (!am) none++;
      else if (tierOf(am) === 3) epic++;
      else legend++;
    }
    expect(epic / (epic + legend)).toBeGreaterThan(0.27);
    expect(epic / (epic + legend)).toBeLessThan(0.33);
    expect((epic + legend) / 40000).toBeGreaterThan(A.p - 0.01);
    expect((epic + legend) / 40000).toBeLessThan(A.p + 0.01);
  });

  it('puts an Epic ambusher on the line on the server, and landing it records only the Epic', () => {
    let s, meter, line;
    for (let seed = 1; seed < 20000; seed++) {
      s = veteran(['predator']);
      meter = {};
      line = apply(s, { t: 'cast', zone: 'tower', d: 4, rod: 'predator' }, { now: T0, meter, rand: seeded(seed), server: true }).line;
      if (line.am && tierOf(line.am) === 3) break;
    }
    expect(FISH[line.id].tier).toBeLessThanOrEqual(1);
    expect(PREDATORS.has(line.am.id)).toBe(true);
    let now = T0 + line.b.at;
    expect(apply(s, { t: 'hook', r: 0 }, { now, meter, server: true }).ok).toBe(true);
    now += parOf(catchOf(line.id, line.kg)) * 1000 + 20;
    const took = apply(s, { t: 'land', won: true, q: clean(line) }, { now, meter, server: true });
    expect(took).toMatchObject({ ok: true, ambush: { id: line.am.id, amb: line.id, rod: 'predator' } });
    expect(took.ambush.am).toBe(undefined);
    now += AMBUSH.beat + parOf(catchOf(took.ambush.id, took.ambush.kg)) * 1000 + 20;
    const landed = apply(s, { t: 'land', won: true, q: clean(took.ambush) }, { now, meter, server: true });
    expect(landed.ok).toBe(true);
    expect(Object.keys(s.fishbook.species)).toEqual([took.ambush.id]);
  });
});

describe('Fabled off the Predator rig', () => {
  const night = conditions(tower, 'clear', T0);
  night.add('night');

  it('lets a Fabled take a Legendary on any rod', () => {
    for (const rod of [null, ROD.glass, ROD.predator]) expect(fabledOf(tower, night, FISH.tyee, rod, () => 0)).toMatchObject({ id: 'caddy' });
    expect(fabledOf(tower, night, FISH.tyee, null, () => 0.5)).toBe(null);
  });

  it('never snaps on the rig, and elsewhere snaps after a stage with chance FABLED_ODDS.snap each', () => {
    expect(cutOf(ROD.predator, () => 0)).toBe(0);
    expect(cutOf(null, () => 0)).toBe(1);
    expect(cutOf(ROD.surf, () => 0.99)).toBe(0);
    const rand = seeded(3), n = [0, 0, 0, 0, 0];
    for (let i = 0; i < 32000; i++) n[cutOf(null, rand)]++;
    expect(FABLED_ODDS.snap).toBe(0.5);
    expect(n[1] / 32000).toBeCloseTo(0.5, 1);
    expect(n[0] / 32000).toBeCloseTo(1 / 16, 1);
  });

  it('rolls the snap on the server when the Fabled goes on the line, and refuses to land a line that snapped', () => {
    const s = veteran(), meter = {};
    const legend = { id: 'tyee', kg: 35, shiny: false, zone: 'tower', tags: ['night'], at: T0, b: { k: 'runner', at: 0, nib: [], win: 900 }, hk: T0, hr: 0, am: { id: 'caddy', kg: 1500 } };
    meter.line = legend;
    let now = T0 + parOf(catchOf('tyee', 35)) * 1000 + 20;
    const took = apply(s, { t: 'land', won: true, q: clean(legend) }, { now, meter, rand: () => 0, server: true });
    expect(took).toMatchObject({ ok: true, ambush: { id: 'caddy', cut: 1 } });
    now += AMBUSH.beat + fabledPar() * 1000 + 20;
    expect(apply(s, { t: 'land', won: true, q: { r: 0, f: 1, s: 0, l: 0, u: 0 } }, { now, meter, server: true })).toEqual({ ok: false, err: 'snapped' });
    expect(meter.line).toBe(undefined);
    expect(s.fishbook.species.caddy).toBe(undefined);

    const rig = veteran(['predator']), m2 = {};
    m2.line = { ...legend, rod: 'predator' };
    const kept = apply(rig, { t: 'land', won: true, q: clean(legend) }, { now: T0 + 600000, meter: m2, rand: () => 0, server: true });
    expect(kept.ambush.id).toBe('caddy');
    expect(kept.ambush.cut).toBe(undefined);
  });

  it('ends the client fight as a snap on finishing the cut stage', () => {
    const c = catchOf('caddy', 1500);
    c.line = { cut: 2 };
    const m = newFabledFight(c, seeded(1)), rand = seeded(2);
    const finishStage = () => { for (let i = 0; i < 200 && !m.result; i++) { const ph = m.phase; m.prog = 1; m.tension = 0.5; stepFabled(m, 0.01, true, 0, rand); if (m.phase !== ph) return; } };
    finishStage();
    expect(m.phase).toBe(2);
    expect(m.result).toBe(undefined);
    finishStage();
    expect(m.phase).toBe(2);
    expect(m.result).toBe('snap');
  });
});
