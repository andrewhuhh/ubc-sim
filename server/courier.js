// Courier: the server rolls each account's board every RULES.window, holds the one job it takes, accepts the pickup
// and the dropoff only where its own region places the player, and pays once per job through grantOnce()
// (PAYOUTS.courier) by prices.js COURIER, with the day's caps counted across every account on the player's devices.
import { TIERS, RULES, PAIRS, distOf, parOf, handOf, medalsOf } from '../src/activities/courier/courierdata.js';
import { COURIER, COURIER_FARES, COURIER_SPEED, courierPay, courierFare } from '../src/economy/prices.js';
import { BIKE, BOOST } from '../src/player/movedata.js';
import { TOP_SPEED } from '../src/world/vehicledata.js';
import { HOME_ROOM, cleanRoom, regionName } from '../src/net/protocol.js';
import { atStop } from '../src/world/stopdata.js';
import { HttpError, json, readJson } from './http.js';
import { requireSession } from './session.js';
import { grantOnce, payable } from './econ.js';
import { bump } from './stats.js';
import { activityAward } from './xp.js';
import { syncCredits } from './transcript.js';
import { creditedStanding } from './standing.js';
import { isBot } from './funnel.js';
import { logAnomaly } from './save.js';
import { presence } from './social.js';

const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Vancouver', year: 'numeric', month: '2-digit', day: '2-digit' });
const dayOf = (ms) => dayFmt.format(new Date(ms));
const JOB = /^(\d{1,12})\.(near|mid|far)\.(\d+)$/;
const OPEN = "state IN ('taken', 'picked')";
/** No straight-line leg can beat the fastest thing a player may legally move in (a car; a bike downhill; a launch). */
export const FASTEST = Math.max(TOP_SPEED, BIKE.sprint * BIKE.boost * BIKE.downhill, BOOST.zero);
/** Accounts on the same device in this window share the day's caps. */
const LINK_MS = 30 * 24 * 3600e3, LINK_MAX = 50;

/** A 32-bit seed from a string (FNV-1a), and a small seeded generator (mulberry32). */
function seeded(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** The board window a time falls in. */
export const windowOf = (now) => Math.floor(now / RULES.window);

/** The jobs an account's board offers in window `w`: per tier, TIERS[t].slots pairs picked by a seed of the account, window and tier. */
export function boardOf(accountId, w, taken = new Set()) {
  const out = [];
  for (const [tier, T] of Object.entries(TIERS)) {
    const rand = seeded(accountId + '|' + w + '|' + tier), pool = [...PAIRS[tier]];
    const deck = [], visible = new Set(), slots = Math.min(T.slots, pool.length);
    for (let i = 0; visible.size < slots; i++) {
      if (pool.length) deck.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]);
      const pair = deck[i % deck.length], id = w + '.' + tier + '.' + i, used = taken.has(id);
      if (!used) {
        if (visible.has(pair)) continue;
        visible.add(pair);
      }
      const [from, to] = pair;
      const dist = distOf(from, to);
      out.push({ id, tier, from, to, dist, pay: courierPay(tier, dist), par: parOf(tier, dist), ...(used ? { taken: true } : {}) });
    }
  }
  return out;
}

async function offers(env, accountId, w) {
  const { results } = await env.DB.prepare('SELECT job FROM deliveries WHERE account_id = ? AND job >= ? AND job < ?').bind(accountId, w + '.', w + '/').all();
  return boardOf(accountId, w, new Set(results.map((r) => r.job)));
}

const jobView = (r) => ({ id: r.job, tier: r.tier, from: r.from_id, to: r.to_id, dist: r.dist, pay: courierPay(r.tier, r.dist), par: parOf(r.tier, r.dist), state: r.state, took: r.took_at, picked: r.picked_at, ...(r.quote ? { quote: JSON.parse(r.quote) } : {}) });

/** Whether jobs are taken on a guaranteed quote (migration 0067). Off keeps the listed-pay rules; a quoted job keeps its quote either way. */
export const quotesOn = (env) => env.COURIER_QUOTES === '1';
/** Whether offer `b` is taken on a quote: while quotes are on, the tiers COURIER_FARES prices (Nearby); others keep listed pay. */
export const quotedTier = (env, b) => quotesOn(env) && !!COURIER_FARES[b.tier];
/**
 * The day's job limits for offer `b`: COURIER_FARES' for a quoted tier, COURIER's for the rest. Both count the same
 * jobs (every tier, across linked accounts), so a quoted tier can run past COURIER.max but a listed one never does.
 */
const limitsOf = (env, b) => (quotedTier(env, b) ? COURIER_FARES : COURIER);

/**
 * What the meter can fund for the account's next job: the courier bucket's whole cents after refill and the wallet's
 * room, less any finished job still unpaid, at most one payout. Only Courier draws this bucket and an account holds one
 * open job, so what is funded at take stays funded until its drop (the bucket only refills meanwhile).
 */
async function fundsOf(env, accountId, now) {
  const [p, owed] = await Promise.all([payable(env, accountId, 'courierq', now),
    env.DB.prepare("SELECT COALESCE(SUM(pay - COALESCE(paid, 0)), 0) AS c FROM deliveries WHERE account_id = ? AND state IN ('done', 'late') AND (paid IS NULL OR (quote IS NOT NULL AND paid < pay))").bind(accountId).first('c')]);
  return { funds: Math.max(0, Math.min(p.left - owed, p.room - owed, p.max)), perMin: p.perMin, owed };
}

/**
 * The guaranteed quote for job `b`: on time, Silver and Gold (speed pay on the on-time pay), late, and the most an
 * on-time tip can add, each from the route's fare (COURIER_FARES) after the day's share, capped at what the meter funds now. `full` is
 * the on-time amount before that cap and `wait` the ms until the meter funds it, when it doesn't yet.
 */
export function quoteOf(b, { funds, perMin }, done) {
  const on = Math.round(courierFare(b.tier, b.dist) * (done >= COURIER_FARES.full ? COURIER_FARES.after : 1));
  const gold = Math.min(funds, Math.round(on * (1 + COURIER_SPEED.gold)));
  const q = { on: Math.min(funds, on), silver: Math.min(funds, Math.round(on * (1 + COURIER_SPEED.silver))), gold, late: Math.min(funds, Math.round(on * COURIER.late)), tip: Math.max(0, Math.min(Math.floor(on * COURIER.tip), funds - gold)), ...medalsOf(b.par) };
  return on > funds ? { ...q, full: on, wait: Math.ceil(((on - funds) / perMin) * 60000) } : q;
}

/** The account's open job, expiring it first when it ran out of time (never picked up, or past RULES.late pars). */
async function openJob(env, accountId, now) {
  const r = await env.DB.prepare('SELECT * FROM deliveries WHERE account_id = ? AND ' + OPEN).bind(accountId).first();
  if (!r) return null;
  const over = r.state === 'taken' ? now > r.took_at + RULES.pickMs : now > r.picked_at + parOf(r.tier, r.dist) * RULES.late;
  if (!over) return r;
  await env.DB.prepare("UPDATE deliveries SET state = 'expired', done_at = ? WHERE account_id = ? AND job = ? AND " + OPEN).bind(now, accountId, r.job).run();
  return null;
}

/** The account and every account that shared one of its browser device ids in LINK_MS (never by IP). */
export async function linkedOf(env, accountId, now) {
  const { results } = await env.DB.prepare('SELECT DISTINCT b.account_id AS id FROM sessions a JOIN sessions b ON b.device = a.device WHERE a.account_id = ? AND a.device IS NOT NULL AND b.created_at > ? LIMIT ?')
    .bind(accountId, now - LINK_MS, LINK_MAX).all().catch(() => ({ results: [] }));
  return [...new Set([accountId, ...results.map((r) => r.id)])];
}

/**
 * The day so far: `n` jobs counted against the caps today across the linked accounts (finished, and open ones reserved;
 * with quotes on, a linked account's job past its time is expired first so it frees its slot and the full-pay share),
 * `done` finished ones (for the full-pay share), and when each of this account's rested tiers opens again.
 */
async function todayOf(env, accountId, now) {
  const ids = await linkedOf(env, accountId, now), marks = ids.map(() => '?').join(', ');
  if (quotesOn(env)) await Promise.all(ids.filter((id) => id !== accountId).map((id) => openJob(env, id, now)));
  const [day, mine] = await Promise.all([
    env.DB.prepare("SELECT SUM(state IN ('done', 'late', 'taken', 'picked')) AS n, SUM(state IN ('done', 'late')) AS done FROM deliveries WHERE day = ? AND account_id IN (" + marks + ')').bind(dayOf(now), ...ids).first(),
    env.DB.prepare("SELECT tier, MAX(done_at) AS at FROM deliveries WHERE account_id = ? AND state = 'dropped' AND done_at > ? GROUP BY tier").bind(accountId, now - RULES.coolMs).all(),
  ]);
  const cool = {};
  for (const r of mine.results) cool[r.tier] = r.at + RULES.coolMs;
  return { n: day?.n || 0, done: day?.done || 0, cool, ids };
}

/**
 * Where the server itself places the account: the one connection, in any room a player is in now (the Presence
 * object's list, residence rooms aside), that its region has a fresh position for. The request names no room. Throws
 * no_fix (none) or ambiguous (two or more connections with fresh positions, in one room or several: refused rather
 * than guessed).
 */
export async function locate(env, accountId, now) {
  const rooms = [...new Set(((await presence(env).where(accountId).catch(() => null))?.rooms || []).map(cleanRoom))].filter((r) => r && !r.startsWith(HOME_ROOM));
  const found = await Promise.all(rooms.map((room) => env.REGION.get(env.REGION.idFromName(regionName(room))).fixes(accountId).then((all) => all.map((f) => ({ room, ...f })), () => [])));
  const fresh = found.flat().filter((f) => isFresh(f, now));
  if (fresh.length > 1) throw new HttpError(409, 'ambiguous');
  if (!fresh.length) throw new HttpError(409, 'no_fix');
  return fresh[0];
}

const isFresh = (f, now) => f.at != null && now - f.at <= RULES.fixMs;
const connKey = (f) => f.tid + ':' + f.opened;

/**
 * Where the drop is placed: on the connection that picked the job up, in its room, while that connection is open
 * (another tab never counts, however fresh). Once it has closed, the one connection opened since the pickup takes
 * over. Throws no_fix, conn (the pickup's connection is gone and no single replacement opened after the pickup) or
 * room (the player is placed only in another room).
 */
async function locateDrop(env, accountId, job, now) {
  const all = await env.REGION.get(env.REGION.idFromName(regionName(job.room))).fixes(accountId).catch(() => []);
  const mine = all.find((f) => connKey(f) === job.conn);
  if (mine) {
    if (!isFresh(mine, now)) throw new HttpError(409, 'no_fix');
    return { ...mine, same: true };
  }
  const next = all.filter((f) => f.opened > job.picked_at && isFresh(f, now));
  if (next.length === 1) return { ...next[0], same: false };
  if (!all.some((f) => isFresh(f, now))) {
    const elsewhere = await locate(env, accountId, now).catch(() => null);
    if (elsewhere && elsewhere.room !== job.room) throw new HttpError(409, 'room');
  }
  throw new HttpError(409, next.length ? 'ambiguous' : all.length ? 'conn' : 'no_fix');
}

/** The quote terms a take must name, each in the player's favour when larger (later cutoffs give more time). */
const TERMS = ['on', 'silver', 'gold', 'late', 'tip', 'goldMs', 'silverMs'];
/** Whether the server's quote gives at least every term the player saw (`seen`); a missing or partial quote never does. */
export const covers = (quote, seen) => !!seen && typeof seen === 'object' && TERMS.every((k) => Number.isInteger(seen[k]) && quote[k] >= seen[k]);

/** Picks up the taken job where locate() places the player beside its sender; throws far, no_fix, ambiguous or none. */
async function pickUp(env, accountId, job, now) {
  const fix = await locate(env, accountId, now);
  if (!near(fix, job.from_id)) throw new HttpError(409, 'far');
  const res = await env.DB.prepare("UPDATE deliveries SET state = 'picked', picked_at = ?, room = ?, conn = ? WHERE account_id = ? AND job = ? AND state = 'taken'")
    .bind(now, fix.room, connKey(fix), accountId, job.job).run();
  if (!res.meta.changes) throw new HttpError(409, 'none');
  return { ...job, state: 'picked', picked_at: now };
}

/** Whether the connection rode the bus during the leg: an accepted announced travel from one stop to another since `from`. */
const rodeBus = (f, from) => f.hops.some((h) => h.at > from && atStop(h.fx, h.fz) && atStop(h.x, h.z) && Math.hypot(h.x - h.fx, h.z - h.fz) > 60);

/** Whether the fix stands at the stop's sender or recipient (courierdata.js `hand`), where the handoff happens. */
const near = (fix, id) => {
  const h = handOf(id);
  return Math.hypot(fix.x - h.x, fix.z - h.z) <= RULES.reach;
};
const levelBoard = (request) => new URL(request.url).searchParams.get('v') === '2';
const legacyYear = (level) => Math.min(4, Math.ceil(level / 2));

/**
 * Credits the pay of every finished job of the account still unpaid (save contention at its drop), and the rest of a
 * quoted job's pay that the wallet ceiling held back. Never pays twice.
 */
async function settle(env, accountId, now) {
  const { results } = await env.DB.prepare("SELECT job, pay, paid, quote FROM deliveries WHERE account_id = ? AND state IN ('done', 'late') AND (paid IS NULL OR (quote IS NOT NULL AND paid < pay))").bind(accountId).all();
  for (const r of results) {
    if (r.quote) {
      await creditQuoted(env, accountId, r, now);
      continue;
    }
    const paid = r.pay > 0 ? await grantOnce(env, accountId, 'courier', r.pay, 'courier:' + r.job, now) : 0;
    if (paid !== null) await env.DB.prepare('UPDATE deliveries SET paid = ? WHERE account_id = ? AND job = ?').bind(paid, accountId, r.job).run();
  }
}

/**
 * Credits what is left of a quoted job's pay, at most the wallet's room under WALLET_MAX, so the meter is never drawn
 * for cents the wallet can't take; the rest stays pending (paid < pay) for settle() to credit once there is room. Each
 * instalment is keyed by what was credited before it (grantOnce), commits in one batch with the delivery's `paid`
 * moving on from the value it was read at, and only while `paid` still holds that value, so a concurrent, replayed,
 * stalled or crashed claim credits each instalment once, even after its key has left the save. Returns what has been
 * credited in all (null: none yet).
 */
export async function creditQuoted(env, accountId, r, now) {
  const before = r.paid ?? 0, rest = r.pay - before;
  if (rest <= 0) {
    if (r.paid === null) await env.DB.prepare('UPDATE deliveries SET paid = 0 WHERE account_id = ? AND job = ? AND paid IS NULL').bind(accountId, r.job).run();
    return before;
  }
  const { room } = await payable(env, accountId, 'courierq', now);
  const ask = Math.min(rest, room);
  if (ask <= 0) return r.paid;
  const held = { sql: 'EXISTS (SELECT 1 FROM deliveries WHERE account_id = ? AND job = ? AND paid IS ?)', args: [accountId, r.job, r.paid] };
  const mark = (got) => env.DB.prepare('UPDATE deliveries SET paid = ? WHERE account_id = ? AND job = ? AND paid IS ? AND changes() = 1').bind(before + got, accountId, r.job, r.paid);
  await grantOnce(env, accountId, 'courierq', ask, 'courier:' + r.job + (before ? '@' + before : ''), now, { zero: false, guard: held, also: (got) => [mark(got)] });
  return env.DB.prepare('SELECT paid FROM deliveries WHERE account_id = ? AND job = ?').bind(accountId, r.job).first('paid');
}

/**
 * GET /api/courier: { board: [job + lock?, taken?], job: open job | null, today: jobs counted today, cool: { tier: ms }, next: ms, level }.
 * With quotes on, also `last` (the latest quoted drop: pay, paid = credited, pending = not yet credited) and `pending`
 * (all quoted and unpaid Courier pay still owed to the account) and `max` (the day's job limit, COURIER_FARES.max).
 */
export async function getCourier(request, env, now = Date.now()) {
  const { accountId } = await requireSession(env, request);
  await settle(env, accountId, now);
  const [{ level }, job, day] = await Promise.all([syncCredits(env, accountId, now), openJob(env, accountId, now), todayOf(env, accountId, now)]);
  const w = windowOf(now), board = await offers(env, accountId, w);
  const modern = levelBoard(request);
  const funds = quotesOn(env) ? await fundsOf(env, accountId, now) : null;
  const last = funds && (await env.DB.prepare("SELECT job, pay, paid FROM deliveries WHERE account_id = ? AND state IN ('done', 'late') AND quote IS NOT NULL ORDER BY done_at DESC LIMIT 1").bind(accountId).first());
  const rows = board.map((b) => ({ ...b, ...(TIERS[b.tier].level > level ? { lock: modern ? TIERS[b.tier].level : legacyYear(TIERS[b.tier].level) } : {}), ...(funds && !b.taken && COURIER_FARES[b.tier] ? { quote: quoteOf(b, funds, day.n) } : {}) }));
  return json({ board: rows, job: job ? jobView(job) : null, today: day.n, cool: day.cool, next: (w + 1) * RULES.window, ...(last ? { last: { job: last.job, pay: last.pay, paid: last.paid ?? 0, pending: last.pay - (last.paid ?? 0) } } : {}), ...(funds ? { pending: funds.owed, max: COURIER_FARES.max } : {}), ...(modern ? { level } : { year: legacyYear(level) }) }, 200, { 'Cache-Control': 'no-store' });
}

/**
 * POST /api/courier { action: take | pick | drop | cancel, id? }. take: a job on this window's board (or the last one's,
 * so a board open across the turn still works) in an open tier, with no job open (one per account, held by a unique
 * index), the tier not resting, and fewer than COURIER.max jobs today across the player's devices, open ones included
 * (counted in the insert itself, so two takes on linked accounts can't both pass).
 * pick: only where locate() places the player (never a room the request names). drop: on the pickup's connection
 * (locateDrop), or the one opened after it once it closed. Every leg takes at least its distance at FASTEST: a faster
 * drop is refused, as `early` (not logged; the client retries) when that same connection rode the bus on the leg (an
 * accepted announced travel from a stop to a stop), else as too_soon, logged once per job. A drop is marked done before it is paid, and paid once by key, so a payout lost to save contention is
 * paid on the next request. Answers { job } or, for a drop, { pay (owed: listed pay and tip), paid (credited, after
 * the meter and gear; null while pending), tip, late, job: null }; a quoted drop also answers `pending` (owed, not yet
 * credited because the wallet ceiling held it back) and `paid` as a number.
 */
export async function postCourier(request, env, now = Date.now()) {
  const { accountId } = await requireSession(env, request);
  if (isBot(request)) throw new HttpError(403, 'bot');
  const body = await readJson(request);
  await settle(env, accountId, now);
  const job = await openJob(env, accountId, now);
  switch (body?.action) {
    case 'take': {
      if (job && job.job === body.id && quotesOn(env)) {
        if (!body.collect || job.state !== 'taken') return json({ job: jobView(job) });
        const got = await pickUp(env, accountId, job, now).catch((e) => e);
        return json(got instanceof HttpError ? { job: jobView(job), collect: got.message } : { job: jobView(got) });
      }
      if (job) throw new HttpError(409, 'busy', { job: jobView(job) });
      const m = JOB.exec(String(body.id || ''));
      const w = m && +m[1];
      if (!m || (w !== windowOf(now) && w !== windowOf(now) - 1)) throw new HttpError(409, 'gone');
      const b = (await offers(env, accountId, w)).find((x) => !x.taken && x.id === body.id);
      if (!b) throw new HttpError(409, 'gone');
      const [{ level }, day] = await Promise.all([creditedStanding(env, accountId), todayOf(env, accountId, now)]);
      const gate = TIERS[b.tier].level;
      if (gate > level) throw new HttpError(403, 'locked', levelBoard(request) ? { level: gate } : { year: legacyYear(gate) });
      if (day.cool[b.tier]) throw new HttpError(409, 'cooldown', { until: day.cool[b.tier] });
      const lim = limitsOf(env, b);
      if (day.n >= lim.max) throw new HttpError(409, 'cap');
      const quote = quotedTier(env, b) ? quoteOf(b, await fundsOf(env, accountId, now), day.n) : null;
      if (quote && !covers(quote, body.quote)) throw new HttpError(409, 'requote', { quote });
      const marks = day.ids.map(() => '?').join(', ');
      let res;
      try {
        res = await env.DB.prepare("INSERT INTO deliveries (account_id, job, tier, from_id, to_id, dist, took_at, state, day, quote) SELECT ?, ?, ?, ?, ?, ?, ?, 'taken', ?, ? WHERE (SELECT COUNT(*) FROM deliveries WHERE day = ? AND state IN ('done', 'late', 'taken', 'picked') AND account_id IN (" + marks + ')) < ?')
          .bind(accountId, b.id, b.tier, b.from, b.to, b.dist, now, dayOf(now), quote && JSON.stringify(quote), dayOf(now), ...day.ids, quote && day.n < lim.full ? lim.full : lim.max).run();
      } catch {
        const open = await openJob(env, accountId, now);
        throw new HttpError(409, open ? 'busy' : 'gone', open ? { job: jobView(open) } : {});
      }
      if (!res.meta.changes) {
        if (!quote || day.n >= lim.full) throw new HttpError(409, 'cap');
        const now2 = await todayOf(env, accountId, now);
        if (now2.n >= lim.max) throw new HttpError(409, 'cap');
        throw new HttpError(409, 'requote', { quote: quoteOf(b, await fundsOf(env, accountId, now), now2.n) });
      }
      const taken = { job: b.id, tier: b.tier, from_id: b.from, to_id: b.to, dist: b.dist, state: 'taken', took_at: now, picked_at: null, quote: quote && JSON.stringify(quote) };
      if (!body.collect) return json({ job: jobView(taken) });
      const got = await pickUp(env, accountId, taken, now).catch((e) => e);
      return json(got instanceof HttpError ? { job: jobView(taken), collect: got.message } : { job: jobView(got) });
    }
    case 'pick': {
      if (job?.state !== 'taken') throw new HttpError(409, 'none');
      return json({ job: jobView(await pickUp(env, accountId, job, now)) });
    }
    case 'drop': {
      if (job?.state !== 'picked') throw new HttpError(409, 'none');
      const fix = await locateDrop(env, accountId, job, now);
      if (!near(fix, job.to_id)) throw new HttpError(409, 'far');
      const leg = now - job.picked_at;
      if (leg < (job.dist / FASTEST) * 1000) {
        if (fix.same && rodeBus(fix, job.picked_at)) throw new HttpError(409, 'early', { at: job.picked_at + Math.ceil((job.dist / FASTEST) * 1000) });
        const first = await env.DB.prepare('UPDATE deliveries SET flagged = 1 WHERE account_id = ? AND job = ? AND flagged = 0').bind(accountId, job.job).run();
        if (first.meta.changes) await logAnomaly(env, accountId, { kind: 'courier', detail: { job: job.job, dist: job.dist, ms: leg } }, now);
        throw new HttpError(409, 'too_soon');
      }
      const late = leg > parOf(job.tier, job.dist), roll = crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
      const q = job.quote && JSON.parse(job.quote);
      let pay, tip, medal = null;
      if (q) {
        medal = late ? null : leg <= q.goldMs ? 'gold' : leg <= q.silverMs ? 'silver' : 'bronze';
        tip = late ? 0 : Math.floor(roll * (q.tip + 1));
        pay = (late ? q.late : medal === 'gold' ? q.gold : medal === 'silver' ? q.silver : q.on) + tip;
      } else {
        const day = await todayOf(env, accountId, now);
        const listed = courierPay(job.tier, job.dist);
        tip = late ? 0 : Math.floor(listed * COURIER.tip * roll);
        pay = Math.round(((late ? listed * COURIER.late : listed) + tip) * (day.done >= COURIER.full ? COURIER.after : 1));
      }
      const [done] = await env.DB.batch([env.DB.prepare('UPDATE deliveries SET state = ?, done_at = ?, pay = ?, conn = ? WHERE account_id = ? AND job = ? AND state = ?')
        .bind(late ? 'late' : 'done', now, pay, connKey(fix), accountId, job.job, 'picked'), activityAward(env, accountId, 'courier', [job.job], now)]);
      if (!done.meta.changes) throw new HttpError(409, 'none');
      await bump(env, accountId, { del: 1, ['del:' + job.tier]: 1, 'del:ontime': late ? 0 : 1 });
      if (q) {
        const paid = await creditQuoted(env, accountId, { job: job.job, pay, paid: null }, now);
        return json({ pay, paid: paid ?? 0, pending: pay - (paid ?? 0), tip, late, medal, leg, job: null });
      }
      const paid = pay > 0 ? await grantOnce(env, accountId, 'courier', pay, 'courier:' + job.job, now) : 0;
      if (paid !== null) await env.DB.prepare('UPDATE deliveries SET paid = ? WHERE account_id = ? AND job = ?').bind(paid, accountId, job.job).run();
      return json({ pay, paid, tip, late, job: null });
    }
    case 'cancel': {
      if (!job) throw new HttpError(409, 'none');
      await env.DB.prepare("UPDATE deliveries SET state = 'dropped', done_at = ? WHERE account_id = ? AND job = ? AND " + OPEN).bind(now, accountId, job.job).run();
      return json({ job: null, until: now + RULES.coolMs });
    }
    default:
      throw new HttpError(400, 'bad_action');
  }
}
