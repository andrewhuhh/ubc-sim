import { cleanEmail, SIGNIN_PARAM } from '../src/net/protocol.js';
import { HttpError, json, readJson, randomToken, sha256 } from './http.js';
import { requireSession, findSession, issueSession, loadAccount } from './session.js';
import { saveVersion } from './save.js';

export const LINK_TTL = 15 * 60 * 1000;
const PER_ACCOUNT = { n: 3, ms: 15 * 60 * 1000 };
const PER_EMAIL = { n: 5, ms: 60 * 60 * 1000 };

/** Sends through Resend (RESEND_API_KEY). With no key and EMAIL_DEV_LOG set (local dev), logs the link instead. */
async function sendEmail(env, to, link) {
  const text = 'Open this link to sign in to UBC Simulator:\n\n' + link + '\n\nIt works once and expires in 15 minutes. If you didn\'t ask for it, ignore this email.';
  if (!env.RESEND_API_KEY) {
    if (!env.EMAIL_DEV_LOG) throw new HttpError(503, 'email_unavailable');
    console.log('[magic link] ' + to + ' ' + link);
    return;
  }
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: env.EMAIL_FROM || 'UBC Simulator <onboarding@resend.dev>', to: [to], subject: 'Your UBC Simulator sign-in link', text }),
  });
  if (!res.ok) {
    console.error('resend', res.status, await res.text().catch(() => ''));
    throw new HttpError(502, 'email_failed');
  }
}

/** POST /api/auth/email { email }: mails a one-time link that attaches the email to this account (or signs into the account that has it). */
export async function requestLink(request, env, now = Date.now()) {
  const { accountId } = await requireSession(env, request);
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
 * attached to the account that asked for the link, and this browser signs into that account.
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

  const current = await findSession(env, request);
  const cookie = await issueSession(env, target, current?.hash ?? null);
  const body = { account: await loadAccount(env, target), save: { version: await saveVersion(env, target) }, switched: current?.accountId !== target };
  return json(body, 200, { 'Set-Cookie': cookie });
}
