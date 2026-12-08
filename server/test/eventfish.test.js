import { describe, it, expect, afterEach } from 'vitest';
import { apply, fresh } from '../../src/economy/actions.js';
import { SHINY_ODDS, conditions, pool, roll, seeded, BY_ID } from '../../src/activities/fishing/fishloot.js';
import { EVENT_FISH, SKY_SHINY, SKY_FABLED, SKY_TAGS, skyShiny, skyFabled } from '../../src/activities/fishing/eventfish.js';
import { FABLED, FABLED_ODDS } from '../../src/activities/fishing/fableddata.js';
import { fabledOf, fabledAt, strainOf } from '../../src/activities/fishing/fabled.js';
import { ROD } from '../../src/activities/fishing/roddata.js';
import { ZONES } from '../../src/activities/fishing/fishzones.js';
import { skyStarting, forceSky } from '../../src/core/gametime.js';
import { SKY } from '../../src/core/skydata.js';
import { price } from '../../src/economy/prices.js';

const MIN = 60000, HOUR = 60 * MIN;
/** The first hour from a fixed instant with no scheduled window overlapping the two hours after it. */
const quiet = () => {
  for (let t = Date.UTC(2040, 0, 2); ; t += HOUR) if (!skyStarting(t - SKY.forcedMax, t + 2 * HOUR).some((w) => w.end > t)) return t;
};
const force = (id, t) => forceSky([{ id, start: t - MIN, end: t + 60 * MIN }]);
const ids = (zone, t) => new Set(pool(zone, conditions(zone, 'clear', t)).filter(([, w]) => w > 0).map(([it]) => it.id));
const EV = Object.fromEntries(EVENT_FISH.map((it) => [it.sky, it]));

afterEach(() => forceSky([]));

describe('sky-event fish', () => {
  it('has one fish per sky event, none Fabled, all priced', () => {
    expect(Object.keys(EV).sort()).toEqual(['aurora', 'bioglow', 'meteors', 'snowfall']);
    for (const it of EVENT_FISH) {
      expect(BY_ID[it.id]).toBe(it);
      expect(it.tier).toBeLessThan(5);
      expect(it.req).toEqual([it.sky]);
      expect(price({ k: 'catch', id: it.id, kg: it.kg[1] })).toBeGreaterThan(0);
    }
  });

  it('only bites while its event is live on the server clock', () => {
    const t = quiet(), sea = ZONES.wreck;
    for (const it of EVENT_FISH) expect(ids(sea, t).has(it.id)).toBe(false);
    for (const it of EVENT_FISH) {
      force(it.sky, t);
      const live = ids(sea, t);
      for (const other of EVENT_FISH) expect(live.has(other.id)).toBe(other === it);
    }
  });

  it('keeps bioglow fish to salt water', () => {
    const t = quiet();
    force('bioglow', t);
    for (const zone of Object.values(ZONES).filter((z) => z.fresh)) {
      expect(conditions(zone, 'clear', t).has('bioglow')).toBe(false);
      expect(pool(zone, new Set([...conditions(zone, 'clear', t), 'bioglow'])).some(([it]) => it.id === EV.bioglow.id)).toBe(false);
    }
    expect(ids(ZONES.tower, t).has(EV.bioglow.id)).toBe(true);
  });

  it('rolls event fish only from the server cast in an event', () => {
    const t = quiet(), rand = seeded(7);
    const casts = (n) => {
      const got = new Set();
      for (let i = 0; i < n; i++) got.add(apply(fresh(), { t: 'cast', zone: 'wreck', d: 4 }, { now: t + i * 2000, meter: {}, rand, server: true }).line.id);
      return got;
    };
    expect(casts(1500).has(EV.meteors.id)).toBe(false);
    force('meteors', t);
    expect(casts(1500).has(EV.meteors.id)).toBe(true);
  });

  it('multiplies the shiny chance per event, capped when they overlap', () => {
    expect(skyShiny(new Set())).toBe(1);
    expect(skyShiny(new Set(['bioglow']))).toBe(2.5);
    expect(skyShiny(new Set(['meteors', 'aurora']))).toBe(2.5);
    expect(skyShiny(new Set(['meteors', 'aurora', 'bioglow', 'snowfall']))).toBe(SKY_SHINY.cap);
    const zone = ZONES.tower, it = EV.bioglow, r = SHINY_ODDS * 1.5;
    expect(roll(zone, new Set(['clear']), () => r, { force: it }).shiny).toBe(false);
    expect(roll(zone, new Set(['clear', 'bioglow']), () => r, { force: it }).shiny).toBe(true);
    expect(roll(zone, new Set(['clear', 'bioglow']), () => r, { force: it, real: new Set(['clear']) }).shiny).toBe(false);
  });
});

describe('sky events and the Fabled', () => {
  const tyee = BY_ID.tyee, chest = Object.values(BY_ID).find((it) => it.kind === 'treasure');
  const at = (p) => { let n = 0; return () => (n++ ? 0 : p); };

  it('leans each event one way: shinies or Fabled', () => {
    for (const id of SKY_TAGS) expect(SKY_SHINY[id] !== SKY_FABLED[id]).toBe(true);
    expect(SKY_SHINY.meteors).toBeGreaterThan(SKY_FABLED.meteors);
    expect(SKY_SHINY.bioglow).toBeGreaterThan(SKY_FABLED.bioglow);
    expect(SKY_FABLED.aurora).toBeGreaterThan(SKY_SHINY.aurora);
    expect(SKY_FABLED.snowfall).toBeGreaterThan(SKY_SHINY.snowfall);
  });

  it('multiplies the Fabled chance per event, capped when they overlap', () => {
    expect(skyFabled(new Set(['night', 'fog']))).toBe(1);
    expect(skyFabled(new Set(['aurora']))).toBe(3);
    expect(skyFabled(new Set(['aurora', 'meteors']))).toBe(SKY_FABLED.cap);
    expect(skyFabled(new Set(SKY_TAGS))).toBe(SKY_FABLED.cap);
  });

  it('keeps the base 1% and 2% rolls outside events, and raises them only while one is live', () => {
    expect(FABLED_ODDS).toMatchObject({ p: 0.01, treasure: 0.02 });
    const tower = ZONES.tower, night = new Set(['tower', 'sea', 'night', 'clear']);
    expect(fabledOf(tower, night, tyee, null, at(0.0099))).toMatchObject({ id: 'caddy' });
    expect(fabledOf(tower, night, tyee, null, at(0.0101))).toBe(null);
    expect(fabledOf(tower, night, chest, null, at(0.0199))).toMatchObject({ id: 'hoarder' });
    expect(fabledOf(tower, night, chest, null, at(0.0201))).toBe(null);
    const aurora = new Set([...night, 'aurora']);
    expect(fabledOf(tower, aurora, tyee, null, at(0.0299))).toMatchObject({ id: 'caddy' });
    expect(fabledOf(tower, aurora, tyee, null, at(0.0301))).toBe(null);
    expect(fabledOf(tower, aurora, chest, null, at(0.0599))).toMatchObject({ id: 'hoarder' });
  });

  it('keeps the Predator rig from snapping, in or out of an event', () => {
    expect(FABLED_ODDS.rod).toBe('predator');
    expect(strainOf(ROD.predator, () => 0)).toBe(null);
  });

  it('opens a Fabled for every sky event at a sea spot, and a Legendary-taker at every sea spot by day', () => {
    for (const id of SKY_TAGS) expect(FABLED.some((f) => f.when.some((set) => set.length === 1 && set[0] === id))).toBe(true);
    const day = new Set(['day', 'summer', 'cloudy', 'highTide']);
    for (const zone of Object.values(ZONES).filter((z) => !z.fresh)) expect(fabledAt(zone, new Set([...day, zone.id])).some((f) => f.takes === 'legend')).toBe(true);
  });
});
