import { describe, it, expect } from 'vitest';
import { client } from './helpers.js';
import { apply, fresh, cleanState, keyLive } from '../../src/economy/actions.js';
import { HOME, rentOf, homePrice, homeResale } from '../../src/economy/prices.js';
import { UNIT, UNITS, LOCKER_MAX, unitNear, atHome } from '../../src/activities/residences/homedata.js';
import { cleanRoom, mayJoin, presenceRoom, unitRoom, HOME_ROOM } from '../../src/net/protocol.js';
import { UNIT_PLANS } from '../../src/activities/residences/unitplan.js';
import { cleanSave } from '../../src/net/protocol.js';

const WEEK = HOME.week;
const rich = (cents = 1e8) => {
  const s = fresh();
  s.wallet.cents = cents;
  return s;
};
const garlic = (s, n) => {
  for (let i = 0; i < n; i++) s.backpack.items.push({ k: 'produce', id: 'garlic', u: s.backpack.next++, at: 0 });
  return s.backpack.items.map((x) => x.u);
};

describe('residences', () => {
  it('prices rent by the week and the condo once, and buys it back at 80%', () => {
    expect([rentOf('totem'), rentOf('brock', 2), rentOf('wesbrook')]).toEqual([4500, 28000, null]);
    expect([homePrice('wesbrook'), homePrice('totem'), homeResale('wesbrook')]).toEqual([650000, null, 520000]);
    expect(WEEK).toBe(7 * 24 * 3600 * 1000);
  });

  it('rents the upper-year rooms on the same scale, with Brock the premium studio', () => {
    expect(['gage', 'fairview', 'ponderosa', 'saltwater', 'brock'].map((u) => rentOf(u))).toEqual([5000, 4600, 6500, 7100, 14000]);
  });

  it('rents every UBC room type, each with a plan and a door', () => {
    expect(['hemlesem', 'vanier', 'vaniershared', 'orchard', 'orchardshared'].map((u) => rentOf(u))).toEqual([5100, 4500, 3600, 5500, 4700]);
    for (const u of UNITS) expect([u.id, !!UNIT_PLANS[u.id], u.door.length, u.locker <= LOCKER_MAX]).toEqual([u.id, true, 3, true]);
  });

  it('rents by prepaid real weeks, extends from the end, and caps how far ahead', () => {
    const s = rich();
    let r = apply(s, { t: 'lease', unit: 'totem', weeks: 1 }, { now: 1000 });
    expect(r).toMatchObject({ ok: true, c: 4500, until: 1000 + WEEK });
    r = apply(s, { t: 'lease', unit: 'totem', weeks: 3 }, { now: 2000 });
    expect(r).toMatchObject({ ok: true, c: 13500, until: 1000 + 4 * WEEK });
    expect(apply(s, { t: 'lease', unit: 'totem', weeks: 1 }, { now: 2000 }).err).toBe('ahead');
    expect(apply(s, { t: 'lease', unit: 'totem', weeks: 5 }, { now: 2000 }).err).toBe('bad_amount');
    expect(apply(s, { t: 'lease', unit: 'wesbrook', weeks: 1 }, { now: 2000 }).err).toBe('bad_unit');
    expect(s.wallet.cents).toBe(1e8 - 18000);
    expect(keyLive(s.home, 1000 + 4 * WEEK - 1)).toBe(true);
    expect(keyLive(s.home, 1000 + 4 * WEEK)).toBe(false);
  });

  it('starts a lapsed lease from now and refuses rent the wallet cannot cover', () => {
    const s = rich(4500);
    apply(s, { t: 'lease', unit: 'totem', weeks: 1 }, { now: 0 });
    expect(apply(s, { t: 'lease', unit: 'totem', weeks: 1 }, { now: 5 * WEEK }).err).toBe('funds');
    s.wallet.cents = 4500;
    expect(apply(s, { t: 'lease', unit: 'totem', weeks: 1 }, { now: 5 * WEEK }).until).toBe(6 * WEEK);
  });

  it('keeps stowed items in the locker with their uid, outside the backpack, only while the key is live', () => {
    const s = rich();
    const us = garlic(s, 3);
    expect(apply(s, { t: 'stow', us: [us[0]] }, { now: 0 }).err).toBe('locked');
    apply(s, { t: 'lease', unit: 'totem', weeks: 1 }, { now: 0 });
    expect(apply(s, { t: 'stow', us: [us[0], us[1]] }, { now: 1 })).toMatchObject({ ok: true, n: 2 });
    expect(s.backpack.items.map((x) => x.u)).toEqual([us[2]]);
    expect(s.home.items.map((x) => x.u)).toEqual([us[0], us[1]]);
    expect(apply(s, { t: 'unstow', us: [us[0]] }, { now: WEEK + 1 }).err).toBe('locked');
    expect(apply(s, { t: 'unstow', us: [us[0], us[0]] }, { now: 2 }).err).toBe('bad_item');
    expect(apply(s, { t: 'unstow', us: [us[0]] }, { now: 2 })).toMatchObject({ ok: true, n: 1 });
    expect(s.backpack.items.map((x) => x.u).sort()).toEqual([us[0], us[2]].sort());
  });

  it('holds the locker to its unit and moves it to a new unit only when it fits', () => {
    const s = rich();
    apply(s, { t: 'lease', unit: 'brock', weeks: 1 }, { now: 0 });
    const us = garlic(s, UNIT.totem.locker + 1);
    expect(apply(s, { t: 'stow', us }, { now: 1 }).ok).toBe(true);
    expect(apply(s, { t: 'lease', unit: 'totem', weeks: 1 }, { now: 2 }).err).toBe('room');
    expect(s.home.unit).toBe('brock');
    apply(s, { t: 'unstow', us: [us[0]] }, { now: 3 });
    expect(apply(s, { t: 'lease', unit: 'totem', weeks: 1 }, { now: 4 })).toMatchObject({ ok: true, until: 4 + WEEK });
    expect(s.home.items.length).toBe(UNIT.totem.locker);
    expect(apply(s, { t: 'stow', us: [us[0]] }, { now: 5 }).err).toBe('room');
  });

  it('buys the condo outright, keeps it past any lease, and sells it back only empty', () => {
    const s = rich(700000);
    const us = garlic(s, 1);
    expect(apply(s, { t: 'homebuy', unit: 'wesbrook' }, { now: 0 })).toMatchObject({ ok: true, c: 650000 });
    expect(apply(s, { t: 'homebuy', unit: 'wesbrook' }, { now: 0 }).err).toBe('owned');
    expect(keyLive(s.home, 1e15)).toBe(true);
    expect(apply(s, { t: 'lease', unit: 'totem', weeks: 1 }, { now: 0 }).err).toBe('owned');
    apply(s, { t: 'stow', us }, { now: 1e12 });
    expect(apply(s, { t: 'homesell' }, { now: 1e12 }).err).toBe('not_empty');
    apply(s, { t: 'unstow', us }, { now: 1e12 });
    expect(apply(s, { t: 'homesell' }, { now: 1e12 })).toMatchObject({ ok: true, c: 520000 });
    expect(s.home).toEqual({ v: 1, unit: null, items: [] });
    expect(s.wallet.cents).toBe(570000);
    expect(apply(s, { t: 'homesell' }, { now: 0 }).err).toBe('not_owned');
  });

  it('repaints a live unit for HOME.paint, back to its own colour at 0, and clears the paint on moving', () => {
    const s = rich();
    expect(apply(s, { t: 'homepaint', c: 2 }, { now: 0 }).err).toBe('locked');
    apply(s, { t: 'lease', unit: 'totem', weeks: 1 }, { now: 0 });
    expect(apply(s, { t: 'homepaint', c: 2 }, { now: 1 })).toMatchObject({ ok: true, c: HOME.paint });
    expect(s.home.paint).toBe(2);
    expect(apply(s, { t: 'homepaint', c: 2 }, { now: 1 }).err).toBe('same');
    expect(apply(s, { t: 'homepaint', c: 99 }, { now: 1 }).err).toBe('bad_item');
    expect(cleanState(s).home.paint).toBe(2);
    apply(s, { t: 'homepaint', c: 0 }, { now: 1 });
    expect('paint' in s.home).toBe(false);
    apply(s, { t: 'homepaint', c: 3 }, { now: 1 });
    apply(s, { t: 'lease', unit: 'brock', weeks: 1 }, { now: 2 });
    expect('paint' in s.home).toBe(false);
  });

  it('cleans a saved home: unknown units, a forged own, junk and clashing uids go', () => {
    const s = cleanState({
      backpack: { next: 3, items: [{ k: 'produce', id: 'garlic', u: 1, at: 0 }] },
      home: { unit: 'totem', own: true, until: 99, items: [{ k: 'produce', id: 'garlic', u: 1 }, { k: 'produce', id: 'garlic', u: 7 }, { k: 'nope', id: 'x', u: 8 }] },
    });
    expect(s.home).toEqual({ v: 1, unit: 'totem', until: 99, items: [{ k: 'produce', id: 'garlic', u: 7, at: 0 }] });
    expect(s.backpack.next).toBe(8);
    expect(cleanState({ home: { unit: 'mansion', items: [] } }).home.unit).toBe(null);
    expect(LOCKER_MAX).toBe(400);
  });

  it('keeps a full condo locker under the saved key cap', () => {
    const items = Array.from({ length: LOCKER_MAX }, (_, i) => ({ k: 'catch', id: 'chinook', kg: 12.345, q: 3, u: 100000 + i, at: 1764000000000 }));
    const { data, dropped } = cleanSave({ v: 2, sections: { home: { v: 1, keys: { home: { v: 1, unit: 'wesbrook', own: true, items } } } } });
    expect(dropped).toEqual([]);
    expect(data.sections.home.keys.home.items.length).toBe(LOCKER_MAX);
  });

  it('answers through POST /api/econ with the server copy of the home', async () => {
    const c = client();
    await c.call('POST', '/api/session');
    const r = await c.call('POST', '/api/econ', { body: { cid: 'home1', acts: [{ n: 1, t: 'lease', unit: 'totem', weeks: 1 }] } });
    expect(r.data.results[0]).toMatchObject({ ok: false, err: 'funds' });
    const save = await c.call('GET', '/api/save');
    expect(save.data.data.sections.home.keys.home).toEqual({ v: 1, unit: null, items: [] });
  });
});

describe('unit realms', () => {
  it('names the realm room per account and only lets that account in', () => {
    const id = '0f0e0d0c-0b0a-4000-8000-000000000001';
    expect(cleanRoom(unitRoom(id))).toBe(unitRoom(id));
    expect(cleanRoom('realm:unit:../x')).toBe(null);
    expect(mayJoin(unitRoom(id), id)).toBe(true);
    expect(mayJoin(unitRoom(id), 'someone-else')).toBe(false);
    expect(mayJoin(HOME_ROOM, id)).toBe(false);
    expect(mayJoin('world', id)).toBe(true);
    expect(presenceRoom(unitRoom(id))).toBe(HOME_ROOM);
    expect(presenceRoom('world')).toBe('world');
  });

  it('says which building a friend at home is in, from their kit', () => {
    const [x, z] = UNIT.totem.door;
    expect(unitNear(x + 3, z - 4)?.id).toBe('totem');
    expect(atHome(x, z)).toBe('At home · ' + UNIT.totem.building);
    expect(unitNear(0, 0)).toBe(null);
    expect(atHome(0, 0)).toBe('At home');
  });
});
