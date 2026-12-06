import { describe, it, expect } from 'vitest';
import { env } from 'cloudflare:test';
import { client } from './helpers.js';
import { apply, fresh, cleanState, keyLive } from '../../src/economy/actions.js';
import { HOME, price, sellable } from '../../src/economy/prices.js';
import { UNIT } from '../../src/activities/residences/homedata.js';
import { SHOPS } from '../../src/activities/shops/shopdata.js';

const WEEK = HOME.week;
const rich = () => {
  const s = fresh();
  s.wallet.cents = 1e8;
  return s;
};
const keys = (s) => s.backpack.items.filter((x) => x.k === 'key');
const garlic = (s) => {
  s.backpack.items.push({ k: 'produce', id: 'garlic', u: s.backpack.next++, at: 0 });
  return s.backpack.next - 1;
};

describe('residence key', () => {
  it('comes with a lease, carrying the unit and the lease start and end', () => {
    const s = rich();
    const r = apply(s, { t: 'lease', unit: 'totem', weeks: 2 }, { now: 1000 });
    expect(r).toMatchObject({ ok: true, since: 1000, until: 1000 + 2 * WEEK });
    expect(keys(s)).toEqual([{ k: 'key', id: 'totem', since: 1000, until: 1000 + 2 * WEEK, u: r.key.u, at: 1000 }]);
    expect(s.home.since).toBe(1000);
    expect([price(keys(s)[0]), sellable(keys(s)[0])]).toEqual([0, false]);
  });

  it('keeps its start on a renewal and moves its end; a new start after a lapse', () => {
    const s = rich();
    const u = apply(s, { t: 'lease', unit: 'totem', weeks: 1 }, { now: 1000 }).key.u;
    apply(s, { t: 'lease', unit: 'totem', weeks: 2 }, { now: 5000 });
    expect(keys(s)).toEqual([{ k: 'key', id: 'totem', since: 1000, until: 1000 + 3 * WEEK, u, at: 1000 }]);
    const later = 1000 + 3 * WEEK + 10;
    expect(keyLive(s.home, later)).toBe(false);
    expect(keys(s)[0].until).toBe(1000 + 3 * WEEK);
    apply(s, { t: 'lease', unit: 'totem', weeks: 1 }, { now: later });
    expect(keys(s)).toEqual([{ k: 'key', id: 'totem', since: later, until: later + WEEK, u, at: 1000 }]);
  });

  it('stays, expired, when the lease runs out, and is replaced on moving or gone on selling', () => {
    const s = rich();
    apply(s, { t: 'lease', unit: 'totem', weeks: 1 }, { now: 0 });
    expect(cleanState(s).backpack.items.filter((x) => x.k === 'key')).toHaveLength(1);
    const r = apply(s, { t: 'lease', unit: 'brock', weeks: 1 }, { now: 2 * WEEK });
    expect(keys(s)).toEqual([{ k: 'key', id: 'brock', since: 2 * WEEK, until: 3 * WEEK, u: r.key.u, at: 2 * WEEK }]);
    apply(s, { t: 'homebuy', unit: 'wesbrook' }, { now: 3 * WEEK });
    expect(keys(s)).toMatchObject([{ k: 'key', id: 'wesbrook', since: 3 * WEEK, own: 1 }]);
    expect('until' in keys(s)[0]).toBe(false);
    apply(s, { t: 'homesell' }, { now: 3 * WEEK + 1 });
    expect(keys(s)).toEqual([]);
  });

  it('goes in even with a full backpack', () => {
    const s = rich();
    s.backpack.items = Array.from({ length: 500 }, (_, i) => ({ k: 'produce', id: 'garlic', u: i + 1, at: 0 }));
    s.backpack.next = 501;
    expect(apply(s, { t: 'lease', unit: 'totem', weeks: 1 }, { now: 1 }).ok).toBe(true);
    expect(keys(s)).toHaveLength(1);
    expect(cleanState(s).backpack.items.filter((x) => x.k === 'key')).toHaveLength(1);
  });

  it("can't be sold, dropped, stowed, handed in or stashed", () => {
    const s = rich();
    const u = apply(s, { t: 'lease', unit: 'totem', weeks: 1 }, { now: 1 }).key.u, g = garlic(s);
    for (const { id: shop } of SHOPS) expect(apply(s, { t: 'sell', shop, us: [u] }, { now: 1 }).ok).toBe(false);
    expect(apply(s, { t: 'take', us: [u, g] }, { now: 1 }).items.map((x) => x.u)).toEqual([g]);
    expect(apply(s, { t: 'stow', us: [u] }, { now: 1 }).err).toBe('bad_item');
    expect(apply(s, { t: 'pack', us: [u] }, { now: 1 }).err).toBe('bad_item');
    expect(apply(s, { t: 'order', slot: 0, us: [u] }, { now: 1 }).ok).toBe(false);
    expect(apply(s, { t: 'stash', it: { k: 'key', id: 'brock' } }, { now: 1 }).err).toBe('bad_item');
    expect(keys(s).map((x) => x.u)).toEqual([u]);
  });

  it('backfills a key for a saved lease from its record, and drops forged or stray keys', () => {
    const until = 5 * WEEK;
    const s = cleanState({
      backpack: { next: 5, items: [{ k: 'key', id: 'brock', u: 2, until: 9e15 }, { k: 'produce', id: 'garlic', u: 3, at: 0 }] },
      home: { unit: 'totem', until, items: [{ k: 'key', id: 'totem', u: 9 }] },
    });
    expect(s.home.since).toBe(until - WEEK);
    expect(keys(s)).toEqual([{ k: 'key', id: 'totem', since: until - WEEK, until, u: expect.any(Number), at: 0 }]);
    expect(new Set(s.backpack.items.map((x) => x.u)).size).toBe(2);
    expect(s.home.items).toEqual([]);
    const again = cleanState(s);
    expect(keys(again)).toEqual(keys(s));
    expect(keys(cleanState({ home: { unit: 'wesbrook', own: true, items: [] } }))).toMatchObject([{ id: 'wesbrook', own: 1 }]);
    expect(keys(cleanState({ backpack: { items: [{ k: 'key', id: 'totem', u: 1 }] } }))).toEqual([]);
    expect(UNIT.totem).toBeTruthy();
  });

  it('is granted by the server on POST /api/econ, and backfilled into an old save', async () => {
    const c = client();
    const id = (await c.call('POST', '/api/session')).data.account.id;
    await c.call('POST', '/api/econ', { body: { cid: 'key1', acts: [{ n: 1, t: 'earn', src: 'bluechip', c: 6000 }] } });
    const data = JSON.parse(await env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(id).first('data'));
    data.sections.wallet.keys.wallet.cents = 1e6;
    await env.DB.prepare('UPDATE saves SET data = ? WHERE account_id = ?').bind(JSON.stringify(data), id).run();
    const r = await c.call('POST', '/api/econ', { body: { cid: 'key1', acts: [{ n: 2, t: 'lease', unit: 'brock', weeks: 1 }] } });
    expect(r.data.results[0]).toMatchObject({ ok: true });
    const save = (await c.call('GET', '/api/save')).data.data.sections;
    const key = save.backpack.keys.backpack.items.find((x) => x.k === 'key');
    expect(key).toMatchObject({ id: 'brock', since: save.home.keys.home.since, until: save.home.keys.home.until });
    const old = JSON.parse(await env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(id).first('data'));
    old.sections.backpack.keys.backpack.items = old.sections.backpack.keys.backpack.items.filter((x) => x.k !== 'key');
    delete old.sections.home.keys.home.since;
    await env.DB.prepare('UPDATE saves SET data = ? WHERE account_id = ?').bind(JSON.stringify(old), id).run();
    await c.call('POST', '/api/econ', { body: { cid: 'key1', acts: [{ n: 3, t: 'earn', src: 'bluechip', c: 100 }] } });
    const back = (await c.call('GET', '/api/save')).data.data.sections;
    expect(back.backpack.keys.backpack.items.filter((x) => x.k === 'key')).toMatchObject([{ id: 'brock', until: back.home.keys.home.until }]);
  });
});
