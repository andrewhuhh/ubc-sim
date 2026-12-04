import { describe, it, expect, vi, afterEach } from 'vitest';
import { env } from 'cloudflare:test';
import { client } from './helpers.js';
import { apply, fresh } from '../../src/economy/actions.js';
import { FARE } from '../../src/economy/prices.js';
import { CATALOG, SLOTS } from '../../src/player/cosmeticdata.js';
import { gearOf, pieceStats, earnPct, incomePct, tuneBite, fareOf } from '../../src/economy/gear.js';
import { INCOME_CAP, STAT_FREE } from '../../src/player/statdata.js';
import { seeded } from '../../src/activities/fishing/fishloot.js';
import { ZONES as ZONES_SAMPLE } from '../../src/activities/fishing/fishzones.js';

const signedIn = async () => {
  const c = client();
  c.id = (await c.call('POST', '/api/session')).data.account.id;
  return c;
};
let seq = 0;
const send = (c, acts, cid = 'gear') => c.call('POST', '/api/econ', { body: { cid, acts: acts.map((a) => ({ n: ++seq, ...a })) } });

/** An instance id (closet.js ID_RE) from a number. */
const uid = (i) => ('g' + i.toString(36)).padStart(8, '0');
/** The pristine copy of piece `id` whose roll gives stat `k` the most, among the first `n` instance ids, as a fit entry. */
function best(id, k, n = 3000) {
  let top = null;
  for (let i = 0; i < n; i++) {
    const v = pieceStats({ id, u: uid(i), s: 1, w: 0 }).find(([s]) => s === k)?.[1] || 0;
    if (!top || v > top.v) top = { v, e: [id, null, 0, 1, uid(i)] };
  }
  return top.e;
}
/** A copy of `id` that rolls none of `ks`. */
function without(id, ks) {
  for (let i = 0; ; i++) if (!pieceStats({ id, u: uid(i), s: 1, w: 0 }).some(([s]) => ks.includes(s))) return [id, null, 0, 1, uid(i)];
}

/** Puts the fit's pieces in a new account's closet and wears them through PUT /api/profile, the way the game does. */
async function wearing(fit) {
  const c = await signedIn();
  await send(c, [{ t: 'earn', src: 'cairn', c: 1 }]);
  const row = await env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(c.id).first();
  const data = JSON.parse(row.data);
  const pieces = Object.values(fit).map(([id, , w, s, u]) => ({ u, id, w, s, at: 1 }));
  data.sections.closet = { v: 1, keys: { closet: { v: 2, pieces } } };
  await env.DB.prepare('UPDATE saves SET data = ? WHERE account_id = ?').bind(JSON.stringify(data), c.id).run();
  const r = await c.call('PUT', '/api/profile', { body: { look: { fit } } });
  expect(r.data.account.look.fit).toEqual(fit);
  return c;
}

const OUTFIT = 'thunderbird.l.mascot';
const EYES = CATALOG.find((p) => p.slot === 'eyes' && p.band === 0).id;
const TOP = CATALOG.find((p) => p.box === 'thunderbird' && p.slot === 'top' && p.band === 0).id;

afterEach(() => vi.useRealTimers());

describe('clothing stats', () => {
  it('rolls the same stats for the same piece every time, better at lower wear, so owned pieces need no migration', () => {
    const id = CATALOG.find((p) => p.band === 3).id;
    expect(pieceStats({ id, u: 'abc1234', s: 3, w: 0.2 })).toEqual(pieceStats({ id, u: 'abc1234', s: 3, w: 0.2 }));
    const clean = pieceStats({ id, u: 'abc1234', s: 3, w: 0 }), scarred = pieceStats({ id, u: 'abc1234', s: 3, w: 1 });
    expect(clean.map(([k]) => k)).toEqual(scarred.map(([k]) => k));
    clean.forEach(([, v], i) => expect(v).toBeGreaterThan(scarred[i][1]));
    expect(pieceStats({ id: CATALOG.find((p) => p.band === 0).id, u: 'abc1234', s: 3, w: 0 })).toHaveLength(1);
    expect(pieceStats({ id: OUTFIT, u: 'abc1234', s: 3, w: 0 })).toHaveLength(6);
  });

  it('applies worn stats on the server: a payout gets the fit\'s bonus, and a client cannot claim one', async () => {
    const fit = { top: best(TOP, 'gamePay') };
    const pct = gearOf(fit).stats.gamePay;
    expect(pct).toBeGreaterThan(0);
    const c = await wearing(fit);
    const r = await send(c, [{ t: 'earn', src: 'bluechip', c: 1000 }]);
    expect(r.data.results[0]).toMatchObject({ ok: true, c: 1000 + Math.floor(10 * pct) });
    const bare = await signedIn();
    const forged = await send(bare, [{ t: 'earn', src: 'bluechip', c: 1000, gear: { stats: { gamePay: 20 } } }]);
    expect(forged.data.results[0]).toMatchObject({ ok: true, c: 1000 });
  });

  it('switches a legendary outfit and its bonuses off while any other piece is worn with it', async () => {
    const outfit = best(OUTFIT, 'gamePay');
    const alone = gearOf({ outfit });
    expect(alone.sets).toEqual([{ theme: 'thunderbird', n: 4, two: true, four: true, sig: true }]);
    expect(alone.mods.fare).toBe(20);
    const c = await wearing({ outfit });
    const on = await send(c, [{ t: 'earn', src: 'bluechip', c: 1000 }, { t: 'fare' }]);
    expect(on.data.results[0].c).toBe(1000 + Math.floor(10 * incomePct(alone, 'gamePay')));
    expect(on.data.results[1]).toMatchObject({ ok: true, c: Math.round(FARE.cents * 0.8) });

    const mixed = { outfit, eyes: without(EYES, ['gamePay']) }, g = gearOf(mixed);
    expect(g.off).toBe(true);
    expect(g.sets).toEqual([]);
    expect(g.mods).toEqual({});
    const d = await wearing(mixed);
    const off = await send(d, [{ t: 'earn', src: 'bluechip', c: 1000 }]);
    expect(off.data.results[0].c).toBe(1000);
  });

  it('leaves timed runs and paintball stat-free', async () => {
    for (const src of STAT_FREE) expect(earnPct({ stats: { gamePay: 15 } }, src)).toBe(0);
    const c = await wearing({ outfit: best(OUTFIT, 'gamePay') });
    const r = await send(c, [{ t: 'earn', src: 'stormwall', c: 1800 }, { t: 'earn', src: 'trail6', c: 2000 }]);
    expect(r.data.results.map((x) => x.c)).toEqual([1800, 2000]);
  });

  it('holds the income bonus to the cap: a full Kitchen set selling fresh produce to the chef gets exactly +20%', async () => {
    const fit = {};
    for (const slot of SLOTS) {
      const p = CATALOG.filter((x) => x.box === 'kitchen' && x.slot === slot).sort((a, b) => b.band - a.band)[0];
      if (p) fit[slot] = best(p.id, 'cropSell');
    }
    const g = gearOf(fit);
    expect(g.sets[0]).toMatchObject({ theme: 'kitchen', four: true });
    expect(g.stats.cropSell + g.mods.fresh[0]).toBeGreaterThan(INCOME_CAP);
    expect(incomePct({ stats: { gamePay: 90 } }, 'gamePay')).toBe(INCOME_CAP);
    const c = await wearing(fit);
    const noon = Date.UTC(2026, 0, 12, 20);
    vi.useFakeTimers({ toFake: ['Date'], now: noon });
    await send(c, [{ t: 'stash', it: { k: 'produce', id: 'garlic' }, u: 5 }]);
    const sold = await send(c, [{ t: 'sell', shop: 'chef', us: [5] }]);
    const plain = fresh();
    apply(plain, { t: 'stash', it: { k: 'produce', id: 'garlic' }, u: 5 }, { now: noon });
    const base = apply(plain, { t: 'sell', shop: 'chef', us: [5] }, { now: noon }).c;
    expect(sold.data.results[0]).toMatchObject({ ok: true, c: Math.round(base * (1 + INCOME_CAP / 100)) });
  });

  it('times bites and the hook window from the fit, and takes the set fare discount off every fare, held to the cap', () => {
    const b = { k: 'steady', at: 10000, nib: [2000, 5000], win: 900 };
    expect(tuneBite(b, { stats: { biteWait: 20, hookWindow: 50 } })).toEqual({ k: 'steady', at: 8000, nib: [1600, 4000], win: 950 });
    const cast = (gear) => apply(fresh(), { t: 'cast', zone: Object.keys(ZONES_SAMPLE)[0], perfect: true }, { now: 1, rand: seeded(7), gear }).line.b;
    const plainB = cast(null), tuned = cast({ stats: { biteWait: 25 }, mods: {} });
    expect(tuned.at).toBe(Math.round(plainB.at * 0.75));
    const s = fresh();
    s.wallet.cents = 1000;
    const gear = { stats: {}, mods: { fare: 10 } };
    expect(apply(s, { t: 'fare' }, { now: 0, gear })).toMatchObject({ ok: true, c: Math.round(FARE.cents * 0.9), until: FARE.pass });
    expect(apply(s, { t: 'fare' }, { now: FARE.pass - 1, gear })).toMatchObject({ c: 0, free: true });
    expect(apply(s, { t: 'fare' }, { now: FARE.pass, gear: null }).c).toBe(FARE.cents);
    expect(fareOf({ mods: { fare: 90 } }, 250)).toBe(Math.round(250 * (1 - INCOME_CAP / 100)));
    expect(fareOf(null, 250)).toBe(250);
  });
});
