// Inbound and first-day funnel (FUNNEL in src/net/protocol.js, migration 0030). A new account keeps where it came from
// (inbound: the referrer's host, utm tags, invite or room link, in-app browser, device class, graphics tier, players in
// sight at first play) and, for FUNNEL.window after sign-up, the first time it reached each milestone (milestones, dated
// by the server). Every session start of an account up to FUNNEL.days old marks that day after sign-up as seen, for
// day-1, day-7 and day-30 returns. A new guest from a browser whose device id (server/session.js deviceIds) an earlier
// account used is tied to it (inbound.prior), and that visit counts as the earlier account's return. No IP, name or
// text is stored; the device id is kept only as a hash.
import { FUNNEL } from '../src/net/protocol.js';
import { HttpError, json, readJson, sha256 } from './http.js';
import { requireSession } from './session.js';
import { requireAdmin } from './staff.js';

const DAY = 864e5;
/** Digest days run on Vancouver standard time (UTC-8) all year, so a day never shifts with daylight time. */
export const DAY_OFFSET = -8 * 3600e3;
/** The digest day number of ms (days since 1970-01-01, UTC-8). */
export const digestDay = (ms) => Math.floor((ms + DAY_OFFSET) / DAY);
const activeSql = 'INSERT OR IGNORE INTO active (day, account_id, back) SELECT ?, id, created_at < ? FROM accounts WHERE id = ?';
const active = (env, accountId, now) => {
  const day = digestDay(now);
  return env.DB.prepare(activeSql).bind(day, day * DAY - DAY_OFFSET, accountId);
};
const STEPS = new Set(FUNNEL.steps), ACTS = new Set(FUNNEL.acts.map((a) => 'act:' + a)), QUITS = new Set(FUNNEL.quits), FAILS = new Set(FUNNEL.fails);
const DETAIL = /[^\w .:/@#()[\]{}+\-=,|']/g;
/** Crawlers, link previewers, headless browsers and scripts by user agent, and any request Cloudflare verifies as a bot. */
const BOT = /bot\b|bot\/|crawl|spider|slurp|preview|externalhit|headless|lightpanda|phantom|puppeteer|playwright|curl\/|wget|python|go-http|node-fetch|undici|axios|okhttp|java\/|libwww|httpclient/i;

/** Whether a session request comes from a bot, which gets an account but no inbound row, so it never counts as an arrival. */
export function isBot(request) {
  return !!request.cf?.verifiedBotCategory || BOT.test(request.headers.get('User-Agent') || '');
}
const TAG = /^[a-z0-9._-]{1,40}$/, HOST = /^[a-z0-9.-]{1,80}$/;
const pick = (v, ok) => (typeof v === 'string' && ok(v) ? v : null);
const int = (v, lo, hi) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : null);

/** The arrival a POST /api/session body carries (net/arrival.js), cleaned; unknown or malformed fields drop to null. */
export function cleanArrival(b) {
  const o = b && typeof b === 'object' ? b : {};
  return {
    ref: pick(o.ref, (v) => HOST.test(v)),
    src: pick(o.src, (v) => TAG.test(v)),
    med: pick(o.med, (v) => TAG.test(v)),
    camp: pick(o.camp, (v) => TAG.test(v)),
    link: pick(o.link, (v) => FUNNEL.links.includes(v)),
    app: pick(o.app, (v) => FUNNEL.apps.includes(v)),
    dev: pick(o.dev, (v) => FUNNEL.devs.includes(v)),
  };
}

/** The session request's arrival, without failing on a client that sends no body. */
export async function arrivalOf(request) {
  if (!/^application\/json\b/.test(request.headers.get('Content-Type') || '')) return cleanArrival(null);
  const text = await request.text().catch(() => '');
  try {
    return cleanArrival(text.length <= 2048 ? JSON.parse(text) : null);
  } catch {
    return cleanArrival(null);
  }
}

const deviceHash = async (id) => (await sha256('device|' + id)).slice(0, 24);

/**
 * Records a session start (POST /api/session). For a new account: its inbound row with a hash of `device` (the id the
 * browser keeps from now on), and the earlier account last seen on one of the device ids it came with (`devices`), which
 * gets this day marked as seen. Otherwise the account's day since sign-up is marked seen while it is FUNNEL.days old or
 * younger. A bot (isBot) gets no inbound row. Never throws: the funnel must not fail a sign-in.
 */
export async function recordVisit(env, { accountId, created, arrival, devices = [], device = null, bot = false, now = Date.now() }) {
  try {
    if (bot) return;
    if (!created) {
      await env.DB.batch([active(env, accountId, now), env.DB.prepare('INSERT OR IGNORE INTO seen (account_id, day) SELECT id, CAST((? - created_at) / ? AS INTEGER) FROM accounts WHERE id = ? AND created_at <= ? - ? AND created_at > ? - ?')
        .bind(now, DAY, accountId, now, DAY, now, (FUNNEL.days + 1) * DAY)]);
      return;
    }
    const hashes = await Promise.all(devices.map(deviceHash));
    let prior = null;
    if (devices.length) {
      const marks = devices.map(() => '?').join(', ');
      prior = (await env.DB.prepare('SELECT account_id FROM inbound WHERE device IN (' + marks + ') AND account_id != ? ORDER BY created_at DESC LIMIT 1').bind(...hashes, accountId).first('account_id'))
        ?? (await env.DB.prepare('SELECT account_id FROM sessions WHERE device IN (' + marks + ') AND account_id != ? ORDER BY created_at DESC LIMIT 1').bind(...devices, accountId).first('account_id'));
    }
    const a = arrival || cleanArrival(null);
    const batch = [
      env.DB.prepare('INSERT OR IGNORE INTO inbound (account_id, created_at, ref, utm_source, utm_medium, utm_campaign, link, app, dev, device, prior) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(accountId, now, a.ref, a.src, a.med, a.camp, a.link, a.app, a.dev, device ? await deviceHash(device) : null, prior),
      active(env, accountId, now),
    ];
    if (prior) batch.push(env.DB.prepare('INSERT OR IGNORE INTO seen (account_id, day) SELECT id, CAST((? - created_at) / ? AS INTEGER) FROM accounts WHERE id = ? AND created_at <= ? - ? AND created_at > ? - ?')
      .bind(now, DAY, prior, now, DAY, now, (FUNNEL.days + 1) * DAY));
    await env.DB.batch(batch);
  } catch (err) {
    console.error('funnel visit', err);
  }
}

/**
 * Whether this world entry (server/rt.js) is the account's first, for the "joined for the first time" news: it stamps
 * inbound.entered_at once, so a reload, reconnect or second room never counts again. Only an account with an inbound row
 * (never a bot), made within FUNNEL.firstMs, with no earlier account on its device (inbound.prior) and not `flagged`
 * (a VPN or muted session) gets true; a flagged first entry is still stamped. Never throws.
 */
export async function firstEntry(env, accountId, flagged, now = Date.now()) {
  try {
    const r = await env.DB.prepare('UPDATE inbound SET entered_at = ? WHERE account_id = ? AND entered_at IS NULL RETURNING created_at, prior').bind(now, accountId).first();
    return !!r && !flagged && r.prior == null && now - r.created_at < FUNNEL.firstMs;
  } catch (err) {
    console.error('funnel first entry', err);
    return false;
  }
}

/** Marks a server-side milestone (friend) for the accounts that are still in the funnel. Never throws. */
export async function serverMilestone(env, ids, key, now = Date.now()) {
  try {
    await env.DB.prepare('INSERT OR IGNORE INTO milestones (account_id, key, at, s) SELECT account_id, ?, ?, 0 FROM inbound WHERE account_id IN (' + ids.map(() => '?').join(', ') + ') AND created_at > ?')
      .bind(key, now, ...ids, now - FUNNEL.days * DAY).run();
  } catch (err) {
    console.error('funnel milestone', err);
  }
}

/**
 * POST /api/funnel { s, ms: [[key, age ms]], quit?: [state, age ms], fail?: [kind, detail], info?: { tier, peers, near } }: stores each
 * milestone the account hasn't reached yet, dated now minus its age (at most FUNNEL.maxAge, never before sign-up).
 * s is the page session (1 for the one that made the account); only that one sets the quit point. A load failure
 * (FUNNEL.fails) is taken from any page session until the account has loaded, and no later quit replaces it. Answers
 * { closed: true } once the account is past FUNNEL.window or has no inbound row, so the client stops.
 */
export async function postFunnel(request, env, now = Date.now()) {
  const { accountId } = await requireSession(env, request);
  const body = await readJson(request);
  const row = await env.DB.prepare('SELECT created_at FROM inbound WHERE account_id = ?').bind(accountId).first();
  if (!row || now - row.created_at > FUNNEL.window + 3600e3) return json({ closed: true });
  const s = int(body?.s, 1, 1000) ?? 1;
  const at = (age) => Math.max(row.created_at, now - (int(age, 0, FUNNEL.maxAge) ?? 0));
  const batch = [], insert = env.DB.prepare('INSERT OR IGNORE INTO milestones (account_id, key, at, s) VALUES (?, ?, ?, ?)');
  const ms = Array.isArray(body?.ms) ? body.ms.slice(0, FUNNEL.batch) : [];
  for (const m of ms) {
    const key = Array.isArray(m) ? m[0] : null;
    if (key === 'friend' || !(STEPS.has(key) || ACTS.has(key))) continue;
    batch.push(insert.bind(accountId, key, at(m[1]), s));
  }
  const quit = Array.isArray(body?.quit) && s === 1 ? pick(body.quit[0], (v) => QUITS.has(v)) : null;
  const fails = FUNNEL.fails.map(() => '?').join(', ');
  if (quit) batch.push(env.DB.prepare('UPDATE inbound SET quit = ?, quit_at = ? WHERE account_id = ? AND (quit IS NULL OR quit NOT IN (' + fails + '))').bind(quit, at(body.quit[1]), accountId, ...FUNNEL.fails));
  const fail = Array.isArray(body?.fail) ? pick(body.fail[0], (v) => FAILS.has(v)) : null;
  const info = body?.info && typeof body.info === 'object' ? body.info : null;
  if (info) {
    const tier = pick(info.tier, (v) => FUNNEL.tiers.includes(v)), peers = int(info.peers, 0, 999), near = info.near === true ? 1 : info.near === false ? 0 : null;
    batch.push(env.DB.prepare('UPDATE inbound SET tier = coalesce(tier, ?), peers = max(coalesce(peers, 0), coalesce(?, 0)), near_on = max(coalesce(near_on, 0), coalesce(?, 0)) WHERE account_id = ?')
      .bind(tier, peers, near, accountId));
  }
  if (batch.length) await env.DB.batch(batch);
  if (fail) await recordFail(env, accountId, fail, typeof body.fail[1] === 'string' ? body.fail[1].replace(DETAIL, '').slice(0, 80) : null, now);
  return json({ ok: true, stored: batch.length + (fail ? 1 : 0) });
}

/** Sets a load failure as the quit point, unless the account already reached 'loaded' or a failure is already kept. */
async function recordFail(env, accountId, kind, detail, now) {
  const where = " WHERE account_id = ? AND (quit IS NULL OR quit NOT IN (" + FUNNEL.fails.map(() => '?').join(', ') + ")) AND NOT EXISTS (SELECT 1 FROM milestones WHERE account_id = inbound.account_id AND key = 'loaded')";
  try {
    await env.DB.prepare('UPDATE inbound SET quit = ?, quit_at = ?, fail = ?' + where).bind(kind, now, detail, accountId, ...FUNNEL.fails).run();
  } catch (err) {
    if (!/no such column: fail/.test(String(err?.message))) throw err;
    await env.DB.prepare('UPDATE inbound SET quit = ?, quit_at = ?' + where).bind(kind, now, accountId, ...FUNNEL.fails).run();
  }
}

/**
 * POST /api/funnel/who { who }: the new player's one answer to the identity question (FUNNEL.who, skip included), kept on
 * their inbound row. The first answer stands; an account without an inbound row stores nothing.
 */
export async function postWho(request, env) {
  const { accountId } = await requireSession(env, request);
  const body = await readJson(request);
  if (!FUNNEL.who.includes(body?.who)) throw new HttpError(400, 'bad_who');
  const r = await env.DB.prepare('UPDATE inbound SET who = ? WHERE account_id = ? AND who IS NULL').bind(body.who, accountId).run();
  return json({ ok: true, stored: r.meta.changes > 0 });
}

/** The source a cohort row is grouped under: its link, else utm_source, else in-app browser, else referrer host, else direct. */
const SOURCE = "CASE WHEN i.link IS NOT NULL THEN 'link:' || i.link WHEN i.utm_source IS NOT NULL THEN 'utm:' || i.utm_source WHEN i.app IS NOT NULL THEN 'app:' || i.app WHEN i.ref IS NOT NULL THEN 'ref:' || i.ref ELSE 'direct' END";
export const GROUPS = {
  source: SOURCE,
  utm: "coalesce(i.utm_source, '-') || ' / ' || coalesce(i.utm_medium, '-') || ' / ' || coalesce(i.utm_campaign, '-')",
  ref: "coalesce(i.ref, '(none)')",
  dev: "coalesce(i.dev, '?') || ' ' || coalesce(i.tier, '?')",
  device: "coalesce(i.dev, '?')",
  who: "coalesce(i.who, '(not asked)')",
  day: "date(i.created_at / 1000, 'unixepoch')",
  quest: "CASE WHEN NOT EXISTS (SELECT 1 FROM milestones x WHERE x.account_id = i.account_id AND x.key = 'm15') THEN 'below m15' WHEN EXISTS (SELECT 1 FROM deliveries d WHERE d.account_id = i.account_id AND d.took_at < i.created_at + 864e5) THEN 'm15, Courier on day 0' ELSE 'm15, no Courier on day 0' END",
  social: "CASE WHEN i.near_on = 1 THEN 'inviter in sight' WHEN i.link IS NOT NULL THEN 'link, inviter not seen' WHEN i.peers > 0 THEN 'others in sight' WHEN i.peers = 0 THEN 'alone' ELSE 'never played' END",
};

/** Per group: accounts, those tied to an earlier account, milestone reach, and returns over the accounts old enough for each. */
export const cohortSql = (by) => `
WITH c AS (SELECT i.account_id, i.created_at, i.prior, ${GROUPS[by]} AS k FROM inbound i WHERE i.created_at > ?1),
m AS (SELECT account_id, max(key = 'loaded') loaded, max(key = 'play') play, max(key = 'move') move, max(key = 'm5') m5, max(key = 'm15') m15, max(key = 'm30') m30,
  max(key = 'chat') chat, max(key = 'friend') friend, max(key = 'party') party, max(key LIKE 'act:%') act
  FROM milestones WHERE account_id IN (SELECT account_id FROM c) GROUP BY account_id),
r AS (SELECT account_id, max(day = 1) d1, max(day = 7) d7, max(day = 30) d30, max(day >= 1) back FROM seen WHERE account_id IN (SELECT account_id FROM c) GROUP BY account_id)
SELECT c.k, count(*) n, sum(c.prior IS NOT NULL) relinked,
  sum(coalesce(m.loaded, 0)) loaded, sum(coalesce(m.play, 0)) play, sum(coalesce(m.move, 0)) move, sum(coalesce(m.act, 0)) act, sum(coalesce(m.chat, 0)) chat,
  sum(coalesce(m.m5, 0)) m5, sum(coalesce(m.m15, 0)) m15, sum(coalesce(m.m30, 0)) m30, sum(coalesce(m.friend, 0)) friend, sum(coalesce(m.party, 0)) party,
  sum(c.created_at <= ?2 - 2 * ?3) e1, sum(c.created_at <= ?2 - 2 * ?3 AND coalesce(r.d1, 0)) d1,
  sum(c.created_at <= ?2 - 8 * ?3) e7, sum(c.created_at <= ?2 - 8 * ?3 AND coalesce(r.d7, 0)) d7,
  sum(c.created_at <= ?2 - 31 * ?3) e30, sum(c.created_at <= ?2 - 31 * ?3 AND coalesce(r.d30, 0)) d30,
  sum(c.created_at <= ?2 - 2 * ?3 AND coalesce(r.back, 0)) back
FROM c LEFT JOIN m ON m.account_id = c.account_id LEFT JOIN r ON r.account_id = c.account_id GROUP BY c.k ORDER BY ${by === 'day' ? 'c.k' : 'n DESC'} LIMIT 60`;

/**
 * GET /api/admin/funnel?days=14[&by=source|utm|ref|dev|device|day|social|who|quest]: accounts made in the window, grouped (cohorts by
 * `by`, by sign-up day and by device), each milestone's reach and median minutes after sign-up, the quit points of
 * first sessions, the load failures by kind, browser and detail (`fails`), and how many distinct devices made them.
 * Returns count only accounts old enough: e1 for day 1, e7 for day 7, e30 for day 30.
 */
export async function adminFunnel(request, env, now = Date.now()) {
  await requireAdmin(request, env);
  const q = new URL(request.url).searchParams;
  const days = Math.max(1, Math.min(90, Number(q.get('days')) || 14)), by = q.get('by') || 'source';
  if (!GROUPS[by]) throw new HttpError(400, 'bad_by');
  const since = now - days * DAY;
  const cohorts = (k) => env.DB.prepare(cohortSql(k)).bind(since, now, DAY);
  const [groups, byDay, byDev, totals, curve, quits] = await env.DB.batch([
    cohorts(by), cohorts('day'), cohorts('dev'),
    env.DB.prepare('SELECT count(*) n, count(DISTINCT device) devices, sum(device IS NULL) nodevice, sum(prior IS NOT NULL) relinked FROM inbound WHERE created_at > ?').bind(since),
    env.DB.prepare('SELECT m.key, count(*) n, sum(m.s = 1) first, group_concat((m.at - i.created_at) / 1000) secs FROM milestones m JOIN inbound i ON i.account_id = m.account_id WHERE i.created_at > ? GROUP BY m.key').bind(since),
    env.DB.prepare("SELECT coalesce(quit, '(not seen)') quit, count(*) n FROM inbound WHERE created_at > ? GROUP BY quit ORDER BY n DESC").bind(since),
  ]);
  const fails = await env.DB.prepare('SELECT quit, coalesce(app, dev, \'?\') k, fail, count(*) n FROM inbound WHERE created_at > ? AND quit IN (' + FUNNEL.fails.map(() => '?').join(', ') + ') GROUP BY 1, 2, 3 ORDER BY n DESC LIMIT 60')
    .bind(since, ...FUNNEL.fails).all().catch(() => ({ results: [] }));
  const order = [...FUNNEL.steps, ...FUNNEL.acts.map((a) => 'act:' + a)], got = new Map(curve.results.map((r) => [r.key, r]));
  const median = (s) => {
    const v = String(s || '').split(',').map(Number).filter(Number.isFinite).sort((a, b) => a - b);
    return v.length ? Math.round(v[v.length >> 1] / 6) / 10 : null;
  };
  return json({
    days, by, now,
    totals: totals.results[0],
    cohorts: groups.results, byDay: byDay.results, byDev: byDev.results,
    curve: order.filter((k) => got.has(k) || FUNNEL.steps.includes(k)).map((k) => ({ key: k, n: got.get(k)?.n ?? 0, first: got.get(k)?.first ?? 0, medianMin: median(got.get(k)?.secs) })),
    quits: quits.results,
    fails: fails.results,
  });
}
