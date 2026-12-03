import { describe, it, expect, vi, afterEach } from 'vitest';
import { client } from './helpers.js';
import { BAG_MAX, apply, fresh } from '../../src/economy/actions.js';
import { BY_ID as FISH, LOOT, catchOf, parOf } from '../../src/activities/fishing/fishloot.js';
import { PHOTO, price, fishValue, photoRarity, researchPrice, category } from '../../src/economy/prices.js';
import { PHOTO_RATE } from '../../src/activities/fishing/photodata.js';
import { RESEARCH, RESEARCHERS, researcherAt } from '../../src/activities/shops/researchdata.js';
import { ZONES } from '../../src/activities/fishing/fishzones.js';
import { DAY_MS } from '../../src/core/gametime.js';

const T0 = Date.UTC(2026, 0, 1) + 5.5 * DAY_MS;
const signedIn = async () => {
  const c = client();
  await c.call('POST', '/api/session');
  return c;
};
let seq = 0;
const send = (c, acts) => c.call('POST', '/api/econ', { body: { cid: 'dev1', acts: acts.map((a) => ({ n: ++seq, ...a })) } });
const bag = async (c) => (await c.call('GET', '/api/save')).data.data.sections.backpack.keys.backpack.items;
const at = (t) => vi.useFakeTimers({ toFake: ['Date'], now: t });
const clean = (line) => ({ r: 0, f: 1, s: 0, l: 0, t: Math.round(parOf(catchOf(line.id, line.kg)) * 1000) });
const release = LOOT.filter((it) => it.release);
const near = (got, want) => expect(Math.abs(got - want)).toBeLessThanOrEqual(1);
/** A start time (server ms) when researcher `id` is out, or any researcher when id is omitted. */
const visit = (id) => {
  for (let t = T0; ; t += RESEARCH.slot) {
    const r = researcherAt(t);
    if (r && (!id || r.id === id)) return { r, t: t + 1000 };
  }
};
/** A state holding one photo of species `id` with uid 1. */
const holding = (id, extra = {}) => {
  const s = fresh();
  s.backpack.items.push({ k: 'photo', id, kg: FISH[id].kg[1], q: 2, u: 1, at: 0, ...extra });
  s.backpack.next = 2;
  return s;
};

describe('release photos', () => {
  afterEach(() => vi.useRealTimers());

  it('lands a photo, never the fish, when a release-only species is caught', async () => {
    const c = await signedIn();
    for (let i = 0, t = T0; i < 40; i++, t += 120000) {
      at(t);
      const line = (await send(c, [{ t: 'cast', zone: 'nitobe', d: 4 }])).data.results[0].line;
      at(t + line.b.at);
      await send(c, [{ t: 'hook', r: 0 }]);
      at(t + line.b.at + parOf(catchOf(line.id, line.kg)) * 1000 + 20);
      const land = (await send(c, [{ t: 'land', won: true, q: clean(line) }])).data.results[0];
      if (!FISH[line.id].release) continue;
      expect(land.ok).toBe(true);
      expect(land.item).toMatchObject({ k: 'photo', id: line.id, kg: line.kg, q: land.g || undefined });
      at(t + 60000);
      const items = await bag(c);
      expect(items.some((x) => x.k === 'catch' && FISH[x.id].release)).toBe(false);
      expect(items.find((x) => x.u === land.item.u)).toMatchObject({ k: 'photo', id: line.id });
      expect(category(land.item)).toBe('photos');
      const sold = (await send(c, [{ t: 'sell', shop: 'curio', us: [land.item.u] }])).data.results[0];
      expect(sold).toMatchObject({ ok: true, c: price(land.item) });
      expect(await bag(c)).toEqual(items.filter((x) => x.u !== land.item.u));
      return;
    }
    throw new Error('no release-only catch in 40 casts at Nitobe');
  }, 30000);

  it('refuses a cast with a full backpack, so no catch is lost to it', () => {
    const s = fresh();
    for (let u = 1; u <= BAG_MAX; u++) s.backpack.items.push({ k: 'produce', id: 'garlic', u, at: 0 });
    expect(apply(s, { t: 'cast', zone: 'nitobe', d: 4 }, { now: T0, meter: {}, server: true })).toEqual({ ok: false, err: 'full' });
    s.backpack.items.pop();
    expect(apply(s, { t: 'cast', zone: 'nitobe', d: 4 }, { now: T0, meter: {}, server: true }).ok).toBe(true);
  });

  it('prices photos at 60 to 80% of the fish, by how rarely the species lands', () => {
    const ids = Object.keys(PHOTO_RATE).sort((a, b) => PHOTO_RATE[b] - PHOTO_RATE[a]);
    expect(photoRarity(ids[0])).toBe(0);
    expect(photoRarity(ids.at(-1))).toBe(1);
    for (const it of release) {
      const e = { k: 'photo', id: it.id, kg: it.kg[1], q: 1 }, k = photoRarity(it.id);
      near(price(e), fishValue(e) * (PHOTO.shop[0] + (PHOTO.shop[1] - PHOTO.shop[0]) * k));
      expect(price(e) / fishValue(e)).toBeGreaterThanOrEqual(PHOTO.shop[0] - 0.01);
      expect(price(e) / fishValue(e)).toBeLessThanOrEqual(PHOTO.shop[1] + 0.01);
    }
    const kohaku = { k: 'photo', id: 'kohaku', kg: 3 }, kumonryu = { k: 'photo', id: 'kumonryu', kg: 3 };
    expect(PHOTO_RATE.kohaku).toBeGreaterThan(PHOTO_RATE.kumonryu);
    expect(price(kohaku) / fishValue(kohaku)).toBeLessThan(price(kumonryu) / fishValue(kumonryu));
  });

  it('sells a photo at the same flat price to the curio and every fish buyer, and nowhere else', () => {
    const e = { k: 'photo', id: 'tancho', kg: 5, q: 2 }, want = price(e);
    for (const [shop, ok] of [['curio', true], ['fish', true], ['nitobe', true], ['gatehouse', true], ['farm', false], ['forage', false]]) {
      for (const hour of [7, 13, 23]) {
        const s = holding('tancho', { kg: 5 }), r = apply(s, { t: 'sell', shop, us: [1] }, { now: T0 + (hour / 24) * DAY_MS });
        expect(r.ok ? r.c : r.err).toBe(ok ? want : 'bad_item');
      }
    }
  });

  it('lets the researcher who is out buy Epic and Legendary photos for up to 150%, and nothing else', () => {
    const { r, t } = visit();
    const epic = release.find((it) => it.tier === 3), legend = release.find((it) => it.tier === 4), rare = release.find((it) => it.tier === 2);
    for (const it of [epic, legend]) {
      const s = holding(it.id), e = s.backpack.items[0], k = photoRarity(it.id), pay = apply(s, { t: 'sell', shop: r.id, us: [1] }, { now: t });
      expect(pay).toMatchObject({ ok: true, c: researchPrice(e) });
      near(pay.c, fishValue(e) * (PHOTO.research[0] + (PHOTO.research[1] - PHOTO.research[0]) * k));
      expect(pay.c / fishValue(e)).toBeLessThanOrEqual(PHOTO.research[1] + 0.01);
      expect(pay.c).toBeGreaterThan(price(e));
    }
    expect(apply(holding(rare.id), { t: 'sell', shop: r.id, us: [1] }, { now: t }).err).toBe('bad_item');
    const s = fresh();
    s.backpack.items.push({ k: 'catch', id: 'herring', kg: 0.2, u: 1, at: 0 });
    expect(apply(s, { t: 'sell', shop: r.id, us: [1] }, { now: t }).err).toBe('bad_item');
    const other = RESEARCHERS.find((x) => x.id !== r.id);
    expect(apply(holding(epic.id), { t: 'sell', shop: other.id, us: [1] }, { now: t }).err).toBe('bad_shop');
    expect(apply(holding(epic.id), { t: 'sell', shop: r.id, us: [1] }, { now: r.from + RESEARCH.stay }).err).toBe('bad_shop');
  });

  it('schedules one researcher at a time from the clock, the same for everyone', () => {
    const seen = new Set(), spots = new Set();
    for (let t = T0; t < T0 + 40 * RESEARCH.slot; t += RESEARCH.slot / 3) {
      const r = researcherAt(t);
      expect(researcherAt(t)).toEqual(r);
      if (!r) continue;
      expect(t).toBeGreaterThanOrEqual(r.from);
      expect(t).toBeLessThan(r.until);
      seen.add(r.id);
      spots.add(r.spot.id);
    }
    expect(seen.size).toBe(RESEARCHERS.length);
    expect(spots.size).toBeGreaterThan(3);
  });

  it('raises Legendary odds in the ponds only', () => {
    for (const z of Object.values(ZONES)) expect(z.tiers[4]).toBe(z.fresh ? 0.9 : 0.6);
  });

  it('refuses a photo the server did not land', async () => {
    const c = await signedIn();
    const stash = await send(c, [{ t: 'stash', it: { k: 'photo', id: 'tancho', kg: 5 } }]);
    expect(stash.data.results[0]).toMatchObject({ ok: false, err: 'bad_item' });
    expect(await bag(c)).toEqual([]);
  });
});
