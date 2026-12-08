import { levelOf, milestoneTotal } from '../src/activities/transcript/transcriptdata.js';
import { activityTotal } from './xp.js';

export function standing(done, activity = 0) {
  const xp = milestoneTotal(done.map(([id]) => id)) + activity;
  return { xp, level: levelOf(xp) };
}

/** The standing an account has been credited with, without re-checking its facts. */
export async function creditedStanding(env, accountId) {
  const [rows, activity] = await Promise.all([
    env.DB.prepare('SELECT course, at FROM credits WHERE account_id = ?').bind(accountId).all(),
    activityTotal(env, accountId),
  ]);
  return standing(rows.results.map((x) => [x.course, x.at]), activity);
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
