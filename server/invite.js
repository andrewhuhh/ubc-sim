// Invite links (INVITE in src/net/protocol.js, migration 0059). A player's token is a row in invites, reused while it has
// more than INVITE.fresh left; { fresh: true } replaces it, and the old link stops working. An account created on a live
// token is kept in invite_arrivals, and only that account is told where the inviter is, once (landed_at). Everyone else
// who holds the link gets the inviter's name and no room or position, and every account's asks are rate limited
// (INVITE.asks, kept in invite_asks). The landing never answers a player either of them blocked, and never an account id.
// Arrivals on a link are kept as invited through recordVisit's inviter option (inbound.inviter, UBCS-511's 0058).
import { INVITE } from '../src/net/protocol.js';
import { HttpError, json, readJson } from './http.js';
import { requireSession } from './session.js';
import { blockedEither, presence } from './social.js';

const mint = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => (b % 36).toString(36)).join('');
const open = (room) => room === 'world' || /^room-[a-z0-9_-]{1,32}$/.test(room || '');

/** Counts an ask of `kind` ('look' or 'new') for the account, or throws 429 rate_limited past INVITE.asks[kind]. */
async function ask(env, accountId, kind, now) {
  const { n, ms } = INVITE.asks[kind];
  const seen = await env.DB.prepare('SELECT count(*) AS n FROM invite_asks WHERE account_id = ? AND kind = ? AND at > ?').bind(accountId, kind, now - ms).first('n');
  if (seen >= n) throw new HttpError(429, 'rate_limited');
  await env.DB.batch([
    env.DB.prepare('DELETE FROM invite_asks WHERE account_id = ? AND at <= ?').bind(accountId, now - ms),
    env.DB.prepare('INSERT INTO invite_asks (account_id, kind, at) VALUES (?, ?, ?)').bind(accountId, kind, now),
  ]);
}

/** POST /api/invite [{ fresh: true }]: the player's link token and when it expires. A new one is minted when they have none with INVITE.fresh left, or on fresh, which ends every older link of theirs. */
export async function postInvite(request, env, now = Date.now()) {
  const { accountId } = await requireSession(env, request);
  const fresh = (await readJson(request).catch(() => ({})))?.fresh === true;
  if (!fresh) {
    const row = await env.DB.prepare('SELECT token, created_at FROM invites WHERE account_id = ? AND created_at > ? ORDER BY created_at DESC LIMIT 1')
      .bind(accountId, now - INVITE.ttl + INVITE.fresh).first();
    if (row) return json({ token: row.token, expires: row.created_at + INVITE.ttl });
  }
  await ask(env, accountId, 'new', now);
  const token = mint();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM invites WHERE account_id = ? AND (? OR created_at <= ?)').bind(accountId, fresh ? 1 : 0, now - INVITE.ttl),
    env.DB.prepare('INSERT INTO invites (token, account_id, created_at) VALUES (?, ?, ?)').bind(token, accountId, now),
  ]);
  return json({ token, expires: now + INVITE.ttl });
}

const live = (env, token, now) => env.DB.prepare('SELECT account_id, created_at FROM invites WHERE token = ?').bind(token).first()
  .then((r) => (r ? { id: r.account_id, dead: r.created_at <= now - INVITE.ttl } : null));

/** The account whose live invite `token` is, or null for a malformed, unknown, replaced or expired token or the arrival's own. */
export async function inviterOf(env, token, self = null, now = Date.now()) {
  if (!INVITE.token.test(token || '')) return null;
  const r = await live(env, token, now);
  return r && !r.dead && r.id !== self ? r.id : null;
}

/** For POST /api/session: a new account that arrived on `token` (arrival.inv). Notes it as that link's invitee and answers the inviter's account id, or null. */
export async function invitedBy(env, accountId, token, now = Date.now()) {
  const inviter = await inviterOf(env, token, accountId, now);
  if (inviter) await env.DB.prepare('INSERT OR IGNORE INTO invite_arrivals (account_id, token, created_at) VALUES (?, ?, ?)').bind(accountId, token, now).run();
  return inviter;
}

/** GET /api/invite?t=<token>: who sent the link, and, for its invitee's first landing only, where to land beside them (INVITE). */
export async function getInvite(request, env, now = Date.now()) {
  const { accountId } = await requireSession(env, request);
  await ask(env, accountId, 'look', now);
  const token = new URL(request.url).searchParams.get('t') || '';
  if (!INVITE.token.test(token)) throw new HttpError(400, 'bad_token');
  const r = await live(env, token, now);
  if (!r || (r.id !== accountId && (await blockedEither(env, accountId, r.id)))) throw new HttpError(404, 'not_found');
  if (r.dead) throw new HttpError(410, 'expired');
  const acct = await env.DB.prepare('SELECT name, code FROM accounts WHERE id = ?').bind(r.id).first();
  if (!acct) throw new HttpError(404, 'not_found');
  const away = { name: acct.name, code: acct.code, room: null, at: null };
  if (r.id === accountId) return json({ ...away, self: true });
  const due = await env.DB.prepare('SELECT 1 AS y FROM invite_arrivals WHERE account_id = ? AND token = ? AND landed_at IS NULL').bind(accountId, token).first('y');
  if (!due) return json(away);
  const where = await presence(env).locate(r.id);
  if (!where || !open(where[1])) return json(away);
  const took = await env.DB.prepare('UPDATE invite_arrivals SET landed_at = ? WHERE account_id = ? AND landed_at IS NULL').bind(now, accountId).run();
  if (!took.meta?.changes) return json(away);
  return json({ ...away, room: where[1], at: [where[2], where[3]] });
}
