// Invite links (INVITE in src/net/protocol.js). A player's token is a row in invites (migration 0059), reused while it
// has more than INVITE.fresh left. Arrivals on it are kept as invited (inbound.inviter, server/funnel.js), and the
// landing tells the newcomer where the inviter is now: only while they are online in the world or a private room, never
// to a player either of them blocked, and never their account id.
import { INVITE } from '../src/net/protocol.js';
import { HttpError, json } from './http.js';
import { requireSession } from './session.js';
import { blockedEither, presence } from './social.js';

const mint = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => (b % 36).toString(36)).join('');
const open = (room) => room === 'world' || /^room-[a-z0-9_-]{1,32}$/.test(room || '');

/** POST /api/invite: the player's link token and when it expires, minted when they have none with INVITE.fresh left. */
export async function postInvite(request, env, now = Date.now()) {
  const { accountId } = await requireSession(env, request);
  const row = await env.DB.prepare('SELECT token, created_at FROM invites WHERE account_id = ? AND created_at > ? ORDER BY created_at DESC LIMIT 1')
    .bind(accountId, now - INVITE.ttl + INVITE.fresh).first();
  if (row) return json({ token: row.token, expires: row.created_at + INVITE.ttl });
  const token = mint();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM invites WHERE account_id = ? AND created_at <= ?').bind(accountId, now - INVITE.ttl),
    env.DB.prepare('INSERT INTO invites (token, account_id, created_at) VALUES (?, ?, ?)').bind(token, accountId, now),
  ]);
  return json({ token, expires: now + INVITE.ttl });
}

const live = (env, token, now) => env.DB.prepare('SELECT account_id, created_at FROM invites WHERE token = ?').bind(token).first()
  .then((r) => (r ? { id: r.account_id, dead: r.created_at <= now - INVITE.ttl } : null));

/** The account whose live invite `token` is, or null for a malformed, unknown or expired token or the arrival's own. */
export async function inviterOf(env, token, self = null, now = Date.now()) {
  if (!INVITE.token.test(token || '')) return null;
  const r = await live(env, token, now);
  return r && !r.dead && r.id !== self ? r.id : null;
}

/** GET /api/invite?t=<token>: who sent the link and where to land beside them (INVITE). */
export async function getInvite(request, env, now = Date.now()) {
  const { accountId } = await requireSession(env, request);
  const token = new URL(request.url).searchParams.get('t') || '';
  if (!INVITE.token.test(token)) throw new HttpError(400, 'bad_token');
  const r = await live(env, token, now);
  if (!r || (r.id !== accountId && (await blockedEither(env, accountId, r.id)))) throw new HttpError(404, 'not_found');
  if (r.dead) throw new HttpError(410, 'expired');
  const acct = await env.DB.prepare('SELECT name, code FROM accounts WHERE id = ?').bind(r.id).first();
  if (!acct) throw new HttpError(404, 'not_found');
  if (r.id === accountId) return json({ name: acct.name, code: acct.code, room: null, at: null, self: true });
  const where = await presence(env).locate(r.id);
  const room = where && open(where[1]) ? where[1] : null;
  return json({ name: acct.name, code: acct.code, room, at: room ? [where[2], where[3]] : null });
}
