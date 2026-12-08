import { describe, it, expect } from 'vitest';
import { env } from 'cloudflare:test';
import { client } from './helpers.js';
import { apply, fresh, cleanState } from '../../src/economy/actions.js';
import { HOME, rentOf, homePrice } from '../../src/economy/prices.js';
import { UNIT, UNITS, RESIDENCE, RESIDENCES, BUILDING, BUILDINGS, siteOf, homeSite, unitTag, atHome } from '../../src/activities/residences/homedata.js';
import { unitRoom, mayJoin } from '../../src/net/protocol.js';

const WEEK = HOME.week, now = Date.UTC(2026, 11, 7);
const rich = (cents = 1e6) => {
  const s = fresh();
  s.wallet.cents = cents;
  s.backpack.items.push({ k: 'produce', id: 'garlic', u: s.backpack.next++, at: 0 }, { k: 'catch', id: 'coho', u: s.backpack.next++, at: 0 });
  return s;
};
const keys = (s) => s.backpack.items.filter((x) => x.k === 'key');

/**
 * A save as the game wrote it before buildings could be chosen: a home built by the acts players run (lease, stow,
 * decor, paint, lights, recall, a lamp off), then its `b` taken off.
 */
function legacy(unit, { own = false, at = now, lapse = false } = {}) {
  const s = rich();
  const r = own ? apply(s, { t: 'homebuy', unit }, { now: at }) : apply(s, { t: 'lease', unit, weeks: 2 }, { now: at });
  expect(r.ok).toBe(true);
  expect(apply(s, { t: 'stow', us: [1] }, { now: at }).ok).toBe(true);
  for (const [id, pos] of [['rug', [1.2, 2.4, 0]], ['desklamp', [0.25, 1.4, 0]]]) apply(s, { t: 'decorbuyplace', id, at: pos }, { now: at });
  apply(s, { t: 'decorbuy', id: 'plant' }, { now: at });
  apply(s, { t: 'decorlight', i: 1, on: false }, { now: at });
  apply(s, { t: 'homepaint', c: 3 }, { now: at });
  apply(s, { t: 'homelights', on: false }, { now: at });
  apply(s, { t: 'recall' }, { now: at + 1 });
  const out = JSON.parse(JSON.stringify(s));
  delete out.home.b;
  if (lapse) for (const o of [out.home, ...keys(out)]) o.until = at - 1;
  return out;
}

const SHAPES = {
  'vanier, live, locker, decor, paint, recall': () => legacy('vanier'),
  'vaniershared, live': () => legacy('vaniershared'),
  'gage, live': () => legacy('gage'),
  'ponderosa, live': () => legacy('ponderosa'),
  'hemlesem, lapsed with a locker': () => legacy('hemlesem', { lapse: true }),
  'wesbrook, owned': () => legacy('wesbrook', { own: true }),
  'decor only, unit sold': () => {
    const s = legacy('wesbrook', { own: true });
    s.home = { v: 1, unit: null, items: [], decor: s.home.decor.map((e) => ({ id: e.id })) };
    s.backpack.items = s.backpack.items.filter((x) => x.k !== 'key');
    return s;
  },
  'no home': () => rich(),
};

describe('residence > building > unit data', () => {
  it('puts every unit in a residence with a default building of its own residence, and every building in one residence', () => {
    for (const u of UNITS) {
      expect(RESIDENCE[u.res]?.units).toContain(u.id);
      expect(BUILDING[u.b]?.res).toBe(u.res);
    }
    expect(new Set(BUILDINGS.map((b) => b.id)).size).toBe(BUILDINGS.length);
    for (const r of RESIDENCES) {
      expect(r.office.door).toHaveLength(3);
      expect(RESIDENCE[r.id].units.length).toBeGreaterThan(0);
    }
    expect(BUILDING.mawdsley).toMatchObject({ name: 'Dorothy Mawdsley House', res: 'vanier' });
  });

  it('keeps the doors Mapper matched and every door sourced, one office per residence', () => {
    const kept = { totem: [-640.0, 206.2], orchard: [-468.2, 48.7], ponderosa: [-819.6, -380.5], brock: [-503.6, -1005.6], fairview: [300.7, -263.2], wesbrook: [713.3, 585.5] };
    for (const [id, door] of Object.entries(kept)) expect(siteOf(id).door.slice(0, 2)).toEqual(door);
    for (const b of BUILDINGS) expect(['verified', 'estimate', 'legacy']).toContain(b.src);
    expect(RESIDENCES.filter((r) => r.buildings.length > 1).map((r) => r.id)).toEqual(['totem', 'vanier', 'orchard', 'ponderosa', 'gage', 'saltwater', 'brock']);
  });

  it('gives a site per unit and building, the same object each time, and never a building of another residence', () => {
    expect(siteOf('vanier', 'mawdsley')).toBe(siteOf('vanier', 'mawdsley'));
    expect(siteOf('vanier', 'mawdsley')).toMatchObject({ id: 'vanier', b: 'mawdsley', building: 'Dorothy Mawdsley House', door: BUILDING.mawdsley.door });
    expect(siteOf('gage', 'mawdsley').b).toBe('gagenorth');
    expect(homeSite({ unit: null })).toBe(null);
  });

  it("tags a resident's room synthetically, the same per account and building", () => {
    expect(unitTag('acct-1', 'mawdsley')).toMatch(/^SIM-[0-9A-Z]{4}$/);
    expect(unitTag('acct-1', 'mawdsley')).toBe(unitTag('acct-1', 'mawdsley'));
    expect(unitTag('acct-1', 'mawdsley')).not.toBe(unitTag('acct-2', 'mawdsley'));
    expect(atHome(...BUILDING.mawdsley.door.slice(0, 2))).toBe('At home · Dorothy Mawdsley House');
  });
});

describe('legacy saves (cleanState migration)', () => {
  for (const [name, make] of Object.entries(SHAPES)) {
    it(name + ': keeps everything, adds the default building, and is idempotent', () => {
      const src = make(), once = cleanState(JSON.parse(JSON.stringify(src))), twice = cleanState(JSON.parse(JSON.stringify(once)));
      expect(twice).toEqual(once);
      expect(cleanState(cleanState(src))).toEqual(once);
      const { b, ...home } = once.home;
      expect(home).toEqual(src.home);
      expect(b).toBe(src.home.unit ? UNIT[src.home.unit].b : undefined);
      expect(once.wallet).toEqual(src.wallet);
      expect(keys(once)).toEqual(keys(src));
      expect(once.backpack.items.map((x) => x.u).sort()).toEqual(src.backpack.items.map((x) => x.u).sort());
    });
  }

  it("keeps a chosen building and drops a forged one for the unit's default", () => {
    const s = legacy('vanier');
    expect(cleanState({ ...s, home: { ...s.home, b: 'mawdsley' } }).home.b).toBe('mawdsley');
    expect(cleanState({ ...s, home: { ...s.home, b: 'orca' } }).home.b).toBe('robson');
    expect(cleanState({ ...s, home: { ...s.home, b: '__proto__' } }).home.b).toBe('robson');
  });
});

describe('leasing a building', () => {
  it('signs a unit in any building of its residence, charging the rent once', () => {
    const s = rich(), c = s.wallet.cents;
    expect(apply(s, { t: 'lease', unit: 'vanier', weeks: 1, b: 'mawdsley' }, { now })).toMatchObject({ ok: true, c: rentOf('vanier', 1), until: now + WEEK });
    expect(s.home).toMatchObject({ unit: 'vanier', b: 'mawdsley', since: now, until: now + WEEK });
    expect(s.wallet.cents).toBe(c - rentOf('vanier', 1));
    expect(keys(s)).toMatchObject([{ id: 'vanier', since: now, until: now + WEEK }]);
  });

  it('refuses a building of another residence without charging', () => {
    const s = rich(), c = s.wallet.cents;
    expect(apply(s, { t: 'lease', unit: 'vanier', weeks: 1, b: 'nootka' }, { now })).toEqual({ ok: false, err: 'bad_building' });
    expect(apply(s, { t: 'homebuy', unit: 'wesbrook', b: 'robson' }, { now })).toEqual({ ok: false, err: 'bad_building' });
    expect(s.wallet.cents).toBe(c);
    expect(s.home.unit).toBe(null);
  });

  it('a renewal keeps the building unless it names another, and never charges twice', () => {
    const s = rich();
    apply(s, { t: 'lease', unit: 'totem', weeks: 1, b: 'haida' }, { now });
    const c = s.wallet.cents;
    apply(s, { t: 'lease', unit: 'totem', weeks: 1 }, { now: now + 10 });
    expect(s.home).toMatchObject({ b: 'haida', since: now, until: now + 2 * WEEK });
    apply(s, { t: 'lease', unit: 'totem', weeks: 1, b: 'salish' }, { now: now + 20 });
    expect(s.home).toMatchObject({ b: 'salish', since: now, until: now + 3 * WEEK });
    expect(s.wallet.cents).toBe(c - 2 * rentOf('totem', 1));
  });

  it('moves to another building for nothing, keeping the lease, locker, paint, decor, lights and recall', () => {
    const s = cleanState(legacy('vanier')), before = JSON.parse(JSON.stringify(s));
    expect(apply(s, { t: 'homemove', b: 'mawdsley' }, { now: now + 5 })).toEqual({ ok: true, c: 0, b: 'mawdsley' });
    expect(s.home).toEqual({ ...before.home, b: 'mawdsley' });
    expect(s.wallet).toEqual(before.wallet);
    expect(keys(s)).toEqual(keys(before));
    expect(cleanState(s).home.b).toBe('mawdsley');
  });

  it('refuses a move out of the residence, to the same building, or on a lapsed lease', () => {
    const s = cleanState(legacy('vanier'));
    expect(apply(s, { t: 'homemove', b: 'orca' }, { now })).toEqual({ ok: false, err: 'bad_building' });
    expect(apply(s, { t: 'homemove', b: 'robson' }, { now })).toEqual({ ok: false, err: 'same' });
    expect(apply(s, { t: 'homemove', b: 'mawdsley' }, { now: now + 3 * WEEK })).toEqual({ ok: false, err: 'locked' });
    expect(apply(rich(), { t: 'homemove', b: 'mawdsley' }, { now })).toEqual({ ok: false, err: 'locked' });
  });

  it('buys and sells a condo with its building, selling clears it', () => {
    const s = rich(), c = s.wallet.cents;
    expect(apply(s, { t: 'homebuy', unit: 'wesbrook' }, { now }).ok).toBe(true);
    expect(s.home).toMatchObject({ unit: 'wesbrook', b: 'wesbrook', own: true });
    expect(s.wallet.cents).toBe(c - homePrice('wesbrook'));
    apply(s, { t: 'homesell' }, { now: now + 1 });
    expect(s.home.b).toBeUndefined();
  });
});

describe('two accounts', () => {
  const fund = async (c, cid) => {
    const id = (await c.call('POST', '/api/session')).data.account.id;
    await c.call('POST', '/api/econ', { body: { cid, acts: [{ n: 1, t: 'earn', src: 'bluechip', c: 6000 }] } });
    const data = JSON.parse(await env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(id).first('data'));
    data.sections.wallet.keys.wallet.cents = 1e6;
    await env.DB.prepare('UPDATE saves SET data = ? WHERE account_id = ?').bind(JSON.stringify(data), id).run();
    return id;
  };
  const save = async (c) => (await c.call('GET', '/api/save')).data.data.sections;

  it('each lease the same shared plan in the same building, apart: two homes, two rents, two realms, no roommate', async () => {
    const a = client(), b = client();
    const ida = await fund(a, 'two-a'), idb = await fund(b, 'two-b');
    const ra = await a.call('POST', '/api/econ', { body: { cid: 'two-a', acts: [{ n: 2, t: 'lease', unit: 'vaniershared', weeks: 1, b: 'mawdsley' }] } });
    const rb = await b.call('POST', '/api/econ', { body: { cid: 'two-b', acts: [{ n: 2, t: 'lease', unit: 'vaniershared', weeks: 1, b: 'mawdsley' }] } });
    expect(ra.data.results[0]).toMatchObject({ ok: true, c: rentOf('vaniershared', 1) });
    expect(rb.data.results[0]).toMatchObject({ ok: true, c: rentOf('vaniershared', 1) });
    const [sa, sb] = [await save(a), await save(b)];
    expect([sa.wallet.keys.wallet.cents, sb.wallet.keys.wallet.cents]).toEqual([1e6 - rentOf('vaniershared', 1), 1e6 - rentOf('vaniershared', 1)]);
    const [ha, hb] = [sa.home.keys.home, sb.home.keys.home];
    expect([ha.b, hb.b]).toEqual(['mawdsley', 'mawdsley']);
    expect(Object.keys(ha).sort()).toEqual(['b', 'items', 'since', 'unit', 'until', 'v']);
    expect(unitRoom(ida)).not.toBe(unitRoom(idb));
    expect([mayJoin(unitRoom(ida), ida), mayJoin(unitRoom(ida), idb), mayJoin(unitRoom(idb), ida)]).toEqual([true, false, false]);
    expect(unitTag(ida, 'mawdsley')).not.toBe(unitTag(idb, 'mawdsley'));
    await a.call('POST', '/api/econ', { body: { cid: 'two-a', acts: [{ n: 3, t: 'homemove', b: 'robson' }] } });
    expect((await save(a)).home.keys.home.b).toBe('robson');
    expect((await save(b)).home.keys.home).toEqual(hb);
  });
});
