import { SESSION_COOKIE, DEVICE_COOKIE, BAN } from '../src/net/protocol.js';
import { SAFE_ASNS } from './modconfig.js';
import { renameAt } from './names.js';
import { chatOpenAt } from './chatguard.js';
import { getCookie, randomToken, sha256, HttpError, json } from './http.js';

export const SESSION_TTL = 400 * 24 * 3600 * 1000;
/** How long a rotated token stays once its browser has shown the newer one: long enough for a second tab's request in flight. */
export const ROTATE_GRACE = 60 * 1000;
/** How long a rotated token still signs in when its browser never showed a newer one (the answer carrying it was lost). */
export const ROTATE_KEEP = 30 * 24 * 3600 * 1000;

export const sessionCookie = (token) =>
  SESSION_COOKIE + '=' + token + '; Path=/api; Max-Age=' + SESSION_TTL / 1000 + '; HttpOnly; Secure; SameSite=Lax';

export const deviceCookie = (id) =>
  DEVICE_COOKIE + '=' + id + '; Path=/api; Max-Age=' + SESSION_TTL / 1000 + '; HttpOnly; Secure; SameSite=Lax';

const DEVICE_ID = /^[\w-]{16,64}$/;

/** The browser's device ids: its DEVICE_COOKIE and the X-Device header (its localStorage copy), each when well formed. */
export function deviceIds(request) {
  const ids = [getCookie(request, DEVICE_COOKIE), request.headers.get('X-Device')].filter((d) => d && DEVICE_ID.test(d));
  return [...new Set(ids)];
}

/** An active ban on any of these device ids, or null: every session from that device is refused. */
export const deviceBan = (env, ids, now = Date.now()) =>
  ids.length ? env.DB.prepare("SELECT id, reason, issued_at, expires_at FROM bans WHERE device IN (" + ids.map(() => '?').join(', ') + ") AND kind = 'ban' AND lifted_at IS NULL AND (expires_at IS NULL OR expires_at > ?) ORDER BY id DESC LIMIT 1").bind(...ids, now).first() : null;

/** The request's network (Cloudflare's ASN), or null. */
export const requestAsn = (request) => Number(request.cf?.asn) || null;

/** Whether a ban may IP-block an address on this network: never a shared one (server/modconfig.js). */
export const ipBlockable = (asn) => !SAFE_ASNS.has(asn);

/** POST /api/auth/logout: ends this browser's session, with the rotated tokens it held before, and clears its cookie. The next POST /api/session starts a new guest. */
export async function logout(request, env) {
  const s = await findSession(env, request);
  if (s) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ? OR (account_id = ? AND device IS ? AND replaced_at IS NOT NULL)').bind(s.hash, s.accountId, s.device).run();
  return json({ ok: true }, 200, { 'Set-Cookie': SESSION_COOKIE + '=; Path=/api; Max-Age=0; HttpOnly; Secure; SameSite=Lax' });
}

/**
 * Looks up the request's session, with the account's active ban (server/bans.js) as `ban` ({ until, reason }) or null,
 * and an active mute as `mute`: its end in ms, -1 when permanent, 0 when none.
 * A rotated token still counts (`replaced`) for ROTATE_KEEP, or until its browser shows a newer one (issueSession).
 */
export async function findSession(env, request, now = Date.now()) {
  const token = getCookie(request, SESSION_COOKIE);
  if (!token || token.length > 64) return null;
  const hash = await sha256(token);
  const row = await env.DB.prepare(
    'SELECT s.token_hash, s.account_id, s.replaced_at, s.vpn, s.device, b.id, b.kind, b.reason, b.expires_at FROM sessions s ' +
      'LEFT JOIN bans b ON b.id = (SELECT id FROM bans WHERE account_id = s.account_id AND lifted_at IS NULL AND (expires_at IS NULL OR expires_at > ?) ORDER BY kind = \'ban\' DESC, expires_at IS NULL DESC, expires_at DESC LIMIT 1) ' +
      'WHERE s.token_hash = ? AND s.expires_at > ?',
  ).bind(now, hash, now).first();
  if (!row || (row.replaced_at != null && row.replaced_at < now - ROTATE_KEEP)) return null;
  return { hash: row.token_hash, accountId: row.account_id, device: row.device ?? null, replaced: row.replaced_at != null, ban: row.kind === 'ban' ? banInfo(row) : null, banId: row.kind === 'ban' ? row.id : null, mute: row.kind === 'mute' ? (row.expires_at ?? -1) : 0, vpn: !!row.vpn };
}

/** A session that may act: signed in and not banned. Every write and socket goes through it. */
export async function requireSession(env, request) {
  const s = await findSession(env, request);
  if (!s) throw new HttpError(401, 'no_session');
  if (s.ban) throw new HttpError(403, 'banned', { ban: s.ban });
  return s;
}

/** What a banned player is told: until (ms, null when permanent) and the reason. */
export const banInfo = (row) => ({ until: row.expires_at ?? null, reason: row.reason || '' });

/** The account's active ban row (bans table), or null. */
export const activeBan = (env, accountId, now = Date.now()) =>
  env.DB.prepare("SELECT id, reason, issued_at, expires_at FROM bans WHERE account_id = ? AND kind = 'ban' AND lifted_at IS NULL AND (expires_at IS NULL OR expires_at > ?) ORDER BY id DESC LIMIT 1").bind(accountId, now).first();

/** An active ban issued within BAN.ipDays from this IP hash, or null: a new guest from it is refused, nobody else. */
export const ipBan = (env, hash, now = Date.now()) =>
  hash ? env.DB.prepare("SELECT id, reason, issued_at, expires_at FROM bans WHERE ip_hash = ? AND kind = 'ban' AND issued_at > ? AND lifted_at IS NULL AND (expires_at IS NULL OR expires_at > ?) ORDER BY id DESC LIMIT 1").bind(hash, now - BAN.ipDays * 86400000, now).first() : null;

/** The request's IP, salted (IP_SALT, else ADMIN_KEY) and hashed, or null without either. Only bans read it; it is never shown. */
export async function ipHash(env, request) {
  const ip = request.headers.get('CF-Connecting-IP'), salt = env.IP_SALT || env.ADMIN_KEY;
  return ip && salt ? sha256(salt + '|' + ip) : null;
}

/**
 * Issues a fresh token for the account from IP hash `ip` on network `asn` and device `device`, tagged `vpn`
 * (server/vpn.js), retires `replaces` (a token hash) and sweeps dead rows. Returns the Set-Cookie value.
 * A retired token keeps signing in to the same account until the browser proves it holds a newer one: `current` says the
 * request came with a token that was never retired, so the answers before it arrived and this device's retired tokens go
 * after ROTATE_GRACE. Without that proof (the answer with the new cookie was lost) they stay for ROTATE_KEEP.
 */
export async function issueSession(env, accountId, replaces = null, now = Date.now(), ip = null, { device = null, asn = null, vpn = false, current = false } = {}) {
  const token = randomToken();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO sessions (token_hash, account_id, created_at, expires_at, ip_hash, vpn, device, asn) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(await sha256(token), accountId, now, now + SESSION_TTL, ip, vpn ? 1 : 0, device, asn),
    env.DB.prepare('UPDATE sessions SET replaced_at = ? WHERE token_hash = ? AND replaced_at IS NULL').bind(now, replaces),
    env.DB.prepare('DELETE FROM sessions WHERE account_id = ? AND (expires_at <= ? OR replaced_at < ? OR (? AND device IS ? AND replaced_at < ?))').bind(accountId, now, now - ROTATE_KEEP, current ? 1 : 0, device, now - ROTATE_GRACE),
  ]);
  return sessionCookie(token);
}

/** Whether an account with an email has signed in from one of these device ids: such a browser is asked to sign in before it gets a new guest. */
export const emailOnDevice = async (env, ids) =>
  !!ids.length && !!(await env.DB.prepare('SELECT 1 FROM sessions s JOIN accounts a ON a.id = s.account_id WHERE s.device IN (' + ids.map(() => '?').join(', ') + ') AND a.email IS NOT NULL LIMIT 1').bind(...ids).first());

export async function createGuest(env, now = Date.now()) {
  const id = crypto.randomUUID();
  await env.DB.prepare('INSERT INTO accounts (id, created_at, updated_at) VALUES (?, ?, ?)').bind(id, now, now).run();
  return id;
}

/** @returns {Promise<import('../src/net/protocol.js').Account | null>} */
/** The account as its owner sees it; `vpn` (the session's network, server/vpn.js) sets when its chat limits end. */
export async function loadAccount(env, id, vpn = false) {
  const row = await env.DB.prepare('SELECT id, email, name, name_draft, look, created_at, name_changed_at, name_changes, role, contributor FROM accounts WHERE id = ?').bind(id).first();
  if (!row) return null;
  return { id: row.id, name: row.name, ...(row.name_draft ? { draft: true } : {}), look: row.look ? JSON.parse(row.look) : null, email: row.email, renameAt: renameAt(row), chatOpenAt: chatOpenAt(row, vpn), ...(row.role ? { role: row.role } : {}), ...(row.contributor ? { contributor: true } : {}) };
}

/** The friend codes of admin accounts, which clients before staff roles badge as Dev (current ones read the roles from server/staff.js staffRoles). */
export async function staffCodes(env) {
  const { results } = await env.DB.prepare("SELECT code FROM accounts WHERE role = 'admin' AND code IS NOT NULL").all();
  return results.map((r) => r.code);
}
