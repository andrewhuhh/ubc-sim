// Inbound and first-day funnel (FUNNEL in src/net/protocol.js, migration 0030). A new account keeps where it came from
// (inbound: the referrer's host, utm tags, invite or room link, in-app browser, device class, graphics tier, players in
// sight at first play) and, for FUNNEL.window after sign-up, the first time it reached each milestone (milestones, dated
// by the server). Every session start of an account up to FUNNEL.days old marks that day after sign-up as seen, for
// day-1, day-7 and day-30 returns. A new guest from a browser whose device id (server/session.js deviceIds) an earlier
// account used is tied to it (inbound.prior), and that visit counts as the earlier account's return. No IP, name or
// text is stored; the device id is kept only as a hash.
// A new arrival that looks automated is marked (inbound.sus, suspect()) and left out of reports by default (SUSPECT,
// ARRIVED); it is never refused. An in-app page's "Open in browser" link carries a random token (inbound.ho), and the
// arrival that brings it back within FUNNEL.handoffMs continues that row (handed_at, origin, via) instead of counting twice.
import { FUNNEL, INVITE } from '../src/net/protocol.js';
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
const STEPS = new Set(FUNNEL.steps.filter((k) => !FUNNEL.server.includes(k))), ACTS = new Set(FUNNEL.acts.map((a) => 'act:' + a)), QUITS = new Set(FUNNEL.quits), FAILS = new Set(FUNNEL.fails);
const DETAIL = /[^\w .:/@#()[\]{}+\-=,|']/g;
/** Crawlers, link previewers, headless browsers and scripts by user agent, and any request Cloudflare verifies as a bot. */
const BOT = /bot\b|bot\/|crawl|spider|slurp|preview|externalhit|headless|lightpanda|phantom|puppeteer|playwright|curl\/|wget|python|go-http|node-fetch|undici|axios|okhttp|java\/|libwww|httpclient/i;

/** Whether a session request comes from a bot, which gets an account but no inbound row, so it never counts as an arrival. */
export function isBot(request) {
  return !!request.cf?.verifiedBotCategory || BOT.test(request.headers.get('User-Agent') || '');
}
/** The coarse operating system of a user agent (inbound.os); the agent itself is never kept. An iPad asking for the desktop site reads as mac. */
export function osOf(ua) {
  const s = String(ua || '');
  if (/iPhone|iPad|iPod/.test(s)) return 'ios';
  if (/Android/.test(s)) return 'android';
  if (/CrOS/.test(s)) return 'chromeos';
  if (/Windows/.test(s)) return 'windows';
  if (/Macintosh|Mac OS X/.test(s)) return 'mac';
  if (/Linux|X11/.test(s)) return 'linux';
  return 'other';
}
const TAG = /^[a-z0-9._-]{1,40}$/, HOST = /^[a-z0-9.-]{1,80}$/, TOKEN = /^[a-z0-9]{16}$/;
/** A 'cold' arrival that leaves the name step sooner than this, or sends nothing, is a suspected bot. */
const COLD_MS = 10e3;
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
    out: pick(o.out, (v) => TOKEN.test(v)),
    ho: pick(o.ho, (v) => TOKEN.test(v)),
    inv: pick(o.inv, (v) => INVITE.token.test(v)),
    auto: o.auto === true,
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

/**
 * Why a new arrival is a suspected bot, or null: 'driver' when the browser reports automation (navigator.webdriver), or
 * 'cold' when it came direct (no referrer, tag, link, in-app browser or hand-off) on a desktop with no earlier account
 * on its device and over `http` (request.cf.httpProtocol) other than HTTP/3, which is how browsers behind a relaying
 * proxy arrive. 'cold' alone proves nothing: SUSPECT also needs the arrival to never load.
 */
export function suspect(a, { http = null, prior = null } = {}) {
  if (a.auto) return 'driver';
  const direct = !a.ref && !a.src && !a.med && !a.camp && !a.link && !a.app && !a.ho;
  return direct && a.dev === 'desktop' && !prior && !!http && http !== 'HTTP/3' ? 'cold' : null;
}

/** SQL over inbound `i`: 1 for a suspected bot. A 'cold' row stops counting once it loads or stays past the name step. */
export const SUSPECT = `coalesce(i.sus = 'driver' OR (i.sus = 'cold' AND (i.quit IS NULL OR (i.quit = 'name' AND i.quit_at - i.created_at < ${COLD_MS})) AND NOT EXISTS (SELECT 1 FROM milestones x WHERE x.account_id = i.account_id AND x.key = 'loaded')), 0)`;
/** SQL over inbound `i`: an in-app arrival that went on in the browser counts there, not here. */
const HANDED = 'i.handed_at IS NOT NULL';
/** SQL over inbound `i`: the rows a report counts as arrivals. */
export const ARRIVED = `NOT ${SUSPECT} AND NOT ${HANDED}`;
const KEEP = { exclude: ARRIVED, only: `${SUSPECT} AND NOT ${HANDED}`, all: `NOT ${HANDED}` };

const deviceHash = async (id) => (await sha256('device|' + id)).slice(0, 24);

/**
 * Records a session start (POST /api/session). For a new account: its inbound row with a hash of `device` (the id the
 * browser keeps from now on), and the earlier account last seen on one of the device ids it came with (`devices`), which
 * gets this day marked as seen. Otherwise the account's day since sign-up is marked seen while it is FUNNEL.days old or
 * younger. A bot (isBot) gets no inbound row. An arrival carrying a hand-off token (`ho`) closes the in-app row that
 * issued it, and a new account continues that row (origin, via, and its referrer when this one has none). `http` is
 * the request's protocol, for suspect(). `inviter` is the account whose invite link brought a new account, when the
 * caller could resolve one: kept as inbound.inviter, on the server only; `os` is osOf() of its user agent. Never throws: the funnel must not fail a sign-in.
 */
export async function recordVisit(env, { accountId, created, arrival, devices = [], device = null, bot = false, http = null, inviter = null, os = null, now = Date.now() }) {
  try {
    if (bot) return;
    const a = arrival || cleanArrival(null);
    const from = a.ho ? await env.DB.prepare('UPDATE inbound SET handed_at = ?, ho = NULL WHERE ho = ? AND created_at > ? AND account_id != ? RETURNING account_id, app, ref')
      .bind(now, a.ho, now - FUNNEL.handoffMs, accountId).first().catch(() => null) : null;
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
    const row = [accountId, now, a.ref ?? from?.ref ?? null, a.src, a.med, a.camp, a.link, a.app, a.dev, device ? await deviceHash(device) : null, prior];
    const insert = (cols, marks, more) => env.DB.prepare('INSERT OR IGNORE INTO inbound (account_id, created_at, ref, utm_source, utm_medium, utm_campaign, link, app, dev, device, prior' + cols + ') VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?' + marks + ')').bind(...row, ...more);
    const batch = [
      insert(', sus, ho, origin, via, os', ', ?, ?, ?, ?, ?', [suspect(a, { http, prior }), a.app ? a.out : null, from?.account_id ?? null, from?.app ?? null, os]),
      active(env, accountId, now),
    ];
    if (prior) batch.push(env.DB.prepare('INSERT OR IGNORE INTO seen (account_id, day) SELECT id, CAST((? - created_at) / ? AS INTEGER) FROM accounts WHERE id = ? AND created_at <= ? - ? AND created_at > ? - ?')
      .bind(now, DAY, prior, now, DAY, now, (FUNNEL.days + 1) * DAY));
    try {
      await env.DB.batch(batch);
    } catch (err) {
      if (!/no column named (sus|os)/.test(String(err?.message))) throw err;
      batch[0] = insert('', '', []);
      await env.DB.batch(batch);
    }
    if (inviter && a.link === 'invite' && inviter !== accountId) await env.DB.prepare('UPDATE inbound SET inviter = ? WHERE account_id = ?').bind(inviter, accountId).run();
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

/** Marks a server-side milestone (FUNNEL.server) for the accounts that are still in the funnel; the first time stands. Never throws. */
export async function serverMilestone(env, ids, key, now = Date.now()) {
  try {
    await env.DB.prepare('INSERT OR IGNORE INTO milestones (account_id, key, at, s) SELECT account_id, ?, ?, 0 FROM inbound WHERE account_id IN (' + ids.map(() => '?').join(', ') + ') AND created_at > ?')
      .bind(key, now, ...ids, now - FUNNEL.days * DAY).run();
  } catch (err) {
    console.error('funnel milestone', err);
  }
}

/**
 * POST /api/funnel { s, ms: [[key, age ms]], quit?: [state, age ms], fail?: [kind, detail], info?: { tier, peers, near, path } }: stores each
 * milestone the account hasn't reached yet, dated now minus its age (at most FUNNEL.maxAge, never before sign-up); a
 * FUNNEL.server step is never taken from a client. info.path (FUNNEL.paths) is how the player says they left the
 * onboarding, Quick start or Customize: client-claimed, kept once as inbound.onboard.
 * s is the page session (1 for the one that made the account); only that one sets the quit point. A load failure
 * (FUNNEL.fails) is taken from any page session until the account has loaded, and no later quit replaces it. Answers
 * { closed: true } once the account is past FUNNEL.window or has no inbound row, so the client stops.
 */
export async function postFunnel(request, env, now = Date.now()) {
  const { accountId } = await requireSession(env, request);
  const body = await readJson(request);
  const fail = Array.isArray(body?.fail) ? pick(body.fail[0], (v) => FAILS.has(v)) : null;
  const detail = fail && typeof body.fail[1] === 'string' ? body.fail[1].replace(DETAIL, '').slice(0, 80) : null;
  if (fail) await logFail(env, request, accountId, fail, detail, body.f, now).catch((err) => console.error('load fail', err));
  const row = await env.DB.prepare('SELECT created_at FROM inbound WHERE account_id = ?').bind(accountId).first();
  if (!row || now - row.created_at > FUNNEL.window + 3600e3) return json({ closed: true });
  const s = int(body?.s, 1, 1000) ?? 1;
  const at = (age) => Math.max(row.created_at, now - (int(age, 0, FUNNEL.maxAge) ?? 0));
  const batch = [], insert = env.DB.prepare('INSERT OR IGNORE INTO milestones (account_id, key, at, s) VALUES (?, ?, ?, ?)');
  const ms = Array.isArray(body?.ms) ? body.ms.slice(0, FUNNEL.batch) : [];
  for (const m of ms) {
    const key = Array.isArray(m) ? m[0] : null;
    if (!(STEPS.has(key) || ACTS.has(key))) continue;
    batch.push(insert.bind(accountId, key, at(m[1]), s));
  }
  const quit = Array.isArray(body?.quit) && s === 1 ? pick(body.quit[0], (v) => QUITS.has(v)) : null;
  const fails = FUNNEL.fails.map(() => '?').join(', ');
  if (quit) batch.push(env.DB.prepare('UPDATE inbound SET quit = ?, quit_at = ? WHERE account_id = ? AND (quit IS NULL OR quit NOT IN (' + fails + '))').bind(quit, at(body.quit[1]), accountId, ...FUNNEL.fails));
  const info = body?.info && typeof body.info === 'object' ? body.info : null;
  if (info) {
    const tier = pick(info.tier, (v) => FUNNEL.tiers.includes(v)), peers = int(info.peers, 0, 999), near = info.near === true ? 1 : info.near === false ? 0 : null;
    batch.push(env.DB.prepare('UPDATE inbound SET tier = coalesce(tier, ?), peers = max(coalesce(peers, 0), coalesce(?, 0)), near_on = max(coalesce(near_on, 0), coalesce(?, 0)) WHERE account_id = ?')
      .bind(tier, peers, near, accountId));
  }
  if (batch.length) await env.DB.batch(batch);
  const path = info ? pick(info.path, (v) => FUNNEL.paths.includes(v)) : null;
  if (path) await env.DB.prepare('UPDATE inbound SET onboard = ? WHERE account_id = ? AND onboard IS NULL').bind(path, accountId).run().catch((err) => console.error('funnel path', err));
  if (fail) await recordFail(env, accountId, fail, detail, now);
  return json({ ok: true, stored: batch.length + (fail ? 1 : 0) });
}

/**
 * Keeps a failure as a load_fails row (migration 0062), whoever the account is and whenever it happens: `f` is the
 * client's { sha, phase, dev, app }, each checked against its list; os is osOf() of the request's user agent, which is
 * not kept, and no address is; ret is whether the account had been in play before. At most FUNNEL.failsDay rows an account a day; rows older than FUNNEL.failDays go, a
 * few at a time.
 */
async function logFail(env, request, accountId, kind, detail, f, now) {
  const o = f && typeof f === 'object' ? f : {};
  const sha = typeof o.sha === 'string' && /^[0-9a-f]{7,40}$/.test(o.sha) ? o.sha.slice(0, 12) : null;
  const phase = FUNNEL.phases.includes(o.phase) ? o.phase : 'load';
  const dev = pick(o.dev, (v) => FUNNEL.devs.includes(v)), app = pick(o.app, (v) => FUNNEL.apps.includes(v));
  const batch = [env.DB.prepare(
    "INSERT INTO load_fails (at, account_id, kind, phase, sha, dev, os, app, ret, detail) SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, EXISTS (SELECT 1 FROM accounts WHERE id = ?2 AND played_at IS NOT NULL), ?9 "
    + 'WHERE (SELECT COUNT(*) FROM load_fails WHERE account_id = ?2 AND at > ?1 - 864e5) < ?10',
  ).bind(now, accountId, kind, phase, sha, dev, osOf(request.headers.get('User-Agent')), app, detail, FUNNEL.failsDay)];
  if (Math.random() < 0.02) batch.push(env.DB.prepare('DELETE FROM load_fails WHERE at < ?').bind(now - FUNNEL.failDays * 864e5));
  await env.DB.batch(batch);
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

/** The source a cohort row is grouped under: its link, else utm_source, else in-app browser (its own, or the one that handed it off), else referrer host, else direct. */
const SOURCE = "CASE WHEN i.link IS NOT NULL THEN 'link:' || i.link WHEN i.utm_source IS NOT NULL THEN 'utm:' || i.utm_source WHEN i.app IS NOT NULL THEN 'app:' || i.app WHEN i.via IS NOT NULL THEN 'app:' || i.via WHEN i.ref IS NOT NULL THEN 'ref:' || i.ref ELSE 'direct' END";
export const GROUPS = {
  source: SOURCE,
  onboard: "coalesce(i.onboard, CASE WHEN EXISTS (SELECT 1 FROM milestones x WHERE x.account_id = i.account_id AND x.key = 'play') THEN '(not reported)' ELSE '(never played)' END)",
  link: "CASE WHEN i.inviter IS NOT NULL THEN 'invite, inviter known' WHEN i.link IS NOT NULL THEN i.link || ', inviter unknown' ELSE 'no link' END",
  utm: "coalesce(i.utm_source, '-') || ' / ' || coalesce(i.utm_medium, '-') || ' / ' || coalesce(i.utm_campaign, '-')",
  ref: "coalesce(i.ref, '(none)')",
  dev: "coalesce(i.dev, '?') || ' ' || coalesce(i.tier, '?')",
  os: "coalesce(i.os, '?')",
  devos: "coalesce(i.dev, '?') || ' ' || coalesce(i.os, '?')",
  device: "coalesce(i.dev, '?')",
  who: "coalesce(i.who, '(not asked)')",
  day: "date(i.created_at / 1000, 'unixepoch')",
  quest: "CASE WHEN NOT EXISTS (SELECT 1 FROM milestones x WHERE x.account_id = i.account_id AND x.key = 'm15') THEN 'below m15' WHEN EXISTS (SELECT 1 FROM deliveries d WHERE d.account_id = i.account_id AND d.took_at < i.created_at + 864e5) THEN 'm15, Courier on day 0' ELSE 'm15, no Courier on day 0' END",
  social: "CASE WHEN i.near_on = 1 THEN 'inviter in sight' WHEN i.link IS NOT NULL THEN 'link, inviter not seen' WHEN i.peers > 0 THEN 'others in sight' WHEN i.peers = 0 THEN 'alone' ELSE 'never played' END",
};

/** Per group: accounts, those tied to an earlier account, milestone reach, and returns over the accounts old enough for each. */
export const cohortSql = (by, keep = ARRIVED) => `
WITH c AS (SELECT i.account_id, i.created_at, i.prior, i.link, i.inviter, i.onboard, CAST((i.created_at + ${DAY_OFFSET}) / ${DAY} AS INTEGER) AS day0, ${GROUPS[by]} AS k FROM inbound i WHERE i.created_at > ?1 AND ${keep}),
m AS (SELECT account_id, max(key = 'loaded') loaded, max(key = 'play') play, max(key = 'move') move, max(key = 'm5') m5, max(key = 'm15') m15, max(key = 'm30') m30,
  max(key = 'chat') chat, max(key = 'friend') friend, max(key = 'party') party, max(key = 'voice') voice, max(key = 'host') host, max(key = 'guest') guest, max(key LIKE 'act:%') act
  FROM milestones WHERE account_id IN (SELECT account_id FROM c) GROUP BY account_id),
p AS (SELECT p.account_id, max(p.day > c.day0) pback, max(p.day = c.day0 + 1) pd1, max(p.day = c.day0 + 7) pd7, sum(CASE WHEN p.day = c.day0 THEN p.ms END) ms0, sum(CASE WHEN p.day = c.day0 THEN p.visits END) v0
  FROM play_days p JOIN c ON c.account_id = p.account_id GROUP BY p.account_id),
r AS (SELECT account_id, max(day = 1) d1, max(day = 7) d7, max(day = 30) d30, max(day >= 1) back FROM seen WHERE account_id IN (SELECT account_id FROM c) GROUP BY account_id)
SELECT c.k, count(*) n, sum(c.prior IS NOT NULL) relinked,
  sum(coalesce(m.loaded, 0)) loaded, sum(coalesce(m.play, 0)) play, sum(coalesce(m.move, 0)) move, sum(coalesce(m.act, 0)) act, sum(coalesce(m.chat, 0)) chat,
  sum(coalesce(m.m5, 0)) m5, sum(coalesce(m.m15, 0)) m15, sum(coalesce(m.m30, 0)) m30, sum(coalesce(m.friend, 0)) friend, sum(coalesce(m.party, 0)) party,
  sum(coalesce(m.voice, 0)) voice, sum(coalesce(m.host, 0)) host, sum(coalesce(m.guest, 0)) guest,
  sum(c.onboard IS 'quick') quick, sum(c.onboard IS 'custom') custom,
  sum(c.link IS 'invite') invite, sum(c.link IS 'room') room, sum(c.inviter IS NOT NULL) invited,
  sum(c.created_at <= ?2 - 2 * ?3) e1, sum(c.created_at <= ?2 - 2 * ?3 AND coalesce(r.d1, 0)) d1,
  sum(c.created_at <= ?2 - 8 * ?3) e7, sum(c.created_at <= ?2 - 8 * ?3 AND coalesce(r.d7, 0)) d7,
  sum(c.created_at <= ?2 - 31 * ?3) e30, sum(c.created_at <= ?2 - 31 * ?3 AND coalesce(r.d30, 0)) d30,
  sum(c.created_at <= ?2 - 2 * ?3 AND coalesce(r.back, 0)) back,
  sum(p.account_id IS NOT NULL) played, sum(c.created_at <= ?2 - 2 * ?3 AND coalesce(p.pd1, 0)) pd1, sum(c.created_at <= ?2 - 8 * ?3 AND coalesce(p.pd7, 0)) pd7,
  sum(c.created_at <= ?2 - 2 * ?3 AND coalesce(p.pback, 0)) pback, sum(p.ms0 IS NOT NULL) n0, round(avg(p.ms0) / 60000.0, 1) min0, sum(coalesce(p.v0, 0)) visits0
FROM c LEFT JOIN m ON m.account_id = c.account_id LEFT JOIN r ON r.account_id = c.account_id LEFT JOIN p ON p.account_id = c.account_id GROUP BY c.k ORDER BY ${by === 'day' ? 'c.k' : 'n DESC'} LIMIT 60`;

/**
 * GET /api/admin/funnel?days=14[&by=source|onboard|link|utm|ref|dev|device|os|devos|day|social|who|quest][&bots=exclude|only|all]: accounts made in the window, grouped (cohorts by
 * `by`, by sign-up day and by device), each milestone's reach and median minutes after sign-up, the quit points of
 * first sessions, the load failures by kind, browser and detail (`fails`), and how many distinct devices made them.
 * Every cohort row also counts the server-raised steps (friend, party, voice, host, guest: FUNNEL.server), the
 * onboarding path the client reported (quick, custom), arrivals on an invite or room link (invite, room) and those whose
 * inviter the server resolved (invited; totals.inviters is how many distinct accounts they came from, never which).
 * Play by day (play_days, raised by the Region: server/standing.js): `played` accounts the server saw in play at all,
 * `pd1`, `pd7` and `pback` those in play on the calendar day (UTC-8) 1, 7 or any later after their sign-up day, over
 * e1, e7 and e1; `n0`, `min0` and `visits0` the accounts in play on their sign-up day, their mean minutes and their
 * visits that day. Unlike d1 and back, which a page load sets, these need play. `by=os|devos` groups by inbound.os.
 * Returns count only accounts old enough: e1 for day 1, e7 for day 7, e30 for day 30. Suspected bots (SUSPECT) are left
 * out unless `bots` is 'all', or are the only rows with 'only'; `suspected` counts them either way. An in-app arrival
 * that went on in the browser counts once, as the arrival it became: `handoff` has how many did (`reopened`), how many
 * of those made a new account there (`continued`), and how many left at the in-app gate (`left`).
 */
export async function adminFunnel(request, env, now = Date.now()) {
  await requireAdmin(request, env);
  const q = new URL(request.url).searchParams;
  const days = Math.max(1, Math.min(90, Number(q.get('days')) || 14)), by = q.get('by') || 'source';
  if (!GROUPS[by]) throw new HttpError(400, 'bad_by');
  const bots = q.get('bots') || 'exclude', keep = KEEP[bots];
  if (!Object.hasOwn(KEEP, bots)) throw new HttpError(400, 'bad_bots');
  const since = now - days * DAY;
  const cohorts = (k) => env.DB.prepare(cohortSql(k, keep)).bind(since, now, DAY);
  const [groups, byDay, byDev, totals, curve, quits, flow] = await env.DB.batch([
    cohorts(by), cohorts('day'), cohorts('dev'),
    env.DB.prepare('SELECT count(*) n, count(DISTINCT device) devices, sum(device IS NULL) nodevice, sum(prior IS NOT NULL) relinked, count(DISTINCT inviter) inviters FROM inbound i WHERE created_at > ? AND ' + keep).bind(since),
    env.DB.prepare('SELECT m.key, count(*) n, sum(m.s = 1) first, group_concat((m.at - i.created_at) / 1000) secs FROM milestones m JOIN inbound i ON i.account_id = m.account_id WHERE i.created_at > ? AND ' + keep + ' GROUP BY m.key').bind(since),
    env.DB.prepare("SELECT coalesce(quit, '(not seen)') quit, count(*) n FROM inbound i WHERE created_at > ? AND " + keep + ' GROUP BY quit ORDER BY n DESC').bind(since),
    env.DB.prepare(`SELECT coalesce(sum(${SUSPECT}), 0) n, coalesce(sum(${SUSPECT} AND i.sus = 'driver'), 0) driver, coalesce(sum(${SUSPECT} AND i.sus = 'cold'), 0) cold, coalesce(sum(${HANDED}), 0) reopened,
      coalesce(sum(i.origin IS NOT NULL), 0) continued, coalesce(sum(i.quit = 'inapp' AND NOT ${HANDED}), 0) gone FROM inbound i WHERE created_at > ?`).bind(since),
  ]);
  const fails = await env.DB.prepare('SELECT quit, coalesce(app, dev, \'?\') k, fail, count(*) n FROM inbound i WHERE created_at > ? AND ' + keep + ' AND quit IN (' + FUNNEL.fails.map(() => '?').join(', ') + ') GROUP BY 1, 2, 3 ORDER BY n DESC LIMIT 60')
    .bind(since, ...FUNNEL.fails).all().catch(() => ({ results: [] }));
  const f = flow.results[0];
  const order = [...FUNNEL.steps, ...FUNNEL.acts.map((a) => 'act:' + a)], got = new Map(curve.results.map((r) => [r.key, r]));
  const median = (s) => {
    const v = String(s || '').split(',').map(Number).filter(Number.isFinite).sort((a, b) => a - b);
    return v.length ? Math.round(v[v.length >> 1] / 6) / 10 : null;
  };
  return json({
    days, by, bots, now,
    totals: totals.results[0],
    suspected: { n: f.n, driver: f.driver, cold: f.cold },
    handoff: { reopened: f.reopened, continued: f.continued, left: f.gone },
    cohorts: groups.results, byDay: byDay.results, byDev: byDev.results,
    curve: order.filter((k) => got.has(k) || FUNNEL.steps.includes(k)).map((k) => ({ key: k, n: got.get(k)?.n ?? 0, first: got.get(k)?.first ?? 0, medianMin: median(got.get(k)?.secs) })),
    quits: quits.results,
    fails: fails.results,
  });
}
