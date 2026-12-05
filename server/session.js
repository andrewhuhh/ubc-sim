import { SESSION_COOKIE } from '../src/net/protocol.js';
import { renameAt } from './names.js';
import { chatOpenAt } from './chatguard.js';
import { getCookie, randomToken, sha256, HttpError, json } from './http.js';

export const SESSION_TTL = 400 * 24 * 3600 * 1000;
export const ROTATE_GRACE = 60 * 1000;

export const sessionCookie = (token) =>
  SESSION_COOKIE + '=' + token + '; Path=/api; Max-Age=' + SESSION_TTL / 1000 + '; HttpOnly; Secure; SameSite=Lax';

/** POST /api/auth/logout: ends this browser's session and clears its cookie. The next POST /api/session starts a new guest. */
export async function logout(request, env) {
  const s = await findSession(env, request);
  if (s) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(s.hash).run();
  return json({ ok: true }, 200, { 'Set-Cookie': SESSION_COOKIE + '=; Path=/api; Max-Age=0; HttpOnly; Secure; SameSite=Lax' });
}

/** Looks up the request's session. A rotated token still counts for ROTATE_GRACE. */
export async function findSession(env, request, now = Date.now()) {
  const token = getCookie(request, SESSION_COOKIE);
  if (!token || token.length > 64) return null;
  const hash = await sha256(token);
  const row = await env.DB.prepare('SELECT token_hash, account_id, replaced_at, vpn FROM sessions WHERE token_hash = ? AND expires_at > ?').bind(hash, now).first();
  if (!row || (row.replaced_at != null && row.replaced_at < now - ROTATE_GRACE)) return null;
  return { hash: row.token_hash, accountId: row.account_id, vpn: !!row.vpn };
}

export async function requireSession(env, request) {
  const s = await findSession(env, request);
  if (!s) throw new HttpError(401, 'no_session');
  return s;
}

/** Issues a fresh token for the account, tagged `vpn` (server/vpn.js), retires `replaces` (a token hash) and sweeps dead rows. Returns the Set-Cookie value. */
export async function issueSession(env, accountId, replaces = null, now = Date.now(), vpn = false) {
  const token = randomToken();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO sessions (token_hash, account_id, created_at, expires_at, vpn) VALUES (?, ?, ?, ?, ?)').bind(await sha256(token), accountId, now, now + SESSION_TTL, vpn ? 1 : 0),
    env.DB.prepare('UPDATE sessions SET replaced_at = ? WHERE token_hash = ? AND replaced_at IS NULL').bind(now, replaces),
    env.DB.prepare('DELETE FROM sessions WHERE account_id = ? AND (expires_at <= ? OR replaced_at < ?)').bind(accountId, now, now - ROTATE_GRACE),
  ]);
  return sessionCookie(token);
}

export async function createGuest(env, now = Date.now()) {
  const id = crypto.randomUUID();
  await env.DB.prepare('INSERT INTO accounts (id, created_at, updated_at) VALUES (?, ?, ?)').bind(id, now, now).run();
  return id;
}

/** @returns {Promise<import('../src/net/protocol.js').Account | null>} */
/** The account as its owner sees it; `vpn` (the session's network, server/vpn.js) sets when its chat limits end. */
export async function loadAccount(env, id, vpn = false) {
  const row = await env.DB.prepare('SELECT id, email, name, look, created_at, name_changed_at, name_changes FROM accounts WHERE id = ?').bind(id).first();
  if (!row) return null;
  return { id: row.id, name: row.name, look: row.look ? JSON.parse(row.look) : null, email: row.email, renameAt: renameAt(row), chatOpenAt: chatOpenAt(row, vpn) };
}
