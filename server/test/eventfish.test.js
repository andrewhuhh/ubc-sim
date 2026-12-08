import { describe, it, expect, afterEach } from 'vitest';
import { apply, fresh } from '../../src/economy/actions.js';
import { SHINY_ODDS, conditions, pool, roll, seeded, BY_ID } from '../../src/activities/fishing/fishloot.js';
import { EVENT_FISH, SKY_SHINY, skyShiny } from '../../src/activities/fishing/eventfish.js';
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
    expect(skyShiny(new Set(['bioglow']))).toBe(2);
    expect(skyShiny(new Set(['meteors', 'aurora']))).toBe(2.25);
    expect(skyShiny(new Set(['meteors', 'aurora', 'bioglow', 'snowfall']))).toBe(SKY_SHINY.cap);
    const zone = ZONES.tower, it = EV.bioglow, r = SHINY_ODDS * 1.5;
    expect(roll(zone, new Set(['clear']), () => r, { force: it }).shiny).toBe(false);
    expect(roll(zone, new Set(['clear', 'bioglow']), () => r, { force: it }).shiny).toBe(true);
    expect(roll(zone, new Set(['clear', 'bioglow']), () => r, { force: it, real: new Set(['clear']) }).shiny).toBe(false);
  });
});
