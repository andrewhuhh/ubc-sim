import { course } from '../src/activities/races/racerules.js';
import { HttpError, json } from './http.js';
import { requireSession } from './session.js';

/** How many places GET /api/race/board lists. */
export const BOARD_TOP = 10;

/**
 * Keeps an account's best time on a course (per geometry version, so a re-laid course starts a fresh board). Called
 * by the Race object at each finish; a slower run leaves the record alone, a faster one replaces it and its name.
 */
export async function recordRace(env, route, version, account, name, ms) {
  await env.DB.prepare(`INSERT INTO race_records (route, version, account_id, name, ms, at) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(route, version, account_id) DO UPDATE SET name = excluded.name, ms = excluded.ms, at = excluded.at
    WHERE excluded.ms < race_records.ms`).bind(route, version, account, name, ms, Date.now()).run();
}

/**
 * GET /api/race/board?route=id: the course's leaderboard for its current geometry, fastest first (ties to the earlier
 * time), as { route, version, top: [[name, ms, me]], mine: { ms, place } | null }.
 */
export async function raceBoard(request, env) {
  const route = new URL(request.url).searchParams.get('route') || '';
  const c = course(route);
  if (!c) throw new HttpError(400, 'bad_route');
  const { accountId } = await requireSession(env, request);
  const { results } = await env.DB.prepare('SELECT account_id, name, ms FROM race_records WHERE route = ? AND version = ? ORDER BY ms, at LIMIT ?')
    .bind(route, c.version, BOARD_TOP).all();
  const own = await env.DB.prepare('SELECT ms, at FROM race_records WHERE route = ? AND version = ? AND account_id = ?').bind(route, c.version, accountId).first();
  const ahead = own && (await env.DB.prepare('SELECT COUNT(*) AS n FROM race_records WHERE route = ? AND version = ? AND (ms < ? OR (ms = ? AND at < ?))')
    .bind(route, c.version, own.ms, own.ms, own.at).first()).n;
  return json({ route, version: c.version, top: results.map((r) => [r.name, r.ms, r.account_id === accountId]), mine: own ? { ms: own.ms, place: ahead + 1 } : null }, 200, { 'Cache-Control': 'no-store' });
}
