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
 * The levels other players may see (the profile card's rule: some XP and a revealed Transcript) for these accounts, as a
 * Map of id to level; an account with nothing to show is 0. Three queries however many ids.
 */
export async function levelsOf(env, ids) {
  const out = new Map(ids.map((id) => [id, 0]));
  for (let i = 0; i < ids.length; i += 30) {
    const part = ids.slice(i, i + 30), marks = part.map(() => '?').join(', ');
    const [credits, xp, back] = await env.DB.batch([
      env.DB.prepare('SELECT account_id AS id, course, at FROM credits WHERE account_id IN (' + marks + ')').bind(...part),
      env.DB.prepare('SELECT account_id AS id, xp FROM activity_totals WHERE account_id IN (' + marks + ')').bind(...part),
      env.DB.prepare('SELECT id FROM accounts WHERE returned_at IS NOT NULL AND id IN (' + marks + ')').bind(...part),
    ]);
    const done = new Map(), activity = new Map(xp.results.map((r) => [r.id, r.xp]));
    for (const r of credits.results) done.set(r.id, [...(done.get(r.id) || []), [r.course, r.at]]);
    for (const { id } of back.results) {
      const st = standing(done.get(id) || [], activity.get(id) || 0);
      out.set(id, st.xp > 0 ? st.level : 0);
    }
  }
  return out;
}

/**
 * Whether the account sees its Transcript: never during its first session, only once a Region has seen it come back
 * into play after a break (returned_at; accounts from before migration 0046 that came back on another day count).
 */
export async function revealedOf(env, accountId) {
  const r = await env.DB.prepare('SELECT returned_at FROM accounts WHERE id = ?').bind(accountId).first('returned_at').catch(() => null);
  return r != null;
}
