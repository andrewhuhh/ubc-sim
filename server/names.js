// Player names: one place that cleans, filters and rate-limits them. Every name other players see comes from
// accounts.name, which only setName writes. The cooldown is per account (a guest is an account too).
import { NAME_MAX } from '../src/net/protocol.js';
import { HttpError } from './http.js';

export const RENAME = { cooldown: 3600 * 1000, grace: 10 * 60 * 1000 };

/** @returns {string | null} the name as shown: NFC, no control, format (zero-width, bidi) or angle-bracket characters, single spaces, 1 to NAME_MAX characters */
export function displayName(v) {
  if (typeof v !== 'string') return null;
  const s = v.normalize('NFC').replace(/[\p{Cc}\p{Cf}\p{Co}\p{Cn}<>]/gu, '').replace(/\s+/g, ' ').trim();
  return s && [...s].length <= NAME_MAX ? s : null;
}

const LEET = { 0: 'o', 1: 'i', 2: 'z', 3: 'e', 4: 'a', 5: 's', 6: 'g', 7: 't', 8: 'b', 9: 'g', '@': 'a', $: 's', '!': 'i', '|': 'i', '+': 't', '€': 'e', '£': 'l', '¡': 'i',
  а: 'a', в: 'b', е: 'e', к: 'k', м: 'm', н: 'h', о: 'o', р: 'p', с: 'c', т: 't', у: 'y', х: 'x', і: 'i', ј: 'j', ѕ: 's' };

// Matched anywhere inside a word, once the allowed words below are taken out of it.
const ANYWHERE = ['fuck', 'phuck', 'fcuk', 'motherf', 'shit', 'cunt', 'bitch', 'biatch', 'whore', 'bastard', 'wank', 'asshole', 'arsehole', 'dickhead',
  'cocksuck', 'blowjob', 'handjob', 'jizz', 'porn', 'pussy', 'penis', 'vagina', 'dildo', 'nigger', 'nigga', 'faggot', 'retard', 'tranny', 'kike',
  'pedo', 'paedo', 'nazi', 'hitler', 'bollock', 'twat', 'slut', 'skank', 'clit', 'queef', 'jackoff', 'jerkoff'];
// Matched only as a whole word, because they hide inside ordinary ones (class, Dickson, Hancock, title, analysis, grape).
const WHOLE = ['ass', 'asses', 'arse', 'cum', 'cums', 'tit', 'tits', 'titty', 'titties', 'dick', 'dicks', 'cock', 'cocks', 'fag', 'fags', 'fuk', 'fck', 'stfu', 'wtf',
  'hoe', 'hoes', 'sex', 'sexy', 'anal', 'anus', 'rape', 'raped', 'rapist', 'spic', 'paki', 'dyke', 'coon', 'gook', 'chink', 'wop', 'negro', 'homo', 'kkk', 'nig', 'nigs',
  'cuck', 'piss', 'pissed', 'milf', 'boner', 'boob', 'boobs', 'tard', 'prick'];
// Ordinary words and place names that contain an ANYWHERE word.
const ALLOWED = ['scunthorpe', 'shiitake', 'shitake', 'penistone', 'pedometer', 'pedestrian', 'torpedo', 'encyclopedia', 'speedo', 'heraclitus', 'clitheroe',
  'nazir', 'twatt', 'swank', 'snigger', 'retardant'];

const loose = (w) => [...w].map((ch) => ch + '+').join('');
const ANY_RE = new RegExp(ANYWHERE.map(loose).join('|'));
const WHOLE_RE = new RegExp('^(?:' + WHOLE.map(loose).join('|') + ')$');
const ALLOWED_RE = new RegExp(ALLOWED.map(loose).join('|'), 'g');

/** Words of the name for matching: lower case, accents and look-alikes folded, leetspeak read as letters (1 as i, or as l when ell is 'l'), punctuation inside a word dropped, and runs of single letters ("f u c k") joined. */
function words(name, ell) {
  const s = name.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
  let folded = '';
  for (const ch of s) folded += ch === '1' || ch === '|' ? ell : LEET[ch] ?? ch;
  const out = [];
  let run = '';
  for (const raw of folded.split(/[\s_\-.,]+/)) {
    const w = raw.replace(/[^a-z]/g, '');
    if (w.length === 1) { run += w; continue; }
    if (run) out.push(run);
    run = '';
    if (w) out.push(w);
  }
  if (run) out.push(run);
  return out;
}

/** True when a name would be refused: a slur or swear word in any spelling the normalisation catches. */
export function blockedName(name) {
  for (const ell of ['i', 'l']) {
    if (words(name, ell).some((w) => WHOLE_RE.test(w) || ANY_RE.test(w.replace(ALLOWED_RE, ' ')))) return true;
  }
  return false;
}

/** When the account may next change its name (ms), or 0 when it may now: a first name and the first change within RENAME.grace of sign-up are free. */
export function renameAt(row, now = Date.now()) {
  if (!row?.name) return 0;
  if (!row.name_changes && now - row.created_at < RENAME.grace) return 0;
  const at = row.name_changed_at ? row.name_changed_at + RENAME.cooldown : 0;
  return at > now ? at : 0;
}

/**
 * Sets the account's name, the only write to accounts.name, and returns it. Throws 400 bad_name (empty, too long),
 * 400 name_blocked (the filter) or 429 name_cooldown with retryAt. The same name again is a no-op that never starts
 * the cooldown. With write false it only checks, for the onboarding, whose pick is saved when the player starts.
 */
export async function setName(env, accountId, raw, write = true, now = Date.now()) {
  const name = displayName(raw);
  if (!name) throw new HttpError(400, 'bad_name');
  if (blockedName(name)) throw new HttpError(400, 'name_blocked');
  for (let i = 0; i < 3; i++) {
    const row = await env.DB.prepare('SELECT name, created_at, name_changed_at, name_changes FROM accounts WHERE id = ?').bind(accountId).first();
    if (!row) throw new HttpError(401, 'no_session');
    if (row.name === name) return name;
    const at = renameAt(row, now);
    if (at) throw new HttpError(429, 'name_cooldown', { retryAt: at });
    if (!write) return name;
    const done = await env.DB.prepare('UPDATE accounts SET name = ?, name_changed_at = ?, name_changes = name_changes + ?, updated_at = ? WHERE id = ? AND name_changed_at IS ? AND name_changes = ?')
      .bind(name, now, row.name ? 1 : 0, now, accountId, row.name_changed_at, row.name_changes).run();
    if (done.meta.changes) return name;
  }
  throw new HttpError(409, 'busy');
}
