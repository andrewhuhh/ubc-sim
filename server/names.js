// Player names: one place that cleans, filters and rate-limits them. Every name other players see comes from
// accounts.name, which only setName writes. The cooldown is per account (a guest is an account too).
import { NAME_MAX, placeholderName, safeText } from '../src/net/protocol.js';
import { blockedName, nameVerdict } from '../src/net/namefilter.js';
import { HttpError } from './http.js';
import { nameRefused } from './offences.js';

export { blockedName };

export const RENAME = { cooldown: 3600 * 1000, grace: 10 * 60 * 1000 };

/** @returns {string | null} the name as shown: safeText (protocol.js) without angle brackets, 1 to NAME_MAX characters */
export function displayName(v) {
  if (typeof v !== 'string') return null;
  const s = safeText(v).replace(/[<>]/g, '').replace(/\s+/g, ' ').trim();
  return s && [...s].length <= NAME_MAX ? s : null;
}

/** When the account may next change its name (ms), or 0 when it may now: a first name and the first change within RENAME.grace of sign-up are free. */
export function renameAt(row, now = Date.now()) {
  if (placeholderName(row?.name)) return 0;
  if (!row.name_changes && now - row.created_at < RENAME.grace) return 0;
  const at = row.name_changed_at ? row.name_changed_at + RENAME.cooldown : 0;
  return at > now ? at : 0;
}

/**
 * Sets the account's name, the only write to accounts.name, and returns it. Throws 400 bad_name (empty, too long),
 * 400 name_blocked (the filter; the refusal is logged and a disguised one is an offence, server/offences.js) or 429 name_cooldown with retryAt. The same name again is a no-op that never starts
 * the cooldown. The staff rule skips an account whose role is 'admin' (accounts.role, AGA-229). With write false it only checks, for the onboarding, whose pick is saved when the player starts.
 */
export async function setName(env, accountId, raw, write = true, now = Date.now()) {
  const name = displayName(raw);
  if (!name) throw new HttpError(400, 'bad_name');
  if (placeholderName(name)) throw new HttpError(400, 'name_blocked');
  for (let i = 0; i < 3; i++) {
    const row = await env.DB.prepare('SELECT * FROM accounts WHERE id = ?').bind(accountId).first();
    if (!row) throw new HttpError(401, 'no_session');
    if (row.name === name) return name;
    if (!i) {
      // TODO(AGA-229): accounts.role is UBCS-265's; check its admin value here once the column lands.
      const verdict = nameVerdict(name, { staff: row.role !== 'admin' });
      if (verdict) {
        await nameRefused(env, accountId, name, verdict, now);
        throw new HttpError(400, 'name_blocked');
      }
    }
    const at = renameAt(row, now);
    if (at) throw new HttpError(429, 'name_cooldown', { retryAt: at });
    if (!write) return name;
    const done = await env.DB.prepare('UPDATE accounts SET name = ?, name_changed_at = ?, name_changes = name_changes + ?, updated_at = ? WHERE id = ? AND name_changed_at IS ? AND name_changes = ?')
      .bind(name, now, row.name ? 1 : 0, now, accountId, row.name_changed_at, row.name_changes).run();
    if (done.meta.changes) return name;
  }
  throw new HttpError(409, 'busy');
}
