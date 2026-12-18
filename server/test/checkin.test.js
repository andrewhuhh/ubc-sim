import { env } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import { client } from './helpers.js';
import { SESSION_COOKIE, CHECKIN as API } from '../../src/net/protocol.js';
import { CHECKIN, bagCap } from '../../src/economy/prices.js';
import { BOX } from '../../src/player/cosmeticdata.js';
import { getCheckin, postCheckin } from '../checkin.js';
import { stored, economyOf, putEconomy, writeSave } from '../save.js';
import { VISITS, addDays, dayOf, startOf, weekOf, reachable, nextDay, nextWeek } from '../../src/economy/checkin.js';

const HOUR = 3600e3;
/** Noon in Vancouver on a date. */
const noon = (day) => startOf(day) + 12 * HOUR;

/** A guest with `xp` activity XP and, when `back`, a revealed Progress (accounts.returned_at): shown level 1 by default. */
async function player({ xp = 12, back = true } = {}) {
  const c = client();
  c.id = (await c.call('POST', '/api/session')).data.account.id;
  if (xp) await env.DB.prepare("INSERT INTO activity_xp (account_id, source, receipt, day, xp) VALUES (?, 'courier', ?, '2026-12-08', ?)").bind(c.id, crypto.randomUUID(), xp).run();
  if (back) await env.DB.prepare('UPDATE accounts SET returned_at = 1 WHERE id = ?').bind(c.id).run();
  return c;
}
/** What a Region does when it sees the account in play (server/standing.js markPlay). */
const inPlay = (c, at) => env.DB.prepare('UPDATE accounts SET played_at = ? WHERE id = ?').bind(at, c.id).run();

async function call(c, fn, now, more = {}) {
  const req = new Request('https://ubcsim.test/api' + API.path, { method: fn === postCheckin ? 'POST' : 'GET', headers: { Cookie: SESSION_COOKIE + '=' + c.jar.token } });
  try {
    const res = await fn(req, { ...env, ...more }, now);
    return { status: res.status, data: await res.json() };
  } catch (e) {
    if (!e.status) throw e;
    return { status: e.status, data: { error: e.message, ...(e.extra || {}) } };
  }
}
/** Plays at `now` and checks in. */
const visit = async (c, now) => {
  await inPlay(c, now);
  return call(c, postCheckin, now);
};
const econ = async (c) => {
  const row = await env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(c.id).first();
  return row ? economyOf(stored(row)) : null;
};
const rows = async (c) => (await env.DB.prepare('SELECT day, week, visit FROM checkins WHERE account_id = ? ORDER BY day').bind(c.id).all()).results;
const boxesOf = (s) => (s?.backpack.items || []).filter((x) => x.k === 'box');
const tiers = (ids) => (ids || []).map((id) => BOX[id].tier);

describe('the check-in calendar', () => {
  it('starts every Vancouver day where the date turns, across the clock changes', () => {
    for (let day = '2025-01-01'; day < '2028-01-01'; day = addDays(day, 1)) {
      expect(dayOf(startOf(day)), day).toBe(day);
      expect(dayOf(startOf(day) - 1), day).toBe(addDays(day, -1));
    }
    expect((startOf('2026-03-09') - startOf('2026-03-08')) / HOUR).toBe(23);
    expect((startOf('2025-11-03') - startOf('2025-11-02')) / HOUR).toBe(25);
  });

  it('runs weeks Sunday to Saturday', () => {
    expect(weekOf('2026-12-13')).toBe('2026-12-13');
    expect(weekOf('2026-12-19')).toBe('2026-12-13');
    expect(weekOf('2026-12-20')).toBe('2026-12-20');
    expect(weekOf('2026-03-08')).toBe('2026-03-08');
    expect(nextWeek(noon('2026-12-18'))).toBe(startOf('2026-12-20'));
    expect(nextDay(noon('2026-12-19'))).toBe(startOf('2026-12-20'));
  });

  it('forfeits the seventh visit for one missed day and the sixth for a second', () => {
    expect(reachable(0, '2026-12-13', false)).toBe(7);
    expect(reachable(0, '2026-12-14', false)).toBe(6);
    expect(reachable(1, '2026-12-16', false)).toBe(5);
    expect(reachable(3, '2026-12-16', true)).toBe(6);
    expect(reachable(0, '2026-12-16', false)).toBe(4);
  });

  it('pays the fifth visit the most, and only the fifth', () => {
    const worth = (r) => (r.c || 0) + (r.box ? BOX['tidewater' + { cloth: '-cloth', style: '', reserve: '-reserve' }[r.box]].price : 0);
    const w = CHECKIN.map(worth), best = Math.max(...w);
    expect(CHECKIN).toHaveLength(VISITS);
    expect(w.indexOf(best)).toBe(4);
    expect(w.filter((x) => x === best)).toHaveLength(1);
  });
});

describe('POST /api/checkin', () => {
  it('pays a full week in order, one visit a day, with the schedule\'s rewards', async () => {
    const c = await player();
    const week = '2026-03-01';
    for (let i = 0; i < 7; i++) {
      const r = await visit(c, noon(addDays(week, i)));
      expect(r.status, JSON.stringify(r.data)).toBe(200);
      expect(r.data.got.visit).toBe(i + 1);
      expect(r.data.got.reward.c ?? 0).toBe(CHECKIN[i].c ?? 0);
      expect(tiers(r.data.got.reward.boxes)).toEqual(CHECKIN[i].box ? [CHECKIN[i].box] : []);
      expect(r.data).toMatchObject({ taken: i + 1, today: true, reachable: 7 });
    }
    const s = await econ(c);
    expect(s.wallet.cents).toBe(CHECKIN.reduce((t, r) => t + (r.c || 0), 0));
    expect(tiers(boxesOf(s).map((x) => x.id))).toEqual(CHECKIN.filter((r) => r.box).map((r) => r.box));
  });

  it('answers a retry, a second tab and a burst with the one visit, paid once', async () => {
    const c = await player();
    const now = noon('2026-03-04');
    await inPlay(c, now);
    const all = await Promise.all(Array.from({ length: 6 }, () => call(c, postCheckin, now)));
    for (const r of all) expect(r.status, JSON.stringify(r.data)).toBe(200);
    expect(new Set(all.map((r) => r.data.got.visit))).toEqual(new Set([1]));
    expect(all.filter((r) => !r.data.got.again)).toHaveLength(1);
    const later = await call(c, postCheckin, now + 3 * HOUR);
    expect(later.data.got).toMatchObject({ visit: 1, again: true, reward: { c: CHECKIN[0].c } });
    expect((await econ(c)).wallet.cents).toBe(CHECKIN[0].c);
    expect(await rows(c)).toHaveLength(1);
  });

  it('advances one visit per play day past skipped days, and a player who misses two still reaches the fifth', async () => {
    const c = await player();
    const week = '2026-02-22';
    const got = [];
    for (const i of [0, 2, 3, 5, 6]) got.push((await visit(c, noon(addDays(week, i)))).data);
    expect(got.map((r) => r.got.visit)).toEqual([1, 2, 3, 4, 5]);
    expect(got.map((r) => r.reachable)).toEqual([7, 6, 6, 5, 5]);
    expect(tiers(got[4].got.reward.boxes)).toEqual(['reserve']);
  });

  it('starts a late player on visit one with only the days left reachable', async () => {
    const c = await player();
    const r = await visit(c, noon('2026-02-18'));
    expect(r.data).toMatchObject({ got: { visit: 1 }, taken: 1, reachable: 4 });
    expect((await call(c, getCheckin, noon('2026-02-19'))).data).toMatchObject({ taken: 1, today: false, reachable: 4 });
  });

  it('resets on Sunday at Vancouver midnight, not before', async () => {
    const c = await player();
    for (const i of [0, 1, 2, 3, 4, 5]) await visit(c, noon(addDays('2026-02-08', i)));
    const sat = await visit(c, startOf('2026-02-15') - 1);
    expect(sat.data.got.visit).toBe(7);
    const sun = await visit(c, startOf('2026-02-15'));
    expect(sun.data).toMatchObject({ got: { visit: 1 }, taken: 1, reachable: 7 });
    expect((await rows(c)).map((r) => r.week).slice(-2)).toEqual(['2026-02-08', '2026-02-15']);
  });

  it('counts a 23-hour and a 25-hour day once each, and turns the week on the spring-forward Sunday', async () => {
    const c = await player();
    const sat = await visit(c, startOf('2026-03-08') - 30 * 60e3);
    const sun = await visit(c, startOf('2026-03-08') + 30 * 60e3);
    const sunLate = await visit(c, startOf('2026-03-09') - 30 * 60e3);
    expect(sat.data.got.visit).toBe(1);
    expect(sun.data.got.visit).toBe(1);
    expect(sunLate.data.got).toMatchObject({ visit: 1, again: true });
    const d = await player();
    expect((await visit(d, startOf('2025-11-02') + 30 * 60e3)).data.got.visit).toBe(1);
    expect((await visit(d, startOf('2025-11-03') - 30 * 60e3)).data.got).toMatchObject({ visit: 1, again: true });
    expect((await visit(d, startOf('2025-11-03') + 60e3)).data.got.visit).toBe(2);
  });

  it('refuses a level 0 account with no credit or backfill, and credits today once when it reaches level 1', async () => {
    for (const opts of [{ xp: 0, back: true }, { xp: 12, back: false }]) {
      const c = await player(opts);
      const now = noon('2026-03-11');
      const r = await visit(c, now);
      expect(r.status).toBe(403);
      expect(r.data).toMatchObject({ error: 'level', level: false, taken: 0 });
      expect(await rows(c)).toHaveLength(0);
      if (!opts.xp) await env.DB.prepare("INSERT INTO activity_xp (account_id, source, receipt, day, xp) VALUES (?, 'fish', ?, '2026-03-11', 4)").bind(c.id, crypto.randomUUID()).run();
      else await env.DB.prepare('UPDATE accounts SET returned_at = ? WHERE id = ?').bind(now, c.id).run();
      const up = await Promise.all([call(c, postCheckin, now + 60e3), call(c, postCheckin, now + 60e3)]);
      expect(up.map((x) => x.data.got.visit)).toEqual([1, 1]);
      expect(up.filter((x) => !x.data.got.again)).toHaveLength(1);
      expect((await econ(c)).wallet.cents).toBe(CHECKIN[0].c);
      expect(await rows(c)).toHaveLength(1);
    }
  });

  it('refuses an account no Region has seen in play lately', async () => {
    const c = await player();
    const now = noon('2026-03-12');
    expect((await call(c, postCheckin, now)).data.error).toBe('play');
    await inPlay(c, now - API.play - 1);
    expect((await call(c, postCheckin, now)).data.error).toBe('play');
    expect(await rows(c)).toHaveLength(0);
  });

  it('pays one account per device a day, and keeps the other on its next earned visit without naming the first', async () => {
    const a = await player(), b = await player();
    const dev = 'dev-' + crypto.randomUUID();
    await env.DB.prepare('UPDATE sessions SET device = ? WHERE account_id IN (?, ?)').bind(dev, a.id, b.id).run();
    const day = '2026-03-15';
    expect((await visit(a, noon(day))).data.got.visit).toBe(1);
    const r = await visit(b, noon(day) + HOUR);
    expect(r.status).toBe(409);
    expect(r.data).toEqual({ error: 'device', level: true, taken: 0, today: false, reachable: 7, visits: VISITS, day: nextDay(noon(day)), week: nextWeek(noon(day)) });
    expect(await rows(b)).toHaveLength(0);
    expect(await econ(b)).toBeNull();
    expect((await visit(b, noon(addDays(day, 1)))).data.got.visit).toBe(1);
    expect((await visit(a, noon(addDays(day, 1)) + HOUR)).data.error).toBe('device');
    expect((await visit(a, noon(addDays(day, 2)))).data.got.visit).toBe(2);
  });

  it('pays only one of two accounts on a device that check in at the same moment', async () => {
    const a = await player(), b = await player();
    const dev = 'dev-' + crypto.randomUUID();
    await env.DB.prepare('UPDATE sessions SET device = ? WHERE account_id IN (?, ?)').bind(dev, a.id, b.id).run();
    const now = noon('2026-03-18');
    await Promise.all([inPlay(a, now), inPlay(b, now)]);
    const r = await Promise.all([call(a, postCheckin, now), call(b, postCheckin, now), call(a, postCheckin, now), call(b, postCheckin, now)]);
    const paid = [...(await rows(a)), ...(await rows(b))];
    expect(paid).toHaveLength(1);
    expect(r.filter((x) => x.status === 200 && !x.data.got.again)).toHaveLength(1);
    expect(r.filter((x) => x.status !== 200).every((x) => x.data.error === 'device')).toBe(true);
  });

  it('holds a box visit for a full backpack and pays the same visit once there is room', async () => {
    const c = await player();
    const week = '2026-03-22';
    await visit(c, noon(week));
    const fill = async (n) => {
      const row = await env.DB.prepare('SELECT version, data FROM saves WHERE account_id = ?').bind(c.id).first();
      const data = stored(row), s = economyOf(data), bag = s.backpack;
      while (bag.items.length < n) bag.items.push({ k: 'produce', id: 'kale', u: bag.next++, at: 1 });
      while (bag.items.length > n) bag.items.pop();
      putEconomy(data, s);
      expect(await writeSave(env, c.id, row.version, data, Date.now())).toBe(true);
    };
    await fill(bagCap({}));
    const full = await visit(c, noon(addDays(week, 1)));
    expect(full.status).toBe(409);
    expect(full.data).toMatchObject({ error: 'full', taken: 1, today: false });
    expect(await rows(c)).toHaveLength(1);
    await fill(bagCap({}) - 1);
    const paid = await visit(c, noon(addDays(week, 1)) + HOUR);
    expect(paid.data.got.visit).toBe(2);
    expect(tiers(paid.data.got.reward.boxes)).toEqual([CHECKIN[1].box]);
  });

  it('is closed while the switch is off', async () => {
    const c = await player();
    await inPlay(c, noon('2026-03-25'));
    expect((await call(c, postCheckin, noon('2026-03-25'), { CHECKIN_OPEN: '0' })).status).toBe(404);
    expect((await call(c, getCheckin, noon('2026-03-25'), { CHECKIN_OPEN: '0' })).status).toBe(404);
    expect(await rows(c)).toHaveLength(0);
  });

  it('serves GET and POST /api/checkin through the Worker for a signed-in guest', async () => {
    const c = await player();
    expect((await c.call('GET', '/api/checkin')).data).toMatchObject({ level: true, taken: 0, visits: VISITS });
    await inPlay(c, Date.now());
    const r = await c.call('POST', '/api/checkin');
    expect(r.status).toBe(200);
    expect(r.data.got.visit).toBe(1);
  });
});
