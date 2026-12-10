// Server tops, the weekly newsletter (migration 0037, TOPS in src/net/protocol.js, the week in src/net/topsclock.js).
// The Worker's cron (tickTops, every minute) freezes each week into a numbered issue at its end, writes the midweek tally
// at TOPS.tallyDay, and announces both to every room (server/news.js broadcast); the browser reads the stored snapshots
// (GET /api/newsletter) and nothing ranks players per request, except the Live view, rebuilt at most every TOPS.liveMs.
// Boards: richest now (saves.worth) and ever (worth_peak); the week's casino net from table_moves (casino tables and coin
// flip duels; e-transfers, key 'xfer:', are not casino), best and the biggest loss, which is anonymous and only a real
// loss; the week's catches (player_stats 'zone:*' over the week's tops_marks); the biggest, smallest and rarest fish
// on record (fish_records, marked when set this week); and each race's fastest time set this week (race_records, the
// course's current layout). Everyone tied at a shown value is shown. Staff, banned, bot (funnel: no inbound row once the
// funnel ran) and hidden (POST /api/newsletter/me) accounts are on no board; guests show by name, never by code.
// The cron also watches two all-time records, the richest ever and the biggest fish, and a new holder goes to room news.
import { TOPS, STAFF } from '../src/net/protocol.js';
import { weekStart, weekKey, keyStart, weekEnd, tallyAt } from '../src/net/topsclock.js';
import { COURSES } from '../src/activities/races/coursedata.js';
import { course } from '../src/activities/races/racerules.js';
import { HttpError, json, readJson } from './http.js';
import { requireSession } from './session.js';
import { requireAdmin } from './staff.js';
import { adminAlert } from './alerts.js';
import { broadcast, recordEvent, announce } from './news.js';
import { presence } from './social.js';
import { generatedName } from '../src/net/autoname.js';
import { weekPicks } from './newsphotos.js';

const ROLES = STAFF.roles.map((r) => "'" + r + "'").join(', ');
/** Rows fetched per board before ties are cut; a tie wider than this is cut at it. */
const FETCH = 200;
const NAME = (r) => String(r.name || '').trim() || generatedName(r.aid);
const STARTED = "account_id = ''";

/** The SQL condition for an account (alias a) that may be on a board at ?1 (now). */
const eligible = (a) => `${a}.tops_hidden = 0 AND coalesce(${a}.role, '') NOT IN (${ROLES})
  AND NOT EXISTS (SELECT 1 FROM bans b WHERE b.account_id = ${a}.id AND b.kind = 'ban' AND b.lifted_at IS NULL AND (b.expires_at IS NULL OR b.expires_at > ?1))
  AND (EXISTS (SELECT 1 FROM inbound i WHERE i.account_id = ${a}.id) OR ${a}.created_at < (SELECT coalesce(min(created_at), 9e15) FROM inbound))`;

/**
 * The top TOPS.top places of rows sorted best first ({ v, ... }), with everyone tied at a shown value, as
 * { rows: [{ rank, name, v, ... }], more? } (more: tied rows past TOPS.cap). Ties share a rank (1, 1, 3).
 */
export function ties(rows, top = TOPS.top, cap = TOPS.cap) {
  if (!rows.length) return { rows: [] };
  let k = Math.min(top, rows.length);
  const cut = rows[k - 1].v;
  while (k < rows.length && rows[k].v === cut) k++;
  const out = [];
  for (let i = 0; i < k; i++) out.push({ ...rows[i], rank: i && rows[i].v === rows[i - 1].v ? out[i - 1].rank : i + 1 });
  return out.length > cap ? { rows: out.slice(0, cap), more: out.length - cap } : { rows: out };
}

const all = (env, sql, ...args) => env.DB.prepare(sql).bind(...args).all().then((r) => r.results);
const started = (env, week) => env.DB.prepare(`SELECT 1 FROM tops_marks WHERE week = ? AND ${STARTED}`).bind(week).first();

/** Richest by a saves column ('worth' now, 'worth_peak' ever). */
async function richest(env, col, now) {
  const rows = await all(env, `SELECT a.id aid, a.name, s.${col} v FROM saves s JOIN accounts a ON a.id = s.account_id WHERE s.${col} > 0 AND ${eligible('a')} ORDER BY s.${col} DESC, a.name LIMIT ?2`, now, FETCH);
  return rows.map((r) => ({ name: NAME(r), v: r.v }));
}

/** The casino boards for [from, to): the net winners, and the biggest net loss as { c, n } (cents lost, players at it) or null. */
async function casino(env, from, to, now) {
  const rows = await all(env, `WITH w AS (SELECT account_id, SUM(c) v FROM table_moves WHERE at >= ?2 AND at < ?3 AND key NOT LIKE 'xfer:%' GROUP BY account_id)
    SELECT a.id aid, a.name, w.v FROM w JOIN accounts a ON a.id = w.account_id WHERE w.v != 0 AND ${eligible('a')} ORDER BY w.v DESC, a.name`, now, from, to);
  const best = rows.filter((r) => r.v > 0).map((r) => ({ name: NAME(r), v: r.v }));
  const worst = rows.length ? rows[rows.length - 1].v : 0;
  return { best, loss: worst < 0 ? { c: -worst, n: rows.filter((r) => r.v === worst).length } : null };
}

/** A week's catches: lifetime counts at its end (the next week's marks `end`, or now when null) less those at its start. */
async function catches(env, week, end, now) {
  const at = end ? `SELECT account_id, n FROM tops_marks WHERE week = ?3 AND account_id != ''` : `SELECT account_id, SUM(n) n FROM player_stats WHERE stat LIKE 'zone:%' GROUP BY account_id`;
  const rows = await all(env, `WITH e AS (${at}) SELECT a.id aid, a.name, e.n - coalesce(m.n, 0) v FROM e JOIN accounts a ON a.id = e.account_id
    LEFT JOIN tops_marks m ON m.week = ?2 AND m.account_id = e.account_id WHERE e.n - coalesce(m.n, 0) > 0 AND ${eligible('a')} ORDER BY v DESC, a.name LIMIT ?4`, now, week, end || '', FETCH);
  return rows.map((r) => ({ name: NAME(r), v: r.v }));
}

/** The biggest, smallest and rarest fish on record across every spot, each with every tied holder; fresh when set in [from, to). */
async function fish(env, from, to, now) {
  const rows = await all(env, `SELECT r.kind, r.item, r.kg, r.shiny, r.score, r.at, a.id aid, a.name FROM fish_records r JOIN accounts a ON a.id = r.account_id WHERE ${eligible('a')} ORDER BY r.score DESC, r.at`, now);
  return ['big', 'small', 'rare'].map((kind) => {
    const mine = rows.filter((r) => r.kind === kind);
    const best = mine.filter((r) => r.score === mine[0].score).slice(0, TOPS.cap);
    return { id: kind, rows: best.map((r) => ({ rank: 1, name: NAME(r), item: r.item, kg: r.kg, ...(r.shiny ? { shiny: 1 } : {}), ...(r.at >= from && r.at < to ? { fresh: 1 } : {}) })) };
  });
}

/** Each course's fastest time set in [from, to) on its current layout, with every racer tied at it. */
async function races(env, from, to, now) {
  const keys = COURSES.map((c) => [c.id, course(c.id)?.version]).filter(([, v]) => v).map(([id, v]) => id + ':' + v);
  if (!keys.length) return [];
  const rows = await all(env, `SELECT r.route, r.ms, a.id aid, a.name FROM race_records r JOIN accounts a ON a.id = r.account_id
    WHERE r.at >= ?2 AND r.at < ?3 AND (r.route || ':' || r.version) IN (${keys.map((_, i) => '?' + (i + 4)).join(', ')}) AND ${eligible('a')} ORDER BY r.ms, r.at`, now, from, to, ...keys);
  const out = [];
  for (const c of COURSES) {
    const mine = rows.filter((r) => r.route === c.id);
    if (mine.length) out.push({ route: c.id, ms: mine[0].ms, rows: mine.filter((r) => r.ms === mine[0].ms).slice(0, TOPS.cap).map((r) => ({ name: NAME(r) })) });
  }
  return out;
}

/**
 * The snapshot of the week starting at `start`: kind 'issue' or 'tally' (every board) or 'live' (the week so far and
 * richest now, without the all-time boards). A closed week (the next week's marks exist) counts catches to those marks.
 * { v: 1, kind, week, from, to, at, sections: [{ id, rows, more? } | { id: 'loss', c, n } | { id: 'race', routes } | { id: 'photos', rows: [{ id, name, caption? }] }] }.
 * 'photos' is the week's newsletter photos staff picked (server/newsphotos.js), credited by name, in the order picked.
 */
export async function snapshot(env, start, kind, now = Date.now()) {
  const week = weekKey(start), end = weekEnd(start), to = Math.min(end, now);
  const next = end <= now ? weekKey(end) : null;
  const closed = next && (await started(env, next));
  const [rich, peak, cas, caught, records, race, picks] = await Promise.all([
    richest(env, 'worth', now), kind === 'live' ? null : richest(env, 'worth_peak', now), casino(env, start, to, now),
    catches(env, week, closed ? next : null, now), kind === 'live' ? null : fish(env, start, to, now), races(env, start, to, now), weekPicks(env, week, now),
  ]);
  const board = (id, rows) => ({ id, ...ties(rows) });
  const sections = [board('rich', rich), ...(peak ? [board('peak', peak)] : []), board('casino', cas.best), ...(cas.loss ? [{ id: 'loss', ...cas.loss }] : []),
    board('fish', caught), ...(records || []).filter((s) => s.rows.length), ...(race.length ? [{ id: 'race', routes: race }] : []),
    ...(picks.length ? [{ id: 'photos', rows: picks.map((r) => ({ id: r.id, name: NAME(r), ...(r.caption ? { caption: r.caption } : {}) })) }] : [])];
  return { v: 1, kind, week, from: start, to: end, at: now, sections };
}

const stored = (row) => (row ? { ...JSON.parse(row.body), ...(row.n ? { n: row.n } : {}) } : null);
const rowOf = (env, week, kind) => env.DB.prepare('SELECT week, kind, n, body, at FROM newsletter WHERE week = ? AND kind = ?').bind(week, kind).first();

/** Stores a week's issue (numbered next) or tally and returns it; null when one is there and `replace` is off. */
async function publish(env, start, kind, now, replace = false) {
  const snap = await snapshot(env, start, kind, now);
  const sql = kind !== 'issue' ? `INSERT INTO newsletter (week, kind, body, at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT (week, kind) DO ${replace ? 'UPDATE SET body = excluded.body, at = excluded.at' : 'NOTHING'}`
    : replace ? 'UPDATE newsletter SET body = ?3, at = ?4 WHERE week = ?1 AND kind = ?2'
    : 'INSERT INTO newsletter (week, kind, n, body, at) SELECT ?1, ?2, coalesce(max(n), 0) + 1, ?3, ?4 FROM newsletter WHERE n IS NOT NULL ON CONFLICT DO NOTHING';
  const r = await env.DB.prepare(sql).bind(snap.week, kind, JSON.stringify(snap), now).run();
  return r.meta.changes ? stored(await rowOf(env, snap.week, kind)) : null;
}

/** Writes the week's start marks (every account's lifetime catches now) unless they are there. */
async function mark(env, week) {
  if (await started(env, week)) return;
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO tops_marks (week, account_id, n) SELECT ?1, account_id, SUM(n) FROM player_stats WHERE stat LIKE 'zone:%' GROUP BY account_id ON CONFLICT DO NOTHING`).bind(week),
    env.DB.prepare(`INSERT INTO tops_marks (week, account_id, n) VALUES (?1, '', 0) ON CONFLICT DO NOTHING`).bind(week),
  ]);
}

const issueNews = (snap) => ({ kind: 'issue', n: snap.n ?? 0, ...(snap.kind === 'tally' ? { tally: 1 } : {}) });

/** The all-time records: a new holder of the richest ever, or any bigger fish, goes to room news where the holder is. */
async function records(env, now) {
  const rich = await env.DB.prepare(`SELECT a.id, s.worth_peak v, NULL item FROM saves s JOIN accounts a ON a.id = s.account_id WHERE s.worth_peak > 0 AND ${eligible('a')} ORDER BY s.worth_peak DESC LIMIT 1`).bind(now).first();
  const big = await env.DB.prepare(`SELECT a.id, r.kg v, r.item FROM fish_records r JOIN accounts a ON a.id = r.account_id WHERE r.kind = 'big' AND ${eligible('a')} ORDER BY r.kg DESC, r.at LIMIT 1`).bind(now).first();
  const out = [];
  for (const [kind, top] of [['rich', rich], ['fish', big]]) {
    if (!top) continue;
    const was = await env.DB.prepare('SELECT account_id, v FROM tops_records WHERE kind = ?').bind(kind).first();
    if (was && was.account_id === top.id && was.v === top.v) continue;
    await env.DB.prepare('INSERT INTO tops_records (kind, account_id, v, item, at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (kind) DO UPDATE SET account_id = excluded.account_id, v = excluded.v, item = excluded.item, at = excluded.at')
      .bind(kind, top.id, top.v, top.item ?? null, now).run();
    if (!was || top.v <= was.v || (kind === 'rich' && was.account_id === top.id)) continue;
    out.push(recordEvent(top.id, kind, top.v, top.item));
  }
  for (const e of out) {
    const room = await presence(env).where(e.account).then((w) => w?.room, () => null);
    if (room) await announce(env, room, [e]);
  }
  return out;
}

/**
 * Every minute (server/index.js): this week's start marks, last week's issue if it isn't out (only for a week whose
 * start was marked), this week's tally once it is due, and the all-time records. Returns the snapshots it published
 * and the record events. Before migration 0037 it does nothing.
 */
export async function tickTops(env, now = Date.now()) {
  try {
    const start = weekStart(now), prev = weekStart(start - 1);
    await mark(env, weekKey(start));
    const out = [];
    if (await started(env, weekKey(prev))) out.push(await publish(env, prev, 'issue', now));
    if (now >= tallyAt(start)) out.push(await publish(env, start, 'tally', now));
    const fresh = out.filter(Boolean);
    if (fresh.length) await env.DB.prepare('DELETE FROM tops_marks WHERE week < ?').bind(weekKey(prev)).run();
    for (const s of fresh) await broadcast(env, issueNews(s));
    return { published: fresh, records: await records(env, now) };
  } catch (e) {
    if (/no such (table|column)/i.test(String(e?.message))) return { published: [], records: [] };
    throw e;
  }
}

/**
 * GET /api/newsletter: { now, issue (the latest), tally (this week's, once out), issues: [[n, week, at]] (the last
 * TOPS.past) }; ?n= reads one issue as { issue }.
 */
export async function getNewsletter(request, env, now = Date.now()) {
  const q = new URL(request.url).searchParams;
  if (q.has('n')) {
    const n = Math.round(Number(q.get('n')));
    const row = Number.isSafeInteger(n) && (await env.DB.prepare("SELECT n, body FROM newsletter WHERE kind = 'issue' AND n = ?").bind(n).first());
    if (!row) throw new HttpError(404, 'not_found');
    return json({ issue: stored(row) }, 200, { 'Cache-Control': 'public, max-age=300' });
  }
  const list = await all(env, "SELECT n, week, at FROM newsletter WHERE kind = 'issue' ORDER BY n DESC LIMIT ?1", TOPS.past);
  const [latest, tally] = await Promise.all([
    list.length ? env.DB.prepare("SELECT n, body FROM newsletter WHERE kind = 'issue' AND n = ?").bind(list[0].n).first() : null,
    rowOf(env, weekKey(weekStart(now)), 'tally'),
  ]);
  return json({ now, issue: stored(latest), tally: stored(tally), issues: list.map((r) => [r.n, r.week, r.at]) }, 200, { 'Cache-Control': 'public, max-age=30' });
}

/** GET /api/newsletter/live: { now, live }, this week so far, rebuilt when the stored copy is older than TOPS.liveMs. */
export async function getLive(request, env, now = Date.now()) {
  const start = weekStart(now), week = weekKey(start);
  const row = await rowOf(env, week, 'live');
  if (row && now - row.at < TOPS.liveMs && now >= row.at) return json({ now, live: stored(row) }, 200, { 'Cache-Control': 'public, max-age=60' });
  await mark(env, week);
  const snap = await snapshot(env, start, 'live', now);
  await env.DB.prepare(`INSERT INTO newsletter (week, kind, body, at) VALUES (?1, 'live', ?2, ?3) ON CONFLICT (week, kind) DO UPDATE SET body = excluded.body, at = excluded.at`).bind(week, JSON.stringify(snap), now).run();
  return json({ now, live: snap }, 200, { 'Cache-Control': 'public, max-age=60' });
}

/** GET /api/newsletter/me: { hidden }. POST { hidden }: off (or back on) every board from the next snapshot. */
export async function newsletterMe(request, env) {
  const { accountId } = await requireSession(env, request);
  if (request.method === 'POST') {
    const body = await readJson(request);
    if (typeof body?.hidden !== 'boolean') throw new HttpError(400, 'bad_hidden');
    await env.DB.prepare('UPDATE accounts SET tops_hidden = ? WHERE id = ?').bind(body.hidden ? 1 : 0, accountId).run();
  }
  const row = await env.DB.prepare('SELECT tops_hidden FROM accounts WHERE id = ?').bind(accountId).first();
  return json({ hidden: !!row?.tops_hidden }, 200, { 'Cache-Control': 'no-store' });
}

/** A week start from a key in a request (null when absent); 400 for a malformed or future week. */
function weekArg(v, now) {
  if (v == null || v === '') return null;
  const s = keyStart(v);
  if (s == null || weekKey(s) !== v || s > now) throw new HttpError(400, 'bad_week');
  return s;
}

/** GET /api/admin/newsletter[?week=YYYY-MM-DD]: the week's stored issue and tally and a fresh preview (default: this week so far). */
export async function adminNewsletter(request, env, now = Date.now()) {
  await requireAdmin(request, env);
  const start = weekArg(new URL(request.url).searchParams.get('week'), now) ?? weekStart(now), week = weekKey(start);
  const [issue, tally, preview] = await Promise.all([rowOf(env, week, 'issue'), rowOf(env, week, 'tally'), snapshot(env, start, 'issue', now)]);
  return json({ week, issue: stored(issue), tally: stored(tally), preview }, 200, { 'Cache-Control': 'no-store' });
}

/**
 * POST /api/admin/newsletter { act, week? }: 'publish' stores and announces a week's issue (default last week; this
 * week publishes it so far) unless it is out (409 exists); 'rebuild' recomputes a stored issue in place, keeping its
 * number, and announces nothing; 'tally' rewrites this week's tally now and announces it.
 */
export async function adminPublish(request, env, now = Date.now()) {
  const actor = await requireAdmin(request, env);
  const body = await readJson(request);
  const act = body?.act, here = weekStart(now);
  await mark(env, weekKey(here));
  if (act === 'tally') {
    const tally = await publish(env, here, 'tally', now, true);
    await broadcast(env, issueNews(tally));
    await adminAlert(env, actor, 'Newsletter tally rewritten', { week: weekKey(here) });
    return json({ tally });
  }
  if (act !== 'publish' && act !== 'rebuild') throw new HttpError(400, 'bad_act');
  const start = weekArg(body.week, now) ?? weekStart(here - 1);
  if (act === 'rebuild') {
    if (!(await rowOf(env, weekKey(start), 'issue'))) throw new HttpError(404, 'not_found');
    const rebuilt = await publish(env, start, 'issue', now, true);
    await adminAlert(env, actor, 'Newsletter rebuilt', { week: weekKey(start) });
    return json({ issue: rebuilt });
  }
  const issue = await publish(env, start, 'issue', now);
  if (!issue) throw new HttpError(409, 'exists');
  await broadcast(env, issueNews(issue));
  await adminAlert(env, actor, 'Newsletter published', { week: weekKey(start) });
  return json({ issue });
}
