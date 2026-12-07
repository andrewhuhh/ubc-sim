// The Transcript standing without its facts (server/transcript.js brings it up to date): credits, year and graduation
// from the credits table, and whether the account sees its Transcript yet. Profiles and Courier read it.
import { BY_ID, GRAD, creditOf, yearOf } from '../src/activities/transcript/transcriptdata.js';
import { FUNNEL } from '../src/net/protocol.js';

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
 * Whether the account sees its Transcript: not during its first session. True once it is FUNNEL.window old, has
 * started a second page session (a funnel milestone with s >= 2) or played 30 minutes (m30); always for accounts that
 * predate the funnel.
 */
export async function revealedOf(env, accountId, now = Date.now()) {
  const a = await env.DB.prepare('SELECT created_at FROM accounts WHERE id = ?').bind(accountId).first().catch(() => null);
  if (!a || now - a.created_at >= FUNNEL.window) return !!a;
  const m = await env.DB.prepare("SELECT 1 AS y FROM milestones WHERE account_id = ? AND (key = 'm30' OR s >= 2) LIMIT 1").bind(accountId).first('y').catch(() => null);
  return !!m;
}
