import { describe, it, expect } from 'vitest';
import { apply, fresh, cleanItem, twinOf } from '../../src/economy/actions.js';
import { BY_ID as FISH, LOOT, roll, seeded, newFight, stepFight, catchOf, parOf, AMBUSH } from '../../src/activities/fishing/fishloot.js';
import { ZONES } from '../../src/activities/fishing/fishzones.js';
import { ROD } from '../../src/activities/fishing/roddata.js';
import { coastDist, offshoreZone } from '../../src/activities/fishing/offshore.js';
import { fabledOf, strainOf } from '../../src/activities/fishing/fabled.js';
import { FABLED_ODDS } from '../../src/activities/fishing/fableddata.js';
import { price } from '../../src/economy/prices.js';
import { DAY_MS } from '../../src/core/gametime.js';

const T0 = Date.UTC(2026, 0, 1) + (5 + 12 / 24) * DAY_MS;
const owner = (...ids) => { const s = fresh(); s.wallet.owned = ids; s.fishbook.total = AMBUSH.after; return s; };
const tags = (...t) => new Set(t);
const clean = (line) => ({ r: 0, f: 1, s: 0, l: 0, t: Math.round(parOf(catchOf(line.id, line.kg)) * 1000) });

describe('the deep-sea rod', () => {
  const far = [-1900, -900], near = [-1500, 0], cast = (s, from, boat = true) => {
    const zone = offshoreZone(...from);
    return apply(s, { t: 'cast', zone, rod: 'deep', d: 20, at: [from[0] + 20, from[1]], p: from, ...(boat ? { boat: 1 } : {}) }, { now: T0, rand: seeded(1) });
  };

  it('casts only from a boat at least deep.off m from the coast', () => {
    expect(coastDist(...far, ROD.deep.deep.off)).toBeGreaterThanOrEqual(ROD.deep.deep.off);
    expect(coastDist(...near, ROD.deep.deep.off)).toBeLessThan(ROD.deep.deep.off);
    expect(cast(owner('deep'), far, false)).toEqual({ ok: false, err: 'shallow' });
    expect(cast(owner('deep'), near)).toEqual({ ok: false, err: 'shallow' });
    expect(cast(owner('deep'), far).ok).toBe(true);
    expect(cast(owner(), near).ok).toBe(true);
  });

  it('rolls heavier fish, some over the species record, which keep their weight in the bag and sell for more than a record fish', () => {
    const rand = seeded(9), zone = ZONES.tower, over = [];
    let deepKg = 0, plainKg = 0, n = 0;
    for (let i = 0; i < 4000; i++) {
      const a = roll(zone, tags('day', 'deep'), rand, { rod: ROD.deep }), b = roll(zone, tags('day'), rand);
      if (a.item.kind === 'fish') { deepKg += a.size; n++; if (a.kg > a.item.kg[1]) over.push(a); }
      if (b.item.kind === 'fish') plainKg += b.size;
      expect(a.kg).toBeLessThanOrEqual(a.item.kg[1] * ROD.deep.deep.over + 0.1);
    }
    expect(deepKg / n).toBeGreaterThan(0.55);
    expect(plainKg / 4000).toBeLessThan(0.45);
    expect(over.length).toBeGreaterThan(0);
    const big = over.find((a) => !a.item.release), e = cleanItem({ k: 'catch', id: big.item.id, kg: big.kg });
    expect(e.kg).toBeCloseTo(big.kg, 1);
    expect(price(e)).toBeGreaterThan(price({ k: 'catch', id: big.item.id, kg: big.item.kg[1] }));
    expect(price({ k: 'catch', id: big.item.id, kg: big.item.kg[1] * 9 })).toBe(price({ k: 'catch', id: big.item.id, kg: big.item.kg[1] * ROD.deep.deep.cap }));
  });

  it('fishes deep water for big game: no junk, Legendaries deep.tiers[4] times as heavy, the big-game species favoured', () => {
    const zone = ZONES.tower, n = 20000, count = (rod, t) => {
      const rand = seeded(5), out = { junk: 0, leg: 0, game: 0 };
      for (let i = 0; i < n; i++) {
        const c = roll(zone, tags('day', ...t), rand, { rod });
        if (c.item.kind === 'junk') out.junk++;
        if (c.item.tier === 4 && c.item.kind === 'fish') { out.leg++; if (ROD.deep.deep.game.includes(c.item.id)) out.game++; }
      }
      return out;
    };
    const deep = count(ROD.deep, ['deep']), shore = count(null, []);
    expect(deep.junk).toBe(0);
    expect(shore.junk).toBeGreaterThan(n * 0.05);
    expect(deep.leg).toBeGreaterThan(shore.leg * 3);
    expect(deep.game / deep.leg).toBeGreaterThan(shore.game / shore.leg);
  });

  it('lets the spot\u2019s deep-water fish bite without a perfect cast, and fights run longer', () => {
    const rand = seeded(4), seen = new Set();
    for (let i = 0; i < 20000; i++) seen.add(roll(ZONES.acadia, tags('night', 'deep'), rand, { rod: ROD.deep }).item.id);
    expect(seen.has('sixgill')).toBe(true);
    const c = catchOf('lingcod', 10), fast = newFight(c, seeded(1)), slow = newFight(c, seeded(1), { rod: ROD.deep }), fr = seeded(3), sr = seeded(3);
    for (let i = 0; i < 60; i++) { fast.zone = slow.zone = fast.fish; stepFight(fast, 1 / 30, false, fr); slow.zone = slow.fish; stepFight(slow, 1 / 30, false, sr); }
    expect(slow.prog).toBeLessThan(fast.prog);
  });
});

describe('the twin rig', () => {
  it('doubles half the landed fish of every tier, ambushers too, never junk, treasure or a Fabled', () => {
    const always = () => 0, rod = ROD.twin;
    for (const id of ['herring', 'rockfish', 'coho', 'lingcod', 'tyee', 'bluefin', 'dungeness']) expect(twinOf(rod, { id }, always)).toBe(true);
    expect(twinOf(rod, { id: 'tyee', amb: 'herring' }, always)).toBe(true);
    expect(twinOf(rod, { id: 'caddy' }, always)).toBe(false);
    expect(twinOf(rod, { id: 'boot' }, always)).toBe(false);
    expect(twinOf(rod, { id: 'bottle' }, always)).toBe(false);
    expect(twinOf(null, { id: 'herring' }, always)).toBe(false);
    const rand = seeded(2);
    let n = 0;
    for (let i = 0; i < 10000; i++) n += twinOf(rod, { id: 'herring' }, rand) ? 1 : 0;
    expect(n / 10000).toBeCloseTo(rod.twin.p, 1);
  });

  it('puts the second fish in the bag on the server, credited once in the notebook and records', () => {
    const s = owner('twin');
    let line, meter;
    for (let seed = 1; seed < 500; seed++) {
      meter = {};
      line = apply(s, { t: 'cast', zone: 'tower', d: 4, rod: 'twin' }, { now: T0, meter, rand: seeded(seed), server: true }).line;
      if (FISH[line.id].kind === 'fish' && !FISH[line.id].release && !line.am) break;
    }
    const total = s.fishbook.total;
    let now = T0 + line.b.at;
    expect(apply(s, { t: 'hook', r: 0 }, { now, meter, server: true }).ok).toBe(true);
    now += parOf(catchOf(line.id, line.kg)) * 1000 + 20;
    const r = apply(s, { t: 'land', won: true, q: clean(line) }, { now, meter, rand: () => 0, server: true });
    expect(r.ok).toBe(true);
    expect(r.twin).toMatchObject({ k: 'catch', id: line.id, kg: line.kg });
    expect(s.backpack.items.filter((e) => e.id === line.id)).toHaveLength(2);
    expect(s.fishbook.species[line.id].n).toBe(1);
    expect(s.fishbook.total).toBe(total + 1);
    expect(s.line).toBeFalsy();
  });
});

describe('the dredge rod and the Hoarder', () => {
  it('catches only junk and treasure, treasure about scrap.treasure of the time, even in a frenzy', () => {
    const rand = seeded(5);
    let t = 0;
    for (let i = 0; i < 20000; i++) {
      const c = roll(ZONES.tower, tags('day'), rand, { rod: ROD.dredge, force: FISH.herring });
      expect(['junk', 'treasure']).toContain(c.item.kind);
      if (c.item.kind === 'treasure') t++;
    }
    expect(t / 20000).toBeGreaterThan(ROD.dredge.scrap.treasure * 0.7);
    expect(t / 20000).toBeLessThan(ROD.dredge.scrap.treasure * 1.3);
  });

  it('lets the Hoarder take treasure and only treasure, and the Legendary Fabled take only Legendaries', () => {
    const night = tags('night'), zone = ZONES.tower;
    for (const id of ['bottle', 'ironring', 'thunderbird']) expect(fabledOf(zone, night, FISH[id], ROD.dredge, () => 0)).toMatchObject({ id: 'hoarder' });
    expect(fabledOf(zone, night, FISH.tyee, null, () => 0)).toMatchObject({ id: 'caddy' });
    expect(fabledOf(zone, night, FISH.boot, ROD.dredge, () => 0)).toBe(null);
    expect(fabledOf(zone, night, FISH.bottle, null, () => FABLED_ODDS.treasure + 0.001)).toBe(null);
    expect(price({ k: 'trophy', id: 'hoarder', kg: 500 })).toBeGreaterThan(0);
  });

  it('tests the line at every stage end that leads to another on every rod but the Predator rig', () => {
    for (const rod of [null, ...Object.values(ROD)]) {
      const sr = strainOf(rod, seeded(6));
      if (rod?.id === 'predator') expect(sr).toBe(null);
      else expect(sr).toHaveLength(4);
    }
  });

  it('puts the Hoarder on the line on the server when it takes a landed treasure, with the line tests rolled for the rod', () => {
    const s = owner('dredge'), meter = {};
    meter.line = { id: 'bottle', kg: 0.55, zone: 'tower', tags: ['night'], at: T0, b: { k: 'nibbler', at: 0, nib: [], win: 900 }, hk: T0, hr: 0, rod: 'dredge', am: { id: 'hoarder', kg: 500 } };
    const r = apply(s, { t: 'land', won: true, q: clean(meter.line) }, { now: T0 + 600000, meter, rand: () => 0, server: true });
    expect(r).toMatchObject({ ok: true, ambush: { id: 'hoarder', amb: 'bottle', sr: [0, 0, 0, 0] } });
  });
});

describe('the heavy-line rod', () => {
  it('lets tension rise half as fast while holding through a run', () => {
    const c = catchOf('lingcod', 10), a = newFight(c, seeded(1)), b = newFight(c, seeded(1), { rod: ROD.heavy });
    a.run = b.run = 5;
    for (let i = 0; i < 10; i++) { stepFight(a, 1 / 30, true); stepFight(b, 1 / 30, true); }
    expect(b.tension).toBeGreaterThan(0);
    expect(b.tension).toBeLessThan(a.tension * 0.6);
  });

  it('has every new rod priced over the old ones in its role, the deep-sea rod over the Predator rig', () => {
    expect(ROD.deep.price).toBeGreaterThan(ROD.predator.price);
    for (const id of ['heavy', 'twin', 'deep', 'dredge']) expect(LOOT.some((it) => it.id === id)).toBe(false);
  });
});
