import { POSTERS, posterTile, CHAT } from '../src/net/protocol.js';
import { POSTERS_OPEN } from '../src/core/flags.js';
import { HttpError, json, readJson } from './http.js';
import { findSession, requireSession } from './session.js';
import { requireAdmin } from './staff.js';
import { adminAlert } from './alerts.js';
import { stored, economyOf, putEconomy, ownedOf, writeSave } from './save.js';
import { whereIs } from './news.js';
import { postersOf } from '../src/economy/actions.js';
import { printOf } from './printqueue.js';
import { refundPrints } from './marketreverse.js';

const TRIES = 4, HOUR = 3600e3, DAY = 24 * HOUR;
/** How old the region's last sight of the placer may be, in ms. */
const FIX_FRESH = 15e3;
/** Most posters one list answers with, and most tiles one list asks for. */
const LIST_MAX = 300, TILES_MAX = 9;
const ID = /^[0-9a-f-]{36}$/;

/** Posters are open when the flag is, or when the Worker's POSTERS_OPEN var is '1' (tests and wrangler dev). */
export const postersOpen = (env) => POSTERS_OPEN || env?.POSTERS_OPEN === '1';

/**
 * The size of a still WebP image: { w, h } from its VP8, VP8L or VP8X header, or null when the bytes are not one
 * (a bad RIFF header or length, an animation, an unknown chunk).
 */
export function webpSize(b) {
  if (!(b instanceof Uint8Array) || b.length < 30) return null;
  const tag = (o) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);
  const u24 = (o) => b[o] | (b[o + 1] << 8) | (b[o + 2] << 16);
  if (tag(0) !== 'RIFF' || tag(8) !== 'WEBP') return null;
  if (((b[4] | (b[5] << 8) | (b[6] << 16)) + b[7] * 2 ** 24) + 8 !== b.length) return null;
  const chunk = tag(12);
  if (chunk === 'VP8 ') {
    if (b[23] !== 0x9d || b[24] !== 0x01 || b[25] !== 0x2a) return null;
    return { w: (b[26] | (b[27] << 8)) & 0x3fff, h: (b[28] | (b[29] << 8)) & 0x3fff };
  }
  if (chunk === 'VP8L') {
    if (b[20] !== 0x2f) return null;
    const bits = b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24);
    return { w: (bits & 0x3fff) + 1, h: ((bits >>> 14) & 0x3fff) + 1 };
  }
  if (chunk === 'VP8X') {
    if (b[20] & 0x02) return null;
    return { w: u24(24) + 1, h: u24(27) + 1 };
  }
  return null;
}

/** The size of a baseline or progressive JPEG: { w, h } from its first SOF marker, or null. */
export function jpegSize(b) {
  if (!(b instanceof Uint8Array) || b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return null;
  for (let i = 2; i + 9 < b.length; ) {
    if (b[i] !== 0xff) return null;
    const m = b[i + 1], len = (b[i + 2] << 8) | b[i + 3];
    if (m === 0xc0 || m === 0xc1 || m === 0xc2) return { w: (b[i + 7] << 8) | b[i + 8], h: (b[i + 5] << 8) | b[i + 6] };
    if (m === 0xd9 || m === 0xda || len < 2) return null;
    i += 2 + len;
  }
  return null;
}

/** An image's type and size: WebP, or JPEG for browsers that can't encode WebP (Safari). */
export const imageOf = (b) => {
  const w = webpSize(b);
  if (w) return { type: 'image/webp', ...w };
  const j = jpegSize(b);
  return j ? { type: 'image/jpeg', ...j } : null;
};

/** Base64 to bytes, or null. */
function unbase64(s) {
  if (typeof s !== 'string' || s.length > Math.ceil((POSTERS.bytes * 4) / 3) + 4) return null;
  try {
    return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

const num = (v, max) => (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= max ? v : null);
/** Inside a keep circle (POSTERS.keep, the Martha Piper Fountain), where no poster goes. */
export const keptOut = (x, z) => POSTERS.keep.some(([kx, kz, r]) => Math.hypot(x - kx, z - kz) < r);

/** A poster row as clients see it. */
const shape = (r, me) => ({ id: r.id, x: r.x, y: r.y, z: r.z, n: [r.nx, r.ny, r.nz], spin: r.spin, at: r.created_at, exp: r.expires_at, ...(me && r.account_id === me ? { mine: true } : {}) });

const closed = () => new HttpError(404, 'not_found');

/**
 * GET /api/posters?tiles=tx:tz,...[&me=1]: the live posters in up to TILES_MAX list tiles (protocol.js posterTile),
 * newest first. A signed-in caller's own are marked `mine`; with `me`, the answer also carries the caller's stock
 * (`left`), live count, when the oldest live one expires (`next`) and whether the account may place (a verified email).
 */
export async function listPosters(request, env, now = Date.now()) {
  if (!postersOpen(env)) throw closed();
  const url = new URL(request.url);
  const tiles = (url.searchParams.get('tiles') || '').split(',').filter(Boolean).slice(0, TILES_MAX + 1).map((t) => t.split(':').map(Number));
  if (!tiles.length || tiles.length > TILES_MAX || tiles.some((t) => t.length !== 2 || !t.every(Number.isSafeInteger))) throw new HttpError(400, 'bad_tiles');
  const s = await findSession(env, request);
  const where = tiles.map(() => '(tx = ? AND tz = ?)').join(' OR ');
  const { results } = await env.DB.prepare("SELECT id, account_id, x, y, z, nx, ny, nz, spin, created_at, expires_at FROM posters WHERE (" + where + ") AND expires_at > ? AND status = 'live' ORDER BY created_at DESC LIMIT ?")
    .bind(...tiles.flat(), now, LIST_MAX).all();
  const body = { posters: results.map((r) => shape(r, s?.accountId)) };
  if (s && url.searchParams.get('me') === '1') body.me = await mine(env, s.accountId, now);
  return json(body);
}

/** The account's poster stock, live count, when its oldest live poster expires (`next`, ms, or null) and whether it may place. */
async function mine(env, accountId, now) {
  const [acct, save, up] = await Promise.all([
    env.DB.prepare('SELECT email FROM accounts WHERE id = ?').bind(accountId).first(),
    env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(accountId).first(),
    env.DB.prepare("SELECT COUNT(*) AS n, MIN(expires_at) AS next FROM posters WHERE account_id = ? AND status IN ('live', 'hidden') AND expires_at > ?").bind(accountId, now).first(),
  ]);
  return { left: postersOf(economyOf(save ? stored(save) : { v: 2, sections: {} }).wallet), live: up?.n ?? 0, next: up?.next ?? null, verified: !!acct?.email };
}

const liveCount = async (env, accountId, now) =>
  (await env.DB.prepare("SELECT COUNT(*) AS n FROM posters WHERE account_id = ? AND status IN ('live', 'hidden') AND expires_at > ?").bind(accountId, now).first())?.n ?? 0;

/**
 * POST /api/posters { room, image, x, y, z, n: [nx, ny, nz], spin }: pins a poster. `image` is base64 WebP (JPEG
 * from browsers that can't encode WebP), exactly
 * POSTERS.w x POSTERS.h and at most POSTERS.bytes. Needs a verified email, a poster in stock (spent in the same write
 * that stores the poster), fewer than POSTERS.live placed, the gap since the last one and the daily cap, a unit
 * normal, a spot inside the world and outside the keep circles, within POSTERS.reach of where the room's region last
 * saw the account. Answers with the poster and the OWNED sections, as POST /api/econ does.
 */
export async function placePoster(request, env, now = Date.now()) {
  if (!postersOpen(env)) throw closed();
  const { accountId } = await requireSession(env, request);
  const body = await readJson(request);
  const acct = await env.DB.prepare('SELECT email FROM accounts WHERE id = ?').bind(accountId).first();
  if (!acct?.email) throw new HttpError(403, 'email_required');
  const B = POSTERS.bounds, x = num(body?.x, B), y = num(body?.y, 1000), z = num(body?.z, B);
  const n = Array.isArray(body?.n) && body.n.length === 3 ? body.n.map((v) => num(v, 1.01)) : null;
  const spin = body?.spin == null ? 0 : num(body.spin, 7);
  if (x == null || y == null || z == null || !n || n.some((v) => v == null) || spin == null) throw new HttpError(400, 'bad_spot');
  if (Math.abs(Math.hypot(...n) - 1) > 0.02) throw new HttpError(400, 'bad_normal');
  if (keptOut(x, z)) throw new HttpError(400, 'keep_out');
  const image = unbase64(body?.image);
  if (!image || image.length > POSTERS.bytes) throw new HttpError(400, image ? 'image_too_large' : 'bad_image');
  const size = imageOf(image);
  if (!size || size.w !== POSTERS.w || size.h !== POSTERS.h) throw new HttpError(400, 'bad_image');
  const fix = await whereIs(env, body.room, accountId);
  if (!fix || now - fix.at > FIX_FRESH) throw new HttpError(409, 'no_fix');
  if (Math.hypot(x - fix.x, z - fix.z) > POSTERS.reach) throw new HttpError(400, 'too_far');

  const id = crypto.randomUUID(), [tx, tz] = posterTile(x, z), exp = now + POSTERS.life;
  for (let i = 0; i < TRIES; i++) {
    const [row, live, recent] = await Promise.all([
      env.DB.prepare('SELECT version, data FROM saves WHERE account_id = ?').bind(accountId).first(),
      liveCount(env, accountId, now),
      env.DB.prepare('SELECT COUNT(*) AS n, MAX(created_at) AS last FROM posters WHERE account_id = ? AND created_at > ?').bind(accountId, now - DAY).first(),
    ]);
    if (live >= POSTERS.live) throw new HttpError(409, 'max_live');
    if (recent?.last && now - recent.last < POSTERS.gap) throw new HttpError(429, 'too_soon', { retry: recent.last + POSTERS.gap - now });
    if ((recent?.n ?? 0) >= POSTERS.perDay) throw new HttpError(429, 'daily');
    const data = row ? stored(row) : { v: 2, sections: {} };
    const s = economyOf(data);
    if (!(postersOf(s.wallet) > 0)) throw new HttpError(409, 'no_posters');
    s.wallet.posters = postersOf(s.wallet) - 1;
    putEconomy(data, s);
    const insert = env.DB.prepare('INSERT INTO posters (id, account_id, tx, tz, x, y, z, nx, ny, nz, spin, mime, image, created_at, expires_at) SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE changes() = 1')
      .bind(id, accountId, tx, tz, x, y, z, n[0], n[1], n[2], spin, size.type, image, now, exp);
    if (!(await writeSave(env, accountId, row?.version ?? 0, data, now, [insert]))) continue;
    await env.DB.prepare('UPDATE posters SET image = NULL WHERE expires_at < ? AND image IS NOT NULL AND keep = 0').bind(now).run().catch((e) => console.error('poster sweep', e));
    const version = (row?.version ?? 0) + 1;
    return json({ poster: shape({ id, account_id: accountId, x, y, z, nx: n[0], ny: n[1], nz: n[2], spin, created_at: now, expires_at: exp }, accountId), left: s.wallet.posters, from: row?.version ?? 0, version, sections: ownedOf(data) }, 201);
  }
  throw new HttpError(409, 'busy');
}

const picture = (r, headers = {}) => new Response(new Uint8Array(r.image), { headers: { 'Content-Type': r.mime || 'image/webp', 'X-Content-Type-Options': 'nosniff', ...headers } });

/** How long (s) a browser keeps the image of a poster that is only on room walls (server/prints.js), so a later hide reaches it soon. */
const KEPT_AGE = 600;

/**
 * GET /api/posters/:id[?m=listing]: a live poster's image, while it is on campus or a print of it hangs in a home
 * (`keep`). A print bought on the Marketplace asks with its listing (m), and gets nothing once staff revoke that image
 * (server/printqueue.js), and carries its number in the edition and the artist's name (X-Print-No, X-Print-Of, X-Print-By,
 * URI-encoded). It never changes, so it caches until the poster expires (or KEPT_AGE for one only in homes or asked with m).
 */
async function posterImage(request, env, id, now = Date.now()) {
  const r = await env.DB.prepare("SELECT image, mime, expires_at, keep FROM posters WHERE id = ? AND status = 'live' AND image IS NOT NULL").bind(id).first();
  if (!r || (r.expires_at <= now && !(r.keep > 0))) throw new HttpError(404, 'not_found');
  const m = new URL(request.url).searchParams.get('m');
  const print = m == null ? null : await printOf(env, id, m);
  if (m != null && !print) throw new HttpError(404, 'not_found');
  const etag = '"' + id + '"', age = r.expires_at > now && m == null ? Math.min(Math.max(60, Math.floor((r.expires_at - now) / 1000)), r.keep > 0 ? KEPT_AGE : Infinity) : KEPT_AGE;
  if (request.headers.get('If-None-Match') === etag) return new Response(null, { status: 304, headers: { ETag: etag } });
  return picture(r, { 'Cache-Control': 'public, max-age=' + age, ETag: etag, ...(print?.no ? { 'X-Print-No': String(print.no), 'X-Print-Of': String(print.of), 'X-Print-By': encodeURIComponent(print.by) } : {}) });
}

/**
 * DELETE /api/posters/:id: the owner takes a poster down. It is gone from campus for good and the poster isn't given
 * back; one with prints in homes (`keep`) only leaves campus (it expires now), so the prints keep their image. Its
 * Marketplace print listings come down with it (the minute cron closes them, server/printqueue.js).
 */
async function takeDown(request, env, id, now = Date.now()) {
  const { accountId } = await requireSession(env, request);
  await env.DB.prepare("UPDATE market_listings SET state = 'returning', why = 'down', at = ? WHERE k = 'print' AND item_id = ? AND seller_id = ? AND state IN ('pending', 'open')").bind(now, id, accountId).run()
    .catch((e) => { if (!/no such (table|column)/i.test(String(e?.message))) throw e; });
  const kept = await env.DB.prepare("UPDATE posters SET expires_at = MIN(expires_at, ?) WHERE id = ? AND account_id = ? AND status = 'live' AND keep > 0").bind(now, id, accountId).run();
  if (kept.meta.changes) return json({ ok: true });
  const r = await env.DB.prepare("UPDATE posters SET status = 'down', image = NULL WHERE id = ? AND account_id = ? AND status IN ('live', 'hidden')").bind(id, accountId).run();
  if (!r.meta.changes) throw new HttpError(404, 'not_found');
  return json({ ok: true });
}

/**
 * POST /api/posters/:id/report: one report per account and poster, never the owner's, within the chat report rate
 * (CHAT.reportsPerHour, shared with POST /api/report). Logged to anomalies as kind 'poster_report'. POSTERS.reports
 * distinct reports since the last review hide the poster pending review.
 */
async function report(request, env, id, now = Date.now()) {
  const { accountId: me } = await requireSession(env, request);
  const p = await env.DB.prepare("SELECT account_id, status FROM posters WHERE id = ? AND status IN ('live', 'hidden')").bind(id).first();
  if (!p) throw new HttpError(404, 'not_found');
  if (p.account_id === me) throw new HttpError(400, 'self');
  const sent = await env.DB.prepare("SELECT COUNT(*) AS n FROM anomalies WHERE account_id = ? AND kind IN ('chat_report', 'poster_report') AND at > ?").bind(me, now - HOUR).first();
  if ((sent?.n ?? 0) >= CHAT.reportsPerHour) throw new HttpError(429, 'rate_limited');
  const res = await env.DB.prepare('INSERT INTO poster_reports (poster_id, account_id, at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING').bind(id, me, now).run();
  if (res.meta.changes) {
    await env.DB.batch([
      env.DB.prepare("UPDATE posters SET reports = reports + 1, status = CASE WHEN status = 'live' AND reports + 1 >= ? THEN 'hidden' ELSE status END WHERE id = ?").bind(POSTERS.reports, id),
      env.DB.prepare('INSERT INTO anomalies (account_id, kind, detail, at) VALUES (?, ?, ?, ?)').bind(me, 'poster_report', JSON.stringify({ poster: id, about: p.account_id }), now),
    ]);
  }
  return json({ ok: true }, 201);
}

/** GET /api/admin/posters: every poster with a report or hidden, worst first, with its owner and its reports. */
export async function adminList(request, env) {
  await requireAdmin(request, env);
  const { results } = await env.DB.prepare(
    "SELECT p.id, p.account_id, a.name, a.code, a.email, p.x, p.y, p.z, p.status, p.reports, p.created_at, p.expires_at, (SELECT COUNT(*) FROM poster_reports r WHERE r.poster_id = p.id) AS reporters, p.image IS NOT NULL AS has_image FROM posters p JOIN accounts a ON a.id = p.account_id WHERE p.status = 'hidden' OR (p.reports > 0 AND p.status = 'live') ORDER BY p.status = 'hidden' DESC, p.reports DESC, p.created_at DESC LIMIT 200",
  ).all();
  return json({ posters: results });
}

/** GET /api/admin/posters/:id: a poster's image whatever its status, while it still has one. */
async function adminImage(request, env, id) {
  await requireAdmin(request, env);
  const r = await env.DB.prepare('SELECT image, mime FROM posters WHERE id = ? AND image IS NOT NULL').bind(id).first();
  if (!r) throw new HttpError(404, 'not_found');
  return picture(r, { 'Cache-Control': 'no-store' });
}

/** POST /api/admin/posters/:id { action: 'remove' | 'restore' }: removes a poster for good and refunds every print of it sold (server/marketreverse.js refundPrints), or puts a hidden one back with its report count cleared (past reporters can't report it again). */
async function adminAct(request, env, id) {
  const actor = await requireAdmin(request, env);
  const { action } = await readJson(request);
  const sql = action === 'remove' ? "UPDATE posters SET status = 'removed', image = NULL WHERE id = ? AND status IN ('live', 'hidden')"
    : action === 'restore' ? "UPDATE posters SET status = 'live', reports = 0 WHERE id = ? AND status IN ('live', 'hidden') AND image IS NOT NULL" : null;
  if (!sql) throw new HttpError(400, 'bad_action');
  const r = await env.DB.prepare(sql).bind(id).run();
  if (!r.meta.changes) throw new HttpError(404, 'not_found');
  console.log('admin poster', action, id, 'by', actor);
  const { refunded } = action === 'remove' ? await refundPrints(env, { id: actor, role: 'admin' }, { poster: id }) : { refunded: 0 };
  await adminAlert(env, actor, 'Poster ' + (action === 'remove' ? 'removed' : 'restored'), { poster: id, ...(refunded ? { refunded } : {}) });
  return json({ ok: true });
}

/** The handler for a poster path with an id in it (api.js routes the fixed paths), or null. */
export function posterRoute(method, path) {
  let m = /^\/api\/posters\/([^/]+)(\/report)?$/.exec(path);
  if (m && ID.test(m[1])) {
    const [, id, rep] = m;
    const run = rep ? (method === 'POST' && report) : method === 'GET' ? posterImage : method === 'DELETE' ? takeDown : null;
    return run ? (request, env) => { if (!postersOpen(env)) throw closed(); return run(request, env, id); } : null;
  }
  m = /^\/api\/admin\/posters\/([^/]+)$/.exec(path);
  if (m && ID.test(m[1])) return method === 'GET' ? (q, env) => adminImage(q, env, m[1]) : method === 'POST' ? (q, env) => adminAct(q, env, m[1]) : null;
  return null;
}

