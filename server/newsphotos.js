// Newsletter photos (AGA-542): a player sends a photo from the Photos app (ui/phone/newsphoto.js) for the week's "Photos
// of the week", staff pick up to NEWSPHOTO.picks of them in the gallery (mod/photos.html, ui/modphotos.js) and the
// week's issue carries the picks (server/tops.js snapshot, section 'photos'). The image bytes live in D1 like a
// poster's: a BLOB in the newsletter_photos row (migration 0063), checked by server/posters.js imageOf (WebP or JPEG, its
// real size from the header) and capped at NEWSPHOTO.bytes. Sending needs an account past the new-player window and
// NEWSPHOTO.age old, not muted, banned or timed out (requireSession refuses those), signed in when its session is on a
// VPN (server/vpn.js), and with no offence in NEWSPHOTO.clean; it sends NEWSPHOTO.week a TOPS week across the accounts
// linked to it by a browser device id (courier.js linkedOf) and one per NEWSPHOTO.gap. The caption goes through safeText
// and the chat filter: a slur or harassment is refused (an offence only when it was disguised, server/offences.js),
// links are refused and swears masked. Each new photo, a withdrawal after a pick and a report go to #ops as needs-action
// lines (server/alerts.js); picks, unpicks and rejects are staff actions (server/staff.js audit, the logs channel).
import { NEWSPHOTO, REPORT, CHAT, safeText, staffCan } from '../src/net/protocol.js';
import { weekStart, weekKey, weekEnd } from '../src/net/topsclock.js';
import { hasSlur, harass, hasLink, maskProfanity } from '../src/net/chatfilter.js';
import { HttpError, json, readJson } from './http.js';
import { requireSession } from './session.js';
import { requireRole, guard, audit, target } from './staff.js';
import { imageOf } from './posters.js';
import { linkedOf } from './courier.js';
import { chatEvaded } from './offences.js';
import { offend } from './autoban.js';
import { chatOpenAt } from './chatguard.js';
import { logAnomaly } from './save.js';
import { photoAlert } from './alerts.js';

const ID = /^[0-9a-f]{16}$/;
/** Never-picked images are cleared once their week started this long before the current one. */
const KEEP_WEEKS = 2;
const thisWeek = (now) => weekKey(weekStart(now));
const newId = () => [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('');

/** Base64 to bytes, or null when it isn't base64 or decodes past NEWSPHOTO.bytes. */
function unbase64(s) {
  if (typeof s !== 'string' || s.length > Math.ceil((NEWSPHOTO.bytes * 4) / 3) + 4) return null;
  try {
    return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

/**
 * Why the session's account may not send a photo now, or null: 'muted', 'new' (inside the new-player window or under
 * NEWSPHOTO.age), 'vpn' (a guest whose session is on a VPN), 'offence' (one in NEWSPHOTO.clean), 'week' (NEWSPHOTO.week
 * this week across linked accounts) or 'hour' (one in the last NEWSPHOTO.gap). Also { left, next }: photos left this
 * week and, for 'week' and 'hour', when it opens again.
 */
export async function standing(env, s, now = Date.now()) {
  const row = await env.DB.prepare('SELECT email, created_at FROM accounts WHERE id = ?').bind(s.accountId).first();
  if (!row) throw new HttpError(401, 'no_session');
  const ids = await linkedOf(env, s.accountId, now), week = thisWeek(now);
  const [sent, last, offence] = await Promise.all([
    env.DB.prepare('SELECT COUNT(*) AS n FROM newsletter_photos WHERE week = ? AND account_id IN (' + ids.map(() => '?').join(', ') + ')').bind(week, ...ids).first('n'),
    env.DB.prepare('SELECT MAX(created_at) AS at FROM newsletter_photos WHERE account_id = ?').bind(s.accountId).first('at'),
    env.DB.prepare("SELECT 1 AS y FROM offences WHERE account_id = ? AND kind != 'report' AND cleared_at IS NULL AND at > ? LIMIT 1").bind(s.accountId, now - NEWSPHOTO.clean).first('y'),
  ]);
  const left = Math.max(0, NEWSPHOTO.week - sent);
  const why = s.mute ? 'muted'
    : now - row.created_at < NEWSPHOTO.age || now < chatOpenAt(row, s.vpn) ? 'new'
    : s.vpn && !row.email ? 'vpn'
    : offence ? 'offence'
    : !left ? 'week'
    : last != null && now - last < NEWSPHOTO.gap ? 'hour' : null;
  const next = why === 'week' ? weekEnd(weekStart(now)) : why === 'hour' ? last + NEWSPHOTO.gap : null;
  return { why, left, ...(next ? { next } : {}) };
}

/**
 * A caption as it may be shown: safeText, at most NEWSPHOTO.caption characters (400 too_long past it), swears masked.
 * A slur or harassment is refused (422 caption_blocked), recording an offence only when the filter's folding caught a
 * disguise (server/offences.js chatEvaded); a link is refused (422 no_links).
 */
async function vetCaption(env, accountId, raw, now) {
  if (raw == null || raw === '') return '';
  if (typeof raw !== 'string') throw new HttpError(400, 'bad_caption');
  const text = safeText(raw);
  if ([...text].length > NEWSPHOTO.caption) throw new HttpError(400, 'too_long', { max: NEWSPHOTO.caption });
  if (hasSlur(text)) {
    await chatEvaded(env, {}, accountId, 'photo', text, now);
    throw new HttpError(422, 'caption_blocked');
  }
  if (harass(text)) {
    await chatEvaded(env, {}, accountId, 'photo', text, now, 'harass');
    throw new HttpError(422, 'caption_blocked');
  }
  if (hasLink(text)) throw new HttpError(422, 'no_links');
  return maskProfanity(text);
}

/** A row as its owner sees it. */
const mine = (r) => ({ id: r.id, state: r.state, caption: r.caption, week: r.week, at: r.created_at, ...(r.unpick ? { unpick: true } : {}) });

/**
 * GET /api/photos/mine: whether the account may send a photo now ({ can: true } or { can: false, why, next? }), how many
 * it has left this week, and its photos sent in the last two weeks, newest first.
 */
export async function myPhotos(request, env, now = Date.now()) {
  const s = await requireSession(env, request);
  const [st, { results }] = await Promise.all([
    standing(env, s, now),
    env.DB.prepare('SELECT id, state, caption, week, unpick, created_at FROM newsletter_photos WHERE account_id = ? AND created_at > ? ORDER BY created_at DESC LIMIT 20').bind(s.accountId, now - KEEP_WEEKS * 7 * 86400e3).all(),
  ]);
  const { why, ...rest } = st;
  return json({ can: !why, ...(why ? { why } : {}), ...rest, photos: results.map(mine) });
}

/**
 * POST /api/photos { image, caption?, consent: true }: sends a photo for this week. 400 consent without the consent,
 * 403 not_eligible { why, next? } (standing), 400 bad_image, then the caption's refusals (vetCaption). Answers 201 with
 * the photo. The #ops channel gets the image, the player, the caption and the gallery link.
 */
export async function submitPhoto(request, env, now = Date.now()) {
  const s = await requireSession(env, request);
  const body = await readJson(request);
  if (body?.consent !== true) throw new HttpError(400, 'consent');
  const st = await standing(env, s, now);
  if (st.why) throw new HttpError(403, 'not_eligible', { why: st.why, ...(st.next ? { next: st.next } : {}) });
  const bytes = unbase64(body.image), size = bytes && bytes.length <= NEWSPHOTO.bytes ? imageOf(bytes) : null;
  if (!size || size.w < 1 || size.h < 1 || size.w > NEWSPHOTO.w || size.h > NEWSPHOTO.h) throw new HttpError(400, 'bad_image');
  const caption = await vetCaption(env, s.accountId, body.caption, now);
  const id = newId(), week = thisWeek(now), ids = await linkedOf(env, s.accountId, now);
  const res = await env.DB.prepare(
    'INSERT INTO newsletter_photos (id, account_id, week, image, mime, w, h, caption, created_at) SELECT ?, ?, ?, ?, ?, ?, ?, ?, ? ' +
      'WHERE (SELECT COUNT(*) FROM newsletter_photos WHERE week = ? AND account_id IN (' + ids.map(() => '?').join(', ') + ')) < ? ' +
      'AND NOT EXISTS (SELECT 1 FROM newsletter_photos WHERE account_id = ? AND created_at > ?)',
  ).bind(id, s.accountId, week, bytes.buffer, size.type, size.w, size.h, caption, now, week, ...ids, NEWSPHOTO.week, s.accountId, now - NEWSPHOTO.gap).run();
  if (!res.meta.changes) throw new HttpError(403, 'not_eligible', { why: 'hour' });
  await sweep(env, now);
  const acct = await env.DB.prepare('SELECT id, name, code FROM accounts WHERE id = ?').bind(s.accountId).first();
  await photoAlert(env, 'new', acct, { id, caption }, new URL(request.url).origin);
  return json({ photo: mine({ id, state: 'pending', caption, week, created_at: now }) }, 201);
}

/** Clears the images of photos never picked whose week is KEEP_WEEKS gone (the rows stay for the limits and the audit). */
async function sweep(env, now) {
  const old = weekKey(weekStart(weekStart(now) - (KEEP_WEEKS - 1) * 7 * 86400e3 - 1));
  await env.DB.prepare("UPDATE newsletter_photos SET image = NULL WHERE week < ? AND state != 'picked' AND image IS NOT NULL").bind(old).run();
}

/**
 * POST /api/photos/withdraw { id }: the owner takes a photo back. A pending one is withdrawn at once and its image
 * cleared; a picked one is flagged for staff to unpick (unpick: true) and #ops is told, and it stays in the week until
 * they do. 409 not_open for any other state.
 */
export async function withdrawPhoto(request, env, now = Date.now()) {
  const s = await requireSession(env, request);
  const body = await readJson(request);
  if (typeof body?.id !== 'string' || !ID.test(body.id)) throw new HttpError(400, 'bad_id');
  const r = await env.DB.prepare('SELECT id, state, unpick, caption FROM newsletter_photos WHERE id = ? AND account_id = ?').bind(body.id, s.accountId).first();
  if (!r) throw new HttpError(404, 'not_found');
  if (r.state === 'pending') {
    const res = await env.DB.prepare("UPDATE newsletter_photos SET state = 'withdrawn', image = NULL WHERE id = ? AND state = 'pending'").bind(r.id).run();
    if (!res.meta.changes) throw new HttpError(409, 'not_open');
    return json({ id: r.id, state: 'withdrawn' });
  }
  if (r.state !== 'picked') throw new HttpError(409, 'not_open');
  if (!r.unpick) {
    const res = await env.DB.prepare("UPDATE newsletter_photos SET unpick = 1 WHERE id = ? AND state = 'picked' AND unpick = 0").bind(r.id).run();
    if (res.meta.changes) {
      const acct = await env.DB.prepare('SELECT id, name, code FROM accounts WHERE id = ?').bind(s.accountId).first();
      await photoAlert(env, 'unpick', acct, { id: r.id }, new URL(request.url).origin);
    }
  }
  return json({ id: r.id, state: 'picked', unpick: true });
}

/**
 * GET /api/photos/:id: a photo's image while it is pending (for its #ops line) or picked (the newsletter). The id is 64
 * random bits, known only to its owner, #ops and staff until it is picked.
 */
async function photoImage(request, env, id) {
  const r = await env.DB.prepare("SELECT image, mime, state FROM newsletter_photos WHERE id = ? AND state IN ('pending', 'picked') AND image IS NOT NULL").bind(id).first();
  if (!r) throw new HttpError(404, 'not_found');
  return picture(r, r.state === 'picked' ? 'public, max-age=300' : 'private, max-age=300');
}

const picture = (r, cache) => new Response(new Uint8Array(r.image), { headers: { 'Content-Type': r.mime, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': cache } });

/**
 * POST /api/photos/:id/report { reason, note? }: a player reports a published (picked) photo with a REPORT.reasons
 * reason, once per photo, never their own, within CHAT.reportsPerHour (shared with chat and poster reports). Logged to
 * anomalies as photo_report; #ops is told.
 */
async function reportPhoto(request, env, id, now = Date.now()) {
  const { accountId: me } = await requireSession(env, request);
  const body = await readJson(request);
  if (!Object.hasOwn(REPORT.reasons, body?.reason ?? '')) throw new HttpError(400, 'bad_reason');
  const note = typeof body.note === 'string' ? safeText(body.note).slice(0, REPORT.noteMax) : '';
  if (body.reason === 'other' && !note) throw new HttpError(400, 'note');
  const r = await env.DB.prepare("SELECT id, account_id FROM newsletter_photos WHERE id = ? AND state = 'picked'").bind(id).first();
  if (!r) throw new HttpError(404, 'not_found');
  if (r.account_id === me) throw new HttpError(400, 'self');
  const again = await env.DB.prepare("SELECT 1 AS y FROM anomalies WHERE account_id = ? AND kind = 'photo_report' AND json_extract(detail, '$.photo') = ?").bind(me, id).first('y');
  if (again) return json({ ok: true, again: true });
  const sent = await env.DB.prepare("SELECT COUNT(*) AS n FROM anomalies WHERE account_id = ? AND kind IN ('chat_report', 'poster_report', 'photo_report') AND at > ?").bind(me, now - 3600e3).first('n');
  if (sent >= CHAT.reportsPerHour) throw new HttpError(429, 'rate_limited');
  await logAnomaly(env, me, { kind: 'photo_report', detail: { about: r.account_id, photo: id, reason: body.reason, note } }, now);
  const acct = await env.DB.prepare('SELECT id, name, code FROM accounts WHERE id = ?').bind(r.account_id).first();
  await photoAlert(env, 'report', acct, { id, reason: body.reason }, new URL(request.url).origin);
  return json({ ok: true }, 201);
}

const STAFF_ROW = 'SELECT p.id, p.account_id, p.week, p.state, p.caption, p.w, p.h, p.unpick, p.why, p.note, p.reviewer, p.reviewed_at, p.picked_at, p.created_at, p.image IS NOT NULL AS has_image, ' +
  "a.name, a.code, a.role, v.name AS by_name, v.code AS by_code, (SELECT COUNT(*) FROM anomalies x WHERE x.kind = 'photo_report' AND json_extract(x.detail, '$.photo') = p.id) AS reports " +
  'FROM newsletter_photos p LEFT JOIN accounts a ON a.id = p.account_id LEFT JOIN accounts v ON v.id = p.reviewer ';
const staffRow = ({ account_id, reviewer, by_name, by_code, has_image, unpick, ...r }) => ({ ...r, image: !!has_image, unpick: !!unpick, by: reviewer === 'key' ? { name: 'admin key', code: null } : reviewer ? { name: by_name, code: by_code } : null });

/**
 * GET /api/admin/photos?tab=week|picked: staff whose role may newsletterReview see this week's photos (withdrawn ones
 * left out), the picked ones first in 'picked' order, else pending first and newest first; 'picked' lists only this
 * week's picks. With ?id=, one photo from any week. Every answer carries the week, how many are picked, the cap and
 * whether this role may pick.
 */
export async function adminPhotos(request, env, now = Date.now()) {
  const actor = await requireRole(request, env, 'newsletterReview');
  const q = new URL(request.url).searchParams, week = thisWeek(now);
  const picked = await env.DB.prepare("SELECT COUNT(*) AS n FROM newsletter_photos WHERE week = ? AND state = 'picked'").bind(week).first('n');
  const meta = { week, picked, cap: NEWSPHOTO.picks, pick: staffCan(actor.role, 'newsletterPick') };
  if (q.has('id')) {
    const id = q.get('id');
    if (!ID.test(id)) throw new HttpError(404, 'no_photo');
    const r = await env.DB.prepare(STAFF_ROW + 'WHERE p.id = ?').bind(id).first();
    if (!r) throw new HttpError(404, 'no_photo');
    return json({ ...meta, photo: staffRow(r) });
  }
  const tab = q.get('tab') === 'picked' ? 'picked' : 'week';
  const { results } = await env.DB.prepare(STAFF_ROW + (tab === 'picked'
    ? "WHERE p.week = ? AND p.state = 'picked' ORDER BY p.picked_at"
    : "WHERE p.week = ? AND p.state != 'withdrawn' ORDER BY p.state = 'pending' DESC, p.created_at DESC LIMIT 200")).bind(week).all();
  return json({ ...meta, tab, photos: results.map(staffRow) });
}

/** GET /api/admin/photos/image?id=: a photo's image for staff, whatever its state, while it still has one. */
export async function adminPhotoImage(request, env) {
  await requireRole(request, env, 'newsletterReview');
  const id = new URL(request.url).searchParams.get('id') || '';
  if (!ID.test(id)) throw new HttpError(404, 'not_found');
  const r = await env.DB.prepare('SELECT image, mime FROM newsletter_photos WHERE id = ? AND image IS NOT NULL').bind(id).first();
  if (!r) throw new HttpError(404, 'not_found');
  return picture(r, 'private, no-store');
}

async function checkPhotoOwner(env, actor, ownerId, action, now) {
  if (actor.key) return;
  if (ownerId === actor.id) {
    if (actor.role === 'admin' && action === 'pick') return;
    throw new HttpError(400, 'self');
  }
  if ((await linkedOf(env, actor.id, now)).includes(ownerId)) throw new HttpError(403, 'linked');
}

/**
 * POST /api/admin/photos { action, id, why?, note? }: 'pick' (newsletterPick, admins) puts a pending photo of this week
 * in the issue, at most NEWSPHOTO.picks a week (409 cap); 'unpick' takes a pick back to pending, or, when its player
 * asked to withdraw it, withdraws it; 'reject' (newsletterReview, helpers and up) closes a pending photo with a
 * NEWSPHOTO.reasons reason ('other' needs a note), and 'inappropriate' also clears the image (state removed) and
 * records an 'image' offence on the autoban ladder. Only admins may pick their own photos; no other self or linked
 * actions are allowed. Every action is audited.
 */
export async function adminPhotosAct(request, env, now = Date.now()) {
  const actor = await requireRole(request, env, 'newsletterReview');
  const body = await readJson(request);
  const action = body?.action;
  if (!['pick', 'unpick', 'reject'].includes(action)) throw new HttpError(400, 'bad_action');
  if (action !== 'reject' && !staffCan(actor.role, 'newsletterPick')) throw new HttpError(403, 'forbidden');
  if (typeof body.id !== 'string' || !ID.test(body.id)) throw new HttpError(400, 'bad_id');
  const r = await env.DB.prepare('SELECT * FROM newsletter_photos WHERE id = ?').bind(body.id).first();
  if (!r) throw new HttpError(404, 'not_found');
  const acct = await target(env, { id: r.account_id });
  await checkPhotoOwner(env, actor, acct.id, action, now);
  const by = actor.id;
  let state, detail = { photo: r.id };
  if (action === 'pick') {
    if (r.state !== 'pending') throw new HttpError(409, 'not_open');
    if (r.week !== thisWeek(now)) throw new HttpError(409, 'old_week');
    const res = await env.DB.prepare("UPDATE newsletter_photos SET state = 'picked', picked_at = ?, reviewer = ?, reviewed_at = ? WHERE id = ? AND state = 'pending' AND (SELECT COUNT(*) FROM newsletter_photos WHERE week = ? AND state = 'picked') < ?")
      .bind(now, by, now, r.id, r.week, NEWSPHOTO.picks).run();
    if (!res.meta.changes) {
      const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM newsletter_photos WHERE week = ? AND state = 'picked'").bind(r.week).first('n');
      throw new HttpError(409, n >= NEWSPHOTO.picks ? 'cap' : 'not_open');
    }
    state = 'picked';
  } else if (action === 'unpick') {
    if (r.state !== 'picked') throw new HttpError(409, 'not_open');
    state = r.unpick ? 'withdrawn' : 'pending';
    const res = await env.DB.prepare("UPDATE newsletter_photos SET state = ?, unpick = 0, picked_at = NULL, reviewer = ?, reviewed_at = ?" + (r.unpick ? ', image = NULL' : '') + " WHERE id = ? AND state = 'picked'")
      .bind(state, by, now, r.id).run();
    if (!res.meta.changes) throw new HttpError(409, 'not_open');
    if (r.unpick) detail.asked = true;
  } else {
    await guard(env, actor, 'newsletterReview', acct, { action: 'photo_reject' }, now);
    if (!Object.hasOwn(NEWSPHOTO.reasons, body.why ?? '')) throw new HttpError(400, 'bad_reason');
    const note = typeof body.note === 'string' ? safeText(body.note).slice(0, NEWSPHOTO.noteMax) : '';
    if (body.why === 'other' && !note) throw new HttpError(400, 'note');
    if (r.state !== 'pending') throw new HttpError(409, 'not_open');
    state = body.why === 'inappropriate' ? 'removed' : 'rejected';
    const res = await env.DB.prepare("UPDATE newsletter_photos SET state = ?, why = ?, note = ?, reviewer = ?, reviewed_at = ?" + (state === 'removed' ? ', image = NULL' : '') + " WHERE id = ? AND state = 'pending'")
      .bind(state, body.why, note || null, by, now, r.id).run();
    if (!res.meta.changes) throw new HttpError(409, 'not_open');
    if (state === 'removed') await offend(env, acct.id, 'image', { detail: { where: 'photo', photo: r.id }, by: actor.key ? null : actor.id }, now);
    detail = { ...detail, why: body.why, ...(note ? { note } : {}) };
  }
  await audit(env, actor, 'photo_' + action, acct.id, detail, now);
  return json({ ok: true, id: r.id, state });
}

/** The handler for a photo path with an id in it (api.js routes the fixed paths), or null. */
export function photoRoute(method, path) {
  const m = /^\/api\/photos\/([0-9a-f]{16})(\/report)?$/.exec(path);
  if (!m) return null;
  if (m[2]) return method === 'POST' ? (request, env) => reportPhoto(request, env, m[1]) : null;
  return method === 'GET' ? (request, env) => photoImage(request, env, m[1]) : null;
}

/** The week's picks for the newsletter (server/tops.js): [{ id, aid, name, caption }] in the order they were picked, banned accounts left out. */
export async function weekPicks(env, week, now) {
  const { results } = await env.DB.prepare(
    "SELECT p.id, p.caption, a.id AS aid, a.name FROM newsletter_photos p JOIN accounts a ON a.id = p.account_id WHERE p.week = ? AND p.state = 'picked' AND p.image IS NOT NULL " +
      "AND NOT EXISTS (SELECT 1 FROM bans b WHERE b.account_id = a.id AND b.kind = 'ban' AND b.lifted_at IS NULL AND (b.expires_at IS NULL OR b.expires_at > ?)) ORDER BY p.picked_at LIMIT ?",
  ).bind(week, now, NEWSPHOTO.picks).all();
  return results;
}
