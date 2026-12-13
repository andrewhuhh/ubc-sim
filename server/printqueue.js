// The print review queue (AGA-467): the Mod app's Prints tab. Print listings (server/market.js, k 'print') wait pending,
// unseen by buyers, until staff whose role may 'prints' (STAFF.can) approve or reject them; 'printsRevoke' takes an
// approval back. Each decision is on one image (print_images, by hash), passes staff.js guard (not your own listing, a
// seller ranked below you, the hourly cap) and refuses a seller linked to you by a browser device id (courier.js
// linkedOf), and is written to the audit log, which tells the logs channel. A rejection gives a PRINTQ.reasons reason
// and no offence (a real rule break goes through the poster review's remove). The minute cron closes listings whose
// poster left review's good books and tells staff of a queue left waiting. Buyers report a bought print here too.
import { PRINTQ, REPORT, STAFF, LISTINGS } from '../src/net/protocol.js';
import { HttpError, json, readJson } from './http.js';
import { requireSession } from './session.js';
import { requireRole, guard, audit, target } from './staff.js';
import { linkedOf } from './courier.js';
import { logAnomaly } from './save.js';
import { printQueueAlert, printReportAlert } from './alerts.js';
import { marketOpen, letGo, pullPrint, EDITION_COLS, RESALE } from './market.js';
import { refundPrints } from './marketreverse.js';

const ID = /^[0-9a-f]{16}$/, HASH = /^[0-9a-f]{64}$/;
const page = (request) => Math.max(0, Math.min(1000, Math.floor(Number(new URL(request.url).searchParams.get('page')) || 0)));
const tally = (rows) => Object.fromEntries(rows.map((r) => [r.state, r.n]));

/** A listing's seller history for review: its poster's reports, the seller's other listings by state, their rejections in PRINTQ.history. */
async function history(env, r, now) {
  const [other, rejected] = await Promise.all([
    env.DB.prepare("SELECT state, COUNT(*) AS n FROM market_listings WHERE seller_id = ? AND id != ? AND state IN ('open', 'pending') GROUP BY state").bind(r.seller_id, r.id).all(),
    env.DB.prepare("SELECT COUNT(*) AS n FROM market_listings WHERE seller_id = ? AND state = 'rejected' AND reviewed_at > ?").bind(r.seller_id, now - PRINTQ.history).first('n'),
  ]);
  return { reports: r.reports || 0, others: tally(other.results), rejected };
}

/**
 * GET /api/admin/market/prints?id=: one print listing in any state for its review page (mod/print.html), with the
 * seller, the price, the history the queue shows and, once decided, the reviewer (name and code), when and why. Reads
 * only; deciding is the POST below.
 */
async function adminPrint(env, id, now) {
  if (!ID.test(id)) throw new HttpError(404, 'no_listing');
  const r = await env.DB.prepare(
    "SELECT m.id, m.seller_id, m.item_id AS poster, m.c, m.state, m.why, m.created_at, m.reviewer, m.reviewed_at, a.code, a.name, a.role, p.reports, v.name AS by_name, v.code AS by_code " +
      "FROM market_listings m LEFT JOIN accounts a ON a.id = m.seller_id LEFT JOIN posters p ON p.id = m.item_id LEFT JOIN accounts v ON v.id = m.reviewer WHERE m.id = ? AND m.k = 'print'",
  ).bind(id).first();
  if (!r) throw new HttpError(404, 'no_listing');
  const { seller_id, reviewer, by_name, by_code, ...row } = r;
  const by = reviewer ? (reviewer === 'key' ? { name: 'admin key', code: null } : { name: by_name, code: by_code }) : null;
  return json({ print: { ...row, ...(await history(env, r, now)), by } });
}

/**
 * GET /api/admin/market/prints?state=pending|approved&page=: pending listings oldest first, each with the seller, the
 * price, its poster's reports, the seller's other listings by state and their rejections in PRINTQ.history; or (a role
 * that may printsRevoke) approved images, most reported first, with prints sold and buyer reports. With ?id=, one
 * listing (adminPrint).
 */
export async function adminPrints(request, env, now = Date.now()) {
  const q = new URL(request.url).searchParams, approved = q.get('state') === 'approved';
  await requireRole(request, env, approved ? 'printsRevoke' : 'prints');
  if (q.has('id')) return adminPrint(env, q.get('id'), now);
  const n = page(request);
  if (approved) {
    const focus = q.get('focus');
    const { results } = await env.DB.prepare(
      "SELECT i.hash, i.poster_id, i.at, a.code, a.name, a.role, (SELECT COUNT(*) FROM market_listings m WHERE m.hash = i.hash AND m.k = 'print' AND m.state IN ('sold', 'paid')) AS sold, " +
        "(SELECT COUNT(*) FROM anomalies x WHERE x.kind = 'print_report' AND json_extract(x.detail, '$.hash') = i.hash) AS reports " +
        "FROM print_images i LEFT JOIN accounts a ON a.id = i.account_id WHERE i.state = 'approved' " +
        (focus == null ? '' : "AND i.hash = (SELECT hash FROM market_listings WHERE id = ? AND k IN ('print', ?)) ") +
        'ORDER BY reports DESC, i.at DESC LIMIT ? OFFSET ?',
    ).bind(...(focus == null ? [] : [focus, RESALE]), STAFF.page + 1, n * STAFF.page).all();
    return json({ images: results.slice(0, STAFF.page), page: n, more: results.length > STAFF.page });
  }
  const { results } = await env.DB.prepare(
    "SELECT m.id, m.seller_id, m.item_id AS poster, m.c, m.created_at, a.code, a.name, a.role, p.reports FROM market_listings m LEFT JOIN accounts a ON a.id = m.seller_id " +
      "LEFT JOIN posters p ON p.id = m.item_id WHERE m.k = 'print' AND m.state = 'pending' ORDER BY m.created_at ASC LIMIT ? OFFSET ?",
  ).bind(STAFF.page + 1, n * STAFF.page).all();
  const rows = await Promise.all(results.slice(0, STAFF.page).map(async (r) => {
    const { seller_id, ...row } = r;
    return { ...row, ...(await history(env, r, now)) };
  }));
  return json({ prints: rows, page: n, more: results.length > STAFF.page });
}

/** Refuses a decision on a seller who shares a browser device id with the actor (the Courier caps' link rule). */
async function unlinked(env, actor, sellerId, now) {
  if (actor.key) return;
  if ((await linkedOf(env, actor.id, now)).includes(sellerId)) throw new HttpError(403, 'linked');
}

/**
 * POST /api/admin/market/prints: { action: 'approve', id } opens a pending listing for PRINTQ's listing time and
 * approves its image; { action: 'reject', id, why } (a PRINTQ.reasons key) closes it, gives back the poster's keep and
 * marks the image rejected; { action: 'revoke', hash } (printsRevoke) takes an approved image off the market and blanks
 * every print of it sold (server/posters.js image route, asked with the print's listing), each refunded to its buyer
 * (server/marketreverse.js refundPrints).
 */
export async function adminPrintsAct(request, env, now = Date.now()) {
  const body = await readJson(request);
  const action = body?.action;
  if (action === 'revoke') return revoke(env, await requireRole(request, env, 'printsRevoke'), body, now);
  if (action !== 'approve' && action !== 'reject') throw new HttpError(400, 'bad_action');
  const actor = await requireRole(request, env, 'prints');
  if (typeof body.id !== 'string' || !ID.test(body.id)) throw new HttpError(400, 'bad_id');
  if (action === 'reject' && !Object.hasOwn(PRINTQ.reasons, body.why ?? '')) throw new HttpError(400, 'bad_reason');
  const r = await env.DB.prepare("SELECT * FROM market_listings WHERE id = ? AND k = 'print'").bind(body.id).first();
  if (!r) throw new HttpError(404, 'not_found');
  if (r.state !== 'pending') throw new HttpError(409, 'not_open');
  const acct = await target(env, { id: r.seller_id });
  await guard(env, actor, 'prints', acct, { action: 'print_' + action }, now);
  await unlinked(env, actor, acct.id, now);
  const by = actor.id;
  if (action === 'approve') {
    const live = await env.DB.prepare("SELECT 1 AS y FROM posters WHERE id = ? AND status = 'live' AND image IS NOT NULL").bind(r.item_id).first('y');
    if (!live) throw new HttpError(409, 'gone');
    const [res] = await env.DB.batch([
      env.DB.prepare("UPDATE market_listings SET state = 'open', expires_at = ?, reviewer = ?, reviewed_at = ?, at = ? WHERE id = ? AND state = 'pending'").bind(now + LISTINGS.ttl, by, now, now, r.id),
      env.DB.prepare("INSERT INTO print_images (hash, state, poster_id, account_id, actor, at) SELECT ?, 'approved', ?, ?, ?, ? WHERE changes() = 1 ON CONFLICT(hash) DO UPDATE SET state = 'approved', actor = excluded.actor, at = excluded.at WHERE print_images.state = 'approved'")
        .bind(r.hash, r.item_id, r.seller_id, by, now),
    ]);
    if (!res.meta.changes) throw new HttpError(409, 'not_open');
  } else {
    const [res] = await env.DB.batch([
      env.DB.prepare("UPDATE market_listings SET state = 'rejected', why = ?, reviewer = ?, reviewed_at = ?, settled_at = ?, at = ? WHERE id = ? AND state = 'pending'").bind(body.why, by, now, now, now, r.id),
      env.DB.prepare('UPDATE posters SET keep = MAX(keep - 1, 0) WHERE id = ? AND changes() = 1').bind(r.item_id),
      env.DB.prepare("INSERT INTO print_images (hash, state, poster_id, account_id, why, actor, at) VALUES (?, 'rejected', ?, ?, ?, ?, ?) ON CONFLICT(hash) DO UPDATE SET state = 'rejected', why = excluded.why, actor = excluded.actor, at = excluded.at WHERE print_images.state != 'revoked'")
        .bind(r.hash, r.item_id, r.seller_id, body.why, by, now),
    ]);
    if (!res.meta.changes) throw new HttpError(409, 'not_open');
  }
  await audit(env, actor, 'print_' + action, acct.id, { listing: r.id, c: r.c, why: body.why }, now);
  return json({ ok: true, id: r.id, state: action === 'approve' ? 'open' : 'rejected' });
}

async function revoke(env, actor, body, now) {
  if (typeof body.hash !== 'string' || !HASH.test(body.hash)) throw new HttpError(400, 'bad_hash');
  const img = await env.DB.prepare("SELECT * FROM print_images WHERE hash = ? AND state = 'approved'").bind(body.hash).first();
  if (!img) throw new HttpError(409, 'not_open');
  const acct = await target(env, { id: img.account_id });
  await guard(env, actor, 'printsRevoke', acct, { action: 'print_revoke' }, now);
  await unlinked(env, actor, acct.id, now);
  const res = await env.DB.prepare("UPDATE print_images SET state = 'revoked', actor = ?, at = ? WHERE hash = ? AND state = 'approved'").bind(actor.id, now, body.hash).run();
  if (!res.meta.changes) throw new HttpError(409, 'not_open');
  const { results } = await env.DB.prepare("SELECT * FROM market_listings WHERE hash = ? AND k = 'print' AND state IN ('pending', 'open')").bind(body.hash).all();
  for (const r of results) await pullPrint(env, r, 'revoked', now);
  const sold = await env.DB.prepare("SELECT COUNT(*) AS n FROM market_listings WHERE hash = ? AND k = 'print' AND state IN ('sold', 'paid')").bind(body.hash).first('n');
  const { refunded } = await refundPrints(env, actor, { hash: body.hash }, now);
  await audit(env, actor, 'print_revoke', acct.id, { sold, refunded }, now);
  return json({ ok: true, hash: body.hash, sold, refunded });
}

/**
 * A print bought from listing m of that poster, while it may still show it: { no, of, by } (its number in the edition,
 * the edition's size and the artist's name), or null once staff revoked the image it sold or when the listing isn't a
 * sold print of that poster (server/posters.js image route, asked with ?m=).
 */
export async function printOf(env, poster, m) {
  if (typeof m !== 'string' || !ID.test(m)) return null;
  const r = await env.DB.prepare("SELECT i.state, m.sold_at, a.name, a.code, " + EDITION_COLS + " FROM market_listings m LEFT JOIN print_images i ON i.hash = m.hash LEFT JOIN accounts a ON a.id = m.seller_id WHERE m.id = ? AND m.k = 'print' AND m.item_id = ?").bind(m, poster).first();
  if (!r || r.state === 'revoked') return null;
  return { no: r.sold_at ? r.ed_no : 0, of: PRINTQ.edition, by: r.name || r.code || '' };
}

/**
 * POST /api/market/report { id, reason, note? }: the buyer of print listing `id` (a first sale or a resale, reported against its artist) reports it, with a REPORT.reasons
 * reason, once per print. It is an anomaly (kind print_report) the Prints tab counts against its image, and the logs
 * channel hears of it.
 */
export async function reportPrint(request, env, now = Date.now()) {
  if (!marketOpen(env)) throw new HttpError(404, 'closed');
  const { accountId: me } = await requireSession(env, request);
  const body = await readJson(request);
  if (typeof body?.id !== 'string' || !ID.test(body.id)) throw new HttpError(400, 'bad_id');
  if (!Object.hasOwn(REPORT.reasons, body.reason ?? '')) throw new HttpError(400, 'bad_reason');
  const note = typeof body.note === 'string' ? body.note.trim().slice(0, REPORT.noteMax) : '';
  if (body.reason === 'other' && !note) throw new HttpError(400, 'note');
  const r = await env.DB.prepare("SELECT id, seller_id, hash, k, item FROM market_listings WHERE id = ? AND k IN ('print', ?) AND buyer_id = ?").bind(body.id, RESALE, me).first();
  if (!r) throw new HttpError(404, 'not_found');
  if (r.k === RESALE) r.seller_id = (await env.DB.prepare('SELECT seller_id FROM market_listings WHERE id = ?').bind(JSON.parse(r.item).m).first('seller_id')) || r.seller_id;
  const again = await env.DB.prepare("SELECT 1 AS y FROM anomalies WHERE account_id = ? AND kind = 'print_report' AND json_extract(detail, '$.listing') = ?").bind(me, r.id).first('y');
  if (again) return json({ ok: true, again: true });
  await logAnomaly(env, me, { kind: 'print_report', detail: { about: r.seller_id, listing: r.id, hash: r.hash, reason: body.reason, note } }, now);
  await printReportAlert(env, r.seller_id, body.reason, r.id);
  return json({ ok: true });
}

/**
 * The minute cron (server/index.js): closes print listings left returning, takes down pending and open ones whose
 * poster is no longer live (hidden or removed by review, or gone), and tells the logs channel when the oldest pending
 * listing has waited PRINTQ.waiting (server/alerts.js printQueueAlert holds repeats for PRINTQ.alertMs).
 */
export async function tickPrints(env, now = Date.now()) {
  let due;
  try {
    due = await env.DB.prepare(
      "SELECT m.* FROM market_listings m LEFT JOIN posters p ON p.id = m.item_id WHERE m.k = 'print' AND (m.state = 'returning' OR (m.state IN ('pending', 'open') AND (p.id IS NULL OR p.status != 'live' OR p.image IS NULL))) LIMIT 50",
    ).all();
  } catch (e) {
    if (/no such (table|column)/i.test(String(e?.message))) return;
    throw e;
  }
  for (const r of due.results) {
    if (r.state === 'returning') await letGo(env, r, now);
    else await pullPrint(env, r, 'poster', now);
  }
  const q = await env.DB.prepare("SELECT COUNT(*) AS n, MIN(created_at) AS oldest FROM market_listings WHERE k = 'print' AND state = 'pending'").first();
  if (q?.n && now - q.oldest >= PRINTQ.waiting) await printQueueAlert(env, q.n, q.oldest, now);
}
