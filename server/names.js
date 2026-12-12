// Player names: one place that cleans, filters and rate-limits them. Every name other players see comes from
// accounts.name, which only setName and ensureName write. The cooldown is per account (a guest is an account too).
// accounts.name_draft marks a name the player hasn't confirmed yet (generated on world entry, or picked before they
// start): replacing it is always free and never counts as a change.
import { NAME_MAX, placeholderName, safeText, staffRank } from '../src/net/protocol.js';
import { generatedName } from '../src/net/autoname.js';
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
  if (placeholderName(row?.name) || row?.name_draft) return 0;
  if (!row.name_changes && now - row.created_at < RENAME.grace) return 0;
  const at = row.name_changed_at ? row.name_changed_at + RENAME.cooldown : 0;
  return at > now ? at : 0;
}

/**
 * Sets the account's name, the only write to accounts.name besides ensureName's first generated one, and returns it. Throws 400 bad_name (empty, too long),
 * 400 name_blocked (the filter; the refusal is logged and a disguised one is an offence, server/offences.js) or 429 name_cooldown with retryAt. The same name again is a no-op that never starts
 * the cooldown. The staff rule skips staff accounts (accounts.role, STAFF in net/protocol.js). With write false it only checks; with
 * write 'draft' (the onboarding, before the player starts) it saves the name as a draft, so the player enters the world under it
 * and may still change it freely; the pick saved when they start confirms it.
 */
export async function setName(env, accountId, raw, write = true, now = Date.now()) {
  const name = displayName(raw);
  if (!name) throw new HttpError(400, 'bad_name');
  if (placeholderName(name)) throw new HttpError(400, 'name_blocked');
  for (let i = 0; i < 3; i++) {
    const row = await env.DB.prepare('SELECT name, name_draft, role, created_at, name_changed_at, name_changes FROM accounts WHERE id = ?').bind(accountId).first();
    if (!row) throw new HttpError(401, 'no_session');
    if (row.name === name && !(row.name_draft && write === true)) return name;
    if (!i) {
      const verdict = nameVerdict(name, { staff: staffRank(row.role) < 0 });
      if (verdict) {
        await nameRefused(env, accountId, name, verdict, now, row.name);
        throw new HttpError(400, 'name_blocked');
      }
    }
    const at = renameAt(row, now);
    if (at) throw new HttpError(429, 'name_cooldown', { retryAt: at });
    if (!write) return name;
    const draft = write === 'draft' && (!row.name || row.name_draft) ? 1 : 0;
    const done = await env.DB.prepare('UPDATE accounts SET name = ?, name_draft = ?, name_changed_at = ?, name_changes = name_changes + ?, updated_at = ? WHERE id = ? AND name IS ? AND name_changed_at IS ? AND name_changes = ?')
      .bind(name, draft, now, row.name && !row.name_draft ? 1 : 0, now, accountId, row.name, row.name_changed_at, row.name_changes).run();
    if (done.meta.changes) return name;
  }
  throw new HttpError(409, 'busy');
}

/**
 * The account's name, giving a nameless one a generated name (autoname.js, seeded by the account id) first: stored as a
 * draft, unique among accounts (case-insensitive), so it is the name every player sees from world entry until the
 * player picks their own. name is the stored name when the caller already read it. Never throws: on a database error it
 * answers the generated name unsaved.
 */
export async function ensureName(env, accountId, name, now = Date.now()) {
  if (name) return name;
  try {
    for (let attempt = 0; attempt < 6; attempt++) {
      const pick = generatedName(accountId, attempt);
      const got = await env.DB.prepare('UPDATE accounts SET name = ?, name_draft = 1, updated_at = ? WHERE id = ? AND name IS NULL AND NOT EXISTS (SELECT 1 FROM accounts WHERE name = ? COLLATE NOCASE) RETURNING name')
        .bind(pick, now, accountId, pick).first('name');
      if (got) return got;
      const stored = await env.DB.prepare('SELECT name FROM accounts WHERE id = ?').bind(accountId).first('name');
      if (stored) return stored;
    }
  } catch (err) {
    console.error('ensure name', err);
  }
  return generatedName(accountId);
}
