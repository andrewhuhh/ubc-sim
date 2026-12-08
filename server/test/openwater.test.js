import { describe, it, expect } from 'vitest';
import { apply, fresh } from '../../src/economy/actions.js';
import { seeded, AMBUSH } from '../../src/activities/fishing/fishloot.js';
import { ZONES } from '../../src/activities/fishing/fishzones.js';
import { FRENZY_AT, BREACH_AT } from '../../src/activities/fishing/fishwater.js';
import { BOAT_FISH, rodWhy, saltCastFrom, seaAt, offshoreZone, coastDist } from '../../src/activities/fishing/offshore.js';
import { ROD } from '../../src/activities/fishing/roddata.js';
import { DAY_MS } from '../../src/core/gametime.js';

const T0 = Date.UTC(2026, 0, 1) + (5 + 12 / 24) * DAY_MS;
const owner = (...ids) => { const s = fresh(); s.wallet.owned = ids; s.fishbook.total = AMBUSH.after; return s; };
const cast = (s, zone, from, extra = {}) => apply(s, { t: 'cast', zone, d: 20, at: [from[0] + 20, from[1]], p: from, ...extra }, { now: T0, rand: seeded(1) });
const SALT = Object.keys(ZONES).filter((id) => !ZONES[id].fresh);
const far = [-1900, -900], inland = [0, 0];

describe('swapping rods', () => {
  it('lets a stopped boat swap like on foot, never with a line out or under way', () => {
    expect(rodWhy({})).toBe('');
    expect(rodWhy({ boat: true, driving: true, speed: 0 })).toBe('');
    expect(rodWhy({ boat: true, driving: true, speed: -BOAT_FISH.drift })).toBe('');
    expect(rodWhy({ line: true })).toBe('Reel in first');
    expect(rodWhy({ boat: true, driving: true, line: true })).toBe('Reel in first');
    expect(rodWhy({ boat: true, driving: true, speed: BOAT_FISH.drift + 0.5 })).toBe('Slow down to fish');
  });

  it('still keeps the rod away in a car, on the bike and while swimming', () => {
    expect(rodWhy({ driving: true })).toBe('Get out of the vehicle to fish');
    expect(rodWhy({ riding: true })).toBe('Get off the bike to fish');
    expect(rodWhy({ swimming: true })).toBe('Get out of the water to fish');
  });

  it('checks a swapped-in Bluewater rod at the cast: only seated in a boat, 250 m out', () => {
    const near = [-1500, 0];
    expect(seaAt(...near) && coastDist(...near, ROD.deep.deep.off) < ROD.deep.deep.off).toBe(true);
    expect(cast(owner('deep'), offshoreZone(...near), near, { rod: 'deep', boat: 1 })).toEqual({ ok: false, err: 'shallow' });
    expect(cast(owner('deep'), offshoreZone(...far), far, { rod: 'deep' })).toEqual({ ok: false, err: 'shallow' });
    expect(cast(owner('deep'), offshoreZone(...far), far, { rod: 'deep', boat: 1 }).ok).toBe(true);
  });
});

describe('open water', () => {
  it('fishes as the nearest named coast spot from anywhere on the sea', () => {
    for (const [x, z] of [far, [-1500, 0], [1200, -2300]]) {
      expect(seaAt(x, z)).toBe(true);
      const zone = offshoreZone(x, z);
      expect(SALT).toContain(zone);
      expect(saltCastFrom(x, z, zone)).toBe(true);
      expect(cast(owner(), zone, [x, z]).ok).toBe(true);
    }
  });

  it('takes every frenzy and breach point of a coast spot as that spot', () => {
    for (const id of SALT) for (const [x, z] of [...(FRENZY_AT[id] ?? []), ...(BREACH_AT[id] ?? [])]) expect(saltCastFrom(x, z, id)).toBe(true);
  });

  it('refuses a coast cast thrown from far inland or claiming a coast spot across the campus', () => {
    for (const id of SALT) expect(cast(owner(), id, inland)).toEqual({ ok: false, err: 'far_coast' });
    const zone = offshoreZone(...far), other = SALT.find((id) => !saltCastFrom(...far, id));
    expect(other).toBeDefined();
    expect(other).not.toBe(zone);
    expect(cast(owner(), other, far)).toEqual({ ok: false, err: 'far_coast' });
  });

  it('leaves the ponds as they were', () => {
    for (const id of Object.keys(ZONES).filter((id) => ZONES[id].fresh)) expect(cast(owner(), id, inland).ok).toBe(true);
  });
});
