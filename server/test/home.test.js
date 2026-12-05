import { describe, it, expect } from 'vitest';
import { client } from './helpers.js';
import { apply, fresh, cleanState, keyLive } from '../../src/economy/actions.js';
import { HOME, rentOf, homePrice, homeResale } from '../../src/economy/prices.js';
import { UNIT, UNITS, LOCKER_MAX, unitNear, atHome } from '../../src/activities/residences/homedata.js';
import { cleanRoom, mayJoin, presenceRoom, unitRoom, HOME_ROOM } from '../../src/net/protocol.js';
import { UNIT_PLANS } from '../../src/activities/residences/unitplan.js';
import { DECOR_PIECE, DECOR_OWN } from '../../src/activities/residences/decordata.js';
import { decorCap, fits, seat } from '../../src/activities/residences/decorfit.js';
import { DECOR, decorPrice } from '../../src/economy/prices.js';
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

describe('decor', () => {
  const leased = (unit = 'totem') => {
    const s = rich();
    apply(s, { t: 'lease', unit, weeks: 1 }, { now: 0 });
    return s;
  };
  const spot = (unit, id, others = []) => {
    const P = UNIT_PLANS[unit];
    for (let s = 0; s <= P.size[0]; s += 0.25) for (let t = 0; t <= P.size[1]; t += 0.25) for (let r = 0; r < 4; r++) {
      const at = seat(DECOR_PIECE[id], P, s, t, r);
      if (at && !fits(P, others, DECOR_PIECE[id], at)) return [at.s, at.t, at.r];
    }
    return null;
  };

  it('buys a piece packed away, only with a live key and the money', () => {
    const s = rich();
    expect(apply(s, { t: 'decorbuy', id: 'plant' }, { now: 1 }).err).toBe('locked');
    apply(s, { t: 'lease', unit: 'totem', weeks: 1 }, { now: 0 });
    s.wallet.cents = DECOR.plant - 1;
    expect(apply(s, { t: 'decorbuy', id: 'plant' }, { now: 1 }).err).toBe('funds');
    s.wallet.cents += 1e6;
    const before = s.wallet.cents;
    expect(apply(s, { t: 'decorbuy', id: 'plant' }, { now: 1 })).toMatchObject({ ok: true, c: decorPrice('plant'), i: 0 });
    expect(s.wallet.cents).toBe(before - DECOR.plant);
    expect(s.home.decor).toEqual([{ id: 'plant' }]);
    expect(apply(s, { t: 'decorbuy', id: 'sofa' }, { now: 1 }).err).toBe('bad_item');
    while (s.home.decor.length < DECOR_OWN) apply(s, { t: 'decorbuy', id: 'poster' }, { now: 1 });
    expect(apply(s, { t: 'decorbuy', id: 'poster' }, { now: 1 }).err).toBe('full');
  });

  it('places a piece on the grid, moves it and packs it away', () => {
    const s = leased();
    apply(s, { t: 'decorbuy', id: 'plant' }, { now: 1 });
    const [ps, pt] = spot('totem', 'plant');
    expect(apply(s, { t: 'decorplace', i: 0, at: [ps + 0.1, pt - 0.08, 1] }, { now: 1 })).toMatchObject({ ok: true, at: { s: ps, t: pt, r: 1 } });
    expect(s.home.decor[0]).toEqual({ id: 'plant', s: ps, t: pt, r: 1 });
    expect(apply(s, { t: 'decorplace', i: 0, at: [ps, pt, 5] }, { now: 1 }).err).toBe('bad_spot');
    expect(apply(s, { t: 'decorplace', i: 0, at: [-9, pt, 0] }, { now: 1 }).err).toBe('bad_spot');
    expect(apply(s, { t: 'decorplace', i: 3, at: [ps, pt, 0] }, { now: 1 }).err).toBe('bad_item');
    expect(apply(s, { t: 'decorclear', i: 0 }, { now: 1 })).toMatchObject({ ok: true });
    expect(s.home.decor[0]).toEqual({ id: 'plant' });
    expect(apply(s, { t: 'decorclear', i: 0 }, { now: 1 }).err).toBe('bad_item');
    expect(apply(s, { t: 'decorplace', i: 0, at: [ps, pt, 0] }, { now: HOME.week + 1 }).err).toBe('locked');
  });

  it('refuses a piece in the furniture, the door swing, another piece or through a wall', () => {
    const s = leased();
    apply(s, { t: 'decorbuy', id: 'plant' }, { now: 1 });
    apply(s, { t: 'decorbuy', id: 'plant' }, { now: 1 });
    const P = UNIT_PLANS.totem, [ds, dw] = P.door, [bs, bt] = P.bed;
    expect(apply(s, { t: 'decorplace', i: 0, at: [bs, bt, 0] }, { now: 1 }).err).toBe('blocked');
    expect(apply(s, { t: 'decorplace', i: 0, at: [ds, dw / 2, 0] }, { now: 1 }).err).toBe('blocked');
    expect(apply(s, { t: 'decorplace', i: 0, at: [0, 2, 0] }, { now: 1 }).err).toBe('out');
    const at = spot('totem', 'plant');
    apply(s, { t: 'decorplace', i: 0, at }, { now: 1 });
    expect(apply(s, { t: 'decorplace', i: 1, at }, { now: 1 }).err).toBe('blocked');
  });

  it('never lets a piece cut the way from the door to the bed or locker', () => {
    const s = leased();
    apply(s, { t: 'decorbuy', id: 'bookshelf' }, { now: 1 });
    const P = UNIT_PLANS.totem, errs = new Set();
    for (let x = 0; x <= P.size[0]; x += 0.25) for (let z = 0; z <= P.size[1]; z += 0.25) for (let r = 0; r < 4; r++) {
      const at = seat(DECOR_PIECE.bookshelf, P, x, z, r), r1 = apply(s, { t: 'decorplace', i: 0, at: [x, z, r] }, { now: 1 });
      errs.add(r1.ok ? 'ok' : r1.err);
      expect(r1.err === 'path').toBe(fits(P, [], DECOR_PIECE.bookshelf, at) === 'path');
    }
    expect([...errs].sort()).toEqual(['blocked', 'ok', 'out', 'path']);
  });

  it('holds out at most decorCap pieces, from floor area per resident', () => {
    expect(['totem', 'vaniershared', 'orchardshared', 'brock', 'wesbrook'].map(decorCap)).toEqual([6, 6, 6, 15, 24]);
    const s = leased();
    for (let i = 0; i < 8; i++) apply(s, { t: 'decorbuy', id: 'poster' }, { now: 1 });
    const out = [];
    for (let i = 0; i < 6; i++) {
      const at = spot('totem', 'poster', out.map((at) => ({ piece: DECOR_PIECE.poster, at: { s: at[0], t: at[1], r: at[2] } })));
      expect(apply(s, { t: 'decorplace', i, at }, { now: 1 }).ok).toBe(true);
      out.push(at);
    }
    expect(apply(s, { t: 'decorplace', i: 6, at: spot('totem', 'poster', out.map((at) => ({ piece: DECOR_PIECE.poster, at: { s: at[0], t: at[1], r: at[2] } }))) }, { now: 1 }).err).toBe('full');
    expect(apply(s, { t: 'decorplace', i: 0, at: out[0] }, { now: 1 }).ok).toBe(true);
  });

  it('puts bedding on the bed, one set at a time', () => {
    const s = leased();
    apply(s, { t: 'decorbuy', id: 'duvetforest' }, { now: 1 });
    apply(s, { t: 'decorbuy', id: 'duvetubc' }, { now: 1 });
    expect(apply(s, { t: 'decorplace', i: 0, at: [0, 0, 0] }, { now: 1 }).ok).toBe(true);
    expect(apply(s, { t: 'decorplace', i: 1, at: [2, 2, 0] }, { now: 1 }).ok).toBe(true);
    expect(s.home.decor[0]).toEqual({ id: 'duvetforest' });
    expect(s.home.decor[1]).toMatchObject({ id: 'duvetubc', r: 0 });
  });

  it('packs every piece away on moving or selling, and keeps them', () => {
    const s = leased();
    apply(s, { t: 'decorbuy', id: 'plant' }, { now: 1 });
    apply(s, { t: 'decorplace', i: 0, at: spot('totem', 'plant') }, { now: 1 });
    apply(s, { t: 'lease', unit: 'totem', weeks: 1 }, { now: 2 });
    expect(s.home.decor[0].s).toBeDefined();
    apply(s, { t: 'lease', unit: 'brock', weeks: 1 }, { now: 2 });
    expect(s.home.decor).toEqual([{ id: 'plant' }]);
    apply(s, { t: 'decorplace', i: 0, at: spot('brock', 'plant') }, { now: 3 });
    apply(s, { t: 'homebuy', unit: 'wesbrook' }, { now: 4 });
    expect(s.home.decor).toEqual([{ id: 'plant' }]);
    apply(s, { t: 'decorplace', i: 0, at: spot('wesbrook', 'plant') }, { now: 5 });
    apply(s, { t: 'homesell' }, { now: 6 });
    expect(s.home).toEqual({ v: 1, unit: null, items: [], decor: [{ id: 'plant' }] });
  });

  it('cleans saved decor: unknown pieces go, and a spot that no longer fits is packed away', () => {
    const P = UNIT_PLANS.totem, [ps, pt] = spot('totem', 'plant'), [bs, bt] = P.bed;
    const s = cleanState({
      home: { unit: 'totem', until: 99, items: [], decor: [{ id: 'plant', s: ps + 0.1, t: pt, r: 2 }, { id: 'plant', s: bs, t: bt, r: 0 }, { id: 'throne' }, { id: 'rug', s: 'x' }, null] },
    });
    expect(s.home.decor).toEqual([{ id: 'plant', s: ps, t: pt, r: 2 }, { id: 'plant' }, { id: 'rug' }]);
    expect('decor' in cleanState({ home: { unit: 'totem', items: [] } }).home).toBe(false);
    const away = cleanState({ home: { decor: [{ id: 'tv', s: 1, t: 1, r: 0 }], items: [] } });
    expect(away.home).toEqual({ v: 1, unit: null, items: [], decor: [{ id: 'tv' }] });
  });

  it('keeps a full condo locker and a full set of decor under the saved key cap', () => {
    const items = Array.from({ length: LOCKER_MAX }, (_, i) => ({ k: 'catch', id: 'chinook', kg: 12.345, q: 3, u: 100000 + i, at: 1764000000000 }));
    const decor = Array.from({ length: DECOR_OWN }, () => ({ id: 'gamechair', s: 6.375, t: 7.125, r: 3 }));
    const { data, dropped } = cleanSave({ v: 2, sections: { home: { v: 1, keys: { home: { v: 1, unit: 'wesbrook', own: true, items, decor } } } } });
    expect(dropped).toEqual([]);
    expect(data.sections.home.keys.home.decor.length).toBe(DECOR_OWN);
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
