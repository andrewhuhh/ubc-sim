// The daily digest (migration 0032): new arrivals (suspected bots and handed-off in-app rows left out, ARRIVED in
// server/funnel.js) and their loaded rate by source, device and identity answer, day-1/7/30
// returns per sign-up day, players and returning players per day (active, marked by POST /api/session), concurrency
// (peak, median and the peak's hour, from the Region objects' per-minute samples in concurrency), the share of room
// visits with another player in sight, and friendships and parties formed. Days and hours run on UTC-8 (DAY_OFFSET in
// server/funnel.js). GET /api/admin/digest and tools/digest-report.mjs read it; the Worker's cron posts yesterday's to
// the Discord automations channel (AUTOMATIONS_WEBHOOK_URL, server/discord.js) once a day from DIGEST.postHour, unless DIGEST_DISCORD is '0' or 'off'.
import { json } from './http.js';
import { requireAdmin } from './staff.js';
import { GROUPS, ARRIVED, SUSPECT, DAY_OFFSET, digestDay } from './funnel.js';
import { escapeDiscord, hookFor, postDiscord } from './discord.js';
import { ALERTS } from './modconfig.js';

const DAY = 864e5, HOUR = 3600e3, MINUTE = 60e3;
/** postHour: the local hour the Discord post goes out from; tries: posts Discord may refuse per day; keep*: days of rows kept. */
export const DIGEST = { postHour: 8, tries: 5, keepConcurrency: 400, keepActive: 120, sendMs: 8000 };

const dayOfSql = 'CAST((created_at + ?3) / ?4 AS INTEGER)';
const label = (day) => new Date(day * DAY).toISOString().slice(0, 10);
const startOf = (day) => day * DAY - DAY_OFFSET;
const pct = (a, b) => (b ? Math.round((100 * a) / b) : null);

const arrivalsSql = (by) => `SELECT ${GROUPS[by]} k, count(*) n, sum(EXISTS (SELECT 1 FROM milestones m WHERE m.account_id = i.account_id AND m.key = 'loaded')) loaded
FROM inbound i WHERE i.created_at >= ?1 AND i.created_at < ?2 AND ${ARRIVED} GROUP BY k ORDER BY n DESC LIMIT 20`;

const cohortsSql = `WITH c AS (SELECT account_id, created_at, ${dayOfSql} d FROM inbound i WHERE created_at >= ?1 AND created_at < ?2 AND ${ARRIVED}),
r AS (SELECT account_id, max(day = 1) d1, max(day = 7) d7, max(day = 30) d30 FROM seen WHERE account_id IN (SELECT account_id FROM c) GROUP BY account_id)
SELECT c.d, count(*) n,
  sum(c.created_at <= ?5 - 2 * ?4) e1, sum(c.created_at <= ?5 - 2 * ?4 AND coalesce(r.d1, 0)) d1,
  sum(c.created_at <= ?5 - 8 * ?4) e7, sum(c.created_at <= ?5 - 8 * ?4 AND coalesce(r.d7, 0)) d7,
  sum(c.created_at <= ?5 - 31 * ?4) e30, sum(c.created_at <= ?5 - 31 * ?4 AND coalesce(r.d30, 0)) d30
FROM c LEFT JOIN r ON r.account_id = c.account_id GROUP BY c.d ORDER BY c.d`;

/** Per-minute players online summed over rooms, from concurrency rows; a minute a row lists twice keeps its larger count. */
function minutes(rows) {
  const sum = new Map();
  for (const r of rows) {
    const mine = new Map();
    for (const pair of String(r.mins || '').split(',')) {
      const [m, n] = pair.split(':').map(Number);
      if (Number.isInteger(m) && Number.isFinite(n)) mine.set(m, Math.max(mine.get(m) ?? 0, n));
    }
    for (const [m, n] of mine) {
      const at = r.hour + m * MINUTE;
      sum.set(at, (sum.get(at) ?? 0) + n);
    }
  }
  return sum;
}

/** Peak (with its local hour) and median players online over a day's minutes up to now; minutes no room sampled had nobody. */
function online(sum, day, now) {
  const from = startOf(day), to = Math.min(startOf(day + 1), now);
  const total = Math.max(0, Math.floor((to - from) / MINUTE));
  const vals = [];
  let peak = 0, peakAt = null;
  for (const [at, n] of sum) {
    if (at < from || at >= to) continue;
    vals.push(n);
    if (n > peak) [peak, peakAt] = [n, at];
  }
  if (!total) return { peak: 0, peakHour: null, median: 0 };
  vals.sort((a, b) => a - b);
  const zeros = Math.max(0, total - vals.length), mid = total >> 1;
  return { peak, peakHour: peakAt == null ? null : Math.floor(((peakAt + DAY_OFFSET) % DAY) / HOUR), median: mid < zeros ? 0 : vals[mid - zeros] };
}

/**
 * The digest for `days` digest days ending with day `end` (today by default, so far): one row per day, arrivals by
 * source, device and identity answer, sign-up day cohorts with returns (the last 31 days at least, so day-30 has one),
 * and rooms by peak.
 */
export async function digest(env, { days = 7, end = null, now = Date.now() } = {}) {
  end ??= digestDay(now);
  const first = end - days + 1, from = startOf(first), to = Math.min(startOf(end + 1), now), cohortFrom = startOf(Math.min(first, end - 31));
  const [source, device, who, cohorts, suspected, active, friends, conc] = await env.DB.batch([
    env.DB.prepare(arrivalsSql('source')).bind(from, to),
    env.DB.prepare(arrivalsSql('device')).bind(from, to),
    env.DB.prepare(arrivalsSql('who')).bind(from, to),
    env.DB.prepare(cohortsSql).bind(cohortFrom, to, DAY_OFFSET, DAY, now),
    env.DB.prepare(`SELECT coalesce(sum(${SUSPECT}), 0) n FROM inbound i WHERE i.created_at >= ?1 AND i.created_at < ?2`).bind(from, to),
    env.DB.prepare('SELECT day d, count(*) players, sum(back) back FROM active WHERE day >= ? AND day <= ? GROUP BY day').bind(first, end),
    env.DB.prepare(`SELECT ${dayOfSql} d, count(*) / 2 n FROM friends WHERE created_at >= ?1 AND created_at < ?2 GROUP BY d`).bind(from, to, DAY_OFFSET, DAY),
    env.DB.prepare('SELECT room, hour, mins, peak, sessions, social, parties FROM concurrency WHERE hour >= ? AND hour < ?').bind(from - HOUR, to),
  ]);
  const byDay = (rows) => new Map(rows.results.map((r) => [r.d, r]));
  const cohort = byDay(cohorts), act = byDay(active), fr = byDay(friends), sum = minutes(conc.results);
  const visits = new Map(), rooms = new Map();
  for (const r of conc.results) {
    const d = digestDay(r.hour), v = visits.get(d) ?? { sessions: 0, social: 0, parties: 0 };
    v.sessions += r.sessions;
    v.social += r.social;
    v.parties += r.parties;
    visits.set(d, v);
    const room = rooms.get(r.room) ?? { room: r.room, peak: 0, sessions: 0, social: 0 };
    room.peak = Math.max(room.peak, r.peak);
    room.sessions += r.sessions;
    room.social += r.social;
    rooms.set(r.room, room);
  }
  const daily = [];
  for (let d = first; d <= end; d++) {
    const v = visits.get(d) ?? { sessions: 0, social: 0, parties: 0 };
    daily.push({
      day: label(d), new: cohort.get(d)?.n ?? 0, players: act.get(d)?.players ?? 0, returning: act.get(d)?.back ?? 0,
      ...online(sum, d, now), sessions: v.sessions, social: v.social, socialPct: pct(v.social, v.sessions), friends: fr.get(d)?.n ?? 0, parties: v.parties,
    });
  }
  const shape = (rows) => rows.results.map((r) => ({ k: r.k, n: r.n, loaded: r.loaded, loadedPct: pct(r.loaded, r.n) }));
  return {
    days, first: label(first), end: label(end), tz: 'UTC-8', now,
    daily,
    arrivals: { source: shape(source), device: shape(device), who: shape(who), suspected: suspected.results[0].n },
    cohorts: cohorts.results.map((r) => ({ day: label(r.d), n: r.n, e1: r.e1, d1: r.d1, e7: r.e7, d7: r.d7, e30: r.e30, d30: r.d30 })),
    rooms: [...rooms.values()].sort((a, b) => b.peak - a.peak || b.sessions - a.sessions).slice(0, 20),
  };
}

/** GET /api/admin/digest?days=7 (1 to 90): the digest for the last `days` days, today so far included. */
export async function adminDigest(request, env, now = Date.now()) {
  await requireAdmin(request, env);
  const days = Math.max(1, Math.min(90, Math.round(Number(new URL(request.url).searchParams.get('days'))) || 7));
  return json(await digest(env, { days, now }));
}

const short = (day) => new Date(day + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
const hourName = (h) => (h == null ? '' : ' at ' + ((h + 11) % 12 + 1) + (h < 12 ? ' am' : ' pm'));
const rate = (a, b) => (b ? pct(a, b) + '%' : '–');

/** The Discord embed for a digest whose last day is the one reported; the earlier days give the week's average. */
export function digestEmbed(d) {
  const day = d.daily.at(-1), week = d.daily;
  const avg = Math.round(week.reduce((s, x) => s + x.players, 0) / week.length);
  const coh = (k) => d.cohorts.find((c) => c.day === new Date(Date.parse(d.end) - k * DAY).toISOString().slice(0, 10));
  const ret = (k) => { const c = coh(k); return 'D' + k + ' ' + rate(c?.['d' + k] ?? 0, c?.['e' + k] ?? 0); };
  const list = (rows) => rows.slice(0, 3).map((r) => escapeDiscord(r.k).replace(/:\/\//g, ':\u200b//') + ' · ' + r.n + (r.loadedPct == null ? '' : ' (' + r.loadedPct + '% loaded)')).join('\n') || '–';
  const loaded = d.arrivals.device.reduce((s, r) => s + r.loaded, 0), arrivals = d.arrivals.device.reduce((s, r) => s + r.n, 0);
  return {
    title: 'Daily digest · ' + short(d.end),
    url: ALERTS.origin + '/api/admin/digest',
    description: '**' + day.players + ' players** · ' + day.new + ' new · ' + day.returning + ' returning\n' + week.length + '-day average: ' + avg + ' players',
    color: 0x2b6cb0,
    fields: [
      { name: 'Online', value: 'Peak ' + day.peak + hourName(day.peakHour) + ' · median ' + day.median, inline: true },
      { name: 'Saw another player', value: rate(day.social, day.sessions) + ' of ' + day.sessions + ' visits', inline: true },
      { name: 'Social', value: day.friends + ' friendships · ' + day.parties + ' parties', inline: true },
      { name: 'Retention', value: [ret(1), ret(7), ret(30)].join(' · '), inline: false },
      { name: 'Arrivals · ' + week.length + ' days', value: loaded + '/' + arrivals + ' loaded (' + rate(loaded, arrivals) + ')\n' + (d.arrivals.who.map((r) => escapeDiscord(r.k) + ' ' + r.n).join(' · ') || '–'), inline: true },
      { name: 'Top sources · ' + week.length + ' days', value: list(d.arrivals.source), inline: true },
    ],
    footer: { text: 'UTC−8 · Admin link includes today' },
  };
}

/**
 * Cron (every minute): from DIGEST.postHour, posts yesterday's digest with its week to the Discord webhook once,
 * retrying a refused post on the next runs up to DIGEST.tries, then prunes old concurrency and active rows. Off when
 * DIGEST_DISCORD is '0' or 'off' or no automations webhook is set (server/discord.js). Resolves with whether it posted.
 */
export async function postDigest(env, now = Date.now()) {
  if (!hookFor(env, 'digest') || /^(0|off|false)$/i.test(env.DIGEST_DISCORD || '')) return false;
  if (Math.floor((((now + DAY_OFFSET) % DAY) + DAY) % DAY / HOUR) < DIGEST.postHour) return false;
  const day = digestDay(now) - 1;
  const claim = await env.DB.prepare('INSERT INTO digests (day, tries) VALUES (?, 1) ON CONFLICT (day) DO UPDATE SET tries = tries + 1 WHERE sent_at IS NULL AND tries < ?')
    .bind(day, DIGEST.tries).run();
  if (!claim.meta.changes) return false;
  const { ok } = await postDiscord(env, 'digest', { username: 'UBC Sim digest', embeds: [digestEmbed(await digest(env, { days: 7, end: day, now }))] }, { ms: DIGEST.sendMs });
  if (!ok) return false;
  await env.DB.batch([
    env.DB.prepare('UPDATE digests SET sent_at = ? WHERE day = ?').bind(now, day),
    env.DB.prepare('DELETE FROM concurrency WHERE hour < ?').bind(now - DIGEST.keepConcurrency * DAY),
    env.DB.prepare('DELETE FROM active WHERE day < ?').bind(day - DIGEST.keepActive),
  ]);
  return true;
}
