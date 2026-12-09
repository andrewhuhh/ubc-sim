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

/** Days are the digest's (server/funnel.js digestDay): Vancouver standard time, UTC-8 all year. */
const playDay = (ms) => Math.floor((ms - 8 * 3600e3) / 864e5);

/**
 * The per-day play record (play_days, migration 0060): one row per account and day it was in play, with how many
 * visits began that day (an in-play hello at least STANDING.returnMs after the account was last in play, so a reload or
 * a change of room is the same visit) and the ms it stayed (`spent`, account id to ms, credited to the day it is
 * reported on). Run before played_at moves. Never throws, and a missing table costs nothing else.
 */
async function markDays(env, ids, hello, now, spent) {
  try {
    const day = playDay(now), batch = [];
    if (hello) batch.push(env.DB.prepare('INSERT INTO play_days (account_id, day, visits, ms) SELECT id, ?, 1, 0 FROM accounts WHERE id IN (' + ids.map(() => '?').join(', ') + ') AND (played_at IS NULL OR played_at <= ?) ON CONFLICT(account_id, day) DO UPDATE SET visits = visits + 1')
      .bind(day, ...ids, now - STANDING.returnMs));
    const add = env.DB.prepare('INSERT INTO play_days (account_id, day, visits, ms) VALUES (?, ?, 0, ?) ON CONFLICT(account_id, day) DO UPDATE SET ms = ms + excluded.ms');
    for (const [id, ms] of spent ?? []) if (ms > 0) batch.push(add.bind(id, day, Math.round(ms)));
    if (batch.length) await env.DB.batch(batch);
  } catch (err) {
    console.error('standing days', err);
  }
}

/** The ms to credit a connection in play since `since` (its last credit), at most two beats, and nothing for a stamp that is not a time. */
export const playSpent = (since, now) => (since > 1e12 ? Math.max(0, Math.min(now - since, 2 * STANDING.beatMs)) : 0);

/**
 * Records that accounts are in play now (accounts.played_at). A fresh in-play hello (`hello`) first sets returned_at
 * once, when the account was last in play at least STANDING.returnMs ago. `spent` (a Map of account id to ms in play
 * since its last credit) and a hello's new visit go to the per-day record (markDays). Never throws.
 */
export async function markPlay(env, ids, hello, now = Date.now(), spent = null) {
  if (!ids.length) return;
  if (hello || spent?.size) await markDays(env, ids, hello, now, spent);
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
