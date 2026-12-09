import { cleanEmail, SIGNIN_PARAM } from '../src/net/protocol.js';
import { HttpError, json, readJson, randomToken, sha256 } from './http.js';
import { findSession, issueSession, loadAccount, activeBan, banInfo, ipHash, deviceIds, requestAsn } from './session.js';
import { saveVersion } from './save.js';
import { isVpn } from './vpn.js';

export const LINK_TTL = 15 * 60 * 1000;
const PER_ACCOUNT = { n: 3, ms: 15 * 60 * 1000 };
const PER_EMAIL = { n: 5, ms: 60 * 60 * 1000 };

/** Sends through Cloudflare Email Service (the EMAIL send_email binding) from EMAIL_FROM. */
async function sendEmail(env, to, link) {
  if (!env.EMAIL || !env.EMAIL_FROM) throw new HttpError(503, 'email_unavailable');
  const text = 'Open this link to sign in to UBC Simulator:\n\n' + link + '\n\nIt works once and expires in 15 minutes. If you didn\'t ask for it, ignore this email.';
  try {
    await env.EMAIL.send({ to, from: { email: env.EMAIL_FROM, name: 'UBC Simulator' }, subject: 'Your UBC Simulator sign-in link', text });
  } catch (err) {
    console.error('email', err?.code, err?.message);
    throw new HttpError(502, 'email_failed');
  }
}

/**
 * A browser without a session (it lost its account's, POST /api/session 409 session_lost) asks for its email's link.
 * Only an email that has an account is mailed; any other gets the same answer, so the route never says which emails play.
 */
async function requestLost(request, env, now) {
  const email = cleanEmail((await readJson(request)).email);
  if (!email) throw new HttpError(400, 'bad_email');
  const ip = request.headers.get('CF-Connecting-IP') || 'local';
  if (env.GUEST_LIMIT && !(await env.GUEST_LIMIT.limit({ key: 'link|' + ip })).success) throw new HttpError(429, 'rate_limited');
  const sent = await env.DB.prepare('SELECT COUNT(*) AS n FROM magic_links WHERE email = ? AND created_at > ?').bind(email, now - PER_ACCOUNT.ms).first('n');
  if (sent >= PER_ACCOUNT.n) throw new HttpError(429, 'rate_limited');
  const owner = await env.DB.prepare('SELECT id FROM accounts WHERE email = ?').bind(email).first('id');
  if (owner) {
    const token = randomToken();
    await env.DB.prepare('INSERT INTO magic_links (token_hash, account_id, email, created_at, expires_at) VALUES (?, ?, ?, ?, ?)')
      .bind(await sha256(token), owner, email, now, now + LINK_TTL).run();
    await sendEmail(env, email, new URL(request.url).origin + '/?' + SIGNIN_PARAM + '=' + token);
  }
  return json({ sent: true, expiresIn: LINK_TTL / 1000 }, 202);
}

/**
 * POST /api/auth/email { email }: mails a one-time link that attaches the email to this account (or signs into the
 * account that has it). Without a session it only signs in (requestLost).
 */
export async function requestLink(request, env, now = Date.now()) {
  const s = await findSession(env, request);
  if (!s) return requestLost(request, env, now);
  if (s.ban) throw new HttpError(403, 'banned', { ban: s.ban });
  const { accountId } = s;
  const email = cleanEmail((await readJson(request)).email);
  if (!email) throw new HttpError(400, 'bad_email');
  const counts = await env.DB.prepare('SELECT (SELECT COUNT(*) FROM magic_links WHERE account_id = ? AND created_at > ?) AS a, (SELECT COUNT(*) FROM magic_links WHERE email = ? AND created_at > ?) AS e')
    .bind(accountId, now - PER_ACCOUNT.ms, email, now - PER_EMAIL.ms).first();
  if (counts.a >= PER_ACCOUNT.n || counts.e >= PER_EMAIL.n) throw new HttpError(429, 'rate_limited');
  const token = randomToken();
  await env.DB.prepare('INSERT INTO magic_links (token_hash, account_id, email, created_at, expires_at) VALUES (?, ?, ?, ?, ?)')
    .bind(await sha256(token), accountId, email, now, now + LINK_TTL).run();
  await sendEmail(env, email, new URL(request.url).origin + '/?' + SIGNIN_PARAM + '=' + token);
  return json({ sent: true, expiresIn: LINK_TTL / 1000 }, 202);
}

/**
 * POST /api/auth/consume { token }: uses the link once. If another account already has the email, this browser
 * signs into it (merging comes later; the guest's local progress stays on the device). Otherwise the email is
 * attached to the account that asked for the link, and this browser signs into that account. A guest left behind for
 * another account loses its session at once and, when it carried the same name, the name.
 */
export async function consumeLink(request, env, now = Date.now()) {
  const { token } = await readJson(request);
  if (typeof token !== 'string' || token.length > 64) throw new HttpError(400, 'bad_token');
  const hash = await sha256(token);
  const row = await env.DB.prepare('SELECT account_id, email, expires_at, used_at FROM magic_links WHERE token_hash = ?').bind(hash).first();
  if (!row) throw new HttpError(400, 'bad_token');
  if (row.used_at != null) throw new HttpError(410, 'link_used');
  if (row.expires_at <= now) throw new HttpError(410, 'link_expired');
  const claim = await env.DB.prepare('UPDATE magic_links SET used_at = ? WHERE token_hash = ? AND used_at IS NULL').bind(now, hash).run();
  if (!claim.meta.changes) throw new HttpError(410, 'link_used');

  let target = (await env.DB.prepare('SELECT id FROM accounts WHERE email = ?').bind(row.email).first())?.id;
  if (!target) {
    try {
      await env.DB.prepare('UPDATE accounts SET email = ?, updated_at = ? WHERE id = ?').bind(row.email, now, row.account_id).run();
      target = row.account_id;
    } catch {
      target = (await env.DB.prepare('SELECT id FROM accounts WHERE email = ?').bind(row.email).first())?.id;
    }
  }
  if (!target || !(await loadAccount(env, target))) throw new HttpError(410, 'link_expired');
  await env.DB.prepare('UPDATE magic_links SET used_at = ? WHERE email = ? AND used_at IS NULL').bind(now, row.email).run();

  const banned = await activeBan(env, target, now);
  if (banned) throw new HttpError(403, 'banned', { ban: banInfo(banned) });
  const current = await findSession(env, request);
  const cookie = await issueSession(env, target, current?.hash ?? null, Date.now(), await ipHash(env, request), { device: deviceIds(request)[0] || null, asn: requestAsn(request), vpn: isVpn(request) });
  if (current && current.accountId !== target) {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM sessions WHERE account_id = ? AND (token_hash = ? OR device IS ?)').bind(current.accountId, current.hash, current.device),
      env.DB.prepare('UPDATE accounts SET name = NULL, name_draft = 0, updated_at = ? WHERE id = ? AND email IS NULL AND name = (SELECT name FROM accounts WHERE id = ?) COLLATE NOCASE').bind(now, current.accountId, target),
    ]);
  }
  const body = { account: await loadAccount(env, target), save: { version: await saveVersion(env, target) }, switched: current?.accountId !== target };
  return json(body, 200, { 'Set-Cookie': cookie });
}
