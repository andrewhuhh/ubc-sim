// Courier: the server rolls each account's board every RULES.window, holds the job it takes, accepts the pickup and the
// dropoff only where the region last placed the player, and pays through grant() (PAYOUTS.courier) by prices.js COURIER.
import { TIERS, RULES, PAIRS, STOPS, distOf, parOf } from '../src/activities/courier/courierdata.js';
import { COURIER, courierPay } from '../src/economy/prices.js';
import { HttpError, json, readJson } from './http.js';
import { requireSession } from './session.js';
import { whereIs } from './news.js';
import { grant } from './econ.js';
import { bump } from './stats.js';
import { syncCredits, creditedStanding } from './transcript.js';
import { isBot } from './funnel.js';
import { logAnomaly } from './save.js';

const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Vancouver', year: 'numeric', month: '2-digit', day: '2-digit' });
const dayOf = (ms) => dayFmt.format(new Date(ms));
const JOB = /^(\d{1,12})\.(near|mid|far)\.(\d)$/;
const OPEN = "state IN ('taken', 'picked')";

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
export function boardOf(accountId, w) {
  const out = [];
  for (const [tier, T] of Object.entries(TIERS)) {
    const rand = seeded(accountId + '|' + w + '|' + tier), pool = [...PAIRS[tier]];
    for (let i = 0; i < T.slots && pool.length; i++) {
      const [from, to] = pool.splice(Math.floor(rand() * pool.length), 1)[0];
      const dist = distOf(from, to);
      out.push({ id: w + '.' + tier + '.' + i, tier, from, to, dist, pay: courierPay(tier, dist), par: parOf(tier, dist) });
    }
  }
  return out;
}

const jobView = (r) => ({ id: r.job, tier: r.tier, from: r.from_id, to: r.to_id, dist: r.dist, pay: courierPay(r.tier, r.dist), par: parOf(r.tier, r.dist), state: r.state, took: r.took_at, picked: r.picked_at });

/** The account's open job, expiring it first when it ran out of time (never picked up, or past RULES.late pars). */
async function openJob(env, accountId, now) {
  const r = await env.DB.prepare('SELECT * FROM deliveries WHERE account_id = ? AND ' + OPEN + ' ORDER BY took_at DESC LIMIT 1').bind(accountId).first();
  if (!r) return null;
  const over = r.state === 'taken' ? now > r.took_at + RULES.pickMs : now > r.picked_at + parOf(r.tier, r.dist) * RULES.late;
  if (!over) return r;
  await env.DB.prepare("UPDATE deliveries SET state = 'expired', done_at = ? WHERE account_id = ? AND job = ? AND " + OPEN).bind(now, accountId, r.job).run();
  return null;
}

/** Jobs finished today (Vancouver), and when each tier's last dropped job lets it be taken again. */
async function todayOf(env, accountId, now) {
  const { results } = await env.DB.prepare("SELECT tier, state, done_at FROM deliveries WHERE account_id = ? AND (day = ? OR (state = 'dropped' AND done_at > ?))")
    .bind(accountId, dayOf(now), now - RULES.coolMs).all();
  const cool = {};
  let n = 0;
  for (const r of results) {
    if (r.state === 'done' || r.state === 'late') n++;
    if (r.state === 'dropped' && r.done_at + RULES.coolMs > now) cool[r.tier] = Math.max(cool[r.tier] || 0, r.done_at + RULES.coolMs);
  }
  return { n, cool };
}

/** Whether the region's fix for the account is fresh and within reach of stop `id`. */
async function at(env, room, accountId, id, now) {
  const fix = await whereIs(env, room, accountId);
  if (!fix || now - fix.at > RULES.fixMs) throw new HttpError(409, 'no_fix');
  const s = STOPS[id];
  if (Math.hypot(fix.x - s.at[0], fix.z - s.at[1]) > (s.r ?? RULES.reach)) throw new HttpError(409, 'far');
}

/** GET /api/courier: { board: [job + lock?, taken?], job: open job | null, today: jobs paid today, cool: { tier: ms }, next: ms, year }. */
export async function getCourier(request, env, now = Date.now()) {
  const { accountId } = await requireSession(env, request);
  const [{ year }, job, day] = await Promise.all([syncCredits(env, accountId, now), openJob(env, accountId, now), todayOf(env, accountId, now)]);
  const w = windowOf(now), board = boardOf(accountId, w);
  const { results } = await env.DB.prepare('SELECT job FROM deliveries WHERE account_id = ? AND job LIKE ?').bind(accountId, w + '.%').all();
  const taken = new Set(results.map((r) => r.job));
  const rows = board.map((b) => ({ ...b, ...(TIERS[b.tier].year > year ? { lock: TIERS[b.tier].year } : {}), ...(taken.has(b.id) ? { taken: true } : {}) }));
  return json({ board: rows, job: job ? jobView(job) : null, today: day.n, cool: day.cool, next: (w + 1) * RULES.window, year }, 200, { 'Cache-Control': 'no-store' });
}

/**
 * POST /api/courier { action: take | pick | drop | cancel, id?, room }. take: a job on this window's board (or the last
 * one's, so a board open across the turn still works) in an open tier, with no job open, the tier not resting and under
 * COURIER.max today. pick and drop: only where the region places the player. A drop faster than RULES.fastest allows is
 * refused and logged. Answers { job } or, for a drop, { paid, pay, tip, late, job: null }.
 */
export async function postCourier(request, env, now = Date.now()) {
  const { accountId } = await requireSession(env, request);
  if (isBot(request)) throw new HttpError(403, 'bot');
  const body = await readJson(request);
  const room = body?.room;
  const job = await openJob(env, accountId, now);
  switch (body?.action) {
    case 'take': {
      if (job) throw new HttpError(409, 'busy', { job: jobView(job) });
      const m = JOB.exec(String(body.id || ''));
      const w = m && +m[1];
      if (!m || (w !== windowOf(now) && w !== windowOf(now) - 1)) throw new HttpError(409, 'gone');
      const b = boardOf(accountId, w).find((x) => x.id === body.id);
      if (!b) throw new HttpError(409, 'gone');
      const [{ year }, day] = await Promise.all([creditedStanding(env, accountId), todayOf(env, accountId, now)]);
      if (TIERS[b.tier].year > year) throw new HttpError(403, 'locked', { year: TIERS[b.tier].year });
      if (day.cool[b.tier]) throw new HttpError(409, 'cooldown', { until: day.cool[b.tier] });
      if (day.n >= COURIER.max) throw new HttpError(409, 'cap');
      const res = await env.DB.prepare("INSERT OR IGNORE INTO deliveries (account_id, job, tier, from_id, to_id, dist, took_at, state, day) VALUES (?, ?, ?, ?, ?, ?, ?, 'taken', ?)")
        .bind(accountId, b.id, b.tier, b.from, b.to, b.dist, now, dayOf(now)).run();
      if (!res.meta.changes) throw new HttpError(409, 'gone');
      return json({ job: jobView({ job: b.id, tier: b.tier, from_id: b.from, to_id: b.to, dist: b.dist, state: 'taken', took_at: now, picked_at: null }) });
    }
    case 'pick': {
      if (job?.state !== 'taken') throw new HttpError(409, 'none');
      await at(env, room, accountId, job.from_id, now);
      await env.DB.prepare("UPDATE deliveries SET state = 'picked', picked_at = ? WHERE account_id = ? AND job = ? AND state = 'taken'").bind(now, accountId, job.job).run();
      return json({ job: jobView({ ...job, state: 'picked', picked_at: now }) });
    }
    case 'drop': {
      if (job?.state !== 'picked') throw new HttpError(409, 'none');
      await at(env, room, accountId, job.to_id, now);
      if (now - job.picked_at < (job.dist / RULES.fastest) * 1000) {
        await logAnomaly(env, accountId, { kind: 'courier', detail: { job: job.job, dist: job.dist, ms: now - job.picked_at } }, now);
        throw new HttpError(409, 'too_soon');
      }
      const late = now - job.picked_at > parOf(job.tier, job.dist);
      const day = await todayOf(env, accountId, now);
      const base = courierPay(job.tier, job.dist) * (late ? COURIER.late : 1);
      const tip = late ? 0 : Math.floor(courierPay(job.tier, job.dist) * COURIER.tip * (crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32));
      const pay = Math.round((base + tip) * (day.n >= COURIER.full ? COURIER.after : 1));
      const done = await env.DB.prepare('UPDATE deliveries SET state = ?, done_at = ? WHERE account_id = ? AND job = ? AND state = ?').bind(late ? 'late' : 'done', now, accountId, job.job, 'picked').run();
      if (!done.meta.changes) throw new HttpError(409, 'none');
      const paid = pay > 0 ? await grant(env, accountId, 'courier', pay, now) : 0;
      await env.DB.prepare('UPDATE deliveries SET pay = ? WHERE account_id = ? AND job = ?').bind(paid, accountId, job.job).run();
      await bump(env, accountId, { del: 1, ['del:' + job.tier]: 1, 'del:ontime': late ? 0 : 1 });
      return json({ paid, pay, tip, late, job: null });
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
