// Chat limits on top of the slur filter (CHAT_GUARD in protocol.js). A guest account is fresh for its first minutes:
// room chat is slow, short and link-free (server/region.js holds those), and its messages are short, link-free and
// go only to friends, players who messaged it first and players near it (here). Repeats are refused from everyone.
import { CHAT_GUARD, RT } from '../src/net/protocol.js';
import { hasLink, sameKey } from '../src/net/chatfilter.js';
import { HttpError } from './http.js';

const { fresh, dmDup } = CHAT_GUARD;

/** When an account's new-player limits end (ms): 0 once it has signed in, else fresh.ms (vpn.ms on a VPN) after it was made. */
export const chatOpenAt = (row, vpn = false) => (row.email ? 0 : (row.created_at || 0) + (vpn ? CHAT_GUARD.vpn.ms : fresh.ms));

/**
 * Refuses a message (POST /api/messages) the limits don't allow: 422 too_long or no_links and 403 new_dm from a fresh
 * account, 429 duplicate from anyone. `near` answers whether the two are within RT.view of each other in one room. A
 * guest on a VPN (`vpn`) keeps the limits longer and, until it signs in, never reaches strangers, nearby or not.
 */
export async function guardMessage(env, me, them, text, { friends, near, vpn = false }, now = Date.now()) {
  const row = await env.DB.prepare('SELECT email, created_at FROM accounts WHERE id = ?').bind(me).first();
  const isNew = row && now < chatOpenAt(row, vpn), guarded = row && !row.email && vpn;
  if (isNew) {
    if ([...text].length > fresh.max) throw new HttpError(422, 'too_long', { max: fresh.max });
    if (hasLink(text)) throw new HttpError(422, 'no_links');
  }
  if (isNew || guarded) {
    const answered = friends || (await env.DB.prepare('SELECT 1 FROM messages WHERE from_id = ? AND to_id = ? LIMIT 1').bind(them, me).first());
    if (!answered && (guarded || !(await near(RT.view).catch(() => false)))) throw new HttpError(403, 'new_dm');
  }
  const key = sameKey(text);
  if (key.length < dmDup.min) return;
  const { results } = await env.DB.prepare('SELECT body FROM messages WHERE from_id = ? AND created_at > ? ORDER BY id DESC LIMIT 50').bind(me, now - dmDup.ms).all();
  if (results.filter((m) => sameKey(m.body) === key).length >= dmDup.n) throw new HttpError(429, 'duplicate');
}
