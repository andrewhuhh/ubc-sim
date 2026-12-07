// The Transcript standing without its facts (server/transcript.js brings it up to date): credits, year and graduation
// from the credits table, and whether the account sees its Transcript yet. Profiles and Courier read it.
import { BY_ID, GRAD, creditOf, yearOf } from '../src/activities/transcript/transcriptdata.js';

/** Credits, year and graduation time from passed courses [[id, at]] (the course that took the total to GRAD dates it). */
export function standing(done) {
  let credits = 0, alumAt = null;
  for (const [id, at] of [...done].sort((a, b) => a[1] - b[1])) {
    if (!BY_ID[id]) continue;
    credits += creditOf(BY_ID[id]);
    if (alumAt === null && credits >= GRAD) alumAt = at;
  }
  return { credits, year: yearOf(credits), alumAt };
}

/** The standing an account has been credited with, without re-checking its facts. */
export async function creditedStanding(env, accountId) {
  const rows = await env.DB.prepare('SELECT course, at FROM credits WHERE account_id = ?').bind(accountId).all().then((r) => r.results, () => []);
  return standing(rows.map((x) => [x.course, x.at]));
}

/**
 * Returning to play: returnMs is how long an account must have been out of play before an in-play hello counts as a
 * return; beatMs how often a Region refreshes played_at for the accounts in play there.
 */
export const STANDING = { returnMs: 30 * 60e3, beatMs: 5 * 60e3 };

/**
 * Records that accounts are in play now (accounts.played_at). A fresh in-play hello (`hello`) first sets returned_at
 * once, when the account was last in play at least STANDING.returnMs ago. Never throws.
 */
export async function markPlay(env, ids, hello, now = Date.now()) {
  if (!ids.length) return;
  try {
    const marks = ids.map(() => '?').join(', '), batch = [];
    if (hello) batch.push(env.DB.prepare('UPDATE accounts SET returned_at = ? WHERE id IN (' + marks + ') AND returned_at IS NULL AND played_at IS NOT NULL AND played_at <= ?').bind(now, ...ids, now - STANDING.returnMs));
    batch.push(env.DB.prepare('UPDATE accounts SET played_at = max(coalesce(played_at, 0), ?) WHERE id IN (' + marks + ')').bind(now, ...ids));
    await env.DB.batch(batch);
  } catch (err) {
    console.error('standing play', err);
  }
}

/**
 * Whether the account sees its Transcript: never during its first session, only once a Region has seen it come back
 * into play after a break (returned_at; accounts from before migration 0046 that came back on another day count).
 */
export async function revealedOf(env, accountId) {
  const r = await env.DB.prepare('SELECT returned_at FROM accounts WHERE id = ?').bind(accountId).first('returned_at').catch(() => null);
  return r != null;
}
